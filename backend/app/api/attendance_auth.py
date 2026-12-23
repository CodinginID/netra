"""Who is punching: resolve the caller of the attendance endpoints.

Three credentials, none of which needs a registered device:

* ``X-Attendance-Link`` — shared screen opened from an admin-made link. Face
  search covers the link's tenant (1:N); anyone in it may punch.
* ``Authorization: Bearer <JWT>`` — a logged-in user punching for themself.
  The face must belong to that user (1:1).
* ``X-Device-Token`` — legacy registered kiosk (1:N). Accepted only while the
  tenant keeps ``kiosk.device_tokens_enabled`` on (checked by the punch flow,
  which already loads the tenant config).

The link is tried first, then the user, then the device.
"""

from __future__ import annotations

import enum
from collections.abc import AsyncIterator
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import bearer_scheme, device_token_scheme, get_device_principal, get_principal
from app.core.logging import tenant_id_ctx
from app.db.session import SessionFactory, _set_tenant
from app.models import Role
from app.services import attendance_link_service
from app.services.attendance_link_service import LinkInvalidError

attendance_link_scheme = APIKeyHeader(
    name="X-Attendance-Link",
    auto_error=False,
    description="Attendance link token (ntr_att_…) from a link made by a tenant admin.",
)

#: Roles that belong to a tenant and may punch for themselves.
SELF_PUNCH_ROLES = frozenset({Role.end_user, Role.supervisor, Role.tenant_admin})


class CallerKind(str, enum.Enum):
    link = "link"
    self = "self"
    device = "device"


@dataclass(frozen=True)
class AttendanceCaller:
    kind: CallerKind
    tenant_id: str
    #: Audit actor: link id, user id or device id.
    actor: str

    @property
    def self_user_id(self) -> str | None:
        """Set only for self punches — the one user the face must match."""
        return self.actor if self.kind == CallerKind.self else None


async def _from_link(token: str) -> AttendanceCaller:
    async with SessionFactory() as session:
        # Platform context: the tenant is unknown until the link's row is found.
        await _set_tenant(session, None, platform=True)
        try:
            link = await attendance_link_service.resolve(session, token, touch=True)
        except LinkInvalidError as exc:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
        await session.commit()
    return AttendanceCaller(kind=CallerKind.link, tenant_id=link.tenant_id, actor=link.link_id)


async def _from_user(credentials: HTTPAuthorizationCredentials) -> AttendanceCaller:
    principal = await get_principal(credentials)
    if principal.role not in SELF_PUNCH_ROLES or principal.tenant_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only members of a tenant can record their own attendance",
        )
    return AttendanceCaller(
        kind=CallerKind.self, tenant_id=principal.tenant_id, actor=principal.subject
    )


async def get_attendance_caller(
    link_token: str | None = Depends(attendance_link_scheme),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    device_token: str | None = Depends(device_token_scheme),
) -> AttendanceCaller:
    if link_token:
        caller = await _from_link(link_token)
    elif credentials is not None:
        caller = await _from_user(credentials)
    elif device_token:
        device = await get_device_principal(device_token)
        caller = AttendanceCaller(
            kind=CallerKind.device, tenant_id=str(device.tenant_id), actor=device.subject
        )
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing credentials: open an attendance link or sign in",
        )
    tenant_id_ctx.set(caller.tenant_id)
    return caller


async def get_attendance_db(
    caller: AttendanceCaller = Depends(get_attendance_caller),
) -> AsyncIterator[AsyncSession]:
    """Tenant-bound (RLS-scoped) session for the resolved caller."""
    async with SessionFactory() as session:
        await _set_tenant(session, caller.tenant_id)
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
