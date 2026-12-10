import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout } from '../api/auth'
import { periodLabel } from '../domain/dates'
import type { Permission } from '../domain/permissions'
import { useLang, useT } from '../i18n'
import { cx, StatusBadge } from '../ui/kit'
import { Menu, menuItem } from '../ui/Menu'
import { GlobalSearch } from './GlobalSearch'
import { Icon, type IconName } from './icons'
import { useApp } from './useApp'
import { workQueue } from './workQueue'

interface NavItem {
  to: string
  label: string
  icon: IconName
  perm?: Permission
  end?: boolean
}

interface NavGroup {
  label?: string
  items: NavItem[]
}

const NAV: NavGroup[] = [
  { items: [{ to: '/', icon: 'home', label: 'Dashboard', end: true }, { to: '/queue', icon: 'inbox', label: 'Work queue' }] },
  {
    label: 'Sales',
    items: [
      { to: '/sales/invoices', icon: 'file', label: 'Invoices', perm: 'documents.view' },
      { to: '/sales/payments', icon: 'down', label: 'Payments received', perm: 'documents.view' },
      { to: '/sales/customers', icon: 'users', label: 'Customers', perm: 'documents.view' },
    ],
  },
  {
    label: 'Purchases',
    items: [
      { to: '/purchases/bills', icon: 'receipt', label: 'Bills', perm: 'documents.view' },
      { to: '/purchases/payments', icon: 'up', label: 'Payments made', perm: 'documents.view' },
      { to: '/purchases/vendors', icon: 'truck', label: 'Vendors', perm: 'documents.view' },
    ],
  },
  { label: 'Cash and bank', items: [{ to: '/cash', icon: 'wallet', label: 'Cash and bank', perm: 'documents.view' }] },
  {
    label: 'Accounting',
    items: [
      { to: '/journals', icon: 'book', label: 'Journals', perm: 'journals.view' },
      { to: '/accounts', icon: 'list', label: 'Chart of accounts', perm: 'accounts.view' },
      { to: '/periods', icon: 'lock', label: 'Periods', perm: 'periods.view' },
    ],
  },
  {
    label: 'Insight',
    items: [
      { to: '/reports', icon: 'chart', label: 'Reports', perm: 'reports.view' },
      { to: '/audit', icon: 'shield', label: 'Audit trail', perm: 'audit.view' },
    ],
  },
  { items: [{ to: '/settings', icon: 'gear', label: 'Settings', perm: 'settings.view' }] },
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

function useTasks() {
  const t = useT()
  const { lang } = useLang()
  const { db, companyId, today, can, user } = useApp()
  return workQueue({ db, companyId, today, userId: user?.id, can, t, lang })
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT()
  const { can } = useApp()
  const taskCount = useTasks().length
  return (
    <nav className="flex flex-col gap-3.5 px-2.5 py-3" aria-label={t('Main navigation')}>
      {NAV.map((group, i) => {
        const items = group.items.filter((it) => !it.perm || can(it.perm))
        if (!items.length) return null
        const single = items.length === 1 && group.label === items[0].label
        return (
          <div key={i} className="flex flex-col gap-px">
            {group.label && !single && <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-nav-muted uppercase">{t(group.label)}</p>}
            {items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cx('flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm', isActive ? 'bg-nav-active font-semibold text-white' : 'text-nav-text hover:bg-nav-raised')
                }
              >
                <Icon name={it.icon} />
                <span className="flex-1">{t(it.label)}</span>
                {it.to === '/queue' && taskCount > 0 && <span className="min-w-[18px] rounded-full bg-[#2f6bff] px-1 text-center text-[11px] font-semibold text-white">{taskCount}</span>}
              </NavLink>
            ))}
          </div>
        )
      })}
    </nav>
  )
}

function SidebarColumn({ onNavigate }: { onNavigate?: () => void }) {
  const { company } = useApp()
  const t = useT()
  const initials = (company?.name ?? '').replace(/^(PT|CV|UD)\s+/i, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <>
      <Link to="/" onClick={onNavigate} className="flex h-[52px] shrink-0 items-center gap-2.5 border-b border-nav-line px-4">
        <img src="/favicon.svg" alt="" className="h-6.5 w-6.5" />
        <span className="text-[15px] font-bold tracking-tight text-white">Ewpo</span>
      </Link>
      <div className="mx-3 mt-3 flex items-center gap-2.5 rounded-lg border border-nav-line bg-nav-raised px-2.5 py-2">
        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#24426e] text-xs font-semibold text-white">
          {initials}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-semibold text-white">{company?.name}</span>
          <span className="block text-[11px] text-nav-muted">{company?.baseCurrency ?? 'IDR'}</span>
        </span>
      </div>
      <div className="flex-1 overflow-y-auto">
        <Sidebar onNavigate={onNavigate} />
      </div>
      <div className="border-t border-nav-line px-4 py-3 text-xs text-nav-muted">
        <p>{t('Preview build: data stays in this browser.')}</p>
        <Link to="/outbox" className="text-[#a9c1ff] hover:underline">
          {t('Simulated email outbox')}
        </Link>
      </div>
    </>
  )
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useT()
  const { lang } = useLang()
  const { db, companyId, today, user, role, can } = useApp()
  const navigate = useNavigate()
  const period = db.periods.find((p) => p.companyId === companyId && p.startDate <= today && p.endDate >= today)
  const initials = (user?.fullName ?? '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const create: Array<[string, string, Permission]> = [
    ['/sales/invoices/new', t('New invoice'), 'documents.create'],
    ['/sales/payments/new', t('Receive payment'), 'payments.create'],
    ['/purchases/bills/new', t('Record bill'), 'documents.create'],
    ['/purchases/payments/new', t('Pay a vendor'), 'payments.create'],
    ['/cash/new?type=out', t('Money spent'), 'cash.create'],
    ['/journals/new', t('New journal'), 'journals.draft'],
  ]
  const allowed = create.filter(([, , perm]) => can(perm))
  const tasks = useTasks()
  return (
    <header className="no-print sticky top-0 z-30 flex min-h-[52px] items-center gap-3 border-b border-line bg-surface px-4">
      <button type="button" aria-label={t('Menu')} className="rounded-md border border-line-strong p-1.5 lg:hidden" onClick={onMenu}>
        <Icon name="menu" />
      </button>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-2">
        {period && (
          <Link to="/periods" className="hidden h-8 items-center gap-2 rounded-md border border-line-strong px-2.5 text-sm hover:bg-canvas md:inline-flex">
            {periodLabel(period.startDate, lang)} <StatusBadge status={period.status} />
          </Link>
        )}
        {allowed.length > 0 && (
          <Menu button={<>+ {t('Create')}</>} buttonClassName="inline-flex h-8 items-center gap-1 rounded-md bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-hover">
            {allowed.map(([to, label]) => (
              <Link key={to} to={to} className={menuItem}>
                {label}
              </Link>
            ))}
          </Menu>
        )}
        <Menu
          label={t('Notifications')}
          panelClassName="w-72"
          buttonClassName="relative flex h-8 w-8 items-center justify-center rounded-md border border-line-strong hover:bg-canvas"
          button={
            <>
              <Icon name="bell" />
              {tasks.length > 0 && <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">{tasks.length}</span>}
            </>
          }
        >
          {tasks.length === 0 && <p className="px-2 py-2 text-sm text-muted">{t('Nothing to do right now.')}</p>}
          {tasks.slice(0, 5).map((task) => (
            <Link key={task.key} to={task.to} className={menuItem}>
              <span className="block text-xs text-muted">{task.tag}</span>
              <span className="block truncate">{task.doc}</span>
            </Link>
          ))}
          <Link to="/queue" className={cx(menuItem, 'text-brand')}>
            {t('See all')}
          </Link>
        </Menu>
        <Menu
          label={t('Account menu')}
          buttonClassName="flex h-8 items-center gap-2 rounded-md px-1 hover:bg-canvas"
          button={
            <>
              <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full bg-[#dce6fb] text-[11px] font-bold text-brand">
                {initials}
              </span>
              <span className="hidden text-left leading-tight sm:block">
                <span className="block text-sm font-semibold">{user?.fullName}</span>
                <span className="block text-[11px] text-muted">{role ? t(ROLE_LABEL[role]) : ''}</span>
              </span>
            </>
          }
        >
          <div className="flex items-center justify-between px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
            <span className="text-sm text-muted">{t('Language')}</span>
            <LanguageToggle />
          </div>
          {can('settings.view') && (
            <Link to="/settings" className={menuItem}>
              {t('Settings')}
            </Link>
          )}
          <button
            type="button"
            className={menuItem}
            onClick={() => {
              logout()
              navigate('/login')
            }}
          >
            {t('Log out')}
          </button>
        </Menu>
      </div>
    </header>
  )
}

export function Shell() {
  const t = useT()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [location.pathname])

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="no-print hidden bg-nav lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <SidebarColumn />
      </aside>

      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <button type="button" className="absolute inset-0 bg-ink/40" aria-label={t('Close menu')} onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-nav shadow-xl">
            <SidebarColumn onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="min-w-0">
        <TopBar onMenu={() => setOpen(true)} />
        <main className="mx-auto max-w-[1240px] px-4 py-5 lg:px-6">
          <Outlet />
        </main>
      </div>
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
