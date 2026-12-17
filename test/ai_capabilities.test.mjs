import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {AI_CAPABILITIES,capabilityForAction,governedPrompt,saveCapability,renderCapabilities,saveAiRequestLimits,applyAiRequestLimits} from '../src/ai_capabilities.mjs';
test('unique stable IDs, versioned configuration, real runtime guard and render',async()=>{
 const db=new DatabaseSync(':memory:');
 for(const m of ['0001_admin.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+m,import.meta.url),'utf8'));
 db.exec('INSERT INTO admin(id) VALUES(1)');
 const stmt=(sql,...args)=>{const s=db.prepare(sql);return {first:async()=>s.get(...args),all:async()=>({results:s.all(...args)}),run:async()=>({meta:s.run(...args)})}};
 assert.equal(new Set(AI_CAPABILITIES.map(c=>c.id)).size,AI_CAPABILITIES.length);
 const active=AI_CAPABILITIES.filter(c=>c.active);
 assert.equal(active.length,22);
 for(const c of active){const g=await governedPrompt(stmt,1,c.id,'业务测试');assert.equal(g.ok,true,c.id);assert.ok(g.prompt.includes(c.id));assert.ok(g.prompt.includes('业务测试'))}
 for(const c of AI_CAPABILITIES.filter(c=>!c.active))assert.equal((await governedPrompt(stmt,1,c.id,'test')).ok,false,c.id);

 assert.equal(capabilityForAction('market','alert_analyze'),'AI-P04-04');
 const id='AI-P10-03';
 assert.match((await governedPrompt(stmt,1,id,'business-json')).prompt,/AI-P10-03 · v1/);
 assert.equal((await governedPrompt(stmt,1,'AI-P11-01','test')).ok,false);
 assert.equal((await governedPrompt(stmt,1,'','test')).ok,false);
 const form=(version,enabled,instruction)=>new URLSearchParams({id,version,enabled,instruction});
 assert.ok((await saveCapability(stmt,1,form(1,0,'测试'))).redirect);
 assert.equal((await governedPrompt(stmt,1,id,'business-json')).ok,false);
 assert.equal((await saveCapability(stmt,1,form(1,1,''))).status,409);
 assert.ok((await saveCapability(stmt,1,form(2,1,'<script>规则</script>'))).redirect);
 const g=await governedPrompt(stmt,1,id,'business-json');assert.equal(g.version,3);assert.match(g.prompt,/规则/);assert.match(g.prompt,/business-json/);
 const html=await renderCapabilities(stmt,1,new URL('https://test/ai/capabilities?stage=P10&id='+id));
 assert.match(html,/AI-P10-03/);assert.match(html,/&lt;script&gt;规则&lt;\/script&gt;/);assert.doesNotMatch(html,/<script>规则/);
 assert.ok((await saveCapability(stmt,1,form(3,1,'<script>规则</script>'))).redirect);
 assert.equal(db.prepare('SELECT count(*) n FROM ai_capability_versions').get().n,2);
});

test('global request settings retain exact operator limits and apply to each provider without clipping',async()=>{
 const db=new DatabaseSync(':memory:');
 for(const m of ['0001_admin.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+m,import.meta.url),'utf8'));
 db.exec('INSERT INTO admin(id) VALUES(1)');
 const stmt=(sql,...args)=>{const s=db.prepare(sql);return {first:async()=>s.get(...args),all:async()=>({results:s.all(...args)}),run:async()=>({meta:s.run(...args)})}};
 const f=(input_chars,output_tokens)=>new URLSearchParams({input_chars,output_tokens});
 assert.ok((await saveAiRequestLimits(stmt,1,f('250000','50000'))).redirect);
 const p=await governedPrompt(stmt,1,'AI-P10-03','测试');assert.deepEqual(p.limits,{inputChars:250000,outputTokens:50000});
 for(const [provider,key] of [['火山方舟','max_output_tokens'],['OpenAI','max_completion_tokens'],['DeepSeek','max_tokens']]){
  const payload=provider==='火山方舟'?{input:[{content:[{text:'测试'}]}]}:{messages:[{content:'测试'}]};
  assert.equal(applyAiRequestLimits(payload,p.limits,provider).ok,true);assert.equal(payload[key],50000);
  assert.equal(applyAiRequestLimits(payload,{inputChars:1,outputTokens:100},provider).code,'input_limit');
  assert.equal(applyAiRequestLimits(payload,{inputChars:0,outputTokens:0},provider).ok,true);assert.equal(Object.hasOwn(payload,key),false);
 }
 assert.equal((await saveAiRequestLimits(stmt,1,f('-1','4'))).status,400);
 assert.equal((await saveAiRequestLimits(stmt,1,f('1','1.5'))).status,400);
 assert.match(await renderCapabilities(stmt,1,new URL('https://test/ai/capabilities')),/value="50000"/);
 db.close();
});
