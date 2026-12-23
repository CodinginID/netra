import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  Monitor,
  Users,
  CheckCircle2,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useToast } from '@/components/Toast'
import { useI18n } from '@/store/i18nStore'
import { useCompleteOnboarding } from '@/hooks/useApiMutations'

interface OnboardingWizardProps {
  /** Route prefix of the tenant pages: '/tenant', or '/admin/tenants/<id>' for a super admin. */
  base: string
  onClose: () => void
  onComplete: () => void
}

type StepKey = 'welcome' | 'schedule' | 'device' | 'users' | 'test'

/** Copy lives in the locale files under `wizard.<key>.*`; `count` is how many
 * instruction lines (`wizard.<key>.s1` … `sN`) the step has. */
interface StepDef {
  key: StepKey
  icon: typeof CalendarDays
  count: number
  /** Tenant page the step's button opens, relative to `base`. */
  page?: string
}

const STEPS: StepDef[] = [
  { key: 'welcome', icon: GraduationCap, count: 4 },
  { key: 'schedule', icon: CalendarDays, count: 5, page: 'schedules' },
  { key: 'device', icon: Monitor, count: 5, page: 'attendance-links' },
  { key: 'users', icon: Users, count: 5, page: 'users' },
  { key: 'test', icon: CheckCircle2, count: 5, page: 'attendance' },
]

export function OnboardingWizard({ base, onClose, onComplete }: OnboardingWizardProps) {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const { t } = useI18n()
  const toast = useToast()
  // Scoped mutation: a super admin acting inside a tenant sends X-Tenant-Id.
  const complete = useCompleteOnboarding()
  const completing = complete.isPending
  const current = STEPS[step]

  function handleNext() {
    if (step < STEPS.length - 1) {
      setStep(step + 1)
    }
  }

  function handlePrev() {
    if (step > 0) {
      setStep(step - 1)
    }
  }

  function handleComplete() {
    complete.mutate(undefined, {
      onSuccess: () => {
        toast.show(t('onboarding.complete_title'), 'success')
        onComplete()
      },
      onError: (err) => toast.show(err instanceof Error ? err.message : t('onboarding.save_failed'), 'error'),
    })
  }

  function handleCtaClick(page: string) {
    onClose()
    navigate(`${base}/${page}`)
  }

  function handleBackdropKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') onClose()
  }

  return (
    <div className="modal-backdrop" onKeyDown={handleBackdropKeyDown} onClick={onClose}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 600, width: '90%', zIndex: 9999 }}
      >
        {/* Progress bar */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 20 }}>
          {STEPS.map((s, i) => (
            <div
              key={s.key}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                background: i <= step ? 'var(--color-brand)' : 'var(--color-border)',
                transition: 'background 0.2s',
              }}
            />
          ))}
        </div>

        {/* Step counter */}
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: 4 }}>
          {t('wizard.progress', { step: step + 1, total: STEPS.length })}
        </div>

        {/* Icon + Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 40,
              height: 40,
              borderRadius: 10,
              background: 'var(--color-brand-light)',
              flexShrink: 0,
            }}
          >
            <current.icon size={20} color="var(--color-brand)" />
          </div>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--color-text)' }}>
            {t(`wizard.${current.key}.title`)}
          </h3>
        </div>

        {/* Description */}
        <p style={{ margin: '0 0 20px', fontSize: 14, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>
          {t(`wizard.${current.key}.desc`)}
        </p>

        {/* Instruction card */}
        <div
          style={{
            background: 'var(--color-bg)',
            borderRadius: 10,
            padding: 16,
            marginBottom: 20,
            border: '1px solid var(--color-border)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
            {t(`wizard.${current.key}.intro`)}
          </div>
          <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.8, color: 'var(--color-text-secondary)' }}>
            {Array.from({ length: current.count }, (_, i) => (
              <li key={i}>{t(`wizard.${current.key}.s${i + 1}`)}</li>
            ))}
          </ol>
          {current.page && (
            <button
              className="btn btn-primary"
              style={{ marginTop: 14, fontSize: 13 }}
              onClick={() => handleCtaClick(current.page!)}
            >
              {t(`wizard.${current.key}.cta`)}
            </button>
          )}
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button
            className="btn btn-ghost"
            onClick={onClose}
            style={{ fontSize: 13 }}
          >
            {t('wizard.skip')}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            {step > 0 && (
              <button className="btn btn-ghost" onClick={handlePrev} style={{ fontSize: 13 }}>
                <ChevronLeft size={16} />
                {t('wizard.prev')}
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button className="btn btn-primary" onClick={handleNext} style={{ fontSize: 13 }}>
                {t('wizard.next')}
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                className="btn btn-primary"
                onClick={handleComplete}
                disabled={completing}
                style={{ fontSize: 13 }}
              >
                {completing ? t('wizard.saving') : t('wizard.finish')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
