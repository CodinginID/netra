import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { ChangePasswordModal } from '@/components/ChangePasswordModal'
import { SettingsRow, SettingsSection } from '@/components/SettingsSection'
import { initials, roleLabel } from '@/components/accountLabel'
import { useMe } from '@/hooks/useMe'
import { useAuthStore } from '@/store/authStore'
import { useI18n } from '@/store/i18nStore'

/** Settings → Profile: who is signed in, and changing their password. */
export function ProfileSection() {
  const { t } = useI18n()
  const role = useAuthStore((s) => s.role)
  const { data: me } = useMe()
  const [changing, setChanging] = useState(false)
  const name = me?.full_name || roleLabel(role)
  return (
    <SettingsSection title={t('settings.profile')} desc={t('settings.profile_desc')}>
      <SettingsRow
        title={name}
        sub={me?.email ?? undefined}
        lead={<span className="set-avatar set-avatar--lg" aria-hidden>{initials(name)}</span>}
      >
        {me && <span className="badge badge-blue">{roleLabel(role)}</span>}
      </SettingsRow>
      <SettingsRow title={t('settings.password')} sub={t('settings.password_desc')} stack>
        <button type="button" className="set-btn" onClick={() => setChanging(true)}>
          <KeyRound size={15} /> {t('theme.change_password')}
        </button>
      </SettingsRow>
      {changing && <ChangePasswordModal onClose={() => setChanging(false)} />}
    </SettingsSection>
  )
}
