import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from './kit'

// A button with a drop-down panel. Closes on outside click, Escape and
// whenever something inside it is clicked.
export function Menu({ button, label, children, buttonClassName, panelClassName }: { button: ReactNode; label?: string; children: ReactNode; buttonClassName?: string; panelClassName?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} className={buttonClassName} onClick={() => setOpen((v) => !v)}>
        {button}
      </button>
      {open && (
        <div onClick={() => setOpen(false)} className={cx('absolute right-0 z-40 mt-1 w-64 rounded-lg border border-line-strong bg-surface p-1.5 shadow-lg', panelClassName)}>
          {children}
        </div>
      )}
    </div>
  )
}

export const menuItem = 'block w-full rounded px-2 py-2 text-left text-sm text-ink hover:bg-canvas'
