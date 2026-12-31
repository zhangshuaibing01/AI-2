import {salesPanel} from '../src/sales.mjs'
// Render the local Worker response at exact CSS viewport sizes without credentials.
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import worker from '../src/worker.mjs'
const directory=mkdtempSync(join(tmpdir(),'ai2-layout-'))
try {
 const response=await worker.fetch(new Request('https://example.invalid/login'),{})
 const src=(await response.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const sizes=[[320,568],[390,844],[768,1024],[1024,768],[1440,900]]
 const store={connection_id:'amazon-test',store_id:'store',store_name:'美国站测试店铺',remark_name:'SP-API',source_type:'amazon_api',total:1,enabled:1,parents:1}
 const ar={id:'test',generation:1,connection_id:'amazon-test',connection_name:'SP-API',customer_id:'customer',store_id:'store',store_name:store.store_name,asin:'B012345678',discovery_id:'d',product_name:'测试商品标题 · 用于多尺寸布局检查 · Long test listing title',parent_asin:'B012345679',marketplace_id:'ATVPDKIKX0DER',identity_type:'child',last_sync_at:1700000000,site_code:'US',source_type:'amazon_api'}
 const trendWords=['alpha','beta'].map((keyword,i)=>({id:'kw'+i,keyword,history_json:JSON.stringify([{date:'2026-02-01',volume:i+1},{date:'2026-02-08',volume:i+3}])}))
 const tasks=[{title:'测试任务'+ 'X'.repeat(100),priority:'P0',due:'2026-12-20',reason:'测试依据',criteria:'测试验收'}]
 const fixtureReport={tasks,stage:'生命周期分析：本测试商品处于成长期。',state:'经营结论：该报告为布局测试内容，长段落用于检验正文可读性。',next:'经营策略与复核条件。',gaps:'证据缺口测试',sections:[{title:'08 销量及异常归因',body:'销售变化测试。\n\n| 日期 | 销量 | 长文本字段 |\n| --- | --- | --- |\n| 2026-01-01 | 20 | LONG_TEST_STRING_WITHOUT_SPACES_ABCDEFGHIJKLMNOPQRSTUVWXYZ_1234567890 |'}],monthly:Array.from({length:12},(_,i)=>({month:'2026-'+String(i+1).padStart(2,'0'),sales:i===2?null:i*1234}))}
 fixtureReport.sections.push({title:'附表·人工关键词',body:'词｜排名\nfixture-key｜1\nother-key｜2'},{title:'附表·启用投放',body:'活动｜花费\nfixture-ad｜3\nother-ad｜4'})
 const windowDays={start:'2026-10-26',end:'2026-11-01'}
 const trafficFixture={asin:ar.asin,mode:'dated',window:windowDays,total:1200,overview:[{name:'自然流量',score:720,ratio:0.6},{name:'广告流量',score:480,ratio:0.4}],daily:Array.from({length:7},(_,i)=>({date:new Date(Date.parse(windowDays.start)+86400000*i).toISOString().slice(0,10),totalScore:120+i*10,nfScore:60+i*10,adScore:60}))}
 const evidence=[{dataset:'live_sif_trend',source:'sif',payload:{rows:[trafficFixture]}},{dataset:'conversion',source:'lingxing',payload:{sessions:1200,units:98,clicks:40}},{dataset:'conversion_prior',source:'lingxing',payload:{sessions:1000,units:62,clicks:20}}].map(({dataset,source,payload},i)=>({dataset,source,id:i+1,acquired_at:1700000000,scope_json:JSON.stringify({...ar,admission_id:ar.id}),payload_json:JSON.stringify(payload),period_start:i===2?'2026-10-19':windowDays.start,period_end:i===2?'2026-10-25':windowDays.end}))
 const DB={prepare:sql=>({bind:()=>({
  first:()=>sql.includes('listing_at AS at')?{at:1700000000,body:{fba_available:45,sales30:60}}:sql.includes("dataset='amazon_listing'")?{dataset:'amazon_listing',acquired_at:1700000000,payload_json:JSON.stringify({ok:true,asin:ar.asin,sku:'SAMPLE-LONG-SKU-123456789',marketplaceId:ar.marketplace_id,offers:[{type:'B2C',currency:'USD',price:19.95}]})}:sql.includes("object_type='market_purchase_snapshot'")?{details_json:JSON.stringify({year:2025,source:'测试',asOf:'2025-12-01',sizes:[3,2],monthly:Array.from({length:12},(_,i)=>i===11?[[null,0],[null,0]]:[[1200,2],[150,1]])})}:sql.startsWith('SELECT report_json,evidence_json')?{report_json:JSON.stringify(fixtureReport),evidence_json:'[1,2,3]'}:({admin_id:1,verified_at:1700000000,total:1,enabled:1}),
  all:()=>({results:sql.startsWith('SELECT id,keyword,value FROM kw_keywords')?[{id:'w1',keyword:'Example term',value:'core'},{id:'w2',keyword:'extra'.repeat(25)}]:sql.startsWith('SELECT k.*,s.metrics_json')?trendWords:sql.includes('json_group_array(DISTINCT k.sku)')?[{...ar,skus:'["sample"]',manual:'{"v":1,"role":"利润款"}'}]:sql.startsWith("SELECT id,dataset,source,scope_json,payload_json")?evidence:sql.includes("json_extract(report_json,'$.tasks')")?[{admission_id:ar.id,generation:ar.generation,sku:'SAMPLE-LONG-SKU-123456789',id:'r1',stage:'测试阶段',plan:'测试目标｜依据｜核实库存｜2026-12-21｜风险停止｜1',tasks:JSON.stringify(tasks)}]:sql.startsWith('SELECT a.id,a.generation,a.connection_id')?[ar]:sql.startsWith('SELECT k.sku,k.fnsku')?[{sku:'SAMPLE-LONG-SKU-123456789',fnsku:'',source_json:'{"brand":"Example Brand","category":"Camping","variation":"Size"}'}]:sql.startsWith('SELECT id,asin value')?[{id:'comp',value:'B012345670',title:'长标题测试竞品'}]:sql.startsWith('SELECT id,keyword value')?[{id:'kw',value:'extra long outdoor camping portable fixture test keyword'}]:sql.startsWith('SELECT id,created_at,period_start,period_end FROM chatgpt_analysis_reports')?[{id:'r1',created_at:1700000000,period_start:'2026-01-01',period_end:'2026-11-01'},{id:'r0',created_at:1699990000,period_start:'2026-01-01',period_end:'2026-10-01'}]:sql.startsWith('SELECT DISTINCT a.id')?[{...ar,sku:'SAMPLE-LONG-SKU-123456789',recent:1700000000}]:sql.includes('SELECT a.id,a.asin')?[{id:'test',asin:'B012345678',store_name:store.store_name,identity_verified:1,identity_type:'child',product_name:'测试商品标题 · 用于多尺寸布局检查',ops_enabled:1,remark_name:'SP-API',parent_asin:'B012345679',sku_count:2,external_accessible:1,config_status:'enabled',auth_status:'valid',store_auth:'valid'}]:sql.includes('SELECT c.id,c.remark_name')?[{id:'test',remark_name:'领星测试连接',source_type:'lingxing_mcp',auth_status:'valid',conn_status:'connected'},{id:'amazon-test',remark_name:'SP-API',source_type:'amazon_api',auth_status:'valid',conn_status:'connected'}]:sql.includes('SELECT DISTINCT s.connection_id')?[store]:sql.includes('SELECT a.connection_id,a.store_id,max(a.store_name)')?[store]:sql.includes('group_key,count(*)')?[{group_key:'parent:B012345679',total:1,enabled:1}]:[]})
 })})}
 const system=await worker.fetch(new Request('https://example.invalid/workspace?tab=6',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 const admin=(await system.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const getAdmission=async query=>{
  const r=await worker.fetch(new Request('https://example.invalid/workspace?tab=7&source=amazon-test'+query,{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
  assert.equal(r.status,200)
  return r.text()
 }
 const initial=await getAdmission('')
 assert.match(initial,/class="shop-node"/)
 assert.doesNotMatch(initial,/B012345678|B012345679|role="switch"|class="parent-node"/)
 const shop=await getAdmission('&open_connection=amazon-test&open_store=store')
 assert.match(shop,/B012345679/)
 assert.doesNotMatch(shop,/B012345678|role="switch"/)
 const expanded=await getAdmission('&open_connection=amazon-test&open_store=store&open_parent=parent%3AB012345679')
 assert.match(expanded,/B012345678/)
 const admission=expanded.replaceAll('&','&amp;').replaceAll('"','&quot;')
 const archiveResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=8',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(archiveResponse.status,200)
 const archive=await archiveResponse.text()
 assert.match(archive,/data-page="P03"/)
 for(const i of [1,2,5,6])assert.ok(archive.includes('data-block="W0'+i+'"'))
 assert.doesNotMatch(archive,/<section id="(?:keywords|competitors)"/)
 const archiveDoc=archive.replaceAll('&','&amp;').replaceAll('"','&quot;')
 const sample={brand:'Example',price:14.99,rank:[{rank:23,category:'Example category'}],salesTier:'100+',reviews:256,rating:4.3}
 const competitor={id:'comp',asin:'B012345670',title:'长标题测试竞品 '+'LONG'.repeat(40),brand:'Example',monitor_status:'active',watch_level:'focus',status:'success',profile_json:JSON.stringify(sample),previous_json:JSON.stringify({...sample,price:18}),fetched_at:1700000000,previous_at:1699000000}
 const monitorDB={prepare:sql=>sql.includes('previous_json')?{bind:()=>({all:()=>({results:[competitor]})})}:DB.prepare(sql)}
 const libraries=[]
 for(const tab of [17,18,23]){
  const res=await worker.fetch(new Request('https://example.invalid/workspace?tab='+tab,{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:monitorDB})
  assert.equal(res.status,200)
  libraries.push([tab,(await res.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')])
 }

 const analysisResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=9&view=full',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(analysisResponse.status,200)
 const analysis=await analysisResponse.text()
 assert.match(analysis,/data-page="P04"/)
 assert.match(analysis,/已填写 1 \/ 15 项/)
 const responseView=await worker.fetch(new Request('https://example.invalid/workspace?tab=120',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(responseView.status,200)
 const responseDoc=(await responseView.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const topics=[]
 for(const tab of [9,37,36,35,34,27,28,29,30,31,32,11,22,12,13,14,21,15,16]){
  const res=await worker.fetch(new Request('https://example.invalid/workspace?tab='+tab,{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:tab===28?monitorDB:DB})
  assert.equal(res.status,200)
  topics.push([tab,(await res.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')])
 }
 const analysisDoc=analysis.replaceAll('&','&amp;').replaceAll('"','&quot;')
 const goalResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=10',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(goalResponse.status,200)
 const goalDoc=(await goalResponse.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const calendarResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=19&day=2026-12-20&view=period&create=1',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(calendarResponse.status,200)
 const calendarDoc=(await calendarResponse.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const inspectionRun={id:1,job:'deadlines',trigger_type:'scheduled',state:'warning',started:1700000000,finished:1700000001,summary:'逾期 1 项',details:JSON.stringify(['测试节点'+'X'.repeat(200)])}
 const inspectionDB={prepare:sql=>sql.includes('inspection_')?{bind:()=>({
  first:()=>inspectionRun,all:()=>({results:sql.startsWith('SELECT * FROM inspection_runs')?[inspectionRun]:[]})
 })}:DB.prepare(sql)}
 const catalogResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=20',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:inspectionDB})
 assert.equal(catalogResponse.status,200)
 const inspectionCatalogDoc=(await catalogResponse.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const patrol=await worker.fetch(new Request('https://example.invalid/workspace?tab=20&view=runs',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:inspectionDB})
 assert.equal(patrol.status,200)
 const patrolDoc=(await patrol.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const refResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=26',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(refResponse.status,200)
 const refDoc=(await refResponse.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const flowResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=24',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(flowResponse.status,200)
 const flowDoc=(await flowResponse.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const annualDB={prepare:sql=>sql.startsWith('SELECT revision,payload FROM ops_journal')?{bind:()=>({
  first:()=>({revision:1,payload:JSON.stringify({target:{units:12000,sales:35000000,profit:5600000},fixed:{},actual:{'2024-01-01':{units:210,sales:710000,profit:100000}}})})
 })}:DB.prepare(sql)}
 const annualDocs=[]
 for(const suffix of ['','&month=1&edit=actual','&edit=targets']){
  const res=await worker.fetch(new Request('https://example.invalid/workspace?tab=25&year=2024'+suffix,{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:annualDB})
  assert.equal(res.status,200)
  annualDocs.push((await res.text()).replaceAll('&','&amp;').replaceAll('"','&quot;'))
 }
 // Exercise the actual draft route with a rolling twelve-month fixture.
 const clock=new Date(),recent=Array.from({length:12},(_,i)=>({
  month:new Date(Date.UTC(clock.getUTCFullYear(),clock.getUTCMonth()-12+i,1)).toISOString().slice(0,7),sales:60+i
 }))
 const draftDB={prepare:sql=>{
  if(sql.includes('FROM sessions')||sql.startsWith('SELECT DISTINCT a.id'))return DB.prepare(sql)
  const inputs={purchase:7,packing:0,freight:0,fx:7,sale:15,commission:10,returns:0,promotion:1,delivery:1,storage:1,extra:0}
  return {bind:()=>({all:()=>({results:[]}),first:()=>sql.includes("item='unit-profit'")?{revision:1,payload:JSON.stringify({asin:ar.asin,inputs})}:
   sql.startsWith('SELECT id,report_json,evidence_json,period_end')?{id:'test',report_json:JSON.stringify({monthly:recent}),period_end:recent.at(-1).month+'-28',evidence_json:'[]'}:null})}
 }}
 const proposed=await worker.fetch(new Request('https://example.invalid/workspace?tab=25&edit=suggest',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:draftDB})
 assert.equal(proposed.status,200)
 const budget=await proposed.text()
 assert.match(budget,/确认采用草案/)
 annualDocs.push(budget.replaceAll('&','&amp;').replaceAll('"','&quot;'))
 const paceQuery=new URLSearchParams({tab:19,product:JSON.stringify([ar.id,ar.generation,'SAMPLE-LONG-SKU-123456789']),plan:1,date:new Date(Date.now()+90*86400000).toISOString().slice(0,10)})
 const pace=await worker.fetch(new Request('https://example.invalid/workspace?'+paceQuery,{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:draftDB})
 assert.equal(pace.status,200)
 const paceDoc=(await pace.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const salesItem={id:'sales-demo',generation:1,connection_id:'demo',customer_id:'sample',store_id:'shop',sku:'example',asin:'example'}
 const samples=Array.from({length:7},(_,i)=>{
  const date='2025-12-'+(21+i)
  return {dataset:'daily_sales',period_start:date,period_end:date,scope_json:JSON.stringify({...salesItem,sku:undefined,admission_id:salesItem.id}),payload_json:JSON.stringify({sales_date:date,units:i%2})}
 })
 const salesDb={prepare:()=>({bind:()=>({all:async()=>({results:samples})})})}
 const dailyDoc=('<!doctype html><meta charset=utf-8>'+await salesPanel({db:salesDb,a:salesItem,owner:1,evidenceIds:[1],selected:{period_end:'2025-12-27'},q:new URLSearchParams(),urlFor:()=>'/'})).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const listingData={items:[{rule:'M01-03',priority:'P0',where:'标题',issue:'测试原文'+'X'.repeat(120),why:'核查依据',how:'测试修改',evidence:'示例',check:'验收',evidence_id:1}],coverage:[{scene:'场景',problem:'问题',ours:'本品',peer:'X'.repeat(120),verdict:'对比',evidence:'示例',evidence_id:1}]}
 const listingDB={prepare:sql=>{
  if(sql.includes('FROM sessions')||sql.startsWith('SELECT DISTINCT a.id'))return DB.prepare(sql)
  return {bind:()=>({all:()=>({results:sql.includes('FROM chatgpt_analysis_reports')?[{vid:'r-layout',created_at:1700000000,stamp:'2026-11-01'}]:[]}),first:()=>sql.includes('r.evidence_json')?{body:JSON.stringify(listingData),evidence_json:'[1]'}:null})}
 }}
 const listingResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=43',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:listingDB})
 assert.equal(listingResponse.status,200)
 const listingDoc=(await listingResponse.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 assert.ok(listingDoc.includes('核查依据')&&listingDoc.includes('测试修改')&&listingDoc.includes('lm-vs'))
 const editors=[]
 for(const role of ['self','peer']){
  const r=await worker.fetch(new Request('https://example.invalid/workspace?tab=43&materials='+role,{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB:listingDB})
  assert.equal(r.status,200)
  editors.push([role,(await r.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')])
 }
 const page=join(directory,'check.html')
 writeFileSync(page,`<!doctype html><meta charset=utf-8><title>checking</title>
 ${sizes.map(([w,h])=>`<iframe width="${w}" height="${h}" srcdoc="${src}"></iframe>`).join('')}
 ${editors.flatMap(([role,doc])=>sizes.map(([w,h])=>`<iframe data-listing-form="${role}" width="${w}" height="${h}" srcdoc="${doc}"></iframe>`)).join('')}
 ${sizes.map(([w,h])=>`<iframe data-listing width="${w}" height="${h}" srcdoc="${listingDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-daily width="${w}" height="${h}" srcdoc="${dailyDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-flow width="${w}" height="${h}" srcdoc="${flowDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-reference width="${w}" height="${h}" srcdoc="${refDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-admin width="${w}" height="${h}" srcdoc="${admin}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-admission width="${w}" height="${h}" srcdoc="${admission}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-archive width="${w}" height="${h}" srcdoc="${archiveDoc}"></iframe>`).join('')}
 ${topics.flatMap(([tab,doc])=>sizes.map(([w,h])=>`<iframe data-topic="${tab}" width="${w}" height="${h}" srcdoc="${doc}"></iframe>`)).join('')}
 ${libraries.flatMap(([tab,doc])=>sizes.map(([w,h])=>`<iframe data-library="${tab}" width="${w}" height="${h}" srcdoc="${doc}"></iframe>`)).join('')}
 ${sizes.map(([w,h])=>`<iframe data-analysis width="${w}" height="${h}" srcdoc="${analysisDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-response width="${w}" height="${h}" srcdoc="${responseDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-goals width="${w}" height="${h}" srcdoc="${goalDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-pace width="${w}" height="${h}" srcdoc="${paceDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-calendar width="${w}" height="${h}" srcdoc="${calendarDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-inspection-catalog width="${w}" height="${h}" srcdoc="${inspectionCatalogDoc}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-patrol width="${w}" height="${h}" srcdoc="${patrolDoc}"></iframe>`).join('')}
 ${annualDocs.flatMap((doc,i)=>sizes.map(([w,h])=>`<iframe data-annual="${i}" width="${w}" height="${h}" srcdoc="${doc}"></iframe>`)).join('')}
 <script>window.onload=()=>{
 const errors=[]
 for(const frame of document.querySelectorAll('iframe')){
  const d=frame.contentDocument, w=+frame.width, h=+frame.height
  if(frame.hasAttribute('data-listing-form')){
   const entry=d.querySelector('#lm-entry')
   if(!entry||entry.querySelectorAll('textarea[data-content]').length!==18||!entry.querySelector('[type=file]')||!!d.querySelector('#lm-peer-picker')!==(frame.dataset.listingForm==='peer'))errors.push(w+' listing fields')
   for(const details of entry.querySelectorAll('details'))details.open=true
   if(d.documentElement.scrollWidth>w||entry.scrollWidth>entry.clientWidth+1)errors.push(w+' listing form overflow '+frame.dataset.listingForm)
   continue
  }
  if(frame.hasAttribute('data-listing')){
   const search=d.querySelector('#lm-search')
   if(!search||d.querySelectorAll('#lm-inputs a').length<2||d.querySelectorAll('[data-rule]').length!==150||d.querySelectorAll('[data-group]').length!==12||d.querySelectorAll('.lm-triple>div').length!==3||d.documentElement.scrollWidth>w)errors.push(w+' listing page')
   d.querySelector('[data-jump]').click()
   d.querySelector('#lm-ask').open=true
   d.querySelector('.lm-card details').open=true
   if(!d.querySelector('#M01-03').open||d.documentElement.scrollWidth>w)errors.push(w+' listing open or overflow')
   search.value='M11-02'
   search.dispatchEvent(new frame.contentWindow.Event('input'))
   if(d.querySelectorAll('[data-rule]:not([hidden])').length!==1||!d.querySelector('#M11-02').closest('[data-group]').open)errors.push(w+' listing search')
   d.querySelector('[data-show="已完成"]').click()
   if(d.querySelector('#lm-no-items').hidden)errors.push(w+' listing status toggle')
   continue
  }
  if(frame.hasAttribute('data-daily')){
   const plot=d.querySelector('.daily-scroll'),slider=d.querySelector('.daily-nav input')
   if(!plot||!slider||plot.scrollLeft<=0||plot.querySelectorAll('[data-date]').length!==90||plot.querySelectorAll('circle').length!==7||d.documentElement.scrollWidth>w){
    errors.push(w+' sales curve initial position or overflow')
    continue
   }
   slider.value='0'
   slider.dispatchEvent(new frame.contentWindow.Event('input'))
   if(plot.scrollLeft!==0)errors.push(w+' sales slider start')
   d.querySelector('.daily-nav button:last-child').click()
   if(plot.scrollLeft!==66)errors.push(w+' sales single day step')
   slider.value=slider.max
   slider.dispatchEvent(new frame.contentWindow.Event('input'))
   if(plot.scrollLeft+plot.clientWidth<plot.scrollWidth-1)errors.push(w+' sales slider end')
   continue
  }
  if(d.querySelector('aside a[aria-current]')){
   const guide=d.querySelector('#ai-help'),launch=d.querySelector('#guide-launch')
   if(!launch||!guide){errors.push(w+' missing help '+d.title);continue}
   if(w===390||w===1440){
    launch.click()
    if(!guide.open||!['为什么有此页面','数据来源','判断依据'].every(t=>guide.textContent.includes(t))||guide.scrollWidth>guide.clientWidth)errors.push(w+' page help '+d.title)
    guide.close()
    const field=d.querySelector('label .field-guide,th .field-guide,dt .field-guide,.field-guide')
    if(!field)errors.push(w+' no field help '+d.title)
    else{
     field.click()
     if(!guide.open||!guide.textContent.includes('字段规则'))errors.push(w+' field help '+d.title)
     guide.querySelector('.guide-home').click()
     if(!guide.textContent.includes('为什么有此页面'))errors.push(w+' help return '+d.title)
     guide.querySelector('.guide-close').click()
     if(guide.open)errors.push(w+' help close '+d.title)
    }
   }
  }
  if(frame.hasAttribute('data-annual')){
   if(d.querySelector('aside [aria-current=page]')?.textContent!=='年度目标计划'||d.documentElement.scrollWidth>w)errors.push(w+' P20 view '+frame.dataset.annual+' missing or overflow '+d.documentElement.scrollWidth)
   if(frame.dataset.annual==='0'&&(d.querySelector('.ap-sheet')?.querySelectorAll('thead a').length!==12||d.querySelector('.ap-sheet')?.querySelectorAll('tbody tr').length!==8||d.querySelectorAll('.ap-cards b').length!==4))errors.push(w+' P20 missing month totals')
   if(frame.dataset.annual==='3'&&(d.querySelectorAll('.ap-season i').length!==12||!d.querySelector('input[name=accept]')))errors.push(w+' P20 draft missing')
   if(frame.dataset.annual==='2'&&d.querySelectorAll('.ap-sheet input').length!==48)errors.push(w+' P20 missing target or history fields')
   if(frame.dataset.annual!=='1'){
    const wrap=d.querySelector('.ap-scroll'),label=wrap.querySelector('tbody th'),left=label.getBoundingClientRect().left
    wrap.scrollLeft=250
    if(Math.abs(left-label.getBoundingClientRect().left)>1||wrap.scrollWidth<=wrap.clientWidth&&w<700)errors.push(w+' P20 row labels or mobile scroll')
   }
   if(frame.dataset.annual==='1'&&d.querySelectorAll('.ap-entry input').length!==15)errors.push(w+' P20 missing actuals')
   continue
  }
  if(frame.hasAttribute('data-reference')){
   if(d.querySelector('aside [aria-current=page]')?.textContent!=='数据对照表'||!d.querySelector('.ref tbody tr')||d.documentElement.scrollWidth>w)errors.push(w+' P21 missing or overflow')
   for(const el of d.querySelectorAll('.ref input:not([type=hidden]),.ref select,.ref button,.ref a,.ref summary')){
    const r=el.getBoundingClientRect()
    if(r.height<44||r.left<0||r.right>w)errors.push(w+' P21 clipped control '+el.tagName)
   }
   continue
  }
  if(frame.hasAttribute('data-flow')){
   const steps=[...d.querySelectorAll('.wf-step')]
   if(d.querySelector('aside [aria-current=page]')?.textContent!=='AI-2流程'||steps.length!==24||d.querySelector('.workflow form')||d.documentElement.scrollWidth>w)errors.push(w+' P19 flow missing or overflow')
   if(steps.some((s,i)=>s.id!=='step-'+String(i+1).padStart(2,'0')))errors.push(w+' P19 wrong step order')
   if(steps.some(s=>s.getBoundingClientRect().width<150)||[...d.querySelectorAll('.wf-links a')].some(a=>a.getBoundingClientRect().height<44))errors.push(w+' P19 controls clipped')
   if(!d.querySelector('.wf-return a[href="#step-07"]'))errors.push(w+' P19 loop missing')
   continue
  }
  if(frame.hasAttribute('data-inspection-catalog')){
   const tasks=d.querySelectorAll('[data-task]')
   if(tasks.length!==55||d.querySelectorAll('.ic-block').length!==10||!d.querySelector('.ic-tabs a[href*="view=runs"]')||d.querySelectorAll('.ic-plan [role=switch][aria-checked=false]').length!==55||d.querySelectorAll('.ic-plan select').length!==55||d.querySelector('.ic-group[open]'))errors.push(w+' inspection catalog')
   if(d.documentElement.scrollWidth>w)errors.push(w+' inspection catalog overflow')
   const groups=d.querySelectorAll('.ic-group')
   groups[0].querySelector('summary').click()
   if(!groups[0].open||groups[1].open)errors.push(w+' independent group expansion')
   groups[0].querySelector('summary').click()
   if(groups[0].open)errors.push(w+' group collapse')
   for(const group of groups)group.open=true
   for(const t of tasks)t.open=true
   if(d.documentElement.scrollWidth>w)errors.push(w+' expanded inspection overflow')
   for(const el of d.querySelectorAll('.ic-catalog input:not([type=hidden]),.ic-catalog select,.ic-catalog button,.ic-catalog summary,.ic-counts a')){
    const r=el.getBoundingClientRect()
    if(r.height<44||r.right>w+1||r.left<0)errors.push(w+' clipped catalog '+el.tagName)
   }
   continue
  }
  if(frame.hasAttribute('data-response')){
   if(d.querySelectorAll('aside .response-menu[open] a').length!==20||d.querySelectorAll('.respond [data-monitor]').length!==8||!d.querySelector('.respond form[method=post]')||d.documentElement.scrollWidth>w)errors.push(w+' monitor layout or navigation')
   continue
  }
  if(frame.hasAttribute('data-patrol')){
   if(d.querySelector('aside [aria-current=page]')?.textContent!=='巡检'||d.querySelectorAll('.patrol .job').length!==2||!d.querySelector('.record'))errors.push(w+' missing patrol')
   for(const x of d.querySelectorAll('.patrol details'))x.open=true
   if(d.documentElement.scrollWidth>w)errors.push(w+' patrol overflow')
   for(const el of d.querySelectorAll('.patrol button,.patrol select,.patrol summary')){
    const rect=el.getBoundingClientRect(),panel=el.closest('section').getBoundingClientRect()
    if(rect.height<44||rect.right>panel.right||rect.left<panel.left)errors.push(w+' patrol clipped '+el.tagName)
   }
   continue
  }
  if(frame.hasAttribute('data-pace')){
   if(d.querySelectorAll('.pace-month').length!==12||d.querySelectorAll('.pace-step').length!==8||!d.querySelector('.pace [name=token]'))errors.push(w+' missing cadence plan')
   if(d.documentElement.scrollWidth>w)errors.push(w+' cadence plan overflow')
   continue
  }
  if(frame.hasAttribute('data-calendar')){
   if(d.querySelector('aside [aria-current=page]')?.textContent!=='运营日历'||d.querySelectorAll('.oc .cell').length!==35||!d.querySelector('.oc .task')||!d.querySelector('.oc .editor'))errors.push(w+' missing P14')
   if(d.documentElement.scrollWidth>w)errors.push(w+' P14 overflow')
   continue
  }
  if(frame.hasAttribute('data-goals')){
   if(!d.querySelector('.go .plan .objective')||!d.querySelector('.go .task')||d.querySelector('aside [aria-current=page]')?.textContent!=='运营目标与任务')errors.push(w+' missing P05')
   for(const x of d.querySelectorAll('.go details'))x.open=true
   if(d.documentElement.scrollWidth>w)errors.push(w+' P05 overflow')
   continue
  }
  if(frame.hasAttribute('data-topic')){
   const tab=frame.dataset.topic
   if(tab==='9'){
    const rows=d.querySelectorAll('.qa > table > tbody > tr')
    if(rows.length!==17||d.querySelectorAll('.qa > table > thead th').length!==3)errors.push(w+' P04 table')
    if(!rows[0].querySelector('a[href*="tab=27"]')||d.querySelector('.family-grid'))errors.push(w+' planning link')
    rows[6].querySelector('summary').click()
    if(!rows[6].querySelector('details').open||d.querySelector('.qa').scrollWidth>d.querySelector('.qa').clientWidth+1)errors.push(w+' P04 table overflow')
   }
   if(tab==='36'&&!d.querySelector('#profit'))errors.push(w+' missing profit panel')
   if(tab==='35'&&(!d.querySelector('#stock-health button')||!d.querySelector('#stock-health output')?.textContent.includes('29 件')))errors.push(w+' inventory planner')
   if(tab==='37'){
    const trigger=d.querySelector('#kc button[aria-controls]')
    if(!trigger)errors.push(w+' missing competition')
    else{
     trigger.click()
     if(d.querySelector('#kc input[type=number]')||!d.querySelector('#kc .advice')||!d.querySelector('#kc-table').textContent.includes('待接入数据')||trigger.getAttribute('aria-expanded')!=='true')errors.push(w+' keyword screening')
    }
   }
   if(tab==='34'){
    const filter=d.querySelector('#kw-state')
    if(!filter||!d.querySelector('#kw-update input[value="refreshRanks"]'))errors.push(w+' missing keyword performance')
    else{
     filter.value='核心词'
     filter.dispatchEvent(new frame.contentWindow.Event('change'))
     if(d.querySelector('#kw-count').textContent!=='共 1 个词')errors.push(w+' keyword filter')
    }
   }
   if(tab==='29'&&(d.querySelectorAll('.product-topic').length!==3||!d.querySelector('.product-panel')||d.querySelector('.diff,.report-strip')))errors.push(w+' unexpected differentiation layout')
   if(tab==='28'){
    const mix=d.querySelector('#mc-distribution')
    if(!mix.querySelector('.graph rect')||!mix.querySelector('.graph polyline'))errors.push(w+' missing concentration graph')
    if(mix.querySelector('.period,.age,.new-only,[data-key=parent],[data-key=sales],[data-key=revenue]')||mix.querySelectorAll('[data-key]').length!==4)errors.push(w+' unexpected concentration controls')
    mix.querySelector('.import').open=true
    mix.querySelector('textarea').value=['月份','ASIN','卖家','购买量下限'].join(String.fromCharCode(9))+String.fromCharCode(10)+['2025-02','B012345670','Demo','51'].join(String.fromCharCode(9))
    mix.querySelector('.apply').click()
    if(!mix.querySelector('.info').textContent.includes('Demo'))errors.push(w+' seller distribution')
    mix.querySelector('[data-key="floor"]').click()
    if(!mix.querySelector('.info').textContent.includes('51'))errors.push(w+' purchase floor distribution')
    const map=d.querySelector('.price-map'),home=map.querySelector('.bin.home'),frame=map.querySelector('.viewport').getBoundingClientRect()
    if(!home?.querySelector('mark')||home.getBoundingClientRect().right>frame.right+1||!map.querySelector('svg'))errors.push(w+' price chart')
    if([...d.querySelectorAll('.competition summary')].some(el=>/竞品明细|查看统计口径/.test(el.textContent)))errors.push(w+' obsolete market details')
    if(map.querySelector('.band-detail,input')||d.querySelector('.competition').textContent.includes('价格分布与变化'))errors.push(w+' obsolete price detail')
   }
   if(tab==='27'){
    d.querySelector('.family-grid summary')?.click()
    const family=d.querySelector('.family-grid')
    if(!family||!family.querySelector('.role-form')||family.scrollWidth>family.clientWidth+1||family.getBoundingClientRect().left<0)errors.push(w+' family overflow')
   }
   if(tab==='32'){
    if(!d.querySelector('#tf-sif .tf-wide svg')||!d.querySelector('#tf-update button')||d.querySelector('#tf-sessions'))errors.push(w+' traffic structure')
    for(const x of d.querySelectorAll('.traffic details'))x.open=true
   }
   if(tab==='22'){
    if(!d.querySelector('.traffic svg')||!d.querySelector('.tf-cards')||!d.querySelector('[name="sessions"]'))errors.push(w+' missing traffic')
    for(const x of d.querySelectorAll('.traffic details'))x.open=true
   }
   if(tab==='14'||tab==='21'){
    const filter=d.querySelector('#report-filter')
    filter.value='fixture-'
    filter.dispatchEvent(new frame.contentWindow.Event('input'))
    if(d.querySelectorAll('.report-tables tr:not([hidden]) td').length!==2)errors.push(w+' filter failed '+tab)
   }
   if(d.querySelectorAll('aside a').length!==57||!d.querySelector('aside > a[href*="tab=43"]')||!d.querySelector('aside a[href*="tab=38"]')||d.querySelector('aside [aria-current=page]')?.textContent!==(tab==='9'?'分析总览':d.querySelector('h1')?.textContent))errors.push(w+' wrong navigation '+tab)
   const menu=d.querySelector('aside details.analysis-menu'),inside=['9','27','12','28','37','29','30','31','34','21','32','36','35'].includes(tab)
   if(!menu||menu.open!==inside||d.querySelector('main .analysis-menu,main .analysis-nav')||menu.querySelectorAll('a').length!==17||[39,40,41,42].some(t=>!menu.querySelector('a[href*="tab='+t+'"]'))||inside&&!menu.querySelector('[aria-current=page][href*="tab='+tab+'"]'))errors.push(w+' sidebar analysis menu '+tab)
   else{
    menu.querySelector('summary').click()
    if(menu.open===inside||d.documentElement.scrollWidth>w)errors.push(w+' analysis toggle '+tab)
    menu.querySelector('summary').click()
   }
   if(d.documentElement.scrollWidth>w||d.querySelector(tab==='35'?'form[method=post]:not(#stock-health form)':tab==='32'?'form[method=post]:not(#tf-update)':tab==='34'?'form[method=post]:not(#kw-update)':tab==='27'?'form[method=post]:not(.role-form)':'form[method=post]'))errors.push(w+' overflow or unsafe action '+tab)
   if(tab==='12'){
    if(d.querySelectorAll('.purchase-point').length!==12||!d.querySelector('.purchase-point .empty'))errors.push(w+' missing purchase bars')
    d.querySelector('.purchase summary')?.click()
    if(d.documentElement.scrollWidth>w)errors.push(w+' purchase overflow')
    const graph=d.querySelector('#search-line'),pick=graph.querySelector('select'),out=graph.querySelector('output')
    if(!pick.options[0].textContent.includes('全部关键词汇总')||!out.textContent.includes('合计 7 次')||!graph.querySelector('canvas').clientWidth)errors.push(w+' missing search total '+out.textContent)
    pick.selectedIndex=1
    pick.dispatchEvent(new frame.contentWindow.Event('change'))
    if(!out.textContent.includes('3 次')||out.textContent.includes('合计'))errors.push(w+' wrong individual search volume')
    pick.selectedIndex=0
    pick.dispatchEvent(new frame.contentWindow.Event('change'))
   }
   if(tab==='12'&&([...d.querySelectorAll('.market-panel > h2')].map(h=>h.textContent).join('|')!=='搜索趋势|销量趋势'||d.querySelectorAll('.market-panel .ba-chart-col').length!==12))errors.push(w+' wrong market panels or missing monthly sales')
   if(d.querySelectorAll('.ba-analysis-grid .ba-dimension').length!==({9:0,37:0,36:1,35:0,34:0,27:0,28:0,29:0,30:1,31:1,11:2,22:1,32:0,12:0,13:2,14:1,21:1,15:2,16:0})[tab])errors.push(w+' dimensions '+tab)
   continue
  }
  if(frame.hasAttribute('data-analysis')){
   if(d.querySelector('aside [aria-current=page]')?.textContent!=='分析总览'||d.querySelectorAll('[data-block]').length!==5)errors.push(w+' missing P04')
   if(d.querySelectorAll('.ba-analysis-grid .ba-dimension').length!==15||d.querySelectorAll('.ba-group').length!==6||d.querySelectorAll('.ba-chart-col').length!==12)errors.push(w+' missing template dimensions or months')
   if(d.querySelectorAll('.ba-analysis-grid details[open]').length||d.querySelector('form[method=post]'))errors.push(w+' P04 should be read only and collapsed')
   if(d.documentElement.scrollWidth>w)errors.push(w+' P04 overflow')
   const launch=d.querySelector('.launch')
   launch.querySelector('details:not(.gateway-check) summary').click()
   if(!launch.querySelector('details:not(.gateway-check)').open||!launch.querySelector('a.launch-gpt')||d.documentElement.scrollWidth>w)errors.push(w+' GPT layout')
   const pick=d.querySelector('.pick')
   if(!pick||pick.open||d.querySelector('.ba-product-title').getBoundingClientRect().top<pick.querySelector('summary').getBoundingClientRect().bottom-1)errors.push(w+' product header overlap')
   pick.querySelector('summary').click()
   if(!pick.open||!pick.querySelector('.pick-sku[aria-current]')||d.documentElement.scrollWidth>w)errors.push(w+' picker layout')
   const covered=d.querySelector('.ba-dimension .ba-preview')?.closest('details')
   covered?.querySelector('summary').click()
   if(!covered?.open||d.documentElement.scrollWidth>w)errors.push(w+' P04 expanded overflow')
   for(const el of d.querySelectorAll('.ba button,.ba select,.ba summary,.ba-link')){
    const rect=el.getBoundingClientRect(), panel=el.closest('section')?.getBoundingClientRect()
    if(rect.height<44||panel&&(rect.left<panel.left-1||rect.right>panel.right+1))errors.push(w+' P04 small or clipped '+el.tagName)
   }
   continue
  }
  if(frame.hasAttribute('data-archive')||frame.hasAttribute('data-library')){
   const library=frame.dataset.library,nav=d.querySelector('aside'),links=[...nav.querySelectorAll('a')].map(a=>a.textContent)
   if(links.length!==57||links.slice(0,10).join('|')!=='AI-2流程|数据对照表|插件对接|商品准入|商品档案|关键词库|竞品库|竞品监控|报表上传与分析|Listing 维护')errors.push(w+' wrong library navigation')
   if(library==='23'){
    if(nav.querySelector('[aria-current=page]')?.textContent!=='竞品监控'||!d.querySelector('.mw-values')||!d.querySelector('.mw button[value=refresh]')||d.querySelector('textarea'))errors.push(w+' monitor layout')
   }else if(library){
    const kind=library==='17'?'keywords':'competitors',other=library==='17'?'competitors':'keywords',title=library==='17'?'关键词库':'竞品库'
    if(nav.querySelector('[aria-current=page]')?.textContent!==title||d.querySelector('h1')?.textContent!==title||!d.querySelector('#'+kind)||d.querySelector('#'+other))errors.push(w+' wrong library '+library)
    if(d.querySelectorAll('.archive textarea').length!==1||d.querySelector('.archive textarea').getBoundingClientRect().height<44||!d.querySelector('.archive .family-item[aria-current=true]')||!d.querySelector('.archive-actions a[href*="tab=8&"]'))errors.push(w+' missing library tools '+library)
    if(d.querySelector('.sync-button,.dossier-index,.list-fold'))errors.push(w+' unrelated archive controls '+library)
    if(library==='17'){
     const group=d.querySelector('#kw-groups'),batch=d.querySelector('#kw-batch'),all=d.querySelector('[data-kw-all-words]')
     if(!group||!batch||!all||group.open||batch.open||!d.querySelector('select[name=for_child]'))errors.push(w+' missing keyword scope controls')
     if(group&&batch){group.open=true;batch.open=true}
     if(all){all.click();if(![...d.querySelectorAll('[data-kw-word]')].every(x=>x.checked))errors.push(w+' keyword select all failed');all.click()}
     const picker=group?.querySelector('[data-kw-picker]')
     if(picker){picker.querySelector('[data-kw-all]').click();if(![...picker.querySelectorAll('input[type=checkbox]')].every(x=>x.checked))errors.push(w+' child select all failed')}
    }

   }else{
    if(nav.querySelector('[aria-current=page]')?.textContent!=='商品档案'||d.querySelectorAll('[data-block]').length!==4)errors.push(w+' missing archive detail')
    const calc=d.querySelector('#unit-profit')
    if(!calc||!calc.querySelector('input[name=purchase]')||!calc.querySelector('input[name=freight]'))errors.push(w+' missing profit calculator')
    else{
     calc.querySelector('details').open=true
     for(const [name,n] of Object.entries({purchase:35,freight:7,fx:7,sale:20,delivery:4,returns:5,commission:15,promotion:1,storage:1,extra:0,wSale:18,wBuy:12})){
      const input=calc.querySelector('input[name='+name+']')
      input.value=n
      input.dispatchEvent(new Event('input',{bubbles:true}))
      if(input.getBoundingClientRect().height<44)errors.push(w+' profit input '+name)
     }
     if(calc.querySelector('[data-result=profit]').textContent!=='$4.00'||calc.querySelector('[data-result=margin]').textContent!=='20.00%')errors.push(w+' profit live preview')
    }
    const dossier=d.querySelector('[data-block=W05]'),basic=d.querySelector('[data-block=W02]')
    if(!dossier||dossier.querySelectorAll('.dossier-link').length!==6)errors.push(w+' missing dossier categories')
    if(w===1440&&dossier.getBoundingClientRect().left<=basic.getBoundingClientRect().left)errors.push(w+' dossier not to right')
    if(d.querySelector('.list-card')||!d.querySelector('.sync-button'))errors.push(w+' archive detail sync missing')
   }
   if(d.documentElement.scrollWidth>w)errors.push(w+' archive/library overflow '+library)
   for(const el of d.querySelectorAll('.archive button,.archive textarea,.archive select,.archive input[type=search],.archive summary')){
    const r=el.getBoundingClientRect(),panel=el.closest('section')?.getBoundingClientRect()
    if(el.getClientRects().length&&(r.height<44||panel&&(r.right>panel.right+1||r.left<panel.left-1)))errors.push(w+' archive/library control clipped or too small: '+el.tagName+' '+el.textContent.slice(0,10))
   }
   continue
  }
  if(frame.hasAttribute('data-admission')){
   const sw=d.querySelector('[role=switch]'),search=d.querySelector('input[type=search]')
   if(d.querySelectorAll('.tree-toggle[aria-expanded=true]').length!==2||!d.querySelector('.tree-child'))errors.push(w+' missing tree branches')
   if(!sw||!search||!d.querySelector('[name=seller]')||!d.querySelector('.source-picker select')||d.querySelector('[data-page=P02] h1')?.textContent!=='商品准入')errors.push(w+' missing admission')
   if(d.documentElement.scrollWidth>w)errors.push(w+' admission overflow')
   const panel=d.querySelector('.catalog').getBoundingClientRect()
   const sourcePanel=d.querySelector('.source-panel').getBoundingClientRect()
   for(const el of d.querySelectorAll('.source-panel button,.source-panel select,.source-panel input:not([type=hidden])')){
    const r=el.getBoundingClientRect();if(r.right>sourcePanel.right+1||r.left<sourcePanel.left-1)errors.push(w+' source control clipped')
   }
   for(const el of d.querySelectorAll('.catalog button,.catalog select,.catalog input:not([type=hidden]),.catalog a')){
    const r=el.getBoundingClientRect()
    if(r.right>panel.right+1||r.left<panel.left-1)errors.push(w+' admission control clipped')
   }
   if([...d.querySelectorAll('.tree-toggle')].some(a=>a.getBoundingClientRect().height<44))errors.push(w+' tree control too small')
   if(sw?.getBoundingClientRect().height<44||search?.getBoundingClientRect().height<44||d.querySelector('[name=seller]')?.getBoundingClientRect().height<44)errors.push(w+' admission controls too small')
   continue
  }
  if(frame.hasAttribute('data-admin')){
   if(d.querySelectorAll('.tile').length!==5||!d.querySelector('aside svg'))errors.push(w+' missing data source')
   for(const el of d.querySelectorAll('details'))el.open=true
   if(d.documentElement.scrollWidth>w)errors.push(w+' admin overflow')
   continue
  }
  const rect=s=>d.querySelector(s).getBoundingClientRect()
  const button=rect('.enter'),input=rect('input')
  if(d.documentElement.scrollWidth>w)errors.push(w+' overflow')
  if(input.width<135||input.height<44||input.bottom>button.top)errors.push(w+' input')
  if(button.height<44||button.bottom>h||button.right>w||button.bottom>rect('footer').top)errors.push(w+' button')
  if(d.elementFromPoint(button.x+10,button.y+20)?.closest('button')!==d.querySelector('.enter'))errors.push(w+' covered')
  d.querySelector('#toggle').click()
  if(d.querySelector('input').type!=='text')errors.push(w+' toggle')
  d.querySelector('#toggle').click()
 }
 document.title=errors.join(', ')||'layout passed'
}</script>`)
 const rendered=execFileSync(process.env.CHROME_BIN||'google-chrome',['--headless',...(process.env.CHROME_NO_SANDBOX?['--no-sandbox']:[]),'--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+directory+'/chrome','--dump-dom',pathToFileURL(page).href],{encoding:'utf8',timeout:30000,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']})
 const result=rendered.match(/<title>([^<]*)<\/title>/)?.[1]
 assert.equal(result,'layout passed')
 console.log(result,sizes)
}finally{rmSync(directory,{recursive:true,force:true,maxRetries:3})}
