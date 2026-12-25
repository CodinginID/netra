"""Integration API for attendance links (API-key authenticated, scope
``attendance:links``).

Lets the client app run attendance links from its own dashboard: create a
reusable punch URL (optionally never expiring), list the tenant's links, get
an active link's url again, and revoke one. Links made here are marked
``source="api"`` with the key's id, so both dashboards show where each link
came from.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import ApiPrincipal, get_api_db, require_scope
from app.api.v1.attendance_links import link_out, reveal_or_http
from app.core.config import settings
from app.schemas import AttendanceLinkCreate, AttendanceLinkCreated, AttendanceLinkOut, Envelope
from app.services import attendance_link_service, audit_service
from app.services.attendance_link_service import LinkOrigin

router = APIRouter(prefix="/integration/attendance-links", tags=["integration"])

ATTENDANCE_LINKS = require_scope("attendance:links")


def _punch_url(request: Request, token: str) -> str:
    """Frontend punch URL. The token sits in the fragment so it never reaches
    a server log or Referer. Needs EMBED_BASE_URL (the SPA origin) in prod."""
    base = (settings.embed_base_url or str(request.base_url)).rstrip("/")
    return f"{base}/attendance#{token}"


@router.post("", response_model=Envelope[AttendanceLinkCreated], status_code=201)
async def create_link(
    payload: AttendanceLinkCreate,
    request: Request,
    principal: ApiPrincipal = Depends(ATTENDANCE_LINKS),
    session: AsyncSession = Depends(get_api_db),
) -> Envelope[AttendanceLinkCreated]:
    """Create a link; the token and URL are returned only here."""
    link, token = await attendance_link_service.create(
        session,
        principal.tenant_id,
        label=payload.label,
        expires_in_days=payload.expires_in_days,
        origin=LinkOrigin.api(principal.key_id),
    )
    await audit_service.record(
        session,
        action="attendance_link.created",
        actor=principal.key_id,
        tenant_id=principal.tenant_id,
        detail={"link_id": link.id, "label": link.label, "source": "api"},
    )
    out = link_out(link).model_dump()
    return Envelope(data=AttendanceLinkCreated(**out, token=token, url=_punch_url(request, token)))


@router.get("", response_model=Envelope[list[AttendanceLinkOut]])
async def list_links(
    principal: ApiPrincipal = Depends(ATTENDANCE_LINKS),
    session: AsyncSession = Depends(get_api_db),
) -> Envelope[list[AttendanceLinkOut]]:
    """Every link of the tenant (dashboard- and API-made), newest first."""
    rows = await attendance_link_service.list_links(session, principal.tenant_id)
    return Envelope(data=[link_out(link, name) for link, name in rows])


@router.get("/{link_id}/token", response_model=Envelope[AttendanceLinkCreated])
async def view_link_token(
    link_id: str,
    request: Request,
    principal: ApiPrincipal = Depends(ATTENDANCE_LINKS),
    session: AsyncSession = Depends(get_api_db),
) -> Envelope[AttendanceLinkCreated]:
    """Get an active link's token and url again (e.g. the stored url was lost)."""
    link, token = await reveal_or_http(session, principal.tenant_id, link_id, principal.key_id)
    out = link_out(link).model_dump()
    return Envelope(data=AttendanceLinkCreated(**out, token=token, url=_punch_url(request, token)))


@router.post("/{link_id}/revoke", response_model=Envelope[AttendanceLinkOut])
async def revoke_link(
    link_id: str,
    principal: ApiPrincipal = Depends(ATTENDANCE_LINKS),
    session: AsyncSession = Depends(get_api_db),
) -> Envelope[AttendanceLinkOut]:
    link = await attendance_link_service.revoke(session, principal.tenant_id, link_id)
    if link is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Link not found")
    await audit_service.record(
        session,
        action="attendance_link.revoked",
        actor=principal.key_id,
        tenant_id=principal.tenant_id,
        detail={"link_id": link.id, "source": "api"},
    )
    return Envelope(data=link_out(link))
