"""Attendance links router — tenant admins make, list and revoke punch links.

``GET /attendance-links/current`` is the only route a link holder calls: the
punch screen reads the label and tenant name to show before the first scan.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.attendance_auth import attendance_link_scheme
from app.api.deps import Principal, get_db, get_db_unscoped, require_tenant_admin, tenant_id_of
from app.models import AttendanceLink
from app.schemas import (
    AttendanceLinkCreate,
    AttendanceLinkCreated,
    AttendanceLinkInfo,
    AttendanceLinkOut,
    Envelope,
)
from app.services import attendance_link_service, audit_service
from app.services.attendance_link_service import LinkInvalidError, LinkOrigin, LinkTokenLostError

router = APIRouter(prefix="/attendance-links", tags=["attendance-links"])


def link_out(link: AttendanceLink, created_by_name: str | None = None) -> AttendanceLinkOut:
    out = AttendanceLinkOut.model_validate(link)
    return out.model_copy(update={"created_by_name": created_by_name})


async def reveal_or_http(
    session: AsyncSession, tenant_id: str, link_id: str, actor: str
) -> tuple[AttendanceLink, str]:
    """Active link + plaintext token to copy again; audited. 404 when not this
    tenant's link, 409 when revoked/expired or made before copies were kept."""
    try:
        link, token = await attendance_link_service.reveal(session, tenant_id, link_id)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (LinkInvalidError, LinkTokenLostError) as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    await audit_service.record(
        session,
        action="attendance_link.token_viewed",
        actor=actor,
        tenant_id=tenant_id,
        detail={"link_id": link.id},
    )
    return link, token


@router.post("", response_model=Envelope[AttendanceLinkCreated], status_code=201)
async def create_link(
    payload: AttendanceLinkCreate,
    principal: Principal = Depends(require_tenant_admin),
    session: AsyncSession = Depends(get_db),
) -> Envelope[AttendanceLinkCreated]:
    """Create a link; the plaintext token is returned only here."""
    tenant_id = tenant_id_of(principal)
    link, token = await attendance_link_service.create(
        session,
        tenant_id,
        label=payload.label,
        expires_in_days=payload.expires_in_days,
        origin=LinkOrigin.dashboard(principal.subject),
    )
    await audit_service.record(
        session,
        action="attendance_link.created",
        actor=principal.subject,
        tenant_id=tenant_id,
        detail={"link_id": link.id, "label": link.label, "source": "dashboard"},
    )
    out = AttendanceLinkOut.model_validate(link).model_dump()
    return Envelope(data=AttendanceLinkCreated(**out, token=token))


@router.get("", response_model=Envelope[list[AttendanceLinkOut]])
async def list_links(
    principal: Principal = Depends(require_tenant_admin),
    session: AsyncSession = Depends(get_db),
) -> Envelope[list[AttendanceLinkOut]]:
    rows = await attendance_link_service.list_links(session, tenant_id_of(principal))
    return Envelope(data=[link_out(link, name) for link, name in rows])


@router.get("/{link_id}/token", response_model=Envelope[AttendanceLinkCreated])
async def view_link_token(
    link_id: str,
    principal: Principal = Depends(require_tenant_admin),
    session: AsyncSession = Depends(get_db),
) -> Envelope[AttendanceLinkCreated]:
    """Copy an active link again (every view is audited)."""
    tenant_id = tenant_id_of(principal)
    link, token = await reveal_or_http(session, tenant_id, link_id, principal.subject)
    return Envelope(data=AttendanceLinkCreated(**link_out(link).model_dump(), token=token))


@router.post("/{link_id}/revoke", response_model=Envelope[AttendanceLinkOut])
async def revoke_link(
    link_id: str,
    principal: Principal = Depends(require_tenant_admin),
    session: AsyncSession = Depends(get_db),
) -> Envelope[AttendanceLinkOut]:
    tenant_id = tenant_id_of(principal)
    link = await attendance_link_service.revoke(session, tenant_id, link_id)
    if link is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Link not found")
    await audit_service.record(
        session,
        action="attendance_link.revoked",
        actor=principal.subject,
        tenant_id=tenant_id,
        detail={"link_id": link.id},
    )
    return Envelope(data=AttendanceLinkOut.model_validate(link))


@router.get("/current", response_model=Envelope[AttendanceLinkInfo])
async def current_link(
    link_token: str | None = Depends(attendance_link_scheme),
    session: AsyncSession = Depends(get_db_unscoped),
) -> Envelope[AttendanceLinkInfo]:
    """Describe the link sent in ``X-Attendance-Link`` (401 if unusable)."""
    if not link_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing X-Attendance-Link header"
        )
    try:
        link = await attendance_link_service.resolve(session, link_token, touch=False)
    except LinkInvalidError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    return Envelope(
        data=AttendanceLinkInfo(
            label=link.label, tenant_name=link.tenant_name, expires_at=link.expires_at
        )
    )
