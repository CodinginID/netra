import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { RefreshCw, X } from 'lucide-react'
import { useI18n } from '@/store/i18nStore'
import { useAppUpdateStore, watchForUpdates } from '@/store/appUpdateStore'
import '@/styles/update-notice.css'

/** Check-in screens and embedded pages: whoever stands there shouldn't be asked to reload. */
const QUIET_PATHS = /^\/(attendance|absen|me\/attendance|embed)(\/|$)/

/** Stays until answered: a new version is installed and needs a reload. */
export function UpdateNotice() {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const { ready, dismissed, dismiss } = useAppUpdateStore()

  useEffect(() => watchForUpdates(), [])

  if (!ready || dismissed || QUIET_PATHS.test(pathname)) return null
  return (
    <div className="upd" role="status">
      <span className="upd-icon" aria-hidden><RefreshCw size={18} /></span>
      <div className="upd-text">
        <strong>{t('update.title')}</strong>
        <span>{t('update.desc')}</span>
      </div>
      <button type="button" className="upd-reload" onClick={() => window.location.reload()}>
        {t('update.reload')}
      </button>
      <button type="button" className="upd-close" onClick={dismiss} aria-label={t('update.later')} title={t('update.later')}>
        <X size={16} />
      </button>
    </div>
  )
}
