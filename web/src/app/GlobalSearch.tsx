import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useT } from '../i18n'
import { scoped, useApp } from './useApp'

interface Hit {
  to: string
  label: string
  kind: string
}

// Search across the documents the role may open (top bar of the design).
export function GlobalSearch() {
  const t = useT()
  const navigate = useNavigate()
  const { db, companyId, can } = useApp()
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const needle = q.trim().toLowerCase()
  const hits: Hit[] = []
  if (needle) {
    const add = (text: string, hit: Hit) => {
      if (hits.length < 8 && text.toLowerCase().includes(needle)) hits.push(hit)
    }
    const name = (id: string) => db.contacts.find((c) => c.id === id)?.name ?? ''
    if (can('documents.view')) {
      for (const i of scoped(db.invoices, companyId)) add(`${i.number ?? ''} ${name(i.contactId)}`, { to: `/sales/invoices/${i.id}`, label: `${i.number ?? t('Draft')} · ${name(i.contactId)}`, kind: t('Invoice') })
      for (const b of scoped(db.bills, companyId)) add(`${b.number ?? ''} ${b.vendorRef} ${name(b.contactId)}`, { to: `/purchases/bills/${b.id}`, label: `${b.number ?? b.vendorRef} · ${name(b.contactId)}`, kind: t('Bill') })
      for (const c of scoped(db.contacts, companyId)) add(c.name, { to: `/${c.kind === 'customer' ? 'sales/customers' : 'purchases/vendors'}/${c.id}`, label: c.name, kind: c.kind === 'customer' ? t('Customer') : t('Vendor') })
    }
    if (can('accounts.view')) for (const a of scoped(db.accounts, companyId)) add(`${a.code} ${a.name}`, { to: can('reports.view') ? `/reports/general-ledger?account=${a.id}` : '/accounts', label: `${a.code} ${a.name}`, kind: t('Account') })
    if (can('journals.view')) for (const j of scoped(db.journals, companyId)) add(`${j.number ?? ''} ${j.memo}`, { to: `/journals/${j.id}`, label: `${j.number ?? t('Draft')} · ${j.memo}`, kind: t('Journal') })
  }

  return (
    <div className="relative min-w-0 max-w-sm flex-1">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (hits[0]) {
            navigate(hits[0].to)
            setQ('')
          }
        }}
      >
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQ('')}
          aria-label={t('Search')}
          placeholder={t('Search invoices, contacts, accounts, journals')}
          className="h-7 w-full rounded-xs border border-nav-line bg-nav-raised px-2 pr-14 text-[13px] text-white placeholder:text-nav-muted focus:border-[#4fa3b0] focus:bg-[#2f3843] focus:outline-none"
        />
        <kbd className="pointer-events-none absolute top-1 right-1.5 hidden rounded-xs border border-nav-line px-1 font-mono text-[10.5px] text-nav-muted sm:block">Ctrl K</kbd>
      </form>
      {needle && (
        <div className="absolute inset-x-0 z-40 mt-1 rounded-xs border border-[#9aa3ac] bg-surface py-1 text-ink shadow-[0_6px_18px_rgb(0_0_0/0.18)]">
          {hits.length === 0 && <p className="px-2 py-2 text-sm text-muted">{t('No results.')}</p>}
          {hits.map((h) => (
            <Link key={h.to} to={h.to} onClick={() => setQ('')} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm hover:bg-brand-soft">
              <span className="min-w-0 truncate">{h.label}</span>
              <span className="shrink-0 text-xs text-muted">{h.kind}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
