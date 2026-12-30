import { Moon, Sun } from 'lucide-react'
import { Segmented, SettingsRow, SettingsSection } from '@/components/SettingsSection'
import { useI18n } from '@/store/i18nStore'
import { useThemeStore } from '@/store/themeStore'

/** Settings → Appearance: theme and language, remembered on this device. */
export function AppearanceSection() {
  const { t, locale, setLocale } = useI18n()
  const { theme, setTheme } = useThemeStore()
  return (
    <SettingsSection title={t('settings.appearance')} desc={t('settings.appearance_desc')}>
      <SettingsRow title={t('settings.theme')} sub={t('settings.theme_desc')} stack>
        <Segmented
          name="theme"
          label={t('settings.theme')}
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'light', label: t('settings.theme_light'), icon: <Sun size={15} /> },
            { value: 'dark', label: t('settings.theme_dark'), icon: <Moon size={15} /> },
          ]}
        />
      </SettingsRow>
      <SettingsRow title={t('settings.language')} sub={t('settings.language_desc')} stack>
        <Segmented
          name="locale"
          label={t('settings.language')}
          value={locale}
          onChange={setLocale}
          options={[
            { value: 'id', label: 'Indonesia' },
            { value: 'en', label: 'English' },
          ]}
        />
      </SettingsRow>
    </SettingsSection>
  )
}
