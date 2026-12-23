import { sendInvoice } from '../api/invoices'
import { useApp } from '../app/useApp'
import type { Task } from '../app/workQueue'
import { useT } from '../i18n'
import { Button, cx, ErrorNotice, LinkButton, table, useAction } from './kit'
import { useToast } from './toast'

const TONE = { danger: 'bg-danger-soft text-danger', warn: 'bg-warn-soft text-warn', info: 'bg-info-soft text-info' }

export function TaskTable({ tasks }: { tasks: Task[] }) {
  const t = useT()
  const toast = useToast()
  const { money, date, can } = useApp()
  const action = useAction()
  return (
    <>
      <ErrorNotice error={action.error} className="m-3" />
      <div className={table.wrap}>
        <table className={cx(table.table, 'min-w-[560px]')}>
          <thead>
            <tr>
              <th className={table.th}>{t('Task')}</th>
              <th className={table.th}>{t('Document')}</th>
              <th className={table.thNum}>{t('Amount')}</th>
              <th className={table.th}>{t('Due')}</th>
              <th className={table.th}>
                <span className="sr-only">{t('Action')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <tr key={task.key} className={table.row}>
                <td className={table.td}>
                  <span className={cx('inline-flex h-5 items-center rounded-xs border border-current/25 px-1.5 text-[11px] font-bold tracking-[0.03em] whitespace-nowrap uppercase', TONE[task.tone])}>{task.tag}</span>
                </td>
                <td className={table.td}>
                  <span className="font-mono text-xs font-medium">{task.doc}</span>
                  <p className="text-xs text-muted">{task.detail}</p>
                </td>
                <td className={table.tdNum}>{task.amount ? money(task.amount) : ''}</td>
                <td className={cx(table.td, 'num', task.late && 'text-danger')}>{task.due ? date(task.due) : '—'}</td>
                <td className={cx(table.td, 'text-right whitespace-nowrap')}>
                  {task.kind === 'email_failed' && task.invoiceId && can('documents.create') && (
                    <Button
                      size="sm"
                      className="mr-1.5"
                      disabled={action.pending}
                      onClick={async () => {
                        const res = await action.run(() => sendInvoice(task.invoiceId!))
                        if (res) toast(res.sendStatus === 'sent' ? t('Invoice emailed') : t('The email failed again'))
                      }}
                    >
                      {t('Retry email')}
                    </Button>
                  )}
                  <LinkButton size="sm" to={task.to}>
                    {task.action}
                  </LinkButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
