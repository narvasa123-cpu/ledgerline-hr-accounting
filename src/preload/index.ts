import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopApi } from '../shared/contracts'

const api: DesktopApi = {
  auth:{status:() => ipcRenderer.invoke('auth:status'),setup:input => ipcRenderer.invoke('auth:setup',input),login:input => ipcRenderer.invoke('auth:login',input),logout:() => ipcRenderer.invoke('auth:logout')},
  dashboard:() => ipcRenderer.invoke('dashboard'),
  employees:{list:query => ipcRenderer.invoke('employees:list',query),save:input => ipcRenderer.invoke('employees:save',input),archive:id => ipcRenderer.invoke('employees:archive',id),departments:() => ipcRenderer.invoke('employees:departments'),saveDepartment:input => ipcRenderer.invoke('employees:saveDepartment',input),positions:() => ipcRenderer.invoke('employees:positions'),savePosition:input => ipcRenderer.invoke('employees:savePosition',input),documents:id => ipcRenderer.invoke('employees:documents',id),addDocument:(employeeId,category) => ipcRenderer.invoke('employees:addDocument',{employeeId,category}),exportDocument:id => ipcRenderer.invoke('employees:exportDocument',id)},
  attendance:{list:(from,to) => ipcRenderer.invoke('attendance:list',{from,to}),save:input => ipcRenderer.invoke('attendance:save',input)},
  leave:{list:() => ipcRenderer.invoke('leave:list'),save:input => ipcRenderer.invoke('leave:save',input),decide:input => ipcRenderer.invoke('leave:decide',input)},
  users:{list:() => ipcRenderer.invoke('users:list'),create:input => ipcRenderer.invoke('users:create',input),update:input => ipcRenderer.invoke('users:update',input)},
  payroll:{list:() => ipcRenderer.invoke('payroll:list'),lines:id => ipcRenderer.invoke('payroll:lines',id),adjustments:(periodId,employeeId) => ipcRenderer.invoke('payroll:adjustments',{periodId,employeeId}),myPayslips:() => ipcRenderer.invoke('payroll:myPayslips'),myAdjustments:id => ipcRenderer.invoke('payroll:myAdjustments',id),salaryRoster:() => ipcRenderer.invoke('payroll:salaryRoster'),setSalary:input => ipcRenderer.invoke('payroll:setSalary',input),thirteenthMonth:year => ipcRenderer.invoke('payroll:thirteenthMonth',year),create:input => ipcRenderer.invoke('payroll:create',input),calculate:id => ipcRenderer.invoke('payroll:calculate',id),approve:id => ipcRenderer.invoke('payroll:approve',id),finalize:id => ipcRenderer.invoke('payroll:finalize',id),disburse:input => ipcRenderer.invoke('payroll:disburse',input),adjustment:input => ipcRenderer.invoke('payroll:adjustment',input),rules:() => ipcRenderer.invoke('payroll:rules'),saveRule:input => ipcRenderer.invoke('payroll:saveRule',input)},
  accounting:{accounts:() => ipcRenderer.invoke('accounting:accounts'),saveAccount:input => ipcRenderer.invoke('accounting:saveAccount',input),journals:() => ipcRenderer.invoke('accounting:journals'),createJournal:input => ipcRenderer.invoke('accounting:saveJournal',input),trialBalance:() => ipcRenderer.invoke('accounting:trialBalance')},
  organization:{get:() => ipcRenderer.invoke('organization:get'),save:input => ipcRenderer.invoke('organization:save',input)},
  reports:{csv:input => ipcRenderer.invoke('reports:csv',input),excel:input => ipcRenderer.invoke('reports:excel',input),pdf:input => ipcRenderer.invoke('reports:pdf',input),print:input => ipcRenderer.invoke('reports:print',input)},
  backups:{create:password => ipcRenderer.invoke('backup:create',password),restore:password => ipcRenderer.invoke('backup:restore',password),history:() => ipcRenderer.invoke('backup:history')},
  audit:() => ipcRenderer.invoke('audit:list')
}

contextBridge.exposeInMainWorld('ledgerline',api)
