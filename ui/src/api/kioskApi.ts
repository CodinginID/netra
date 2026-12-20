import { apiErrorMessage } from '@/api/apiError'
import { t } from '@/store/i18nStore'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export type AttendanceAction = 'checkin' | 'checkout'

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

export async function postAttendance(
  deviceToken: string,
  action: AttendanceAction,
  imageBlob: Blob,
  livenessScore?: number
): Promise<AttendanceResult> {
  const endpoint = action === 'checkin' ? 'checkin' : 'checkout'
  const form = new FormData()
  form.append('image', imageBlob, 'frame.jpg')
  if (livenessScore !== undefined) {
    form.append('liveness_score', String(livenessScore))
  }

  const res = await fetch(`${API_BASE}/attendance/${endpoint}`, {
    method: 'POST',
    headers: { 'X-Device-Token': deviceToken },
    body: form,
  })

  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw kioskErrorFrom(json, res.status)

  return json.data ?? json
}

export interface Coords {
  lat: number
  lng: number
}

export async function postAutoAttendance(
  deviceToken: string,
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
    headers: { 'X-Device-Token': deviceToken },
    body: form,
  })

  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw kioskErrorFrom(json, res.status)

  return json.data ?? json
}

/** Map a failed punch to a kiosk error code plus a message in the UI language. */
function kioskErrorFrom(json: { error?: unknown; detail?: unknown }, status: number): KioskError {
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
    public readonly code: 'not_recognized' | 'liveness_failed' | 'duplicate' | 'server_error',
    message: string
  ) {
    super(message)
    this.name = 'KioskError'
  }
}

export const DEVICE_TOKEN_KEY = 'netra-kiosk-device-token'

export function getStoredDeviceToken(): string {
  return localStorage.getItem(DEVICE_TOKEN_KEY) ?? ''
}

export function saveDeviceToken(token: string): void {
  localStorage.setItem(DEVICE_TOKEN_KEY, token)
}
