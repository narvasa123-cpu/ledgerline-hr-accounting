import { app, dialog, safeStorage } from 'electron'
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { deserialize, serialize } from 'node:v8'
import Database from 'better-sqlite3'
import { getDatabase, initializeDatabase } from './database'
import { logout, requirePermission } from './security'
import { writeAudit } from './services'

const userData = () => app.getPath('userData')
const backupFolder = () => join(userData(),'backups')
const targetDb = () => join(userData(),'ledgerline.sqlite')
const magicV1 = 'LEDGERLINE-BACKUP-1\n'
const magicV2 = 'LEDGERLINE-BACKUP-2\n'
const documentsFolder = () => join(userData(),'employee-documents')
const localDate = () => {const date=new Date();return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}

function encrypt(data: Buffer, password: string) {
  if (password.length < 12 || password.length > 256) throw new Error('Backup password must be between 12 and 256 characters.')
  const salt = randomBytes(16), iv = randomBytes(12)
  const key = scryptSync(password,salt,32)
  const cipher = createCipheriv('aes-256-gcm',key,iv)
  const ciphertext = Buffer.concat([cipher.update(data),cipher.final()])
  return Buffer.from(magicV2 + JSON.stringify({salt:salt.toString('hex'),iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex')}) + '\n' + ciphertext.toString('base64'))
}

function collectDocumentFiles(folder=documentsFolder(), base=documentsFolder()):Array<{path:string;data:Buffer}>{
  if(!existsSync(folder))return []
  const files:Array<{path:string;data:Buffer}> = []
  for(const entry of readdirSync(folder,{withFileTypes:true})){
    const full=join(folder,entry.name)
    if(entry.isSymbolicLink())continue
    if(entry.isDirectory())files.push(...collectDocumentFiles(full,base))
    else if(entry.isFile())files.push({path:relative(base,full),data:readFileSync(full)})
  }
  return files
}

function packageSnapshot(databasePath:string){
  return serialize({version:2,database:readFileSync(databasePath),documents:collectDocumentFiles()})
}

function unpackSnapshot(data:Buffer){
  try{
    const value=deserialize(data) as {version:number;database:Uint8Array;documents:Array<{path:string;data:Uint8Array}>}
    if(value.version!==2||!value.database||!Array.isArray(value.documents))throw new Error('Unsupported backup payload.')
    return {database:Buffer.from(value.database),documents:value.documents.map(file=>({path:file.path,data:Buffer.from(file.data)}))}
  }catch{throw new Error('Backup payload is invalid or damaged.')}
}

function decrypt(file: Buffer, password: string) {
  const content = file.toString('utf8')
  const version=content.startsWith(magicV2)?2:content.startsWith(magicV1)?1:0
  if (!version) throw new Error('This file is not a Ledgerline encrypted backup.')
  const magic=version===2?magicV2:magicV1
  const lines = content.slice(magic.length).split('\n')
  let header: {salt:string;iv:string;tag:string}
  try { header = JSON.parse(lines[0]) } catch { throw new Error('Backup file header is invalid.') }
  try {
    const key = scryptSync(password,Buffer.from(header.salt,'hex'),32)
    const decipher = createDecipheriv('aes-256-gcm',key,Buffer.from(header.iv,'hex'))
    decipher.setAuthTag(Buffer.from(header.tag,'hex'))
    const plaintext=Buffer.concat([decipher.update(Buffer.from(lines.slice(1).join('\n'),'base64')),decipher.final()])
    return version===2?unpackSnapshot(plaintext):{database:plaintext,documents:undefined}
  } catch { throw new Error('Backup password is incorrect or the file has been damaged.') }
}

async function snapshotTo(path: string) {
  mkdirSync(dirname(path),{recursive:true})
  await getDatabase().backup(path)
}

function stageDocuments(files:Array<{path:string;data:Buffer}>|undefined){
  if(!files)return null
  const staging=join(userData(),`employee-documents.restore-${randomBytes(8).toString('hex')}`)
  mkdirSync(staging,{recursive:true})
  try{
    for(const file of files){
      if(typeof file.path!=='string'||!file.path)throw new Error('Backup contains an invalid document path.')
      const target=resolve(staging,file.path),within=relative(staging,target)
      if(!within||within==='..'||within.startsWith(`..${sep}`)||isAbsolute(within))throw new Error('Backup contains an unsafe document path.')
      mkdirSync(dirname(target),{recursive:true})
      writeFileSync(target,file.data,{flag:'wx'})
    }
    return staging
  }catch(error){rmSync(staging,{recursive:true,force:true});throw error}
}

function replaceDocuments(staging:string){
  const target=documentsFolder(),previous=`${target}.pre-restore-${randomBytes(8).toString('hex')}`
  const hadPrevious=existsSync(target)
  if(hadPrevious)renameSync(target,previous)
  try{renameSync(staging,target)}catch(error){if(hadPrevious&&existsSync(previous))renameSync(previous,target);throw error}
  return hadPrevious?previous:null
}

function rollbackDocuments(previous:string|null){
  rmSync(documentsFolder(),{recursive:true,force:true})
  if(previous&&existsSync(previous))renameSync(previous,documentsFolder())
}

function autoKey() {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows local encryption is unavailable; automatic encrypted backup was skipped.')
  const keyFile = join(userData(),'backup-key.dpapi')
  if (existsSync(keyFile)) return safeStorage.decryptString(readFileSync(keyFile))
  const key = randomBytes(32).toString('base64')
  writeFileSync(keyFile,safeStorage.encryptString(key),{mode:0o600})
  return key
}

async function writeAutomaticBackup(date = localDate()) {
  const userCount=Number((getDatabase().prepare('SELECT COUNT(*) AS n FROM users').get() as {n:number}).n)
  if(!userCount)return null
  mkdirSync(backupFolder(),{recursive:true})
  const destination = join(backupFolder(),`automatic-${date}.hrbackup`)
  const tempDb = join(app.getPath('temp'),`ledgerline-auto-${randomBytes(6).toString('hex')}.sqlite`)
  const tempBackup=`${destination}.tmp`
  try {
    await snapshotTo(tempDb)
    writeFileSync(tempBackup,encrypt(packageSnapshot(tempDb),autoKey()),{mode:0o600})
    renameSync(tempBackup,destination)
    const files = readdirSync(backupFolder()).filter(file => file.startsWith('automatic-') && file.endsWith('.hrbackup')).sort().reverse()
    for (const old of files.slice(30)) rmSync(join(backupFolder(),old),{force:true})
    return destination
  } finally { rmSync(tempDb,{force:true});rmSync(tempBackup,{force:true}) }
}

export async function createEncryptedBackupWithPassword(password: string) {
  const user = requirePermission('backup.manage')
  const result = await dialog.showSaveDialog({
    title:'Save encrypted Ledgerline backup',
    defaultPath:join(app.getPath('documents'),`Ledgerline-backup-${localDate()}.hrbackup`),
    filters:[{name:'Encrypted Ledgerline backup',extensions:['hrbackup']}]
  })
  if (result.canceled || !result.filePath) return null
  const tempDb = join(app.getPath('temp'),`ledgerline-manual-${randomBytes(6).toString('hex')}.sqlite`)
  try {
    await snapshotTo(tempDb)
    writeFileSync(result.filePath,encrypt(packageSnapshot(tempDb),password),{mode:0o600})
    writeAudit(user.id,'backup_created','Database and documents backup',null,result.filePath)
    return result.filePath
  } finally { rmSync(tempDb,{force:true}) }
}

export async function restoreEncryptedBackup(password: string) {
  const user = requirePermission('backup.manage')
  const selected = await dialog.showOpenDialog({
    title:'Choose encrypted Ledgerline backup',properties:['openFile'],
    filters:[{name:'Encrypted Ledgerline backup',extensions:['hrbackup']}]
  })
  if (selected.canceled || !selected.filePaths[0]) return null
  const restoreTemp = join(app.getPath('temp'),`ledgerline-restore-${randomBytes(6).toString('hex')}.sqlite`)
  const safetyTemp = join(app.getPath('temp'),`ledgerline-safety-${randomBytes(6).toString('hex')}.sqlite`)
  let stagedDocuments:string|null=null
  let previousDocuments:string|null=null
  let documentsReplaced=false
  let databaseReplaced=false
  try {
    const payload=decrypt(readFileSync(selected.filePaths[0]),password)
    writeFileSync(restoreTemp,payload.database)
    const candidate = new Database(restoreTemp,{readonly:true,fileMustExist:true})
    const check = candidate.pragma('integrity_check',{simple:true})
    const fks = candidate.pragma('foreign_key_check') as unknown[]
    const schema = Number(candidate.pragma('user_version',{simple:true}))
    candidate.close()
    if (check !== 'ok' || fks.length > 0 || schema !== 1) throw new Error('Backup integrity checks failed or the file is from an unsupported application version.')
    stagedDocuments=stageDocuments(payload.documents)
    await snapshotTo(safetyTemp)
    const safetyPath = join(backupFolder(),`pre-restore-${new Date().toISOString().replaceAll(':','-')}.hrbackup`)
    mkdirSync(backupFolder(),{recursive:true})
    writeFileSync(safetyPath,encrypt(packageSnapshot(safetyTemp),autoKey()),{mode:0o600})
    writeAudit(user.id,'backup_restore_started','Database and documents backup',null,selected.filePaths[0])
    logout()
    getDatabase().close()
    rmSync(`${targetDb()}-wal`,{force:true});rmSync(`${targetDb()}-shm`,{force:true})
    copyFileSync(restoreTemp,targetDb())
    databaseReplaced=true
    if(stagedDocuments){previousDocuments=replaceDocuments(stagedDocuments);stagedDocuments=null;documentsReplaced=true}
    initializeDatabase()
    writeAudit(null,'backup_restored','Database and documents backup',null,selected.filePaths[0])
    if(previousDocuments)rmSync(previousDocuments,{recursive:true,force:true})
    return `Restored successfully. A protected pre-restore copy was saved in ${safetyPath}.`
  } catch(error){
    if(databaseReplaced){
      try{getDatabase().close()}catch{}
      rmSync(`${targetDb()}-wal`,{force:true});rmSync(`${targetDb()}-shm`,{force:true})
      copyFileSync(safetyTemp,targetDb())
      initializeDatabase()
      if(documentsReplaced)rollbackDocuments(previousDocuments)
    }
    throw error
  } finally { if(stagedDocuments)rmSync(stagedDocuments,{recursive:true,force:true});rmSync(restoreTemp,{force:true});rmSync(safetyTemp,{force:true}) }
}

export function backupHistory() {
  requirePermission('backup.manage')
  if (!existsSync(backupFolder())) return []
  return readdirSync(backupFolder()).filter(file => file.endsWith('.hrbackup')).sort().reverse().map(file => join(backupFolder(),file))
}

export async function automaticBackupOnStartup() {
  try { await writeAutomaticBackup() } catch (error) { console.error('Automatic encrypted backup skipped:',error) }
}

export function scheduleAutomaticBackups() {
  setInterval(() => { void automaticBackupOnStartup() },60*60*1000)
}
