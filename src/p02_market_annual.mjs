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
 return {points,total,complete:complete.length,totalCount:records.length,sampleCount:sample.length,consistent:complete.length>0,closed:closed.length,fetchedTimes:sample.filter(r=>closed.some(m=>finite(r.values[m]))).map(r=>r.fetchedAt).filter(Boolean)};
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
 const keys=selected.map(r=>({id:r.id,values:kh.get(r.id)?.values||{},fetchedAt:kh.get(r.id)?.fetched_at||0}));
 const records=comps.map(r=>({id:r.id,values:sh.get(r.id)?.values||{},fetchedAt:sh.get(r.id)?.fetched_at||0}));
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
 return {window,trend:series(keys,window),capacity:series(records,window),competition:{...judgeCompetition(records,profiles,window.last),salesFetchedTimes:records.filter(r=>finite(r.values[window.last])).map(r=>r.fetchedAt).filter(Boolean),profileFetchedTimes:snapshots.filter(s=>records.some(r=>r.id===s.competitor_id&&finite(r.values[window.last]))).map(s=>s.fetched_at).filter(Boolean)},source,core:keywords.some(r=>r.value==="core"),overlaps:excluded.size,active:model.active.length,keywordCount:selected.length,salesCount:comps.length};
}
// Compare the selected ASIN with direct, individually scoped competitors.
 // Own and competitor estimates both come from SIF boughtHistory; actual sales
 // remain separate. Never substitute parent totals or manufacture missing units.
export function salesBenchmark({month,own={},records=[],total=records.length}){
 const valid=records.filter(r=>unitValue(r.values?.[month])!==null);
 const result={month,valid:valid.length,total,own:unitValue(own[month]),label:"市场表现待判定",rank:null,median:null,growth:null,peerGrowth:null,relative:null};
 if(!total){result.note="暂无符合口径的直接竞品";return result}
 if(result.own===null){result.note="当前 ASIN 的 SIF 月度销量预估待获取";return result}
 if(valid.length<5||valid.length/total<.8){result.note="同口径直接竞品覆盖不足（至少5个且覆盖80%）";return result}
 const values=valid.map(r=>r.values[month]),ownValue=result.own;
 if(!ownValue&&values.every(v=>v===0)){result.note="同口径样本均无销量，无法判断相对表现";return result}
 result.median=quantile(values,.5);
 result.rank=1+values.filter(v=>v>ownValue).length;
 result.ties=values.filter(v=>v===ownValue).length;
 // Midrank percentile avoids labeling a tied cohort as market-leading.
 const percentile=(values.filter(v=>v<ownValue).length+result.ties*.5)/values.length;
 result.percentile=percentile;
 result.label=percentile>=.75?"样本领先":percentile<.25?"样本落后":"样本中游";
 const prev=monthAt(month,-1),fixed=valid.filter(r=>unitValue(r.values?.[prev])!==null);
 const priorOwn=unitValue(own[prev]),base=fixed.reduce((a,r)=>a+r.values[prev],0);
 if(priorOwn!==null&&priorOwn>0&&fixed.length>=5&&fixed.length/total>=.8&&base>0){
  const current=fixed.reduce((a,r)=>a+r.values[month],0);
  result.fixedCount=fixed.length;result.growth=(ownValue/priorOwn-1)*100;result.peerGrowth=(current/base-1)*100;
  result.relative=result.growth-result.peerGrowth;
 }
 result.note="同一SIF自然月估算；仅代表直接竞品监控样本";
 return result;
}
// One SIF calendar-month source for self and individual direct competitors.
// Historical comparisons use exactly the current valid cohort; no missing-as-zero.
export function marketSharePerformance({month,own={},records=[],total=records.length}){
 const latest=salesBenchmark({month,own,records,total});
 const cohort=records.filter(r=>unitValue(r.values?.[month])!==null);
 const result={month,valid:cohort.length,total,share:null,previous:null,change:null,own:latest.own,sampleUnits:null,leaderShare:null,rank:latest.rank,ties:latest.ties||0,label:latest.rank===null?"占有水平待判定":latest.label==="样本领先"?"样本头部":latest.label==="样本落后"?"样本尾部":"样本中游",note:latest.note,points:[]};
 if(latest.rank===null)return result;
 const months=Array.from({length:12},(_,i)=>monthAt(month,i-11));
 result.points=months.map(m=>{
  const value=unitValue(own[m]);
  const values=cohort.map(r=>unitValue(r.values?.[m]));
  if(value===null||values.some(v=>v===null))return {month:m,share:null};
  const all=value+values.reduce((a,v)=>a+v,0);
  return {month:m,share:all>0?value/all*100:null,total:all,own:value,leader:all>0?Math.max(value,...values)/all*100:null};
 });
 const current=result.points.at(-1),previous=result.points.at(-2);
 result.share=current.share;result.sampleUnits=current.total;result.leaderShare=current.leader;
 result.previous=previous.share;
 if(current.share!==null&&previous.share!==null)result.change=current.share-previous.share;
 result.note="同月同源 SIF 预估，仅代表当前有效直接竞品监控样本，非全市场";
 return result;
}
function ownSalesMember(member,scope){
 return member?.id&&Number.isInteger(member.generation)&&member.asin===scope.asin&&member.store_id===scope.storeId&&member.customer_id===scope.customerId&&member.connection_name===scope.connectionName;
}
// Shared cohort definition for both the refresh and the share computation.
export async function directSalesCohort({db,owner,scope,product,member,competitors,month}){
 if(!ownSalesMember(member,scope))return [];
 const siblings=await all(db,"SELECT asin FROM ic_discovered_products WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_key=? AND parent_asin=? AND parent_asin<>''",owner,member.connection_id,scope.customerId,scope.storeId,product.parentAsin||"");
 const ownAsins=new Set([product.asin,product.parentAsin,...siblings.map(r=>r.asin)].filter(Boolean));
 const candidates=arr(competitors).filter(c=>c.monitor_status==="active"&&c.category==="direct"&&!ownAsins.has(c.asin)&&!ownAsins.has(c.parent_asin)&&c.parent_asin!==c.asin);
 const model=computeMarketModel({competitors:candidates,observations:[],period:normalizePeriod(new URLSearchParams({month}))});
 const excluded=new Set(model.overlaps.flatMap(x=>[x.parent_id,x.child_id]));
 const duplicateAsins=new Set(model.duplicates.map(x=>x.asin));
 return model.active.filter(c=>!excluded.has(c.id)&&!duplicateAsins.has(c.asin));
}
export async function loadSalesBenchmark({db,owner,scope,product,member,competitors,now=new Date()}){
 const month=recentMonth(now);
 if(!ownSalesMember(member,scope))return {...salesBenchmark({month}),share:marketSharePerformance({month})};
 const records=await directSalesCohort({db,owner,scope,product,member,competitors,month});
 const [history,ownRows]=await Promise.all([loadScopedHistory(db,owner,records.map(r=>r.id),"sales"),all(db,"SELECT * FROM p02_self_sales_history WHERE owner_id=? AND admission_id=? AND generation=?",owner,member.id,member.generation)]);
 const own=ownRows[0];
 const inputs={month,own:parse(own?.history_json),records:records.map(r=>({id:r.id,values:history.get(r.id)?.values||{}})),total:records.length};
 const result=salesBenchmark(inputs);
 return {...result,share:marketSharePerformance(inputs),ownStatus:own?.status||"pending",ownFetchedAt:own?.fetched_at||0,peerFetchedTimes:records.filter(r=>unitValue(history.get(r.id)?.values?.[month])!==null).map(r=>history.get(r.id)?.fetched_at).filter(Boolean)};
}
export async function refreshSelfSalesBenchmark({db,owner,scope,member,master,open=icMcpOpen,now=new Date(),force=false}){
 if(scope.marketplaceId!==US||!ownSalesMember(member,scope)||!validSelfAsin(scope.asin))return "当前子ASIN身份或数据授权待核实。";
 const check=async()=>{const rows=await all(db,"SELECT a.id FROM ic_product_admissions a JOIN ic_connections c ON c.id=a.connection_id AND c.owner_id=a.owner_id JOIN ic_stores s ON s.owner_id=a.owner_id AND s.connection_id=a.connection_id AND s.customer_id=a.customer_id AND s.store_key=a.store_id WHERE a.owner_id=? AND a.id=? AND a.generation=? AND a.asin=? AND a.customer_id=? AND a.store_id=? AND a.connection_name=? AND a.connection_id=? AND a.ops_enabled=1 AND a.external_accessible=1 AND a.identity_verified=1 AND a.status NOT IN ('disabled','blocked','auth_invalid') AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status<>'error' AND s.auth_status='valid' AND s.mapping_status<>'conflict'",owner,member.id,member.generation,scope.asin,scope.customerId,scope.storeId,scope.connectionName,member.connection_id);return rows.length===1};
 if(!await check())return "当前 ASIN 授权已变化，请重新选择。";
 const old=(await all(db,"SELECT * FROM p02_self_sales_history WHERE owner_id=? AND admission_id=? AND generation=?",owner,member.id,member.generation))[0];
 const month=recentMonth(now),day=Math.floor(now.getTime()/86400000)*86400;
 if(old&&old.attempted_at>=(force?now.getTime()/1000-60:day)&&!(["error","pending"].includes(old.status)&&old.attempted_at<now.getTime()/1000-600))return force?"刚刚已查询市场对比，请1分钟后重试。":"当前ASIN今日已尝试更新市场对比；失败项10分钟后可重试。";
 const conns=await authorized(db,owner,scope,SALES);
 if(conns.length!==1)return "SIF 销量工具未唯一授权，请检查软件对接中心。";
 let client;
 try{
  const t=sifTransportConfig(await icConnectionCreds(db,owner,master,conns[0]));client=await open(t.address,t.key,16000,t.header_name,"2025-06-18",true);
  const q=dataOf(await client.call("query_quota",{}));if(q?.remainingTotal==null||!Number.isFinite(Number(q.remainingTotal))||Number(q.remainingTotal)<1)return "SIF 可用额度不足或未核实，未查询。";
 }catch{return "SIF 连接或额度查询失败。"}
 // Reserve the attempt atomically before making the paid tool call.
 const stamp=Math.floor(now.getTime()/1000);
 const reservation=await db.prepare("INSERT INTO p02_self_sales_history(admission_id,owner_id,generation,attempted_at,status) VALUES(?,?,?,?,'pending') ON CONFLICT(admission_id,owner_id,generation) DO UPDATE SET attempted_at=excluded.attempted_at,status='pending' WHERE p02_self_sales_history.attempted_at<? OR (p02_self_sales_history.status IN ('error','pending') AND p02_self_sales_history.attempted_at<?)").bind(member.id,owner,member.generation,stamp,force?stamp-60:day,stamp-600).run();
 if(!reservation.meta.changes)return "当前ASIN已有更新请求，不重复扣点。";
 const started=Date.now();let safe={};
 try{const r=await client.call(SALES,{asins:[scope.asin],country:"US",dimension:"asin",pageNum:1,pageSize:100,timePieceType:"month",timePieceValue:month+"-01"});safe=Object.fromEntries(Object.entries(normalizeMonthlySales(r,[scope.asin]).get(scope.asin)||{}).filter(([m])=>m<=month));}catch{}
 if(!await check())return "取数期间授权已变化，结果未发布。";
 const usable=Object.keys(safe).length>0;
 if(usable)await db.prepare("UPDATE p02_self_sales_history SET history_json=?,fetched_at=?,status=? WHERE admission_id=? AND owner_id=? AND generation=? AND attempted_at=?").bind(JSON.stringify({...parse(old?.history_json),...safe}),stamp,safe[month]!==undefined?"success":"partial",member.id,owner,member.generation,stamp).run();
 else await db.prepare("UPDATE p02_self_sales_history SET status='error' WHERE admission_id=? AND owner_id=? AND generation=? AND attempted_at=?").bind(member.id,owner,member.generation,stamp).run();
 await recordRun(db,owner,{connectionId:conns[0].id,toolId:SALES,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p02.self_sales_benchmark",status:usable?"success":"error",durationMs:Date.now()-started,requestSummary:{asin:scope.asin,month},responseSummary:{latestMonth:safe[month]!==undefined},validObjects:usable?1:0,expectedObjects:1}).catch(()=>{});
 return usable?(safe[month]!==undefined?"当前ASIN的 SIF 月度预估已更新。":"已取得历史预估；最近完整月尚无数据。"):"本次未获得有效的自身月度预估，保留历史结果。";
}
const validSelfAsin=v=>/^[A-Z0-9]{10}$/.test(v||"");
async function authorized(db,owner,scope,tool){
 return all(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
 AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
 AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
 AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`,owner,scope.customerId,scope.customerId,tool);
}
export async function refreshAnnualMarket({db,owner,scope,product,master,kind,shareMember,open=icMcpOpen,now=new Date(),force=false}){
 if(!["keywords","sales"].includes(kind)||scope.marketplaceId!==US)return "当前范围或更新类型无效。";
 const parent=parentMarketScope(scope,product),ks=parentKeywordScope(scope,product);
 const isWords=kind==="keywords",tool=isWords?HISTORY:SALES;
 let rows;
 if(isWords)rows=marketWords(ks?await loadParentKeywords(db,owner,ks):[]);
 else{
  const comps=await all(db,"SELECT * FROM market_competitors WHERE "+scopeWhere+" AND monitor_status='active'",...selfArgs(owner,parent));
  if(shareMember)rows=await directSalesCohort({db,owner,scope,product,member:shareMember,competitors:comps,month:recentMonth(now)});
  else{
   const m=computeMarketModel({competitors:comps,observations:[],period:normalizePeriod(new URLSearchParams({month:recentMonth(now)}))});
   const excluded=new Set(m.overlaps.flatMap(x=>[x.parent_id,x.child_id]));
   rows=m.active.filter(c=>!excluded.has(c.id));
  }
 }
 if(!rows.length)return isWords?"请先录入关键词。":"没有不重叠的有效竞品；请检查竞品库及父子关系。";
 const history=await loadScopedHistory(db,owner,rows.map(r=>r.id),kind);
 const day=Math.floor(now.getTime()/86400000)*86400;
 const eligible=rows.filter(r=>{const h=history.get(r.id);return !h||h.attempted_at<(force?now.getTime()/1000-60:day)||h.status==="error"&&h.attempted_at<now.getTime()/1000-600;}).sort((a,b)=>(history.get(a.id)?.attempted_at||0)-(history.get(b.id)?.attempted_at||0));
 if(!eligible.length)return force?"样本刚刚更新，请1分钟后重试。":"今日已尝试更新全部样本，已保留结果；失败项10分钟后可重试。";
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
