import { useId } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import { useListbox, type SelectOption } from './useListbox'
import '@/styles/select.css'

interface SelectProps<T extends string | number> {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  id?: string
  /** Needed when no <label htmlFor> points at `id`. */
  ariaLabel?: string
  placeholder?: string
  /** `sm` for toolbars and pagination. */
  size?: 'md' | 'sm'
}

/** The app's dropdown: same look in every browser and theme, full keyboard support. */
export function Select<T extends string | number>({
  value, options, onChange, id, ariaLabel, placeholder, size = 'md',
}: SelectProps<T>) {
  const listId = useId()
  const { open, active, setActive, style, triggerRef, listRef, toggle, pick, onKeyDown } = useListbox(options, value, onChange)
  const selected = options.find((o) => o.value === value)
  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        className={`sel sel--${size}${open ? ' sel--open' : ''}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        onClick={toggle}
        onKeyDown={onKeyDown}
      >
        <span className={`sel-value${selected ? '' : ' sel-value--empty'}`}>{selected?.label ?? placeholder}</span>
        <ChevronDown size={16} className="sel-chevron" aria-hidden="true" />
      </button>
      {open && createPortal(
        <ul id={listId} ref={listRef} role="listbox" className="sel-list" style={style}
          onClick={(e) => e.stopPropagation()}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.value === value}
              aria-disabled={o.disabled || undefined}
              className={`sel-option${i === active ? ' sel-option--active' : ''}`}
              onMouseEnter={() => { if (!o.disabled) setActive(i) }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(i)}
            >
              <span>{o.label}</span>
              {o.value === value && <Check size={16} aria-hidden="true" />}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </>
  )
}
