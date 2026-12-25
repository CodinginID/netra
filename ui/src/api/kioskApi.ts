import { apiErrorMessage } from '@/api/apiError'
import { t } from '@/store/i18nStore'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export interface AttendanceOut {
  id: string
  user_id: string
  type: 'check_in' | 'check_out'
  status: 'on_time' | 'late' | 'early_leave'
  occurred_at: string
}

export interface AttendanceResult {
  user_id: string
  full_name: string
  similarity: number
  attendance: AttendanceOut
}

export interface Coords {
  lat: number
  lng: number
}

/**
 * Who is punching. A link (shared screen) and a device (legacy kiosk) can
 * record anyone in the tenant; a signed-in user only themself.
 */
export type PunchCredential =
  | { kind: 'link'; token: string }
  | { kind: 'device'; token: string }
  | { kind: 'user'; accessToken: string }

function credentialHeaders(cred: PunchCredential): Record<string, string> {
  if (cred.kind === 'link') return { 'X-Attendance-Link': cred.token }
  if (cred.kind === 'device') return { 'X-Device-Token': cred.token }
  return { Authorization: `Bearer ${cred.accessToken}` }
}

export async function postAutoAttendance(
  cred: PunchCredential,
  imageBlob: Blob,
  coords?: Coords | null,
): Promise<AttendanceResult> {
  const form = new FormData()
  form.append('image', imageBlob, 'frame.jpg')
  if (coords) {
    form.append('lat', String(coords.lat))
    form.append('lng', String(coords.lng))
  }

  const res = await fetch(`${API_BASE}/attendance/auto`, {
    method: 'POST',
    headers: credentialHeaders(cred),
    body: form,
  })

  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw kioskErrorFrom(json, res.status)

  return json.data ?? json
}

/** Map a failed punch to a kiosk error code plus a message in the UI language. */
function kioskErrorFrom(json: { error?: unknown; detail?: unknown }, status: number): KioskError {
  const raw = String(json.error ?? json.detail ?? '').toLowerCase()
  if (status === 401) return new KioskError('unauthorized', apiErrorMessage(json, status))
  if (status === 403 && raw.includes('does not match')) {
    return new KioskError('not_you', t('kiosk_error.not_you'))
  }
  if (status === 409 && raw.includes('not enrolled')) {
    return new KioskError('not_enrolled_self', t('kiosk_error.self_not_enrolled'))
  }
  if (status === 404) return new KioskError('not_recognized', t('kiosk_error.not_enrolled'))
  if (status === 409) return new KioskError('duplicate', t('kiosk_error.duplicate'))
  if (status === 422) {
    const reason = String(json.error ?? json.detail ?? '').toLowerCase()
    if (reason.includes('liveness')) return new KioskError('liveness_failed', t('kiosk_error.liveness'))
    if (reason.includes('empty image') || reason.includes('decode') || reason.includes('corrupt')) {
      return new KioskError('liveness_failed', t('kiosk_error.unreadable'))
    }
    if (reason.includes('no face') || reason.includes('face not detected') || reason.includes('found 0')) {
      return new KioskError('not_recognized', t('kiosk_error.no_face'))
    }
  }
  return new KioskError('server_error', apiErrorMessage(json, status))
}

export class KioskError extends Error {
  constructor(
    public readonly code:
      | 'not_recognized'
      | 'liveness_failed'
      | 'duplicate'
      | 'server_error'
      | 'unauthorized'
      | 'not_you'
      | 'not_enrolled_self',
    message: string
  ) {
    super(message)
    this.name = 'KioskError'
  }
}

export interface AttendanceLinkInfo {
  label: string
  tenant_name: string
  expires_at: string | null
}

/** Describe the link a punch screen was opened from; throws on an unusable link. */
export async function getAttendanceLinkInfo(token: string): Promise<AttendanceLinkInfo> {
  const res = await fetch(`${API_BASE}/attendance-links/current`, {
    headers: { 'X-Attendance-Link': token },
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw kioskErrorFrom(json, res.status)
  return json.data ?? json
}

export const DEVICE_TOKEN_KEY = 'netra-kiosk-device-token'

export function getStoredDeviceToken(): string {
  return localStorage.getItem(DEVICE_TOKEN_KEY) ?? ''
}

export function saveDeviceToken(token: string): void {
  localStorage.setItem(DEVICE_TOKEN_KEY, token)
}
