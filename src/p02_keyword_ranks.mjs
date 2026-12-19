import {SCOPE_SQL,selfArgs,isDateStr} from "./keywords_core.mjs";
import {parentKeywordScope} from "./p05_parent_keywords.mjs";
import {loadP02EvidenceBasis} from "./p02_diagnosis.mjs";
import {icConnectionCreds,icMcpOpen,recordRun} from "./integration_core.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";

const US="ATVPDKIKX0DER",TOOL="market_get_asin_keyword_signals",PAGE_SIZE=100,MAX_PAGES=3,POINTS=3;
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const dataOf=payload=>payload?.data?.data??payload?.data??payload;
const parse=v=>{try{const x=JSON.parse(v||"{}");return x&&typeof x==="object"&&!Array.isArray(x)?x:{}}catch{return {}}};
const phraseKey=v=>typeof v==="string"?v.trim().replace(/\s+/g," ").toLowerCase():"";
const validAsin=v=>/^[A-Z0-9]{10}$/.test(v||"");
const memberMatches=(member,scope)=>member?.id&&Number.isInteger(member.generation)&&member.asin===scope.asin&&member.store_id===scope.storeId&&member.connection_name===scope.connectionName&&member.customer_id===scope.customerId;
function libraryScope(scope,product){
 // A real parent has one shared word list, not shared ranks. Standalone ASINs
 // may use their existing SKU-specific word list.
 return parentKeywordScope(scope,product)||(!product?.parentAsin?scope:null);
}
function scopeKey(ks){return JSON.stringify([ks.asin,ks.sku||""])}
async function wordsFor(db,owner,ks){
 if(!ks)return [];
 return all(db,"SELECT id,keyword FROM kw_keywords WHERE "+SCOPE_SQL+" AND archived=0 ORDER BY CASE value WHEN 'core' THEN 0 WHEN 'key' THEN 1 ELSE 2 END, created_at DESC,id",...selfArgs(owner,ks));
}
// Rank fields are source observations, not ABA search-frequency ranks.
// Only explicit positive positions are counted; preserve bounded unrecognized
// rank-only values so a schema change is diagnosable rather than silently lost.
function positive(v){
 if(typeof v!=="number"&&!(typeof v==="string"&&/^\d+$/.test(v.trim())))return null;
 const n=Number(v);return Number.isSafeInteger(n)&&n>0?n:null;
}
function pagePosition(p,i){return p&&i&&p<=999&&i<=9999?"第"+p+"页第"+i+"位":null}
function rank(v){
 const n=positive(v);if(n!==null)return n;
 if(typeof v==="string"){
  const s=v.normalize("NFKC").trim();
  // Actual SIF MCP returns p1,35/48 (page, slot / slots on this page).
  // SP and organic page sizes differ, and can vary from page to page; never
  // multiply a single page size into an invented absolute ranking.
  const sif=s.match(/^p(\d+)\s*[,，]\s*(\d+)\s*\/\s*(\d+)$/i);
  if(sif){const p=positive(sif[1]),i=positive(sif[2]),size=positive(sif[3]);const pos=pagePosition(p,i);return pos&&size&&size<=9999&&i<=size?pos+"（本页"+size+"位）":null}
  const absolute=s.match(/^(?:#|第\s*)(\d+)\s*(?:名|位)?$/);if(absolute)return positive(absolute[1]);
  const page=s.match(/^(?:P(?:age)?\s*)?(\d+)\s*[-–—/:.,，、]\s*(?:P(?:osition)?\s*|(?:rank|pos)\s*[:=]?\s*|#\s*)?(\d+)$/i);
  const cn=s.match(/^第?\s*(\d+)\s*页\s*[,，、:：;；/\- ]*\s*(?:第|#)?\s*(\d+)\s*(?:位|名|个|条|排名)?$/);
  const en=s.match(/^page\s*(\d+)\s*[,;:\- ]+\s*(?:position|pos|rank|item)\s*[:=]?\s*(\d+)$/i);
  // Only an explicit page marker establishes page/position semantics.
  const m=cn||en||(page&&/^p/i.test(s)?page:null);
  if(m)return pagePosition(positive(m[1]),positive(m[2]));
  // Do not turn a range, threshold, or average into an exact rank.
  return null;
 }
 if(v&&typeof v==="object"&&!Array.isArray(v)){
  const entries=Object.fromEntries(Object.entries(v).map(([k,x])=>[k.replace(/[_-]/g,"").toLowerCase(),x]));
  const unique=keys=>{const values=keys.filter(k=>Object.hasOwn(entries,k)).map(k=>positive(entries[k]));return values.length&&values.every(x=>x!==null&&x===values[0])?values[0]:null};
  const pages=["page","pagenum","pageno","pagenumber","pageindex"],positions=["position","pos","pageposition","positioninpage","rankinpage","index","rank"];
  const p=unique(pages),i=unique(positions);
  if(p)return pagePosition(p,i);
  if(pages.some(k=>Object.hasOwn(entries,k)))return null;
  return unique(["rank","absoluterank","overallrank","position","pos"]);
 }
 return null;
}
function sourceRank(v){
 if(v==null)return "";
 if(typeof v==="string"){
  const s=v.normalize("NFKC").trim().slice(0,100);
  // Keep only rank-like scalar values, not arbitrary text, URL or credentials.
  return /^[-+<>#\d\s.,:;()/=_%a-zA-Z\u3400-\u9fff–—]+$/.test(s)&&/\d/.test(s)&&!/[a-z]{12,}/i.test(s)?s:"";
 }
 if(typeof v==="number"&&Number.isFinite(v))return String(v);
 if(typeof v==="object"){
  const fields={};
  if(!Array.isArray(v))for(const [k,x] of Object.entries(v)){
   if(/^(?:page(?:_?(?:num|no|number|index|position))?|rank(?:_?in_?page)?|position(?:_?in_?page)?|pos|index|absolute_?rank|overall_?rank|value)$/i.test(k)&&(typeof x==="number"||typeof x==="string"&&/^\d{1,10}$/.test(x.trim())))fields[k]=x;
  }
  return Object.keys(fields).length?JSON.stringify(fields).slice(0,100):Array.isArray(v)?"数组（"+v.length+"项）":"结构化值";
 }
 return "";
}
function captureDate(row,prefix){
 const dates=new Set();
 for(const [k,v] of Object.entries(row)){
  if(k!==prefix&&!k.startsWith(prefix+"_"))continue;
  if(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(v)&&isDateStr(v.slice(0,10)))dates.add(v.slice(0,10));
 }
 return dates.size===1?[...dates][0]:"";
}
// Response contains the documented keyword list, not ABA keyword rankings.
export function normalizeSifKeywordRanks(payload,asin){
 const d=dataOf(payload);
 if(!d||d.error||d.success===false||!Array.isArray(d.top_keywords))return null;
 for(const ctx of [d,d.summary,d.query_context]){
  if(!ctx||typeof ctx!=="object")continue;
  if(typeof ctx.asin==="string"&&ctx.asin.toUpperCase()!==asin)return null;
  if(typeof ctx.country==="string"&&ctx.country.toUpperCase()!=="US")return null;
  if(ctx.listingSearch===true||ctx.listing_search===true)return null;
 }
 const rows=new Map(),ambiguous=new Set();
 for(const r of d.top_keywords){
  const key=phraseKey(r?.keyword);
  if(!key||r.asin&&String(r.asin).toUpperCase()!==asin)continue;
  if(!Object.hasOwn(r,"organic_rank")&&!Object.hasOwn(r,"sp_rank"))continue;
  const natural=rank(r.organic_rank),sp=rank(r.sp_rank);
  const row={natural,sp,naturalObserved:natural!==null||r.organic_rank===null,spObserved:sp!==null||r.sp_rank===null,naturalDate:captureDate(r,"organic_rank_time"),spDate:captureDate(r,"sp_rank_time")};
  if(natural===null&&r.organic_rank!=null)row.naturalRaw=sourceRank(r.organic_rank)||"未识别格式";
  if(sp===null&&r.sp_rank!=null)row.spRaw=sourceRank(r.sp_rank)||"未识别格式";
  if(rows.has(key)&&JSON.stringify(rows.get(key))!==JSON.stringify(row)){ambiguous.add(key);rows.delete(key)}
  else if(!ambiguous.has(key))rows.set(key,row);
 }
 return {rows,ambiguous,count:d.top_keywords.length};
}
async function authorized(db,owner,scope){
 return all(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
 AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
 AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
 AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`,owner,scope.customerId,scope.customerId,TOOL);
}
async function snapshot(db,owner,member,ks){
 return (await all(db,"SELECT * FROM p02_keyword_rank_snapshot WHERE owner_id=? AND admission_id=? AND generation=? AND keyword_scope=?",owner,member.id,member.generation,scopeKey(ks)))[0];
}
export async function loadKeywordRanks({db,owner,scope,product,member}){
 const ks=libraryScope(scope,product),words=await wordsFor(db,owner,ks);
 const old=memberMatches(member,scope)&&ks?await snapshot(db,owner,member,ks):null;
 const records=parse(old?.ranks_json);
 // Re-decode the stored rank-only source string on read. This heals existing
 // snapshots from the prior parser without calling SIF or spending points.
 for(const x of Object.values(records)){
  for(const channel of ["natural","sp"]){
   if(x&&x[channel]==null&&!x[channel+"Old"]&&typeof x[channel+"Raw"]==="string"){
    const recovered=rank(x[channel+"Raw"]);
    if(recovered!==null){x[channel]=recovered;x[channel+"Observed"]=true;delete x[channel+"Raw"]}
   }
  }
 }
 const rows=words.map(w=>{
  const x=Object.hasOwn(records,w.id)?records[w.id]:null;
  const same=x?.key===phraseKey(w.keyword);
  return {id:w.id,keyword:w.keyword,natural:same?x.natural:null,sp:same?x.sp:null,naturalDate:same?x.naturalDate:"",spDate:same?x.spDate:"",naturalObserved:same&&x.naturalObserved,spObserved:same&&x.spObserved,naturalRaw:same?x.naturalRaw||"": "",spRaw:same?x.spRaw||"": "",naturalOld:same&&!!x.naturalOld,spOld:same&&!!x.spOld,matched:same,stale:same&&x.at<Number(old?.attempted_at||0)};
 });
 const fresh=rows.filter(r=>r.matched&&!r.stale),allRecognized=fresh.length===rows.length&&fresh.length>0&&fresh.every(r=>r.naturalObserved&&r.spObserved&&!r.naturalOld&&!r.spOld);
 const anyRank=fresh.some(r=>r.natural!=null||r.sp!=null);
 const status=old?.status==="partial"&&allRecognized&&anyRank?"success":old?.status||"unobserved";
 return {rows,sourceScope:ks?.sku?"当前ASIN词库":ks?"父ASIN词库":"词库归属待核实",attemptedAt:old?.attempted_at||0,fetchedAt:old?.fetched_at||0,status,matched:rows.filter(r=>r.matched&&!r.stale).length,natural:rows.filter(r=>r.natural!=null&&!r.stale&&!r.naturalOld).length,sp:rows.filter(r=>r.sp!=null&&!r.stale&&!r.spOld).length};
}
export async function refreshKeywordRanks({db,owner,scope,product,member,master,open=icMcpOpen,now=new Date(),force=false}){
 if(scope.marketplaceId!==US||!validAsin(scope.asin)||!memberMatches(member,scope))return "当前ASIN或授权待核实。";
 const ks=libraryScope(scope,product);
 if(!ks)return "父ASIN词库归属待核实。";
 const verify=async()=>{
  const b=await loadP02EvidenceBasis(db,owner,{...scope,parentAsin:product.parentAsin});
  const m=b?.product?.members?.[0];
  return !b?.parentSelected&&memberMatches(m,scope)&&m.id===member.id&&m.generation===member.generation&&(!product.parentAsin||b.parentAsin===product.parentAsin);
 };
 if(!await verify())return "当前ASIN授权已变化，请重新选择。";
 const words=await wordsFor(db,owner,ks);
 if(!words.length)return "请先在关键词库中录入关键词。";
 const old=await snapshot(db,owner,member,ks),stamp=Math.floor(now.getTime()/1000),cutoff=stamp-(force?60:600);
 if(old?.attempted_at>cutoff)return force?"近1分钟已尝试更新，保留已有结果，请稍后重试。":"近10分钟已尝试更新，保留已有结果，请稍后重试。";
 const conns=await authorized(db,owner,scope);
 if(conns.length!==1)return "SIF 关键词排名工具未唯一授权，请检查软件对接中心。";
 const conn=conns[0];let client,quota=0;
 try{
  const transport=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));
  client=await open(transport.address,transport.key,16000,transport.header_name,"2025-06-18",true);
  const q=dataOf(await client.call("query_quota",{}));
  quota=q?.remainingTotal==null?0:Number(q.remainingTotal);
  if(!Number.isFinite(quota)||quota<POINTS)return "SIF 可用额度不足或未核实，未查询排名。";
 }catch{return "SIF 连接或额度查询失败。";}
 const key=scopeKey(ks);
 const reservation=await db.prepare(`INSERT INTO p02_keyword_rank_snapshot(admission_id,owner_id,generation,keyword_scope,attempted_at,status) VALUES(?,?,?,?,?,'pending')
 ON CONFLICT(admission_id,owner_id,generation,keyword_scope) DO UPDATE SET attempted_at=excluded.attempted_at,status='pending' WHERE p02_keyword_rank_snapshot.attempted_at<=?`).bind(member.id,owner,member.generation,key,stamp,cutoff).run();
 if(!reservation.meta.changes)return "当前ASIN已有更新请求，未重复扣点。";
 const target=new Set(words.map(w=>phraseKey(w.keyword))),received=new Map(),conflicts=new Set();
 let pages=0,failed=false,cap=false;
 const started=Date.now();
 const max=Math.min(MAX_PAGES,Math.floor(quota/POINTS));
 for(let page=1;page<=max;page++){
  const current=await authorized(db,owner,scope);
  if(!await verify()||current.length!==1||current[0].id!==conn.id)return "取数期间授权已变化，结果未发布。";
  let r;
  try{r=normalizeSifKeywordRanks(await client.call(TOOL,{asin:scope.asin,country:"US",listingSearch:false,time_type:"lately",time_value:"7",pageNum:page,pageSize:PAGE_SIZE,returnFields:["summary","top_keywords"]}),scope.asin)}catch{}
  pages++;
  if(!r){failed=true;break}
  for(const k of r.ambiguous){conflicts.add(k);received.delete(k)}
  for(const [k,v] of r.rows){if(!target.has(k)||conflicts.has(k))continue;if(received.has(k)&&JSON.stringify(received.get(k))!==JSON.stringify(v)){conflicts.add(k);received.delete(k)}else received.set(k,v)}
  if(received.size===target.size||r.count<PAGE_SIZE)break;
  if(page===max)cap=true;
 }
 if(!await verify())return "取数期间授权已变化，结果未发布。";
 const after=await authorized(db,owner,scope);
 if(after.length!==1||after[0].id!==conn.id)return "SIF 授权已变化，结果未发布。";
 // Only current entered word IDs may be written. Old valid rows survive a
 // failed/partial response and are labeled as previous observations.
 const live=await wordsFor(db,owner,ks),requested=new Map(words.map(w=>[w.id,phraseKey(w.keyword)])),previous=parse(old?.ranks_json),stored=new Map();
 let updated=0,naturalRanks=0,spRanks=0,unknown=0,recognized=0;
 for(const w of live){
  const k=phraseKey(w.keyword),p=Object.hasOwn(previous,w.id)?previous[w.id]:null;
  if(requested.get(w.id)===k&&received.has(k)){
   const row={...received.get(k),key:k,at:stamp};updated++;
   for(const channel of ["natural","sp"]){
    const observed=row[channel+"Observed"];
    if(observed){recognized++;if(row[channel]!=null){if(channel==="natural")naturalRanks++;else spRanks++}}
    else{
     unknown++;
     if(p?.key===k&&p[channel]!=null&&p[channel+"Observed"]){
      row[channel]=p[channel];row[channel+"Date"]=p[channel+"Date"];row[channel+"Observed"]=true;row[channel+"Old"]=true;
     }
    }
   }
   stored.set(w.id,row);
  }
  else if(p?.key===k)stored.set(w.id,p);
 }
 const state=failed&&!updated?"error":updated===live.length&&live.length&&unknown===0&&(naturalRanks+spRanks>0)?"success":"partial";
 await db.prepare("UPDATE p02_keyword_rank_snapshot SET ranks_json=?,fetched_at=?,status=? WHERE owner_id=? AND admission_id=? AND generation=? AND keyword_scope=? AND attempted_at=?").bind(JSON.stringify(Object.fromEntries(stored)),recognized?stamp:old?.fetched_at||0,state,owner,member.id,member.generation,key,stamp).run();
 await recordRun(db,owner,{connectionId:conn.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p02.keyword_rank",status:state,durationMs:Date.now()-started,requestSummary:{asin:scope.asin,entered:words.length,pages},responseSummary:{matched:updated,naturalRanks,spRanks,unknown,recognized},validObjects:updated,expectedObjects:words.length,fieldsComplete:state==="success"?1:0}).catch(()=>{});
 return "SIF 关键词排名：本次匹配 "+updated+"/"+live.length+" 个录入词；自然排名 "+naturalRanks+"/"+live.length+"，SP广告排名 "+spRanks+"/"+live.length+"。"+(unknown?"存在 "+unknown+" 个排名字段未取得或格式待核对。":"")+(updated&&naturalRanks+spRanks===0?"本次未观测到有效排名。":"")+(failed?"部分查询失败，已保留有效历史。":cap?"已达到本次分页/额度上限。":"")+(updated<live.length?"未匹配不代表无排名。":"");
}
