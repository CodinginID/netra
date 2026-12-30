"""GET /reports/attendance/trend: each day is measured against its own headcount."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import update

from app.db.session import SessionFactory, _set_tenant
from app.models import AttendanceStatus, AttendanceType, User
from tests.test_reports import _onboard, _seed_record, _seed_user, _tenant_id, _token

URL = "/api/v1/reports/attendance/trend"


async def _member(tid: str, name: str, created: datetime, deleted: datetime | None = None) -> str:
    uid = await _seed_user(tid, name, name.lower())
    async with SessionFactory() as s:
        await _set_tenant(s, tid)
        await s.execute(
            update(User).where(User.id == uid).values(created_at=created, deleted_at=deleted)
        )
        await s.commit()
    return uid


async def _check_in(tid: str, uid: str, at: datetime) -> None:
    await _seed_record(
        tid, uid, att_type=AttendanceType.check_in, status=AttendanceStatus.on_time, occurred_at=at
    )


@pytest.mark.asyncio
async def test_trend_uses_headcount_of_each_day(client: AsyncClient, super_admin):
    owner = await _token(client, email="owner@netra.app", password="ownerpass123")
    hdr = await _onboard(client, {"Authorization": f"Bearer {owner}"}, "trend-a")
    other = await _onboard(client, {"Authorization": f"Bearer {owner}"}, "trend-b")
    tid = await _tenant_id("trend-a")
    old = datetime(2026, 1, 1, tzinfo=UTC)
    alice = await _member(tid, "Alice", old)
    await _member(tid, "Leaver", old, deleted=datetime(2026, 6, 11, 5, tzinfo=UTC))
    await _member(tid, "Joiner", datetime(2026, 6, 12, 5, tzinfo=UTC))
    # 06:30 in Jakarta is still the previous day in UTC; it must count locally.
    await _check_in(tid, alice, datetime(2026, 6, 9, 23, 30, tzinfo=UTC))
    await _check_in(tid, alice, datetime(2026, 6, 10, 2, 0, tzinfo=UTC))

    params = {"from": "2026-06-10", "to": "2026-06-12"}
    resp = await client.get(URL, headers=hdr, params=params)
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"] == [
        {"date": "2026-06-10", "present": 1, "total": 2},
        {"date": "2026-06-11", "present": 0, "total": 1},
        {"date": "2026-06-12", "present": 0, "total": 2},
    ]
    isolated = (await client.get(URL, headers=other, params=params)).json()["data"]
    assert [(d["present"], d["total"]) for d in isolated] == [(0, 0)] * 3


@pytest.mark.asyncio
async def test_trend_rejects_bad_ranges(client: AsyncClient, super_admin):
    owner = await _token(client, email="owner@netra.app", password="ownerpass123")
    hdr = await _onboard(client, {"Authorization": f"Bearer {owner}"}, "trend-c")
    for start, end in (("2026-06-12", "2026-06-10"), ("2026-01-01", "2026-06-10")):
        resp = await client.get(URL, headers=hdr, params={"from": start, "to": end})
        assert resp.status_code == 422
