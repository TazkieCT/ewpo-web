import { useState } from 'react'
import { Link } from 'react-router-dom'
import { closeChecklist, closePeriod, hardLockPeriod, reopenPeriod, type ChecklistItem } from '../../api/periods'
import { scoped, useApp } from '../../app/useApp'
import { periodLabel } from '../../domain/dates'
import type { Period } from '../../domain/types'
import { useLang, useT } from '../../i18n'
import { Button, cx, ErrorNotice, Modal, PageHeader, Panel, ReasonDialog, StatusBadge, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'

// Process flow 5 (month-end close) and the period lifecycle (flow 7).
export function PeriodsPage() {
  const t = useT()
  const { lang } = useLang()
  const toast = useToast()
  const { db, companyId, today, can, date, timestamp, money } = useApp()
  const [closing, setClosing] = useState<Period | null>(null)
  const [reopening, setReopening] = useState<Period | null>(null)
  const [locking, setLocking] = useState<Period | null>(null)
  const years = scoped(db.fiscalYears, companyId).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const periods = scoped(db.periods, companyId).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const nextToClose = periods.find((p) => p.status === 'open')
  const lastClosed = [...periods].reverse().find((p) => p.status === 'closed')
  // FR-044: hard lock goes oldest first, so only the earliest closed period qualifies.
  const nextToLock = periods.find((p) => p.status === 'closed')
  const statusText = (p: Period) => (p.status === 'hard_locked' ? t('Hard locked') : p.status === 'closed' ? t('Closed') : t('Open'))
  const historyAction = (action: string) => (action === 'close' ? t('Closed') : action === 'hard_lock' ? t('Hard locked') : t('Reopened'))
  const userName = (id?: string) => db.users.find((u) => u.id === id)?.fullName ?? ''
  const items = nextToClose ? closeChecklist(db, companyId, nextToClose.id) : []
  const blockers = items.filter((i) => i.level === 'blocker').length
  const warnings = items.filter((i) => i.level === 'warning').length
  const year = periods.filter((p) => p.fiscalYearId === (nextToClose ?? periods.find((x) => x.startDate <= today && x.endDate >= today))?.fiscalYearId)
  const history = scoped(db.auditLogs, companyId)
    .filter((l) => l.entityType === 'period')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5)
  const itemText = (i: ChecklistItem) => t(i.message, i.key === 'year_end' && i.params ? { amount: money(String(i.params.amount)) } : i.params)

  return (
    <>
      <PageHeader
        title={t('Accounting periods')}
        subtitle={t('Close each month after review. Nothing can be posted into a closed period; to correct it, reopen it first. After audit or tax filing, the Owner can hard lock a period for good.')}
        actions={
          can('reports.view') && (
            <Link to="/reports/trial-balance" className="text-sm text-brand hover:underline">
              {t('Review the trial balance first')}
            </Link>
          )
        }
      />
      <div className="mb-3 grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
        {nextToClose ? (
          <Panel
            title={t('Next to close: {period}', { period: periodLabel(nextToClose.startDate, lang) })}
            actions={
              <span className="text-xs text-muted">
                {t('{blockers} blocking, {warnings} warnings', { blockers, warnings })}
              </span>
            }
            bodyClass="p-0"
          >
            <ol>
              {items.map((i) => (
                <li key={i.key} className={cx('flex items-start gap-3 border-b border-line px-4 py-3', i.level === 'warning' && 'bg-warn-soft/40')}>
                  <span aria-hidden className={cx('mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-bold', i.level === 'blocker' ? 'border-danger text-danger' : i.level === 'warning' ? 'border-warn text-warn' : 'border-line-strong text-muted')}>
                    {i.level === 'info' ? 'i' : '!'}
                  </span>
                  <span className="flex-1">{itemText(i)}</span>
                  {i.link && (
                    <Link to={i.link} className="text-xs text-brand hover:underline">
                      {t('Review')}
                    </Link>
                  )}
                </li>
              ))}
              {blockers === 0 && warnings === 0 && <li className="border-b border-line bg-ok-soft px-4 py-3 text-ok">✓ {t('No blocking issues or warnings.')}</li>}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="max-w-md text-xs text-muted">{t('After closing, entries dated in this period are rejected. Only the Owner can reopen it.')}</p>
              {can('periods.close') && (
                <Button variant="primary" disabled={blockers > 0} onClick={() => setClosing(nextToClose)}>
                  {t('Close {period}', { period: periodLabel(nextToClose.startDate, lang) })}
                </Button>
              )}
            </div>
          </Panel>
        ) : (
          <Panel>
            <p className="text-muted">{t('All periods are closed.')}</p>
          </Panel>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <Panel title={t('This fiscal year')}>
            <div className="grid grid-cols-4 gap-1">
              {year.map((p) => (
                <span
                  key={p.id}
                  title={`${periodLabel(p.startDate, lang)} · ${statusText(p)}`}
                  className={cx('rounded py-1.5 text-center text-xs font-medium', p.status === 'hard_locked' ? 'bg-ink text-white' : p.status === 'closed' ? 'bg-canvas text-muted' : 'bg-ok-soft text-ok', p.id === nextToClose?.id && 'bg-warn-soft text-warn outline-2 outline-[#e3a13b]')}
                >
                  {periodLabel(p.startDate, lang).slice(0, 3)}
                </span>
              ))}
            </div>
          </Panel>
          {history.length > 0 && (
            <Panel title={t('Close history')}>
              <ol className="flex flex-col gap-2 text-xs">
                {history.map((l) => {
                  const p = periods.find((x) => x.id === l.entityId)
                  return (
                    <li key={l.id} className="flex justify-between gap-3">
                      <span>
                        {p ? periodLabel(p.startDate, lang) : ''} · {historyAction(l.action)} · {userName(l.userId)}
                      </span>
                      <span className="num text-muted">{timestamp(l.createdAt)}</span>
                    </li>
                  )
                })}
              </ol>
            </Panel>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        {years.map((fy) => (
          <Panel key={fy.id} title={t('Fiscal year {from} to {to}', { from: date(fy.startDate), to: date(fy.endDate) })} bodyClass="p-0">
            <div className={table.wrap}>
              <table className={table.table}>
                <thead>
                  <tr>
                    <th className={table.th}>{t('Period')}</th>
                    <th className={table.th}>{t('Status')}</th>
                    <th className={table.th}>{t('Closed by')}</th>
                    <th className={table.th} />
                  </tr>
                </thead>
                <tbody>
                  {periods
                    .filter((p) => p.fiscalYearId === fy.id)
                    .map((p) => {
                      const current = p.startDate <= today && p.endDate >= today
                      return (
                        <tr key={p.id} className={cx(current && 'bg-brand-soft/50')}>
                          <td className={table.td}>
                            {periodLabel(p.startDate, lang)}
                            {current && <span className="ml-2 text-xs text-brand">{t('Current')}</span>}
                            {p.index === 12 && <span className="ml-2 text-xs text-muted">{t('Year end')}</span>}
                          </td>
                          <td className={table.td}>
                            <StatusBadge status={p.status} />
                          </td>
                          <td className={cx(table.td, 'text-muted')}>
                            {p.closedAt ? `${userName(p.closedBy)} · ${timestamp(p.closedAt)}` : '—'}
                            {p.hardLockedAt && <div className="text-xs">{t('Hard locked by {name} · {time}', { name: userName(p.hardLockedBy), time: timestamp(p.hardLockedAt) })}</div>}
                          </td>
                          <td className={cx(table.td, 'text-right')}>
                            {p.id === nextToClose?.id && can('periods.close') && (
                              <Button size="sm" onClick={() => setClosing(p)}>
                                {t('Close period')}
                              </Button>
                            )}
                            {p.id === nextToLock?.id && can('periods.hardlock') && (
                              <Button size="sm" variant="ghost" onClick={() => setLocking(p)}>
                                {t('Hard lock')}
                              </Button>
                            )}
                            {p.id === lastClosed?.id && can('periods.reopen') && (
                              <Button size="sm" variant="ghost" onClick={() => setReopening(p)}>
                                {t('Reopen')}
                              </Button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          </Panel>
        ))}
      </div>
      {closing && <CloseModal period={closing} onClose={() => setClosing(null)} />}
      {locking && <HardLockModal period={locking} onClose={() => setLocking(null)} />}
      <ReasonDialog
        open={Boolean(reopening)}
        onClose={() => setReopening(null)}
        title={t('Reopen {period}', { period: reopening ? periodLabel(reopening.startDate, lang) : '' })}
        description={
          reopening?.index === 12
            ? t('This is the last period of the fiscal year. Reopening it also reverses the year-end closing journal. The reopen is recorded in the audit trail.')
            : t('Reopening lets people post into this period again. The reopen and your reason are recorded in the audit trail.')
        }
        label={t('Reason for reopening')}
        confirmLabel={t('Reopen period')}
        danger={false}
        onConfirm={async (reason) => {
          await reopenPeriod(reopening!.id, reason)
          toast(t('Period reopened'))
        }}
      />
    </>
  )
}

function CloseModal({ period, onClose }: { period: Period; onClose: () => void }) {
  const t = useT()
  const { lang } = useLang()
  const toast = useToast()
  const { db, companyId, money } = useApp()
  const [confirmed, setConfirmed] = useState(false)
  const action = useAction()
  const items = closeChecklist(db, companyId, period.id)
  const blockers = items.filter((i) => i.level === 'blocker')
  const warnings = items.filter((i) => i.level === 'warning')
  const text = (i: ChecklistItem) => t(i.message, i.key === 'year_end' && i.params ? { amount: money(String(i.params.amount)) } : i.params)
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Close {period}', { period: periodLabel(period.startDate, lang) })}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button
            variant="primary"
            disabled={action.pending || blockers.length > 0 || (warnings.length > 0 && !confirmed)}
            onClick={async () => {
              const ok = await action.run(async () => {
                await closePeriod(period.id, confirmed)
                return true
              })
              if (ok) {
                toast(t('Period closed'))
                onClose()
              }
            }}
          >
            {t('Close period')}
          </Button>
        </>
      }
    >
      <h3 className="mb-2 text-sm font-semibold">{t('Close checklist')}</h3>
      <ul className="flex flex-col gap-2">
        {items.map((i) => (
          <li key={i.key} className={cx('rounded-md border px-3 py-2 text-sm', i.level === 'blocker' ? 'border-danger/30 bg-danger-soft text-danger' : i.level === 'warning' ? 'border-warn/30 bg-warn-soft text-warn' : 'border-line bg-canvas text-ink')}>
            <span className="mr-1.5 font-semibold">{i.level === 'blocker' ? t('Blocking:') : i.level === 'warning' ? t('Warning:') : t('Note:')}</span>
            {text(i)}
            {i.link && (
              <Link to={i.link} className="ml-1 underline" onClick={onClose}>
                {t('Review')}
              </Link>
            )}
          </li>
        ))}
        {blockers.length === 0 && warnings.length === 0 && <li className="rounded-md border border-ok/30 bg-ok-soft px-3 py-2 text-sm text-ok">{t('No blocking issues or warnings.')}</li>}
      </ul>
      {warnings.length > 0 && blockers.length === 0 && (
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          {t('I have reviewed the warnings and want to close the period anyway.')}
        </label>
      )}
      <p className="mt-3 text-xs text-muted">{t('After closing, entries dated in this period are rejected. Only the Owner can reopen it.')}</p>
      <ErrorNotice error={action.error} className="mt-3" />
    </Modal>
  )
}

// FR-044 / UC-23: irreversible, so it needs an explicit confirmation.
function HardLockModal({ period, onClose }: { period: Period; onClose: () => void }) {
  const t = useT()
  const { lang } = useLang()
  const toast = useToast()
  const [confirmed, setConfirmed] = useState(false)
  const action = useAction()
  const label = periodLabel(period.startDate, lang)
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Hard lock {period}', { period: label })}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button
            variant="danger"
            disabled={action.pending || !confirmed}
            onClick={async () => {
              const ok = await action.run(async () => {
                await hardLockPeriod(period.id)
                return true
              })
              if (ok) {
                toast(t('Period hard locked'))
                onClose()
              }
            }}
          >
            {t('Hard lock')}
          </Button>
        </>
      }
    >
      <p className="text-sm">{t('Hard lock a period once it has been audited or reported to the tax office. A hard-locked period can never be reopened, and nothing dated in it can be posted or voided again.')}</p>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        {t('I understand that this cannot be undone.')}
      </label>
      <ErrorNotice error={action.error} className="mt-3" />
    </Modal>
  )
}
