/** A narrow, non-executing Mermaid flowchart subset. Unsupported syntax remains
 * copyable source; no SVG/HTML from the model is injected into the page. */
export type FlowNode={id:string;label:string;shape:"box"|"round"|"decision"};
export type FlowEdge={from:string;to:string;label?:string};
export type Flowchart={direction:"TD"|"LR";nodes:FlowNode[];edges:FlowEdge[]};
const nodePattern=/^([A-Za-z][A-Za-z0-9_]{0,31})(?:\[([^\[\]<>]{1,100})\]|\(([^()<>]{1,100})\)|\{([^{}<>]{1,100})\})?$/;
export function parseFlowchart(raw:string):Flowchart|null{
  if(raw.length>4000)return null;
  const lines=raw.split(/\r?\n/).map(line=>line.trim().replace(/;$/,"")).filter(Boolean);
  const head=lines.shift()?.match(/^(?:flowchart|graph)\s+(TD|TB|LR)$/i);
  if(!head||!lines.length)return null;
  const nodes=new Map<string,FlowNode>(),edges:FlowEdge[]=[];
  function add(part:string){
    const m=part.trim().match(nodePattern);if(!m)return null;
    const id=m[1],existing=nodes.get(id),label=(m[2]||m[3]||m[4]||id).replace(/^"|"$/g,"");
    if(!existing||m[2]||m[3]||m[4])nodes.set(id,{id,label,shape:m[4]?"decision":m[3]?"round":"box"});
    return id;
  }
  for(const line of lines){
    if(line.startsWith("%%"))continue;
    const m=line.match(/^(.+?)\s*-->\s*(?:\|([^|<>]{1,50})\|\s*)?(.+)$/);
    if(m){
      const from=add(m[1]),to=add(m[3]);if(!from||!to||from===to)return null;
      edges.push({from,to,...(m[2]?{label:m[2]}:{})});
    }else if(!add(line))return null;
    if(nodes.size>20||edges.length>28)return null;
  }
  if(!nodes.size||!edges.length)return null;
  return {direction:head[1].toUpperCase()==="LR"?"LR":"TD",nodes:[...nodes.values()],edges};
}
export function layoutFlowchart(chart:Flowchart){
  const layers=new Map(chart.nodes.map(n=>[n.id,0]));
  const incoming=new Map(chart.nodes.map(n=>[n.id,0]));
  chart.edges.forEach(e=>incoming.set(e.to,(incoming.get(e.to)||0)+1));
  const queue=chart.nodes.filter(n=>incoming.get(n.id)===0).map(n=>n.id);
  const visited=new Set<string>();
  while(queue.length){
    const id=queue.shift()!;visited.add(id);
    for(const edge of chart.edges.filter(e=>e.from===id)){
      layers.set(edge.to,Math.max(layers.get(edge.to)||0,(layers.get(id)||0)+1));
      incoming.set(edge.to,(incoming.get(edge.to)||1)-1);
      if(incoming.get(edge.to)===0)queue.push(edge.to);
    }
  }
  // Cyclic and downstream nodes use separate bounded ranks without pretending
  // to run a full graph-layout engine.
  let cycleRank=Math.max(...layers.values(),0)+1;
  for(const n of chart.nodes)if(!visited.has(n.id))layers.set(n.id,cycleRank++);
  const groups=new Map<number,FlowNode[]>();
  for(const n of chart.nodes){const rank=layers.get(n.id)!;groups.set(rank,[...(groups.get(rank)||[]),n]);}
  const rows=Math.max(...groups.keys(),0)+1,cols=Math.max(...Array.from(groups.values(),g=>g.length),1);
  const cellX=184,cellY=100,margin=18;
  const width=margin*2+(chart.direction==="LR"?rows:cols)*cellX;
  const height=margin*2+(chart.direction==="LR"?cols:rows)*cellY;
  return {width,height,positions:chart.nodes.map(n=>{
    const rank=layers.get(n.id)!,siblings=groups.get(rank)!;
    const slot=siblings.findIndex(v=>v.id===n.id)+(cols-siblings.length)/2;
    return {...n,x:margin+(chart.direction==="LR"?rank:slot)*cellX+cellX/2,y:margin+(chart.direction==="LR"?slot:rank)*cellY+cellY/2};
  })};
}
