import { useState } from 'react'
import { ChevronDown, ChevronUp, Link2, QrCode, Plus, UserRoundCheck } from 'lucide-react'
import { Link as RouterLink } from 'react-router-dom'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { useToast } from '@/components/Toast'
import { useI18n } from '@/store/i18nStore'
import {
  linkState,
  type AttendanceLink,
  type AttendanceLinkCreated,
  type LinkExpiryDays,
} from '@/api/attendanceLinksApi'
import {
  useAttendanceLinks,
  useCreateAttendanceLink,
  useRevealAttendanceLink,
  useRevokeAttendanceLink,
  useSetDeviceTokens,
  useTenantConfig,
} from '@/hooks/useAttendanceLinks'
import { CreateLinkModal, LinkCreatedDialog } from './AttendanceLinksModals'
import { relativeTime, shortDate } from './tenantOpsFormat'
import '@/styles/layout.css'
import '@/styles/pages/ops-common.css'
import '@/styles/pages/devices.css'
import '@/styles/enrollment.css'
import '@/styles/pages/attendance-links.css'

type Translate = ReturnType<typeof useI18n>['t']

const STATE_CHIP = { active: 'ops-chip--g', expired: 'ops-chip--w', revoked: 'ops-chip--r' } as const

function expiryText(link: AttendanceLink, t: Translate, locale: string): string {
  const state = linkState(link)
  if (state !== 'active') {
    return t('links.ended_on', { date: shortDate(link.revoked_at ?? link.expires_at, locale) ?? '' })
  }
  if (!link.expires_at) return t('links.never_expires')
  return t('links.expires_on', { date: shortDate(link.expires_at, locale) ?? '' })
}

/** Where the link was made, so both dashboards can tell them apart. */
function sourceText(link: AttendanceLink, t: Translate): string {
  const key = link.source === 'api' ? 'links.source_api' : 'links.source_dashboard'
  const name = link.created_by_name ?? t('links.source_unknown')
  return t(key, { name })
}

interface LinkRowProps {
  link: AttendanceLink
  onShare: () => void
  onRevoke: () => void
  busy: boolean
}

function LinkRow({ link, onShare, onRevoke, busy }: LinkRowProps) {
  const { t, locale } = useI18n()
  const state = linkState(link)
  const used = relativeTime(link.last_used_at, locale)
  return (
    <div className="ops-card ops-card-pad lnk-row">
      <span className="ops-ico ops-ico--b" aria-hidden="true"><Link2 size={18} /></span>
      <div className="lnk-main">
        <div className="ops-card-title">{link.label}</div>
        <div className="ops-card-sub">
          {sourceText(link, t)}
          {' · '}
          {expiryText(link, t, locale)}
          {' · '}
          {used ? t('links.last_used', { when: used }) : t('links.never_used')}
        </div>
      </div>
      <span className={`ops-chip ${STATE_CHIP[state]}`}>{t(`links.state_${state}`)}</span>
      {state === 'active' && (
        <>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onShare} disabled={busy}>
            <QrCode size={14} /> {t('links.share')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRevoke} disabled={busy}>
            {t('links.revoke')}
          </button>
        </>
      )}
    </div>
  )
}

/** Legacy registered kiosks stay available, off unless a tenant needs them. */
function DeviceTokensCard() {
  const { t } = useI18n()
  const { show } = useToast()
  const { data: config } = useTenantConfig()
  const setDeviceTokens = useSetDeviceTokens()
  const enabled = !!config?.kiosk?.device_tokens_enabled
  const [confirming, setConfirming] = useState(false)
  const toggle = () =>
    setDeviceTokens.mutate(!enabled, {
      onSettled: () => setConfirming(false),
      onSuccess: () => show(t(enabled ? 'links.devices_off_toast' : 'links.devices_on_toast'), 'success'),
      onError: (err) => show(err instanceof Error ? err.message : t('links.toggle_failed'), 'error'),
    })
  return (
    <div className="ops-card ops-card-pad lnk-legacy">
      <label className="lnk-switch-row">
        <span>
          <span className="ops-strong">{t('links.devices_title')}</span>
          <span className="ops-card-sub lnk-legacy-desc">{t('links.devices_desc')}</span>
        </span>
        <input type="checkbox" role="switch" className="enrol-switch" checked={enabled}
          disabled={!config || setDeviceTokens.isPending} onChange={() => (enabled ? setConfirming(true) : toggle())} />
      </label>
      {confirming && (
        <ConfirmDialog title={t('links.devices_off_title')} message={t('links.devices_off_message')}
          confirmLabel={t('links.devices_off_confirm')} busy={setDeviceTokens.isPending}
          onConfirm={toggle} onCancel={() => setConfirming(false)} />
      )}
    </div>
  )
}

interface LinkListProps {
  links: AttendanceLink[]
  isBusy: (id: string) => boolean
  onShare: (id: string) => void
  onRevoke: (link: AttendanceLink) => void
}

/** Working links first; revoked and expired ones stay folded away. */
function LinkList({ links, isBusy, onShare, onRevoke }: LinkListProps) {
  const { t } = useI18n()
  const [showEnded, setShowEnded] = useState(false)
  const active = links.filter((l) => linkState(l) === 'active')
  const ended = links.filter((l) => linkState(l) !== 'active')
  const row = (link: AttendanceLink) => (
    <LinkRow key={link.id} link={link} busy={isBusy(link.id)}
      onShare={() => onShare(link.id)} onRevoke={() => onRevoke(link)} />
  )
  return (
    <div className="lnk-list">
      {active.length === 0 && <div className="ops-card ops-card-pad ops-card-sub">{t('links.none_active')}</div>}
      {active.map(row)}
      {ended.length > 0 && (
        <button type="button" className="btn btn-ghost btn-sm lnk-ended-toggle" aria-expanded={showEnded}
          onClick={() => setShowEnded((v) => !v)}>
          {showEnded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {t(showEnded ? 'links.hide_ended' : 'links.show_ended', { count: ended.length })}
        </button>
      )}
      {showEnded && ended.map(row)}
    </div>
  )
}

export function AttendanceLinksPage() {
  const { t } = useI18n()
  const { show } = useToast()
  const [showForm, setShowForm] = useState(false)
  const [revoking, setRevoking] = useState<AttendanceLink | null>(null)
  const [shown, setShown] = useState<{ link: AttendanceLinkCreated; reopened: boolean } | null>(null)
  const { data: links = [], isLoading, error } = useAttendanceLinks()
  const createLink = useCreateAttendanceLink()
  const revokeLink = useRevokeAttendanceLink()
  const revealLink = useRevealAttendanceLink()
  const fail = (err: unknown) => show(err instanceof Error ? err.message : t('links.failed'), 'error')

  const handleCreate = (body: { label: string; expires_in_days: LinkExpiryDays }) =>
    createLink.mutate(body, {
      onSuccess: (link) => { setShowForm(false); setShown({ link, reopened: false }) },
      onError: fail,
    })
  const handleShare = (id: string) =>
    revealLink.mutate(id, { onSuccess: (link) => setShown({ link, reopened: true }), onError: fail })
  const handleRevoke = (id: string) =>
    revokeLink.mutate(id, {
      onSettled: () => setRevoking(null),
      onSuccess: () => show(t('links.revoked_toast'), 'success'),
      onError: fail,
    })
  const isBusy = (id: string) => [revokeLink, revealLink].some((m) => m.isPending && m.variables === id)

  return (
    <div className="ops-page lnk-page">
      <div className="ops-head">
        <div>
          <h2>{t('links.title')}</h2>
          <p>{t('links.subtitle')}</p>
        </div>
        <div className="ops-head-actions">
          <RouterLink className="btn btn-ghost" to="/me/attendance">
            <UserRoundCheck size={16} /> {t('links.self_attend')}
          </RouterLink>
          <button className="btn btn-primary" onClick={() => setShowForm(true)}>
            <Plus size={16} /> {t('links.create')}
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error.message}</div>}

      {isLoading ? (
        <div className="ops-card ops-card-pad"><div className="skeleton skeleton-text" style={{ width: '50%' }} /></div>
      ) : links.length === 0 ? (
        <div className="data-card">
          <EmptyState icon="monitor" title={t('links.empty')} description={t('links.empty_desc')}
            action={<button className="btn btn-primary" onClick={() => setShowForm(true)}>{t('links.create')}</button>} />
        </div>
      ) : (
        <LinkList links={links} isBusy={isBusy} onShare={handleShare} onRevoke={setRevoking} />
      )}

      <div className="ops-section-label">{t('links.legacy_section')}</div>
      <DeviceTokensCard />

      {showForm && (
        <CreateLinkModal onSubmit={handleCreate} onCancel={() => setShowForm(false)} submitting={createLink.isPending} />
      )}
      {revoking && (
        <ConfirmDialog title={t('links.revoke_title', { label: revoking.label })} message={t('links.revoke_message')}
          confirmLabel={t('links.revoke_confirm')} busy={revokeLink.isPending}
          onConfirm={() => handleRevoke(revoking.id)} onCancel={() => setRevoking(null)} />
      )}
      {shown && <LinkCreatedDialog link={shown.link} reopened={shown.reopened} onClose={() => setShown(null)} />}
    </div>
  )
}
