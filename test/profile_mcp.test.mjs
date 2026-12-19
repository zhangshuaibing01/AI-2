import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {listingFacts,matchListing,skuFeeRequest,extractSkuFees,feeWindow,refreshMcpProfile,loadMcpProfile,renderMcpProfileCard,identityListingMetrics,renderIdentityListingMetrics} from '../src/profile_mcp.mjs';
const scope={connectionName:'MCP',customerId:'10875965',storeId:'7',marketplaceId:'ATVPDKIKX0DER',asin:'B000000001',sku:'SKU-1'};
const row={store_id:'7',marketplace_id:scope.marketplaceId,mid:'1',principal_uids:['10875965'],asin:scope.asin,msku:scope.sku,brand_name:'Brand <test>',item_name:'title',fnsku:'FN-1',parent_asin:'PARENT',status_text:'active',listing_price:15.2,currency_code:'USD',stars:4.5,reviews_num:0,afn_fulfillable_quantity:0,delivery_method:'AFN',small_rank:10,listing_cdate:'2026-01-12 02:00:00',password:'NO-RAW-SECRET'};
const window=feeWindow(new Date('2026-12-18T12:00:00Z'));
const detail={data:{toolType:'read',inputSchema:{type:'object',properties:{offset:{type:'integer'},length:{type:'integer'},sids:{type:'string'},mids:{type:'string'},search_field:{type:'string',enum:['asin','msku']},search_value:{type:'array'},summary_field:{type:'string',enum:['asin','msku']},summary_field_level1:{type:'string'},summary_field_level2:{type:'string'},turn_on_summary:{type:'integer'},date_type:{type:'string',enum:['purchase','settlement']},date_range_type:{type:'integer'},currency_code:{type:'string'},query_order_profit:{type:'boolean'},date_view_order_type:{type:'integer'},start_date:{type:'string'},end_date:{type:'string'}},required:['offset','length']}}};
const feeRow={sid:'7',asin:scope.asin,msku:scope.sku,currency_code:'USD',volume:10,amount:150,purchase_costs:-35,logistics_costs:0,fulfillment_fee:-30,selling_fee:-22.5};
const pack=r=>({data:{data:{total:1,list:[r]}}});
function fixture(){
 const sql=new DatabaseSync(':memory:');for(const name of ['0001_admin.sql','0017_p12_integration_center.sql','0035_w05_profile_mcp.sql'])sql.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));sql.exec('INSERT INTO admin(id) VALUES(1)');
 const db={prepare(q){return{bind(...a){const s=sql.prepare(q);return{all(){return{results:s.all(...a)}},first(){return s.get(...a)},run(){return{meta:s.run(...a)}}}}}}};
 sql.exec("INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('c',1,'lingxing_mcp','MCP','enabled','connected','valid')");
 sql.exec("INSERT INTO ic_stores(id,owner_id,customer_id,connection_id,store_key,name,marketplace_id,auth_status,mapping_status) VALUES('store',1,'10875965','c','7','US','ATVPDKIKX0DER','valid','verified')");
 sql.exec("INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_key,marketplace_id,asin,parent_asin,identity_type,identity_verified,mapping_status) VALUES('d',1,'c','i','10875965','7','ATVPDKIKX0DER','B000000001','PARENT','child',1,'verified')");
 sql.exec("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,connection_name,customer_id,store_id,asin,status,ops_enabled,identity_verified) VALUES('a',1,'i','d','c','MCP','10875965','7','B000000001','completed',1,1)");
 sql.exec("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku) VALUES('sku1',1,'d','B000000001','SKU-1'),('sku2',1,'d','B000000001','SKU-2')");
 return {db,sql};
}
const credentials=async()=>({address:'https://mcp.lingxing.com/test',key:'SECRET-KEY'});
test('Listing only accepts exact owner/store/site/ASIN/MSKU and whitelists normalized attributes',()=>{
 assert.ok(matchListing(row,scope));for(const x of [{store_id:'8'},{msku:'SKU-2'},{principal_uids:['other']},{marketplace_id:'OTHER'},{mid:'2'},{asin:'OTHER'}])assert.equal(matchListing({...row,...x},scope),false);
 const f=listingFacts(row);assert.equal(f.brand,'Brand <test>');assert.equal(f.price,15.2);assert.equal(f.reviews,0);assert.equal(f.fba_available,0);assert.equal(f.fulfillment,'FBA');assert.equal(f.listing_date,'2026-01-12');assert.equal(f.password,undefined);
 assert.deepEqual(listingFacts({listing_price:null,stars:100,small_rank:0,reviews_num:'',afn_fulfillable_quantity:-1,listing_cdate:'2026-02-30'}),{});
});
test('Fee query validates read schema and exact returned granularity, retains zero and signed amounts',()=>{
 const req=skuFeeRequest(detail,scope,window);assert.equal(req.sids,'7');assert.deepEqual(req.search_value,['SKU-1']);assert.equal(req.summary_field,'msku');assert.equal(req.currency_code,'USD');assert.equal(req.query_order_profit,true);assert.equal(req.start_date,'2026-11-18');assert.equal(req.end_date,'2026-12-17');
 assert.equal(skuFeeRequest({data:{...detail.data,toolType:'write'}},scope,window),null);
 const got=extractSkuFees(pack(feeRow),scope,window);assert.equal(got.amounts.logistics_costs,0);assert.equal(got.amounts.purchase_costs,-35);
 for(const x of [{msku:undefined},{msku:'SKU-2'},{asin:'OTHER'},{sid:'8'},{currency_code:'CNY'},{currency_code:undefined},{date:'2026-12-01'},{start_date:'2026-12-01'}])assert.equal(extractSkuFees(pack({...feeRow,...x}),scope,window),null);
 assert.equal(extractSkuFees({data:{list:[feeRow,feeRow]}},scope,window),null);
 assert.deepEqual(extractSkuFees(pack({...feeRow,logistics_costs:null,purchase_costs:'',fulfillment_fee:null}),scope,window).amounts,{selling_fee:-22.5});
});
test('Refresh persists only current authorized SKU, preserves old snapshot on retrieval failure and refuses revoked access',async()=>{
 const {db,sql}=fixture();const calls=[];let mode='good';
 const open=async()=>({call:async(name,a)=>{calls.push([name,a]);if(a.toolId==='erp_listing'){if(mode==='fail')throw Error('network');return pack({...row,brand_name:mode==='partial'?'New Brand':row.brand_name})}if(name==='search')return detail;if(a.toolId==='query_product_performance_asin_lists'){if(mode==='partial')return pack({...feeRow,currency_code:'CNY'});if(mode==='revoke'){sql.exec("UPDATE ic_product_admissions SET ops_enabled=0,generation=generation+1 WHERE id='a'");}return pack(feeRow)}throw Error('unexpected tool');}});
 let r=await refreshMcpProfile({db,owner:1,scope,master:'x',open,credentials,now:new Date('2026-12-18T12:00:00Z')});assert.equal(r.status,'success');assert.equal(r.snapshot.fees.amounts.logistics_costs,0);assert.equal(calls.length,3);
 const state=sql.prepare('SELECT * FROM w05_mcp_snapshots').get();assert.ok(!JSON.stringify(state).includes('SECRET'));assert.equal(sql.prepare('SELECT count(*) n FROM ic_runs').get().n,2);
 const norm=await loadMcpProfile(db,1,scope);assert.equal(norm.listing.brand,'Brand <test>');assert.equal(await loadMcpProfile(db,1,{...scope,sku:'SKU-2'}),null);
 let html=renderMcpProfileCard({snapshot:norm,product:{sku:scope.sku},action:'/products/profile-refresh',basePath:'/products/overview'});assert.match(html,/从领星 MCP 获取 \/ 更新/);assert.match(html,/Brand &lt;test&gt;/);assert.match(html,/USD 0.00/);assert.match(html,/不自动覆盖成本版本/);assert.doesNotMatch(html,/NO-RAW-SECRET/);
 mode='partial';r=await refreshMcpProfile({db,owner:1,scope,master:'x',open,credentials});assert.equal(r.status,'partial');assert.equal(r.snapshot.listing.brand,'New Brand');assert.equal(r.snapshot.fees.amounts.purchase_costs,-35);
 mode='fail';r=await refreshMcpProfile({db,owner:1,scope,master:'x',open,credentials});assert.equal(r.status,'failed');assert.equal(r.snapshot.listing.brand,'New Brand');
 const count=calls.length;r=await refreshMcpProfile({db,owner:1,scope:{...scope,sku:'UNAUTHORIZED'},master:'x',open,credentials});assert.equal(r.denied,true);assert.equal(calls.length,count);
 mode='revoke';r=await refreshMcpProfile({db,owner:1,scope,master:'x',open,credentials});assert.equal(r.denied,true);assert.equal(await loadMcpProfile(db,1,scope),null);assert.equal(sql.prepare('SELECT status FROM w05_mcp_snapshots').get().status,'failed');
});

test('Compact identity metrics display fresh exact SKU facts, preserve valid zero reviews and never fabricate missing rank',()=>{
 const live=listingFacts(row);
 const m=Object.fromEntries(identityListingMetrics({live,checkedAt:200,snapshot:{listing:{price:999,currency:'USD',reviews:12},listing_at:100}}).map(v=>[v.key,v]));
 assert.equal(m.price.value,'15.20');assert.equal(m.price.unit,'USD');assert.equal(m.rating.value,'4.5');assert.equal(m.reviews.value,'0');assert.equal(m.bsr.value,'#10');assert.equal(m.price.archive,false);
 const later=Object.fromEntries(identityListingMetrics({live,checkedAt:200,snapshot:{listing:{price:16,currency:'USD',reviews:12},listing_at:300}}).map(v=>[v.key,v]));
 assert.equal(later.price.value,'16.00');assert.equal(later.price.archive,true);assert.equal(later.price.at,300);assert.equal(later.rating.at,200);
 const missing=identityListingMetrics({live:{price:0,rating:0,reviews:0,bsr:-1}});
 assert.deepEqual(missing.map(v=>v.value),[null,null,'0',null]);
 assert.match(renderIdentityListingMetrics({live:{...live,small_category:'<x>'},checkedAt:200}),/&lt;x&gt;/);
 assert.doesNotMatch(renderIdentityListingMetrics({live:{...live,small_category:'<x>'},checkedAt:200}),/<x>/);
});
test('Listing-only manual update does not request fees and keeps existing fee data',async()=>{
 const {db,sql}=fixture();const calls=[];
 const open=async()=>({call:async(name,args)=>{calls.push(args.toolId);if(args.toolId==='erp_listing')return pack(row);if(name==='search')return detail;return pack(feeRow);}});
 let r=await refreshMcpProfile({db,owner:1,scope,master:'x',open,credentials});
 assert.equal(r.status,'success');const before=await loadMcpProfile(db,1,scope);
 calls.length=0;
 r=await refreshMcpProfile({db,owner:1,scope,master:'x',open,credentials,listingOnly:true});
 assert.deepEqual(calls,['erp_listing']);assert.equal(r.status,'success');
 const after=await loadMcpProfile(db,1,scope);
 assert.deepEqual(after.fees,before.fees);assert.equal(after.fees_at,before.fees_at);
 sql.close();
});
test('Inventory-only refresh falls back to exact SKU quantities, skips fee calculation and preserves explicit zero',async()=>{
 const {db,sql}=fixture(),calls=[];
 const open=async()=>({call:async(name,a)=>{calls.push([name,a]);if(a.toolId==='erp_listing')return pack(row);if(name==='search')return detail;
 return pack({...feeRow,volume:a.params.start_date==='2026-11-18'?600:0});}});
 const r=await refreshMcpProfile({db,owner:1,scope,master:'x',open,credentials,now:new Date('2026-12-18T12:00:00Z'),listingOnly:true,inventoryOnly:true});
 assert.equal(r.status,'success');assert.equal(r.snapshot.listing.sales30,600);assert.equal(r.snapshot.listing.sales7,0);
 assert.deepEqual(r.snapshot.listing.sales30_window,window);
 assert.equal(calls.length,4);assert.equal(calls[2][1].params.query_order_profit,false);assert.equal(calls[2][1].params.summary_field,'msku');
 assert.equal(r.snapshot.fees_at,undefined);
 sql.close();
});
