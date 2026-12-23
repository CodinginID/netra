import { useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { KioskPage } from './KioskPage'
import type { KioskMode } from './useKioskCredential'

const SELF_MODE: KioskMode = { kind: 'self' }

/**
 * Punch screen opened from an attendance link: `/absen#<token>`.
 * The token rides in the URL fragment, so browsers never send it to the
 * server in the request line or a Referer header.
 */
export function LinkKioskPage() {
  const { hash } = useLocation()
  const token = decodeURIComponent(hash.replace(/^#/, '')).trim()
  const mode = useMemo<KioskMode>(() => ({ kind: 'link', token }), [token])
  return <KioskPage mode={mode} />
}

/** The signed-in user's own check-in from their phone or laptop. */
export function SelfAttendancePage() {
  return <KioskPage mode={SELF_MODE} />
}
