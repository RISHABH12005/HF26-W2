// Password-derived, non-exportable AES key held only in the current tab.
// The versioned envelope contains public KDF parameters and authenticated ciphertext.
const FORMAT="my-ai-encrypted-v1";
const ITERATIONS=600_000;
const utf8=new TextEncoder();
export type StorageKey={key:CryptoKey;salt:string};
type Envelope={format:typeof FORMAT;kdf:"PBKDF2-SHA256";iterations:number;cipher:"AES-256-GCM";salt:string;iv:string;ciphertext:string};
function encode(bytes:Uint8Array){
  let binary="";
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
function decode(value:unknown){
  if(typeof value!=="string")throw Error("Invalid encrypted data file.");
  return Uint8Array.from(atob(value),c=>c.charCodeAt(0));
}
export class PasswordRequiredError extends Error {
  constructor(){super("This data folder is encrypted. Enter your password to unlock it.");}
}
export function encryptedEnvelope(value:unknown):value is Envelope {
  return !!value&&typeof value==="object"&&(value as Envelope).format===FORMAT;
}
async function derive(password:string,salt:Uint8Array<ArrayBuffer>):Promise<StorageKey>{
  if(!crypto.subtle)throw Error("Encryption requires a secure browser context (HTTPS or localhost).");
  const material=await crypto.subtle.importKey("raw",utf8.encode(password),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:ITERATIONS},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  return {key,salt:encode(salt)};
}
export async function createStorageKey(password:string){
  if(password.length<12||password.length>1024)throw Error("Use a password of 12–1024 characters.");
  return derive(password,crypto.getRandomValues(new Uint8Array(16)));
}
const aad=utf8.encode(FORMAT+"|PBKDF2-SHA256|600000|AES-256-GCM");
export async function encryptStorage(text:string,storage:StorageKey){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad,tagLength:128},storage.key,utf8.encode(text));
  const envelope:Envelope={format:FORMAT,kdf:"PBKDF2-SHA256",iterations:ITERATIONS,cipher:"AES-256-GCM",salt:storage.salt,iv:encode(iv),ciphertext:encode(new Uint8Array(ciphertext))};
  return JSON.stringify(envelope,null,2);
}
export async function decryptStorage(value:Envelope,password:string){
  try{
    if(value.kdf!=="PBKDF2-SHA256"||value.iterations!==ITERATIONS||value.cipher!=="AES-256-GCM"||password.length>1024)throw Error("invalid format");
    const salt=decode(value.salt),iv=decode(value.iv),ciphertext=decode(value.ciphertext);
    if(salt.length!==16||iv.length!==12||ciphertext.length<16)throw Error("invalid envelope");
    const storage=await derive(password,salt);
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:aad,tagLength:128},storage.key,ciphertext);
    return {text:new TextDecoder("utf-8",{fatal:true}).decode(plain),storage};
  }catch{throw Error("Incorrect password or damaged encrypted data. Nothing was overwritten.");}
}
