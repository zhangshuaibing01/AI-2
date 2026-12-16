import worker from '../src/worker.mjs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const db = new DatabaseSync(':memory:');
const migration = readFileSync(new URL('../migrations/0001_admin.sql', import.meta.url),'utf8');
db.exec(migration);
db.exec(migration);
db.exec(readFileSync(new URL('../migrations/0002_tasks.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0003_connections.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0004_models.sql', import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}},batch(stmts){return stmts.map(s=>s.run())}};
const origin='https://ai-2.sorilo-uk.com';
const master=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const req=(p,body,cookie='')=>worker.fetch(new Request(origin+p,{method:body?'POST':'GET',headers:{Origin:origin,Cookie:cookie},body:body&&new URLSearchParams(body)}),{DB,CONNECTION_MASTER_KEY:master});
const code='fixture';const password='fixture-password-test';const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))).toString('hex');
db.prepare('INSERT INTO admin(id,setup_hash,setup_until) VALUES(1,?,unixepoch()+300)').run(hash);
assert.equal((await req('/api/session')).status,401);
assert.equal((await req('/activate',{code,password})).status,303);
assert.equal((await req('/activate',{code,password})).status,403);
assert.equal((await req('/login',{password:'incorrect-password'})).status,401);
const result=await req('/login',{password});assert.equal(result.status,303);
const cookie=result.headers.get('set-cookie').split(';')[0];
assert.equal((await req('/api/session',null,cookie)).status,200);
assert.equal((await req('/workspace',null,cookie)).status,200);
for (const path of ['/workspace','/products','/products/plan','/products/market','/products/keywords-ads','/products/price-profit','/products/inventory','/products/records','/products/tasks','/tasks','/knowledge','/ai','/integrations']) {
  assert.equal((await req(path)).status,303);
  const page = await req(path,null,cookie);
  assert.equal(page.status,200);
  assert.match(await page.text(),/主导航/);
}
const id=crypto.randomUUID();
const task={id,action:'create',title:'测试任务',instructions:'核对库存',priority:'3',day:new Date().toISOString().slice(0,10)};
for(let i=0;i<2;i++) assert.equal((await req('/workspace/tasks',task,cookie)).status,303);
assert.equal(db.prepare('SELECT count(*) AS n FROM tasks').get().n,1);
assert.match(await (await req('/workspace',null,cookie)).text(),/核对库存/);
for(const from of ['pending','active']) assert.equal((await req('/workspace/tasks',{action:'advance',id,from},cookie)).status,303);
assert.match(await (await req('/tasks/queue?filter=done',null,cookie)).text(),/测试任务/);
assert.doesNotMatch(await (await req('/workspace',null,cookie)).text(),/核对库存/);
const upstream=globalThis.fetch;
const methods=[];
globalThis.fetch=async (url,options)=>{
  assert.equal(options.redirect,'manual');
  const rpc=JSON.parse(options.body);
  methods.push(rpc.method);
  if (!rpc.id) return new Response(null,{status:202});
  const result=rpc.id===1 ? {protocolVersion:'2025-03-26',capabilities:{tools:{}}} : {tools:[{name:'shop_list'}]};
  return Response.json({jsonrpc:'2.0',id:rpc.id,result});
};
try {
  const fields={name:'接口测试',address:'https://mcp.lingxing.com/test',key:'fixture-mcp-key'};
  assert.equal((await req('/integrations/connections',fields,cookie)).status,303);
  assert.deepEqual(methods,['initialize','notifications/initialized','tools/list']);
  const saved=db.prepare('SELECT * FROM mcp_connections').get();
  assert.equal(saved.tool_count,1);
  assert.ok(!saved.encrypted_config.includes(fields.key));
  assert.match(await (await req('/integrations',null,cookie)).text(),/接口测试/);
  globalThis.fetch=async()=>new Response(null,{status:401});
  assert.equal((await req('/integrations/connections',fields,cookie)).status,400);
  assert.equal(db.prepare('SELECT encrypted_config FROM mcp_connections').get().encrypted_config,saved.encrypted_config);
} finally {globalThis.fetch=upstream;}
try {
  globalThis.fetch=async (address,opts)=>{
    assert.equal(address,'https://api.openai.com/v1/chat/completions');
    assert.equal(JSON.parse(opts.body).model,'gpt-4o-mini');
    return Response.json({choices:[{message:{content:'OK'}}]});
  };
  const model={model:'gpt-4o-mini',key:'fixture-model-key'};
  assert.equal((await req('/ai/connections',model,cookie)).status,303);
  const stored=db.prepare('SELECT encrypted_config FROM model_connections').get().encrypted_config;
  assert.ok(!stored.includes(model.key));
  assert.match(await (await req('/ai',null,cookie)).text(),/已通过文本调用验证/);
  globalThis.fetch=async()=>new Response(null,{status:401});
  assert.equal((await req('/ai/connections',model,cookie)).status,400);
  assert.equal(db.prepare('SELECT encrypted_config FROM model_connections').get().encrypted_config,stored);
} finally { globalThis.fetch=upstream; }
try {
  let calls=0;
  globalThis.fetch=async (address,opts)=>{
    calls++;
    assert.equal(address,'https://ark.cn-beijing.volces.com/api/v3/responses');
    assert.equal(opts.headers.Authorization,'Bearer fixture-ark-key');
    const body=JSON.parse(opts.body);
    assert.equal(body.model,'ep-test-endpoint');
    assert.equal(body.stream,false);
    assert.deepEqual(body.thinking,{type:'disabled'});
    assert.equal(body.max_output_tokens,256);
    assert.deepEqual(body.input,[{role:'user',content:[{type:'input_text',text:'Reply OK.'}]}]);
    return Response.json({output:[{type:'reasoning',summary:[]},{type:'message',role:'assistant',content:[{type:'output_text',text:'OK'}]}]});
  };
  const fields={platform:'ark',model:'api-key-example',key:'fixture-ark-key'};
  assert.equal((await req('/ai/connections',fields,cookie)).status,400);
  assert.equal(calls,0);
  fields.model='ep-test-endpoint';
  assert.equal((await req('/ai/connections',fields,cookie)).status,303);
  assert.equal(calls,1);
  assert.equal(db.prepare("SELECT provider FROM model_connections WHERE model=?").get(fields.model).provider,'火山方舟');
} finally { globalThis.fetch=upstream; }
assert.equal((await req('/logout',{},cookie)).status,303);
assert.equal((await req('/api/session',null,cookie)).status,401);
console.log('passed');
