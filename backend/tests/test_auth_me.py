"""GET /auth/me: the signed-in user's own name, never anyone else's."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import update

from app.db.session import SessionFactory, _set_tenant
from app.models import User


async def _login(client: AsyncClient) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/login", json={"email": "owner@netra.app", "password": "ownerpass123"}
    )
    return {"Authorization": f"Bearer {resp.json()['data']['access_token']}"}


@pytest.mark.asyncio
async def test_me_returns_own_profile(client: AsyncClient, super_admin):
    resp = await client.get("/api/v1/auth/me", headers=await _login(client))
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"] == {
        "id": super_admin.id,
        "full_name": "Platform Owner",
        "email": "owner@netra.app",
        "role": "super_admin",
    }


@pytest.mark.asyncio
async def test_me_needs_a_live_account(client: AsyncClient, super_admin):
    assert (await client.get("/api/v1/auth/me")).status_code == 401
    headers = await _login(client)
    async with SessionFactory() as s:
        await _set_tenant(s, None, platform=True)
        await s.execute(update(User).where(User.id == super_admin.id).values(is_active=False))
        await s.commit()
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 401
