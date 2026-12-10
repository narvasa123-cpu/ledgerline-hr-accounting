import { app, dialog } from 'electron'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { EmployeeDocument } from '../shared/contracts'
import { getDatabase } from './database'
import { can, demand } from './permissions'
import { currentUser } from './security'
import { writeAudit } from './services'

const root=()=>join(app.getPath('userData'),'employee-documents')
const safeName=(name:string)=>name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/\.+$/,'').slice(0,150)||'document'

function authorizeEmployee(employeeId:number){
  const user=currentUser();if(!user)throw new Error('Please sign in to continue.');demand(user,can(user,'hr.read')?'hr.read':'self.read')
  if(user.role==='Employee'&&user.employeeId!==employeeId)throw new Error('You can only access documents attached to your own employee profile.')
  if(user.role==='Department Supervisor'){
    if(!user.employeeId)throw new Error('This supervisor account is not linked to a department.')
    const allowed=getDatabase().prepare('SELECT 1 FROM employees a JOIN employees b ON b.id=? WHERE a.id=? AND a.department_id=b.department_id').get(user.employeeId,employeeId)
    if(!allowed)throw new Error('You can only access documents for your department.')
  }
}

export function listEmployeeDocuments(employeeId:number):EmployeeDocument[]{
  authorizeEmployee(employeeId)
  return getDatabase().prepare(`SELECT id,employee_id AS employeeId,filename,category,uploaded_at AS uploadedAt FROM employee_documents WHERE employee_id=? ORDER BY uploaded_at DESC`).all(employeeId) as EmployeeDocument[]
}

export async function addEmployeeDocument(employeeId:number,category:string){
  const user=currentUser();demand(user,'hr.write')
  const employee=getDatabase().prepare('SELECT employee_no FROM employees WHERE id=? AND archived_at IS NULL').get(employeeId) as {employee_no:string}|undefined
  if(!employee)throw new Error('Active employee profile not found.')
  if(category.trim().length<2||category.length>60)throw new Error('Enter a document category.')
  const chosen=await dialog.showOpenDialog({title:'Select employee document',properties:['openFile'],filters:[{name:'Supported documents',extensions:['pdf','png','jpg','jpeg','docx','xlsx']} ]})
  const source=chosen.filePaths[0]
  if(chosen.canceled||!source)return
  if(statSync(source).size>25*1024*1024)throw new Error('Employee documents must be 25 MB or smaller.')
  const filename=safeName(source.split(/[\\/]/).pop()??'document')
  const storedName=`${randomUUID()}${extname(filename).toLowerCase()}`
  const folder=join(root(),String(employeeId))
  mkdirSync(folder,{recursive:true})
  copyFileSync(source,join(folder,storedName))
  const result=getDatabase().prepare('INSERT INTO employee_documents(employee_id,filename,stored_name,category,uploaded_by) VALUES(?,?,?,?,?)')
    .run(employeeId,filename,storedName,category.trim(),user.id)
  writeAudit(user.id,'employee_document_added','Employee document',Number(result.lastInsertRowid),`${employee.employee_no}; ${category.trim()}`)
}

export async function exportEmployeeDocument(documentId:number){
  const user=currentUser();if(!user)throw new Error('Please sign in to continue.');demand(user,can(user,'hr.read')?'hr.read':'self.read')
  const row=getDatabase().prepare('SELECT id,employee_id AS employeeId,filename,stored_name AS storedName FROM employee_documents WHERE id=?').get(documentId) as {id:number;employeeId:number;filename:string;storedName:string}|undefined
  if(!row)throw new Error('Employee document not found.')
  authorizeEmployee(row.employeeId)
  const rootPath=resolve(root())
  const file=resolve(rootPath,String(row.employeeId),row.storedName)
  const relativePath=relative(rootPath,file)
  if(relativePath.startsWith('..')||!existsSync(file))throw new Error('Stored employee document is unavailable.')
  const target=await dialog.showSaveDialog({title:'Save employee document copy',defaultPath:join(app.getPath('documents'),safeName(row.filename)),filters:[{name:'Original file type',extensions:[extname(row.filename).slice(1)]}]})
  if(target.canceled||!target.filePath)return null
  copyFileSync(file,target.filePath)
  writeAudit(user.id,'employee_document_exported','Employee document',documentId,row.filename)
  return target.filePath
}
