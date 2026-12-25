"""Aggregate all v1 routers."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    api_keys,
    attendance,
    attendance_links,
    attendance_punch,
    auth,
    billing,
    consent,
    demo_requests,
    devices,
    embed,
    enrollment,
    health,
    integration,
    integration_links,
    onboarding,
    reports,
    schedules,
    tenant_reset,
    tenants,
    trash,
    users,
    webhooks,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(tenants.router)
api_router.include_router(tenant_reset.router)
api_router.include_router(onboarding.router)
api_router.include_router(users.router)
api_router.include_router(consent.router)
api_router.include_router(devices.router)
api_router.include_router(schedules.router)
api_router.include_router(enrollment.router)
api_router.include_router(attendance_punch.router)
api_router.include_router(attendance.router)
api_router.include_router(attendance_links.router)
api_router.include_router(reports.router)
api_router.include_router(webhooks.router)
api_router.include_router(api_keys.router)
api_router.include_router(integration.router)
api_router.include_router(integration_links.router)
api_router.include_router(embed.router)
api_router.include_router(trash.router)
api_router.include_router(billing.router)
api_router.include_router(demo_requests.router)
