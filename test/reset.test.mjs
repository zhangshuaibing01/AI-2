import {diagnosisTitles,expectedMonths} from "../src/diagnosis_contract.mjs";
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {pbkdf2Sync} from 'node:crypto'
import app from '../src/worker.mjs'
import {syncLingxingProducts} from '../src/integration_core.mjs'
test('clean database / login / manual discovery / admission / manual lists',async t=>{
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync('schema.sql','utf8'))
 const DB={prepare(sql){return{bind(...a){const s=db.prepare(sql);return{first:()=>s.get(...a),all:()=>({results:s.all(...a)}),run:()=>({meta:s.run(...a)})}}}},batch:x=>x.map(r=>r.run())}
 const password=crypto.randomUUID()
 db.prepare("INSERT INTO admin(id,salt,verifier) VALUES(1,'salt',?)").run(pbkdf2Sync(password,'salt',100000,32,'sha256').toString('hex'))
 db.exec("INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,auth_status,conn_status,customer_bind) VALUES('id',1,'lingxing_mcp','fixture','enabled','valid','connected','user')")
 const origin='https://test.invalid'
 let cookie=''
 const req=(p,body)=>app.fetch(new Request(origin+p,{headers:{origin,cookie},method:body?'POST':'GET',body:body&&new URLSearchParams(body)}),{DB})
 assert.equal((await req('/workspace')).status,303)
 const login=await req('/login',{password})
 cookie=login.headers.get('set-cookie').split(';')[0]
 const home=await (await req('/workspace')).text()
 assert.match(home,/<h1>插件对接<\/h1>/)
 assert.doesNotMatch(home,/同步领星商品|系统管理/)
 assert.equal((home.match(/class="tile"/g)||[]).length,4)
 assert.match(home,/data-block="W04"/)
 assert.match(await (await req('/workspace?tab=7')).text(),/暂无可准入商品/)
 assert.equal((await req('/workspace?tab=6&view=products')).headers.get('location'),'/workspace?tab=7')
 assert.equal((await req('/knowledge')).status,404)
 t.mock.method(globalThis,'fetch',async(u,opt)=>{
  const {id,method,params}=JSON.parse(opt.body)
  const list=params?.arguments?.toolId==='get_my_sids'?[{id:'s',country_code:'US',name:'test'}]:[{store_id:'s',principal_uids:'user',asin:'B012345678',parent_asin:'B012345679',msku:'test-sku'}]
  return Response.json({id,jsonrpc:'2.0',result:method==='initialize'?{protocolVersion:'2025-03-26',capabilities:{tools:{}}}:{content:[{type:'text',text:JSON.stringify({data:{list,total:1}})}]}})
 })
 const r=await syncLingxingProducts(DB,1,db.prepare('SELECT * FROM ic_connections').get(),{address:origin,key:'fixture'})
 assert.equal(r.ok,true,r.error)
 const a=db.prepare('SELECT * FROM ic_product_admissions').get()
 assert.equal(a.ops_enabled,0)
 const storeBranch='open_connection='+encodeURIComponent(a.connection_id)+'&open_store='+encodeURIComponent(a.store_id)
 const parentBranch=storeBranch+'&open_parent=parent%3AB012345679'
 const catalog='/workspace?tab=7'
 const available=await (await req(catalog+'&find=test-sku')).text()
 assert.match(available,/<h1>商品准入<\/h1>/)
 assert.match(available,/class="shop-node"/)
 assert.match(available,/aria-expanded="false"/)
 assert.doesNotMatch(available,/B012345678|B012345679|role="switch"|class="parent-node"/)
 const shopOpen=await (await req(catalog+'&'+storeBranch+'&find=test-sku')).text()
 assert.match(shopOpen,/B012345679/)
 assert.doesNotMatch(shopOpen,/B012345678|role="switch"/)
 const parentOpen=await (await req(catalog+'&'+parentBranch+'&find=test-sku')).text()
 assert.match(parentOpen,/B012345678/)
 assert.match(parentOpen,/aria-checked="false"/)
 assert.doesNotMatch(parentOpen,/class="tile"/)
 const openedUrl=(await req('/manage',{op:'on',id:a.id,find:'test-sku',limit:'50',open_connection:a.connection_id,open_store:a.store_id,open_parent:'parent:B012345679'})).headers.get('location')
 assert.match(openedUrl,/^\/workspace\?tab=7&find=test-sku.*limit=50/)
 assert.match(openedUrl,/open_parent=parent%3AB012345679/)
 assert.match(await (await req(openedUrl)).text(),/aria-checked="true"/)
 assert.match(await (await req(catalog+'&'+parentBranch+'&status=on')).text(),/aria-checked="true"/)
 assert.doesNotMatch(await (await req(catalog+'&'+parentBranch+'&status=off')).text(),/aria-checked="true"/)
 assert.match(await (await req('/workspace?tab=7&find=unmatched')).text(),/没有匹配的商品/)
 assert.match(await (await req('/workspace?tab=6&product=stale')).text(),/<h1>插件对接<\/h1>/)
 assert.match(await (await req('/workspace?tab=7&product=stale')).text(),/<h1>商品准入<\/h1>/)
 const url='/workspace?tab=2&product='+encodeURIComponent(JSON.stringify([a.id,a.generation,'test-sku']))
 assert.match(await (await req(url)).text(),/父体共享清单/)
 for(let op of ['words','competitors','remove_words','remove_competitors']){
  assert.equal((await req(url,{op,asins:'B098765432',keywords:'summer'})).status,303,op)
  const body=await (await req(url)).text()
  assert.equal(body.includes(op.endsWith('words')?'summer':'B098765432'),!op.startsWith('remove'))
 }
 const secret=crypto.randomUUID()
 const call=async(action,extra={})=> (await app.fetch(new Request(origin+'/api/internal/chatgpt-mcp',{method:'POST',headers:{'X-AI2-Gateway-Secret':secret},body:JSON.stringify({action,admission_id:a.id,sku:'test-sku',...extra})}),{DB,MCP_GATEWAY_SECRET:secret})).json()
 const operating=await call('operating_context');assert.equal(operating.asin,'B012345678');assert.match(operating.diagnosis_template,/利润及投入回收/)
 const data=JSON.stringify({customer_id:a.customer_id,store_id:a.store_id,admission_id:a.id,generation:a.generation})
 const row=db.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'lingxing','daily_sales','fixture',unixepoch(),?,'{}')").run(data)
 const request_id=crypto.randomUUID()
 const report={sections:diagnosisTitles.map(title=>({title,body:'状态：部分\n业务问题：测试\n数据与对照：待核验\n判断与反证：待核验\n经营影响：待核验\n动作与复核：待核验\n来源与缺口：测试'})).concat({title:'附表·阶段运营目标',body:'测试目标｜样本少｜确认口径｜2027-01-02｜范围不符则停止｜1'}),monthly:expectedMonths('2026-12-07').map(month=>({month,sales:null})),gaps:'测试缺口',stage:'test stage',state:'test reason',next:'test action',tasks:[{title:'test task',priority:'P1',due:'2027-01-02',reason:'test reason',criteria:'test result'}]}
 const saved=await call('save_analysis',{request_id,report,start:'2026-12-01',end:'2026-12-07',evidence_ids:[row.lastInsertRowid]})
 assert.ok(saved.ok,saved.error)
 assert.equal((await call('analysis_history',{request_id})).reports[0].id,saved.id)
 assert.match(await (await req('/workspace?tab=5')).text(),/test task/)
 const historyBefore=db.prepare('SELECT count(*) n FROM mcp_permanent_history').get().n
 assert.match((await req('/manage',{op:'off',id:a.id})).headers.get('location'),/^\/workspace\?tab=7/)
 assert.match(await (await req(catalog+'&'+parentBranch)).text(),/aria-checked="false"/)
 assert.equal(db.prepare('SELECT count(*) n FROM mcp_permanent_history').get().n,historyBefore)
 assert.equal((await call('operating_context')).ok,false)
 // Paginate a real local SQLite catalog; no actual business records or remote API calls.
 for(let i=0;i<24;i++){
  const asin='T'+String(i).padStart(9,'0'),id='fixture-'+i
  db.prepare("INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_id,store_key,store_name,asin,parent_asin,product_name,identity_type,identity_verified) VALUES(?,1,?,?,?,?,?,?,?,?,?,'child',1)").run(id,a.connection_id,id,a.customer_id,a.store_id,a.store_id,a.store_name,asin,'B012345679','fixture product '+i)
  db.prepare("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,customer_id,store_id,store_name,asin,identity_verified) VALUES(?,1,?,?,?,?,?,?,?,1)").run(id,id,id,a.connection_id,a.customer_id,a.store_id,a.store_name,asin)
 }
 for(const [query,n] of [['limit=20&child_page=1',20],['limit=20&child_page=2',5],['limit=50',25],['limit=100',25]]){
  const html=await (await req(catalog+'&'+parentBranch+'&'+query)).text()
  assert.equal((html.match(/role="switch"/g)||[]).length,n,query)
 }
 assert.match(await (await req(catalog+'&'+parentBranch+'&limit=20&child_page=999')).text(),/第 2 \/ 2 页/)
 // A second shop with the same parent ASIN must remain a different branch.
 db.prepare("INSERT INTO ic_stores(id,owner_id,connection_id,customer_id,store_key,name,marketplace_id) VALUES('store2',1,?,?,?,'Second shop','ATVPDKIKX0DER')").run(a.connection_id,a.customer_id,'other-store')
 db.prepare("INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_id,store_key,store_name,asin,parent_asin,product_name,identity_type,identity_verified) VALUES('other',1,?,'other',?,'other-store','other-store','Second shop','X000000001','B012345679','other product','child',1)").run(a.connection_id,a.customer_id)
 db.prepare("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,customer_id,store_id,store_name,asin,identity_verified) VALUES('other',1,'other','other',?,?,'other-store','Second shop','X000000001',1)").run(a.connection_id,a.customer_id)
 const twoStores=await (await req(catalog)).text()
 assert.equal((twoStores.match(/class="shop-node"/g)||[]).length,2)
 assert.doesNotMatch(twoStores,/B012345679|X000000001/)
 assert.doesNotMatch(await (await req(catalog+'&'+parentBranch+'&limit=100')).text(),/X000000001/)
 assert.match(await (await req(catalog+'&open_connection='+encodeURIComponent(a.connection_id)+'&open_store=other-store&open_parent=parent%3AB012345679')).text(),/X000000001/)
 // Parent groups, not ASIN rows, paginate inside the open shop.
 for(let i=0;i<21;i++){
  const asin='Y'+String(i).padStart(9,'0'),parent='P'+String(i).padStart(9,'0'),id='family-'+i
  db.prepare("INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_id,store_key,store_name,asin,parent_asin,product_name,identity_type,identity_verified) VALUES(?,1,?,?,?,?,?,?,?,?,?,'child',1)").run(id,a.connection_id,id,a.customer_id,a.store_id,a.store_id,a.store_name,asin,parent,'family fixture')
  db.prepare("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,customer_id,store_id,store_name,asin,identity_verified) VALUES(?,1,?,?,?,?,?,?,?,1)").run(id,id,id,a.connection_id,a.customer_id,a.store_id,a.store_name,asin)
 }
 const parents1=await (await req(catalog+'&'+storeBranch+'&limit=20')).text(),parents2=await (await req(catalog+'&'+storeBranch+'&limit=20&parent_page=2')).text()
 assert.equal((parents1.match(/class="parent-node"/g)||[]).length,20)
 assert.equal((parents2.match(/class="parent-node"/g)||[]).length,2)
 assert.doesNotMatch(parents1,/role="switch"/)
 assert.doesNotMatch(parents2,/role="switch"/)
 db.close()
})
