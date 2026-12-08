import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import { audit } from '../domain/ledger'
import type { Contact, ID } from '../domain/types'
import { ctxFor, findIn, isEmail, requireText } from './core'
import { transact } from './store'

export interface ContactInput {
  kind: Contact['kind']
  name: string
  email: string
  phone: string
  address: string
  taxId: string
  paymentTermsDays: number
}

function validate(input: ContactInput) {
  requireText(input.name, 'name', 'Name')
  if (input.email.trim() && !isEmail(input.email)) fail('VALIDATION', 'Enter a valid email address.', {}, [{ field: 'email', message: 'Enter a valid email address.' }])
  if (!Number.isInteger(input.paymentTermsDays) || input.paymentTermsDays < 0 || input.paymentTermsDays > 365) {
    fail('VALIDATION', 'Payment terms must be between 0 and 365 days.', {}, [{ field: 'paymentTermsDays', message: 'Payment terms must be between 0 and 365 days.' }])
  }
}

export async function createContact(input: ContactInput): Promise<Contact> {
  validate(input)
  return transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const contact: Contact = {
      id: newId(),
      companyId: ctx.companyId,
      kind: input.kind,
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      taxId: input.taxId.trim(),
      paymentTermsDays: input.paymentTermsDays,
      isActive: true,
      createdAt: nowTs(),
    }
    db.contacts.push(contact)
    audit(db, ctx, 'create', input.kind, contact.id, `Created ${input.kind} ${contact.name}`, undefined, contact)
    return contact
  })
}

export async function updateContact(id: ID, input: ContactInput): Promise<void> {
  validate(input)
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const contact = findIn(db.contacts, ctx.companyId, id, 'Contact')
    const before = { ...contact }
    Object.assign(contact, {
      name: input.name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      taxId: input.taxId.trim(),
      paymentTermsDays: input.paymentTermsDays,
    })
    audit(db, ctx, 'update', contact.kind, contact.id, `Updated ${contact.kind} ${contact.name}`, before, contact)
  })
}

export async function setContactActive(id: ID, active: boolean): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const contact = findIn(db.contacts, ctx.companyId, id, 'Contact')
    contact.isActive = active
    audit(db, ctx, active ? 'reactivate' : 'deactivate', contact.kind, contact.id, `${active ? 'Reactivated' : 'Deactivated'} ${contact.name}`)
  })
}
