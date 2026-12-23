import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout } from '../api/auth'
import { periodLabel } from '../domain/dates'
import type { Permission } from '../domain/permissions'
import { useLang, useT } from '../i18n'
import { cx } from '../ui/kit'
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

export function LanguageToggle({ className, dark }: { className?: string; dark?: boolean }) {
  const { lang, setLang } = useLang()
  return (
    <div className={cx('inline-flex rounded-sm border text-xs', dark ? 'border-nav-line' : 'border-line-strong', className)} role="group" aria-label="Language">
      {(['id', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={cx('h-6 px-2 font-semibold uppercase', lang === l ? (dark ? 'bg-nav-active text-white' : 'bg-ink text-white') : dark ? 'text-nav-muted hover:text-white' : 'text-muted hover:text-ink')}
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

// The module tree on the left: light, compact, one level of groups.
function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT()
  const { can } = useApp()
  const taskCount = useTasks().length
  return (
    <nav className="flex flex-col py-1.5" aria-label={t('Main navigation')}>
      {NAV.map((group, i) => {
        const items = group.items.filter((it) => !it.perm || can(it.perm))
        if (!items.length) return null
        const single = items.length === 1 && group.label === items[0].label
        return (
          <div key={i} className={cx('flex flex-col', i > 0 && 'mt-1.5 border-t border-side-line pt-1.5')}>
            {group.label && !single && <p className="px-4 pt-1 pb-0.5 text-[11px] font-bold tracking-[0.06em] text-faint uppercase">{t(group.label)}</p>}
            {items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cx(
                    'relative flex h-7 items-center gap-2 pr-3 pl-4 text-[13.5px]',
                    isActive
                      ? 'bg-surface font-semibold text-ink shadow-[inset_0_1px_0_var(--color-side-line),inset_0_-1px_0_var(--color-side-line)] before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-brand [&_svg]:text-brand'
                      : 'text-ink-2 hover:bg-side-hover [&_svg]:text-faint',
                  )
                }
              >
                <Icon name={it.icon} />
                <span className="flex-1 truncate">{t(it.label)}</span>
                {it.to === '/queue' && taskCount > 0 && <span className="min-w-[20px] rounded-xs bg-brand px-1 text-center text-[11px] leading-4 font-bold text-white">{taskCount}</span>}
              </NavLink>
            ))}
          </div>
        )
      })}
    </nav>
  )
}

function SidebarColumn({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT()
  return (
    <>
      <div className="flex-1 overflow-y-auto">
        <Sidebar onNavigate={onNavigate} />
      </div>
      <div className="border-t border-side-line px-4 py-2 text-xs">
        <Link to="/outbox" onClick={onNavigate} className="font-semibold text-brand hover:underline">
          {t('Simulated email outbox')}
        </Link>
      </div>
    </>
  )
}

const barButton = 'flex h-7 items-center gap-1.5 rounded-xs px-2 text-[13px] text-nav-text hover:bg-white/10'

function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useT()
  const { lang } = useLang()
  const { db, company, companyId, today, user, role, can } = useApp()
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
    <header className="no-print z-30 flex h-10 shrink-0 items-center gap-2 border-b border-black/40 bg-nav pr-2 pl-2 text-nav-text lg:pl-0">
      <button type="button" aria-label={t('Menu')} className={cx(barButton, 'lg:hidden')} onClick={onMenu}>
        <Icon name="menu" />
      </button>
      <Link to="/" className="flex h-full shrink-0 items-center gap-2 px-2 lg:w-[220px] lg:border-r lg:border-nav-line lg:px-4">
        <img src="/favicon.svg" alt="" className="h-5 w-5" />
        <span className="text-[15px] font-bold tracking-tight text-white">Ewpo</span>
        <span className="hidden text-[11px] font-semibold tracking-[0.08em] text-nav-muted uppercase xl:inline">{t('Accounting')}</span>
      </Link>
      <div className="hidden min-w-0 shrink items-center gap-2 border-r border-nav-line pr-3 pl-1 md:flex">
        <span className="truncate text-[13px] font-semibold text-white">{company?.name}</span>
        <span className="rounded-xs border border-nav-line px-1 text-[10.5px] font-semibold text-nav-muted">{company?.baseCurrency ?? 'IDR'}</span>
      </div>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1">
        {period && (
          <Link to="/periods" className={cx(barButton, 'hidden md:flex')} title={t('Periods')}>
            <span className="text-nav-muted">{t('Period')}</span>
            <span className="font-semibold text-white">{periodLabel(period.startDate, lang)}</span>
            <span aria-hidden className={cx('h-1.5 w-1.5', period.status === 'open' ? 'bg-[#4cc38a]' : 'bg-nav-muted')} />
            <span className="sr-only">{period.status}</span>
          </Link>
        )}
        {allowed.length > 0 && (
          <Menu button={<>+ {t('Create')}</>} panelClassName="w-56" buttonClassName="ml-1 inline-flex h-7 items-center gap-1 rounded-xs border border-[#0d7686] bg-brand px-2.5 text-[13px] font-semibold text-white hover:bg-[#0d6f80]">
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
          buttonClassName={cx(barButton, 'relative w-8 justify-center px-0')}
          button={
            <>
              <Icon name="bell" />
              {tasks.length > 0 && <span className="absolute top-0 right-0 flex h-3.5 min-w-3.5 items-center justify-center rounded-xs bg-[#d9483b] px-0.5 text-[10px] leading-none font-bold text-white">{tasks.length}</span>}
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
          <Link to="/queue" className={cx(menuItem, 'font-semibold text-brand')}>
            {t('See all')}
          </Link>
        </Menu>
        <Menu
          label={t('Account menu')}
          buttonClassName={cx(barButton, 'pl-1')}
          button={
            <>
              <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-xs bg-nav-active text-[11px] font-bold text-white">
                {initials}
              </span>
              <span className="hidden text-[13px] font-semibold sm:block">{user?.fullName}</span>
            </>
          }
        >
          <div className="border-b border-line px-2 pt-1 pb-2">
            <p className="text-sm font-semibold">{user?.fullName}</p>
            <p className="text-xs text-muted">{role ? t(ROLE_LABEL[role]) : ''}</p>
          </div>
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

// The strip along the bottom, as in a desktop accounting package: who is
// working in which company and period.
function StatusBar() {
  const t = useT()
  const { lang } = useLang()
  const { db, company, companyId, today, user, role } = useApp()
  const period = db.periods.find((p) => p.companyId === companyId && p.startDate <= today && p.endDate >= today)
  const cell = 'flex h-full items-center gap-1.5 border-l border-line-strong px-2.5'
  return (
    <footer className="no-print hidden h-6 shrink-0 items-center border-t border-line-strong bg-head text-[11.5px] text-muted lg:flex">
      <span className="flex h-full items-center gap-1.5 px-3">
        <span aria-hidden className="h-1.5 w-1.5 bg-ok" />
        {t('Preview build: data stays in this browser.')}
      </span>
      <span className="ml-auto" />
      <span className={cell}>{company?.name}</span>
      {period && (
        <span className={cell}>
          {t('Period')} <strong className="font-semibold text-ink-2">{periodLabel(period.startDate, lang)}</strong> · {t(period.status === 'open' ? 'Open' : period.status === 'closed' ? 'Closed' : 'Hard locked')}
        </span>
      )}
      <span className={cell}>{company?.baseCurrency ?? 'IDR'}</span>
      <span className={cell}>
        {user?.fullName} · {role ? t(ROLE_LABEL[role]) : ''}
      </span>
      <span className={cx(cell, 'num')}>{today}</span>
    </footer>
  )
}

export function Shell() {
  const t = useT()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [location.pathname])

  return (
    <div className="flex min-h-screen flex-col lg:h-screen print:block print:h-auto">
      <TopBar onMenu={() => setOpen(true)} />
      <div className="flex min-h-0 flex-1">
        <aside className="no-print hidden w-[220px] shrink-0 flex-col border-r border-line-strong bg-side lg:flex">
          <SidebarColumn />
        </aside>

        {open && (
          <div className="no-print fixed inset-0 z-40 lg:hidden">
            <button type="button" className="absolute inset-0 bg-ink/40" aria-label={t('Close menu')} onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-line-strong bg-side shadow-xl">
              <SidebarColumn onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1 px-4 pt-3 pb-6 lg:overflow-y-auto lg:px-5 print:overflow-visible">
          <Outlet />
        </main>
      </div>
      <StatusBar />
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
