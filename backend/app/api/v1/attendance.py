"""Attendance records: list, soft-delete, trash and restore (staff only).

Punches (check-in / check-out / auto) live in ``attendance_punch``.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import Principal, get_db, require_staff
from app.models import AttendanceRecord
from app.schemas import AttendanceOut, Envelope
from app.services import audit_service
from app.services.soft_delete import restore as soft_restore
from app.services.soft_delete import soft_delete

router = APIRouter(prefix="/attendance", tags=["attendance"])


@router.get("", response_model=Envelope[dict])
async def list_attendance(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=1000),
    user_id: str | None = None,
    principal: Principal = Depends(require_staff),
    session: AsyncSession = Depends(get_db),
) -> Envelope[dict]:
    base = select(AttendanceRecord).where(
        AttendanceRecord.deleted_at.is_(None),
        AttendanceRecord.tenant_id == principal.tenant_id,
    )
    if user_id is not None:
        base = base.where(AttendanceRecord.user_id == user_id)

    count_stmt = select(func.count(AttendanceRecord.id)).where(
        AttendanceRecord.deleted_at.is_(None),
        AttendanceRecord.tenant_id == principal.tenant_id,
    )
    if user_id is not None:
        count_stmt = count_stmt.where(AttendanceRecord.user_id == user_id)
    total = (await session.execute(count_stmt)).scalar() or 0

    offset = (page - 1) * limit
    items_result = await session.execute(
        base.order_by(AttendanceRecord.occurred_at.desc()).offset(offset).limit(limit)
    )
    items = [AttendanceOut.model_validate(r) for r in items_result.scalars()]
    pages = (total + limit - 1) // limit if total > 0 else 0
    return Envelope(
        data={"items": items, "total": total, "page": page, "limit": limit, "pages": pages}
    )


@router.delete("/{record_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_attendance_record(
    record_id: str,
    principal: Principal = Depends(require_staff),
    session: AsyncSession = Depends(get_db),
) -> None:
    """Soft-delete an attendance record (moves to trash)."""
    record = await session.get(AttendanceRecord, record_id)
    if record is None or record.tenant_id != principal.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attendance record not found or already deleted",
        )
    if not await soft_delete(session, AttendanceRecord, record_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attendance record not found or already deleted",
        )
    await audit_service.record(
        session,
        action="attendance.deleted",
        actor=principal.subject,
        tenant_id=principal.tenant_id,
        detail={"record_id": record_id},
    )


@router.get("/trash", response_model=Envelope[list[AttendanceOut]])
async def list_deleted_attendance(
    principal: Principal = Depends(require_staff),
    session: AsyncSession = Depends(get_db),
) -> Envelope[list[AttendanceOut]]:
    """List soft-deleted attendance records (recycle bin)."""
    result = await session.execute(
        select(AttendanceRecord)
        .where(
            AttendanceRecord.deleted_at.isnot(None),
            AttendanceRecord.tenant_id == principal.tenant_id,
        )
        .order_by(AttendanceRecord.deleted_at.desc())
    )
    return Envelope(data=[AttendanceOut.model_validate(r) for r in result.scalars()])


@router.post("/{record_id}/restore", response_model=Envelope[AttendanceOut])
async def restore_attendance_record(
    record_id: str,
    principal: Principal = Depends(require_staff),
    session: AsyncSession = Depends(get_db),
) -> Envelope[AttendanceOut]:
    """Restore a soft-deleted attendance record."""
    restored = await soft_restore(session, AttendanceRecord, record_id)
    if not restored:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Record not found or not deleted"
        )
    record = (
        await session.execute(
            select(AttendanceRecord).where(
                AttendanceRecord.id == record_id,
                AttendanceRecord.tenant_id == principal.tenant_id,
            )
        )
    ).scalar_one()
    await audit_service.record(
        session,
        action="attendance.restored",
        actor=principal.subject,
        tenant_id=principal.tenant_id,
        detail={"record_id": record_id},
    )
    return Envelope(data=AttendanceOut.model_validate(record))
