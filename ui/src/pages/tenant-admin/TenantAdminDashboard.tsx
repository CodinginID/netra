import { Outlet, Navigate } from 'react-router-dom'
import { DashboardLayout } from '@/components/DashboardLayout'
import { tenantNav, tenantMobileTabs } from '@/components/nav/navConfig'
import { useTenantConfig } from '@/hooks/useAttendanceLinks'
import { useAuthStore } from '@/store/authStore'
import { useI18n } from '@/store/i18nStore'

export function TenantAdminDashboard() {
  const { t } = useI18n()
  // Only a tenant admin may read the config; supervisors never see device pages.
  const isAdmin = useAuthStore((s) => s.role) === 'tenant_admin'
  const { data: config } = useTenantConfig(isAdmin)
  const devices = !!config?.kiosk?.device_tokens_enabled
  return (
    <DashboardLayout
      title={t('tenant_admin.title')}
      nav={tenantNav('/tenant', undefined, { devices })}
      mobileTabs={tenantMobileTabs('/tenant')}
      tone="light"
    >
      <Outlet />
    </DashboardLayout>
  )
}

export function TenantAdminIndex() {
  return <Navigate to="/tenant/dashboard" replace />
}
