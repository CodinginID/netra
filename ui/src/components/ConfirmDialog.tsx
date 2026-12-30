import { useModalA11y } from '@/hooks/useModalA11y'
import { useI18n } from '@/store/i18nStore'

/** Asks before an action that cannot be taken back. Cancel has the first focus. */
export function ConfirmDialog({ title, message, confirmLabel, busy = false, onConfirm, onCancel }: {
  title: string
  message: string
  confirmLabel: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  const { modalRef, handleBackdropKeyDown } = useModalA11y({ isOpen: true, onClose: onCancel })
  return (
    <div className="modal-backdrop" onKeyDown={handleBackdropKeyDown} onClick={onCancel}>
      <div className="modal-card" ref={modalRef} role="alertdialog" aria-modal="true"
        aria-labelledby="confirm-title" aria-describedby="confirm-message" onClick={(e) => e.stopPropagation()}>
        <h3 id="confirm-title" className="modal-title">{title}</h3>
        <p id="confirm-message" style={{ margin: 0, color: 'var(--color-text-secondary)', lineHeight: 1.6, overflowWrap: 'anywhere' }}>
          {message}
        </p>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
