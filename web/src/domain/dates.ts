import type { DateFormat, ISODate } from './types'

export const DEFAULT_TIMEZONE = 'Asia/Jakarta'

export function todayISO(timezone: string = DEFAULT_TIMEZONE): ISODate {
  // en-CA formats as yyyy-mm-dd.
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  )
}

export function parseISO(date: ISODate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split('-').map(Number)
  return { y, m, d }
}

export function toISO(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function addDays(date: ISODate, days: number): ISODate {
  const { y, m, d } = parseISO(date)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

export function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const index = y * 12 + (m - 1) + delta
  return { y: Math.floor(index / 12), m: (index % 12) + 1 }
}

export function daysBetween(from: ISODate, to: ISODate): number {
  const a = parseISO(from)
  const b = parseISO(to)
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000)
}

export function isValidISODate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const { y, m, d } = parseISO(date)
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m)
}

export function formatDate(date: ISODate | undefined, format: DateFormat): string {
  if (!date) return ''
  const { y, m, d } = parseISO(date)
  const dd = String(d).padStart(2, '0')
  const mm = String(m).padStart(2, '0')
  if (format === 'yyyy-MM-dd') return `${y}-${mm}-${dd}`
  if (format === 'MM/dd/yyyy') return `${mm}/${dd}/${y}`
  return `${dd}/${mm}/${y}`
}

export function formatTimestamp(ts: string, format: DateFormat, timezone: string): string {
  const date = new Date(ts)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${formatDate(`${get('year')}-${get('month')}-${get('day')}`, format)} ${get('hour')}:${get('minute')}`
}

export function monthName(m: number, language: 'id' | 'en'): string {
  return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-GB', { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2000, m - 1, 1)),
  )
}

export function periodLabel(startDate: ISODate, language: 'id' | 'en'): string {
  const { y, m } = parseISO(startDate)
  return `${monthName(m, language)} ${y}`
}
