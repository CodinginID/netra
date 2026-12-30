import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { useTenants, useUsers } from '@/hooks/useApiQueries'
import { useAuthStore } from '@/store/authStore'
import { localeTag, useI18n } from '@/store/i18nStore'
import { SettingsRow, SettingsSection } from '@/components/SettingsSection'
import { initials } from '@/components/accountLabel'
import { ResetPasswordModal } from '@/components/ResetPasswordModal'
import type { UserOut } from '@/api/adminApi'

const STAFF_ROLES = new Set(['tenant_admin', 'supervisor'])

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="set-row set-row--info">
      <span className="set-row-sub">{label}</span>
      <span className="set-value">{value}</span>
    </div>
  )
}

function TenantInfoCard({ tenantId }: { tenantId: string }) {
  const { t, locale } = useI18n()
  const { data } = useTenants({ limit: 1000 })
  const tenant = data?.items.find((x) => x.id === tenantId)
  if (!tenant) return null
  const created = new Date(tenant.created_at).toLocaleDateString(localeTag(locale), { dateStyle: 'long' })
  return (
    <SettingsSection title={t('account.tenant_info')}>
      <InfoRow label={t('account.tenant_name')} value={tenant.name} />
      <InfoRow label={t('account.tenant_slug')} value={tenant.slug} />
      <InfoRow label={t('account.status')} value={tenant.status === 'active' ? t('active') : t('suspended')} />
      <InfoRow label={t('account.created_at')} value={created} />
    </SettingsSection>
  )
}

function StaffRow({ user, canReset, onReset }: { user: UserOut; canReset: boolean; onReset: () => void }) {
  const { t } = useI18n()
  const isAdmin = user.role === 'tenant_admin'
  return (
    <SettingsRow
      title={user.full_name}
      sub={user.email ?? '-'}
      lead={<span className="set-avatar" aria-hidden>{initials(user.full_name)}</span>}
      stack
    >
      <span className={isAdmin ? 'badge badge-blue' : 'badge badge-gray'}>
        {isAdmin ? t('users.role_admin') : t('users.role_supervisor')}
      </span>
      {canReset && (
        <button type="button" className="set-btn" onClick={onReset}>
          <KeyRound size={15} /> {t('account.reset_button')}
        </button>
      )}
    </SettingsRow>
  )
}

/** Staff login accounts of the tenant, each with a reset-password action. */
function StaffAccountsCard() {
  const { t } = useI18n()
  const myId = useAuthStore((s) => s.username) // holds the JWT sub (user id)
  const { data, isLoading } = useUsers({ limit: 1000 })
  const [target, setTarget] = useState<UserOut | null>(null)
  const staff = (data?.items ?? []).filter((u) => STAFF_ROLES.has(u.role))
  return (
    <SettingsSection title={t('account.staff_title')} desc={t('account.staff_desc')}>
      {isLoading && <p className="set-note">{t('common.loading')}</p>}
      {!isLoading && staff.length === 0 && <p className="set-note">{t('account.staff_empty')}</p>}
      {staff.map((u) => (
        <StaffRow key={u.id} user={u} canReset={u.id !== myId} onReset={() => setTarget(u)} />
      ))}
      {target && <ResetPasswordModal user={target} onClose={() => setTarget(null)} />}
    </SettingsSection>
  )
}

/** Tenant part of the Settings page: tenant info + staff accounts. */
export function TenantAccountSection({ tenantId }: { tenantId: string | null }) {
  return (
    <>
      {tenantId && <TenantInfoCard tenantId={tenantId} />}
      <StaffAccountsCard />
    </>
  )
}
