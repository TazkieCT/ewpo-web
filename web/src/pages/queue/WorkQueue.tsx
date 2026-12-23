import { useSearchParams } from 'react-router-dom'
import { useApp } from '../../app/useApp'
import { workQueue, type Task, type TaskKind } from '../../app/workQueue'
import { useLang, useT } from '../../i18n'
import { cx, EmptyState, Input, PageHeader, Panel } from '../../ui/kit'
import { TaskTable } from '../../ui/TaskTable'

const GROUPS: Array<{ key: string; label: string; kinds?: TaskKind[] }> = [
  { key: '', label: 'All tasks' },
  { key: 'late', label: 'Late' },
  { key: 'sales', label: 'Sales', kinds: ['overdue_invoice', 'email_failed'] },
  { key: 'purchases', label: 'Purchases', kinds: ['approval', 'returned', 'overdue_bill', 'due_soon'] },
  { key: 'accounting', label: 'Accounting', kinds: ['draft_journal', 'period', 'setup'] },
]

const inGroup = (task: Task, key: string) => {
  const group = GROUPS.find((g) => g.key === key) ?? GROUPS[0]
  if (group.key === 'late') return Boolean(task.late)
  return !group.kinds || group.kinds.includes(task.kind)
}

export function WorkQueuePage() {
  const t = useT()
  const { lang } = useLang()
  const { db, companyId, today, can, user } = useApp()
  const [params, setParams] = useSearchParams()
  const group = params.get('group') ?? ''
  const q = params.get('q') ?? ''
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }
  const all = workQueue({ db, companyId, today, userId: user?.id, can, t, lang })
  const needle = q.toLowerCase()
  const tasks = all.filter((x) => inGroup(x, group) && `${x.tag} ${x.doc} ${x.detail}`.toLowerCase().includes(needle))

  return (
    <>
      <PageHeader title={t('Work queue')} subtitle={t('Tasks waiting for you, late ones first. A task disappears once its document is handled.')} />
      <Panel bodyClass="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <div role="group" aria-label={t('Filter')} className="flex flex-wrap gap-1">
            {GROUPS.map((g) => (
              <button
                key={g.key}
                type="button"
                aria-pressed={group === g.key}
                onClick={() => set('group', g.key)}
                className={cx('h-7 rounded-xs border px-2.5 text-xs font-semibold', group === g.key ? 'border-brand bg-brand-soft text-brand shadow-[inset_0_-2px_0_var(--color-brand)]' : 'border-line-strong hover:bg-canvas')}
              >
                {t(g.label)} <span className="num">{all.filter((x) => inGroup(x, g.key)).length}</span>
              </button>
            ))}
          </div>
          <Input className="h-8 max-w-56" placeholder={t('Search document or name')} aria-label={t('Search document or name')} value={q} onChange={(e) => set('q', e.target.value)} />
        </div>
        {tasks.length === 0 ? (
          <EmptyState
            title={all.length ? t('No tasks match these filters.') : t('Nothing to do right now.')}
            body={all.length ? t('Clear the filters to see all tasks.') : t('Nothing needs attention right now. New overdue invoices, bills to approve and open periods will show up here.')}
          />
        ) : (
          <TaskTable tasks={tasks} />
        )}
      </Panel>
    </>
  )
}
