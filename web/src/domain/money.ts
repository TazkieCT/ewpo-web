import Decimal from 'decimal.js'
import type { Money, NumberFormat } from './types'

// All arithmetic on money goes through decimal.js (BR-08, NFR-030).
// Rounding rule: every stored amount is rounded half-up to 2 decimal places
// at the line level; totals are sums of rounded lines.
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export const SCALE = 2

export function D(value: Money | number | Decimal | undefined | null): Decimal {
  if (value === undefined || value === null || value === '') return new Decimal(0)
  try {
    return new Decimal(value)
  } catch {
    return new Decimal(0)
  }
}

export function round(value: Decimal): Decimal {
  return value.toDecimalPlaces(SCALE, Decimal.ROUND_HALF_UP)
}

export function money(value: Money | number | Decimal | undefined | null): Money {
  return round(D(value)).toFixed(SCALE)
}

export function sum(values: Array<Money | Decimal>): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(D(v)), new Decimal(0))
}

export function isZero(value: Money | Decimal): boolean {
  return D(value).isZero()
}

export function isValidAmount(input: string): boolean {
  if (input.trim() === '') return false
  try {
    const d = new Decimal(input)
    return d.isFinite()
  } catch {
    return false
  }
}

export function formatMoney(value: Money | Decimal, format: NumberFormat, opts: { blankZero?: boolean } = {}): string {
  const d = round(D(value))
  if (opts.blankZero && d.isZero()) return ''
  const negative = d.isNegative()
  const [int, frac] = d.abs().toFixed(SCALE).split('.')
  const group = format === 'id' ? '.' : ','
  const decimal = format === 'id' ? ',' : '.'
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, group)
  const text = `${grouped}${decimal}${frac}`
  return negative ? `(${text})` : text
}

// Accepts what a person types in either locale ("1.250.000,50" or "1,250,000.50")
// and returns a plain decimal string, or null if it is not a number.
export function parseAmountInput(raw: string, format: NumberFormat): string | null {
  const text = raw.trim().replace(/\s/g, '')
  if (text === '') return null
  const normalised = format === 'id' ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '')
  return isValidAmount(normalised) ? normalised : null
}
