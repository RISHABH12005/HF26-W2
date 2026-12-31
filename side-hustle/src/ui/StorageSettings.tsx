import { useState } from "react";
import {InfoTip} from "./SettingsControls";
import { Check, Database, FileJson, Folder, FolderOpen, LockKeyhole, ShieldCheck, ShieldOff, UnlockKeyhole } from "lucide-react";

type Props={
  folderName?:string;pendingName?:string;lockedName?:string;setupName?:string;missingName?:string;onCreateMissing?:()=>void;migrating?:boolean;ready:boolean;busy:boolean;opening:boolean;saveFailed:boolean;status:string;supported:boolean;error:string;encrypted:boolean;protectedFromDeletion:boolean;
  onChoose:()=>void;onRestore:()=>void;onRetry:()=>void;onToggleProtection:()=>void;onEncrypt:(password:string)=>Promise<boolean>;onUnlock:(password:string)=>Promise<boolean>;onLock:()=>void;onCancelUnlock?:()=>void;
};
function PasswordForm({unlock,busy,onSubmit,onCancel}:{unlock:boolean;busy:boolean;onSubmit:(password:string)=>Promise<boolean>;onCancel?:()=>void}){
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [show,setShow]=useState(false);
  const match=unlock||password===confirm;
  const valid=unlock?password.length>0:password.length>=12&&match;
  return <form className="storage-password-form" onSubmit={event=>{event.preventDefault();if(!valid||busy)return;const value=password;setPassword("");setConfirm("");setShow(false);void onSubmit(value);}}>
    <label>{unlock?"Password":"Choose a strong password"}<input type={show?"text":"password"} autoComplete={unlock?"current-password":"new-password"} value={password} maxLength={1024} disabled={busy} onChange={e=>setPassword(e.target.value)} placeholder={unlock?"Enter password":"At least 12 characters"}/></label>
    {!unlock&&<label>Confirm password<input type={show?"text":"password"} autoComplete="new-password" value={confirm} maxLength={1024} disabled={busy} onChange={e=>setConfirm(e.target.value)} placeholder="Repeat password"/></label>}
    {!match&&confirm&&<small className="storage-password-error" role="status">Passwords do not match.</small>}
    <button className="storage-text-button" type="button" disabled={busy} onClick={()=>setShow(v=>!v)}>{show?"Hide password":"Show password"}</button>
    {!unlock&&<small>Keep your password somewhere safe. There is no password recovery. Old plaintext copies or backups are not erased.</small>}
    <div className="term-settings-actions"><button type="submit" className="term-settings-connect primary-connect" disabled={!valid||busy}>{unlock?<UnlockKeyhole size={16}/>:<LockKeyhole size={16}/>} {unlock?"Unlock data":"Encrypt JSON"}</button>{onCancel&&<button type="button" disabled={busy} onClick={()=>{setPassword("");setConfirm("");onCancel();}}>Cancel</button>}</div>
  </form>;
}
export function StorageSettings(p:Props){
  const locked=Boolean(p.lockedName);
  const setup=Boolean(p.setupName);
  const location=p.folderName||p.setupName||p.pendingName||p.lockedName||p.missingName||"No folder selected";
  return <>
    <div className="connection-heading"><div><h2>Local storage</h2></div><span className={"provider-status"+(p.ready?" online":"")}>{p.ready?"● Local":locked?"Locked":setup?"Password required":"○ Setup required"}</span></div>
    {p.error&&<p className="term-settings-error" role="alert">{p.error}</p>}
    <div className={"storage-layout"+(locked||setup||p.missingName||p.encrypted?" has-security":"")}>
      <div className="storage-column storage-folder-column">
    <section className="storage-card storage-location-card">
      <div className="storage-card-head"><span className="storage-card-icon"><FolderOpen size={21}/></span><div><strong title={location}>{location}</strong><small>{p.opening?"Working…":p.ready?p.status:locked?"Password required":setup?"Encryption required":p.pendingName?"Permission required":"Choose a dedicated local folder"}</small></div>{p.ready&&<Check size={18} className="storage-check"/>}</div>
      <div className="term-settings-actions">
        {p.saveFailed&&<button type="button" className="term-settings-connect" disabled={p.busy} onClick={p.onRetry}>Retry save</button>}
        {p.pendingName&&<button type="button" className="term-settings-connect" disabled={p.busy} onClick={p.onRestore}>Restore folder access</button>}
        <button type="button" disabled={p.busy||p.encrypted||!p.supported} onClick={p.onChoose}><Folder size={15}/>{p.folderName?"Open another folder":"Choose storage folder"}</button>
      </div>
      {p.encrypted&&<small>Lock before changing folders. <InfoTip label="Changing folders" text="Lock the encrypted workspace first, so private chats cannot be copied into an unencrypted folder."/></small>}
    </section>
    <section className="storage-card"><div className="storage-card-head"><span className="storage-card-icon"><ShieldOff size={20}/></span><div><strong>Physical folder protection</strong><small>Windows File Explorer can still delete files.</small></div><span className="storage-badge">OS only</span></div><small>Keep a separate backup. <InfoTip label="Physical folder protection" text="Operating-system permissions control deletion outside My AI. Password encryption does not prevent an authorized OS user from deleting the JSON."/></small></section>
      </div>
      {(locked||setup||p.missingName||p.encrypted)&&<div className="storage-column storage-security-column">
    {p.missingName&&<section className="storage-card"><div className="storage-card-head"><span className="storage-card-icon"><ShieldOff size={20}/></span><div><strong>Missing data file</strong><small>{p.missingName}</small></div></div><small>Restore a backup to recover old chats, or start empty. Creating a new workspace will not restore previous chats or API keys.</small><button className="storage-lock-button" type="button" disabled={p.busy} onClick={p.onCreateMissing}>Create new empty workspace</button></section>}

    {locked&&<section className="storage-card"><div className="storage-card-head"><span className="storage-card-icon"><LockKeyhole size={20}/></span><div><strong>Unlock {p.lockedName}</strong><small>Local password only.</small></div></div><PasswordForm key={p.lockedName} unlock busy={p.busy} onSubmit={p.onUnlock} onCancel={p.onCancelUnlock}/></section>}
    {setup&&<section className="storage-card">
      <div className="storage-card-head"><span className="storage-card-icon"><LockKeyhole size={20}/></span><div><strong>{p.migrating?"Encrypt existing data":"Set a storage password"}</strong><small>{p.migrating?"Your current JSON is still readable. Set a password to encrypt it in place without losing your chats.":"A password is required before My AI creates your data file."}</small></div><span className="storage-badge">Required</span></div>
      <PasswordForm key={p.setupName} unlock={false} busy={p.busy} onSubmit={p.onEncrypt}/>
      <small>Encryption is required. <InfoTip label="Storage setup" text="My AI cannot save chats until encryption succeeds. Deletion protection starts enabled."/></small>
    </section>}
    {!locked&&!setup&&p.encrypted&&<>
      <section className="storage-card storage-encryption-row">
        <div className="storage-card-head"><span className={"storage-card-icon"+(p.encrypted?" secure":"")}><LockKeyhole size={20}/></span><div><strong>JSON encryption <InfoTip label="What encryption protects" text="The saved JSON protects chats, settings, extracted sources and API credentials. Original workspace files, attachments and old backups remain readable on disk. Locking clears the open session; unlock with your password."/></strong><small>{p.encrypted?"AES-256-GCM · encrypted at rest":"Protect saved chats, settings and usage with a password."}</small></div><span className={"storage-badge"+(p.encrypted?" secure":"")}>{p.encrypted?"On":"Off"}</span></div>
        <button type="button" className="storage-lock-button" disabled={p.busy||!p.ready} onClick={p.onLock}><LockKeyhole size={16}/> Lock now</button><small>Original files are not encrypted.</small>
      </section>
      <section className="storage-card">
        <div className="storage-card-head"><span className={"storage-card-icon"+(p.protectedFromDeletion?" secure":"")}>{p.protectedFromDeletion?<ShieldCheck size={21}/>:<ShieldOff size={21}/>}</span><div><strong>Deletion protection <InfoTip label="Deletion protection limits" text="When on, My AI blocks workspace delete, cut, move and rename; chat deletion requires confirmation. Windows File Explorer and other apps retain their usual permissions."/></strong><small>In My AI only.</small></div><button type="button" className="storage-switch" role="switch" aria-checked={p.protectedFromDeletion} aria-label="Deletion protection" disabled={p.busy||!p.ready} onClick={p.onToggleProtection}><span/></button></div>
      </section>
    </>}

      </div>}
    </div>
    <details className="provider-help storage-details"><summary><Database size={16}/> What's saved locally?</summary><div className="storage-file-row"><FileJson size={17}/><span><strong>side-hustle-data.json</strong><small>Chats, extracted sources, settings and usage</small></span></div><div className="storage-file-row"><Folder size={17}/><span><strong>workspace/</strong><small>Editable project files</small></span></div><div className="storage-file-row"><Folder size={17}/><span><strong>attachments/</strong><small>Original imported documents and images</small></span></div><p>API connections are encrypted in the JSON; companion tokens stay session-only. Cloud models receive the messages and excerpts you send.</p><p>Browser folder permission may be requested again. Keep backups separately.</p></details>
  </>;
}
