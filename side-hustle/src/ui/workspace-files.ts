export type WorkspaceFile = {path:string;content:string;kind?:"pdf"|"image"|"binary";size?:number};
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
export const MAX_TEXT_BYTES = 500000;
const imageExtensions = /\.(png|jpe?g|gif|webp|bmp|avif|ico)$/i;
export const isMarkdown = (path:string) => /\.(md|markdown|mdown|mkd)$/i.test(path) || /(^|\/)readme$/i.test(path);
export function fileKind(path:string,bytes:number,head?:Uint8Array): WorkspaceFile["kind"] {
  if (/\.pdf$/i.test(path)) return "pdf";
  if (imageExtensions.test(path)) return "image";
  if (bytes>MAX_TEXT_BYTES || /\.(zip|rar|7z|gz|tar|exe|dll|bin|wasm|docx?|xlsx?|pptx?|mp[34]|mov|woff2?|ttf|sqlite|db|svg)$/i.test(path)) return "binary";
  if (head?.some(byte=>byte===0)) return "binary";
  return undefined;
}
export const fileLabel = (path:string) => {
  const ext=path.split("/").pop()?.split(".").pop()?.toLowerCase() || "";
  const kinds:Record<string,string>={js:"JavaScript",jsx:"JavaScript JSX",ts:"TypeScript",tsx:"TypeScript JSX",py:"Python",java:"Java",c:"C",h:"C / C++",cpp:"C++",cc:"C++",hpp:"C++",cs:"C#",rs:"Rust",go:"Go",kt:"Kotlin",swift:"Swift",rb:"Ruby",php:"PHP",html:"HTML",css:"CSS",scss:"SCSS",json:"JSON",yml:"YAML",yaml:"YAML",toml:"TOML",xml:"XML",sql:"SQL",sh:"Shell",bash:"Shell",ps1:"PowerShell",pdf:"PDF",txt:"Plain text",csv:"CSV",png:"Image",jpg:"Image",jpeg:"Image",webp:"Image"};
  return isMarkdown(path)?"Markdown":kinds[ext] || (ext && path.split("/").pop()?.includes(".")?ext.toUpperCase():"Plain text");
};
export function fileColor(path:string) {
  if (isMarkdown(path)) return "#8cb7f2";
  if (/\.pdf$/i.test(path)) return "#ed8581";
  if(imageExtensions.test(path)) return "#b59bea";
  if (/\.(js|jsx|json)$/i.test(path)) return "#e9cb77";
  if (/\.(ts|tsx|py|go)$/i.test(path)) return "#82b7ee";
  if (/\.(html|xml|rs|java)$/i.test(path)) return "#e6a07c";
  if (/\.(css|scss|sass|kt)$/i.test(path)) return "#bc9ced";
  return "#a8c6ad";
}

export const parentPath=(path:string)=>path.split("/").slice(0,-1).join("/");
export const joinWorkspacePath=(folder:string,name:string)=>folder?folder+"/"+name:name;
export function copyDestination(folder:string,source:string,existing:Iterable<string>,isFolder:boolean) {
  const name=source.split("/").pop()!;
  const taken=new Set(Array.from(existing,p=>p.toLowerCase()));
  let candidate=joinWorkspacePath(folder,name);
  if(!taken.has(candidate.toLowerCase()))return candidate;
  const dot=isFolder?-1:name.lastIndexOf(".");
  const base=dot>0?name.slice(0,dot):name,ext=dot>0?name.slice(dot):"";
  for(let index=1;index<1000;index++){
    candidate=joinWorkspacePath(folder,base+(index===1?" copy":" copy "+index)+ext);
    if(!taken.has(candidate.toLowerCase()))return candidate;
  }
  throw Error("Too many copies with this name.");
}
