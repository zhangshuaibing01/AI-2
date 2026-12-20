import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {admissions,manage} from '../src/manage.mjs'
import {verifyAmazon} from '../src/amazon.mjs'

const market='ATVPDKIKX0DER'
const seller='SELLERTEST'
const item=(sku,asin,rest={})=>({sku,asin,title:'test product',known:true,parentSkus:[],isParent:false,...rest})
test('P02 choice of source, SP-API pagination, verified ASIN relationship, admission isolation',async()=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'));d.exec('INSERT INTO admin(id) VALUES(1)')
 const db={prepare(sql){return{bind(...args){const s=d.prepare(sql);return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}}}},batch:qs=>qs.map(x=>x.run())}
 d.exec("INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,auth_status,conn_status,customer_bind) VALUES('lx',1,'lingxing_mcp','test lingxing','enabled','valid','connected','user')")
 let requests=0,fail=false,resync=false
 const service={fetch:async(url,opt)=>{
  if(url.endsWith('/verify-us'))return Response.json({sp:'ok',ads:'ok'})
  assert.equal(url,'https://amazon.internal/listings-us')
  const body=JSON.parse(opt.body);assert.equal(body.sellerId,seller);requests++
  if(fail)return Response.json({ok:false,reason:'denied'},{status:403})
  if(!body.cursor&&!resync)return Response.json({ok:true,sellerId:seller,storeName:'Test US',total:4,cursor:'next',items:[item('child','B012345678',{parentSkus:['parent']})]})
  if(!resync)assert.equal(body.cursor,'next')
  return Response.json({ok:true,sellerId:seller,storeName:'Test US',total:4,cursor:'',items:[item('parent','B012345679',{isParent:true}),item('solo','B012345680'),item('unknown','B012345681',{known:false}),...(resync?[item('child','B012345678',{parentSkus:['parent']})]:[])]})
 }}
 await verifyAmazon(db,1,service)
 const id='amazon-us-1-sp'
 const get=q=>admissions(db,1,x=>String(x??''),new URLSearchParams(q))
 const post=async body=>decodeURIComponent(await manage(new Request('https://test.invalid/manage',{method:'POST',body:new URLSearchParams(body)}),db,1,'',x=>x,()=>'',service))
 const all=await get('')
 assert.match(all,/亚马逊 API · SP-API/)
 assert.match(all,/领星 MCP · test lingxing/)
 assert.doesNotMatch(all,/name="seller"/)
 assert.match(await get('source='+id),/name="seller"/)
 assert.match(await post({op:'sync',id,source:id}),/Seller\+ID/)
 assert.equal(requests,0)
 assert.match(await post({op:'sync',id,source:id,seller}),/继续同步/)
 assert.match(await get('source='+id),/继续同步/)
 assert.match(await get('source='+id),/Test US/)
 assert.equal(d.prepare('SELECT count(*) n FROM ic_product_admissions').get().n,0)
 assert.match(await post({op:'sync',id,source:id,seller}),/同步完成/)
 assert.equal(d.prepare('SELECT count(*) n FROM ic_product_admissions').get().n,3)
 assert.equal(d.prepare('SELECT count(*) n FROM ic_discovered_products').get().n,4)
 const child=d.prepare("SELECT * FROM ic_product_admissions WHERE asin='B012345678'").get()
 assert.equal(child.ops_enabled,0)
 assert.equal(d.prepare('SELECT parent_asin FROM ic_discovered_products WHERE id=?').get(child.discovery_product_id).parent_asin,'B012345679')
 const root=await get('source='+id)
 assert.match(root,/Test US/)
 assert.doesNotMatch(root,/B012345678|B012345679|role="switch"/)
 const shop='source='+id+'&open_connection='+id+'&open_store='+encodeURIComponent(child.store_id)
 const branch=await get(shop)
 assert.match(branch,/B012345679/)
 assert.match(branch,/独立商品/)
 assert.match(branch,/父子关系待核实/)
 assert.doesNotMatch(branch,/B012345678|role="switch"/)
 const html=await get(shop+'&open_parent=parent%3AB012345679')
 assert.match(html,/B012345678/)
 assert.doesNotMatch(html,/B012345680|B012345681/)
 assert.match(await get(shop+'&open_parent=standalone'),/B012345680/)
 const unverified=await get(shop+'&open_parent=unverified')
 assert.match(unverified,/B012345681/)
 assert.match(unverified,/role="switch"[^>]+disabled/)
 assert.doesNotMatch(await get('source=lx'),/B012345678/)
 assert.match(await post({op:'on',id:child.id,source:id}),/准入状态已更新/)
 const unknown=d.prepare("SELECT * FROM ic_product_admissions WHERE asin='B012345681'").get()
 assert.doesNotMatch(await post({op:'on',id:unknown.id,source:id}),/准入状态已更新/)
 fail=true
 assert.match(await post({op:'sync',id,source:id,seller}),/授权不足/)
 assert.equal(d.prepare('SELECT ops_enabled FROM ic_product_admissions WHERE id=?').get(child.id).ops_enabled,1)
 fail=false;resync=true
 assert.match(await post({op:'sync',id,source:id,seller}),/同步完成/)
 assert.equal(d.prepare('SELECT ops_enabled FROM ic_product_admissions WHERE id=?').get(child.id).ops_enabled,1)
 assert.equal(d.prepare('SELECT count(*) n FROM ic_product_admissions').get().n,3)
 d.close()
})
test('private SP-API listing endpoint reads US summaries and real relationship data',async()=>{
 const code=readFileSync('scripts/amazon-entrypoint.js','utf8').replace(/^import .*$/m,'').replace(/^export default .*$/m,'').replace('export class','return class')
 let calls=0
 const Entry=Function('WorkerEntrypoint','fetch',code)(class{env={AMAZON_SP_API_CLIENT_ID:'id',AMAZON_SP_API_CLIENT_SECRET:'secret',AMAZON_LWA_REFRESH_TOKEN:'refresh'}},async(url,opt)=>{
  assert.equal(opt.redirect,'manual')
  if(url.endsWith('/token'))return Response.json({access_token:'token'})
  assert.equal(opt.headers['x-amz-access-token'],'token')
  if(url.endsWith('marketplaceParticipations'))return Response.json({payload:[{marketplace:{id:market},participation:{isParticipating:true},storeName:'Test US'}]})
  const u=new URL(url);assert.match(u.pathname,/\/items\/SELLERTEST$/);assert.equal(u.searchParams.get('marketplaceIds'),market);assert.equal(u.searchParams.get('includedData'),'summaries,relationships')
  if(calls++)assert.equal(u.searchParams.get('pageToken'),'token=next')
  return Response.json({numberOfResults:2,items:[{sku:calls===1?'child':'parent',summaries:[{marketplaceId:market,asin:calls===1?'B012345678':'B012345679',itemName:'Test'}],relationships:[{marketplaceId:market,relationships:[{type:'VARIATION',...(calls===1?{parentSkus:['parent']}:{childSkus:['child']})}]}]}],pagination:{nextToken:calls===1?'token=next':undefined}})
 })
 const entry=new Entry()
 assert.equal((await entry.fetch(new Request('https://local/listings-us'))).status,404)
 const result=await (await entry.fetch(new Request('https://local/listings-us',{method:'POST',body:JSON.stringify({sellerId:seller,cursor:''})}))).json()
 assert.equal(result.ok,true);assert.equal(result.items.length,2);assert.deepEqual(result.items[0].parentSkus,['parent']);assert.equal(result.items[1].isParent,true);assert.equal(result.storeName,'Test US')
})
