import openrouter from "@lobehub/icons-static-svg/icons/openrouter-color.svg";
import gemma from "@lobehub/icons-static-svg/icons/gemma-color.svg";
import gemini from "@lobehub/icons-static-svg/icons/gemini-color.svg";
import google from "@lobehub/icons-static-svg/icons/google-color.svg";
import claude from "@lobehub/icons-static-svg/icons/claude-color.svg";
import anthropic from "@lobehub/icons-static-svg/icons/anthropic.svg";
import codex from "@lobehub/icons-static-svg/icons/codex-color.svg";
import openai from "@lobehub/icons-static-svg/icons/openai.svg";
import grok from "@lobehub/icons-static-svg/icons/grok.svg";
import xai from "@lobehub/icons-static-svg/icons/xai.svg";
import deepseek from "@lobehub/icons-static-svg/icons/deepseek-color.svg";
import qwen from "@lobehub/icons-static-svg/icons/qwen-color.svg";
import zhipu from "@lobehub/icons-static-svg/icons/zhipu-color.svg";
import zai from "@lobehub/icons-static-svg/icons/zai.svg";
import kimi from "@lobehub/icons-static-svg/icons/kimi-color.svg";
import moonshot from "@lobehub/icons-static-svg/icons/moonshot.svg";
import meta from "@lobehub/icons-static-svg/icons/meta-color.svg";
import mistral from "@lobehub/icons-static-svg/icons/mistral-color.svg";
import nvidia from "@lobehub/icons-static-svg/icons/nvidia-color.svg";
import liquid from "@lobehub/icons-static-svg/icons/liquid.svg";
import cohere from "@lobehub/icons-static-svg/icons/cohere-color.svg";
import perplexity from "@lobehub/icons-static-svg/icons/perplexity-color.svg";
import minimax from "@lobehub/icons-static-svg/icons/minimax-color.svg";
import arcee from "@lobehub/icons-static-svg/icons/arcee-color.svg";
import stepfun from "@lobehub/icons-static-svg/icons/stepfun-color.svg";
import tencent from "@lobehub/icons-static-svg/icons/tencent-color.svg";
import microsoft from "@lobehub/icons-static-svg/icons/microsoft-color.svg";
import xiaomimimo from "@lobehub/icons-static-svg/icons/xiaomimimo.svg";
import ollama from "@lobehub/icons-static-svg/icons/ollama.svg";
import huggingface from "@lobehub/icons-static-svg/icons/huggingface-color.svg";
import nousresearch from "@lobehub/icons-static-svg/icons/nousresearch.svg";
import ai21 from "@lobehub/icons-static-svg/icons/ai21.svg";
import groq from "@lobehub/icons-static-svg/icons/groq.svg";
import cerebras from "@lobehub/icons-static-svg/icons/cerebras-color.svg";
import together from "@lobehub/icons-static-svg/icons/together-color.svg";
import sambanova from "@lobehub/icons-static-svg/icons/sambanova-color.svg";
import fireworks from "@lobehub/icons-static-svg/icons/fireworks-color.svg";
import bytedance from "@lobehub/icons-static-svg/icons/bytedance-color.svg";
import baidu from "@lobehub/icons-static-svg/icons/baidu-color.svg";
import ibm from "@lobehub/icons-static-svg/icons/ibm.svg";
import yi from "@lobehub/icons-static-svg/icons/yi-color.svg";
import reka from "@lobehub/icons-static-svg/icons/reka.svg";
import inception from "@lobehub/icons-static-svg/icons/inception.svg";
import inflection from "@lobehub/icons-static-svg/icons/inflection.svg";
import baai from "@lobehub/icons-static-svg/icons/baai.svg";

const marks:Record<string,{src:string;mono:boolean}>={
  openrouter:{src:openrouter,mono:false},
  gemma:{src:gemma,mono:false},
  gemini:{src:gemini,mono:false},
  google:{src:google,mono:false},
  claude:{src:claude,mono:false},
  anthropic:{src:anthropic,mono:true},
  codex:{src:codex,mono:false},
  openai:{src:openai,mono:true},
  grok:{src:grok,mono:true},
  xai:{src:xai,mono:true},
  deepseek:{src:deepseek,mono:false},
  qwen:{src:qwen,mono:false},
  zhipu:{src:zhipu,mono:false},
  zai:{src:zai,mono:true},
  kimi:{src:kimi,mono:false},
  moonshot:{src:moonshot,mono:true},
  meta:{src:meta,mono:false},
  mistral:{src:mistral,mono:false},
  nvidia:{src:nvidia,mono:false},
  liquid:{src:liquid,mono:true},
  cohere:{src:cohere,mono:false},
  perplexity:{src:perplexity,mono:false},
  minimax:{src:minimax,mono:false},
  arcee:{src:arcee,mono:false},
  stepfun:{src:stepfun,mono:false},
  tencent:{src:tencent,mono:false},
  microsoft:{src:microsoft,mono:false},
  xiaomimimo:{src:xiaomimimo,mono:true},
  ollama:{src:ollama,mono:true},
  huggingface:{src:huggingface,mono:false},
  nousresearch:{src:nousresearch,mono:true},
  ai21:{src:ai21,mono:true},
  groq:{src:groq,mono:true},
  cerebras:{src:cerebras,mono:false},
  together:{src:together,mono:false},
  sambanova:{src:sambanova,mono:false},
  fireworks:{src:fireworks,mono:false},
  bytedance:{src:bytedance,mono:false},
  baidu:{src:baidu,mono:false},
  ibm:{src:ibm,mono:true},
  yi:{src:yi,mono:false},
  reka:{src:reka,mono:true},
  inception:{src:inception,mono:true},
  inflection:{src:inflection,mono:true},
  baai:{src:baai,mono:true},
};
const aliases:Record<string,string>={
  gpt:"openai",o1:"openai",o3:"openai",o4:"openai",nemotron:"nvidia",
  llama:"meta",mixtral:"mistral",codestral:"mistral",phi:"microsoft",glm:"zhipu",
  sonar:"perplexity",lfm:"liquid",command:"cohere",mimo:"xiaomimimo",smollm:"huggingface"
};

export function ModelMark({id,label}:{id:string;label:string}){
  const tokens=(id+" "+label).toLowerCase().match(/[a-z]+[0-9]*/g)||[];
  const families=tokens.map(token=>token.replace(/\d+$/,""));
  const family=families.find(name=>["gemma","gemini","claude","grok","kimi","codex","qwen"].includes(name));
  const key=family||tokens.flatMap((token,i)=>[token,families[i]]).find(t=>Object.hasOwn(marks,t)||Object.hasOwn(aliases,t));
  const mark=key?marks[aliases[key]||key]:undefined;
  const initials=(id.includes("/")?id.split("/")[0]:label).split(/[ ._-]/).filter(Boolean);
  const fallback=((initials[0]?.[0]||"")+(initials[1]?.[0]||initials[0]?.[1]||"")).toUpperCase();
  return <span className="term-command-icon model-mark" aria-hidden="true">
    {mark?<img src={mark.src} className={mark.mono?"mono":""} width="23" height="23" alt=""/>:fallback}
  </span>;
}
