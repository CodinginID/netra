import { apiFetch } from '@/api/adminApi'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export const DEFAULT_LINK_DAYS = 30

export interface AttendanceLink {
  id: string
  label: string
  expires_at: string
  revoked_at: string | null
  last_used_at: string | null
  created_at: string
}

/** Returned once on creation — the only time the token is readable. */
export interface AttendanceLinkCreated extends AttendanceLink {
  token: string
}

/** Subset of the tenant config this feature reads and writes. */
export interface TenantConfig {
  kiosk: { device_tokens_enabled: boolean } & Record<string, unknown>
  [section: string]: unknown
}

export function listAttendanceLinks(token: string): Promise<AttendanceLink[]> {
  return apiFetch<AttendanceLink[]>(`${API_BASE}/attendance-links`, token)
}

export function createAttendanceLink(
  token: string,
  body: { label: string; expires_in_days: number },
): Promise<AttendanceLinkCreated> {
  return apiFetch<AttendanceLinkCreated>(`${API_BASE}/attendance-links`, token, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function revokeAttendanceLink(token: string, id: string): Promise<AttendanceLink> {
  return apiFetch<AttendanceLink>(`${API_BASE}/attendance-links/${id}/revoke`, token, {
    method: 'POST',
  })
}

export function getTenantConfig(token: string): Promise<TenantConfig> {
  return apiFetch<TenantConfig>(`${API_BASE}/tenants/me/config`, token)
}

export function putTenantConfig(token: string, config: TenantConfig): Promise<TenantConfig> {
  return apiFetch<TenantConfig>(`${API_BASE}/tenants/me/config`, token, {
    method: 'PUT',
    body: JSON.stringify(config),
  })
}

/** Full punch URL for a link token; the token stays in the fragment. */
export function attendanceLinkUrl(token: string): string {
  return `${window.location.origin}/absen#${encodeURIComponent(token)}`
}

export function linkState(link: AttendanceLink, now = Date.now()): 'active' | 'expired' | 'revoked' {
  if (link.revoked_at) return 'revoked'
  return new Date(link.expires_at).getTime() <= now ? 'expired' : 'active'
}
