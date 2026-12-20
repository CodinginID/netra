import { getApiTenantContext } from '@/api/adminApi'
import { apiErrorMessage, readApiError } from '@/api/apiError'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

function makeHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  const h: Record<string, string> = { ...extra, Authorization: `Bearer ${token}` }
  // Read from the shared tenant context in adminApi
  const tenantId = getApiTenantContext()
  if (tenantId) h['X-Tenant-Id'] = tenantId
  return h
}

export interface UserItem {
  id: string
  username?: string | null
  full_name?: string
  external_id?: string | null
}

export async function fetchUsers(accessToken: string): Promise<UserItem[]> {
  const res = await fetch(`${API_BASE}/users?page=1&limit=1000`, {
    headers: makeHeaders(accessToken),
  })
  if (!res.ok) throw new Error(await readApiError(res))
  const json = await res.json()
  // Tolerate every shape: plain array, { data: [...] }, or paginated
  // { data: { items: [...] } } (current backend).
  const data = json?.data ?? json
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.items)) return data.items
  return []
}

export async function grantConsent(accessToken: string, userId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/consents`, {
    method: 'POST',
    headers: makeHeaders(accessToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ user_id: userId, granted: true, purpose: 'biometric_attendance' }),
  })
  if (!res.ok) throw new Error(await readApiError(res))
}

export interface EnrollmentResult {
  user_id: string
  status: string
  message?: string
}

export async function selfEnrollFace(
  accessToken: string,
  imageBlob: Blob
): Promise<EnrollmentResult> {
  const form = new FormData()
  form.append('image', imageBlob, 'face.jpg')

  const res = await fetch(`${API_BASE}/enrollment/self`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  })

  const json = await res.json().catch(() => ({}))

  if (!res.ok) throw new Error(apiErrorMessage(json, res.status))

  return json.data ?? json
}

export async function selfEnrollMultiAngle(
  accessToken: string,
  blobs: Blob[],
): Promise<EnrollmentResult> {
  const form = new FormData()
  blobs.forEach((blob, i) => form.append('images', blob, `face_${i}.jpg`))

  const res = await fetch(`${API_BASE}/enrollment/self/multi`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  })

  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(apiErrorMessage(json, res.status))
  return json.data ?? json
}

export async function enrollFaceMulti(
  accessToken: string,
  userId: string,
  blobs: Blob[],
): Promise<EnrollmentResult> {
  const form = new FormData()
  form.append('user_id', userId)
  blobs.forEach((blob, i) => form.append('images', blob, `face_${i}.jpg`))

  const res = await fetch(`${API_BASE}/enrollment/multi`, {
    method: 'POST',
    headers: makeHeaders(accessToken),
    body: form,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(apiErrorMessage(json, res.status))
  return json.data ?? json
}

export async function enrollFace(
  accessToken: string,
  userId: string,
  imageBlob: Blob
): Promise<EnrollmentResult> {
  const form = new FormData()
  form.append('user_id', userId)
  form.append('image', imageBlob, 'face.jpg')

  const res = await fetch(`${API_BASE}/enrollment`, {
    method: 'POST',
    headers: makeHeaders(accessToken),
    body: form,
  })

  const json = await res.json().catch(() => ({}))

  if (!res.ok) throw new Error(apiErrorMessage(json, res.status))

  return json.data ?? json
}
