import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { updateCompany, updateSequence, type CompanyProfileInput } from '../../api/company'
import { scoped, useApp } from '../../app/useApp'
import type { Sequence, SequenceType } from '../../domain/types'
import { useT } from '../../i18n'
import { Button, cx, ErrorNotice, fieldErrors, Input, Notice, PageHeader, Panel, table, useAction } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { CompanyProfileFields } from './CompanyProfileFields'
import { InviteForm, MemberList } from './Users'

const TABS = [
  { key: 'company', label: 'Company' },
  { key: 'users', label: 'Users and roles' },
  { key: 'numbering', label: 'Document numbering' },
  { key: 'tax', label: 'Tax' },
] as const

export function SettingsPage() {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'company'
  const { can } = useApp()
  return (
    <>
      <PageHeader title={t('Settings')} subtitle={can('settings.edit') ? undefined : t('Only the Owner can change settings. You can view them.')} />
      <div className="mb-3 flex flex-wrap gap-1" role="tablist">
        {TABS.map((tb) => (
          <button
            key={tb.key}
            role="tab"
            aria-selected={tab === tb.key}
            type="button"
            onClick={() => setParams({ tab: tb.key })}
            className={cx('h-8 rounded-md border px-2.5 text-xs font-medium', tab === tb.key ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface hover:bg-canvas')}
          >
            {t(tb.label)}
          </button>
        ))}
      </div>
      {tab === 'company' && <CompanyTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'numbering' && <NumberingTab />}
      {tab === 'tax' && <TaxTab />}
    </>
  )
}

function CompanyTab() {
  const t = useT()
  const toast = useToast()
  const { company, can, db, companyId } = useApp()
  const [form, setForm] = useState<CompanyProfileInput>({
    name: company!.name,
    taxId: company!.taxId,
    address: company!.address,
    fiscalYearStartMonth: company!.fiscalYearStartMonth,
    language: company!.language,
    dateFormat: company!.dateFormat,
    numberFormat: company!.numberFormat,
    logoDataUrl: company!.logoDataUrl,
  })
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  const editable = can('settings.edit')
  const fyLocked = db.journals.some((j) => j.companyId === companyId && j.status === 'posted')
  return (
    <Panel>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          const ok = await action.run(async () => {
            await updateCompany(form)
            return true
          })
          if (ok) toast(t('Settings saved'))
        }}
      >
        <CompanyProfileFields value={form} onChange={setForm} errors={errors} disabled={!editable} fyLocked={fyLocked} />
        <p className="text-xs text-muted">{t('Base currency: IDR. Time zone: Asia/Jakarta (WIB).')}</p>
        {!Object.keys(errors).length && <ErrorNotice error={action.error} />}
        {editable && (
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={action.pending}>
              {t('Save changes')}
            </Button>
          </div>
        )}
      </form>
    </Panel>
  )
}

function UsersTab() {
  const t = useT()
  const { can } = useApp()
  return (
    <div className="flex flex-col gap-4">
      {can('users.manage') && (
        <Panel title={t('Invite a person')}>
          <InviteForm />
        </Panel>
      )}
      <Panel title={t('Members')} bodyClass="p-0">
        <div className="p-4">
          <MemberList />
        </div>
      </Panel>
    </div>
  )
}

// Read-only for now: configurable rates are a Phase 2 requirement (FR-090).
function TaxTab() {
  const t = useT()
  const { db, companyId, money } = useApp()
  const rates = scoped(db.taxRates, companyId)
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <Panel title={t('Rates in use')} bodyClass="p-0">
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>{t('Name')}</th>
              <th className={table.thNum}>{t('Rate')}</th>
              <th className={table.th}>{t('Status')}</th>
            </tr>
          </thead>
          <tbody>
            {rates.map((r) => (
              <tr key={r.id}>
                <td className={table.td}>{r.name}</td>
                <td className={table.tdNum}>{Number(r.rate)}%</td>
                <td className={table.td}>{r.isActive ? t('Active') : t('Inactive')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title={t('VAT with the alternative tax base (Phase 2)')}>
        <p className="text-muted">{t('The statutory rate is 12% on a tax base of 11/12 of the price, so general goods and services carry 11%. Luxury goods use the full price.')}</p>
        <p className="num mt-2">{t('Example for a price of {price}: tax base {base}, VAT {vat}', { price: money('1200000.00'), base: money('1100000.00'), vat: money('132000.00') })}</p>
      </Panel>
    </div>
  )
}

const SEQ_LABEL: Record<SequenceType, string> = {
  journal: 'Journal',
  invoice: 'Invoice',
  bill: 'Bill',
  payment_in: 'Payment received',
  payment_out: 'Payment made',
  cash: 'Cash and bank transaction',
}

// FR-013. The running counter cannot be edited, so posted numbers stay gapless (BR-06).
function NumberingTab() {
  const t = useT()
  const { db, companyId, can } = useApp()
  const seqs = scoped(db.sequences, companyId)
  return (
    <Panel bodyClass="p-0">
      <div className="p-4">
        <Notice tone="info">{t('Numbers are assigned when a document is posted, never to drafts, so posted numbers have no gaps. The counter itself cannot be edited.')}</Notice>
      </div>
      <div className={table.wrap}>
        <table className={table.table}>
          <thead>
            <tr>
              <th className={table.th}>{t('Document')}</th>
              <th className={table.th}>{t('Prefix')}</th>
              <th className={table.th}>{t('Digits')}</th>
              <th className={table.th}>{t('Next number')}</th>
              {can('settings.edit') && <th className={table.th} />}
            </tr>
          </thead>
          <tbody>
            {seqs.map((s) => (
              <SequenceRow key={s.type} seq={s} editable={can('settings.edit')} />
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function SequenceRow({ seq, editable }: { seq: Sequence; editable: boolean }) {
  const t = useT()
  const toast = useToast()
  const [prefix, setPrefix] = useState(seq.prefix)
  const [padding, setPadding] = useState(seq.padding)
  const action = useAction()
  const dirty = prefix !== seq.prefix || padding !== seq.padding
  return (
    <>
      <tr>
        <td className={table.td}>{t(SEQ_LABEL[seq.type])}</td>
        <td className={table.td}>{editable ? <Input aria-label={t('Prefix')} className="h-8 w-32" value={prefix} onChange={(e) => setPrefix(e.target.value)} /> : seq.prefix}</td>
        <td className={table.td}>
          {editable ? <Input aria-label={t('Digits')} className="h-8 w-20" type="number" min={1} max={10} value={padding} onChange={(e) => setPadding(Number(e.target.value))} /> : seq.padding}
        </td>
        <td className={cx(table.td, 'num')}>{`${prefix}${String(seq.next).padStart(Math.max(1, Math.min(10, padding || 1)), '0')}`}</td>
        {editable && (
          <td className={cx(table.td, 'text-right')}>
            <Button
              size="sm"
              disabled={!dirty || action.pending}
              onClick={async () => {
                const ok = await action.run(async () => {
                  await updateSequence(seq.type, { prefix, padding })
                  return true
                })
                if (ok) toast(t('Numbering saved'))
              }}
            >
              {t('Save')}
            </Button>
          </td>
        )}
      </tr>
      {Boolean(action.error) && (
        <tr>
          <td colSpan={5} className="px-3 pb-2">
            <ErrorNotice error={action.error} />
          </td>
        </tr>
      )}
    </>
  )
}
