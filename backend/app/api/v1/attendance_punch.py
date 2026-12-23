"""Attendance punches: check-in / check-out / auto via face recognition.

Pipeline per punch: caller check -> liveness -> face match -> rules ->
record with schedule-derived status -> audit + webhook.

The face match depends on who is calling (see ``app.api.attendance_auth``):
a link or a device searches the whole tenant (1:N); a signed-in user is
verified against their own enrolled face only (1:1).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.attendance_auth import (
    AttendanceCaller,
    CallerKind,
    get_attendance_caller,
    get_attendance_db,
)
from app.api.v1.attendance_rules import get_open_checkin, to_tenant_local, today_summary
from app.core.config import settings
from app.models import AttendanceRecord, AttendanceType, Schedule, User
from app.schemas import AttendanceOut, AttendanceResult, Envelope, TenantConfig
from app.services import (
    attendance_service,
    audit_service,
    recognition_service,
    schedule_service,
    tenant_service,
    webhook_service,
)
from app.services.face import NoFaceDetectedError
from app.services.liveness import LivenessError, get_liveness_engine

router = APIRouter(prefix="/attendance", tags=["attendance"])


@dataclass(frozen=True)
class _Scan:
    """A face that passed liveness and matched a user of the caller's tenant."""

    user: User
    similarity: float
    liveness: float
    now: datetime
    schedule: Schedule | None


@dataclass(frozen=True)
class _Form:
    image: UploadFile
    occurred_at: datetime | None
    lat: float | None
    lng: float | None


def _http(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


async def _tenant_config(session: AsyncSession, caller: AttendanceCaller) -> TenantConfig:
    tenant = await tenant_service.get_tenant(session, caller.tenant_id)
    cfg = TenantConfig.model_validate((tenant.config if tenant else None) or {})
    if caller.kind == CallerKind.device and not cfg.kiosk.device_tokens_enabled:
        raise _http(status.HTTP_403_FORBIDDEN, "Device tokens are disabled for this tenant")
    return cfg


def _punch_time(caller: AttendanceCaller, occurred_at: datetime | None, tz: str) -> datetime:
    """Server time, except a registered device may still replay its own timestamp.

    A link screen or a personal phone is not trusted to set the clock, so a
    client-supplied ``occurred_at`` is ignored for them (no backdating).
    """
    trusted = occurred_at if caller.kind == CallerKind.device else None
    return to_tenant_local(trusted or datetime.now(UTC), tz)


def _liveness(image_bytes: bytes, required: bool) -> float:
    if not required:
        return 0.0
    try:
        score = get_liveness_engine().score(image_bytes)
    except LivenessError as exc:
        raise _http(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    if score < settings.liveness_threshold:
        raise _http(
            status.HTTP_422_UNPROCESSABLE_ENTITY, f"liveness check failed (score {score:.2f})"
        )
    return score


async def _active_user(session: AsyncSession, user_id: str) -> User | None:
    user = (await session.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None or not user.is_active or user.deleted_at is not None:
        return None
    return user


async def _match_self(
    session: AsyncSession, user_id: str, image_bytes: bytes, threshold: float | None
) -> tuple[User, float]:
    user = await _active_user(session, user_id)
    if user is None:
        raise _http(status.HTTP_403_FORBIDDEN, "Your account cannot record attendance")
    if not user.enrolled:
        raise _http(status.HTTP_409_CONFLICT, "Your face is not enrolled yet")
    match = await recognition_service.verify(session, user_id, image_bytes, threshold=threshold)
    if match is None:
        raise _http(status.HTTP_403_FORBIDDEN, "Face does not match the signed-in account")
    return user, match.similarity


async def _match_any(
    session: AsyncSession, image_bytes: bytes, threshold: float | None
) -> tuple[User, float]:
    match = await recognition_service.identify(session, image_bytes, threshold=threshold)
    if match is None:
        raise _http(status.HTTP_404_NOT_FOUND, "Face not recognized")
    user = await _active_user(session, match.user_id)
    if user is None:  # embedding of a removed / inactive user
        raise _http(status.HTTP_404_NOT_FOUND, "User not found")
    return user, match.similarity


async def _scan(caller: AttendanceCaller, session: AsyncSession, form: _Form) -> _Scan:
    cfg = await _tenant_config(session, caller)
    image_bytes = await form.image.read()
    now = _punch_time(caller, form.occurred_at, cfg.attendance.timezone)
    # A personal device is the easiest to spoof with a photo: liveness is
    # always required there; shared screens follow the tenant setting.
    required = caller.kind == CallerKind.self or cfg.kiosk.require_liveness
    liveness = _liveness(image_bytes, required)
    threshold = cfg.recognition.match_threshold
    own_id = caller.self_user_id
    try:
        if own_id is not None:
            user, similarity = await _match_self(session, own_id, image_bytes, threshold)
        else:
            user, similarity = await _match_any(session, image_bytes, threshold)
    except NoFaceDetectedError as exc:
        raise _http(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    schedule = await schedule_service.get_default_schedule(session)
    return _Scan(user=user, similarity=similarity, liveness=liveness, now=now, schedule=schedule)


def _location(schedule: Schedule | None, lat: float | None, lng: float | None) -> dict | None:
    """Geofence in FLAG mode: never blocks, tags out-of-area punches for audit."""
    if lat is None or lng is None:
        return None
    location: dict = {"lat": lat, "lng": lng}
    outside = attendance_service.is_outside_geofence(schedule, location)
    if outside is not None:
        location["outside_geofence"] = outside
    return location


async def _record(
    caller: AttendanceCaller,
    session: AsyncSession,
    scan: _Scan,
    att_type: AttendanceType,
    form: _Form,
) -> Envelope[AttendanceResult]:
    rec = await attendance_service.record(
        session,
        caller.tenant_id,
        scan.user.id,
        att_type=att_type,
        occurred_at=scan.now,
        schedule=scan.schedule,
        location=_location(scan.schedule, form.lat, form.lng),
        liveness_score=scan.liveness,
        device_id=caller.actor if caller.kind == CallerKind.device else None,
        link_id=caller.actor if caller.kind == CallerKind.link else None,
        recorded_by=caller.self_user_id,
    )
    detail = {"user_id": scan.user.id, "status": rec.status.value, "via": caller.kind.value}
    await audit_service.record(
        session,
        action=f"attendance.{att_type.value}",
        actor=caller.actor,
        tenant_id=caller.tenant_id,
        detail=detail,
    )
    await _dispatch_webhook(session, caller, scan, rec)
    return Envelope(
        data=AttendanceResult(
            user_id=scan.user.id,
            full_name=scan.user.full_name,
            similarity=round(scan.similarity, 4),
            attendance=AttendanceOut.model_validate(rec),
        )
    )


async def _dispatch_webhook(
    session: AsyncSession, caller: AttendanceCaller, scan: _Scan, rec: AttendanceRecord
) -> None:
    await webhook_service.dispatch(
        session,
        caller.tenant_id,
        event=f"attendance.{rec.type.value}",
        payload={
            "user_id": scan.user.id,
            "full_name": scan.user.full_name,
            "type": rec.type.value,
            "status": rec.status.value,
            "occurred_at": rec.occurred_at.isoformat(),
            "liveness_score": scan.liveness,
            "via": caller.kind.value,
        },
    )


async def _explicit(
    att_type: AttendanceType,
    form: _Form,
    caller: AttendanceCaller,
    session: AsyncSession,
) -> Envelope[AttendanceResult]:
    scan = await _scan(caller, session, form)
    open_checkin = await get_open_checkin(session, scan.user.id, scan.now)
    if att_type == AttendanceType.check_in and open_checkin is not None:
        raise _http(
            status.HTTP_409_CONFLICT, "Sudah check-in hari ini, silakan check-out terlebih dahulu"
        )
    if att_type == AttendanceType.check_out and open_checkin is None:
        raise _http(status.HTTP_409_CONFLICT, "Belum ada check-in aktif hari ini")
    return await _record(caller, session, scan, att_type, form)


def _form(
    image: UploadFile = File(...),
    occurred_at: datetime | None = Form(default=None),
    lat: float | None = Form(default=None),
    lng: float | None = Form(default=None),
) -> _Form:
    return _Form(image=image, occurred_at=occurred_at, lat=lat, lng=lng)


@router.post("/checkin", response_model=Envelope[AttendanceResult])
async def check_in(
    form: _Form = Depends(_form),
    caller: AttendanceCaller = Depends(get_attendance_caller),
    session: AsyncSession = Depends(get_attendance_db),
) -> Envelope[AttendanceResult]:
    return await _explicit(AttendanceType.check_in, form, caller, session)


@router.post("/checkout", response_model=Envelope[AttendanceResult])
async def check_out(
    form: _Form = Depends(_form),
    caller: AttendanceCaller = Depends(get_attendance_caller),
    session: AsyncSession = Depends(get_attendance_db),
) -> Envelope[AttendanceResult]:
    return await _explicit(AttendanceType.check_out, form, caller, session)


@router.post("/auto", response_model=Envelope[AttendanceResult])
async def auto_attend(
    form: _Form = Depends(_form),
    caller: AttendanceCaller = Depends(get_attendance_caller),
    session: AsyncSession = Depends(get_attendance_db),
) -> Envelope[AttendanceResult]:
    """Touchless: decides check-in vs check-out from today's history and the schedule."""
    scan = await _scan(caller, session, form)
    summary = await today_summary(session, scan.user.id, scan.now)
    try:
        att_type = attendance_service.evaluate_scan(scan.schedule, now=scan.now, **summary)
    except attendance_service.AttendanceRuleError as exc:
        raise _http(status.HTTP_409_CONFLICT, str(exc)) from exc
    return await _record(caller, session, scan, att_type, form)
