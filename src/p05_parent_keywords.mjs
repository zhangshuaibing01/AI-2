import { SCOPE_SQL, selfArgs, allRows, oneRow, runDb, normalizeKeyword, addKeywordHistory, bumpScopeVersion, isDateStr } from "./keywords_core.mjs";
import { icConnectionCreds, icMcpOpen, recordRun } from "./integration_core.mjs";
import { sifTransportConfig } from "./sif_mcp.mjs";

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
// Only select business fields used by the unified view; avoid transferring
// complete response arrays and technical metadata for up to 100 visible words.
const displayFields=[
  ["supporting_signals.ctr_data_period","supporting_signals.search_volume_t7","supporting_signals.clicks_week","supporting_signals.search_ctr_week","supporting_signals.cpc_fixed_exact","supporting_signals.cpa_fixed_exact","supporting_signals.market_price_avg","supporting_signals.actual_acos_fixed_exact","weekly_data.dates","weekly_data.click_cvr","judgment","recommendation"],
  [],
  ["diagnosis","trend.direction","trend.yoy_change","seasonality.strength","seasonality.peak_months","data_coverage.to","action_hint"],
  ["latest.date","latest.ext_search_volume","latest.exact_keyword_demand_pct"],
  ["query_context.time_value","top_competitors","market_structure","strategy_path"]
];
const displayProjection=groups.map(([tool],i)=>`WHEN '${tool}' THEN ${displayFields[i].length?`json_object(${displayFields[i].map(k=>`'${k}',json_extract(fields,'$."${k}"')`).join(",")})`:"'{}'"}`).join(" ");
function keywordFields(record){
  try{return JSON.parse(record?.data||"{}")}catch{return {}}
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
// Runs in the existing nonce-protected product workspace script.
export function initParentKeywordSelection(root,confirmDelete=message=>root.ownerDocument.defaultView.confirm(message)) {
  const all=root.querySelector("[data-pkw-select-all]");
  const count=root.querySelector("[data-pkw-selected-count]");
  const button=root.querySelector("[data-pkw-update-selected]");
  const deleteButton=root.querySelector("[data-pkw-delete-selected]");
  const items=Array.from(root.querySelectorAll("[data-pkw-select-row]"));
  if(!all||!count||!button)return;
  const sync=()=>{
    const selected=items.filter(item=>item.checked).length;
    all.checked=items.length>0&&selected===items.length;
    all.indeterminate=selected>0&&selected<items.length;
    all.disabled=items.length===0;
    count.textContent=String(selected);
    button.disabled=selected===0;
    if(deleteButton)deleteButton.disabled=selected===0;
  };
  all.addEventListener("change",()=>{for(const item of items)item.checked=all.checked;sync()});
  for(const item of items)item.addEventListener("change",sync);
  sync();
  for(const form of root.querySelectorAll("form[data-pkw-refresh],form[data-pkw-delete-single],form[data-pkw-delete-all]")){
    form.addEventListener("submit",async event=>{
      const selected=form.id==="pkw-selected-form";
      const total=items.filter(item=>item.checked).length;
      if(selected&&!total){event.preventDefault();return}
      const submit=event.submitter||form.querySelector("button[type=submit]");
      if(!submit)return;
      if(form.dataset.busy==="1"){event.preventDefault();return}
      const deleteSelected=selected&&submit===deleteButton;
      const single=form.hasAttribute("data-pkw-delete-single");
      const allDelete=form.hasAttribute("data-pkw-delete-all");
      const deleting=deleteSelected||single||allDelete;
      const message=allDelete?`确认删除父 ASIN ${form.dataset.parent} 的全部 ${form.dataset.total} 个关键词？包括所有分页、不受搜索筛选限制。`:single?`确认删除关键词“${form.dataset.word}”？`:`确认删除当前页选中的 ${total} 个关键词？`;
      if(deleting&&!confirmDelete(message+" 历史记录将保留。")){event.preventDefault();return}
      if(selected)form.elements.namedItem("action").value=deleteSelected?"parent_keyword_delete_selected":"parent_keyword_refresh";
      const confirmed=form.elements.namedItem("confirmed");
      if(confirmed)confirmed.value=deleting?"1":"";
      const multi=!deleting&&form.elements.namedItem("action")?.value==="parent_keyword_refresh";
      const params=multi?new URLSearchParams(new FormData(form)):null;
      const ids=params?.getAll("ids")||[];
      if(multi&&ids.length>1){
        event.preventDefault();
        const n=ids.length;
        if(!confirmDelete(`更新 ${n} 个词的 5 项数据，预计最多消耗 ${5*n+7*Math.ceil(n/10)} 个 SIF 点数。继续吗？`))return;
        form.dataset.busy="1";submit.disabled=true;
        const groups=[];
        try{
          for(let i=0;i<n;i+=10){
            submit.textContent=`更新中 ${i} / ${n}`;
            params.delete("ids");for(const id of ids.slice(i,i+10))params.append("ids",id);
            const res=await fetch(form.getAttribute("action"),{method:"POST",body:params});
            const url=new URL(res.url);
            if(!res.ok||!url.searchParams.has("pk_notice"))throw Error();
            await res.body?.cancel();
            groups.push(url.searchParams.get("pk_notice"));
          }
          const dest=new URL(location.href);dest.searchParams.set("pk_notice",groups.join(" ｜ "));dest.hash="parent-keyword-library";location.assign(dest.href);
        }catch{form.dataset.busy="";submit.disabled=false;submit.textContent="更新中断，刷新查看已完成项"}
        return;
      }
      form.dataset.busy="1";
      submit.disabled=true;
      if(selected){button.disabled=true;if(deleteButton)deleteButton.disabled=true}
      submit.textContent=deleting?"正在删除…":"正在更新，请稍候…";
    });
  }
}
const escText = v => String(v ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function parentKeywordScope(scope, product) {
  const parent = String(product?.parentAsin || "").trim().toUpperCase();
  // Never guess the parent from a child or SKU when identity is not verified.
  return /^[A-Z0-9]{10}$/.test(parent) ? {...scope, asin:parent, sku:""} : null;
}
export function parseParentKeywords(input) {
  const raw=String(input ?? "");
  if(raw.length>10000) throw Error("输入内容过长，单次最多 50 个关键词。");
  const lines=raw.split(/[\n\r,，;；]+/).map(s=>s.trim().replace(/\s+/g," ")).filter(Boolean);
  if(!lines.length || lines.length>50) throw Error("请输入 1–50 个关键词，可换行、逗号或分号分隔。");
  const unique=new Map();
  for(const word of lines){
    const key=normalizeKeyword(word);
    if(word.length>160 || !key || !/^[\p{L}\p{N}][\p{L}\p{N}\s\-'’&./+]*$/u.test(word))throw Error("关键词格式无效或超过 160 字符："+word.slice(0,35));
    if(!unique.has(key))unique.set(key,word);
  }
  return {entries:[...unique].map(([key,word])=>({key,word})),duplicates:lines.length-unique.size};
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
// SIF economics unit for numeric ACOS/CVR has not been independently verified.
// Preserve the explicitly named field and unit; never turn break-even CVR into actual CVR.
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
// Only fields named and described by the discovered SIF catalog are normalized.
// No inferred purchase/CVR, bid, price, ACOS scale or Top3 semantics.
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
// Same cohort across every plotted week; no changing denominator, missing-as-zero,
// or sums of overlapping root totals. The result is a demand proxy, not market size.
export function summarizeKeywordTrends(rows,weeks){
  const histories=rows.map(row=>({row,points:rowHistory(row)}));
  const latest=histories.flatMap(h=>h.points.filter(p=>p.volume!==null&&numeric(p.volume,true)!==null).map(p=>p.date)).sort().at(-1);
  if(!latest)return {points:[],included:0,total:rows.length,latest:"",cohort:[]};
  const dates=Array.from({length:weeks},(_,i)=>dateShift(latest,i-weeks+1));
  const cohort=histories.map(h=>({...h,byDate:new Map(h.points.map(p=>[p.date,p.volume]))})).filter(h=>dates.every(d=>numeric(h.byDate.get(d),true)!==null));
  const points=cohort.length?dates.map(date=>({date,volume:cohort.reduce((sum,h)=>sum+Number(h.byDate.get(date)),0)})):[];
  return {points,included:cohort.length,total:rows.length,latest,cohort:cohort.map(h=>h.row.id)};
}
function lineSeries(points,width=700,height=160,large=true){
  const valid=points.filter(p=>numeric(p.volume,true)!==null);
  if(valid.length<2)return '<span class="pkw-trend-empty">历史数据不足</span>';
  const pad=large?{l:56,r:20,t:14,b:25}:{l:2,r:2,t:3,b:3};
  const innerW=width-pad.l-pad.r,innerH=height-pad.t-pad.b,max=Math.max(1,...valid.map(p=>p.volume));
  const start=Date.parse(points[0].date),end=Date.parse(points.at(-1).date),span=Math.max(WEEK_MS,end-start);
  const x=p=>pad.l+innerW*(Date.parse(p.date)-start)/span,y=p=>pad.t+innerH*(1-p.volume/max);
  const segments=[];let segment=[],prev="";
  for(const point of points){
    if(numeric(point.volume,true)===null||prev&&Date.parse(point.date)-Date.parse(prev)!==WEEK_MS){if(segment.length)segments.push(segment);segment=[]}
    if(numeric(point.volume,true)!==null)segment.push(point);
    prev=point.date;
  }if(segment.length)segments.push(segment);
  const n=v=>Math.round(v*10)/10;
  const fmt=v=>Math.round(v).toLocaleString("en-US");
  const grid=large?[0,.5,1].map(t=>`<line x1="${pad.l}" x2="${width-pad.r}" y1="${n(pad.t+innerH*t)}" y2="${n(pad.t+innerH*t)}" stroke="#e1e8f0" stroke-dasharray="3 3"/><text x="${pad.l-6}" y="${n(pad.t+innerH*t+4)}" text-anchor="end" fill="#64748b" font-size="10">${fmt(max*(1-t))}</text>`).join(""):"";
  const plot=segments.map(seg=>`<polyline points="${seg.map(p=>n(x(p))+","+n(y(p))).join(" ")}" fill="none" stroke="#285acb" stroke-width="${large?2.4:1.8}" stroke-linejoin="round" stroke-linecap="round"/>${(large?seg:seg.slice(-1)).map(p=>`<circle cx="${n(x(p))}" cy="${n(y(p))}" r="${large?2.7:2.3}" fill="#285acb"><title>${p.date} · ${fmt(p.volume)}</title></circle>`).join("")}`).join("");
  const ticks=large?[points[0],points[Math.floor(points.length/2)],points.at(-1)].map((p,i)=>`<text x="${n(x(p))}" y="${height-4}" text-anchor="${["start","middle","end"][i]}" fill="#64748b" font-size="11">${p.date}</text>`).join(""):"";
  return `<svg class="${large?"pkw-trend-chart":"pkw-spark"}" viewBox="0 0 ${width} ${height}" role="img" aria-label="每周搜索量趋势">${grid}${plot}${ticks}</svg>`;
}
function recentPoints(points,weeks){
  const latest=points.filter(p=>numeric(p.volume,true)!==null).at(-1)?.date;if(!latest)return [];
  const byDate=new Map(points.map(p=>[p.date,p]));
  return Array.from({length:weeks},(_,i)=>{const date=dateShift(latest,i-weeks+1);return byDate.get(date)||{date,volume:null}});
}
function periodChange(points){
  if(points.length<5)return null;
  const a=points.at(-5)?.volume,b=points.at(-1)?.volume;
  return numeric(a,true)!==null&&a>0&&numeric(b,true)!==null?(b-a)/a:null;
}
function changeLabel(value){return value===null?"—":`${value>0?"+":""}${(value*100).toFixed(1)}%`}
function renderTrendPanel({rows,view,href,formAction,viewFields,e}){
  const summary=summarizeKeywordTrends(rows,view.pkwindow);
  const current=summary.points.at(-1)?.volume;
  const change=periodChange(summary.points);
  const format=v=>numeric(v,true)!==null?Number(v).toLocaleString("en-US"):"—";
  const windows=TREND_WINDOWS.map(w=>`<a class="${w===view.pkwindow?"pkw-size-active":""}" href="${e(href({...view,pkwindow:w}))}#pkw-market-trend">${w===52?"全年 · 52 周":w+" 周"}</a>`).join("");
  const selected=rows.find(r=>r.id===view.pkword);
  const detail=selected?recentPoints(rowHistory(selected),view.pkwindow):[];
  const count=Math.min(rows.length,MAX_PAGE);
  const stale=rows.filter(r=>r.history_status!=="success").length;
  return `<section class="pkw-card pkw-trends" id="pkw-market-trend"><div class="pkw-head"><div><h2>关键词市场搜索趋势</h2><p class="pkw-sub">当前父 ASIN · 词库内精确词周搜索量合计</p></div><div class="pkw-tools"><nav class="pkw-trend-windows" aria-label="搜索趋势周期">${windows}</nav><form method="post" action="${formAction}" data-pkw-refresh>${viewFields}<input type="hidden" name="action" value="parent_keyword_history_all"><button type="submit" class="pkw-primary" ${count?"":"disabled"}>↻ ${rows.length>MAX_PAGE?"更新下一批趋势":"更新全部趋势"}</button></form></div></div>
  <div class="pkw-trend-metrics"><div><span>可比词周搜索量</span><strong>${format(current)}</strong><small>${summary.latest||"暂无历史统计周"}</small></div><div><span>较四周前</span><strong class="${change===null?"":change>0?"pkw-up":change<0?"pkw-down":""}">${changeLabel(change)}</strong><small>相同关键词样本</small></div><div><span>可比较关键词</span><strong>${summary.included} / ${summary.total}</strong><small>完整覆盖所选周期</small></div></div>
  ${summary.points.length?lineSeries(summary.points):'<div class="pkw-chart-empty">暂无完整的同周期数据，请更新趋势或缩短统计周期。</div>'}
  <p class="pkw-sub pkw-trend-note">仅汇总当前有效词库中完整覆盖该周期的精确词，缺失不补零；这是已录入词库的需求趋势，不是全行业市场容量。未取得或更新失败 ${stale} 词。${rows.length>MAX_PAGE?"每次最多 100 词，优先更新最早未更新项；可重复点击。":""}</p>
  ${selected?`<div class="pkw-detail-trend" id="pkw-single-trend"><div class="pkw-head"><div><h3>${e(selected.keyword)}</h3><p class="pkw-sub">单词周搜索量 · ${view.pkwindow} 周</p></div><a class="pkw-link" href="${e(href({...view,pkword:""}))}#pkw-market-trend">关闭单词趋势</a></div>${lineSeries(detail)}<p class="pkw-sub">较四周前：${changeLabel(periodChange(detail))} · ${selected.history_status==="error"?"最近更新失败，显示保留数据":selected.history_fetched_at?"历史数据已获取":"尚未更新"}</p></div>`:""}
  </section>`;
}
async function keywordSetDigest(rows){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(rows.map(row=>row.id).sort())));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function handleParentKeywordAction({db,owner,scope,product,master,form,open}){
  const parent=parentKeywordScope(scope,product);
  const result=(message,error=false)=>({params:{...parentKeywordView(form),tab:PARENT_KEYWORD_TAB,[error?"error":"pk_notice"]:message},hash:"#parent-keyword-library"});
  if(!parent)return result("父 ASIN 尚未识别，暂不能维护共享词库。",true);
  const action=form.get("action");
  const args=selfArgs(owner,parent);
  if(action==="parent_keyword_add"){
    let parsed;try{parsed=parseParentKeywords(form.get("keywords"))}catch(e){return result(e.message,true)}
    let count=0;
    for(const {key,word} of parsed.entries){
      const id=crypto.randomUUID();
      // Single statement prevents concurrent duplicate insertions.
      await runDb(db,`INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,source,source_note) SELECT ?,?,?,?,?,?,?,?,?,?,'manual','父体关键词库' WHERE NOT EXISTS(SELECT 1 FROM kw_keywords WHERE ${SCOPE_SQL} AND normalized_key=? AND archived=0)`,id,...args,word,key,...args,key);
      if(await oneRow(db,"SELECT id FROM kw_keywords WHERE id=? AND owner_id=?",id,owner)){
        count++;await addKeywordHistory(db,owner,parent,id,"add","keyword","",word,"父体关键词库手工录入");
      }
    }
    if(count)await bumpScopeVersion(db,owner,parent,"parent_keyword_add",`新增 ${count} 个父体关键词`);
    return result(`已添加 ${count} 个，跳过 ${parsed.entries.length+parsed.duplicates-count} 个重复关键词。`);
  }
  if(["parent_keyword_remove","parent_keyword_delete_selected","parent_keyword_delete_all"].includes(action)){
    if(form.get("confirmed")!=="1")return result("请先确认删除操作。",true);
    const removeAll=action==="parent_keyword_delete_all";
    const active=await loadParentKeywords(db,owner,parent);
    let chosen;
    if(removeAll){
      if(!active.length)return result("当前父体词库已为空。",true);
      if(form.get("expected_count")!==String(active.length)||form.get("expected_set")!==await keywordSetDigest(active))
        return result("词库内容已变化，请重新确认全部删除。",true);
      chosen=active;
    }else{
      const ids=action==="parent_keyword_remove"?[String(form.get("id")||"")]:[...new Set(form.getAll("ids").map(String))];
      if(!ids.length||ids.length>MAX_PAGE||ids.some(id=>!id))return result("请选择 1–100 个关键词。",true);
      const wanted=new Set(ids);
      chosen=active.filter(row=>wanted.has(row.id));
      if(chosen.length!==ids.length)return result("存在不属于当前父体或已删除的关键词，请重新选择。",true);
    }
    // Both statements run in one D1 transaction. Bound JSON supports 100+ IDs
    // without exceeding D1's bound-variable limit. Never match other scopes.
    const idJson=JSON.stringify(chosen.map(row=>row.id));
    const where=`${SCOPE_SQL} AND archived=0 AND id IN (SELECT value FROM json_each(?))`;
    const guarded=`${where} AND (SELECT count(*) FROM kw_keywords WHERE ${where})=?`;
    const bound=[...args,idJson,...args,idJson,chosen.length];
    const reason=removeAll?"父体关键词库全部删除":action==="parent_keyword_remove"?"父体关键词库单个删除":"父体关键词库批量删除";
    const writes=[
      db.prepare(`INSERT INTO kw_keyword_history(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,action,field,old_value,new_value,reason) SELECT lower(hex(randomblob(16))),owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,id,'remove','archived','0','1',? FROM kw_keywords WHERE ${guarded}`).bind(reason+"（保留历史）",...bound),
      db.prepare(`UPDATE kw_keywords SET archived=1,removed_reason=?,removed_at=unixepoch(),updated_at=unixepoch() WHERE ${guarded}`).bind(reason,...bound)
    ];
    const [,updated]=await db.batch(writes);
    if(Number(updated?.meta?.changes)!==chosen.length)return result("词库内容已变化，请刷新后重新确认。",true);
    await bumpScopeVersion(db,owner,parent,action,`删除 ${chosen.length} 个父体关键词`);
    return result(`已删除 ${chosen.length} 个关键词，历史记录仍保留。`);
  }
  if(action==="parent_keyword_refresh"){
    const ids=[...new Set(form.getAll("ids").map(String))];
    const promotion=await refresh({db,owner,scope:parent,master,ids,open});
    const history=await refreshHistory({db,owner,scope:parent,master,ids,open});
    const extra=await extraTools({db,owner,scope:parent,master,ids,open});
    return result(promotion+" "+history+" "+extra);
  }
  if(action==="parent_keyword_history_all"){
    const rows=await loadParentKeywords(db,owner,parent);
    const ids=rows.sort((a,b)=>(a.history_attempted_at||0)-(b.history_attempted_at||0)||a.id.localeCompare(b.id)).slice(0,MAX_PAGE).map(r=>r.id);
    return result(await refreshHistory({db,owner,scope:parent,master,ids,open}));
  }
  return result("不支持的关键词库操作。",true);
}

export async function renderParentKeywordLibrary({db,owner,scope,product,url,productHref,esc=escText,document=false}){
  const parent=parentKeywordScope(scope,product);
  const href=(extra={})=>productHref(product,"/products/keyword-library",extra);
  const e=esc;
  if(!parent)return `<section class="pkw-card"><h2>父体关键词库</h2><p>父 ASIN 尚未识别，待产品档案完成身份核验后即可录入共享关键词。</p></section>`;
  const rows=await loadParentKeywords(db,owner,parent);
  if(document)return `<section class="pkw-card"><h3>父体关键词库</h3><p>父 ASIN <strong>${e(parent.asin)}</strong> · ${rows.length} 个有效关键词</p>${rows.length?`<ul class="pkw-doc-list">${rows.map(r=>`<li>${e(r.keyword)}</li>`).join("")}</ul>`:"<p>尚未录入关键词。</p>"}<a class="button-link" href="${e(href())}">打开关键词库录入与更新</a></section>`;
  const activeSet=await keywordSetDigest(rows);
  const q=url.searchParams;
  const view=parentKeywordView(q);
  const {pkq:search,pksize:pageSize,...other}=view;
  const filters={pkq:search,pksort:other.pksort,pkdir:other.pkdir,pksize:pageSize,pkwindow:view.pkwindow,pkword:view.pkword};
  let filtered=rows.filter(r=>r.keyword.toLowerCase().includes(search.toLowerCase())).map(r=>{let m={};try{m=JSON.parse(r.metrics_json||"{}")}catch{}return {...r,m}});
  const columns=[["keyword","关键词"],["searchVolume","周搜索量"],["trend","搜索趋势"],["clicks","周点击量"],["cvr","点击转化率"],["cpa","精准竞价 / CPA"],["acos","市场均价 / ACOS"],["demand","需求与旺季"],["root","词根需求"],["competition","ABA 排名 / ABA Top3"],["leaders","主要竞品"]];
  const sortable=SORTABLE;
  const sort=sortable.has(filters.pksort)?filters.pksort:"";
  const dir=filters.pkdir==="asc"?1:-1;
  if(sort)filtered.sort((a,b)=>{if(sort==="keyword")return dir*a.keyword.localeCompare(b.keyword);const x=a.m[sort],y=b.m[sort];return x==null?y==null?0:1:y==null?-1:dir*(x-y)});
  const totalPages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const page=Math.max(1,Math.min(totalPages,view.pkpage));
  const visible=filtered.slice((page-1)*pageSize,page*pageSize);
  const readings=visible.length?await allRows(db,`SELECT keyword_id,tool,state,fetched,CASE tool ${displayProjection} ELSE '{}' END AS data FROM kw_tool_values WHERE owner_id=? AND keyword_id IN (SELECT value FROM json_each(?))`,owner,JSON.stringify(visible.map(r=>r.id))):[];
  for(const r of visible){
    const records=readings.filter(x=>x.keyword_id===r.id);
    r.records=groups.map(([tool])=>records.find(x=>x.tool===tool));
    r.done=r.records.filter(x=>x?.state==="已获取").length;
    r.business=r.records.map(keywordFields);
  }
  const formAction=e(href());
  const viewFields=Object.entries({...filters,pkpage:page}).map(([key,value])=>`<input type="hidden" name="${e(key)}" value="${e(value)}">`).join("");
  const sizeLinks=PARENT_KEYWORD_PAGE_SIZES.map(size=>`<a href="${e(href({...filters,pksize:size,pkpage:1}))}"${size===pageSize?' aria-current="true" class="pkw-size-active"':""}>${size}</a>`).join("");
  const identityFields=`<input type="hidden" name="store" value="${e(product.storeId)}"><input type="hidden" name="asin" value="${e(product.asin)}"><input type="hidden" name="sku" value="${e(product.sku)}">`;
  const fmt=(v,prefix="")=>numeric(v)!==null?prefix+numeric(v).toLocaleString("en-US",{maximumFractionDigits:2}):"—";
  const sortHeader=(k,label)=>`<a href="${e(href({...filters,pksort:k,pkdir:sort===k&&dir===-1?"asc":"desc"}))}">${e(label)} <span>${sort===k?(dir===1?"↑":"↓"):"↕"}</span></a>`;
  const rateDisplay=r=>r&&typeof r.value==="number"&&Number.isFinite(r.value)?r.unit==="percent"?fmt(r.value)+"%":`<span title="SIF 原值；单位未经核验">${fmt(r.value)} <small>原值</small></span>`:"—";
  const pct=r=>rate01(r)!==null?(Number(r)*100).toFixed(1)+"%":"—";
  const rootPct=v=>typeof v==="string"&&/^\d+(?:\.\d+)?%$/.test(v.trim())&&Number(v.trim().slice(0,-1))<=100?e(v.trim()):"—";
  const dateLine=v=>isDateStr(v)?`<small>${e(v)}</small>`:"";
  const textValue=v=>typeof v==="string"&&v.trim()?e(v.trim().slice(0,180)):"—";
  const trendCell=r=>{const h=rowHistory(r);const points=recentPoints(h,view.pkwindow);return `<a class="pkw-trend-link" href="${e(href({...filters,pkpage:page,pkword:r.id}))}#pkw-single-trend">${lineSeries(points,108,30,false)}<small>${points.filter(p=>numeric(p.volume,true)!==null).length>=2?changeLabel(periodChange(points)):"查看趋势"}</small>${r.history_status==="error"?"<small>趋势更新失败</small>":""}</a>`};
  const historyCell=r=>{
    const point=rowHistory(r).filter(p=>p.rank!=null||p.clickShare!=null||p.conversionShare!=null).at(-1);
    return point?`<strong>${point.rank!=null?"#"+fmt(point.rank):"—"}</strong><small>点击 ${pct(point.clickShare)}</small><small>转化 ${pct(point.conversionShare)}</small>${dateLine(point.date)}`:"—";
  };
  const leadersCell=f=>{
    const rivals=Array.isArray(f.top_competitors)?f.top_competitors.filter(x=>typeof x?.asin==="string"&&/^[A-Z0-9]{10}$/i.test(x.asin)).slice(0,5):[];
    if(!rivals.length)return "—";
    return `<details class="pkw-inline-detail"><summary>${e(rivals[0].asin)}${rivals.length>1?` +${rivals.length-1}`:""}</summary><div class="pkw-detail-box">${rivals.map(x=>`<b>${e(x.asin)}</b>${typeof x.total_share==="string"&&/^\d+(?:\.\d+)?%$/.test(x.total_share)?` · ${e(x.total_share)}`:""}${typeof x.title==="string"?`<small>${e(x.title.slice(0,120))}</small>`:""}`).join("<hr>")}</div></details>${dateLine(f["query_context.time_value"])}`;
  };
  const rowHtml=visible.map((r,i)=>{
    const [p,,d,root,c]=r.business;
    const signal=k=>p["supporting_signals."+k];
    const period=signal("ctr_data_period")||r.m.period;
    const historyLatest=rowHistory(r).filter(x=>x.volume!=null).at(-1);
    const matching=r.m.period===period;
    const volume=(isDateStr(period)?numeric(signal("search_volume_t7"),true):null)??(matching?numeric(r.m.searchVolume,true):null);
    const clicks=(isDateStr(period)?numeric(signal("clicks_week"),true):null)??(matching?numeric(r.m.clicks,true):null);
    const ctr=(isDateStr(period)?rate01(signal("search_ctr_week")):null)??(matching?rate01(r.m.searchCtr):null);
    const click=clickCvr(p["weekly_data.dates"],p["weekly_data.click_cvr"],period);
    const cvr=click!==null?pct(click):matching?rateDisplay(r.m.cvr):"—";
    const cpa=numeric(signal("cpa_fixed_exact"))??(matching?numeric(r.m.cpa):null);
    const bid=numeric(signal("cpc_fixed_exact")),price=numeric(signal("market_price_avg"));
    const marketAcos=numeric(signal("cpa_fixed_exact"))!==null&&price>0?(Number(signal("cpa_fixed_exact"))/price*100).toFixed(1)+"%":"—";
    const sifAcos=rawRate(signal("actual_acos_fixed_exact"))??(matching?r.m.acos:null);
    const yoy=d["trend.yoy_change"];
    const growth=typeof yoy==="number"&&Number.isFinite(yoy)&&yoy>=-1?(yoy>=0?"+":"")+(yoy*100).toFixed(1)+"%":"—";
    const peaks=Array.isArray(d["seasonality.peak_months"])&&!["数据不足","无数据"].includes(d["seasonality.strength"])?d["seasonality.peak_months"].map(Number).filter(x=>Number.isInteger(x)&&x>=1&&x<=12).map(x=>x+"月").join("、"):"";
    const details=[["推广判断",p.judgment],["推广建议",p.recommendation],["需求建议",d.action_hint],["竞争格局",c.market_structure],["竞争策略",c.strategy_path]].filter(([,v])=>typeof v==="string"&&v.trim());
    const stateTitle=groups.map(([,label],j)=>label+"："+(r.records[j]?.state||"待更新")+(r.records[j]?.fetched?" · "+new Date(r.records[j].fetched*1000).toISOString().slice(0,10):"")).join("\n");
    const failed=r.records.some(x=>x?.state==="未取得数据");
    return `<tr><td class="pkw-check"><input type="checkbox" name="ids" form="pkw-selected-form" value="${e(r.id)}" data-pkw-select-row aria-label="选择关键词 ${e(r.keyword)}"></td><td class="pkw-index">${(page-1)*pageSize+i+1}</td><td class="pkw-word"><strong>${e(r.keyword)}</strong><small>${e(period||"未获取统计周")}</small>${details.length?`<details class="pkw-inline-detail"><summary>分析建议</summary><div class="pkw-detail-box">${details.map(([label,v])=>`<b>${e(label)}</b><p>${textValue(v)}</p>`).join("")}</div></details>`:""}</td>
    <td><strong>${fmt(volume??historyLatest?.volume)}</strong>${dateLine(volume!=null?period:historyLatest?.date)}</td>
    <td>${trendCell(r)}</td>
    <td><strong>${fmt(clicks)}</strong><small>点击率 ${pct(ctr)}</small></td>
    <td>${cvr}</td>
    <td><strong>${fmt(bid,"$")}</strong><small>CPA ${fmt(cpa,"$")}</small></td>
    <td><strong>${fmt(price,"$")}</strong><small title="同次市场评估 CPA ÷ 市场均价，非自身广告实绩">估算 ACOS ${marketAcos}</small>${sifAcos?`<small>SIF ACOS ${rateDisplay(sifAcos)}</small>`:""}</td>
    <td>${textValue(d.diagnosis||d["trend.direction"])}<small>同比 <b class="${typeof yoy==="number"&&yoy<0?"pkw-negative":"pkw-positive"}">${growth}</b></small><small>旺季 ${e(peaks||"—")}</small></td>
    <td><strong>${fmt(root["latest.ext_search_volume"])}</strong><small>精确词占比 ${rootPct(root["latest.exact_keyword_demand_pct"])}</small>${dateLine(root["latest.date"])}</td>
    <td>${historyCell(r)}</td><td>${leadersCell(c)}</td>
    <td><span class="pkw-state ${r.done===5?"ok":failed?"err":""}" title="${e(stateTitle)}">${r.done} / 5 已获取</span>${failed?"<small>部分未取得 / 保留旧值</small>":""}</td><td><div class="pkw-row-actions"><form method="post" action="${formAction}" data-pkw-refresh>${viewFields}<input type="hidden" name="action" value="parent_keyword_refresh"><input type="hidden" name="ids" value="${e(r.id)}"><button type="submit" class="pkw-link">更新</button></form><form method="post" action="${formAction}" data-pkw-delete-single data-word="${e(r.keyword)}">${viewFields}<input type="hidden" name="action" value="parent_keyword_remove"><input type="hidden" name="confirmed" value=""><input type="hidden" name="id" value="${e(r.id)}"><button type="submit" class="pkw-link pkw-remove">删除</button></form></div></td></tr>`;
  }).join("");
  return `<div class="pkw-workspace" id="parent-keyword-library">
  <section class="pkw-card pkw-entry"><div class="pkw-head"><div><h2>关键词库</h2><div class="pkw-sub">父 ASIN <strong>${e(parent.asin)}</strong> <span>同父体共享</span> · 美国站</div></div><a class="pkw-link" href="${e(productHref(product,"/products/keyword-library",{archive:1,tab:"parent-keywords"}))}#w05-drawer">查看父体词库档案</a></div>
  <form method="post" action="${formAction}" class="pkw-add">${viewFields}<input type="hidden" name="action" value="parent_keyword_add"><label for="pk-input">输入关键词</label><div class="pkw-input-row"><textarea required maxlength="10000" rows="3" name="keywords" id="pk-input" placeholder="输入关键词，一行一个；支持批量粘贴"></textarea><button type="submit" class="pkw-primary">＋ 添加关键词</button></div><small>每次最多 50 个，支持换行、逗号、分号分隔；重复词自动跳过。</small></form>
  ${q.get("pk_notice")?`<p class="pkw-alert" role="status">${e(q.get("pk_notice"))}</p>`:""}${q.get("error")?`<p class="pkw-alert err" role="alert">${e(q.get("error"))}</p>`:""}</section>
  ${renderTrendPanel({rows,view:{...view,pkpage:page},href,formAction,viewFields,e})}
  <section class="pkw-card pkw-table-card"><div class="pkw-head"><div><h2>全部关键词 <span class="pkw-count">${rows.length}</span></h2><p class="pkw-sub">SIF · 单词更新预计消耗 7–10 点</p></div><div class="pkw-tools"><form method="get" action="/products/keyword-library">${identityFields}<input type="hidden" name="pksize" value="${pageSize}"><input type="hidden" name="pkwindow" value="${view.pkwindow}"><input type="hidden" name="pkword" value="${e(view.pkword)}"><input type="hidden" name="pksort" value="${e(filters.pksort)}"><input type="hidden" name="pkdir" value="${e(filters.pkdir)}"><input name="pkq" aria-label="搜索关键词" placeholder="搜索关键词" value="${e(search)}"><button type="submit" class="pkw-secondary">搜索</button></form><form method="post" action="${formAction}" data-pkw-refresh>${viewFields}<input type="hidden" name="action" value="parent_keyword_refresh">${visible.map(r=>`<input type="hidden" name="ids" value="${e(r.id)}">`).join("")}<button type="submit" class="pkw-primary" ${visible.length?"":"disabled"}>↻ 一键更新本页</button></form></div></div>
  <p id="kw-results" class="kw-info">市场数据 · 每次更新同步五项 SIF 查询；点击趋势查看全年明细，悬停数据状态查看各来源。</p>
  <div class="pkw-selection"><div class="pkw-selection-status" aria-live="polite">已选 <strong data-pkw-selected-count>0</strong> / ${visible.length} 条 <span>· 全选仅当前页</span></div><div class="pkw-selection-tools"><div class="pkw-pagination"><nav aria-label="顶部每页条数"><span>每页</span>${sizeLinks}<span>条</span></nav></div><form id="pkw-selected-form" method="post" action="${formAction}" data-pkw-refresh>${viewFields}<input type="hidden" name="action" value="parent_keyword_refresh"><input type="hidden" name="confirmed" value=""><button data-pkw-update-selected type="submit" class="pkw-secondary" disabled>更新选中</button><button data-pkw-delete-selected type="submit" class="pkw-danger" disabled>删除选中</button></form><form method="post" action="${formAction}" data-pkw-delete-all data-parent="${e(parent.asin)}" data-total="${rows.length}">${viewFields}<input type="hidden" name="action" value="parent_keyword_delete_all"><input type="hidden" name="confirmed" value=""><input type="hidden" name="expected_count" value="${rows.length}"><input type="hidden" name="expected_set" value="${activeSet}"><button type="submit" class="pkw-danger" ${rows.length?"":"disabled"}>删除全部 (${rows.length})</button></form></div></div>
  <div class="pkw-table-wrap"><table class="pkw-table"><thead><tr><th class="pkw-check"><input type="checkbox" data-pkw-select-all aria-label="全选本页关键词" title="全选本页关键词"${visible.length?"":" disabled"}></th><th class="pkw-index">#</th>${columns.map(([k,l])=>`<th${k==="keyword"?' class="pkw-word"':""}>${sortable.has(k)?sortHeader(k,l):e(l)}</th>`).join("")}<th>数据状态</th><th>操作</th></tr></thead><tbody>${rowHtml||`<tr><td colspan="${columns.length+4}" class="pkw-empty">${search?"没有匹配的关键词":"还没有关键词，请先在上方录入。"}</td></tr>`}</tbody></table></div>
  <div class="pkw-foot"><small>“—”表示无可用数据。估算 ACOS = CPA ÷ 市场均价，非自身广告实绩；词根搜索量不加入市场趋势汇总。</small><div class="pkw-pagination"><span>共 ${filtered.length} 条 · ${visible.length?(page-1)*pageSize+1:0}–${Math.min(page*pageSize,filtered.length)} 条</span><nav aria-label="底部每页条数"><span>每页</span>${sizeLinks}<span>条</span></nav><nav aria-label="关键词库分页">${page>1?`<a href="${e(href({...filters,pkpage:page-1}))}">上一页</a>`:'<span class="pkw-page-disabled">上一页</span>'}<span>${page} / ${totalPages}</span>${page<totalPages?`<a href="${e(href({...filters,pkpage:page+1}))}">下一页</a>`:'<span class="pkw-page-disabled">下一页</span>'}</nav></div></div></section></div>`;
}
export const PARENT_KEYWORD_CSS=`
.pkw-workspace{display:grid;gap:14px;min-width:0}.pkw-card{background:white;border:1px solid #e1e7ef;border-radius:12px;padding:17px 20px;box-shadow:0 2px 8px #24365308;min-width:0}.pkw-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}.pkw-head h2,.pkw-card h3{margin:0 0 6px;color:#17283f;font-size:19px;font-weight:650}.pkw-sub{font-size:12px;color:#65758a;margin:0}.pkw-sub span{color:#1b56b1;background:#edf4ff;border-radius:5px;padding:3px 7px;margin:0 5px}.pkw-add label{display:block;font-weight:600;color:#344357;margin-bottom:6px}.pkw-input-row{display:flex;gap:10px;align-items:stretch}.pkw-input-row textarea{resize:vertical;flex:1;min-width:0;border:1px solid #cbd6e5;border-radius:8px;padding:11px 12px;font:inherit;background:#fbfcfe;line-height:1.65}.pkw-add small,.pkw-foot small{display:block;color:#718096;font-size:12px;margin-top:8px}.pkw-primary,.pkw-secondary{border:0;border-radius:7px;padding:9px 15px;white-space:nowrap;font:inherit;font-weight:600;cursor:pointer}.pkw-primary{background:#285acb;color:white}.pkw-primary:hover{background:#214eae}.pkw-primary:disabled,.pkw-secondary:disabled{background:#aab9cd;cursor:not-allowed}.pkw-secondary{background:#f0f4fa;color:#344966}.pkw-link{color:#245db7;border:0;background:transparent;font:inherit;cursor:pointer;padding:0;text-decoration:none}.pkw-tools,.pkw-tools form{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0}.pkw-tools input{border:1px solid #d6e0ec;border-radius:7px;padding:8px;max-width:190px}.pkw-count{font-size:14px;font-weight:500;color:#285acb;background:#edf3ff;border-radius:20px;padding:2px 10px;vertical-align:middle}.pkw-table-card{padding-bottom:12px}.pkw-table-wrap{overflow:auto;border:1px solid #e5ebf3;border-radius:9px;max-width:100%}.pkw-table{border-collapse:separate;border-spacing:0;width:100%;min-width:1420px;font-size:13px;color:#26354a;font-variant-numeric:tabular-nums}.pkw-table th,.pkw-table td{padding:12px 10px;text-align:right;vertical-align:middle;white-space:nowrap;border-bottom:1px solid #edf1f6}.pkw-table th{background:#f5f7fa;color:#64748b;font-weight:600;font-size:12px;white-space:normal;min-width:76px}.pkw-table th a{color:inherit;text-decoration:none}.pkw-table th span{color:#8fa0b4}.pkw-table th.pkw-word,.pkw-table td.pkw-word{text-align:left;position:sticky;left:80px;z-index:1;background:#fff;min-width:180px;max-width:250px;white-space:normal;overflow-wrap:anywhere;box-shadow:4px 0 6px #182b4510}.pkw-table th.pkw-word{background:#f5f7fa}.pkw-table .pkw-check,.pkw-table .pkw-index{text-align:center;width:40px;min-width:40px;max-width:40px;padding:8px 4px;box-sizing:border-box;position:sticky;z-index:2;background:#fff}.pkw-table .pkw-check{left:0}.pkw-table .pkw-index{left:40px}.pkw-table th.pkw-check,.pkw-table th.pkw-index{background:#f5f7fa}.pkw-table .pkw-check input{width:16px;height:16px;margin:0;padding:0;accent-color:#285acb;cursor:pointer;vertical-align:middle}.pkw-table tr:hover td{background:#f7faff}.pkw-table td small{display:block;font-size:11px;color:#8090a4;margin-top:4px}.pkw-table td:last-child{white-space:nowrap}.pkw-state{display:inline-block;border-radius:12px;background:#eef2f7;color:#67778b;padding:4px 8px;font-size:11px}.pkw-state.ok{color:#14674a;background:#e6f6ed}.pkw-state.err,.pkw-alert.err{color:#a12e34;background:#fff1f0}.pkw-row-actions{display:flex;gap:9px;justify-content:flex-end}.pkw-row-actions form{margin:0}.pkw-remove{color:#b42335}.pkw-danger{border:1px solid #ecc5cb;background:#fff5f6;color:#b42335;border-radius:7px;padding:8px 12px;white-space:nowrap;font:inherit;font-weight:600;cursor:pointer}.pkw-danger:hover:not(:disabled){background:#ffe4e7}.pkw-danger:disabled{opacity:.45;cursor:not-allowed}#pkw-selected-form{display:flex;gap:8px;flex-wrap:wrap}.pkw-table .pkw-empty{text-align:center!important;padding:48px 20px;color:#8190a4}.pkw-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.pkw-foot nav{display:flex;align-items:center;gap:12px;font-size:12px}.pkw-alert{background:#eaf4ff;color:#2455a0;border-radius:7px;padding:9px 12px;margin:10px 0 0}.pkw-doc-list{display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0}.pkw-doc-list li{padding:5px 9px;border:1px solid #dfe8f5;border-radius:5px;overflow-wrap:anywhere;max-width:100%}.pkw-selection{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0 10px;border-top:1px solid #edf1f6}.pkw-selection form{margin:0}.pkw-selection-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.pkw-selection-tools .pkw-pagination{margin:0}.pkw-selection{flex-wrap:wrap}.pkw-selection-status{font-size:13px;color:#52637a}.pkw-selection-status strong{color:#2456ba}.pkw-selection-status span{font-size:12px;color:#75859a}.pkw-pagination{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:#62738a;margin-top:6px}.pkw-pagination nav{gap:5px}.pkw-pagination nav a{display:inline-block;border:1px solid #dde6f1;border-radius:5px;padding:5px 9px;text-decoration:none;color:#285acb;white-space:nowrap}.pkw-pagination nav a.pkw-size-active{border-color:#285acb;background:#eaf1ff;font-weight:600}.pkw-page-disabled{color:#a7b2c0;padding:5px 9px;white-space:nowrap}@media(max-width:660px){.pkw-card{padding:13px}.pkw-input-row{display:grid}.pkw-input-row button{justify-self:start}.pkw-tools{align-items:stretch}}

.pkw-trends{min-width:0}.pkw-trend-windows{display:flex;gap:4px;align-items:center;flex-wrap:wrap}.pkw-trend-windows a{font-size:12px;padding:7px 9px;color:#516580;border:1px solid #dbe3f0;border-radius:6px;text-decoration:none;white-space:nowrap}.pkw-trend-windows a.pkw-size-active{background:#edf4ff;color:#285acb;border-color:#b8cdf7;font-weight:650}.pkw-trend-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:8px 0 12px}.pkw-trend-metrics>div{display:flex;flex-direction:column;gap:5px;background:#f7f9fc;border:1px solid #e4e9f1;padding:12px 14px;border-radius:9px}.pkw-trend-metrics span,.pkw-trend-metrics small{font-size:12px;color:#65758a}.pkw-trend-metrics strong{font-size:23px;color:#17283f;font-variant-numeric:tabular-nums}.pkw-trend-metrics .pkw-up{color:#087c58}.pkw-trend-metrics .pkw-down{color:#b42335}.pkw-trend-chart{display:block;width:100%;height:clamp(140px,19vw,230px)}.pkw-chart-empty{min-height:100px;display:grid;place-items:center;background:#f8fafc;border:1px dashed #d9e1ed;color:#65758a;border-radius:9px;font-size:13px;text-align:center}.pkw-trend-note{margin-top:8px;line-height:1.6}.pkw-detail-trend{border-top:1px solid #e1e7ef;margin-top:15px;padding-top:15px}.pkw-spark{display:block;width:102px;height:30px;margin:auto}.pkw-trend-link{text-decoration:none;color:#285acb;display:block;min-width:105px}.pkw-trend-empty{display:inline-block;font-size:12px;color:#7d8b9e;white-space:nowrap}.pkw-detail-trend>.pkw-trend-empty{display:block;text-align:center;padding:24px}.pkw-table td:has(.pkw-trend-link){min-width:112px}@media(max-width:700px){.pkw-trend-metrics{grid-template-columns:1fr}.pkw-trend-metrics strong{font-size:19px}}
.kw-info{font-size:12px;color:#62758e;margin:5px 0 12px}.pkw-inline-detail{margin-top:5px;font-size:11px}.pkw-inline-detail summary{color:#235bc4;cursor:pointer}.pkw-detail-box{width:210px;max-height:240px;overflow:auto;text-align:left;white-space:normal;overflow-wrap:anywhere;line-height:1.6;background:#f5f8fc;border:1px solid #e3eaf4;border-radius:6px;padding:8px;margin-top:5px}.pkw-detail-box b{color:#314660;font-weight:600;display:block}.pkw-detail-box p{margin:3px 0 9px}.pkw-detail-box hr{border:0;border-top:1px solid #e4e9f1}.pkw-positive{color:#087c58}.pkw-negative{color:#b42335}.pkw-table{min-width:1450px}.pkw-table th{min-width:90px;overflow-wrap:anywhere}.pkw-table td strong{font-weight:650}.pkw-table td:last-child,.pkw-table th:last-child{position:sticky;right:0;background:white;box-shadow:-3px 0 7px #18355209}.pkw-table th:last-child{background:#f5f7fa}.pkw-trend-chart{height:auto;max-height:265px}.pkw-table .pkw-word{min-width:185px}

`;
