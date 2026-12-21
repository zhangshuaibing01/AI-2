import {icAll as all,icOne as one,icRun as run,icParse as parse,icHash,icMcpOpen,icConnectionCreds,recordRun} from "./integration_core.mjs";
const TOOL="query_product_performance_asin_lists";
const txt=(v,n=400)=>typeof v==="string"?v.trim().slice(0,n):"";
const num=v=>v===null||v===undefined||v===""||typeof v==="boolean"||!Number.isFinite(Number(v))?null:Number(v);
const array=v=>Array.isArray(v)?v:[];
export const scopeSql=` FROM ic_product_admissions a JOIN ic_discovered_products d ON d.id=a.discovery_product_id AND d.owner_id=a.owner_id AND d.connection_id=a.connection_id AND d.customer_id=a.customer_id AND d.store_key=a.store_id AND d.asin=a.asin JOIN ic_connections c ON c.id=a.connection_id AND c.owner_id=a.owner_id JOIN ic_stores s ON s.owner_id=a.owner_id AND s.connection_id=a.connection_id AND s.store_key=a.store_id AND s.customer_id=a.customer_id WHERE a.ops_enabled=1 AND a.external_accessible=1 AND a.status NOT IN ('disabled','blocked','auth_invalid') AND a.identity_verified=1 AND d.identity_verified=1 AND d.mapping_status<>'conflict' AND d.identity_type IN ('child','standalone') AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status<>'error' AND s.auth_status='valid' AND s.mapping_status<>'conflict' AND d.marketplace_id='ATVPDKIKX0DER'`;
const scopeCols="SELECT a.*,d.parent_asin,d.identity_type,d.product_name,d.marketplace_id";
const dateShift=(day,n)=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function perfWindows(now=new Date()){
 const local=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 const end=dateShift(local,-1);
 return [{label:"近30天",start:dateShift(end,-29),end},{label:"前30天",start:dateShift(end,-59),end:dateShift(end,-30)}];
}
export function buildScopedParams(schema,store,asin,window){
 const props=schema?.properties;if(!props||typeof props!=="object")return null;
 const fields={store:["sid","sids","store_id","store_ids","shop_id"],asin:["asin","asins","asin_list","asinList"],start:["start_date","startDate","date_start","begin_date","start_time"],end:["end_date","endDate","date_end","finish_date","end_time"]};
 const out={},selected=new Set();
 function put(k,v){const p=props[k]||{};let raw=v;
  if(p.type==="array"){const t=p.items?.type;raw=[t==="integer"||t==="number"?Number(v):String(v)];if(raw.some(x=>typeof x==="number"&&!Number.isFinite(x)))return false}
  else if(p.type==="integer"||p.type==="number"){raw=Number(v);if(!Number.isFinite(raw))return false}
  else if(p.type==="string"||!p.type)raw=String(v);else if(p.type==="boolean"&&typeof v==="boolean")raw=v;else return false;
  if(p.enum&&!p.enum.includes(raw))return false;
  out[k]=raw;selected.add(k);return true}
 for(const [kind,keys] of Object.entries(fields)){const key=keys.find(k=>Object.hasOwn(props,k));if(kind==="asin"&&!key&&props.search_field?.enum?.includes("asin")&&props.search_value?.type==="array"){if(!put("search_field","asin")||!put("search_value",asin))return null;continue}if(!key||!put(key,kind==="store"?store:kind==="asin"?asin:kind==="start"?window.start:window.end))return null}
 for(const k of ["offset","page","page_no","pageNum","length","limit","pageSize","page_size"]){if(Object.hasOwn(props,k)){if(!put(k,["page","page_no","pageNum"].includes(k)?1:k==="offset"?0:20))return null}}
 if(Object.hasOwn(out,"search_value")){
  // Observed Lingxing schema: force ASIN summary, store dimension, explicit USD and purchase-date window.
  for(const [k,v] of Object.entries({summary_field:"asin",summary_field_level1:"asin",summary_field_level2:"",turn_on_summary:0,date_type:"purchase",date_range_type:0,currency_code:"USD",query_order_profit:true,date_view_order_type:0})){
   if(Object.hasOwn(props,k)&&!put(k,v))return null;
  }
 }
 if(array(schema.required).some(k=>!selected.has(k)))return null;
 return out;
}
const aliases={units:["units","volume","sales_volume","order_quantity","sales_quantity"],revenue:["sales_amount","sales_revenue","revenue","amount"],ad_spend:["ad_spend","advertising_spend","ads_spend","spend"],sessions:["sessions","session_count"],profit:["net_profit","profit","gross_profit"],orders:["orders","order_count","order_num"],rank:["bsr","small_rank"]};
export function extractPerformance(payload,store,asin,window){
 const data=payload?.data?.data??payload?.data??payload;
 const rows=Array.isArray(data)?data:Array.isArray(data?.list)?data.list:Array.isArray(data?.records)?data.records:Array.isArray(data?.rows)?data.rows:data?.asin?[data]:[];
 if(rows.length!==1||Number(data?.total??payload?.data?.total??rows.length)>1)return null;
 const r=rows[0],s=r.sid??r.store_id??r.storeId??r.shop_id??(Array.isArray(r.sids)&&r.sids.length===1?r.sids[0]:r.sids);
 if(String(r.asin??r.ASIN??"").toUpperCase()!==asin.toUpperCase()||String(s??"")!==String(store))return null;
 if(r.start_date&&String(r.start_date).slice(0,10)!==window.start||r.end_date&&String(r.end_date).slice(0,10)!==window.end||r.date||r.day)return null;
 const values={};for(const [metric,keys] of Object.entries(aliases)){const key=keys.find(k=>Object.hasOwn(r,k)&&num(r[k])!==null);if(key)values[metric]={field:key,value:num(r[key])}}
 if(!Object.keys(values).length)return null;
 return {window,values,source:TOOL,scope:"返回的店铺及ASIN一致；原始字段，口径仍需核验",currency:txt(r.currency??r.currency_code,12)};
}
async function preflight(db,conn,master,open=icMcpOpen,force=false){
 const old=await one(db,"SELECT * FROM p02_data_preflight WHERE owner_id=? AND connection_id=? AND tool_id=?",conn.owner_id,conn.id,TOOL);
 if(!force&&old&&old.checked_at>Date.now()/1000-86400&&(old.state!=="blocked"||!buildScopedParams(parse(old.schema_json,{}),"123","B000000000",perfWindows()[0])))return old;
 let state="blocked",note="未识别工具",schema={};
 try{
  const cred=await icConnectionCreds(db,conn.owner_id,master,conn);
  const mcp=await open(cred.address,cred.key,25000,cred.header_name);
  const found=await mcp.call("search",{toolId:TOOL});const d=found?.data?.data??found?.data??{};
  schema=typeof d.inputSchema==="string"?parse(d.inputSchema,{}):d.inputSchema||{};
  if(d.toolType!=="read")note="实际工具未声明只读，禁止调用";
  else if(!buildScopedParams(schema,"123","B000000000",perfWindows()[0]))note="实际工具参数未通过本版范围校验，待进一步映射";
  else {state="ready";note="只读工具及店铺/ASIN/日期参数预检通过，待真实样本返回校验"}
  if(d.toolType==="read"){
   const existing=await one(db,"SELECT id,schema_hash FROM ic_interface_tools WHERE owner_id=? AND connection_id=? AND tool_id=?",conn.owner_id,conn.id,TOOL);
   const body=JSON.stringify({inputSchema:schema,toolType:"read",description:txt(d.description,500)}),hash=await icHash(body);
   if(!existing)await run(db,"INSERT OR IGNORE INTO ic_interface_tools(id,owner_id,connection_id,tool_id,name,description,tool_type,schema_json,status,schema_hash,evidence_json) VALUES(?,?,?,?,?,?,'read',?,'discovered',?,?)",crypto.randomUUID(),conn.owner_id,conn.id,TOOL,TOOL,txt(d.description,500),body,hash,JSON.stringify({source:"P02 auto preflight",verified:false}));
   else if(existing.schema_hash!==hash){state="blocked";note="接口定义与已登记版本不一致，须复核映射";}
  }
 }catch{note="领星工具定义读取失败，保留待配置状态"}
 await run(db,"INSERT INTO p02_data_preflight(owner_id,connection_id,tool_id,state,note,schema_json) VALUES(?,?,?,?,?,?) ON CONFLICT(owner_id,connection_id,tool_id) DO UPDATE SET state=excluded.state,note=excluded.note,schema_json=excluded.schema_json,checked_at=unixepoch()",conn.owner_id,conn.id,TOOL,state,note,JSON.stringify(schema));
 return {state,note,schema_json:JSON.stringify(schema)};
}
const trafficOverviewTool="ops_get_listing_traffic_overview";
export function sifTrafficOverviewSummary(payload,asin,checkedAt=Math.floor(Date.now()/1000),days=30){
 if(![7,30].includes(days))return null;
 const d=payload?.data?.data??payload?.data??payload;
 if(!d||typeof d!=="object"||Array.isArray(d)||d.error||d.success===false)return null;
 for(const c of [d,d.query,d.query_context,d.params,d.summary]){
  if(!c||typeof c!=="object")continue;
  if(c.asin!=null&&String(c.asin).toUpperCase()!==asin||c.country!=null&&String(c.country).toUpperCase()!=="US"||c.isListingSearch===true||c.listingSearch===true||c.is_listing_search===true)return null;
  if(c.timePieceType!=null&&c.timePieceType!=="latelyDay"||c.timePieceValue!=null&&String(c.timePieceValue)!==String(days))return null;
 }
 const number=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v:typeof v==="string"&&/^\d+(?:\.\d+)?$/.test(v.trim())&&Number.isFinite(Number(v))?Number(v):null;
 const row=(x,key)=>{
  if(!x||typeof x!=="object"||Array.isArray(x))return null;
  const score=number(x.score),r=number(x.ratio),ratio=r!==null&&r<=1?r:null;
  if(score===null&&ratio===null)return null;
  // Source's display name is authoritative; key is just an internal identifier.
  const name=txt(x.name,100)||txt(x.wholeName,100);
  if(!name||name==="-")return null;
  return {key:txt(key,150),name,wholeName:txt(x.wholeName,150),score,ratio};
 };
 const group=x=>{
  if(!x||typeof x!=="object")return [];
  return Object.entries(x).slice(0,100).map(([k,v])=>row(v,k)).filter(Boolean);
 };
 const total=number(d.total?.score??d.total),overview=group(d.overview),ad=group(d.ad),recommend=group(d.recommend);
 if(total===null&&!overview.length&&!ad.length&&!recommend.length)return null;
 return {id:asin+":SIF_TRAFFIC_OVERVIEW",source:trafficOverviewTool,asin,country:"US",period:"近"+days+"天",checkedAt,total,overview,ad,recommend,note:"SIF 周期流量得分；各渠道 ratio 为所属上层的比例，不是实际访客或广告点击。缺失不计为零。"};
}
export async function selectedAdmission(db,owner,q){
 // Admission is one per verified ASIN identity, not one per SKU. profile_key points
 // to the first archive created at admission and may reference a deleted SKU.
 // A selected SKU must belong to this exact discovery (source/store/ASIN/owner).
 const sku=typeof q.sku==="string"&&q.sku?q.sku:null;
 const rows=await all(db,scopeCols+scopeSql+" AND a.owner_id=? AND a.customer_id=? AND a.store_id=? AND a.asin=? AND a.connection_name=?"+(sku?" AND EXISTS(SELECT 1 FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND k.asin=d.asin AND k.sku=?)":"")+" LIMIT 2",owner,q.customerId,q.storeId,q.asin,q.connectionName,...(sku?[sku]:[]));
 return rows.length===1?rows[0]:null;
}
const DAILY_MAX=180;
const dailyValidDate=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(Date.parse(value)).toISOString().slice(0,10)===value;
export function dailyDates(window){
 if(!dailyValidDate(window?.start)||!dailyValidDate(window?.end))return [];
 const n=(Date.parse(window.end)-Date.parse(window.start))/86400000+1;
 return Number.isInteger(n)&&n>=1&&n<=DAILY_MAX?Array.from({length:n},(_,i)=>dateShift(window.start,i)):[];
}
function dailyRequestScope(args,a,w){return args&&args.date_type==="purchase"&&args.summary_field==="asin"&&args.turn_on_summary===0&&args.date_range_type===0&&args.currency_code==="USD"&&args.sids===String(a.store_id)&&args.search_field==="asin"&&Array.isArray(args.search_value)&&args.search_value.length===1&&args.search_value[0]===a.asin&&args.start_date===w.start&&args.end_date===w.end}
export function buildDailySalesParams(schema,a,window){
 const args=buildScopedParams(schema,a.store_id,a.asin,window),props=schema?.properties||{};
 if(!dailyRequestScope(args,a,window)||!props.date_view_type||!props.date_view_order_type||!props.length||dailyDates(window).length===0)return null;
 if(props.date_view_type.enum&&!props.date_view_type.enum.includes("day")||props.date_view_order_type.enum&&!props.date_view_order_type.enum.includes(1))return null;
 const max=Number(props.length.maximum||500);
 if(max<dailyDates(window).length)return null;
 return {...args,...(props.query_order_profit?{query_order_profit:false}:{}),date_view_type:"day",date_view_order_type:1,...(props.date_sort_type?{date_sort_type:"asc"}:{}),length:dailyDates(window).length};
}
const dailyDateFields=["date","day","stat_date","statDate","date_view","dateView","date_key","date_str","dateStr","purchase_date","time_date","date_time","time","dateValue","date_value"];
const rowDate=r=>{
 const direct=dailyDateFields.map(k=>r[k]).filter(dailyValidDate);
 const start=r.start_date??r.startDate??r.date_start,end=r.end_date??r.endDate??r.date_end;
 if(dailyValidDate(start)&&start===end)direct.push(start);
 const set=new Set(direct);
 return set.size===1?[...set][0]:null;
};
function rowStore(r){return r.sid??r.store_id??r.storeId??r.shop_id??(Array.isArray(r.sids)&&r.sids.length===1?r.sids[0]:r.sids)}
export function extractDailySales(payload,store,asin,window,{fieldVerified=false,contract=false}={}){
 const data=payload?.data?.data??payload?.data??payload,dates=new Set(dailyDates(window)),found=new Map(),conflicts=new Set();
 const keys=["list","records","rows","children","items","data","dataList","data_list","dateList","date_list","dateDataList","date_data_list","detail","details","date_data","day_list","dayList","daily","daily_list","dailyList"];
 let visited=0;
 function walk(r,ctx,depth){
  if(!r||typeof r!=="object"||depth>6||++visited>8000)return;
  if(Array.isArray(r)){for(const x of r)walk(x,ctx,depth+1);return}
  const a=String(r.asin??r.ASIN??ctx.asin??"").toUpperCase(),s=String(rowStore(r)??ctx.store??"");
  if(a&&a!==asin.toUpperCase()||s&&s!==String(store))return;
  const explicitDate=rowDate(r),date=explicitDate||ctx.date||"",currency=String(r.currency??r.currency_code??ctx.currency??"");
  const hasDateFields=dailyDateFields.some(k=>r[k]!=null&&r[k]!=="");
  const rangeStart=r.start_date??r.startDate??r.date_start,rangeEnd=r.end_date??r.endDate??r.date_end;
  // Conflicting/invalid explicit dates or multi-day child totals are not inherited.
  const safeDate=hasDateFields&&!explicitDate||rangeStart&&rangeEnd&&rangeStart!==rangeEnd?"":date;
  const children=keys.filter(k=>r[k]&&typeof r[k]==="object");
  const value=num(r.volume);
  if(!children.length&&a===asin.toUpperCase()&&s===String(store)&&dates.has(safeDate)&&Number.isSafeInteger(value)&&value>=0&&(fieldVerified||contract&&currency==="USD")){
   if(found.has(safeDate)&&found.get(safeDate)!==value)conflicts.add(safeDate);
   else found.set(safeDate,value);
  }
  for(const k of children)walk(r[k],{asin:a,store:s,date:safeDate,currency},depth+1);
 }
 walk(data,{},0);
 for(const d of conflicts)found.delete(d);
 return [...found].sort(([a],[b])=>a.localeCompare(b)).map(([date,units])=>({date,units}));
}
export async function loadP02DailySales(db,owner,scope,window){
 const dates=dailyDates(window);if(!dates.length)return {points:[],valid:0,total:0};
 const a=await selectedAdmission(db,owner,scope);
 if(!a)return {points:dates.map(date=>({date,units:null})),valid:0,total:dates.length};
 const rows=await all(db,"SELECT sales_date,units,fetched_at FROM p02_daily_sales WHERE owner_id=? AND admission_id=? AND generation=? AND sales_date>=? AND sales_date<=?",owner,a.id,a.generation,window.start,window.end);
 const map=new Map(rows.map(r=>[r.sales_date,r])),points=dates.map(date=>{const row=map.get(date);return {date,units:Number.isSafeInteger(row?.units)&&row.units>=0?row.units:null}});
 const lease=await one(db,"SELECT lease_token,lease_until,updated_at,unixepoch() AS now FROM p02_daily_sales_refresh WHERE owner_id=? AND admission_id=? AND generation=?",owner,a.id,a.generation);
 const active=!!lease?.lease_token&&lease.lease_until>lease.now;
 let note=active?"正在从领星读取逐日销量，曲线将自动更新。":lease?.lease_token?"上次逐日销量读取已超时，已保留取得的数据；请点击更新曲线重试。":"";
 if(lease&&!active&&!lease.lease_token){
  const last=await one(db,"SELECT response_summary_json,error_message FROM ic_runs WHERE owner_id=? AND connection_id=? AND store_id=? AND feature_key='p02.daily_sales' AND json_extract(request_summary_json,'$.admission')=? AND json_extract(request_summary_json,'$.generation')=? AND json_extract(request_summary_json,'$.period.start')=? AND json_extract(request_summary_json,'$.period.end')=? ORDER BY created_at DESC,rowid DESC LIMIT 1",owner,a.connection_id,a.store_id,a.id,a.generation,window.start,window.end);
  note=parse(last?.response_summary_json,{}).note||last?.error_message||"";
 }
 return {points,valid:points.filter(p=>p.units!==null).length,total:dates.length,updatedAt:Math.max(0,...rows.map(r=>r.fetched_at||0)),active,note,admissionId:a.id,generation:a.generation};
}
export async function refreshP02DailySales(db,owner,scope,window,master,{open=icMcpOpen,force=false,defer=null}={}){
 const dates=dailyDates(window);
 if(!dates.length)return "日期区间无效。";
 const a=await selectedAdmission(db,owner,scope);
 if(!a)return "当前商品准入或授权待核实。";
 const conn=await one(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND source_type='lingxing_mcp' AND config_status='enabled' AND auth_status='valid' AND conn_status<>'error'",owner,a.connection_id);
 if(!conn)return "当前商品没有有效的领星 MCP 主数据源。";
 const cached=await loadP02DailySales(db,owner,scope,window);
 if(!force&&cached.valid===dates.length)return "该周期逐日销量已取得。";
 const targets=force?dates:cached.points.filter(p=>p.units===null).map(p=>p.date),fetchWindow={start:targets[0],end:targets.at(-1)};
 const token=crypto.randomUUID();
 const claimed=await run(db,"INSERT INTO p02_daily_sales_refresh(owner_id,admission_id,generation,lease_until,lease_token,updated_at) VALUES(?,?,?,unixepoch()+40,?,unixepoch()) ON CONFLICT(owner_id,admission_id,generation) DO UPDATE SET lease_until=excluded.lease_until,lease_token=excluded.lease_token,updated_at=excluded.updated_at WHERE p02_daily_sales_refresh.lease_until<=unixepoch()",owner,a.id,a.generation,token);
 if(!claimed.meta?.changes)return "本商品的逐日销量正在读取，曲线将自动更新。";
 // The lease is committed before responding. A browser navigation or disconnect
 // must not cancel the provider work; the caller registers it with waitUntil.
 const work=async()=>{
  let count=0,err="",note="",started=Date.now(),groupFailed=false,fallbackFailed=0;
  const acquired=async()=>{
   const current=await selectedAdmission(db,owner,scope);
   const lease=await one(db,"SELECT lease_token FROM p02_daily_sales_refresh WHERE owner_id=? AND admission_id=? AND generation=? AND lease_until>unixepoch()",owner,a.id,a.generation);
   return current?.id===a.id&&current?.generation===a.generation&&lease?.lease_token===token;
  };
  // Publish each verified batch immediately; retain partial results if a later
  // provider request times out or execution is interrupted.
  const save=async(points)=>{
   if(!points.length||!await acquired())return 0;
   let n=0;
   for(let i=0;i<points.length;i+=40){
    const batch=points.slice(i,i+40).map(p=>db.prepare("INSERT INTO p02_daily_sales(owner_id,admission_id,generation,sales_date,units,source,fetched_at) SELECT ?,?,?,?,?,?,unixepoch() WHERE EXISTS(SELECT 1 FROM p02_daily_sales_refresh r JOIN ic_product_admissions a ON a.owner_id=r.owner_id AND a.id=r.admission_id AND a.generation=r.generation WHERE r.owner_id=? AND r.admission_id=? AND r.generation=? AND r.lease_token=? AND r.lease_until>unixepoch() AND a.ops_enabled=1 AND a.external_accessible=1) ON CONFLICT(owner_id,admission_id,generation,sales_date) DO UPDATE SET units=excluded.units,source=excluded.source,fetched_at=excluded.fetched_at").bind(owner,a.id,a.generation,p.date,p.units,TOOL,owner,a.id,a.generation,token));
    const result=await db.batch(batch);n+=result.reduce((n,r)=>n+Number(r.meta?.changes||0),0);
   }
   return n;
  };
  try{
   const adapter=await preflight(db,conn,master,(address,key,timeout,header)=>open(address,key,Math.min(timeout,6500),header));
   if(adapter.state!=="ready"){err="领星只读接口尚未通过预检。";return note=err}
   const schema=parse(adapter.schema_json,{}),args=buildDailySalesParams(schema,a,fetchWindow);

   const contract=false; // Only use verified interface mappings.
   const mapping=await one(db,"SELECT id FROM ic_capabilities WHERE owner_id=? AND connection_id=? AND tool_id=? AND metric_id='sales.units' AND field_path='volume' AND unit='件' AND grain LIKE 'store/asin/%' AND status='verified' LIMIT 1",owner,a.connection_id,TOOL);
   if(!contract&&!mapping){err="销量字段尚未核实，请先更新经营数据。";return note=err}
   const cred=await icConnectionCreds(db,owner,master,conn),client=await open(cred.address,cred.key,6500,cred.header_name,undefined,true);
   let incoming=[];
   if(args&&await acquired()){
    try{incoming=extractDailySales(await client.call("action",{toolId:TOOL,params:args}),a.store_id,a.asin,fetchWindow,{fieldVerified:!!mapping,contract});}
    catch{groupFailed=true}
   }
   if(args&&!incoming.length&&schema.properties?.date_view_order_type&&(!schema.properties.date_view_order_type.enum||schema.properties.date_view_order_type.enum.includes(2))&&await acquired()&&Date.now()-started<10000){
    try {
     const alternate=extractDailySales(await client.call("action",{toolId:TOOL,params:{...args,date_view_order_type:2}}),a.store_id,a.asin,fetchWindow,{fieldVerified:!!mapping,contract});
     const first=new Map(incoming.map(p=>[p.date,p.units])),conflict=new Set(alternate.filter(p=>first.has(p.date)&&first.get(p.date)!==p.units).map(p=>p.date));
     incoming=[...new Map([...incoming,...alternate].filter(p=>!conflict.has(p.date)).map(p=>[p.date,p])).values()];
    }catch{}
   }
   const byDate=new Map(incoming.map(p=>[p.date,p]));
   count+=await save(incoming);
   // A grouped response without dated rows is not a daily series. Fetch at
   // most seven exact days per manual update, three at a time, and publish as
   // they arrive. Keep the background run short and never assume omitted=0.
   const absent=new Set(cached.points.filter(p=>p.units===null).map(p=>p.date));
   const missing=targets.filter(d=>!byDate.has(d)).reverse().sort((a,b)=>Number(absent.has(b))-Number(absent.has(a))).slice(0,14);
   for(let i=0;i<missing.length;i+=3){
    if(Date.now()-started>19500||!await acquired())break;
    await Promise.all(missing.slice(i,i+3).map(async d=>{
     const w={start:d,end:d},q=buildScopedParams(schema,a.store_id,a.asin,w);
     if(!dailyRequestScope(q,a,w))return;
     if(schema.properties?.query_order_profit)q.query_order_profit=false;
     try{
      const payload=await client.call("action",{toolId:TOOL,params:q}),daily=extractDailySales(payload,a.store_id,a.asin,w,{fieldVerified:!!mapping,contract});
      let point=daily[0];
      if(!point){const data=payload?.data?.data??payload?.data??payload;
       const rows=Array.isArray(data)?data:data?.list??data?.records??data?.rows??(data?.asin?[data]:[]);
       const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
       const explicit=row&&(dailyDateFields.some(k=>row[k]!=null&&row[k]!=="")||["startDate","endDate","date_start","date_end"].some(k=>row[k]!=null&&row[k]!==""));
       const p=!explicit&&extractPerformance(payload,a.store_id,a.asin,w),v=p?.values?.units;if(v?.field==="volume"&&Number.isSafeInteger(v.value)&&v.value>=0&&(mapping||contract&&p.currency==="USD"))point={date:d,units:v.value}}
      if(point){const saved=await save([point]);count+=saved}else fallbackFailed++;
     }catch{fallbackFailed++}
    }));
   }
   if(!await acquired()){err="读取期间商品授权或任务状态变化，已停止本次更新。";return note=err}
   const published=await loadP02DailySales(db,owner,scope,window);
   note=published.valid===dates.length?(count?"逐日销量已读取 "+count+" 天，当前覆盖 ":"本次未取得新的有效逐日销量，保留历史覆盖 ")+published.valid+"/"+dates.length+" 天。":(count?"已读取逐日销量 ":"尚未取得更多有效逐日销量 ")+published.valid+"/"+dates.length+" 天；"+(groupFailed||fallbackFailed?"领星部分请求失败或未返回有效日期。":"")+"缺失日期不补零，可点击更新曲线继续补齐。";
   if(!count&&(groupFailed||fallbackFailed))err="领星逐日请求失败或未返回有效的店铺、ASIN、日期与销量。";
   return note;
  }catch{err="逐日销量读取失败，已保留历史数据。";return note=err}
  finally{
   // Persist the result before releasing the lease so polling cannot see a
   // completed task without its final status.
   await recordRun(db,owner,{connectionId:a.connection_id,toolId:TOOL,customerId:a.customer_id,storeId:a.store_id,featureKey:"p02.daily_sales",taskId:a.diagnosis_task_id,status:count===dates.length?"success":count?"partial":"error",durationMs:Date.now()-started,requestSummary:{admission:a.id,generation:a.generation,asin:a.asin,period:window,granularity:"day"},responseSummary:{validDays:count,note},validObjects:count,expectedObjects:dates.length,errorMessage:err}).catch(()=>{});
   await run(db,"UPDATE p02_daily_sales_refresh SET lease_until=0,lease_token='',updated_at=unixepoch() WHERE owner_id=? AND admission_id=? AND generation=? AND lease_token=?",owner,a.id,a.generation,token).catch(()=>{});
  }
 };
 if(defer){defer(work());return "正在从领星读取逐日销量，曲线将自动更新。"}
 return work();
}
export function extractP02Conversion(payload,store,asin,window){
 const d=payload?.data?.data??payload?.data??payload;
 const rows=Array.isArray(d)?d:d?.list??d?.records??d?.rows??(d?.asin?[d]:[]);
 if(!Array.isArray(rows)||rows.length!==1||Number(d?.total??payload?.data?.total??1)>1)return null;
 const r=rows[0];if(!r||String(r.asin??r.ASIN??"").toUpperCase()!==String(asin).toUpperCase())return null;
 const ids=[r.sid,r.store_id,r.storeId,r.shop_id,r.sids].filter(v=>v!=null&&v!=="");
 if(!ids.length||ids.some(v=>String(v)!==String(store)))return null;
 if(["date","day","stat_date","date_view","report_date"].some(k=>r[k]!=null&&r[k]!=="")||["start_date","startDate","date_start"].some(k=>r[k]&&String(r[k]).slice(0,10)!==window.start)||["end_date","endDate","date_end"].some(k=>r[k]&&String(r[k]).slice(0,10)!==window.end))return null;
 const count=k=>{const raw=r[k];if(typeof raw!=="number"&&(typeof raw!=="string"||!/^\d+(?:\.0+)?$/.test(raw.trim())))return null;const v=num(raw);return Number.isSafeInteger(v)&&v>=0?v:null};
 const out={sessions:count("sessions_total"),orders:count("order_items"),units:count("volume"),clicks:count("clicks"),adOrders:count("ad_order_quantity"),impressions:count("impressions")};
 // Exact product-performance response fields: spend (all advertising costs,
 // including shared allocations), ad_sales_amount (advertising sales), amount
 // (total sales). This is the Lingxing ASIN performance scope, not P05 campaign
 // data or SIF traffic score. Never substitute a different cost/sales field.
 const decimal=k=>{const raw=r[k];if(typeof raw!=="number"&&(typeof raw!=="string"||!/^\d+(?:\.\d+)?$/.test(raw.trim())))return null;const v=num(raw);return Number.isFinite(v)&&v>=0?v:null};
 const currencies=[r.currency,r.currency_code].filter(v=>v!=null&&v!=="").map(v=>String(v).trim().toUpperCase());
 const currency=currencies.length&&currencies.every(v=>v==="USD")?"USD":null;
 const advertising={currency,spend:decimal("spend"),sales:decimal("ad_sales_amount"),totalSales:decimal("amount")};
 if(Object.values(out).every(v=>v===null)&&[advertising.spend,advertising.sales,advertising.totalSales].every(v=>v===null))return null;
 const ratio=(n,d)=>n!==null&&d>0?n/d:null;
 const flags=out.orders>0&&out.sessions===0?["orders_without_sessions"]:[];
 // Preserve raw monetary fields independently of verified mappings. Never infer profit type.
 const rawAmounts={};
 if(currency==="USD")for(const field of ["purchase_costs","logistics_costs","fulfillment_fee","selling_fee","storage_fee","refund_amount","order_profit","order_gross_profit","gross_profit","net_profit","profit","settlement_profit"]){
  const v=r[field];
  if((typeof v==="number"||typeof v==="string"&&/^-?\d+(?:\.\d+)?$/.test(v.trim()))&&Number.isFinite(Number(v)))rawAmounts[field]=Number(v);
 }
 return {...out,...(flags.length?{flags}:{}),...(Object.keys(rawAmounts).length?{rawAmounts,rawBasis:"USD, store/asin, unverified"}:{}),cvr:ratio(out.orders,out.sessions),unitCvr:ratio(out.units,out.sessions),adCvr:ratio(out.adOrders,out.clicks),ctr:ratio(out.clicks,out.impressions),advertising};
}
const conversionDates=window=>dailyDates(window).length>0;
const conversionPrior=window=>{const n=dailyDates(window).length;return {start:dateShift(window.start,-n),end:dateShift(window.start,-1)}};
export async function loadP02Conversion(db,owner,scope,window){
 if(!conversionDates(window))return {note:"统计周期无效。"};
 const a=await selectedAdmission(db,owner,scope);
 if(!a)return {note:"当前商品准入或权限待核实。"};
 const r=await one(db,"SELECT *,unixepoch() AS now FROM p02_conversion_snapshots WHERE owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=?",owner,a.id,a.generation,window.start,window.end);
 const active=!!r?.lease_token&&r.lease_until>r.now;
 const market=null;
 return {market,admissionId:a.id,generation:a.generation,window,priorWindow:conversionPrior(window),current:parse(r?.current_json,{}),previous:parse(r?.prior_json,{}),currentAt:r?.fetched_at||0,priorAt:r?.prior_fetched_at||0,active,note:active?"正在读取领星经营与广告数据…":r?.lease_token?"上次读取超时，已保留有效资料，请重试。":r?.note||""};
}
export function periodOperatingValues(payload,store,asin,window,conversion,verified=[],salesContract=false){
 const p=extractPerformance(payload,store,asin,window),out={};
 if(!p||!conversion)return out;
 const usd=p.currency==="USD"&&conversion.advertising?.currency==="USD";
 const definitions={units:["sales.units","volume","件"],revenue:["sales.revenue","amount","币种"],ad_spend:["ad.spend","spend","币种"]};
 for(const [key,[metric,field,unit]] of Object.entries(definitions)){
  const v=p.values[key],map=verified.find(x=>x.metric_id===metric&&x.field_path===field&&/^store\/asin(?:\/|$)/.test(x.grain));
  const value=key==="units"?conversion.units:key==="revenue"?conversion.advertising?.totalSales:conversion.advertising?.spend;
  if(!Number.isFinite(value)||value<0||key==="units"&&!Number.isSafeInteger(value)||key!=="units"&&!usd)continue;
  if(key==="ad_spend"||v?.field===field&&(map||salesContract&&usd))out[key]={value,field,unit,currency:usd?"USD":"",verified:true};
 }
 const profit=p.values.profit;
 if(usd&&profit&&["gross_profit","net_profit"].includes(profit.field)&&verified.some(x=>x.metric_id===(profit.field==="net_profit"?"profit.net_profit":"profit.gross_profit")&&x.field_path===profit.field&&/^store\/asin(?:\/|$)/.test(x.grain)&&(!x.currency||x.currency==="USD")))out.profit={...profit,verified:true,currency:"USD",unit:"币种"};
 return out;
}
export async function refreshP02Conversion(db,owner,{admission,sku,start,end,includeMarket=true},master,{open=icMcpOpen,now=new Date(),force=true}={}){
 const window={start,end},days=dailyDates(window).length;
 if(!conversionDates(window)||end>perfWindows(now)[0].end||typeof admission!=="string"||!admission||admission.length>160||typeof sku!=="string"||sku.length>300)return null;
 const row=await one(db,"SELECT * FROM ic_product_admissions WHERE owner_id=? AND id=?",owner,admission);
 if(!row)return null;
 const scope={customerId:row.customer_id,connectionName:row.connection_name,storeId:row.store_id,asin:row.asin,sku};
 const a=await selectedAdmission(db,owner,scope);if(a?.id!==row.id||a.generation!==row.generation)return null;
 const result=async()=>({scope,product:{storeId:a.store_id,asin:a.asin,sku},days,data:await loadP02Conversion(db,owner,scope,window)});
 const conn=await one(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND source_type='lingxing_mcp' AND config_status='enabled' AND auth_status='valid' AND conn_status<>'error'",owner,a.connection_id);
 if(!conn){const r=await result();r.data.note="当前商品没有有效的领星 MCP 数据源。";return r}
 if(!force&&!includeMarket){
  const cached=await result();
  if(cached.data.currentAt&&cached.data.priorAt&&Object.keys(cached.data.current||{}).length&&Object.keys(cached.data.previous||{}).length){cached.data.note="已读取数据库中所选周期及对照周期数据；点击更新可重新获取。";return cached}
 }
 const token=crypto.randomUUID(),key=[owner,a.id,a.generation,start,end];
 const claim=await run(db,"INSERT INTO p02_conversion_snapshots(owner_id,admission_id,generation,start_date,end_date,lease_token,lease_until) VALUES(?,?,?,?,?,?,unixepoch()+90) ON CONFLICT(owner_id,admission_id,generation,start_date,end_date) DO UPDATE SET lease_token=excluded.lease_token,lease_until=excluded.lease_until WHERE p02_conversion_snapshots.lease_until<=unixepoch()",...key,token);
 if(!claim.meta?.changes)return result();
 const where=" WHERE owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=? AND lease_token=?";
 let saved=0,marketSaved=0,marketAttempted=false,note="",started=Date.now();
 const authorized=async()=>{const cur=await selectedAdmission(db,owner,scope);return cur?.id===a.id&&cur.generation===a.generation};
 try{
  const ad=await preflight(db,conn,master,open);
  if(ad.state!=="ready")throw Error("领星只读接口预检未通过");
  const schema=parse(ad.schema_json,{}),cred=await icConnectionCreds(db,owner,master,conn),client=await open(cred.address,cred.key,10000,cred.header_name,undefined,true);
  const verified=await all(db,"SELECT metric_id,field_path,unit,currency,grain FROM ic_capabilities WHERE owner_id=? AND connection_id=? AND tool_id=? AND status='verified'",owner,a.connection_id,TOOL);

  const salesContract=false; // Only use verified interface mappings.
  const prior=conversionPrior(window),m=null,mw=null;
  const targets=[["current",window],["prior",prior]];
  if(m?.adequate&&m.recent&&mw&&![window,prior].some(w=>w.start===mw.start&&w.end===mw.end))targets.push(["market",mw]);
  for(const [kind,w] of targets){
   if(!await authorized())break;
   const args=buildScopedParams(schema,a.store_id,a.asin,w);
   if(!dailyRequestScope(args,a,w)||args.date_view_order_type!==0)throw Error("统计范围无法核实");
   if(schema.properties?.query_order_profit?.type==="boolean" && Object.hasOwn(args,"query_order_profit"))args.query_order_profit=kind!=="market";
   if(kind==="market")marketAttempted=true;
   try{
    const payload=await client.call("action",{toolId:TOOL,params:args});
    const value=extractP02Conversion(payload,a.store_id,a.asin,w);
    if(!value||!await authorized())continue;
    value.scopeGrain="store/asin/period";
    value.orderProfitRequested=args.query_order_profit===true;
    value.operating=periodOperatingValues(payload,a.store_id,a.asin,w,value,verified,salesContract);
    if(kind==="market"){
     // Same week's independently queried own ASIN counts, never competitor data.
     // Respect both the parent request lease and any concurrent exact-week refresh.
     const update=await run(db,`INSERT INTO p02_conversion_snapshots(owner_id,admission_id,generation,start_date,end_date,current_json,fetched_at,note)
       SELECT ?,?,?,?,?,?,unixepoch(),'已取得市场对应周的自身转化数据。'
       WHERE EXISTS(SELECT 1 FROM p02_conversion_snapshots x JOIN ic_product_admissions a ON a.owner_id=x.owner_id AND a.id=x.admission_id AND a.generation=x.generation WHERE x.owner_id=? AND x.admission_id=? AND x.generation=? AND x.start_date=? AND x.end_date=? AND x.lease_token=? AND x.lease_until>unixepoch() AND a.ops_enabled=1 AND a.external_accessible=1)
       ON CONFLICT(owner_id,admission_id,generation,start_date,end_date) DO UPDATE SET current_json=excluded.current_json,fetched_at=excluded.fetched_at WHERE p02_conversion_snapshots.lease_until<=unixepoch()`,owner,a.id,a.generation,w.start,w.end,JSON.stringify(value),...key,token);
     marketSaved=Number(update.meta?.changes||0);continue;
    }
    const fields=kind==="current"?"current_json=?,fetched_at=unixepoch()":"prior_json=?,prior_fetched_at=unixepoch()";
    const update=await run(db,"UPDATE p02_conversion_snapshots SET "+fields+where+" AND lease_until>unixepoch() AND EXISTS(SELECT 1 FROM ic_product_admissions a WHERE a.owner_id=p02_conversion_snapshots.owner_id AND a.id=p02_conversion_snapshots.admission_id AND a.generation=p02_conversion_snapshots.generation AND a.ops_enabled=1 AND a.external_accessible=1)",JSON.stringify(value),...key,token);
    if(update.meta?.changes>0)saved++;
   }catch{}
  }
  note=saved===2?"已更新本期与前期经营及广告数据；缺失字段不补零。":saved?"部分周期已更新，未取得的周期保留上次有效数据，可重试。":"领星未返回可核实的经营及广告数据，已保留上次有效资料，请重试。";
  if(marketAttempted)note+=marketSaved?" 同步取得市场对应周的自身数据。":" 市场对应周自身数据未更新，保留上次有效结果。";
 }catch{note="领星经营及广告数据读取失败或接口未通过预检，已保留上次有效资料。"}
 finally{
  await recordRun(db,owner,{connectionId:a.connection_id,toolId:TOOL,customerId:a.customer_id,storeId:a.store_id,featureKey:includeMarket?"p02.conversion":"p02.ad_performance",status:saved===2?"success":saved?"partial":"error",durationMs:Date.now()-started,requestSummary:{admission:a.id,generation:a.generation,asin:a.asin,period:window},responseSummary:{validPeriods:saved,marketWeekSaved:marketSaved,note},validObjects:saved,expectedObjects:2,errorMessage:saved?"":note}).catch(()=>{});
  await run(db,"UPDATE p02_conversion_snapshots SET note=?,lease_token='',lease_until=0"+where,note,...key,token).catch(()=>{});
 }
 return await authorized()?result():null;
}
