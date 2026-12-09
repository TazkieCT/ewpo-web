import { useNavigate } from 'react-router-dom'
import { hasOpeningJournal } from '../../api/company'
import { useApp } from '../../app/useApp'
import { useT } from '../../i18n'
import { LinkButton, Notice, PageHeader, Panel } from '../../ui/kit'
import { useToast } from '../../ui/toast'
import { OpeningBalancesForm } from './OpeningBalancesForm'

export function OpeningBalancesPage() {
  const t = useT()
  const { db, companyId } = useApp()
  const navigate = useNavigate()
  const toast = useToast()
  const opening = db.journals.find((j) => j.companyId === companyId && j.sourceType === 'opening' && !j.reversedByJournalId)
  return (
    <>
      <PageHeader title={t('Opening balances')} back={{ to: '/accounts', label: t('Chart of accounts') }} />
      {hasOpeningJournal(db, companyId) ? (
        <Notice tone="info" title={t('Opening balances are posted')}>
          <p>{t('To change them, reverse the opening journal and enter them again.')}</p>
          {opening && (
            <LinkButton to={`/journals/${opening.id}`} size="sm" className="mt-2">
              {t('Open journal {number}', { number: opening.number ?? '' })}
            </LinkButton>
          )}
        </Notice>
      ) : (
        <Panel>
          <OpeningBalancesForm
            onDone={() => {
              toast(t('Opening balances posted'))
              navigate('/accounts')
            }}
          />
        </Panel>
      )}
    </>
  )
}
