import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {admissions,manage} from '../src/manage.mjs'
import {desk} from '../src/workbench.mjs'
import {scopeSql} from '../src/p02_diagnosis.mjs'
import {syncArchive} from '../src/archive_sync.mjs'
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
 const origin='https://test.invalid',url=new URL(origin+'/workspace?tab=8&item='+child.id)
 let catalogCalls=0,variant=0
 const catalogService={fetch:async(u,opt)=>{
  assert.equal(u,'https://amazon.internal/catalog-item-us');assert.deepEqual(JSON.parse(opt.body),{asin:child.asin});catalogCalls++
  if(variant===2)return Response.json({ok:false,reason:'limited'},{status:429})
  return Response.json({ok:true,asin:child.asin,marketplaceId:market,facts:variant===0?{title:'Catalog title',brand:'Fixture Brand',category:'Tool',variation:'Size: large',image_url:'https://m.media-amazon.com/images/I/fixture.jpg'}:{brand:'New Brand'}})
 }}
 const run=body=>desk({request:new Request(url,body?{method:'POST',headers:{origin},body:new URLSearchParams(body)}:{}),url,db,owner:1,reply:(body,status=200)=>({body,status}),redirect:location=>({status:303,location}),scopeSql,service:catalogService})
 const loaded=await run();assert.match(loaded.body,/同步基础信息/);assert.equal(catalogCalls,0)
 const action={kind:'basic',op:'sync',generation:String(child.generation)}
 assert.equal((await run(action)).status,303)
 assert.match((await run()).body,/Fixture Brand/);assert.match((await run()).body,/Catalog title/);assert.match((await run()).body,/m.media-amazon.com\/images\/I\/fixture.jpg/)
 variant=1;assert.equal((await run(action)).status,303)
 assert.match((await run()).body,/New Brand/);assert.match((await run()).body,/Catalog title/);assert.match((await run()).body,/部分资料已同步/)
 variant=2;assert.equal((await run(action)).status,303)
 const failed=await run();assert.match(failed.body,/New Brand/);assert.match(failed.body,/亚马逊接口限流/);assert.equal(catalogCalls,3)
 assert.equal(d.prepare('SELECT count(*) n FROM p03_catalog_history').get().n,3)
 assert.equal(d.prepare("SELECT json_extract(facts_json,'$.brand') b FROM p03_catalog_history ORDER BY id LIMIT 1").get().b,'Fixture Brand')
 assert.equal((await run({...action,generation:'0'})).status,409)
 d.prepare("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id=?").run(child.id)
 assert.equal((await run(action)).status,403);assert.equal(catalogCalls,3)
 d.close()
})
test('private SP-API listing endpoint reads US summaries and real relationship data',async()=>{
 const code=readFileSync('scripts/amazon-entrypoint.js','utf8').replace(/^import .*$/m,'').replace(/^export default .*$/m,'').replace('export class','return class')
 let calls=0
 const Entry=Function('WorkerEntrypoint','fetch',code)(class{env={AMAZON_SP_API_CLIENT_ID:'id',AMAZON_SP_API_CLIENT_SECRET:'secret',AMAZON_LWA_REFRESH_TOKEN:'refresh'}},async(url,opt)=>{
  assert.equal(opt.redirect,'manual')
  if(String(url).endsWith('/token'))return Response.json({access_token:'token'})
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

test('private Catalog Items endpoint maps only matching US catalog facts',async()=>{
 const code=readFileSync('scripts/amazon-entrypoint.js','utf8').replace(/^import .*$/m,'').replace(/^export default .*$/m,'').replace('export class','return class')
 let calls=0,wrong=false
 const Entry=Function('WorkerEntrypoint','fetch',code)(class{env={AMAZON_SP_API_CLIENT_ID:'id',AMAZON_SP_API_CLIENT_SECRET:'secret',AMAZON_LWA_REFRESH_TOKEN:'refresh'}},async(url,opt)=>{
  if(String(url).endsWith('/token'))return Response.json({access_token:'token'})
  calls++;const u=new URL(url);assert.equal(u.pathname,'/catalog/2022-04-01/items/B012345678');assert.equal(u.searchParams.get('marketplaceIds'),market);assert.equal(u.searchParams.get('includedData'),'summaries,images,productTypes,relationships');assert.equal(opt.headers['x-amz-access-token'],'token')
  return Response.json({asin:wrong?'B012345679':'B012345678',summaries:[{marketplaceId:'OTHER',brand:'wrong'},{marketplaceId:market,itemName:'Catalog product',brand:'Brand',size:'Large',browseClassification:{displayName:'Tools'}}],productTypes:[{marketplaceId:market,productType:'TOOL'}],images:[{marketplaceId:market,images:[{variant:'MAIN',link:'https://m.media-amazon.com/images/I/fixture.jpg',width:500}]}],relationships:[{marketplaceId:market,relationships:[{type:'VARIATION',variationTheme:{theme:'SIZE_NAME'}}]}]})
 })
 const entry=new Entry(),req=asin=>new Request('https://internal/catalog-item-us',{method:'POST',body:JSON.stringify({asin})})
 assert.equal((await entry.fetch(req('invalid'))).status,400);assert.equal(calls,0)
 const res=await (await entry.fetch(req('B012345678'))).json()
 assert.equal(res.ok,true);assert.equal(res.facts.brand,'Brand');assert.equal(res.facts.category,'Tools / TOOL');assert.match(res.facts.variation,/Large.*SIZE_NAME/);assert.match(res.facts.image_url,/fixture.jpg/)
 wrong=true;assert.equal((await entry.fetch(req('B012345678'))).status,502)
})

test('private SP-API operating endpoint confirms identity, queries SKU only and keeps missing values null',async()=>{
 const code=readFileSync('scripts/amazon-entrypoint.js','utf8').replace(/^import .*$/m,'').replace(/^export default .*$/m,'').replace('export class','return class')
 let calls=0,wrong=false
 const Entry=Function('WorkerEntrypoint','fetch',code)(class{env={AMAZON_SP_API_CLIENT_ID:'id',AMAZON_SP_API_CLIENT_SECRET:'secret',AMAZON_LWA_REFRESH_TOKEN:'refresh'}},async(url,opt)=>{
  if(String(url).endsWith('/token'))return Response.json({access_token:'token'})
  const u=new URL(url);assert.equal(opt.headers['x-amz-access-token'],'token')
  if(u.pathname.startsWith('/listings/'))return Response.json({sku:'child',summaries:[{marketplaceId:market,asin:wrong?'B012345679':'B012345678'}]})
  if(u.pathname==='/fba/inventory/v1/summaries'){assert.equal(u.searchParams.get('sellerSkus'),'child');return Response.json({payload:{inventorySummaries:[{asin:'B012345678',sellerSku:'child',inventoryDetails:{fulfillableQuantity:4}}]}})}
  calls++;assert.equal(u.pathname,'/sales/v1/orderMetrics');assert.equal(u.searchParams.get('sku'),'child');assert.equal(u.searchParams.has('asin'),false)
  assert.equal(u.searchParams.get('granularityTimeZone'),'America/Los_Angeles');assert.equal(u.searchParams.get('interval'),'2026-12-01T00:00:00-08:00--2026-12-02T00:00:00-08:00')
  return Response.json({payload:[{interval:'2026-12-01T00:00:00-08:00--2026-12-02T00:00:00-08:00',unitCount:3,orderCount:2,totalSales:{currencyCode:'USD',amount:45}}]})
 })
 const entry=new Entry(),req=kind=>new Request('https://internal/operating-us',{method:'POST',body:JSON.stringify({sellerId:seller,sku:'child',asin:'B012345678',kind,start:'2026-12-01',end:'2026-12-01'})})
 const res=await (await entry.fetch(req('sales'))).json()
 assert.equal(res.ok,true);assert.equal(res.complete,true);assert.equal(res.rows[0].units,3);assert.equal(res.rows[0].averageUnitPrice,null)
 const inv=await (await entry.fetch(req('inventory'))).json();assert.equal(inv.rows[0].fulfillable,4);assert.equal(inv.rows[0].reserved,null)
 wrong=true;assert.equal((await entry.fetch(req('sales'))).status,403);assert.equal(calls,1)
})

test('private SP-API async report creates once and filters SKU sales/traffic instead of shop totals',async()=>{
 const code=readFileSync('scripts/amazon-entrypoint.js','utf8').replace(/^import .*$/m,'').replace(/^export default .*$/m,'').replace('export class','return class')
 let create=0
 const Entry=Function('WorkerEntrypoint','fetch',code)(class{env={AMAZON_SP_API_CLIENT_ID:'id',AMAZON_SP_API_CLIENT_SECRET:'secret',AMAZON_LWA_REFRESH_TOKEN:'refresh'}},async(url,opt)=>{
  if(String(url).endsWith('/token'))return Response.json({access_token:'token'})
  const u=new URL(url);
  if(u.pathname.startsWith('/listings/'))return Response.json({sku:'child',summaries:[{marketplaceId:market,asin:'B012345678'}]})
  if(u.pathname.endsWith('/reports')&&opt.method==='POST'){create++;assert.equal(JSON.parse(opt.body).reportOptions.asinGranularity,'SKU');return Response.json({reportId:'100'})}
  if(u.pathname.endsWith('/reports/100'))return Response.json({reportId:'100',reportType:'GET_SALES_AND_TRAFFIC_REPORT',marketplaceIds:[market],processingStatus:'DONE',reportDocumentId:'doc-100'})
  if(u.pathname.endsWith('/documents/doc-100'))return Response.json({url:'https://reports.s3.amazonaws.com/fixture'})
  assert.equal(u.hostname,'reports.s3.amazonaws.com');assert.equal(opt.headers,undefined)
  return Response.json({reportSpecification:{reportType:'GET_SALES_AND_TRAFFIC_REPORT',reportOptions:{asinGranularity:'SKU'},marketplaceIds:[market],dataStartTime:'2026-12-01',dataEndTime:'2026-12-07'},salesAndTrafficByDate:[{trafficByDate:{sessions:99999}}],salesAndTrafficByAsin:[{sku:'other',childAsin:'B012345678',trafficByAsin:{sessions:8888}},{sku:'child',childAsin:'B012345678',salesByAsin:{unitsOrdered:20,orderedProductSales:{currencyCode:'USD',amount:40}},trafficByAsin:{sessions:100,unitSessionPercentage:20}}]})
 })
 const e=new Entry(),req=reportId=>new Request('https://internal/operating-report-us',{method:'POST',body:JSON.stringify({sellerId:seller,sku:'child',asin:'B012345678',kind:'traffic',start:'2026-12-01',end:'2026-12-07',reportId})})
 const initial=await (await e.fetch(req(''))).json();assert.equal(initial.pending,true)
 const res=await (await e.fetch(req(initial.reportId))).json();assert.equal(res.ok,true);assert.equal(res.traffic.sessions,100);assert.equal(res.sales.units,20);assert.equal(create,1)
})

test('Amazon SKU fee estimate uses verified listing price and matched result identifier',async()=>{
 const code=readFileSync('scripts/amazon-entrypoint.js','utf8').replace(/^import .*$/m,'').replace(/^export default .*$/m,'').replace('export class','return class')
 const Entry=Function('WorkerEntrypoint','fetch',code)(class{env={AMAZON_SP_API_CLIENT_ID:'id',AMAZON_SP_API_CLIENT_SECRET:'secret',AMAZON_LWA_REFRESH_TOKEN:'refresh'}},async(url,opt)=>{
  if(String(url).endsWith('/token'))return Response.json({access_token:'token'})
  if(String(url).includes('/listings/2021'))return Response.json({sku:'child',summaries:[{marketplaceId:market,asin:'B012345678'}],offers:[{marketplaceId:market,offerType:'B2C',price:{currencyCode:'USD',amount:49.99}}],fulfillmentAvailability:[{fulfillmentChannelCode:'AMAZON_NA'}]})
  const req=JSON.parse(opt.body).FeesEstimateRequest;assert.equal(req.IsAmazonFulfilled,true);assert.equal(req.PriceToEstimateFees.ListingPrice.Amount,49.99);
  return Response.json({payload:{FeesEstimateResult:{Status:'Success',FeesEstimateIdentifier:{MarketplaceId:market,IdValue:'child',SellerId:seller,SellerInputIdentifier:req.Identifier},FeesEstimate:{TotalFeesEstimate:{CurrencyCode:'USD',Amount:14.5},FeeDetailList:[{FeeType:'ReferralFee',FinalFee:{CurrencyCode:'USD',Amount:7.5}}]}}}})
 })
 const res=await (await new Entry().fetch(new Request('https://internal/operating-us',{method:'POST',body:JSON.stringify({sellerId:seller,sku:'child',asin:'B012345678',kind:'fees'})}))).json();
 assert.equal(res.ok,true);assert.equal(res.dataset,'amazon_fee_estimate');assert.equal(res.totalFee,14.5)
})
