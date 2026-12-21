import type { CompanyProfileInput } from '../../api/company'
import { STANDARD_LABEL, STANDARDS } from '../../domain/compliance'
import { monthName } from '../../domain/dates'
import { formatMoney } from '../../domain/money'
import type { AccountingStandard, DateFormat } from '../../domain/types'
import { useLang, useT } from '../../i18n'
import { Field, Input, Select, Textarea } from '../../ui/kit'

// FR-010 and FR-014: profile, fiscal year, language, date and number format.
// FR-015 and FR-016: accounting standard and PKP status.
export function CompanyProfileFields({ value, onChange, errors, disabled, fyLocked }: { value: CompanyProfileInput; onChange: (v: CompanyProfileInput) => void; errors: Record<string, string>; disabled?: boolean; fyLocked?: boolean }) {
  const t = useT()
  const { lang } = useLang()
  const set = <K extends keyof CompanyProfileInput>(k: K, v: CompanyProfileInput[K]) => onChange({ ...value, [k]: v })
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label={t('Company name')} required error={errors.name}>
        {(id) => <Input id={id} value={value.name} onChange={(e) => set('name', e.target.value)} disabled={disabled} placeholder={t('Registered company name')} />}
      </Field>
      <Field label={t('Tax ID (NPWP)')} hint={value.isPkp ? t('Required for a PKP. 16 digits, as used by Coretax.') : t('Optional. 16 digits, as used by Coretax.')} error={errors.taxId}>
        {(id) => <Input id={id} value={value.taxId} onChange={(e) => set('taxId', e.target.value)} disabled={disabled} inputMode="numeric" />}
      </Field>
      <Field label={t('Address')} className="md:col-span-2">
        {(id) => <Textarea id={id} value={value.address} onChange={(e) => set('address', e.target.value)} disabled={disabled} rows={2} />}
      </Field>
      <Field label={t('Accounting standard')} hint={standardHint(t, value.accountingStandard ?? 'SAK_EP')}>
        {(id) => (
          <Select id={id} value={value.accountingStandard ?? 'SAK_EP'} onChange={(e) => set('accountingStandard', e.target.value as AccountingStandard)} disabled={disabled}>
            {STANDARDS.map((s) => (
              <option key={s} value={s}>
                {STANDARD_LABEL[s]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('VAT status')} hint={t('A PKP (Pengusaha Kena Pajak) charges and credits VAT. This switches the VAT fields on invoices and bills on.')}>
        {(id) => (
          <label htmlFor={id} className="flex h-9 items-center gap-2 text-sm">
            <input id={id} type="checkbox" checked={value.isPkp ?? false} onChange={(e) => set('isPkp', e.target.checked)} disabled={disabled} />
            {t('The company is a PKP')}
          </label>
        )}
      </Field>
      <Field label={t('Fiscal year starts in')} hint={fyLocked ? t('Locked after the first journal is posted.') : undefined}>
        {(id) => (
          <Select id={id} value={value.fiscalYearStartMonth} onChange={(e) => set('fiscalYearStartMonth', Number(e.target.value))} disabled={disabled || fyLocked}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {monthName(i + 1, lang)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('Company language')} hint={t('Used for new account names and as the default for new users.')}>
        {(id) => (
          <Select id={id} value={value.language} onChange={(e) => set('language', e.target.value as 'id' | 'en')} disabled={disabled}>
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </Select>
        )}
      </Field>
      <Field label={t('Date format')}>
        {(id) => (
          <Select id={id} value={value.dateFormat} onChange={(e) => set('dateFormat', e.target.value as DateFormat)} disabled={disabled}>
            <option value="dd/MM/yyyy">31/12/2026</option>
            <option value="yyyy-MM-dd">2026-12-31</option>
            <option value="MM/dd/yyyy">12/31/2026</option>
          </Select>
        )}
      </Field>
      <Field label={t('Number format')}>
        {(id) => (
          <Select id={id} value={value.numberFormat} onChange={(e) => set('numberFormat', e.target.value as 'id' | 'en')} disabled={disabled}>
            <option value="id">{formatMoney('1234567.89', 'id')}</option>
            <option value="en">{formatMoney('1234567.89', 'en')}</option>
          </Select>
        )}
      </Field>
    </div>
  )
}

function standardHint(t: (k: string) => string, standard: AccountingStandard): string {
  if (standard === 'PSAK') return t('For publicly accountable entities (Tbk, banks, insurance, BUMN). Allows fair value and wider disclosures.')
  if (standard === 'SAK_EMKM') return t('For micro, small and medium entities.')
  return t('For private companies without public accountability. Assets at historical cost. Effective from 1 January 2025.')
}
