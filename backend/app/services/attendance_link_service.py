"""Attendance links — shareable, expiring punch URLs scoped to one tenant.

A link replaces the registered kiosk device: a tenant admin (dashboard) or
the client app (integration API key) creates it, the URL is opened on any
screen, and everyone in the tenant can punch there. Links may never expire;
each records where it was made. Lookup uses the token hash; an encrypted copy
lets an active link be copied again (``reveal``).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import generate_attendance_link_token, hash_attendance_link_token
from app.models import ApiKey, AttendanceLink, Tenant, TenantStatus, User


class LinkInvalidError(Exception):
    """Unknown, revoked or expired link — or its tenant is no longer active."""


class LinkTokenLostError(Exception):
    """The link predates encrypted copies, so its token cannot be shown again."""


@dataclass(frozen=True)
class ResolvedLink:
    link_id: str
    tenant_id: str
    tenant_name: str
    label: str
    expires_at: datetime | None


@dataclass(frozen=True)
class LinkOrigin:
    """Who makes a link: a dashboard user or an integration API key."""

    source: str  # "dashboard" | "api"
    created_by: str | None = None
    api_key_id: str | None = None

    @classmethod
    def dashboard(cls, user_id: str) -> LinkOrigin:
        return cls(source="dashboard", created_by=user_id)

    @classmethod
    def api(cls, api_key_id: str) -> LinkOrigin:
        return cls(source="api", api_key_id=api_key_id)


async def create(
    session: AsyncSession,
    tenant_id: str,
    *,
    label: str,
    expires_in_days: int | None,
    origin: LinkOrigin,
) -> tuple[AttendanceLink, str]:
    """Create a link (``expires_in_days=None`` never expires); return it with
    the plaintext token (stored only encrypted)."""
    token = generate_attendance_link_token()
    expires_at = (
        None if expires_in_days is None else datetime.now(UTC) + timedelta(days=expires_in_days)
    )
    link = AttendanceLink(
        tenant_id=tenant_id,
        label=label.strip(),
        token_hash=hash_attendance_link_token(token),
        token_encrypted=token,
        expires_at=expires_at,
        created_by=origin.created_by,
        source=origin.source,
        api_key_id=origin.api_key_id,
    )
    session.add(link)
    await session.flush()
    return link, token


async def list_links(
    session: AsyncSession, tenant_id: str
) -> list[tuple[AttendanceLink, str | None]]:
    """The tenant's links, newest first, each with a readable creator name
    (the admin's name, or the API key's name for links the client app made)."""
    rows = await session.execute(
        select(AttendanceLink, User.full_name, ApiKey.name)
        .outerjoin(User, User.id == AttendanceLink.created_by)
        .outerjoin(ApiKey, ApiKey.id == AttendanceLink.api_key_id)
        .where(AttendanceLink.tenant_id == tenant_id)
        .order_by(AttendanceLink.created_at.desc())
    )
    return [
        (link, key_name if link.source == "api" else user_name)
        for link, user_name, key_name in rows
    ]


def _is_active(link: AttendanceLink, now: datetime) -> bool:
    if link.revoked_at is not None:
        return False
    return link.expires_at is None or link.expires_at > now


async def reveal(session: AsyncSession, tenant_id: str, link_id: str) -> tuple[AttendanceLink, str]:
    """An active link of this tenant with its plaintext token, to copy again.

    Raises LookupError (not this tenant's link), LinkInvalidError (revoked or
    expired) or LinkTokenLostError (made before encrypted copies existed).
    """
    link = (
        await session.execute(
            select(AttendanceLink).where(
                AttendanceLink.id == link_id, AttendanceLink.tenant_id == tenant_id
            )
        )
    ).scalar_one_or_none()
    if link is None:
        raise LookupError("Link not found")
    if not _is_active(link, datetime.now(UTC)):
        raise LinkInvalidError("Attendance link expired or revoked")
    if link.token_encrypted is None:
        raise LinkTokenLostError("This link was made before links could be copied again")
    return link, link.token_encrypted


async def revoke(session: AsyncSession, tenant_id: str, link_id: str) -> AttendanceLink | None:
    """Revoke a link (idempotent). None when it is not this tenant's link."""
    link = (
        await session.execute(
            select(AttendanceLink).where(
                AttendanceLink.id == link_id, AttendanceLink.tenant_id == tenant_id
            )
        )
    ).scalar_one_or_none()
    if link is not None and link.revoked_at is None:
        link.revoked_at = datetime.now(UTC)
        await session.flush()
    return link


async def resolve(session: AsyncSession, token: str, *, touch: bool) -> ResolvedLink:
    """Look a link up by token on a platform-context session.

    The tenant is unknown until the row is found, so the caller's session must
    hold the platform grant. ``touch`` records the use as a heartbeat.
    """
    row = (
        await session.execute(
            select(AttendanceLink, Tenant)
            .join(Tenant, Tenant.id == AttendanceLink.tenant_id)
            .where(AttendanceLink.token_hash == hash_attendance_link_token(token))
        )
    ).first()
    if row is None:
        raise LinkInvalidError("Invalid attendance link")
    link, tenant = row
    now = datetime.now(UTC)
    if not _is_active(link, now):
        raise LinkInvalidError("Attendance link expired or revoked")
    if tenant.deleted_at is not None or tenant.status != TenantStatus.active:
        raise LinkInvalidError("Attendance link expired or revoked")
    if touch:
        link.last_used_at = now
    return ResolvedLink(
        link_id=link.id,
        tenant_id=link.tenant_id,
        tenant_name=tenant.name,
        label=link.label,
        expires_at=link.expires_at,
    )
