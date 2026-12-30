import { useState } from 'react'
import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react'
import { SettingsRow, SettingsSection } from '@/components/SettingsSection'
import { useToast } from '@/components/Toast'
import { RELEASES, type Release } from '@/data/releases'
import { checkForUpdate, updatesSupported, useAppUpdateStore } from '@/store/appUpdateStore'
import { useI18n } from '@/store/i18nStore'

function formatDate(iso: string, locale: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function ReleaseItem({ release, locale }: { release: Release; locale: 'id' | 'en' }) {
  const { t } = useI18n()
  return (
    <li className="set-release">
      <div className="set-release-head">
        {release.version && <strong>v{release.version}</strong>}
        <span>{formatDate(release.date, locale)}</span>
        {release.version === __APP_VERSION__ && <span className="badge badge-green">{t('about.current')}</span>}
      </div>
      <ul>
        {release.notes[locale].map((note) => <li key={note}>{note}</li>)}
      </ul>
    </li>
  )
}

/** "Check for updates", turning into "Reload" once a new version is installed. */
function UpdateButton() {
  const { t } = useI18n()
  const { show } = useToast()
  const ready = useAppUpdateStore((s) => s.ready)
  const [checking, setChecking] = useState(false)

  async function check() {
    setChecking(true)
    const result = await checkForUpdate()
    setChecking(false)
    if (result === 'current') show(t('update.current'), 'success')
    if (result === 'failed') show(t('update.failed'), 'error')
  }

  if (ready) {
    return (
      <button type="button" className="set-btn set-btn--primary" onClick={() => window.location.reload()}>
        <RefreshCw size={15} /> {t('update.reload')}
      </button>
    )
  }
  return (
    <button type="button" className="set-btn" onClick={() => void check()} disabled={checking}>
      <RefreshCw size={15} /> {checking ? t('update.checking') : t('update.check')}
    </button>
  )
}

/** Settings → About: the running version, updates, and the release history (latest shown). */
export function AboutSection() {
  const { t, locale } = useI18n()
  const ready = useAppUpdateStore((s) => s.ready)
  const [open, setOpen] = useState(false)
  const shown = open ? RELEASES : RELEASES.slice(0, 1)
  return (
    <SettingsSection title={t('about.title')} desc={t('about.desc')}>
      <SettingsRow title={`Netra v${__APP_VERSION__}`} sub={ready ? t('update.title') : undefined} stack>
        {updatesSupported() && <UpdateButton />}
      </SettingsRow>
      <div className="set-history">
        <ul id="release-history" className="set-releases">
          {shown.map((r) => <ReleaseItem key={r.version ?? r.date} release={r} locale={locale} />)}
        </ul>
        <button
          type="button"
          className="set-history-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="release-history"
        >
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          {open ? t('about.hide_history') : t('about.show_history')}
        </button>
      </div>
    </SettingsSection>
  )
}
