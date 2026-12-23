"""Per-day attendance facts the punch rules need (tenant-local calendar day)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta, tzinfo
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AttendanceRecord, AttendanceType


def to_tenant_local(when: datetime, tz_name: str) -> datetime:
    """Schedule windows and late/early status are evaluated in the tenant's local
    time; occurred_at is stored as this (timezone-aware) local instant. A naive
    timestamp is taken as already tenant-local."""
    try:
        tz: tzinfo = ZoneInfo(tz_name)
    except Exception:  # unknown tz string → fall back to UTC
        tz = UTC
    return when.replace(tzinfo=tz) if when.tzinfo is None else when.astimezone(tz)


async def today_summary(
    session: AsyncSession,
    user_id: str,
    now_local: datetime,
) -> dict:
    """Today's (tenant-local day) attendance flags for a user.

    Returns has_checkin / has_checkout / last_record_at so the rule engine can
    enforce one-in-one-out, cooldown, and schedule windows.
    """
    day_start = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    day_end = day_start + timedelta(days=1)
    rows = (
        await session.execute(
            select(AttendanceRecord.type, AttendanceRecord.occurred_at).where(
                AttendanceRecord.user_id == user_id,
                AttendanceRecord.occurred_at >= day_start,
                AttendanceRecord.occurred_at < day_end,
            )
        )
    ).all()
    return {
        "has_checkin": any(t == AttendanceType.check_in for t, _ in rows),
        "has_checkout": any(t == AttendanceType.check_out for t, _ in rows),
        "last_record_at": max((ts for _, ts in rows), default=None),
    }


async def get_open_checkin(
    session: AsyncSession,
    user_id: str,
    now: datetime,
) -> AttendanceRecord | None:
    """Return the user's last check-in today if no subsequent check-out exists, else None.

    ``now`` is tenant-local, so "today" is the tenant's calendar day.
    """
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(days=1)

    last_checkin = (
        await session.execute(
            select(AttendanceRecord)
            .where(
                AttendanceRecord.user_id == user_id,
                AttendanceRecord.type == AttendanceType.check_in,
                AttendanceRecord.occurred_at >= today_start,
                AttendanceRecord.occurred_at < today_end,
            )
            .order_by(AttendanceRecord.occurred_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    if last_checkin is None:
        return None

    had_checkout = (
        await session.execute(
            select(AttendanceRecord.id)
            .where(
                AttendanceRecord.user_id == user_id,
                AttendanceRecord.type == AttendanceType.check_out,
                AttendanceRecord.occurred_at > last_checkin.occurred_at,
            )
            .limit(1)
        )
    ).scalar_one_or_none()

    return None if had_checkout is not None else last_checkin
