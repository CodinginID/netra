"""Attendance links from the client app: /integration/attendance-links
(X-API-Key, scope attendance:links), permanent links and link provenance.
"""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import update

from app.db.session import SessionFactory, _set_tenant
from app.models import AttendanceLink
from tests.test_attendance_links import _enrolled, _punch, _tenant
from tests.test_recognition import ALICE_FACE

BASE = "/api/v1/integration/attendance-links"


async def _key(client: AsyncClient, hdr: dict, scopes: list[str]) -> dict:
    resp = await client.post(
        "/api/v1/api-keys", headers=hdr, json={"name": "HR App", "scopes": scopes}
    )
    assert resp.status_code == 201, resp.text
    return {"X-API-Key": resp.json()["data"]["key"]}


async def _api_link(client: AsyncClient, api: dict, **body) -> dict:
    resp = await client.post(BASE, headers=api, json={"label": "Lobi", **body})
    assert resp.status_code == 201, resp.text
    return resp.json()["data"]


@pytest.mark.asyncio
async def test_client_app_makes_a_permanent_reusable_link(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "il-a")
    alice = await _enrolled(client, hdr, "Alice", "alice", ALICE_FACE)
    api = await _key(client, hdr, ["attendance:links"])

    link = await _api_link(client, api, expires_in_days=None)
    assert link["expires_at"] is None
    assert link["source"] == "api" and link["api_key_id"]
    assert link["url"].endswith(f"/attendance#{link['token']}")

    res = await _punch(client, {"X-Attendance-Link": link["token"]}, ALICE_FACE)
    assert res["status"] == 200, res["body"]
    assert res["body"]["data"]["user_id"] == alice
    out = await client.post(  # same link again: reusable
        "/api/v1/attendance/checkout",
        headers={"X-Attendance-Link": link["token"]},
        files={"image": ("f.jpg", ALICE_FACE, "image/jpeg")},
    )
    assert out.status_code == 200, out.text

    info = await client.get(
        "/api/v1/attendance-links/current", headers={"X-Attendance-Link": link["token"]}
    )
    assert info.status_code == 200 and info.json()["data"]["expires_at"] is None


@pytest.mark.asyncio
async def test_both_dashboards_see_where_each_link_came_from(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "il-b")
    api = await _key(client, hdr, ["attendance:links"])
    await _api_link(client, api, label="Dari aplikasi")
    resp = await client.post(
        "/api/v1/attendance-links", headers=hdr, json={"label": "Dari dashboard"}
    )
    assert resp.status_code == 201, resp.text

    for headers, url in ((hdr, "/api/v1/attendance-links"), (api, BASE)):
        rows = (await client.get(url, headers=headers)).json()["data"]
        by_label = {r["label"]: r for r in rows}
        assert by_label["Dari aplikasi"]["source"] == "api"
        assert by_label["Dari aplikasi"]["created_by_name"] == "HR App"
        assert by_label["Dari dashboard"]["source"] == "dashboard"
        assert by_label["Dari dashboard"]["api_key_id"] is None


@pytest.mark.asyncio
async def test_client_app_revokes_a_link(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "il-c")
    await _enrolled(client, hdr, "Alice", "alice", ALICE_FACE)
    api = await _key(client, hdr, ["attendance:links"])
    link = await _api_link(client, api)

    resp = await client.post(f"{BASE}/{link['id']}/revoke", headers=api)
    assert resp.status_code == 200 and resp.json()["data"]["revoked_at"]
    res = await _punch(client, {"X-Attendance-Link": link["token"]}, ALICE_FACE)
    assert res["status"] == 401, res["body"]


@pytest.mark.asyncio
async def test_key_needs_the_links_scope_and_stays_in_its_tenant(client: AsyncClient, super_admin):
    hdr_a = await _tenant(client, "il-d")
    hdr_b = await _tenant(client, "il-e")
    no_scope = await _key(client, hdr_a, ["attendance:read"])
    resp = await client.post(BASE, headers=no_scope, json={"label": "x"})
    assert resp.status_code == 403, resp.text

    api_a = await _key(client, hdr_a, ["attendance:links"])
    link_a = await _api_link(client, api_a)
    api_b = await _key(client, hdr_b, ["attendance:links"])
    assert (await client.get(BASE, headers=api_b)).json()["data"] == []
    resp = await client.post(f"{BASE}/{link_a['id']}/revoke", headers=api_b)
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_active_link_can_be_copied_again(client: AsyncClient, super_admin):
    hdr = await _tenant(client, "il-f")
    api = await _key(client, hdr, ["attendance:links"])
    link = await _api_link(client, api, expires_in_days=None)

    dash = await client.get(f"/api/v1/attendance-links/{link['id']}/token", headers=hdr)
    assert dash.status_code == 200, dash.text
    assert dash.json()["data"]["token"] == link["token"]
    again = await client.get(f"{BASE}/{link['id']}/token", headers=api)
    assert again.status_code == 200, again.text
    assert again.json()["data"]["url"] == link["url"]
    rows = (await client.get(BASE, headers=api)).json()["data"]
    assert rows[0]["token_available"] is True

    await client.post(f"{BASE}/{link['id']}/revoke", headers=api)
    gone = await client.get(f"/api/v1/attendance-links/{link['id']}/token", headers=hdr)
    assert gone.status_code == 409, gone.text


@pytest.mark.asyncio
async def test_old_link_without_copy_and_other_tenant_are_refused(client: AsyncClient, super_admin):
    hdr_a = await _tenant(client, "il-g")
    hdr_b = await _tenant(client, "il-h")
    resp = await client.post("/api/v1/attendance-links", headers=hdr_a, json={"label": "Lama"})
    link = resp.json()["data"]
    async with SessionFactory() as session:  # a link made before copies were kept
        await _set_tenant(session, None, platform=True)
        await session.execute(
            update(AttendanceLink)
            .where(AttendanceLink.id == link["id"])
            .values(token_encrypted=None)
        )
        await session.commit()

    lost = await client.get(f"/api/v1/attendance-links/{link['id']}/token", headers=hdr_a)
    assert lost.status_code == 409, lost.text
    assert "copied again" in lost.text
    other = await client.get(f"/api/v1/attendance-links/{link['id']}/token", headers=hdr_b)
    assert other.status_code == 404, other.text
