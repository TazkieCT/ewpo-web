// Everything waiting for the signed-in user, one row per document. Tasks are
// derived from the books, so they disappear as soon as the document is handled.
import type Decimal from 'decimal.js'
import { hasOpeningJournal } from '../api/company'
import { addDays, daysBetween, periodLabel } from '../domain/dates'
import { balanceDue, isOverdue } from '../domain/documents'
import { D } from '../domain/money'
import type { Permission } from '../domain/permissions'
import type { DB, ID, ISODate, Language } from '../domain/types'
import type { T } from '../i18n'

export type TaskKind = 'approval' | 'returned' | 'overdue_invoice' | 'email_failed' | 'overdue_bill' | 'due_soon' | 'draft_journal' | 'period' | 'setup'

export interface Task {
  key: string
  kind: TaskKind
  tag: string
  tone: 'danger' | 'warn' | 'info'
  doc: string
  detail: string
  amount?: Decimal
  due?: ISODate
  late?: boolean
  action: string
  to: string
  invoiceId?: ID
}

interface Input {
  db: DB
  companyId: ID
  today: ISODate
  userId?: ID
  can: (p: Permission) => boolean
  t: T
  lang: Language
}

export function workQueue({ db, companyId, today, userId, can, t, lang }: Input): Task[] {
  const tasks: Task[] = []
  const name = (id: ID) => db.contacts.find((c) => c.id === id)?.name ?? ''

  if (can('documents.view')) {
    for (const i of db.invoices) {
      if (i.companyId !== companyId) continue
      const link = `/sales/invoices/${i.id}`
      if (isOverdue(i, today)) {
        const pay = can('payments.create')
        tasks.push({
          key: `ovi-${i.id}`,
          kind: 'overdue_invoice',
          tag: t('Overdue'),
          tone: 'danger',
          doc: i.number ?? '',
          detail: `${name(i.contactId)} · ${t('{days} days late', { days: daysBetween(i.dueDate, today) })}`,
          amount: balanceDue(i),
          due: i.dueDate,
          late: true,
          action: pay ? t('Record payment') : t('Go to'),
          to: pay ? `/sales/payments/new?customer=${i.contactId}&invoice=${i.id}` : link,
        })
      }
      if (i.sendStatus === 'failed' && i.status !== 'void') {
        tasks.push({ key: `mail-${i.id}`, kind: 'email_failed', tag: t('Email failed'), tone: 'danger', doc: i.number ?? '', detail: `${name(i.contactId)} · ${t(i.sendError ?? '')}`, amount: D(i.total), action: t('Go to'), to: link, invoiceId: i.id })
      }
    }
    for (const b of db.bills) {
      if (b.companyId !== companyId) continue
      const base = { to: `/purchases/bills/${b.id}`, doc: b.number ?? b.vendorRef, due: b.dueDate }
      const vendor = name(b.contactId)
      if (b.status === 'submitted' && can('bills.approve')) {
        tasks.push({ ...base, key: `appr-${b.id}`, kind: 'approval', tag: t('Approval'), tone: 'warn', detail: vendor, amount: D(b.total), action: t('Review') })
      } else if (b.status === 'draft' && b.rejectionComment && b.createdBy === userId) {
        tasks.push({ ...base, key: `ret-${b.id}`, kind: 'returned', tag: t('Returned'), tone: 'warn', detail: `${vendor} · ${b.rejectionComment}`, amount: D(b.total), action: t('Fix') })
      } else if (isOverdue(b, today)) {
        tasks.push({ ...base, key: `ovb-${b.id}`, kind: 'overdue_bill', tag: t('Bill overdue'), tone: 'danger', detail: vendor, amount: balanceDue(b), late: true, action: t('Go to') })
      } else if ((b.status === 'approved' || b.status === 'partially_paid') && b.dueDate <= addDays(today, 7)) {
        tasks.push({ ...base, key: `soon-${b.id}`, kind: 'due_soon', tag: t('Due soon'), tone: 'info', detail: vendor, amount: balanceDue(b), action: t('Go to') })
      }
    }
  }
  if (can('journals.view')) {
    for (const j of db.journals) {
      if (j.companyId !== companyId || j.status !== 'draft' || !(can('journals.post') || j.createdBy === userId)) continue
      const total = j.lines.reduce((acc, l) => acc.plus(D(l.debit)), D('0'))
      tasks.push({ key: `jrn-${j.id}`, kind: 'draft_journal', tag: t('Draft journal'), tone: 'info', doc: j.memo || t('Draft'), detail: can('journals.post') ? t('Waiting to be reviewed and posted') : t('Waiting for an accountant'), amount: total, due: j.entryDate, action: t('Go to'), to: `/journals/${j.id}` })
    }
  }
  if (can('periods.close')) {
    for (const p of db.periods) {
      if (p.companyId !== companyId || p.status !== 'open' || p.endDate >= today || p.endDate < addDays(today, -62)) continue
      tasks.push({ key: `per-${p.id}`, kind: 'period', tag: t('Month-end close'), tone: 'info', doc: periodLabel(p.startDate, lang), detail: t('The period is still open'), due: p.endDate, action: t('Go to'), to: '/periods' })
    }
  }
  if (can('opening.edit') && !hasOpeningJournal(db, companyId) && !db.journals.some((j) => j.companyId === companyId && j.status === 'posted')) {
    tasks.push({ key: 'opening', kind: 'setup', tag: t('Setup'), tone: 'info', doc: t('Opening balances are not entered yet'), detail: '', action: t('Enter'), to: '/accounts/opening-balances' })
  }
  // Late items first, then by due date; items without a date go last.
  return tasks.sort((a, b) => Number(b.late ?? false) - Number(a.late ?? false) || (a.due ?? '9999').localeCompare(b.due ?? '9999'))
}
