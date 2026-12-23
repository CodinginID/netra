"""Attendance without registered devices: links (1:N in a tenant) and self punches (1:1).

Device tokens are opt-in per tenant; a tenant that never enables them can
still take attendance on a shared screen (link) and on personal devices.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import update

from app.db.session import SessionFactory, _set_tenant
from app.models import AttendanceLink
from tests.test_recognition import (
    ALICE_FACE,
    _create_user,
    _device_token,
    _enroll,
    _grant_consent,
    _onboard,
    _token,
)

BOB_FACE = b"face::bob::v1"


async def _tenant(client: AsyncClient, slug: str) -> dict:
    owner = await _token(client, email="owner@netra.app", password="ownerpass123")
    return await _onboard(client, {"Authorization": f"Bearer {owner}"}, slug)


async def _enrolled(client: AsyncClient, hdr: dict, name: str, ext: str, face: bytes) -> str:
    user_id = await _create_user(client, hdr, name, ext)
    await _grant_consent(client, hdr, user_id)
    await _enroll(client, hdr, user_id, face)
    return user_id


async def _member(client: AsyncClient, hdr: dict, slug: str, name: str) -> tuple[str, dict]:
    """An end user who can sign in; returns (user_id, auth headers)."""
    email = f"{name.lower()}@{slug}.app"
    resp = await client.post(
        "/api/v1/users",
        headers=hdr,
        json={
            "full_name": name,
            "role": "end_user",
            "external_id": f"{name.lower()}-{slug}",
            "email": email,
            "password": "memberpass123",
        },
    )
    assert resp.status_code == 201, resp.text
    token = await _token(client, email=email, password="memberpass123")
    return resp.json()["data"]["id"], {"Authorization": f"Bearer {token}"}


async def _link(client: AsyncClient, hdr: dict, label: str = "Gerbang") -> dict:
    resp = await client.post("/api/v1/attendance-links", headers=hdr, json={"label": label})
    assert resp.status_code == 201, resp.text
    return resp.json()["data"]


async def _punch(client: AsyncClient, headers: dict, face: bytes, **data) -> dict:
    resp = await client.post(
        "/api/v1/attendance/checkin",
        headers=headers,
        data=data,
        files={"image": ("f.jpg", face, "image/jpeg")},
    )
    return {"status": resp.status_code, "body": resp.json()}


@pytest.mark.asyncio
async def test_link_lasts_30_days_and_punches_without_a_device(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "lk-a")
    alice = await _enrolled(client, hdr, "Alice", "alice", ALICE_FACE)
    link = await _link(client, hdr)

    days = (datetime.fromisoformat(link["expires_at"]) - datetime.now(UTC)).days
    assert days in (29, 30)
    assert link["token"].startswith("ntr_att_")

    res = await _punch(client, {"X-Attendance-Link": link["token"]}, ALICE_FACE)
    assert res["status"] == 200, res["body"]
    record = res["body"]["data"]["attendance"]
    assert res["body"]["data"]["user_id"] == alice
    assert record["link_id"] == link["id"]
    assert record["device_id"] is None and record["recorded_by"] is None


@pytest.mark.asyncio
async def test_link_ignores_client_timestamp(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "lk-b")
    await _enrolled(client, hdr, "Alice", "alice", ALICE_FACE)
    link = await _link(client, hdr)

    res = await _punch(
        client,
        {"X-Attendance-Link": link["token"]},
        ALICE_FACE,
        occurred_at="2020-01-01T08:00:00Z",
    )
    assert res["status"] == 200, res["body"]
    assert res["body"]["data"]["attendance"]["occurred_at"].startswith(
        datetime.now(UTC).strftime("%Y")
    )


@pytest.mark.asyncio
async def test_revoked_or_expired_link_is_refused(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "lk-c")
    await _enrolled(client, hdr, "Alice", "alice", ALICE_FACE)
    revoked, expired = await _link(client, hdr, "A"), await _link(client, hdr, "B")

    resp = await client.post(f"/api/v1/attendance-links/{revoked['id']}/revoke", headers=hdr)
    assert resp.status_code == 200 and resp.json()["data"]["revoked_at"] is not None
    async with SessionFactory() as session:
        await _set_tenant(session, None, platform=True)
        await session.execute(
            update(AttendanceLink)
            .where(AttendanceLink.id == expired["id"])
            .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
        )
        await session.commit()

    for link in (revoked, expired):
        res = await _punch(client, {"X-Attendance-Link": link["token"]}, ALICE_FACE)
        assert res["status"] == 401, res["body"]
    assert (await _punch(client, {"X-Attendance-Link": "ntr_att_bogus"}, ALICE_FACE))[
        "status"
    ] == 401


@pytest.mark.asyncio
async def test_current_link_describes_itself(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "lk-d")
    link = await _link(client, hdr, "Gerbang depan")

    resp = await client.get(
        "/api/v1/attendance-links/current", headers={"X-Attendance-Link": link["token"]}
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["label"] == "Gerbang depan"
    assert resp.json()["data"]["tenant_name"] == "Sekolah lk-d"
    listed = (await client.get("/api/v1/attendance-links", headers=hdr)).json()["data"]
    assert [item["id"] for item in listed] == [link["id"]]
    assert "token" not in listed[0]


@pytest.mark.asyncio
async def test_link_only_searches_its_own_tenant(client: AsyncClient, super_admin):
    hdr_a = await _tenant(client, "lk-e")
    hdr_b = await _tenant(client, "lk-f")
    await _enrolled(client, hdr_a, "Alice", "alice", ALICE_FACE)
    link_b = await _link(client, hdr_b)

    res = await _punch(client, {"X-Attendance-Link": link_b["token"]}, ALICE_FACE)
    assert res["status"] == 404, res["body"]


@pytest.mark.asyncio
async def test_member_punches_only_for_themself(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "lk-g")
    await _enrolled(client, hdr, "Alice", "alice", ALICE_FACE)
    bob, bob_hdr = await _member(client, hdr, "lk-g", "Bob")
    await _grant_consent(client, hdr, bob)
    await _enroll(client, hdr, bob, BOB_FACE)

    # Bob holds Alice's photo up to his own phone: refused, never recorded for Alice.
    res = await _punch(client, bob_hdr, ALICE_FACE)
    assert res["status"] == 403, res["body"]

    res = await _punch(client, bob_hdr, BOB_FACE)
    assert res["status"] == 200, res["body"]
    assert res["body"]["data"]["user_id"] == bob
    assert res["body"]["data"]["attendance"]["recorded_by"] == bob


@pytest.mark.asyncio
async def test_member_without_enrolled_face_is_told_so(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "lk-h")
    _, carol_hdr = await _member(client, hdr, "lk-h", "Carol")

    res = await _punch(client, carol_hdr, ALICE_FACE)
    assert res["status"] == 409, res["body"]


@pytest.mark.asyncio
async def test_device_token_refused_once_tenant_disables_it(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "lk-i")
    await _enrolled(client, hdr, "Alice", "alice", ALICE_FACE)
    device = await _device_token(client, hdr)  # enables the toggle first

    cfg = (await client.get("/api/v1/tenants/me/config", headers=hdr)).json()["data"]
    cfg["kiosk"]["device_tokens_enabled"] = False
    assert (await client.put("/api/v1/tenants/me/config", headers=hdr, json=cfg)).status_code == 200

    res = await _punch(client, {"X-Device-Token": device}, ALICE_FACE)
    assert res["status"] == 403, res["body"]
    resp = await client.post("/api/v1/devices", headers=hdr, json={"name": "Baru"})
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_punch_without_credentials_is_401(client: AsyncClient, super_admin):
    res = await _punch(client, {}, ALICE_FACE)
    assert res["status"] == 401, res["body"]
