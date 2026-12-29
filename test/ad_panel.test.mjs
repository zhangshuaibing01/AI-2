import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {adPanel,batches,groupAds} from '../src/ad_panel.mjs'
import {readAdPages} from '../src/p02_ad_campaigns.mjs'

test('read past first page and mark repeated upstream pages partial',async()=>{
 const schema={properties:{page:{},length:{maximum:2}}}
 const rows=[{id:1},{id:2},{id:3}]
 const pages=await readAdPages(schema,'shops',{},async a=>({rows:rows.slice((a.page-1)*2,a.page*2),total:3}))
 assert.deepEqual(pages,{rows,complete:true})
 assert.equal((await readAdPages(schema,'shops',{},async()=>({rows:rows.slice(0,2),total:3}))).complete,false)
})
const example={campaignId:'1',campaignName:'Campaign',adGroupId:'2',adGroupName:'Group',clicks:1,cost:2,sales7d:10,purchases7d:1}
test('sum daily rows per group, exclude paused groups, separate missing status and missing values',()=>{
 const [c]=groupAds([example,example,{...example,adGroupId:'3'},{...example,adGroupId:'4'}],[{campaigns:[{id:'1',state:'ENABLED'}],groups:[{id:'2',campaignId:'1',state:'ENABLED'},{id:'3',campaignId:'1',state:'PAUSED'}]}])
 assert.equal(c.groups.length,2)
 assert.equal(c.spend,4)
 assert.equal(c.sales,20)
 assert.equal(c.impressions,null)
 assert.equal(c.detailComplete,false)
 assert.equal(groupAds([example],[{campaigns:[{id:'1',state:'ARCHIVED'}],groups:[]}]).length,0)
})
test('Amazon report polling and state batches are scoped to SKU and appended once',async()=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec("INSERT INTO admin(id) VALUES(1); INSERT INTO ic_connections(id,owner_id,source_type,subtype,address,auth_type,remark_name,config_status,auth_status,conn_status,customer_bind) VALUES('c',1,'amazon_api','sp_api','amazon-api-integration','service_binding','fixture','enabled','valid','connected','amazon:AAAAA')")
 const a={id:'a',generation:1,sku:'sku',asin:'B000000002',customer_id:'amazon:AAAAA',store_id:'amazon:AAAAA:US',connection_name:'fixture',connection_id:'c',marketplace_id:'ATVPDKIKX0DER'}
 const db={prepare(sql){return {bind(...args){
  if(sql.startsWith('SELECT a.*,d.parent_asin'))return {all:()=>({results:[a]})}
  const s=d.prepare(sql);return{first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}
 }}}}
 const rows=Array.from({length:203},(_,i)=>({...example,adGroupId:String(i+10)}))
 assert.equal(batches(rows).length,3)
 const calls=[]
 const service={async fetch(url,options){
  const b=JSON.parse(options.body)
  calls.push(b.kind)
  return Response.json({ok:true,period_start:b.start,period_end:b.end,sku:a.sku,asin:a.asin,marketplaceId:a.marketplace_id,...(b.kind==='states'?{dataset:'amazon_sp_ad_states',campaigns:[{id:'1',state:'ENABLED'}],groups:b.adGroupIds.map(id=>({campaignId:'1',id,state:'ENABLED'})),complete:true}:b.reportId?{dataset:'amazon_sp_advertised_product',currency:'USD',rows:rows.map(x=>({...x,date:b.start}))}:{pending:true,reportId:'report'})})
 }}
 const view=update=>adPanel({db,owner:1,a,service,q:new URLSearchParams(),e:String,nonce:'abc',urlFor:String,stamp:String,update})
 assert.equal((await view('start')).delay,30)
 for(let i=0;i<4;i++){
  d.exec("UPDATE chatgpt_mcp_requests SET result_json=json_set(result_json,'$.next',0)")
  assert.equal((await view('continue')).delay,i===3?0:1)
 }
 const html=await view()
 assert.match(html,/203 个广告组/)
 new Function(html.match(/<script nonce="abc">([\s\S]+)<\/script>/)[1])
 a.sku='other'
 assert.doesNotMatch(await view(),/203 个广告组/)
 assert.deepEqual(calls,['ads','ads','states','states','states'])
 assert.equal(d.prepare('SELECT count(*) n FROM mcp_permanent_history').get().n,4)
 d.close()
})
