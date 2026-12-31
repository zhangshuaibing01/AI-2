import {manage} from '../src/manage.mjs'
import {compareProfiles} from '../src/competitor_monitor.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {desk,context} from '../src/workbench.mjs'
import {scopeSql} from '../src/p02_diagnosis.mjs'
import {syncArchive} from '../src/archive_sync.mjs'
import {catalogFacts} from '../src/catalog_facts.mjs'

function fixture(){
 const master=Buffer.alloc(32,9).toString('base64')
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec("INSERT INTO admin(id) VALUES(1); INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,auth_status,conn_status,customer_bind) VALUES('c',1,'lingxing_mcp','fixture','enabled','valid','connected','user')")
 for(const shop of ['s1','s2'])d.prepare("INSERT INTO ic_stores(id,owner_id,customer_id,connection_id,store_key,name,marketplace_id) VALUES(?,1,'user','c',?,?,'ATVPDKIKX0DER')").run(shop,shop,shop)
 const parent='B000000001',other='B000000010'
 const add=(id,asin,shop,p,enabled=1,type='child')=>{
  d.prepare("INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_id,store_key,store_name,asin,parent_asin,product_name,identity_type,mapping_status,identity_verified) VALUES(?,1,'c',?,'user',?,?,?,?,?,?,?,'verified',1)").run(id,id,shop,shop,shop,asin,p,'title '+id,type)
  d.prepare("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,connection_name,customer_id,store_id,store_name,asin,ops_enabled,identity_verified) VALUES(?,1,?,?,'c','fixture','user',?,?,?,?,1)").run(id,id,id,shop,shop,asin,enabled)
  d.prepare("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku,source_json) VALUES(?,1,?,?,?,?)").run(id,id,asin,'sku-'+id,JSON.stringify({brand:'Test Brand',image_url:'https://m.media-amazon.com/images/I/test.jpg'}))
 }
 add('a','B000000002','s1',parent);add('b','B000000003','s1',parent)
 add('c','B000000004','s2',parent);add('d','B000000011','s1',other)
 add('solo','B000000012','s1','B000000012',1,'standalone')
 add('off','B000000009','s1',parent,0)
 const db={prepare(sql){return {bind(...args){const s=d.prepare(sql);return{first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}}}},batch:xs=>xs.map(x=>x.run())}
 const origin='https://test.invalid'
 const run=(item,body,extra='',tab=8)=>{
  const url=new URL(origin+'/workspace?tab='+tab+(item?'&item='+item:'')+extra)
  return desk({request:new Request(url,body?{method:'POST',headers:{origin},body:new URLSearchParams(body)}:{}),url,db,master,owner:1,reply:(s,n=200)=>({body:s,status:n}),redirect:location=>({status:303,location}),scopeSql})
 }
 return {run,db,d,master,origin,add,parent,other}
}

test('P03 opens from the main navigation and keeps the selected child across pages',async()=>{
 const {run}=fixture()
 const archiveLink=body=>body.match(/<aside>.*?href="([^"]+)">商品档案<\/a>/)?.[1]
 assert.equal(archiveLink((await run(null,null,'',24)).body),'/workspace?tab=8')
 for(const tab of [9,27,17,18,23,106,117,119]){
  const link=archiveLink((await run('b',null,'',tab)).body)
  assert.equal(link,'/workspace?tab=8&amp;item=b')
  const item=new URL(link.replaceAll('&amp;','&'),'https://test.invalid').searchParams.get('item')
  assert.match((await run(item)).body,/hero-asin">B000000003/)
 }
})

test('P12/P13 independent libraries share parent-scoped lists and retain P03 history',async()=>{
 const {run,db,d,origin,add,parent,other}=fixture()
 const page=(await run('a')).body
 assert.match(page,/商品档案/)
 assert.match(page,/同步基础信息/)
 assert.doesNotMatch(page,/<section id="(?:competitors|keywords)"/)
 for(const i of [1,2,5])assert.match(page,new RegExp('data-block="W0'+i+'"'))
 const nav=page.match(/<aside>[\s\S]*?<\/aside>/)[0]
 assert.equal((nav.match(/<a /g)||[]).length,57)
 assert.match(nav,/tab=43&amp;item=a">Listing 维护<\/a>/)
 for(let tab=101;tab<=120;tab++)assert.ok(nav.includes("tab="+tab))
 for(const tab of [39,40,41,42])assert.ok(nav.includes('tab='+tab))
 assert.match(nav,/tab=38[^>]*>报表上传与分析/)
 assert.match(nav,/tab=35[^>]*>库存健康/)
 assert.match(nav,/tab=25">年度目标计划<\/a>.*?>运营目标与任务<\/a>/)
 assert.match(nav,/>AI-2流程<\/a>.*?>插件对接<\/a>/)
 assert.match(nav,/>运营日历<\/a>.*?tab=20">巡检<\/a>/)
 assert.match(nav,/>商品准入<\/a><a [^>]*>商品档案<\/a><a [^>]*>关键词库<\/a>[\s\S]*?>竞品库<\/a>/)
 assert.match(nav,/class="active" aria-current="page" href="\/workspace\?tab=8&amp;item=a">商品档案<\/a>/)
 assert.equal((nav.match(/aria-current="page"/g)||[]).length,1)
 assert.match(page,/产品经营分析/)
 assert.match(nav,/<details class="analysis-menu"><summary>产品经营分析<\/summary>/)
 for(const tab of [9,27,12,28,37,29,30,31,34,21,32,36]){
  const screen=(await run('a',null,'',tab)).body
  const menu=screen.match(/<nav aria-label="产品经营分析".*?<\/nav>/)[0]
  assert.match(menu,/分析总览.*父子体运营规则.*市场与趋势.*市场竞争.*关键词竞争.*产品与内容竞争力.*销量表现.*流量结构/)
  assert.ok(menu.includes('aria-current="page" href="/workspace?tab='+tab+'&amp;product='))
  assert.match(screen,/<aside>.*<details class="analysis-menu" open>.*<\/details>.*<\/aside>/)
  assert.doesNotMatch(screen.split("<main>")[1],/analysis-menu|analysis-nav/)
 }
 assert.doesNotMatch(page,/B000000009|运营首页|运营信息输入|>经营分析<|综合诊断|任务与记录/)
 assert.match(page,/Test Brand|m.media-amazon.com/)
 assert.match((await run(null,null,'&find=sku-b')).body,/hero-asin">B000000003/)
 const tabFor=kind=>kind==='keywords'?17:18
 const library=(id,kind,extra='')=>run(id,null,extra,tabFor(kind))
 const post=(id,kind,values,generation='1')=>run(id,{kind,op:'add',values,generation},'',tabFor(kind))
 for(const [kind,title,tab] of [['keywords','关键词库',17],['competitors','竞品库',18]]){
  const screen=(await library('a',kind)).body
  assert.match(screen,new RegExp('<h1>'+title+'</h1>'))
  assert.match(screen,new RegExp('aria-current="page" href="/workspace[?]tab='+tab+'&amp;item=a">'+title))
  assert.match(screen,new RegExp('<section id="'+kind+'"'))
  assert.match(screen,/父 ASIN：B000000001/)
  assert.match(screen,/查看商品档案/)
  assert.match(screen,/tab=8&amp;item=a/)
  assert.match(screen,/tab=17&amp;item=a.*tab=18&amp;item=a/)
  assert.match(screen,/class="family-item|class="tree-item family-item"/)
  assert.doesNotMatch(screen,/<section id="basic"|class="dossier-index"|class="list-fold"|B000000009/)
  assert.doesNotMatch(screen,new RegExp('<section id="'+(kind==='keywords'?'competitors':'keywords')+'"'))
  assert.equal((screen.match(/<textarea /g)||[]).length,1)
  assert.equal((screen.match(/aria-current="true"/g)||[]).length,1)
  const legacy=await run('a',null,'&open='+kind+'&limit=50')
  assert.equal(legacy.status,303);assert.equal(new URL(origin+legacy.location).searchParams.get('tab'),String(tab))
  assert.match((await library(null,kind,'&find=sku-b')).body,/tab=8&amp;item=b/)
  const unmatched=(await library(null,kind,'&find=unmatched')).body
  assert.match(unmatched,/没有匹配的商品/);assert.doesNotMatch(unmatched,/<textarea /)
  assert.equal((await run('a',{kind:kind==='keywords'?'competitors':'keywords',op:'add',values:'B123456789',generation:'1'},'',tab)).status,409)
  assert.match((await library('off',kind)).body,/商品不可用/)
 }

 const added=await post('a','competitors','B123456789,B123456789')
 assert.equal(added.status,303);assert.match(added.location,/tab=18&item=a/)
 assert.equal((await post('b','competitors','B123456789')).status,303)
 const wordsAdded=await post('a','keywords','Camping Fixture,camping fixture,lantern')
 assert.equal(wordsAdded.status,303);assert.match(wordsAdded.location,/tab=17&item=a/)
 assert.equal(d.prepare('SELECT count(*) n FROM market_competitors').get().n,1)
 assert.equal(d.prepare('SELECT count(*) n FROM kw_keywords').get().n,2)
 assert.match((await library('b','competitors')).body,/B123456789/)
 assert.match((await library('b','keywords')).body,/camping fixture/)
 assert.doesNotMatch((await library('b','competitors')).body,/camping fixture/)
 assert.doesNotMatch((await library('b','keywords')).body,/B123456789/)
 for(const id of ['c','d','solo']){
  assert.doesNotMatch((await library(id,'competitors')).body,/B123456789/)
  assert.doesNotMatch((await library(id,'keywords')).body,/camping fixture/)
 }
 assert.match((await library('solo','keywords')).body,/归属商品：B000000012/)
 assert.equal((await post('solo','keywords','standalone keyword')).status,303)
 assert.match((await library('solo','keywords')).body,/standalone keyword/)
 assert.doesNotMatch((await library('a','keywords')).body,/standalone keyword/)
 assert.equal((await post('off','keywords','not allowed')).status,403)
 assert.equal((await post('a','keywords','not allowed','0')).status,409)
 assert.match(decodeURIComponent((await post('a','competitors','B000000003')).location),/本店铺自有商品/)
 // A copied table containing existing, new, duplicate, invalid and own ASINs must save the valid new item.
 const mixed=await post('a','competitors','| |\n| --- |\n| B123456789 |\n| B123456788 |\n| B123456788 |\n| B000000003 |\n| WRONG |')
 const receipt=new URL(origin+mixed.location).searchParams
 assert.match(receipt.get('notice'),/录入 5 项 · 新增 1 项 · 已存在 1 项 · 重复 1 项 · 自有商品 1 项 · 格式错误 1 项 · 未保存 0 项/)
 assert.match(receipt.get('notice'),/本店铺自有商品（已跳过）：B000000003/)
 assert.equal(receipt.get('notice_kind'),'competitors')
 const receiptPage=(await library('a','competitors','&notice_kind=competitors&notice='+encodeURIComponent(receipt.get('notice')))).body
 assert.match(receiptPage,/<section id="competitors"[\s\S]*?<div class="notice" role="status">录入 5 项/)
 assert.equal(d.prepare('SELECT count(*) n FROM market_competitors').get().n,2)
 const over=Array.from({length:51},(_,i)=>'T'+String(i).padStart(9,'0')).join('\n')
 assert.match(new URL(origin+(await post('a','competitors',over)).location).searchParams.get('notice'),/51 项，未写入/)
 assert.equal(d.prepare('SELECT count(*) n FROM market_competitors').get().n,2)
 const kw=d.prepare("SELECT id FROM kw_keywords WHERE normalized_key='camping fixture'").get().id
 const remove=id=>run(id,{kind:'keywords',op:'remove',generation:'1',remove_id:kw},'',17)
 await remove('c');assert.equal(d.prepare('SELECT archived FROM kw_keywords WHERE id=?').get(kw).archived,0)
 await remove('b');assert.equal(d.prepare('SELECT archived FROM kw_keywords WHERE id=?').get(kw).archived,1)
 assert.doesNotMatch((await library('a','keywords')).body,/camping fixture/)
 await post('a','keywords','camping fixture')
 assert.equal(d.prepare("SELECT count(*) n FROM kw_keywords WHERE normalized_key='camping fixture'").get().n,2)
 const scope={id:'b',generation:1,connection_name:'fixture',customer_id:'user',store_id:'s1',marketplace_id:'ATVPDKIKX0DER',parent_asin:parent,asin:'B000000003'}
 assert.deepEqual((await context(db,1,scope,'sku-b')).competitors,['B123456788','B123456789'])
 assert.deepEqual((await context(db,1,scope,'sku-b')).keywords,['camping fixture','lantern'])
 // Lingxing button scope must be the current SKU, and a revoke during acquisition must not append a result.
 const selected={id:'a',generation:1,connection_id:'c',asin:'B000000002'}
 let reads=0
 const rr=await syncArchive({db,owner:1,selected,scopeSql,refresh:async({scope,listingOnly})=>{
  assert.equal(scope.sku,'sku-a');assert.equal(scope.asin,selected.asin);assert.equal(scope.storeId,'s1');assert.equal(listingOnly,true);reads++
  return {ok:true,snapshot:{listing:{brand:'Lingxing fixture',title:'Actual listing',category:'Tools',image_url:'https://m.media-amazon.com/images/I/fixture.jpg'}}}
 }})
 assert.equal(rr.status,'partial');assert.equal(reads,1);assert.match((await run('a')).body,/Lingxing fixture/)
 assert.doesNotMatch((await run('b')).body,/Lingxing fixture/)
 const revoked=await syncArchive({db,owner:1,selected,scopeSql,refresh:async()=>{d.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a'");return {ok:true,snapshot:{listing:{brand:'should not save'}}}}})
 assert.equal(revoked.status,'failed');assert.equal(d.prepare('SELECT count(*) n FROM p03_catalog_history').get().n,1)
 // Dossier includes old report versions and all operational revisions, but denies a different shop and sibling's reports.
 d.exec("UPDATE ic_product_admissions SET ops_enabled=1 WHERE id='a'")
 const report=d.prepare("INSERT INTO chatgpt_analysis_reports(id,owner_id,request_id,admission_id,generation,connection_id,customer_id,store_id,asin,sku,period_start,period_end,report_json,evidence_json) VALUES(?,1,?,?,?,'c','user',?,?,?,'2025-01-01','2025-02-01',?,'[]')")
 report.run('r-old','request-old','a',0,'s1','B000000002','old-sku',JSON.stringify({state:'历史分析独有内容',sections:[{title:'经营历史',body:'可读报告'}]}))
 report.run('r-sibling','request-sibling','b',1,'s1','B000000003','sku-b',JSON.stringify({state:'不属于当前子体的秘密报告'}))
 report.run('r-other','request-other','c',1,'s2','B000000004','sku-c',JSON.stringify({state:'其他店铺的秘密报告'}))
 d.prepare("INSERT INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload) VALUES(1,'a',0,'old-sku','brief',1,?)").run(JSON.stringify({goal:'历史经营目标'}))
 const rPage=(await run('a',null,'&dossier=reports&record=report%3Ar-old')).body
 assert.match(rPage,/历史分析独有内容/);assert.match(rPage,/旧|old-sku/);assert.doesNotMatch(rPage,/其他店铺的秘密报告|不属于当前子体的秘密报告/)
 for(const id of ['r-other','r-sibling'])assert.match((await run('a',null,'&dossier=reports&record=report%3A'+id)).body,/该记录不存在或不属于当前商品档案/)
 const op=d.prepare("SELECT id FROM ops_journal WHERE admission_id='a' AND generation=0").get()
 assert.match((await run('a',null,'&dossier=operations&record=journal%3A'+op.id)).body,/历史经营目标/)
 const event=d.prepare("SELECT id FROM p03_product_events WHERE action='添加竞品' AND subject_asin=? AND store_id='s1' ORDER BY id LIMIT 1").get(parent)
 assert.match((await run('b',null,'&dossier=actions&record=event%3A'+event.id)).body,/B123456789/)
 assert.match((await run('c',null,'&dossier=actions&record=event%3A'+event.id)).body,/该记录不存在或不属于当前商品档案/)
 const history=d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'lingxing','daily_sales','history',unixepoch(),?,?)")
 const h=history.run(JSON.stringify({admission_id:'a',generation:0,asin:'B000000002',connection_id:'c',customer_id:'user',store_id:'s1',marketplace_id:'ATVPDKIKX0DER'}),JSON.stringify({sample:'旧数据历史独有内容'}))
 assert.match((await run('a',null,'&dossier=data&record=data%3A'+h.lastInsertRowid)).body,/旧数据历史独有内容/)
 assert.match((await run('b',null,'&dossier=data&record=data%3A'+h.lastInsertRowid)).body,/该记录不存在或不属于当前商品档案/)
 // P04 is read-only and displays only the selected current-generation SKU report.
 const p04=(query='',body)=>{const url=new URL(origin+'/workspace?tab=9'+query);return desk({request:new Request(url,body?{method:'POST',headers:{origin},body:new URLSearchParams(body)}:{}),url,db,owner:1,reply:(s,n=200)=>({body:s,status:n}),redirect:location=>({status:303,location}),scopeSql})}
 const noReport=(await run('a',null,'',16)).body
 assert.match(noReport,/<h1>数据库<\/h1>.*<h2>入库记录<\/h2>.*已入库的记录可独立查询/s)
 assert.doesNotMatch(noReport,/旧数据历史独有内容|其他店铺的秘密报告/)
 const pending=(await p04('&item=a')).body
 assert.match(pending,/等待分析结果/)
 assert.match(pending,/尚未收到读取准入商品的请求/)
 assert.match(pending,/mcp-ai2.sorilo-uk.com\/mcp/)
 d.exec("INSERT INTO chatgpt_mcp_audit(owner_id,method,tool_name,success) VALUES(1,'tools/call','ai2_list_products',1)")
 assert.match((await p04('&item=a')).body,/上次成功读取准入商品/)
 const jump=html=>new URL(html.match(/class="launch-gpt" href="([^"]+)"/)[1])
 assert.equal(jump(pending).origin,'https://chatgpt.com')
 const prompt=jump(pending).searchParams.get('q')
 assert.match(prompt,/"admission_id":"a".*"sku":"sku-a"/)
 assert.match(prompt,/ai2_save_analysis.*ai2_analysis_history/);assert.match(prompt,/diagnosis_template/)
 assert.doesNotMatch(prompt,/sku-b|sku-off/)
 assert.match(jump((await p04('&item=b')).body).searchParams.get('q'),/"sku":"sku-b"/)
 assert.match(pending,/class="pick-sku"[^>]*aria-current="true"/)
 assert.doesNotMatch(pending,/选择已准入商品|本报告尚未提供月度销量序列/)
 const search=(await p04('&item=a&find=sku-b')).body
 assert.match(search,/class="pick" id="switch" open/)
 assert.match(search,/SKU　sku-b/)
 assert.doesNotMatch(search,/SKU　sku-c|sku-off/)
 assert.match((await p04('&item=a&find=unmatched')).body,/没有匹配的已准入商品/)
 assert.doesNotMatch(pending,/历史分析独有内容|其他店铺的秘密报告/)
 report.run('r-current','request-current','a',1,'s1','B000000002','sku-a',JSON.stringify({stage:'测试成长期',state:'本期真实经营结论 <script>alert(1)</script>',next:'测试策略',gaps:'测试证据缺口',monthly:[{month:'2025-01',sales:33},{month:'2025-02',sales:0},{month:'2025-03',sales:null}],sections:[{title:'11 转化能力',body:'转化测试结论'},{title:'08 销量及异常归因',body:'销量分析测试结论\n\n| 日期 | 件数 |\n| --- | --- |\n| 2025-02-01 | 33 |'},{title:'13 利润及投入回收',body:'利润测试结果'},{title:'逐日异常表',body:'自定义补充分析'}]}))
 const sales=(await run("a",null,"&version=r-current",30)).body
 assert.doesNotMatch(sales,/class="report-strip"|id="ba-version"|归档于/)
 assert.match(sales,/<h1>销量表现<\/h1>.*2025-02 0 件.*2025-03 未提供.*销量分析测试结论/s)
 assert.doesNotMatch(sales,/利润测试结果|自定义补充分析/)
 const overview=(await p04('&item=a&sku=sku-a')).body
 assert.match(overview,/本期真实经营结论/)
 assert.equal((overview.match(/<th scope="row">/g)||[]).length,17)
 assert.match(overview,/销量表现<[/]th>.*销量分析测试结论/s)
 assert.match(overview,/盈利能力<[/]th>.*利润测试结果/s)
 assert.match(overview,/暂无 Listing 素材分析/)
 assert.match(overview,/本版报告没有执行复盘/)
 assert.equal((pending.match(/<th scope="row">/g)||[]).length,17)
 for(const [tab,name] of [[11,'销量与转化'],[31,'转化能力'],[22,'流量分析'],[32,'流量结构'],[12,'市场与趋势'],[13,'商品竞争力'],[14,'关键词分析'],[21,'广告表现'],[36,'盈利能力'],[15,'利润与库存'],[16,'数据库']]){
  const href=overview.match(new RegExp('href="(/workspace[?]tab='+tab+'&amp;product=[^"]+)"'))[1]
  const url=new URL(origin+href.replaceAll('&amp;','&'))
  assert.equal(url.searchParams.get('version'),'r-current')
  assert.deepEqual(JSON.parse(url.searchParams.get('product')),['a',1,'sku-a'])
  const screen=(await desk({request:new Request(url),url,db,owner:1,reply:s=>s,scopeSql}))
  assert.ok(screen.includes('<h1>'+name+'</h1>'))
  assert.equal(screen.includes('利润测试结果'),tab===15||tab===36)
  assert.equal(screen.includes('转化测试结论'),tab===31||tab===11)
  assert.equal(screen.includes('销量分析测试结论'),tab===11)
  assert.equal(screen.includes('自定义补充分析'),tab===11)
  assert.equal(screen.includes('测试证据缺口'),tab===16)
  if(tab===16)assert.match(screen,/<h2>入库记录<\/h2>.*<h2>报告引用<\/h2>.*测试证据缺口/s)
  if(tab===12)assert.deepEqual([...screen.matchAll(/class="market-panel"><h2>([^<]+)/g)].map(m=>m[1]),['搜索趋势','销量趋势'])
  assert.equal(screen.includes('2025-02 0 件'),tab===12)
  assert.ok(screen.includes('name="tab" value="'+tab+'"'))
  assert.doesNotMatch(screen,/历史分析独有内容|其他店铺的秘密报告/)
 }
 const diff=(await run('a',null,'',29)).body
 assert.match(diff,/class="product-panel"/)
 assert.match(diff,/<h1>产品与内容竞争力<\/h1>.*<h2>产品差异化<\/h2>.*<h2>评论与口碑<\/h2>.*<h2>Listing质量<\/h2>/s)
 for(const id of ['difference','reviews','listing'])assert.ok(overview.includes('version=r-current#'+id))
 assert.match(diff,/待补充标题/)
 assert.doesNotMatch(diff,/历史分析独有内容|其他店铺的秘密报告/)
 assert.doesNotMatch(diff,/class="report-strip"|产品优势与短板|标题差异|逐款核对|class="diff"/)
 const shown=(await p04('&item=a&sku=sku-a&view=full')).body
 assert.match(shown,/data-page="P04"/);assert.match(shown,/本期真实经营结论/);assert.match(shown,/&lt;script&gt;/)
 assert.match(shown,/历史报告 · 未按现行规范验收/);assert.match(shown,/已填写 3 \/ 15 项/);assert.match(shown,/销量分析测试结论/);assert.match(shown,/利润测试结果/);assert.match(shown,/自定义补充分析/)
 assert.match(shown,/<th scope="col">日期<\/th>/);assert.match(shown,/2025-02 0 件/);assert.match(shown,/2025-03 未提供/)
 assert.doesNotMatch(shown,/历史分析独有内容|其他店铺的秘密报告|不属于当前子体的秘密报告|<script>alert/)
 assert.match((await p04('&item=a&version=r-other')).body,/报告不可用/)
 assert.match((await p04('&item=off')).body,/该商品不可用/)
 assert.equal((await p04('&item=a',{op:'save'})).status,405)
 assert.equal(d.prepare("SELECT count(*) n FROM chatgpt_analysis_reports WHERE admission_id='a'").get().n,2)
 assert.match((await run('solo',null,'',22)).body,/暂无流量分析报告/)
 assert.match((await run('a',null,'&version=r-other',22)).body,/报告不可用/)
 assert.equal((await run('a',{op:'save'},'',22)).status,405)
 const features=[{title:answerTitle,body:'06｜产品差异化｜独立结论\n14｜评论与口碑｜买家反馈\n15｜Listing质量｜素材 <script>'},{title:'06 价格与产品差异',body:'规格细节'}]
 d.prepare("UPDATE chatgpt_analysis_reports SET report_json=json_set(report_json,'$.sections',json(?)) WHERE id='r-current'").run(JSON.stringify(features))
 const merged=(await run('a',null,'&version=r-current',29)).body
 assert.match(merged,/独立结论.*规格细节.*买家反馈.*素材 &lt;script&gt;/s)
 const splitSections=[{title:'流量结构',body:'测试流量结构结论'},{title:'附表·流量来源',body:'来源｜分值\nfixture-source｜2'},{title:'关键词需求与排名',body:'自然位置测试'},{title:'广告活动、广告组及搜索词',body:'投放建议测试'},{title:'附表·人工关键词',body:'词｜排名\nfixture-key｜3'},{title:'附表·启用投放',body:'广告组｜点击\nfixture-ad｜10'}]
 d.prepare("UPDATE chatgpt_analysis_reports SET report_json=json_set(report_json,'$.sections',json(?)) WHERE id='r-current'").run(JSON.stringify(splitSections))
 for(const tab of [14,21]){
  const url=new URL(origin+'/workspace?tab='+tab+'&item=a&version=r-current')
  const screen=await desk({request:new Request(url),url,db,owner:1,reply:s=>s,scopeSql})
  assert.match(screen,/<nav aria-label="产品经营分析".*?href="[^"]*tab=21&amp;product=[^"]*">广告表现<\/a>.*?<\/nav>/)
  assert.match(screen,/>关键词分析<\/a>/)
  assert.equal(screen.includes('自然位置测试'),tab===14)
  assert.equal(screen.includes('投放建议测试'),tab===21)
  assert.equal(screen.includes('fixture-key'),tab===14)
  assert.equal(screen.includes('fixture-ad'),tab===21)
  assert.equal(screen.includes('tab=17&amp;item=a#keywords'),tab===14)
  assert.match(screen,/id="report-filter"/)
 }
 const insertTraffic=d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(1,'lingxing','msku_periods','fixture',123,'2025-01-01','2025-01-14',?,?)")
 const sample={admission_id:'a',generation:1,connection_id:'c',customer_id:'user',store_id:'s1',asin:'B000000002',sku:'sku-a'}
 const metrics=(scope,n)=>insertTraffic.run(JSON.stringify(scope),JSON.stringify({rows:[1,8].map(i=>({grain:'store/msku/period',window:{start:i===1?'2025-01-01':'2025-01-08',end:i===1?'2025-01-07':'2025-01-14'},counts:{sessions_total:i===1?100:n,volume:0}}))})).lastInsertRowid
 const ids=[metrics(sample,140),metrics({...sample,sku:'other'},9991),metrics({...sample,generation:2},9992),metrics({...sample,store_id:'s2'},9993)]
 metrics(sample,9994)
 d.prepare("UPDATE chatgpt_analysis_reports SET evidence_json=? WHERE id='r-current'").run(JSON.stringify(ids))
 assert.match((await run("a",null,"&version=r-current",30)).body,/近 30 天销量.*近 90 天销量.*暂无逐日销量/s)
 const structure=(await run('a',null,'&version=r-current',32)).body
 assert.doesNotMatch(structure,/流量结构分析|测试流量结构结论/)
 assert.match(structure,/tf-breakdown/)
 assert.match(structure,/更新 SIF 流量/)
 assert.match(structure,/fixture-source/)
 const traffic=(await run('a',null,'&version=r-current',22)).body
 assert.match(traffic,/测试流量结构结论/)
 assert.match(traffic,/fixture-source/)
 assert.match(traffic,/前期 100 · 增加 40%/)
 assert.match(traffic,/未关联 SIF 流量数据/)
 assert.doesNotMatch(traffic,/9,99[1234]|fixture-ad|fixture-key/)
 assert.doesNotMatch((await run('a',null,'&version=r-current',11)).body,/测试流量结构结论|fixture-source/)
 assert.match((await p04('&item=a&version=r-current&view=full')).body,/测试流量结构结论/)
 // Legacy tab-8 form submissions still write to existing tables and redirect to dedicated pages.
 const legacyPost=await run('d',{kind:'keywords',op:'add',values:'legacy keyword',generation:'1'})
 assert.equal(legacyPost.status,303);assert.match(legacyPost.location,/tab=17&item=d/)
 const bulk=Array.from({length:23},(_,i)=>'fixture keyword '+i).join('\n')
 assert.equal((await post('d','keywords',bulk)).status,303)
 for(const [query,n] of [['&limit=20',20],['&limit=20&kpage=2',4],['&limit=50',24],['&limit=100',24]]){
  const html=(await library('d','keywords',query)).body
  assert.equal((html.match(/class="list-item"/g)||[]).length,n,query)
  assert.match(html,/name="tab" value="17"/)
  assert.match(html,/tab=17&amp;item=d/)
 }
 assert.match((await library('d','keywords','&limit=20&kpage=99')).body,/第 2 \/ 2 页/)
 const compBulk=Array.from({length:23},(_,i)=>'Z'+String(i).padStart(9,'0')).join('\n')
 const compPage=await post('d','competitors',compBulk)
 assert.equal(compPage.status,303);assert.match(compPage.location,/tab=18&item=d/)
 for(const [query,n] of [['&limit=20',20],['&limit=20&cpage=2',3],['&limit=50',23],['&limit=100',23]]){
  const html=(await library('d','competitors',query)).body
  assert.equal((html.match(/class="list-item"/g)||[]).length,n,query)
  assert.match(html,/name="tab" value="18"/)
  assert.match(html,/tab=18&amp;item=d/)
 }
 assert.doesNotMatch((await library('a','competitors')).body,/Z0000000/)

 assert.doesNotMatch((await library('a','keywords')).body,/legacy keyword|fixture keyword/)
 // Disable all admissions; previously entered records remain.
 d.exec('UPDATE ic_product_admissions SET ops_enabled=0')
 for(const tab of [8,17,18])assert.match((await run(null,null,'',tab)).body,/暂无已准入商品/)
 assert.equal(d.prepare('SELECT count(*) n FROM market_competitors').get().n,25)
 assert.equal(d.prepare('SELECT count(*) n FROM kw_keywords').get().n,28)
 assert.deepEqual(catalogFacts({image_url:'https://example.invalid/x',brand:'test'}),{brand:'test'})
 // P14 reads P05 in bulk and keeps manual schedules isolated and versioned.
 const calendar=(query={},body,originHeader=origin)=>{
  const url=new URL(origin+'/workspace?'+new URLSearchParams({tab:19,...query}))
  return desk({request:new Request(url,body?{method:'POST',headers:{origin:originHeader},body:new URLSearchParams(body)}:{}),url,db,owner:1,reply:(body,status=200)=>({body,status}),redirect:location=>({status:303,location}),scopeSql})
 }
 assert.match((await calendar({})).body,/暂无安排/)
 d.exec("UPDATE ic_product_admissions SET ops_enabled=1 WHERE id IN ('a','b')")
 const product=JSON.stringify(['a',1,'sku-a']),otherProduct=JSON.stringify(['b',1,'sku-b'])
 const day='2024-02-29'
 const milestone={scope:product,item:'calendar-'+crypto.randomUUID(),revision:0,title:'测试<准备>',type:'备货',start:day,due:'2024-03-01',status:'计划中',note:'<script>bad</script>'}
 assert.equal((await calendar({},milestone,'https://other.invalid')).status,403)
 assert.equal((await calendar({},{...milestone,start:'2024-03-05'})).status,400)
 assert.equal((await calendar({},{...milestone,due:'2024-02-30'})).status,400)
 assert.equal((await calendar({},{...milestone,scope:JSON.stringify(['a',0,'sku-a'])})).status,403)
 const created=await calendar({},milestone)
 assert.equal(created.status,303)
 assert.match(created.location,/day=2024-03-01/)
 assert.equal((await calendar({},milestone)).status,409)
 const weekly=(await calendar({product,day,span:'week',view:'period'})).body
 assert.match(weekly,/data-page="P14"/)
 assert.equal((weekly.match(/class="cell/g)||[]).length,7)
 assert.match(weekly,/测试&lt;准备&gt;/)
 assert.match(weekly,/准备 · 测试/)
 assert.match(weekly,/备货 · 测试/)
 assert.doesNotMatch(weekly,/<script>bad/)
 assert.doesNotMatch((await calendar({product:otherProduct,day})).body,/测试&lt;准备/)
 assert.equal((await calendar({},{...milestone,revision:1,status:'已完成',due:'2024-03-06'})).status,303)
 assert.doesNotMatch((await calendar({view:'late'})).body.split('id="agenda"')[1],/测试&lt;准备/)
 assert.match((await calendar({view:'day',day:'2024-03-06'})).body,/已完成/)
 assert.equal((await calendar({},{...milestone,scope:'',item:'calendar-'+crypto.randomUUID(),title:'全局测试'})).status,303)
 assert.match((await calendar({product:otherProduct,day})).body,/全局测试/)
 const reportData={tasks:[{title:'核对入仓',priority:'P0',due:day,criteria:'验收',reason:'测试'}],sections:[{title:'附表·阶段运营目标',body:'按期入仓｜基线｜验收｜2024-03-02｜停止｜1'}]}
 report.run('version-new','request-new','a',1,'s1','B000000002','sku-a',JSON.stringify(reportData))
 const period=(await calendar({day,product,span:'week',view:'period'})).body
 assert.match(period,/复核 · 按期入仓/)
 assert.match(period,/任务 · 核对入仓/)
 const action=period.match(/href="([^"]+)">查看任务 →/)[1].replaceAll('&amp;','&')
 const result=await calendar(Object.fromEntries(new URL(origin+action).searchParams))
 assert.match(result.body,/class="task" open id="version-new-0"/)
 assert.doesNotMatch(result.body,/已保存 · 已同步商品档案/)
 d.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a'")
 assert.equal((await calendar({product})).status,403)
 assert.doesNotMatch((await calendar({day,view:'period'})).body,/核对入仓|测试&lt;准备/)

 d.close()
})

test('P18 compares only like categories and suppresses failed, paused and missing data alerts',()=>{
 const snapshot={status:'success',monitor_status:'active',fetched_at:1,profile_json:{price:10,rank:[{categoryId:'A',rank:30}]},previous_json:{price:12,rank:[{categoryId:'B',rank:45},{categoryId:'A',rank:35}]}}
 assert.equal(compareProfiles(snapshot).bsr,5)
 assert.equal(compareProfiles(snapshot).drop,true)
 assert.equal(compareProfiles({...snapshot,previous_json:{rank:[{categoryId:'B',rank:45}]}}).bsr,null)
 assert.equal(compareProfiles({...snapshot,profile_json:{}}).drop,false)
 assert.equal(compareProfiles({...snapshot,status:'error'}).rise,false)
 assert.equal(compareProfiles({...snapshot,monitor_status:'paused'}).drop,false)
})

test('P18 manually fetches only active parent-scoped IDs, persists history and preserves failed reads',async t=>{
 const {run,db,d,master}=fixture()
 t.after(()=>d.close())
 const view=async(item='a',query='')=>(await run(item,null,query,23)).body
 assert.match(await view(),/暂无监控对象/)
 const asin='C123456789'
 await run('a',{kind:'competitors',op:'add',values:asin,generation:'1'},'',18)
 const {id}=d.prepare("SELECT id FROM market_competitors").get()
 const action=(op,item='a',extra={})=>run(item,{kind:'monitor',op,id,parent:'B000000001',generation:'1',...extra},'',23)
 assert.match(await view('b'),/C123456789/)
 assert.doesNotMatch(await view('c'),/C123456789/)
 assert.equal((await action('focus','c')).status,409)
 assert.equal((await action('pause','a',{generation:'2'})).status,409)
 assert.equal((await action('refresh','off')).status,403)
 assert.equal((await action('refresh','c')).status,409)
 assert.equal((await action('focus')).status,303)
 assert.match(await view('b','&filter=focus'),/取消重点/)
 assert.equal((await action('pause')).status,303)
 assert.match(await view('a','&filter=paused'),/恢复监控/)
 assert.equal((await action('refresh')).status,409)
 assert.equal((await action('resume')).status,303)
 assert.match(decodeURIComponent((await action('refresh')).location),/SIF.*未唯一授权/)
 const calls=[]
 t.mock.method(globalThis,'fetch',async(_,options)=>{
  const {id,method,params}=JSON.parse(options.body)
  let result={protocolVersion:'2025-06-18',capabilities:{tools:{}},tools:[{name:'market_get_asin_profile'}]}
  if(method==='tools/call'){
   calls.push(params)
   const row={asin,title:'<script>unsafe</script>',brand:'Sample',price:calls.length===1?20:17.5,star_rating:4.5,rating_num:0,bsr_list:[{category_name:'Test',rank:calls.length===1?26:23}],bought_in_past_month:'100+',img:'https://m.media-amazon.com/example'}
   result={content:[{type:'text',text:JSON.stringify({data:{country:'US',list:calls.length>2?[]:[row]}})}]}
  }
  return Response.json({jsonrpc:'2.0',id,result})
 })
 const body=new URLSearchParams({kind:'sif_mcp',op:'configure',label:'test',key:'sifmcp'+crypto.randomUUID()})
 await manage(new Request('https://test.invalid/manage',{method:'POST',body}),db,1,master,x=>x,()=>'')
 await action('refresh')
 assert.match(await view(),/首次记录/)
 await action('refresh','b')
 const html=await view('a','&filter=drop&history='+id)
 const competition=async item=>(await run(item,null,'',28)).body
 const sibling=await competition('b')
 assert.match(sibling,/\$17\.50/)
 assert.doesNotMatch(sibling,/竞品明细|查看统计口径/)
 assert.match(sibling,/C123456789/)
 assert.doesNotMatch(await competition('c'),/C123456789/)
 assert.match(html,/−\$2.50/)
 assert.match(html,/上升 3 名/)
 assert.match(html,/最近 10 次有效记录/)
 assert.doesNotMatch(html,/<script>unsafe/)
 assert.deepEqual(calls.map(x=>x.arguments.asins),[[asin],[asin]])
 await action('refresh')
 assert.doesNotMatch(await competition('a'),/C123456789/)
 const failed=await view()
 assert.match(failed,/更新失败/)
 assert.match(failed,/\$17.50/)
 assert.doesNotMatch(await view('a','&filter=rise'),/C123456789/)
 assert.equal(d.prepare("SELECT COUNT(*) n FROM mcp_permanent_history WHERE dataset='competitor_profile'").get().n,2)
 assert.equal(d.prepare("SELECT COUNT(*) n FROM p03_product_events WHERE object_type='competitor_refresh'").get().n,4)
 await run('a',{kind:'competitors',op:'remove',generation:'1',remove_id:id},'',18)
 assert.match(await view(),/暂无监控对象/)
 assert.equal((await action('refresh')).status,409)
 assert.equal(calls.length,3)
})

import {questionTable,answerTitle,questions} from '../src/operating_questions.mjs'
test('17 questions keep capacity distinct from trend and only use documented reviews',()=>{
 assert.equal(questions.map(x=>x[0]).join(','),'父子体结构,市场趋势,市场容量,市场竞争,市场份额,产品差异化,销量表现,流量结构,转化能力,关键词表现,广告表现,价格竞争力,盈利能力,评论与口碑,Listing质量,库存健康,历史运营表现')
 const html=questionTable({sections:[{title:answerTitle,body:'02｜市场趋势｜趋势内容\n03｜市场容量｜容量内容\n15｜错误维度｜不应显示'},{title:'附表·执行复盘',body:'record-id｜1｜待验证｜复核内容｜跟进'}],e:String,prose:String,urlFor:String,pages:new Proxy({},{get:()=>({title:'测试'})})})
 const rows=html.split('<tbody>')[1].split('<tr>')
 assert.match(rows[2],/趋势内容/)
 assert.doesNotMatch(rows[2],/容量内容/)
 assert.match(rows[3],/容量内容/)
 assert.match(rows[17],/复核内容/)
 assert.doesNotMatch(html,/record-id|不应显示/)
})

test('family roles preserve suggestions, isolate shop and parent, and reject stale edits',async()=>{
 const {d,run,parent}=fixture()
 const extra='&product='+encodeURIComponent(JSON.stringify(['a',1,'sku-a']))
 const edit={op:'family-role',parent,child:'b',asin:'B000000003',generation:1,revision:0,mode:'manual',role:'主推 <蓝色>'}
 const post=changes=>run(null,{...edit,...changes},extra,27)
 const page=async()=> (await run(null,null,extra,27)).body
 const overview=(await run(null,null,extra,9)).body
 assert.match(overview,/class="family-link" href="[^"]*tab=27&amp;product=/)
 assert.doesNotMatch(overview,/class="family-grid"|class="role-form"/)
 const family=(await page()).split('class="family-grid"')[1].split('</table>')[0]
 assert.match(family,/sku-b/)
 assert.doesNotMatch(family,/sku-off|sku-c|sku-d/)
 assert.equal((await post({child:'c',asin:'B000000004'})).status,409)
 assert.equal((await post({child:'d',asin:'B000000011'})).status,409)
 assert.equal((await post({child:'off',asin:'B000000009'})).status,409)
 assert.equal((await post({generation:2})).status,409)
 assert.equal((await post({role:'  '})).status,400)
 assert.equal((await post({start:'2026-02-29'})).status,400)
 assert.equal((await post({start:'2026-12-01',end:'2026-11-30'})).status,400)
 const data=new URLSearchParams({...edit,mode:'plan',goal:'目标 <测试>',channel:'WOOT'})
 data.append('channel','站外推广')
 const saved=await run(null,data,extra,27)
 assert.equal(saved.status,303)
 assert.match(saved.location,/tab=27.*#family$/)
 const sibling=(await run('b',null,'',27)).body
 assert.match(sibling,/WOOT · 站外推广/)
 assert.match(sibling,/目标 &lt;测试&gt;/)
 assert.equal((await post({})).status,409)
 assert.match((await run('b',null,'',27)).body,/主推 &lt;蓝色&gt;/)
 const sections=[{title:'附表·子体运营定位',body:parent+'｜B000000003｜1｜补充款｜测试依据\n'+parent+'｜B000000002｜2｜错误版本｜过期'}]
 d.prepare("INSERT INTO chatgpt_analysis_reports(id,owner_id,request_id,admission_id,generation,connection_id,customer_id,store_id,asin,sku,period_start,period_end,report_json,evidence_json) VALUES('r',1,'req','a',1,'c','user','s1','B000000002','sku-a','2025-01-01','2025-02-01',?,'[]')").run(JSON.stringify({sections}))
 const screen=await page()
 assert.match((await run(null,null,extra,9)).body,/class="family-link" href="[^"]*tab=27[^"]*version=r"/)
 assert.doesNotMatch(screen,/发起 ChatGPT 分析与检查连接|报表生成中|历史报告|class="report-strip"|返回产品经营分析|class="launch"/)
 assert.doesNotMatch(screen,/ChatGPT 自动生成定位|ChatGPT 建议与依据|测试依据|待安排推广方式/)
 assert.match(screen,/当前定位与阶段计划/)
 assert.match(screen,/编辑规划/)
 assert.doesNotMatch(screen,/错误版本/)
 assert.match(screen,/主推 &lt;蓝色&gt;/)
 assert.equal((await post({revision:1,mode:'auto'})).status,303)
 assert.doesNotMatch(await page(),/主推 &lt;蓝色&gt;/)
 assert.match(await page(),/补充款/)
 assert.equal(d.prepare("SELECT COUNT(*) n FROM ops_journal WHERE admission_id='b'").get().n,2)
 assert.match((await run('solo',null,'',27)).body,/当前没有父子体关系/)
 d.close()
})

test('P12 groups and batch applicability support dozens of children, exclusions, scope isolation and history',async()=>{
 const {run,db,d,origin,add,parent}=fixture()
 const family=['B000000002','B000000003']
 for(let i=0;i<58;i++){const asin='K'+String(i).padStart(9,'0');add('kwchild'+i,asin,'s1',parent);family.push(asin)}
 const post=(item,fields)=>run(item,[['kind','keywords'],['generation','1'],...Object.entries(fields).flatMap(([k,v])=>Array.isArray(v)?v.map(x=>[k,x]):[[k,String(v)]])],'',17)
 const version=()=>d.prepare("SELECT COALESCE(MAX(id),0) v FROM p03_product_events WHERE connection_id='c' AND store_id='s1' AND subject_asin=? AND object_type IN ('keyword_scope_group','keyword_scope_rule')").get(parent).v
 const save=(fields,item='a')=>post(item,{scope_version:version(),...fields})
 const receipt=r=>new URL(origin+r.location).searchParams.get('notice')
 const view=(item='a',query='')=>run(item,null,query,17)
 const names=scope=>context(db,1,{id:scope.id,generation:1,connection_id:'c',connection_name:'fixture',customer_id:'user',store_id:'s1',marketplace_id:'ATVPDKIKX0DER',parent_asin:parent,asin:scope.asin},'sku-'+scope.id)
 assert.match(receipt(await post('a',{op:'add',values:'common\nlighted\ndigital\npurple\nunknown'})),/已添加 5 项/)
 assert.deepEqual((await names({id:'b',asin:family[1]})).keywords,['common','digital','lighted','purple','unknown'])
 const ids=Object.fromEntries(d.prepare('SELECT keyword,id FROM kw_keywords').all().map(r=>[r.keyword,r.id]))
 assert.match(receipt(await save({op:'group-save',group_name:'带灯款',member:family.slice(0,35)})),/35 个子体/)
 const g=d.prepare("SELECT object_id id FROM p03_product_events WHERE object_type='keyword_scope_group' ORDER BY p03_product_events.id DESC LIMIT 1").get().id
 assert.match(receipt(await save({op:'group-save',group_name:'计数款',member:family.slice(20,45)})),/25 个子体/)
 const h=d.prepare("SELECT object_id id FROM p03_product_events WHERE object_type='keyword_scope_group' ORDER BY p03_product_events.id DESC LIMIT 1").get().id
 assert.match(receipt(await save({op:'scope-save',ids:[ids.lighted,ids.digital],mode:'targeted',group:[g,h],include:[family[59]],exclude:[family[1]]})),/2 个关键词/)
 assert.match(receipt(await save({op:'scope-save',ids:[ids.purple],mode:'targeted',include:family.slice(0,2)})),/1 个关键词/)
 assert.match(receipt(await save({op:'scope-save',ids:[ids.unknown],mode:'none'})),/1 个关键词/)
 assert.deepEqual((await names({id:'b',asin:family[1]})).keywords,['common','purple'])
 assert.deepEqual((await names({id:'a',asin:family[0]})).keywords,['common','digital','lighted','purple'])
 assert.deepEqual((await names({id:'b',asin:family[1]})).parent_keywords,['common','digital','lighted','purple','unknown'])
 let screen=(await view()).body
 assert.match(screen,/60 个已准入商品/);assert.match(screen,/分组 \+ 指定/);assert.match(screen,/45 \/ 60 个适用/);assert.match(screen,/父体通用/)
 assert.match(screen,/全选本页关键词/);assert.match(screen,/归属设置/);assert.match(screen,/批量关联 \/ 排除子体/)
 const one=(await view('a','&word='+ids.lighted)).body
 assert.match(one,/归属设置 · lighted/);assert.match(one,/name="mode"/)
 assert.match((await view('b','&for_child='+family[1])).body,/class="item-value">common/)
 assert.doesNotMatch((await view('b','&for_child='+family[1])).body,/class="item-value">(?:lighted|digital|unknown)/)
 // Newly admitted ASIN automatically receives common words, not static group selections.
 add('newChild','K999999999','s1',parent)
 assert.deepEqual((await names({id:'newChild',asin:'K999999999'})).keywords,['common'])
 // Exclusion-only operation preserves the original all/group rule; stacking then reversal.
 assert.match(receipt(await save({op:'scope-exclude',ids:[ids.common,ids.lighted],exclude:[family[0]]})),/2 个关键词/)
 assert.deepEqual((await names({id:'a',asin:family[0]})).keywords,['digital','purple'])
 assert.match(receipt(await save({op:'scope-unexclude',ids:[ids.common,ids.lighted],exclude:[family[0]]})),/2 个关键词/)
 assert.deepEqual((await names({id:'a',asin:family[0]})).keywords,['common','digital','lighted','purple'])
 // Same-parent group changes propagate; exclusions remain authoritative.
 assert.match(receipt(await save({op:'group-save',group_id:g,group_name:'带灯款',member:family.slice(0,3)})),/3 个子体/)
 const stale=version()-1
 assert.match(receipt(await post('a',{op:'scope-save',scope_version:stale,ids:[ids.common],mode:'none'})),/规则已变化/)
 const before=version()
 assert.match(receipt(await save({op:'scope-save',ids:[ids.common],mode:'targeted',include:['B000000004']})),/有效分组或子体/)
 assert.match(receipt(await save({op:'scope-save',ids:[ids.common],mode:'none'},'c')),/规则已变化|不属于当前父体/)
 assert.match(receipt(await save({op:'scope-save',ids:[ids.common,'foreign'],mode:'none'})),/不属于当前父体/)
 assert.equal(version(),before)
 assert.match(receipt(await save({op:'group-archive',group_id:g})),/已归档分组/)
 assert.match((await view()).body,/子体分组 · 1 组/)
 assert.equal(d.prepare("SELECT count(*) n FROM kw_keywords WHERE archived=0").get().n,5)
 const logs=d.prepare("SELECT count(*) n FROM p03_product_events WHERE object_type IN ('keyword_scope_rule','keyword_scope_group')").get().n
 assert.ok(logs>=10)
 const event=d.prepare("SELECT id FROM p03_product_events WHERE object_type='keyword_scope_rule' ORDER BY id LIMIT 1").get().id
 assert.match((await run('b',null,'&dossier=actions&record=event%3A'+event)).body,/设置关键词适用范围|lighted|digital/)
 assert.match((await run('c',null,'&dossier=actions&record=event%3A'+event)).body,/该记录不存在或不属于当前商品档案/)
 d.close()
})

import {competitionStats} from '../src/market_competition.mjs'
test('competition uses separate denominators, median bounds and valid zero reviews',()=>{
 const s=competitionStats([5,9,10,11,19,null].map((price,i)=>({current:{price,brand:['A','a','B'][i],reviews:i===2?0:null},price:null})))
 assert.equal(s.known,3)
 assert.equal(s.brands[0].count,2)
 assert.equal(s.price,10)
 assert.equal(s.reviews,0)
 assert.deepEqual(s.bands,[1,3,1])
 assert.equal(s.rating,null)
})

test('market purchase chart combines lower bounds with missing periods and stays within parent and store',async t=>{
 const {run,d,parent}=fixture()
 t.after(()=>d.close())
 const data={year:2025,sizes:[2,1],monthly:Array.from({length:12},(_,i)=>i===0?[[100,1],[50,1]]:[[null,0],[null,0]])}
 d.prepare("INSERT INTO p03_product_events(owner_id,connection_id,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json) VALUES(1,'c','user','s1','ATVPDKIKX0DER',?,'parent','market_purchase_snapshot','test','test',?)").run(parent,JSON.stringify(data))
 const view=async id=>(await run(id,null,'',12)).body
 const page=await view('b')
 assert.match(page,/150\+/)
 assert.match(page,/2月，无快照/)
 assert.match(page,/2\/3/)
 for(const item of ['c','d'])assert.doesNotMatch(await view(item),/class="purchase"/)
})

test('market dimensions render independently and use only current authorized family and list',async t=>{
 const {run,d,parent}=fixture()
 t.after(()=>d.close())
 const view=async item=>(await run(item,null,'',28)).body
 const empty=await view('b')
 for(const label of ['价格竞争','竞品评论数','品牌分布'])assert.ok(empty.includes(label))
 assert.doesNotMatch(empty,/垄断程度|头部集中度|竞争格局|前往竞品监控更新|暂无可用竞品数据/)
 for(const [kind,values,tab] of [['keywords','demo keyword',17],['competitors','C123456789',18]])await run('a',{kind,op:'add',values,generation:'1'},'',tab)
 const insert=d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'sif',?,'test',?,?,?)")
 const scope={customer_id:'user',store_id:'s1',connection_id:'c',admission_id:'a',generation:1,sku:'sku-a',asin:'B000000002'}
 const save=(kind,rows,time=1700000000,identity=scope)=>insert.run('live_sif_'+kind,time,JSON.stringify(identity),JSON.stringify({parent,rows}))
 save('profiles',[{asin:'C123456789',brand:'test <brand>',title:'Demo <rival> kit',reviews:42,price:18.25,bsr:[{rank:21,category:'test'}]}])
 save('profiles',[{asin:'C123456789',price:88.88}],1700100000,{...scope,generation:2})
 save('demand',[{keyword:'demo keyword',points:[{date:'2025-02-02',volume:200,clickShare:0.6,conversionShare:0},{date:'2025-01-26',volume:583}]},{keyword:'removed term',points:[{date:'2025-02-02',volume:250}]}])
 const html=await view('b')
 const kc=(await run('b',null,'',37)).body
 assert.match(kc,/demo keyword/)
 assert.match(kc,/预估回报率/)
 assert.doesNotMatch(kc,/removed term|>NaN<|>Infinity</)
 assert.doesNotMatch((await run('c',null,'',37)).body,/demo keyword/)
 const compare=async item=>(await run(item,null,'',29)).body
 assert.match(html,/18\.25/)
 assert.match(html,/test \\u003cbrand>/)
 assert.doesNotMatch(html,/竞品明细|查看统计口径/)
 assert.match(html,/C123456789 · 42 条评论/)
 assert.doesNotMatch(html,/评分中位数|评论数中位数/)
 for(const page of [empty,html])assert.doesNotMatch(page.split('<div class="competition">')[1].split('</main>')[0].replace(/<script[\s\S]*?<\/script>/g,''),/<h2>关键词竞争|查看竞争与回报 →|维护关键词 →|点击集中情况|demo keyword/)
 assert.match(kc,/60\.0%/)
 assert.match(kc,/>0\.0%</)
 assert.doesNotMatch(kc,/>583</)
 assert.doesNotMatch(html,/removed term|88\.88|>583</)
 assert.doesNotMatch(await view('c'),/18\.25|demo keyword/)
 await run('a',{kind:'monitor',op:'pause',id:d.prepare('SELECT id FROM market_competitors').get().id,parent,generation:'1'},'',23)
 const paused=await view('a')
 assert.doesNotMatch(paused,/18\.25/)
 assert.doesNotMatch(paused,/demo keyword/)
 assert.match((await run("a",null,"",37)).body,/demo keyword/)
})


test('sales compare only complete SKU windows and preserve zero baselines',async()=>{
 const {salesComparisons}=await import('../src/sales.mjs')
 const a={id:'a',generation:1,sku:'A',asin:'test',store_id:'shop',connection_id:'c',customer_id:'u'}
 const date=i=>new Date(Date.UTC(2025,0,i)).toISOString().slice(0,10)
 const record=(sku,skip)=>({scope_json:JSON.stringify({...a,sku,admission_id:a.id}),
  dataset:'amazon_order_metrics',period_start:date(1),period_end:date(60),
  payload_json:JSON.stringify({sku,asin:a.asin,granularity:'Day',
   rows:Array.from({length:60},(_,i)=>({start:date(i+1),endExclusive:date(i+2),units:i<30?0:2})).filter((_,i)=>i!==skip)})})
 const results=skip=>salesComparisons([record('B'),record('A',skip)],a,date(60))
 assert.deepEqual(results().map(x=>[x.now,x.prior]),[[60,0],[null,null]])
 assert.deepEqual(results(56).map(x=>[x.now,x.prior]),[[null,0],[null,null]])
})

test('daily curve distinguishes ASIN and SKU, breaks gaps, switches periods and retains zero',async()=>{
 const {salesPanel}=await import('../src/sales.mjs')
 const a={id:'a',generation:1,sku:'A',asin:'test',store_id:'shop',connection_id:'c',customer_id:'u'}
 const date=i=>new Date(Date.UTC(2025,0,i)).toISOString().slice(0,10)
 const records=Array.from({length:90},(_,i)=>({
  scope_json:JSON.stringify({...a,sku:undefined,admission_id:a.id}),dataset:'daily_sales',
  period_start:date(i+1),period_end:date(i+1),payload_json:JSON.stringify({sales_date:date(i+1),units:i?2:0})
 }))
 const db={prepare:()=>({bind:()=>({all:async()=>({results:records})})})}
 const panel=days=>salesPanel({db,owner:1,a,evidenceIds:[1],selected:{period_end:date(90)},q:new URLSearchParams({days}),urlFor:()=>'/workspace?tab=30'})
 const chart=await panel(90)
 assert.match(chart,/领星 · 店铺 ASIN.*60 件.*178 件.*2025-01-01 · 0 件/s)
 assert.equal(chart.match(/<circle /g).length,90)
 assert.equal((await panel(30)).match(/<circle /g).length,30)
 records.splice(35,1)
 const partial=await panel(90)
 assert.match(partial,/89 \/ 90 天/)
 assert.match(partial,/<path d="M[^"]+ M/)
 assert.doesNotMatch(partial,/178 件/)
})

test('P03 computes and journals per-SKU costs without affecting tasks or sibling products',async()=>{
 const {run,d,db}=fixture()
 d.exec("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku,fnsku) VALUES('other-sku',1,'a','B000000002','sku-x','F-TEST')")
 const values={kind:'unit-profit',op:'save',admission:'a',sku:'sku-a',revision:0,generation:1,purchase:35,freight:7,packing:0,fx:7,sale:20,commission:15,delivery:4,returns:5,promotion:1,storage:1,extra:0,wSale:18,wBuy:12,discount:5,wAds:10,profit:9999}
 const save=overrides=>run('a',{...values,...overrides})
 const r=await save()
 assert.equal(r.status,303)
 assert.match(r.location,/profitSku=sku-a&profitSaved=1#unit-profit/)
 const page=(await run('a',null,'&profitSku=sku-a&profitSaved=1')).body
 assert.match(page,/已保存本版试算/)
 assert.match(page,/data-result="profit"[^>]*>\$4.00</)
 assert.match(page,/data-result="margin"[^>]*>20.00%</)
 assert.match(page,/data-result="wProfit"[^>]*>\$3.10</)
 assert.match(page,/data-result="acos"[^>]*>25.00%</)
 assert.match(page,/data-result="breakPrice"[^>]*>\$15.00</)
 assert.match(page,/data-result="roi"[^>]*>5.00 倍</)
 assert.doesNotMatch((await run('b')).body,/data-result="profit"[^>]*>\$4.00</)
 assert.equal((await save({purchase:50})).status,409)
 assert.equal((await save({revision:2})).status,409)
 assert.equal((await save({revision:1,packing:7})).status,303)
 assert.match((await run('a')).body,/data-result="profit"[^>]*>\$3.00</)
 assert.equal((await save({sku:'sku-x',promotion:'',purchase:21})).status,303)
 const other=(await run('a',null,'&profitSku=sku-x')).body
 assert.match(other,/FNSKU F-TEST/)
 assert.match(other,/name="purchase"[^>]*value="21"/)
 assert.match(other,/data-result="profit"[^>]*>—</)
 assert.match((await run('a',null,'&dossier=actions')).body,/利润计算 · 单件毛利润 \$4.00/)
 const records=d.prepare("SELECT * FROM ops_journal WHERE item='unit-profit' ORDER BY id").all()
 assert.equal(records.length,3)
 assert.equal(JSON.parse(records[0].payload).result.profit,4)
 assert.equal((await context(db,1,{id:'a',generation:1,asin:'B000000002',parent_asin:'B000000001',connection_name:'fixture',customer_id:'user',store_id:'s1',marketplace_id:'ATVPDKIKX0DER'},'sku-a')).tasks.length,0)
 d.exec("UPDATE ic_product_admissions SET generation=2 WHERE id='a'")
 assert.match((await run('a')).body,/data-result="profit"[^>]*>—</)
 assert.equal((await save({revision:2})).status,409)
})

test('P03 validates admission, SKU, amounts, unknowns, zeroes and losses',async()=>{
 const {run,d}=fixture()
 const data={kind:'unit-profit',op:'save',admission:'a',sku:'sku-a',revision:0,generation:1,purchase:17.4,freight:5,packing:0,fx:6.68,sale:9.99,commission:15,delivery:5,returns:3,promotion:0.1,storage:0.1,extra:0}
 for(const patch of [{fx:0},{storage:-1},{returns:100.1},{commission:'NaN'},{sale:0},{wAds:101},{extra:'1e10'}])assert.equal((await run('a',{...data,...patch})).status,400)
 assert.equal((await run('a',{...data,sku:'sku-b'})).status,409)
 assert.equal((await run('a',{...data,admission:'b'})).status,409)
 assert.equal((await run('off',data)).status,403)
 assert.equal((await run('a',data,'',17)).status,409)
 assert.equal(d.prepare('SELECT COUNT(*) n FROM ops_journal').get().n,0)
 assert.equal((await run('a',data)).status,303)
 const page=(await run('a')).body
 assert.match(page,/data-result="total"[^>]*>\$10.35</)
 assert.match(page,/data-result="profit"[^>]*>\$-0.36</)
 assert.match(page,/data-result="margin"[^>]*>-3.62%</)
 assert.match(page,/data-result="roi"[^>]*>—</)
 assert.match(page,/data-result="wProfit"[^>]*>—</)
 assert.equal((await run('a',{...data,revision:1,commission:97,promotion:0})).status,303)
 assert.match((await run('a')).body,/data-result="breakPrice"[^>]*>—</)
})

test('keyword competition keeps missing economics unknown and deduplicates ASINs',async()=>{
 const {competitionRecord}=await import('../src/keyword_competition.mjs')
 const p={asin:'C123456789',total_share:0.25,organic_share:0.1,sp_share:0}
 const row=competitionRecord({top_competitors:[p,p]},15,10)
 assert.equal(row.roi,0.5)
 assert.equal(row.list.length,1)
 assert.equal(row.top10,null)
 assert.equal(competitionRecord({},null,2).roi,null)
 assert.equal(competitionRecord({},10,0).roi,null)
 assert.equal(competitionRecord({},5,10).roi,-0.5)
})

test('monitor navigation keeps admitted item and excludes disabled or cross-store siblings',async()=>{
 const {run}=fixture()
 const archive=await run('b')
 assert.match(archive.body,/tab=106&amp;item=b/)
 const monitor=await run('b',null,'',117)
 assert.equal(monitor.status,200)
 assert.match(monitor.body,/同父已准入子体 2 个/)
 assert.match(monitor.body,/selected>[^<]*sku-b/)
 assert.equal((await run('off',null,'',106)).status,403)
})

test('Listing maintenance has its own navigation, 150 stable IDs and no invented SKU recommendations',async()=>{
 const {run,d}=fixture()
 const page=await run('a',null,'',43)
 assert.equal(page.status,200)
 const nav=page.body.match(/<aside>.*?<\/aside>/s)[0]
 assert.ok(nav.indexOf('>Listing 维护</a>')<nav.indexOf('class="analysis-menu"'))
 assert.equal((page.body.match(/<details data-group=/g)||[]).length,12)
 assert.equal(new Set(Array.from(page.body.matchAll(/data-rule="(M\d\d-\d\d)"/g),x=>x[1])).size,150)
 assert.ok(page.body.includes('研究依据与适用边界 · 41 份资料'))
 assert.ok(page.body.includes('待 GPT 诊断')&&!page.body.includes('class="lm-card"'))
 assert.ok(!page.body.includes('sku-off'))
 assert.ok((await run('off',null,'',43)).body.includes('请重新选择'))
 d.exec('UPDATE ic_product_admissions SET ops_enabled=0')
 const empty=await run(null,null,'',43)
 assert.ok(empty.body.includes('尚无可用的已准入商品')&&empty.body.includes('data-rule="M12-09"'))
 d.close()
})

test('Listing import, priority order, feedback, audit trail, stale revisions and version isolation',async()=>{
 const {run,d,db}=fixture()
 const scope=JSON.stringify(['a',1,'sku-a']),url='&product='+encodeURIComponent(scope)
 const item={rule:'M11-02',priority:'P2',where:'五点',issue:'测试原文<script>bad()</script>',why:'核查依据',how:'修改建议',evidence:'测试素材',check:'复核条件'}
 const row={scene:'测试使用场景',problem:'解决问题',ours:'本品情况',peer:'对照竞品',verdict:'表达不足',evidence:'测试来源'}
 const data={admission_id:'a',sku:'sku-a',asin:'B000000002',generation:1,date:'2026-03-01',items:[item,{...item,priority:'P0',where:'标题'}],coverage:[row]}
 const save=(revision,overrides={})=>run(null,{op:'import',revision,scope,data:JSON.stringify({...data,...overrides})},url,43)
 for(const bad of [{sku:'sku-b'},{generation:2},{date:'2026-02-29'},{items:[{...item,rule:'M99-01'}]},{coverage:[{}]},{items:[{...item,how:''}]}])assert.equal((await save(0,bad)).status,400)
 const created=await save(0)
 assert.equal(created.status,303)
 assert.equal((await save(0)).status,409)
 const page=(await run(null,null,url,43)).body
 assert.ok(page.indexOf('P0 · 先修正')<page.indexOf('P2 · 可试验'))
 assert.ok(page.includes('测试使用场景')&&page.includes('对照竞品'))
 assert.ok(page.includes('测试原文&lt;script&gt;')&&!page.includes('<script>bad()'))
 const version=new URL(created.location,'https://test.invalid').searchParams.get('listing')
 assert.match(version,/^i-\d+$/)
 const scoped=url+'&listing='+version
 const step={op:'step',scope,version,index:1,revision:0,status:'处理中',note:'首轮测试',before:'旧版本',after:'新版本'}
 assert.equal((await run(null,step,scoped,43)).status,303)
 assert.equal((await run(null,step,scoped,43)).status,409)
 assert.equal((await run(null,{...step,revision:1,status:'观察中',note:'等待复核'},scoped,43)).status,303)
 assert.equal((await run('b',null,'&listing='+version,43)).status,404)
 assert.equal((await save(1,{items:[],coverage:[],gaps:'仅此版缺少实物资料'})).status,303)
 const current=(await run(null,null,url,43)).body
 assert.ok(current.includes('仅此版缺少实物资料')&&!current.includes('首轮测试'))
 const prior=(await run(null,null,scoped,43)).body
 assert.ok(prior.includes('历史版本')&&prior.includes('首轮测试')&&prior.includes('等待复核')&&prior.includes('旧版本'))
 const ctx=await context(db,1,{id:'a',generation:1},'sku-a',true)
 assert.equal(ctx.log.filter(x=>x.kind==='listing-step').length,2)
 assert.equal(ctx.tasks.length,0)
 d.exec("UPDATE ic_product_admissions SET generation=2 WHERE id='a'")
 assert.equal((await run(null,step,scoped,43)).status,409)
 assert.equal(d.prepare('SELECT count(*) n FROM ops_journal').get().n,4)
 d.close()
})

test('Listing peer entry offers only the selected parent library and saves independent competitor versions',async()=>{
 const {run,d}=fixture()
 const add=(item,values)=>run(item,{kind:'competitors',op:'add',generation:1,values},'',18)
 assert.equal((await add('a','B123456789')).status,303)
 assert.equal((await add('c','B123456788')).status,303)
 const scope=JSON.stringify(['a',1,'sku-a']),url='&product='+encodeURIComponent(scope)
 const path=url+'&materials=peer'
 const initial=(await run(null,null,path,43)).body
 assert.ok(initial.includes('B123456789 · 竞品库')&&!initial.includes('B123456788'))
 const payload={op:'material',scope,base:0,role:'peer',subject:'B123456789',title:'竞品初版',origin:'前台商品页'}
 assert.equal((await run(null,payload,path+'&peer='+payload.subject,43)).status,303)
 assert.equal((await run(null,payload,path,43)).status,409)
 assert.equal((await run(null,{...payload,subject:'B000000003'},path,43)).status,409)
 assert.equal((await run(null,{...payload,subject:'B123456780'},path,43)).status,303)
 const page=(await run(null,null,url,43)).body
 assert.ok(page.includes('竞品资料 · 2 个'))
 const id=d.prepare("SELECT min(id) id FROM mcp_permanent_history WHERE dataset='listing_material'").get().id
 assert.equal((await run(null,{...payload,base:id,title:'竞品新版'},path+'&peer='+payload.subject,43)).status,303)
 const other='&product='+encodeURIComponent(JSON.stringify(['b',1,'sku-b']))
 assert.ok((await run(null,null,other,43)).body.includes('竞品资料 · 0 个'))
 assert.equal((await run(null,null,other+'&materials=peer&peer='+payload.subject+'&input_version='+id,43)).status,404)
 const result={admission_id:'a',sku:'sku-a',asin:'B000000002',generation:1,date:'2026-03-01',items:[],gaps:'待核查',material_ids:[9999]}
 const submit=()=>run(null,{op:'import',scope,revision:0,data:JSON.stringify(result)},url,43)
 assert.equal((await submit()).status,400)
 result.material_ids=[id]
 assert.equal((await submit()).status,303)
 assert.ok((await run(null,null,url,43)).body.includes('本版引用的资料已有更新'))
 d.close()
})
