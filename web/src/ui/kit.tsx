import type Decimal from 'decimal.js'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import { useApp } from '../app/useApp'
import { ApiError } from '../domain/errors'
import { formatMoney, parseAmountInput } from '../domain/money'
import type { Money } from '../domain/types'
import { useT, type T } from '../i18n'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

// ---------- Buttons ----------

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white border border-brand-hover hover:bg-brand-hover active:bg-[#073f49]',
  secondary: 'bg-gradient-to-b from-white to-[#f1f3f5] text-ink border border-line-strong hover:from-[#f7f8f9] hover:to-[#e9ecef] active:from-[#e6e9ec] active:to-[#e6e9ec]',
  danger: 'bg-surface text-danger border border-danger/45 hover:bg-danger-soft',
  ghost: 'text-ink-2 hover:bg-black/5 border border-transparent',
}
const sizes = { sm: 'h-[26px] px-2 text-[13px]', md: 'h-8 px-3 text-sm' }

export function buttonClass(variant: Variant = 'secondary', size: 'sm' | 'md' = 'md'): string {
  return cx(
    'inline-flex items-center justify-center gap-1.5 rounded-sm font-semibold whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed',
    variants[variant],
    sizes[size],
  )
}

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return <button type={type} className={cx(buttonClass(variant, size), className)} {...rest} />
}

export function LinkButton({ variant = 'secondary', size = 'md', className, ...rest }: LinkProps & { variant?: Variant; size?: 'sm' | 'md' }) {
  return <Link className={cx(buttonClass(variant, size), className)} {...rest} />
}

// ---------- Form controls ----------

const control =
  'w-full rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink shadow-[inset_0_1px_1px_rgb(0_0_0/0.04)] placeholder:text-faint hover:border-[#a9b1b9] focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:bg-head disabled:text-muted aria-invalid:border-danger aria-invalid:bg-danger-soft/40'

export function Field({ label, hint, error, required, children, className }: { label: string; hint?: string; error?: string; required?: boolean; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={cx('flex flex-col gap-0.5', className)}>
      <label htmlFor={id} className="text-[13px] font-semibold text-ink-2">
        {label}
        {required && <span aria-hidden="true" className="text-danger"> *</span>}
      </label>
      {children(id)}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  )
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(control, 'h-8', className)} {...rest} />
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(control, 'h-8 pr-7', className)} {...rest}>
      {children}
    </select>
  )
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(control, 'py-1.5', className)} rows={3} {...rest} />
}

// Shows the company's number format while editing stays free-form; the value
// handed back is a plain decimal string.
export function MoneyInput({ value, onChange, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onChange: (v: string) => void }) {
  const { company } = useApp()
  const format = company?.numberFormat ?? 'id'
  const shown = (v: string) => (v === '' ? '' : formatMoney(v, format))
  const [text, setText] = useState(shown(value))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(shown(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, format])
  return (
    <input
      inputMode="decimal"
      className={cx(control, 'h-8 text-right num', className)}
      value={text}
      onFocus={() => (focused.current = true)}
      onChange={(e) => {
        setText(e.target.value)
        const parsed = parseAmountInput(e.target.value, format)
        onChange(parsed ?? (e.target.value.trim() === '' ? '' : value))
      }}
      onBlur={() => {
        focused.current = false
        setText(shown(value))
      }}
      {...rest}
    />
  )
}

// ---------- Layout ----------

export function PageHeader({ title, subtitle, actions, back }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <div className="-mx-4 -mt-3 mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line-strong bg-surface px-4 py-2 lg:-mx-5 lg:px-5">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="text-xs font-semibold text-brand hover:underline">
            {back.label}
            <span aria-hidden className="mx-1.5 font-normal text-faint">/</span>
          </Link>
        )}
        <h1 className={cx('text-xl leading-tight font-semibold text-ink', back && 'inline')}>{title}</h1>
        {subtitle && <div className="mt-0.5 text-[13px] text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  )
}

export function Panel({ title, actions, children, className, bodyClass }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx('border border-line-strong bg-surface', className)}>
      {(title || actions) && (
        <header className="flex min-h-8 flex-wrap items-center justify-between gap-2 border-b border-line-strong bg-head px-3 py-1">
          {title && <h2 className="text-xs font-bold tracking-[0.04em] text-ink-2 uppercase">{title}</h2>}
          {actions}
        </header>
      )}
      <div className={bodyClass ?? 'p-3'}>{children}</div>
    </section>
  )
}

export const table = {
  wrap: 'relative overflow-x-auto',
  table: 'w-full border-collapse text-sm',
  th: 'h-7 border-b border-line-strong bg-head px-2.5 text-left text-[11px] font-bold tracking-[0.04em] text-muted uppercase whitespace-nowrap [&+th]:border-l [&+th]:border-l-line',
  thNum: 'h-7 border-b border-line-strong bg-head px-2.5 text-right text-[11px] font-bold tracking-[0.04em] text-muted uppercase whitespace-nowrap [&+th]:border-l [&+th]:border-l-line',
  td: 'border-b border-line px-2.5 py-[5px] align-top [&+td]:border-l [&+td]:border-l-line/70',
  tdNum: 'border-b border-line px-2.5 py-[5px] text-right align-top num [&+td]:border-l [&+td]:border-l-line/70',
  row: 'even:bg-zebra hover:!bg-brand-soft/60',
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1.5 px-3 py-6">
      <p className="font-semibold text-ink">{title}</p>
      {body && <p className="max-w-prose text-sm text-muted">{body}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  )
}

type Tone = 'danger' | 'warn' | 'ok' | 'info'
const tones: Record<Tone, string> = {
  danger: 'border-danger/30 border-l-danger bg-danger-soft text-danger',
  warn: 'border-warn/30 border-l-warn bg-warn-soft text-warn',
  ok: 'border-ok/30 border-l-ok bg-ok-soft text-ok',
  info: 'border-info/25 border-l-info bg-info-soft text-info',
}

export function Notice({ tone = 'info', title, children, className }: { tone?: Tone; title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('rounded-sm border border-l-[3px] px-3 py-1.5 text-sm', tones[tone], className)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
    </div>
  )
}

// API messages carry English text plus raw parameters; money parameters
// ("100000.00") are shown in the company number format, text parameters are
// translated when a translation exists.
type Fmt = (v: string) => string
const MONEY_PARAM = /^-?\d+\.\d{2}$/

function renderParams(t: T, params: Record<string, string | number>, fmt?: Fmt): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params)) {
    if (typeof v !== 'string') out[k] = v
    else if (fmt && MONEY_PARAM.test(v)) out[k] = fmt(v)
    else out[k] = t(v)
  }
  return out
}

export function errorText(t: T, e: unknown, fmt?: Fmt): string {
  if (e instanceof ApiError) return t(e.message, renderParams(t, e.params, fmt))
  return t('Something went wrong. Try again.')
}

export function fieldErrors(t: T, e: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (e instanceof ApiError) {
    for (const d of e.details) {
      if (d.field) out[d.field] = t(d.message, renderParams(t, d.params ?? {}))
    }
  }
  return out
}

export function ErrorNotice({ error, className }: { error: unknown; className?: string }) {
  const t = useT()
  const { money } = useApp()
  if (!error) return null
  return (
    <Notice tone="danger" className={className}>
      {errorText(t, error, (v) => money(v))}
    </Notice>
  )
}

// Runs an async action, tracks pending state and keeps the error for display.
export function useAction() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function run<R>(fn: () => Promise<R>): Promise<R | undefined> {
    setPending(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(e)
      if (!(e instanceof ApiError)) console.error(e)
      return undefined
    } finally {
      setPending(false)
    }
  }
  return { run, pending, error, setError }
}

export function MoneyText({ value, className, strong }: { value: Money | Decimal; className?: string; strong?: boolean }) {
  const { money } = useApp()
  return <span className={cx('num', strong && 'font-semibold', className)}>{money(value)}</span>
}

// ---------- Status ----------

const statusStyle: Record<string, string> = {
  draft: 'bg-head text-muted border-line-strong before:bg-faint',
  submitted: 'bg-warn-soft text-warn border-warn/35 before:bg-warn',
  sent: 'bg-info-soft text-info border-info/30 before:bg-info',
  approved: 'bg-info-soft text-info border-info/30 before:bg-info',
  partially_paid: 'bg-warn-soft text-warn border-warn/35 before:bg-warn',
  paid: 'bg-ok-soft text-ok border-ok/35 before:bg-ok',
  posted: 'bg-ok-soft text-ok border-ok/35 before:bg-ok',
  overdue: 'bg-danger-soft text-danger border-danger/35 before:bg-danger',
  void: 'bg-head text-faint border-line line-through before:bg-faint',
  open: 'bg-ok-soft text-ok border-ok/35 before:bg-ok',
  closed: 'bg-head text-muted border-line-strong before:bg-muted',
  hard_locked: 'bg-ink text-white border-ink before:bg-white',
  failed: 'bg-danger-soft text-danger border-danger/35 before:bg-danger',
  reversed: 'bg-head text-muted border-line-strong before:bg-muted',
}

export const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Awaiting approval',
  sent: 'Sent',
  approved: 'Approved',
  partially_paid: 'Partially paid',
  paid: 'Paid',
  posted: 'Posted',
  overdue: 'Overdue',
  void: 'Void',
  open: 'Open',
  closed: 'Closed',
  hard_locked: 'Hard locked',
  failed: 'Send failed',
  reversed: 'Reversed',
}

export function StatusBadge({ status }: { status: string }) {
  const t = useT()
  return (
    <span className={cx('inline-flex h-5 items-center gap-1.5 rounded-xs border px-1.5 text-[11px] font-bold tracking-[0.03em] whitespace-nowrap uppercase before:h-1.5 before:w-1.5 before:shrink-0', statusStyle[status] ?? statusStyle.draft)}>
      {t(STATUS_LABEL[status] ?? status)}
    </span>
  )
}

// ---------- Dialog ----------

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={cx('m-auto w-[calc(100%-2rem)] rounded-sm border border-[#8e98a2] bg-surface p-0 text-ink shadow-[0_12px_32px_rgb(0_0_0/0.28)]', wide ? 'max-w-3xl' : 'max-w-lg')}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex h-9 items-center justify-between bg-nav pr-1 pl-3 text-nav-text">
            <h2 className="text-sm font-semibold">{title}</h2>
            <button type="button" onClick={onClose} className="flex h-7 w-8 items-center justify-center rounded-xs text-lg leading-none text-nav-muted hover:bg-white/10 hover:text-white" aria-label="Close">
              ×
            </button>
          </header>
          <div className="overflow-y-auto p-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-1.5 border-t border-line-strong bg-head px-3 py-2">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

// A destructive or state-changing action that needs a written reason
// (void, reject, reopen). The reason ends up in the audit trail.
export function ReasonDialog({
  open,
  onClose,
  title,
  description,
  label,
  confirmLabel,
  onConfirm,
  danger = true,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  label: string
  confirmLabel: string
  onConfirm: (reason: string) => Promise<void>
  danger?: boolean
}) {
  const t = useT()
  const [reason, setReason] = useState('')
  const action = useAction()
  useEffect(() => {
    if (open) {
      setReason('')
      action.setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={action.pending || !reason.trim()}
            onClick={() =>
              action.run(async () => {
                await onConfirm(reason)
                onClose()
              })
            }
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {description && <div className="text-sm text-muted">{description}</div>}
        <Field label={label} required>
          {(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />}
        </Field>
        <ErrorNotice error={action.error} />
      </div>
    </Modal>
  )
}

export function Dl({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] border-t border-line text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="border-b border-line bg-head px-2.5 py-1 text-[13px] font-semibold text-muted">{k}</dt>
          <dd className="min-w-0 border-b border-line px-2.5 py-1 break-words">{v || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}
