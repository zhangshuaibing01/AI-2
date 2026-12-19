import {icAll,icOne,icRun,icJson,icParse,icMcpOpen,icConnectionCreds,recordRun} from './integration_core.mjs';

const LISTING='erp_listing', PERFORMANCE='query_product_performance_asin_lists';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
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
 const data={title:f(['local_name','item_name','product_name','title']),fnsku:f(['fnsku']),parent_asin:f(['parent_asin']),status:f(['status_text']),listing_id:f(['id'],scalar),brand:f(['brand_name','brand']),category:f(['category_name','category','large_category_name','big_category_name']),small_category:f(['small_category_name','small_category']),variation:f(['variation_theme','variation_name','variation_attributes']),fulfillment:f(['fulfillment_channel','delivery_method','fulfillment_type','delivery_type','fulfillment_method'],method),listing_date:f(['listing_cdate','listing_create_time','listing_date','listing_start_date','open_date','listing_created_at'],validDate),price:f(['listing_price'],nonnegative),currency:f(['currency_code','currency','listing_currency'],normCurrency),rating:f(['stars'],v=>{const n=num(v);return n!==null&&n>=0&&n<=5?n:null;}),reviews:f(['reviews_num'],integer),bsr:f(['small_rank'],v=>{const n=integer(v);return n>0?n:null;}),fba_available:f(['afn_fulfillable_quantity'],integer),sales7:f(['seven_volume'],integer),sales30:f(['thirty_volume'],integer),inbound_working:f(['afn_inbound_working_quantity'],integer),inbound_shipped:f(['afn_inbound_shipped_quantity'],integer),inbound_receiving:f(['afn_inbound_receiving_quantity'],integer)};
 return Object.fromEntries(Object.entries(data).filter(([,v])=>v!==null));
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
// Only one exact SKU+ASIN+store aggregate, USD and requested date range. The fee fields are report amounts,
// not confirmed per-item costs. Explicit zero is preserved, missing or unknown fields remain absent.
export function extractSkuFees(payload,scope,window){
 const {rows,total}=rowsFrom(payload);if(rows.length!==1||total!==null&&total!==1)return null;
 const r=rows[0];if(!r||typeof r!=='object'||sid(r)!==scope.storeId||sku(r)!==scope.sku||scalar(r.asin??r.ASIN).toUpperCase()!==scope.asin.toUpperCase()||normCurrency(r.currency_code??r.currency)!=='USD')return null;
 if(r.marketplace_id&&scalar(r.marketplace_id)!==scope.marketplaceId||r.mid!=null&&scalar(r.mid)!=='1'||r.start_date&&validDate(r.start_date)!==window.start||r.end_date&&validDate(r.end_date)!==window.end||r.date||r.day)return null;
 const amounts={};for(const k of Object.keys(feeLabels)){const n=num(r[k]);if(n!==null)amounts[k]=n;}
 if(!Object.keys(amounts).length)return null;
 return {source:PERFORMANCE,window,currency:'USD',amounts,units:nonnegative(r.volume),revenue:num(r.amount)};
}
// Inventory uses the exact admitted SKU and unit volume, never ASIN-wide units or orders.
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
export async function loadMcpProfile(db,owner,scope){try{const c=await profileConnection(db,owner,scope);if(!c)return null;const r=await icOne(db,`SELECT * FROM w05_mcp_snapshots WHERE ${scopeWhere}`,...args(owner,c.id,scope));return r?{...r,listing:icParse(r.listing_json,{}),fees:icParse(r.fees_json,{})}:null;}catch{return null;}}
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
   else{fees=extractSkuFees(await mcp.call('action',{toolId:PERFORMANCE,params}),scope,window);if(fees){feeStatus=Object.keys(fees.amounts).length===Object.keys(feeLabels).length?'success':'partial';if(feeStatus==='partial')note.push('部分费用字段未返回');}else note.push('费用接口未返回唯一匹配 SKU、USD 或费用字段');}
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
const fmtTime=v=>v?new Date(Number(v)*1000).toISOString().slice(0,16).replace('T',' ')+' UTC':'尚未获取';
const amount=(v,c='USD')=>v===undefined||v===null?'未返回':`${c} ${Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4})}`;
// Current, exact store/ASIN/SKU Listing facts only. Prefer the most recently
// acquired valid value; fall back to W05's exact-SKU snapshot with its own timestamp.
export function identityListingMetrics({live={},checkedAt=null,snapshot=null}={}){
 const observations=[{facts:live||{},at:Number(checkedAt)||0,source:"领星 Listing 同步",archive:false}];
 if(snapshot?.listing_at)observations.push({facts:snapshot.listing||{},at:Number(snapshot.listing_at),source:"W05 最近有效档案快照",archive:true});
 observations.sort((a,b)=>b.at-a.at);
 const number=(v)=>typeof v==="number"&&Number.isFinite(v);
 const positive=v=>number(v)&&v>0;
 const integer=v=>number(v)&&Number.isSafeInteger(v)&&v>=0;
 const definitions=[
  {key:"price",label:"当前售价",valid:positive,format:(v,f)=>({value:v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}),unit:/^[A-Z]{3}$/.test(f.currency||"")?f.currency:"币种待核实"})},
  {key:"rating",label:"评分",valid:v=>positive(v)&&v<=5,format:v=>({value:v.toLocaleString("en-US",{minimumFractionDigits:1,maximumFractionDigits:2}),unit:"/ 5"})},
  {key:"reviews",label:"评论数",valid:integer,format:v=>({value:v.toLocaleString("en-US"),unit:"条"})},
  {key:"bsr",label:"小类排名",valid:v=>integer(v)&&v>0,format:(v,f)=>({value:"#"+v.toLocaleString("en-US"),unit:"",category:f.small_category||""})}
 ];
 return definitions.map(d=>{
  const found=observations.find(o=>d.valid(o.facts[d.key]));
  return found?{key:d.key,label:d.label,...d.format(found.facts[d.key],found.facts),at:found.at,source:found.source,archive:found.archive}:{key:d.key,label:d.label,value:null,unit:"",at:0,source:"领星未返回有效字段",archive:false};
 });
}
export function renderIdentityListingMetrics(options){
 const metrics=identityListingMetrics(options),available=metrics.filter(m=>m.value!==null);
 const stamp=v=>v?new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(v*1000))+"（北京时间）":"时间待核实";
 const source=available.length?(available.some(m=>m.archive)?"领星 Listing · 含最近有效档案快照":"领星 Listing · "+stamp(Math.max(...available.map(m=>m.at)))):"领星 Listing 指标尚未获取";
 return '<div class="identity-metrics" aria-label="当前商品指标">'+metrics.map(m=>{
  const title=m.value===null?m.source:m.source+" · "+stamp(m.at)+(m.category?" · 小类："+m.category:"");
  return '<div class="identity-metric" data-identity-metric="'+esc(m.key)+'" title="'+esc(title)+'"><span class="identity-metric-label">'+esc(m.label)+'</span><div class="identity-metric-number'+(m.value===null?' is-missing':'')+'"><strong>'+esc(m.value??"—")+'</strong>'+(m.unit?'<small>'+esc(m.unit)+'</small>':'')+'</div>'+(m.key==="bsr"&&m.category?'<span class="identity-metric-category" title="'+esc(m.category)+'">'+esc(m.category)+'</span>':'')+'</div>';
 }).join("")+'<span class="identity-metric-source">'+esc(source)+'</span></div>';
}
export function renderMcpProfileCard({snapshot,product,action,basePath,tab='basic',lastChecked}){
 const live=product.listingFacts||{},stored=snapshot?.listing||{};const f=snapshot?.listing_at?stored:live;const fees=snapshot?.fees||{},nums=fees.amounts||{};const valid=!!snapshot?.fees_at&&!!fees.window;const status=snapshot?.status;
 const facts=[['外部商品名称',f.title],['FNSKU',f.fnsku],['Parent ASIN',f.parent_asin],['外部状态',f.status],['品牌',f.brand],['类目',f.category],['小类目',f.small_category],['变体属性',f.variation],['配送方式',f.fulfillment],['Listing 上架/创建日期',f.listing_date],['Listing 售价',f.price==null?null:amount(f.price,f.currency||'币种未返回')],['评分',f.rating],['评论数',f.reviews],['小类排名',f.bsr],['FBA 可售库存',f.fba_available]];
 const form=`<form method="post" action="${esc(action)}" data-w05-refresh><input type="hidden" name="return_path" value="${esc(basePath)}"><input type="hidden" name="return_tab" value="${esc(tab)}"><button type="submit" class="w05-fetch-button">从领星 MCP 获取 / 更新</button></form>`;
 return `<section class="archive-cost-summary w05-mcp-card" id="w05-mcp-card"><div class="archive-cost-title"><h3>领星 MCP · 外部资料</h3>${form}</div><p class="w05-mcp-status" data-w05-message role="status">${status?`<span class="status-tag ${status==='success'?'ok':status==='failed'?'bad':'warn'}">${status==='success'?'已获取':status==='failed'?'获取失败':'部分获取'}</span> ${esc(snapshot.note||'')}`:'<span class="status-tag warn">尚未手动获取</span>'}</p><p class="field-note">当前 SKU：${esc(product.sku)} · 最近手动获取 ${esc(fmtTime(snapshot?.attempted_at))} · Listing ${esc(fmtTime(snapshot?.listing_at||lastChecked))} · 费用 ${esc(fmtTime(snapshot?.fees_at))}</p>${tab==='basic'?`<dl class="archive-cost-details">${facts.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v??'未返回')}</dd>`).join('')}</dl>`:''}<h3>领星费用报表（${valid?esc(fees.window.start+' 至 '+fees.window.end):'最近30个完整自然日'}）</h3><p class="field-note">同店铺、ASIN、MSKU 的 USD 周期费用原字段，未确认单件口径或费用方向前不自动覆盖成本版本。${valid?'费用报表记录于 '+esc(fmtTime(snapshot.fees_at))+'。':''}</p><dl class="archive-cost-details">${Object.entries(feeLabels).map(([k,l])=>`<dt>${l}（周期）</dt><dd>${esc(amount(nums[k]))}</dd>`).join('')}</dl>${valid?`<p class="field-note">同期销量：${esc(fees.units??'未返回')} · 销售额：${esc(amount(fees.revenue))}</p>`:''}</section>`;
}
