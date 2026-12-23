import { useEffect, useMemo, useState } from 'react'
import {
  getAttendanceLinkInfo,
  getStoredDeviceToken,
  saveDeviceToken,
  type AttendanceLinkInfo,
  type PunchCredential,
} from '@/api/kioskApi'
import { useWebSocket } from '@/hooks/useWebSocket'
import { useAuthStore } from '@/store/authStore'

/**
 * How the punch screen authenticates.
 * - `link`: opened from an admin-made attendance link (anyone in the tenant).
 * - `self`: the signed-in user's own device (only that user).
 * - `device`: legacy registered kiosk with a pasted device token.
 */
export type KioskMode = { kind: 'link'; token: string } | { kind: 'self' } | { kind: 'device' }

export interface KioskCredential {
  credential: PunchCredential | null
  /** The link or device can no longer punch (revoked, expired, deleted). */
  blocked: boolean
  block: () => void
  linkInfo: AttendanceLinkInfo | null
  device: {
    tokenInput: string
    setTokenInput: (v: string) => void
    savedToken: string
    save: () => string
  }
}

function useDeviceToken(enabled: boolean) {
  const [savedToken, setSavedToken] = useState(() => (enabled ? getStoredDeviceToken() : ''))
  const [tokenInput, setTokenInput] = useState(savedToken)
  const save = () => {
    const trimmed = tokenInput.trim()
    saveDeviceToken(trimmed)
    setSavedToken(trimmed)
    return trimmed
  }
  return { tokenInput, setTokenInput, savedToken, save }
}

function useLinkInfo(token: string | null, onInvalid: () => void) {
  const [info, setInfo] = useState<AttendanceLinkInfo | null>(null)
  useEffect(() => {
    if (token === null) return
    if (!token) { onInvalid(); return }
    let live = true
    getAttendanceLinkInfo(token)
      .then((data) => { if (live) setInfo(data) })
      .catch(() => { if (live) onInvalid() })
    return () => { live = false }
    // onInvalid only flips a flag; re-running for it would refetch needlessly
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps
  return info
}

export function useKioskCredential(mode: KioskMode): KioskCredential {
  const accessToken = useAuthStore((s) => s.accessToken)
  const [blocked, setBlocked] = useState(false)
  const block = () => setBlocked(true)
  const device = useDeviceToken(mode.kind === 'device')
  const linkToken = mode.kind === 'link' ? mode.token : null
  const linkInfo = useLinkInfo(linkToken, block)

  // Only a registered device listens for a remote revoke.
  const wsToken = mode.kind === 'device' ? device.savedToken || null : null
  const { on: wsOn } = useWebSocket(null, { deviceToken: wsToken })
  useEffect(() => (wsToken ? wsOn('device.revoked', block) : undefined), [wsToken, wsOn])

  const credential = useMemo<PunchCredential | null>(() => {
    if (mode.kind === 'link') return { kind: 'link', token: mode.token }
    if (mode.kind === 'self') return accessToken ? { kind: 'user', accessToken } : null
    return device.savedToken ? { kind: 'device', token: device.savedToken } : null
  }, [mode, accessToken, device.savedToken])

  return { credential, blocked, block, linkInfo, device }
}
