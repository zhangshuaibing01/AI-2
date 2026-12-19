import {icAll,icOne,icRun,icParse,icMcpOpen,icConnectionCreds,recordRun} from "./integration_core.mjs";
import {profileConnection} from "./profile_mcp.mjs";
import {parentMarketScope,loadCompetitorSnapshots,competitorRelationship} from "./p04_competitors.mjs";
const TOOL="customer_review_detail_list",US="ATVPDKIKX0DER";
const num=v=>typeof v==="number"&&Number.isFinite(v)?v:null;
const stars=v=>num(v)!==null&&v>0&&v<=5?v:null;
const count=v=>num(v)!==null&&Number.isSafeInteger(v)&&v>=0?v:null;
const asin=v=>String(v??"").trim().toUpperCase();
const validAsin=v=>/^[A-Z0-9]{10}$/.test(v);
const asNum=v=>typeof v==="number"?v:typeof v==="string"&&/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v):null;
const stamp=(v,now)=>Number(v)>0&&Number(v)<=now.getTime()/1000+300&&now.getTime()/1000-Number(v)<=30*86400;
const median=a=>{const s=[...a].sort((a,b)=>a-b);return s.length?(s[Math.floor((s.length-1)/2)]+s[Math.ceil((s.length-1)/2)])/2:null};
const field=(a,k)=>k==="rating"?stars(a.rating):k==="reviews"?count(a.reviews):stars(a.rating)!==null&&count(a.reviews)!==null?Math.round(a.rating*a.reviews*100)/100:null;
// Use a paired snapshot for the user-defined score. A rating from a different
// date is never multiplied by a historical review count.
export function ownReviewFacts({live={},checkedAt,snapshot,now=new Date()}={}){
 const sources=[{facts:live||{},at:Number(checkedAt)||0},{facts:snapshot?.listing||{},at:Number(snapshot?.listing_at)||0}].sort((a,b)=>b.at-a.at);
 const pair=sources.find(s=>stars(s.facts.rating)!==null&&count(s.facts.reviews)!==null);
 const source=pair||sources.find(s=>stars(s.facts.rating)!==null||count(s.facts.reviews)!==null);
 return source?{rating:stars(source.facts.rating),reviews:count(source.facts.reviews),at:source.at,fresh:stamp(source.at,now)}:{rating:null,reviews:null,at:0,fresh:false};
}
export function compareReputation({own={},competitors=[],snapshots=[],ownAsins=[],now=new Date()}={}){
 const ownSet=new Set(ownAsins.map(asin)),byId=new Map(snapshots.map(r=>[r.competitor_id,r]));
 const candidates=competitors.filter(c=>c.monitor_status==="active"&&c.category==="direct"&&validAsin(asin(c.asin))&&!ownSet.has(asin(c.asin))&&!ownSet.has(asin(c.parent_asin)));
 const groups=new Map();let excluded=0,unknown=0;
 for(const c of candidates){
  const s=byId.get(c.id),p=icParse(s?.profile_json,{}),rel=competitorRelationship(c,candidates,p);
  // Known family shares may duplicate review counts. Use a single sampled
  // child per known family; explicit parent-only rows and conflicts excluded.
  if(rel.type==="父体"||rel.type==="关系冲突"||ownSet.has(asin(rel.parentAsin))){excluded++;continue;}
  const key=validAsin(asin(rel.parentAsin))?asin(rel.parentAsin):asin(c.asin);
  const row={asin:asin(c.asin),rating:stars(p.rating),reviews:count(p.reviews),at:Number(s?.fetched_at)||0,unknown:rel.type==="待核实",fresh:stamp(s?.fetched_at,now)};
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 const peers=[...groups.values()].map(rows=>rows.sort((a,b)=>Number(b.fresh)-Number(a.fresh)||Number(field(b,"score")!==null)-Number(field(a,"score")!==null)||b.at-a.at||a.asin.localeCompare(b.asin))[0]);
 unknown=peers.filter(p=>p.unknown).length;
 const metric=k=>{
  const value=field(own,k),valid=peers.filter(p=>p.fresh&&field(p,k)!==null),values=valid.map(p=>field(p,k));
  const adequate=valid.length>=5&&valid.length/Math.max(1,peers.length)>=.8;
  const canRank=own.fresh&&value!==null&&valid.length>0,rank=canRank?1+values.filter(v=>v>value).length:null,ties=canRank?values.filter(v=>v===value).length:0;
  const percentile=canRank?(values.filter(v=>v<value).length+ties/2)/valid.length:null;
  const label=!canRank?"待比较":!adequate?"样本不足":percentile>=.75?"样本领先":percentile<.25?"样本落后":"样本中游";
  return {value,median:median(values),valid:valid.length,total:peers.length,rank,ties,percentile,label,adequate};
 };
 return {rating:metric("rating"),reviews:metric("reviews"),score:metric("score"),peers:peers.map(p=>({...p,score:field(p,"score")})),total:peers.length,rawCount:candidates.length,excluded,collapsed:candidates.length-excluded-peers.length,unknown,ownAt:own.at||0,ownFresh:!!own.fresh};
}
const reviewScope="owner_id=? AND admission_id=? AND generation=?";
export async function loadReviewReputation({db,owner,scope,product,member,competitors,live,checkedAt,snapshot,now=new Date()}){
 const own=ownReviewFacts({live,checkedAt,snapshot,now});
 const pscope=parentMarketScope(scope,product),snaps=await loadCompetitorSnapshots(db,owner,pscope).catch(()=>[]);
 const siblings=member?.connection_id&&product.parentAsin?await icAll(db,"SELECT asin FROM ic_discovered_products WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_key=? AND parent_asin=? AND parent_asin<>''",owner,member.connection_id,scope.customerId,scope.storeId,product.parentAsin).catch(()=>[]):[];
 const comparison=compareReputation({own,competitors,snapshots:snaps,ownAsins:[scope.asin,product.parentAsin,...siblings.map(r=>r.asin)].filter(Boolean),now});
 const c=await profileConnection(db,owner,scope).catch(()=>null);
 let review=null;
 if(c){const row=await icOne(db,"SELECT * FROM p02_review_reputation WHERE "+reviewScope,owner,c.admission_id,c.admission_generation).catch(()=>null);
  if(row)review={summary:icParse(row.summary_json,{}),fetchedAt:row.fetched_at||0,note:row.note||"",active:row.lease_until>Math.floor(now.getTime()/1000),attemptedAt:row.attempted_at||0};
 }
 return {comparison,review,authorized:!!c};
}
const body=p=>p?.data?.data??p?.data??p;
const day=(d,n)=>new Date(Date.parse(d+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function reviewWindow(now=new Date()){
 const local=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 return {start:day(local,-365),end:day(local,-1)};
}
const schemaOf=detail=>{const d=body(detail);return d?.toolType==="read"?(typeof d.inputSchema==="string"?icParse(d.inputSchema,{}):d.inputSchema):null;};
// Build using actual read-only schema. Explicit one-store, one-ASIN, US and date filters;
// no unrestricted review queries (or unknown required fields).
export function reviewRequest(detail,scope,window,offset=0){
 const schema=schemaOf(detail),p=schema?.properties;
 if(!p||scope.marketplaceId!==US||!validAsin(scope.asin)||!/^\d+$/.test(scope.storeId))return null;
 const args={},put=(k,v)=>{
  if(!Object.hasOwn(p,k))return false;
  const def=p[k]||{};let x=v;
  if(def.type==="array")x=[def.items?.type==="integer"||def.items?.type==="number"?Number(v):String(v)];
  else if(def.type==="integer"||def.type==="number")x=Number(v);
  else if(def.type==="string"||!def.type)x=String(v);else return false;
  if(typeof x==="number"&&!Number.isFinite(x)||Array.isArray(x)&&x.some(z=>typeof z==="number"&&!Number.isFinite(z))||def.enum&&!def.enum.includes(x))return false;
  args[k]=x;return true;
 };
 const pick=(keys,v)=>{const k=keys.find(k=>Object.hasOwn(p,k));return k&&put(k,v)};
 if(!pick(["sids","sid","store_ids","store_id"],scope.storeId)||!put("search_field","asin")||!put("search_value",scope.asin))return null;
 const marketKeys=["mids","mid","country_ids","country_id"];
 if(marketKeys.some(k=>Object.hasOwn(p,k))&&!pick(marketKeys,1))return null;
 if(!pick(["start_date","start_time","date_start","review_start_date","review_date_start","begin_date","startDate"],window.start)||!pick(["end_date","end_time","date_end","review_end_date","review_date_end","finish_date","endDate"],window.end))return null;
 const sizeKey=["length","page_size","pageSize","limit"].find(k=>Object.hasOwn(p,k)),offsetKey=["offset","page","page_no","pageNum"].find(k=>Object.hasOwn(p,k));
 if(!sizeKey||!offsetKey)return null;
 const length=Math.min(100,Number.isInteger(p[sizeKey].maximum)&&p[sizeKey].maximum>0?p[sizeKey].maximum:100);
 if(!put(sizeKey,length)||!put(offsetKey,offsetKey==="offset"?offset:Math.floor(offset/length)+1))return null;
 // Unknown required filters are not guessed. Known declared defaults may be used
 // only for optional display/paging, not to broaden the target scope.
 if((schema.required||[]).some(k=>!Object.hasOwn(args,k)))return null;
 return {args,length};
}
function rowDate(r){
 const raw=r.review_date??r.review_time??r.review_date_text??r.date??r.review_cdate;
 if(raw==null||raw==="")return "";
 if((typeof raw==="number"||typeof raw==="string"&&/^\d{10,13}$/.test(raw))&&Number(raw)>0){const n=Number(raw);return new Date(n>1e12?n:n*1000).toISOString().slice(0,10)}
 const text=String(raw).slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(text)?text:"";
}
const textOf=(r,keys)=>{for(const k of keys)if(typeof r[k]==="string"&&r[k].trim())return r[k].trim().slice(0,3000);return ""};
export function extractReviewPage(payload,scope,window){
 const d=body(payload);if(!Array.isArray(d?.list))return null;
 const total=asNum(d.total);if(!Number.isSafeInteger(total)||total<0||total<d.list.length)return null;
 const rows=[];let unmatched=0,unrated=0;
 for(const r of d.list){
  if(!r||typeof r!=="object"||asin(r.asin??r.ASIN)!==scope.asin){unmatched++;continue}
  const ids=[r.sid,r.store_id,r.storeId,r.sids].filter(v=>v!=null&&v!=="");
  const mids=[r.mid,r.mids,r.country_id].filter(v=>v!=null&&v!=="");
  if(ids.some(v=>String(v)!==scope.storeId)||mids.some(v=>String(v)!=="1")||r.marketplace_id&&String(r.marketplace_id)!==US||!ids.length&&!mids.length&&!r.marketplace_id){unmatched++;continue}
  const date=rowDate(r);if(date&&(date<window.start||date>window.end)){unmatched++;continue}
  const raw=r.last_star??r.star??r.stars??r.rating??r.star_rating??r.review_rating??r.rating_star??r.review_star??r.score;
  const rating=asNum(raw);if(!Number.isInteger(rating)||rating<1||rating>5){unrated++;continue}
  const title=textOf(r,["last_title","review_title","title","subject","review_subject"]),content=textOf(r,["last_content","review_content","review_text","content","text","review_body","body","comment","comments"]);
  const id=String(r.review_id??r.id??"").trim().slice(0,200);
  rows.push({rating,date,text:[title,content].filter(Boolean).join("\n").slice(0,4000),id});
 }
 return {total,rows,rawCount:d.list.length,unmatched,unrated,fields:d.list[0]&&typeof d.list[0]==="object"?Object.keys(d.list[0]).filter(k=>/star|rat|score|review|asin|mid|sid|date|content|title|text/i.test(k)).slice(0,30):[]};
}
// Count concrete negative phrases, not merely mentions. One review may contain
// several issues; unmatched text is explicitly counted, never invented.
const themes=[
 ["计数、显示或功能异常",/\b(?:miscount\w*|inaccurate count\w*|wrong count\w*|counter (?:doesn.?t|didn.?t|won.?t|stopped|fails?|broken)|(?:screen|display|button|counter|light|led) (?:doesn.?t work|didn.?t work|won.?t work|stopped working|is broken|failed)|does not count|doesn.?t count|not counting|count(?:er)? resets?)\b|计数(?:不准|异常|失灵|错误)|显示(?:故障|不亮|异常)|功能(?:失灵|故障)/i],
 ["无法使用或故障",/\b(?:doesn.?t work|didn.?t work|does not work|won.?t work|stopped working|not working|defective|malfunction\w*|unusable|failed to work|will not work)\b|无法使用|不能用|不工作|失灵|故障|坏了/i],
 ["充电、电池或供电问题",/\b(?:won.?t charge|doesn.?t charge|not charg\w*|battery (?:dead|dies?|won.?t|doesn.?t|lasts? (?:only|less))|charge (?:doesn.?t last|won.?t hold)|won.?t turn on|doesn.?t turn on|dead battery|charging (?:issue|problem|port broke))\b|无法充电|充不上|电池(?:不耐用|坏|没电)|不能开机|无法开机/i],
 ["做工、损坏或耐用性",/\b(?:broke|broken|breaks?|snapp?ed|cracked|fell apart|falls? apart|flimsy|rust\w*|poor quality|cheap(?:ly made| plastic)|not durable|bent|fragile)\b|断裂|破裂|损坏|容易坏|做工差|质量差|不耐用|变形/i],
 ["配件缺失、数量或规格不符",/\b(?:missing (?:parts?|pieces?|accessor\w*|hooks?|items?|size\w*)|incomplete (?:kit|set)|wrong (?:size|item|color|part)|not all (?:pieces|parts|hooks)|pieces? (?:were|are) missing|too (?:small|large|big|short|long)|doesn.?t fit|didn.?t fit)\b|缺少(?:配件|零件)|少件|缺件|尺寸不符|太小|太大|规格不符/i],
 ["操作困难、说明不清",/\b(?:hard to use|difficult to use|confusing|no instructions|poor instructions|unclear instructions|doesn.?t explain|hard to read|difficult to read|hard to (?:attach|remove|insert))\b|操作困难|难以使用|不好用|没有说明|说明不清|看不清/i],
 ["舒适度、手感或设计",/\b(?:uncomfortable|hurts? (?:my|the) (?:hand|wrist|finger)|too heavy|too bulky|slippery|poor grip|awkward to hold|sharp edges|snags? (?:my|the)?\s*(?:yarn|thread))\b|握感差|手痛|不舒服|太重|打滑|刮手|勾线/i],
 ["与描述或图片不符",/\b(?:not as (?:described|advertised|pictured)|misleading|different from (?:description|picture|photo)|false advertising)\b|与描述不符|与图片不符|货不对板|虚假描述/i],
 ["包装或运输损坏",/\b(?:damaged (?:package|packaging|box)|box (?:was|arrived) damaged|arrived (?:damaged|broken|open)|poor packaging|crushed box)\b|包装破损|到货损坏|外盒破损/i],
 ["价格或性价比",/\b(?:not worth|overpriced|waste of money|too expensive|poor value|not worth the price)\b|不值|浪费钱|太贵|性价比低/i]
];
export function summarizeReviews({rows=[],total=0,rawCount=0,unmatched=0,unrated=0,window,complete=false,includeDays=true}={}){
 const unique=new Map();for(const r of rows){const key=r.id?"id:"+r.id:JSON.stringify([r.rating,r.date,r.text]);if(!unique.has(key))unique.set(key,r);}
 const accepted=[...unique.values()],low=accepted.filter(r=>r.rating<=3),withText=low.filter(r=>r.text),counts=new Map();let categorized=0;
 for(const r of withText){const hit=themes.filter(([,re])=>re.test(r.text));if(hit.length)categorized++;
  // A precise functional defect supersedes the generic failure label.
  for(const [label] of hit.filter(([name])=>name!=="无法使用或故障"||!hit.some(([n])=>/计数、显示|充电、电池/.test(n))))counts.set(label,(counts.get(label)||0)+1);
 }
 const byDay={};if(includeDays)for(const day of [...new Set(accepted.map(r=>r.date).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)))]){const rs=accepted.filter(r=>r.date===day);byDay[day]=summarizeReviews({rows:rs,total:rs.length,rawCount:rs.length,window:{start:day,end:day},complete:true,includeDays:false});}
 return {window,total,sampled:accepted.length,...(includeDays?{byDay,undated:accepted.filter(r=>!r.date).length}:{}),rawCount,unmatched,unrated,duplicates:rows.length-accepted.length,complete:complete&&unmatched===0&&unrated===0&&rows.length===accepted.length&&accepted.length===total,low:low.length,withText:withText.length,unclassified:withText.length-categorized,distribution:[1,2,3,4,5].map(star=>accepted.filter(r=>r.rating===star).length),themes:[...counts].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label)).slice(0,10)};
}
// Derive only from actual dated review aggregates; old 365-day totals without
// dates cannot be reused as a shorter period. Partial upstream data stays partial.
export function reviewPeriodSummary(summary,window){
 if(!summary?.window||!window)return null;
 if(summary.window.start===window.start&&summary.window.end===window.end)return summary;
 if(!summary.byDay||window.start<summary.window.start||window.end>summary.window.end)return null;
 const rows=Object.entries(summary.byDay).filter(([d])=>d>=window.start&&d<=window.end).map(([,v])=>v);
 const sum=k=>rows.reduce((n,r)=>n+(Number(r[k])||0),0);
 const themes=new Map();for(const r of rows)for(const t of r.themes||[])themes.set(t.label,(themes.get(t.label)||0)+t.count);
 const complete=!!summary.complete&&!summary.undated;
 return {window,total:complete?sum("sampled"):null,sampled:sum("sampled"),low:sum("low"),withText:sum("withText"),unclassified:sum("unclassified"),themes:[...themes].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count),complete};
}
// Snapshot contains only counts/themes, no buyer names, IDs, individual review
// text or order/customer metadata. Explicit update only; no background paid call.
export async function refreshReviewReputation({db,owner,scope,master,open=icMcpOpen,credentials=icConnectionCreds,now=new Date()}){
 const c=await profileConnection(db,owner,scope);if(!c)return {ok:false,note:"当前 SKU 未通过领星准入核实，未查询评论。"};
 const key=[owner,c.admission_id,c.admission_generation],token=crypto.randomUUID(),where=" WHERE "+reviewScope+" AND lease_token=?",window=reviewWindow(now);
 const claim=await icRun(db,"INSERT INTO p02_review_reputation(owner_id,admission_id,generation,lease_token,lease_until,attempted_at) VALUES(?,?,?,?,unixepoch()+90,unixepoch()) ON CONFLICT(owner_id,admission_id,generation) DO UPDATE SET lease_token=excluded.lease_token,lease_until=excluded.lease_until,attempted_at=excluded.attempted_at WHERE p02_review_reputation.lease_until<=unixepoch()",...key,token);
 if(!claim.meta?.changes)return {ok:false,note:"已有评论更新正在进行，请稍后刷新。"};
 const still=async()=>{const current=await profileConnection(db,owner,scope);return current?.id===c.id&&current.admission_id===c.admission_id&&current.admission_generation===c.admission_generation};
 const started=Date.now();let note="",summary=null,fields=[],schemaKeys=[],pageStats=[];
 try{
  const cred=await credentials(db,owner,master,c);const u=new URL(cred.address);
  if(u.protocol!=="https:"||!/(^|\.)lingxing\.com$/.test(u.hostname))throw Error("source");
  const client=await open(cred.address,cred.key,10000,cred.header_name,undefined,true);
  const detail=await client.call("search",{toolId:TOOL}),schema=schemaOf(detail);
  schemaKeys=Object.keys(schema?.properties||{}).slice(0,45);
  if(!reviewRequest(detail,scope,window)){note="领星评论接口未通过 ASIN、店铺、日期及分页参数校验，未发起评论查询。";return {ok:false,note};}
  let offset=0,total=null,rawCount=0,unmatched=0,unrated=0,rows=[],complete=false;
  for(let page=0;page<4;page++){
   if(!await still()){note="商品准入已变化，未保存评论。";return {ok:false,note};}
   const req=reviewRequest(detail,scope,window,offset);
   const result=extractReviewPage(await client.call("action",{toolId:TOOL,params:req.args}),scope,window);
   if(!result||total!==null&&result.total!==total){note="领星评论分页结果异常，保留上次有效总结。";break;}
   pageStats.push({total:result.total,raw:result.rawCount,unmatched:result.unmatched,unrated:result.unrated});fields=result.fields.length?result.fields:fields;total=result.total;rows.push(...result.rows);rawCount+=result.rawCount;unmatched+=result.unmatched;unrated+=result.unrated;offset+=result.rawCount;
   if(offset>=total){complete=true;break}
   if(!result.rawCount||result.rawCount<req.length){note="领星未返回全部评论分页；仅按有效样本总结。";break}
  }
  if(total===null||total>0&&!rows.length){note=note||"未取得可核实的当前ASIN商品评论，保留历史总结。";return {ok:false,note};}
  if(!await still()){note="商品准入已变化，未保存评论。";return {ok:false,note};}
  summary=summarizeReviews({rows,total,rawCount,unmatched,unrated,window,complete});
  note=summary.complete?"已更新当前ASIN评论总结。":"已更新有效评论样本；部分分页或身份/评分字段未能核实。";
  const saved=await icRun(db,"UPDATE p02_review_reputation SET summary_json=?,fetched_at=unixepoch()"+where+" AND lease_until>unixepoch() AND EXISTS(SELECT 1 FROM ic_product_admissions a WHERE a.owner_id=p02_review_reputation.owner_id AND a.id=p02_review_reputation.admission_id AND a.generation=p02_review_reputation.generation AND a.ops_enabled=1 AND a.external_accessible=1)",JSON.stringify(summary),...key,token);
  if(!saved.meta?.changes){note="商品准入或更新任务已变化，未保存评论。";summary=null;}
  return {ok:!!summary,note};
 }catch{note="领星评论接口读取失败，保留上次有效总结，请重试。";return {ok:false,note}}
 finally{
  await recordRun(db,owner,{connectionId:c.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p02.review_reputation",status:summary?(summary.complete?"success":"partial"):"error",durationMs:Date.now()-started,requestSummary:{asin:scope.asin,window},responseSummary:{schemaKeys,fields,pageStats,total:summary?.total,sampled:summary?.sampled,note},validObjects:summary?.sampled||0,expectedObjects:summary?.total||0,errorMessage:summary?"":note}).catch(()=>{});
  await icRun(db,"UPDATE p02_review_reputation SET note=?,lease_token='',lease_until=0"+where,note,...key,token).catch(()=>{});
 }
}
