import { useState } from 'react'
import { Link } from 'react-router-dom'
import { closeChecklist, closePeriod, reopenPeriod, type ChecklistItem } from '../../api/periods'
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
  const { db, companyId, today, can, date, timestamp } = useApp()
  const [closing, setClosing] = useState<Period | null>(null)
  const [reopening, setReopening] = useState<Period | null>(null)
  const years = scoped(db.fiscalYears, companyId).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const periods = scoped(db.periods, companyId).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const nextToClose = periods.find((p) => p.status === 'open')
  const lastClosed = [...periods].reverse().find((p) => p.status === 'closed')
  const userName = (id?: string) => db.users.find((u) => u.id === id)?.fullName ?? ''

  return (
    <>
      <PageHeader
        title={t('Accounting periods')}
        subtitle={t('Close each month after review. Nothing can be posted into a closed period. Periods close oldest first and reopen latest first.')}
        actions={
          can('reports.view') && (
            <Link to="/reports/trial-balance" className="text-sm text-brand hover:underline">
              {t('Review the trial balance first')}
            </Link>
          )
        }
      />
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
                          <td className={cx(table.td, 'text-muted')}>{p.closedAt ? `${userName(p.closedBy)} · ${timestamp(p.closedAt)}` : '—'}</td>
                          <td className={cx(table.td, 'text-right')}>
                            {p.id === nextToClose?.id && can('periods.close') && (
                              <Button size="sm" onClick={() => setClosing(p)}>
                                {t('Close period')}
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
