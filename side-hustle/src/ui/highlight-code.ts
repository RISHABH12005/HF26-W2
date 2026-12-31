import {LanguageDescription} from "@codemirror/language";
import {languages} from "@codemirror/language-data";
import {classHighlighter,highlightTree} from "@lezer/highlight";
export type CodeSegment={text:string;className?:string};
const aliases:Record<string,string>={js:"JavaScript",javascript:"JavaScript",ts:"TypeScript",typescript:"TypeScript",py:"Python",python:"Python",sh:"Shell",bash:"Shell",cpp:"C++",c:"C",cs:"C#",html:"HTML",css:"CSS",json:"JSON",sql:"SQL",java:"Java",rs:"Rust",go:"Go"};
export async function highlightSnippet(code:string,language:string):Promise<CodeSegment[]|null>{
  if(!code||code.length>80_000)return null;
  const match=LanguageDescription.matchLanguageName(languages,aliases[language.toLowerCase()]||language,true);
  if(!match)return null;
  const support=await match.load();
  const tree=support.language.parser.parse(code),parts:CodeSegment[]=[];let cursor=0;
  highlightTree(tree,classHighlighter,(from,to,classes)=>{if(parts.length>20_000)return;if(from>cursor)parts.push({text:code.slice(cursor,from)});parts.push({text:code.slice(from,to),className:classes});cursor=to;});
  if(parts.length>20_000)return null;
  if(cursor<code.length)parts.push({text:code.slice(cursor)});
  return parts;
}
