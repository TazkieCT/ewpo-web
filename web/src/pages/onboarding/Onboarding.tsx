import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { logout } from '../../api/auth'
import { applyCoaTemplate, createCompany, setOnboardingStep, type CompanyProfileInput } from '../../api/company'
import { LanguageToggle } from '../../app/Shell'
import { scoped, useApp } from '../../app/useApp'
import { templateAccounts } from '../../domain/coaTemplates'
import { monthName } from '../../domain/dates'
import type { CoaTemplate } from '../../domain/types'
import { useLang, useT } from '../../i18n'
import { Button, cx, ErrorNotice, fieldErrors, Panel, useAction } from '../../ui/kit'
import { OpeningBalancesForm } from '../accounts/OpeningBalancesForm'
import { CompanyProfileFields } from '../settings/CompanyProfileFields'
import { InviteForm, MemberList } from '../settings/Users'

const STEPS = ['Company profile', 'Chart of accounts', 'Opening balances', 'Invite your team']

// Process flow 1 / UC-01: sign up, company, CoA template, opening balances,
// invite team, dashboard. Progress is stored on the company, so a person who
// leaves halfway resumes at the same step.
export function Onboarding() {
  const t = useT()
  const navigate = useNavigate()
  const { company, membership, user } = useApp()
  if (company && company.onboardingStep === 'done') return <Navigate to="/" replace />
  if (company && membership && membership.role !== 'owner') {
    return (
      <Frame step={-1}>
        <Panel>
          <p className="text-sm text-muted">{t('The Owner of {company} is still setting it up. Try again later.', { company: company.name })}</p>
        </Panel>
      </Frame>
    )
  }
  const step = !company ? 0 : company.onboardingStep === 'coa' ? 1 : company.onboardingStep === 'opening' ? 2 : 3
  return (
    <Frame step={step} userName={user?.fullName} onLogout={() => { logout(); navigate('/login') }}>
      {step === 0 && <ProfileStep />}
      {step === 1 && <TemplateStep />}
      {step === 2 && <OpeningStep />}
      {step === 3 && <InviteStep onFinish={() => navigate('/', { replace: true })} />}
    </Frame>
  )
}

// Navy rail with the four steps, the step's form beside it (design canvas).
function Frame({ step, children, userName, onLogout }: { step: number; children: React.ReactNode; userName?: string; onLogout?: () => void }) {
  const t = useT()
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="flex shrink-0 flex-col gap-6 bg-nav px-6 py-6 text-nav-text lg:w-80">
        <div className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <span className="text-base font-bold text-white">Ewpo</span>
        </div>
        <div>
          <p className="text-xs text-nav-muted">{t('Set up Ewpo')}</p>
          {step >= 0 && (
            <>
              <p className="mt-0.5 text-lg font-semibold text-white">{t('Step {step} of {total}', { step: step + 1, total: STEPS.length })}</p>
              <div aria-hidden className="mt-2.5 flex gap-1">
                {STEPS.map((s, i) => (
                  <span key={s} className={cx('h-1 flex-1 rounded-sm', i <= step ? 'bg-[#2f6bff]' : 'bg-nav-line')} />
                ))}
              </div>
            </>
          )}
        </div>
        {step >= 0 && (
          <ol className="flex flex-col gap-3" aria-label={t('Setup steps')}>
            {STEPS.map((s, i) => (
              <li key={s} aria-current={i === step ? 'step' : undefined} className="flex items-center gap-2.5">
                <span aria-hidden className={cx('flex h-5.5 w-5.5 items-center justify-center rounded-full border-2 text-[11px]', i < step ? 'border-[#1e7d57] bg-[#1e7d57] text-white' : i === step ? 'border-[#5b8cff] text-white' : 'border-[#3a4b64] text-nav-muted')}>
                  {i < step ? '✓' : i + 1}
                </span>
                <span className={cx(i <= step && 'text-white', i === step && 'font-semibold')}>
                  {t(s)}
                  {i < step && <span className="sr-only"> ({t('done')})</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-3 text-xs">
          {userName && <span>{userName}</span>}
          <span className="inline-flex rounded-md bg-surface">
            <LanguageToggle />
          </span>
          {onLogout && (
            <button type="button" onClick={onLogout} className="text-[#a9c1ff] hover:underline">
              {t('Log out')}
            </button>
          )}
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 lg:px-8">
        <div className="max-w-4xl">{children}</div>
      </main>
    </div>
  )
}

function ProfileStep() {
  const t = useT()
  const { lang } = useLang()
  const [form, setForm] = useState<CompanyProfileInput>({
    name: '',
    taxId: '',
    address: '',
    fiscalYearStartMonth: 1,
    language: lang,
    dateFormat: 'dd/MM/yyyy',
    numberFormat: 'id',
    accountingStandard: 'SAK_EP',
    isPkp: false,
  })
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  async function submit(e: FormEvent) {
    e.preventDefault()
    await action.run(() => createCompany(form))
  }
  return (
    <Panel title={t('Tell us about your company')}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <CompanyProfileFields value={form} onChange={setForm} errors={errors} />
        <p className="text-xs text-muted">{t('Base currency is IDR. Other currencies arrive in Phase 2.')}</p>
        {!Object.keys(errors).length && <ErrorNotice error={action.error} />}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={action.pending}>
            {t('Save and continue')}
          </Button>
        </div>
      </form>
    </Panel>
  )
}

const TEMPLATE_INFO: Record<CoaTemplate, { title: string; body: string }> = {
  trading: { title: 'Trading', body: 'You buy and resell goods. Includes inventory, cost of goods sold and sales revenue.' },
  services: { title: 'Services', body: 'You sell time or expertise. Includes service and consulting revenue and subcontractor costs.' },
  manufacturing: { title: 'Manufacturing', body: 'You make products. Includes raw materials, work in process, finished goods and factory costs.' },
}

function TemplateStep() {
  const t = useT()
  const { lang } = useLang()
  const [choice, setChoice] = useState<CoaTemplate>('trading')
  const action = useAction()
  const preview = templateAccounts(choice)
  return (
    <Panel title={t('Choose a chart of accounts')}>
      <p className="mb-4 text-sm text-muted">{t('Pick the template closest to your business. You can add, rename or deactivate accounts later.')}</p>
      <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label={t('Chart of accounts template')}>
        {(Object.keys(TEMPLATE_INFO) as CoaTemplate[]).map((key) => (
          <label key={key} className={cx('flex cursor-pointer flex-col gap-1 rounded-md border p-3', choice === key ? 'border-brand bg-brand-soft' : 'border-line hover:border-line-strong')}>
            <span className="flex items-center gap-2 font-medium">
              <input type="radio" name="template" checked={choice === key} onChange={() => setChoice(key)} />
              {t(TEMPLATE_INFO[key].title)}
            </span>
            <span className="text-[13px] text-muted">{t(TEMPLATE_INFO[key].body)}</span>
            <span className="text-xs text-faint">{t('{count} accounts', { count: templateAccounts(key).length })}</span>
          </label>
        ))}
      </div>
      <details className="mt-4 rounded-md border border-line">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{t('Preview the accounts')}</summary>
        <ul className="grid gap-x-6 px-3 pb-3 text-[13px] sm:grid-cols-2">
          {preview.map((a) => (
            <li key={a.code} className="flex gap-2 py-0.5">
              <span className="w-14 shrink-0 text-muted num">{a.code}</span>
              <span>{a.name[lang]}</span>
            </li>
          ))}
        </ul>
      </details>
      <ErrorNotice error={action.error} className="mt-3" />
      <div className="mt-4 flex justify-end">
        <Button variant="primary" disabled={action.pending} onClick={() => action.run(() => applyCoaTemplate(choice))}>
          {t('Use this template')}
        </Button>
      </div>
    </Panel>
  )
}

function OpeningStep() {
  const t = useT()
  const { company } = useApp()
  const { lang } = useLang()
  const [mode, setMode] = useState<'ask' | 'enter'>('ask')
  const skip = useAction()
  if (mode === 'ask') {
    return (
      <Panel title={t('Do you have existing balances?')}>
        <p className="text-sm text-muted">
          {t('If the business already has money in the bank, stock, debts or capital, enter them so your books start from the right position. Your fiscal year starts in {month}.', {
            month: monthName(company?.fiscalYearStartMonth ?? 1, lang),
          })}
        </p>
        <ErrorNotice error={skip.error} className="mt-3" />
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button disabled={skip.pending} onClick={() => skip.run(() => setOnboardingStep('invite'))}>
            {t('No, start from zero')}
          </Button>
          <Button variant="primary" onClick={() => setMode('enter')}>
            {t('Yes, enter balances')}
          </Button>
        </div>
      </Panel>
    )
  }
  return (
    <Panel title={t('Opening balances')}>
      <OpeningBalancesForm onDone={() => undefined} secondary={<Button onClick={() => setMode('ask')}>{t('Back')}</Button>} />
    </Panel>
  )
}

function InviteStep({ onFinish }: { onFinish: () => void }) {
  const t = useT()
  const { db, companyId } = useApp()
  const finish = useAction()
  const invited = scoped(db.invitations, companyId).length + scoped(db.memberships, companyId).length - 1
  return (
    <Panel title={t('Invite your team')}>
      <p className="mb-4 text-sm text-muted">{t('Give staff, your accountant or an auditor their own login. Each role sees only what it needs. You can do this later in Settings.')}</p>
      <InviteForm />
      <div className="mt-4">
        <MemberList compact />
      </div>
      <ErrorNotice error={finish.error} className="mt-3" />
      <div className="mt-5 flex justify-end">
        <Button
          variant="primary"
          disabled={finish.pending}
          onClick={async () => {
            const ok = await finish.run(async () => {
              await setOnboardingStep('done')
              return true
            })
            if (ok) onFinish()
          }}
        >
          {invited > 0 ? t('Finish and open the dashboard') : t('Skip and open the dashboard')}
        </Button>
      </div>
    </Panel>
  )
}
