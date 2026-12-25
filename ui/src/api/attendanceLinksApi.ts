import { apiFetch } from '@/api/adminApi'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export const DEFAULT_LINK_DAYS = 30

/** `null` expiry = the link never expires (still revocable). */
export type LinkExpiryDays = number | null

export interface AttendanceLink {
  id: string
  label: string
  expires_at: string | null
  revoked_at: string | null
  last_used_at: string | null
  created_at: string
  /** Made by a tenant admin here, or by the client app with an API key. */
  source: 'dashboard' | 'api'
  api_key_id: string | null
  /** Admin's name or API key's name; null if that user/key is gone. */
  created_by_name: string | null
  /** False for links made before copies were kept: they can't be copied again. */
  token_available: boolean
}

/** Carries the token: returned on creation and when copied again. */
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
  body: { label: string; expires_in_days: LinkExpiryDays },
): Promise<AttendanceLinkCreated> {
  return apiFetch<AttendanceLinkCreated>(`${API_BASE}/attendance-links`, token, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** Read an active link's token again (audited server-side). */
export function revealAttendanceLink(token: string, id: string): Promise<AttendanceLinkCreated> {
  return apiFetch<AttendanceLinkCreated>(`${API_BASE}/attendance-links/${id}/token`, token)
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

/**
 * Full punch URL for a link token; the token stays in the fragment.
 * `/attendance` is the address client apps already use; `/absen` still works.
 */
export function attendanceLinkUrl(token: string): string {
  return `${window.location.origin}/attendance#${encodeURIComponent(token)}`
}

export function linkState(link: AttendanceLink, now = Date.now()): 'active' | 'expired' | 'revoked' {
  if (link.revoked_at) return 'revoked'
  if (!link.expires_at) return 'active'
  return new Date(link.expires_at).getTime() <= now ? 'expired' : 'active'
}
