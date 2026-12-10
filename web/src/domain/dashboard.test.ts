import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { percentChange, receivableAging, salesOutstandingDays } from './dashboard'

const doc = (dueDate: string, total: string, amountPaid = '0', status = 'sent') => ({ dueDate, total, amountPaid, status, issueDate: '2026-12-01' })

describe('dashboard figures', () => {
  it('ages open invoices by days past the due date', () => {
    const aging = receivableAging(
      [doc('2026-12-20', '100'), doc('2026-12-01', '200', '50', 'partially_paid'), doc('2026-11-01', '300'), doc('2026-09-01', '400'), doc('2026-09-01', '999', '0', 'draft')],
      '2026-12-10',
    )
    expect(aging.map((b) => [b.count, b.amount.toNumber()])).toEqual([[1, 100], [1, 150], [1, 300], [1, 400]])
  })

  it('computes DSO and percentage change, and skips them without a base', () => {
    expect(salesOutstandingDays([doc('2026-12-20', '900')], new Decimal(300), '2026-12-10')).toBe(30)
    expect(salesOutstandingDays([], new Decimal(300), '2026-12-10')).toBeUndefined()
    expect(percentChange(new Decimal(110), new Decimal(100))).toBe(10)
    expect(percentChange(new Decimal(110), new Decimal(0))).toBeUndefined()
  })
})
