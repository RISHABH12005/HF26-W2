import test from 'node:test';
import assert from 'node:assert/strict';
import {highlightSnippet} from '../src/ui/highlight-code.ts';
test('recognized language highlights colored token segments while preserving original code bytes',async()=>{const code='def get_value():\n    return 42\n';const parts=await highlightSnippet(code,'python');assert.equal(parts.map(p=>p.text).join(''),code);assert.ok(parts.some(p=>p.className?.includes('tok-keyword')));assert.ok(parts.some(p=>p.className?.includes('tok-number')));assert.equal(await highlightSnippet('hello','unrecognized-language'),null);});
