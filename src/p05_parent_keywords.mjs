import {SCOPE_SQL,selfArgs,allRows,normalizeKeyword,isDateStr} from "./keywords_core.mjs";
import {icConnectionCreds,icMcpOpen,recordRun} from "./integration_core.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";
export const PARENT_KEYWORD_TAB = "parent-library";
const TOOL = "market_assess_keyword_promotion";
const HISTORY_TOOL = "market_get_keyword_history";
const HISTORY_BATCH_SIZE=10;
const TREND_WINDOWS=[13,26,52,104];
const WEEK_MS=7*86400000;
const groups=[
  [TOOL,"推广经济","assessments"],[HISTORY_TOOL,"搜索历史","keywords"],
  ["market_get_keyword_demand","需求与季节","profiles"],
  ["market_get_keyword_root_trend","词根趋势",""],
  ["market_get_keyword_competition","竞争格局",""]
];
function fieldsOf(obj,prefix="",out=Object.create(null)){
  for(const [k,v] of Object.entries(obj||{})){
    if(k.startsWith("_")||/^(action_phase|provenance|trace|metadata|token|authorization|secret|api_key|request_id|debug)$/i.test(k))continue;
    const key=prefix?prefix+"."+k:k;
    if(v&&typeof v==="object"&&!Array.isArray(v))fieldsOf(v,key,out);
    else out[key]=v;
  }
  return out;
}
export function splitBusiness(data,group,words){
  const d=data?.data?.data??data?.data??data, result=new Map();
  if(!d||typeof d!=="object"||Array.isArray(d)||d.country&&d.country!=="US"||d.currency&&d.currency!=="USD"||d.granularity&&d.granularity!=="week"||d.error)return result;
  const list=groups[group][2];
  for(const word of words){
    const key=normalizeKeyword(word);
    let item=d;
    if(list){
      if(!Array.isArray(d[list]))continue;
      const matches=d[list].filter(x=>normalizeKeyword(x?.keyword)===key);
      if(matches.length!==1)continue;
      item=matches[0];
    }else if(words.length!==1||normalizeKeyword(d.keyword_root??d.keyword??d.query_context?.keyword??word)!==key)continue;
    const fields=fieldsOf(item);
    if(!Object.entries(fields).some(([k,v])=>!["keyword","keyword_root","country","granularity","currency","translateKeyword","code","success"].includes(k)&&v!=null&&v!==""&&(!Array.isArray(v)||v.length)))continue;
    if(list){
      for(const k of ["currency","country","granularity","economics_notice"])if(d[k]!=null)fields[k]=d[k];
      if(Array.isArray(d.timing_summary))fields.timing_summary=d.timing_summary.filter(x=>normalizeKeyword(x?.keyword)===key);
    }
    result.set(key,fields);
  }
  return result;
}
async function saveFields(db,owner,batch,index,values){
  await db.batch(batch.map(r=>{
    const fields=values.get(r.normalized_key);
    return db.prepare(`INSERT INTO kw_tool_values(owner_id,keyword_id,tool,fields,fetched,state)
      VALUES(?,?,?,?,CASE WHEN ? THEN unixepoch() ELSE 0 END,?)
      ON CONFLICT(owner_id,keyword_id,tool) DO UPDATE SET state=excluded.state,
      fields=CASE WHEN excluded.fetched>0 THEN excluded.fields ELSE kw_tool_values.fields END,
      fetched=MAX(kw_tool_values.fetched,excluded.fetched)`).bind(owner,r.id,groups[index][0],JSON.stringify(fields||{},(key,v)=>key.startsWith("_")||/^(action_phase|authorization|token|secret|api_key|debug|trace|provenance)$/i.test(key)?undefined:v),fields?1:0,fields?"已获取":"未取得数据");
  }));
}
async function extraTools({db,owner,scope,master,ids,open=icMcpOpen}){
  if(scope.marketplaceId!==US||!ids.length||ids.length>100)return "";
  const selected=(await loadParentKeywords(db,owner,scope)).filter(r=>ids.includes(r.id));
  if(selected.length!==ids.length)return "";
  const notes=[];
  for(const i of [2,3,4]){
    const [tool,label]=groups[i],connections=await authorizedSif(db,owner,scope,tool);
    if(connections.length!==1){notes.push(label+"未唯一授权");continue}
    const conn=connections[0];let client,success=0;
    try{const t=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));client=await open(t.address,t.key,16000,t.header_name,"2025-06-18",true)}catch{}
    const size=i===2?20:1;
    for(let offset=0;offset<selected.length;offset+=size){
      const batch=selected.slice(offset,offset+size),words=batch.map(r=>r.keyword),start=Date.now();
      const args=i===2?{keywords:words}:i===3?{keyword_root:words[0],granularity:"week"}:{keyword:words[0],pageNum:1,pageSize:20};
      let values=new Map();
      try{if(client)values=splitBusiness(await client.call(tool,{country:"US",...args}),i,words)}catch{}
      await saveFields(db,owner,batch,i,values);success+=values.size;
      await recordRun(db,owner,{connectionId:conn.id,toolId:tool,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p05.keyword_groups",status:values.size===batch.length?"success":values.size?"partial":"error",durationMs:Date.now()-start,requestSummary:{count:words.length},responseSummary:{matched:values.size},validObjects:values.size,expectedObjects:batch.length,fieldsComplete:0}).catch(()=>{});
    }
    notes.push(label+" "+success+"/"+ids.length);
  }
  return notes.join(" · ");
}
function clickCvr(dates,values,period){
  const i=Array.isArray(dates)&&new Set(dates).size===dates.length?dates.indexOf(period):-1;
  return period&&i>=0&&Array.isArray(values)&&values.length===dates.length?rate01(values[i]):null;
}
const US = "ATVPDKIKX0DER";
export const PARENT_KEYWORD_PAGE_SIZES = [20,50,100];
const MAX_PAGE = 100;
const SIF_BATCH_SIZE = 20;
const SORTABLE = new Set(["keyword","searchVolume","clicks","cpa"]);
export function parentKeywordView(params) {
  const size=Number(params.get("pksize"));
  const page=Number(params.get("pkpage"));
  const sort=params.get("pksort")||"";
  return {pkq:String(params.get("pkq")||"").slice(0,160),pksort:SORTABLE.has(sort)?sort:"",pkdir:params.get("pkdir")==="asc"?"asc":"desc",pksize:PARENT_KEYWORD_PAGE_SIZES.includes(size)?size:20,pkwindow:TREND_WINDOWS.includes(Number(params.get("pkwindow")))?Number(params.get("pkwindow")):52,pkword:String(params.get("pkword")||"").slice(0,90),pkpage:Number.isSafeInteger(page)&&page>0?page:1};
}
export function parentKeywordScope(scope, product) {
  const parent = String(product?.parentAsin || "").trim().toUpperCase();
  // Never guess the parent from a child or SKU when identity is not verified.
  return /^[A-Z0-9]{10}$/.test(parent) ? {...scope, asin:parent, sku:""} : null;
}
export async function loadParentKeywords(db,owner,scope){
  if(!scope)return [];
  const qualified=SCOPE_SQL.split(" AND ").map(x=>"k."+x).join(" AND ");
  return allRows(db,`SELECT k.*,s.metrics_json,s.fetched_at,s.attempted_at,s.status AS market_status,s.error AS market_error,h.history_json,h.fetched_at AS history_fetched_at,h.attempted_at AS history_attempted_at,h.status AS history_status FROM kw_keywords k LEFT JOIN kw_parent_market_snapshots s ON s.keyword_id=k.id AND s.owner_id=k.owner_id LEFT JOIN kw_parent_keyword_history h ON h.keyword_id=k.id AND h.owner_id=k.owner_id WHERE ${qualified} AND k.archived=0 ORDER BY k.created_at DESC,k.id`,...selfArgs(owner,scope));
}
const numeric=(v,integer=false)=>{
  if(typeof v!=="number"&&typeof v!=="string")return null;
  if(typeof v==="string"&&!/^\d+(?:\.\d+)?$/.test(v.trim()))return null;
  const n=Number(v);return Number.isFinite(n)&&n>=0&&(!integer||Number.isInteger(n))?n:null;
};
function rawRate(v){
  if(typeof v==="string"&&/^\d+(?:\.\d+)?%$/.test(v.trim()))return {value:Number(v.trim().slice(0,-1)),unit:"percent"};
  const n=numeric(v);return n===null?null:{value:n,unit:"raw"};
}
const rate01=v=>{const n=numeric(v);return n!==null&&n<=1?n:null};
const weekDate=d=>typeof d==="string"&&isDateStr(d)&&new Date(d+"T00:00:00Z").getUTCDay()===0;
const dateShift=(d,delta)=>new Date(Date.parse(d+"T00:00:00Z")+delta*WEEK_MS).toISOString().slice(0,10);
function historyRange(now=new Date()){
  const end=new Date(now);end.setUTCDate(end.getUTCDate()-end.getUTCDay());const last=dateShift(end.toISOString().slice(0,10),-1);
  return {start_date:dateShift(last,-108),end_date:last};
}
export function normalizeKeywordHistory(payload,words){
  const d=payload?.data?.data??payload?.data??payload;
  const out=new Map();
  if(!d||d.country&&d.country!=="US"||d.granularity&&d.granularity!=="week"||!Array.isArray(d.keywords))return out;
  for(const word of words){
    const key=normalizeKeyword(word),matches=d.keywords.filter(x=>normalizeKeyword(x?.keyword)===key);
    if(matches.length!==1)continue;
    const row=matches[0],dates=row.dates,volumes=row.volumes;
    if(!Array.isArray(dates)||!Array.isArray(volumes)||dates.length!==volumes.length||dates.length>120||new Set(dates).size!==dates.length)continue;
    const at=(xs,i)=>Array.isArray(xs)&&xs.length===dates.length?xs[i]:null;
    const points=dates.map((date,i)=>({date,volume:numeric(volumes[i],true),rank:numeric(at(row.ranks,i),true),clickShare:rate01(at(row.top3_click_shares,i)),conversionShare:rate01(at(row.top3_conversion_shares,i))})).filter(p=>weekDate(p.date)).sort((a,b)=>a.date.localeCompare(b.date));
    // Explicit rank=0 is absence from the ABA rank, not a rank; zero search
    // volume with absent rank is ambiguous and cannot become a plotted zero.
    for(const p of points){if(p.rank===0){p.rank=null;if(p.volume===0)p.volume=null}}
    if(points.some(p=>p.volume!==null||p.clickShare!==null||p.conversionShare!==null))out.set(key,points);
  }
  return out;
}
function observedFieldPaths(payload,kind){
  const d=payload?.data?.data??payload?.data??payload;
  const row=kind==="promotion"?d?.assessments?.[0]:d?.keywords?.[0];
  // Store only schema evidence (names/types), never raw response or customer data.
  const describe=obj=>obj&&typeof obj==="object"&&!Array.isArray(obj)?Object.keys(obj).slice(0,70).map(k=>[k,Array.isArray(obj[k])?"array":obj[k]===null?"null":typeof obj[k]]):[];
  return {fields:describe(row),signals:describe(row?.supporting_signals),weekly:describe(row?.weekly_data??row?.supporting_signals?.weekly_data)};
}
export function normalizeKeywordMarket(payload,words){
  const d=payload?.data?.data??payload?.data??payload;
  const out=new Map();
  if(!d||d.country&&d.country!=="US"||d.currency&&d.currency!=="USD"||!Array.isArray(d.assessments))return out;
  for(const word of words){
    const key=normalizeKeyword(word);
    const matches=d.assessments.filter(row=>normalizeKeyword(row?.keyword)===key);
    if(matches.length!==1)continue;
    const s=matches[0].supporting_signals;
    if(!s||typeof s!=="object")continue;
    const period=isDateStr(s.ctr_data_period)?s.ctr_data_period:"";
    const metrics={
      searchVolume:period?numeric(s.search_volume_t7,true):null,
      clicks:period?numeric(s.clicks_week,true):null,
      cpa:numeric(s.cpa_fixed_exact),
      period
    };
    const ctr=period?rate01(s.search_ctr_week):null;
    const acos=period?rawRate(s.actual_acos_fixed_exact):null;
    const weekly=matches[0].weekly_data??s.weekly_data;
    const wi=Array.isArray(weekly?.dates)?weekly.dates.indexOf(period):-1;
    const click=clickCvr(weekly?.dates,weekly?.click_cvr,period);
    const cvr=click!==null?{value:click*100,unit:"percent"}:!Array.isArray(weekly?.click_cvr)&&period&&wi>=0&&Array.isArray(weekly.cvr)&&weekly.cvr.length===weekly.dates.length?rawRate(weekly.cvr[wi]):null;
    if(ctr!==null)metrics.searchCtr=ctr;
    if(acos!==null)metrics.acos=acos;
    if(cvr!==null)metrics.cvr=cvr;
    if(metrics.searchVolume!==null||metrics.clicks!==null||metrics.cpa!==null||acos!==null||cvr!==null||ctr!==null)out.set(key,metrics);
  }
  return out;
}
async function authorizedSif(db,owner,scope,tool){
  return await allRows(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
    AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
    AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
    AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`,owner,scope.customerId,scope.customerId,tool);
}
async function refresh({db,owner,scope,master,ids,open=icMcpOpen}){
  if(scope.marketplaceId!==US)return "当前仅支持美国站 SIF 查询。";
  const rows=await loadParentKeywords(db,owner,scope);
  const chosen=rows.filter(r=>ids.includes(r.id));
  if(!ids.length||ids.length>MAX_PAGE||chosen.length!==ids.length)return "请选择当前父体词库内的 1–100 个有效关键词。";
  const connRows=await authorizedSif(db,owner,scope,TOOL);
  if(connRows.length!==1)return "SIF 未唯一授权或关键词评估工具不可用，请检查软件对接中心。";
  const conn=connRows[0];
  let client=null,updated=0;
  try{
    const transport=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));
    client=await open(transport.address,transport.key,16000,transport.header_name,"2025-06-18",true);
  }catch{}
  // A page may contain up to 100 items, but SIF permits only 20 per request.
  // Serialize calls on one MCP session and preserve each successful batch independently.
  for(let offset=0;offset<chosen.length;offset+=SIF_BATCH_SIZE){
    const batch=chosen.slice(offset,offset+SIF_BATCH_SIZE),words=batch.map(r=>r.keyword),start=Date.now();
    let business=new Map(),values=new Map(),batchUpdated=0,evidence={};
    try{
      if(client){
        const range=historyRange();
        const data=await client.call(TOOL,{keywords:words,country:"US",start_date:dateShift(range.end_date,-7),end_date:range.end_date,returnFields:["currency","economics_notice","assessments"]});
        business=splitBusiness(data,0,words);evidence=observedFieldPaths(data,"promotion");
        values=normalizeKeywordMarket(data,words);
      }
    }catch{}
    const writes=batch.map(row=>{
      const value=values.get(row.normalized_key);
      if(value){
        batchUpdated++;
        let old={};try{old=JSON.parse(row.metrics_json||"{}")}catch{}
        const keep=old.period&&old.period===value.period?old:{};
        const combined={...keep,...Object.fromEntries(Object.entries(value).filter(([,v])=>v!==null))};
        return db.prepare(`INSERT INTO kw_parent_market_snapshots(keyword_id,owner_id,metrics_json,fetched_at,attempted_at,status,error) VALUES(?,?,?,unixepoch(),unixepoch(),'partial','部分指标待验证') ON CONFLICT(keyword_id) DO UPDATE SET metrics_json=excluded.metrics_json,fetched_at=unixepoch(),attempted_at=unixepoch(),status='partial',error=excluded.error WHERE owner_id=excluded.owner_id`).bind(row.id,owner,JSON.stringify(combined));
      }
      return db.prepare(`INSERT INTO kw_parent_market_snapshots(keyword_id,owner_id,attempted_at,status,error) VALUES(?,?,unixepoch(),'error','未取得目标词有效数据，保留上次快照') ON CONFLICT(keyword_id) DO UPDATE SET attempted_at=unixepoch(),status='error',error=excluded.error WHERE owner_id=excluded.owner_id`).bind(row.id,owner);
    });
    if(typeof db.batch==="function")await db.batch(writes);
    else for(const statement of writes)await statement.run();
    await saveFields(db,owner,batch,0,business);
    updated+=batchUpdated;
    await recordRun(db,owner,{connectionId:conn.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p05.parent_keyword_refresh",status:batchUpdated?"partial":"error",durationMs:Date.now()-start,requestSummary:{keywords:words},responseSummary:{updated:batchUpdated,...evidence},validObjects:batchUpdated,expectedObjects:batch.length,fieldsComplete:0}).catch(()=>{});
  }
  return `SIF 更新完成：${updated} 个取得部分数据，${chosen.length-updated} 个未取得有效数据。`;
}
async function refreshHistory({db,owner,scope,master,ids,open=icMcpOpen}){
  if(scope.marketplaceId!==US)return "当前仅支持美国站 SIF 趋势查询。";
  const rows=await loadParentKeywords(db,owner,scope),wanted=new Set(ids),chosen=rows.filter(r=>wanted.has(r.id));
  if(!ids.length||ids.length>MAX_PAGE||chosen.length!==ids.length)return "请选择当前父体词库内的 1–100 个有效关键词。";
  const connections=await authorizedSif(db,owner,scope,HISTORY_TOOL);
  if(connections.length!==1)return "SIF 历史工具未唯一授权，请检查软件对接中心。";
  const conn=connections[0],range=historyRange();let client=null,updated=0;
  try{const t=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));client=await open(t.address,t.key,16000,t.header_name,"2025-06-18",true)}catch{}
  for(let offset=0;offset<chosen.length;offset+=HISTORY_BATCH_SIZE){
    const batch=chosen.slice(offset,offset+HISTORY_BATCH_SIZE),words=batch.map(r=>r.keyword),start=Date.now();
    let business=new Map(),values=new Map(),batchUpdated=0,evidence={};
    try{if(client){
      const data=await client.call(HISTORY_TOOL,{keywords:words,country:"US",granularity:"week",...range,returnFields:["country","granularity","keywords"]});
      business=splitBusiness(data,1,words);evidence=observedFieldPaths(data,"history");
      values=normalizeKeywordHistory(data,words);
    }}catch{}
    const writes=batch.map(row=>{
      const value=values.get(row.normalized_key)?.filter(p=>p.date>=range.start_date&&p.date<=range.end_date);
      if(value?.some(p=>p.volume!==null||p.clickShare!==null||p.conversionShare!==null)){
        batchUpdated++;
        const byDate=new Map(rowHistory(row).filter(p=>p.date>=range.start_date&&p.date<=range.end_date).map(p=>[p.date,p]));
        for(const point of value){const old=byDate.get(point.date)||{};byDate.set(point.date,{...old,...Object.fromEntries(Object.entries(point).filter(([,v])=>v!==null)),date:point.date,volume:point.volume??old.volume??null,rank:point.rank??old.rank??null,clickShare:point.clickShare??old.clickShare??null,conversionShare:point.conversionShare??old.conversionShare??null})}
        const merged=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
        return db.prepare(`INSERT INTO kw_parent_keyword_history(keyword_id,owner_id,history_json,fetched_at,attempted_at,status,error) VALUES(?,?,?,unixepoch(),unixepoch(),'success','') ON CONFLICT(keyword_id) DO UPDATE SET history_json=excluded.history_json,fetched_at=unixepoch(),attempted_at=unixepoch(),status='success',error='' WHERE owner_id=excluded.owner_id`).bind(row.id,owner,JSON.stringify(merged));
      }
      return db.prepare(`INSERT INTO kw_parent_keyword_history(keyword_id,owner_id,attempted_at,status,error) VALUES(?,?,unixepoch(),'error','未取得有效历史数据，保留上次有效记录') ON CONFLICT(keyword_id) DO UPDATE SET attempted_at=unixepoch(),status='error',error=excluded.error WHERE owner_id=excluded.owner_id`).bind(row.id,owner);
    });
    await db.batch(writes);
    await saveFields(db,owner,batch,1,business);
    updated+=batchUpdated;
    await recordRun(db,owner,{connectionId:conn.id,toolId:HISTORY_TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p05.parent_keyword_history",status:batchUpdated===batch.length?"success":batchUpdated?"partial":"error",durationMs:Date.now()-start,requestSummary:{keywords:words,...range},responseSummary:{updated:batchUpdated,...evidence},validObjects:batchUpdated,expectedObjects:batch.length,fieldsComplete:batchUpdated===batch.length?1:0}).catch(()=>{});
  }
  return `趋势更新：${updated} 个取得历史数据，${chosen.length-updated} 个未取得有效历史数据。`;
}
function rowHistory(row){
  try{const points=JSON.parse(row.history_json||"[]");return Array.isArray(points)?points.filter(p=>weekDate(p.date)).sort((a,b)=>a.date.localeCompare(b.date)):[]}catch{return []}
}
export async function handleParentKeywordAction({db,owner,scope,product,master,form,open}){
  const parent=product?.standaloneVerified===true?scope:parentKeywordScope(scope,product);
  const result=(message,error=false)=>({params:{...parentKeywordView(form),tab:PARENT_KEYWORD_TAB,[error?"error":"pk_notice"]:message},hash:"#parent-keyword-library"});
  if(!parent)return result("父 ASIN 尚未识别，暂不能维护共享词库。",true);
  const action=form.get("action");
  const args=selfArgs(owner,parent);
  if(action==="parent_keyword_refresh"){
    const ids=[...new Set(form.getAll("ids").map(String))];
    const promotion=await refresh({db,owner,scope:parent,master,ids,open});
    const history=await refreshHistory({db,owner,scope:parent,master,ids,open});
    const extra=await extraTools({db,owner,scope:parent,master,ids,open});
    return result(promotion+" "+history+" "+extra);
  }
  return result("不支持的关键词库操作。",true);
}
