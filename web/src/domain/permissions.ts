import type { Role } from './types'

// Role and permission matrix from docs/02 section 2, with the use cases
// deciding where the matrix is ambiguous:
// - UC-08, UC-09, UC-13: Staff issues invoices, records payments and cash
//   movements (these post journals). The matrix "C" is read as "can create".
// - UC-11 / US-031: Staff records and submits bills; only Owner/Accountant approve.
// - Manual journals: Staff saves drafts only; Owner/Accountant post.
// - "Reports R (limited)" for Staff: receivable and payable lists only, no
//   financial statements. Listed as an open question in web/README.md.
export type Permission =
  | 'settings.edit'
  | 'settings.view'
  | 'users.manage'
  | 'accounts.edit'
  | 'accounts.view'
  | 'opening.edit'
  | 'journals.draft'
  | 'journals.post'
  | 'journals.view'
  | 'documents.create'
  | 'documents.void'
  | 'documents.view'
  | 'bills.approve'
  | 'payments.create'
  | 'payments.void'
  | 'cash.create'
  | 'bankaccounts.edit'
  | 'periods.close'
  | 'periods.reopen'
  | 'periods.hardlock'
  | 'periods.view'
  | 'reports.view'
  | 'audit.view'
  | 'data.export'

const matrix: Record<Role, Permission[]> = {
  owner: [
    'settings.edit',
    'settings.view',
    'users.manage',
    'accounts.edit',
    'accounts.view',
    'opening.edit',
    'journals.draft',
    'journals.post',
    'journals.view',
    'documents.create',
    'documents.void',
    'documents.view',
    'bills.approve',
    'payments.create',
    'payments.void',
    'cash.create',
    'bankaccounts.edit',
    'periods.close',
    'periods.reopen',
    'periods.hardlock',
    'periods.view',
    'reports.view',
    'audit.view',
    'data.export',
  ],
  accountant: [
    'settings.view',
    'accounts.edit',
    'accounts.view',
    'journals.draft',
    'journals.post',
    'journals.view',
    'documents.create',
    'documents.void',
    'documents.view',
    'bills.approve',
    'payments.create',
    'payments.void',
    'cash.create',
    'bankaccounts.edit',
    'periods.close',
    'periods.view',
    'reports.view',
    'audit.view',
    'data.export',
  ],
  staff: [
    'accounts.view',
    'journals.draft',
    'journals.view',
    'documents.create',
    'documents.view',
    'payments.create',
    'cash.create',
    'periods.view',
  ],
  viewer: ['accounts.view', 'journals.view', 'documents.view', 'periods.view', 'reports.view', 'audit.view', 'data.export'],
}

export function can(role: Role | undefined, permission: Permission): boolean {
  if (!role) return false
  return matrix[role].includes(permission)
}

export const ROLES: Role[] = ['owner', 'accountant', 'staff', 'viewer']
