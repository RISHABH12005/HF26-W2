import { useState } from "react";
import { Check, Database, FileJson, Folder, FolderOpen, LockKeyhole, ShieldCheck, ShieldOff, UnlockKeyhole } from "lucide-react";

type Props={
  folderName?:string;pendingName?:string;lockedName?:string;setupName?:string;migrating?:boolean;ready:boolean;busy:boolean;opening:boolean;saveFailed:boolean;status:string;supported:boolean;error:string;encrypted:boolean;protectedFromDeletion:boolean;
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
  const location=p.folderName||p.setupName||p.pendingName||p.lockedName||"No folder selected";
  return <>
    <div className="connection-heading"><div><h2>Local storage</h2><p>Manage your data, privacy and workspace protection.</p></div><span className={"provider-status"+(p.ready?" online":"")}>{p.ready?"● Local":locked?"Locked":setup?"Password required":"○ Setup required"}</span></div>
    <section className="storage-card storage-location-card">
      <div className="storage-card-head"><span className="storage-card-icon"><FolderOpen size={21}/></span><div><strong title={location}>{location}</strong><small>{p.opening?"Working…":p.ready?p.status:locked?"Password required":setup?"Encryption required":p.pendingName?"Permission required":"Choose a dedicated local folder"}</small></div>{p.ready&&<Check size={18} className="storage-check"/>}</div>
      <div className="term-settings-actions">
        {p.saveFailed&&<button type="button" className="term-settings-connect" disabled={p.busy} onClick={p.onRetry}>Retry save</button>}
        {p.pendingName&&<button type="button" className="term-settings-connect" disabled={p.busy} onClick={p.onRestore}>Restore folder access</button>}
        <button type="button" disabled={p.busy||p.encrypted||!p.supported} onClick={p.onChoose}><Folder size={15}/>{p.folderName?"Open another folder":"Choose storage folder"}</button>
      </div>
      {p.encrypted&&<small>Lock encrypted data before changing folders to prevent copying private chats into an unencrypted folder.</small>}
    </section>
    {p.error&&<p className="term-settings-error" role="alert">{p.error}</p>}
    {locked&&<section className="storage-card"><div className="storage-card-head"><span className="storage-card-icon"><LockKeyhole size={20}/></span><div><strong>Unlock {p.lockedName}</strong><small>Passwords are never saved or sent to a server.</small></div></div><PasswordForm key={p.lockedName} unlock busy={p.busy} onSubmit={p.onUnlock} onCancel={p.onCancelUnlock}/></section>}
    {setup&&<section className="storage-card">
      <div className="storage-card-head"><span className="storage-card-icon"><LockKeyhole size={20}/></span><div><strong>{p.migrating?"Encrypt existing data":"Set a storage password"}</strong><small>{p.migrating?"Your current JSON is still readable. Set a password to encrypt it in place without losing your chats.":"A password is required before My AI creates your data file."}</small></div><span className="storage-badge">Required</span></div>
      <PasswordForm key={p.setupName} unlock={false} busy={p.busy} onSubmit={p.onEncrypt}/>
      <small>Until encryption succeeds, My AI will not open or save chats in this folder. Deletion protection inside My AI is enabled by default.</small>
    </section>}
    {!locked&&!setup&&p.encrypted&&<>
      <section className="storage-card">
        <div className="storage-card-head"><span className={"storage-card-icon"+(p.encrypted?" secure":"")}><LockKeyhole size={20}/></span><div><strong>JSON encryption</strong><small>{p.encrypted?"AES-256-GCM · encrypted at rest":"Protect saved chats, settings and usage with a password."}</small></div><span className={"storage-badge"+(p.encrypted?" secure":"")}>{p.encrypted?"On":"Off"}</span></div>
        <button type="button" className="storage-lock-button" disabled={p.busy||!p.ready} onClick={p.onLock}><LockKeyhole size={16}/> Lock now</button><small>Unlock with your password when reopening the folder or reloading the site. Locking clears the open session and API credentials from the UI.</small>
        <small>Only the saved JSON is encrypted. Workspace files, original attachments and existing backups remain readable on disk. An unlocked session is accessible in this browser.</small>
      </section>
      <section className="storage-card">
        <div className="storage-card-head"><span className={"storage-card-icon"+(p.protectedFromDeletion?" secure":"")}>{p.protectedFromDeletion?<ShieldCheck size={21}/>:<ShieldOff size={21}/>}</span><div><strong>Deletion protection</strong><small>Prevent accidental deletion, moving or renaming in My AI.</small></div><button type="button" className="storage-switch" role="switch" aria-checked={p.protectedFromDeletion} aria-label="Deletion protection" disabled={p.busy||!p.ready} onClick={p.onToggleProtection}><span/></button></div>
        <small>{p.protectedFromDeletion?"Protected · chat removal and workspace delete, cut, move and rename are blocked. Editing and adding files still work.":"Turn on to prevent accidental destructive actions."} This does not lock files in Windows File Explorer or other apps.</small>
      </section>
    </>}
    <section className="storage-card"><div className="storage-card-head"><span className="storage-card-icon"><ShieldOff size={20}/></span><div><strong>Physical folder protection</strong><small>Set by your operating system, not this website.</small></div><span className="storage-badge">OS only</span></div><small>Windows File Explorer and other apps can still delete files if the signed-in account has permission. Password encryption prevents reading the JSON, not deletion. Keep an encrypted copy in a separate backup location.</small></section>
    <details className="provider-help storage-details"><summary><Database size={16}/> What's saved locally?</summary><div className="storage-file-row"><FileJson size={17}/><span><strong>side-hustle-data.json</strong><small>Chats, extracted sources, settings and usage</small></span></div><div className="storage-file-row"><Folder size={17}/><span><strong>workspace/</strong><small>Editable project files</small></span></div><div className="storage-file-row"><Folder size={17}/><span><strong>attachments/</strong><small>Original imported documents and images</small></span></div><p>Opening an existing folder loads its saved data. New folders require password setup before saving any data. Workspace files and attachments are not moved. The last successful API connection can be remembered inside the encrypted JSON. Companion tokens are session-only. Local models run locally; cloud models receive the prompts and excerpts you send.</p><p>Folder access requires a browser that supports the directory picker, such as desktop Chrome, Edge or Brave when available. Permissions may be requested again. Keep backups outside your working folder.</p></details>
  </>;
}
