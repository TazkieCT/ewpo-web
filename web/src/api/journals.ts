import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import { assertOpenPeriod, audit, getJournal, nextNumber, normaliseLines, postReversal, validateLines, type LineInput } from '../domain/ledger'
import type { ID, ISODate, Journal } from '../domain/types'
import { isValidISODate } from '../domain/dates'
import { ctxFor, requireText } from './core'
import { transact } from './store'

export interface JournalInput {
  entryDate: ISODate
  memo: string
  lines: LineInput[]
}

function checkHeader(input: JournalInput) {
  if (!isValidISODate(input.entryDate)) fail('VALIDATION', 'Enter a valid date.', {}, [{ field: 'entryDate', message: 'Enter a valid date.' }])
  requireText(input.memo, 'memo', 'Memo')
}

// UC-06 5a: save as draft. Drafts must balance too (US-011 acceptance criteria).
export async function saveJournalDraft(input: JournalInput, id?: ID): Promise<Journal> {
  return transact((db) => {
    const ctx = ctxFor(db, 'journals.draft')
    checkHeader(input)
    validateLines(db, ctx.companyId, input.lines)
    if (id) {
      const journal = getJournal(db, ctx.companyId, id)
      if (journal.status !== 'draft') fail('NOT_DRAFT', 'Posted journals cannot be edited. Reverse it instead.')
      if (ctx.role === 'staff' && journal.createdBy !== ctx.userId) fail('FORBIDDEN', 'Staff can only edit their own drafts.')
      const before = structuredClone(journal)
      journal.entryDate = input.entryDate
      journal.memo = input.memo.trim()
      journal.lines = normaliseLines(input.lines)
      audit(db, ctx, 'update', 'journal', journal.id, 'Updated draft journal', before, journal)
      return journal
    }
    const journal: Journal = {
      id: newId(),
      companyId: ctx.companyId,
      entryDate: input.entryDate,
      memo: input.memo.trim(),
      status: 'draft',
      sourceType: 'manual',
      lines: normaliseLines(input.lines),
      createdAt: nowTs(),
      createdBy: ctx.userId,
    }
    db.journals.push(journal)
    audit(db, ctx, 'create', 'journal', journal.id, 'Saved draft journal', undefined, journal)
    return journal
  })
}

// UC-06 steps 5-7 and process flow 4.
export async function postJournalDraft(id: ID, input?: JournalInput): Promise<Journal> {
  return transact((db) => {
    const ctx = ctxFor(db, 'journals.post')
    const journal = getJournal(db, ctx.companyId, id)
    if (journal.status !== 'draft') fail('NOT_DRAFT', 'This journal is already posted.')
    if (input) {
      checkHeader(input)
      journal.entryDate = input.entryDate
      journal.memo = input.memo.trim()
      journal.lines = normaliseLines(input.lines)
    }
    validateLines(db, ctx.companyId, journal.lines)
    assertOpenPeriod(db, ctx.companyId, journal.entryDate)
    journal.status = 'posted'
    journal.number = nextNumber(db, ctx.companyId, 'journal')
    journal.postedAt = nowTs()
    journal.postedBy = ctx.userId
    audit(db, ctx, 'post', 'journal', journal.id, `Posted journal ${journal.number}`, undefined, journal)
    return journal
  })
}

export async function createAndPostJournal(input: JournalInput): Promise<Journal> {
  const draft = await saveJournalDraft(input)
  try {
    return await postJournalDraft(draft.id)
  } catch (e) {
    // Keep the work: the draft stays, and the caller shows why posting failed.
    throw Object.assign(e as Error, { draftId: draft.id })
  }
}

export async function deleteJournalDraft(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'journals.draft')
    const journal = getJournal(db, ctx.companyId, id)
    if (journal.status !== 'draft') fail('NOT_DRAFT', 'Posted journals cannot be deleted. Reverse it instead.')
    if (ctx.role === 'staff' && journal.createdBy !== ctx.userId) fail('FORBIDDEN', 'Staff can only edit their own drafts.')
    db.journals = db.journals.filter((j) => j.id !== id)
    db.attachments = db.attachments.filter((a) => !(a.entityType === 'journal' && a.entityId === id))
    audit(db, ctx, 'delete', 'journal', id, 'Deleted draft journal', journal)
  })
}

// UC-07 / US-012. Journals created by documents are corrected by voiding the
// document, so the document and its journal never disagree.
export async function reverseJournal(id: ID, entryDate: ISODate, memo: string): Promise<Journal> {
  return transact((db) => {
    const ctx = ctxFor(db, 'journals.post')
    const journal = getJournal(db, ctx.companyId, id)
    if (!['manual', 'opening'].includes(journal.sourceType)) {
      fail('SOURCE_JOURNAL', 'This journal belongs to a source document. Void the document instead.')
    }
    if (!isValidISODate(entryDate)) fail('VALIDATION', 'Enter a valid date.')
    const reversal = postReversal(db, ctx, journal, entryDate, memo.trim() || `Reversal of ${journal.number}`, 'reversal')
    if (journal.sourceType === 'opening') {
      const company = db.companies.find((c) => c.id === ctx.companyId)!
      company.openingBalanceDate = undefined
    }
    audit(db, ctx, 'reverse', 'journal', journal.id, `Reversed journal ${journal.number} with ${reversal.number}`)
    return reversal
  })
}
