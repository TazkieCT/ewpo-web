import { fail } from '../domain/errors'
import { newId, nowTs } from '../domain/ids'
import { audit } from '../domain/ledger'
import type { AttachmentEntity, ID } from '../domain/types'
import { ctxFor, findIn } from './core'
import { transact } from './store'

// Browser storage is small, so the mock keeps files to 1 MB. The real service
// stores files in object storage with signed URLs (docs/06 section 6).
export const MAX_ATTACHMENT_BYTES = 1_000_000
export const ALLOWED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']

export async function addAttachment(entityType: AttachmentEntity, entityId: ID, file: { name: string; type: string; size: number; dataUrl: string }): Promise<void> {
  if (!ALLOWED_TYPES.includes(file.type)) fail('FILE_TYPE', 'Only PDF, PNG, JPEG or WebP files can be attached.')
  if (file.size > MAX_ATTACHMENT_BYTES) fail('FILE_SIZE', 'Files must be 1 MB or smaller in this preview build.')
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
      uploadedBy: ctx.userId,
      createdAt: nowTs(),
    }
    db.attachments.push(attachment)
    audit(db, ctx, 'attach', entityType, entityId, `Attached ${file.name}`)
  })
}

export async function removeAttachment(id: ID): Promise<void> {
  transact((db) => {
    const ctx = ctxFor(db, 'documents.create')
    const attachment = findIn(db.attachments, ctx.companyId, id, 'Attachment')
    if (ctx.role === 'staff' && attachment.uploadedBy !== ctx.userId) fail('FORBIDDEN', 'Staff can only remove files they uploaded.')
    db.attachments = db.attachments.filter((a) => a.id !== id)
    audit(db, ctx, 'detach', attachment.entityType, attachment.entityId, `Removed attachment ${attachment.fileName}`)
  })
}
