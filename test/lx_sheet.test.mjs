import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {lxSheets} from '../src/lx_sheet.mjs'
import {analyzeSheets} from '../src/analyze.mjs'

const a={id:'demo',generation:2,connection_id:'lx',customer_id:'client',store_id:'shop',asin:'B000EXAMPLE',sku:'demo-sku',marketplace_id:'ATVPDKIKX0DER'}
const start='2025-05-02',end='2025-05-08',prior='2025-04-25',to='2025-05-01'
const values={scopeGrain:'store/asin/period',units:42,orders:37,sessions:204,
 operating:{revenue:{currency:'USD',verified:true,value:625},ad_spend:{currency:'USD',verified:true,value:30}},
 rawAmounts:{gross_profit:123456}}
function fixture(t,age=0){
 const d=new DatabaseSync(':memory:')
 t.after(()=>d.close())
 d.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
 const at=d.prepare('SELECT unixepoch() n').get().n-age
 d.exec(`INSERT INTO admin(id) VALUES(1);
 INSERT INTO ic_connections(id,owner_id,source_type,remark_name,auth_status,config_status) VALUES('lx',1,'lingxing_mcp','Demo','valid','enabled');
 INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,connection_id,customer_id,store_id,asin,generation,identity_verified,ops_enabled,created_at) VALUES('demo',1,'item','lx','client','shop','B000EXAMPLE',2,1,1,${at-1});`)
 const db={prepare:sql=>({bind:(...args)=>({all:()=>({results:d.prepare(sql).all(...args)})})})}
 let n=0
 const receipt=(operation,ids,sku=a.sku)=>{
  d.prepare(`INSERT INTO chatgpt_mcp_requests(owner_id,request_id,admission_id,generation,operation,args_json,state,started_at,completed_at,result_json) VALUES(1,?,'demo',2,?,?,'complete',?,?,?)`)
   .run('r'+ ++n,operation,JSON.stringify({operation,start,end,sku}),at,at,JSON.stringify({evidence:ids.map(id=>({id}))}))
 }
 d.prepare(`INSERT INTO p02_conversion_snapshots(owner_id,admission_id,generation,start_date,end_date,current_json,prior_json,fetched_at,prior_fetched_at) VALUES(1,'demo',2,?,?,?,?,?,?)`)
  .run(start,end,JSON.stringify(values),JSON.stringify({...values,units:51,sessions:310}),at,at)
 d.prepare(`INSERT INTO w05_mcp_snapshots(owner_id,connection_id,customer_id,store_id,marketplace_id,asin,sku,listing_json,listing_at,status) VALUES(1,'lx','client','shop',?,?,?,?,?,'success')`)
  .run(a.marketplace_id,a.asin,a.sku,JSON.stringify({price:12.3,status:'在售',reserved:0,fba_available:84,unfulfillable:3,inbound_receiving:8}),at)
 const msku={grain:'store/msku/period',window:{start,end},counts:{volume:25,order_items:22,sessions_total:0},rawAmounts:{amount:500}}
 d.prepare(`INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json)
 VALUES(1,'lingxing','msku_periods','demo',?,?,?,?,?)`)
  .run(at,prior,end,JSON.stringify({...a,admission_id:a.id}),JSON.stringify({rows:[msku,{...msku,counts:{volume:29},window:{start:prior,end:to}}]}))
 const ids=Object.fromEntries(d.prepare('SELECT dataset,id FROM mcp_permanent_history').all().map(r=>[r.dataset,r.id]))
 return {db,d,receipt,ids}
}
test('Lingxing receipts map to fixed tables without mixing child ASIN and SKU totals',async t=>{
 const {db,receipt,ids}=fixture(t)
 receipt('conversion',[ids.conversion,ids.conversion_prior])
 receipt('conversion',[ids.msku_periods])
 receipt('profile',[ids.listing])
 const {summary,data}=await lxSheets(db,1,a)
 assert.equal(data.D30.length,4)
 assert.deepEqual(data.D07.map(r=>[r.period_start,r.period_end,r.sessions,r.ordered_units,r.ordered_sales,r.seller_sku]),
  [[start,end,204,42,625,undefined],[prior,to,310,51,625,undefined]])
 assert.equal(data.D27[0].available_units,84)
 assert.equal(data.D27[0].reserved_units,0)
 assert.equal(data.D08[0].listing_price,null)
 const sku=summary.find(x=>x.dataset==='msku_periods')
 assert.deepEqual(sku.metrics.map(x=>x[1]),[25,22,29])
 assert.ok(!JSON.stringify(summary).includes('123456'))
 const result=analyzeSheets(data,{asin:a.asin,sku:a.sku,store:a.store_id})
 assert.ok(result.some(x=>x.question_id==='08-01'&&x.value_numeric===204))
 assert.ok(result.some(x=>x.question_id==='13-01'&&x.value_numeric===84))
 for(const args of [{generation:1},{store_id:'wrong'},{customer_id:'wrong'},{connection_id:'other'},{asin:'other'}]){
  assert.deepEqual((await lxSheets(db,1,{...a,...args})).summary,[])
 }
 assert.deepEqual((await lxSheets(db,2,a)).summary,[])
 assert.deepEqual((await lxSheets(db,1,{...a,sku:'other'})).summary.map(x=>x.dataset),['conversion','conversion_prior'])
})
test('missing, unrelated or stale receipts never backfill a previous period',async t=>{
 const {db,ids,receipt}=fixture(t)
 assert.deepEqual((await lxSheets(db,1,a)).summary,[])
 receipt('conversion',[ids.conversion_prior])
 receipt('conversion',[ids.conversion])
 receipt('inventory',[ids.listing],'not-same-sku')
 assert.deepEqual((await lxSheets(db,1,a)).summary.map(x=>x.dataset),['conversion'])
 assert.deepEqual((await lxSheets(db,1,a,{ids:[]})).summary,[])
 const stale=fixture(t,90000)
 stale.receipt('conversion',[stale.ids.conversion,stale.ids.conversion_prior])
 assert.deepEqual((await lxSheets(stale.db,1,a)).summary,[])
 const only=[stale.ids.conversion]
 assert.deepEqual((await lxSheets(stale.db,1,a,{ids:only})).summary.map(x=>x.id),only)
})
