import type { ReactNode } from 'react'
import '@/styles/pages/settings.css'

/** One Settings block: heading and explanation on the left, its card on the right. */
export function SettingsSection({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="set-section">
      <div>
        <h3>{title}</h3>
        {desc && <p className="set-section-desc">{desc}</p>}
      </div>
      <div className="set-card">{children}</div>
    </section>
  )
}

interface SettingsRowProps {
  title: string
  sub?: string
  /** Avatar or icon before the text. */
  lead?: ReactNode
  /** Put the control under the text on phones. */
  stack?: boolean
  children?: ReactNode
}

export function SettingsRow({ title, sub, lead, stack, children }: SettingsRowProps) {
  return (
    <div className={`set-row${stack ? ' set-row--stack' : ''}`}>
      <div className="set-row-main">
        {lead}
        <div className="set-row-text">
          <div className="set-row-title">{title}</div>
          {sub && <div className="set-row-sub">{sub}</div>}
        </div>
      </div>
      {children && <div className="set-row-end">{children}</div>}
    </div>
  )
}

interface SegmentedProps<V extends string> {
  name: string
  label: string
  value: V
  onChange: (value: V) => void
  options: { value: V; label: string; icon?: ReactNode }[]
}

/** A short either/or choice where every option stays visible. */
export function Segmented<V extends string>({ name, label, value, onChange, options }: SegmentedProps<V>) {
  return (
    <div className="set-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value}>
          <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.icon}{o.label}</span>
        </label>
      ))}
    </div>
  )
}
