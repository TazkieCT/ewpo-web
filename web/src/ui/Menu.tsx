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
        <div onClick={() => setOpen(false)} className={cx('absolute right-0 z-40 mt-1 w-64 rounded-xs border border-[#9aa3ac] bg-surface py-1 text-ink shadow-[0_6px_18px_rgb(0_0_0/0.18)]', panelClassName)}>
          {children}
        </div>
      )}
    </div>
  )
}

export const menuItem = 'block w-full px-3 py-1.5 text-left text-sm text-ink hover:bg-brand hover:text-white [&:hover_*]:text-white'
