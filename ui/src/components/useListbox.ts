import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react'

export interface SelectOption<T extends string | number> {
  value: T
  label: string
  disabled?: boolean
}

const GAP = 6
const MAX_HEIGHT = 280
const TYPEAHEAD_MS = 600

/** Fixed position next to the trigger; opens upwards when there is more room above. */
function placeList(trigger: HTMLElement): CSSProperties {
  const r = trigger.getBoundingClientRect()
  const below = window.innerHeight - r.bottom - GAP * 2
  const above = r.top - GAP * 2
  const up = below < Math.min(MAX_HEIGHT, 180) && above > below
  // Right half of the screen: line up right edges so long labels grow inwards.
  const alignRight = r.left + r.width / 2 > window.innerWidth / 2
  return {
    ...(alignRight ? { right: window.innerWidth - r.right } : { left: r.left }),
    minWidth: r.width,
    maxWidth: (alignRight ? r.right : window.innerWidth - r.left) - GAP * 2,
    maxHeight: Math.min(MAX_HEIGHT, up ? above : below),
    ...(up ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
  }
}

/** Closes the list on an outside press, a page scroll, or a resize. */
function useDismiss(open: boolean, inside: RefObject<HTMLElement>[], close: () => void) {
  useEffect(() => {
    if (!open) return
    const onOutside = (e: Event) => {
      const hit = inside.some((ref) => ref.current?.contains(e.target as Node))
      if (!hit) close()
    }
    document.addEventListener('pointerdown', onOutside)
    window.addEventListener('scroll', onOutside, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onOutside)
      window.removeEventListener('scroll', onOutside, true)
      window.removeEventListener('resize', close)
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
}

function useTypeahead<T extends string | number>(options: SelectOption<T>[]) {
  const typed = useRef({ text: '', at: 0 })
  return (char: string): number => {
    const now = Date.now()
    const text = (now - typed.current.at > TYPEAHEAD_MS ? '' : typed.current.text) + char.toLowerCase()
    typed.current = { text, at: now }
    return options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(text))
  }
}

/** State and keyboard behaviour of a select-only combobox (WAI-ARIA pattern). */
export function useListbox<T extends string | number>(
  options: SelectOption<T>[],
  value: T,
  onChange: (value: T) => void,
) {
  const triggerRef = useRef<HTMLButtonElement>(null!)
  const listRef = useRef<HTMLUListElement>(null!)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [style, setStyle] = useState<CSSProperties>({})
  const search = useTypeahead(options)
  const close = () => setOpen(false)
  useDismiss(open, [triggerRef, listRef], close)

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const show = () => {
    setStyle(placeList(triggerRef.current))
    setActive(options.findIndex((o) => o.value === value))
    setOpen(true)
  }
  const pick = (index: number) => {
    const option = options[index]
    if (!option || option.disabled) return
    if (option.value !== value) onChange(option.value)
    close()
  }
  const step = (from: number, dir: 1 | -1) => {
    let i = from + dir
    while (options[i]?.disabled) i += dir
    if (options[i]) setActive(i)
  }

  const onOpenKey = (e: KeyboardEvent): boolean => {
    if (e.key === 'ArrowDown') step(active, 1)
    else if (e.key === 'ArrowUp') step(active < 0 ? options.length : active, -1)
    else if (e.key === 'Home') step(-1, 1)
    else if (e.key === 'End') step(options.length, -1)
    else if (e.key === 'Enter' || e.key === ' ') pick(active)
    else if (e.key === 'Escape') close()
    else return false
    return true
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Tab') return close()
    let handled: boolean
    if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!open) show()
      const hit = search(e.key)
      if (hit >= 0) setActive(hit)
      handled = true
    } else if (open) {
      handled = onOpenKey(e)
    } else {
      handled = ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)
      if (handled) show()
    }
    // Stop here so Escape closes only the list, not the dialog around it.
    if (handled) { e.preventDefault(); e.stopPropagation() }
  }

  return { open, active, setActive, style, triggerRef, listRef, toggle: () => (open ? close() : show()), pick, onKeyDown }
}
