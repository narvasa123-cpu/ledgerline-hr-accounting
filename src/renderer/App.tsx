import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Activity, BadgeDollarSign, BookOpen, Building2, CalendarClock, CalendarDays, ChevronDown, CircleHelp,
  ClipboardList, Database, FileBarChart2, FileSpreadsheet, FileText, Landmark, LayoutDashboard, LogOut,
  Menu, ScrollText, Search, Settings2, Shield, Users, Wallet, X
} from 'lucide-react'
import type { DashboardData, Role, User } from '../shared/contracts'
import { Button } from './components'
import Workspace from './pages'

type PageKey='dashboard'|'my-pay'|'employees'|'attendance'|'leave'|'payroll'|'statutory'|'accounts'|'journals'|'trial-balance'|'users'|'audit'|'backups'|'reports'|'organization'
const groups:Array<{name:string;items:Array<{key:PageKey;label:string;icon:any;roles:Role[]}>}>=[
  {name:'Workspace',items:[{key:'dashboard',label:'Overview',icon:LayoutDashboard,roles:['Super Administrator','HR Manager','HR Staff','Accounting Manager','Payroll Officer','Accounting Staff','Department Supervisor','Employee']},{key:'my-pay',label:'My payslips',icon:Wallet,roles:['Employee']}]},
  {name:'Human resources',items:[
    {key:'employees',label:'Employees',icon:Users,roles:['Super Administrator','HR Manager','HR Staff']},
    {key:'attendance',label:'Attendance',icon:CalendarClock,roles:['Super Administrator','HR Manager','HR Staff','Department Supervisor','Employee']},
    {key:'leave',label:'Leave requests',icon:CalendarDays,roles:['Super Administrator','HR Manager','HR Staff','Department Supervisor','Employee']}
  ]},
  {name:'Accounting office',items:[
    {key:'payroll',label:'Payroll',icon:Wallet,roles:['Super Administrator','Accounting Manager','Payroll Officer','Accounting Staff']},
    {key:'statutory',label:'Statutory tables',icon:BadgeDollarSign,roles:['Super Administrator','Accounting Manager','Payroll Officer','Accounting Staff']},
    {key:'accounts',label:'Chart of accounts',icon:Landmark,roles:['Super Administrator','Accounting Manager','Accounting Staff']},
    {key:'journals',label:'Journal entries',icon:BookOpen,roles:['Super Administrator','Accounting Manager','Accounting Staff']},
    {key:'trial-balance',label:'Trial balance',icon:ClipboardList,roles:['Super Administrator','Accounting Manager','Accounting Staff']}
  ]},
  {name:'Administration',items:[
    {key:'reports',label:'Reports & exports',icon:FileBarChart2,roles:['Super Administrator','HR Manager','HR Staff','Accounting Manager','Payroll Officer','Accounting Staff']},
    {key:'organization',label:'Organization profile',icon:Building2,roles:['Super Administrator']},
    {key:'users',label:'Users & access',icon:Shield,roles:['Super Administrator','Accounting Manager']},
    {key:'audit',label:'Audit log',icon:ScrollText,roles:['Super Administrator']},
    {key:'backups',label:'Backup & restore',icon:Database,roles:['Super Administrator','Accounting Manager']}
  ]}
]

const titleFor=(page:PageKey)=>groups.flatMap(group=>group.items).find(item=>item.key===page)?.label??'Overview'

export default function App() {
  const [needsSetup,setNeedsSetup]=useState(false)
  const [user,setUser]=useState<User|null>(null)
  const [page,setPage]=useState<PageKey>('dashboard')
  const [loading,setLoading]=useState(true)
  const [mobileNav,setMobileNav]=useState(false)
  const [toast,setToast]=useState<{message:string;kind:'success'|'error'}|null>(null)
  const [dashboard,setDashboard]=useState<DashboardData>({})

  const notify=(message:string,kind:'success'|'error'='success')=>{
    setToast({message,kind});window.setTimeout(()=>setToast(null),4200)
  }
  const refreshAuth=async()=>{
    try { const status=await window.ledgerline.auth.status();setNeedsSetup(status.needsSetup);setUser(status.user); }
    catch(error){notify(error instanceof Error?error.message:'Unable to open local database.','error')}
    finally{setLoading(false)}
  }
  useEffect(()=>{void refreshAuth()},[])
  useEffect(()=>{if(user&&page==='dashboard')window.ledgerline.dashboard().then(setDashboard).catch(error=>notify(error.message,'error'))},[user,page])

  const visibleGroups=useMemo(()=>groups.map(group=>({...group,items:group.items.filter(item=>item.roles.includes(user?.role??'Employee'))})).filter(group=>group.items.length),[user])
  const handleLogout=async()=>{await window.ledgerline.auth.logout();setUser(null);setPage('dashboard')}

  if(loading)return <div className="boot-screen"><div className="brand-symbol">L</div><div className="boot-line"/><span>Opening local workspace…</span></div>
  if(!user)return <AuthScreen needsSetup={needsSetup} onSuccess={account=>{setUser(account);setNeedsSetup(false);setPage('dashboard')}} notify={notify}/>

  return <div className="app-shell">
    {mobileNav&&<button className="mobile-scrim" aria-label="Close navigation" onClick={()=>setMobileNav(false)} />}
    <aside className={`sidebar ${mobileNav?'sidebar-open':''}`}>
      <div className="brand-lockup"><div className="brand-symbol">L</div><div><strong>ledgerline</strong><span>HR &amp; Accounting</span></div><button className="icon-button close-nav" onClick={()=>setMobileNav(false)} aria-label="Close menu"><X size={18}/></button></div>
      <div className="workspace-switch"><div className="workspace-avatar"><Building2 size={17}/></div><div className="workspace-copy"><strong>Organization</strong><span>Local workspace</span></div><ChevronDown size={15} className="workspace-chevron"/></div>
      <nav className="side-nav" aria-label="Main navigation">
        {visibleGroups.map(group=><div className="nav-group" key={group.name}><div className="nav-label">{group.name}</div>{group.items.map(item=>{
          const Icon=item.icon
          return <button key={item.key} className={`nav-item ${page===item.key?'nav-active':''}`} onClick={()=>{setPage(item.key);setMobileNav(false)}}><Icon size={17} strokeWidth={1.8}/><span>{item.label}</span>{page===item.key&&<span className="nav-indicator"/>}</button>
        })}</div>)}
      </nav>
      <div className="sidebar-bottom"><div className="privacy-note"><div className="privacy-icon"><Shield size={16}/></div><div><strong>Stored on this device</strong><span>No cloud connection</span></div></div><div className="user-card"><div className="user-avatar">{user.displayName.split(' ').map(part=>part[0]).slice(0,2).join('').toUpperCase()}</div><div className="user-copy"><strong>{user.displayName}</strong><span>{user.role}</span></div><button className="icon-button logout-button" title="Sign out" onClick={handleLogout}><LogOut size={16}/></button></div></div>
    </aside>
    <main className="main-column">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={()=>setMobileNav(true)} aria-label="Open menu"><Menu size={20}/></button><div className="breadcrumb">Ledgerline <span>/</span> <strong>{titleFor(page)}</strong></div></div><div className="topbar-right"><div className="offline-indicator"><span className="offline-dot"/>Offline mode</div><div className="topbar-date">{new Intl.DateTimeFormat('en-PH',{weekday:'short',month:'short',day:'numeric',year:'numeric'}).format(new Date())}</div><button className="icon-button help-button" title="Help and user guide" onClick={()=>notify('User guide: see docs/USER-GUIDE.md in the application folder.')}><CircleHelp size={18}/></button></div></header>
      <div className="page-scroll"><Workspace page={page} user={user} dashboard={dashboard} notify={notify} onSignedOut={()=>setUser(null)}/></div>
    </main>
    {toast&&<div className={`toast toast-${toast.kind}`} role="status"><span className="toast-dot"/>{toast.message}</div>}
  </div>
}

function AuthScreen({needsSetup,onSuccess,notify}:{needsSetup:boolean;onSuccess:(user:User)=>void;notify:(message:string,kind?:'success'|'error')=>void}) {
  const [username,setUsername]=useState('')
  const [displayName,setDisplayName]=useState('')
  const [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const submit=async(event:FormEvent)=>{
    event.preventDefault();setBusy(true)
    try {
      const account=needsSetup?await window.ledgerline.auth.setup({username,displayName,password}):await window.ledgerline.auth.login({username,password})
      onSuccess(account)
    } catch(error){notify(error instanceof Error?error.message:'Sign-in failed.','error')}
    finally{setBusy(false)}
  }
  return <div className="auth-page"><div className="auth-backdrop"><div className="auth-grid"/><div className="auth-orbit orbit-one"/><div className="auth-orbit orbit-two"/><div className="auth-wordmark">LEDGERLINE <span>LOCAL SYSTEMS</span></div><div className="auth-side-caption">PEOPLE · PAYROLL · FINANCE</div></div>
    <div className="auth-panel"><div className="auth-form-wrap"><div className="brand-lockup auth-brand"><div className="brand-symbol">L</div><div><strong>ledgerline</strong><span>HR &amp; Accounting</span></div></div>
      <div className="auth-kicker">{needsSetup?'INITIAL SETUP':'LOCAL ACCOUNT'}</div><h1>{needsSetup?'Create your administrator':'Welcome back'}</h1><p className="auth-lead">{needsSetup?'Set up the first local administrator to secure this workspace. No default password is included.':'Sign in with your account stored on this computer.'}</p>
      <form className="auth-form" onSubmit={submit}>
        <label className="field"><span className="field-label">Username</span><input autoComplete="username" autoFocus value={username} onChange={event=>setUsername(event.target.value)} placeholder="e.g. admin" required minLength={needsSetup?3:1}/></label>
        {needsSetup&&<label className="field"><span className="field-label">Display name</span><input autoComplete="name" value={displayName} onChange={event=>setDisplayName(event.target.value)} placeholder="Your name" required minLength={2}/></label>}
        <label className="field"><span className="field-label">Password</span><input type="password" autoComplete={needsSetup?'new-password':'current-password'} value={password} onChange={event=>setPassword(event.target.value)} placeholder={needsSetup?'At least 12 characters':'Enter your password'} required minLength={needsSetup?12:1}/>{needsSetup&&<span className="field-hint">Use 12 characters or more. The password is stored as a one-way salted hash.</span>}</label>
        <Button type="submit" disabled={busy} className="auth-submit">{busy?'Please wait…':needsSetup?'Create secure workspace':'Sign in'}<span>→</span></Button>
      </form>
      <div className="auth-security"><Shield size={16}/><span>Local sign-in · No internet connection required</span></div>
    </div><div className="auth-footer">LEDGERLINE DESKTOP <span>VERSION 0.1.0</span></div></div>
  </div>
}
