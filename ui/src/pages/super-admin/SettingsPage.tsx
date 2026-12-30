import { AboutSection } from '@/components/AboutSection'
import { AppearanceSection } from '@/components/AppearanceSection'
import { ProfileSection } from '@/components/ProfileSection'
import { TenantAccountSection } from '@/components/TenantAccountSection'
import { useTenantContext } from '@/hooks/useTenantContext'
import { useAuthStore } from '@/store/authStore'
import { useI18n } from '@/store/i18nStore'

export function SettingsPage() {
  const { t } = useI18n()
  const role = useAuthStore((s) => s.role)
  const { tenantId } = useTenantContext()
  // Super admin inside a tenant view, or a tenant admin in their own area.
  // Supervisors can't manage accounts, so they don't get that section.
  const showAccounts = (role === 'super_admin' && !!tenantId) || role === 'tenant_admin'

  return (
    <div className="set">
      <div className="page-header">
        <h2>{t('settings.title')}</h2>
        <p>{t('settings.subtitle')}</p>
      </div>
      {/* Inside a tenant view the page is about that tenant, not the super admin. */}
      {!tenantId && <ProfileSection />}
      {showAccounts && <TenantAccountSection tenantId={tenantId} />}
      <AppearanceSection />
      <AboutSection />
    </div>
  )
}
