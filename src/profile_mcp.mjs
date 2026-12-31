import {catalogFacts} from './catalog_facts.mjs'
import {icAll,icOne,icRun,icJson,icParse,icMcpOpen,icConnectionCreds,recordRun} from "./integration_core.mjs";
const LISTING='erp_listing', PERFORMANCE='query_product_performance_asin_lists';
const str=(v,n=300)=>typeof v==='string'?v.trim().slice(0,n):'';
const scalar=(v,n=100)=>typeof v==='string'||typeof v==='number'?String(v).trim().slice(0,n):'';
const num=v=>v===null||v===undefined||typeof v==='boolean'||(typeof v!=='number'&&typeof v!=='string')||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v);
const validDate=v=>{const d=scalar(v,40).slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d?d:'';};
const value=(row,keys,parse)=>{for(const key of keys){if(!Object.hasOwn(row,key))continue;const v=parse(row[key]);if(v!==null&&v!==undefined&&v!=='')return v;}return null;};
const normCurrency=v=>{const s=str(v,10).toUpperCase();return /^[A-Z]{3}$/.test(s)?s:null;};
const nonnegative=v=>{const n=num(v);return n!==null&&n>=0?n:null;};
const integer=v=>{const n=nonnegative(v);return n!==null&&Number.isSafeInteger(n)?n:null;};
const method=v=>{const s=str(v,30).toUpperCase();return s==='AFN'||s==='FBA'?'FBA':s==='MFN'||s==='FBM'?'FBM':null;};
const feeLabels={purchase_costs:'采购成本',logistics_costs:'物流费用',fulfillment_fee:'履约配送费',selling_fee:'平台销售佣金'};
export function listingFacts(row){
 const f=(k,p=str)=>value(row,k,p);
 const data={title:f(['item_name','title','product_name','local_name']),fnsku:f(['fnsku']),parent_asin:f(['parent_asin']),status:f(['status_text']),listing_id:f(['id'],scalar),brand:f(['brand_name','brand']),category:f(['category_name','category','large_category_name','big_category_name']),small_category:f(['small_category_name','small_category']),variation:f(['variation_theme','variation_name','variation_attributes']),fulfillment:f(['fulfillment_channel','delivery_method','fulfillment_type','delivery_type','fulfillment_method'],method),listing_date:f(['listing_cdate','listing_create_time','listing_date','listing_start_date','open_date','listing_created_at'],validDate),price:f(['listing_price'],nonnegative),currency:f(['currency_code','currency','listing_currency'],normCurrency),rating:f(['stars'],v=>{const n=num(v);return n!==null&&n>=0&&n<=5?n:null;}),reviews:f(['reviews_num'],integer),bsr:f(['small_rank'],v=>{const n=integer(v);return n>0?n:null;}),fba_available:f(['afn_fulfillable_quantity'],integer),reserved:f(['afn_reserved_quantity'],integer),unfulfillable:f(['afn_unsellable_quantity'],integer),sales7:f(['seven_volume'],integer),sales30:f(['thirty_volume'],integer),inbound_working:f(['afn_inbound_working_quantity'],integer),inbound_shipped:f(['afn_inbound_shipped_quantity'],integer),inbound_receiving:f(['afn_inbound_receiving_quantity'],integer)};
 const image=catalogFacts(row).image_url;return {...Object.fromEntries(Object.entries(data).filter(([,v])=>v!==null)),...(image?{image_url:image}:{})};
}
const sid=r=>scalar(r.store_id??r.sid??r.storeId??r.shop_id??(Array.isArray(r.sids)&&r.sids.length===1?r.sids[0]:r.sids));
const sku=r=>scalar(r.msku??r.seller_sku,500);
function principalMatches(r,customer){const p=Array.isArray(r.principal_uids)?r.principal_uids.map(String):String(r.principal_uids??'').split(/[,，\s]+/);return p.includes(String(customer));}
export function matchListing(row,scope){return sid(row)===scope.storeId&&scalar(row.asin).toUpperCase()===scope.asin.toUpperCase()&&scalar(row.msku??row.seller_sku??row.local_sku??row.sku,500)===scope.sku&&scalar(row.marketplace_id)===scope.marketplaceId&&scalar(row.mid)==='1'&&principalMatches(row,scope.customerId);}
function rowsFrom(payload){const d=payload?.data?.data??payload?.data??payload;const rows=Array.isArray(d)?d:Array.isArray(d?.list)?d.list:Array.isArray(d?.records)?d.records:Array.isArray(d?.rows)?d.rows:Array.isArray(d?.data)?d.data:d?.asin?[d]:[];const total=num(d?.total??payload?.data?.total);return {rows,total};}
const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function feeWindow(now=new Date()){const local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);const end=shift(local,-1);return {start:shift(end,-29),end};}
export function skuFeeRequest(detail,scope,window){
 const d=detail?.data?.data??detail?.data??detail;
 if(d?.toolType!=='read')return null;
 const p=d?.inputSchema?.properties;if(!p||typeof p!=='object')return null;
 const out={offset:0,length:20,sids:scope.storeId,mids:'1',search_field:'msku',search_value:[scope.sku],summary_field:'msku',summary_field_level1:'msku',summary_field_level2:'',turn_on_summary:0,date_type:'purchase',date_range_type:0,currency_code:'USD',query_order_profit:true,date_view_order_type:0,start_date:window.start,end_date:window.end};
 const required=['offset','length','sids','search_field','search_value','summary_field','date_type','currency_code','query_order_profit','start_date','end_date'];
 if(required.some(k=>!Object.hasOwn(p,k)))return null;
 const args={};for(const [k,v] of Object.entries(out)){if(!Object.hasOwn(p,k))continue;const type=Array.isArray(v)?'array':typeof v==='number'?'integer':typeof v;if(p[k].type&&p[k].type!==type&&!(type==='integer'&&p[k].type==='number'))return null;if(p[k].enum&&!p[k].enum.includes(v))return null;args[k]=v;}
 if((d.inputSchema.required||[]).some(k=>!Object.hasOwn(args,k)))return null;
 return args;
}
function skuIssue(payload,scope,window){
 const {rows,total}=rowsFrom(payload);
 if(rows.length!==1||total!==null&&total!==1)return '返回行数不唯一或未命中（'+rows.length+'）';
 const r=rows[0];
 if(!r||sid(r)!==scope.storeId)return '店铺标识缺失或冲突';
 if(sku(r)!==scope.sku)return 'MSKU缺失或冲突';
 if(scalar(r.asin??r.ASIN).toUpperCase()!==scope.asin.toUpperCase())return 'ASIN缺失或冲突';
 if(normCurrency(r.currency_code??r.currency)!=='USD'||[r.currency,r.currency_code].some(x=>x!=null&&x!==''&&normCurrency(x)!=='USD'))return 'USD币种缺失或冲突';
 if(r.marketplace_id&&scalar(r.marketplace_id)!==scope.marketplaceId||r.mid!=null&&scalar(r.mid)!=='1'||r.start_date&&validDate(r.start_date)!==window.start||r.end_date&&validDate(r.end_date)!==window.end||r.date||r.day)return '站点或日期不匹配';
 if([r.sid,r.store_id,r.storeId,r.shop_id,r.sids].some(v=>v!=null&&v!==''&&String(v)!==scope.storeId)||[r.msku,r.seller_sku].some(v=>v!=null&&v!==''&&String(v)!==scope.sku)||[r.asin,r.ASIN].some(v=>v!=null&&v!==''&&String(v).toUpperCase()!==scope.asin.toUpperCase()))return '身份字段冲突';
 if(['day','date','stat_date','date_view','report_date'].some(k=>r[k]!=null&&r[k]!=='')||['startDate','date_start'].some(k=>r[k]&&validDate(r[k])!==window.start)||['endDate','date_end'].some(k=>r[k]&&validDate(r[k])!==window.end))return '日期不匹配';
 return '';
}
export function feeIssue(payload,scope,window){
 const issue=skuIssue(payload,scope,window);
 if(issue)return issue;
 const r=rowsFrom(payload).rows[0];
 return Object.keys(feeLabels).some(k=>num(r[k])!==null)?'':'身份匹配但未返回四项可识别费用';
}
// Use the same scoped MSKU response even if fee columns are absent.
// Unmapped monetary fields are source observations, never verified unit costs.
export function skuObservation(payload,scope,window){
 if(skuIssue(payload,scope,window))return null;
 const r=rowsFrom(payload).rows[0],counts={},rawAmounts={};
 for(const key of ['volume','order_items','sessions_total','fba_refunds_quantity','fbm_refunds_quantity','clicks','ad_order_quantity','impressions']){
  const n=integer(r[key]);if(n!==null)counts[key]=n;
 }
 for(const key of ['amount','spend','ad_sales_amount','gross_profit','order_profit','net_profit','settlement_profit','purchase_costs','logistics_costs','fulfillment_fee','selling_fee','storage_fee','refund_amount','predict_gross_profit','shared_cost_of_advertising','ads_sp_cost','ads_sd_cost','shared_ads_sspaot_cost','shared_ads_sbv_cost','shared_ads_al_cost','shared_ads_sb_cost','shared_ads_sar_cost','shared_ads_cc_cost','fba_fee','commission','purchase_cost','logistics_cost']){
  const n=num(r[key]);if(n!==null)rawAmounts[key]=n;
 }
 const availableFields=Object.keys(r).filter(k=>/^[a-z_]{2,50}$/.test(k)&&/(?:profit|cost|fee|commission|refund)/.test(k)&&!/(?:key|secret|token|pass)/.test(k)).slice(0,40);
 return {source:PERFORMANCE,grain:'store/msku/period',window,currency:'USD',counts,rawAmounts,availableFields,amountsVerified:false};
}
export function extractSkuFees(payload,scope,window){
 if(feeIssue(payload,scope,window))return null;
 const r=rowsFrom(payload).rows[0];
 const amounts={};for(const k of Object.keys(feeLabels)){const n=num(r[k]);if(n!==null)amounts[k]=n;}
 if(!Object.keys(amounts).length)return null;
 return {source:PERFORMANCE,window,currency:'USD',amounts,units:nonnegative(r.volume),revenue:num(r.amount)};
}
export function extractSkuSales(payload,scope,window){
 const {rows,total}=rowsFrom(payload);if(rows.length!==1||total!==null&&total!==1)return null;
 const r=rows[0];if(!r||sid(r)!==scope.storeId||sku(r)!==scope.sku||scalar(r.asin??r.ASIN).toUpperCase()!==scope.asin.toUpperCase())return null;
 if(r.marketplace_id&&scalar(r.marketplace_id)!==scope.marketplaceId||r.mid!=null&&scalar(r.mid)!=='1'||r.start_date&&validDate(r.start_date)!==window.start||r.end_date&&validDate(r.end_date)!==window.end||r.date||r.day)return null;
 return integer(r.volume);
}
const scopeWhere='owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?';
const args=(owner,connectionId,s)=>[owner,connectionId,s.customerId,s.storeId,s.marketplaceId,s.asin,s.sku];
export async function profileConnection(db,owner,scope){
 // Pin to enabled Lingxing P12 connection and actual admitted product. Never trust form-supplied MCP names.
 const rows=await icAll(db,`SELECT c.*,a.id AS admission_id,a.generation AS admission_generation FROM ic_connections c JOIN ic_product_admissions a ON a.owner_id=c.owner_id AND a.connection_id=c.id JOIN ic_discovered_products d ON d.owner_id=a.owner_id AND d.id=a.discovery_product_id AND d.connection_id=c.id AND d.customer_id=a.customer_id AND d.store_key=a.store_id AND d.asin=a.asin JOIN ic_product_skus k ON k.owner_id=d.owner_id AND k.discovery_product_id=d.id AND k.asin=d.asin JOIN ic_stores s ON s.owner_id=c.owner_id AND s.connection_id=c.id AND s.customer_id=a.customer_id AND s.store_key=a.store_id AND s.marketplace_id=d.marketplace_id WHERE c.owner_id=? AND c.remark_name=? AND c.source_type='lingxing_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status<>'error' AND a.customer_id=? AND a.store_id=? AND d.marketplace_id=? AND a.asin=? AND k.sku=? AND a.ops_enabled=1 AND a.identity_verified=1 AND a.external_accessible=1 AND a.status NOT IN ('disabled','blocked','auth_invalid') AND d.identity_verified=1 AND d.mapping_status='verified' AND s.auth_status='valid' AND s.mapping_status='verified' LIMIT 2`,owner,scope.connectionName,scope.customerId,scope.storeId,scope.marketplaceId,scope.asin,scope.sku);return rows.length===1?rows[0]:null;
}
const matchConnection=(a,b)=>a&&b&&a.id===b.id&&a.admission_id===b.admission_id&&a.admission_generation===b.admission_generation;
export async function refreshMcpProfile({db,owner,master,scope,open=icMcpOpen,credentials=icConnectionCreds,now=new Date(),listingOnly=false,inventoryOnly=false}){
 const c=await profileConnection(db,owner,scope);if(!c)return {ok:false,denied:true,note:'当前 SKU 未在有效的领星 MCP 准入范围内，未调用外部接口。'};
 const started=Date.now(),old=await icOne(db,`SELECT * FROM w05_mcp_snapshots WHERE ${scopeWhere}`,...args(owner,c.id,scope));
 let listing=null,fees=null,note=[],listingStatus='error',feeStatus='error';
 try{
  const cred=await credentials(db,owner,master,c);
  if(!cred?.address||!cred?.key||new URL(cred.address).protocol!=='https:'||!/(^|\.)lingxing\.com$/.test(new URL(cred.address).hostname))throw Error('config');
  const mcp=await open(cred.address,cred.key,25000,cred.header_name);
  // Use the proven erp_listing request contract and stop only after finding the exact identity.
  try{
   for(let offset=0,page=0;page<3;page++){
    const payload=await mcp.call('action',{toolId:LISTING,params:{offset,length:200,pvi_ids:'',principal_uids:scope.customerId,mids:'1'}});
    const {rows,total}=rowsFrom(payload);const matches=rows.filter(r=>r&&typeof r==='object'&&matchListing(r,scope));
    if(matches.length===1){listing=listingFacts(matches[0]);listingStatus='success';break;}
    if(matches.length>1){note.push('领星返回重复 SKU，身份未能唯一确认');break;}
    offset+=rows.length;if(!rows.length||total!==null&&offset>=total)break;
   }
   if(listing===null)note.push('Listing 未返回唯一匹配店铺/ASIN/SKU');
  }catch{note.push('Listing 读取失败，保留此前成功资料');}
  if(listing!==null&&inventoryOnly&&(listing.sales7===undefined||listing.sales30===undefined)){
   try{
    const w=feeWindow(now),detail=await mcp.call('search',{toolId:PERFORMANCE});
    for(const days of [30,7]){
     const k='sales'+days;if(listing[k]!==undefined)continue;
     const window={start:shift(w.end,1-days),end:w.end},params=skuFeeRequest(detail,scope,window);
     if(!params)continue;
     params.query_order_profit=false;
     const units=extractSkuSales(await mcp.call('action',{toolId:PERFORMANCE,params}),scope,window);
     if(units!==null){listing[k]=units;listing[k+'_window']=window;}
    }
    if(listing.sales7===undefined&&listing.sales30===undefined)note.push('当前SKU销量数据未取得，不使用ASIN销量代替');
   }catch{note.push('SKU销量查询暂不可用');}
  }
  if(listing!==null&&!listingOnly){try{
   const window=feeWindow(now);const detail=await mcp.call('search',{toolId:PERFORMANCE});const params=skuFeeRequest(detail,scope,window);
   if(!params)note.push('领星费用查询的只读 SKU 参数尚未核实');
   else{const raw=await mcp.call('action',{toolId:PERFORMANCE,params});const observed=skuObservation(raw,scope,window);
    if(observed)listing.skuPeriod=observed;
    fees=extractSkuFees(raw,scope,window);if(fees){feeStatus=Object.keys(fees.amounts).length===Object.keys(feeLabels).length?'success':'partial';if(feeStatus==='partial')note.push('部分费用字段未返回');}else note.push('费用接口：'+feeIssue(raw,scope,window));}
  }catch{note.push('费用查询失败，保留此前成功资料');}}
 }catch{note.push('领星 MCP 连接暂不可用，保留此前成功资料');}
 // A revoke/scope change during external reads must not write the snapshot.
 const current=await profileConnection(db,owner,scope);if(!matchConnection(c,current))return {ok:false,denied:true,note:'读取期间准入已变化，结果未保存。'};
 const listingComplete=listing!==null,feeComplete=fees!==null;
 const status=listingOnly?(listingComplete?'success':'failed'):listingComplete&&feeStatus==='success'?'success':listingComplete||feeComplete?'partial':'failed';
 const summary=(status==='success'?(inventoryOnly?'当前SKU库存快照已更新'+(listing.sales7!==undefined||listing.sales30!==undefined?'，销量已取得':'，销量待获取'):listingOnly?'当前SKU Listing 已获取':'Listing 和费用已获取'):status==='partial'?'部分资料已获取':'本次获取未完成')+(note.length?'；'+note.join('；'):'');
 // Store only normalized whitelisted facts. Failed sections retain their last successful snapshot+date.
 // Never copy previous period fees into a new period when partial; show previous snapshot only when the new fee request failed.
 const timestamp=Math.floor(Date.now()/1000);
 await icRun(db,`INSERT INTO w05_mcp_snapshots(owner_id,connection_id,customer_id,store_id,marketplace_id,asin,sku,listing_json,listing_at,fees_json,fees_at,attempted_at,status,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,connection_id,customer_id,store_id,marketplace_id,asin,sku) DO UPDATE SET listing_json=CASE WHEN excluded.listing_at IS NULL THEN w05_mcp_snapshots.listing_json ELSE excluded.listing_json END,listing_at=COALESCE(excluded.listing_at,w05_mcp_snapshots.listing_at),fees_json=CASE WHEN excluded.fees_at IS NULL THEN w05_mcp_snapshots.fees_json ELSE excluded.fees_json END,fees_at=COALESCE(excluded.fees_at,w05_mcp_snapshots.fees_at),attempted_at=excluded.attempted_at,status=excluded.status,note=excluded.note`,...args(owner,c.id,scope),icJson(listing??{}),listingComplete?timestamp:null,icJson(fees??{}),feeComplete?timestamp:null,timestamp,status,summary);
 try{for(const [toolId,st,section] of [[LISTING,listingStatus,listing],[PERFORMANCE,feeStatus,fees]]){if(toolId===PERFORMANCE&&(!listingComplete||listingOnly))continue;await recordRun(db,owner,{connectionId:c.id,toolId,customerId:scope.customerId,storeId:scope.storeId,featureKey:'p02.w05_mcp_refresh',status:st,durationMs:Date.now()-started,requestSummary:{asin:scope.asin,sku:scope.sku,window:toolId===PERFORMANCE?feeWindow(now):null},responseSummary:{field_count:toolId===LISTING?Object.keys(section||{}).length:Object.keys(section?.amounts||{}).length},validObjects:section?1:0,expectedObjects:1,fieldsComplete:st==='success'?1:0,errorMessage:st==='error'?summary:''});}}catch{}
 const snapshot={listing:listing??icParse(old?.listing_json,{}),fees:fees??icParse(old?.fees_json,{}),status,note:summary,attempted_at:timestamp,listing_at:listingComplete?timestamp:old?.listing_at,fees_at:feeComplete?timestamp:old?.fees_at};
 return {ok:listingComplete||feeComplete,status,note:summary,snapshot};
}
