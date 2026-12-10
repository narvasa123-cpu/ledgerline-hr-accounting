import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { User, Role } from '../shared/contracts'
import { getDatabase } from './database'
import { demand } from './permissions'

let activeUser: User | null = null
const passMin = 12
const roles = new Set<Role>(['Super Administrator','HR Manager','HR Staff','Accounting Manager','Payroll Officer','Accounting Staff','Department Supervisor','Employee'])

export function currentUser() { return activeUser }
export function requirePermission(permission: string) { demand(activeUser, permission); return activeUser }

function audit(userId: number | null, action: string, details?: string) {
  getDatabase().prepare('INSERT INTO audit_logs(user_id,action,entity,details) VALUES (?,?,?,?)').run(userId, action, 'Authentication', details ?? null)
}

function validPassword(password: string) {
  if (password.length < passMin || password.length > 256) throw new Error(`Password must be between ${passMin} and 256 characters.`)
}

export function authStatus() {
  const db = getDatabase()
  return { needsSetup: Number((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n) === 0, user: activeUser }
}

export function setupAdministrator(input: { username: string; displayName: string; password: string }): User {
  const db = getDatabase()
  if (Number((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n) > 0) throw new Error('Initial administrator setup has already been completed.')
  validPassword(input.password)
  const username = input.username.trim()
  const displayName = input.displayName.trim()
  if (!/^[a-zA-Z0-9._-]{3,48}$/.test(username)) throw new Error('Username must be 3–48 characters and use letters, numbers, dots, underscores, or hyphens.')
  if (displayName.length < 2 || displayName.length > 100) throw new Error('Enter a display name between 2 and 100 characters.')
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(input.password, salt, 64).toString('hex')
  const result = db.prepare('INSERT INTO users(username,display_name,password_salt,password_hash,role) VALUES (?,?,?,?,?)')
    .run(username, displayName, salt, hash, 'Super Administrator')
  activeUser = { id: Number(result.lastInsertRowid), username, displayName, role: 'Super Administrator', employeeId: null }
  audit(activeUser.id, 'initial_setup', 'Created first local administrator')
  return activeUser
}

export function login(input: { username: string; password: string }): User {
  const db = getDatabase()
  const row = db.prepare(`SELECT id,username,display_name AS displayName,password_salt AS salt,password_hash AS hash,
    role,employee_id AS employeeId,failed_logins AS failed,locked_until AS lockedUntil,active
    FROM users WHERE username=? COLLATE NOCASE`).get(input.username.trim()) as (User & { salt: string; hash: string; failed: number; lockedUntil: string | null; active: number }) | undefined
  if (!row) {
    scryptSync(input.password.slice(0, 256), 'ledgerline-invalid-user-salt', 64)
    audit(null, 'login_failed', `Unknown username: ${input.username.trim().slice(0,48)}`)
    throw new Error('Username or password is incorrect.')
  }
  if (!row.active) throw new Error('This user account is disabled. Contact the administrator.')
  if (row.lockedUntil && Date.parse(`${row.lockedUntil}Z`) > Date.now()) throw new Error('This account is temporarily locked after repeated failed sign-in attempts.')
  const computed = scryptSync(input.password.slice(0, 256), row.salt, 64)
  const saved = Buffer.from(row.hash, 'hex')
  const ok = saved.length === computed.length && timingSafeEqual(saved, computed)
  if (!ok) {
    const failures = row.failed + 1
    const lockedUntil = failures >= 8 ? new Date(Date.now() + 5 * 60_000).toISOString().replace('T',' ').slice(0,19) : null
    db.prepare('UPDATE users SET failed_logins=?,locked_until=? WHERE id=?').run(failures >= 8 ? 0 : failures, lockedUntil, row.id)
    audit(row.id, 'login_failed', 'Invalid password')
    throw new Error('Username or password is incorrect.')
  }
  db.prepare('UPDATE users SET failed_logins=0,locked_until=NULL WHERE id=?').run(row.id)
  activeUser = { id: row.id, username: row.username, displayName: row.displayName, role: row.role, employeeId: row.employeeId }
  audit(row.id, 'login_succeeded')
  return activeUser
}

export function logout() {
  if (activeUser) audit(activeUser.id, 'logout')
  activeUser = null
}

export function createLocalUser(input: { username: string; displayName: string; password: string; role: Role; employeeId?: number | null }) {
  const admin = requirePermission('users.manage')
  if (!roles.has(input.role)) throw new Error('Choose a valid role.')
  validPassword(input.password)
  const username = input.username.trim()
  if (!/^[a-zA-Z0-9._-]{3,48}$/.test(username)) throw new Error('Username must be 3–48 characters and use letters, numbers, dots, underscores, or hyphens.')
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(input.password, salt, 64).toString('hex')
  const result = getDatabase().prepare('INSERT INTO users(username,display_name,password_salt,password_hash,role,employee_id) VALUES (?,?,?,?,?,?)')
    .run(username, input.displayName.trim(), salt, hash, input.role, input.employeeId ?? null)
  audit(admin.id, 'user_created', `${username} (${input.role})`)
}

export function resetLocalUserPassword(userId:number,password:string){
  const admin=requirePermission('users.manage')
  validPassword(password)
  const salt=randomBytes(16).toString('hex')
  const hash=scryptSync(password,salt,64).toString('hex')
  const result=getDatabase().prepare('UPDATE users SET password_salt=?,password_hash=?,failed_logins=0,locked_until=NULL WHERE id=? AND active=1').run(salt,hash,userId)
  if(!result.changes)throw new Error('Active user account not found.')
  audit(admin.id,'password_reset',`Reset local password for user ${userId}`)
}
