import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout } from '../api/auth'
import type { Permission } from '../domain/permissions'
import { useLang, useT } from '../i18n'
import { cx } from '../ui/kit'
import { useApp } from './useApp'

interface NavItem {
  to: string
  label: string
  perm?: Permission
  end?: boolean
}

interface NavGroup {
  label?: string
  items: NavItem[]
}

const NAV: NavGroup[] = [
  { items: [{ to: '/', label: 'Dashboard', end: true }] },
  {
    label: 'Sales',
    items: [
      { to: '/sales/invoices', label: 'Invoices', perm: 'documents.view' },
      { to: '/sales/payments', label: 'Payments received', perm: 'documents.view' },
      { to: '/sales/customers', label: 'Customers', perm: 'documents.view' },
    ],
  },
  {
    label: 'Purchases',
    items: [
      { to: '/purchases/bills', label: 'Bills', perm: 'documents.view' },
      { to: '/purchases/payments', label: 'Payments made', perm: 'documents.view' },
      { to: '/purchases/vendors', label: 'Vendors', perm: 'documents.view' },
    ],
  },
  { label: 'Cash and bank', items: [{ to: '/cash', label: 'Cash and bank', perm: 'documents.view' }] },
  {
    label: 'Accounting',
    items: [
      { to: '/journals', label: 'Journals', perm: 'journals.view' },
      { to: '/accounts', label: 'Chart of accounts', perm: 'accounts.view' },
      { to: '/periods', label: 'Periods', perm: 'periods.view' },
    ],
  },
  {
    label: 'Insight',
    items: [
      { to: '/reports', label: 'Reports', perm: 'reports.view' },
      { to: '/audit', label: 'Audit trail', perm: 'audit.view' },
    ],
  },
  { items: [{ to: '/settings', label: 'Settings', perm: 'settings.view' }] },
]

export const ROLE_LABEL: Record<string, string> = { owner: 'Owner', accountant: 'Accountant', staff: 'Staff', viewer: 'Viewer' }

export function LanguageToggle({ className }: { className?: string }) {
  const { lang, setLang } = useLang()
  return (
    <div className={cx('inline-flex rounded-md border border-line-strong text-xs', className)} role="group" aria-label="Language">
      {(['id', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={cx('px-2 py-1 font-medium uppercase first:rounded-l-md last:rounded-r-md', lang === l ? 'bg-ink text-white' : 'text-muted hover:text-ink')}
        >
          {l}
        </button>
      ))}
    </div>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT()
  const { can } = useApp()
  return (
    <nav className="flex flex-col gap-4 px-3 py-4" aria-label={t('Main navigation')}>
      {NAV.map((group, i) => {
        const items = group.items.filter((it) => !it.perm || can(it.perm))
        if (!items.length) return null
        const single = items.length === 1 && group.label === items[0].label
        return (
          <div key={i} className="flex flex-col gap-0.5">
            {group.label && !single && <p className="px-2 pb-1 text-[11px] font-semibold text-faint">{t(group.label)}</p>}
            {items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cx('rounded-md px-2 py-1.5 text-sm', isActive ? 'bg-brand-soft font-medium text-brand' : 'text-ink hover:bg-canvas')
                }
              >
                {t(it.label)}
              </NavLink>
            ))}
          </div>
        )
      })}
    </nav>
  )
}

export function Shell() {
  const t = useT()
  const { company, user, role } = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [location.pathname])

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="no-print hidden border-r border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <Brand name={company?.name} />
        <div className="flex-1 overflow-y-auto">
          <Sidebar />
        </div>
        <DevFooter />
      </aside>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-ink/40" aria-label={t('Close menu')} onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-surface shadow-xl">
            <Brand name={company?.name} />
            <div className="flex-1 overflow-y-auto">
              <Sidebar onNavigate={() => setOpen(false)} />
            </div>
            <DevFooter />
          </aside>
        </div>
      )}

      <div className="min-w-0">
        <header className="no-print sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur">
          <button type="button" className="rounded-md border border-line-strong px-2 py-1 text-sm lg:hidden" onClick={() => setOpen(true)}>
            {t('Menu')}
          </button>
          <p className="truncate text-sm font-medium text-ink lg:hidden">{company?.name}</p>
          <div className="ml-auto flex items-center gap-3">
            <LanguageToggle />
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-[13px] font-medium">{user?.fullName}</p>
              <p className="text-[11px] text-muted">{role ? t(ROLE_LABEL[role]) : ''}</p>
            </div>
            <button
              type="button"
              className="rounded-md px-2 py-1 text-[13px] text-muted hover:bg-canvas hover:text-ink"
              onClick={() => {
                logout()
                navigate('/login')
              }}
            >
              {t('Log out')}
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-[1200px] px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function Brand({ name }: { name?: string }) {
  return (
    <Link to="/" className="flex items-center gap-2 border-b border-line px-4 py-3">
      <img src="/favicon.svg" alt="" className="h-6 w-6" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold leading-tight">Ewpo</span>
        <span className="block truncate text-xs text-muted">{name}</span>
      </span>
    </Link>
  )
}

function DevFooter() {
  const t = useT()
  return (
    <div className="border-t border-line px-4 py-3 text-xs text-muted">
      <p>{t('Preview build: data stays in this browser.')}</p>
      <Link to="/outbox" className="text-brand hover:underline">
        {t('Simulated email outbox')}
      </Link>
    </div>
  )
}

export function NoAccess() {
  const t = useT()
  return (
    <div className="max-w-prose">
      <h1 className="text-xl font-semibold">{t('No access')}</h1>
      <p className="mt-2 text-muted">{t('Your role does not include this page. Ask the company Owner if you need it.')}</p>
      <Link to="/" className="mt-3 inline-block text-brand hover:underline">
        {t('Back to dashboard')}
      </Link>
    </div>
  )
}

export function Guard({ perm, children }: { perm: Permission; children: ReactNode }) {
  const { can } = useApp()
  return can(perm) ? <>{children}</> : <NoAccess />
}
