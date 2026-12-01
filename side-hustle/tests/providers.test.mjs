import test from "node:test";
import assert from "node:assert/strict";
import { localUrl, ollamaModel, billingLabel, recordUsage, emptyUsage, providerUsage, readUsage, percentage } from "../src/ui/providers.ts";

test("Ollama endpoint accepts only loopback origins", () => {
  assert.equal(localUrl("http://localhost:11434/"), "http://localhost:11434");
  assert.equal(localUrl("http://127.0.0.1:11434"), "http://127.0.0.1:11434");
  assert.equal(localUrl("http://[::1]:11434"), "http://[::1]:11434");
  for (const url of ["https://example.com", "http://localhost.evil.test", "http://user:pass@localhost:11434", "http://localhost:11434/api", "http://localhost/?x=y"]) {
    assert.throws(() => localUrl(url));
  }
});
test("local inference and Ollama Cloud have distinct billing", () => {
  assert.equal(ollamaModel({name:"llama3.2:latest"}).billing, "local");
  assert.equal(ollamaModel({name:"gpt-oss:120b-cloud"}).billing, "cloud");
  assert.equal(ollamaModel({name:"custom",remote_host:"ollama.com"}).billing, "cloud");
  assert.match(billingLabel("openrouter", {id:"foo:free",label:"foo",price:null,billing:"free"}), /Free/);
});
test("usage stays scoped to provider and model, handles unknown cost and resets monthly", () => {
  let ledger = recordUsage(emptyUsage(), "ollama", "llama3.2", 100, 40, 0);
  ledger = recordUsage(ledger, "openrouter", "a/b:free", 15, 5, 0);
  ledger = recordUsage(ledger, "openrouter", "a/b", 10, 10, 0.01);
  ledger = recordUsage(ledger, "openrouter", "a/b", null, 4, null);
  assert.equal(providerUsage(ledger,"ollama").inputTokens,100);
  assert.equal(providerUsage(ledger,"openrouter").spend,0.01);
  assert.equal(providerUsage(ledger,"openrouter").requests,3);
  assert.equal(providerUsage(ledger,"openrouter","a/b").unknownRequests,1);
  assert.equal(providerUsage(ledger,"openrouter","a/b").missingTokens,1);
  assert.deepEqual(readUsage(JSON.parse(JSON.stringify(ledger))),ledger);
  assert.equal(providerUsage({...ledger,month:"2000-01"},"openrouter").requests,0);
  assert.equal(percentage(140,1000),14.000000000000002);
  assert.equal(percentage(1,0),null);
});


import { lastUsage, contextUsage } from "../src/ui/providers.ts";
test("context usage uses reported request tokens and actual capacity only", () => {
  assert.equal(contextUsage(lastUsage(750,274,4096)),25);
  assert.equal(contextUsage(lastUsage(10,20,null)),null);
  assert.equal(contextUsage(lastUsage(null,20,4096)),null);
  assert.equal(contextUsage(lastUsage(10,20,0)),null);
});

import { readLastUsages } from "../src/ui/providers.ts";
test("last measured context survives reload without a manual limit",()=>{
  const recorded={"ollama:qwen":lastUsage(750,274,4096)};
  assert.deepEqual(readLastUsages(JSON.parse(JSON.stringify(recorded))),recorded);
  assert.equal(contextUsage(readLastUsages({"ollama:qwen":{input:1,output:2,context:"4096"}})["ollama:qwen"]),null);
});
