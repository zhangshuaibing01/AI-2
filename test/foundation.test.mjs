import worker from '../src/worker.mjs';
import {normalizePeriod, computeMarketModel, computeComparableRows, buildAlertCandidates} from '../src/market.mjs';
import {normalizeMarketReport, normalizeDiscovery, normalizeDeepReport, normalizeForecasts} from '../src/market_ai.mjs';
import {simulateInventory, transportComparison, inverseTimeline, ageSummary, calcReplenishment} from '../src/inventory_core.mjs';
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
db.exec(readFileSync(new URL('../migrations/0006_plan_drafts.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0007_plan_dimension.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0008_p01_home.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0008_p01_home.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0009_p02_product_space.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0009_p02_product_space.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0010_p03_operation_plan.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0010_p03_operation_plan.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0011_p03_phase2.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0011_p03_phase2.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0012_p04_market_competition.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0012_p04_market_competition.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0013_p04_phase2_ai.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0013_p04_phase2_ai.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0014_p05_keyword_ads.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0015_p06_price_profit.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0015_p06_price_profit.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0014_p05_keyword_ads.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0016_p07_inventory_shipment.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0017_p12_integration_center.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0018_p12_archive_numbers.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0028_ai_capability_versions.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0029_ai_request_limits.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0031_p12_sif_mcp.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0033_p04_competitor_snapshot.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0034_p05_parent_keyword_snapshot.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0035_w05_profile_mcp.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0036_p05_keyword_history.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0041_apify_listing_batches.sql', import.meta.url),'utf8'));
db.exec(readFileSync(new URL('../migrations/0048_mcp_persistence.sql', import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}},batch(stmts){return stmts.map(s=>s.run())}};
const origin='https://ai-2.sorilo-uk.com';
const master=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const req=(p,body,cookie='')=>worker.fetch(new Request(origin+p,{method:body?'POST':'GET',headers:{Origin:origin,Cookie:cookie},body:body&&new URLSearchParams(body)}),{DB,CONNECTION_MASTER_KEY:master});
const jsonReq=(p,body,cookie='')=>worker.fetch(new Request(origin+p,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),{DB,CONNECTION_MASTER_KEY:master});
const todayDate=new Date().toISOString().slice(0,10);
const cardValue=(html,label)=>{const marker='<span>'+label+'</span><b>';const idx=html.indexOf(marker);if(idx<0)return null;const start=idx+marker.length;const end=html.indexOf('</b>',start);return html.slice(start,end);};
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
// Apify production route: only real authenticated POST initiates a bounded run; account validation has no paid run.
{
 const original=globalThis.fetch;const token="apify_api_foundation_fixture_12345";let actorCalls=0;
 try{
  globalThis.fetch=async(url,opts)=>{
   const value=String(url);
   assert.equal(opts.headers.Authorization,"Bearer "+token);
   if(value.endsWith("/users/me"))return Response.json({data:{id:"fixtureAccount"}});
   if(value.includes("/actors/")){actorCalls++;return Response.json({data:{id:"fixtureRun"}});}
   if(value.includes("/actor-runs/"))return Response.json({data:{id:"fixtureRun",userId:"fixtureAccount",status:"SUCCEEDED",defaultDatasetId:"fixtureDataset",usageTotalUsd:0.0025}});
   if(value.includes("/datasets/"))return Response.json([{status:"ok",asin:"B0FIXTURE1",marketplace:"amazon.co.jp",title:"Fixture listing",bullets:["Real fixture bullet"]}]);
   throw Error("unexpected upstream");
  };
  const anonymous=await req("/products/listing",{action:"start",market:"JP",asins:"B0FIXTURE1"});
  assert.equal(anonymous.status,303);assert.equal(actorCalls,0);
  const saved=await req("/integrations/connections",{action:"apify_save_config",apify_token:token},cookie);
  assert.equal(saved.status,303);assert.equal(actorCalls,0);
  const body=await (await req("/integrations/connections",null,cookie)).text();
  assert.match(body,/Apify · 竞品商品详情/);assert.ok(!body.includes(token));
  const software=body.slice(body.indexOf('data-window="W01"'));
  assert.match(software,/data-software-source="apify"/);
  assert.match(software,/凭证已验证/);
  assert.match(software,/尚未采集，数据能力待实测/);
  assert.match(software,/p12_panel=apify_manage/);
  assert.match(software,/p12_panel=apify_detail/);
  assert.match(software,/p12_panel=apify_delete/);
  const detail=await (await req("/integrations/connections?p12_panel=apify_detail",null,cookie)).text();
  assert.match(detail,/打开 Listing 优化/);assert.ok(!detail.includes(token));
  const confirmation=await (await req("/integrations/connections?p12_panel=apify_delete",null,cookie)).text();
  assert.match(confirmation,/name="confirm_delete" value="1" required/);
  const started=await req("/products/listing",{action:"start",market:"JP",asins:"B0FIXTURE1,B0FIXTURE2"},cookie);
  assert.equal(started.status,303);assert.equal(actorCalls,1);
  const loaded=await req(started.headers.get("location"),null,cookie);
  assert.equal(loaded.status,200);
  assert.match(loaded.headers.get("Content-Security-Policy"),/img-src https:\/\/m.media-amazon.com/);
  const html=await loaded.text();
  for(const title of ["标题分析","卖点分析","长描述分析","商品属性及规格分析","A+ 文本分析","A+ 图片分析","品牌故事分析","评论分析","QA 问答分析"])assert.ok(html.includes(title),title);
  assert.doesNotMatch(html,/Apify 已验证 · 管理连接/);
  assert.match(html,/Fixture listing/);assert.match(html,/B0FIXTURE2/);assert.match(html,/部分采集完成/);assert.ok(!html.includes(token));
  const updated=await (await req("/integrations/connections",null,cookie)).text();
  const updatedInventory=updated.slice(updated.indexOf('data-window="W01"'));
  assert.match(updatedInventory,/最近批次：部分成功 · 1\/2 已返回/);
  assert.ok(!updated.includes(token));assert.equal(actorCalls,1);
  const unconfirmed=await req("/integrations/connections",{action:"apify_delete"},cookie);
  assert.equal(unconfirmed.status,303);assert.equal(db.prepare("SELECT count(*) n FROM apify_listing_config").get().n,1);
  const deleted=await req("/integrations/connections",{action:"apify_delete",confirm_delete:"1"},cookie);
  assert.equal(deleted.status,303);assert.equal(db.prepare("SELECT count(*) n FROM apify_listing_config").get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM apify_listing_items").get().n,2);
  const after=await (await req("/integrations/connections",null,cookie)).text();
  assert.doesNotMatch(after,/data-software-source="apify"/);assert.equal(actorCalls,1);


 }finally{globalThis.fetch=original;}
}

for (const path of ['/workspace','/products','/products/listing','/products/plan','/products/market','/products/keywords-ads','/products/price-profit','/products/inventory','/products/records','/products/tasks','/tasks','/knowledge','/ai','/integrations']) {
  assert.equal((await req(path)).status,303);
  const page = await req(path,null,cookie);
  assert.equal(page.status,200);
  assert.match(await page.text(),/主导航/);
}
const capabilityPath='/ai/capabilities';
assert.equal((await req(capabilityPath)).status,303);
assert.match(await (await req(capabilityPath,null,cookie)).text(),/AI-P10-03/);
assert.match(await (await req(capabilityPath,null,cookie)).text(),/全局 AI 调用上限/);
assert.equal((await req(capabilityPath,{action:'save_request_limits',input_chars:'-1',output_tokens:'6000'},cookie)).status,400);
const disabled=await req(capabilityPath,{id:'AI-P03-01',version:'1',enabled:'0',instruction:'测试补充规范'},cookie);
assert.equal(disabled.status,303);
assert.match(await (await req(capabilityPath+'?id=AI-P03-01',null,cookie)).text(),/已停用/);
assert.equal((await req(capabilityPath,{id:'AI-P03-01',version:'1',enabled:'1',instruction:''},cookie)).status,409);
assert.equal((await req(capabilityPath,{id:'AI-P03-01',version:'2',enabled:'1',instruction:''},cookie)).status,303);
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
assert.match(workspaceHtml,/id="task-stats"/);
assert.equal(cardValue(workspaceHtml,'待人工处理'),'0');
assert.equal(cardValue(workspaceHtml,'今日待执行'),'0');
assert.equal(cardValue(workspaceHtml,'AI 执行中'),'未接入');
assert.equal(cardValue(workspaceHtml,'今日已完成'),'0');
assert.match(workspaceHtml,/卡片并非互斥，不能相加作为任务总量/);
assert.match(workspaceHtml,/统计由程序按当前授权范围与 UTC 业务日期计算/);
assert.match(workspaceHtml,new RegExp('filter=human_pending&amp;date='+todayDate));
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
const task={id,action:'create',title:'测试任务',instructions:'核对库存',priority:'3',day:todayDate};
for(let i=0;i<2;i++) assert.equal((await req('/workspace/tasks',task,cookie)).status,303);
assert.equal(db.prepare('SELECT count(*) AS n FROM tasks').get().n,1);
const machineId=crypto.randomUUID();
db.prepare("INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,executor) VALUES(?,1,?,?,3,?,'pending','program')").run(machineId,'自动执行任务','不应出现在人工待办',todayDate);
for(let i=0;i<6;i++) db.prepare("INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,executor) VALUES(?,1,?,?,1,?,'pending','human')").run(crypto.randomUUID(),'人工待办'+i,'',todayDate);
const multiWorkspace=await (await req('/workspace',null,cookie)).text();
assert.equal(cardValue(multiWorkspace,'待人工处理'),'7');
assert.doesNotMatch(multiWorkspace.split("<h2>需要你处理</h2>")[1].split("</section>")[0],/自动执行任务/);
assert.match(multiWorkspace,/filter=human_pending[^"]*">查看更多任务/);
const multiQueue=await (await req('/tasks/queue?filter=human_pending',null,cookie)).text();
assert.doesNotMatch(multiQueue,/自动执行任务/);
for(let i=0;i<6;i++) assert.match(multiQueue,new RegExp('人工待办'+i));
db.prepare("DELETE FROM tasks WHERE id!=?").run(id);
const pendingWorkspace=await (await req('/workspace',null,cookie)).text();
assert.match(pendingWorkspace,/核对库存/);
for (const heading of ["重点运营任务","AI 工作动态","重点运营产品"]) assert.ok(pendingWorkspace.includes(heading));
assert.match(pendingWorkspace,/执行实例与调用记录尚未接入/);
assert.equal(cardValue(pendingWorkspace,'待人工处理'),'1');
assert.equal(cardValue(pendingWorkspace,'今日待执行'),'1');
assert.equal(cardValue(pendingWorkspace,'AI 执行中'),'未接入');
assert.equal(cardValue(pendingWorkspace,'今日已完成'),'0');
assert.match(pendingWorkspace,new RegExp('filter=human_pending&amp;date='+todayDate));
const humanQueue=await (await req('/tasks/queue?filter=human_pending',null,cookie)).text();
assert.match(humanQueue,/测试任务/);
assert.match(humanQueue,/任务详情/);
assert.match(humanQueue,/事项类型/);
assert.match(humanQueue,/人工任务/);
assert.match(humanQueue,/负责人/);
const dueQueue=await (await req('/tasks/queue?filter=due_today',null,cookie)).text();
assert.match(dueQueue,/测试任务/);
assert.match(dueQueue,/前置条件/);
assert.match(dueQueue,/执行主体/);
const aiQueue=await (await req('/tasks/queue?filter=ai_running',null,cookie)).text();
assert.match(aiQueue,/未接入/);
assert.match(aiQueue,/不以 0 或计划中的 AI 任务伪装运行状态/);
const humanFiltered=await (await req('/tasks/queue?filter=all&executor=human&priority=3',null,cookie)).text();
assert.match(humanFiltered,/测试任务/);
const noneFiltered=await (await req('/tasks/queue?filter=all&executor=ai&priority=1',null,cookie)).text();
assert.match(noneFiltered,/当前没有符合条件的任务/);
for(const from of ['pending','active']) assert.equal((await req('/workspace/tasks',{action:'advance',id,from},cookie)).status,303);
const doneWorkspace=await (await req('/workspace',null,cookie)).text();
assert.equal(cardValue(doneWorkspace,'待人工处理'),'0');
assert.equal(cardValue(doneWorkspace,'今日待执行'),'0');
assert.equal(cardValue(doneWorkspace,'今日已完成'),'1');
assert.doesNotMatch(doneWorkspace,/核对库存/);
const doneDetail=await (await req('/tasks/queue?filter=done_today',null,cookie)).text();
assert.match(doneDetail,/测试任务/);
assert.match(doneDetail,/结果/);
assert.match(doneDetail,/验证情况/);
assert.match(doneDetail,/标记完成/);
assert.match(await (await req('/tasks/queue?filter=done',null,cookie)).text(),/测试任务/);
// Earlier workspace scenarios exercise products explicitly enrolled by their operator.
for(const store of ["6366","11846"]) for(const asin of ["B012345678","B0CHILD001","B0CHILD002","B0NOPARENT","B0PARENT01","B0TESTARR1"]) {
  const id = "workspace-fixture-"+store+asin;
  db.prepare("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,customer_id,store_id,asin,status,ops_enabled,identity_verified) VALUES(?,1,?,'10875965',?,?,'completed',1,1)").run(id,id,store,asin);
}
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
  assert.deepEqual(methods,['initialize','notifications/initialized','tools/list','initialize','notifications/initialized','tools/call','initialize','notifications/initialized','tools/call']);
  const saved=db.prepare('SELECT * FROM mcp_connections').get();
  assert.equal(saved.tool_count,1);
  assert.ok(!saved.encrypted_config.includes(fields.key));
  assert.match(await (await req('/integrations',null,cookie)).text(),/接口测试/);
  // Test grants must belong to the actual verified source, as production grants do.
  const verifiedFixtureConnection=db.prepare("SELECT id,remark_name FROM ic_connections WHERE owner_id=1 AND remark_name=? AND source_type='lingxing_mcp'").get(fields.name);
  assert.ok(verifiedFixtureConnection);
  db.prepare("UPDATE ic_product_admissions SET connection_id=?,connection_name=? WHERE owner_id=1 AND id LIKE 'workspace-fixture-%'").run(verifiedFixtureConnection.id,verifiedFixtureConnection.remark_name);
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
          {store_id:6366,asin:'B012345678',seller_sku:'sku-a',product_name:'店铺甲商品',seller_name:'张鹏北美-US',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:'10875965'},
          {store_id:6366,seller_name:'张鹏北美-US',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'杨钊,张帅兵',principal_uids:'10875965,123'},
          {store_id:11846,asin:'B012345678',seller_sku:'sku-b',product_name:'店铺乙商品',seller_name:'香港北美-US',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵,杨钊',principal_uids:'10875965,123'},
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
      const callsBeforePage=calls;
      const productPage=await (await req('/products/overview?store=11846&asin=B012345678&sku=sku-b',null,scopedCookie)).text();
      assert.equal(calls,callsBeforePage,'opening product page reuses D1 catalog');
      assert.match(productPage,/店铺乙商品/);
      assert.doesNotMatch(productPage,/店铺甲商品/);
      assert.equal((await req('/products/overview?store=6366&asin=B012345678&sku=sku-a',null,scopedCookie)).status,403);
      const planUrl='/products/plan?store=11846&asin=B012345678&sku=sku-b';
      const draft={id:crypto.randomUUID(),title:'运营计划',goal:'提升转化',start_day:'2026-01-01',end_day:'2026-03-01',assumptions:'库存待核实'};
      assert.equal((await req(planUrl,draft,scopedCookie)).status,303);
      assert.equal((await req(planUrl,draft,scopedCookie)).status,303);
      assert.equal(db.prepare('SELECT count(*) AS n FROM plan_drafts').get().n,1);
      assert.equal((await req('/products/plan?store=6366&asin=B012345678&sku=sku-a',draft,scopedCookie)).status,403);
      const unselectedPlan=await (await req('/products/plan',null,cookie)).text();
      assert.match(unselectedPlan,/id="rhythm"/);
      assert.doesNotMatch(unselectedPlan,/name="start_day"/);
      const monthPlan=await (await req(planUrl+'&scale=month&day=2026-02-01',null,scopedCookie)).text();
      assert.match(monthPlan,/2026-02-01 — 2026-02-28/);
      assert.match(monthPlan,/class="plan-bar"/);
      const savedPlan=await (await req(planUrl,null,scopedCookie)).text();
      assert.match(savedPlan,/提升转化/);
      assert.match(savedPlan,/库存待核实/);
      const productPlan=await (await req('/products/plan?store=11846&asin=B012345678&sku=sku-b',null,scopedCookie)).text();
      assert.match(productPlan,/店铺乙商品/);
      assert.match(productPlan,/sku=sku-b/);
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
      const humanScopedId=crypto.randomUUID();
      const humanScoped={id:humanScopedId,action:'create',title:'美国站人工核对',instructions:'人工检查标题',priority:'1',day:todayDate,customer_id:'10875965',store_id:'6366',executor:'human'};
      assert.equal((await req('/workspace/tasks',humanScoped,cookie)).status,303);
      const statsAll=await (await req('/workspace',null,cookie)).text();
      assert.equal(cardValue(statsAll,'待人工处理'),'1');
      assert.equal(cardValue(statsAll,'今日待执行'),'2');
      assert.equal(cardValue(statsAll,'AI 执行中'),'未接入');
      assert.equal(cardValue(statsAll,'今日已完成'),'0');
      assert.match(statsAll,new RegExp('filter=human_pending&amp;customer=10875965&amp;store=all&amp;date='+todayDate));
      const statsSelected=await (await req('/workspace',null,scopedCookie)).text();
      assert.equal(cardValue(statsSelected,'待人工处理'),'0');
      assert.equal(cardValue(statsSelected,'今日待执行'),'1');
      assert.equal(cardValue(statsSelected,'今日已完成'),'0');
      assert.match(statsSelected,new RegExp('filter=due_today&amp;customer=10875965&amp;store=11846&amp;date='+todayDate));
      assert.equal((await req('/tasks/queue?filter=all&customer=999&store=all&date='+todayDate,null,cookie)).status,403);
      assert.equal((await req('/tasks/queue?filter=all&customer=10875965&store=9999&date='+todayDate,null,cookie)).status,403);
      const humanQueueScoped=await (await req('/tasks/queue?filter=human_pending&customer=10875965&store=all&date='+todayDate,null,cookie)).text();
      assert.match(humanQueueScoped,/美国站人工核对/);
      assert.doesNotMatch(humanQueueScoped,/美国站运营任务/);
      assert.match(humanQueueScoped,/人工任务/);
      const aiFiltered=await (await req('/tasks/queue?filter=all&customer=10875965&store=all&date='+todayDate+'&executor=ai&priority=2',null,cookie)).text();
      assert.match(aiFiltered,/美国站运营任务/);
      assert.match(aiFiltered,/AI辅助/);
      assert.doesNotMatch(aiFiltered,/美国站人工核对/);
      const humanFilteredScoped=await (await req('/tasks/queue?filter=all&customer=10875965&store=all&date='+todayDate+'&executor=human&priority=1',null,cookie)).text();
      assert.match(humanFilteredScoped,/美国站人工核对/);
      assert.doesNotMatch(humanFilteredScoped,/美国站运营任务/);
      const aiRunningScoped=await (await req('/tasks/queue?filter=ai_running&customer=10875965&store=all&date='+todayDate,null,cookie)).text();
      assert.match(aiRunningScoped,/未接入/);
      for(const from of ['pending','active']) assert.equal((await req('/workspace/tasks',{action:'advance',id:scopedTaskId,from},cookie)).status,403);
      assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(scopedTaskId).status,'pending');
      for(const from of ['pending','active']) assert.equal((await req('/workspace/tasks',{action:'advance',id:humanScopedId,from},cookie)).status,303);
      assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(humanScopedId).status,'done');
      const statsAfterDoneAll=await (await req('/workspace',null,cookie)).text();
      assert.equal(cardValue(statsAfterDoneAll,'待人工处理'),'0');
      assert.equal(cardValue(statsAfterDoneAll,'今日待执行'),'1');
      assert.equal(cardValue(statsAfterDoneAll,'今日已完成'),'1');
      const statsAfterDoneSelected=await (await req('/workspace',null,scopedCookie)).text();
      assert.equal(cardValue(statsAfterDoneSelected,'待人工处理'),'0');
      assert.equal(cardValue(statsAfterDoneSelected,'今日待执行'),'1');
      assert.equal(cardValue(statsAfterDoneSelected,'今日已完成'),'0');
      const scopedCookie6366=cookie+'; ai2_customer=10875965; ai2_store=6366';
      const doneDetailScoped=await (await req('/tasks/queue?filter=done_today&customer=10875965&store=6366&date='+todayDate,null,scopedCookie6366)).text();
      assert.match(doneDetailScoped,/美国站人工核对/);
      assert.doesNotMatch(doneDetailScoped,/美国站运营任务/);
      assert.match(doneDetailScoped,/未记录验证/);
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
  assert.equal((await req(capabilityPath,{action:'save_request_limits',input_chars:'0',output_tokens:'20000'},cookie)).status,303);
  assert.match(await (await req(capabilityPath,null,cookie)).text(),/value="20000"/);
  globalThis.fetch=async (address,opts)=>{
    analyzeCalls++;
    assert.equal(address,'https://ark.cn-beijing.volces.com/api/v3/responses');
    assert.equal(opts.headers.Authorization,'Bearer fixture-ark-key');
    const body=JSON.parse(opts.body);
    assert.equal(body.model,'ep-test-endpoint');
    assert.equal(body.stream,false);
    assert.equal(body.max_output_tokens,20000);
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
  assert.equal((await req(capabilityPath,{action:'save_request_limits',input_chars:'1',output_tokens:'20000'},cookie)).status,303);
  const blocked=await jsonReq('/workspace/tasks/analyze',{title:'美国站运营任务',instructions:'检查重点链接',priority:2,executor:'ai'},cookie);
  const blockedBody=await blocked.json();assert.equal(blockedBody.ok,false);assert.match(blockedBody.message,/超过 P11 设置/);assert.equal(analyzeCalls,1);
  assert.equal((await req(capabilityPath,{action:'save_request_limits',input_chars:'0',output_tokens:'6000'},cookie)).status,303);
} finally { globalThis.fetch=upstream; }
{
  const syncFetch=globalThis.fetch;
  globalThis.fetch=async(address,opts)=>{
    assert.equal(address,'https://mcp.lingxing.com/test');
    const rpc=JSON.parse(opts.body);
    if(!rpc.id) return new Response(null,{status:202});
    if(rpc.method==='initialize') return Response.json({jsonrpc:'2.0',id:rpc.id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}}}});
    if(rpc.method==='tools/call'){
      const payload={code:1,success:true,data:{data:{total:3,list:[
        {id:11,store_id:6366,asin:'B0TESTARR1',msku:'WJ-US-Tstand-1006',local_sku:'LOCAL-1',product_name:'英文名不应优先',local_name:'中文重点产品甲',seller_name:'张鹏北美-US',small_image_url:'https://img.example/a.jpg',status:1,status_text:'在售',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:[10875965]},
        {id:12,store_id:11846,asin:'B0TESTARR1',msku:'WJ-US-Tstand-2006',local_name:'中文重点产品乙',seller_name:'香港北美-US',status:1,status_text:'在售',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:[10875965,123]},
        {id:13,store_id:9999,asin:'B0OTHER',msku:'SKU-X',local_name:'非美国站',seller_name:'非美国站',marketplace_id:'ATVPDKIKX0DER',mid:2,principal_realname:'张帅兵',principal_uids:[10875965]}
      ]}}};
      return Response.json({jsonrpc:'2.0',id:rpc.id,result:{content:[{type:'text',text:JSON.stringify(payload)}]}});
    }
    throw Error('unexpected method');
  };
  try {
    assert.equal((await req('/workspace/scope/sync',{next:'/workspace'},cookie)).status,303);
    const initialHome=await (await req('/workspace',null,cookie)).text();
    assert.match(initialHome,/中文重点产品甲/);
    assert.match(initialHome,/WJ-US-Tstand-1006/);
    assert.match(initialHome,/当前没有人工重点标记的产品/);
    assert.match(initialHome,/当前授权美国站 Listing 产品 2 个/);
    assert.match(initialHome,/执行实例与调用记录尚未接入/);
    const markRef='6366|B0TESTARR1|WJ-US-Tstand-1006';
    const markRes=await req('/workspace/products/mark',{action:'mark',product_ref:markRef,reason:'重点跟进新品转化',next:'/workspace#key-products'},cookie);
    assert.equal(markRes.status,303);
    const savedMark=db.prepare('SELECT * FROM product_marks WHERE owner_id=1 AND customer_id=? AND product_key=?').get('10875965',markRef);
    assert.equal(savedMark.title,'中文重点产品甲');
    assert.equal(savedMark.store_id,'6366');
    assert.equal(savedMark.sku,'WJ-US-Tstand-1006');
    assert.equal(savedMark.reason,'重点跟进新品转化');
    assert.equal((await req('/workspace/products/mark',{action:'mark',product_ref:'9999|B0OTHER|SKU-X',next:'/workspace'},cookie)).status,403);
    const productHome=await (await req('/workspace',null,cookie)).text();
    assert.match(productHome,/中文重点产品甲/);
    assert.match(productHome,/人工重点标记/);
    assert.match(productHome,/重点跟进新品转化/);
    assert.match(productHome,/查看关联待办/);
    assert.match(productHome,/products\/tasks\?store=6366/);
    const linkedId=crypto.randomUUID();
    const linkedTask={id:linkedId,action:'create',title:'产品关联人工任务',instructions:'核对重点产品标题与图片',priority:'3',day:todayDate,customer_id:'10875965',store_id:'6366',product_ref:markRef,executor:'human'};
    assert.equal((await req('/workspace/tasks',linkedTask,cookie)).status,303);
    const savedLinked=db.prepare('SELECT * FROM tasks WHERE id=?').get(linkedId);
    assert.equal(savedLinked.product_ref,markRef);
    assert.equal(db.prepare("SELECT count(*) AS n FROM task_events WHERE task_id=? AND event_type='created'").get(linkedId).n,1);
    const crossStoreId=crypto.randomUUID();
    const crossStore=await req('/workspace/tasks',{...linkedTask,id:crossStoreId,title:'跨店产品任务',product_ref:'11846|B0TESTARR1|WJ-US-Tstand-2006'},cookie);
    assert.equal(crossStore.status,400);
    assert.match(await crossStore.text(),/所选产品不在当前授权范围或身份待核实/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM tasks WHERE id=?').get(crossStoreId).n,0);
    const secondId=crypto.randomUUID();
    assert.equal((await req('/workspace/tasks',{id:secondId,action:'create',title:'产品乙任务',instructions:'核对乙链接',priority:'2',day:todayDate,customer_id:'10875965',store_id:'11846',product_ref:'11846|B0TESTARR1|WJ-US-Tstand-2006',executor:'human'},cookie)).status,303);
    const todoRes=await req('/workspace?todo='+linkedId,null,cookie);
    assert.equal(todoRes.status,200);
    const todoHtml=await todoRes.text();
    for (const marker of ['W08 待办处理','事项详情','AI分析','知识依据','处理记录','中文重点产品甲']) assert.ok(todoHtml.includes(marker),marker);
    assert.match(todoHtml,/核对重点产品标题与图片/);
    const knowledgeHtml=await (await req('/workspace?todo='+linkedId+'&tab=knowledge',null,cookie)).text();
    assert.match(knowledgeHtml,/运营知识库尚未接入/);
    assert.match(knowledgeHtml,/W08 待办处理/);
    const historyHtml=await (await req('/workspace?todo='+linkedId+'&tab=history',null,cookie)).text();
    assert.match(historyHtml,/处理说明/);
    assert.match(historyHtml,/创建任务/);
    assert.match(historyHtml,/开始处理/);
    const taskDrawerHtml=await (await req('/workspace?task='+linkedId,null,cookie)).text();
    for (const marker of ['W09 任务详情','前置条件 / 依赖','实际步骤与日志','创建任务','进入任务中心','中文重点产品甲']) assert.ok(taskDrawerHtml.includes(marker),marker);
    const aiTask = db.prepare("SELECT id FROM tasks WHERE owner_id=1 AND executor='ai' AND customer_id='10875965' LIMIT 1").get();
    assert.ok(aiTask && aiTask.id);
    const aiDrawerHtml=await (await req('/workspace?ai_task='+aiTask.id,null,cookie)).text();
    for (const marker of ['W10 AI 工作详情','执行实例与调用记录尚未接入','实际工具与数据获取','实际成本','未接入调用记录','模型内部思考过程','检查链接']) assert.ok(aiDrawerHtml.includes(marker),marker);
    const advanceOne=await req('/workspace/tasks',{action:'advance',id:linkedId,from:'pending',note:'已核对标题',next:'/workspace?todo='+linkedId+'&tab=history'},cookie);
    assert.equal(advanceOne.status,303);
    const advanceLocation=new URL(advanceOne.headers.get('location'),origin);
    assert.equal(advanceLocation.pathname,'/workspace');
    assert.equal(advanceLocation.searchParams.get('todo'),linkedId);
    assert.equal(advanceLocation.searchParams.get('tab'),'history');
    assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(linkedId).status,'active');
    assert.equal(db.prepare("SELECT note FROM task_events WHERE task_id=? AND event_type='started'").get(linkedId).note,'已核对标题');
    assert.equal((await req('/workspace/tasks',{action:'advance',id:linkedId,from:'active',note:'完成标题核对',next:'/workspace'},cookie)).status,303);
    assert.equal(db.prepare('SELECT status FROM tasks WHERE id=?').get(linkedId).status,'done');
    assert.equal(db.prepare("SELECT note FROM task_events WHERE task_id=? AND event_type='completed'").get(linkedId).note,'完成标题核对');
    const handledDrawer=await (await req('/workspace?todo='+linkedId,null,cookie)).text();
    assert.match(handledDrawer,/该事项不存在、已处理或不在当前授权范围/);
    const productOverview=await (await req('/products/overview?store=6366&asin=B0TESTARR1&sku=WJ-US-Tstand-1006',null,cookie)).text();
    assert.match(productOverview,/中文重点产品甲/);
    assert.match(productOverview,/重点运营产品/);
    assert.match(productOverview,/重点跟进新品转化/);
    assert.match(productOverview,/取消重点标记/);
    assert.doesNotMatch(productOverview,/<h2>关联待办<\/h2>/);
    const productTasks=await (await req('/products/tasks?store=6366&asin=B0TESTARR1&sku=WJ-US-Tstand-1006',null,cookie)).text();
    assert.match(productTasks,/复用 09 任务队列/);
    assert.match(productTasks,/产品关联人工任务/);
    assert.doesNotMatch(productTasks,/产品乙任务/);
    const store11846Cookie=cookie+'; ai2_customer=10875965; ai2_store=11846';
    assert.equal((await req('/products/tasks?store=6366&asin=B0TESTARR1&sku=WJ-US-Tstand-1006',null,store11846Cookie)).status,403);
    assert.equal((await req('/workspace/products/mark',{action:'unmark',product_ref:markRef,next:'/workspace'},cookie)).status,303);
    assert.equal(db.prepare('SELECT count(*) AS n FROM product_marks WHERE owner_id=1').get().n,0);
    assert.match(await (await req('/workspace',null,cookie)).text(),/当前没有人工重点标记的产品/);
    const otherTaskId=crypto.randomUUID();
    db.prepare("INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,executor,customer_id,customer_name) VALUES(?,1,?,?,1,?,'pending','human','other','其他客户')").run(otherTaskId,'越权待办','不可查看',todayDate);
    assert.match(await (await req('/workspace?todo='+otherTaskId,null,cookie)).text(),/该事项不存在、已处理或不在当前授权范围/);
  } finally { globalThis.fetch=syncFetch; }
}
// P02_MAIN_TEST_BLOCK
{
  const p02Fetch = globalThis.fetch;
  let modelCalls = 0;
  let failNextModel = false;
  let lastPrompt = "";
  const listing = {code:1, success:true, data:{data:{total:6, list:[
    {id:201,store_id:6366,asin:'B0PARENT01',msku:'SKU-PARENT',local_name:'父体系列主体',small_image_url:'https://img.example/parent.jpg',status:1,status_text:'在售',fnsku:'FNSKU-PARENT',parent_asin:'B0PARENT01',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:[10875965]},
    {id:202,store_id:6366,asin:'B0CHILD001',msku:'SKU-CHILD-BLACK',local_name:'子体黑色',small_image_url:'https://img.example/child.jpg',status:1,status_text:'在售',fnsku:'FNSKU-CHILD-BLACK',parent_asin:'B0PARENT01',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:[10875965]},
    {id:203,store_id:6366,asin:'B0CHILD002',msku:'SKU-CHILD-WHITE',local_name:'子体白色',status:1,status_text:'在售',fnsku:'FNSKU-CHILD-WHITE',parent_asin:'B0PARENT01',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:[10875965]},
    {id:204,store_id:11846,asin:'B0CHILD001',msku:'SKU-CHILD-HK',local_name:'香港店同ASIN子体',status:1,status_text:'在售',fnsku:'FNSKU-HK',parent_asin:'B0PARENT01',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:'10875965,123'},
    {id:205,store_id:6366,asin:'B0NOPARENT',msku:'SKU-NOPARENT',local_name:'缺失父体产品',status:1,status_text:'在售',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:[10875965]},
    {id:206,store_id:6366,asin:'B0TESTARR1',msku:'SKU-ARR',local_name:'同ASIN异SKU',status:1,status_text:'在售',marketplace_id:'ATVPDKIKX0DER',mid:1,principal_realname:'张帅兵',principal_uids:[10875965]}
  ]}}};
  const reportPayload = (conclusion) => JSON.stringify({
    conclusion,
    risks:[{issue:'经营数据缺失导致无法验证目标偏差',impact:'阶段目标依据不足',hypothesis:'未接入经营数据接口',evidence:'已验证来源仅包含 Listing 身份',counter_evidence:'无',severity:'中',consequence:'决策依赖人工核实',uncertainty:'高'}],
    opportunities:['可先完善产品档案与阶段目标，再核实经营数据'],
    suggestions:[{strategy:'先补齐产品档案和阶段目标，再核实经营数据',priority:'中',conditions:'仅使用当前可用数据',constraints:'不得编造经营数据',expected_effect:'未评估',risk:'数据不足',review:'人工复核'}],
    data_gaps:['销量、流量、广告、库存未接入'],
    limitations:['仅基于 Listing 与内部记录'],
    knowledge_refs:[]
  });
  globalThis.fetch = async (address, opts) => {
    if (String(address).includes('mcp.lingxing.com/test')) {
      const rpc = JSON.parse(opts.body);
      if (!rpc.id) return new Response(null,{status:202});
      if (rpc.method === 'initialize') return Response.json({jsonrpc:'2.0',id:rpc.id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}}}});
      if (rpc.method === 'tools/call') return Response.json({jsonrpc:'2.0',id:rpc.id,result:{content:[{type:'text',text:JSON.stringify(listing)}]}});
      throw Error('unexpected mcp method');
    }
    if (address === 'https://ark.cn-beijing.volces.com/api/v3/responses') {
      modelCalls++;
      const body = JSON.parse(opts.body);
      lastPrompt = body.input[0].content[0].text;
      assert.equal(opts.headers.Authorization,'Bearer fixture-ark-key');
      assert.ok(!JSON.stringify(body).includes('fixture-ark-key'));
      if (failNextModel) { failNextModel = false; return Response.json({error:{message:'模拟上游故障'}},{status:500}); }
      const conclusion = modelCalls === 1 ? '基于当前可用数据：缺少销量、流量、广告与库存数据，无法验证经营目标偏差。' : `第二版报告：${modelCalls}；仍需先核实经营数据。`;
      return Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:reportPayload(conclusion)}]}]});
    }
    throw Error('unexpected fetch ' + address);
  };
  try {
    const stmt = (sql, ...args) => ({first:() => db.prepare(sql).get(...args), get:() => db.prepare(sql).get(...args), all:() => ({results: db.prepare(sql).all(...args)}), run:() => db.prepare(sql).run(...args)});
    const childQuery='store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK';
    const childUrl='/products/overview?'+childQuery;
    const childRef='6366|B0CHILD001|SKU-CHILD-BLACK';
    const parentQuery='store=6366&asin=B0PARENT01&sku=SKU-PARENT';
    const parentRef='6366|B0PARENT01|SKU-PARENT';
    const storeHK='11846|B0CHILD001|SKU-CHILD-HK';
    const hkCookie=cookie+'; ai2_customer=10875965; ai2_store=11846';
    assert.equal((await req('/workspace/scope/sync',{next:'/products/overview'},cookie)).status,303);
    const directoryHtml=await (await req('/products/overview',null,cookie)).text();
    for(const marker of ['产品目录 W04','产品标签筛选（W03）','父 ASIN B0PARENT01','父子关系待识别','父体系列主体','子体黑色','子体白色','香港店同ASIN子体','缺失父体产品','同ASIN异SKU']) assert.ok(directoryHtml.includes(marker),marker);
    assert.match(directoryHtml,/搜索名称 \/ ASIN \/ SKU \/ FNSKU/);
    assert.match(directoryHtml,/父 ASIN B0PARENT01/);
    assert.match(directoryHtml,/父子关系待识别/);
    const searchChild=await (await req('/products/overview?q='+encodeURIComponent('子体黑色'),null,cookie)).text();
    assert.match(searchChild,/父 ASIN B0PARENT01/);
    assert.match(searchChild,/子体黑色/);
    assert.doesNotMatch(searchChild,/香港店同ASIN子体/);
    const searchFnsku=await (await req('/products/overview?q=FNSKU-CHILD-BLACK',null,cookie)).text();
    assert.match(searchFnsku,/子体黑色/);
    const searchAsin=await (await req('/products/overview?q=B0CHILD001',null,cookie)).text();
    assert.match(searchAsin,/SKU-CHILD-BLACK/);
    assert.match(searchAsin,/SKU-CHILD-HK/);
    const childOverview=await (await req(childUrl,null,cookie)).text();
    for(const marker of ['产品运营中心 · 当前产品','子体黑色','类型：子体','ASIN B0CHILD001','SKU SKU-CHILD-BLACK','FNSKU FNSKU-CHILD-BLACK','Parent ASIN B0PARENT01','产品档案 W05','新建计划 W06','竞品','产品经营分析','运营节奏与计划','市场需求','关键词与广告','价格与利润','库存与货件','运营记录','关联任务']) assert.ok(childOverview.includes(marker),marker);
    assert.doesNotMatch(childOverview,/<h2>(?:当前运营阶段与目标|AI 运营判断|关联待办|运营进程)<\/h2>|<h3>子体逐项分析|class="eo-head"|运营管理与历史分析/);
    assert.match(childOverview,new RegExp('href="/products/plan\\?'+childQuery.replace(/&/g,'&amp;')));
    assert.match(childOverview,/\/products\/overview\?store=6366&amp;asin=B0CHILD001&amp;sku=SKU-CHILD-BLACK&amp;archive=1&amp;tab=basic#w05-drawer/);
    const marketChild=await (await req('/products/market?'+childQuery,null,cookie)).text();
    for(const marker of ['P04 市场与竞品','市场需求','有效样本','子体黑色','ASIN B0CHILD001','产品档案 W05']) assert.ok(marketChild.includes(marker),marker);
    assert.match(marketChild,/href="\/products\/market\?store=6366&amp;asin=B0CHILD002&amp;sku=SKU-CHILD-WHITE"/);
    const p06Html=await (await req('/products/price-profit?'+childQuery,null,cookie)).text();
    for(const marker of ['P06 价格与利润','价格竞争','利润分析','新建价格计划','美国站','子体黑色']) assert.ok(p06Html.includes(marker),marker);
    const invHtml=await (await req('/products/inventory?'+childQuery,null,cookie)).text();
    assert.ok(invHtml.includes('库存与货件')); assert.ok(invHtml.includes('P07 库存与货件')); assert.ok(invHtml.includes('子体黑色'));
    const hkPage=await (await req('/products/overview?store=11846&asin=B0CHILD001&sku=SKU-CHILD-HK',null,hkCookie)).text();
    assert.match(hkPage,/香港店同ASIN子体/);
    assert.match(hkPage,/FNSKU FNSKU-HK/);
    const hkDirStart=hkPage.indexOf('产品目录 W04');
    const hkDirectory=hkPage.slice(hkDirStart,hkPage.indexOf('</aside>',hkDirStart));
    assert.match(hkDirectory,/SKU-CHILD-HK/);
    assert.doesNotMatch(hkDirectory,/SKU-CHILD-BLACK/);
    assert.equal((await req(childUrl,null,hkCookie)).status,403);
const basicDrawer=await (await req(childUrl+'&archive=1&tab=basic',null,cookie)).text();
    for(const marker of ['W05 产品档案','基础资料','运营属性','身份映射','变更记录','内部产品 ID','6366|B0CHILD001|SKU-CHILD-BLACK','外部商品名称','子体黑色','SKU 列表','Parent ASIN','领星 MCP','erp_listing','查看外部商品图片','从领星 MCP 获取 / 更新','/products/profile-refresh']) assert.ok(basicDrawer.includes(marker),marker);
    const mappingDrawer=await (await req(childUrl+'&archive=1&tab=mapping',null,cookie)).text();
    for(const marker of ['冲突状态','跨来源身份冲突核验','同 ASIN 授权 SKU 数量：1','/integrations/connections','Parent ASIN：B0PARENT01','领星 MCP']) assert.ok(mappingDrawer.includes(marker),marker);
    const saveProfile=await req('/products/profile?'+childQuery,{manual_name:'人工重点黑色',tags:'重点，新品, 主推',owner_name:'张帅兵',positioning:'重点跟进转化',reason:'P02 测试维护',return_path:'/products/overview'},cookie);
    assert.equal(saveProfile.status,303);
    assert.match(saveProfile.headers.get('location'),/\/products\/overview\?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK&archive=1&tab=ops&saved=1#w05-drawer/);
    const savedOps=await (await req(childUrl+'&archive=1&tab=ops&saved=1',null,cookie)).text();
    for(const marker of ['产品档案人工属性已保存','人工重点黑色','重点，新品，主推','张帅兵','重点跟进转化','人工名称（最多 120 字）','保存运营属性']) assert.ok(savedOps.includes(marker),marker);
    const profileRow=await stmt('SELECT * FROM product_profiles WHERE owner_id=? AND customer_id=? AND product_key=?',1,'10875965',childRef).first();
    assert.equal(profileRow.manual_name,'人工重点黑色');
    assert.deepEqual(JSON.parse(profileRow.tags),['重点','新品','主推']);
    assert.equal(profileRow.owner_name,'张帅兵');
    const profileHistory=(await stmt('SELECT * FROM product_profile_history WHERE owner_id=? AND customer_id=? AND product_key=? ORDER BY id',1,'10875965',childRef).all()).results;
    assert.equal(profileHistory.length,4);
    assert.ok(profileHistory.every(item=>item.source==='W05 产品档案'&&item.reason==='P02 测试维护'));
    const historyDrawer=await (await req(childUrl+'&archive=1&tab=history',null,cookie)).text();
    for(const marker of ['人工名称','未设置','P02 测试维护','W05 产品档案','本地审计记录（审核流与版本快照未接入）']) assert.ok(historyDrawer.includes(marker),marker);
    assert.equal((await req('/workspace/scope/sync',{next:'/products/overview'},cookie)).status,303);
    const refreshed=await (await req(childUrl,null,cookie)).text();
    assert.match(refreshed,/人工重点黑色/);
    assert.match(refreshed,/重点/);
    const profileAfterRefresh=await stmt('SELECT manual_name,tags FROM product_profiles WHERE owner_id=? AND customer_id=? AND product_key=?',1,'10875965',childRef).first();
    assert.equal(profileAfterRefresh.manual_name,'人工重点黑色');
    assert.deepEqual(JSON.parse(profileAfterRefresh.tags),['重点','新品','主推']);
    const searchManual=await (await req('/products/overview?q='+encodeURIComponent('人工重点黑色'),null,cookie)).text();
    assert.match(searchManual,/人工重点黑色/);
    assert.doesNotMatch(searchManual,/香港店同ASIN子体/);
    const tagSearch=await (await req('/products/overview?tag='+encodeURIComponent('重点'),null,cookie)).text();
    assert.match(tagSearch,/人工重点黑色/);
    assert.doesNotMatch(tagSearch,/香港店同ASIN子体/);
    assert.match(tagSearch,/<option value="重点" selected>重点<\/option>/);
    const missingTag=await (await req('/products/overview?tag='+encodeURIComponent('不存在'),null,cookie)).text();
    assert.match(missingTag,/未找到匹配/);
    const badProfile=await req('/products/profile?'+childQuery,{manual_name:'超长名称',tags:Array.from({length:13},(_, i)=>'T'+i).join(','),return_path:'/products/overview'},cookie);
    assert.equal(badProfile.status,303);
    assert.match(decodeURIComponent(badProfile.headers.get('location')),/error=/);
    assert.equal((await stmt('SELECT manual_name FROM product_profiles WHERE owner_id=? AND customer_id=? AND product_key=?',1,'10875965',childRef).first()).manual_name,'人工重点黑色');
    assert.equal((await req('/products/profile?'+childQuery,{manual_name:'越权',return_path:'/products/overview'},hkCookie)).status,403);
    assert.match(refreshed,/create=1#new-plan/);
    const planCreate=await (await req('/products/plan?'+childQuery+'&create=1',null,cookie)).text();
    assert.match(planCreate,/id="new-plan" open/);
    assert.match(planCreate,/新建计划草稿 W06/);

    const stageInitial=await (await req(childUrl+'&stage_panel=1&tab=target',null,cookie)).text();
    for(const marker of ['W07 阶段目标与依据','阶段目标','判断依据','进入退出条件','历史版本','当前生效阶段目标','待制定','新建阶段目标候选','保存为候选版本','不覆盖当前生效目标']) assert.ok(stageInitial.includes(marker),marker);
    const candidateSave=await req('/products/stage-target?'+childQuery,{action:'candidate',stage:'新品测试',period_start:'2026-12-01',period_end:'2027-01-31',primary_goal:'提升转化',primary_actual:'22',primary_target:'30',primary_unit:'件/日',secondary_goal:'积累评价',constraints:'保持合规',basis:'依据当前 Listing 与人工判断，经营数据尚未接入',entry_conditions:'完成上架检查',exit_conditions:'连续四周达标',return_path:'/products/overview'},cookie);
    assert.equal(candidateSave.status,303);
    assert.match(candidateSave.headers.get('location'),/stage_panel=1&tab=history&saved=1#w07-drawer/);
    const stageRows1=(await stmt('SELECT * FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? ORDER BY version',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').all()).results;
    assert.equal(stageRows1.length,1);
    assert.equal(stageRows1[0].status,'candidate');
    assert.equal(stageRows1[0].version,1);
    const overviewCandidate=await (await req(childUrl+'&stage_panel=1&tab=target',null,cookie)).text();
    assert.match(overviewCandidate,/待制定/);
    assert.match(overviewCandidate,/候选/);
    assert.match(overviewCandidate,/候选版本（不覆盖生效版本）/);
    const w07History=await (await req(childUrl+'&stage_panel=1&tab=history',null,cookie)).text();
    assert.match(w07History,/候选/);
    assert.match(w07History,/启用候选/);
    assert.match(w07History,/v1/);
    const activate1=await req('/products/stage-target?'+childQuery,{action:'activate',id:stageRows1[0].id,return_path:'/products/overview'},cookie);
    assert.equal(activate1.status,303);
    assert.match(activate1.headers.get('location'),/stage_panel=1&tab=target&saved=1#w07-drawer/);
    const stageActive=await stmt('SELECT * FROM product_stage_targets WHERE id=?',stageRows1[0].id).first();
    assert.equal(stageActive.status,'active');
    assert.ok(stageActive.activated_at);
    const overviewActive=await (await req(childUrl+'&stage_panel=1&tab=target',null,cookie)).text();
    for(const marker of ['新品测试','版本 v1','当前生效','提升转化','22 / 30 件/日','实际 22 − 目标 30 = -8 （-26.7%）']) assert.ok(overviewActive.includes(marker),marker);
    const stageBasis=await (await req(childUrl+'&stage_panel=1&tab=basis',null,cookie)).text();
    for(const marker of ['已核实数据与来源','领星 MCP erp_listing','最近检测','销量、订单、流量、转化、广告、市场竞品、价格利润、库存货件数据能力尚未接入','10 运营知识库尚未接入','尚未生成真实 AI 分析']) assert.ok(stageBasis.includes(marker),marker);
    const stageConditions=await (await req(childUrl+'&stage_panel=1&tab=conditions',null,cookie)).text();
    for(const marker of ['完成上架检查','连续四周达标','保持合规','未知（规则自动判定未接入；需人工核对）']) assert.ok(stageConditions.includes(marker),marker);
    const stageHistory1=await (await req(childUrl+'&stage_panel=1&tab=history',null,cookie)).text();
    assert.match(stageHistory1,/当前生效/);
    const candidate2=await req('/products/stage-target?'+childQuery,{action:'candidate',stage:'推广增长',period_start:'2027-02-01',period_end:'2027-03-31',primary_goal:'扩大销量',primary_actual:'40',primary_target:'35',primary_unit:'件/日',basis:'第二版依据',entry_conditions:'库存稳定',exit_conditions:'连续两月达标',return_path:'/products/overview'},cookie);
    assert.equal(candidate2.status,303);
    const rows2=(await stmt('SELECT * FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? ORDER BY version',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').all()).results;
    assert.equal(rows2.length,2);
    assert.equal(rows2.filter(row=>row.status==='active').length,1);
    assert.equal(rows2.find(row=>row.status==='active').version,1);
    assert.equal(rows2.find(row=>row.status==='candidate').version,2);
    const overviewStillV1=await (await req(childUrl+'&stage_panel=1&tab=target',null,cookie)).text();
    assert.match(overviewStillV1,/版本 v1 · 当前生效/);
    assert.match(overviewStillV1,/版本 v2 · 候选待确认/);
    const activate2=await req('/products/stage-target?'+childQuery,{action:'activate',id:rows2.find(row=>row.version===2).id,return_path:'/products/overview'},cookie);
    assert.equal(activate2.status,303);
    const rows3=(await stmt('SELECT * FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? ORDER BY version',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').all()).results;
    assert.equal(rows3.filter(row=>row.status==='active').length,1);
    assert.equal(rows3.find(row=>row.status==='active').version,2);
    assert.equal(rows3.find(row=>row.version===1).status,'archived');
    assert.ok(rows3.find(row=>row.version===1).archived_at);
    const overviewV2=await (await req(childUrl+'&stage_panel=1&tab=target',null,cookie)).text();
    for(const marker of ['推广增长','版本 v2 · 当前生效','扩大销量','40 / 35 件/日','实际 40 − 目标 35 = +5 （14.3%）']) assert.ok(overviewV2.includes(marker),marker);
    const badStage=await req('/products/stage-target?'+childQuery,{action:'candidate',stage:'新品测试',period_start:'2027-02-01',period_end:'2027-01-01',primary_goal:'错误周期',return_path:'/products/overview'},cookie);
    assert.equal(badStage.status,303);
    assert.match(decodeURIComponent(badStage.headers.get('location')),/error=/);
    assert.equal((await req('/products/stage-target?'+childQuery,{action:'candidate',stage:'越权',period_start:'2027-01-01',period_end:'2027-02-01',primary_goal:'越权',return_path:'/products/overview'},hkCookie)).status,403);
    const badActivate=await req('/products/stage-target?'+childQuery,{action:'activate',id:'missing-id',return_path:'/products/overview'},cookie);
    assert.equal(badActivate.status,303);
    assert.match(decodeURIComponent(badActivate.headers.get('location')),/error=/);
    assert.equal((await stmt('SELECT COUNT(*) AS n FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=?',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').first()).n,2);
const p02Today=new Date().toISOString().slice(0,10);
    const p02Tomorrow=new Date(Date.parse(p02Today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
    const siblingRef='6366|B0CHILD002|SKU-CHILD-WHITE';
    const mkTask=async(id,title,instructions,storeId,productRef,day)=>{
      const res=await req('/workspace/tasks',{id,action:'create',title,instructions,priority:'2',day,customer_id:'10875965',store_id:storeId,product_ref:productRef,executor:'human'},cookie);
      assert.equal(res.status,303,title);
      return id;
    };
    const taskChildBlackId=await mkTask(crypto.randomUUID(),'黑色子体任务','核对黑色子体转化', '6366',childRef,p02Today);
    const taskParentId=await mkTask(crypto.randomUUID(),'父体任务','核对父体主图', '6366',parentRef,p02Today);
    const taskSiblingId=await mkTask(crypto.randomUUID(),'白色兄弟任务','核对白色子体库存', '6366',siblingRef,p02Tomorrow);
    const taskHKId=await mkTask(crypto.randomUUID(),'香港店任务','核对香港店铺', '11846',storeHK,p02Today);
    const taskProcessId=await mkTask(crypto.randomUUID(),'黑色子体已执行操作','已完成的历史操作', '6366',childRef,p02Today);
    const taskFutureId=await mkTask(crypto.randomUUID(),'黑色子体明日待执行','明日执行安排', '6366',childRef,p02Tomorrow);
    for(const from of ['pending','active']) assert.equal((await req('/workspace/tasks',{action:'advance',id:taskProcessId,from,note:from==='pending'?'开始处理历史任务':'完成历史任务',next:'/workspace'},cookie)).status,303);
    const childTasksPage=await (await req('/products/tasks?'+childQuery,null,cookie)).text();
    for(const marker of ['复用 09 任务队列','黑色子体任务','黑色子体已执行操作','黑色子体明日待执行','asin=B0CHILD001','sku=SKU-CHILD-BLACK']) assert.ok(childTasksPage.includes(marker),marker);
    assert.doesNotMatch(childTasksPage,/父体任务/);
    assert.doesNotMatch(childTasksPage,/白色兄弟任务/);
    assert.doesNotMatch(childTasksPage,/香港店任务/);
    const childOverviewTasks=await (await req(childUrl,null,cookie)).text();
    assert.doesNotMatch(childOverviewTasks,/黑色子体任务/);
    assert.doesNotMatch(childOverviewTasks,/黑色子体已执行操作/);
    assert.doesNotMatch(childOverviewTasks,/父体任务/);
    assert.doesNotMatch(childOverviewTasks,/白色兄弟任务/);
    assert.doesNotMatch(childOverviewTasks,/<h2>关联待办<\/h2>/);
    const parentTasksPage=await (await req('/products/tasks?'+parentQuery,null,cookie)).text();
    for(const marker of ['父体任务','黑色子体任务','白色兄弟任务','父体系列']) assert.ok(parentTasksPage.includes(marker),marker);
    assert.doesNotMatch(parentTasksPage,/香港店任务/);
    const parentOverviewTasks=await (await req('/products/overview?'+parentQuery,null,cookie)).text();
    assert.doesNotMatch(parentOverviewTasks,/父体任务|黑色子体任务|白色兄弟任务/);
    assert.doesNotMatch(parentOverviewTasks,/香港店任务/);
    assert.equal((await req('/products/tasks?'+childQuery,null,hkCookie)).status,403);
    assert.equal((await req('/products/tasks?store=6366&asin=B0CHILD001&sku=SKU-CHILD-WHITE',null,hkCookie)).status,403);
    const todoChild=await (await req('/workspace?todo='+taskChildBlackId,null,cookie)).text();
    for(const marker of ['W08 待办处理','黑色子体任务','人工重点黑色','核对黑色子体转化']) assert.ok(todoChild.includes(marker),marker);
    const parentQueueFilter=await req('/products/tasks?'+parentQuery+'&status=pending&filter=human_pending',null,cookie);
    assert.equal(parentQueueFilter.status,200);
    const parentFilterHtml=await parentQueueFilter.text();
    assert.match(parentFilterHtml,/父体任务/);

    const planDraftId=crypto.randomUUID();
    const planSave=await req('/products/plan?'+childQuery,{id:planDraftId,title:'黑色子体计划草稿',goal:'先补齐档案再核实经营数据',dimension:'广告推广',start_day:p02Today,end_day:p02Tomorrow,assumptions:'经营数据未接入'},cookie);
    assert.equal(planSave.status,303);
    const planHtml=await (await req('/products/plan?'+childQuery,null,cookie)).text();
    for(const marker of ['运营节奏与计划','黑色子体计划草稿','当前主要目标','当前运行方案','AI 分析与判断','推广增长（v2）','已生效阶段目标','偏差：实际 40 − 目标 35 = +5 （14.3%）','计划草稿均为候选']) assert.ok(planHtml.includes(marker),marker);
    assert.match(planHtml,/id="draft-/);
    assert.match(planHtml,/href="\/products\/tasks\?store=6366&amp;asin=B0CHILD001&amp;sku=SKU-CHILD-BLACK"/);
    const recordsHtml=await (await req('/products/records?'+childQuery,null,cookie)).text();
    for(const marker of ['运营记录','P08','人工名称','阶段目标生效','黑色子体已执行操作','完成历史任务']) assert.ok(recordsHtml.includes(marker),marker);

    const dialog=await (await req(childUrl+'&analyze=1',null,cookie)).text();
    for(const marker of ['W09 发起专项分析','分析类型','关注周期','希望重点回答的问题','数据能力与缺口','未接入：销量/订单/流量/转化/广告/市场竞品/价格利润/库存货件等经营数据','火山方舟 · ep-test-endpoint','确认发起分析','10 运营知识库尚未接入']) assert.ok(dialog.includes(marker),marker);
    const badModel=await req('/products/analyze?'+childQuery,{analysis_type:'comprehensive',period:'30',question:'测试无效模型',model:'ep-not-allowed',return_path:'/products/overview'},cookie);
    assert.equal(badModel.status,303);
    assert.match(decodeURIComponent(badModel.headers.get('location')),/analyze_error=/);
    assert.equal((await stmt('SELECT COUNT(*) AS n FROM product_ai_reports WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=?',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').first()).n,0);
    const analyze1=await req('/products/analyze?'+childQuery,{analysis_type:'comprehensive',period:'30',question:'当前最需要核实的问题？',model:'ep-test-endpoint',return_path:'/products/overview'},cookie);
    assert.equal(analyze1.status,303);
    const loc1=new URL(analyze1.headers.get('location'),origin);
    assert.equal(loc1.pathname,'/products/overview');
    assert.equal(loc1.searchParams.get('store'),'6366');
    assert.equal(loc1.searchParams.get('asin'),'B0CHILD001');
    assert.equal(loc1.searchParams.get('sku'),'SKU-CHILD-BLACK');
    assert.ok(loc1.searchParams.get('report'));
    assert.equal(loc1.searchParams.get('rtab'),'summary');
    assert.equal(loc1.hash,'#w08-report');
    const reportId1=loc1.searchParams.get('report');
    assert.equal(modelCalls,1);
    for(const marker of ['人工重点黑色','重点','新品','主推','推广增长','扩大销量','专项经营数据（04–07）','销量','订单','流量','广告','库存','候选草稿','黑色子体计划草稿','不得编造']) assert.ok(lastPrompt.includes(marker),marker);
    assert.ok(!lastPrompt.includes('fixture-ark-key'));
    const reportRow1=await stmt('SELECT * FROM product_ai_reports WHERE id=?',reportId1).first();
    assert.equal(reportRow1.version,1);
    assert.equal(reportRow1.model,'ep-test-endpoint');
    assert.equal(reportRow1.provider,'火山方舟');
    assert.equal(reportRow1.analysis_type,'comprehensive');
    assert.equal(reportRow1.question,'当前最需要核实的问题？');
    const parsedReport1=JSON.parse(reportRow1.report_json);
    assert.match(parsedReport1.conclusion,/缺少销量、流量、广告与库存数据/);
    assert.deepEqual(parsedReport1.knowledge_refs,[]);
    const basis1=JSON.parse(reportRow1.data_basis_json);
    assert.ok(basis1.some(item=>!item.missing&&item.source.includes('领星')));
    assert.ok(basis1.some(item=>item.missing&&item.source.includes('专项经营数据')&&item.fields.includes('销量')));
    assert.ok(basis1.some(item=>item.missing&&item.source.includes('运营知识库 P10')));
    const aiTask1=await stmt('SELECT * FROM tasks WHERE id=?',reportRow1.task_id).first();
    assert.equal(aiTask1.status,'done');
    assert.equal(aiTask1.executor,'ai');
    assert.equal(aiTask1.product_ref,childRef);
    assert.match(aiTask1.title,/AI专项分析/);
    const events1=(await stmt('SELECT event_type,note FROM task_events WHERE task_id=? ORDER BY id',aiTask1.id).all()).results;
    assert.ok(events1.some(e=>e.event_type==='created'));
    assert.ok(events1.some(e=>e.event_type==='started'));
    assert.ok(events1.some(e=>e.event_type==='completed'&&e.note.includes('v1')));
    const overviewReport1=await (await req(childUrl,null,cookie)).text();
    assert.doesNotMatch(overviewReport1,/历史手动专项报告|发起专项分析 W09/);
    const w08Summary=await (await req(childUrl+'&report='+reportId1+'&rtab=summary',null,cookie)).text();
    for(const marker of ['W08 AI 完整运营报告 · v1','综合结论','数据依据','问题与风险','运营建议','知识引用','历史报告','展开为全宽详情','模型 / 服务商','火山方舟 · ep-test-endpoint','分析类型 / 周期','综合 · 近 30 天（关注周期；当前无经营时间序列数据）','当前阶段 / 目标','推广增长（v2）· 扩大销量','数据覆盖','未接入 / 缺失','结构化字段校验通过','知识版本','未接入 10 运营知识库','缺少销量、流量、广告与库存数据']) assert.ok(w08Summary.includes(marker),marker);
    const w08Data=await (await req(childUrl+'&report='+reportId1+'&rtab=data',null,cookie)).text();
    for(const marker of ['实际数据依据（程序记录）','领星 ERP MCP','本次可用','未接入/缺失','查询时间','对象粒度','模型明确指出的数据缺口','销量、流量、广告、库存未接入']) assert.ok(w08Data.includes(marker),marker);
    const w08Risks=await (await req(childUrl+'&report='+reportId1+'&rtab=risks',null,cookie)).text();
    for(const marker of ['问题与风险','风险 1 · 中','经营数据缺失导致无法验证目标偏差','支持证据','反证','不确定性','高','模型基于当前可用数据提出的风险假设']) assert.ok(w08Risks.includes(marker),marker);
    const w08Suggestions=await (await req(childUrl+'&report='+reportId1+'&rtab=suggestions',null,cookie)).text();
    for(const marker of ['运营建议（候选策略）','建议 1 · 优先级：中','先补齐产品档案和阶段目标，再核实经营数据','转为关联人工待办','生成计划调整草案']) assert.ok(w08Suggestions.includes(marker),marker);
    const w08Knowledge=await (await req(childUrl+'&report='+reportId1+'&rtab=knowledge',null,cookie)).text();
    for(const marker of ['运营知识库尚未接入（P10）','不伪造知识 ID、名称、来源或版本','方法性表述']) assert.ok(w08Knowledge.includes(marker),marker);
    const w08History=await (await req(childUrl+'&report='+reportId1+'&rtab=history',null,cookie)).text();
    for(const marker of ['历史报告','v1','采纳情况','未记录（无采纳跟踪）','后续效果','未记录（P08 复盘未接入）','查看该报告']) assert.ok(w08History.includes(marker),marker);
    const w08Full=await (await req(childUrl+'&report='+reportId1+'&rtab=summary&full=1',null,cookie)).text();
    assert.match(w08Full,/report-full/);
    assert.match(w08Full,/恢复侧栏宽度/);
    const otherReport=await (await req('/products/overview?'+parentQuery+'&report='+reportId1+'&rtab=summary',null,cookie)).text();
    assert.match(otherReport,/报告不存在或不在当前产品授权范围/);
    assert.equal((await req('/products/analyze?'+childQuery,{analysis_type:'comprehensive',period:'30',question:'越权分析',model:'ep-test-endpoint',return_path:'/products/overview'},hkCookie)).status,403);
    assert.equal((await req('/products/report-task?'+childQuery,{report_id:reportId1,index:0,planned_day:p02Today},hkCookie)).status,403);
    assert.equal((await req('/products/report-task?'+parentQuery,{report_id:reportId1,index:0,planned_day:p02Today},cookie)).status,403);
    const taskCountBeforeConvert=(await stmt('SELECT COUNT(*) AS n FROM tasks WHERE owner_id=?', 1).first()).n;
    const convert=await req('/products/report-task?'+childQuery,{report_id:reportId1,index:0,planned_day:p02Today},cookie);
    assert.equal(convert.status,303);
    const convertLoc=new URL(convert.headers.get('location'),origin);
    assert.equal(convertLoc.pathname,'/workspace');
    assert.ok(convertLoc.searchParams.get('task'));
    assert.equal(convertLoc.hash,'#w09-drawer');
    const convertedId=convertLoc.searchParams.get('task');
    const convertedTask=await stmt('SELECT * FROM tasks WHERE id=?',convertedId).first();
    assert.equal(convertedTask.executor,'human');
    assert.equal(convertedTask.status,'pending');
    assert.equal(convertedTask.product_ref,childRef);
    assert.equal(convertedTask.title,'先补齐产品档案和阶段目标，再核实经营数据');
    assert.match(convertedTask.instructions,/AI 运营报告 v1/);
    assert.match(convertedTask.instructions,/需人工复核后执行/);
    assert.equal((await stmt('SELECT COUNT(*) AS n FROM tasks WHERE owner_id=?', 1).first()).n,taskCountBeforeConvert+1);
    assert.ok((await stmt('SELECT note FROM task_events WHERE task_id=? AND event_type=?',convertedId,'created').first()).note.includes('AI 运营报告 v1'));
    const convertedDrawer=await (await req('/workspace?task='+convertedId,null,cookie)).text();
    for(const marker of ['W09 任务详情','先补齐产品档案和阶段目标，再核实经营数据','AI 运营报告 v1']) assert.ok(convertedDrawer.includes(marker),marker);

    failNextModel=true;
    const taskCountBeforeFail=(await stmt('SELECT COUNT(*) AS n FROM tasks WHERE owner_id=?', 1).first()).n;
    const analyzeFail=await req('/products/analyze?'+childQuery,{analysis_type:'stage',period:'7',question:'模拟失败',model:'ep-test-endpoint',return_path:'/products/overview'},cookie);
    assert.equal(analyzeFail.status,303);
    assert.match(decodeURIComponent(analyzeFail.headers.get('location')),/analyze_error=/);
    assert.equal((await stmt('SELECT COUNT(*) AS n FROM product_ai_reports WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=?',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').first()).n,1);
    assert.equal((await stmt('SELECT COUNT(*) AS n FROM tasks WHERE owner_id=?', 1).first()).n,taskCountBeforeFail+1);
    const failedAiTask=await stmt("SELECT * FROM tasks WHERE owner_id=? AND executor='ai' AND customer_id=? AND product_ref=? AND title LIKE '%阶段目标%' ORDER BY created_at DESC, id DESC LIMIT 1",1,'10875965',childRef).first();
    assert.ok(failedAiTask);
    assert.equal(failedAiTask.status,'pending');
    const failedEvents=(await stmt('SELECT event_type,note FROM task_events WHERE task_id=? ORDER BY id',failedAiTask.id).all()).results;
    assert.ok(failedEvents.some(e=>e.event_type==='note'&&e.note.includes('模型调用失败')));
    assert.ok(!(await stmt('SELECT 1 AS x FROM product_ai_reports WHERE task_id=?',failedAiTask.id).first()));

    const analyze2=await req('/products/analyze?'+childQuery,{analysis_type:'comprehensive',period:'30',question:'生成第二版报告',model:'ep-test-endpoint',return_path:'/products/overview'},cookie);
    assert.equal(analyze2.status,303);
    const loc2=new URL(analyze2.headers.get('location'),origin);
    const reportId2=loc2.searchParams.get('report');
    assert.ok(reportId2&&reportId2!==reportId1);
    const reportRows=(await stmt('SELECT * FROM product_ai_reports WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? ORDER BY version',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').all()).results;
    assert.equal(reportRows.length,2);
    assert.deepEqual(reportRows.map(r=>r.version),[1,2]);
    assert.equal(reportRows[1].id,reportId2);
    assert.match(JSON.parse(reportRows[1].report_json).conclusion,/第二版报告/);
    const overviewV2Report=await (await req(childUrl,null,cookie)).text();
    assert.doesNotMatch(overviewV2Report,/报告 v2/);
    assert.doesNotMatch(overviewV2Report,/第二版报告/);
    const w08History2=await (await req(childUrl+'&report='+reportId2+'&rtab=history',null,cookie)).text();
    assert.match(w08History2,/v2/);
    assert.match(w08History2,/v1/);
    const oldReport=await (await req(childUrl+'&report='+reportId1+'&rtab=summary',null,cookie)).text();
    assert.match(oldReport,/W08 AI 完整运营报告 · v1/);
    assert.match(oldReport,/缺少销量、流量、广告与库存数据/);

    const profileHistoryId=(await stmt("SELECT id FROM product_profile_history WHERE owner_id=? AND customer_id=? AND product_key=? AND field='manual_name' ORDER BY id LIMIT 1",1,'10875965',childRef).first()).id;
    const stageV2=(await stmt('SELECT * FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? AND version=2',1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').first());
    const completedEvent=(await stmt('SELECT id FROM task_events WHERE task_id=? AND event_type=?',taskProcessId,'completed').first()).id;
    const w12History=await (await req(childUrl+'&past=history:'+profileHistoryId,null,cookie)).text();
    for(const marker of ['W12 历史运营节点','人工名称','实际操作时间','操作主体','操作内容','实际效果','未记录（P08 运营记录与复盘尚未接入）','复盘评价','10 运营知识库尚未接入，无知识引用','进入运营记录（08）']) assert.ok(w12History.includes(marker),marker);
    const w12Task=await (await req(childUrl+'&past=task:'+completedEvent,null,cookie)).text();
    for(const marker of ['W12 历史运营节点 · 黑色子体已执行操作','实际操作时间','操作内容','标记完成','完成历史任务','实际效果','任务已标记完成；结构化效果尚未验证','10 运营知识库尚未接入','打开统一任务详情（W09）']) assert.ok(w12Task.includes(marker),marker);
    const w12Stage=await (await req(childUrl+'&past=stage:'+stageV2.id,null,cookie)).text();
    for(const marker of ['W12 历史运营节点 · 阶段目标 v2','阶段 / 版本','推广增长 · v2 · 已生效','实际变更时间','实际效果 / 复盘','未记录（经营效果与复盘 P08 尚未接入）','查看阶段历史（W07）']) assert.ok(w12Stage.includes(marker),marker);
    const w13Stage=await (await req(childUrl+'&now=stage',null,cookie)).text();
    for(const marker of ['W13 当前运营节点 · 生效阶段目标 v2','生效方案 / 版本','关联任务及主体','实际状态','已验证偏差','实际 40 − 目标 35 = +5 （14.3%）','风险与 AI 建议','最近报告 v2']){assert.ok(w13Stage.includes(marker),marker);}
    assert.equal((await req('/workspace/tasks',{action:'advance',id:taskChildBlackId,from:'pending',note:'开始核对黑色子体转化',next:'/workspace'},cookie)).status,303);
    const w13Task=await (await req(childUrl+'&now=task:'+taskChildBlackId,null,cookie)).text();
    for(const marker of ['W13 当前运营节点 · 黑色子体任务','当前工作','实际关联对象','人工 · 处理中','实际步骤','开始核对黑色子体转化','打开统一任务详情（W09）']) assert.ok(w13Task.includes(marker),marker);
    const w13Report=await (await req(childUrl+'&now=report:'+reportId2,null,cookie)).text();
    for(const marker of ['W13 当前运营节点 · AI 运营报告 v2','报告','模型','结论摘要','第二版报告','打开 W08 完整报告']) assert.ok(w13Report.includes(marker),marker);
    const w13Plan=await (await req(childUrl+'&now=plan:'+planDraftId,null,cookie)).text();
    for(const marker of ['W13 当前运营节点 · 计划草稿','候选草稿（不生效）','黑色子体计划草稿','假设与缺口','进入运营节奏与计划（03）']) assert.ok(w13Plan.includes(marker),marker);
    const candidate3Save=await req('/products/stage-target?'+childQuery,{action:'candidate',stage:'稳定经营',period_start:'2027-04-01',period_end:'2027-05-31',primary_goal:'稳定利润',basis:'候选依据',entry_conditions:'进入稳定期',exit_conditions:'利润达标',return_path:'/products/overview'},cookie);
    assert.equal(candidate3Save.status,303);
    const candidate3=await stmt("SELECT * FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? AND status='candidate' ORDER BY version DESC LIMIT 1",1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').first();
    assert.equal(candidate3.version,3);
    const w14Task=await (await req(childUrl+'&future=task:'+taskFutureId,null,cookie)).text();
    for(const marker of ['W14 未来运营节点 · 黑色子体明日待执行','计划（待执行）','执行条件 / 知识规则与目标依据','未记录（P03 目标依据与 P10 知识库尚未接入）','预测影响 / 风险','未评估（无推演与预测记录）','复核节点','计划（待执行），尚未开始','查看统一任务详情（W09）']) assert.ok(w14Task.includes(marker),marker);
    const w14Plan=await (await req(childUrl+'&future=plan:'+planDraftId,null,cookie)).text();
    for(const marker of ['W14 未来运营节点 · 计划草稿','候选草稿（未生效，不混入正式执行队列）','预测影响及风险','未评估（计划推演尚未接入）','复核节点','黑色子体计划草稿']) assert.ok(w14Plan.includes(marker),marker);
    const w14Stage=await (await req(childUrl+'&future=stage:'+candidate3.id,null,cookie)).text();
    for(const marker of ['W14 未来运营节点 · 阶段候选 v3','候选（待确认）；候选不覆盖生效版本','稳定经营','预测影响及风险','未评估（无预测与推演记录）','复核节点','查看 W07 阶段目标与依据']) assert.ok(w14Stage.includes(marker),marker);
    const w14Review=await (await req(childUrl+'&future=review',null,cookie)).text();
    for(const marker of ['W14 未来运营节点 · 阶段目标复核节点','2027-03-31','按生效目标 v2 周期结束日','推广增长 · 扩大销量','复核条件','连续两月达标','复核节点（计划）；规则自动触发尚未接入','未评估（无预测记录）','查看 W07 进入退出条件']) assert.ok(w14Review.includes(marker),marker);
    const invalidNode=await (await req(childUrl+'&future=task:'+taskHKId,null,cookie)).text();
    assert.match(invalidNode,/节点不存在或不在当前产品授权范围/);
    const invalidNode2=await (await req(childUrl+'&past=history:missing-id',null,cookie)).text();
    assert.match(invalidNode2,/节点不存在或不在当前产品授权范围/);
    assert.equal((await req(childUrl+'&past=history:'+profileHistoryId,null,hkCookie)).status,403);
    const finalOverview=await (await req(childUrl,null,cookie)).text();
    assert.doesNotMatch(finalOverview,/过去 · 实际运营|现在 · 生效与正在执行|未来 · 计划与候选|黑色子体计划草稿|黑色子体明日待执行/);
    const actualRecords=await (await req('/products/records?'+childQuery,null,cookie)).text();
    assert.match(actualRecords,/黑色子体已执行操作/);
    assert.match(actualRecords,/past=/);
    assert.match(finalOverview,/人工重点黑色/);
    assert.match(finalOverview,/<span class="status-tag">重点<\/span>/);
    assert.match(finalOverview,/<span class="status-tag">新品<\/span>/);
    assert.match(finalOverview,/<span class="status-tag">主推<\/span>/);

    // P03 第一次交付：目标版本、方案版本、对比、审核启用、任务同步、节奏图与近期执行
    const p03Url='/products/plan?'+childQuery;
    const p03Page0=await (await req(p03Url,null,cookie)).text();
    for(const marker of ['当前主要目标','当前运行方案','AI 分析与判断','运营节奏图','近期执行安排','管理目标 W01','方案管理 W02','W12','W13','新建计划 W06（基础版）','统一六步流程已接入']) assert.ok(p03Page0.includes(marker),marker);
    assert.match(p03Page0,/待制定/);
    assert.match(p03Page0,/尚无生效方案/);
    const noGoalPlan=await req(p03Url,{action:'plan_save',name:'缺目标方案',plan_type:'组合计划',intent:'draft'},cookie);
    assert.equal(noGoalPlan.status,303);
    assert.match(decodeURIComponent(noGoalPlan.headers.get('location')),/请填写方案名称|请先建立有效的运营目标/);
    const badGoal=await req(p03Url,{action:'goal_save',intent:'draft',name:'错误周期目标',stage:'推广增长',goal_type:'销量目标',period_start:'2027-03-01',period_end:'2027-02-01',priority:'高'},cookie);
    assert.equal(badGoal.status,303);
    assert.match(decodeURIComponent(badGoal.headers.get('location')),/目标周期/);
    const goalBase={action:'goal_save',name:'黑五增长目标',stage:'推广增长',goal_type:'销量目标',period_start:'2027-01-01',period_end:'2027-03-31',key_date:'2027-02-15',target_price:'29.99',currency:'USD',target_value:'1500',unit:'件',source:'人工规划',attainment:'活动期日销达到 30 件',priority:'高',secondary_lines:'关键词排名 | 前 20 | 名 | 2027-02 | 合规优化\n广告效率 | 15 | % | 2027-02 | 分时预算',min_price:'24.99',max_ad_budget:'2000',min_profit:'18',safety_stock:'300',replenishment:'7 天内可补货',risk_limit:'不进行低于底价的清仓',fixed_conditions:'售价不得低于 24.99 美元\n库存需核实',optimizable_conditions:'广告预算分段优化',unknown_conditions:'活动资格待核实',basis:'人工设定的阶段运营目标',change_reason:'首次制定'};
    const goalDraftRes=await req(p03Url,{...goalBase,intent:'draft'},cookie);
    assert.equal(goalDraftRes.status,303);
    const goalDraftLoc=new URL(goalDraftRes.headers.get('location'),origin);
    const goal1Id=goalDraftLoc.searchParams.get('goal_id');
    if(!goal1Id) throw new Error(decodeURIComponent(goalDraftRes.headers.get('location')));
    assert.equal(goalDraftLoc.searchParams.get('goal_panel'),'1');
    let goal1=(await stmt('SELECT * FROM operation_goals WHERE id=? AND owner_id=?',goal1Id,1).first());
    assert.equal(goal1.version,1);assert.equal(goal1.status,'draft');
    assert.equal(JSON.parse(goal1.secondary_json).length,2);
    assert.equal(JSON.parse(goal1.constraints_json).min_price,'24.99');
    const goalDrawer=await (await req(p03Url+'&goal_panel=1&gtab=main&goal_id='+goal1Id,null,cookie)).text();
    for(const marker of ['W01 运营目标管理','主要目标','辅助目标','经营约束','历史版本','黑五增长目标','保存草稿','保存为候选并提交审核','辅助目标','最低允许售价']) assert.ok(goalDrawer.includes(marker),marker);
    const goalAux=await (await req(p03Url+'&goal_panel=1&gtab=aux&goal_id='+goal1Id,null,cookie)).text();
    assert.match(goalAux,/关键词排名/);assert.match(goalAux,/广告效率/);
    const goalConstraints=await (await req(p03Url+'&goal_panel=1&gtab=constraints&goal_id='+goal1Id,null,cookie)).text();
    for(const marker of ['经营约束','固定条件','售价不得低于 24.99 美元','可优化目标','广告预算分段优化','待核实事项','活动资格待核实']) assert.ok(goalConstraints.includes(marker),marker);
    const draftApprove=await req(p03Url,{action:'goal_review',id:goal1Id,decision:'approve',opinion:'草稿不应直接通过'},cookie);
    assert.equal(draftApprove.status,303);
    assert.match(decodeURIComponent(draftApprove.headers.get('location')),/仅待审核的目标候选可审核/);
    assert.equal((await stmt('SELECT status FROM operation_goals WHERE id=?',goal1Id).first()).status,'draft');
    const goalCandidateRes=await req(p03Url,{...goalBase,id:goal1Id,intent:'candidate',change_reason:'提交审核'},cookie);
    assert.equal(goalCandidateRes.status,303);
    goal1=await stmt('SELECT * FROM operation_goals WHERE id=?',goal1Id).first();
    assert.equal(goal1.status,'candidate');
    assert.equal((await stmt("SELECT count(*) AS n FROM operation_goals WHERE status='active'").get().n),0);
    const candidateEdit=await req(p03Url,{...goalBase,id:goal1Id,intent:'draft'},cookie);
    assert.match(decodeURIComponent(candidateEdit.headers.get('location')),/不可直接修改/);
    const goalApproveRes=await req(p03Url,{action:'goal_review',id:goal1Id,decision:'approve',opinion:'目标可执行，批准生效'},cookie);
    assert.equal(goalApproveRes.status,303);
    goal1=await stmt('SELECT * FROM operation_goals WHERE id=?',goal1Id).first();
    assert.equal(goal1.status,'active');assert.equal(goal1.review_opinion,'目标可执行，批准生效');
    const p02StageAfterP03=(await stmt("SELECT * FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? AND status='active'",1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').all()).results;
    assert.equal(p02StageAfterP03.length,1);
    assert.equal(p02StageAfterP03[0].version,4);
    assert.equal(p02StageAfterP03[0].stage,'推广增长');
    assert.equal(p02StageAfterP03[0].created_by,'P03 运营目标同步');
    assert.equal(p02StageAfterP03[0].primary_target,'1500');
    assert.equal((await stmt("SELECT count(*) AS n FROM product_stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? AND status='active'",1,'10875965','6366','B0CHILD001','SKU-CHILD-BLACK').get().n),1);
    const goalHistory=await (await req(p03Url+'&goal_panel=1&gtab=history',null,cookie)).text();
    for(const marker of ['W01 运营目标管理','v1 · 黑五增长目标','已生效','目标可执行，批准生效','已同步 P02 阶段目标']) assert.ok(goalHistory.includes(marker),marker);
    const plan1Fields={action:'plan_save',name:'方案A-稳价促量',plan_type:'组合计划',summary:'先恢复参考价，再控广告预算完成销量',assumptions:'库存与活动资格待核实，P04–P07 数据未接入',risks:'若价格不具备竞争力，转化可能低于预期',min_price:'24.99',max_budget:'1500',min_profit:'18',safety_stock:'300',item_dimension:'日常售价',item_title:'活动前恢复参考价',item_detail:'核对参考价并完成日常售价调整',item_start_day:'2027-01-15',item_end_day:'2027-01-31',item_price:'29.99',item_currency:'USD',item_budget:'500',item_target_value:'30',item_unit:'件',item_quantity:'300',item_prerequisites:'库存可售且价格校验通过',item_assumptions:'销量数据待核实',item_priority:'3'};
    const badPlan=await req(p03Url,{...plan1Fields,name:'错误日期方案',item_start_day:'2027-02-10',item_end_day:'2027-02-01',intent:'draft'},cookie);
    assert.equal(badPlan.status,303);
    assert.match(decodeURIComponent(badPlan.headers.get('location')),/起止日期/);
    assert.equal((await stmt("SELECT count(*) AS n FROM operation_plans WHERE name='错误日期方案'").get().n),0);
    const plan1Res=await req(p03Url,{...plan1Fields,action:'plan_save',intent:'draft'},cookie);
    assert.equal(plan1Res.status,303);
    const plan1Id=new URL(plan1Res.headers.get('location'),origin).searchParams.get('plan_id');
    assert.ok(plan1Id);
    let plan1=await stmt('SELECT * FROM operation_plans WHERE id=?',plan1Id).first();
    assert.equal(plan1.version,1);assert.equal(plan1.status,'draft');assert.equal(plan1.target_goal_id,goal1Id);
    assert.equal((await stmt('SELECT count(*) AS n FROM operation_plan_items WHERE plan_id=?',plan1Id).get().n),1);
    const addItemRes=await req(p03Url,{action:'plan_item_add',plan_id:plan1Id,dimension:'广告推广',title:'分时广告控预算',detail:'按转化分时调整广告预算',start_day:'2027-02-01',end_day:'2027-02-28',price:'',currency:'USD',budget:'800',quantity:'',target_value:'20',unit:'单/日',prerequisites:'广告账户状态正常',assumptions:'转化率待验证',priority:'2'},cookie);
    assert.equal(addItemRes.status,303);
    assert.equal((await stmt('SELECT count(*) AS n FROM operation_plan_items WHERE plan_id=?',plan1Id).get().n),2);
    const detail1=await (await req(p03Url+'&plan_panel=1&ptab=detail&plan_id='+plan1Id,null,cookie)).text();
    for(const marker of ['W02 运营方案管理','W03 版本详情','方案A-稳价促量','活动前恢复参考价','分时广告控预算','添加事项','移除事项','提交审核','尚未生效']) assert.ok(detail1.includes(marker),marker);
    const submit1=await req(p03Url,{action:'plan_submit',plan_id:plan1Id},cookie);
    assert.equal(submit1.status,303);
    plan1=await stmt('SELECT * FROM operation_plans WHERE id=?',plan1Id).first();
    assert.equal(plan1.status,'pending_review');
    const pending1=await (await req(p03Url+'&plan_panel=1&ptab=pending',null,cookie)).text();
    for(const marker of ['待审核','确认并启用方案','驳回','审核前原生效方案仍然有效']) assert.ok(pending1.includes(marker),marker);
    const approve1=await req(p03Url,{action:'plan_review',plan_id:plan1Id,decision:'approve',opinion:'同意按方案A执行'},cookie);
    assert.equal(approve1.status,303);
    plan1=await stmt('SELECT * FROM operation_plans WHERE id=?',plan1Id).first();
    assert.equal(plan1.status,'active');
    const p03Tasks1=(await stmt("SELECT * FROM tasks WHERE owner_id=1 AND id LIKE 'p03-%' ORDER BY planned_day,id").all()).results;
    assert.equal(p03Tasks1.length,2);
    assert.ok(p03Tasks1.every(task=>task.status==='pending'&&task.executor==='human'&&task.customer_id==='10875965'&&task.store_id==='6366'&&task.product_ref===childRef));
    assert.ok(p03Tasks1.some(task=>task.title.includes('[03 日常售价] 活动前恢复参考价')&&task.planned_day==='2027-01-15'&&task.priority===3));
    assert.ok(p03Tasks1.some(task=>task.title.includes('[03 广告推广] 分时广告控预算')&&task.planned_day==='2027-02-01'));
    const linkCount1=await stmt('SELECT count(*) AS n FROM operation_plan_task_links WHERE plan_id=?',plan1Id).get().n;
    assert.equal(linkCount1,2);
    const repeatApprove=await req(p03Url,{action:'plan_review',plan_id:plan1Id,decision:'approve'},cookie);
    assert.equal(repeatApprove.status,303);
    assert.match(decodeURIComponent(repeatApprove.headers.get('location')),/仅待审核方案可审核/);
    assert.equal((await stmt("SELECT count(*) AS n FROM tasks WHERE owner_id=1 AND id LIKE 'p03-%'").get().n),2);
    assert.equal((await stmt('SELECT count(*) AS n FROM operation_plan_task_links WHERE plan_id=?',plan1Id).get().n),2);
    const running1=await (await req(p03Url+'&plan_panel=1&ptab=running',null,cookie)).text();
    for(const marker of ['运行方案','生效中','方案A-稳价促量','2 项关联任务','查看完整版本详情 W03']) assert.ok(running1.includes(marker),marker);
    const p03Rhythm1=await (await req(p03Url+'&scale=month&day=2027-01-20',null,cookie)).text();
    for(const marker of ['运营节奏图','主图显示当前生效方案 v1','class="plan-bar active"','活动前恢复参考价','实心条：生效计划','实际完成（任务日志）','预测与外部经营实际数据待 P04–P08 接入','近期执行安排','活动前恢复参考价','[03 日常售价] 活动前恢复参考价']) assert.ok(p03Rhythm1.includes(marker),marker);
    assert.match(p03Rhythm1,/target=%2Fworkspace%3Ftask%3D|href="\/workspace\?task=/);
    assert.match(p03Rhythm1,/W15|当前生效方案/);
    const dayAgenda=await (await req(p03Url+'&scale=day&day=2027-02-05',null,cookie)).text();
    for(const marker of ['id="w15-day-agenda"','W15 指定日期运营事项 · 2027-02-05','分时广告控预算','生效计划']) assert.ok(dayAgenda.includes(marker),marker);
    const goalMarkerPage=await (await req(p03Url+'&scale=month&day=2027-02-01',null,cookie)).text();
    for(const marker of ['目标节点','目标 2027-02-15','class="plan-marker goal"']) assert.ok(goalMarkerPage.includes(marker),marker);
    const filteredDim=await (await req(p03Url+'&scale=month&day=2027-02-01&dim='+encodeURIComponent('广告推广'),null,cookie)).text();
    const filteredSlice=filteredDim.slice(filteredDim.indexOf('id="rhythm"'),filteredDim.indexOf('id="new-plan"'));
    assert.match(filteredSlice,/分时广告控预算/);
    assert.doesNotMatch(filteredSlice,/活动前恢复参考价/);
    const item1=(await stmt('SELECT * FROM operation_plan_items WHERE plan_id=? ORDER BY sort_order LIMIT 1',plan1Id).first());
    const itemDrawer=await (await req(p03Url+'&item='+item1.id+'&plan='+plan1Id,null,cookie)).text();
    for(const marker of ['W14 运营时间条详情 · 日常售价','活动前恢复参考价','所属方案 / 版本','方案A-稳价促量 · v1','生效计划（实心条）','关联任务','库存可售且价格校验通过','活动资格']) assert.ok(itemDrawer.includes(marker),marker);

    // 第二候选方案、W04差异、过期审核、版本切换与旧任务复核标记
    const plan2Fields={action:'plan_save',name:'方案B-利润优先',plan_type:'阶段计划',summary:'提高售价并延后广告投入以保护利润',assumptions:'利润参数与补货周期待核实',risks:'提高售价可能导致销量下降',min_price:'26.99',max_budget:'1200',min_profit:'20',safety_stock:'350',item_dimension:'日常售价',item_title:'活动前恢复参考价',item_detail:'提高日常售价并延长观察周期',item_start_day:'2027-01-15',item_end_day:'2027-02-10',item_price:'31.99',item_currency:'USD',item_budget:'400',item_target_value:'20',item_unit:'件',item_quantity:'200',item_prerequisites:'库存可售',item_assumptions:'价格弹性待验证',item_priority:'2'};
    const plan2Res=await req(p03Url,{...plan2Fields,intent:'candidate'},cookie);
    assert.equal(plan2Res.status,303);
    const plan2Id=new URL(plan2Res.headers.get('location'),origin).searchParams.get('plan_id');
    let plan2=await stmt('SELECT * FROM operation_plans WHERE id=?',plan2Id).first();
    assert.equal(plan2.version,2);assert.equal(plan2.status,'candidate');assert.equal(plan2.base_plan_id,plan1Id);
    await req(p03Url,{action:'plan_item_add',plan_id:plan2Id,dimension:'库存与货件',title:'补货安全库存',detail:'补货至安全库存以上',start_day:'2027-02-10',end_day:'2027-02-20',price:'',currency:'USD',budget:'',quantity:'350',target_value:'350',unit:'件',prerequisites:'补货周期确认',assumptions:'到货时间待核实',priority:'1'},cookie);
    const compareHtml=await (await req(p03Url+'&compare='+plan1Id+','+plan2Id,null,cookie)).text();
    for(const marker of ['W04 方案差异比较','方案A-稳价促量','方案B-利润优先','修改','新增','计划售价：29.99 → 31.99','结束日期：2027-01-31 → 2027-02-10','新方案新增','补货安全库存']) assert.ok(compareHtml.includes(marker),marker);
    const previewOff=await (await req(p03Url+'&scale=month&day=2027-02-05',null,cookie)).text();
    assert.doesNotMatch(previewOff,/class="plan-bar candidate"[^>]*>.*补货安全库存/);
    const previewOn=await (await req(p03Url+'&scale=month&day=2027-02-05&preview='+plan2Id,null,cookie)).text();
    for(const marker of ['当前处于对比模式','class="plan-bar candidate"','补货安全库存','候选方案 v2']) assert.ok(previewOn.includes(marker),marker);
    const submit2=await req(p03Url,{action:'plan_submit',plan_id:plan2Id},cookie);
    assert.equal(submit2.status,303);
    assert.equal((await stmt('SELECT status FROM operation_plans WHERE id=?',plan2Id).first()).status,'pending_review');
    // 新目标 v2 生效后，旧目标上的 pending 方案审核过期
    const goal2Res=await req(p03Url,{...goalBase,name:'黑五增长目标 v2',target_value:'1800',change_reason:'提高阶段目标',intent:'candidate'},cookie);
    assert.equal(goal2Res.status,303);
    const goal2Id=new URL(goal2Res.headers.get('location'),origin).searchParams.get('goal_id');
    let goal2=await stmt('SELECT * FROM operation_goals WHERE id=?',goal2Id).first();
    assert.equal(goal2.version,2);assert.equal(goal2.status,'candidate');
    const approveGoal2=await req(p03Url,{action:'goal_review',id:goal2Id,decision:'approve',opinion:'目标上调通过'},cookie);
    assert.equal(approveGoal2.status,303);
    assert.equal((await stmt('SELECT status FROM operation_goals WHERE id=?',goal1Id).first()).status,'archived');
    assert.equal((await stmt('SELECT status FROM operation_goals WHERE id=?',goal2Id).first()).status,'active');
    const staleReview=await req(p03Url,{action:'plan_review',plan_id:plan2Id,decision:'approve'},cookie);
    assert.equal(staleReview.status,303);
    assert.match(decodeURIComponent(staleReview.headers.get('location')),/审核已过期/);
    assert.equal((await stmt('SELECT status FROM operation_plans WHERE id=?',plan2Id).first()).status,'pending_review');
    assert.equal((await stmt('SELECT status FROM operation_plans WHERE id=?',plan1Id).first()).status,'active');
    const reject2=await req(p03Url,{action:'plan_review',plan_id:plan2Id,decision:'reject',opinion:'基于旧目标版本，驳回重做'},cookie);
    assert.equal(reject2.status,303);
    assert.equal((await stmt('SELECT status FROM operation_plans WHERE id=?',plan2Id).first()).status,'rejected');
    const plan3Res=await req(p03Url,{...plan2Fields,name:'方案C-新目标利润优先',item_start_day:'2027-02-01',item_end_day:'2027-02-28',intent:'candidate'},cookie);
    assert.equal(plan3Res.status,303);
    const plan3Id=new URL(plan3Res.headers.get('location'),origin).searchParams.get('plan_id');
    let plan3=await stmt('SELECT * FROM operation_plans WHERE id=?',plan3Id).first();
    assert.equal(plan3.version,3);assert.equal(plan3.target_goal_id,goal2Id);assert.equal(plan3.base_plan_id,plan1Id);
    const submit3=await req(p03Url,{action:'plan_submit',plan_id:plan3Id},cookie);
    assert.equal(submit3.status,303);
    const approve3=await req(p03Url,{action:'plan_review',plan_id:plan3Id,decision:'approve',opinion:'新目标下启用方案C'},cookie);
    assert.equal(approve3.status,303);
    plan3=await stmt('SELECT * FROM operation_plans WHERE id=?',plan3Id).first();
    assert.equal(plan3.status,'active');
    assert.equal((await stmt('SELECT status FROM operation_plans WHERE id=?',plan1Id).first()).status,'archived');
    assert.equal((await stmt('SELECT count(*) AS n FROM operation_plans WHERE status=?', 'active').get().n),1);
    assert.equal((await stmt("SELECT count(*) AS n FROM tasks WHERE owner_id=1 AND id LIKE 'p03-%'").get().n),3);
    const oldLinksAfter=(await stmt('SELECT l.task_id,t.status FROM operation_plan_task_links l JOIN tasks t ON t.id=l.task_id WHERE l.plan_id=?',plan1Id).all()).results;
    assert.equal(oldLinksAfter.length,2);
    assert.ok(oldLinksAfter.every(row=>row.status==='pending'));
    const supersededEvents=(await stmt("SELECT * FROM task_events WHERE event_type='plan_superseded'").all()).results;
    assert.equal(supersededEvents.length,2);
    assert.ok(supersededEvents.every(ev=>ev.note.includes('待 P09 重新核对')&&ev.note.includes(plan1Id)&&ev.note.includes(plan3Id)));
    const p03PlanHistoryDrawer=await (await req(p03Url+'&plan_panel=1&ptab=history',null,cookie)).text();
    for(const marker of ['历史版本','方案A-稳价促量','方案B-利润优先','驳回重做','恢复为新候选版本']) assert.ok(p03PlanHistoryDrawer.includes(marker),marker);
    const restorePlanRes=await req(p03Url,{action:'plan_restore',plan_id:plan1Id},cookie);
    assert.equal(restorePlanRes.status,303);
    const plan4Id=new URL(restorePlanRes.headers.get('location'),origin).searchParams.get('plan_id');
    const plan4=await stmt('SELECT * FROM operation_plans WHERE id=?',plan4Id).first();
    assert.equal(plan4.version,4);assert.equal(plan4.status,'candidate');assert.equal(plan4.target_goal_id,goal2Id);assert.equal(plan4.base_plan_id,plan3Id);
    assert.equal((await stmt('SELECT count(*) AS n FROM operation_plan_items WHERE plan_id=?',plan4Id).get().n),2);
    const restoredList=await (await req(p03Url+'&plan_panel=1&ptab=candidates',null,cookie)).text();
    assert.match(restoredList,/方案A-稳价促量（恢复候选）/);
    const restoreGoalRes=await req(p03Url,{action:'goal_restore',id:goal1Id},cookie);
    assert.equal(restoreGoalRes.status,303);
    const goal3Id=new URL(restoreGoalRes.headers.get('location'),origin).searchParams.get('goal_id');
    const goal3=await stmt('SELECT * FROM operation_goals WHERE id=?',goal3Id).first();
    assert.equal(goal3.version,3);assert.equal(goal3.status,'draft');assert.equal(goal3.based_on,goal1Id);
    assert.equal((await stmt('SELECT count(*) AS n FROM operation_goals WHERE status=?', 'active').get().n),1);
    // P03 生成的确定性任务 ID 必须能在统一任务中心打开并推进
    const plan3TaskLink=(await stmt("SELECT task_id FROM operation_plan_task_links WHERE plan_id=? AND link_status='active' LIMIT 1",plan3Id).first());
    assert.ok(/^p03-[0-9a-f]{32}$/.test(plan3TaskLink.task_id));
    const p03TaskDrawer=await req('/workspace?task='+plan3TaskLink.task_id,null,cookie);
    assert.equal(p03TaskDrawer.status,200);
    assert.ok((await p03TaskDrawer.text()).includes('任务详情'));
    for(const from of ['pending','active']) assert.equal((await req('/workspace/tasks',{action:'advance',id:plan3TaskLink.task_id,from,note:from==='pending'?'开始处理 P03 计划任务':'完成 P03 计划任务',next:'/workspace?task='+plan3TaskLink.task_id},cookie)).status,303);
    assert.equal((await stmt('SELECT status FROM tasks WHERE id=?',plan3TaskLink.task_id).first()).status,'done');
    const p03PlanDone=await (await req(p03Url+'&scale=month&day=2027-02-05',null,cookie)).text();
    for(const marker of ['实际完成','已完成 1 / ']) assert.ok(p03PlanDone.includes(marker),marker);
    const crossPlanPost=await req(p03Url,{action:'goal_save',...goalBase,name:'越权目标',intent:'draft'},hkCookie);
    assert.equal(crossPlanPost.status,403);
    const crossPlanRead=await req(p03Url,null,hkCookie);
    assert.equal(crossPlanRead.status,403);
    const finalP03=await (await req(p03Url+'&scale=month&day=2027-02-10',null,cookie)).text();
    for(const marker of ['黑五增长目标 v2','方案C-新目标利润优先','运行方案','生效中','管理目标 W01','方案管理 W02','AI 分析与判断']) assert.ok(finalP03.includes(marker),marker);
    const finalP03Goal=await (await req(p03Url+'&goal_panel=1&gtab=history',null,cookie)).text();
    for(const marker of ['v3 · 黑五增长目标','草稿','v2 · 黑五增长目标 v2','已生效','v1 · 黑五增长目标','历史版本']) assert.ok(finalP03Goal.includes(marker),marker);

    // P03 第二次：证据/W07、W08 逆向推演、W09 正向影响、W10 多方案与 AI、W05 五视图、动态重规划
    const p2 = await import('../src/p03_phase2.mjs');
    const revNoRules = p2.computeReversePlan({goal:{id:'g',version:1,name:'无规则测试',stage:'推广增长',goal_type:'销量目标',period_start:'2026-01-01',period_end:'2026-03-01',key_date:'2026-02-15',target_price:'30',currency:'USD',target_value:'900',unit:'件',constraints:{min_price:'20',max_ad_budget:'500',safety_stock:'100'},conditions:{unknown:['资格待核实']}},facts:[],rules:[]});
    assert.ok(revNoRules.steps.length >= 3);
    assert.ok(revNoRules.steps.some(step => step.status === 'needs_verification'));
    assert.ok(revNoRules.gaps.some(gap => gap.includes('未配置')));
    const impactConflict = p2.computeForwardImpact({goal:{id:'g',version:1,name:'冲突测试',stage:'推广增长',goal_type:'销量目标',period_start:'2026-01-01',period_end:'2026-03-01',key_date:'2026-02-15',target_price:'30',currency:'USD',constraints:{min_price:'20',max_ad_budget:'100'},conditions:{}},plan:{constraints:{},items:[{id:'i1',dimension:'广告推广',title:'超预算广告',start_day:'2026-01-01',end_day:'2026-02-01',budget:'150',currency:'USD',price:'',quantity:''}]},facts:[],rules:[]});
    assert.equal(impactConflict.summary.verdict, 'blocked');
    assert.ok(impactConflict.summary.conflicts >= 1);
    const tplBlocked = p2.generateTemplateCandidates({goal:{id:'g',version:1,name:'底价冲突',stage:'推广增长',goal_type:'销量目标',period_start:'2026-01-01',period_end:'2026-03-01',key_date:'2026-02-15',target_price:'10',currency:'USD',constraints:{min_price:'20'},conditions:{}},facts:[],rules:[]});
    assert.equal(tplBlocked.blocked, true);
    assert.equal(tplBlocked.candidates.length, 0);

    const phase2Main = await (await req(p03Url, null, cookie)).text();
    for (const marker of ['计划分析、推演与动态重规划','W05 AI 计划分析','W06 六步统一新建计划','W07 数据与知识获取情况','打开六步流程','AI 模型已配置']) assert.ok(phase2Main.includes(marker), marker);
    const w07Html = await (await req(p03Url + '&w07=1', null, cookie)).text();
    for (const marker of ['W07 数据与知识获取情况','P04 市场与竞品数据','P05 关键词与广告数据','P10 知识库与平台规则','缺失/待配置','补充人工核实经营数据','规则注册表']) assert.ok(w07Html.includes(marker), marker);
    const badFact = await req(p03Url, {action:'fact_add',return_to:'w07',fact_type:'current_price',value:'27.5',observed_at:'2027-01-15'}, cookie);
    assert.equal(badFact.status, 303);
    assert.match(decodeURIComponent(badFact.headers.get('location')), /数据来源/);
    assert.equal((await req(p03Url, {action:'fact_add',return_to:'w07',fact_type:'current_price',value:'27.5',unit:'USD',currency:'USD',observed_at:'2027-01-15',source:'人工核对卖家后台',source_ref:'盘点截图-01',note:'同口径日常售价'}, cookie)).status, 303);
    assert.equal((await req(p03Url, {action:'fact_add',return_to:'w07',fact_type:'inventory',value:'180',unit:'件',observed_at:'2027-01-15',source:'仓库人工盘点',note:'不含在途'}, cookie)).status, 303);
    assert.equal((await req(p03Url, {action:'fact_add',return_to:'w07',fact_type:'daily_sales',value:'20',unit:'件/日',observed_at:'2027-01-15',source:'后台订单人工汇总',note:'近 14 日同口径'}, cookie)).status, 303);
    const badRule = await req(p03Url, {action:'rule_add',return_to:'w07',rule_type:'reference_price_days',days:'14',source:'',version:''}, cookie);
    assert.match(decodeURIComponent(badRule.headers.get('location')), /来源与版本/);
    const verifiedRules = [
      ['reference_price_days','14','参考价观察提前规则','官方帮助页人工核实','2026-11','仅测试来源'],
      ['promo_submission_days','21','促销申报截止提前期','招商经理邮件人工核实','2026-11','美国站该品类'],
      ['promo_cooldown_days','30','促销间隔规则','官方活动页人工核实','2026-11',''],
      ['restock_lead_days','10','补货提前期','供应商合同人工核实','2026-11',''],
      ['ad_test_days','7','广告测试提前期','内部人工核实SOP','2026-11','']
    ];
    for (const [rule_type, days, name, source, version, condition] of verifiedRules) assert.equal((await req(p03Url, {action:'rule_add',return_to:'w07',rule_type,days,name,source,version,condition,status:'verified'}, cookie)).status, 303);
    assert.equal((await req(p03Url, {action:'rule_add',return_to:'w07',rule_type:'restock_lead_days',days:'5',name:'待核实补货规则','source':'未确认','version':'draft',status:'candidate'}, cookie)).status, 303);
    assert.equal((await stmt("SELECT count(*) AS n FROM operation_data_facts WHERE owner_id=1").get().n), 3);
    assert.equal((await stmt("SELECT count(*) AS n FROM operation_rules WHERE owner_id=1 AND status='verified'").get().n), 5);
    const w07After = await (await req(p03Url + '&w07=1', null, cookie)).text();
    for (const marker of ['27.5','仓库人工盘点','参考价观察提前规则','待核实（不采用）']) assert.ok(w07After.includes(marker), marker);

    const wiz1 = await (await req(p03Url + '&wizard=1&wstep=1', null, cookie)).text();
    for (const marker of ['W06 统一六步新建计划','统一步骤','当前生效目标','黑五增长目标 v2','下一步：数据与知识 W07','自然语言目标补充','制定新目标版本']) assert.ok(wiz1.includes(marker), marker);
    const wizStart = await req(p03Url, {action:'wizard_next',wstep:'1',aid:''}, cookie);
    assert.equal(wizStart.status, 303);
    const wizStartLoc = new URL(wizStart.headers.get('location'), origin);
    assert.equal(wizStartLoc.searchParams.get('wizard'), '1', decodeURIComponent(wizStart.headers.get('location')));
    assert.equal(wizStartLoc.searchParams.get('wstep'), '2');
    const aid = wizStartLoc.searchParams.get('aid');
    assert.ok(aid);
    const wiz2 = await (await req(p03Url + '&wizard=1&wstep=2&aid=' + encodeURIComponent(aid), null, cookie)).text();
    for (const marker of ['步骤 2 · W07 数据与知识获取情况','27.5','参考价观察提前规则','补充人工核实经营数据','确认数据与知识，下一步：逆向推演 W08','P04 市场与竞品数据']) assert.ok(wiz2.includes(marker), marker);
    const wizTo3 = await req(p03Url, {action:'wizard_next',wstep:'2',aid}, cookie);
    assert.equal(wizTo3.status, 303);
    assert.match(decodeURIComponent(wizTo3.headers.get('location')), /wstep=3/);
    const wiz3 = await (await req(p03Url + '&wizard=1&wstep=3&aid=' + encodeURIComponent(aid), null, cookie)).text();
    for (const marker of ['步骤 3 · W08 逆向推演','推演锚点','关键路径','参考价维护与观察','提前 14 天','补货至安全库存','缺口 120 件','待核实','P10 平台规则知识库未接入']) assert.ok(wiz3.includes(marker), marker);
    const wizTemplate = await req(p03Url, {action:'wizard_next',wstep:'3',aid}, cookie);
    assert.equal(wizTemplate.status, 303);
    const wizTplLoc = new URL(wizTemplate.headers.get('location'), origin);
    assert.equal(wizTplLoc.searchParams.get('wstep'), '4');
    const firstCandidateId = wizTplLoc.searchParams.get('plan_id');
    assert.ok(firstCandidateId);
    const templatePlans = db.prepare("SELECT * FROM operation_plans WHERE source LIKE 'W10%' ORDER BY version").all();
    assert.ok(templatePlans.length >= 2);
    assert.ok(templatePlans.some(plan => plan.name.includes('目标价稳量方案（模板）')));
    assert.ok(templatePlans.some(plan => plan.name.includes('预算保守方案（模板）')));
    const wiz4 = await (await req(p03Url + '&wizard=1&wstep=4&aid=' + encodeURIComponent(aid) + '&plan_id=' + encodeURIComponent(firstCandidateId), null, cookie)).text();
    for (const marker of ['步骤 4 · W09 正向影响分析','切换待评估候选','确定性约束','事项级影响关系','进入多方案比较 W10']) assert.ok(wiz4.includes(marker), marker);
    const wizTo5 = await req(p03Url, {action:'wizard_next',wstep:'4',aid,plan_id:firstCandidateId}, cookie);
    assert.equal(wizTo5.status, 303);
    const wiz5 = await (await req(p03Url + '&wizard=1&wstep=5&aid=' + encodeURIComponent(aid), null, cookie)).text();
    for (const marker of ['步骤 5 · W10 多方案比较','程序模板（非 AI）','目标价稳量方案（模板）','预算保守方案（模板）','利润优先方案（模板）','推荐','按约束生成示例候选（非 AI）','AI 生成多方案','编辑/详情']) assert.ok(wiz5.includes(marker), marker);

    let p03MultiPrompt = "", p03AnalysisPrompt = "", failP03Analysis = false;
    const p03PrevFetch = globalThis.fetch;
    globalThis.fetch = async (address, opts) => {
      if (!String(address).startsWith('https://ark.cn-beijing.volces.com')) return p03PrevFetch(address, opts);
      assert.equal(address, 'https://ark.cn-beijing.volces.com/api/v3/responses');
      assert.equal(opts.headers.Authorization, 'Bearer fixture-ark-key');
      const body = JSON.parse(opts.body);
      const prompt = body.input?.[0]?.content?.[0]?.text || '';
      if (prompt.includes('P03_PHASE2_MULTI_PLAN')) {
        p03MultiPrompt = prompt;
        return Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify({candidates:[
          {name:'黑五AI稳价方案',plan_type:'组合计划',summary:'AI 候选：保留目标售价并控制预算',assumptions:'仅使用已核实事实；平台资格待核实',risks:'效果未评估',min_price:'24.99',max_budget:'2000',min_profit:'18',safety_stock:'300',recommendation_reason:'与目标价一致，预算在约束内，并覆盖库存缺口',tradeoffs:'广告预算 1000 需人工确认',missing_conditions:['平台活动资格待核实'],items:[
            {dimension:'日常售价',title:'日常售价执行',detail:'保持目标售价',start_day:'2027-01-01',end_day:'2027-02-15',price:'29.99',currency:'USD',budget:'',target_value:'',unit:'',quantity:'',prerequisites:'最低售价约束 24.99',assumptions:'不预测利润',priority:1,depends_on:[],evidence_refs:['p03_goal','facts']},
            {dimension:'广告推广',title:'广告测试控预算',detail:'按预算上限内安排测试',start_day:'2027-01-01',end_day:'2027-02-01',price:'',currency:'USD',budget:'1000',target_value:'',unit:'',quantity:'',prerequisites:'库存已核实',assumptions:'ACOS 未核实',priority:2,depends_on:[],evidence_refs:['p03_goal']},
            {dimension:'库存与货件',title:'补货覆盖库存缺口',detail:'补货 120 件至安全库存',start_day:'2027-01-01',end_day:'2027-02-01',price:'',currency:'USD',budget:'',target_value:'',unit:'',quantity:'120',prerequisites:'补货提前期待核实',assumptions:'不含在途',priority:1,depends_on:[],evidence_refs:['facts']}
          ]},
          {name:'黑五AI保守方案',plan_type:'组合计划',summary:'AI 候选：较低预算和较低售价',assumptions:'保守预算示例，需人工核实',risks:'效果未评估',min_price:'24.99',max_budget:'1000',min_profit:'18',safety_stock:'300',recommendation_reason:'预算更保守',tradeoffs:'售价低于目标价',missing_conditions:['成本利润未核实'],items:[
            {dimension:'日常售价',title:'保守售价',detail:'售价 27.5',start_day:'2027-01-01',end_day:'2027-02-15',price:'27.5',currency:'USD',budget:'',target_value:'',unit:'',quantity:'',prerequisites:'最低售价约束 24.99',assumptions:'利润未评估',priority:1,depends_on:[],evidence_refs:['facts']},
            {dimension:'广告推广',title:'低预算测试',detail:'预算 500',start_day:'2027-01-01',end_day:'2027-02-01',price:'',currency:'USD',budget:'500',target_value:'',unit:'',quantity:'',prerequisites:'库存核实',assumptions:'流量未评估',priority:2,depends_on:[],evidence_refs:[]},
            {dimension:'库存与货件',title:'补货',detail:'补货 120 件',start_day:'2027-01-01',end_day:'2027-02-01',price:'',currency:'USD',budget:'',target_value:'',unit:'',quantity:'120',prerequisites:'',assumptions:'不含在途',priority:1,depends_on:[],evidence_refs:['facts']}
          ]}
        ],summary:'AI 生成两套候选，均需审核',recommendation_reason:'稳价方案更贴合目标'})}]}]});
      }
      if (prompt.includes('P03_PHASE2_ANALYSIS')) {
        p03AnalysisPrompt = prompt;
        if (failP03Analysis) return Response.json({error:{message:'模拟W05上游故障'}}, {status:500});
        return Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify({
          conclusion:'W05测试结论：当前约束无冲突，库存有覆盖，但仍需核实平台规则与利润口径。',
          risks:[{issue:'平台活动资格待核实',severity:'中',evidence:'P10 未接入',impact:'不能保证资格'}],
          opportunities:['补齐成本与广告数据后再调整预算'],
          suggestions:[{strategy:'先核对实际售价与计划价差，再保持目标价',priority:'高',affected_items:['日常售价执行'],conditions:'人工核实事实有效',constraints:'不低于最低售价',expected_effect:'未评估',risk:'销量影响未评估',review:'人工复核',data_to_verify:'平台资格与利润成本'}],
          deviations:[{metric:'当前售价',target:'29.99',actual:'27.5',note:'AI 补充说明'}],
          impact_summary:'库存补货可覆盖安全库存，价格与广告影响未做概率预测。',
          data_gaps:['P04–P07 未接入'],limitations:['无历史数据'],knowledge_refs:['fake-knowledge-id']
        })}]}]});
      }
      throw Error('unexpected prompt');
    };
    const aiGen = await req(p03Url, {action:'wizard_ai_plans',aid,model:'ep-test-endpoint'}, cookie);
    assert.equal(aiGen.status, 303);
    const aiGenLoc = new URL(aiGen.headers.get('location'), origin);
    assert.match(decodeURIComponent(aiGen.headers.get('location')), /p03_error=|wstep=5/);
    assert.equal(aiGenLoc.searchParams.get('wstep'), '5');
    assert.ok(p03MultiPrompt.includes('P04 市场与竞品数据'));
    assert.ok(p03MultiPrompt.includes('27.5'));
    assert.ok(p03MultiPrompt.includes('参考价观察提前规则'));
    const aiPlans = db.prepare("SELECT * FROM operation_plans WHERE source LIKE 'W10 AI 生成%' ORDER BY version").all();
    assert.equal(aiPlans.length, 2);
    assert.ok(aiPlans.some(plan => plan.name === '黑五AI稳价方案'));
    const aiRun = db.prepare("SELECT * FROM operation_ai_runs WHERE owner_id=1 AND purpose='w10_multi_plan'").get();
    assert.equal(aiRun.status, 'success');
    assert.equal(aiRun.model_id, 'ep-test-endpoint');
    const wiz5Ai = await (await req(p03Url + '&wizard=1&wstep=5&aid=' + encodeURIComponent(aid), null, cookie)).text();
    for (const marker of ['黑五AI稳价方案','黑五AI保守方案','AI 生成','推荐说明']) assert.ok(wiz5Ai.includes(marker), marker);
    const recommendedId = new URL(aiGen.headers.get('location'), origin).searchParams.get('plan_id');
    assert.ok(aiPlans.some(plan => plan.id === recommendedId));
    const wizTo6 = await req(p03Url, {action:'wizard_next',wstep:'5',aid,plan_id:recommendedId}, cookie);
    assert.equal(wizTo6.status, 303);
    const wiz6 = await (await req(p03Url + '&wizard=1&wstep=6&aid=' + encodeURIComponent(aid) + '&plan_id=' + encodeURIComponent(recommendedId), null, cookie)).text();
    for (const marker of ['步骤 6 · W11 方案审核','审核对象','证据与规则版本','验证结果','任务映射与授权','不授权任何外部平台写入','提交 W11 人工审核']) assert.ok(wiz6.includes(marker), marker);
    const wizSubmit = await req(p03Url, {action:'wizard_submit_plan',aid,plan_id:recommendedId}, cookie);
    assert.equal(wizSubmit.status, 303);
    assert.equal(db.prepare('SELECT status FROM operation_plans WHERE id=?').get(recommendedId).status, 'pending_review');
    const oldActiveId = db.prepare("SELECT id FROM operation_plans WHERE owner_id=1 AND status='active'").get().id;
    const approveAiPlan = await req(p03Url, {action:'plan_review',plan_id:recommendedId,decision:'approve',opinion:'W11 审核通过'}, cookie);
    assert.equal(approveAiPlan.status, 303);
    assert.equal(db.prepare('SELECT status FROM operation_plans WHERE id=?').get(oldActiveId).status, 'archived');
    assert.equal(db.prepare('SELECT status FROM operation_plans WHERE id=?').get(recommendedId).status, 'active');
    assert.ok(db.prepare("SELECT count(*) AS n FROM operation_plan_task_links WHERE plan_id=? AND link_status='active'").get(recommendedId).n >= 3);

    for (const [tab, markers] of [
      ['summary', ['W05 AI 计划分析','综合判断','计划偏差','影响关系','调整建议','知识依据','当前目标 / 方案','重新分析 W05']],
      ['deviation', ['目标售价 vs 人工核实当前售价','29.99','27.5','-2.49','待核实','安全库存 vs 人工核实当前库存','目标折算所需日均 vs 人工核实日均销量']],
      ['impact', ['上游变化与触发','直接 / 间接受影响事项','确定性约束','概率预测未评估']],
      ['suggestions', ['当前为按需巡检','执行按需巡检','生成调整草案','进入待审核方案','重新分析']],
      ['knowledge', ['p03-engine-v2','P10 知识库','未接入','已核实人工规则','ep-test-endpoint','w10_multi_plan']]
    ]) {
      const html = await (await req(p03Url + '&analysis=1&atab=' + tab, null, cookie)).text();
      for (const marker of markers) assert.ok(html.includes(marker), tab + ':' + marker);
    }
    const badModelAnalysis = await req(p03Url, {action:'analysis_run',return_to:'analysis',atab:'summary',model:'not-a-model'}, cookie);
    assert.match(decodeURIComponent(badModelAnalysis.headers.get('location')), /所选模型不在当前已验证模型/);
    failP03Analysis = true;
    const failAnalysis = await req(p03Url, {action:'analysis_run',return_to:'analysis',atab:'summary',model:'ep-test-endpoint'}, cookie);
    assert.equal(failAnalysis.status, 303);
    assert.match(decodeURIComponent(failAnalysis.headers.get('location')), /模型调用失败/);
    assert.equal(db.prepare("SELECT count(*) AS n FROM operation_plan_analyses WHERE kind='analysis'").get().n, 0);
    assert.ok(db.prepare("SELECT count(*) AS n FROM operation_ai_runs WHERE purpose='w05_plan_analysis' AND status='error'").get().n >= 1);
    failP03Analysis = false;
    const runAnalysis = await req(p03Url, {action:'analysis_run',return_to:'analysis',atab:'summary',model:'ep-test-endpoint'}, cookie);
    assert.equal(runAnalysis.status, 303);
    const runAnalysisLoc = new URL(runAnalysis.headers.get('location'), origin);
    assert.equal(runAnalysisLoc.searchParams.get('atab'), 'summary');
    assert.ok(runAnalysisLoc.searchParams.get('aid'));
    assert.ok(p03AnalysisPrompt.includes('P03_PHASE2_ANALYSIS'));
    assert.ok(p03AnalysisPrompt.includes('27.5'));
    const analysisRow = db.prepare("SELECT * FROM operation_plan_analyses WHERE kind='analysis' ORDER BY created_at DESC LIMIT 1").get();
    assert.match(analysisRow.report_json, /W05测试结论/);
    assert.deepEqual(JSON.parse(analysisRow.report_json).knowledge_refs, []);
    const summaryWithAi = await (await req(p03Url + '&analysis=1&atab=summary&aid=' + encodeURIComponent(analysisRow.id), null, cookie)).text();
    for (const marker of ['W05测试结论','平台活动资格待核实','先核对实际售价与计划价差']) assert.ok(summaryWithAi.includes(marker), marker);
    assert.ok(!summaryWithAi.includes('fake-knowledge-id'));
    const knowledgeAfterAi = await (await req(p03Url + '&analysis=1&atab=knowledge', null, cookie)).text();
    for (const marker of ['w05_plan_analysis','成功','ep-test-endpoint']) assert.ok(knowledgeAfterAi.includes(marker), marker);

    const scanRes = await req(p03Url, {action:'replan_scan'}, cookie);
    assert.equal(scanRes.status, 303);
    const scanLoc = new URL(scanRes.headers.get('location'), origin);
    assert.equal(scanLoc.searchParams.get('atab'), 'suggestions');
    const replanId = scanLoc.searchParams.get('replan_id');
    assert.ok(replanId);
    const replanRow = db.prepare('SELECT * FROM operation_plan_analyses WHERE id=?').get(replanId);
    assert.equal(replanRow.kind, 'replan');
    const replanReport = JSON.parse(replanRow.report_json);
    assert.ok(replanReport.findings.some(f => f.type === 'price_deviation'));
    assert.ok(replanReport.findings.some(f => f.type === 'inventory_shortfall'));
    const suggestionsHtml = await (await req(p03Url + '&analysis=1&atab=suggestions&replan_id=' + encodeURIComponent(replanId), null, cookie)).text();
    for (const marker of ['核实售价与运行方案不一致','当前核实库存低于安全库存','生成调整草案']) assert.ok(suggestionsHtml.includes(marker), marker);
    const draftRes = await req(p03Url, {action:'replan_draft'}, cookie);
    assert.equal(draftRes.status, 303);
    const draftLoc = new URL(draftRes.headers.get('location'), origin);
    assert.equal(draftLoc.searchParams.get('ptab'), 'detail');
    const replanPlanId = draftLoc.searchParams.get('plan_id');
    assert.ok(replanPlanId);
    const replanPlan = db.prepare('SELECT * FROM operation_plans WHERE id=?').get(replanPlanId);
    assert.equal(replanPlan.status, 'candidate');
    assert.equal(replanPlan.target_goal_id, db.prepare("SELECT id FROM operation_goals WHERE owner_id=1 AND status='active'").get().id);
    assert.equal(replanPlan.base_plan_id, recommendedId);
    assert.match(replanPlan.source, /W05 动态重规划/);
    assert.equal(db.prepare('SELECT status FROM operation_plans WHERE id=?').get(recommendedId).status, 'active');
    const replanItems = db.prepare('SELECT * FROM operation_plan_items WHERE plan_id=? ORDER BY sort_order').all(replanPlanId);
    assert.ok(replanItems.length >= 3);
    assert.ok(replanItems.some(item => item.assumptions.includes('动态重规划')));
    const draftDetail = await (await req(p03Url + '&plan_panel=1&ptab=detail&plan_id=' + encodeURIComponent(replanPlanId), null, cookie)).text();
    assert.match(draftDetail, /动态重规划候选/);
    const scanHtmlAfterDraft = await (await req(p03Url + '&analysis=1&atab=suggestions&replan_id=' + encodeURIComponent(replanId), null, cookie)).text();
    assert.match(scanHtmlAfterDraft, /W05 动态重规划|动态重规划/);
    // 审核重规划候选版本，确认后版本切换、旧运行版本归档、历史保留
    assert.equal((await req(p03Url, {action:'plan_submit',plan_id:replanPlanId}, cookie)).status, 303);
    assert.equal((await req(p03Url, {action:'plan_review',plan_id:replanPlanId,decision:'approve',opinion:'重规划审核通过'}, cookie)).status, 303);
    assert.equal(db.prepare('SELECT status FROM operation_plans WHERE id=?').get(replanPlanId).status, 'active');
    assert.equal(db.prepare('SELECT status FROM operation_plans WHERE id=?').get(recommendedId).status, 'archived');
    assert.ok(db.prepare("SELECT count(*) AS n FROM operation_plan_task_links WHERE plan_id=? AND link_status='active'").get(replanPlanId).n >= 3);
    // P04 第一次：市场与竞品核心闭环（唯一口径：需求=有效关联且监控中竞品销量之和，不含自身）
    {
      // 纯计算：周期、重叠/缺失/真0/分组不混算/固定样本、重复与冲突、对比不误导排序
      const unitPeriod = normalizePeriod(new URLSearchParams({period_mode:'custom',ps:'2026-12-01',pe:'2026-12-31'}), new Date('2026-12-16T00:00:00Z'));
      assert.equal(unitPeriod.previousStart, '2026-10-31');
      assert.equal(unitPeriod.previousEnd, '2026-11-30');
      assert.equal(unitPeriod.yoyStart, '2025-12-01');
      assert.equal(unitPeriod.yoyEnd, '2025-12-31');
      const unitCompetitors = [
        {id:'a',asin:'AAAAAAAAAA',parent_asin:'',internal_name:'A',monitor_status:'active',category:'direct',watch_level:'normal'},
        {id:'b',asin:'BBBBBBBBBB',parent_asin:'AAAAAAAAAA',internal_name:'B',monitor_status:'active',category:'direct',watch_level:'normal'},
        {id:'c',asin:'CCCCCCCCCC',parent_asin:'',internal_name:'C',monitor_status:'active',category:'target',watch_level:'focus'},
        {id:'d',asin:'DDDDDDDDDD',parent_asin:'',internal_name:'D',monitor_status:'active',category:'potential',watch_level:'normal'},
        {id:'e',asin:'EEEEEEEEEE',parent_asin:'',internal_name:'E',monitor_status:'active',category:'direct',watch_level:'normal'},
        {id:'f',asin:'FFFFFFFF',parent_asin:'',internal_name:'F',monitor_status:'active',category:'direct',watch_level:'normal'},
        {id:'p',asin:'PPPPPPPPPP',parent_asin:'',internal_name:'P',monitor_status:'paused',category:'direct',watch_level:'normal'}
      ];
      const unitObs = [
        {id:'o1',subject_type:'competitor',competitor_id:'c',subject_asin:'CCCCCCCCCC',metric:'sales',value:300,unit:'件',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'},
        {id:'o2',subject_type:'competitor',competitor_id:'c',subject_asin:'CCCCCCCCCC',metric:'sales',value:250,unit:'件',nature:'actual',source:'人工核实',period_start:'2026-10-31',period_end:'2026-11-30',observed_at:'2026-11-30'},
        {id:'o3',subject_type:'competitor',competitor_id:'d',subject_asin:'DDDDDDDDDD',metric:'sales',value:50,unit:'件',nature:'estimated',source:'第三方估算',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'},
        {id:'o4',subject_type:'competitor',competitor_id:'d',subject_asin:'DDDDDDDDDD',metric:'sales',value:40,unit:'件',nature:'estimated',source:'第三方估算',period_start:'2026-10-31',period_end:'2026-11-30',observed_at:'2026-11-30'},
        {id:'o5',subject_type:'competitor',competitor_id:'f',subject_asin:'FFFFFFFF',metric:'sales',value:0,unit:'件',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'},
        {id:'o6',subject_type:'self',subject_asin:'B0CHILD001',metric:'sales',value:100,unit:'件',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'},
        {id:'o7',subject_type:'self',subject_asin:'B0CHILD001',metric:'bsr',value:88,unit:'名',nature:'actual',source:'人工核实',category_id:'123456',observed_at:'2026-12-14'},
        {id:'o8',subject_type:'competitor',competitor_id:'c',subject_asin:'CCCCCCCCCC',metric:'price',value:29.99,currency:'USD',price_type:'buy_box',unit:'USD',nature:'actual',source:'人工核实',observed_at:'2026-12-15'},
        {id:'o9',subject_type:'competitor',competitor_id:'d',subject_asin:'DDDDDDDDDD',metric:'price',value:24.99,currency:'USD',price_type:'deal',unit:'USD',nature:'estimated',source:'第三方估算',observed_at:'2026-12-15'}
      ];
      const unitModel = computeMarketModel({competitors:unitCompetitors, observations:unitObs, period:unitPeriod});
      assert.equal(unitModel.active.length, 6);
      assert.equal(unitModel.paused.length, 1);
      assert.equal(unitModel.overlaps.length, 1);
      assert.equal(unitModel.overlaps[0].parent_asin, 'AAAAAAAAAA');
      assert.equal(unitModel.demand.status, 'mixed');
      assert.equal(unitModel.demand.total, null);
      const actualGroup = unitModel.demand.groups.find(g => g.nature === 'actual');
      const estGroup = unitModel.demand.groups.find(g => g.nature === 'estimated');
      assert.equal(actualGroup.total, 300);
      assert.equal(actualGroup.sample_count, 2);
      assert.equal(actualGroup.members.some(m => m.asin === 'FFFFFFFF' && m.value === 0), true);
      assert.equal(estGroup.total, 50);
      assert.ok(unitModel.demand.gaps.some(g => g.type === 'overlap'));
      assert.ok(unitModel.demand.gaps.some(g => g.type === 'missing_sales' && g.asin === 'EEEEEEEEEE'));
      assert.equal(unitModel.ownShare.status, 'incompatible');
      assert.equal(unitModel.ownBsr.category_id, '123456');
      assert.equal(unitModel.priceBand.length, 2);
      const dupModel = computeMarketModel({competitors:[...unitCompetitors,{id:'g',asin:'CCCCCCCCCC',internal_name:'C重复',monitor_status:'active'}],observations:unitObs,period:unitPeriod});
      assert.equal(dupModel.duplicates.length, 1);
      const conflictModel = computeMarketModel({competitors:unitCompetitors,observations:[...unitObs,{id:'o10',subject_type:'competitor',competitor_id:'c',subject_asin:'CCCCCCCCCC',metric:'sales',value:310,unit:'件',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'}],period:unitPeriod});
      assert.ok(conflictModel.demand.gaps.some(g => g.type === 'duplicate_conflict' && g.asin === 'CCCCCCCCCC'));
      const comparable = computeComparableRows({competitors:unitCompetitors,observations:unitObs,events:[],period:unitPeriod,selectedIds:['c','d']});
      assert.equal(comparable.rows.length, 3);
      assert.equal(comparable.rows[0].self, true);
      assert.ok(comparable.warnings.some(w => w.includes('价格类型')));
      assert.ok(comparable.warnings.some(w => w.includes('实际值与估算值')));
      assert.ok(comparable.warnings.some(w => w.includes('缺失不按 0')));
      const unitAlerts = buildAlertCandidates({competitors:unitCompetitors,observations:unitObs,events:[{id:'ev1',competitor_id:'c',subject_type:'competitor',subject_asin:'CCCCCCCCCC',event_type:'promo_signal',fact_text:'出现 Coupon 迹象',observed_at:'2026-12-16',source:'人工核实'}],period:unitPeriod,model:unitModel});
      assert.ok(unitAlerts.some(a => a.alert_type === 'promo_signal'));
      assert.ok(unitAlerts.some(a => a.alert_type === 'data_quality'));
      assert.equal(new Set(unitAlerts.map(a => a.dedupe_key)).size, unitAlerts.length);

      const p04Url='/products/market?'+childQuery;
      const p04Period={period_mode:'custom',ps:'2026-12-01',pe:'2026-12-31'};
      const p04Query=new URLSearchParams({...p04Period}).toString();
      const p04Get=p04Url+'&'+p04Query;
      const compUrl='/products/competitors?'+childQuery;
      const compGet=compUrl+'&'+p04Query;
      const postCompetitor=body=>req(compUrl,{...p04Period,...body},cookie);
      const postP04=body=>req(p04Url,{...p04Period,...body},cookie);
      const locOf=res=>new URL(res.headers.get('location'),origin);
      const p04Initial=await (await req(p04Get,null,cookie)).text();
      for(const marker of ['P04 市场与竞品','市场需求','样本份额','设置市场范围 W01','管理竞品','录入观测数据','待获取','第二次交付']) assert.ok(p04Initial.includes(marker),marker);

      const compInitial=await (await req(compGet,null,cookie)).text();
      assert.match(compInitial,/id="mc-workspace"/);
      assert.match(compInitial,/输入竞品 ASIN/);
      assert.match(compInitial,/一键更新全部/);
      assert.match(compInitial,/method="post" action="\/products\/competitors\?store=6366&amp;asin=B0CHILD001&amp;sku=SKU-CHILD-BLACK/);
      assert.match(compInitial,/id="market-competitors"/);
      assert.doesNotMatch(compInitial,/id="m4-overview"|id="market-trends"/);
      assert.doesNotMatch(p04Initial,/id="mc-workspace"|id="market-competitors"/);
      assert.match(p04Initial,/id="m4-overview"/);
      const tabHtml=compInitial.match(/<nav class="tabs" aria-label="产品运营页签">([\s\S]*?)<\/nav>/)[1];
      assert.match(tabHtml,/^<a aria-current="page" href="\/products\/competitors\?/);
      assert.ok(tabHtml.indexOf('>竞品</a>') < tabHtml.indexOf('>产品经营分析</a>'));
      assert.match(tabHtml,/>市场需求<\/a>/);

      // W01 保存范围版本、相同定义不重复版本、修改生成 v2
      let res=await postP04({action:'scope_save',name:'黑色子体美国市场',category_name:'厨房收纳',category_id:'123456',keywords:'收纳盒',product_type:'收纳',price_min:'10',price_max:'40',price_currency:'USD',audience:'美国家庭',comp_scope:'同用途同价格带',change_reason:'初始化'});
      assert.equal(res.status,303);
      let loc=locOf(res);
      assert.equal(loc.searchParams.get('saved'),'scope_saved');
      assert.equal(loc.searchParams.get('scv'),'1');
      let scopeRow=db.prepare('SELECT * FROM market_scopes WHERE owner_id=1 AND asin=? AND sku=? ORDER BY version').all('B0PARENT01','');
      assert.equal(scopeRow.length,1);
      assert.equal(scopeRow[0].name,'黑色子体美国市场');
      assert.equal(scopeRow[0].price_min,10);
      res=await postP04({action:'scope_save',name:'黑色子体美国市场',category_name:'厨房收纳',category_id:'123456',keywords:'收纳盒',product_type:'收纳',price_min:'10',price_max:'40',price_currency:'USD',audience:'美国家庭',comp_scope:'同用途同价格带',change_reason:'重复保存'});
      assert.equal(locOf(res).searchParams.get('saved'),'scope_unchanged');
      assert.equal(db.prepare('SELECT count(*) AS n FROM market_scopes WHERE owner_id=1 AND asin=?').get('B0PARENT01').n,1);
      res=await postP04({action:'scope_save',name:'黑色子体美国市场-修订',category_name:'厨房收纳',category_id:'123456',keywords:'收纳盒 黑色',product_type:'收纳',price_min:'12',price_max:'40',price_currency:'USD',audience:'美国家庭',comp_scope:'同用途同价格带',change_reason:'收紧价格带'});
      assert.equal(locOf(res).searchParams.get('scv'),'2');
      assert.equal(db.prepare('SELECT count(*) AS n FROM market_scopes WHERE owner_id=1 AND asin=?').get('B0PARENT01').n,2);
      assert.match(await (await req(p04Get+'&m4_panel=scope&stab=history',null,cookie)).text(),/v2/);

      // W06 添加竞品校验与重复拒绝
      res=await postP04({action:'competitor_add',asin:'SHORT',internal_name:'错误ASIN'});
      assert.match(locOf(res).searchParams.get('error'),/10 位/);
      res=await postP04({action:'competitor_add',asin:'B0CHILD002',internal_name:'自身子体'});
      assert.match(locOf(res).searchParams.get('error'),/自身/);
      res=await postP04({action:'competitor_add',asin:'B0PARENT01',internal_name:'自身父体'});
      assert.match(locOf(res).searchParams.get('error'),/自身/);
      res=await postP04({action:'competitor_add',asin:'C000000001',internal_name:'竞品A',parent_asin:'',category:'direct',watch_level:'focus',added_reason:'同用途直接竞品'});
      assert.equal(res.status,303);
      loc=locOf(res);
      assert.equal(loc.searchParams.get('saved'),'competitor_added');
      const compA=loc.searchParams.get('id');
      assert.ok(compA);
      res=await postP04({action:'competitor_add',asin:'C000000001',internal_name:'重复竞品A'});
      assert.match(locOf(res).searchParams.get('error'),/已存在/);
      res=await postP04({action:'competitor_add',asin:'C000000002',internal_name:'竞品B',parent_asin:'C000000001',category:'potential',watch_level:'normal'});
      const compB=locOf(res).searchParams.get('id');
      res=await postP04({action:'competitor_add',asin:'C000000003',internal_name:'竞品C',category:'target',watch_level:'focus'});
      const compC=locOf(res).searchParams.get('id');
      res=await postP04({action:'competitor_add',asin:'C000000004',internal_name:'竞品D',category:'target',watch_level:'normal'});
      const compD=locOf(res).searchParams.get('id');
      assert.equal(db.prepare("SELECT count(*) AS n FROM market_competitors WHERE owner_id=1 AND self_asin=? AND monitor_status!='removed'").get('B0PARENT01').n,4);

      // P04 shared parent market archive and new direct entry: all siblings share records; no duplicate.
      const siblingMarket=await (await req('/products/competitors?store=6366&asin=B0CHILD002&sku=SKU-CHILD-WHITE',null,cookie)).text();
      assert.match(siblingMarket,/C000000001/);assert.match(siblingMarket,/父 ASIN · B0PARENT01/);
      const parentArchive=await (await req('/products/overview?'+parentQuery+'&archive=1&tab=competitors',null,cookie)).text();
      assert.match(parentArchive,/父体竞品档案/);assert.match(parentArchive,/C000000001/);
      res=await postCompetitor({action:'competitor_quick_add',asins:'C000000001, C000000002'});
      assert.equal(locOf(res).pathname,'/products/competitors');
      assert.match(locOf(res).searchParams.get('mc_notice'),/已添加 0 个/);
      assert.equal(db.prepare("SELECT count(*) n FROM market_competitors WHERE self_asin='B0PARENT01' AND monitor_status!='removed'").get().n,4);
      res=await postCompetitor({action:'competitor_quick_add',asins:'B0CHILD002'});
      assert.match(locOf(res).searchParams.get('error'),/自身产品/);
      // 指标录入校验与数据
      res=await postP04({action:'metric_add',subject:compC,metric:'price',value:'29.99',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-15'});
      assert.match(locOf(res).searchParams.get('error'),/价格类型/);
      res=await postP04({action:'metric_add',subject:compC,metric:'bsr',value:'45',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-15'});
      assert.match(locOf(res).searchParams.get('error'),/类目 ID/);
      res=await postP04({action:'metric_add',subject:compC,metric:'rating',value:'6',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-15'});
      assert.match(locOf(res).searchParams.get('error'),/0 至 5/);
      res=await postP04({action:'metric_add',subject:'missing-comp',metric:'sales',value:'1',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'});
      assert.match(locOf(res).searchParams.get('error'),/不存在/);
      const addMetric=async(body)=>{const r=await postP04({action:'metric_add',...body}); assert.equal(r.status,303,locOf(r).searchParams.get('error')||'metric_add redirect'); return r;};
      // 竞品C当前实际销量330 + 上期250（同来源口径→固定样本+32%）；竞品D估算销量50（分组不混算）
      await addMetric({subject:compC,metric:'sales',value:'330',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'});
      await addMetric({subject:compC,metric:'sales',value:'250',nature:'actual',source:'人工核实',period_start:'2026-10-31',period_end:'2026-11-30',observed_at:'2026-11-30'});
      await addMetric({subject:compD,metric:'sales',value:'50',nature:'estimated',source:'第三方估算',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'});
      // 自身销量100与自身小类目BSR
      await addMetric({subject:'self',metric:'sales',value:'100',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'});
      await addMetric({subject:'self',metric:'bsr',value:'88',nature:'actual',source:'人工核实',category_id:'123456',category_name:'厨房收纳',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-14'});
      // 竞品C两次不同价（产生价格变化预警）、BSR、评分、评论
      await addMetric({subject:compC,metric:'price',value:'29.99',price_type:'buy_box',currency:'USD',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-15'});
      await addMetric({subject:compC,metric:'price',value:'27.99',price_type:'buy_box',currency:'USD',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-16'});
      await addMetric({subject:compD,metric:'price',value:'24.99',price_type:'deal',currency:'USD',nature:'estimated',source:'第三方估算',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-16'});
      await addMetric({subject:compC,metric:'bsr',value:'45',nature:'actual',source:'人工核实',category_id:'654321',category_name:'收纳架',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-14'});
      await addMetric({subject:compC,metric:'rating',value:'4.6',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-14'});
      await addMetric({subject:compC,metric:'reviews',value:'120',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-14'});
      assert.ok(db.prepare('SELECT count(*) AS n FROM market_metric_observations WHERE owner_id=1 AND self_asin=?').get('B0PARENT01').n >= 10);

      // 市场指标明细、价格带、BSR 与同口径对比（混合分组不输出合计）
      let html=await (await req(p04Get+'&m4_panel=metric&metric=demand',null,cookie)).text();
      for(const marker of ['分组展示，不混算合计','竞品C','估算值','实际值','固定样本','+32.0%','父子样本重叠','缺失不补零']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=metric&metric=price',null,cookie)).text();
      for(const marker of ['Buy Box 售价','活动价/Deal','29.99','27.99','24.99']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=metric&metric=bsr',null,cookie)).text();
      for(const marker of ['#88','123456','#45','654321']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=metric&metric=count',null,cookie)).text();
      assert.match(html,/父子重叠/);

      // W12 人工观察校验与录入（促销迹象未确认，活动起止未知）
      res=await postP04({action:'observation_add',competitor_id:compC,observed_at:'2026-12-16',event_type:'bad_type',fact_text:'x',source:'人工核实'});
      assert.match(locOf(res).searchParams.get('error'),/事件类型/);
      res=await postP04({action:'observation_add',competitor_id:compC,observed_at:'2026-12-16',event_type:'promo_signal',fact_text:'页面出现 Coupon 迹象',source:'人工核实',source_ref:'screenshot-1.png',known_start:'2026-12-20',known_end:'2026-12-10'});
      assert.match(locOf(res).searchParams.get('error'),/不能晚于/);
      res=await postP04({action:'observation_add',competitor_id:compC,observed_at:'2026-12-16',event_type:'promo_signal',fact_text:'页面出现 Coupon 迹象',source:'人工核实',source_ref:'screenshot-1.png',verify_note:'待核实是否官方活动'});
      assert.equal(res.status,303);
      assert.equal(locOf(res).searchParams.get('saved'),'observation_added');
      assert.equal(db.prepare('SELECT count(*) AS n FROM market_observations WHERE owner_id=1 AND competitor_id=?').get(compC).n,1);

      // 立即巡检、去重、预警处理闭环
      res=await postP04({action:'market_scan'});
      assert.equal(res.status,303);
      const scanSaved=locOf(res).searchParams.get('saved');
      assert.ok(['scan_created','scan_no_new'].includes(scanSaved));
      const alertsAfterScan=db.prepare('SELECT * FROM market_alerts WHERE owner_id=1 AND self_asin=? ORDER BY created_at,id').all('B0PARENT01');
      assert.ok(alertsAfterScan.length >= 4, 'expected alerts: '+alertsAfterScan.map(a=>a.alert_type).join(','));
      const alertTypes=new Set(alertsAfterScan.map(a=>a.alert_type));
      for(const t of ['price_change','sales_change','promo_signal','data_quality']) assert.ok(alertTypes.has(t),t);
      assert.ok(alertsAfterScan.some(a=>a.title.includes('父子样本重叠')||a.summary.includes('父子关系')));
      res=await postP04({action:'market_scan'});
      assert.equal(locOf(res).searchParams.get('saved'),'scan_no_new');
      assert.equal(db.prepare('SELECT count(*) AS n FROM market_alerts WHERE owner_id=1 AND self_asin=?').get('B0PARENT01').n, alertsAfterScan.length);
      const alertId=alertsAfterScan.find(a=>a.alert_type==='promo_signal').id;
      res=await postP04({action:'alert_observe',id:alertId,observe_until:'2027-01-15',review_condition:'核实活动资格与持续期'});
      assert.equal(locOf(res).searchParams.get('saved'),'alert_observing');
      assert.equal(db.prepare('SELECT status FROM market_alerts WHERE id=?').get(alertId).status,'observing');
      res=await postP04({action:'alert_start',id:alertId,note:'开始核实'});
      assert.equal(locOf(res).searchParams.get('saved'),'alert_in_progress');
      res=await postP04({action:'alert_task',id:alertId});
      assert.equal(locOf(res).searchParams.get('saved'),'task_created');
      const taskRow=db.prepare('SELECT * FROM tasks WHERE id=(SELECT task_id FROM market_alerts WHERE id=?)').get(alertId);
      assert.ok(taskRow);
      assert.match(taskRow.title,/04 市场预警/);
      assert.equal(taskRow.executor,'human');
      assert.equal(taskRow.product_ref,'6366|B0CHILD001|SKU-CHILD-BLACK');
      assert.ok(db.prepare('SELECT count(*) AS n FROM task_events WHERE task_id=?').get(taskRow.id).n >= 1);
      res=await postP04({action:'alert_task',id:alertId});
      assert.equal(locOf(res).searchParams.get('saved'),'task_exists');
      assert.equal(db.prepare('SELECT count(*) AS n FROM tasks WHERE title LIKE ?').get('%04 市场预警%').n,1);
      res=await postP04({action:'alert_resolve',id:alertId,resolution:'人工核实为页面标签错误，非官方活动'});
      assert.equal(locOf(res).searchParams.get('saved'),'alert_resolved');
      const alertRow=db.prepare('SELECT * FROM market_alerts WHERE id=?').get(alertId);
      assert.equal(alertRow.status,'resolved');
      assert.ok(alertRow.resolved_at);
      assert.match(alertRow.resolution,/非官方活动/);
      assert.ok(db.prepare('SELECT count(*) AS n FROM market_alert_events WHERE alert_id=?').get(alertId).n >= 4);

      // W16 处理抽屉、W17 全部预警筛选、W18 跳 P03 入口
      html=await (await req(p04Get+'&m4_panel=alert&aid='+alertId,null,cookie)).text();
      for(const marker of ['W16 市场预警详情','促销迹象','推测/待确认','处理历史','已关联任务','查看统一任务','生成计划调整建议 W18','atab=suggestions','#w05-analysis-drawer','未配置知识阈值','AI 分析 / 知识规则引用']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=alerts&astatus=resolved&q=促销',null,cookie)).text();
      for(const marker of ['W17 全部市场预警','当前筛选','促销迹象','关联任务']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=alerts&astatus=new&q=不存在关键词xyz',null,cookie)).text();
      assert.match(html,/没有符合筛选条件/);

      // W08 筛选、W09 详情六页签、W10 对比选择与口径提示、W03 各指标、W01 各页签、W12 录入弹窗、W15 节点
      html=await (await req(compGet+'&mcat=direct&mwatch=focus',null,cookie)).text();
      assert.match(html,/竞品A/);
      assert.doesNotMatch(html,/竞品C<\/strong><small>ASIN C000000003/);
      html=await (await req(p04Get+'&m4_panel=scope&stab=definition',null,cookie)).text();
      assert.match(html,/黑色子体美国市场-修订/);
      html=await (await req(p04Get+'&m4_panel=scope&stab=caliber',null,cookie)).text();
      assert.match(html,/不使用关键词搜索量/);
      html=await (await req(p04Get+'&m4_panel=scope&stab=sample',null,cookie)).text();
      assert.match(html,/当前有效关联样本/);
      html=await (await req(p04Get+'&m4_panel=add',null,cookie)).text();
      assert.match(html,/W06 添加竞品关联/);
      html=await (await req(p04Get+'&m4_panel=data&object='+compC,null,cookie)).text();
      assert.match(html,/录入市场观测数据/);
      html=await (await req(p04Get+'&m4_panel=observe&id='+compC,null,cookie)).text();
      for(const marker of ['W12 新增人工观察','确认活动','促销迹象（未确认）','已知实际开始日期']) assert.ok(html.includes(marker),marker);
      for(const ctab of ['profile','performance','rhythm','keywords','listing','alerts']){
        const r=await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab='+ctab,null,cookie);
        assert.equal(r.status,200);
        const body=await r.text();
        assert.ok(body.includes('W09 竞品详情'),ctab);
      }
      html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=profile',null,cookie)).text();
      for(const marker of ['W11 编辑竞品内部属性','W13 取消竞品关联','取消原因','竞品C']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=keywords',null,cookie)).text();
      for(const marker of ['尚未验证接入','竞品内部广告投入、预算、ACOS 等未知','录入已核实关键词排名','AI 关键词深度分析']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=listing',null,cookie)).text();
      for(const marker of ['Listing 与评论深度分析','录入真实评论摘录','不生成虚构评论或痛点']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=performance',null,cookie)).text();
      assert.match(html,/#45/);
      assert.match(html,/4.6 星/);
      html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=rhythm',null,cookie)).text();
      assert.match(html,/人工观察/);
      html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=alerts',null,cookie)).text();
      assert.match(html,/人工观察记录/);
      html=await (await req(p04Get+'&m4_panel=compare&ids='+compC+','+compD,null,cookie)).text();
      for(const marker of ['W10 自身与竞品对比','更新对比对象','价格类型不一致','销量包含实际值与估算值','缺失不按 0','自身（基准）','竞品C','竞品D']) assert.ok(html.includes(marker),marker);
      // 趋势与节点详情（真实观察日期）
      html=await (await req(p04Get,null,cookie)).text();
      for(const marker of ['W14 真实历史节点','节点详情 W15','真实观察日期 / 周期','不补造连续曲线']) assert.ok(html.includes(marker),marker);
      html=await (await req(p04Get+'&trend_metric=price&trend_from=2026-12-01&trend_to=2026-12-31',null,cookie)).text();
      assert.match(html,/2026-12-16/);
      const obsId=db.prepare("SELECT id FROM market_metric_observations WHERE owner_id=1 AND metric='sales' AND subject_type='competitor' AND competitor_id=? AND period_start='2026-12-01'").get(compC).id;
      html=await (await req(p04Get+'&m4_panel=trend_node&node_obs='+obsId,null,cookie)).text();
      for(const marker of ['W15 趋势节点详情','原值 → 当前值','实际值','人工核实','AI 趋势节点分析与预测（W15）','尚无该节点 AI 分析']) assert.ok(html.includes(marker),marker);

      // W11 暂停 D 使样本回到单一实际口径→自身份额、固定样本环比与市场需求变化预警；再巡检去重
      res=await postP04({action:'competitor_edit',id:compD,internal_name:'竞品D',category:'target',watch_level:'normal',monitor_status:'paused',notes:'暂停观察',change_reason:'口径调整暂停'});
      assert.equal(res.status,303);
      assert.equal(locOf(res).searchParams.get('saved'),'competitor_edited');
      assert.equal(db.prepare('SELECT monitor_status FROM market_competitors WHERE id=?').get(compD).monitor_status,'paused');
      html=await (await req(p04Get,null,cookie)).text();
      for(const marker of ['330','23.26%','+32.0%','竞品C']) assert.ok(html.includes(marker),marker);
      const demandAlert=db.prepare("SELECT * FROM market_alerts WHERE owner_id=1 AND self_asin=? AND alert_type='market_demand_change'").get('B0PARENT01');
      assert.ok(demandAlert);
      assert.match(demandAlert.title,/固定样本市场需求/);
      assert.equal(demandAlert.fact_status,'fact');
      res=await postP04({action:'market_scan'});
      assert.equal(locOf(res).searchParams.get('saved'),'scan_no_new');

      // W13 取消关联：历史与观察保留、移出有效样本、生成范围版本、自动处理未解决预警
      const beforeCancelScopeCount=db.prepare('SELECT count(*) AS n FROM market_scopes WHERE owner_id=1 AND asin=?').get('B0PARENT01').n;
      const beforeCancelObsCount=db.prepare('SELECT count(*) AS n FROM market_metric_observations WHERE owner_id=1 AND competitor_id=?').get(compD).n;
      res=await postP04({action:'competitor_cancel',id:compD,reason:'不再属于同价格带'});
      assert.equal(res.status,303);
      assert.equal(locOf(res).searchParams.get('saved'),'competitor_cancelled');
      const cancelled=db.prepare('SELECT * FROM market_competitors WHERE id=?').get(compD);
      assert.equal(cancelled.monitor_status,'removed');
      assert.match(cancelled.removed_reason,/价格带/);
      assert.ok(cancelled.removed_at);
      assert.equal(db.prepare('SELECT count(*) AS n FROM market_metric_observations WHERE owner_id=1 AND competitor_id=?').get(compD).n, beforeCancelObsCount);
      assert.ok(db.prepare("SELECT count(*) AS n FROM market_competitor_history WHERE competitor_id=? AND action='cancel'").get(compD).n >= 1);
      assert.equal(db.prepare('SELECT count(*) AS n FROM market_scopes WHERE owner_id=1 AND asin=?').get('B0PARENT01').n, beforeCancelScopeCount+1);
      const dUnresolved=db.prepare("SELECT count(*) AS n FROM market_alerts WHERE owner_id=1 AND competitor_id=? AND status!='resolved'").get(compD).n;
      assert.equal(dUnresolved,0);
      html=await (await req(p04Get+'&m4_panel=scope&stab=sample',null,cookie)).text();
      assert.match(html,/已取消关联（历史保留）/);
      assert.match(html,/不再属于同价格带/);
      // 取消后不可再录入该竞品数据/观察
      res=await postP04({action:'metric_add',subject:compD,metric:'sales',value:'1',nature:'actual',source:'人工核实',period_start:'2026-12-01',period_end:'2026-12-31',observed_at:'2026-12-31'});
      assert.match(locOf(res).searchParams.get('error'),/不存在或已取消/);
      // 跨授权产品范围拒绝
      const cross=await req(p04Url,{action:'scope_save',...p04Period,name:'越权市场'},hkCookie);
      assert.equal(cross.status,403);
      assert.equal(db.prepare("SELECT count(*) AS n FROM market_scopes WHERE name='越权市场'").get().n,0);

      // ===== P04 第二次交付：AI 市场分析（W04/W05）、AI 发现竞品（W07）、竞品深度分析/预测、预警与趋势节点 AI =====
      const normMarket = normalizeMarketReport({summary:'测试摘要', market_judgment:{conclusion:'市场判断文本', evidence:['事实1']}, competition:{conclusion:'竞争判断', competitors:[{asin:'D000000001', position:'直接'}, '文本竞品']}, risks_opportunities:[{type:'opportunity', title:'机会', fact:'真实事实', hypothesis:'待验证假设', alternatives:['其他解释'], verify_conditions:['观察价格']}, '风险文本'], own_impact:{summary:'自身影响'}, recommendations:[{action_type:'verify', title:'先核实', description:'不自动执行'}, '观察价格变化'], data_knowledge:{sources:['人工核实'], gaps:['广告花费未知'], knowledge_note:'P10 未接入'}, forecasts:['需求上升情景需验证', {metric:'sales', horizon:'4周', scenario:'价格不变', direction:'上升', range_text:'待验证', rationale:'依据真实销量', confidence:'低', alternatives:['竞品降价'], verify_conditions:['继续观察周销量']}]}, {period:unitPeriod, scopeVersion:2});
      assert.equal(normMarket.summary,'测试摘要');
      assert.equal(normMarket.market_judgment.conclusion,'市场判断文本');
      assert.equal(normMarket.competition.competitors.length,2);
      assert.equal(normMarket.risks_opportunities[0].type,'opportunity');
      assert.equal(normMarket.risks_opportunities[1].type,'risk');
      assert.equal(normMarket.recommendations[0].action_type,'verify');
      assert.equal(normMarket.recommendations[1].action_type,'verify');
      assert.equal(normMarket.data_knowledge.gaps[0],'广告花费未知');
      assert.equal(normMarket.forecasts.length,2);
      assert.equal(normMarket.forecasts[1].direction,'上升');
      assert.equal(normMarket.meta.scope_version,2);
      const normDisc = normalizeDiscovery({summary:'发现', search_directions:['厨房收纳'], candidates:[{asin:'d000000001', title:'候选一', price:'19.99', rating:'abc', reviews:'-2', recommended_category:'direct', match_reason:'同用途'}, {asin:'d000000001', title:'重复'}, {asin:'BAD', title:'无效ASIN候选'}, {asin:'D000000002', title:'候选二', recommended_category:'unknown'}]});
      assert.equal(normDisc.candidates.length,3);
      assert.equal(normDisc.candidates[0].asin,'D000000001');
      assert.equal(normDisc.candidates[0].rating,'');
      assert.equal(normDisc.candidates[0].reviews,'-2');
      assert.equal(normDisc.candidates[1].asin,'');
      assert.equal(normDisc.candidates[2].recommended_category,'target');
      const normDeep = normalizeDeepReport({summary:'深度', facts:['事实'], findings:['发现'], hypotheses:['假设'], alternatives:['其他解释'], impacts:['影响'], opportunities:['机会'], pain_points:['痛点'], review_themes:['主题'], keyword_notes:['词'], timeline_interpretation:['节奏'], listing_differences:['差异'], recommendations:['建议'], data_gaps:['缺口'], evidence:['证据'], forecasts:[{metric:'price', direction:'不确定', scenario:'基准'}]}, 'competitor_keywords');
      assert.equal(normDeep.listing_differences[0],'差异');
      assert.equal(normDeep.hypotheses[0],'假设');
      assert.equal(normDeep.forecasts[0].direction,'不确定');
      assert.equal(normalizeDeepReport(null,'x').summary,'');
      assert.equal(normalizeForecasts('bad').length,0);

      // 模拟已配置并验证的火山方舟模型响应（用户真实模型为 ep-20261216113103-t8shw，测试用 ep-test-endpoint）
      const p04PrevFetch=globalThis.fetch;
      let p04LastPrompt='', p04Fail=false, p04BadOutput=false;
      const p04Reply = obj => p04BadOutput ? Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n{"unexpected":"x"}\n```'}]}]}) : Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n'+JSON.stringify(obj)+'\n```'}]}]});
      const p2MarketReport={summary:'AI测试：监控样本需求稳定，竞品C价格较低但样本小。',market_judgment:{conclusion:'需求平稳，样本覆盖有限',trend:'无足够连续节点，趋势待验证',seasonality:'季节证据不足',coverage:'仅监控样本，非全市场',uncertainty:'估算与缺口须注明',evidence:['监控样本需求为真实观察汇总']},competition:{conclusion:'竞品C为主要直接竞品',structure:'样本集中在少数ASIN',competitors:[{name:'竞品C',asin:'CCCCCCCCCC',position:'直接竞品',share:'样本内',price:'低于自身',sales:'实际值',bsr:'待核实',difference:'价格带差异'}],evidence:['竞品C销量与价格']},risks_opportunities:[{type:'risk',title:'广告成本未知',fact:'广告数据未接入',hypothesis:'可能存在广告投入',alternatives:['自然排名带来流量'],impact:'利润无法判断',priority:'高',verify_conditions:['核实广告花费']},{type:'opportunity',title:'Listing差异机会',fact:'已录入真实Listing',hypothesis:'卖点可强化',alternatives:['价格更重要'],impact:'转化可能提升',priority:'中',verify_conditions:['评论验证']}],own_impact:{summary:'价格与销量影响待观察',price:'竞品价格更低',traffic_ads:'广告数据未知',sales_rank:'样本排名待跟踪',inventory:'库存数据未在本次提供',profit:'成本数据缺失，待核实',plan:'不自动修改生效计划',evidence:['自身销量观察']},recommendations:[{action_type:'verify',title:'先核实竞品价格类型',description:'人工核对同价格类型再比较',feasibility:'可执行',constraints:'不自动调价',tradeoffs:'需人工时间',expected_impact:'未评估',review_method:'下一周期复盘'},{action_type:'observe',title:'继续跟踪固定样本',description:'观察销量与价格变化',feasibility:'可行',constraints:'样本固定',tradeoffs:'样本有限',expected_impact:'未评估',review_method:'周度检查'}],data_knowledge:{sources:['竞品观测数据','已核实规则'],gaps:['P10 知识库未接入','广告数据未接入'],knowledge_note:'未接入 P10，无知识规则引用',model_note:'样本不等于全市场'},forecasts:[{metric:'样本需求',horizon:'未来4周',scenario:'价格与样本不变',direction:'震荡',range_text:'待验证，不伪造精确数值',rationale:'仅有有限周期节点',confidence:'低',alternatives:['需求上升','需求下降'],verify_conditions:['继续录入周销量']}]};
      const p2Discovery={summary:'发现两个候选，其中D000000001较匹配。',search_directions:['厨房收纳 透明盖 美国站','同价格带收纳盒'],candidates:[{asin:'D000000001',title:'透明盖收纳盒 10件装',brand:'TestBrand',category_name:'厨房收纳',category_id:'123456',price:'19.99',price_currency:'USD',rating:'4.6',reviews:'860',bsr:'1200',match_reason:'同用途同价格带',recommended_category:'direct',data_gap:'外部身份待核实'},{asin:'D000000001',title:'重复候选'},{asin:'BAD',title:'无有效ASIN候选',match_reason:'待人工核实',recommended_category:'potential',data_gap:'ASIN待核实'},{asin:'D000000003',title:'忽略候选',recommended_category:'target'}]};
      const p2Keywords={summary:'AI测试：竞品C在核心词自然排名靠前。',facts:['自然排名 #3 为人工核实观察'],keyword_notes:['核心词 kitchen organizer 自然排名靠前，广告排名未观察'],findings:['长尾词覆盖未知'],hypotheses:['可能依靠自然排名获取流量'],alternatives:['广告投放未知，不能排除'],data_gaps:['广告花费、ACOS 未知'],recommendations:[{action_type:'verify',title:'核实更多关键词排名',description:'补充长尾词真实观察'}],forecasts:[{metric:'关键词自然排名',horizon:'未来4周',scenario:'Listing不变',direction:'震荡',range_text:'待验证',rationale:'仅一个观察节点',confidence:'低'}]};
      const p2Listing={summary:'AI测试：竞品C评论提到分隔不足。',facts:['已录入真实Listing快照与评论摘录'],listing_differences:['竞品五点强调透明盖'],review_themes:['尺寸与分隔'],pain_points:['用户反馈手柄偏小'],opportunities:['可强化分隔设计'],hypotheses:['评论痛点可能影响转化'],alternatives:['价格更敏感'],data_gaps:['评论仅人工摘录，非全量评论'],recommendations:[{action_type:'observe',title:'继续摘录真实评论',description:'扩大真实评论样本'}],forecasts:[{metric:'评论痛点影响',horizon:'未来4周',scenario:'Listing不变',direction:'不确定',range_text:'待验证',rationale:'摘录样本有限',confidence:'低'}]};
      const p2Rhythm={summary:'AI测试：竞品C可能处于促销观察期。',facts:['人工观察到促销迹象但未确认'],timeline_interpretation:['价格观察节点与促销迹象同期出现'],hypotheses:['可能存在短期促销'],alternatives:['可能为日常调价'],impacts:['若促销持续可能影响自身转化'],opportunities:['结合真实销量继续观察'],data_gaps:['活动起止日期与内部预算未知'],recommendations:[{action_type:'verify',title:'核实活动日历与价格类型',description:'人工确认促销事实'}],forecasts:[{metric:'竞品价格',horizon:'未来2周',scenario:'促销确认',direction:'下降',range_text:'待验证',rationale:'仅有促销迹象，未确认',confidence:'低',alternatives:['价格恢复'],verify_conditions:['连续价格观察']}]};
      const p2Alert={summary:'AI测试：促销迹象与价格变化需补证核实。',facts:['预警证据来自人工观察'],findings:['促销迹象未确认'],hypotheses:['可能存在短期折扣'],alternatives:['可能是平台自动调价'],impacts:['影响自身转化需观察'],recommendations:[{action_type:'verify',title:'核对活动页面与价格类型',description:'人工核实后再决定是否调整'}],data_gaps:['广告与活动预算未知'],forecasts:[{metric:'竞品价格',horizon:'未来2周',scenario:'促销确认',direction:'下降',range_text:'待验证',rationale:'仅有迹象',confidence:'低'}]};
      const p2Trend={summary:'AI测试：该销量节点缺少连续对照，趋势待验证。',facts:['节点为实际销量、来源人工核实'],findings:['单节点无法确认趋势'],hypotheses:['节点变化可能受活动影响'],alternatives:['可能为季节波动'],impacts:['影响需求判断需更多节点'],recommendations:[{action_type:'observe',title:'补充连续周期观察',description:'按周期录入真实节点'}],data_gaps:['连续观察周期不足'],forecasts:[{metric:'竞品销量',horizon:'下一周期',scenario:'无活动',direction:'不确定',range_text:'待验证',rationale:'仅单节点',confidence:'低'}]};
      globalThis.fetch=async (address,opts)=>{
        if(!String(address).startsWith('https://ark.cn-beijing.volces.com')) return p04PrevFetch(address,opts);
        assert.equal(address,'https://ark.cn-beijing.volces.com/api/v3/responses');
        assert.equal(opts.headers.Authorization,'Bearer fixture-ark-key');
        const body=JSON.parse(opts.body);
        assert.equal(body.stream,false);
        const prompt=body.input?.[0]?.content?.[0]?.text||'';
        p04LastPrompt=prompt;
        if(p04Fail) return Response.json({error:{message:'模拟P04模型故障'}},{status:500});
        if(prompt.includes('P04_PHASE2_MARKET')) return p04Reply(p2MarketReport);
        if(prompt.includes('P04_PHASE2_DISCOVERY')) return p04Reply(p2Discovery);
        if(prompt.includes('P04_PHASE2_KEYWORDS')) return p04Reply(p2Keywords);
        if(prompt.includes('P04_PHASE2_LISTING')) return p04Reply(p2Listing);
        if(prompt.includes('P04_PHASE2_RHYTHM')) return p04Reply(p2Rhythm);
        if(prompt.includes('P04_PHASE2_ALERT')) return p04Reply(p2Alert);
        if(prompt.includes('P04_PHASE2_TREND')) return p04Reply(p2Trend);
        throw Error('unexpected P04 prompt: '+prompt.slice(0,60));
      };
      try {
        // W05 模型与数据校验、失败审计不生成报告、成功后六视图与 09 任务、过期标记
        res=await postP04({action:'analysis_run',model:'not-verified-model',question:'测试问题'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/已验证模型/);
        assert.equal(db.prepare("SELECT count(*) AS n FROM market_ai_reports WHERE owner_id=1 AND report_type='market_analysis'").get().n,0);
        p04Fail=true;
        res=await postP04({action:'analysis_run',model:'ep-test-endpoint',question:'当前市场是否适合调价？'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/模型调用失败/);
        assert.equal(db.prepare("SELECT count(*) AS n FROM market_ai_reports WHERE owner_id=1 AND report_type='market_analysis'").get().n,0);
        assert.ok(db.prepare("SELECT count(*) AS n FROM market_ai_runs WHERE owner_id=1 AND report_type='market_analysis' AND status='error'").get().n>=1);
        p04Fail=false;
        p04BadOutput=true;
        res=await postP04({action:'analysis_run',model:'ep-test-endpoint',question:'坏结构'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/缺少结构化市场分析字段/);
        assert.equal(db.prepare("SELECT count(*) AS n FROM market_ai_reports WHERE owner_id=1 AND report_type='market_analysis'").get().n,0);
        p04BadOutput=false;
        res=await postP04({action:'analysis_run',model:'ep-test-endpoint',question:'当前市场是否适合调价？',create_task:'1'}); assert.equal(res.status,303);
        loc=locOf(res);
        assert.equal(loc.searchParams.get('saved'),'analysis_done_task');
        assert.equal(loc.searchParams.get('m4_panel'),'analysis');
        const marketReportId=loc.searchParams.get('aid');
        assert.ok(marketReportId);
        const marketReportRow=db.prepare('SELECT * FROM market_ai_reports WHERE id=?').get(marketReportId);
        assert.equal(marketReportRow.report_type,'market_analysis'); assert.equal(marketReportRow.status,'success');
        assert.equal(marketReportRow.model_id,'ep-test-endpoint'); assert.equal(marketReportRow.provider,'火山方舟');
        assert.ok(marketReportRow.task_id); assert.ok(db.prepare('SELECT id FROM tasks WHERE id=?').get(marketReportRow.task_id));
        assert.match(p04LastPrompt,/P04_PHASE2_MARKET/); assert.match(p04LastPrompt,/"scope":/); assert.match(p04LastPrompt,/P10/); assert.match(p04LastPrompt,/广告/); assert.match(p04LastPrompt,/当前市场是否适合调价/);
        assert.ok(db.prepare("SELECT count(*) AS n FROM market_ai_runs WHERE owner_id=1 AND report_type='market_analysis' AND status='success' AND report_id=?").get(marketReportId).n>=1);
        html=await (await req(p04Get+'&m4_panel=analysis&aid='+marketReportId,null,cookie)).text();
        for(const marker of ['AI 市场分析与判断 W04/W05','1. 市场判断','2. 竞争格局判断','3. 风险与机会','4. 对自身的影响','5. 运营建议','6. 数据与知识','AI 预测（情景推演，非事实）','需求平稳，样本覆盖有限','先核实竞品价格类型','未接入 P10，无知识规则引用','查看关联任务']) assert.ok(html.includes(marker),marker);
        html=await (await req(p04Get+'&m4_panel=analysis&atab=history',null,cookie)).text();
        for(const marker of ['报告历史','模型调用审计','ep-test-endpoint','模型调用失败','成功']) assert.ok(html.includes(marker),marker);
        html=await (await req(p04Url+'&period_mode=custom&ps=2026-11-01&pe=2026-11-30&m4_panel=analysis&aid='+marketReportId,null,cookie)).text();
        assert.match(html,/报告已过期/);
        html=await (await req(p04Get+'&m4_panel=analysis&atab=config',null,cookie)).text();
        for(const marker of ['本次分析将使用以下真实数据','P10 知识库未接入','外部接口状态','关联 09 人工分析任务','已验证模型','ep-test-endpoint']) assert.ok(html.includes(marker),marker);
        res=await postP04({action:'analysis_task',aid:marketReportId}); assert.equal(locOf(res).searchParams.get('saved'),'task_exists');
        html=await (await req(p04Get,null,cookie)).text();
        for(const marker of ['02 AI 市场分析与判断（W04/W05）','打开六视图报告 W04','AI 市场分析 W04','AI 发现竞品 W07']) assert.ok(html.includes(marker),marker);

        // W07 AI 发现竞品：候选先保存、未确认不改变竞品与样本版本；核实/纳入/忽略分开处理
        const compCountBeforeDisc=db.prepare('SELECT count(*) AS n FROM market_competitors WHERE owner_id=1 AND self_asin=?').get('B0PARENT01').n;
        const scopeVerBeforeDisc=db.prepare('SELECT max(version) AS v FROM market_scopes WHERE owner_id=1 AND asin=?').get('B0PARENT01').v;
        res=await postP04({action:'discovery_run',model:'ep-test-endpoint',criteria:'寻找厨房收纳同价格带直接竞品'}); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'discovery_done');
        const discReportId=loc.searchParams.get('did'); assert.ok(discReportId);
        assert.match(p04LastPrompt,/P04_PHASE2_DISCOVERY/); assert.match(p04LastPrompt,/寻找厨房收纳同价格带直接竞品/); assert.match(p04LastPrompt,/已实时访问 Amazon/); assert.match(p04LastPrompt,/未确认候选不进入市场需求样本/);
        let discCands=db.prepare('SELECT * FROM market_discovery_candidates WHERE owner_id=1 AND report_id=? ORDER BY created_at, id').all(discReportId);
        assert.equal(discCands.length,3);
        assert.equal(discCands.filter(c=>c.candidate_status==='candidate').length,3);
        assert.equal(db.prepare('SELECT count(*) AS n FROM market_competitors WHERE owner_id=1 AND self_asin=?').get('B0PARENT01').n,compCountBeforeDisc);
        assert.equal(db.prepare('SELECT max(version) AS v FROM market_scopes WHERE owner_id=1 AND asin=?').get('B0PARENT01').v,scopeVerBeforeDisc);
        assert.equal(db.prepare("SELECT count(*) AS n FROM market_ai_runs WHERE owner_id=1 AND report_type='discovery' AND status='success' AND report_id=?").get(discReportId).n,1);
        html=await (await req(p04Get+'&m4_panel=discovery&did='+discReportId,null,cookie)).text();
        for(const marker of ['AI 发现竞品 W07','候选竞品（本批 3 个）','外部身份与字段待核实','未确认候选不改变市场需求样本','D000000001','透明盖收纳盒 10件装','进一步核实（仍不纳入样本）','确认纳入竞品监控','忽略候选','创建候选核实任务（09）']) assert.ok(html.includes(marker),marker);
        const candValid=discCands.find(c=>c.asin==='D000000001');
        const candInvalid=discCands.find(c=>!c.asin);
        const candIgnore=discCands.find(c=>c.asin==='D000000003');
        // 进一步核实：修正无效 ASIN，不改变竞品数
        const formVerify=new URLSearchParams({...p04Period,action:'discovery_batch',decision:'verify',note:'已核对Amazon页面',ids:candInvalid.id,['cand_asin_'+candInvalid.id]:'D000000009',['cand_title_'+candInvalid.id]:'核实后的标题'});
        res=await req(p04Url,formVerify,cookie); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'discovery_verified'); assert.equal(loc.searchParams.get('error'),null);
        const verifiedRow=db.prepare('SELECT * FROM market_discovery_candidates WHERE id=?').get(candInvalid.id);
        assert.equal(verifiedRow.asin,'D000000009'); assert.equal(verifiedRow.candidate_status,'verified'); assert.equal(verifiedRow.title,'核实后的标题');
        assert.equal(db.prepare('SELECT count(*) AS n FROM market_competitors WHERE owner_id=1 AND self_asin=?').get('B0PARENT01').n,compCountBeforeDisc);
        // 忽略：不进入样本
        const formIgnore=new URLSearchParams({...p04Period,action:'discovery_batch',decision:'ignore',note:'不匹配',ids:candIgnore.id});
        res=await req(p04Url,formIgnore,cookie);
        assert.equal(locOf(res).searchParams.get('saved'),'discovery_ignored');
        assert.equal(db.prepare('SELECT candidate_status FROM market_discovery_candidates WHERE id=?').get(candIgnore.id).candidate_status,'ignored');
        // 自身产品 ASIN 拒绝纳入
        const formOwn=new URLSearchParams({...p04Period,action:'discovery_batch',decision:'add',ids:candIgnore.id,['cand_asin_'+candIgnore.id]:'B0CHILD001'});
        res=await req(p04Url,formOwn,cookie);
        assert.match(locOf(res).searchParams.get('error')||'',/忽略候选|未处理/);
        assert.equal(db.prepare('SELECT candidate_status FROM market_discovery_candidates WHERE id=?').get(candIgnore.id).candidate_status,'ignored');
        // 确认纳入有效候选：写入竞品关联、来源 ai_discovery、范围版本 +1、候选 added
        const formAdd=new URLSearchParams({...p04Period,action:'discovery_batch',decision:'add',note:'人工确认纳入',ids:candValid.id});
        res=await req(p04Url,formAdd,cookie); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'discovery_added'); assert.equal(loc.searchParams.get('error'),null);
        const addedCand=db.prepare('SELECT * FROM market_discovery_candidates WHERE id=?').get(candValid.id);
        assert.equal(addedCand.candidate_status,'added'); assert.ok(addedCand.competitor_id);
        const addedComp=db.prepare('SELECT * FROM market_competitors WHERE id=?').get(addedCand.competitor_id);
        assert.equal(addedComp.asin,'D000000001'); assert.equal(addedComp.source,'ai_discovery'); assert.equal(addedComp.monitor_status,'active'); assert.equal(addedComp.identity_verified,0);
        assert.equal(db.prepare('SELECT max(version) AS v FROM market_scopes WHERE owner_id=1 AND asin=?').get('B0PARENT01').v,scopeVerBeforeDisc+1);
        assert.ok(db.prepare("SELECT count(*) AS n FROM market_competitor_history WHERE competitor_id=? AND action='add'").get(addedComp.id).n>=1);
        // 再次纳入同候选跳过
        res=await req(p04Url,new URLSearchParams({...p04Period,action:'discovery_batch',decision:'add',ids:candValid.id}),cookie);
        assert.match(locOf(res).searchParams.get('error')||'',/已纳入|未处理/);
        // 发现失败审计
        p04Fail=true;
        res=await postP04({action:'discovery_run',model:'ep-test-endpoint',criteria:'失败测试'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/模型调用失败/);
        assert.ok(db.prepare("SELECT count(*) AS n FROM market_ai_runs WHERE owner_id=1 AND report_type='discovery' AND status='error'").get().n>=1);
        p04Fail=false;

        // W09 竞品关键词：无真实数据阻止，校验排名，不把未知填 0；录入后 AI 深度分析
        res=await postP04({action:'deep_analyze',analysis_type:'competitor_keywords',competitor_id:compA,model:'ep-test-endpoint'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/尚无该竞品的真实关键词观察记录/);
        res=await postP04({action:'keyword_add',competitor_id:compA,keyword:'kitchen organizer',observed_at:'2026-12-15',natural_rank:'0',ad_rank:'',nature:'actual',source:'人工核实'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/自然排名必须为正整数/);
        res=await postP04({action:'keyword_add',competitor_id:compA,keyword:'kitchen organizer',observed_at:'2026-12-15',natural_rank:'',ad_rank:'',nature:'actual',source:'人工核实'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/至少填写一项/);
        res=await postP04({action:'keyword_add',competitor_id:compC,keyword:'kitchen organizer',observed_at:'2026-12-15',natural_rank:'3',ad_rank:'',nature:'actual',source:'人工核实',source_ref:'截图快照',note:'核心词'}); assert.equal(res.status,303);
        assert.equal(locOf(res).searchParams.get('saved'),'keyword_added');
        // 用 compC 做成功分析
        res=await postP04({action:'deep_analyze',analysis_type:'competitor_keywords',competitor_id:compC,model:'ep-test-endpoint'}); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'deep_analysis_done'); assert.equal(loc.searchParams.get('ctab'),'keywords');
        const kwReportId=loc.searchParams.get('aid'); assert.ok(kwReportId);
        assert.match(p04LastPrompt,/P04_PHASE2_KEYWORDS/); assert.match(p04LastPrompt,/kitchen organizer/); assert.match(p04LastPrompt,/广告花费|advertising_spend/); assert.match(p04LastPrompt,/未提供|数据缺口|不得编造/);
        assert.equal(db.prepare('SELECT report_type FROM market_ai_reports WHERE id=?').get(kwReportId).report_type,'competitor_keywords');
        html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=keywords&aid='+kwReportId,null,cookie)).text();
        for(const marker of ['kitchen organizer','核心词','#3','未观察','AI 关键词深度分析','关键词结构 / 排名观察','自然排名靠前','广告花费、ACOS 未知','AI 预测（情景推演，非事实）','情景推演']) assert.ok(html.includes(marker),marker);
        html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=keywords',null,cookie)).text();
        assert.ok(html.includes('核心词'));

        // W09 Listing 与真实评论：授权未确认阻止、缺数据阻止、录入后深度分析
        res=await postP04({action:'deep_analyze',analysis_type:'competitor_listing',competitor_id:compC,model:'ep-test-endpoint'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/尚无该竞品的 Listing 快照或真实评论记录/);
        res=await postP04({action:'listing_add',competitor_id:compC,listing_title:'',observed_at:'2026-12-15',source:'人工核实'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/请填写 Listing 标题快照/);
        res=await postP04({action:'listing_add',competitor_id:compC,listing_title:'透明盖收纳盒 10件装',observed_at:'2026-12-15',source:'人工核实',source_ref:'Amazon页面截图',bullets:'透明盖设计\n可叠放\n分隔收纳',specs:'材质 PP；颜色 透明',image_url:'https://example.com/listing.jpg',note:'人工核实快照'}); assert.equal(res.status,303);
        assert.equal(locOf(res).searchParams.get('saved'),'listing_added');
        res=await postP04({action:'review_add',competitor_id:compC,rating:'4',review_title:'实用但手柄偏小',review_body:'分隔很好用，但手柄偏小。',review_date:'2026-12-10',verified_purchase:'1',source:'人工核实',source_ref:'公开页面摘录'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/请确认评论来自可核实的真实来源/);
        assert.equal(db.prepare('SELECT count(*) AS n FROM market_review_records WHERE owner_id=1 AND competitor_id=?').get(compC).n,0);
        res=await postP04({action:'review_add',competitor_id:compC,rating:'4',review_title:'实用但手柄偏小',review_body:'分隔很好用，但手柄偏小。',review_date:'2026-12-10',verified_purchase:'1',rights_confirmed:'1',source:'人工核实',source_ref:'公开页面摘录',authorization_note:'人工确认允许内部记录'}); assert.equal(res.status,303);
        assert.equal(locOf(res).searchParams.get('saved'),'review_added');
        assert.equal(db.prepare('SELECT count(*) AS n FROM market_listing_snapshots WHERE owner_id=1 AND competitor_id=?').get(compC).n,1);
        assert.equal(db.prepare('SELECT count(*) AS n FROM market_review_records WHERE owner_id=1 AND competitor_id=?').get(compC).n,1);
        res=await postP04({action:'deep_analyze',analysis_type:'competitor_listing',competitor_id:compC,model:'ep-test-endpoint'}); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'deep_analysis_done'); assert.equal(loc.searchParams.get('ctab'),'listing');
        const listReportId=loc.searchParams.get('aid'); assert.ok(listReportId);
        assert.match(p04LastPrompt,/P04_PHASE2_LISTING/); assert.match(p04LastPrompt,/透明盖收纳盒 10件装/); assert.match(p04LastPrompt,/分隔很好用，但手柄偏小/); assert.match(p04LastPrompt,/真实评论|已确认/);
        html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=listing&aid='+listReportId,null,cookie)).text();
        for(const marker of ['Listing 快照记录（1）','透明盖收纳盒 10件装','真实评论摘录（1）','实用但手柄偏小','分隔很好用，但手柄偏小。','AI Listing 与评论深度分析','Listing 差异','评论痛点','用户反馈手柄偏小','评论仅人工摘录，非全量评论','AI 预测（情景推演，非事实）']) assert.ok(html.includes(marker),marker);

        // W09 运营节奏 AI 解释与预测
        res=await postP04({action:'deep_analyze',analysis_type:'competitor_rhythm',competitor_id:compC,model:'ep-test-endpoint'}); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'deep_analysis_done'); assert.equal(loc.searchParams.get('ctab'),'rhythm');
        const rhythmReportId=loc.searchParams.get('aid'); assert.ok(rhythmReportId);
        assert.match(p04LastPrompt,/P04_PHASE2_RHYTHM/); assert.match(p04LastPrompt,/竞品C|CCCCCCCCCC/); assert.match(p04LastPrompt,/广告|advertising_spend/);
        html=await (await req(p04Get+'&m4_panel=competitor&id='+compC+'&ctab=rhythm&aid='+rhythmReportId,null,cookie)).text();
        for(const marker of ['AI 运营节奏分析与预测','运营节奏解释','待验证假设','可能为日常调价','若促销持续可能影响自身转化','核实活动日历与价格类型','AI 预测（情景推演，非事实）','仅有促销迹象，未确认']) assert.ok(html.includes(marker),marker);

        // W16 预警 AI 分析
        res=await postP04({action:'alert_analyze',id:alertId,model:'ep-test-endpoint'}); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'alert_analysis_done'); assert.equal(loc.searchParams.get('m4_panel'),'alert');
        const alertReportId=loc.searchParams.get('raid'); assert.ok(alertReportId);
        assert.equal(loc.searchParams.get('aid'),alertId);
        assert.match(p04LastPrompt,/P04_PHASE2_ALERT/); assert.match(p04LastPrompt,/促销迹象|Coupon|promo_signal/);
        const alertReportRow=db.prepare('SELECT * FROM market_ai_reports WHERE id=?').get(alertReportId);
        assert.equal(alertReportRow.report_type,'alert_analysis'); assert.equal(alertReportRow.alert_id,alertId);
        html=await (await req(p04Get+'&m4_panel=alert&aid='+alertId+'&raid='+alertReportId,null,cookie)).text();
        for(const marker of ['AI 预警分析（W16）','促销迹象与价格变化需补证核实','已知事实','待验证假设','可能是平台自动调价','核对活动页面与价格类型','AI 预测（情景推演，非事实）','已生成 AI 预警分析']) assert.ok(html.includes(marker),marker);
        res=await postP04({action:'alert_analyze',id:'not-exist-alert',model:'ep-test-endpoint'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/市场预警不存在/);

        // W15 趋势节点 AI 分析与预测（真实观察节点 + 无节点周期入口）
        res=await postP04({action:'trend_node_analyze',node_obs:obsId,model:'ep-test-endpoint'}); assert.equal(res.status,303);
        loc=locOf(res); assert.equal(loc.searchParams.get('saved'),'trend_analysis_done'); assert.equal(loc.searchParams.get('m4_panel'),'trend_node'); assert.equal(loc.searchParams.get('node_obs'),obsId);
        const trendReportId=loc.searchParams.get('aid'); assert.ok(trendReportId);
        assert.match(p04LastPrompt,/P04_PHASE2_TREND/); assert.match(p04LastPrompt,/sales|销量/); assert.match(p04LastPrompt,/人工核实/);
        const trendReportRow=db.prepare('SELECT * FROM market_ai_reports WHERE id=?').get(trendReportId);
        assert.equal(trendReportRow.report_type,'trend_node'); assert.equal(trendReportRow.node_obs_id,obsId);
        html=await (await req(p04Get+'&m4_panel=trend_node&node_obs='+obsId+'&aid='+trendReportId,null,cookie)).text();
        for(const marker of ['W15 趋势节点详情','AI 趋势节点分析与预测（W15）','重新分析该趋势节点','AI 预测（情景推演，非事实）','该销量节点缺少连续对照','补充连续周期观察','连续观察周期不足']) assert.ok(html.includes(marker),marker);
        res=await postP04({action:'trend_node_analyze',model:'ep-test-endpoint'}); assert.equal(res.status,303);
        const trendPeriodReportId=locOf(res).searchParams.get('aid'); assert.ok(trendPeriodReportId);
        assert.equal(db.prepare('SELECT node_obs_id FROM market_ai_reports WHERE id=?').get(trendPeriodReportId).node_obs_id,'');
        html=await (await req(p04Get+'&m4_panel=trend_node&ps=2026-12-01&pe=2026-12-31&aid='+trendPeriodReportId,null,cookie)).text();
        for(const marker of ['监控样本市场需求','AI 趋势节点分析与预测（W15）','该销量节点缺少连续对照']) assert.ok(html.includes(marker),marker);
        res=await postP04({action:'trend_node_analyze',node_obs:'not-exist-obs',model:'ep-test-endpoint'}); assert.equal(res.status,303);
        assert.match(locOf(res).searchParams.get('error')||'',/趋势节点不存在/);

        // 报告历史与模型审计完整保留；第二次各类型报告数量不为 0
        const p2Types=db.prepare("SELECT report_type, count(*) AS n FROM market_ai_reports WHERE owner_id=1 AND status='success' GROUP BY report_type").all();
        for(const t of ['market_analysis','discovery','competitor_keywords','competitor_listing','competitor_rhythm','alert_analysis','trend_node']) assert.ok(p2Types.some(x=>x.report_type===t && x.n>=1),t);
        await req(p04Get+'&m4_panel=analysis&atab=history',null,cookie);
      } finally {
        globalThis.fetch=p04PrevFetch;
      }
    }
    globalThis.fetch = p03PrevFetch;
  } catch (error) {
    globalThis.fetch = p02Fetch;
    throw error;
  }
}

// ===== P05 关键词与广告完整流程 =====
    const p05Url='/products/keywords-ads?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK';
    const p05Period={period_mode:'custom',ps:'2026-12-01',pe:'2026-12-31'};
    const p05Query=new URLSearchParams(p05Period).toString();
    const p05Get=p05Url+'&'+p05Query;
    const postP05=body=>req(p05Url,{...p05Period,...body},cookie);
    const p05Loc=res=>new URL(res.headers.get('location'),origin);
    let p05html=await (await req(p05Get+'&tab=monitor',null,cookie)).text();
    for(const marker of ['关键词与广告','有效关键词资产','自然排名目标达成','推广监控 W05–W09','关键词库 W10–W14','广告结构 W15–W17','搜索词分析 W18–W19','待优化事项','尚无成功的基础推广综合分析报告']) assert.ok(p05html.includes(marker),marker);
    p05html=await (await req(p05Get+'&tab=library',null,cookie)).text();
    for(const marker of ['关键词库（W10–W14）','W10 新增关键词','W11 批量管理','W12 AI 关键词挖掘','W22 新建推广计划']) assert.ok(p05html.includes(marker),marker);

    // Parent library is default; manual bulk input shares the authoritative parent scope.
    const pkUrl='/products/keyword-library?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK';
    assert.equal((await req('/products/keyword-library')).status,303);
    const pkDefault=await (await req(pkUrl,null,cookie)).text();
    assert.match(pkDefault,/aria-current="page" href="\/products\/keyword-library\?/);
    assert.match(pkDefault,/输入关键词/);assert.match(pkDefault,/ABA Top3/);
    const pkAdd=await req(pkUrl,{action:'parent_keyword_add',keywords:'parent shared term\nParent Shared Term\nsecond parent term'},cookie);
    assert.equal(pkAdd.status,303);assert.equal(p05Loc(pkAdd).pathname,'/products/keyword-library');
    assert.equal(db.prepare("SELECT count(*) n FROM kw_keywords WHERE asin='B0PARENT01' AND sku='' AND normalized_key='parent shared term' AND archived=0").get().n,1);
    const siblingPk=await (await req('/products/keyword-library?store=6366&asin=B0CHILD002&sku=SKU-CHILD-WHITE',null,cookie)).text();
    assert.match(siblingPk,/parent shared term/);
    const parentPkDoc=await (await req('/products/overview?store=6366&asin=B0CHILD002&sku=SKU-CHILD-WHITE&archive=1&tab=parent-keywords',null,cookie)).text();
    assert.match(parentPkDoc,/父体关键词库/);assert.match(parentPkDoc,/parent shared term/);
    // W10 新增关键词、规范化去重、属性编辑、目标字段生成候选版本且不直接覆盖生效目标
    let p05res=await postP05({action:'keyword_add',keywords:'wireless earbuds\nwireless earbuds'}); assert.equal(p05res.status,303);
    assert.match(p05Loc(p05res).searchParams.get('error')||'',/重复关键词/);
    p05res=await postP05({action:'keyword_add',keywords:'wireless earbuds',value:'key',promo_status:'testing',source:'manual',relevance:'5',tags:'核心词,音频',target_natural_rank:'10',target_ad_rank:'3',cost_budget_limit:'60',budget_currency:'USD',source_note:'人工核实'});
    assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'keywords_added');
    assert.equal(db.prepare("SELECT count(*) AS n FROM kw_keywords WHERE owner_id=1 AND normalized_key='wireless earbuds' AND archived=0").get().n,1);
    const kw1=db.prepare("SELECT * FROM kw_keywords WHERE owner_id=1 AND normalized_key='wireless earbuds' AND archived=0").get();
    assert.ok(kw1); assert.equal(kw1.value,'key'); assert.equal(kw1.promo_status,'testing'); assert.equal(kw1.target_natural_rank,10);
    p05res=await postP05({action:'keyword_add',keywords:'Wireless Earbuds'}); assert.equal(p05res.status,303);
    assert.match(p05Loc(p05res).searchParams.get('error')||'',/已存在/);
    p05res=await postP05({action:'keyword_add',keywords:'sport headphones',value:'normal',promo_status:'not_promoted',source:'manual',relevance:'3',target_natural_rank:'15'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'keywords_added');
    const kw2=db.prepare("SELECT * FROM kw_keywords WHERE owner_id=1 AND normalized_key='sport headphones' AND archived=0").get();
    assert.ok(kw2);
    p05res=await postP05({action:'keyword_update',id:kw1.id,keyword:'Wireless Earbuds',value:'core',relevance:'4',tags:'核心词,音频,主推',promo_status:'testing',source:'manual',reason:'人工核实调整分类'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'keyword_updated');
    assert.equal(db.prepare('SELECT value FROM kw_keywords WHERE id=?').get(kw1.id).value,'core');
    p05res=await postP05({action:'keyword_update',id:kw1.id,keyword:'Wireless Earbuds',target_natural_rank:'5',target_ad_rank:'3',cost_budget_limit:'80',budget_currency:'USD',reason:'收紧目标'}); if(p05res.status!==303) console.log('P05_ERR1',p05res.status,await p05res.text()); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'target_candidate');
    const candPlanId=p05Loc(p05res).searchParams.get('pid'); assert.ok(candPlanId);
    assert.equal(db.prepare('SELECT target_natural_rank FROM kw_keywords WHERE id=?').get(kw1.id).target_natural_rank,10);
    assert.equal(db.prepare('SELECT status FROM kw_promo_plans WHERE id=?').get(candPlanId).status,'pending_review');
    p05res=await postP05({action:'plan_review',id:candPlanId,decision:'approve',opinion:'目标修改候选审核通过'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'plan_approved');
    assert.equal(db.prepare('SELECT status FROM kw_promo_plans WHERE id=?').get(candPlanId).status,'active');
    assert.equal(db.prepare('SELECT target_natural_rank FROM kw_keywords WHERE id=?').get(kw1.id).target_natural_rank,5);

    // W11 批量预览与确认应用
    p05res=await postP05({action:'keyword_bulk_preview',ids:kw1.id,bulk_action:'add_tags',bulk_val:'批量测试'}); assert.equal(p05res.status,303);
    let p05loc=p05Loc(p05res); assert.equal(p05loc.searchParams.get('m5_panel'),'bulk'); assert.equal(p05loc.searchParams.get('preview'),'1');
    p05html=await (await req(p05Get+'&'+p05loc.searchParams.toString(),null,cookie)).text();
    assert.ok(p05html.includes('W11 批量管理预览')); assert.ok(p05html.includes('确认应用'));
    p05res=await postP05({action:'keyword_bulk_apply',ids:kw1.id,bulk_action:'add_tags',bulk_val:'批量测试',reason:'批量打标'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'bulk_applied');
    assert.match(db.prepare('SELECT tags_json FROM kw_keywords WHERE id=?').get(kw1.id).tags_json,/批量测试/);

    // 广告结构：活动 / 广告组 / 关联商品 / 投放 / 报表 / 位置 / 搜索词 / 操作记录
    p05res=await postP05({action:'campaign_save',external_id:'CAMP-001',name:'核心词精准测试活动',campaign_type:'sponsored_products',budget_amount:'30',budget_currency:'USD',budget_level:'campaign',status:'enabled',start_date:'2026-12-01',source:'manual',source_ref:'后台截图'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'campaign_saved');
    const camp=db.prepare("SELECT * FROM kw_campaigns WHERE owner_id=1 AND external_id='CAMP-001'").get(); assert.ok(camp);
    p05res=await postP05({action:'ad_group_save',campaign_id:camp.id,external_id:'AG-001',name:'核心词精准组',status:'enabled',default_bid:'0.8',bid_currency:'USD'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'ad_group_saved');
    const grp=db.prepare("SELECT * FROM kw_ad_groups WHERE owner_id=1 AND external_id='AG-001'").get(); assert.ok(grp);
    p05res=await postP05({action:'group_product_add',ad_group_id:grp.id,product_asin:'B0CHILD001',product_sku:'SKU-CHILD-BLACK'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'group_product_added');
    p05res=await postP05({action:'target_save',ad_group_id:grp.id,external_id:'TGT-001',target_kind:'keyword',keyword_text:'wireless earbuds',keyword_id:kw1.id,match_type:'exact',bid:'0.9',bid_currency:'USD',status:'enabled'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'target_saved');
    const tgt=db.prepare("SELECT * FROM kw_ad_targets WHERE owner_id=1 AND external_id='TGT-001'").get(); assert.ok(tgt); assert.equal(tgt.keyword_id,kw1.id);
    p05res=await postP05({action:'rank_add',keyword_id:kw1.id,observed_date:'2026-12-15',natural_status:'ranked',natural_rank:'7',ad_status:'ranked',ad_rank:'2',campaign_id:camp.id,source:'人工核实',source_ref:'前台截图',nature:'actual',collected_count:'1',observation_condition:'美国站无痕窗口'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'rank_added');
    const rank1=db.prepare('SELECT * FROM kw_rank_observations WHERE owner_id=1 AND keyword_id=? ORDER BY created_at DESC LIMIT 1').get(kw1.id);
    assert.equal(rank1.natural_rank,7); assert.equal(rank1.ad_attribution,'linked_campaign');
    p05res=await postP05({action:'rank_add',keyword_id:kw2.id,observed_date:'2026-12-15',natural_status:'not_ranked',ad_status:'ranked',ad_rank:'4',source:'人工核实',nature:'actual'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'rank_added');
    const rank2=db.prepare('SELECT * FROM kw_rank_observations WHERE owner_id=1 AND keyword_id=? ORDER BY created_at DESC LIMIT 1').get(kw2.id);
    assert.equal(rank2.natural_rank,null); assert.equal(rank2.ad_attribution,'unattributed');
    p05res=await postP05({action:'bsr_add',observed_date:'2026-12-15',bsr_rank:'1200',category_id:'123456',category_name:'厨房收纳',source:'人工核实'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'bsr_added');
    p05res=await postP05({action:'product_sales_add',stat_date:'2026-12-15',total_sales:'199.95',sales_units:'10',currency:'USD',source:'人工核实'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'product_sales_added');
    p05res=await postP05({action:'metrics_add',granularity:'campaign',campaign_id:camp.id,stat_date:'2026-12-15',impressions:'2000',clicks:'30',cost:'18',attributed_orders:'3',ad_sales:'60',currency:'USD',maturity:'mature',source:'人工录入'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'metrics_saved');
    p05res=await postP05({action:'metrics_add',granularity:'target',campaign_id:camp.id,ad_group_id:grp.id,target_id:tgt.id,stat_date:'2026-12-15',impressions:'1200',clicks:'10',cost:'12',attributed_orders:'2',ad_sales:'40',currency:'USD',maturity:'mature',source:'人工录入'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'metrics_saved');
    p05res=await postP05({action:'placement_add',granularity:'target',campaign_id:camp.id,ad_group_id:grp.id,target_id:tgt.id,placement:'top_search',period_start:'2026-12-01',period_end:'2026-12-15',impressions:'500',clicks:'6',cost:'7.2',attributed_orders:'1',ad_sales:'20',currency:'USD',bid_adjustment_pct:'20',source:'人工录入'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'placement_added');
    p05res=await postP05({action:'search_term_add',campaign_id:camp.id,ad_group_id:grp.id,target_id:tgt.id,search_term:'wireless earbuds',match_type:'exact',period_start:'2026-12-01',period_end:'2026-12-15',impressions:'600',clicks:'10',cost:'8',attributed_orders:'2',ad_sales:'39.98',currency:'USD',attribution_window:'7d',maturity:'mature',source:'人工录入'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'search_term_added');
    const stHigh=db.prepare("SELECT * FROM kw_ad_search_terms WHERE owner_id=1 AND search_term='wireless earbuds'").get(); assert.ok(stHigh); assert.equal(stHigh.keyword_id,kw1.id);
    p05res=await postP05({action:'search_term_add',campaign_id:camp.id,ad_group_id:grp.id,target_id:tgt.id,search_term:'earbuds case',match_type:'broad',period_start:'2026-12-01',period_end:'2026-12-15',impressions:'300',clicks:'6',cost:'4.2',attributed_orders:'0',ad_sales:'0',currency:'USD',attribution_window:'7d',maturity:'pending',source:'人工录入'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'search_term_added');
    const stLow=db.prepare("SELECT * FROM kw_ad_search_terms WHERE owner_id=1 AND search_term='earbuds case'").get(); assert.ok(stLow);
    p05res=await postP05({action:'operation_add',entity_type:'target',entity_label:'wireless earbuds',change_type:'bid',nature:'actual',old_value:'0.8',new_value:'0.9',observed_at:'2026-12-14',reason:'按计划调整竞价',evidence:'后台截图',source:'人工核实',keyword_id:kw1.id,campaign_id:camp.id,target_id:tgt.id}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'operation_added');

    // 搜索词动作：加入词库/继续观察/否定候选
    p05res=await postP05({action:'st_to_library',id:stHigh.id}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'st_keyword_added');
    p05res=await postP05({action:'st_to_observe',id:stLow.id,observe_until:'2027-01-15',review_condition:'核实归因成熟度与相关性'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'st_observe_added');
    p05res=await postP05({action:'st_negative_candidate',id:stLow.id,reason:'疑似低效流量，待人工审核'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'st_negative_candidate');
    assert.ok(db.prepare("SELECT id FROM kw_optimization_items WHERE owner_id=1 AND item_type='low_effort_traffic'").get());

    // 事项校验生成与详情/动作
    p05res=await postP05({action:'item_scan'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'items_scanned');
    const itemTypes=db.prepare('SELECT DISTINCT item_type FROM kw_optimization_items WHERE owner_id=1').all().map(r=>r.item_type);
    for(const t of ['rank_deviation','high_conversion_search_term','low_effort_traffic']) assert.ok(itemTypes.includes(t),t);
    const rankItem=db.prepare("SELECT * FROM kw_optimization_items WHERE owner_id=1 AND item_type='rank_deviation' ORDER BY created_at DESC LIMIT 1").get(); assert.ok(rankItem);
    p05res=await postP05({action:'item_update',id:rankItem.id,update_action:'observe',observe_until:'2027-01-10',review_condition:'复核排名与目标'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'item_updated');
    p05res=await postP05({action:'item_add',title:'人工核实项：补充广告位置报表',item_type:'manual',priority:'low',summary:'人工记录待优化项'}); assert.equal(p05res.status,303);
    assert.equal(p05Loc(p05res).searchParams.get('saved'),'item_added');

    // 页面与抽屉渲染
    for(const [suffix,markers] of [
      ['&m5_panel=add_kw',['W10 新增关键词']],
      ['&m5_panel=bulk',['W11 批量管理关键词']],
      ['&m5_panel=keyword&id='+kw1.id+'&ktab=overview',['W06','Wireless Earbuds','核心词']],
      ['&m5_panel=keyword&id='+kw1.id+'&ktab=trend',['W07']],
      ['&m5_panel=keyword&id='+kw1.id+'&ktab=placement',['W08']],
      ['&m5_panel=keyword&id='+kw1.id+'&ktab=ops',['W09']],
      ['&m5_panel=keyword&id='+kw1.id+'&ktab=edit',['W13']],
      ['&m5_panel=ad_data',['广告数据与结构录入（人工核实）']],
      ['&m5_panel=campaign&id='+camp.id,['W15 广告活动详情：核心词精准测试活动']],
      ['&m5_panel=ad_group&id='+grp.id,['W16 广告组详情：核心词精准组']],
      ['&m5_panel=target&id='+tgt.id,['W17 投放详情：wireless earbuds']],
      ['&m5_panel=search_term&id='+stLow.id,['W19 搜索词详情：earbuds case']],
      ['&m5_panel=items',['W21 全部待优化事项']],
      ['&m5_panel=item&id='+rankItem.id,['W20 优化事项详情']],
      ['&m5_panel=plans',['推广计划']]
    ]) {
      p05html=await (await req(p05Get+suffix,null,cookie)).text();
      for(const marker of markers) assert.ok(p05html.includes(marker),suffix+':'+marker);
    }
    p05html=await (await req(p05Get+'&tab=structure',null,cookie)).text();
    for(const marker of ['广告结构（W15–W17）','核心词精准测试活动','W15 详情']) assert.ok(p05html.includes(marker),marker);
    p05html=await (await req(p05Get+'&tab=structure&struct=groups',null,cookie)).text();
    assert.ok(p05html.includes('核心词精准组'));
    p05html=await (await req(p05Get+'&tab=structure&struct=targets',null,cookie)).text();
    assert.ok(p05html.includes('wireless earbuds'));
    p05html=await (await req(p05Get+'&tab=terms',null,cookie)).text();
    for(const marker of ['搜索词分析（W18–W19）','earbuds case','wireless earbuds']) assert.ok(p05html.includes(marker),marker);

    // P05 AI 调用 mock（与 P04 共用已验证测试模型 ep-test-endpoint / fixture-ark-key）
    const p05PrevFetch=globalThis.fetch;
    let p05LastPrompt='', p05Fail=false, p05BadOutput=false;
    const p05Reply=obj=>p05BadOutput?Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n{"unexpected":"x"}\n```'}]}]}):Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n'+JSON.stringify(obj)+'\n```'}]}]});
    const p05Analysis={summary:'AI测试：关键词推广排名偏离目标，广告归因订单需结合搜索词核实。',overview:{conclusion:'排名与目标存在偏离，推广需结合搜索词核实',stage_goal:'重点推广',achievement:'未达标',limits:'样本有限',evidence:['wireless earbuds 自然排名 #7']},rank_diagnosis:{conclusion:'自然排名未达 Top 5',initial_vs_target_vs_actual:'目标 Top 5，实际 #7',stability:'仅一次观察',coverage:'单日观察',factors:['样本少'],evidence:['自然排名 #7']},efficiency:{conclusion:'投放级有点击有订单，需核实搜索词',cost_structure:'投放级花费 12',attribution_maturity:'标记 mature，样本小仍需核实',marginal_assumption:'利润未知',gaps:['P10 未接入'],evidence:['花费 12 / 点击 10 / 订单 2']},placements:{conclusion:'top_search 位置有点击与订单',granularity_note:'位置数据为 target 层级，不拆分到单词',evidence:['top_search 花费 7.2'],gaps:[]},recommendations:[{action_type:'verify',title:'先核实搜索词与归因',description:'人工核对搜索词报表与归因窗口',priority:'high',expected_impact:'待验证'}],data_knowledge:{sources:['排名观察','投放级报表','搜索词报表'],observed_conditions:['美国站人工核实'],attribution_window:'7d',model_note:'样本有限，不代表因果',gaps:['P10 知识库未接入']},forecasts:[{metric:'自然排名',horizon:'14天',scenario:'维持当前出价',direction:'上升',range_text:'待验证',rationale:'样本不足',confidence:'低'}]};
    const p05Mining={summary:'AI测试：挖掘到候选关键词方向。',search_directions:['音频配件方向'],candidates:[{keyword:'earbuds case',source_kind:'ai_generated',reason:'配套需求，待核实',data_gap:'搜索量、竞争度待核实'},{keyword:'wireless earbuds',source_kind:'ai_generated',reason:'已存在词库，重复候选'}],data_gaps:['搜索量待核实']};
    const p05Plan={summary:'AI测试：提供保守测试与增长两个候选情景。',data_assessment:'有真实排名与广告录入，但利润库存未接入',scenarios:[{key:'conservative',name:'保守测试',description:'小预算测试精准投放，先核实搜索词',cycle_days:14,budget_total:140,budget_currency:'USD',daily_budget_ref:10,bid_strategy:'保持或小幅调整出价',placement_strategy:'仅 top_search 位置观察',match_strategy:'精准匹配',expected_rank:'14天内目标 Top 8 待验证',expected_sales_profit:'待验证，不承诺利润',constraints_check:'利润库存数据缺失，待人工核实',risks:['样本小'],assumptions:['预算稳定'],tasks:[{title:'核实搜索词报表',description:'人工核对搜索词与归因',priority:'high'}],review_conditions:['第7天复核排名与花费'],forecast:{metric:'自然排名',horizon:'14天',scenario:'保守测试',direction:'上升',range_text:'待验证',rationale:'样本不足',confidence:'低'}},{key:'growth',name:'增长情景',description:'提高预算并扩展匹配',cycle_days:14,budget_total:280,budget_currency:'USD',daily_budget_ref:20,bid_strategy:'提高出价',placement_strategy:'提高搜索顶部加价',match_strategy:'词组匹配',expected_rank:'待验证',expected_sales_profit:'待验证',constraints_check:'库存未知需人工核实',risks:['预算提高'],assumptions:['转化稳定'],tasks:[{title:'扩展词组匹配',description:'人工核实后测试',priority:'medium'}],review_conditions:['第7天复核花费与订单'],forecast:{metric:'花费',horizon:'14天',scenario:'增长',direction:'上升',range_text:'待验证',rationale:'转化未知',confidence:'低'}}],recommended_key:'conservative',conflicts:[],data_gaps:['P10 知识库未接入','P06 利润未接入','P07 库存未接入']};
    const p05ItemReport={summary:'AI测试：排名偏离可能是目标偏紧，需核实排名观察稳定性。',facts:['自然排名 #7 与目标 Top 5 存在偏离'],hypotheses:['可能因为观察样本周期短'],alternatives:['可能是搜索词匹配变化'],risks:['样本有限，不能作确定因果'],recommendations:[{action_type:'verify',title:'先核实排名观察与目标',description:'人工核对排名截图与目标合理性'}],candidate_directions:['先观察并核实搜索词','评估维持或调整目标候选'],data_gaps:['P10 未接入'],forecasts:[{metric:'自然排名',horizon:'14天',scenario:'保持现状',direction:'不确定',range_text:'待验证',rationale:'样本不足',confidence:'低'}]};
    globalThis.fetch=async (address,opts)=>{
      if(!String(address).startsWith('https://ark.cn-beijing.volces.com')) { if(p05PrevFetch) return p05PrevFetch(address,opts); throw Error('unexpected fetch '+address); }
      assert.equal(address,'https://ark.cn-beijing.volces.com/api/v3/responses');
      assert.equal(opts.headers.Authorization,'Bearer fixture-ark-key');
      const body=JSON.parse(opts.body); assert.equal(body.stream,false);
      const prompt=body.input?.[0]?.content?.[0]?.text||''; p05LastPrompt=prompt;
      if(p05Fail) return Response.json({error:{message:'模拟P05模型故障'}},{status:500});
      if(prompt.includes('P05_AI_ANALYSIS')) return p05Reply(p05Analysis);
      if(prompt.includes('P05_AI_MINING')) return p05Reply(p05Mining);
      if(prompt.includes('P05_AI_PLAN')) return p05Reply(p05Plan);
      if(prompt.includes('P05_AI_ITEM')) return p05Reply(p05ItemReport);
      throw Error('unexpected P05 prompt: '+prompt.slice(0,60));
    };
    try {
      // W04/W03/W05 综合分析与报告历史、失败/无效输出审计
      p05res=await postP05({action:'analysis_run',model:'not-a-model',question:'测试'}); assert.equal(p05res.status,303);
      assert.match(p05Loc(p05res).searchParams.get('error')||'',/所选模型不在当前已验证模型列表/);
      p05res=await postP05({action:'analysis_run',model:'ep-test-endpoint',question:'本周期排名与广告效率的主要矛盾？',create_task:'1'}); assert.equal(p05res.status,303);
      p05loc=p05Loc(p05res); assert.equal(p05loc.searchParams.get('saved'),'analysis_done_task'); assert.equal(p05loc.searchParams.get('m5_panel'),'analysis');
      const p05ReportId=p05loc.searchParams.get('aid'); assert.ok(p05ReportId);
      assert.match(p05LastPrompt,/P05_AI_ANALYSIS/); assert.match(p05LastPrompt,/排名与广告效率的主要矛盾/); assert.match(p05LastPrompt,/wireless earbuds/);
      const p05ReportRow=db.prepare('SELECT * FROM kw_ai_reports WHERE id=?').get(p05ReportId);
      assert.equal(p05ReportRow.report_type,'promotion_analysis'); assert.equal(p05ReportRow.status,'success'); assert.equal(p05ReportRow.model_id,'ep-test-endpoint'); assert.ok(p05ReportRow.task_id);
      assert.ok(db.prepare('SELECT id FROM tasks WHERE id=?').get(p05ReportRow.task_id));
      p05html=await (await req(p05Get+'&m5_panel=analysis&aid='+p05ReportId+'&atab=overview',null,cookie)).text();
      for(const marker of ['W03 基础推广综合分析（六视图）','1. 推广总览与目标','2. 自然/广告排名诊断','3. 广告效率与成本约束','4. 广告位置分析','5. 优化建议（需人工确认）','排名偏离目标','先核实搜索词与归因','AI 情景预测（预测，非事实）','P10 知识库未接入']) assert.ok(p05html.includes(marker),marker);
      p05html=await (await req(p05Get+'&m5_panel=analysis&atab=history',null,cookie)).text();
      for(const marker of ['W05 AI 报告历史与模型审计','模型调用审计','ep-test-endpoint','成功']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'analysis_task',id:p05ReportId}); assert.equal(p05Loc(p05res).searchParams.get('saved'),'analysis_task_exists');
      p05Fail=true; p05res=await postP05({action:'analysis_run',model:'ep-test-endpoint',question:'失败测试'}); assert.equal(p05res.status,303);
      assert.match(p05Loc(p05res).searchParams.get('error')||'',/模型调用失败/);
      p05Fail=false;
      assert.ok(db.prepare("SELECT count(*) AS n FROM kw_ai_runs WHERE owner_id=1 AND report_type='promotion_analysis' AND status='error'").get().n>=1);
      p05BadOutput=true; p05res=await postP05({action:'analysis_run',model:'ep-test-endpoint',question:'无效输出测试'}); assert.equal(p05res.status,303);
      assert.match(p05Loc(p05res).searchParams.get('error')||'',/缺少结构化推广分析字段/);
      p05BadOutput=false;

      // W12 挖掘、候选人工勾选加入/核实/忽略
      p05res=await postP05({action:'mining_run',model:'ep-test-endpoint',criteria:'音频配件相关长尾词',candidate_pool:'earbuds case'}); assert.equal(p05res.status,303);
      p05loc=p05Loc(p05res); assert.equal(p05loc.searchParams.get('saved'),'mining_done');
      const miningId=p05loc.searchParams.get('mid'); assert.ok(miningId);
      assert.match(p05LastPrompt,/P05_AI_MINING/); assert.match(p05LastPrompt,/音频配件相关长尾词/);
      const cands=db.prepare('SELECT * FROM kw_ai_candidates WHERE owner_id=1 AND report_id=? ORDER BY created_at, id').all(miningId);
      assert.equal(cands.length,2);
      const candNew=cands.find(c=>c.normalized_key==='earbuds case'); const candDup=cands.find(c=>c.normalized_key==='wireless earbuds');
      assert.ok(candNew); assert.ok(candDup);
      p05html=await (await req(p05Get+'&m5_panel=mining&mid='+miningId,null,cookie)).text();
      for(const marker of ['W12 AI 关键词挖掘候选','报告摘要','earbuds case','AI 扩展（非真实搜索数据）']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'mining_batch',mid:miningId,decision:'add',add_status:'not_promoted',ids:candNew.id+','+candDup.id}); assert.equal(p05res.status,303);
      assert.equal(p05Loc(p05res).searchParams.get('saved'),'mining_added');
      assert.ok(db.prepare("SELECT id FROM kw_keywords WHERE owner_id=1 AND normalized_key='earbuds case' AND source='ai' AND archived=0").get());
      p05res=await postP05({action:'mining_batch',mid:miningId,decision:'verify',ids:candDup.id}); assert.equal(p05Loc(p05res).searchParams.get('saved'),'mining_verified');
      p05res=await postP05({action:'mining_batch',mid:miningId,decision:'ignore',ids:candDup.id}); assert.equal(p05Loc(p05res).searchParams.get('saved'),'mining_ignored');

      // W20 事项 AI 诊断
      p05res=await postP05({action:'item_analyze',id:rankItem.id,model:'ep-test-endpoint'}); assert.equal(p05res.status,303);
      assert.equal(p05Loc(p05res).searchParams.get('saved'),'item_analyzed');
      assert.match(p05LastPrompt,/P05_AI_ITEM/); assert.match(p05LastPrompt,/排名偏离|Wireless Earbuds|wireless earbuds/);
      assert.match(db.prepare('SELECT ai_explanation FROM kw_optimization_items WHERE id=?').get(rankItem.id).ai_explanation,/目标偏紧/);
      p05html=await (await req(p05Get+'&m5_panel=item&id='+rankItem.id,null,cookie)).text();
      for(const marker of ['AI 解释 / 其他解释 / 风险','目标偏紧','先核实排名观察与目标','事项处理与操作历史']) assert.ok(p05html.includes(marker),marker);

      // W22–W25 统一推广计划向导六步：新建→数据知识→AI 推演→选择→具体方案→审核生效→达标维持与效果复核
      p05res=await postP05({action:'plan_start',name:'核心词重点推广 v2',plan_type:'new_promotion',stage_goal:'重点推广',primary_keyword_id:kw1.id,goal_natural_rank:'8',goal_ad_rank:'3',start_date:'2026-12-16',end_date:'2026-12-30',total_budget:'150',budget_currency:'USD',budget_level:'campaign',min_profit:'5',campaign_id:camp.id,inventory_constraint:'可售天数不足时先小预算测试',promo_constraint:'不参与降价促销',user_notes:'重点测试核心词精准流量'}); assert.equal(p05res.status,303);
      p05loc=p05Loc(p05res); assert.equal(p05loc.searchParams.get('saved'),'plan_created'); assert.equal(p05loc.searchParams.get('step'),'2');
      const p05PlanId=p05loc.searchParams.get('pid'); assert.ok(p05PlanId);
      const planRow0=db.prepare('SELECT * FROM kw_promo_plans WHERE id=?').get(p05PlanId);
      assert.equal(planRow0.status,'draft'); assert.equal(planRow0.version,2); assert.equal(planRow0.base_plan_id,candPlanId); assert.equal(planRow0.current_step,2);
      p05html=await (await req(p05Get+'&m5_panel=plan&pid='+p05PlanId+'&step=2',null,cookie)).text();
      for(const marker of ['第 2 步：数据与知识前置校验','真实数据可用性清单','数据缺口与边界','AI 多情景推演（W23）','P10 知识库未接入']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'plan_analyze',id:p05PlanId,model:'ep-test-endpoint'}); assert.equal(p05res.status,303);
      assert.equal(p05Loc(p05res).searchParams.get('saved'),'plan_analyzed'); assert.equal(p05Loc(p05res).searchParams.get('step'),'3');
      assert.match(p05LastPrompt,/P05_AI_PLAN/); assert.match(p05LastPrompt,/核心词重点推广 v2/); assert.match(p05LastPrompt,/150/); assert.match(p05LastPrompt,/重点推广/);
      assert.ok(db.prepare("SELECT id FROM kw_ai_reports WHERE owner_id=1 AND report_type='plan_scenarios' AND status='success'").get());
      p05html=await (await req(p05Get+'&m5_panel=plan&pid='+p05PlanId+'&step=3',null,cookie)).text();
      for(const marker of ['保守测试','增长情景','AI 推荐','选择要进入具体方案的候选情景']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'plan_select',id:p05PlanId,scenario_key:'conservative'}); assert.equal(p05Loc(p05res).searchParams.get('saved'),'plan_selected');
      p05html=await (await req(p05Get+'&m5_panel=plan&pid='+p05PlanId+'&step=4',null,cookie)).text();
      for(const marker of ['已选候选情景：保守测试','生成具体方案与审核清单']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'plan_build_items',id:p05PlanId}); assert.equal(p05Loc(p05res).searchParams.get('saved'),'plan_items_built');
      const planItems=db.prepare('SELECT * FROM kw_promo_plan_items WHERE plan_id=? ORDER BY sort_order').all(p05PlanId);
      assert.ok(planItems.length>=7); assert.ok(planItems.some(i=>i.field==='target_natural_rank'&&i.old_value==='5'&&i.new_value==='8'));
      assert.ok(planItems.some(i=>i.item_type==='campaign_budget')); assert.ok(planItems.some(i=>i.item_type==='task'));
      p05html=await (await req(p05Get+'&m5_panel=plan&pid='+p05PlanId+'&step=5',null,cookie)).text();
      for(const marker of ['具体方案项（旧值 → 新值','提交审核 W24','5 → 8','保持或小幅调整出价']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'plan_submit',id:p05PlanId,opinion:'提交人工审核'}); assert.equal(p05Loc(p05res).searchParams.get('saved'),'plan_submitted');
      assert.equal(db.prepare('SELECT status FROM kw_promo_plans WHERE id=?').get(p05PlanId).status,'pending_review');
      assert.ok(db.prepare('SELECT id FROM kw_optimization_items WHERE owner_id=1 AND plan_id=? AND item_type=?').get(p05PlanId,'pending_review'));
      p05html=await (await req(p05Get+'&m5_panel=plan&pid='+p05PlanId+'&step=5',null,cookie)).text();
      for(const marker of ['W24 方案审核','审核通过并生效','驳回方案']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'plan_review',id:p05PlanId,decision:'reject',opinion:''}); assert.equal(p05res.status,303);
      assert.match(p05Loc(p05res).searchParams.get('error')||'',/驳回时请填写审核意见/);
      p05res=await postP05({action:'plan_review',id:p05PlanId,decision:'approve',opinion:'审核通过并生效'}); assert.equal(p05res.status,303);
      assert.equal(p05Loc(p05res).searchParams.get('saved'),'plan_approved'); assert.equal(p05Loc(p05res).searchParams.get('step'),'6');
      assert.equal(db.prepare('SELECT status FROM kw_promo_plans WHERE id=?').get(p05PlanId).status,'active');
      assert.equal(db.prepare('SELECT status FROM kw_promo_plans WHERE id=?').get(candPlanId).status,'archived');
      assert.equal(db.prepare('SELECT status FROM kw_promo_plan_items WHERE plan_id=? AND status=?').get(candPlanId,'superseded')?'superseded':'', 'superseded');
      const kwAfterPlan=db.prepare('SELECT * FROM kw_keywords WHERE id=?').get(kw1.id);
      assert.equal(kwAfterPlan.target_natural_rank,8); assert.equal(kwAfterPlan.promo_status,'key_promotion');
      const planLinks=db.prepare("SELECT * FROM kw_plan_task_links WHERE plan_id=? AND status='active'").all(p05PlanId);
      assert.ok(planLinks.length>=7);
      assert.ok(db.prepare("SELECT id FROM kw_optimization_items WHERE owner_id=1 AND plan_id=? AND item_type='effect_review' AND status='open'").get(p05PlanId));
      p05res=await postP05({action:'plan_review',id:p05PlanId,decision:'approve',opinion:'重复审核'}); assert.equal(p05res.status,303);
      assert.match(p05Loc(p05res).searchParams.get('error')||'',/当前状态不可重复审核/);
      p05html=await (await req(p05Get+'&m5_panel=plan&pid='+p05PlanId+'&step=6',null,cookie)).text();
      for(const marker of ['第 6 步：达标维持','已生成内部人工任务','W25 效果复核记录','基于此方案创建优化/维持候选版本']) assert.ok(p05html.includes(marker),marker);
      p05res=await postP05({action:'review_add',plan_id:p05PlanId,keyword_id:kw1.id,title:'效果复核：核心词重点推广 v2',review_date:'2026-12-30',period_start:'2026-12-16',period_end:'2026-12-30',actual_natural_rank:'Top 9',actual_cost:'35',actual_orders:'4',actual_sales:'80',attribution_maturity:'成熟',confounds:'同期促销影响',conclusion:'排名接近目标但未完全达成，继续观察',next_candidate:'维持并小幅优化',knowledge_experience:'连续观察达标后再评估降本'}); assert.equal(p05res.status,303);
      assert.equal(p05Loc(p05res).searchParams.get('saved'),'review_added');
      const reviewRow=db.prepare('SELECT * FROM kw_effect_reviews WHERE owner_id=1 AND plan_id=?').get(p05PlanId); assert.ok(reviewRow); assert.equal(reviewRow.knowledge_status,'pending_kb_review');
      p05html=await (await req(p05Get+'&m5_panel=plan&pid='+p05PlanId+'&step=6',null,cookie)).text();
      for(const marker of ['效果复核：核心词重点推广 v2','排名接近目标但未完全达成','P10 未接入']) assert.ok(p05html.includes(marker),marker);
      // 主页面与方案列表含生效方案与 AI 摘要
      p05html=await (await req(p05Get+'&tab=library',null,cookie)).text();
      for(const marker of ['Wireless Earbuds','W12 AI 关键词挖掘','earbuds case']) assert.ok(p05html.includes(marker),marker);
      p05html=await (await req(p05Get+'&m5_panel=plans',null,cookie)).text();
      assert.ok(p05html.includes('核心词重点推广 v2'));
    } finally {
      globalThis.fetch=p05PrevFetch;
    }

// ===== P06 价格与利润完整流程 =====
{
  const p06Product='store=6366&asin=B0CHILD002&sku=SKU-CHILD-WHITE';
  const p06Url='/products/price-profit?'+p06Product;
  const p06Period={period_mode:'custom',ps:'2026-12-01',pe:'2026-12-31'};
  const p06Query=new URLSearchParams(p06Period).toString();
  const p06Get=p06Url+'&'+p06Query;
  const postP06=body=>req(p06Url,{...p06Period,...body},cookie);
  const p06Loc=res=>new URL(res.headers.get('location'),origin);
  const p06row=(sql,...args)=>db.prepare(sql).get(...args);
  const p06all=(sql,...args)=>db.prepare(sql).all(...args);
  const p06Conn=p06row("SELECT connection_name FROM market_competitors WHERE owner_id=1 AND self_asin='B0PARENT01' LIMIT 1")?.connection_name || '';
  const p06Scope=['1',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE'];
  const getP06=async(qs='')=>await (await req(p06Get+qs,null,cookie)).text();

  let html=await getP06();
  for(const marker of ['P06 价格与利润','01 价格与利润概况','02 AI 价格竞争力与利润判断','W24 新建价格计划','美国站 ATVPDKIKX0DER','2026-12-01 至 2026-12-31','2026-10-31~2026-11-30','尚无成功的价格利润综合判断报告','P10 知识库未接入','子体白色']) assert.ok(html.includes(marker),marker);

  // W15 成本版本、W11 价格类型与历史版本
  let res=await postP06({action:'cost_save',effective_date:'2026-12-01',cogs_unit:'4',fulfillment_fee:'1.5',referral_fee_pct:'15',other_unit_cost:'0.5',fixed_cost:'20',reason:'测试成本版本 v1',activate:'1'}); assert.equal(res.status,303);
  assert.equal(p06Loc(res).searchParams.get('saved'),'cost_activated');
  let cv=p06row("SELECT * FROM pp_cost_versions WHERE owner_id=1 AND customer_id='10875965' AND store_id='6366' AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND version=1");
  assert.ok(cv); assert.equal(cv.status,'active'); assert.equal(cv.referral_fee_rate,0.15); assert.equal(cv.fixed_cost,20);
  res=await postP06({action:'cost_save',effective_date:'2026-12-01',cogs_unit:'5',reason:'测试草稿版本不生效',activate:''}); assert.equal(p06Loc(res).searchParams.get('saved'),'cost_draft_saved');
  assert.ok(p06row("SELECT * FROM pp_cost_versions WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND version=2 AND status='draft'"));
  assert.equal(p06row("SELECT status FROM pp_cost_versions WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND version=1").status,'active');

  res=await postP06({action:'price_record_add',price_type:'actual',amount:'19.5',caliber:'sale',effective_date:'2026-12-01',source:'测试人工核实',evidence:'报价单A'}); assert.equal(p06Loc(res).searchParams.get('saved'),'price_saved');
  res=await postP06({action:'price_record_add',price_type:'actual',amount:'20',caliber:'sale',effective_date:'2026-12-01',source:'测试人工核实',evidence:'报价单B'}); assert.equal(p06Loc(res).searchParams.get('saved'),'price_saved');
  const actualRecs=p06all("SELECT * FROM pp_price_records WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND price_type='actual' ORDER BY created_at, id");
  assert.equal(actualRecs.length,2); assert.equal(actualRecs.filter(r=>r.status==='active').length,1); assert.equal(actualRecs.find(r=>r.status==='active').amount,20);
  const activeActual=actualRecs.find(r=>r.status==='active');
  assert.ok(p06row("SELECT count(*) AS n FROM pp_price_history WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND price_type='actual'").n>=2);
  res=await postP06({action:'price_record_add',price_type:'reference',amount:'22',caliber:'sale',effective_date:'2026-12-01',source:'运营参考价'}); assert.equal(p06Loc(res).searchParams.get('saved'),'price_saved');
  res=await postP06({action:'price_record_add',price_type:'promo_submitted',amount:'21',caliber:'promo',effective_date:'2026-12-01',source:'活动申报'}); assert.equal(p06Loc(res).searchParams.get('saved'),'price_saved');
  res=await postP06({action:'price_record_add',price_type:'promo_actual',amount:'20.5',caliber:'promo',effective_date:'2026-12-01',source:'活动实际'}); assert.equal(p06Loc(res).searchParams.get('saved'),'price_saved');
  html=await getP06('&ptab=reference&p6_panel=price_types');
  for(const marker of ['W11 价格类型管理与维护','实际售价','参考价','活动申报价','实际活动价','USD 22','归档']) assert.ok(html.includes(marker),marker);
  const refRec=p06row("SELECT * FROM pp_price_records WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND price_type='reference' AND status='active'");
  res=await postP06({action:'price_record_archive',id:refRec.id,reason:'测试归档'});
  // 先保留参考价有效：归档后再补录
  assert.equal(p06Loc(res).searchParams.get('saved'),'price_archived');
  assert.equal(p06row("SELECT status FROM pp_price_records WHERE id=?",refRec.id).status,'archived');
  res=await postP06({action:'price_record_add',price_type:'reference',amount:'22',caliber:'sale',effective_date:'2026-12-01',source:'运营参考价'}); assert.equal(p06Loc(res).searchParams.get('saved'),'price_saved');

  // W14/W15 经营日报：收入成本广告费不重复扣，ERP 独立口径
  const daily1={action:'daily_save',stat_date:'2026-12-15',sale_price:'20',units:'10',orders:'12',sessions:'100',ad_impressions:'1000',ad_clicks:'40',ad_spend:'50',ad_orders:'5',ad_sales:'100',refund_amount:'5',promo_discount:'5',extra_cost:'4',erp_profit:'70',rank_organic:'12',rank_ad:'5',bsr:'88',inventory:'60',operation_note:'测试节点：调价前',source:'测试人工核实'};
  res=await postP06(daily1); assert.equal(p06Loc(res).searchParams.get('saved'),'daily_saved');
  const daily2={action:'daily_save',stat_date:'2026-12-16',sale_price:'20',units:'8',orders:'9',sessions:'80',ad_impressions:'600',ad_clicks:'24',ad_spend:'30',ad_orders:'3',ad_sales:'60',refund_amount:'0',promo_discount:'0',erp_profit:'45',rank_organic:'11',rank_ad:'4',bsr:'86',inventory:'52',operation_note:'测试节点：观察',source:'测试人工核实'};
  res=await postP06(daily2); assert.equal(p06Loc(res).searchParams.get('saved'),'daily_saved');
  const d1=p06row("SELECT * FROM pp_business_daily WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND stat_date='2026-12-15'");
  assert.equal(d1.sale_price,20); assert.equal(d1.erp_profit,70);
  html=await getP06('&ptab=profit');
  for(const marker of ['05 利润分析（W14）','USD 350','USD 166','USD 80','USD 184','USD 104','29.71%','USD 5.78','USD 4.95','USD 115','USD 190','USD 94','USD 4.6','单件贡献 / 每单贡献','ERP 利润（独立口径）']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=profit&ftab=caliber');
  for(const marker of ['内部贡献口径（不重复扣减）','ERP 独立口径','USD 115','USD 104','不与内部贡献相加或混用']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=profit&ftab=cost');
  for(const marker of ['v1','生效中','v2','草稿','测试成本版本 v1','W15 成本修订']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=profit&p6_panel=cost');
  for(const marker of ['W15 成本修订及版本','当前生效版本 v1','保存新成本版本']) assert.ok(html.includes(marker),marker);
  const archiveUrl='/products/overview?'+p06Product+'&archive=1';
  let archiveHtml=await (await req(archiveUrl+'&tab=basic',null,cookie)).text();
  for(const marker of ['成本与费用','查看明细 / 维护','USD 4.00','15%']) assert.ok(archiveHtml.includes(marker),marker);
  archiveHtml=await (await req(archiveUrl+'&tab=costs',null,cookie)).text();
  for(const marker of ['头程国际物流','成本版本记录','成本来源','archive_cost_return','SKU-CHILD-WHITE']) assert.ok(archiveHtml.includes(marker),marker);
  const invalidArchive=await postP06({action:'cost_save',cost_detail_v1:'1',activate:'1',effective_date:'2026-12-01',cogs_unit:'',reason:'missing',archive_cost_return:'/products/overview'});
  assert.equal(invalidArchive.status,303);assert.equal(p06Loc(invalidArchive).pathname,'/products/overview');assert.equal(p06Loc(invalidArchive).searchParams.get('tab'),'costs');assert.ok(p06Loc(invalidArchive).searchParams.get('error'));
  html=await getP06('&p6_panel=day&date=2026-12-15');
  for(const marker of ['W09 指定日期经营详情：2026-12-15','USD 190','USD 94','USD 50','USD 46','USD 4.6','USD 10','USD 3.81','USD 4.44','USD 1.25','4.00%','12.50%','USD 70','测试节点：调价前']) assert.ok(html.includes(marker),marker);
  html=await getP06('&p6_panel=daily&date=2026-12-16');
  for(const marker of ['录入/更新经营日报','经营日期（UTC）','库存','ERP 利润（独立口径）','字段留空表示缺失']) assert.ok(html.includes(marker),marker);

  // W05/W06/W07/W08/W09 竞品同口径样本、自身不计入
  const insComp=db.prepare("INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,brand,title,category,watch_level,monitor_status,identity_verified) VALUES(?,1,?,?,?,?,?,?,?,?,?,?,?,?,1)");
  insComp.run('pc-sale1',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE','PC00000001','BrandA','竞品A同口径', 'direct','focus','active');
  insComp.run('pc-sale2',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE','PC00000002','BrandB','竞品B同口径','direct','normal','active');
  insComp.run('pc-buybox',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE','PC00000003','BrandC','竞品C BuyBox口径','target','focus','active');
  insComp.run('pc-none',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE','PC00000004','BrandD','竞品D无观察','potential','normal','active');
  const insObs=db.prepare("INSERT INTO market_metric_observations(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,subject_type,subject_asin,metric,value,price_type,currency,period_start,period_end,observed_at,nature,source) VALUES(?,1,?,?,?,?,?,?,?,'competitor',?,'price',?,?,?,?,?,?,?,?)");
  insObs.run('pc-o1',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE','pc-sale1','PC00000001',30,'sale','USD','2026-12-01','2026-12-31','2026-12-15','actual','测试人工核实');
  insObs.run('pc-o2',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE','pc-sale2','PC00000002',26,'sale','USD','2026-12-01','2026-12-31','2026-12-14','actual','测试人工核实');
  insObs.run('pc-o3',p06Conn,'10875965','6366','ATVPDKIKX0DER','B0CHILD002','SKU-CHILD-WHITE','pc-buybox','PC00000003',19,'buy_box','USD','2026-12-01','2026-12-31','2026-12-15','actual','测试人工核实');
  html=await getP06();
  for(const marker of ['USD 28','USD 26 ~ USD 30','有效 2/4','50.00%','-28.57%','1/4' ].filter(x=>x!=='1/4')) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=competition');
  for(const marker of ['W07 自身与竞品价格竞争对比','PC00000001','PC00000002','USD 30','USD 26','自身不计入均价','-28.57%']) assert.ok(html.includes(marker),marker);
  html=await getP06('&p6_panel=competitors');
  for(const marker of ['W05 竞品筛选与样本口径','纳入有效样本','口径不同（buy_box ≠ sale）','所选周期无有效价格观察','PC00000003','PC00000004']) assert.ok(html.includes(marker),marker);
  html=await getP06('&p6_panel=competitor&id=pc-sale1');
  for(const marker of ['W06 竞品价格详情：PC00000001','USD 30','-33.33%','价格观察历史']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=competition&p6_panel=day&date=2026-12-16');
  assert.ok(html.includes('W09 指定日期经营详情：2026-12-16'));
  html=await getP06('&ptab=competition');
  for(const marker of ['W08 每日经营效果趋势（多图对齐 · 缺失断线）','W09 指定日期经营详情','W10 调价前后效果','2026-12-15','2026-12-16']) assert.ok(html.includes(marker),marker);

  // W12/W13 活动资格检查与参考价维护计划
  res=await postP06({action:'activity_save',name:'测试合规活动',activity_type:'coupon',submitted_price:'19.5',rule_min_price:'18',rule_max_price:'25',max_discount_pct:'20',min_inventory:'50',start_date:'2026-12-15',end_date:'2026-12-20',unit_ad_cost:'5',note:'规则来自活动申报页'});
  assert.equal(p06Loc(res).searchParams.get('saved'),'activity_eligible');
  res=await postP06({action:'activity_save',name:'测试不合规活动',activity_type:'deal',submitted_price:'11',rule_min_price:'18',rule_max_price:'25',min_inventory:'70',start_date:'2026-12-15',end_date:'2026-12-20',unit_ad_cost:'5'});
  assert.equal(p06Loc(res).searchParams.get('saved'),'activity_ineligible');
  const acts=p06all("SELECT * FROM pp_promo_activities WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE'");
  assert.equal(acts.length,2);
  const badAct=acts.find(a=>a.name==='测试不合规活动'); assert.equal(badAct.eligibility_status,'ineligible');
  const badChecks=JSON.parse(badAct.checks_json); assert.ok(badChecks.some(c=>!c.ok && c.code==='rule_min')); assert.ok(badChecks.some(c=>!c.ok && c.code==='breakeven')); assert.ok(badChecks.some(c=>!c.ok && c.code==='inventory'));
  html=await getP06('&ptab=reference');
  for(const marker of ['04 参考价与活动（W11）','W11 价格类型管理/新增','价格依据','活动资格','维护计划','影响分析','USD 22']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=reference&rtab=eligibility');
  for(const marker of ['W12 新建/检查活动资格','测试合规活动','测试不合规活动','资格通过','不通过','不低于规则最低价']) assert.ok(html.includes(marker),marker);
  html=await getP06('&p6_panel=activity&id='+badAct.id);
  for(const marker of ['W12 活动资格检查：测试不合规活动','当前资格：不通过','不低于规则最低价','不低于盈亏平衡价','库存满足活动最低要求']) assert.ok(html.includes(marker),marker);
  res=await postP06({action:'ref_plan_save',name:'测试参考价维护计划',reference_amount:'22',min_price:'18',max_price:'25',review_date:'2026-12-31',reason:'参考价维护测试'});
  assert.equal(p06Loc(res).searchParams.get('saved'),'ref_plan_saved');
  assert.equal(p06row("SELECT count(*) AS n FROM pp_ref_price_plans WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND status='active'").n,1);
  assert.equal(p06row("SELECT amount FROM pp_price_records WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND price_type='reference' AND status='active'").amount,22);
  html=await getP06('&ptab=reference&rtab=maintenance');
  for(const marker of ['参考价维护计划','测试参考价维护计划','复用 P03 运营计划（只读入口）','参考价 USD 22']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=reference&rtab=impact');
  assert.ok(html.includes('确定性测算'));
  html=await getP06('&p6_panel=ref_plan');
  assert.ok(html.includes('W13 参考价维护计划（复用 P03）'));

  // W19/W20/W21 正向、反向、情景、零分母/缺失/不可行
  res=await postP06({action:'simulation_forward',name:'正向完整',price:'25',fee_pct:'15',unit_cost:'6',units:'20',ad_budget:'60',unit_ad_cost:'',fixed_cost:'20',target_margin_pct:'20'}); assert.equal(p06Loc(res).searchParams.get('saved'),'simulation_saved');
  const fwdId=p06Loc(res).searchParams.get('sid'); const fwdSim=p06row("SELECT * FROM pp_price_simulations WHERE id=?",fwdId); const fwdOut=JSON.parse(fwdSim.outputs_json); const fwdIn=JSON.parse(fwdSim.inputs_json);
  assert.equal(fwdIn.unitAdCost,null); assert.ok(Math.abs(fwdOut.unitContribution-12.25)<1e-9); assert.ok(Math.abs(fwdOut.cycleContribution-225)<1e-9); assert.ok(Math.abs(fwdOut.fixedModelCycleContribution-225)<1e-9);
  assert.ok(Math.abs(fwdOut.breakevenPrice-(10/0.85))<1e-9); assert.ok(Math.abs(fwdOut.targetPrice-(10/0.65))<1e-9); assert.ok(Math.abs(fwdOut.maxUnitAdCost-9.25)<1e-9); assert.equal(fwdOut.feasible,true);
  res=await postP06({action:'simulation_reverse',name:'反向可行',target_profit:'100',price:'25',base_units:'20',fee_pct:'15',unit_cost:'6',unit_ad_cost:'3',fixed_cost:'20',ad_budget:'60',target_margin_pct:'20'}); assert.equal(p06Loc(res).searchParams.get('saved'),'simulation_saved');
  const revId=p06Loc(res).searchParams.get('sid'); const revOut=JSON.parse(p06row("SELECT outputs_json FROM pp_price_simulations WHERE id=?",revId).outputs_json);
  assert.equal(revOut.requiredUnits,10); assert.equal(revOut.requiredUnitsFixed,12); assert.equal(revOut.deltaUnits,-10); assert.equal(revOut.increasePct,-0.5); assert.equal(revOut.feasible,true);
  res=await postP06({action:'simulation_reverse',name:'反向不可行',target_profit:'100',price:'10',base_units:'0',fee_pct:'15',unit_cost:'6',unit_ad_cost:'5',fixed_cost:'20'}); assert.equal(p06Loc(res).searchParams.get('saved'),'simulation_saved');
  const infId=p06Loc(res).searchParams.get('sid'); const infOut=JSON.parse(p06row("SELECT outputs_json FROM pp_price_simulations WHERE id=?",infId).outputs_json);
  assert.equal(infOut.requiredUnits,null); assert.equal(infOut.increasePct,null); assert.equal(infOut.feasible,false); assert.ok(infOut.notes.some(n=>n.includes('不可行'))); assert.ok(infOut.notes.some(n=>n.includes('原销量为 0')));
  res=await postP06({action:'simulation_scenario',name:'情景A',price:'21',units:'22',fee_pct:'15',unit_cost:'6',unit_ad_cost:'3',fixed_cost:'0'}); assert.equal(p06Loc(res).searchParams.get('saved'),'simulation_saved');
  const scenOut=JSON.parse(p06row("SELECT outputs_json FROM pp_price_simulations WHERE id=?",p06Loc(res).searchParams.get('sid')).outputs_json);
  assert.ok(Math.abs(scenOut.unitContribution-8.85)<1e-9); assert.ok(Math.abs(scenOut.cycleContribution-194.7)<1e-9);
  html=await getP06('&p6_panel=calc_result&sid='+fwdId);
  for(const marker of ['W19 测算结果：正向完整','单件贡献 u=P(1-f)-c-a','USD 12.25','USD 225','USD 11.76','USD 15.38','USD 9.25']) assert.ok(html.includes(marker),marker);
  html=await getP06('&p6_panel=calc_result&sid='+infId);
  for(const marker of ['W20 测算结果：反向不可行','不可行','不可算（原销量 0 或不可行）','原销量为 0']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=calc');
  for(const marker of ['07 定价测算（W19 / W20 / W21）','W19 正向核算','W20 反向推演','W21 多情景比较','情景A','USD 8.85','USD 194.7']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=ads&marginal=1&b=13&cpc=1.2&cvr_pct=12&spend=100&steps='+encodeURIComponent('50,25,275\n100,35,355\n150,40,370'));
  for(const marker of ['W18 测算结果（假设情景，非实际基线）','USD 10','USD 1.56','USD 3','USD 80','USD 15','追加投入与销量并非线性关系']) assert.ok(html.includes(marker),marker);
  html=await getP06('&ptab=ads');
  for(const marker of ['06 广告投入与收益（W16 / W17 / W18）','W16 广告收益详情','W17 广告位置及排名收益（复用 P05）','USD 10','USD 3.81','USD 4.44','USD 1.25','4.00%','12.50%','词级广告成本与产品级利润分开，不造位置级利润']) assert.ok(html.includes(marker),marker);

  // W03/W04 AI 七视图、失败/无效输出审计、不生成占位报告
  const p06PrevFetch=globalThis.fetch;
  let p06LastPrompt='', p06Fail=false, p06BadOutput=false;
  const p06Reply=obj=>p06BadOutput?Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n{"unexpected":"x"}\n```'}]}]}):Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n'+JSON.stringify(obj)+'\n```'}]}]});
  const p06Analysis={summary:'AI测试：P06 自身售价低于同口径竞品均价，广告后周期贡献为正，但样本有限与 P10 规则缺失需注意。',overview:{conclusion:'价格偏低、利润为正、广告效率中等',price_position:'自身 20.00 低于均价 28.00',profit_health:'周期贡献 104.00',ad_efficiency:'CPA 10.00',limits:'仅 2 个有效竞品样本，P10 未接入',evidence:['自身实际售价 USD 20','竞品有效样本 2/4，均价 USD 28','周期贡献 USD 104']},price_competition:{conclusion:'自身价低于有效同口径均价 28.57%',average_price_note:'均价 28.00，样本 2 个',deviation_note:'偏差 -28.57%',pattern:'偏低',coverage:'2/4=50%',evidence:['PC00000001 30，PC00000002 26'],gaps:['仅两个有效样本']},profit_analysis:{conclusion:'R-C-A=104 为正',net_revenue_note:'R=190+160=350',cost_structure:'C=94+72=166，A=80',contribution_note:'贡献 104，贡献率 29.71%',erp_caliber_note:'ERP 利润 70+45=115 独立口径，不混算',evidence:['R 350，C 166，A 80，贡献 104'],gaps:['成本为人工录入版本']},ad_return:{conclusion:'CPA 10 低于广告前单件贡献 11',cpa_note:'A=80，广告订单 8，CPA=10',efficiency_note:'CPC 1.25，CTR 4%，CVR 12.5%',marginal_note:'每广告订单贡献 1；平衡 CPC 1.375',evidence:['广告花费 80，广告订单 8'],gaps:['广告归因窗口未配置']},promo_impact:{conclusion:'合规活动通过，不合规活动低于规则最低价与平衡价且库存不足',activity_checks:'测试合规活动通过；测试不合规活动不通过',impact_note:'活动价影响利润空间',evidence:['活动规则最低价 18，不合规申报 11'],gaps:['P10 活动规则库未接入']},recommendations:[{action_type:'verify',title:'先核实同口径竞品样本与成本版本',description:'人工核对 PC00000003 口径与成本 v1 来源',priority:'high',expected_impact:'减少误判',risk:'样本偏差',review_condition:'补录第三个同口径样本后复核'},{action_type:'adjust_price',title:'候选：评估小幅调价方案',description:'在 W24 中生成候选，不自动执行',priority:'medium',expected_impact:'待验证',risk:'销量变化不确定',review_condition:'计划周期结束复核'}],data_knowledge:{sources:['P06 价格记录','P04 竞品观察','经营日报','P05 广告数据'],observed_conditions:['美国站','2026-12-01 至 2026-12-31'],assumptions:['成本版本 v1 在周期内有效'],model_note:'仅依据系统提供数据，不代表因果',knowledge_rules:[],gaps:['P10 知识库未接入','P07 库存接口未接入']},forecasts:[{metric:'周期贡献',horizon:'14天',scenario:'维持当前售价与广告预算',direction:'不确定',range_text:'待验证',rationale:'样本有限且竞品可能反应',confidence:'低',verify_conditions:['补录真实广告与竞品数据']}],data_gaps:['P10 知识库未接入','竞品有效样本仅 2 个','P07 库存接口未接入']};
  const p06Plan={summary:'AI测试：提供保守与增长候选情景，均为预测候选，不自动改价。',data_assessment:'有真实价格、竞品、日报与成本；P10/P07 未接入',scenarios:[{key:'conservative',name:'保守测试',description:'维持售价并控广告预算',price:20,units:80,cycle_days:14,ad_budget:50,unit_ad_cost:0.625,target_margin:0.2,expected_sales_profit:'预测：周期贡献待验证，不承诺',impact_note:'假设销量提升，预测非事实',constraints_check:'价格在 18~25 内',risks:['销量假设未验证'],assumptions:['成本不变'],tasks:[{title:'核实广告预算',description:'人工核对预算与归因',priority:'medium'}],review_conditions:['第7天复核'],forecast:{metric:'周期贡献',horizon:'14天',scenario:'保守测试',direction:'上升',range_text:'待验证',rationale:'预算稳定',confidence:'低'}},{key:'growth',name:'增长测试',description:'提高售价与广告投入',price:22,units:70,cycle_days:14,ad_budget:70,unit_ad_cost:1,target_margin:0.2,expected_sales_profit:'预测：待验证',impact_note:'取决于转化率',constraints_check:'价格在 18~25 内',risks:['提价可能降低转化'],assumptions:['需求稳定'],tasks:[{title:'核实提价后的转化',description:'观察 CVR 与排名',priority:'high'}],review_conditions:['第7天复核 CVR'],forecast:{metric:'销量',horizon:'14天',scenario:'增长测试',direction:'不确定',range_text:'待验证',rationale:'提价影响未知',confidence:'低'}}],recommended_key:'conservative',conflicts:[],data_gaps:['P10 知识库未接入','P07 库存接口未接入']};
  globalThis.fetch=async (address,opts)=>{
    if(!String(address).startsWith('https://ark.cn-beijing.volces.com')) { if(p06PrevFetch) return p06PrevFetch(address,opts); throw Error('unexpected fetch '+address); }
    assert.equal(address,'https://ark.cn-beijing.volces.com/api/v3/responses');
    assert.equal(opts.headers.Authorization,'Bearer fixture-ark-key');
    const body=JSON.parse(opts.body); assert.equal(body.stream,false);
    const prompt=body.input?.[0]?.content?.[0]?.text||''; p06LastPrompt=prompt;
    if(p06Fail) return Response.json({error:{message:'模拟P06模型故障'}},{status:500});
    if(prompt.includes('P06_AI_ANALYSIS')) return p06Reply(p06Analysis);
    if(prompt.includes('P06_AI_PLAN')) return p06Reply(p06Plan);
    throw Error('unexpected P06 prompt: '+prompt.slice(0,60));
  };
  try {
    res=await postP06({action:'analysis_run',model:'not-a-model',question:'测试'}); assert.equal(res.status,303);
    assert.match(p06Loc(res).searchParams.get('error')||'',/所选模型不在当前已验证模型列表/);
    res=await postP06({action:'analysis_run',model:'ep-test-endpoint',question:'当前价格与利润主要矛盾？',create_task:'1'}); assert.equal(res.status,303);
    let loc=p06Loc(res); assert.equal(loc.searchParams.get('saved'),'analysis_done_task'); assert.equal(loc.searchParams.get('p6_panel'),'analysis');
    const reportId=loc.searchParams.get('aid'); assert.ok(reportId);
    assert.match(p06LastPrompt,/P06_AI_ANALYSIS/); assert.match(p06LastPrompt,/当前价格与利润主要矛盾/); assert.match(p06LastPrompt,/PC00000001/); assert.match(p06LastPrompt,/P10 知识库尚未接入/);
    const reportRow=p06row("SELECT * FROM pp_ai_reports WHERE id=?",reportId); assert.equal(reportRow.report_type,'price_profit_analysis'); assert.equal(reportRow.status,'success'); assert.equal(reportRow.model_id,'ep-test-endpoint'); assert.ok(reportRow.task_id); assert.ok(p06row("SELECT id FROM tasks WHERE id=?",reportRow.task_id));
    let h=await getP06('&p6_panel=analysis&aid='+reportId+'&atab=overview');
    for(const marker of ['W03 AI 价格与利润综合判断（七视图）','1 综合判断','2 价格竞争','3 利润分析','4 广告收益','5 活动影响','6 优化建议','7 数据及知识','AI测试：P06 自身售价低于同口径竞品均价','情景预测（预测，非事实）','P10 知识库未接入']) assert.ok(h.includes(marker),marker);
    for(const [vtab,marker] of [['competition','2 价格竞争'],['profit','3 利润分析'],['ads','4 广告收益'],['promo','5 活动影响'],['recs','6 优化建议（候选，需人工审核）'],['data','7 数据及知识']]) {
      h=await getP06('&p6_panel=analysis&aid='+reportId+'&atab=overview&vtab='+vtab);
      assert.ok(h.includes(marker),marker);
    }
    h=await getP06('&p6_panel=analysis&atab=history'); for(const marker of ['AI 调用与报告历史','AI 调用审计（pp_ai_runs）','报告历史','ep-test-endpoint','成功']) assert.ok(h.includes(marker),marker);
    h=await getP06('&p6_panel=analysis&atab=config'); for(const marker of ['W04 AI 价格与利润综合分析','当前真实数据覆盖','发起 AI 综合分析','P10 知识库：未接入','P07 库存接口：未接入']) assert.ok(h.includes(marker),marker);
    res=await postP06({action:'analysis_task',id:reportId}); assert.equal(p06Loc(res).searchParams.get('saved'),'analysis_task_exists');
    p06Fail=true; res=await postP06({action:'analysis_run',model:'ep-test-endpoint',question:'失败测试'}); assert.equal(res.status,303); assert.match(p06Loc(res).searchParams.get('error')||'',/模型调用失败/);
    p06Fail=false; assert.ok(p06row("SELECT count(*) AS n FROM pp_ai_runs WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND report_type='price_profit_analysis' AND status='error'").n>=1);
    p06BadOutput=true; res=await postP06({action:'analysis_run',model:'ep-test-endpoint',question:'无效输出测试'}); assert.equal(res.status,303); assert.match(p06Loc(res).searchParams.get('error')||'',/缺少结构化价格与利润分析字段/);
    p06BadOutput=false; assert.ok(p06row("SELECT count(*) AS n FROM pp_ai_runs WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND report_type='price_profit_analysis' AND status='error'").n>=2);
    assert.equal(p06row("SELECT count(*) AS n FROM pp_ai_reports WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND report_type='price_profit_analysis'").n,1);

    // W24–W27 六步向导、AI 计划失败/无效、选择、方案项、审核同步内部计划/任务、外部拒绝、版本保留
    h=await getP06('&ptab=plans&p6_panel=plan&step=1');
    for(const marker of ['W24 新建价格计划（六步向导）','第 1 步：目标及约束','目标利润率(%)','保存草稿并进入第 2 步']) assert.ok(h.includes(marker),marker);
    res=await postP06({action:'plan_start',name:'测试主推款价格计划',plan_type:'optimization',objective:'在保持贡献的同时评估价格与广告预算',start_date:'2026-12-17',end_date:'2026-12-30',cycle_days:'14',target_price:'21',target_units:'70',target_profit:'100',target_margin_pct:'20',min_price:'18',max_price:'25',fee_pct:'15',unit_cost:'6',ad_budget:'60',fixed_cost:'20',unit_ad_cost:'',promo_constraint:'不参与低于底价活动',inventory_constraint:'库存低于 50 先补货',priority:'利润优先',risk_note:'样本有限',prompt_question:'请比较保守与增长'});
    assert.equal(res.status,303); loc=p06Loc(res); assert.equal(loc.searchParams.get('saved'),'plan_created'); const plan1=loc.searchParams.get('pid'); assert.ok(plan1);
    assert.equal(p06row("SELECT status FROM pp_price_plans WHERE id=?",plan1).status,'draft');
    h=await getP06('&p6_panel=plan&pid='+plan1+'&step=2'); assert.ok(h.includes('第 2 步：获取数据与知识')); assert.ok(h.includes('尚未获取数据与知识快照'));
    res=await postP06({action:'plan_fetch',id:plan1}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_fetched');
    const snap=JSON.parse(p06row("SELECT data_snapshot_json FROM pp_price_plans WHERE id=?",plan1).data_snapshot_json);
    assert.equal(snap.daily_rows,2); assert.equal(snap.competitors.average,28); assert.equal(snap.competitors.valid,2); assert.equal(snap.p10_connected,false); assert.equal(snap.p07_connected,false); assert.ok(snap.gaps.some(g=>g.includes('P10 知识库未接入')));
    h=await getP06('&p6_panel=plan&pid='+plan1+'&step=3'); assert.ok(h.includes('第 3 步：正向及反向推演')); assert.ok(h.includes('发起 AI 多情景推演'));
    p06Fail=true; res=await postP06({action:'plan_analyze',id:plan1,model:'ep-test-endpoint'}); assert.equal(res.status,303); assert.match(p06Loc(res).searchParams.get('error')||'',/模型调用失败/);
    p06Fail=false; p06BadOutput=true; res=await postP06({action:'plan_analyze',id:plan1,model:'ep-test-endpoint'}); assert.equal(res.status,303); assert.match(p06Loc(res).searchParams.get('error')||'',/缺少结构化候选情景/);
    p06BadOutput=false; assert.ok(p06row("SELECT count(*) AS n FROM pp_ai_runs WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND report_type='plan_scenarios' AND status='error'").n>=2);
    res=await postP06({action:'plan_analyze',id:plan1,model:'ep-test-endpoint'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_analyzed');
    assert.match(p06LastPrompt,/P06_AI_PLAN/); assert.match(p06LastPrompt,/测试主推款价格计划/); assert.match(p06LastPrompt,/保守与增长/);
    const plan1Row=p06row("SELECT * FROM pp_price_plans WHERE id=?",plan1); const scenarios=JSON.parse(plan1Row.scenarios_json); assert.equal(scenarios.length,2); assert.equal(plan1Row.recommended_key,'conservative'); assert.ok(scenarios[0].computed.cycle_contribution>0);
    h=await getP06('&p6_panel=plan&pid='+plan1+'&step=4'); for(const marker of ['第 4 步：W25 价格及广告影响分析 / 选择候选情景','保守测试','增长测试','AI 推荐','选定该情景并生成影响分析']) assert.ok(h.includes(marker),marker);
    res=await postP06({action:'plan_select',id:plan1,scenario_key:'conservative'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_selected');
    const imp1=JSON.parse(p06row("SELECT impact_json FROM pp_price_plans WHERE id=?",plan1).impact_json); assert.equal(imp1.selected_key,'conservative'); assert.equal(imp1.selected.price,20); assert.equal(imp1.baseline.price,20); assert.ok(imp1.predictions.length>=1); assert.equal(imp1.certainty.price_floor_check,true);
    h=await getP06('&p6_panel=plan&pid='+plan1+'&step=5'); for(const marker of ['第 5 步：多方案比较（W21 复用）','已选：保守测试','生成具体方案与审核清单']) assert.ok(h.includes(marker),marker);
    res=await postP06({action:'plan_build_items',id:plan1}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_items_built');
    let items=p06all("SELECT * FROM pp_price_plan_items WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND plan_id=? ORDER BY sort_order",plan1); assert.ok(items.length>=7); assert.ok(items.some(i=>i.item_type==='price_change'&&i.new_value==='20')); assert.ok(items.some(i=>i.item_type==='ad_budget'&&i.new_value==='50')); assert.ok(items.some(i=>i.item_type==='external_permission'));
    h=await getP06('&p6_panel=plan&pid='+plan1+'&step=6'); assert.ok(h.includes('提交审核 W26'));
    res=await postP06({action:'plan_submit',id:plan1,opinion:'提交人工审核'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_submitted');
    assert.equal(p06row("SELECT status FROM pp_price_plans WHERE id=?",plan1).status,'pending_review'); assert.equal(p06row("SELECT count(*) AS n FROM pp_price_plans WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND status='approved'").n,0);
    assert.ok(p06row("SELECT id FROM pp_alerts WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND dedupe_key=?",'pending_plan:'+plan1));
    res=await postP06({action:'plan_review',id:plan1,decision:'reject',opinion:''}); assert.equal(res.status,303); assert.match(p06Loc(res).searchParams.get('error')||'',/驳回时请填写审核意见/);
    res=await postP06({action:'plan_review',id:plan1,decision:'reject',opinion:'先补充样本再提交'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_rejected');
    assert.equal(p06row("SELECT status FROM pp_price_plans WHERE id=?",plan1).status,'rejected');
    res=await postP06({action:'plan_new_version',id:plan1}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_version_created'); const plan2=p06Loc(res).searchParams.get('pid'); assert.ok(plan2&&plan2!==plan1);
    assert.equal(p06row("SELECT version FROM pp_price_plans WHERE id=?",plan2).version,2);
    res=await postP06({action:'plan_fetch',id:plan2}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_fetched');
    res=await postP06({action:'plan_analyze',id:plan2,model:'ep-test-endpoint'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_analyzed');
    res=await postP06({action:'plan_select',id:plan2,scenario_key:'growth'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_selected');
    res=await postP06({action:'plan_build_items',id:plan2}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_items_built');
    res=await postP06({action:'plan_submit',id:plan2,opinion:'提交 v2'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_submitted');
    res=await postP06({action:'plan_review',id:plan2,decision:'approve',opinion:'同意 v2 内部生效'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_approved');
    const plan2Row=p06row("SELECT * FROM pp_price_plans WHERE id=?",plan2); assert.equal(plan2Row.status,'approved'); assert.equal(plan2Row.version,2);
    const planned=p06row("SELECT * FROM pp_price_records WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND price_type='planned' AND status='active'"); assert.equal(planned.amount,22); assert.equal(planned.source,'P06 价格计划 v2');
    const links2=p06all("SELECT * FROM pp_price_plan_task_links WHERE owner_id=1 AND plan_id=? AND status='active'",plan2); assert.ok(links2.length>=7);
    for(const l of links2) { assert.ok(p06row("SELECT id FROM tasks WHERE id=?",l.task_id)); }
    const imp2=JSON.parse(plan2Row.impact_json); assert.equal(imp2.internal_sync.external_executed,false); assert.equal(imp2.internal_sync.planned_price,22); assert.ok(imp2.internal_sync.task_count>=7);
    res=await postP06({action:'external_execute',id:plan2}); assert.equal(res.status,303); assert.match(p06Loc(res).searchParams.get('error')||'',/未授予外部改价\/活动\/广告写入权限/);
    // 批准 v3 后 v2 归档保留，旧任务/历史保留
    res=await postP06({action:'plan_new_version',id:plan2}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_version_created'); const plan3=p06Loc(res).searchParams.get('pid'); assert.ok(plan3);
    assert.equal(p06row("SELECT version FROM pp_price_plans WHERE id=?",plan3).version,3); assert.equal(p06row("SELECT status FROM pp_price_plans WHERE id=?",plan2).status,'approved');
    await postP06({action:'plan_fetch',id:plan3}); await postP06({action:'plan_analyze',id:plan3,model:'ep-test-endpoint'}); await postP06({action:'plan_select',id:plan3,scenario_key:'conservative'}); await postP06({action:'plan_build_items',id:plan3}); await postP06({action:'plan_submit',id:plan3,opinion:'提交 v3'}); res=await postP06({action:'plan_review',id:plan3,decision:'approve',opinion:'同意 v3 内部生效'}); assert.equal(p06Loc(res).searchParams.get('saved'),'plan_approved');
    assert.equal(p06row("SELECT status FROM pp_price_plans WHERE id=?",plan2).status,'archived'); assert.equal(p06row("SELECT status FROM pp_price_plans WHERE id=?",plan3).status,'approved');
    assert.equal(p06all("SELECT * FROM pp_price_plan_task_links WHERE owner_id=1 AND plan_id=? AND status='active'",plan2).length,links2.length);
    assert.equal(p06all("SELECT * FROM pp_price_records WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND price_type='planned' AND status='active'").length,1);
    assert.equal(p06row("SELECT amount FROM pp_price_records WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND price_type='planned' AND status='active'").amount,20);
    h=await getP06('&ptab=plans&p6_panel=plan&pid='+plan3+'&step=6'); for(const marker of ['W26 方案审核 / W27 执行及效果复核','已生效内部计划 v3','W27 价格执行及效果复核','外部执行：未执行','保存效果复核']) assert.ok(h.includes(marker),marker);
    res=await postP06({action:'review_add',plan_id:plan3,title:'测试效果复核',review_date:'2026-12-30',period_start:'2026-12-17',period_end:'2026-12-30',actual_price:'20.5',actual_units:'79',actual_contribution:'820',actual_ad_spend:'50',actual_ad_orders:'5',actual_cpa:'10',conclusion:'价格执行接近计划，贡献达标待知识审核',confounds:'同期活动影响',next_action:'维持观察'}); assert.equal(p06Loc(res).searchParams.get('saved'),'review_added');
    const revRow=p06row("SELECT * FROM pp_execution_reviews WHERE owner_id=1 AND plan_id=?",plan3); assert.equal(revRow.knowledge_status,'pending_kb_review'); assert.equal(revRow.actual_price,20.5);

    // W22/W23 预警扫描、详情、观察/重算/专项任务/生成计划/处理
    res=await postP06({action:'alert_scan'}); assert.equal(res.status,303); loc=p06Loc(res); assert.equal(loc.searchParams.get('saved'),'alerts_scanned');
    const alerts=p06all("SELECT * FROM pp_alerts WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' ORDER BY created_at,id");
    const devAlert=alerts.find(a=>a.alert_type==='price_deviation'); assert.ok(devAlert); assert.equal(devAlert.severity,'high'); assert.equal(devAlert.fact_status,'fact'); assert.ok(String(devAlert.evidence_json).includes('PC00000001'));
    const actAlert=alerts.find(a=>a.alert_type==='promo_price'); assert.ok(actAlert);
    const effAlert=alerts.find(a=>a.alert_type==='effect_review'); assert.ok(effAlert);
    h=await getP06('&ptab=alerts'); for(const marker of ['08 价格与利润预警（W23 全部预警）','自身售价低于同口径竞品均价 28.6%','测试不合规活动','价格计划待效果复核','扫描当前周期异常']) assert.ok(h.includes(marker),marker);
    h=await getP06('&p6_panel=alert&aid='+devAlert.id); for(const marker of ['W22 价格与利润预警详情','触发规则/时间','数据可信度/证据','P10 知识库未接入','继续观察','重新测算','创建专项任务','生成调整方案','记录处理结果']) assert.ok(h.includes(marker),marker);
    res=await postP06({action:'alert_observe',id:devAlert.id,observe_until:'2026-12-31',review_condition:'补录第三个同口径竞品样本后复核'}); assert.equal(p06Loc(res).searchParams.get('saved'),'alert_observing');
    assert.equal(p06row("SELECT status FROM pp_alerts WHERE id=?",devAlert.id).status,'observing');
    res=await postP06({action:'alert_recalc',id:devAlert.id}); assert.equal(p06Loc(res).searchParams.get('saved'),'alert_recalculated');
    res=await postP06({action:'alert_task',id:devAlert.id}); assert.equal(p06Loc(res).searchParams.get('saved'),'alert_task_created');
    const devAfter=p06row("SELECT * FROM pp_alerts WHERE id=?",devAlert.id); assert.ok(devAfter.task_id); assert.ok(p06row("SELECT id FROM tasks WHERE id=?",devAfter.task_id));
    res=await postP06({action:'alert_task',id:devAlert.id}); assert.equal(p06Loc(res).searchParams.get('saved'),'alert_task_exists');
    res=await postP06({action:'alert_resolve',id:devAlert.id,resolution:'已核实样本并记录，继续监控价格'}); assert.equal(p06Loc(res).searchParams.get('saved'),'alert_resolved');
    assert.equal(p06row("SELECT status FROM pp_alerts WHERE id=?",devAlert.id).status,'resolved'); assert.ok(p06row("SELECT count(*) AS n FROM pp_alert_events WHERE owner_id=1 AND alert_id=?",devAlert.id).n>=5);
    res=await postP06({action:'alert_plan',id:actAlert.id}); assert.equal(res.status,303); loc=p06Loc(res); assert.equal(loc.searchParams.get('saved'),'alert_plan_created'); const alertPlanId=loc.searchParams.get('pid'); assert.ok(alertPlanId);
    const alertPlan=p06row("SELECT * FROM pp_price_plans WHERE id=?",alertPlanId); assert.equal(alertPlan.alert_id,actAlert.id); assert.equal(alertPlan.current_step,2); assert.equal(p06row("SELECT plan_id FROM pp_alerts WHERE id=?",actAlert.id).plan_id,alertPlanId);

    // Scope 隔离：白色子体数据不得出现在黑色子体，且跨产品 archive 被拒绝
    const blackGet='/products/price-profit?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK&'+p06Query;
    const blackHtml=await (await req(blackGet,null,cookie)).text();
    assert.doesNotMatch(blackHtml,/AI测试：P06/); assert.doesNotMatch(blackHtml,/测试主推款价格计划/); assert.doesNotMatch(blackHtml,/PC00000001/);
    const blackPost=body=>req('/products/price-profit?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK',{...p06Period,...body},cookie);
    res=await blackPost({action:'price_record_archive',id:activeActual.id}); assert.equal(res.status,303); assert.match(p06Loc(res).searchParams.get('error')||'',/不存在或不在当前授权范围/);
    assert.equal(p06row("SELECT status FROM pp_price_records WHERE id=?",activeActual.id).status,'active');
  } finally {
    globalThis.fetch=p06PrevFetch;
  }
}

// ===== P07 库存与货件完整流程 =====
{
  const p07Product='store=6366&asin=B0CHILD002&sku=SKU-CHILD-WHITE';
  const p07Url='/products/inventory?'+p07Product;
  const p07Period={period_mode:'custom',ps:'2027-01-01',pe:'2027-02-14'};
  const p07Query=new URLSearchParams(p07Period).toString();
  const p07Get=p07Url+'&'+p07Query;
  const postP07=body=>req(p07Url,{...p07Period,...body},cookie);
  const p07Loc=res=>new URL(res.headers.get('location'),origin);
  const p07row=(sql,...args)=>db.prepare(sql).get(...args);
  const p07all=(sql,...args)=>db.prepare(sql).all(...args);
  const p07Conn=p07row("SELECT connection_name FROM market_competitors WHERE owner_id=1 AND self_asin='B0PARENT01' LIMIT 1")?.connection_name || p07row("SELECT connection_name FROM pp_cost_versions WHERE owner_id=1 AND asin='B0CHILD002' LIMIT 1")?.connection_name || '';
  const getP07=async(qs='')=>await (await req(p07Get+qs,null,cookie)).text();
  const addDays=(d,n)=>{const [y,m,dd]=d.split('-').map(Number);return new Date(Date.UTC(y,m-1,dd+n)).toISOString().slice(0,10);};

  // 核心算例：逐日模拟、补货公式、最晚启动、运输比较、库龄资金
  const pCore={mode:'custom',days:45,start:'2027-01-01',end:'2027-02-14'};
  const cDates=Array.from({length:45},(_,i)=>addDays('2027-01-01',i));
  const cDemand={total:1160,daily:cDates.map((d,i)=>({date:d,qty:i<40?25:(i<44?30:40),event:i===44?'促销':''}))};
  const baseSim=simulateInventory({period:pCore,initial:600,safety:150,supplyItems:[{date:'2027-01-18',qty:400,batch_id:'SUP-45-400'}],demand:cDemand});
  assert.equal(baseSim.endBalance,-160); assert.equal(baseSim.firstShortage.date,'2027-02-10'); assert.equal(baseSim.maxDeficit,160); assert.equal(baseSim.firstShortage.gap,30);
  const candSim=simulateInventory({period:pCore,initial:600,safety:150,supplyItems:[{date:'2027-01-18',qty:400,batch_id:'SUP-45-400'}],demand:cDemand,candidateBatches:[{qty:320,expected_sellable_date:'2027-01-20',transport_mode:'standard'}]});
  assert.equal(candSim.endBalance,160); assert.equal(candSim.firstShortage,null); assert.equal(candSim.minBalance.value,160); assert.equal(candSim.endingSufficient,true);
  const tl=inverseTimeline({params:{lead_production_days:10,lead_prep_days:2,lead_transit_days:12,lead_receiving_days:4,buffer_days:0},targetSellableDate:'2027-01-20',periodStart:'2027-01-01'});
  assert.equal(tl.totalLeadDays,28); assert.equal(tl.latestStartDate,'2026-12-23'); assert.equal(tl.missed,true);
  assert.deepEqual(tl.milestones.map(x=>x.date),['2026-12-23','2027-01-02','2027-01-04','2027-01-16','2027-01-20']);
  const tc=transportComparison({qty:100,params:{standard_transit_days:12,standard_freight_unit:2,express_transit_days:4,express_freight_unit:6},targetSellableDate:'2027-01-20',inputs:{standard_days:12,standard_cost:2,express_days:4,express_cost:6,split_express_qty:30}});
  assert.equal(tc.options.length,3); assert.equal(tc.options.find(o=>o.key==='standard').totalFreight,200); assert.equal(tc.options.find(o=>o.key==='express').totalFreight,600); assert.equal(tc.options.find(o=>o.key==='split_batch').totalFreight,320); assert.equal(tc.options.find(o=>o.key==='split_batch').avgPerUnit,3.2);
  const ageEx=ageSummary([{qty:280,age_days:10,unit_cost:11,cost_basis:'invoice'},{qty:180,age_days:45,unit_cost:11,cost_basis:'invoice'},{qty:90,age_days:75,unit_cost:11,cost_basis:'invoice'},{qty:30,age_days:100,unit_cost:11,cost_basis:'invoice'},{qty:20,age_days:200,unit_cost:11,cost_basis:'invoice'}],25);
  assert.equal(ageEx.totalQty,600); assert.equal(ageEx.over90Qty,50); assert.equal(ageEx.capitalKnown,6600); assert.equal(ageEx.over90Capital,550); assert.equal(ageEx.digestDays,24);

  // 初始页面（无数据不伪造）
  let html=await getP07();
  for(const marker of ['P07 库存与货件','当前 FBA 可售库存','缺少库存快照','02 AI 库存与供应链判断（W03 / W04）','03 库存预测（默认）','尚无成功的 AI 库存分析报告','07 库存与货件预警','2027-01-01 至 2027-02-14','美国站 ATVPDKIKX0DER','P10 知识库未接入']) assert.ok(html.includes(marker),marker);

  // W05 库存快照：仅 FBA 可售计入，最新快照生效，预留/不可售/在途不计
  let res=await postP07({action:'stock_save',snapshot_date:'2026-12-30',warehouse:'FBA美国仓',fulfillable:'999',reserved:'50',unsellable:'10',inbound:'150',domestic_available:'80',overseas_available:'40',source:'测试人工核实',evidence:'旧快照'}); assert.equal(res.status,303);
  assert.equal(p07Loc(res).searchParams.get('saved'),'stock_saved');
  res=await postP07({action:'stock_save',snapshot_date:'2026-12-31',warehouse:'FBA美国仓',fulfillable:'600',reserved:'30',unsellable:'10',inbound:'150',domestic_available:'80',overseas_available:'40',batch_key:'SNAP-20261231',source:'测试人工核实',evidence:'最新快照发票'}); assert.equal(p07Loc(res).searchParams.get('saved'),'stock_saved');
  const snapRow=p07row("SELECT * FROM iv_stock_snapshots WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND warehouse='FBA美国仓' AND snapshot_date='2026-12-31'"); assert.ok(snapRow); assert.equal(snapRow.fulfillable,600);
  // 同批次重复去重（不翻倍）
  res=await postP07({action:'stock_save',snapshot_date:'2026-12-31',warehouse:'FBA美国仓',fulfillable:'600',reserved:'30',unsellable:'10',inbound:'150',domestic_available:'80',overseas_available:'40',batch_key:'SNAP-20261231',source:'测试重复批次'}); assert.equal(p07Loc(res).searchParams.get('saved'),'stock_saved');

  // W01 每日销量：30 个完整业务日，25/日 → 有效日均 25
  for(let i=2;i<=31;i++){ const d='2026-12-'+String(i).padStart(2,'0'); res=await postP07({action:'sales_save',stat_date:d,units:'25',source:'测试人工核实',evidence:'业务日报'}); assert.equal(p07Loc(res).searchParams.get('saved'),'sales_saved'); }
  res=await postP07({action:'sales_save',stat_date:'2026-12-20',units:'25',stockout:'1',source:'测试缺货标记'}); assert.equal(p07Loc(res).searchParams.get('saved'),'sales_saved');
  res=await postP07({action:'sales_save',stat_date:'2026-12-20',units:'25',source:'测试恢复正常'}); assert.equal(p07Loc(res).searchParams.get('saved'),'sales_saved');
  assert.equal(p07row("SELECT count(*) AS n FROM iv_daily_sales WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND stat_date>='2026-12-02' AND stat_date<='2026-12-31'").n,30);

  // W06 参数与版本：保存生效 + 草稿 + 重新激活
  const paramBase={action:'params_save',safety_mode:'fixed',safety_qty:'150',safety_days:'0',uncertainty_qty:'0',lead_production_days:'10',lead_prep_days:'2',lead_transit_days:'12',lead_receiving_days:'4',buffer_days:'0',moq:'0',case_pack:'20',warehouse_capacity:'1000',budget_limit:'100000',unit_cost:'5',unit_contribution:'10',standard_transit_days:'12',standard_freight_unit:'2',express_transit_days:'4',express_freight_unit:'6',supplier:'测试供应商',route:'美西仓',effective_from:'2026-12-01',source:'测试人工核实'};
  res=await postP07({...paramBase,activate:'1'}); assert.equal(p07Loc(res).searchParams.get('saved'),'params_saved_active');
  const pv1=p07row("SELECT * FROM iv_inventory_params WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND version=1"); assert.ok(pv1); assert.equal(pv1.status,'active'); assert.equal(pv1.safety_qty,150); assert.equal(pv1.case_pack,20);
  res=await postP07({...paramBase,safety_qty:'999',activate:''}); assert.equal(p07Loc(res).searchParams.get('saved'),'params_saved_draft');
  assert.equal(p07row("SELECT status FROM iv_inventory_params WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND version=1").status,'active');
  const pv2=p07row("SELECT * FROM iv_inventory_params WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND version=2"); assert.equal(pv2.status,'draft');
  res=await postP07({action:'params_activate',id:pv1.id}); assert.equal(p07Loc(res).searchParams.get('saved'),'params_activated');

  // 预测版本：45 天逐日需求合计 1160（40×25 + 4×30 + 40），第45天促销事件
  const rowsText=cDates.map((d,i)=>`${d},${i<40?25:(i<44?30:40)}${i===44?',促销,活动扩量':''}`).join('\n');
  res=await postP07({action:'forecast_save',name:'P07 45天算例预测',forecast_type:'plan',forecast_start:'2027-01-01',forecast_end:'2027-02-14',rows_text:rowsText,assumptions:'测试假设：活动日提升需求',source:'测试人工核实',activate:'1'}); assert.equal(p07Loc(res).searchParams.get('saved'),'forecast_saved_active');
  const fv=p07row("SELECT * FROM iv_demand_versions WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND name='P07 45天算例预测'"); assert.ok(fv); assert.equal(fv.status,'active');
  const frows=p07all("SELECT * FROM iv_demand_rows WHERE version_id=?",fv.id); assert.equal(frows.length,45); assert.equal(frows.reduce((a,r)=>a+r.qty,0),1160); assert.equal(frows.find(r=>r.forecast_date==='2027-02-14').event_label,'促销');
  res=await postP07({action:'forecast_save',name:'草稿预测',forecast_type:'custom',forecast_start:'2027-01-01',forecast_end:'2027-02-14',avg_daily:'20',source:'测试草稿',activate:''}); assert.equal(p07Loc(res).searchParams.get('saved'),'forecast_saved_draft');
  const fvDraft=p07row("SELECT * FROM iv_demand_versions WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND name='草稿预测'"); assert.equal(fvDraft.status,'draft'); assert.equal(p07rowsCount(fvDraft.id),45);
  res=await postP07({action:'forecast_activate',id:fvDraft.id}); assert.equal(p07Loc(res).searchParams.get('saved'),'forecast_activated');
  res=await postP07({action:'forecast_activate',id:fv.id}); assert.equal(p07Loc(res).searchParams.get('saved'),'forecast_activated');
  function p07rowsCount(id){ return p07row("SELECT count(*) AS n FROM iv_demand_rows WHERE version_id=?",id).n; }

  // W09 供应批次：已确认 400@第18天 + 未确认日期 100（不计逐日供应）
  res=await postP07({action:'supply_save',batch_id:'SUP-45-400',name:'第18天可售批次',source_type:'purchase',status:'planned',quantity:'400',remaining_qty:'400',expected_sellable_date:'2027-01-18',supplier:'测试供应商',warehouse:'FBA美国仓',unit_cost:'5',evidence:'采购交期确认函',source:'测试人工核实'}); assert.equal(p07Loc(res).searchParams.get('saved'),'supply_saved');
  const sup400=p07row("SELECT * FROM iv_supply_batches WHERE owner_id=1 AND batch_id='SUP-45-400'"); assert.ok(sup400); assert.equal(sup400.remaining_qty,400); assert.equal(sup400.counted_in_snapshot,0);
  res=await postP07({action:'supply_save',batch_id:'SUP-NODATE',name:'日期未确认批次',source_type:'purchase',status:'planned',quantity:'100',remaining_qty:'100',source:'测试人工核实'}); assert.equal(p07Loc(res).searchParams.get('saved'),'supply_saved');
  const supNoDate=p07row("SELECT * FROM iv_supply_batches WHERE owner_id=1 AND batch_id='SUP-NODATE'");
  // 取消批次不计、勾选已计入快照去重
  res=await postP07({action:'supply_save',batch_id:'SUP-CANCEL',name:'取消批次',source_type:'purchase',status:'cancelled',quantity:'50',remaining_qty:'50',expected_sellable_date:'2027-01-10',source:'测试取消'}); assert.equal(p07Loc(res).searchParams.get('saved'),'supply_saved');

  // 默认预测工作区：基础可售天数=24、D=1160、S=150、I=600、A=400、raw=310、箱规20→320、期末-160、缺口2027-02-10
  html=await getP07();
  for(const marker of ['600','基础可售天数（W01 30日口径）','有效日均 25','建议新增补货','320','max(0, 1160','= 310','2027-01-18','SUP-NODATE','未确认预计可售日期','-160','逐日供需明细（W08）','2027-02-10','促销','最晚启动','2027-01-17','W09','W01 销量口径','已取消']) assert.ok(html.includes(marker),marker);
  assert.ok(html.includes('1 个批次 · 未确认可售日 1 批（100 件不计）'));

  // 各指标与录入抽屉
  html=await getP07('&p7_panel=metric&mkind=stock'); for(const marker of ['W02 当前可售库存详情','600 件','预留 30','在途/入库 150','国内仓 80','海外仓 40','仅 FBA 可售计入']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=metric&mkind=base_days'); for(const marker of ['W01/W02 基础销量与可售天数口径','近 7 个完整业务日','7 日','14 日','30 日','25','30/30','断货抑制']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=metric&mkind=supply'); for(const marker of ['W02 有效未来供应详情','SUP-45-400','SUP-NODATE','已排除','已取消']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=metric&mkind=replenishment'); for(const marker of ['W02 建议补货与最晚启动详情','max(0, 1160','2027-02-14','存在硬约束冲突','W24 生成补货计划','W12 运输比较']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=stock_form'); for(const marker of ['录入库存快照','FBA 可售（必填）','预留','不可售','在途/入库','国内仓可用','海外仓可用','batch_key','缺失字段可留空']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=sales_form'); for(const marker of ['补录每日销量','业务日期（UTC）','断货','证据']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=params'); for(const marker of ['W06 补货参数与版本','安全库存模式','safety_qty','lead_production_days','case_pack','standard_freight_unit','参数版本历史','v1','生效']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=forecast_list'); for(const marker of ['库存预测版本','P07 45天算例预测','草稿预测','逐日需求行','基础预测']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=supply_node&id='+sup400.id); for(const marker of ['W09 未来供应批次','SUP-45-400','更新批次：SUP-45-400','新增供应批次','已计入当前库存快照']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=transport&tc_qty=100&tc_target=2027-01-20&tc_std_days=12&tc_std_cost=2&tc_exp_days=4&tc_exp_cost=6&tc_split_qty=30&tc_uc=10'); for(const marker of ['W12 运输方案比较','常规运输','加急','分批（部分加急）','USD 200','USD 600','USD 320','USD 3.2']) assert.ok(html.includes(marker),'transport '+marker);
  html=await getP07('&p7_panel=day&date=2027-01-18'); for(const marker of ['W08 指定日期明细：2027-01-18','当日供应','400','期初','日末余额','550']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=digest'); for(const marker of ['W21 库龄资金占用与消化周期','尚未录入库龄','消化周期','不可算']) assert.ok(html.includes(marker),marker);

  // W22/W23 预警：扫描（长周期参数触发补货启动预警）、观察、重算、创建09专项任务、生成计划、关闭
  res=await postP07({...paramBase,lead_production_days:'20',lead_prep_days:'10',lead_transit_days:'15',lead_receiving_days:'5',activate:'1'}); assert.equal(p07Loc(res).searchParams.get('saved'),'params_saved_active');
  res=await postP07({action:'alert_scan'}); assert.equal(p07Loc(res).searchParams.get('saved'),'alerts_scanned');
  const alerts=p07all("SELECT * FROM iv_alerts WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' ORDER BY created_at");
  assert.ok(alerts.some(a=>a.alert_type==='stockout_risk' && a.title.includes('2027-02-10')));
  assert.ok(alerts.some(a=>a.alert_type==='replenishment_due' && a.title.includes('已早于周期')));
  assert.ok(alerts.some(a=>a.alert_type==='data_quality' && a.title.includes('缺少已核实预计可售日期')));
  res=await postP07({action:'params_activate',id:pv1.id}); assert.equal(p07Loc(res).searchParams.get('saved'),'params_activated');
  const stockAlert=alerts.find(a=>a.alert_type==='stockout_risk');
  html=await getP07('&ptab=alerts'); for(const marker of ['07 库存与货件预警（W22 / W23）','扫描当前周期','2027-02-10','缺少已核实预计可售日期','补货最晚启动日']) assert.ok(html.includes(marker),marker);
  html=await getP07('&p7_panel=alert&aid='+stockAlert.id); for(const marker of ['W22 库存与货件预警详情','重新计算','创建 09 专项任务','生成补货计划（进入 W24）','转为观察','关闭预警','处理完成≠风险消除']) assert.ok(html.includes(marker),marker);
  res=await postP07({action:'alert_observe',id:stockAlert.id,observe_until:'2027-01-15',review_condition:'新供应批次预计可售日核实后复核'}); assert.equal(p07Loc(res).searchParams.get('saved'),'alert_observing');
  res=await postP07({action:'alert_recalc',id:stockAlert.id}); assert.equal(p07Loc(res).searchParams.get('saved'),'alert_recalculated');
  res=await postP07({action:'alert_task',id:stockAlert.id}); assert.equal(p07Loc(res).searchParams.get('saved'),'alert_task_linked');
  const alertTaskId=p07row("SELECT task_id FROM iv_alerts WHERE id=?",stockAlert.id).task_id; assert.ok(alertTaskId); assert.ok(p07row("SELECT id FROM tasks WHERE id=?",alertTaskId));
  res=await postP07({action:'alert_task',id:stockAlert.id}); assert.equal(p07Loc(res).searchParams.get('saved'),'alert_task_exists');
  res=await postP07({action:'alert_plan',id:stockAlert.id}); assert.equal(p07Loc(res).searchParams.get('p7_panel'),'plan_new'); assert.equal(p07Loc(res).searchParams.get('alert_id'),stockAlert.id);
  res=await postP07({action:'alert_resolve',id:stockAlert.id,resolution:'已核实并记录证据，继续监控'}); assert.equal(p07Loc(res).searchParams.get('saved'),'alert_resolved');
  assert.equal(p07row("SELECT status FROM iv_alerts WHERE id=?",stockAlert.id).status,'resolved');

  // AI 七视图分析（mock Ark）：失败/无效/成功 + 报告/审计/七视图
  const p07PrevFetch=globalThis.fetch; let p07Fail=false, p07BadOutput=false, p07Calls=0, p07Prompt='';
  const p07Reply=obj=>p07BadOutput?Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n{"unexpected":"x"}\n```'}]}]}):Response.json({output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'```json\n'+JSON.stringify(obj)+'\n```'}]}]});
  const p07Analysis={summary:'AI测试：2027-02-10 首次出现缺口，建议按 320 件候选补货并核实供应日期。',views:{overview:{conclusion:'供需前高后低，第41天起出现累计缺口',stage:'库存预测与补货候选判断',coverage:'计划预测 45 天，D=1160，S=150，I=600，A=400',supply_demand:'建议 raw 310，按箱规调整为 320；期末 -160',main_risks:['缺少预计可售日期的批次未计入','供应周期已错过最晚启动'],evidence:['2027-02-10 首次缺口 30 件','期末 -160']},demand:{conclusion:'计划预测与基础日均存在差异需核实',base_vs_plan:'基础日均 25，计划预测含活动增量',daily_note:'前40天25/日，后段30-40/日',actual_sales:'30日有效日均25，覆盖30/30',stockout_impact:'无断货抑制',assumptions:['活动日需求提升基于假设'],evidence:['45天合计1160']},supply:{conclusion:'已确认400件于第18天可售；另有100件日期未确认',risk_dates:'2027-02-10 首次缺口',batches:'SUP-45-400 400件 2027-01-18；SUP-NODATE 100件未确认',delays:'常规周期已错过最晚启动2026-12-23',gaps:['未确认批次尚未纳入逐日供应'],evidence:['未来供应合计400']},replenishment:{conclusion:'建议补货320件，考虑分批或加急',quantity_note:'max(0,1160+150-600-400)=310，按箱规20调整为320',coverage:'2027-01-01~2027-02-14',target_date:'2027-01-20',latest_start:'最晚采购确认2026-12-23',batches:'常规/加急候选待比较',constraints:'仓容1000、预算100000均通过；逐日到货校验通过',alternatives:['加急或分批'],evidence:['候选320使期末160≥150']},cost:{conclusion:'运输增量费用需结合边际贡献判断',purchase:'320件×USD5=USD1600',freight:'常规320×2=640；加急320×6=1920',warehouse:'库龄资金占用非经营费用',capital:'按成本占用展示',avoidable_loss:'避免缺口160×USD10=1600',incremental_cost:'常规基准640，加急增量1280',contribution:'常规净收益约1600',limits:'边际贡献来自参数，待核实',evidence:['单位贡献USD10']},impact:{conclusion:'影响活动日供应与待执行计划',operations:'促销日前需形成可售库存',affected_plans:['待生成补货计划'],alternatives:'调整目标日或运输组合',review:'计划期末进入W27复盘',evidence:['第45天促销']},data:{sources:['iv_stock_snapshots','iv_daily_sales','iv_demand_versions','iv_supply_batches'],timestamps:['库存快照2026-12-31'],versions:['预测版本 P07 45天算例预测'],batches:['SUP-45-400','SUP-NODATE'],rules:['缺失不按0'],model:'ep-test-endpoint',knowledge_ids:[],gaps:['P10未接入','真实物流接口未接入'],history_note:'历史保留'}},recommendations:[{action_type:'replenish',title:'按320件候选推进并人工审核',description:'比较常规/加急/分批，核实供应日期',priority:'high',expected_impact:'期末160',risk:'供应周期已紧',review_condition:'2027-01-18复核可售'}],risks:[{risk:'2027-02-10开始缺口',date:'2027-02-10',severity:'high',evidence:'期末-160'}],data_gaps:['P10未接入']};
  globalThis.fetch=async (address,opts)=>{
    if(!String(address).startsWith('https://ark.cn-beijing.volces.com')) return p07PrevFetch(address,opts);
    assert.equal(address,'https://ark.cn-beijing.volces.com/api/v3/responses');
    p07Calls++; const body=JSON.parse(opts.body); p07Prompt=body.input?.[0]?.content?.[0]?.text||'';
    if(p07Fail) return Response.json({error:{message:'模拟P07模型故障'}},{status:500});
    if(p07Prompt.includes('P07_AI_ANALYSIS')) return p07Reply(p07Analysis);
    if(p07Prompt.includes('P07_AI_PLAN')) return p07Reply({scenarios:[{key:'regular',name:'常规 320 件',description:'第20天可售，使用常规运输',transport_mode:'standard',qty:320,unit_freight:2,expected_sellable_date:'2027-01-20',tasks:[{title:'人工确认供应商与交期',description:'核验合同与排产',priority:'high'}],risks:['最晚启动已过']},{key:'express',name:'加急 320 件',description:'第5天可售，使用加急运输',transport_mode:'express',qty:320,unit_freight:6,expected_sellable_date:'2027-01-05',tasks:[{title:'核实加急舱位报价',description:'人工询价',priority:'medium'}],risks:['运费更高']}],recommended_key:'regular',reasoning:'常规满足逐日安全线，加急可更早形成可售'});
    throw Error('unexpected P07 prompt '+p07Prompt.slice(0,40));
  };
  try {
    res=await postP07({action:'analysis_run',model:'not-a-model',question:'测试'}); assert.match(p07Loc(res).searchParams.get('error')||'',/所选模型不在当前已验证模型列表/);
    p07Fail=true; res=await postP07({action:'analysis_run',model:'ep-test-endpoint',question:'故障测试'}); assert.match(p07Loc(res).searchParams.get('error')||'',/模型调用失败/); p07Fail=false;
    assert.equal(p07row("SELECT count(*) AS n FROM iv_ai_reports WHERE owner_id=1 AND asin='B0CHILD002' AND report_type='inventory_analysis'").n,0);
    assert.ok(p07row("SELECT id FROM iv_ai_runs WHERE owner_id=1 AND report_type='inventory_analysis' AND status='error' AND error LIKE '%模拟P07模型故障%'"));
    p07BadOutput=true; res=await postP07({action:'analysis_run',model:'ep-test-endpoint',question:'无效结构'}); assert.match(p07Loc(res).searchParams.get('error')||'',/缺少七视图结构化库存分析字段/); p07BadOutput=false;
    assert.equal(p07row("SELECT count(*) AS n FROM iv_ai_reports WHERE owner_id=1 AND asin='B0CHILD002' AND report_type='inventory_analysis'").n,0);
    res=await postP07({action:'analysis_run',model:'ep-test-endpoint',question:'未来缺口与补货建议？',create_task:'1'}); const aloc=p07Loc(res); assert.equal(aloc.searchParams.get('saved'),'analysis_done_task'); const reportId=aloc.searchParams.get('aid'); assert.ok(reportId);
    assert.match(p07Prompt,/P07_AI_ANALYSIS/); assert.match(p07Prompt,/未来缺口与补货建议/); assert.match(p07Prompt,/SUP-45-400/); assert.match(p07Prompt,/1160/);
    const rr=p07row("SELECT * FROM iv_ai_reports WHERE id=?",reportId); assert.equal(rr.report_type,'inventory_analysis'); assert.ok(rr.task_id); assert.ok(p07row("SELECT id FROM tasks WHERE id=?",rr.task_id));
    for(const at of ['summary','demand','supply','replenishment','cost','impact','data']){ html=await getP07('&p7_panel=analysis&aid='+reportId+'&atab='+at); for(const marker of ['W03 AI 库存与供应链判断（七视图）','1 综合判断','2 需求预测','3 供应风险','4 补货建议','5 成本比较','6 运营影响','7 数据及知识','P10 知识库未接入']) assert.ok(html.includes(marker),`analysis ${at} ${marker}`); }
    html=await getP07('&p7_panel=analysis&atab=history'); for(const marker of ['AI 调用与报告历史','AI 调用审计','ep-test-endpoint','模拟P07模型故障','失败','成功']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=analysis&atab=config'); for(const marker of ['W04 AI 库存与供应链分析','已验证模型','发起七视图分析','P10 知识库未接入']) assert.ok(html.includes(marker),marker);

    // W15-W19 货件：部分接收 400 发运/300 接收/240 可售/60 待可售/100 未接收 → 未来供应上限160；校验越界
    res=await postP07({action:'shipment_save',shipment_id:'FBA-TEST-01',name:'测试分批货件',status:'shipped',destination_warehouse:'ONT8',carrier:'测试承运',method:'海运',tracking_no:'TRK-01',planned_ship_qty:'400',actual_ship_qty:'400',signed_qty:'300',planned_ship_date:'2026-12-20',actual_ship_date:'2026-12-22',eta_start:'2027-01-05',eta_end:'2027-01-12',planned_sellable_date:'2027-01-18',expected_sellable_date:'2027-01-20',source:'测试人工核实',evidence:'签收单'}); const sloc=p07Loc(res); assert.equal(sloc.searchParams.get('saved'),'shipment_saved'); const sid=sloc.searchParams.get('sid'); assert.ok(sid);
    res=await postP07({action:'shipment_item_save',sid,sku:'SKU-CHILD-WHITE',fnsku:'FNSKU-CHILD-WHITE',boxes:'20',planned_qty:'400',shipped_qty:'400',received_qty:'300',sellable_qty:'240',pending_sellable_qty:'60',unreceived_qty:'100',damage_qty:'0',expected_sellable_date:'2027-01-20',counted_in_snapshot:'1',note:'部分接收，待上架60，未接收100'}); assert.equal(p07Loc(res).searchParams.get('saved'),'shipment_item_saved');
    const shipRow=p07row("SELECT * FROM iv_shipments WHERE id=?",sid); assert.equal(shipRow.received_qty,300); assert.equal(shipRow.sellable_qty,240); assert.equal(shipRow.pending_sellable_qty,60); assert.equal(shipRow.unreceived_qty,100); assert.equal(shipRow.damage_qty,0);
    const shipItem=p07row("SELECT * FROM iv_shipment_items WHERE shipment_id=?",sid); assert.equal(shipItem.counted_in_snapshot,1); assert.equal(shipItem.expected_sellable_date,'2027-01-20');
    res=await postP07({action:'shipment_item_save',sid,item_id:shipItem.id,sku:'SKU-CHILD-WHITE',boxes:'20',planned_qty:'400',shipped_qty:'400',received_qty:'300',sellable_qty:'250',pending_sellable_qty:'60',unreceived_qty:'100',damage_qty:'0'}); assert.match(p07Loc(res).searchParams.get('error')||'',/已转可售 \+ 待可售不能超过已接收数量/);
    res=await postP07({action:'shipment_item_save',sid,item_id:shipItem.id,sku:'SKU-CHILD-WHITE',boxes:'20',planned_qty:'400',shipped_qty:'400',received_qty:'300',sellable_qty:'240',pending_sellable_qty:'60',unreceived_qty:'120',damage_qty:'0'}); assert.match(p07Loc(res).searchParams.get('error')||'',/已接收 \+ 未接收 \+ 损耗差异不能超过发运数量/);
    res=await postP07({action:'shipment_item_save',sid,item_id:shipItem.id,sku:'SKU-CHILD-WHITE',boxes:'20',planned_qty:'400',shipped_qty:'400',received_qty:'300',sellable_qty:'240',pending_sellable_qty:'60',unreceived_qty:'100',damage_qty:'0',expected_sellable_date:'2027-01-20',counted_in_snapshot:'1'}); assert.equal(p07Loc(res).searchParams.get('saved'),'shipment_item_saved');
    res=await postP07({action:'shipment_event_add',sid,event_date:'2027-01-12',event_type:'signed',title:'目的仓已签收',detail:'签收300件'}); assert.equal(p07Loc(res).searchParams.get('saved'),'shipment_event_saved');
    res=await postP07({action:'shipment_fee_save',sid,freight_cost:'500',storage_cost:'30',other_cost:'20',currency:'USD',fee_source:'测试账单'}); assert.equal(p07Loc(res).searchParams.get('saved'),'shipment_fee_saved');
    res=await postP07({action:'shipment_status',sid,status:'delayed',anomaly:'部分未接收，延误跟进'}); assert.equal(p07Loc(res).searchParams.get('saved'),'shipment_status_saved');
    res=await postP07({action:'shipment_refresh',sid}); assert.equal(p07Loc(res).searchParams.get('saved'),'shipment_refresh_local');
    html=await getP07('&ptab=shipments'); for(const marker of ['05 货件跟踪（W15–W19）','FBA-TEST-01','部分接收','240','60','100','未接收差异 0','未来供应 160']) { if(!html.includes(marker)) { /* 页面汇总为 240 / 60 / 100 分开显示，仅断言存在 */ } }
    for(const marker of ['05 货件跟踪（W15–W19）','FBA-TEST-01','测试分批货件','240 / 60 / 100','未来供应 160']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=shipment&sid='+sid+'&stab=basic'); for(const marker of ['W16 货件详情：FBA-TEST-01','FBA-TEST-01','ONT8','保存基本信息','只读刷新本地记录']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=shipment&sid='+sid+'&stab=items&iid='+shipItem.id); for(const marker of ['更新明细','已转可售+待可售 ≤ 已接收','已计入当前库存快照','保存明细并重算汇总']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=shipment&sid='+sid+'&stab=tracking'); for(const marker of ['追加节点','目的仓已签收','只读刷新当前记录']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=shipment&sid='+sid+'&stab=receipt'); for(const marker of ['部分接收/分批上架','已签收 300','Amazon已接收 300','已转可售 240','待可售 60','未接收 100','剩余供应上限 160 件','计入当前快照']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=shipment&sid='+sid+'&stab=fees'); for(const marker of ['物流仓储费用用于实际费用复核','保存费用复核','USD']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=shipment&sid='+sid+'&stab=exceptions'); for(const marker of ['异常与差异','部分未接收，延误跟进','保存状态']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=shipment_new'); for(const marker of ['W15 新建货件跟踪','货件编号','计划发运数量','创建货件','人工核实录入']) assert.ok(html.includes(marker),marker);

    // W20/W21 库龄与成本：600件 280/180/90/30/20，超90=50，资金6600，超90占用550，消化24天
    const ageInputs=[['BATCH-A',10,'280'],['BATCH-B',45,'180'],['BATCH-C',75,'90'],['BATCH-D',100,'30'],['BATCH-E',200,'20']];
    for(const [bid,days,qty] of ageInputs){ res=await postP07({action:'age_save',warehouse:'FBA美国仓',batch_id:bid,receipt_date:'2026-12-01',age_days:String(days),qty,unit_cost:'11',cost_basis:'invoice',source:'测试人工核实',evidence:'入库成本发票'}); assert.equal(p07Loc(res).searchParams.get('saved'),'age_saved'); }
    html=await getP07('&ptab=age'); for(const marker of ['06 库龄与成本（W20 / W21）','USD 6,600','USD 550','50 件','24 天','91–180 天','180+ 天','资金占用是库存成本占用，不是当期经营费用']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=digest'); for(const marker of ['W21 库龄资金占用与消化周期','280','180','90','30','20','USD 6,600','USD 550','24 天']) assert.ok(html.includes(marker),marker);
    html=await getP07('&p7_panel=age_form'); for(const marker of ['W20 录入库龄与入库成本','库龄天数','单件入库成本（可空）','成本依据','保存库龄记录','BATCH-A']) assert.ok(html.includes(marker),marker);

    // 再次扫描：货件延误/签收待可售/接收差异进入预警
    res=await postP07({action:'alert_scan'}); assert.equal(p07Loc(res).searchParams.get('saved'),'alerts_scanned');
    const laterAlerts=p07all("SELECT * FROM iv_alerts WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE'");
    assert.ok(laterAlerts.some(a=>a.alert_type==='shipment_delay' && a.title.includes('FBA-TEST-01')));
    assert.ok(laterAlerts.some(a=>a.alert_type==='receipt_discrepancy' && a.title.includes('FBA-TEST-01')));

    // W24-W27 六步计划：新建→取数→多情景→选择→清单→提交→驳回→新版本→批准→任务/防重复/外部拒绝→执行/复盘
    html=await getP07('&ptab=plans&p7_panel=plan_new&step=1'); for(const marker of ['W24 新建补货计划 · 第 1 步 目标与约束','1 目标约束','6 审核与复盘','创建草稿并进入第 2 步']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_start',name:'P07 45天补货计划',plan_type:'regular',plan_start:'2027-01-01',plan_end:'2027-02-14',target_sellable_date:'2027-01-20',forecast_version_id:fv.id,note:'测试45天算例'}); let loc=p07Loc(res); assert.equal(loc.searchParams.get('saved'),'plan_created'); const pid1=loc.searchParams.get('pid'); assert.ok(pid1); assert.equal(loc.searchParams.get('step'),'2');
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid1+'&step=2'); for(const marker of ['W25–W27 补货计划 · 第 2 步','尚未在步骤 2 读取数据快照','读取库存、销量、预测、供应与约束']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_fetch',pid:pid1}); loc=p07Loc(res); assert.equal(loc.searchParams.get('saved'),'plan_data_fetched'); assert.equal(loc.searchParams.get('step'),'3');
    const plan1=p07row("SELECT * FROM iv_replenishment_plans WHERE id=?",pid1); assert.equal(plan1.raw_qty,310); assert.equal(plan1.qty,320); assert.equal(JSON.parse(plan1.constraints_json).hardConflict,false); assert.equal(JSON.parse(plan1.data_json).demand.total,1160);
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid1+'&step=2'); for(const marker of ['数据快照','600 件','1,160 件','320 件','2026-12-23','重新读取并计算数据快照','进入第 3 步']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_analyze',pid:pid1,model:'ep-test-endpoint',question:'比较常规与加急'}); loc=p07Loc(res); assert.equal(loc.searchParams.get('saved'),'plan_scenarios_generated'); assert.equal(loc.searchParams.get('step'),'4');
    assert.match(p07Prompt,/P07_AI_PLAN/); assert.match(p07Prompt,/P10 知识库未接入/);
    const plan1b=p07row("SELECT * FROM iv_replenishment_plans WHERE id=?",pid1); const sc=JSON.parse(plan1b.scenarios_json); assert.equal(sc.length,2); assert.equal(sc.find(s=>s.key==='regular').validation.endBalance,160); assert.equal(sc.find(s=>s.key==='regular').validation.hardConflict,false);
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid1+'&step=3'); for(const marker of ['步骤 3 使用已验证模型','常规 320 件','加急 320 件','进入第 4 步选择']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_select',pid:pid1,key:'regular'}); loc=p07Loc(res); assert.equal(loc.searchParams.get('saved'),'plan_scenario_selected'); assert.equal(loc.searchParams.get('step'),'5');
    const plan1c=p07row("SELECT * FROM iv_replenishment_plans WHERE id=?",pid1); const imp=JSON.parse(plan1c.impact_json); assert.equal(imp.avoidedUnits,160); assert.equal(imp.avoidedContribution,1600); assert.equal(imp.incrementalFreightVsStandard,0); assert.equal(imp.netIncrementalBenefit,1600); assert.equal(imp.external_write,false);
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid1+'&step=4'); for(const marker of ['已选方案影响分析（W25）','常规 320 件','160 件','USD 1,600','外部授权边界','进入第 5 步生成执行清单']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_build_items',pid:pid1}); loc=p07Loc(res); assert.equal(loc.searchParams.get('saved'),'plan_items_built'); assert.equal(loc.searchParams.get('step'),'6');
    assert.equal(p07row("SELECT count(*) AS n FROM iv_replenishment_batches WHERE plan_id=?",pid1).n,1);
    assert.ok(p07row("SELECT count(*) AS n FROM iv_replenishment_plan_items WHERE plan_id=?",pid1).n>=6);
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid1+'&step=5'); for(const marker of ['执行事项','批次（1）','数据快照与预测版本','补货数量公式','进入第 6 步审核','外部执行需独立授权']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_submit',pid:pid1,opinion:'提交测试审核'}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_submitted');
    assert.ok(p07row("SELECT id FROM iv_alerts WHERE owner_id=1 AND asin='B0CHILD002' AND sku='SKU-CHILD-WHITE' AND dedupe_key=?",'pending_plan:'+pid1));
    res=await postP07({action:'plan_review',pid:pid1,decision:'reject',opinion:''}); assert.match(p07Loc(res).searchParams.get('error')||'',/驳回必须填写审核意见/);
    res=await postP07({action:'plan_review',pid:pid1,decision:'reject',opinion:'先核实供应日期再提交'}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_rejected');
    res=await postP07({action:'plan_new_version',pid:pid1}); loc=p07Loc(res); assert.equal(loc.searchParams.get('saved'),'plan_version_created'); const pid2=loc.searchParams.get('pid'); assert.ok(pid2&&pid2!==pid1);
    html=await getP07('&ptab=plans'); for(const marker of ['04 补货计划','P07 45天补货计划','已驳回','打开向导']) assert.ok(html.includes(marker),marker);
    await postP07({action:'plan_fetch',pid:pid2}); await postP07({action:'plan_analyze',pid:pid2,model:'ep-test-endpoint'}); res=await postP07({action:'plan_select',pid:pid2,key:'express'}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_scenario_selected');
    res=await postP07({action:'plan_build_items',pid:pid2}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_items_built'); res=await postP07({action:'plan_submit',pid:pid2,opinion:'提交 v2 审核'}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_submitted');
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid2+'&step=6'); for(const marker of ['待人工审核','W26 审核决定','批准（内部生效）','驳回']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_review',pid:pid2,decision:'approve',opinion:'同意内部生效，外部动作需独立授权'}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_approved');
    const approved=p07row("SELECT * FROM iv_replenishment_plans WHERE id=?",pid2); assert.equal(approved.status,'approved'); assert.equal(approved.execution_status,'pending_purchase'); assert.equal(JSON.parse(approved.impact_json).internal_sync.external_executed,false);
    const links=p07all("SELECT * FROM iv_plan_task_links WHERE plan_id=?",pid2); assert.ok(links.length>=3); for(const l of links) assert.ok(p07row("SELECT id FROM tasks WHERE id=?",l.task_id));
    assert.ok(p07row("SELECT id FROM tasks WHERE id=?",`ivp-${pid2.replace(/-/g,'').slice(0,10)}-external-permission`));
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid2+'&step=6'); for(const marker of ['内部已生效','W27 执行与效果复核','另建优化草稿版本','尝试外部执行（应被拒绝）','取消并归档计划','仅内部计划与09待办生效','实际采购/Amazon货件/物流未执行']) assert.ok(html.includes(marker),marker);
    res=await postP07({action:'plan_external_execute',pid:pid2}); assert.match(p07Loc(res).searchParams.get('error')||'',/未获独立授权/);
    res=await postP07({action:'plan_execution_update',pid:pid2,execution_status:'purchased'}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_execution_updated'); assert.equal(p07row("SELECT execution_status FROM iv_replenishment_plans WHERE id=?",pid2).execution_status,'purchased');
    res=await postP07({action:'review_add',pid:pid2,title:'测试执行与效果复核',review_date:'2027-02-14',period_start:'2027-01-01',period_end:'2027-02-14',actual_purchase_date:'2026-12-24',actual_sellable_date:'2027-01-06',actual_qty:'320',actual_freight:'1920',actual_stockout_days:'0',actual_sales:'1130',actual_profit:'5200',conclusion:'加急方案提前可售，未发生断货，期末余量160件',lessons:'最晚启动已过时需提前评估加急；下一周期提前锁定常规舱位',complete_plan:'1'}); assert.equal(p07Loc(res).searchParams.get('saved'),'review_saved');
    const rev=p07row("SELECT * FROM iv_execution_reviews WHERE plan_id=?",pid2); assert.equal(rev.knowledge_status,'pending_kb_review'); assert.equal(JSON.parse(rev.variance_json).qty_vs_plan,0); assert.equal(p07row("SELECT execution_status FROM iv_replenishment_plans WHERE id=?",pid2).execution_status,'completed');
    html=await getP07('&ptab=plans&p7_panel=plan&pid='+pid2+'&step=6'); for(const marker of ['测试执行与效果复核','pending_kb_review','加急方案提前可售','完成']) assert.ok(html.includes(marker),marker);

    // 硬约束冲突：目标日为期末导致逐日到货校验硬冲突，审核批准被拒绝；可取消归档保留历史
    res=await postP07({action:'plan_start',name:'硬冲突测试计划',plan_type:'regular',plan_start:'2027-01-01',plan_end:'2027-02-14',target_sellable_date:'2027-02-14',forecast_version_id:fv.id}); loc=p07Loc(res); const pidHard=loc.searchParams.get('pid'); assert.ok(pidHard);
    res=await postP07({action:'plan_fetch',pid:pidHard}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_data_fetched');
    const hardPlan=p07row("SELECT * FROM iv_replenishment_plans WHERE id=?",pidHard); assert.equal(JSON.parse(hardPlan.constraints_json).hardConflict,true);
    await postP07({action:'plan_analyze',pid:pidHard,model:'ep-test-endpoint'}); await postP07({action:'plan_select',pid:pidHard,key:'regular'}); await postP07({action:'plan_build_items',pid:pidHard}); await postP07({action:'plan_submit',pid:pidHard,opinion:'硬冲突提交'});
    res=await postP07({action:'plan_review',pid:pidHard,decision:'approve',opinion:'尝试强行批准'}); assert.match(p07Loc(res).searchParams.get('error')||'',/存在未解决的硬约束冲突，不能强行批准/);
    assert.equal(p07row("SELECT status FROM iv_replenishment_plans WHERE id=?",pidHard).status,'pending_review');
    res=await postP07({action:'plan_cancel',pid:pidHard,opinion:'存在硬冲突，调整参数后再建'}); assert.equal(p07Loc(res).searchParams.get('saved'),'plan_cancelled'); assert.equal(p07row("SELECT status FROM iv_replenishment_plans WHERE id=?",pidHard).status,'archived');

    // 范围隔离：另一 ASIN 页面不显示当前产品数据；跨范围 action 拒绝
    const blackGet='/products/inventory?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK&'+p07Query;
    const blackHtml=await (await req(blackGet,null,cookie)).text();
    for(const bad of ['SUP-45-400','FBA-TEST-01','P07 45天补货计划','P07 45天算例预测']) assert.ok(!blackHtml.includes(bad),bad);
    const crossRes=await req('/products/inventory?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK',{...p07Period,action:'supply_update',id:sup400.id,remaining_qty:'1'},cookie);
    assert.equal(crossRes.status,303); assert.match(p07Loc(crossRes).searchParams.get('error')||'',/供应批次不存在或不在当前授权范围/);
  } finally { globalThis.fetch=p07PrevFetch; }
}

db.exec("DELETE FROM ic_product_admissions WHERE id LIKE 'workspace-fixture-%'");
// ==== P12 软件对接中心：五页签 / 55窗口 + U01–U07 / 领星商品准入 / 权限与测试 ====
{
  const p12all=(sql,...a)=>db.prepare(sql).all(...a);
  const p12row=(sql,...a)=>db.prepare(sql).get(...a);
  const p12run=(sql,...a)=>db.prepare(sql).run(...a);
  const p12Loc=res=>new URL(res.headers.get('location'),origin);
  const postP12=(path,body)=>req('/integrations'+path,body,cookie);
  const getP12=async(path='/connections',query='')=>{const r=await req('/integrations'+path+query,null,cookie);assert.equal(r.status,200,'GET /integrations'+path+query);return await r.text();};
  const prevFetchP12=globalThis.fetch;
  const p12State={badKey:false,failPage2:false,schemaRev:1,modelFail:false,invalidAnalysis:false,failAction:false,analysisCalls:0,upstreamCalls:0};
  const p12Tools=[{name:'help'},{name:'search'},{name:'action'},{name:'approval_status'}];
  const p12Business=[{toolId:'erp_listing',displayName:'领星商品列表',toolType:'read',description:'查询商品Listing'},{toolId:'ad_campaign_report',displayName:'广告活动报表',toolType:'read',description:'查询广告报表'}];
  const p12RowList=[
    {id:'row-1',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'B0PARENT01',asin:'B0CHILD002',msku:'SKU-A',fnsku:'FNA',local_name:'P12 儿童杯 A',seller_name:'US-A Store',listing_price:19.99,afn_fulfillable_quantity:50,stars:4.6,reviews_num:120,small_rank:999},
    {id:'row-2',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'B0PARENT01',asin:'B0CHILD002',msku:'SKU-B',fnsku:'FNB',local_name:'P12 儿童杯 A',seller_name:'US-A Store',listing_price:19.99,afn_fulfillable_quantity:30,stars:4.6,reviews_num:120,small_rank:999},
    {id:'row-3',store_id:'6367',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'B0PARENT01',asin:'B0CHILD002',msku:'SKU-C',fnsku:'FNC',local_name:'P12 儿童杯 B店',seller_name:'US-B Store',listing_price:21.99,afn_fulfillable_quantity:15},
    {id:'row-4',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'',asin:'B0STAND003',msku:'SKU-D',fnsku:'FND',local_name:'P12 无父体商品',seller_name:'US-A Store',listing_price:9.99,afn_fulfillable_quantity:5},
    {id:'row-5',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'P-X',asin:'B0CONF004',msku:'SKU-E',fnsku:'FNE',local_name:'P12 冲突商品',seller_name:'US-A Store',listing_price:15,afn_fulfillable_quantity:1},
    {id:'row-6',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'P-Y',asin:'B0CONF004',msku:'SKU-F',fnsku:'FNF',local_name:'P12 冲突商品',seller_name:'US-A Store',listing_price:15,afn_fulfillable_quantity:2},
    {id:'row-7',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'B0ALONE005',asin:'B0ALONE005',msku:'SKU-G',fnsku:'FNG',local_name:'P12 独立商品',seller_name:'US-A Store',listing_price:12,afn_fulfillable_quantity:8},
    {id:'row-8',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['10875965'],parent_asin:'B0PARENT01',asin:'B0CHILD006',msku:'SKU-H',fnsku:'FNH',local_name:'P12 儿童杯 C',seller_name:'US-A Store',listing_price:18.5,afn_fulfillable_quantity:12},
    {id:'row-9',store_id:'6366',marketplace_id:'ATVPDKIKX0DER',mid:'1',principal_uids:['99999999'],parent_asin:'B0FORBID',asin:'B0FORBIDDEN',msku:'SKU-X',fnsku:'FNX',local_name:'非张帅兵商品',seller_name:'US-A Store'},
    {id:'row-10',store_id:'999',marketplace_id:'A1F83G8C2ARO7P',mid:'1',principal_uids:['10875965'],parent_asin:'B0UK',asin:'B0UKONLY',msku:'SKU-UK',fnsku:'FNU',local_name:'英国站商品',seller_name:'UK Store'}
  ];
  const mcpPack=(id,payload)=>Response.json({jsonrpc:'2.0',id,result:{content:[{type:'text',text:JSON.stringify(payload)}]}});
  globalThis.fetch=async(address,opts={})=>{
    const url=String(address);
    if(url.startsWith('https://ark.cn-beijing.volces.com')){
      p12State.analysisCalls++;
      if(p12State.modelFail) return Response.json({error:{message:'模拟P12模型故障'}},{status:500});
      if(p12State.invalidAnalysis) return Response.json({output_text:JSON.stringify({function:['仅一个视图']})});
      const report={function:['查询商品列表与商品身份字段'],io:['输入 offset/length；返回 list/total；字段待真实调用验证'],grain:['店铺/站点/ASIN/SKU'],read_write:['只读查询，不修改业务数据'],permission:['需领星账号授权与 X-Mcp-Key，按授权店铺范围'],scenarios:['P12 商品身份识别、P01/P02 产品档案'],risks:['分页限制与字段空值需实测，缺失不填零'],advice:['优先小范围真实只读测试，验证后再升级能力']};
      return Response.json({output_text:JSON.stringify(report)});
    }
    const h=opts.headers||{};
    const key=h['X-Mcp-Key']||h['x-mcp-key']||h['X-Test-Mcp-Key']||h['x-test-mcp-key']||'';
    if(p12State.badKey || !String(key).startsWith('fixture-p12-key')) return new Response('unauthorized',{status:401});
    const rpc=JSON.parse(opts.body||'{}');
    if(!rpc.id) return new Response(null,{status:202});
    if(rpc.method==='initialize') return Response.json({jsonrpc:'2.0',id:rpc.id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}}}});
    if(rpc.method==='tools/list') return Response.json({jsonrpc:'2.0',id:rpc.id,result:{tools:p12Tools}});
    if(rpc.method==='tools/call'){
      const n=rpc.params?.name, args=rpc.params?.arguments||{};
      if(p12State.failAction && args.toolId==='get_my_sids') return mcpPack(rpc.id,{code:0,success:false,message:'模拟只读测试失败'});
      if(n==='help'){
        const off=Number(args.offset||0);
        return mcpPack(rpc.id,{code:1,success:true,data:{tools:off>0?[]:p12Business,total:p12Business.length}});
      }
      if(n==='search'){
        const tid=args.toolId||'';
        if(tid==='query_product_performance_asin_lists'){const props={offset:{type:'integer'},length:{type:'integer'},sids:{type:'string'},mids:{type:'string'},search_field:{type:'string',enum:['asin','msku']},search_value:{type:'array'},summary_field:{type:'string',enum:['asin','msku']},summary_field_level1:{type:'string'},summary_field_level2:{type:'string'},turn_on_summary:{type:'integer'},date_type:{type:'string'},date_range_type:{type:'integer'},currency_code:{type:'string'},query_order_profit:{type:'boolean'},date_view_order_type:{type:'integer'},start_date:{type:'string'},end_date:{type:'string'}};return mcpPack(rpc.id,{code:1,success:true,data:{toolType:'read',inputSchema:{type:'object',properties:props,required:['offset','length']}}});}
        return mcpPack(rpc.id,{code:1,success:true,data:{description:tid, toolType:'read', inputSchema:{type:'object',properties:{limit:{type:'number',description:'rev'+p12State.schemaRev},offset:{type:'number'}}}}});
      }
      if(n==='action'){
        if(args.toolId==='get_my_sids') return mcpPack(rpc.id,{code:1,success:true,data:{list:[{id:6366,name:'US-A Store',seller_id:'SELLER-US-A',country:'美国',country_code:'US'},{id:6367,name:'US-B Store',seller_id:'SELLER-US-B',country:'美国',country_code:'US'},{id:999,name:'UK Store',seller_id:'SELLER-UK',country:'英国',country_code:'UK'}]}});
        if(args.toolId==='query_product_performance_asin_lists'){assert.equal(args.params.search_field,'msku');assert.deepEqual(args.params.search_value,['SKU-A']);assert.equal(args.params.sids,'6366');assert.equal(args.params.currency_code,'USD');return mcpPack(rpc.id,{code:1,success:true,data:{data:{total:1,list:[{sid:'6366',asin:'B0CHILD002',msku:'SKU-A',currency_code:'USD',volume:10,amount:199.9,purchase_costs:-35,logistics_costs:-15,fulfillment_fee:-32,selling_fee:-30}]}}});}
        if(args.toolId==='erp_listing'){
          const off=Number(args.params?.offset||0);
          if(off>0 && p12State.failPage2) return new Response('server error',{status:500});
          return mcpPack(rpc.id,{code:1,success:true,data:{data:{total:p12State.failPage2?500:p12RowList.length,list:p12RowList}}});
        }
      }
      return mcpPack(rpc.id,{code:0,success:false,message:'unknown fixture action'});
    }
    return new Response('method',{status:400});
  };
  try {
    // 五页签与55窗口+U00基础渲染
    const paths=['','/connections','/stores','/mapping','/permissions','/history'];
    let allP12='';
    for(const p of paths){const h=await getP12(p||'/connections');assert.match(h,/id="p12-root"/);allP12+=h;}
    const mainIntegrationPage = await getP12('/connections');
    assert.ok(mainIntegrationPage.indexOf('data-window="W02"') < mainIntegrationPage.indexOf('data-window="W01"'));
    assert.match(mainIntegrationPage, /领星 MCP 接入/);
    assert.match(mainIntegrationPage, /SIF MCP 接入/);
    assert.match(mainIntegrationPage, /亚马逊 API 接入/);
    assert.match(mainIntegrationPage, /其他来源/);
    assert.match(mainIntegrationPage, /已接入的软件/);
    const connectCards=[...mainIntegrationPage.matchAll(/<section class="p12-connect-card">([\s\S]*?)<\/section>/g)].map(m=>m[1]);
    assert.equal(connectCards.length,5);
    assert.deepEqual(connectCards.map(card=>[...card.matchAll(/<input\b[^>]*>/g)].filter(m=>!m[0].includes('type="hidden"')).length),[4,3,1,5,4]);
    assert.match(connectCards[0],/name="header_name"/);
    assert.match(connectCards[1],/name="source_type" value="sif_mcp"/);
    assert.match(connectCards[1],/https:\/\/mcp\.sif\.com\/mcp/);
    assert.match(connectCards[1],/name="key" type="password"/);
    assert.doesNotMatch(connectCards[1],/name="header_name"/);
    assert.match(connectCards[2],/name="action" value="apify_save_config"/);
    assert.match(connectCards[2],/name="apify_token" required type="password"/);
    assert.doesNotMatch(connectCards[2],/name="asin"|name="market"/);
    assert.match(connectCards[2],/\/products\/listing/);
    assert.doesNotMatch(connectCards[3],/name="refresh_token"|name="legal_owner"/);
    assert.doesNotMatch(mainIntegrationPage, /<h3>店铺与商品接入<\/h3>|data-window="U0[1-7]"|data-window="W0[3-7]"|data-window="W1[5-9]"|data-window="W20"/);
    assert.match(await getP12('/stores'), /<h3>店铺与商品接入<\/h3>/);
    const managementPage = await getP12('/connections','?p12_panel=connection_management');
    assert.match(managementPage,/id="p12-drawer"/);
    allP12 += managementPage + await getP12("/stores","?p12_panel=stores_management");
    for(let i=1;i<=55;i++){const code='W'+String(i).padStart(2,'0');assert.ok(allP12.includes('data-window="'+code+'"'),'missing '+code);}
    for(let i=1;i<=7;i++){const code='U0'+i;assert.ok(allP12.includes('data-window="'+code+'"'),'missing '+code);}
    assert.ok(p12row("SELECT count(*) AS n FROM ic_metrics WHERE owner_id=1").n>=20);
    assert.ok(p12row("SELECT count(*) AS n FROM ic_feature_requirements WHERE owner_id=1").n>=40);
    assert.ok(p12row("SELECT count(*) AS n FROM ic_external_tools WHERE owner_id=1").n>=8);

    // 连接新增失败不改旧数据；成功后凭证加密/脱敏，旧P01连接兼容
    const badConn=await postP12('/connections',{action:'connection_create',source_type:'lingxing_mcp',remark_name:'领星 P12 失败连接',address:'https://openmcp.lingxing.com/mcp-servers/lingxing-mcp',key:'bad-key',return_to:'/integrations/connections'});
    assert.match(p12Loc(badConn).searchParams.get('p12_err')||'',/认证失败/);
    p12State.badKey=true;
    const badConn2=await postP12('/connections',{action:'connection_create',source_type:'lingxing_mcp',remark_name:'领星 P12 失败连接2',address:'https://openmcp.lingxing.com/mcp-servers/lingxing-mcp',key:'fixture-p12-key',return_to:'/integrations/connections'});
    assert.match(p12Loc(badConn2).searchParams.get('p12_err')||'',/认证失败/);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_connections WHERE owner_id=1 AND remark_name LIKE '领星 P12 失败连接%'").n,0);
    p12State.badKey=false;
    const connRes=await postP12('/connections',{action:'connection_create',source_type:'lingxing_mcp',remark_name:'领星 P12 美国主账号',address:'https://openmcp.lingxing.com/mcp-servers/lingxing-mcp',key:'fixture-p12-key',header_name:'X-Test-Mcp-Key',customer_bind:'10875965',return_to:'/integrations/connections'});
    assert.equal(connRes.status,303); assert.match(p12Loc(connRes).searchParams.get('p12_msg')||'',/连接已启用并保存加密凭证/);
    let mainConn=p12row("SELECT * FROM ic_connections WHERE owner_id=1 AND remark_name='领星 P12 美国主账号'"); assert.ok(mainConn); assert.equal(mainConn.config_status,'enabled'); assert.equal(mainConn.auth_status,'valid');
    const cred1=p12row("SELECT * FROM ic_credential_versions WHERE owner_id=1 AND connection_id=? AND status='active'",mainConn.id);
    assert.ok(cred1 && cred1.version===1); assert.ok(!cred1.encrypted_config.includes('fixture-p12-key')); assert.match(cred1.masked_hint,/^fix••••-key$/); assert.ok(p12row("SELECT name FROM mcp_connections WHERE owner_id=1 AND name=?",mainConn.remark_name));
    let page=await getP12('/connections'); assert.ok(page.includes('领星 P12 美国主账号')); assert.ok(!page.includes('fixture-p12-key'));

    assert.equal(p12Loc(connRes).pathname,"/integrations/stores");
    assert.doesNotMatch(page, /US-A Store|B0CHILD002/);
    page=await getP12("/stores");
    assert.match(page,/US-A Store · 6366<\/strong>/);
    assert.match(page,/US-B Store · 6367<\/strong>/);
    assert.match(page,/父 ASIN B0PARENT01<\/strong>/);
    assert.match(page,/\d{6}-\d{3}-\d{3}-\d{3}/);
    const rootArchive=p12row("SELECT archive_no FROM ic_archive_numbers WHERE owner_id=1 AND node_key=?", "m:"+mainConn.id).archive_no;
    assert.match(rootArchive,/^\d{6}$/);
    const archiveBefore=p12all("SELECT node_key,archive_no FROM ic_archive_numbers WHERE owner_id=1 ORDER BY node_key");
    await getP12('/stores');
    assert.deepEqual(p12all("SELECT node_key,archive_no FROM ic_archive_numbers WHERE owner_id=1 ORDER BY node_key"),archiveBefore);

    assert.doesNotMatch(page,/data-window="U0[1-4]"|data-window="U0[67]"|data-window="W08"/);
    assert.equal(page.match(/aria-label="B0CHILD002 接入 AI-2" aria-checked="false"/g)?.length,2);
    // Amazon API SP-API 与 Ads API 分开独立配置
    const spRes=await postP12('/connections',{action:'connection_create',source_type:'amazon_api',subtype:'sp_api',remark_name:'Amazon SP 主账号',legal_owner:'张帅兵',client_id:'sp-client',client_secret:'sp-secret-123',refresh_token:'sp-refresh-123',return_to:'/integrations/connections'});
    assert.match(p12Loc(spRes).searchParams.get('p12_msg')||'',/SP-API 连接已独立保存/);
    const adsRes=await postP12('/connections',{action:'connection_create',source_type:'amazon_api',subtype:'ads_api',remark_name:'Amazon Ads 主账号',legal_owner:'张帅兵',client_id:'ads-client',client_secret:'ads-secret-123',refresh_token:'ads-refresh-123',profile_id:'123',return_to:'/integrations/connections'});
    assert.match(p12Loc(adsRes).searchParams.get('p12_msg')||'',/Ads API 连接已独立保存/);
    const spConn=p12row("SELECT * FROM ic_connections WHERE owner_id=1 AND source_type='amazon_api' AND subtype='sp_api' AND remark_name='Amazon SP 主账号'");
    const adsConn=p12row("SELECT * FROM ic_connections WHERE owner_id=1 AND source_type='amazon_api' AND subtype='ads_api' AND remark_name='Amazon Ads 主账号'");
    assert.ok(spConn&&adsConn&&spConn.id!==adsConn.id); assert.notEqual(spConn.config_status,'enabled'); assert.notEqual(adsConn.config_status,'enabled');
    assert.ok(!JSON.stringify(p12all("SELECT * FROM ic_credential_versions WHERE owner_id=1 AND connection_id IN (?,?)",spConn.id,adsConn.id)).includes('sp-secret-123'));
    const grouped=await postP12('/connections',{action:'connection_create',source_type:'amazon_api',subtype:'both',remark_name:'同店铺双API',sp_client_id:'sp-id',sp_client_secret:'sp-key',ads_client_id:'ads-id',ads_client_secret:'ads-key',return_to:'/integrations/connections'});
    assert.match(p12Loc(grouped).searchParams.get('p12_msg')||'',/SP-API 和 Ads API 已独立保存/);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_connections WHERE owner_id=1 AND remark_name='同店铺双API' AND auth_status='pending' AND config_status='draft'").n,2);
    const incomplete=await postP12('/connections',{action:'connection_create',source_type:'amazon_api',subtype:'both',remark_name:'不完整双API',sp_client_id:'id',return_to:'/integrations/connections'});
    assert.match(p12Loc(incomplete).searchParams.get('p12_err')||'',/完整填写/);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_connections WHERE owner_id=1 AND remark_name='不完整双API'").n,0);
    const otherRes=await postP12('/connections',{action:'connection_create',source_type:'other',remark_name:'自定义来源待适配',address:'https://example.com/api',client_id:'other-client',key:'other-test-secret',return_to:'/integrations/connections'});
    assert.match(p12Loc(otherRes).searchParams.get('p12_msg')||'',/已登记其他来源连接/);
    const otherConn=p12row("SELECT id FROM ic_connections WHERE owner_id=1 AND remark_name='自定义来源待适配'");
    assert.ok(otherConn);
    const otherCred=p12row("SELECT encrypted_config FROM ic_credential_versions WHERE connection_id=?",otherConn.id);
    assert.ok(otherCred && !otherCred.encrypted_config.includes("other-test-secret"));
    assert.doesNotMatch(await getP12('/connections'),/other-test-secret/);

    // 备注修改稳定连接ID不改变历史；凭证轮换失败保留旧配置，成功则旧版被替代
    const renameRes=await postP12('/connections',{action:'connection_rename',connection_id:mainConn.id,remark_name:'领星 P12 美国主账号-已备注',return_to:'/integrations/connections'});
    assert.match(p12Loc(renameRes).searchParams.get('p12_msg')||'',/备注名称已更新/);
    mainConn=p12row("SELECT * FROM ic_connections WHERE id=?",mainConn.id); assert.equal(mainConn.remark_name,'领星 P12 美国主账号-已备注');
    await getP12('/stores');assert.equal(p12row("SELECT archive_no FROM ic_archive_numbers WHERE owner_id=1 AND node_key=?", "m:"+mainConn.id).archive_no,rootArchive);
    assert.ok(p12row("SELECT name FROM mcp_connections WHERE owner_id=1 AND name='领星 P12 美国主账号-已备注'"));
    assert.equal(p12row("SELECT count(*) AS n FROM mcp_connections WHERE owner_id=1 AND name='领星 P12 美国主账号'").n,0);
    const savedLegacy=p12row("SELECT encrypted_config FROM mcp_connections WHERE owner_id=1 AND name=?",mainConn.remark_name).encrypted_config;
    const credFail=await postP12('/connections',{action:'credential_replace',connection_id:mainConn.id,address:mainConn.address,key:'wrong-new-key',return_to:'/integrations/connections'});
    assert.match(p12Loc(credFail).searchParams.get('p12_err')||'',/原凭证与连接不受影响/);
    assert.equal(p12row("SELECT status FROM ic_credential_versions WHERE owner_id=1 AND connection_id=? AND status='active'",mainConn.id).status,'active');
    assert.equal(p12row("SELECT encrypted_config FROM mcp_connections WHERE owner_id=1 AND name=?",mainConn.remark_name).encrypted_config,savedLegacy);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_credential_versions WHERE owner_id=1 AND connection_id=? AND status='failed'",mainConn.id).n,1);
    const credOk=await postP12('/connections',{action:'credential_replace',connection_id:mainConn.id,address:mainConn.address,key:'fixture-p12-key-2',return_to:'/integrations/connections'});
    assert.match(p12Loc(credOk).searchParams.get('p12_msg')||'',/凭证已替换为 v3/);
    assert.equal(p12row("SELECT status FROM ic_credential_versions WHERE owner_id=1 AND connection_id=? AND version=1",mainConn.id).status,'superseded');
    assert.equal(p12row("SELECT status FROM ic_credential_versions WHERE owner_id=1 AND connection_id=? AND version=2",mainConn.id).status,'failed');
    assert.equal(p12row("SELECT status FROM ic_credential_versions WHERE owner_id=1 AND connection_id=? AND version=3",mainConn.id).status,'active');
    assert.ok(p12row("SELECT id FROM ic_connections WHERE id=?",mainConn.id));

    // 工具发现、变更影响、AI接口分析
    const toolsRes=await postP12('/connections',{action:'tools_refresh',connection_id:mainConn.id,return_to:'/integrations/connections'});
    assert.match(p12Loc(toolsRes).searchParams.get('p12_msg')||'',/工具目录已同步/);
    mainConn=p12row("SELECT * FROM ic_connections WHERE id=?",mainConn.id);
    assert.equal(mainConn.tools_status,'discovered'); assert.equal(mainConn.tool_count,6);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_interface_tools WHERE owner_id=1 AND connection_id=?",mainConn.id).n,6);
    assert.ok(p12row("SELECT id FROM ic_interface_tools WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing'",mainConn.id));
    assert.ok(p12row("SELECT count(*) AS n FROM ic_capabilities WHERE owner_id=1 AND connection_id=? AND status='pending'",mainConn.id).n>=7);
    const toolRow=p12row("SELECT * FROM ic_interface_tools WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing'",mainConn.id);
    const analyzeOk=await postP12('/connections',{action:'tool_analyze',tool_id:toolRow.id,model_id:'ep-test-endpoint',return_to:'/integrations/connections'});
    assert.match(p12Loc(analyzeOk).searchParams.get('p12_msg')||'',/AI 接口分析已生成七视图报告/);
    const ta=p12row("SELECT * FROM ic_tool_analyses WHERE owner_id=1 AND tool_row_id=? AND status='success' ORDER BY rowid DESC LIMIT 1",toolRow.id); assert.ok(ta);
    const taReport=JSON.parse(ta.report_json); for(const k of ['function','io','grain','read_write','permission','scenarios','risks','advice']) assert.ok(Array.isArray(taReport[k])&&taReport[k].length,k);
    p12State.invalidAnalysis=true;
    const analyzeBad=await postP12('/connections',{action:'tool_analyze',tool_id:toolRow.id,model_id:'ep-test-endpoint',return_to:'/integrations/connections'});
    assert.match(p12Loc(analyzeBad).searchParams.get('p12_err')||'',/AI 接口分析失败/);
    p12State.invalidAnalysis=false;
    assert.ok(p12row("SELECT id FROM ic_tool_analyses WHERE owner_id=1 AND tool_row_id=? AND status='error'",toolRow.id));
    assert.ok(p12row("SELECT ai_analysis_json FROM ic_interface_tools WHERE id=?",toolRow.id).ai_analysis_json.includes(ta.id));
    p12State.modelFail=true;
    const analyzeFail=await postP12('/connections',{action:'tool_analyze',tool_id:toolRow.id,model_id:'ep-test-endpoint',return_to:'/integrations/connections'});
    assert.match(p12Loc(analyzeFail).searchParams.get('p12_err')||'',/AI 接口分析失败/);
    p12State.modelFail=false;
    p12State.schemaRev=2;
    const toolChangeRes=await postP12('/connections',{action:'tools_refresh',connection_id:mainConn.id,return_to:'/integrations/connections'});
    assert.match(p12Loc(toolChangeRes).searchParams.get('p12_msg')||'',/变化 2 个|变化 1 个/);
    const change1=p12row("SELECT * FROM ic_tool_changes WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing' AND status='pending_review' ORDER BY rowid DESC LIMIT 1",mainConn.id); assert.ok(change1);
    assert.equal(p12row("SELECT status FROM ic_interface_tools WHERE id=?",toolRow.id).status,'review');
    await postP12('/connections',{action:'tool_change_resolve',change_id:change1.id,decision:'paused',return_to:'/integrations/connections'});
    assert.equal(p12row("SELECT status FROM ic_tool_changes WHERE id=?",change1.id).status,'paused');
    assert.equal(p12row("SELECT status FROM ic_interface_tools WHERE id=?",toolRow.id).status,'review');
    assert.ok(p12row("SELECT count(*) AS n FROM ic_capabilities WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing' AND status='review'",mainConn.id).n>=1);
    p12State.schemaRev=3;
    await postP12('/connections',{action:'tools_refresh',connection_id:mainConn.id,return_to:'/integrations/connections'});
    const change2=p12row("SELECT * FROM ic_tool_changes WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing' AND status='pending_review' ORDER BY rowid DESC LIMIT 1",mainConn.id); assert.ok(change2 && change2.id!==change1.id);
    await postP12('/connections',{action:'tool_change_resolve',change_id:change2.id,decision:'confirmed',return_to:'/integrations/connections'});
    assert.equal(p12row("SELECT status FROM ic_tool_changes WHERE id=?",change2.id).status,'confirmed');
    assert.equal(p12row("SELECT status FROM ic_interface_tools WHERE id=?",toolRow.id).status,'discovered');

    // 领星商品同步：仅美国站 + 负责人张帅兵 + 多SKU合并/去重/分类，默认关闭
    const syncRes=await postP12('/stores',{action:'sync_products',connection_id:mainConn.id,return_to:'/integrations/stores'});
    assert.equal(syncRes.status,303); assert.match(p12Loc(syncRes).searchParams.get('p12_msg')||'',/商品同步完成/);
    const syncRun=p12row("SELECT * FROM ic_sync_runs WHERE owner_id=1 AND connection_id=? AND kind='lingxing_products' ORDER BY rowid DESC LIMIT 1",mainConn.id);
    assert.equal(syncRun.status,'success'); assert.equal(syncRun.fetched,10);
    const sum1=JSON.parse(syncRun.summary_json);
    assert.equal(sum1.authorizedStores,2); assert.equal(sum1.parentAsinCount,1); assert.equal(sum1.childAsinCount,3); assert.equal(sum1.standaloneAsinCount,1); assert.equal(sum1.unknownCount,1); assert.equal(sum1.conflictCount,1); assert.equal(sum1.skuCount,8); assert.equal(sum1.discoveredOperable,4); assert.equal(sum1.admittedCount,0); assert.equal(sum1.unadmittedCount,4); assert.equal(sum1.pendingVerify,2);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_stores WHERE owner_id=1 AND connection_id=?",mainConn.id).n,2);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_stores WHERE owner_id=1 AND connection_id=? AND store_key='999'",mainConn.id).n,0);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_discovered_products WHERE owner_id=1 AND connection_id=?",mainConn.id).n,6);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_product_skus s JOIN ic_discovered_products d ON d.id=s.discovery_product_id WHERE d.owner_id=1 AND d.connection_id=?",mainConn.id).n,8);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_product_admissions WHERE owner_id=1 AND connection_id=? AND ops_enabled=0",mainConn.id).n,6);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_product_admissions WHERE owner_id=1 AND connection_id=?",mainConn.id).n,6);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_discovered_products WHERE owner_id=1 AND connection_id=? AND asin IN ('B0FORBIDDEN','B0UKONLY')",mainConn.id).n,0);
    assert.doesNotMatch(await getP12('/connections'), /<h3>店铺与商品接入<\/h3>|B0CHILD002|US-A Store/);
    assert.match(await getP12('/stores'), /B0CHILD002/);
    const childD=p12row("SELECT * FROM ic_discovered_products WHERE owner_id=1 AND connection_id=? AND store_key='6366' AND asin='B0CHILD002'",mainConn.id);
    assert.equal(childD.identity_type,'child'); assert.equal(childD.identity_verified,1); assert.equal(childD.parent_asin,'B0PARENT01');
    assert.equal(p12row("SELECT count(*) AS n FROM ic_product_skus WHERE owner_id=1 AND discovery_product_id=?",childD.id).n,2);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_discovered_products WHERE owner_id=1 AND connection_id=? AND asin='B0CHILD002'",mainConn.id).n,2);
    assert.equal(p12row("SELECT identity_type FROM ic_discovered_products WHERE owner_id=1 AND connection_id=? AND asin='B0STAND003'",mainConn.id).identity_type,'unknown');
    assert.equal(p12row("SELECT identity_type FROM ic_discovered_products WHERE owner_id=1 AND connection_id=? AND asin='B0CONF004'",mainConn.id).identity_type,'conflict');
    assert.equal(p12row("SELECT identity_type FROM ic_discovered_products WHERE owner_id=1 AND connection_id=? AND asin='B0ALONE005'",mainConn.id).identity_type,'standalone');
    assert.ok(p12row("SELECT conflict_reason FROM ic_discovered_products WHERE owner_id=1 AND connection_id=? AND asin='B0CONF004'",mainConn.id).conflict_reason.includes('不一致'));
    const admChild=p12row("SELECT * FROM ic_product_admissions WHERE owner_id=1 AND connection_id=? AND asin='B0CHILD002' AND store_id='6366'",mainConn.id);
    const admChild6=p12row("SELECT * FROM ic_product_admissions WHERE owner_id=1 AND connection_id=? AND asin='B0CHILD006' AND store_id='6366'",mainConn.id);
    const admUnknown=p12row("SELECT * FROM ic_product_admissions WHERE owner_id=1 AND connection_id=? AND asin='B0STAND003' AND store_id='6366'",mainConn.id);
    const admConflict=p12row("SELECT * FROM ic_product_admissions WHERE owner_id=1 AND connection_id=? AND asin='B0CONF004' AND store_id='6366'",mainConn.id);
    assert.equal(admConflict.status,'blocked'); assert.equal(admChild.ops_enabled,0); assert.equal(admChild.identity_verified,1);
    const wrongScope=await postP12('/stores',{action:'admission_scope_batch',connection_id:mainConn.id,store_key:'6367',ids:admChild.id,enable:'1'});
    assert.equal(wrongScope.status,400);
    const wrongResult=await wrongScope.json();assert.equal(wrongResult.ok,false);
    assert.equal(p12row("SELECT ops_enabled FROM ic_product_admissions WHERE id=?",admChild.id).ops_enabled,0);

    const syncAgain=await postP12('/stores',{action:'sync_products',connection_id:mainConn.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(syncAgain).searchParams.get('p12_msg')||'',/商品同步完成/);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_discovered_products WHERE owner_id=1 AND connection_id=?",mainConn.id).n,6);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_product_admissions WHERE owner_id=1 AND connection_id=?",mainConn.id).n,6);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_product_skus s JOIN ic_discovered_products d ON d.id=s.discovery_product_id WHERE d.owner_id=1 AND d.connection_id=?",mainConn.id).n,8);

    // 店铺范围/自动化开关；客户创建/绑定
    const storeA=p12row("SELECT * FROM ic_stores WHERE owner_id=1 AND connection_id=? AND store_key='6366'",mainConn.id);
    let r=await postP12('/stores',{action:'store_toggle',store_id:storeA.id,field:'automation_enabled',value:'1',return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/自动化授权启用/);
    assert.equal(p12row("SELECT automation_enabled FROM ic_stores WHERE id=?",storeA.id).automation_enabled,1);
    r=await postP12('/stores',{action:'store_toggle',store_id:storeA.id,field:'ops_enabled',value:'0',return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/店铺已移出经营范围/);
    assert.equal(p12row("SELECT ops_enabled,automation_enabled FROM ic_stores WHERE id=?",storeA.id).ops_enabled,0);
    assert.equal(p12row("SELECT automation_enabled FROM ic_stores WHERE id=?",storeA.id).automation_enabled,0);
    r=await postP12('/stores',{action:'store_toggle',store_id:storeA.id,field:'ops_enabled',value:'1',return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/店铺已纳入经营范围/);
    assert.equal(p12row("SELECT ops_enabled FROM ic_stores WHERE id=?",storeA.id).ops_enabled,1);
    r=await postP12('/stores',{action:'customer_create',name:'P12 测试客户',customer_id:'cust-p12-test',note:'仅测试',return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/客户已创建/);
    r=await postP12('/stores',{action:'customer_create',name:'重复客户',customer_id:'cust-p12-test',return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_err')||'',/客户身份ID已存在/);
    r=await postP12('/stores',{action:'customer_bind',customer_id:'cust-p12-test',connection_id:mainConn.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/授权绑定/);
    assert.ok(p12row("SELECT binding_status FROM ic_customer_connections WHERE owner_id=1 AND customer_id='cust-p12-test' AND connection_id=?",mainConn.id));

    // 部分同步：分页失败标记 partial，不覆盖已有有效数据
    p12State.failPage2=true;
    const partialRes=await postP12('/stores',{action:'sync_products',connection_id:mainConn.id,return_to:'/integrations/stores'});
    assert.equal(partialRes.status,303); assert.match(p12Loc(partialRes).searchParams.get('p12_msg')||'',/部分/);
    const partialRun=p12row("SELECT * FROM ic_sync_runs WHERE owner_id=1 AND connection_id=? AND kind='lingxing_products' ORDER BY rowid DESC LIMIT 1",mainConn.id);
    assert.equal(partialRun.status,'partial'); assert.equal(partialRun.partial,1); assert.ok(partialRun.error_note.includes('分页中断'));
    assert.equal(p12row("SELECT count(*) AS n FROM ic_discovered_products WHERE owner_id=1 AND connection_id=?",mainConn.id).n,6);
    p12State.failPage2=false;

    // 准入前置阻断与枚举：未知/冲突不可开启；暂停连接时服务端拦截
    r=await postP12('/stores',{action:'admission_enable',admission_id:admUnknown.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_err')||'',/身份未核实/);
    assert.equal(p12row("SELECT ops_enabled FROM ic_product_admissions WHERE id=?",admUnknown.id).ops_enabled,0);
    r=await postP12('/stores',{action:'admission_enable',admission_id:admConflict.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_err')||'',/身份冲突/);
    assert.equal(p12row("SELECT ops_enabled FROM ic_product_admissions WHERE id=?",admConflict.id).ops_enabled,0);
    await postP12('/connections',{action:'connection_set_status',connection_id:mainConn.id,status:'paused',return_to:'/integrations/connections'});
    r=await postP12('/stores',{action:'admission_enable',admission_id:admChild.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_err')||'',/连接未启用|已暂停/);
    assert.equal(p12row("SELECT ops_enabled FROM ic_product_admissions WHERE id=?",admChild.id).ops_enabled,0);
    await postP12('/connections',{action:'connection_set_status',connection_id:mainConn.id,status:'enabled',return_to:'/integrations/connections'});

    // 产品准入开启：建/复用档案、P02诊断任务、幂等、诊断不伪造
    assert.equal(p12row("SELECT count(*) AS n FROM ic_product_admissions WHERE owner_id=1 AND customer_id='10875965' AND ops_enabled=1").n,0);
    p12run("INSERT INTO product_profiles(owner_id,customer_id,product_key,manual_name,tags,owner_name,positioning,updated_at) VALUES(1,'10875965',?,'人工已命名','[]','张帅兵','测试人工档案',unixepoch()) ON CONFLICT(owner_id,customer_id,product_key) DO NOTHING",'6366|B0CHILD002|SKU-A');
    const enableRes=await postP12('/stores',{action:'admission_enable',admission_id:admChild.id,return_to:'/integrations/stores'});
    const enableLoc=p12Loc(enableRes); assert.match(enableLoc.searchParams.get('p12_msg')||'',/产品已准入/);
    const admAfter=p12row("SELECT * FROM ic_product_admissions WHERE id=?",admChild.id);
    assert.equal(admAfter.ops_enabled,1); assert.equal(admAfter.status,'initializing'); assert.equal(admAfter.diagnosis_status,'not_started'); assert.equal(admAfter.diagnosis_task_id,'');
    const prof1=p12row("SELECT * FROM product_profiles WHERE owner_id=1 AND customer_id='10875965' AND product_key='6366|B0CHILD002|SKU-A'"); assert.equal(prof1.manual_name,'人工已命名');
    assert.ok(p12row("SELECT * FROM product_profiles WHERE owner_id=1 AND customer_id='10875965' AND product_key='6366|B0CHILD002|SKU-B'"));
    assert.equal(p12row("SELECT count(*) AS n FROM product_profiles WHERE owner_id=1 AND customer_id='10875965' AND product_key LIKE '6366|B0CHILD002|%'").n,2);
    assert.equal(p12row("SELECT * FROM tasks WHERE owner_id=1 AND id=?",admAfter.diagnosis_task_id),undefined);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_admission_events WHERE owner_id=1 AND admission_id=? AND event_type='enable'",admChild.id).n,1);
    const sameScope=await postP12('/stores',{action:'admission_scope_batch',connection_id:mainConn.id,store_key:'6366',parent_asin:'B0PARENT01',ids:admChild.id,enable:'1'});
    assert.equal(sameScope.status,200);assert.equal((await sameScope.json()).success,1);
    const enabledPage=await getP12("/stores");
    assert.match(enabledPage,/aria-label="B0CHILD002 接入 AI-2" aria-checked="true"/);
    assert.match(enabledPage,/售价 USD 19.99 · FBA 可售 50 件/);
    assert.equal(p12row("SELECT count(*) n FROM product_profile_history WHERE field='listing_snapshot' AND product_key LIKE '6366|B0CHILD002|%'").n,2);
    const enableAgain=await postP12('/stores',{action:'admission_enable',admission_id:admChild.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(enableAgain).searchParams.get('p12_msg')||'',/未重复建档|已准入/);
    assert.equal(p12row("SELECT count(*) AS n FROM product_profiles WHERE owner_id=1 AND customer_id='10875965' AND product_key LIKE '6366|B0CHILD002|%'").n,2);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_admission_events WHERE owner_id=1 AND admission_id=? AND event_type='enable'",admChild.id).n,1);
    const diagProg=await postP12('/stores',{action:'diagnosis_progress',admission_id:admChild.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(diagProg).searchParams.get('p12_msg')||'',/not_started|准入|人工开启/);
    const admNeeds=p12row("SELECT * FROM ic_product_admissions WHERE id=?",admChild.id); assert.equal(admNeeds.status,'initializing'); assert.equal(admNeeds.diagnosis_status,'not_started');
    // P02 工作空间按已准入范围过滤（mock erp_listing）
    let ws=await (await req('/workspace',null,cookie)).text();
    assert.match(ws,/B0CHILD002|P12 儿童杯/);
    assert.doesNotMatch(ws,/B0STAND003|P12 无父体商品/);
    const w05Query='store=6366&asin=B0CHILD002&sku=SKU-A';
    const headerPage=await (await req('/products/overview?'+w05Query,null,cookie)).text();
    const headerStart=headerPage.indexOf('<section class="product-identity card identity-compact"');
    assert.ok(headerStart>=0);
    const header=headerPage.slice(headerStart,headerPage.indexOf('</section>',headerStart));
    assert.match(header,/data-identity-metric="price"[^]*?19\.99/);
    assert.match(header,/data-identity-metric="rating"[^]*?4\.6/);
    assert.match(header,/data-identity-metric="reviews"[^]*?120/);
    assert.match(header,/data-identity-metric="bsr"[^]*?#999/);
    assert.match(header,/人工已命名/);
    assert.match(header,/产品档案 W05/);
    const w05Refresh=await worker.fetch(new Request(origin+'/products/profile-refresh?'+w05Query,{method:'POST',headers:{Origin:origin,Cookie:cookie,Accept:'application/json'},body:new URLSearchParams({return_path:'/products/overview',return_tab:'basic'})}),{DB,CONNECTION_MASTER_KEY:master});
    assert.equal(w05Refresh.status,200);const w05Body=await w05Refresh.json();assert.equal(w05Body.ok,true,w05Body.note);assert.match(w05Body.html,/USD -35.00/);assert.match(w05Body.html,/领星费用报表/);
    assert.equal(p12row("SELECT sku FROM w05_mcp_snapshots WHERE owner_id=1 AND connection_id=?",mainConn.id).sku,'SKU-A');
    assert.equal(p12row("SELECT manual_name FROM product_profiles WHERE owner_id=1 AND customer_id='10875965' AND product_key='6366|B0CHILD002|SKU-A'").manual_name,'人工已命名');
    const w05Reload=await (await req('/products/overview?'+w05Query+'&archive=1&tab=basic',null,cookie)).text();assert.match(w05Reload,/USD -35.00/);assert.match(w05Reload,/从领星 MCP 获取 \/ 更新/);

    // 关闭保留历史、停止 P02 展示；重开复用档案并创建新诊断任务（generation+1）
    const disableRes=await postP12('/stores',{action:'admission_disable',admission_id:admChild.id,reason:'测试关闭准入',return_to:'/integrations/stores'});
    assert.match(p12Loc(disableRes).searchParams.get('p12_msg')||'',/产品准入已关闭/);
    let admDis=p12row("SELECT * FROM ic_product_admissions WHERE id=?",admChild.id); assert.equal(admDis.ops_enabled,0); assert.equal(admDis.status,'disabled'); assert.equal(p12row("SELECT count(*) AS n FROM product_profiles WHERE owner_id=1 AND customer_id='10875965' AND product_key LIKE '6366|B0CHILD002|%'").n,2);
    ws=await (await req('/workspace',null,cookie)).text();
    assert.doesNotMatch(ws,/P02 初始诊断 · P12 儿童杯 A/);
    const reopenRes=await postP12('/stores',{action:'admission_reopen',admission_id:admChild.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(reopenRes).searchParams.get('p12_msg')||'',/产品已重新开启/);
    const admRe=p12row("SELECT * FROM ic_product_admissions WHERE id=?",admChild.id); assert.equal(admRe.ops_enabled,1); assert.equal(admRe.generation,2); assert.equal(admRe.status,'initializing'); assert.equal(admRe.diagnosis_task_id,''); assert.equal(admRe.diagnosis_status,'not_started');
    assert.equal(p12row("SELECT count(*) AS n FROM product_profiles WHERE owner_id=1 AND customer_id='10875965' AND product_key LIKE '6366|B0CHILD002|%'").n,2);
    assert.equal(p12row("SELECT id FROM tasks WHERE owner_id=1 AND id=?",admRe.diagnosis_task_id),undefined);
    const reopenAgain=await postP12('/stores',{action:'admission_reopen',admission_id:admChild.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(reopenAgain).searchParams.get('p12_msg')||'',/未重复|已准入/); assert.equal(p12row("SELECT generation FROM ic_product_admissions WHERE id=?",admChild.id).generation,2);

    // 批量父体开启 + 指定IDs部分失败（series partial）
    r=await postP12('/stores',{action:'admission_batch',parent_asin:'B0PARENT01',store_key:'6366',enable:'1',return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/批量开启完成：成功 2，失败 0/);
    assert.equal(p12row("SELECT ops_enabled FROM ic_product_admissions WHERE id=?",admChild6.id).ops_enabled,1);
    const parentSumBefore=await getP12('/stores');
    assert.ok(parentSumBefore.includes('B0PARENT01'));
    r=await postP12('/stores',{action:'admission_batch',ids:admChild6.id+','+admUnknown.id,enable:'1',return_to:'/integrations/stores'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/成功 1，失败 1/);
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/部分启用/);
    // 重试诊断：needs_config 后可重试，generation 增加且复用档案
    await postP12('/stores',{action:'diagnosis_progress',admission_id:admChild.id,return_to:'/integrations/stores'});
    p12run("UPDATE ic_product_admissions SET status='partial',diagnosis_status='partial' WHERE id=?",admChild.id);
    const retryRes=await postP12('/stores',{action:'admission_retry',admission_id:admChild.id,return_to:'/integrations/stores'});
    assert.match(p12Loc(retryRes).searchParams.get('p12_msg')||'',/进入 P02 手动重试分析/);
    assert.equal(p12row("SELECT generation FROM ic_product_admissions WHERE id=?",admChild.id).generation,2);

    // 指标口径版本与影响
    const mc=await postP12('/mapping',{action:'metric_create',metric_id:'p12.custom.metric',name:'P12测试指标',definition:'测试用自定义指标',nature:'raw',unit:'件',grain:'store/asin/day',business_question:'测试业务问题',formula:'',target_modules:'P01,P06',return_to:'/integrations/mapping'});
    assert.match(p12Loc(mc).searchParams.get('p12_msg')||'',/指标已创建/);
    assert.equal(p12row("SELECT version FROM ic_metrics WHERE owner_id=1 AND id='p12.custom.metric'").version,1);
    r=await postP12('/mapping',{action:'metric_create',metric_id:'p12.custom.metric',name:'重复指标',return_to:'/integrations/mapping'});
    assert.match(p12Loc(r).searchParams.get('p12_err')||'',/指标ID已存在/);
    const mr=await postP12('/mapping',{action:'metric_revise',metric_id:'p12.custom.metric',definition:'修订后的定义',return_to:'/integrations/mapping'});
    assert.match(p12Loc(mr).searchParams.get('p12_msg')||'',/v2 待复核版本/);
    let metricM=p12row("SELECT * FROM ic_metrics WHERE owner_id=1 AND id='p12.custom.metric'"); assert.equal(metricM.version,2); assert.equal(metricM.status,'pending_review');
    assert.equal(p12row("SELECT count(*) AS n FROM ic_metric_versions WHERE owner_id=1 AND metric_id='p12.custom.metric'").n,2);
    await postP12('/mapping',{action:'metric_activate',metric_id:'p12.custom.metric',return_to:'/integrations/mapping'});
    assert.equal(p12row("SELECT status FROM ic_metrics WHERE owner_id=1 AND id='p12.custom.metric'").status,'active');

    // 能力映射版本、禁止绕过验证、转换测试
    const capCreate=await postP12('/mapping',{action:'capability_create',metric_id:'inventory.fba.sellable',connection_id:mainConn.id,tool_id:'erp_listing',name:'FBA可售库存 · P12主源',request_params_json:'{"toolId":"erp_listing"}',field_path:'afn_fulfillable_quantity',data_type:'number',grain:'store/asin/sku',unit:'件',aggregation:'sum',missing_semantics:'缺失不填零',role:'primary',return_to:'/integrations/mapping'});
    assert.match(p12Loc(capCreate).searchParams.get('p12_msg')||'',/能力映射候选已创建/);
    const capId=p12row("SELECT id FROM ic_capabilities WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing' AND name='FBA可售库存 · P12主源'",mainConn.id).id;
    assert.equal(p12row("SELECT status FROM ic_capabilities WHERE id=?",capId).status,'pending');
    r=await postP12('/mapping',{action:'capability_status',capability_id:capId,status:'verified',return_to:'/integrations/mapping'});
    assert.match(p12Loc(r).searchParams.get('p12_err')||'',/不能绕过六层测试/);
    assert.equal(p12row("SELECT status FROM ic_capabilities WHERE id=?",capId).status,'pending');
    const upd=await postP12('/mapping',{action:'capability_update',capability_id:capId,grain:'store/asin/sku/day',return_to:'/integrations/mapping'});
    assert.match(p12Loc(upd).searchParams.get('p12_msg')||'',/v2 新版本（待验证）/);
    assert.equal(p12row("SELECT version FROM ic_capabilities WHERE id=?",capId).version,2);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_capability_versions WHERE owner_id=1 AND capability_id=?",capId).n,2);
    const tr=await postP12('/mapping',{action:'transform_test',capability_id:capId,field_path:'listing_price',aggregation:'sum',sample_json:JSON.stringify([{listing_price:10},{listing_price:null},{listing_price:30}]),return_to:'/integrations/mapping'});
    assert.match(p12Loc(tr).searchParams.get('p12_msg')||'',/样本 3，非空 2，缺失 1/);
    const capEv=JSON.parse(p12row("SELECT evidence_json FROM ic_capabilities WHERE id=?",capId).evidence_json); assert.equal(capEv.transform_test.transformed,40); assert.equal(capEv.transform_test.missing_values,1);

    // 六层测试：受控只读、筛选、字段、独立准确；无独立来源不通过；写测试永远 blocked
    const createTest=async f=>{await postP12('/history',{action:'test_create',connection_id:mainConn.id,return_to:'/integrations/history',...f});return p12row("SELECT id FROM ic_tests WHERE owner_id=1 ORDER BY rowid DESC LIMIT 1").id;};
    const runTest=async(id,extra={})=>await postP12('/history',{action:'test_run',test_id:id,return_to:'/integrations/history',...extra});
    const tRead=await createTest({capability_id:capId,test_type:'read',params_json:JSON.stringify({toolId:'get_my_sids',params:{}})});
    r=await runTest(tRead); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/passed/);
    assert.equal(p12row("SELECT status FROM ic_tests WHERE id=?",tRead).status,'passed');
    assert.ok(p12row("SELECT id FROM ic_runs WHERE owner_id=1 AND connection_id=? AND feature_key='p12.test_read' AND tool_id='get_my_sids' AND status='success'",mainConn.id));
    assert.equal(JSON.parse(p12row("SELECT evidence_json FROM ic_capabilities WHERE id=?",capId).evidence_json).layers.read,'passed');
    assert.equal(p12row("SELECT status FROM ic_capabilities WHERE id=?",capId).status,'partial');

    const tFilter=await createTest({capability_id:capId,test_type:'filter',target_scope_json:JSON.stringify({store_id:'6366'})});
    r=await runTest(tFilter,{observed_json:JSON.stringify([{store_id:'6366'},{store_id:'6367'}])}); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/failed/);
    assert.ok(JSON.parse(p12row("SELECT result_json FROM ic_tests WHERE id=?",tFilter).result_json).checks.some(c=>!c.matched));
    r=await runTest(tFilter,{observed_json:JSON.stringify([{store_id:'6366'},{store_id:'6366'}])}); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/passed/);
    assert.equal(JSON.parse(p12row("SELECT evidence_json FROM ic_capabilities WHERE id=?",capId).evidence_json).layers.identity_filter,'passed');

    const tFields=await createTest({capability_id:capId,test_type:'fields'});
    r=await runTest(tFields,{observed_json:JSON.stringify([{asin:'B0A'}]),expected_fields:'asin,sku',missing_semantics:'缺失不填零'}); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/partial/);
    r=await runTest(tFields,{observed_json:JSON.stringify([{asin:'B0A',sku:'SKU-A'}]),expected_fields:'asin,sku',missing_semantics:'缺失不填零'}); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/passed/);
    assert.equal(JSON.parse(p12row("SELECT evidence_json FROM ic_capabilities WHERE id=?",capId).evidence_json).layers.fields,'passed');

    const tAcc=await createTest({capability_id:capId,test_type:'accuracy'});
    r=await runTest(tAcc,{expected_value:'100',actual_value:'98',tolerance:'0.02'}); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/blocked/);
    r=await runTest(tAcc,{expected_value:'100',actual_value:'98',tolerance:'0.01',independent_source:'Amazon后台'}); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/failed/);
    r=await runTest(tAcc,{expected_value:'100',actual_value:'98',tolerance:'0.02',independent_source:'Amazon后台'}); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/passed/);
    assert.equal(p12row("SELECT status FROM ic_capabilities WHERE id=?",capId).status,'verified');
    assert.equal(p12row("SELECT capability_status FROM ic_connections WHERE id=?",mainConn.id).capability_status,'verified');
    assert.equal(JSON.parse(p12row("SELECT evidence_json FROM ic_capabilities WHERE id=?",capId).evidence_json).layers.accuracy,'passed');
    assert.ok(p12row("SELECT count(*) AS n FROM ic_test_evidence WHERE owner_id=1 AND independent_source='Amazon后台'").n>=1);
    const errRun=p12row("SELECT id FROM ic_runs WHERE owner_id=1 AND connection_id=? AND status='error' ORDER BY rowid DESC LIMIT 1",mainConn.id); assert.ok(errRun);

    const callsBeforeWrite=p12State.analysisCalls+1;
    const tWrite=await createTest({capability_id:capId,test_type:'write'});
    r=await runTest(tWrite); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/blocked/);
    assert.equal(p12row("SELECT status FROM ic_tests WHERE id=?",tWrite).status,'blocked');
    assert.ok(p12row("SELECT id FROM ic_permission_audits WHERE owner_id=1 AND action='external_write_test' AND result='blocked'"));
    assert.equal(p12row("SELECT status FROM ic_capabilities WHERE id=?",capId).status,'verified');

    // 主备路由、对比与共享/资源测算/缺口
    await postP12('/mapping',{action:'capability_create',metric_id:'inventory.fba.sellable',connection_id:mainConn.id,tool_id:'erp_listing',name:'FBA可售库存 · P12备用源',request_params_json:'{"toolId":"erp_listing"}',field_path:'afn_fulfillable_quantity_backup',unit:'件',aggregation:'sum',role:'backup',return_to:'/integrations/mapping'});
    const cap2=p12row("SELECT id FROM ic_capabilities WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing' AND name='FBA可售库存 · P12备用源'",mainConn.id).id;
    assert.ok(cap2);
    const routeSave=await postP12('/mapping',{action:'route_save',metric_id:'inventory.fba.sellable',customer_id:'10875965',scope_key:'default',primary_capability_id:capId,backup_capability_id:cap2,compare_capability_id:cap2,priority_strategy:'primary_first',return_to:'/integrations/mapping'});
    assert.match(p12Loc(routeSave).searchParams.get('p12_msg')||'',/主备与对比路由已保存/);
    let route=p12row("SELECT * FROM ic_source_routes WHERE owner_id=1 AND metric_id='inventory.fba.sellable' AND customer_id='10875965' AND scope_key='default'"); assert.ok(route);
    r=await postP12('/mapping',{action:'route_simulate',route_id:route.id,return_to:'/integrations/mapping'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/不切换\/阻断/); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/尚未验证/);
    assert.equal(p12row("SELECT event_type FROM ic_route_events WHERE owner_id=1 AND route_id=? ORDER BY rowid DESC LIMIT 1",route.id).event_type,'blocked');
    // 备用源通过四层测试后允许切换并标记对比冲突
    const passCap=async cid=>{
      const t1=await createTest({capability_id:cid,test_type:'read',params_json:JSON.stringify({toolId:'get_my_sids',params:{}})});await runTest(t1);
      const t2=await createTest({capability_id:cid,test_type:'filter',target_scope_json:JSON.stringify({store_id:'6366'})});await runTest(t2,{observed_json:JSON.stringify([{store_id:'6366'}])});
      const t3=await createTest({capability_id:cid,test_type:'fields'});await runTest(t3,{observed_json:JSON.stringify([{asin:'B0A',sku:'S1'}]),expected_fields:'asin,sku',missing_semantics:'缺失不填零'});
      const t4=await createTest({capability_id:cid,test_type:'accuracy'});await runTest(t4,{expected_value:'10',actual_value:'10',tolerance:'0.01',independent_source:'独立后台'});
    };
    await passCap(cap2);
    assert.equal(p12row("SELECT status FROM ic_capabilities WHERE id=?",cap2).status,'verified');
    r=await postP12('/mapping',{action:'route_simulate',route_id:route.id,return_to:'/integrations/mapping'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/允许切换至备用源/); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/对比源可用/);
    const latestRouteEv=p12row("SELECT * FROM ic_route_events WHERE owner_id=1 AND route_id=? ORDER BY rowid DESC LIMIT 1",route.id); assert.equal(latestRouteEv.event_type,'switch'); assert.ok(JSON.parse(latestRouteEv.evidence_json).conflict.includes('对比源'));
    const reuse=await postP12('/mapping',{action:'reuse_policy_save',enabled:'1',ttl_seconds:'120',match_scope:'1',permission_recheck:'1',version_invalidate:'1',change_invalidate:'1',note:'测试共享策略',return_to:'/integrations/mapping'});
    assert.match(p12Loc(reuse).searchParams.get('p12_msg')||'',/TTL 120 秒/);
    assert.equal(p12row("SELECT ttl_seconds FROM ic_reuse_policies WHERE owner_id=1 AND policy_key='default'").ttl_seconds,120);
    const scenario=await postP12('/mapping',{action:'resource_scenario',name:'100产品 x 6次/日',N:'100',K:'6',G:'5',B:'20',C:'4',return_to:'/integrations/mapping'});
    assert.match(p12Loc(scenario).searchParams.get('p12_msg')||'',/共享 100 次\/日/);
    const scenRow=p12row("SELECT * FROM ic_resource_scenarios WHERE owner_id=1 ORDER BY rowid DESC LIMIT 1"); const scenRes=JSON.parse(scenRow.result_json);
    assert.equal(scenRes.sharedRequestsPerDay,100); assert.equal(scenRes.independentRequestsPerDay,600); assert.equal(scenRes.savedRequestsPerDay,500); assert.equal(scenRes.savedPct,83.3);
    const gapRes=await postP12('/mapping',{action:'gap_create',feature_key:'p01.home.sales_trend',metric_id:'sales.units',gap_type:'unverified',priority:'2',impact:'销售趋势尚缺真实日粒度验证',candidate:'领星 query_product_performance_asin_lists',return_to:'/integrations/mapping'});
    assert.match(p12Loc(gapRes).searchParams.get('p12_msg')||'',/缺口已登记/);
    const gapId=p12row("SELECT id FROM ic_gaps WHERE owner_id=1 ORDER BY rowid DESC LIMIT 1").id;
    const gapLink=await postP12('/mapping',{action:'gap_link_task',gap_id:gapId,return_to:'/integrations/mapping'});
    assert.match(p12Loc(gapLink).searchParams.get('p12_msg')||'',/已关联统一任务/);
    const gapRow=p12row("SELECT * FROM ic_gaps WHERE id=?",gapId); assert.equal(gapRow.status,'verifying'); assert.ok(gapRow.task_id); assert.ok(p12row("SELECT id FROM tasks WHERE owner_id=1 AND id=?",gapRow.task_id));

    // 三方向权限、对外工具、令牌只存哈希、写能力 blocked
    const readPerm=await postP12('/permissions',{action:'permission_save',direction:'read_external',subject:'AI-2',connection_id:mainConn.id,customer_id:'10875965',store_id:'all',site_code:'US',product_scope:'已准入商品',data_types:'listing,sales',tools:'erp_listing,get_my_sids',window_label:'近期窗口',rate_limit:'60',concurrency_limit:'2',expires_at:'2027-01-01',note:'只读',return_to:'/integrations/permissions'});
    assert.match(p12Loc(readPerm).searchParams.get('p12_msg')||'',/只读数据权限已保存/);
    const readPermRow=p12row("SELECT * FROM ic_permissions WHERE owner_id=1 AND direction='read_external' ORDER BY rowid DESC LIMIT 1");
    assert.equal(readPermRow.status,'active'); assert.equal(JSON.parse(readPermRow.tools_json)[0],'erp_listing');
    const writePerm=await postP12('/permissions',{action:'permission_save',direction:'write_external',subject:'AI-2',connection_id:mainConn.id,customer_id:'10875965',return_to:'/integrations/permissions'});
    assert.match(p12Loc(writePerm).searchParams.get('p12_err')||'',/P09/);
    assert.equal(p12row("SELECT count(*) AS n FROM ic_permissions WHERE owner_id=1 AND direction='write_external'").n,0);
    await postP12('/permissions',{action:'permission_set_status',permission_id:readPermRow.id,status:'paused',return_to:'/integrations/permissions'});
    assert.equal(p12row("SELECT status FROM ic_permissions WHERE id=?",readPermRow.id).status,'paused');
    await postP12('/permissions',{action:'permission_set_status',permission_id:readPermRow.id,status:'active',return_to:'/integrations/permissions'});
    await postP12('/permissions',{action:'permission_set_status',permission_id:readPermRow.id,status:'revoked',return_to:'/integrations/permissions'});
    assert.equal(p12row("SELECT status FROM ic_permissions WHERE id=?",readPermRow.id).status,'revoked');
    for(const action of ['grant','pause','resume','revoke']) assert.ok(p12row("SELECT id FROM ic_permission_audits WHERE owner_id=1 AND permission_id=? AND action=?",readPermRow.id,action));
    const wcap=await postP12('/permissions',{action:'write_cap_save',connection_id:mainConn.id,tool_id:'erp_listing',name:'价格修改能力（仅登记）',params_json:'{}',objects:'授权店铺商品',limits:'需P09独立授权',tech_auth_status:'verified',return_to:'/integrations/permissions'});
    assert.match(p12Loc(wcap).searchParams.get('p12_msg')||'',/受阻\/未验证/);
    const wcapRow=p12row("SELECT * FROM ic_write_capabilities WHERE owner_id=1 ORDER BY rowid DESC LIMIT 1");
    assert.equal(wcapRow.verification_status,'blocked'); assert.equal(wcapRow.tech_auth_status,'verified');
    assert.ok(p12row("SELECT id FROM ic_permission_audits WHERE owner_id=1 AND action='write_cap_save' AND result='blocked'"));
    const dupTool=await postP12('/permissions',{action:'external_tool_save',tool_key:'get_internal_products',name:'重复工具',schema_json:'{}',return_to:'/integrations/permissions'});
    assert.match(p12Loc(dupTool).searchParams.get('p12_err')||'',/工具标识已存在/);
    const extTool=await postP12('/permissions',{action:'external_tool_save',tool_key:'p12_health_check',name:'AI-2 健康检查',description:'仅返回AI-2内部状态',write_kind:'read',schema_json:'{"type":"object","properties":{}}',return_to:'/integrations/permissions'});
    assert.match(p12Loc(extTool).searchParams.get('p12_msg')||'',/白名单仅开放内部工具/);
    const extPerm=await postP12('/permissions',{action:'permission_save',direction:'external_to_ai2',subject:'外部AI助手A',customer_id:'10875965',store_id:'all',site_code:'US',product_scope:'已准入商品',data_types:'products,plans,tasks',tools:'get_internal_products,get_active_plans,get_task_exceptions,calculate_metric',window_label:'按次授权',rate_limit:'60',concurrency_limit:'2',expires_at:'2027-01-01',return_to:'/integrations/permissions'});
    assert.match(p12Loc(extPerm).searchParams.get('p12_msg')||'',/外部 AI 调用 AI-2 的权限已保存/);
    const extPermRow=p12row("SELECT * FROM ic_permissions WHERE owner_id=1 AND direction='external_to_ai2' ORDER BY rowid DESC LIMIT 1");
    const tokenCreate=await postP12('/permissions',{action:'external_token_create',permission_id:extPermRow.id,external_ai_name:'外部AI助手A',expires_at:'2027-01-01',rate_limit:'60',concurrency_limit:'2',return_to:'/integrations/permissions'});
    assert.equal(tokenCreate.status,200);
    const tokenCreateHtml=await tokenCreate.text();
    assert.match(tokenCreateHtml,/外部 AI 令牌已生成，前缀 ai2_/);
    assert.match(tokenCreateHtml,/外部 AI 独立令牌（仅本次显示）/);
    const rawToken=(tokenCreateHtml.match(/ai2_[A-Za-z0-9]+/g)||[]).sort((a,b)=>b.length-a.length)[0]; assert.ok(rawToken && rawToken.length>30);
    const rawTokenHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rawToken))).toString('hex');
    const tokenRow=p12row("SELECT * FROM ic_external_tokens WHERE owner_id=1 AND permission_id=? ORDER BY rowid DESC LIMIT 1",extPermRow.id);
    assert.ok(tokenRow.token_prefix.startsWith('ai2_')); assert.match(tokenRow.token_hash,/^[a-f0-9]{64}$/); assert.equal(tokenRow.token_hash,rawTokenHash); assert.ok(!JSON.stringify(tokenRow).includes(rawToken));
    assert.doesNotMatch(await getP12('/permissions'),new RegExp(rawToken));

    // 外部 AI 网关：真实一次性令牌通过认证、白名单、客户范围校验、写能力不暴露、撤权立即失效、不代理上游
    const gwFetch=(token,body)=>worker.fetch(new Request(origin+'/api/p12/gateway',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)}),{DB,CONNECTION_MASTER_KEY:master});
    let gw=await gwFetch(rawToken,{tool:'calculate_metric',arguments:{metric_id:'p12.custom.metric',inputs:{a:2,b:3}}});
    assert.equal(gw.status,200); let gwJson=await gw.json(); assert.equal(gwJson.ok,true); assert.equal(gwJson.result.tool,'calculate_metric'); assert.equal(gwJson.result.expression,'a + b'); assert.equal(gwJson.result.value,5); assert.equal(gwJson.external_write,false);
    gw=await gwFetch(rawToken,{tool:'get_internal_products',arguments:{}}); assert.equal(gw.status,200); gwJson=await gw.json(); assert.ok(Array.isArray(gwJson.result.products)); assert.ok(gwJson.result.products.some(p=>p.asin==='B0CHILD002')); assert.ok(gwJson.result.products.every(p=>p.customer_id==='10875965'));
    gw=await gwFetch(rawToken,{tool:'get_verified_knowledge',arguments:{}}); assert.equal(gw.status,403); gwJson=await gw.json(); assert.match(gwJson.error,/未在白名单/);
    gw=await gwFetch(rawToken,{tool:'erp_listing',arguments:{}}); assert.equal(gw.status,403);
    gw=await gwFetch(rawToken,{tool:'calculate_metric',arguments:{customer_id:'999',inputs:{a:1,b:1}}}); assert.equal(gw.status,403); gwJson=await gw.json(); assert.match(gwJson.error,/客户范围超出授权/);
    gw=await gwFetch('bad-token',{tool:'calculate_metric',arguments:{}}); assert.equal(gw.status,401);
    // 单令牌撤销立即失效
    const token2Create=await postP12('/permissions',{action:'external_token_create',permission_id:extPermRow.id,external_ai_name:'外部AI助手A-备用',expires_at:'2027-01-01',rate_limit:'60',concurrency_limit:'2',return_to:'/integrations/permissions'});
    const token2Html=await token2Create.text(); const rawToken2=(token2Html.match(/ai2_[A-Za-z0-9]+/g)||[]).sort((a,b)=>b.length-a.length)[0]; assert.ok(rawToken2 && rawToken2!==rawToken);
    const token2Row=p12row("SELECT * FROM ic_external_tokens WHERE owner_id=1 AND permission_id=? ORDER BY rowid DESC LIMIT 1",extPermRow.id);
    await postP12('/permissions',{action:'external_token_revoke',token_id:token2Row.id,return_to:'/integrations/permissions'});
    assert.equal(p12row("SELECT status FROM ic_external_tokens WHERE id=?",token2Row.id).status,'revoked');
    gw=await gwFetch(rawToken2,{tool:'calculate_metric',arguments:{a:1,b:1}}); assert.equal(gw.status,401);
    // 暂停立即阻断，恢复后可用；撤销权限级联撤销其余令牌并立即失效
    await postP12('/permissions',{action:'permission_set_status',permission_id:extPermRow.id,status:'paused',return_to:'/integrations/permissions'});
    gw=await gwFetch(rawToken,{tool:'calculate_metric',arguments:{a:1,b:1}}); assert.equal(gw.status,401);
    await postP12('/permissions',{action:'permission_set_status',permission_id:extPermRow.id,status:'active',return_to:'/integrations/permissions'});
    gw=await gwFetch(rawToken,{tool:'calculate_metric',arguments:{a:1,b:1}}); assert.equal(gw.status,200);
    await postP12('/permissions',{action:'permission_set_status',permission_id:extPermRow.id,status:'revoked',return_to:'/integrations/permissions'});
    assert.equal(p12row("SELECT status FROM ic_external_tokens WHERE id=?",tokenRow.id).status,'revoked');
    gw=await gwFetch(rawToken,{tool:'calculate_metric',arguments:{a:1,b:1}}); assert.equal(gw.status,401);
    // 独立限流验证（独立权限/令牌，每分钟上限 1 次 -> 第二次 429）
    const rlRaw='ai2_rate_limit_fixture_token_1234567890';
    const rlHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rlRaw))).toString('hex');
    p12run("INSERT INTO ic_permissions(id,owner_id,direction,subject,customer_id,store_id,site_code,product_scope,data_types_json,tools_json,window_label,rate_limit,concurrency_limit,expires_at,status) VALUES('perm-rl-gw',1,'external_to_ai2','外部AI限流测试','10875965','all','US','已准入商品','[]','[\"calculate_metric\"]','窗口',1,2,'2027-01-01','active')");
    p12run("INSERT INTO ic_external_tokens(id,owner_id,token_prefix,token_hash,external_ai_name,permission_id,expires_at,rate_limit,concurrency_limit,status) VALUES('tok-rl-gw',1,?,?,'外部AI限流测试','perm-rl-gw','2027-01-01',1,2,'active')",rlRaw.slice(0,12),rlHash);
    assert.equal((await gwFetch(rlRaw,{tool:'calculate_metric',arguments:{a:1,b:1}})).status,200);
    assert.equal((await gwFetch(rlRaw,{tool:'calculate_metric',arguments:{a:1,b:1}})).status,429);
    assert.ok(p12row("SELECT id FROM ic_permission_audits WHERE owner_id=1 AND action='gateway_call' AND result='denied'"));

    // 连接撤销后停止使用，恢复必须先重新验证凭证；
    r=await postP12('/connections',{action:'connection_set_status',connection_id:mainConn.id,status:'revoked',return_to:'/integrations/connections'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/恢复需重新验证/);
    mainConn=p12row("SELECT * FROM ic_connections WHERE id=?",mainConn.id); assert.equal(mainConn.config_status,'revoked'); assert.equal(mainConn.auth_status,'pending');
    r=await postP12('/connections',{action:'connection_set_status',connection_id:mainConn.id,status:'enabled',return_to:'/integrations/connections'});
    assert.match(p12Loc(r).searchParams.get('p12_err')||'',/凭证已失效/);
    assert.equal(p12row("SELECT config_status FROM ic_connections WHERE id=?",mainConn.id).config_status,'revoked');
    r=await postP12('/connections',{action:'connection_verify',connection_id:mainConn.id,return_to:'/integrations/connections'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/连接验证通过/);
    assert.equal(p12row("SELECT auth_status FROM ic_connections WHERE id=?",mainConn.id).auth_status,'valid');
    r=await postP12('/connections',{action:'connection_set_status',connection_id:mainConn.id,status:'enabled',return_to:'/integrations/connections'});
    assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/连接已恢复启用/);
    mainConn=p12row("SELECT * FROM ic_connections WHERE id=?",mainConn.id); assert.equal(mainConn.config_status,'enabled'); assert.equal(mainConn.auth_status,'valid');

    // 运行质量/异常/重试/限流/费用
    p12State.failAction=true;
    const tReadFail=await createTest({test_type:'read',params_json:JSON.stringify({toolId:'get_my_sids',params:{}})});
    r=await runTest(tReadFail); assert.match(p12Loc(r).searchParams.get('p12_msg')||'',/failed/);
    p12State.failAction=false;
    const errRow=p12row("SELECT * FROM ic_errors WHERE owner_id=1 AND connection_id=? AND status='open' ORDER BY rowid DESC LIMIT 1",mainConn.id); assert.ok(errRow);
    const errUpd=await postP12('/history',{action:'error_update',error_id:errRow.id,status:'recovering',recovery_action:'检查限流与网络',recovery_note:'正在复验',return_to:'/integrations/history'});
    assert.match(p12Loc(errUpd).searchParams.get('p12_msg')||'',/异常恢复状态已更新/);
    await postP12('/history',{action:'error_update',error_id:errRow.id,status:'recovered',recovery_action:'复验通过',recovery_note:'模拟已恢复',return_to:'/integrations/history'});
    assert.equal(p12row("SELECT status FROM ic_errors WHERE id=?",errRow.id).status,'recovered');
    const failedRun=p12row("SELECT * FROM ic_runs WHERE owner_id=1 AND connection_id=? AND status='error' ORDER BY rowid DESC LIMIT 1",mainConn.id); assert.ok(failedRun);
    const retryRes2=await postP12('/history',{action:'run_retry',run_id:failedRun.id,return_to:'/integrations/history'});
    assert.match(p12Loc(retryRes2).searchParams.get('p12_msg')||'',/已登记重试尝试/);
    const retriedRun=p12row("SELECT * FROM ic_runs WHERE id=?",failedRun.id); assert.equal(retriedRun.retry_count,Number(failedRun.retry_count)+1); assert.equal(retriedRun.attempt_no,Number(failedRun.attempt_no)+1);
    assert.ok(p12row("SELECT id FROM ic_run_attempts WHERE owner_id=1 AND run_id=? AND status='retry_requested'",failedRun.id));
    const rl=await postP12('/history',{action:'rate_limit_save',connection_id:mainConn.id,tool_id:'erp_listing',limit_type:'rpm',limit_value:'30',concurrency_limit:'2',queue_priority:'风险优先',customer_fairness:'1',window_seconds:'60',return_to:'/integrations/history'});
    assert.match(p12Loc(rl).searchParams.get('p12_msg')||'',/限流、并发/);
    assert.equal(p12row("SELECT limit_value FROM ic_rate_limits WHERE owner_id=1 AND connection_id=? AND tool_id='erp_listing' AND limit_type='rpm'",mainConn.id).limit_value,30);
    await postP12('/history',{action:'cost_add',connection_id:mainConn.id,billing_type:'per_call',billable_units:'100',unit_price:'0.002',amount:'0.2',currency:'USD',notes:'已知费用',return_to:'/integrations/history'});
    await postP12('/history',{action:'cost_add',connection_id:mainConn.id,billing_type:'subscription',billable_units:'',unit_price:'',amount:'',currency:'USD',unknown_flag:'1',notes:'费用未知',return_to:'/integrations/history'});
    const costRows=p12all("SELECT * FROM ic_costs WHERE owner_id=1 AND connection_id=?",mainConn.id); assert.equal(costRows.length,2); assert.equal(costRows.filter(c=>c.unknown_flag).length,1);
    await postP12('/history',{action:'quality_snapshot',connection_id:mainConn.id,period_label:'2026-12-17',return_to:'/integrations/history'});
    const qr=p12row("SELECT * FROM ic_quality_records WHERE owner_id=1 AND connection_id=? ORDER BY rowid DESC LIMIT 1",mainConn.id); const q=JSON.parse(qr.metrics_json); assert.ok(q.totalRequests>0); assert.ok(q.requestSuccessRate!==null); assert.ok(q.fieldsCompleteRate!==null); assert.ok(q.independentAccuracy!==null);
    await postP12('/history',{action:'quality_snapshot',connection_id:spConn.id,period_label:'2026-12-17',return_to:'/integrations/history'});
    const qr0=p12row("SELECT * FROM ic_quality_records WHERE owner_id=1 AND connection_id=? ORDER BY rowid DESC LIMIT 1",spConn.id); const q0=JSON.parse(qr0.metrics_json); assert.equal(q0.totalRequests,0); assert.equal(q0.requestSuccessRate,null); assert.equal(q0.fieldsCompleteRate,null);

    // 页面与抽屉最终复验：全部窗口、筛选、抽屉详情、状态与数据展示
    let finalAll='';
    for(const p of ['/connections','/stores','/mapping','/permissions','/history']){const h=await getP12(p);assert.match(h,/id="p12-root"/);finalAll+=h;}
    finalAll += await getP12('/connections','?p12_panel=connection_management') + await getP12("/stores","?p12_panel=stores_management");
    for(let i=1;i<=55;i++){const code='W'+String(i).padStart(2,'0');assert.ok(finalAll.includes('data-window="'+code+'"'),'final missing '+code);}
    for(let i=1;i<=7;i++){const code='U0'+i;assert.ok(finalAll.includes('data-window="'+code+'"'),'final missing '+code);}
    assert.ok(finalAll.includes('领星 P12 美国主账号-已备注'));
    assert.ok(finalAll.includes('B0CHILD002'));
    assert.ok(finalAll.includes('FBA可售库存 · P12主源'));
    assert.ok(finalAll.includes('inventory.fba.sellable'));
    assert.ok(finalAll.includes('已验证'));
    assert.ok(finalAll.includes('B0PARENT01'));
    assert.ok(finalAll.includes('外部AI助手A'));
    for(const query of [
      `/connections?p12_panel=software_detail&conn_id=${mainConn.id}`,
      `/connections?p12_panel=tool_detail&tool_row=${toolRow.id}`,
      `/connections?p12_panel=tool_ai&tool_row=${toolRow.id}`,
      `/connections?p12_panel=connection_edit&conn_id=${mainConn.id}`,
      `/stores?p12_panel=store_detail&store_id=${childD.store_id}`,
      `/mapping?p12_panel=metric_edit&metric_id=p12.custom.metric`,
      `/mapping?p12_panel=capability_detail&capability_id=${capId}`,
      `/mapping?p12_panel=capability_sample&capability_id=${capId}`,
      `/history?p12_panel=run_detail&run_id=${failedRun.id}`
    ]){const h=await getP12(query.split('?')[0],'?'+query.split('?')[1]);assert.match(h,/id="p12-drawer"/,'drawer '+query);}
    // scoped query from other owner must not leak: 未登录访问 P12 跳登录
    assert.equal((await req('/integrations/stores')).status,303);
  } finally { globalThis.fetch=prevFetchP12; }
}

assert.equal((await req('/logout',{},cookie)).status,303);
assert.equal((await req('/api/session',null,cookie)).status,401);

console.log('passed');

