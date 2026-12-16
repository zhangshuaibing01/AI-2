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
db.exec(readFileSync(new URL('../migrations/0005_task_fields.sql', import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}},batch(stmts){return stmts.map(s=>s.run())}};
const origin='https://ai-2.sorilo-uk.com';
const master=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const req=(p,body,cookie='')=>worker.fetch(new Request(origin+p,{method:body?'POST':'GET',headers:{Origin:origin,Cookie:cookie},body:body&&new URLSearchParams(body)}),{DB,CONNECTION_MASTER_KEY:master});
const jsonReq=(p,body,cookie='')=>worker.fetch(new Request(origin+p,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),{DB,CONNECTION_MASTER_KEY:master});
const code='fixture';const password='fixture-password-test';const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))).toString('hex');
db.prepare('INSERT INTO admin(id,setup_hash,setup_until) VALUES(1,?,unixepoch()+300)').run(hash);
assert.equal((await req('/api/session')).status,401);
const anonymousSettings=await req('/settings');
assert.equal(anonymousSettings.status,303);
assert.equal(new URL(anonymousSettings.headers.get('location'),origin).pathname,'/login');
assert.equal(new URL(anonymousSettings.headers.get('location'),origin).searchParams.get('next'),'/settings');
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
const workspaceHtml=await (await req('/workspace',null,cookie)).text();
assert.match(workspaceHtml,/class="nav-item" href="\/workspace" aria-current="page"/);
for (const href of ['/workspace','/products','/tasks','/knowledge','/ai','/integrations']) assert.match(workspaceHtml,new RegExp('class="nav-item" href="'+href+'"'));
assert.match(workspaceHtml,/class="nav-icon"/);
assert.match(workspaceHtml,/href="\/settings"/);
assert.match(workspaceHtml,/id="nav-drawer-toggle"/);
assert.match(workspaceHtml,/class="account-menu"/);
assert.match(workspaceHtml,/action="\/nav\/toggle"/);
assert.match(workspaceHtml,/接口状态：未配置/);
assert.match(workspaceHtml,/当前查看范围未建立/);
assert.match(workspaceHtml,/class="scope-menu"/);
assert.match(workspaceHtml,/id="create-task-dialog"/);
assert.match(workspaceHtml,/data-open-task/);
assert.match(workspaceHtml,/保存草稿/);
assert.match(workspaceHtml,/AI 辅助解析（W06）/);
assert.match(workspaceHtml,/尚未连接可用 AI 模型/);
assert.match(workspaceHtml,/未接入/);
const noModelAnalysis=await jsonReq('/workspace/tasks/analyze',{title:'测试任务',instructions:'核对库存'},cookie);
assert.equal(noModelAnalysis.status,200);
assert.equal((await noModelAnalysis.json()).ok,false);
const draftId=crypto.randomUUID();
const draftSave=await req('/workspace/tasks',{id:draftId,action:'save_draft',title:'草稿标题',instructions:'草稿要求',priority:'2',day:new Date().toISOString().slice(0,10),executor:'program'},cookie);
assert.equal(draftSave.status,303);
assert.match(draftSave.headers.get('location'),/draft=/);
assert.equal(db.prepare('SELECT count(*) AS n FROM task_drafts').get().n,1);
const draftHtml=await (await req('/workspace?draft='+draftId+'&saved=1',null,cookie)).text();
assert.match(draftHtml,/编辑任务草稿/);
assert.match(draftHtml,/草稿已保存/);
assert.match(draftHtml,/data-autoopen="true"/);
assert.match(draftHtml,/草稿标题/);
assert.equal((await req('/workspace/tasks',{id:draftId,action:'delete_draft'},cookie)).status,303);
assert.equal(db.prepare('SELECT count(*) AS n FROM task_drafts').get().n,0);
const settingsRes=await req('/settings',null,cookie);
assert.equal(settingsRes.status,200);
const settingsHtml=await settingsRes.text();
for (const text of ['系统设置','个人信息','安全设置','账号与权限','导航显示']) assert.match(settingsHtml,new RegExp(text));
let toggle=await req('/nav/toggle',{next:'/workspace'},cookie);
assert.equal(toggle.status,303);
assert.equal(new URL(toggle.headers.get('location'),origin).pathname,'/workspace');
assert.match(toggle.headers.get('set-cookie'),/ai2_nav=collapsed/);
const collapsedCookie=cookie+'; ai2_nav=collapsed';
const collapsedHtml=await (await req('/workspace',null,collapsedCookie)).text();
assert.match(collapsedHtml,/class="nav-collapsed"/);
assert.match(collapsedHtml,/sidebar is-collapsed/);
const restored=await req('/nav/toggle',{next:'//evil.example'},collapsedCookie);
assert.equal(restored.status,303);
const restoredUrl=new URL(restored.headers.get('location'),origin);
assert.equal(restoredUrl.origin,origin);
assert.equal(restoredUrl.pathname,'/workspace');
assert.match(restored.headers.get('set-cookie'),/ai2_nav=;.*Max-Age=0/);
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
  {
    const scopeFetch=globalThis.fetch;
    let calls=0;
    globalThis.fetch=async(address,opts)=>{
      calls++;
      assert.equal(address,'https://mcp.lingxing.com/test');
      const rpc=JSON.parse(opts.body);
      if(!rpc.id) return new Response(null,{status:202});
      if(rpc.method==='initialize') return Response.json({jsonrpc:'2.0',id:rpc.id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}}}});
      if(rpc.method==='tools/call'){
        assert.equal(rpc.params.name,'action');
        assert.equal(rpc.params.arguments.toolId,'erp_listing');
        assert.equal(rpc.params.arguments.params.principal_uids,'10875965');
        assert.equal(rpc.params.arguments.params.mids,'1');
        const payload={code:1,success:true,data:{data:{total:4,list:[
          {store_id:6366,seller_name:'张鹏北美-US',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:'10875965'},
          {store_id:6366,seller_name:'张鹏北美-US',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'杨钊,张帅兵',principal_uids:'10875965,123'},
          {store_id:11846,seller_name:'香港北美-US',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵,杨钊',principal_uids:'10875965,123'},
          {store_id:9999,seller_name:'非美国站',marketplace_id:'ATVPDKIKX0DER',mid:2,principal_realname:'张帅兵',principal_uids:'10875965'}
        ]}}};
        return Response.json({jsonrpc:'2.0',id:rpc.id,result:{content:[{type:'text',text:JSON.stringify(payload)}]}});
      }
      throw Error('unexpected method');
    };
    try {
      const chrome=await (await req('/workspace',null,cookie)).text();
      assert.match(chrome,/全部美国站店铺/);
      assert.match(chrome,/张鹏北美-US/);
      assert.match(chrome,/香港北美-US/);
      assert.match(chrome,/2 条链接/);
      assert.match(chrome,/接口状态：未配置或待验证/);
      assert.match(chrome,/美国站店铺 2 个 \/ 链接 3 条/);
      assert.match(chrome,/data-target="customer-options"/);
      assert.match(chrome,/data-target="store-options"/);
      assert.match(chrome,/type="search"/);
      const pick=await req('/workspace/scope',{next:'/workspace',customer:'10875965',store:'11846'},cookie);
      assert.equal(pick.status,303);
      const cookies=pick.headers.getSetCookie().join('; ');
      assert.match(cookies,/ai2_customer=10875965/);
      assert.match(cookies,/ai2_store=11846/);
      const scopedCookie=cookie+'; ai2_customer=10875965; ai2_store=11846';
      const scopedHtml=await (await req('/workspace',null,scopedCookie)).text();
      assert.match(scopedHtml,/当前查看范围：张帅兵 · 香港北美-US/);
      assert.equal((await req('/workspace/scope',{next:'/workspace',customer:'10875965',store:'9999'},cookie)).status,403);
      const badNext=await req('/workspace/scope',{next:'//evil.example',customer:'10875965',store:'all'},cookie);
      assert.equal(badNext.status,303);
      assert.equal(new URL(badNext.headers.get('location'),origin).pathname,'/workspace');
      const before=calls;
      assert.equal((await req('/workspace/scope/sync',{next:'/workspace'},cookie)).status,303);
      assert.ok(calls>before);
      const wsRes=await req('/workspace',null,cookie);
      assert.match(wsRes.headers.get('Content-Security-Policy'),/script-src 'nonce-[0-9a-f-]+'/);
      assert.match(wsRes.headers.get('Content-Security-Policy'),/connect-src 'self'/);
      const scopedTaskId=crypto.randomUUID();
      const badStore=await req('/workspace/tasks',{id:scopedTaskId,action:'create',title:'越权任务',instructions:'不可创建',priority:'1',day:new Date().toISOString().slice(0,10),customer_id:'10875965',store_id:'9999',executor:'human'},cookie);
      assert.equal(badStore.status,400);
      assert.match(await badStore.text(),/所选店铺不在当前授权范围/);
      assert.equal(db.prepare('SELECT count(*) AS n FROM tasks WHERE id=?').get(scopedTaskId).n,0);
      const badCustomer=await req('/workspace/tasks',{id:scopedTaskId,action:'create',title:'越权客户',instructions:'不可创建',priority:'1',day:new Date().toISOString().slice(0,10),customer_id:'other',store_id:'all',executor:'human'},cookie);
      assert.equal(badCustomer.status,400);
      assert.match(await badCustomer.text(),/所选客户不在当前授权范围/);
      const scopedTask={id:scopedTaskId,action:'create',title:'美国站运营任务',instructions:'检查重点链接',priority:'2',day:new Date().toISOString().slice(0,10),customer_id:'10875965',store_id:'11846',executor:'ai',analysis:JSON.stringify({goal:'检查链接',breakdown:['检查'],gaps:['未接入执行权限']})};
      assert.equal((await req('/workspace/tasks',scopedTask,cookie)).status,303);
      const savedTask=db.prepare('SELECT * FROM tasks WHERE id=?').get(scopedTaskId);
      assert.equal(savedTask.customer_name,'张帅兵');
      assert.equal(savedTask.store_id,'11846');
      assert.equal(savedTask.store_name,'香港北美-US');
      assert.equal(savedTask.executor,'ai');
      assert.match(savedTask.analysis_json,/检查链接/);
      const completedScoped=await req('/workspace/tasks',scopedTask,cookie);
      assert.equal(completedScoped.status,303);
      assert.equal(db.prepare('SELECT count(*) AS n FROM tasks WHERE id=?').get(scopedTaskId).n,1);
    } finally { globalThis.fetch=scopeFetch; }
  }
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
try {
  let analyzeCalls=0;
  globalThis.fetch=async (address,opts)=>{
    analyzeCalls++;
    assert.equal(address,'https://ark.cn-beijing.volces.com/api/v3/responses');
    assert.equal(opts.headers.Authorization,'Bearer fixture-ark-key');
    const body=JSON.parse(opts.body);
    assert.equal(body.model,'ep-test-endpoint');
    assert.equal(body.stream,false);
    assert.equal(body.max_output_tokens,1200);
    assert.match(body.input[0].content[0].text,/美国站运营任务/);
    return Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n{"goal":"检查美国站重点链接","breakdown":["核对链接状态","整理问题清单"],"data_needs":["领星美国站 Listing 数据（已接入）","广告数据（未接入）"],"knowledge":["亚马逊 Listing 运营基础"],"conditions":["仅限张帅兵负责的美国站链接"],"outputs":["问题链接清单"],"gaps":["未接入广告数据与外部写入权限"]}\n```'}]}]});
  };
  const analysisRes=await jsonReq('/workspace/tasks/analyze',{title:'美国站运营任务',instructions:'检查重点链接',priority:2,day:new Date().toISOString().slice(0,10),executor:'ai',customer_name:'张帅兵',store_name:'全部美国站店铺'},cookie);
  assert.equal(analysisRes.status,200);
  const analysisBody=await analysisRes.json();
  assert.equal(analysisBody.ok,true);
  assert.equal(analysisBody.analysis.goal,'检查美国站重点链接');
  assert.deepEqual(analysisBody.analysis.breakdown,['核对链接状态','整理问题清单']);
  assert.match(analysisBody.analysis.gaps[0],/外部写入权限/);
  assert.equal(analyzeCalls,1);
} finally { globalThis.fetch=upstream; }
assert.equal((await req('/logout',{},cookie)).status,303);
assert.equal((await req('/api/session',null,cookie)).status,401);
console.log('passed');
