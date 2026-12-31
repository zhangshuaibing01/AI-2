import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {sheetAds} from '../src/sheet_ads.mjs'

const a={id:'i',generation:3,asin:'B000AAAAAA',sku:'one',store_id:'shop',customer_id:'buyer',connection_id:'c',marketplace_id:'ATVPDKIKX0DER'}
const start='2025-04-01',end='2025-04-30'
const c={id:'101',name:'Test',state:'enabled',type:'SP',spend:19.8,sales:75.6,orders:2,clicks:70,impressions:5200,skuCoverage:'shared',exclusive:false,detailComplete:true}
function fixture(t,age=0){
 const d=new DatabaseSync(':memory:')
 t.after(()=>d.close())
 d.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
 const now=d.prepare('SELECT unixepoch() n').get().n-age
 d.exec(`INSERT INTO admin(id) VALUES(1);
 INSERT INTO ic_connections(id,owner_id,source_type,remark_name,auth_status,config_status) VALUES('c',1,'lingxing_mcp','Demo','valid','enabled');
 INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,connection_id,customer_id,store_id,asin,generation,identity_verified,ops_enabled,created_at) VALUES('i',1,'prod','c','buyer','shop','B000AAAAAA',3,1,1,${now-100});`)
 const db={prepare:sql=>({bind:(...args)=>({all:()=>({results:d.prepare(sql).all(...args)})})})}
 let n=0
 function capture(campaigns,extra={}){
  d.prepare("INSERT INTO p02_ad_campaign_diagnostics(owner_id,admission_id,generation,start_date,end_date,snapshot_json,fetched_at) VALUES(1,'i',3,?,?,?,?) ON CONFLICT DO UPDATE SET snapshot_json=excluded.snapshot_json,fetched_at=excluded.fetched_at")
    .run(start,end,JSON.stringify({sku:a.sku,profile:'p',campaigns,window:{start,end},...extra}),now)
  return d.prepare('SELECT id FROM mcp_permanent_history ORDER BY id DESC').get().id
 }
 function receipt(id,args={},state='partial'){
  d.prepare("INSERT INTO chatgpt_mcp_requests(owner_id,request_id,admission_id,generation,operation,args_json,state,started_at,completed_at,result_json) VALUES(1,?,'i',3,'ad_campaigns',?,?,?,?,?)")
    .run('r'+ ++n,JSON.stringify({start,end,sku:a.sku,operation:'ad_campaigns',...args}),state,now,now,JSON.stringify({evidence:[{id}]}))
 }
 return {db,receipt,capture}
}
test('ad sheet accepts a full size verified history, filters campaigns, never exposes groups or rolls costs into product totals',async t=>{
 const {db,capture,receipt}=fixture(t)
 const first=capture([{...c,groups:[{name:'private'.repeat(17000)}]},
  {...c,id:'2',state:'paused'},{...c,id:'3',state:'archived'},{...c,id:'4',state:''},
  {...c,id:'5',state:'active',spend:0,sales:-1,orders:2.3,clicks:null,skuCoverage:'exclusive',exclusive:true,detailComplete:false},
  {...c,id:'6'},{...c,id:'6',state:'paused'}])
 assert.equal(await sheetAds(db,1,a),null)
 receipt(first)
 const result=await sheetAds(db,1,a)
 assert.equal(result.id,first)
 assert.deepEqual(result.campaigns.map(x=>x.id),['101','5'])
 assert.equal(result.campaigns[0].skuCoverage,'shared')
 assert.equal(result.campaigns[0].spend,19.8)
 assert.equal(result.campaigns[1].spend,0)
 assert.equal(result.campaigns[1].sales,null)
 assert.equal(result.campaigns[1].orders,null)
 assert.equal(result.campaigns[1].skuCoverage,'unknown')
 assert.equal(result.campaigns[1].exclusive,false)
 assert.equal(result.spend,undefined)
 assert.doesNotMatch(JSON.stringify(result),/private|groups|paused|archived/)
 const latest=capture([{...c,state:'paused'}])
 receipt(latest)
 assert.deepEqual((await sheetAds(db,1,a)).campaigns,[])
 assert.equal((await sheetAds(db,1,a,{ids:[first]})).id,first)
})
test('ad sheet only accepts the exact SKU, receipt period and authorized connection, with no fallback on explicit empty selections',async t=>{
 const {db,capture,receipt}=fixture(t)
 const id=capture([c])
 receipt(id,{start:'2025-04-03'})
 receipt(id,{sku:'other'})
 receipt(id,{},'failed')
 receipt(capture([c],{sku:'other'}))
 receipt(capture([c],{window:{start,end:'2025-04-18'}}))
 assert.equal(await sheetAds(db,1,a),null)
 receipt(id)
 for(const change of [{sku:'other'},{generation:4},{customer_id:'elsewhere'},{store_id:'other'},{connection_id:'d'},{asin:'B000BBBBBB'},{marketplace_id:'UK'}]){
  assert.equal(await sheetAds(db,1,{...a,...change}),null)
 }
 assert.equal(await sheetAds(db,2,a),null)
 for(const ids of [[],[0],null,['1'],[999]])assert.equal(await sheetAds(db,1,a,{ids}),null)
 assert.equal((await sheetAds(db,1,a)).id,id)
})
test('a stale campaign snapshot can only appear in a view explicitly citing it',async t=>{
 const {db,capture,receipt}=fixture(t,90000)
 const id=capture([c])
 receipt(id)
 assert.equal(await sheetAds(db,1,a),null)
 assert.equal((await sheetAds(db,1,a,{ids:[id]})).id,id)
})
