import { useState } from 'react'
import { Copy, ExternalLink, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useToast } from '@/components/Toast'
import { useModalA11y } from '@/hooks/useModalA11y'
import { Select } from '@/components/Select'
import { useI18n } from '@/store/i18nStore'
import {
  DEFAULT_LINK_DAYS,
  attendanceLinkUrl,
  type AttendanceLinkCreated,
  type LinkExpiryDays,
} from '@/api/attendanceLinksApi'

/** 0 in the dropdown stands for "never expires" (sent as null). */
const NEVER = 0
const DAY_CHOICES = [1, 7, DEFAULT_LINK_DAYS, 90, 365, NEVER]

export function CreateLinkModal({
  onSubmit,
  onCancel,
  submitting,
}: {
  onSubmit: (body: { label: string; expires_in_days: LinkExpiryDays }) => void
  onCancel: () => void
  submitting: boolean
}) {
  const { t } = useI18n()
  const [label, setLabel] = useState('')
  const [days, setDays] = useState(DEFAULT_LINK_DAYS)
  const { modalRef, handleBackdropKeyDown } = useModalA11y({ isOpen: true, onClose: onCancel })
  const submit = () => {
    if (label.trim()) onSubmit({ label: label.trim(), expires_in_days: days === NEVER ? null : days })
  }
  return (
    <div className="modal-backdrop" onKeyDown={handleBackdropKeyDown} onClick={onCancel}>
      <div className="modal-card" ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="link-add-title"
        onClick={(e) => e.stopPropagation()}>
        <h3 id="link-add-title" className="modal-title">{t('links.create_title')}</h3>
        <form onSubmit={(e) => { e.preventDefault(); submit() }}>
          <div className="field">
            <label htmlFor="link-label">{t('links.label_label')}</label>
            <input id="link-label" className="field-input" autoFocus type="text" maxLength={255} required
              placeholder={t('links.label_placeholder')} value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="link-days">{t('links.expiry_label')}</label>
            <Select id="link-days" value={days} onChange={setDays}
              options={DAY_CHOICES.map((d) => ({
                value: d,
                label: d === NEVER ? t('links.expiry_never') : t('links.expiry_days', { days: d }),
              }))} />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={submitting || !label.trim()}>
              {submitting ? t('links.creating') : t('links.create')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

/** Shows a link's URL to copy: right after creating it, or when copied again. */
export function LinkCreatedDialog({ link, reopened = false, onClose }: {
  link: AttendanceLinkCreated
  reopened?: boolean
  onClose: () => void
}) {
  const { t } = useI18n()
  const { show } = useToast()
  const { modalRef, handleBackdropKeyDown } = useModalA11y({ isOpen: true, onClose })
  const url = attendanceLinkUrl(link.token)
  const copy = () => navigator.clipboard?.writeText(url).then(() => show(t('links.copied'), 'success'))
  return (
    <div className="modal-backdrop" onKeyDown={handleBackdropKeyDown} onClick={onClose}>
      <div className="modal-card dev-token-dialog" ref={modalRef} role="dialog" aria-modal="true"
        aria-labelledby="link-created-title" onClick={(e) => e.stopPropagation()}>
        <div className="dev-token-head">
          <h3 id="link-created-title" className="modal-title">{t(reopened ? 'links.copy_title' : 'links.created_title', { label: link.label })}</h3>
          <button type="button" className="btn-icon" aria-label={t('common.close')} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <p className="dev-token-warning">{t('links.created_warning')}</p>
        <div className="lnk-qr">
          {/* Always dark on white: many scanners fail on inverted codes. */}
          <QRCodeSVG value={url} size={184} marginSize={3} title={t('links.qr_title', { label: link.label })} />
          <span>{t('links.qr_hint')}</span>
        </div>
        <div className="dev-token-box">
          <code>{url}</code>
          <button type="button" className="btn btn-primary btn-sm" onClick={copy}>
            <Copy size={14} /> {t('links.copy')}
          </button>
        </div>
        <div className="modal-footer">
          <a className="btn btn-ghost" href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={14} /> {t('links.open')}
          </a>
          <button type="button" className="btn btn-primary" onClick={onClose}>{t('links.saved')}</button>
        </div>
      </div>
    </div>
  )
}
