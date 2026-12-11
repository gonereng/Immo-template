import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

export const ROLES = ['admin', 'agent', 'assistant'] as const
export type Role = (typeof ROLES)[number]

type MaybeUser = PayloadRequest['user']

export const hasRole = (user: MaybeUser, ...roles: Role[]): boolean =>
  Boolean(user && user.collection === 'users' && roles.includes((user as { role?: Role }).role as Role))

export const isAdminUser = (user: MaybeUser) => hasRole(user, 'admin')
export const isStaff = (user: MaybeUser) => hasRole(user, 'admin', 'agent', 'assistant')

/** Any logged-in staff member. */
export const staff: Access = ({ req }) => isStaff(req.user)
export const admins: Access = ({ req }) => isAdminUser(req.user)
/** Admins and assistants (back office). */
export const backOffice: Access = ({ req }) => hasRole(req.user, 'admin', 'assistant')
export const anyone: Access = () => true

export const staffField: FieldAccess = ({ req }) => isStaff(req.user)
export const adminField: FieldAccess = ({ req }) => isAdminUser(req.user)

/**
 * CRM records (leads, contacts, viewings, tasks, …):
 * admins & assistants see everything; agents see records assigned to them
 * and unassigned records (so nothing falls through the cracks).
 */
export const assignedOrUnassigned =
  (field = 'assignedTo'): Access =>
  ({ req }) => {
    const user = req.user
    if (!isStaff(user)) return false
    if (hasRole(user, 'admin', 'assistant')) return true
    const where: Where = {
      or: [{ [field]: { equals: user!.id } }, { [field]: { exists: false } }],
    }
    return where
  }

/** Update rights: admins/assistants everything, agents only records assigned to them (or unassigned). */
export const canEditAssigned = assignedOrUnassigned

/** Deleting CRM data is limited to admins (GDPR erase has its own endpoint). */
export const deleteAdminOnly: Access = admins
