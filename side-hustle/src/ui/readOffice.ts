import type {Source} from "./tools.ts";

const MAX_ARCHIVE=10_000_000;
const MAX_ENTRY=2_000_000;
const MAX_EXTRACT=5_000_000;
const MAX_ENTRIES=1500;
const MAX_TEXT=60_000;
const decoder=new TextDecoder("utf-8",{fatal:true});
type Entry={name:string;method:number;flags:number;crc:number;packed:number;size:number;offset:number};
const signatures={end:0x06054b50,central:0x02014b50,local:0x04034b50};
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(bytes:Uint8Array){
  let crc=0xffffffff;
  for(const byte of bytes)crc=(crc>>>8)^table[(crc^byte)&255];
  return (crc^0xffffffff)>>>0;
}
function malformed():never{throw Error("Choose a valid, unencrypted DOCX, PPTX or XLSX file.");}

/** Non-extracting, bounded ZIP reader for exact OOXML parts only. */
export async function readOfficeEntries(file:File,select:(name:string)=>boolean,signal?:AbortSignal){
  if(file.size>MAX_ARCHIVE)throw Error("Choose a document up to 10 MB.");
  const buffer=await file.arrayBuffer();
  const view=new DataView(buffer), bytes=new Uint8Array(buffer), length=bytes.length;
  const u16=(offset:number)=>view.getUint16(offset,true),u32=(offset:number)=>view.getUint32(offset,true);
  let end=-1;
  for(let i=length-22;i>=Math.max(0,length-22-65535);i--){
    if(u32(i)===signatures.end&&i+22+u16(i+20)===length){end=i;break;}
  }
  if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))return malformed();
  const count=u16(end+10),centralLength=u32(end+12),centralStart=u32(end+16);
  if(count>MAX_ENTRIES||centralStart+centralLength!==end)throw Error("Document archive exceeds the supported limits.");
  const entries:Entry[]=[];
  const seen=new Set<string>();
  let pos=centralStart;
  for(let i=0;i<count;i++){
    if(pos+46>end||u32(pos)!==signatures.central)return malformed();
    const nameLength=u16(pos+28),next=pos+46+nameLength+u16(pos+30)+u16(pos+32);
    if(next>end)return malformed();
    const name=decoder.decode(bytes.subarray(pos+46,pos+46+nameLength));
    const item={name,flags:u16(pos+8),method:u16(pos+10),crc:u32(pos+16),packed:u32(pos+20),size:u32(pos+24),offset:u32(pos+42)};
    if(select(name)){
      if(seen.has(name))return malformed();
      seen.add(name);entries.push(item);
    }
    pos=next;
  }
  if(pos!==end)return malformed();
  if(entries.length>60||entries.reduce((sum,e)=>sum+e.size,0)>MAX_EXTRACT)throw Error("Document text exceeds the extraction limit.");
  const result=new Map<string,string>();
  for(const e of entries){
    signal?.throwIfAborted();
    if(e.flags&1||![0,8].includes(e.method)||e.size>MAX_ENTRY||e.offset+30>centralStart||u32(e.offset)!==signatures.local)return malformed();
    const offset=e.offset+30+u16(e.offset+26)+u16(e.offset+28);
    if(e.offset+30+u16(e.offset+26)>centralStart||decoder.decode(bytes.subarray(e.offset+30,e.offset+30+u16(e.offset+26)))!==e.name||u16(e.offset+8)!==e.method||u16(e.offset+6)&1||offset+e.packed>centralStart)return malformed();
    let raw:Uint8Array;
    if(e.method===0){
      if(e.packed!==e.size)return malformed();
      raw=bytes.subarray(offset,offset+e.packed);
    }else{
      const stream=new Blob([bytes.slice(offset,offset+e.packed)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      const reader=stream.getReader(),chunks:Uint8Array[]=[];
      let extracted=0;
      try{
        while(true){
          signal?.throwIfAborted();
          const {done,value}=await reader.read();
          if(done)break;
          extracted+=value.byteLength;
          if(extracted>MAX_ENTRY||extracted>e.size)throw Error("Document text exceeds the extraction limit.");
          chunks.push(value);
        }
        raw=new Uint8Array(extracted);
        let pos=0;for(const chunk of chunks){raw.set(chunk,pos);pos+=chunk.length;}
      }finally{await reader.cancel().catch(()=>{});}
    }
    if(raw.byteLength!==e.size||crc32(raw)!==e.crc)return malformed();
    const xml=decoder.decode(raw);
    if(/<!DOCTYPE|<!ENTITY|\0/i.test(xml))return malformed();
    result.set(e.name,xml);
  }
  return result;
}

function paragraphs(xml:string,namespace:string){
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.getElementsByTagName("parsererror").length) return malformed();
  const lines=[];
  for(const paragraph of Array.from(doc.getElementsByTagNameNS(namespace,"p"))){
    const text=Array.from(paragraph.getElementsByTagNameNS(namespace,"t"),node=>node.textContent||"").join("");
    if(text.trim())lines.push(text);
  }
  return lines.join("\n");
}

const SHEET_NS="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE_REL_NS="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_REL_NS="http://schemas.openxmlformats.org/package/2006/relationships";
function officeXml(xml:string){
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.getElementsByTagName("parsererror").length)return malformed();
  return doc;
}
function sheetNodes(root:Document|Element,name:string){return Array.from(root.getElementsByTagNameNS(SHEET_NS,name));}
function sheetText(root:Element){return sheetNodes(root,"t").map(node=>node.textContent||"").join("");}
/** Read visible worksheet cell excerpts only; never evaluate formulas, macros,
 * external relationships or hyperlinks. Cached numeric/date values are raw. */
export async function readSpreadsheet(file:File,signal?:AbortSignal):Promise<Source>{
  const entries=await readOfficeEntries(file,name=>name==="xl/workbook.xml"||name==="xl/_rels/workbook.xml.rels"||name==="xl/sharedStrings.xml"||/^xl\/worksheets\/sheet[1-9]\d*\.xml$/.test(name),signal);
  const workbookXml=entries.get("xl/workbook.xml"),relXml=entries.get("xl/_rels/workbook.xml.rels");
  if(!workbookXml||!relXml)return malformed();
  const workbook=officeXml(workbookXml),rels=officeXml(relXml);
  const paths=new Map<string,string>();
  for(const rel of Array.from(rels.getElementsByTagNameNS(PACKAGE_REL_NS,"Relationship"))){
    if(rel.getAttribute("TargetMode")==="External"||!(rel.getAttribute("Type")||"").endsWith("/worksheet"))continue;
    const id=rel.getAttribute("Id")||"",target=rel.getAttribute("Target")||"";
    const safe=target.startsWith("/")?target.slice(1):"xl/"+target;
    if(id&&/^xl\/worksheets\/sheet[1-9]\d*\.xml$/.test(safe))paths.set(id,safe);
  }
  const sharedXml=entries.get("xl/sharedStrings.xml");
  const shared=sharedXml?sheetNodes(officeXml(sharedXml),"si").map(sheetText):[];
  const sheets=sheetNodes(workbook,"sheet").filter(sheet=>!sheet.getAttribute("state")||sheet.getAttribute("state")==="visible");
  let text="",truncated=sheets.length>20,cells=0;
  for(const sheet of sheets.slice(0,20)){
    signal?.throwIfAborted();
    const path=paths.get(sheet.getAttributeNS(OFFICE_REL_NS,"id")||"");
    const xml=path?entries.get(path):undefined;
    if(!xml){truncated=true;continue;}
    const doc=officeXml(xml),data=sheetNodes(doc,"sheetData")[0];
    if(!data)continue;
    let content="";
    for(const row of sheetNodes(data,"row")){
      signal?.throwIfAborted();const values:string[]=[];
      for(const cell of sheetNodes(row,"c")){
        if(++cells>5000||text.length+content.length>MAX_TEXT){truncated=true;break;}
        const type=cell.getAttribute("t"),raw=sheetNodes(cell,"v")[0]?.textContent||"";
        const value=type==="s"?(/^\d+$/.test(raw)?shared[Number(raw)]||"":""):type==="inlineStr"?sheetText(cell):type==="b"?(raw==="1"?"TRUE":raw==="0"?"FALSE":raw):raw;
        const formula=!!sheetNodes(cell,"f").length;
        if(value||formula)values.push((cell.getAttribute("r")||"cell")+"="+(value||"[formula without cached result]")+(formula&&value?" [cached formula result]":""));
      }
      if(values.length)content+=values.join(" | ")+"\n";
      if(cells>5000||text.length+content.length>MAX_TEXT)break;
    }
    if(content)text+="Worksheet: "+(sheet.getAttribute("name")||"Unnamed")+"\n"+content+"\n";
    if(cells>5000||text.length>MAX_TEXT)break;
  }
  if(!text.trim())throw Error("No readable visible spreadsheet cells found.");
  return {id:crypto.randomUUID(),kind:"file",label:"XLSX · "+file.name,text:text.slice(0,MAX_TEXT),truncated:truncated||text.length>MAX_TEXT};
}

export async function readOffice(file:File,signal?:AbortSignal):Promise<Source>{
  if(/\.xlsx$/i.test(file.name))return readSpreadsheet(file,signal);
  const slides=/\.pptx$/i.test(file.name);
  const entries=await readOfficeEntries(file,slides?name=>/^ppt\/slides\/slide[1-9]\d*\.xml$/.test(name):name=>name==="word/document.xml",signal);
  let text="",truncated=false;
  if(slides){
    const items=[...entries].sort((a,b)=>Number(a[0].match(/slide(\d+)\.xml$/)![1])-Number(b[0].match(/slide(\d+)\.xml$/)![1]));
    truncated=items.length>30;
    for(const [name,xml] of items.slice(0,30)){
      signal?.throwIfAborted();
      const content=paragraphs(xml,"http://schemas.openxmlformats.org/drawingml/2006/main");
      if(content)text+="Slide "+name.match(/slide(\d+)\.xml$/)![1]+"\n"+content+"\n\n";
    }
  }else{
    const xml=entries.get("word/document.xml");
    if(!xml)return malformed();
    text=paragraphs(xml,"http://schemas.openxmlformats.org/wordprocessingml/2006/main");
  }
  if(!text.trim())throw Error("No readable text found. Images and diagrams are not described by document text extraction.");
  return {id:crypto.randomUUID(),kind:"file",label:(slides?"PPTX":"DOCX")+" · "+file.name,text:text.slice(0,MAX_TEXT),truncated:truncated||text.length>MAX_TEXT};
}
