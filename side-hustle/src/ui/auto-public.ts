import type {PublicPayload} from "./public-sources.ts";

// Only route a question on Send. Never run network requests while typing or
// forward the conversation, local excerpts or attached documents to a search engine.
const privateQuery = /(?:\b(?:api[_ -]?key|password|passwd|bearer|secret|private[_ -]?key|access[_ -]?token)\s*[:=]|\bsk-[\w-]{10,}|\bgh[pousr]_[\w]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i;
const sensitiveParameter = /^(?:auth(?:orization)?|credential|key|api[-_]?key|access[-_]?token|token|secret|signature|sig|password|code|session|sessionid|x-amz-.+|x-goog-.+)$/i;

function publicUrl(raw:string){
  const url=new URL(raw.replace(/[),.!?;]+$/,""));
  if(url.protocol!=="https:"||url.username||url.password||url.port)throw Error("Use a public HTTPS link without credentials or a custom port.");
  url.hash="";
  if([...url.searchParams.keys()].some(key=>sensitiveParameter.test(key)))throw Error("Remove private tokens or signed access parameters from the link before reading it.");
  if(url.hostname==="localhost"||url.hostname.endsWith(".localhost")||url.hostname.endsWith(".local")||url.hostname.startsWith("[")||/^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|0\.)/.test(url.hostname))throw Error("Only public websites can be read.");
  if(url.href.length>2048)throw Error("The link is too long.");
  return url;
}
export function autoPublicPayloads(text:string):PublicPayload[]{
  if(/\b(?:do not|don't|never)\s+(?:open|read|browse|fetch|visit|search)\b/i.test(text))return [];
  const prose=text.replace(/```[\s\S]*?```/g," ").replace(/`[^`\n]+`/g," ");
  const links=prose.match(/https?:\/\/[^\s<>"'`]+/gi)||[];
  if(links.length){
    // Code examples often contain URLs. Respect explicit requests not to
    // browse and leave fenced code alone unless the user asks to read a link.
    const urls=[...new Set(links.map(l=>publicUrl(l).href))];
    if(urls.length>3)throw Error("Read up to three public links in one message.");
    const crawl=/\bcrawl(?:ing)?\b|क्रॉल/i.test(prose);
    return urls.map(value=>({kind:new URL(value).hostname==="github.com"?"github":crawl?"crawl":"website",url:value}));
  }
  const explicit=/^(?:please\s+)?(?:search(?:\s+(?:the web|online|google|for|about))*|look\s+up|find\s+(?:online|on\s+the\s+web)|browse\s+(?:the\s+web|online))\b|\b(?:web search|search online|search the web|look up online|latest (?:news|version|release|update|price)|current (?:news|price|weather|exchange rate)|today'?s? (?:news|weather|price))\b|(?:इंटरनेट|वेब|ऑनलाइन|गूगल)\s*(?:पर|पे)?\s*(?:सर्च|खोज)|(?:सर्च|खोज)\s*(?:करो|करके|कीजिए)|आज\s*(?:की|का|के)?\s*(?:खबर|ख़बर|न्यूज़|मौसम)|लेटेस्ट\s*(?:वर्जन|अपडेट|न्यूज़|खबर)/i.test(text);
  const wiki=/\b(?:on|in|from)\s+wikipedia\b|^\s*(?:search\s+)?wikipedia\s*:/i.test(text);
  if(!explicit&&!wiki)return [];
  if(privateQuery.test(text))throw Error("Remove credentials or secret values before searching the public web.");
  const query=text.trim();
  if(query.length>300)throw Error("Keep public web searches under 300 characters; only your question is sent to the search service.");
  return [{kind:wiki?"wikipedia":"search",query}];
}
