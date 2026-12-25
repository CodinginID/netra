import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { withTenantScope } from '@/api/adminApi'
import * as linksApi from '@/api/attendanceLinksApi'
import { useAuthStore } from '@/store/authStore'
import { useScopedCall } from './useApiMutations'
import { useTenantScope } from './useApiQueries'

// Keys carry the tenant scope so a super admin switching tenants never sees
// the previous tenant's cached links or config.
const linksKey = (tenantId?: unknown) => ['attendance-links', tenantId] as const
const configKey = (tenantId?: unknown) => ['tenant-config', tenantId] as const

export function useAttendanceLinks() {
  const token = useAuthStore((s) => s.accessToken)
  const tenantId = useTenantScope()
  return useQuery({
    queryKey: linksKey(tenantId),
    queryFn: () => withTenantScope(tenantId, () => linksApi.listAttendanceLinks(token!)),
    enabled: !!token,
  })
}

export function useCreateAttendanceLink() {
  const call = useScopedCall()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { label: string; expires_in_days: linksApi.LinkExpiryDays }) =>
      call((t) => linksApi.createAttendanceLink(t, body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance-links'] }),
  })
}

/** Fetch an active link's token again so it can be copied. */
export function useRevealAttendanceLink() {
  const call = useScopedCall()
  return useMutation({
    mutationFn: (id: string) => call((t) => linksApi.revealAttendanceLink(t, id)),
  })
}

export function useRevokeAttendanceLink() {
  const call = useScopedCall()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => call((t) => linksApi.revokeAttendanceLink(t, id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['attendance-links'] }),
  })
}

export function useTenantConfig(enabled = true) {
  const token = useAuthStore((s) => s.accessToken)
  const tenantId = useTenantScope()
  return useQuery({
    queryKey: configKey(tenantId),
    queryFn: () => withTenantScope(tenantId, () => linksApi.getTenantConfig(token!)),
    enabled: !!token && enabled,
  })
}

/** Switch legacy device-token kiosks on or off for the current tenant. */
export function useSetDeviceTokens() {
  const call = useScopedCall()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (enabled: boolean) => {
      // Re-read right before writing: PUT replaces the whole config. Two
      // separate calls, because the tenant scope is applied per call and
      // would not survive an await inside one.
      const cfg = await call((t) => linksApi.getTenantConfig(t))
      const next = { ...cfg, kiosk: { ...cfg.kiosk, device_tokens_enabled: enabled } }
      return call((t) => linksApi.putTenantConfig(t, next))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tenant-config'] }),
  })
}
