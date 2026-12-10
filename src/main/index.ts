import { app, BrowserWindow, session } from 'electron'
import { join } from 'node:path'
import { initializeDatabase } from './database'
import { registerIpcHandlers } from './ipc'
import { automaticBackupOnStartup, scheduleAutomaticBackups } from './backups'

app.setName('Ledgerline HR & Accounting')
app.setPath('userData',join(app.getPath('appData'),'ledgerline-desktop'))
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-features','AutofillServerCommunication,OptimizationHints')
const singleInstance=app.requestSingleInstanceLock()
if(!singleInstance)app.quit()
else app.on('second-instance',()=>{
  const window=BrowserWindow.getAllWindows()[0]
  if(window){if(window.isMinimized())window.restore();window.show();window.focus()}
})

function createWindow() {
  const window = new BrowserWindow({
    width:1440,height:960,minWidth:1100,minHeight:720,show:false,
    backgroundColor:'#f3f6fa',title:'Ledgerline HR & Accounting',
    webPreferences:{
      preload:join(__dirname,'../preload/index.js'),
      contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true
    }
  })
  window.once('ready-to-show',() => window.show())
  window.webContents.setWindowOpenHandler(() => ({action:'deny'}))
  window.webContents.on('will-navigate',(event,url) => {
    const local = url.startsWith('file://') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)
    if (!local) event.preventDefault()
  })
  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void window.loadFile(join(__dirname,'../renderer/index.html'))
  return window
}

if(singleInstance)app.whenReady().then(() => {
  initializeDatabase()
  registerIpcHandlers()
  const ses = session.defaultSession
  ses.webRequest.onBeforeRequest((details,callback) => {
    const local = details.url.startsWith('file://') || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(details.url)
    callback({cancel:!local})
  })
  createWindow()
  void automaticBackupOnStartup()
  scheduleAutomaticBackups()
  app.on('activate',() => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed',() => { if (process.platform !== 'darwin') app.quit() })
