import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { writeFileSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { z } from 'zod'
import ExcelJS from 'exceljs'
import { authStatus, login, logout, setupAdministrator, requirePermission } from './security'
import { addPayrollAdjustment, addUser, archiveEmployee, attendanceList, dashboard, decideLeave, departmentsList, employeesList, payrollLines, payrollList, positionsList, saveAccount, saveAttendance, saveDepartment, saveEmployee, saveJournal, saveLeave, saveStatutoryRule, statutoryRulesList, accountsList, auditList, createPayroll, calculatePayroll, approvePayroll, finalizePayroll, disbursePayroll, journalList, trialBalance, usersList, leaveList, savePosition, salaryRoster, setSalary, thirteenthMonthReport, payrollAdjustments, myPayslipAdjustments, myPayslips, organizationInfo, saveOrganizationInfo, updateUserAccess } from './services'
import { createEncryptedBackupWithPassword, restoreEncryptedBackup, backupHistory, automaticBackupOnStartup } from './backups'
import { addEmployeeDocument, exportEmployeeDocument, listEmployeeDocuments } from './documents'

const str = (max = 500) => z.string().trim().max(max)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const periodFrequency = z.enum(['Monthly','Semi-monthly','Weekly'])
const allowedName = (value:string) => basename(value.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')).replace(/\.+$/,'').slice(0,80) || 'report'

function assertTrustedSender(event: Electron.IpcMainInvokeEvent) {
  const frame = event.senderFrame
  if (!frame || frame !== event.sender.mainFrame) throw new Error('Blocked IPC request from an untrusted frame.')
  const url = frame.url
  const allowed = url.startsWith('file://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)
  if (!allowed) throw new Error('Blocked IPC request from an untrusted page.')
}

function handle<T>(channel:string, schema:z.ZodType<T>, action:(input:T) => unknown | Promise<unknown>) {
  ipcMain.handle(channel, async (event, raw) => {
    assertTrustedSender(event)
    const parsed = schema.safeParse(raw)
    if (!parsed.success) throw new Error(`Invalid request for ${channel}: ${parsed.error.issues[0]?.message ?? 'invalid input'}`)
    return action(parsed.data)
  })
}

const noInput = z.undefined()
const textQuery = z.string().max(200).optional()
const employeeInput = z.object({
  id: z.number().int().positive().optional(), employeeNo: str(32).min(1), firstName: str(80).min(1), lastName: str(80).min(1),
  email: str(160).nullable().optional(), phone: str(40).nullable().optional(),address:str(500).nullable().optional(),emergencyContact:str(250).nullable().optional(),governmentIds:str(1000).nullable().optional(),contractDetails:str(2000).nullable().optional(), departmentId: z.number().int().positive().nullable().optional(),
  positionId: z.number().int().positive().nullable().optional(),status:z.enum(['Active','Inactive','On leave','Separated']).optional(),classification:z.enum(['Rank-and-file','Managerial','Unspecified']).optional(),
  employmentType: z.enum(['Regular','Probationary','Contractual','Part-time','Casual']).optional(), dateHired: date.nullable().optional(),
  monthlySalary: z.number().nonnegative().nullable().optional()
})
const ruleEntries = z.array(z.object({min:z.number().nonnegative(),max:z.number().nonnegative().nullable(),employeeFixed:z.number().nonnegative(),employerFixed:z.number().nonnegative(),employeeRate:z.number().nonnegative().max(1).optional(),employerRate:z.number().nonnegative().max(1).optional(),taxRate:z.number().nonnegative().max(1).optional(),baseDeduction:z.number().nonnegative().optional()})).min(1).max(500)

export function registerIpcHandlers() {
  handle('auth:status',noInput,() => authStatus())
  handle('auth:setup',z.object({username:str(48).min(3),displayName:str(100).min(2),password:z.string().min(12).max(256)}),input => {const user=setupAdministrator(input);void automaticBackupOnStartup();return user})
  handle('auth:login',z.object({username:str(48).min(1),password:z.string().min(1).max(256)}),input => login(input))
  handle('auth:logout',noInput,() => logout())
  handle('dashboard',noInput,() => dashboard())

  handle('employees:list',textQuery,query => employeesList(query))
  handle('employees:save',employeeInput,input => saveEmployee(input))
  handle('employees:archive',z.number().int().positive(),id => archiveEmployee(id))
  handle('employees:departments',noInput,() => departmentsList())
  handle('employees:saveDepartment',z.object({id:z.number().int().positive().optional(),name:str(80).min(1),code:str(12).min(2)}),input => saveDepartment(input))
  handle('employees:positions',noInput,() => positionsList())
  handle('employees:savePosition',z.object({id:z.number().int().positive().optional(),departmentId:z.number().int().positive().nullable(),name:str(100).min(1)}),input => savePosition(input))
  handle('employees:documents',z.number().int().positive(),id => listEmployeeDocuments(id))
  handle('employees:addDocument',z.object({employeeId:z.number().int().positive(),category:str(60).min(2)}),input => addEmployeeDocument(input.employeeId,input.category))
  handle('employees:exportDocument',z.number().int().positive(),id => exportEmployeeDocument(id))
  handle('attendance:list',z.object({from:date.optional(),to:date.optional()}).optional(),input => attendanceList(input?.from,input?.to))
  handle('attendance:save',z.object({employeeId:z.number().int().positive(),workDate:date,timeIn:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),timeOut:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),status:z.enum(['Present','Absent','Late','On leave','Holiday','Rest day']).optional(),overtimeMinutes:z.number().int().min(0).max(1440).optional(),note:str(500).optional()}),input => saveAttendance(input))
  handle('leave:list',noInput,() => leaveList())
  handle('leave:save',z.object({employeeId:z.number().int().positive(),startDate:date,endDate:date,leaveType:str(40).min(2),days:z.number().positive().max(365),reason:str(500).min(3)}),input => saveLeave(input))
  handle('leave:decide',z.object({id:z.number().int().positive(),decision:z.enum(['Approved','Rejected']),note:str(500).optional()}),input => decideLeave(input))
  handle('users:list',noInput,() => usersList())
  handle('users:create',z.object({username:str(48).min(3),displayName:str(100).min(2),password:z.string().min(12).max(256),role:z.enum(['Super Administrator','HR Manager','HR Staff','Accounting Manager','Payroll Officer','Accounting Staff','Department Supervisor','Employee']),employeeId:z.number().int().positive().nullable().optional()}),input => addUser(input))
  handle('users:update',z.object({id:z.number().int().positive(),role:z.enum(['Super Administrator','HR Manager','HR Staff','Accounting Manager','Payroll Officer','Accounting Staff','Department Supervisor','Employee']),employeeId:z.number().int().positive().nullable(),active:z.boolean(),password:z.string().min(12).max(256).optional()}),input => updateUserAccess(input))

  handle('payroll:list',noInput,() => payrollList())
  handle('payroll:lines',z.number().int().positive(),id => payrollLines(id))
  handle('payroll:adjustments',z.object({periodId:z.number().int().positive(),employeeId:z.number().int().positive()}),input => payrollAdjustments(input.periodId,input.employeeId))
  handle('payroll:myPayslips',noInput,() => myPayslips())
  handle('payroll:myAdjustments',z.number().int().positive(),id => myPayslipAdjustments(id))
  handle('payroll:salaryRoster',noInput,() => salaryRoster())
  handle('payroll:setSalary',z.object({employeeId:z.number().int().positive(),monthlySalary:z.number().nonnegative(),effectiveFrom:date}),input => setSalary(input))
  handle('payroll:thirteenthMonth',z.number().int().min(2000).max(2100),year => thirteenthMonthReport(year))
  handle('payroll:create',z.object({label:str(100).min(2),startDate:date,endDate:date,payDate:date,frequency:periodFrequency}),input => createPayroll(input))
  handle('payroll:calculate',z.number().int().positive(),id => calculatePayroll(id))
  handle('payroll:approve',z.number().int().positive(),id => approvePayroll(id))
  handle('payroll:finalize',z.number().int().positive(),id => finalizePayroll(id))
  handle('payroll:disburse',z.object({periodId:z.number().int().positive(),date,method:str(80).min(2),reference:str(100).optional()}),input => disbursePayroll(input))
  handle('payroll:adjustment',z.object({periodId:z.number().int().positive(),employeeId:z.number().int().positive(),label:str(100).min(1),kind:z.enum(['earning','deduction','employer_contribution']),amount:z.number().positive()}),input => addPayrollAdjustment(input))
  handle('payroll:rules',noInput,() => statutoryRulesList())
  handle('payroll:saveRule',z.object({id:z.number().int().positive().optional(),code:z.enum(['SSS','PhilHealth','Pag-IBIG','BIR']),label:str(100).min(2),effectiveFrom:date,effectiveTo:date.nullable(),periodType:periodFrequency,sourceReference:str(500).min(5),entries:ruleEntries}),input => saveStatutoryRule(input))

  handle('accounting:accounts',noInput,() => accountsList())
  handle('accounting:saveAccount',z.object({id:z.number().int().positive().optional(),code:str(16).min(3),name:str(120).min(2),type:z.enum(['Asset','Liability','Equity','Revenue','Expense'])}),input => saveAccount(input))
  handle('accounting:journals',noInput,() => journalList())
  handle('accounting:saveJournal',z.object({entryDate:date,description:str(200).min(3),lines:z.array(z.object({accountId:z.number().int().positive(),debit:z.number().nonnegative(),credit:z.number().nonnegative()})).min(2).max(100)}),input => saveJournal(input))
  handle('accounting:trialBalance',noInput,() => trialBalance())
  handle('audit:list',noInput,() => auditList())
  handle('organization:get',noInput,() => organizationInfo())
  handle('organization:save',z.object({name:str(200).min(2),address:str(500),phone:str(80),email:str(160),taxId:str(100)}),input => saveOrganizationInfo(input))

  const reportSchema=z.object({name:str(100).min(1),scope:z.enum(['hr','accounting','self']),headers:z.array(str(100)).min(1).max(100),rows:z.array(z.array(z.union([str(10000),z.number(),z.null()])).max(100)).max(200000)})
  handle('reports:csv',reportSchema,input => saveCsv(input))
  handle('reports:excel',reportSchema,input => saveExcel(input))
  handle('reports:pdf',reportSchema.extend({rows:z.array(z.array(z.union([str(10000),z.number(),z.null()])).max(100)).max(20000)}),input => savePdf(input))
  handle('reports:print',reportSchema.extend({rows:z.array(z.array(z.union([str(10000),z.number(),z.null()])).max(100)).max(20000)}),input => printReport(input))
  handle('backup:create',z.string().min(12).max(256),password => createEncryptedBackupWithPassword(password))
  handle('backup:restore',z.string().min(12).max(256),password => restoreEncryptedBackup(password))
  handle('backup:history',noInput,() => backupHistory())
}

function csvValue(value:unknown) {
  const raw = value == null ? '' : String(value)
  const safe = typeof value === 'string' && /^[=+@\-]/.test(raw) ? `'${raw}` : raw
  return `"${safe.replaceAll('"','""')}"`
}

function htmlEscape(value:unknown) {
  return String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}

async function withReportWindow<T>(input:{name:string;scope:'hr'|'accounting'|'self';headers:string[];rows:Array<Array<string|number|null>>}, action:(window:BrowserWindow)=>Promise<T>):Promise<T> {
  const path = join(app.getPath('temp'),`ledgerline-report-${Date.now()}.html`)
  const body = input.rows.map(row => `<tr>${input.headers.map((_,index) => `<td>${htmlEscape(row[index])}</td>`).join('')}</tr>`).join('')
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><style>
    @page{size:A4 landscape;margin:14mm}body{font:10px Arial,sans-serif;color:#1d2b3a}h1{font-size:18px;margin:0 0 5px}p{color:#65758a;margin:0 0 18px}table{border-collapse:collapse;width:100%}th{background:#173657;color:white;text-align:left}th,td{border:1px solid #d7e0ea;padding:6px 7px}tr:nth-child(even){background:#f4f7fb}</style></head><body><h1>${htmlEscape(input.name)}</h1><p>Ledgerline HR &amp; Accounting · Generated locally · ${new Date().toLocaleString()}</p><table><thead><tr>${input.headers.map(header=>`<th>${htmlEscape(header)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></body></html>`
  writeFileSync(path,html,'utf8')
  const window = new BrowserWindow({show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}})
  try { await window.loadFile(path); return await action(window) }
  finally { window.destroy(); rmSync(path,{force:true}) }
}

async function savePdf(input:{name:string;scope:'hr'|'accounting'|'self';headers:string[];rows:Array<Array<string|number|null>>}) {
  requirePermission(input.scope==='accounting'?'reports.accounting':input.scope==='self'?'self.read':'reports.hr')
  const result = await dialog.showSaveDialog({defaultPath:join(app.getPath('documents'),`${allowedName(input.name)}.pdf`),filters:[{name:'PDF document',extensions:['pdf']}]})
  if (result.canceled || !result.filePath) return null
  return withReportWindow(input,async window => {
    const buffer = await window.webContents.printToPDF({printBackground:true,landscape:true,preferCSSPageSize:true})
    writeFileSync(result.filePath,buffer)
    return result.filePath
  })
}

async function printReport(input:{name:string;scope:'hr'|'accounting'|'self';headers:string[];rows:Array<Array<string|number|null>>}) {
  requirePermission(input.scope==='accounting'?'reports.accounting':input.scope==='self'?'self.read':'reports.hr')
  return withReportWindow(input,window => new Promise<boolean>(resolve => {
    window.webContents.print({silent:false,printBackground:true},success => resolve(success))
  }))
}

async function saveCsv(input:{name:string;scope:'hr'|'accounting'|'self';headers:string[];rows:Array<Array<string|number|null>>}) {
  requirePermission(input.scope==='accounting'?'reports.accounting':input.scope==='self'?'self.read':'reports.hr')
  const result = await dialog.showSaveDialog({defaultPath:join(app.getPath('documents'),`${allowedName(input.name)}.csv`),filters:[{name:'CSV file',extensions:['csv']}]})
  if (result.canceled || !result.filePath) return null
  const text = [input.headers,...input.rows].map(row => row.map(csvValue).join(',')).join('\r\n')
  writeFileSync(result.filePath,'\ufeff'+text,'utf8')
  return result.filePath
}

async function saveExcel(input:{name:string;scope:'hr'|'accounting'|'self';headers:string[];rows:Array<Array<string|number|null>>}) {
  requirePermission(input.scope==='accounting'?'reports.accounting':input.scope==='self'?'self.read':'reports.hr')
  const result = await dialog.showSaveDialog({defaultPath:join(app.getPath('documents'),`${allowedName(input.name)}.xlsx`),filters:[{name:'Excel workbook',extensions:['xlsx']}]})
  if (result.canceled || !result.filePath) return null
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Ledgerline HR & Accounting'
  workbook.created = new Date()
  const sheet = workbook.addWorksheet(allowedName(input.name).slice(0,31))
  sheet.addRow(input.headers)
  for (const row of input.rows) sheet.addRow(row)
  sheet.getRow(1).font = {bold:true,color:{argb:'FFFFFFFF'}}
  sheet.getRow(1).fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF173657'}}
  sheet.views = [{state:'frozen',ySplit:1}]
  sheet.autoFilter = {from:{row:1,column:1},to:{row:Math.max(1,input.rows.length+1),column:input.headers.length}}
  sheet.columns.forEach(column => { column.width = 19 })
  await workbook.xlsx.writeFile(result.filePath)
  return result.filePath
}
