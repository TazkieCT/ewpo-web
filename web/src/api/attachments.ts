import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import { audit } from '../domain/ledger'
import type { AttachmentEntity, DB, ID } from '../domain/types'
import { ctxFor, findIn } from './core'
import { transact } from './store'

// Browser storage is small, so the mock keeps files to 1 MB. The real service
// stores files in object storage with signed URLs (docs/06 section 6).
export const MAX_ATTACHMENT_BYTES = 1_000_000
export const ALLOWED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']

// FR-141: SHA-256 of the file bytes, so later changes can be detected.
export async function sha256Hex(dataUrl: string): Promise<string> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const bin = atob(base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function verifyAttachment(attachment: { dataUrl: string; sha256?: string }): Promise<boolean | undefined> {
  if (!attachment.sha256) return undefined
  return (await sha256Hex(attachment.dataUrl)) === attachment.sha256
}

// FR-140 / BR-10: a file on a record that has reached the books is kept for
// 10 years, so it can no longer be removed. Drafts can still change.
export function isRecordPosted(db: DB, entityType: AttachmentEntity, entityId: ID): boolean {
  switch (entityType) {
    case 'journal':
      return db.journals.find((j) => j.id === entityId)?.status === 'posted'
    case 'invoice':
      return (db.invoices.find((i) => i.id === entityId)?.status ?? 'draft') !== 'draft'
    case 'bill': {
      const status = db.bills.find((b) => b.id === entityId)?.status ?? 'draft'
      return status !== 'draft' && status !== 'submitted'
    }
    case 'payment':
    case 'cash':
      return true
  }
}

export async function addAttachment(entityType: AttachmentEntity, entityId: ID, file: { name: string; type: string; size: number; dataUrl: string }): Promise<void> {
  if (!ALLOWED_TYPES.includes(file.type)) fail('FILE_TYPE', 'Only PDF, PNG, JPEG or WebP files can be attached.')
  if (file.size > MAX_ATTACHMENT_BYTES) fail('FILE_SIZE', 'Files must be 1 MB or smaller in this preview build.')
  const sha256 = await sha256Hex(file.dataUrl)
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const attachment = {
      id: newId(),
      companyId: ctx.companyId,
      entityType,
      entityId,
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
      dataUrl: file.dataUrl,
      sha256,
      uploadedBy: ctx.userId,
      createdAt: nowTs(),
    }
    db.attachments.push(attachment)
    audit(db, ctx, 'attach', entityType, entityId, `Attached ${file.name} (SHA-256 ${sha256})`)
  })
}

export async function removeAttachment(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const attachment = findIn(db.attachments, ctx.companyId, id, 'Attachment')
    if (isRecordPosted(db, attachment.entityType, attachment.entityId)) {
      fail('ATTACHMENT_RETAINED', 'This file belongs to a posted record and must be kept for at least 10 years, so it cannot be removed.')
    }
    if (ctx.role === 'staff' && attachment.uploadedBy !== ctx.userId) fail('FORBIDDEN', 'Staff can only remove files they uploaded.')
    db.attachments = db.attachments.filter((a) => a.id !== id)
    audit(db, ctx, 'detach', attachment.entityType, attachment.entityId, `Removed attachment ${attachment.fileName}`)
  })
}
