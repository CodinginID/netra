import { readApiError } from '@/api/apiError'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export interface DemoRequestPayload {
  name: string
  organization: string
  email: string
  phone?: string
  message?: string
}

/** Public, unauthenticated submission from the marketing landing page. */
export async function submitDemoRequest(payload: DemoRequestPayload): Promise<void> {
  const res = await fetch(`${API_BASE}/demo-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (res.ok) return

  throw new Error(await readApiError(res))
}
