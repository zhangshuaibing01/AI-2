import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {compareLx,lxSheets} from '../src/lx_sheet.mjs'

const a={id:'i',generation:3,asin:'B000AAAAAA',sku:'a',store_id:'shop',customer_id:'buyer',connection_id:'c',marketplace_id:'ATVPDKIKX0DER'}
const start='2025-04-01',mid='2025-04-02',end='2025-04-03'
function fixture(t,age=0){
 const d=new DatabaseSync(':memory:')
 t.after(()=>d.close())
 d.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
 const now=d.prepare('SELECT unixepoch() n').get().n-age
 d.exec(`INSERT INTO admin(id) VALUES(1);
 INSERT INTO ic_connections(id,owner_id,source_type,remark_name,auth_status,config_status) VALUES('c',1,'lingxing_mcp','Test','valid','enabled');
 INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,connection_id,customer_id,store_id,asin,generation,identity_verified,ops_enabled,created_at) VALUES('i',1,'prod','c','buyer','shop','B000AAAAAA',3,1,1,${now-100});`)
 const db={prepare:sql=>({bind:(...args)=>({all:()=>({results:d.prepare(sql).all(...args)})})})}
 let n=0
 function receipt(evidence,args={},operation='daily_sales'){
  d.prepare("INSERT INTO chatgpt_mcp_requests(owner_id,request_id,admission_id,generation,operation,args_json,state,started_at,completed_at,result_json) VALUES(1,?,'i',3,?,?,'partial',?,?,?)")
    .run('test'+ ++n,operation,JSON.stringify({start,end,sku:a.sku,operation,targets:[],...args}),now,now,JSON.stringify({evidence:evidence.map(id=>({id}))}))
 }
 const ids=()=>d.prepare("SELECT id FROM mcp_permanent_history ORDER BY id DESC").all().map(x=>x.id)
 function daily(date,units,source='query_product_performance_asin_lists'){
  d.prepare("INSERT INTO p02_daily_sales VALUES(1,'i',3,?,?,?,?) ON CONFLICT DO UPDATE SET units=excluded.units,fetched_at=excluded.fetched_at").run(date,units,source,now)
  return ids()[0]
 }
 function conversion(current,prior){
  d.prepare("INSERT INTO p02_conversion_snapshots(owner_id,admission_id,generation,start_date,end_date,current_json,prior_json,fetched_at,prior_fetched_at) VALUES(1,'i',3,?,?,?,?,?,?)")
    .run(start,end,JSON.stringify(current),JSON.stringify(prior),now,now)
  receipt(ids().slice(0,2),{},'conversion')
 }
 return {db,daily,receipt,conversion}
}
test('LX partial ASIN sales retain observed zeros, omit missing days and validate receipt dates and source',async t=>{
 const {db,daily,receipt}=fixture(t)
 const first=daily(start,0)
 const last=daily(end,9)
 assert.deepEqual((await lxSheets(db,1,a)).summary,[])
 receipt([first,last,daily(mid,11,'wrong'),daily('2025-04-04',14)])
 const {data,summary}=await lxSheets(db,1,a)
 assert.deepEqual(data.D07.map(r=>[r.business_date,r.ordered_units,r.seller_sku,r.time_grain]),[[end,9,undefined,'日'],[start,0,undefined,'日']])
 assert.deepEqual(data.D30.map(r=>r.evidence_id),[String(last),String(first)])
 assert.deepEqual(summary.map(x=>x.dataset),['daily_sales','daily_sales'])
 for(const opts of [{generation:4},{customer_id:'other'},{store_id:'elsewhere'},{asin:'B000BBBBBB'},{connection_id:'d'}]){
  assert.deepEqual((await lxSheets(db,1,{...a,...opts})).summary,[])
 }
 assert.deepEqual((await lxSheets(db,2,a)).summary,[])
 assert.deepEqual((await lxSheets(db,1,a,{ids:[first]})).summary.map(x=>x.id),[first])
 receipt([daily(mid,5)],{end:'2025-04-01'})
 receipt([daily(mid,6)],{targets:['monthly']})
 assert.deepEqual((await lxSheets(db,1,a)).summary.map(x=>x.id),[last,first])
})
test('LX daily observations use latest request window, preserve non-overlap and never backfill stale days',async t=>{
 const {db,daily,receipt}=fixture(t)
 receipt([daily(start,3),daily(mid,4),daily(end,6)])
 receipt([daily(end,19)],{start:mid})
 assert.deepEqual((await lxSheets(db,1,a)).data.D07.map(x=>x.ordered_units),[19,3])
 const stale=fixture(t,89000)
 const id=stale.daily(end,21)
 stale.receipt([id])
 assert.deepEqual((await lxSheets(stale.db,1,a)).summary,[])
 assert.deepEqual((await lxSheets(stale.db,1,a,{ids:[id]})).summary.map(x=>x.id),[id])
})
test('LX same-request operating deltas keep days separate, skip invalid denominators and preserve percent point changes',async t=>{
 const {db,daily,receipt,conversion}=fixture(t)
 const v={scopeGrain:'store/asin/period',units:10,sessions:40,clicks:10,impressions:100,advertising:{currency:'USD',sales:100},operating:{revenue:{currency:'USD',value:200,verified:true},ad_spend:{currency:'USD',value:20,verified:true}}}
 conversion(v,{...v,units:4,impressions:0,operating:{...v.operating,ad_spend:{currency:'USD',value:0,verified:true}}})
 receipt([daily(end,9)])
 const {data,summary}=await lxSheets(db,1,a)
 assert.match(data.D07.find(r=>r.business_date===end).report_scope,/仅对照/)
 const metrics=compareLx(summary)
 assert.deepEqual(metrics.find(x=>x.name==='件数转化率'),{name:'件数转化率',unit:'%',current:25,prior:10,change:15,rate:1.5})
 assert.equal(metrics.find(x=>x.name==='订购件数').change,6)
 assert.equal(metrics.find(x=>x.name==='广告花费').rate,null)
 assert.equal(metrics.find(x=>x.name==='ACOS').change,20)
 assert.equal(metrics.some(x=>x.name==='广告点击率'),false)
 assert.deepEqual(compareLx(summary.slice(1)),[])
 for(const change of [{scope:'other'},{comparisonId:99},{end:'2025-03-30'}]){
  assert.deepEqual(compareLx(summary.map(x=>x.dataset==='conversion_prior'?{...x,...change}:x)),[])
 }
})
