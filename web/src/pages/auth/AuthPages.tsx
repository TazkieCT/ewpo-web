import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { acceptInvitation, invitationByToken, login, register, requestPasswordReset, resendVerification, resetPassword, verifyEmail } from '../../api/auth'
import { LanguageToggle, ROLE_LABEL } from '../../app/Shell'
import { useApp, useDb } from '../../app/useApp'
import { formatTimestamp } from '../../domain/dates'
import { ApiError } from '../../domain/errors'
import { useT } from '../../i18n'
import { Button, ErrorNotice, Field, fieldErrors, Input, LinkButton, Notice, useAction } from '../../ui/kit'

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const t = useT()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-nav bg-[radial-gradient(circle_at_50%_30%,#2b343e,transparent_70%)] px-4 py-10">
      <div className="w-full max-w-sm overflow-hidden rounded-sm border border-black/50 bg-surface shadow-[0_16px_40px_rgb(0_0_0/0.35)]">
        <div className="flex h-10 items-center justify-between border-b border-line-strong bg-head px-4">
          <Link to="/login" className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-5 w-5" />
            <span className="text-[15px] font-bold">Ewpo</span>
            <span className="text-[11px] font-semibold tracking-[0.08em] text-muted uppercase">{t('Accounting')}</span>
          </Link>
          <LanguageToggle />
        </div>
        <div className="px-5 pt-4 pb-5">
          <h1 className="text-lg font-semibold">{title}</h1>
          {subtitle && <div className="mt-0.5 text-sm text-muted">{subtitle}</div>}
          <div className="mt-4">{children}</div>
        </div>
        {footer && <div className="border-t border-line-strong bg-head px-5 py-2.5 text-center text-sm text-muted">{footer}</div>}
      </div>
      <p className="mt-6 max-w-sm text-center text-xs text-nav-muted">
        {t('Preview build: emails are not sent. They appear in the')}{' '}
        <Link to="/outbox" className="text-[#7fd3dd] hover:underline">
          {t('simulated outbox')}
        </Link>
        .
      </p>
    </div>
  )
}

export function Login() {
  const t = useT()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const action = useAction()
  const resend = useAction()
  const [resent, setResent] = useState(false)
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const notVerified = action.error instanceof ApiError && action.error.code === 'EMAIL_NOT_VERIFIED'

  async function submit(e: FormEvent) {
    e.preventDefault()
    const ok = await action.run(async () => {
      await login({ email, password })
      return true
    })
    if (ok) navigate(from, { replace: true })
  }

  return (
    <AuthLayout
      title={t('Log in to Ewpo')}
      footer={
        <>
          {t('New to Ewpo?')}{' '}
          <Link to="/register" className="text-brand hover:underline">
            {t('Create an account')}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <Field label={t('Email')}>{(id) => <Input id={id} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" autoFocus />}</Field>
        <Field label={t('Password')}>{(id) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <div className="text-right text-[13px]">
          <Link to="/forgot-password" className="text-brand hover:underline">
            {t('Forgot password?')}
          </Link>
        </div>
        <ErrorNotice error={action.error} />
        {notVerified && (
          <Button
            size="sm"
            disabled={resend.pending || resent}
            onClick={() =>
              resend.run(async () => {
                await resendVerification(email)
                setResent(true)
              })
            }
          >
            {resent ? t('Verification email sent') : t('Send the verification email again')}
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={action.pending}>
          {action.pending ? t('Logging in…') : t('Log in')}
        </Button>
      </form>
    </AuthLayout>
  )
}

export function Register() {
  const t = useT()
  const navigate = useNavigate()
  const [form, setForm] = useState({ fullName: '', email: '', password: '' })
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  const taken = action.error instanceof ApiError && action.error.code === 'EMAIL_TAKEN'

  async function submit(e: FormEvent) {
    e.preventDefault()
    const res = await action.run(() => register(form))
    if (res) navigate(`/check-email?email=${encodeURIComponent(res.email)}`)
  }

  return (
    <AuthLayout
      title={t('Create your account')}
      subtitle={t('Next you will set up your company and chart of accounts.')}
      footer={
        <>
          {t('Already have an account?')}{' '}
          <Link to="/login" className="text-brand hover:underline">
            {t('Log in')}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <Field label={t('Full name')} error={errors.fullName}>
          {(id) => <Input id={id} autoComplete="name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder={t('Your name')} autoFocus />}
        </Field>
        <Field label={t('Work email')} error={errors.email}>
          {(id) => <Input id={id} type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="email@example.com" />}
        </Field>
        <Field label={t('Password')} hint={t('At least 8 characters.')} error={errors.password}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}
        </Field>
        {!Object.keys(errors).length && <ErrorNotice error={action.error} />}
        {taken && (
          <p className="text-[13px]">
            <Link to="/login" className="text-brand hover:underline">
              {t('Log in')}
            </Link>{' '}
            ·{' '}
            <Link to="/forgot-password" className="text-brand hover:underline">
              {t('Reset password')}
            </Link>
          </p>
        )}
        <Button type="submit" variant="primary" disabled={action.pending}>
          {t('Create account')}
        </Button>
      </form>
    </AuthLayout>
  )
}

export function CheckEmail() {
  const t = useT()
  const [params] = useSearchParams()
  const email = params.get('email') ?? ''
  const action = useAction()
  const [sent, setSent] = useState(false)
  return (
    <AuthLayout title={t('Check your email')} subtitle={t('We sent a verification link to {email}.', { email })}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">{t('Open the link to verify your address, then log in to set up your company.')}</p>
        <LinkButton to="/outbox" variant="primary">
          {t('Open the simulated outbox')}
        </LinkButton>
        <Button
          disabled={action.pending || sent}
          onClick={() =>
            action.run(async () => {
              await resendVerification(email)
              setSent(true)
            })
          }
        >
          {sent ? t('Verification email sent') : t('Send the link again')}
        </Button>
      </div>
    </AuthLayout>
  )
}

export function VerifyEmail() {
  const t = useT()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [state, setState] = useState<'working' | 'done' | 'error'>('working')
  const [error, setError] = useState<unknown>(null)
  const ran = useRef(false)
  useEffect(() => {
    if (ran.current) return
    ran.current = true
    verifyEmail(token)
      .then(() => setState('done'))
      .catch((e) => {
        setError(e)
        setState('error')
      })
  }, [token])
  return (
    <AuthLayout title={t('Verify email')}>
      {state === 'working' && <p className="text-sm text-muted">{t('Checking the link…')}</p>}
      {state === 'done' && (
        <div className="flex flex-col gap-3">
          <Notice tone="ok">{t('Your email is verified.')}</Notice>
          <LinkButton to="/login" variant="primary">
            {t('Log in to continue')}
          </LinkButton>
        </div>
      )}
      {state === 'error' && (
        <div className="flex flex-col gap-3">
          <ErrorNotice error={error} />
          <LinkButton to="/outbox">{t('Open the simulated outbox')}</LinkButton>
        </div>
      )}
    </AuthLayout>
  )
}

export function ForgotPassword() {
  const t = useT()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const action = useAction()
  return (
    <AuthLayout title={t('Reset your password')} subtitle={t('Enter your account email and we will send a reset link.')}>
      {sent ? (
        <div className="flex flex-col gap-3">
          <Notice tone="ok">{t('If an account exists for {email}, a reset link is on its way.', { email })}</Notice>
          <LinkButton to="/outbox">{t('Open the simulated outbox')}</LinkButton>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault()
            await action.run(async () => {
              await requestPasswordReset(email)
              setSent(true)
            })
          }}
        >
          <Field label={t('Email')}>{(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" autoFocus />}</Field>
          <ErrorNotice error={action.error} />
          <Button type="submit" variant="primary" disabled={action.pending}>
            {t('Send reset link')}
          </Button>
          <Link to="/login" className="text-center text-[13px] text-brand hover:underline">
            {t('Back to log in')}
          </Link>
        </form>
      )}
    </AuthLayout>
  )
}

export function ResetPassword() {
  const t = useT()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState(false)
  const action = useAction()
  const mismatch = confirm !== '' && password !== confirm
  return (
    <AuthLayout title={t('Set a new password')}>
      {done ? (
        <div className="flex flex-col gap-3">
          <Notice tone="ok">{t('Your password has been changed.')}</Notice>
          <LinkButton to="/login" variant="primary">
            {t('Log in')}
          </LinkButton>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault()
            if (mismatch) return
            await action.run(async () => {
              await resetPassword(token, password)
              setDone(true)
            })
          }}
        >
          <Field label={t('New password')} hint={t('At least 8 characters.')}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />}
          </Field>
          <Field label={t('Repeat new password')} error={mismatch ? t('The passwords do not match.') : undefined}>
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
          </Field>
          <ErrorNotice error={action.error} />
          <Button type="submit" variant="primary" disabled={action.pending || mismatch || !password}>
            {t('Save password')}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}

export function AcceptInvite() {
  const t = useT()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  useDb()
  const found = invitationByToken(token)
  const [form, setForm] = useState({ fullName: '', password: '' })
  const action = useAction()
  const errors = fieldErrors(t, action.error)
  if (!found) {
    return (
      <AuthLayout title={t('Invitation not valid')}>
        <p className="text-sm text-muted">{t('This invitation is no longer valid. Ask the Owner to send a new one.')}</p>
      </AuthLayout>
    )
  }
  return (
    <AuthLayout
      title={t('Join {company}', { company: found.companyName })}
      subtitle={t('You were invited as {role} with {email}.', { role: t(ROLE_LABEL[found.invitation.role]), email: found.invitation.email })}
    >
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault()
          const ok = await action.run(async () => {
            await acceptInvitation(token, form)
            return true
          })
          if (ok) navigate('/', { replace: true })
        }}
      >
        <Field label={t('Full name')} error={errors.fullName}>
          {(id) => <Input id={id} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder={t('Your name')} autoFocus />}
        </Field>
        <Field label={t('Password')} hint={t('At least 8 characters.')} error={errors.password}>
          {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}
        </Field>
        {!Object.keys(errors).length && <ErrorNotice error={action.error} />}
        <Button type="submit" variant="primary" disabled={action.pending}>
          {t('Accept and join')}
        </Button>
      </form>
    </AuthLayout>
  )
}

// Stand-in for the email service while there is no backend.
export function Outbox() {
  const t = useT()
  const db = useDb()
  const { user } = useApp()
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{t('Simulated email outbox')}</h1>
          <p className="text-sm text-muted">{t('This preview has no email service. Every email Ewpo would send is listed here, newest first.')}</p>
        </div>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <LinkButton to={user ? '/' : '/login'}>{user ? t('Back to the app') : t('Log in')}</LinkButton>
        </div>
      </div>
      {db.outbox.length === 0 ? (
        <div className="border border-line-strong bg-surface p-6 text-sm text-muted">{t('No emails yet. Register an account to receive the first verification email.')}</div>
      ) : (
        <ul className="flex flex-col gap-3">
          {db.outbox.map((m) => (
            <li key={m.id} className="border border-line-strong bg-surface p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{m.subject}</p>
                <span className="text-xs text-muted">{formatTimestamp(m.createdAt, 'dd/MM/yyyy', 'Asia/Jakarta')}</span>
              </div>
              <p className="text-[13px] text-muted">
                {t('To')}: {m.to || t('(no address)')}
              </p>
              {m.status === 'failed' && <Notice tone="danger" className="mt-2">{t('Not delivered: {error}', { error: t(m.error ?? '') })}</Notice>}
              <p className="mt-2 text-sm">{m.body}</p>
              {m.link && m.status === 'delivered' && (
                <Link to={m.link} className="mt-2 inline-block text-sm font-medium text-brand hover:underline">
                  {m.linkLabel ?? m.link}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
