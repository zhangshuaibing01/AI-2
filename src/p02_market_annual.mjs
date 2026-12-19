import {parentMarketScope,loadCompetitorSnapshots} from "./p04_competitors.mjs";
import {parentKeywordScope,loadParentKeywords} from "./p05_parent_keywords.mjs";
import {computeMarketModel,normalizePeriod} from "./market.mjs";
import {normalizeKeyword,selfArgs} from "./keywords_core.mjs";
import {icConnectionCreds,icMcpOpen,recordRun} from "./integration_core.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";

const US="ATVPDKIKX0DER", HISTORY="market_get_keyword_history", SALES="ops_get_asin_sales_list";
const arr=v=>Array.isArray(v)?v:[];
const all=async(db,sql,...params)=>(await db.prepare(sql).bind(...params).all()).results||[];
const scopeWhere="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
const parse=v=>{try{const x=JSON.parse(v||"{}");return x&&typeof x==="object"&&!Array.isArray(x)?x:{}}catch{return {}}};
const finite=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const unitValue=v=>finite(v)&&Number.isSafeInteger(v)?v:null;
const asinKey=v=>typeof v==="string"?v.trim().toUpperCase():"";
const monthKey=v=>typeof v==="string"&&/^\d{4}-(0[1-9]|1[0-2])(?:-01)?$/.test(v)?v.slice(0,7):"";
const monthAt=(month,offset=0)=>{const [y,m]=month.split("-").map(Number);return new Date(Date.UTC(y,m-1+offset,1)).toISOString().slice(0,7)};
export function recentMonth(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit"}).formatToParts(now);
 const year=parts.find(p=>p.type==="year").value,month=parts.find(p=>p.type==="month").value;
 return monthAt(year+"-"+month,-1);
}
export function annualWindow(year,now=new Date()){
 const last=recentMonth(now),current=monthAt(last,1).slice(0,4),requested=String(year||"");
 const chosen=[current,String(Number(current)-1)].includes(requested)?requested:"rolling";
 const start=chosen==="rolling"?monthAt(last,-11):chosen+"-01";
 return {choice:chosen,months:Array.from({length:12},(_,i)=>monthAt(start,i)),last,current,options:["rolling",current,String(Number(current)-1)]};
}
export const marketWords=rows=>rows.some(r=>r.value==="core")?rows.filter(r=>r.value==="core"):rows;
function axisValues(dates,values){
 if(!Array.isArray(dates)||!Array.isArray(values)||dates.length!==values.length||!dates.length||dates.length>240)return null;
 const keys=dates.map(monthKey);
 if(keys.some(k=>!k)||new Set(keys).size!==keys.length)return null;
 const map={};
 for(let i=0;i<keys.length;i++){
  const v=unitValue(values[i]);if(v!==null)map[keys[i]]=v;
 }
 return Object.keys(map).length?map:null;
}
const dataOf=payload=>payload?.data?.data??payload?.data??payload;
export function normalizeMonthlyKeywords(payload,words){
 const d=dataOf(payload),out=new Map();
 if(!d||d.error||d.country&&d.country!=="US"||d.granularity&&d.granularity!=="month"||!Array.isArray(d.keywords))return out;
 for(const word of words){
  const key=normalizeKeyword(word),rows=d.keywords.filter(r=>normalizeKeyword(r?.keyword)===key);
  if(rows.length!==1)continue;
  const r=rows[0],values=Array.isArray(r.volumes)?r.volumes.map((v,i)=>{const n=typeof v==="string"&&/^\d+$/.test(v)?Number(v):v;return n===0&&Array.isArray(r.ranks)&&[0,"0"].includes(r.ranks[i])?null:n}):null;
  const months=axisValues(r.dates,values);
  if(months)out.set(key,months);
 }
 return out;
}
export function normalizeMonthlySales(payload,asins,knownParents=[]){
 const d=dataOf(payload),out=new Map();
 if(!d||d.error||d.country&&d.country!=="US"||!Array.isArray(d.asins))return out;
 const parents=new Set(knownParents);
 for(const asin of asins){
  const exact=d.asins.filter(r=>asinKey(r?.asin)===asin);
  if(exact.length>1)continue;
  if(parents.has(asin)){
   // An explicitly identified parent may expose the documented parent series
   // on its own row or expanded child rows that name the same parent.
   const linked=d.asins.filter(r=>[r?.parentAsin,r?.parent_asin,r?.pasin].map(asinKey).includes(asin));
   const candidates=[...new Set([...exact,...linked])].map(r=>axisValues(r.boughtHistoryDates??d.boughtHistoryDates,r.pasinBoughtHistory)).filter(Boolean);
   const canonical=candidates.map(m=>JSON.stringify(Object.entries(m).sort(([a],[b])=>a.localeCompare(b))));
   if(candidates.length&&new Set(canonical).size===1)out.set(asin,candidates[0]);
   continue;
  }
  if(exact.length!==1)continue;
  const row=exact[0];
  // Strictly use the requested ASIN's own historical integers, never the
  // current Amazon boughtInPastMonth tier or a sibling/parent series.
  const months=axisValues(row.boughtHistoryDates??d.boughtHistoryDates,row.boughtHistory);
  if(months)out.set(asin,months);
 }
 return out;
}
function series(records,window,{cohort=true}={}){
 const closed=window.months.filter(m=>m<=window.last);
 const complete=closed.length?records.filter(r=>closed.every(m=>finite(r.values[m]))):[];
 // A fixed same-ASIN/keyword cohort provides true comparisons. When no
 // complete cohort exists, show separately covered months, never a fake annual sum.
 const sample=complete.length&&cohort?complete:records;
 const points=window.months.map(month=>{
  const valid=month<=window.last?sample.filter(r=>finite(r.values[month])):[];
  return {month,value:valid.length?valid.reduce((sum,r)=>sum+r.values[month],0):null,count:valid.length,future:month>window.last};
 });
 const total=complete.length&&closed.length===12&&points.every(p=>p.value!==null)?points.reduce((sum,p)=>sum+p.value,0):null;
 return {points,total,complete:complete.length,totalCount:records.length,sampleCount:sample.length,consistent:complete.length>0,closed:closed.length};
}
function quantile(xs,q){if(!xs.length)return null;const a=[...xs].sort((a,b)=>a-b),i=(a.length-1)*q,l=Math.floor(i);return a[l]+(a[Math.ceil(i)]-a[l])*(i-l)}
export function judgeCompetition(records,profiles,month){
 const recent=records.filter(r=>finite(r.values[month]));
 const positive=recent.filter(r=>r.values[month]>0),sum=positive.reduce((n,r)=>n+r.values[month],0);
 const top3=sum?positive.map(r=>r.values[month]).sort((a,b)=>b-a).slice(0,3).reduce((n,v)=>n+v,0)/sum:null;
 const covered=records.length?recent.length/records.length:0;
 const ps=recent.map(r=>profiles.get(r.id)||{}),reviews=ps.map(p=>p.reviews).filter(finite),prices=ps.map(p=>p.price).filter(v=>finite(v)&&v>0),brands=new Set(ps.map(p=>typeof p.brand==="string"?p.brand.trim().toLowerCase():"").filter(Boolean));
 const reviewMedian=reviews.length>=Math.max(5,Math.ceil(recent.length*.8))?quantile(reviews,.5):null;
 const p25=prices.length>=Math.max(5,Math.ceil(recent.length*.8))?quantile(prices,.25):null,p75=p25!==null?quantile(prices,.75):null;
 const compressed=p25!==null&&p25>0?p75/p25:null;
 const pressure=[top3===null?null:top3>=.6?2:top3>=.4?1:0,reviewMedian===null?null:reviewMedian>=500?2:reviewMedian>=100?1:0,compressed===null?null:compressed<=1.3?2:compressed<=1.7?1:0,positive.length>=20?2:positive.length>=10?1:0];
 const signals=pressure.filter(v=>v!==null),coverageOk=recent.length>=5&&covered>=.8&&positive.length>=5&&sum>0&&signals.length>=3;
 const score=signals.length?signals.reduce((s,v)=>s+v,0)/signals.length:null;
 const label=!coverageOk?"待判定":score>=1.4?"竞争压力高":score>=.7?"竞争压力中等":"竞争压力相对低";
 const structure=top3===null||positive.length<5?"集中度待核实":top3>=.6?"头部集中":top3>=.4?"多强竞争":"份额分散";
 return {label,structure,top3,reviewMedian,compressed,brands:brands.size,valid:recent.length,total:records.length,positive:positive.length,month,adequate:coverageOk};
}
async function loadScopedHistory(db,owner,ids,kind){
 if(!ids.length)return new Map();
 const table=kind==="keywords"?"kw_parent_month_history":"market_competitor_sales_history",key=kind==="keywords"?"keyword_id":"competitor_id";
 const rows=await all(db,"SELECT * FROM "+table+" WHERE owner_id=? AND "+key+" IN (SELECT value FROM json_each(?))",owner,JSON.stringify(ids));
 return new Map(rows.map(r=>[r[key],{...r,values:parse(r.history_json)}]));
}
export async function loadAnnualMarket({db,owner,scope,product,keywords,competitors,observations,window}){
 const selected=marketWords(keywords),parent=parentMarketScope(scope,product);
 const model=computeMarketModel({competitors,observations:[],period:normalizePeriod(new URLSearchParams({month:window.last}))});
 const excluded=new Set(model.overlaps.flatMap(x=>[x.parent_id,x.child_id]));
 const comps=model.active.filter(c=>!excluded.has(c.id));
 const [kh,sh,snapshots]=await Promise.all([
  loadScopedHistory(db,owner,selected.map(r=>r.id),"keywords").catch(()=>new Map()),
  loadScopedHistory(db,owner,comps.map(r=>r.id),"sales").catch(()=>new Map()),
  loadCompetitorSnapshots(db,owner,parent).catch(()=>[])
 ]);
 const keys=selected.map(r=>({id:r.id,values:kh.get(r.id)?.values||{}}));
 const records=comps.map(r=>({id:r.id,values:sh.get(r.id)?.values||{}}));
 // Fallback to existing exact calendar-month observations only if NO SIF
 // history has been obtained. Use one nature/source/unit for all periods.
 let source="SIF 月度销量历史";
 if(!records.some(r=>Object.keys(r.values).length)){
  const models=window.months.filter(m=>m<=window.last).map(m=>[m,computeMarketModel({competitors,observations,period:normalizePeriod(new URLSearchParams({month:m}))}).demand]);
  const groups=models.flatMap(([,m])=>m.groups.map(g=>g.nature+"|"+g.source+"|"+g.unit));
  if(groups.length&&new Set(groups).size===1){
   source="已记录同口径竞品销量";
   for(const [month,m] of models)if(m.status==="ok")for(const v of m.groups[0].members){const r=records.find(r=>r.id===v.competitor_id);if(r&&finite(v.value))r.values[month]=v.value}
  }
 }
 const profiles=new Map(snapshots.map(r=>[r.competitor_id,parse(r.profile_json)]));
 return {window,trend:series(keys,window),capacity:series(records,window),competition:judgeCompetition(records,profiles,window.last),source,core:keywords.some(r=>r.value==="core"),overlaps:excluded.size,active:model.active.length,keywordCount:selected.length,salesCount:comps.length};
}
async function authorized(db,owner,scope,tool){
 return all(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
 AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
 AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
 AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`,owner,scope.customerId,scope.customerId,tool);
}
export async function refreshAnnualMarket({db,owner,scope,product,master,kind,open=icMcpOpen,now=new Date()}){
 if(!["keywords","sales"].includes(kind)||scope.marketplaceId!==US)return "当前范围或更新类型无效。";
 const parent=parentMarketScope(scope,product),ks=parentKeywordScope(scope,product);
 const isWords=kind==="keywords",tool=isWords?HISTORY:SALES;
 let rows;
 if(isWords)rows=marketWords(ks?await loadParentKeywords(db,owner,ks):[]);
 else{
  const comps=await all(db,"SELECT * FROM market_competitors WHERE "+scopeWhere+" AND monitor_status='active'",...selfArgs(owner,parent));
  const m=computeMarketModel({competitors:comps,observations:[],period:normalizePeriod(new URLSearchParams({month:recentMonth(now)}))});
  const excluded=new Set(m.overlaps.flatMap(x=>[x.parent_id,x.child_id]));
  rows=m.active.filter(c=>!excluded.has(c.id));
 }
 if(!rows.length)return isWords?"请先录入关键词。":"没有不重叠的有效竞品；请检查竞品库及父子关系。";
 const history=await loadScopedHistory(db,owner,rows.map(r=>r.id),kind);
 const day=Math.floor(now.getTime()/86400000)*86400;
 const eligible=rows.filter(r=>{const h=history.get(r.id);return !h||h.attempted_at<day||h.status==="error"&&h.attempted_at<now.getTime()/1000-600;}).sort((a,b)=>(history.get(a.id)?.attempted_at||0)-(history.get(b.id)?.attempted_at||0));
 if(!eligible.length)return "今日已尝试更新全部样本，已保留结果；失败项10分钟后可重试。";
 const connections=await authorized(db,owner,scope,tool);
 if(connections.length!==1)return "SIF 工具未唯一授权，请检查软件对接中心。";
 const conn=connections[0],limit=isWords?50:40,batchSize=10;
 let client,remaining;
 try{
  const t=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));client=await open(t.address,t.key,16000,t.header_name,"2025-06-18",true);
  const q=dataOf(await client.call("query_quota",{}));remaining=Number(q?.remainingTotal);
  if(q?.remainingTotal==null||!Number.isFinite(remaining)||remaining<=0)return "SIF 可用额度不足或未能核实，本次未查询历史数据。";
 }catch{return "SIF 连接或额度查询失败，未查询历史数据。"}
 const chosen=eligible.slice(0,Math.min(limit,isWords?Math.floor(remaining)*10:Math.floor(remaining)));
 const last=recentMonth(now),start=String(Number(monthAt(last,1).slice(0,4))-1)+"-01-01";
 const end=normalizePeriod(new URLSearchParams({month:last})).end;
 const table=isWords?"kw_parent_month_history":"market_competitor_sales_history",key=isWords?"keyword_id":"competitor_id";
 let updated=0;
 for(let i=0;i<chosen.length;i+=batchSize){
  const batch=chosen.slice(i,i+batchSize),subjects=batch.map(r=>isWords?r.keyword:r.asin),started=Date.now();let normalized=new Map();
  try{
   const response=await client.call(tool,isWords?{keywords:subjects,country:"US",granularity:"month",start_date:start,end_date:end,returnFields:["country","granularity","keywords"]}:{asins:subjects,country:"US",dimension:"asin",pageNum:1,pageSize:100,timePieceType:"month",timePieceValue:last+"-01"});
   normalized=isWords?normalizeMonthlyKeywords(response,subjects):normalizeMonthlySales(response,subjects,batch.filter(r=>r.parent_asin===r.asin).map(r=>r.asin));
  }catch{}
  let valid=0;
  const writes=batch.map(r=>{
   const incoming=normalized.get(isWords?normalizeKeyword(r.keyword):r.asin);
   const safe=Object.fromEntries(Object.entries(incoming||{}).filter(([m])=>m>=start.slice(0,7)&&m<=last));
   if(Object.keys(safe).length){
    valid++;const old=history.get(r.id)?.values||{},merged={...Object.fromEntries(Object.entries(old).filter(([m])=>m>=start.slice(0,7)&&m<=last)),...safe};
    const status=Object.keys(safe).length>=12?"success":"partial";
    return db.prepare(`INSERT INTO ${table}(${key},owner_id,history_json,fetched_at,attempted_at,status) VALUES(?,?,?,unixepoch(),unixepoch(),?) ON CONFLICT(${key}) DO UPDATE SET history_json=excluded.history_json,fetched_at=excluded.fetched_at,attempted_at=excluded.attempted_at,status=excluded.status WHERE owner_id=excluded.owner_id`).bind(r.id,owner,JSON.stringify(merged),status);
   }
   return db.prepare(`INSERT INTO ${table}(${key},owner_id,attempted_at,status) VALUES(?,?,unixepoch(),'error') ON CONFLICT(${key}) DO UPDATE SET attempted_at=excluded.attempted_at,status='error' WHERE owner_id=excluded.owner_id`).bind(r.id,owner);
  });
  await db.batch(writes);updated+=valid;
  await recordRun(db,owner,{connectionId:conn.id,toolId:tool,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p02.annual_"+kind,status:valid===batch.length?"success":valid?"partial":"error",durationMs:Date.now()-started,requestSummary:{count:batch.length,range:start+" 至 "+end},responseSummary:{updated:valid},validObjects:valid,expectedObjects:batch.length,fieldsComplete:valid===batch.length?1:0}).catch(()=>{});
 }
 return "月度数据更新："+updated+"/"+chosen.length+" 个样本取得有效数据；"+(chosen.length-updated)+" 个未取得，缺失不补零。"+(eligible.length>chosen.length?"还有 "+(eligible.length-chosen.length)+" 个样本待更新，请再次点击。":"");
}
