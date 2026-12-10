import type { Account, Attendance, AuditEvent, DashboardData, Employee, JournalEntry, LeaveRequest, PayrollAdjustment, PayrollLine, PayrollPeriod, PayslipSummary, Position, Department, Role, StatutoryRule, User, UserAccount } from '../shared/contracts'
import { getDatabase } from './database'
import { can, demand } from './permissions'
import { currentUser, createLocalUser, resetLocalUserPassword } from './security'

const db = () => getDatabase()
const today = () => { const date=new Date(); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}` }
const validDate = (value:string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value

export function writeAudit(userId: number | null, action: string, entity: string, entityId: number | null = null, details: string | null = null) {
  db().prepare('INSERT INTO audit_logs(user_id,action,entity,entity_id,details) VALUES(?,?,?,?,?)').run(userId, action, entity, entityId, details)
}

export function employeesList(query = ''): Employee[] {
  const user = currentUser()
  if (!user) throw new Error('Please sign in to continue.')
  demand(user, can(user, 'hr.read') ? 'hr.read' : 'self.read')
  const where: string[] = ['e.archived_at IS NULL']
  const args: Array<string | number> = []
  if (user.role === 'Employee') {
    if (!user.employeeId) return []
    where.push('e.id=?'); args.push(user.employeeId)
  }
  if (query.trim()) {
    const like = `%${query.trim()}%`
    where.push('(e.employee_no LIKE ? OR e.first_name LIKE ? OR e.last_name LIKE ? OR d.name LIKE ?)')
    args.push(like, like, like, like)
  }
  const rows = db().prepare(`SELECT e.id,e.employee_no AS employeeNo,e.first_name AS firstName,e.last_name AS lastName,
    e.email,e.phone,e.address,e.emergency_contact AS emergencyContact,e.government_ids AS governmentIds,e.contract_details AS contractDetails,
    e.department_id AS departmentId,d.name AS departmentName,e.position_id AS positionId,
    p.name AS positionName,e.status,e.employment_type AS employmentType,e.classification,e.date_hired AS dateHired,
    e.monthly_salary AS monthlySalary,e.archived_at AS archivedAt
    FROM employees e LEFT JOIN departments d ON d.id=e.department_id LEFT JOIN positions p ON p.id=e.position_id
    WHERE ${where.join(' AND ')} ORDER BY e.last_name,e.first_name`).all(...args) as Employee[]
  const showSalary = can(user, 'salary.read') || can(user, 'salary.write') || can(user, 'payroll.read')
  return showSalary ? rows : rows.map(row => ({ ...row, monthlySalary: null }))
}

export function saveEmployee(input: Partial<Employee> & { employeeNo: string; firstName: string; lastName: string }) {
  const user = currentUser(); demand(user, 'hr.write')
  const employeeNo = input.employeeNo.trim()
  const firstName = input.firstName.trim()
  const lastName = input.lastName.trim()
  if (!employeeNo || employeeNo.length > 32 || !firstName || !lastName) throw new Error('Employee ID, first name, and last name are required.')
  const existing = input.id ? db().prepare('SELECT * FROM employees WHERE id=?').get(input.id) as Record<string, unknown> | undefined : undefined
  if (input.id && !existing) throw new Error('Employee record not found.')
  const canSetSalary = can(user, 'salary.write')
  if (input.monthlySalary !== undefined && !canSetSalary) throw new Error('Only an authorized accounting user can update salary information.')
  const departmentId = input.departmentId ?? null
  const positionId = input.positionId ?? null
  if (input.id) {
    const old = existing!
    db().transaction(() => {
      db().prepare(`UPDATE employees SET employee_no=?,first_name=?,last_name=?,email=?,phone=?,address=?,emergency_contact=?,government_ids=?,contract_details=?,department_id=?,position_id=?,
        status=?,employment_type=?,classification=?,date_hired=?,${canSetSalary && input.monthlySalary !== undefined ? 'monthly_salary=?,' : ''}updated_at=CURRENT_TIMESTAMP WHERE id=?`)
        .run(employeeNo, firstName, lastName, input.email ?? null, input.phone ?? null,input.address ?? null,input.emergencyContact ?? null,
          input.governmentIds ?? null,input.contractDetails ?? null, departmentId, positionId,
          input.status ?? old.status, input.employmentType ?? old.employment_type,input.classification??old.classification, input.dateHired ?? null,
          ...(canSetSalary && input.monthlySalary !== undefined ? [input.monthlySalary] : []), input.id)
      if(canSetSalary&&input.monthlySalary!==undefined){
        db().prepare(`INSERT INTO salary_history(employee_id,monthly_salary,effective_from,changed_by) VALUES(?,?,?,?)
          ON CONFLICT(employee_id,effective_from) DO UPDATE SET monthly_salary=excluded.monthly_salary,changed_by=excluded.changed_by`)
          .run(input.id,input.monthlySalary,today(),user.id)
      }
      if (old.department_id !== departmentId || old.position_id !== positionId || old.status !== (input.status ?? old.status)) {
        db().prepare(`INSERT INTO employment_records(employee_id,department_id,position_id,status,effective_from,note)
          VALUES(?,?,?,?,?,?)`).run(input.id, departmentId, positionId, input.status ?? old.status, today(), 'Record updated')
      }
    })()
    writeAudit(user.id, 'employee_updated', 'Employee', input.id)
    return employeesList().find(e => e.id === input.id)!
  }
  const result = db().prepare(`INSERT INTO employees(employee_no,first_name,last_name,email,phone,address,emergency_contact,government_ids,contract_details,department_id,position_id,status,employment_type,classification,date_hired,monthly_salary)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(employeeNo, firstName, lastName, input.email ?? null, input.phone ?? null,input.address ?? null,input.emergencyContact ?? null,input.governmentIds ?? null,input.contractDetails ?? null,
    departmentId, positionId, input.status ?? 'Active', input.employmentType ?? 'Regular',input.classification??'Unspecified', input.dateHired ?? null,
    canSetSalary ? input.monthlySalary ?? null : null)
  const id = Number(result.lastInsertRowid)
  if(canSetSalary&&input.monthlySalary!==undefined)db().prepare(`INSERT INTO salary_history(employee_id,monthly_salary,effective_from,changed_by) VALUES(?,?,?,?)`).run(id,input.monthlySalary,input.dateHired??today(),user.id)
  db().prepare(`INSERT INTO employment_records(employee_id,department_id,position_id,status,effective_from,note)
    VALUES(?,?,?,?,?,?)`).run(id, departmentId, positionId, input.status ?? 'Active', input.dateHired ?? today(), 'Initial record')
  writeAudit(user.id, 'employee_created', 'Employee', id, employeeNo)
  return employeesList().find(e => e.id === id)!
}

export function archiveEmployee(id: number) {
  const user = currentUser(); demand(user, 'hr.write')
  const result = db().prepare("UPDATE employees SET archived_at=CURRENT_TIMESTAMP,status='Archived',updated_at=CURRENT_TIMESTAMP WHERE id=? AND archived_at IS NULL").run(id)
  if (!result.changes) throw new Error('Active employee record not found.')
  writeAudit(user.id, 'employee_archived', 'Employee', id)
}

export function departmentsList(): Department[] {
  demand(currentUser(), 'hr.read')
  return db().prepare('SELECT id,name,code,active FROM departments ORDER BY name').all() as Department[]
}

export function saveDepartment(input: { id?: number; name: string; code: string }) {
  const user = currentUser(); demand(user, 'hr.write')
  const name = input.name.trim(), code = input.code.trim().toUpperCase()
  if (!name || !/^[A-Z0-9_-]{2,12}$/.test(code)) throw new Error('Enter a department name and a code of 2–12 letters or numbers.')
  if (input.id) db().prepare('UPDATE departments SET name=?,code=? WHERE id=?').run(name, code, input.id)
  else db().prepare('INSERT INTO departments(name,code) VALUES(?,?)').run(name, code)
  writeAudit(user.id, input.id ? 'department_updated' : 'department_created', 'Department', input.id ?? null, `${code} ${name}`)
}

export function positionsList(): Position[] {
  demand(currentUser(), 'hr.read')
  return db().prepare('SELECT id,department_id AS departmentId,name,active FROM positions WHERE active=1 ORDER BY name').all() as Position[]
}

export function savePosition(input:{id?:number;departmentId:number|null;name:string}) {
  const user=currentUser();demand(user,'hr.write')
  const name=input.name.trim()
  if(!name||name.length>100)throw new Error('Enter a position title of 1–100 characters.')
  if(input.id)db().prepare('UPDATE positions SET department_id=?,name=? WHERE id=?').run(input.departmentId,name,input.id)
  else db().prepare('INSERT INTO positions(department_id,name) VALUES(?,?)').run(input.departmentId,name)
  writeAudit(user.id,input.id?'position_updated':'position_created','Position',input.id??null,name)
}

export function salaryRoster() {
  demand(currentUser(),'salary.read')
  return db().prepare(`SELECT e.id AS employeeId,e.employee_no AS employeeNo,e.first_name||' '||e.last_name AS employeeName,
    (SELECT h.monthly_salary FROM salary_history h WHERE h.employee_id=e.id ORDER BY h.effective_from DESC LIMIT 1) AS monthlySalary,
    (SELECT h.effective_from FROM salary_history h WHERE h.employee_id=e.id ORDER BY h.effective_from DESC LIMIT 1) AS effectiveFrom
    FROM employees e WHERE e.archived_at IS NULL ORDER BY e.last_name,e.first_name`).all()
}

export function setSalary(input:{employeeId:number;monthlySalary:number;effectiveFrom:string}) {
  const user=currentUser();demand(user,'salary.write')
  if(!Number.isFinite(input.monthlySalary)||input.monthlySalary<0||!validDate(input.effectiveFrom))throw new Error('Enter a non-negative salary and a valid effective date.')
  const exists=db().prepare('SELECT id FROM employees WHERE id=? AND archived_at IS NULL').get(input.employeeId)
  if(!exists)throw new Error('Active employee profile not found.')
  const duplicate=db().prepare('SELECT id FROM salary_history WHERE employee_id=? AND effective_from=?').get(input.employeeId,input.effectiveFrom) as {id:number}|undefined
  db().transaction(()=>{
    if(duplicate)db().prepare('UPDATE salary_history SET monthly_salary=?,changed_by=?,created_at=CURRENT_TIMESTAMP WHERE id=?').run(input.monthlySalary,user.id,duplicate.id)
    else db().prepare(`INSERT INTO salary_history(employee_id,monthly_salary,effective_from,changed_by) VALUES(?,?,?,?)`).run(input.employeeId,input.monthlySalary,input.effectiveFrom,user.id)
    const history=db().prepare('SELECT id,effective_from AS effectiveFrom,monthly_salary AS monthlySalary FROM salary_history WHERE employee_id=? ORDER BY effective_from').all(input.employeeId) as Array<{id:number;effectiveFrom:string;monthlySalary:number}>
    const setEnd=db().prepare('UPDATE salary_history SET effective_to=? WHERE id=?')
    for(let index=0;index<history.length;index++){
      const endDate=index<history.length-1?new Date(new Date(`${history[index+1].effectiveFrom}T00:00:00Z`).getTime()-86400000).toISOString().slice(0,10):null
      setEnd.run(endDate,history[index].id)
    }
    db().prepare(`UPDATE employees SET monthly_salary=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(input.monthlySalary,input.employeeId)
  })()
  writeAudit(user.id,'salary_history_saved','Salary history',input.employeeId,`Effective ${input.effectiveFrom}`)
}

export function attendanceList(from = `${today().slice(0,7)}-01`, to = today()): Attendance[] {
  const user = currentUser(); if (!user) throw new Error('Please sign in to continue.'); demand(user, can(user, 'attendance.read') ? 'attendance.read' : 'self.read')
  if (user.role === 'Department Supervisor' && !user.employeeId) return []
  const selfFilter = user.role === 'Employee' ? 'AND a.employee_id=?' : user.role === 'Department Supervisor' ? 'AND e.department_id=(SELECT department_id FROM employees WHERE id=?)' : ''
  const args: Array<number | string> = [from, to]
  if (user.role === 'Employee' || user.role === 'Department Supervisor') { if (!user.employeeId) return []; args.push(user.employeeId) }
  return db().prepare(`SELECT a.id,a.employee_id AS employeeId,e.employee_no AS employeeNo,
    e.first_name||' '||e.last_name AS employeeName,a.work_date AS workDate,a.time_in AS timeIn,a.time_out AS timeOut,
    a.status,a.overtime_minutes AS overtimeMinutes,a.note FROM attendance a JOIN employees e ON e.id=a.employee_id
    WHERE a.work_date BETWEEN ? AND ? ${selfFilter} ORDER BY a.work_date DESC,e.last_name`).all(...args) as Attendance[]
}

export function saveAttendance(input: { employeeId: number; workDate: string; timeIn?: string; timeOut?: string; status?: string; overtimeMinutes?: number; note?: string }) {
  const user = currentUser(); demand(user, 'attendance.write')
  const employee = db().prepare('SELECT id FROM employees WHERE id=? AND archived_at IS NULL').get(input.employeeId)
  if (!employee) throw new Error('Active employee not found.')
  if (input.timeIn && input.timeOut && input.timeOut <= input.timeIn) throw new Error('Time out must be later than time in.')
  db().prepare(`INSERT INTO attendance(employee_id,work_date,time_in,time_out,status,overtime_minutes,note,adjusted_by)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(employee_id,work_date) DO UPDATE SET time_in=excluded.time_in,time_out=excluded.time_out,
    status=excluded.status,overtime_minutes=excluded.overtime_minutes,note=excluded.note,adjusted_by=excluded.adjusted_by`)
    .run(input.employeeId,input.workDate,input.timeIn || null,input.timeOut || null,input.status || 'Present',input.overtimeMinutes ?? 0,input.note?.trim() || null,user.id)
  writeAudit(user.id, 'attendance_saved', 'Attendance', null, `Employee ${input.employeeId}; ${input.workDate}`)
}

export function leaveList(): LeaveRequest[] {
  const user = currentUser(); if (!user) throw new Error('Please sign in to continue.'); demand(user, can(user, 'leave.read') ? 'leave.read' : 'self.read')
  if ((user.role === 'Employee' || user.role === 'Department Supervisor') && !user.employeeId) return []
  const own = user.role === 'Employee' ? 'AND r.employee_id=?' : user.role === 'Department Supervisor' ? 'AND e.department_id=(SELECT department_id FROM employees WHERE id=?)' : ''
  const args = user.role === 'Employee' || user.role === 'Department Supervisor' ? [user.employeeId!] : []
  return db().prepare(`SELECT r.id,r.employee_id AS employeeId,e.employee_no AS employeeNo,e.first_name||' '||e.last_name AS employeeName,
    r.start_date AS startDate,r.end_date AS endDate,r.leave_type AS leaveType,r.days,r.reason,r.status,r.created_at AS createdAt
    FROM leave_requests r JOIN employees e ON e.id=r.employee_id WHERE 1=1 ${own} ORDER BY r.created_at DESC`).all(...args) as LeaveRequest[]
}

export function saveLeave(input: { employeeId: number; startDate: string; endDate: string; leaveType: string; days: number; reason: string }) {
  const user = currentUser(); demand(user, 'leave.write')
  const employeeId = user.role === 'Employee' ? user.employeeId : input.employeeId
  if (!employeeId) throw new Error('Link this user to an employee profile before submitting a leave request.')
  if (input.endDate < input.startDate) throw new Error('Leave end date must be on or after the start date.')
  db().prepare(`INSERT INTO leave_requests(employee_id,start_date,end_date,leave_type,days,reason) VALUES(?,?,?,?,?,?)`)
    .run(employeeId,input.startDate,input.endDate,input.leaveType.trim(),input.days,input.reason.trim())
  writeAudit(user.id, 'leave_submitted', 'Leave request', null, `${input.leaveType} ${input.startDate} to ${input.endDate}`)
}

export function decideLeave(input: { id: number; decision: 'Approved' | 'Rejected'; note?: string }) {
  const user = currentUser(); demand(user, 'leave.decide')
  if (user.role === 'Department Supervisor') {
    if (!user.employeeId) throw new Error('This supervisor account is not linked to a department.')
    const allowed = db().prepare(`SELECT r.id FROM leave_requests r JOIN employees e ON e.id=r.employee_id
      WHERE r.id=? AND e.department_id=(SELECT department_id FROM employees WHERE id=?)`).get(input.id,user.employeeId)
    if (!allowed) throw new Error('You can only decide leave requests for your department.')
  }
  const result = db().prepare(`UPDATE leave_requests SET status=?,decided_by=?,decided_at=CURRENT_TIMESTAMP,decision_note=? WHERE id=? AND status='Pending'`)
    .run(input.decision,user.id,input.note?.trim() || null,input.id)
  if (!result.changes) throw new Error('Pending leave request not found or already decided.')
  writeAudit(user.id, `leave_${input.decision.toLowerCase()}`, 'Leave request', input.id)
}

export function usersList(): UserAccount[] {
  const user = currentUser(); if (!user) throw new Error('Please sign in to continue.'); demand(user, can(user, 'users.manage') ? 'users.manage' : 'users.read')
  return db().prepare('SELECT id,username,display_name AS displayName,role,employee_id AS employeeId,active FROM users ORDER BY active DESC,display_name').all() as UserAccount[]
}

export function addUser(input: { username: string; displayName: string; password: string; role: Role; employeeId?: number | null }) {
  demand(currentUser(),'users.manage')
  if((input.role==='Employee'||input.role==='Department Supervisor')&&!input.employeeId)throw new Error(`${input.role} accounts must be linked to an employee profile.`)
  if(input.employeeId&&!db().prepare('SELECT id FROM employees WHERE id=? AND archived_at IS NULL').get(input.employeeId))throw new Error('Employee profile not found.')
  createLocalUser(input)
}

export function updateUserAccess(input:{id:number;role:Role;employeeId:number|null;active:boolean;password?:string}){
  const admin=currentUser();demand(admin,'users.manage')
  if(input.id===admin.id)throw new Error('Use a second Super Administrator account to change this account’s role or status.')
  if(!['Super Administrator','HR Manager','HR Staff','Accounting Manager','Payroll Officer','Accounting Staff','Department Supervisor','Employee'].includes(input.role))throw new Error('Choose a valid role.')
  if((input.role==='Employee'||input.role==='Department Supervisor')&&!input.employeeId)throw new Error(`${input.role} accounts must be linked to an employee profile.`)
  if(input.employeeId&&!db().prepare('SELECT id FROM employees WHERE id=? AND archived_at IS NULL').get(input.employeeId))throw new Error('Employee profile not found.')
  const existing=db().prepare('SELECT id,role FROM users WHERE id=?').get(input.id) as {id:number;role:Role}|undefined
  if(!existing)throw new Error('User account not found.')
  if(existing.role==='Super Administrator'&&(input.role!=='Super Administrator'||!input.active)){
    const admins=Number((db().prepare("SELECT COUNT(*) AS n FROM users WHERE role='Super Administrator' AND active=1 AND id<>?").get(input.id) as {n:number}).n)
    if(!admins)throw new Error('At least one active Super Administrator account must remain.')
  }
  if(input.password&&!input.active)throw new Error('Set a new password before disabling the account, then disable it in a separate save.')
  if(input.password)resetLocalUserPassword(input.id,input.password)
  db().prepare('UPDATE users SET role=?,employee_id=?,active=? WHERE id=?').run(input.role,input.employeeId,input.active?1:0,input.id)
  writeAudit(admin.id,'user_access_updated','User account',input.id,`${input.role}; ${input.active?'active':'disabled'}`)
}

function payrollPeriod(id: number): PayrollPeriod & { approvedBy: number | null; finalizedBy: number | null } {
  const row = db().prepare(`SELECT p.id,p.label,p.start_date AS startDate,p.end_date AS endDate,p.pay_date AS payDate,p.frequency,p.status,
    p.created_by AS createdBy,u.display_name AS createdByName,p.approved_by AS approvedBy,au.display_name AS approvedByName,
    p.finalized_by AS finalizedBy,p.gross_total AS grossTotal,p.net_total AS netTotal,p.deductions_total AS deductionsTotal,
    p.employer_contributions_total AS employerContributionsTotal
    FROM payroll_periods p JOIN users u ON u.id=p.created_by LEFT JOIN users au ON au.id=p.approved_by WHERE p.id=?`).get(id) as (PayrollPeriod & { approvedBy: number | null; finalizedBy: number | null }) | undefined
  if (!row) throw new Error('Payroll period not found.')
  return row
}

export function payrollList(): PayrollPeriod[] {
  demand(currentUser(), 'payroll.read')
  return db().prepare(`SELECT p.id,p.label,p.start_date AS startDate,p.end_date AS endDate,p.pay_date AS payDate,p.frequency,p.status,
    p.created_by AS createdBy,u.display_name AS createdByName,au.display_name AS approvedByName,
    p.gross_total AS grossTotal,p.net_total AS netTotal,p.deductions_total AS deductionsTotal,p.employer_contributions_total AS employerContributionsTotal
    FROM payroll_periods p JOIN users u ON u.id=p.created_by LEFT JOIN users au ON au.id=p.approved_by
    ORDER BY p.start_date DESC,p.id DESC`).all() as PayrollPeriod[]
}

export function payrollLines(periodId: number): PayrollLine[] {
  demand(currentUser(), 'payroll.read')
  return db().prepare(`SELECT l.id,l.employee_id AS employeeId,e.employee_no AS employeeNo,e.first_name||' '||e.last_name AS employeeName,
    l.basic_pay AS basicPay,l.additional_earnings AS additionalEarnings,l.gross_pay AS grossPay,
    l.employee_deductions AS employeeDeductions,l.employer_contributions AS employerContributions,l.net_pay AS netPay,l.notes
    FROM payroll_lines l JOIN employees e ON e.id=l.employee_id WHERE l.period_id=? ORDER BY e.last_name,e.first_name`).all(periodId) as PayrollLine[]
}

export function payrollAdjustments(periodId:number,employeeId:number):PayrollAdjustment[]{
  const user=currentUser();if(!user)throw new Error('Please sign in to continue.');demand(user,can(user,'payroll.read')?'payroll.read':'self.read')
  const own=user.role==='Employee'
  if(own&&user.employeeId!==employeeId)throw new Error('You can only view your own payslip details.')
  const params:Array<number|string>=[periodId,employeeId]
  const status=own?"AND p.status IN ('Finalized','Disbursed')":''
  return db().prepare(`SELECT a.label,a.kind,a.amount,a.source FROM payroll_adjustments a JOIN payroll_lines l ON l.id=a.line_id
    JOIN payroll_periods p ON p.id=l.period_id WHERE l.period_id=? AND l.employee_id=? ${status} ORDER BY a.kind,a.label`).all(...params) as PayrollAdjustment[]
}

export function myPayslips():PayslipSummary[]{
  const user=currentUser();demand(user,'self.read')
  if(user.role!=='Employee'||!user.employeeId)return []
  const rows=db().prepare(`SELECT p.id AS periodId,p.label,p.start_date AS startDate,p.end_date AS endDate,p.pay_date AS payDate,p.status,
    l.id,l.employee_id AS employeeId,e.employee_no AS employeeNo,e.first_name||' '||e.last_name AS employeeName,
    l.basic_pay AS basicPay,l.additional_earnings AS additionalEarnings,l.gross_pay AS grossPay,
    l.employee_deductions AS employeeDeductions,l.employer_contributions AS employerContributions,l.net_pay AS netPay,l.notes
    FROM payroll_periods p JOIN payroll_lines l ON l.period_id=p.id JOIN employees e ON e.id=l.employee_id
    WHERE l.employee_id=? AND p.status IN ('Finalized','Disbursed') ORDER BY p.pay_date DESC`).all(user.employeeId) as Array<Omit<PayslipSummary,'line'>&PayrollLine>
  return rows.map(({periodId,label,startDate,endDate,payDate,status,...line})=>({periodId,label,startDate,endDate,payDate,status,line}))
}

export function myPayslipAdjustments(periodId:number):PayrollAdjustment[]{
  const user=currentUser();demand(user,'self.read')
  if(user.role!=='Employee'||!user.employeeId)return []
  return payrollAdjustments(periodId,user.employeeId)
}

export function thirteenthMonthReport(year:number) {
  demand(currentUser(),'payroll.read')
  if(!Number.isInteger(year)||year<2000||year>2100)throw new Error('Choose a calendar year between 2000 and 2100.')
  const start=`${year}-01-01`,end=`${year}-12-31`
  return db().prepare(`SELECT e.id AS employeeId,e.employee_no AS employeeNo,e.first_name||' '||e.last_name AS employeeName,
    e.classification,ROUND(COALESCE(SUM(l.basic_pay),0),2) AS basicSalaryEarned,
    CASE WHEN e.classification='Rank-and-file' THEN ROUND(COALESCE(SUM(l.basic_pay),0)/12.0,2) ELSE NULL END AS minimumBenefit,
    COUNT(DISTINCT p.id) AS payrollPeriods
    FROM employees e JOIN payroll_lines l ON l.employee_id=e.id JOIN payroll_periods p ON p.id=l.period_id
    WHERE p.pay_date BETWEEN ? AND ? AND p.status IN ('Finalized','Disbursed')
    GROUP BY e.id HAVING SUM(l.basic_pay)>0 ORDER BY e.last_name,e.first_name`).all(start,end)
}

export function createPayroll(input: { label: string; startDate: string; endDate: string; payDate: string; frequency: 'Monthly' | 'Semi-monthly' | 'Weekly' }): number {
  const user = currentUser(); demand(user, 'payroll.write')
  if (!input.label.trim() || !validDate(input.startDate) || !validDate(input.endDate) || !validDate(input.payDate) || input.endDate < input.startDate || input.payDate < input.endDate) throw new Error('Enter a label, a valid date range, and a pay date on or after the period end.')
  const result = db().prepare(`INSERT INTO payroll_periods(label,start_date,end_date,pay_date,frequency,created_by) VALUES(?,?,?,?,?,?)`)
    .run(input.label.trim(),input.startDate,input.endDate,input.payDate,input.frequency,user.id)
  const id = Number(result.lastInsertRowid)
  writeAudit(user.id, 'payroll_period_created', 'Payroll period', id, input.label)
  return id
}

function calcRule(code: string, period: PayrollPeriod) {
  const row = db().prepare(`SELECT entries_json AS entries,effective_from AS effectiveFrom FROM statutory_rules
    WHERE code=? AND period_type=? AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?)
    ORDER BY effective_from DESC LIMIT 1`).get(code,period.frequency,period.payDate,period.payDate) as { entries: string; effectiveFrom: string } | undefined
  if (!row) throw new Error(`No ${code} rule is configured for ${period.frequency} payroll effective on ${period.payDate}. Configure a verified statutory table before calculating payroll.`)
  return JSON.parse(row.entries) as StatutoryRule['entries']
}

function computeRule(entries: StatutoryRule['entries'], monthlyBase: number, payBase: number, code: string, divisor: number) {
  const bracket = entries.find(entry => monthlyBase >= entry.min && (entry.max === null || monthlyBase <= entry.max))
  if (!bracket) throw new Error(`The verified ${code} table has no bracket for a monthly salary of ${monthlyBase.toFixed(2)}.`)
  if (code === 'BIR') return Math.max(0, payBase * (bracket.taxRate ?? 0) - (bracket.baseDeduction ?? 0) + bracket.employeeFixed)
  const employee = (bracket.employeeFixed + monthlyBase * (bracket.employeeRate ?? 0)) / divisor
  const employer = (bracket.employerFixed + monthlyBase * (bracket.employerRate ?? 0)) / divisor
  return { employee, employer }
}

export function calculatePayroll(periodId: number) {
  const user = currentUser(); if (!user) throw new Error('Please sign in to continue.'); demand(user, can(user, 'payroll.calculate') ? 'payroll.calculate' : 'payroll.write')
  const period = payrollPeriod(periodId)
  if (!['Draft','Calculated'].includes(period.status)) throw new Error('Only draft or calculated payroll can be recalculated.')
  const ruleSet = {
    SSS: calcRule('SSS', period),
    PhilHealth: calcRule('PhilHealth', period),
    'Pag-IBIG': calcRule('Pag-IBIG', period),
    BIR: calcRule('BIR', period)
  }
  const employees = db().prepare(`SELECT e.id,e.employee_no AS employeeNo,e.first_name||' '||e.last_name AS employeeName,
    CASE WHEN EXISTS(SELECT 1 FROM salary_history hx WHERE hx.employee_id=e.id)
      THEN (SELECT h.monthly_salary FROM salary_history h WHERE h.employee_id=e.id AND h.effective_from<=? AND (h.effective_to IS NULL OR h.effective_to>=?) ORDER BY h.effective_from DESC LIMIT 1)
      ELSE e.monthly_salary END AS monthlySalary
    FROM employees e WHERE e.archived_at IS NULL AND e.status='Active' ORDER BY e.last_name,e.first_name`).all(period.payDate,period.payDate) as Array<{ id:number; employeeNo:string; employeeName:string; monthlySalary:number|null }>
  if (!employees.length) throw new Error('No active employees are available for payroll.')
  const missing = employees.filter(employee => employee.monthlySalary === null)
  if (missing.length) throw new Error(`Assign salary information to these employees before calculating: ${missing.map(e => e.employeeNo).join(', ')}.`)
  const divisor = period.frequency === 'Monthly' ? 1 : period.frequency === 'Semi-monthly' ? 2 : 4.3333333333
  const oldAdjustments = db().prepare(`SELECT l.employee_id AS employeeId,a.label,a.kind,a.amount,a.source
    FROM payroll_adjustments a JOIN payroll_lines l ON l.id=a.line_id WHERE l.period_id=? AND a.source='Manual'`).all(periodId) as Array<{ employeeId:number; label:string; kind:string; amount:number; source:string }>
  db().transaction(() => {
    db().prepare('DELETE FROM payroll_lines WHERE period_id=?').run(periodId)
    for (const employee of employees) {
      const monthly = Number(employee.monthlySalary)
      const basic = roundMoney(monthly / divisor)
      const old = oldAdjustments.filter(a => a.employeeId === employee.id)
      const earnings = roundMoney(old.filter(a => a.kind === 'earning').reduce((sum,a) => sum + a.amount,0))
      const deductions = roundMoney(old.filter(a => a.kind === 'deduction').reduce((sum,a) => sum + a.amount,0))
      const employerManual = roundMoney(old.filter(a => a.kind === 'employer_contribution').reduce((sum,a) => sum + a.amount,0))
      const gross = roundMoney(basic + earnings)
      const sss = computeRule(ruleSet.SSS,monthly,gross,'SSS',divisor) as {employee:number;employer:number}
      const phil = computeRule(ruleSet.PhilHealth,monthly,gross,'PhilHealth',divisor) as {employee:number;employer:number}
      const pagibig = computeRule(ruleSet['Pag-IBIG'],monthly,gross,'Pag-IBIG',divisor) as {employee:number;employer:number}
      const bir = computeRule(ruleSet.BIR,monthly,gross,'BIR',divisor) as number
      const statutoryEmployee = roundMoney(sss.employee + phil.employee + pagibig.employee + bir)
      const statutoryEmployer = roundMoney(sss.employer + phil.employer + pagibig.employer)
      const net = roundMoney(gross - statutoryEmployee - deductions)
      const line = db().prepare(`INSERT INTO payroll_lines(period_id,employee_id,basic_pay,additional_earnings,gross_pay,employee_deductions,
        employer_contributions,net_pay) VALUES(?,?,?,?,?,?,?,?)`).run(periodId,employee.id,basic,earnings,gross,
          roundMoney(statutoryEmployee + deductions),roundMoney(statutoryEmployer + employerManual),net)
      const lineId = Number(line.lastInsertRowid)
      for (const adjustment of old) db().prepare('INSERT INTO payroll_adjustments(line_id,label,kind,amount,source) VALUES(?,?,?,?,?)')
        .run(lineId,adjustment.label,adjustment.kind,adjustment.amount,'Manual')
      const insertStatutory=db().prepare('INSERT INTO payroll_adjustments(line_id,label,kind,amount,source) VALUES(?,?,?,?,?)')
      for(const [label,amount] of [['SSS',sss.employee],['PhilHealth',phil.employee],['Pag-IBIG',pagibig.employee],['BIR withholding',bir]] as Array<[string,number]>)
        insertStatutory.run(lineId,label,'deduction',roundMoney(amount),'Statutory')
      for(const [label,amount] of [['SSS employer',sss.employer],['PhilHealth employer',phil.employer],['Pag-IBIG employer',pagibig.employer]] as Array<[string,number]>)
        insertStatutory.run(lineId,label,'employer_contribution',roundMoney(amount),'Statutory')
    }
    const totals = db().prepare(`SELECT COALESCE(SUM(gross_pay),0) AS gross,COALESCE(SUM(employee_deductions),0) AS deductions,
      COALESCE(SUM(employer_contributions),0) AS employer,COALESCE(SUM(net_pay),0) AS net FROM payroll_lines WHERE period_id=?`).get(periodId) as {gross:number;deductions:number;employer:number;net:number}
    db().prepare(`UPDATE payroll_periods SET status='Calculated',gross_total=?,deductions_total=?,employer_contributions_total=?,net_total=? WHERE id=?`)
      .run(totals.gross,totals.deductions,totals.employer,totals.net,periodId)
  })()
  writeAudit(user.id,'payroll_calculated','Payroll period',periodId,`${employees.length} employees; statutory table versions applied by effective date`)
}

function roundMoney(amount: number) { return Math.round((amount + Number.EPSILON) * 100) / 100 }

export function addPayrollAdjustment(input: { periodId: number; employeeId: number; label: string; kind: 'earning'|'deduction'|'employer_contribution'; amount: number }) {
  const user = currentUser(); demand(user,'payroll.write')
  const period = payrollPeriod(input.periodId)
  if (!['Draft','Calculated'].includes(period.status)) throw new Error('Payroll adjustments are locked after approval.')
  if (!input.label.trim() || input.amount <= 0) throw new Error('Enter an adjustment label and a positive amount.')
  const line = db().prepare('SELECT id FROM payroll_lines WHERE period_id=? AND employee_id=?').get(input.periodId,input.employeeId) as {id:number}|undefined
  if (!line) throw new Error('Calculate the payroll period before adding adjustments.')
  db().prepare('INSERT INTO payroll_adjustments(line_id,label,kind,amount,source) VALUES(?,?,?,?,?)')
    .run(line.id,input.label.trim(),input.kind,input.amount,'Manual')
  const sums = db().prepare(`SELECT COALESCE(SUM(CASE WHEN kind='earning' THEN amount ELSE 0 END),0) AS earning,
    COALESCE(SUM(CASE WHEN kind='deduction' THEN amount ELSE 0 END),0) AS deduction,
    COALESCE(SUM(CASE WHEN kind='employer_contribution' THEN amount ELSE 0 END),0) AS employer
    FROM payroll_adjustments WHERE line_id=? AND source='Manual'`).get(line.id) as {earning:number;deduction:number;employer:number}
  const base = db().prepare(`SELECT basic_pay AS basic,employee_deductions AS statutoryEmployee,employer_contributions AS statutoryEmployer
    FROM payroll_lines WHERE id=?`).get(line.id) as {basic:number;statutoryEmployee:number;statutoryEmployer:number}
  // Existing statutory totals are preserved; adjustment deltas are added once per recalculation below.
  const old = db().prepare('SELECT notes FROM payroll_lines WHERE id=?').get(line.id) as {notes:string|null}
  const adjustmentTotals = sums
  const gross = roundMoney(base.basic + adjustmentTotals.earning)
  const statutoryEmployee = roundMoney(base.statutoryEmployee - (adjustmentTotals.deduction - input.amount * (input.kind === 'deduction' ? 1 : 0)))
  const employer = roundMoney(base.statutoryEmployer - (adjustmentTotals.employer - input.amount * (input.kind === 'employer_contribution' ? 1 : 0)))
  const deductions = roundMoney(statutoryEmployee + adjustmentTotals.deduction)
  const totalEmployer = roundMoney(employer + adjustmentTotals.employer)
  const net = roundMoney(gross - deductions)
  db().prepare(`UPDATE payroll_lines SET additional_earnings=?,gross_pay=?,employee_deductions=?,employer_contributions=?,net_pay=?,notes=? WHERE id=?`)
    .run(adjustmentTotals.earning,gross,deductions,totalEmployer,net,old.notes,line.id)
  const totals = db().prepare(`SELECT COALESCE(SUM(gross_pay),0) gross,COALESCE(SUM(employee_deductions),0) deductions,
    COALESCE(SUM(employer_contributions),0) employer,COALESCE(SUM(net_pay),0) net FROM payroll_lines WHERE period_id=?`).get(input.periodId) as {gross:number;deductions:number;employer:number;net:number}
  db().prepare('UPDATE payroll_periods SET gross_total=?,deductions_total=?,employer_contributions_total=?,net_total=? WHERE id=?')
    .run(totals.gross,totals.deductions,totals.employer,totals.net,input.periodId)
  writeAudit(user.id,'payroll_adjustment_added','Payroll line',line.id,`${input.label}: ${input.kind}`)
}

export function statutoryRulesList(): StatutoryRule[] {
  demand(currentUser(),'payroll.read')
  return (db().prepare(`SELECT id,code,label,effective_from AS effectiveFrom,effective_to AS effectiveTo,period_type AS periodType,
    source_reference AS sourceReference,entries_json AS entriesJson FROM statutory_rules ORDER BY effective_from DESC,code`).all() as Array<Omit<StatutoryRule,'entries'> & {entriesJson:string}>).map(row => {
      const {entriesJson,...rule} = row; return {...rule,entries:JSON.parse(entriesJson)}
    })
}

export function saveStatutoryRule(input: Omit<StatutoryRule,'id'> & {id?:number}) {
  const user = currentUser(); demand(user,'statutory.write')
  if (!['SSS','PhilHealth','Pag-IBIG','BIR'].includes(input.code)) throw new Error('Choose SSS, PhilHealth, Pag-IBIG, or BIR withholding tax.')
  if (!input.label.trim() || !input.sourceReference.trim() || !validDate(input.effectiveFrom) || (input.effectiveTo!==null&&!validDate(input.effectiveTo)) || (input.effectiveTo!==null&&input.effectiveTo<input.effectiveFrom) || !input.entries.length) throw new Error('Rule label, valid effective dates, verified source reference, and at least one table row are required.')
  const entries=[...input.entries].sort((a,b)=>a.min-b.min)
  for (let index=0;index<entries.length;index++) {
    const entry=entries[index]
    if (!Number.isFinite(entry.min)||entry.min<0||(entry.max!==null&&(!Number.isFinite(entry.max)||entry.max<entry.min))||!Number.isFinite(entry.employeeFixed)||!Number.isFinite(entry.employerFixed)||entry.employeeFixed<0||entry.employerFixed<0||((entry.employeeRate??0)<0||(entry.employeeRate??0)>1)||((entry.employerRate??0)<0||(entry.employerRate??0)>1)||(entry.baseDeduction!==undefined&&(!Number.isFinite(entry.baseDeduction)||entry.baseDeduction<0))) throw new Error('Check the statutory table row values.')
    if(index>0&&(entries[index-1].max===null||entry.min<=entries[index-1].max!))throw new Error('Statutory salary brackets must be ordered and must not overlap.')
    if (input.code === 'BIR' && (entry.taxRate === undefined || !Number.isFinite(entry.taxRate) || entry.taxRate < 0 || entry.taxRate > 1)) throw new Error('BIR rows require a withholding rate from 0 to 1.')
  }
  input={...input,entries}
  const params = [input.code,input.label.trim(),input.effectiveFrom,input.effectiveTo,input.periodType,input.sourceReference.trim(),JSON.stringify(input.entries),user.id]
  if (input.id) db().prepare(`UPDATE statutory_rules SET code=?,label=?,effective_from=?,effective_to=?,period_type=?,source_reference=?,entries_json=? WHERE id=?`)
    .run(...params.slice(0,7),input.id)
  else db().prepare(`INSERT INTO statutory_rules(code,label,effective_from,effective_to,period_type,source_reference,entries_json,created_by) VALUES(?,?,?,?,?,?,?,?)`).run(...params)
  writeAudit(user.id,input.id?'statutory_rule_updated':'statutory_rule_created','Statutory rule',input.id ?? null,`${input.code}; source: ${input.sourceReference}`)
}

function addJournalEntry(entryDate: string, description: string, source: string, sourceId: number | null,
  lines: Array<{accountId:number;debit:number;credit:number}>, createdBy: number) {
  if (lines.length < 2) throw new Error('A journal entry needs at least two lines.')
  const debitCents = lines.reduce((sum,line) => sum + Math.round(line.debit * 100),0)
  const creditCents = lines.reduce((sum,line) => sum + Math.round(line.credit * 100),0)
  if (debitCents <= 0 || debitCents !== creditCents) throw new Error('Journal entry is not balanced. Total debits must equal total credits.')
  const result = db().prepare('INSERT INTO journal_entries(entry_date,description,source,source_id,created_by) VALUES(?,?,?,?,?)')
    .run(entryDate,description,source,sourceId,createdBy)
  const id = Number(result.lastInsertRowid)
  const insert = db().prepare('INSERT INTO journal_lines(entry_id,account_id,debit,credit) VALUES(?,?,?,?)')
  lines.forEach(line => insert.run(id,line.accountId,roundMoney(line.debit),roundMoney(line.credit)))
  return id
}

export function accountsList(): Account[] {
  demand(currentUser(),'accounting.read')
  return db().prepare('SELECT id,code,name,type,active FROM chart_of_accounts ORDER BY code').all() as Account[]
}

export function saveAccount(input: {id?:number;code:string;name:string;type:string}) {
  const user = currentUser(); demand(user,'accounts.write')
  if (!/^[0-9A-Z.-]{3,16}$/.test(input.code) || !input.name.trim() || !['Asset','Liability','Equity','Revenue','Expense'].includes(input.type)) throw new Error('Enter a valid account code, name, and account type.')
  if (input.id) {
    const existing = db().prepare('SELECT system_account AS systemAccount FROM chart_of_accounts WHERE id=?').get(input.id) as {systemAccount:number}|undefined
    if (!existing) throw new Error('Account not found.')
    if (existing.systemAccount) throw new Error('Built-in payroll accounts cannot be changed.')
    db().prepare('UPDATE chart_of_accounts SET code=?,name=?,type=? WHERE id=?').run(input.code,input.name.trim(),input.type,input.id)
  } else db().prepare('INSERT INTO chart_of_accounts(code,name,type) VALUES(?,?,?)').run(input.code,input.name.trim(),input.type)
  writeAudit(user.id,input.id?'account_updated':'account_created','Chart of accounts',input.id ?? null,`${input.code} ${input.name}`)
}

export function journalList(): JournalEntry[] {
  demand(currentUser(),'accounting.read')
  return db().prepare(`SELECT j.id,j.entry_date AS entryDate,j.description,j.source,j.status,
    COALESCE(SUM(l.debit),0) AS debitTotal,COALESCE(SUM(l.credit),0) AS creditTotal,
    u.display_name AS createdByName,j.created_at AS createdAt FROM journal_entries j JOIN users u ON u.id=j.created_by
    LEFT JOIN journal_lines l ON l.entry_id=j.id GROUP BY j.id ORDER BY j.entry_date DESC,j.id DESC`).all() as JournalEntry[]
}

export function saveJournal(input: {entryDate:string;description:string;lines:Array<{accountId:number;debit:number;credit:number}>}) {
  const user = currentUser(); demand(user,'accounting.write')
  const accountIds = new Set((db().prepare('SELECT id FROM chart_of_accounts WHERE active=1').all() as Array<{id:number}>).map(a => a.id))
  if (input.lines.some(line => !accountIds.has(line.accountId))) throw new Error('One or more journal accounts are inactive or unavailable.')
  const entryId = db().transaction(() => addJournalEntry(input.entryDate,input.description.trim(),'Manual',null,input.lines,user.id))()
  writeAudit(user.id,'journal_posted','Journal entry',entryId)
}

function payrollJournal(period: PayrollPeriod, userId: number) {
  const account = (code:string) => {
    const row = db().prepare('SELECT id FROM chart_of_accounts WHERE code=? AND active=1').get(code) as {id:number}|undefined
    if (!row) throw new Error(`Required chart account ${code} is missing.`)
    return row.id
  }
  const lines: Array<{accountId:number;debit:number;credit:number}> = []
  const add = (code:string,debit:number,credit:number) => { if (debit > 0.005 || credit > 0.005) lines.push({accountId:account(code),debit:roundMoney(debit),credit:roundMoney(credit)}) }
  add('5000',period.grossTotal,0)
  add('5010',period.employerContributionsTotal,0)
  add('2110',0,period.netTotal)
  const statutoryAndOther = roundMoney(period.deductionsTotal)
  add('2100',0,statutoryAndOther)
  add('2120',0,period.employerContributionsTotal)
  if (lines.length < 2) throw new Error('This payroll has no amounts to post.')
  const entryId = addJournalEntry(period.payDate,`Payroll: ${period.label}`,'Payroll',period.id,lines,userId)
  writeAudit(userId,'payroll_journal_posted','Journal entry',entryId,`Payroll period ${period.id}`)
}

export function approvePayroll(periodId:number) {
  const user = currentUser(); demand(user,'payroll.approve')
  const period = payrollPeriod(periodId)
  if (period.status !== 'Calculated') throw new Error('Only a calculated payroll period can be approved.')
  if (period.createdBy === user.id) throw new Error('A payroll officer cannot approve a payroll they created.')
  db().prepare(`UPDATE payroll_periods SET status='Approved',approved_by=? WHERE id=?`).run(user.id,periodId)
  writeAudit(user.id,'payroll_approved','Payroll period',periodId)
}

export function finalizePayroll(periodId:number) {
  const user = currentUser(); demand(user,'payroll.finalize')
  const period = payrollPeriod(periodId)
  if (period.status !== 'Approved') throw new Error('Payroll must be approved before it can be finalized.')
  if (period.createdBy === user.id) throw new Error('The payroll creator cannot finalize their own payroll.')
  db().transaction(() => {
    payrollJournal(period,user.id)
    db().prepare(`UPDATE payroll_periods SET status='Finalized',finalized_by=? WHERE id=?`).run(user.id,periodId)
  })()
  writeAudit(user.id,'payroll_finalized','Payroll period',periodId)
}

export function disbursePayroll(input:{periodId:number;date:string;method:string;reference?:string}) {
  const user = currentUser(); demand(user,'payroll.disburse')
  const period = payrollPeriod(input.periodId)
  if (period.status !== 'Finalized') throw new Error('Only finalized payroll can be disbursed.')
  if (!input.method.trim()) throw new Error('Enter a payment method.')
  db().transaction(() => {
    db().prepare('INSERT INTO payment_records(period_id,paid_on,method,reference,recorded_by) VALUES(?,?,?,?,?)')
      .run(input.periodId,input.date,input.method.trim(),input.reference?.trim() || null,user.id)
    db().prepare(`UPDATE payroll_periods SET status='Disbursed',disbursed_at=?,disbursement_method=?,disbursement_reference=? WHERE id=?`)
      .run(input.date,input.method.trim(),input.reference?.trim() || null,input.periodId)
  })()
  writeAudit(user.id,'payroll_disbursed','Payroll period',input.periodId,`${input.method}; ${input.date}`)
}

export function trialBalance() {
  demand(currentUser(),'accounting.read')
  return db().prepare(`SELECT a.code,a.name,a.type,
    CASE WHEN COALESCE(SUM(l.debit)-SUM(l.credit),0)>0 THEN ROUND(SUM(l.debit)-SUM(l.credit),2) ELSE 0 END AS debit,
    CASE WHEN COALESCE(SUM(l.credit)-SUM(l.debit),0)>0 THEN ROUND(SUM(l.credit)-SUM(l.debit),2) ELSE 0 END AS credit
    FROM chart_of_accounts a LEFT JOIN journal_lines l ON l.account_id=a.id LEFT JOIN journal_entries j ON j.id=l.entry_id AND j.status='Posted'
    WHERE a.active=1 GROUP BY a.id ORDER BY a.code`).all() as Array<{code:string;name:string;type:string;debit:number;credit:number}>
}

export function auditList(): AuditEvent[] {
  demand(currentUser(),'audit.read')
  return db().prepare(`SELECT a.id,a.created_at AS createdAt,COALESCE(u.username,'System') AS username,a.action,a.entity,
    a.entity_id AS entityId,a.details FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC,a.id DESC LIMIT 250`).all() as AuditEvent[]
}

export function organizationInfo(){
  demand(currentUser(),'organization.manage')
  const rows=db().prepare("SELECT key,value FROM system_settings WHERE key LIKE 'organization.%'").all() as Array<{key:string;value:string}>
  const settings=Object.fromEntries(rows.map(row=>[row.key.slice('organization.'.length),row.value]))
  return {name:settings.name??'Organization',address:settings.address??'',phone:settings.phone??'',email:settings.email??'',taxId:settings.taxId??''}
}

export function saveOrganizationInfo(input:{name:string;address:string;phone:string;email:string;taxId:string}){
  const user=currentUser();demand(user,'organization.manage')
  if(input.name.trim().length<2)throw new Error('Enter the organization’s legal or display name.')
  const save=db().prepare(`INSERT INTO system_settings(key,value,updated_by,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP`)
  db().transaction(()=>Object.entries(input).forEach(([key,value])=>save.run(`organization.${key}`,value.trim(),user.id)))()
  writeAudit(user.id,'organization_settings_saved','Organization',null,input.name.trim())
}

export function dashboard(): DashboardData {
  const user = currentUser()
  if (!user) throw new Error('Please sign in to continue.')
  const result: DashboardData = {}
  if (can(user,'hr.read')) {
    result.employeeCount = Number((db().prepare('SELECT COUNT(*) n FROM employees WHERE archived_at IS NULL').get() as {n:number}).n)
    result.activeEmployees = Number((db().prepare("SELECT COUNT(*) n FROM employees WHERE archived_at IS NULL AND status='Active'").get() as {n:number}).n)
    result.pendingLeave = Number((db().prepare("SELECT COUNT(*) n FROM leave_requests WHERE status='Pending'").get() as {n:number}).n)
    result.todayPresent = Number((db().prepare("SELECT COUNT(*) n FROM attendance WHERE work_date=? AND status='Present'").get(today()) as {n:number}).n)
    result.attendanceRate = result.activeEmployees ? Math.round((result.todayPresent / result.activeEmployees) * 100) : 0
    result.latestEmployees = employeesList().slice(0,5)
  } else if (user.role === 'Employee' && user.employeeId) {
    result.pendingLeave = Number((db().prepare("SELECT COUNT(*) n FROM leave_requests WHERE employee_id=? AND status='Pending'").get(user.employeeId) as {n:number}).n)
  }
  if (can(user,'payroll.read')) {
    result.currentPeriod = payrollList().find(p => ['Draft','Calculated','Approved','Finalized'].includes(p.status)) ?? null
    result.pendingApproval = Number((db().prepare("SELECT COUNT(*) n FROM payroll_periods WHERE status='Calculated'").get() as {n:number}).n)
    result.unpaidPayroll = Number((db().prepare("SELECT COUNT(*) n FROM payroll_periods WHERE status='Finalized'").get() as {n:number}).n)
    result.recentJournals = can(user,'accounting.read') ? journalList().slice(0,5) : []
  }
  if (user.role === 'Super Administrator') {
    result.totalUsers = Number((db().prepare('SELECT COUNT(*) n FROM users WHERE active=1').get() as {n:number}).n)
    result.recentAudit = auditList().slice(0,6)
  }
  return result
}
