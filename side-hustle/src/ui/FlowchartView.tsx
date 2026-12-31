import { useId } from "react";
import { layoutFlowchart,type Flowchart } from "./flowchart";

function wrap(value:string){
  const words=value.split(/\s+/),rows:string[]=[];let row="";
  for(const word of words){
    const sections=word.match(/.{1,20}/gu)||[];
    for(const part of sections){
      if(row&&(row+" "+part).length>20){rows.push(row);row="";}
      row+=(row?" ":"")+part;
    }
  }
  if(row)rows.push(row);
  if(rows.length>4)return [...rows.slice(0,3),rows[3].slice(0,17)+"…"];
  return rows;
}
export function FlowchartView({chart}:{chart:Flowchart}){
  const arrow=useId(),{positions,width,height}=layoutFlowchart(chart);
  const map=new Map(positions.map(p=>[p.id,p]));
  const horiz=chart.direction==="LR";
  return <figure className="chat-diagram" aria-label="Flowchart preview (simple Mermaid syntax)">
    <svg role="img" aria-label="Flowchart" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <defs><marker id={arrow} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill="#c19782"/></marker></defs>
      {chart.edges.map((edge,i)=>{
        const a=map.get(edge.from)!,b=map.get(edge.to)!;
        const sign=(horiz?b.x-a.x:b.y-a.y)>=0?1:-1;
        // Use orthogonal connectors so branches are legible without remote layout code.
        const from=horiz?[a.x+sign*76,a.y]:[a.x,a.y+sign*32],to=horiz?[b.x-sign*79,b.y]:[b.x,b.y-sign*35];
        const mid=horiz?(from[0]+to[0])/2:(from[1]+to[1])/2;
        const d=horiz?`M${from.join(",")} H${mid} V${to[1]} H${to[0]}`:`M${from.join(",")} V${mid} H${to[0]} V${to[1]}`;
        return <g key={i}><path d={d} fill="none" stroke="#c19782" strokeWidth="1.3" markerEnd={"url(#"+arrow+")"}/>{edge.label&&<text x={horiz?mid+3:(from[0]+to[0])/2} y={horiz?(from[1]+to[1])/2-5:mid-5} textAnchor={horiz?"start":"middle"} fontSize="11" fill="#c4c3c9">{edge.label.slice(0,26)}</text>}</g>;
      })}
      {positions.map(node=>{
        const lines=wrap(node.label);
        return <g key={node.id}><title>{node.label}</title>{node.shape==="decision"?<path d={`M${node.x},${node.y-32} L${node.x+76},${node.y} L${node.x},${node.y+32} L${node.x-76},${node.y} Z`} fill="#25252e" stroke="#a98775"/>:<rect x={node.x-76} y={node.y-32} width="152" height="64" rx={node.shape==="round"?24:8} fill="#25252e" stroke="#a98775"/>}<text x={node.x} y={node.y-(lines.length-1)*7+4} textAnchor="middle" fontSize="11.5" fill="#e4e2e7">{lines.map((line,i)=><tspan key={i} x={node.x} dy={i?14:0}>{line}</tspan>)}</text></g>;
      })}
    </svg>
    <figcaption>Rendered locally from a limited Mermaid flowchart subset. Verify the diagram against the answer.</figcaption>
  </figure>;
}
