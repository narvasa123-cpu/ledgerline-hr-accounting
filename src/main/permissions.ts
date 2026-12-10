import type { Role, User } from '../shared/contracts'

const grants: Record<Role, string[]> = {
  'Super Administrator': ['*'],
  'HR Manager': ['hr.read','hr.write','attendance.read','attendance.write','leave.read','leave.write','leave.decide','reports.hr'],
  'HR Staff': ['hr.read','hr.write','attendance.read','attendance.write','leave.read','leave.write','reports.hr'],
  'Accounting Manager': ['accounting.read','accounting.write','payroll.read','payroll.write','payroll.approve','payroll.finalize','payroll.disburse','salary.read','salary.write','statutory.write','accounts.write','reports.accounting','backup.manage','users.read'],
  'Payroll Officer': ['payroll.read','payroll.write','payroll.calculate','salary.read','reports.accounting'],
  'Accounting Staff': ['accounting.read','accounting.write','payroll.read','reports.accounting'],
  'Department Supervisor': ['attendance.read','leave.read','leave.decide','reports.hr'],
  'Employee': ['self.read','leave.write']
}

export function can(user: User, permission: string): boolean {
  const allowed = grants[user.role] ?? []
  return allowed.includes('*') || allowed.includes(permission)
}

export function demand(user: User | null, permission: string): asserts user is User {
  if (!user) throw new Error('Please sign in to continue.')
  if (!can(user, permission)) throw new Error('Your account does not have permission to do this.')
}
