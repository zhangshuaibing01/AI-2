import {encryptConfig,decryptConfig,maskSecret,icAll,icOne,icRun} from "./integration_core.mjs";
import {APIFY_MARKETS,APIFY_BATCH_MAX,APIFY_ROW_CAP_USD,APIFY_LISTING_PATH,APIFY_ACTIVE,parseApifyAsins,verifyApifyToken,startApifyRun,getApifyRun,getApifyItems,normalizeApifyListing} from "./apify_listing.mjs";
const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ctx=owner=>[owner,"apify_listing_v1"];
const terminal=["SUCCEEDED","FAILED","ABORTED","TIMED-OUT"];
const active=run=>run&&APIFY_ACTIVE.includes(run.status);
const safeError=err=>typeof err?.message==="string"?err.message.slice(0,350):"操作失败，请稍后核查。";
const stamp=seconds=>seconds?new Date(Number(seconds)*1000).toISOString().slice(0,19).replace("T"," ")+" UTC":"—";
export async function getApifyConfig(db,owner) {
  const row=await icOne(db,"SELECT masked_hint,verified_at FROM apify_listing_config WHERE owner_id=?",owner);
  return row||null;
}
// Read-only projection for P12 software inventory. Never select or decrypt the credential.
export async function getApifyConnectionSummary(db,owner) {
  const row=await icOne(db,`SELECT c.masked_hint,c.verified_at,r.status AS last_run_status,r.created_at AS last_run_at,
    (SELECT count(*) FROM apify_listing_items i WHERE i.owner_id=c.owner_id AND i.run_id=r.id) AS total_count,
    (SELECT count(*) FROM apify_listing_items i WHERE i.owner_id=c.owner_id AND i.run_id=r.id AND i.status='returned') AS returned_count,
    (SELECT count(*) FROM apify_listing_items i WHERE i.owner_id=c.owner_id AND i.run_id=r.id AND i.status='failed') AS failed_count
    FROM apify_listing_config c
    LEFT JOIN apify_listing_runs r ON r.id=(SELECT r2.id FROM apify_listing_runs r2 WHERE r2.owner_id=c.owner_id AND r2.account_id=c.account_id ORDER BY r2.created_at DESC,r2.rowid DESC LIMIT 1)
    WHERE c.owner_id=?`,owner);
  return row||null;
}
// Disconnect only the local credential; historical Listing rows are retained.
export async function deleteApifyConfig(db,owner) {
  const removed=await icOne(db,"DELETE FROM apify_listing_config WHERE owner_id=? AND NOT EXISTS(SELECT 1 FROM apify_listing_runs WHERE owner_id=? AND status IN ('starting','running')) RETURNING owner_id",owner,owner);
  if(removed)return true;
  if(await icOne(db,"SELECT id FROM apify_listing_runs WHERE owner_id=? AND status IN ('starting','running')",owner))throw Error("有采集批次尚未结束，请完成后再删除 Apify。");
  throw Error("Apify 连接不存在或已删除。");
}
async function configSecret(db,owner,master) {
  if(!master)throw Error("凭证加密服务暂不可用。");
  const row=await icOne(db,"SELECT encrypted_config,account_id FROM apify_listing_config WHERE owner_id=?",owner);
  if(!row)throw Error("请先在软件对接中心完成 Apify 凭证验证。");
  try {const c=await decryptConfig(master,ctx(owner),row.encrypted_config);return {token:c.token,accountId:row.account_id};}
  catch{throw Error("Apify 凭证无法读取，请在软件对接中心重新验证。");}
}
export async function saveApifyConfig(db,owner,master,token,request=fetch) {
  if(!master)throw Error("凭证加密服务暂不可用；未保存。");
  if(await icOne(db,"SELECT id FROM apify_listing_runs WHERE owner_id=? AND status IN ('starting','running')",owner))throw Error("有采集批次尚未结束，请完成后再替换 Token。");
  token=String(token||"").trim();
  const accountId=await verifyApifyToken(token,request);
  const sealed=await encryptConfig(master,ctx(owner),{token});
  // Recheck at write time: a concurrent start must not change the credentials of an active run.
  const result=await icRun(db,"INSERT INTO apify_listing_config(owner_id,encrypted_config,masked_hint,account_id,verified_at) SELECT ?,?,?,?,unixepoch() WHERE NOT EXISTS(SELECT 1 FROM apify_listing_runs WHERE owner_id=? AND status IN ('starting','running')) ON CONFLICT(owner_id) DO UPDATE SET encrypted_config=excluded.encrypted_config,masked_hint=excluded.masked_hint,account_id=excluded.account_id,verified_at=excluded.verified_at",owner,sealed,maskSecret(token),accountId,owner);
  if(!result.meta?.changes)throw Error("采集批次正在运行，请完成后再更换 Token。");
}
export async function startListingBatch(db,owner,master,form,request=fetch) {
  const market=String(form.get("market")||"").toUpperCase();
  if(!Object.hasOwn(APIFY_MARKETS,market))throw Error("请选择站点。");
  const asins=parseApifyAsins(form.get("asins"));
  const id=crypto.randomUUID();
  const cost=Number((asins.length*APIFY_ROW_CAP_USD).toFixed(2));
  const secret=await configSecret(db,owner,master);
  if(await icOne(db,"SELECT id FROM apify_listing_runs WHERE owner_id=? AND status IN ('starting','running')",owner))throw Error("已有批次正在采集，请等待完成。");
  // Reserve the only active run and populate all input rows before contacting Apify.
  const op=db.prepare("INSERT INTO apify_listing_runs(id,owner_id,market,account_id,status,asins_json,charge_limit) VALUES(?,?,?,?, 'starting',?,?)").bind(id,owner,market,secret.accountId,JSON.stringify(asins),cost);
  try {await db.batch([op,...asins.map((asin,i)=>db.prepare("INSERT INTO apify_listing_items(run_id,owner_id,asin,position,status) VALUES(?,?,?,?,'pending')").bind(id,owner,asin,i))]);}
  catch{throw Error("未能创建批次，请检查是否已有进行中的任务。");}
  try {
    // Token may have changed before the reservation; read only after acquiring it.
    const verified=await configSecret(db,owner,master);
    if(secret.accountId!==verified.accountId)throw Error("Apify 连接已更换，请重新提交。");
    const run=await startApifyRun(verified.token,market,asins,request);
    await icRun(db,"UPDATE apify_listing_runs SET remote_id=?,status='running' WHERE id=? AND owner_id=? AND status='starting'",run.id,id,owner);
  } catch(err) {
    // An uncertain upstream start is NOT automatically retried, to prevent duplicate charges.
    await db.batch([db.prepare("UPDATE apify_listing_runs SET status='unknown',error_note=?,finished_at=unixepoch() WHERE id=? AND owner_id=? AND status='starting'").bind(safeError(err),id,owner),db.prepare("UPDATE apify_listing_items SET status='failed',error_note='运行未确认，请先在 Apify 控制台核实。' WHERE run_id=? AND owner_id=? AND status='pending'").bind(id,owner)]);
  }
  return id;
}
async function readBatch(db,owner,id) {
  return (await icOne(db,"SELECT * FROM apify_listing_runs WHERE owner_id=? AND id=?",owner,id))||null;
}
export async function refreshListingBatch(db,owner,master,id,request=fetch) {
  let batch=await readBatch(db,owner,id);
  if(!active(batch))return batch;
  if(batch.status==="starting"){
    // No remote ID ever arrived. A crash or network failure must not lead to an automatic second run.
    if(Number(batch.created_at)<Math.floor(Date.now()/1000)-90){
      await db.batch([db.prepare("UPDATE apify_listing_runs SET status='unknown',error_note='运行未确认，请先在 Apify 控制台核实后再提交。',finished_at=unixepoch() WHERE id=? AND owner_id=? AND status='starting'").bind(id,owner),db.prepare("UPDATE apify_listing_items SET status='failed',error_note='运行未确认。' WHERE run_id=? AND owner_id=? AND status='pending' AND EXISTS(SELECT 1 FROM apify_listing_runs WHERE id=? AND owner_id=? AND status='unknown')").bind(id,owner,id,owner)]);
    }
    return readBatch(db,owner,id);
  }
  const claimed=await icOne(db,"UPDATE apify_listing_runs SET last_poll_at=unixepoch() WHERE id=? AND owner_id=? AND status='running' AND last_poll_at<=unixepoch()-4 RETURNING id",id,owner);
  if(!claimed)return batch;
  try{
    const cfg=await configSecret(db,owner,master);
    if(cfg.accountId!==batch.account_id)throw Error("当前 Apify 账号与该运行不一致。");
    const run=await getApifyRun(cfg.token,batch.remote_id,request);
    if(run.userId&&run.userId!==batch.account_id)throw Error("Apify 运行账号不一致。");
    if(!terminal.includes(run.status)){
      if(batch.error_note)await icRun(db,"UPDATE apify_listing_runs SET error_note='' WHERE owner_id=? AND id=? AND status='running'",owner,id);
      return readBatch(db,owner,id);
    }
    const asins=JSON.parse(batch.asins_json);
    const rows=run.defaultDatasetId?await getApifyItems(cfg.token,run.defaultDatasetId,asins.length,request):[];
    let good=0;
    const items=asins.map(asin=>{
      try{
        const result=normalizeApifyListing(rows,asin,batch.market);
        const payload=JSON.stringify(result);
        // D1 single-row/blob bound. Reject unbounded upstream payload instead of silently truncating.
        if(new TextEncoder().encode(payload).length>800000)throw Error("单个 ASIN 内容超出安全存储限制，请查看 Apify 控制台原始数据。");
        good++;
        return db.prepare("UPDATE apify_listing_items SET status='returned',data_json=?,error_note='' WHERE owner_id=? AND run_id=? AND asin=? AND status='pending'").bind(payload,owner,id,asin);
      }catch(err){return db.prepare("UPDATE apify_listing_items SET status='failed',error_note=? WHERE owner_id=? AND run_id=? AND asin=? AND status='pending'").bind(safeError(err),owner,id,asin);}
    });
    const cost=typeof run.usageTotalUsd==="number" && Number.isFinite(run.usageTotalUsd)?run.usageTotalUsd:null;
    await db.batch([...items,db.prepare("UPDATE apify_listing_runs SET status=?,actual_cost=?,error_note=?,finished_at=unixepoch() WHERE owner_id=? AND id=? AND status='running'").bind(good===asins.length?"completed":good?"partial":"failed",cost,run.status==="SUCCEEDED"?"":"上游运行状态："+run.status,owner,id)]);
  }catch(err){
    // Permit recovery after a prolonged unknown result; do not automatically start a replacement run.
    if(Number(batch.created_at)<Math.floor(Date.now()/1000)-600){
      await db.batch([db.prepare("UPDATE apify_listing_runs SET status='unknown',error_note=?,finished_at=unixepoch() WHERE owner_id=? AND id=? AND status='running'").bind("运行结果未确认，请先核查 Apify 控制台："+safeError(err),owner,id),db.prepare("UPDATE apify_listing_items SET status='failed',error_note='运行结果未确认。' WHERE owner_id=? AND run_id=? AND status='pending' AND EXISTS(SELECT 1 FROM apify_listing_runs WHERE owner_id=? AND id=? AND status='unknown')").bind(owner,id,owner,id)]);
    }else await icRun(db,"UPDATE apify_listing_runs SET error_note=? WHERE owner_id=? AND id=? AND status='running'",safeError(err),owner,id);
  }
  return readBatch(db,owner,id);
}
export async function loadListingWorkspace(db,owner,master,url,request=fetch) {
  const config=await getApifyConfig(db,owner);
  const batches=await icAll(db,"SELECT id,market,status,asins_json,created_at FROM apify_listing_runs WHERE owner_id=? ORDER BY created_at DESC,rowid DESC LIMIT 30",owner);
  const requested=url.searchParams.get("batch");
  const batchId=requested||batches[0]?.id;
  let batch=batchId?await readBatch(db,owner,batchId):null;
  if(active(batch))batch=await refreshListingBatch(db,owner,master,batch.id,request);
  const items=batch?await icAll(db,"SELECT asin,status,data_json,error_note FROM apify_listing_items WHERE owner_id=? AND run_id=? ORDER BY position",owner,batch.id):[];
  const busy=await icOne(db,"SELECT id FROM apify_listing_runs WHERE owner_id=? AND status IN ('starting','running')",owner);
  return {config,batches,batch,items,busy:!!busy,busyId:busy?.id,error:requested&&!batch?"该批次不存在或不属于当前账户。":""};
}
const labels={starting:"启动中",running:"采集中",completed:"全部采集完成",partial:"部分采集完成",failed:"采集失败",unknown:"运行未确认"};
const cells=[["title","标题"],["bullets","卖点"],["description","长描述"],["aplus_text","A+ 文本"],["aplus_images","A+ 图片"],["specs","属性"],["parent_asin","父 ASIN"],["variants","变体"],["category_path","类目"],["category_nodes","类目节点 ID"],["images","商品图片"],["brand_story_text","品牌故事"],["videos","视频"],["top_reviews","评论样本"],["qa","QA"]];
function contentCell(f) {
  if(!f)return '<span class="listing-muted">—</span>';
  if(f.status!=="returned")return '<span class="listing-muted">'+(f.status==="unsupported"?"未确认支持":"未返回")+'</span>';
  const v=f.value;
  if(f.key==="title")return '<strong>'+e(v)+'</strong>';
  const val=typeof v==="string"?v:JSON.stringify(v,null,2);
  if(!val)return '<span class="listing-muted">未返回</span>';
  const summary=Array.isArray(v)?v.length+" 项 · 查看详情":val.length>95?val.slice(0,95)+"…":val;
  return `<details><summary>${e(summary)}</summary><pre>${e(val)}</pre></details>`;
}
// Listing comparison: derive only evidence-backed descriptive metrics from the selected batch.
// No new provider requests or model calls are made when these panels render.
export const LISTING_IMAGE_HOSTS=["m.media-amazon.com","images-na.ssl-images-amazon.com","images-eu.ssl-images-amazon.com","images-fe.ssl-images-amazon.com","images.amazon.com"];
const ANALYSIS_SECTIONS=[
  ["title","标题分析","标题长度、不同竞品的重复用词与标题原文"],
  ["bullets","卖点分析","卖点条数、内容长度及重复表达"],
  ["description","长描述分析","长描内容长度、片段及重复表达"],
  ["specs","商品属性及规格分析","实际返回的规格项、属性值及共同规格"],
  ["aplus_text","A+ 文本分析","文本片段、篇幅及重复表达"],
  ["aplus_images","A+ 图片分析","实际返回的网址数量、图片预览及覆盖情况"],
  ["brand_story_text","品牌故事分析","品牌故事篇幅、文本片段及重复表达"],
  ["top_reviews","评论分析","公开评论样本、有效星级分布及低星原文"],
  ["qa","QA 问答分析","真实问答内容与覆盖情况"]
];
const textKeys=new Set(["title","bullets","description","aplus_text","brand_story_text","qa"]);
const STOP_WORDS=new Set("a an the and or of for to with in on by from as is are be this that it at your you our its can will not no more all one new set product amazon".split(" "));
const MARKET_LANG={US:"en",UK:"en",JP:"ja",DE:"de",FR:"fr",IT:"it",ES:"es",CA:"en",AU:"en",MX:"es",BR:"pt",NL:"nl",SE:"sv",PL:"pl",SG:"en",AE:"ar",SA:"ar",TR:"tr",EG:"ar",IN:"en",BE:"fr"};
const countChars=value=>Array.from(value).length;
const cutText=(value,limit=420)=>{const chars=Array.from(String(value||""));return chars.length>limit?chars.slice(0,limit).join("")+"…":chars.join("")};
function textParts(value) {
  const parts=[];let length=0,limited=false;
  const walk=(v,depth=0)=>{
    if(depth>8||parts.length>=1200||length>=100000){limited=true;return}
    if(typeof v==="string"){
      const str=v.trim();if(!str)return;
      const remaining=100000-length;
      if(str.length>remaining)limited=true;
      const part=str.slice(0,remaining);if(part){parts.push(part);length+=part.length;}
    }else if(Array.isArray(v))for(const x of v){walk(x,depth+1);if(limited)break;}
    else if(v&&typeof v==="object")for(const x of Object.values(v)){walk(x,depth+1);if(limited)break;}
    else if(typeof v==="number"||typeof v==="boolean"){const part=String(v);parts.push(part);length+=part.length;}
  };
  walk(value);
  return {parts,limited};
}
function contentText(value,max=420){
  const {parts}=textParts(value);return cutText(parts.join(" · "),max);
}
function displaySpecValue(v){
  if(v===null||v===undefined)return "";
  if(typeof v==="number"||typeof v==="boolean")return String(v);
  return contentText(v,180);
}
function specPairs(value){
  const out=[];
  const add=(name,v)=>{const label=String(name??"").trim(),val=displaySpecValue(v);if(label&&val)out.push({name:cutText(label,160),value:val})};
  const fromArray=rows=>{for(const x of rows){
    if(typeof x==="string"){const m=x.match(/^([^:：]{1,160})[:：]\s*(.+)$/s);if(m)add(m[1],m[2]);}
    else if(x&&typeof x==="object"){
      const label=x.name??x.key??x.label??x.attribute??x.field??x.title;
      if(label!=null&&(x.value!=null||x.values!=null||x.text!=null||x.detail!=null))add(label,x.value??x.values??x.text??x.detail);
      else for(const [k,v] of Object.entries(x))add(k,v);
    }
  }};
  if(Array.isArray(value))fromArray(value);
  else if(value&&typeof value==="object"){
    const label=value.name??value.key??value.label??value.attribute;
    if(label!=null&&(value.value!=null||value.values!=null||value.text!=null))add(label,value.value??value.values??value.text);
    else for(const [k,v] of Object.entries(value))add(k,v);
  }else if(typeof value==="string")fromArray(value.split(/\r?\n/).filter(Boolean));
  return out;
}
function safeImageUrls(value){
  const {parts}=textParts(value),urls=new Set(),previews=new Set();
  for(const part of parts){
    try{
      const u=new URL(part);
      if(u.protocol!=="https:"||u.username||u.password||u.port)continue;
      urls.add(u.href);
      if(LISTING_IMAGE_HOSTS.includes(u.hostname)&&u.pathname.startsWith("/images/"))previews.add(u.href);
    }catch{}
  }
  return {urls:[...urls],previews:[...previews]};
}
function reviewRating(value){
  if(typeof value!=="number"&&typeof value!=="string")return null;
  const s=String(value).trim();
  const m=s.match(/^(\d(?:[.,]\d+)?)\s*(?:$|[星★]|out\s+of\s+5|\/\s*5|von\s+5|sur\s+5|de\s+5)/i)
    ||s.match(/^5つ星のうち\s*(\d(?:[.,]\d+)?)/);
  const n=m?Number(m[1].replace(",",".")):NaN;
  return Number.isFinite(n)&&n>=1&&n<=5?n:null;
}
function textTerms(text,market){
  const value=text.slice(0,20000).toLowerCase();
  let tokens;
  try{const seg=new Intl.Segmenter(MARKET_LANG[market]||"en",{granularity:"word"});tokens=Array.from(seg.segment(value),x=>x.isWordLike?x.segment:"");}
  catch{tokens=value.match(/[\p{L}\p{N}]+/gu)||[];}
  return new Set(tokens.filter(x=>x&&countChars(x)>=2&&!STOP_WORDS.has(x)&&/\p{L}/u.test(x)));
}
function repeatCounts(sets,limit=8){
  const counts=new Map();
  for(const set of sets)for(const word of set)counts.set(word,(counts.get(word)||0)+1);
  return [...counts].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,limit).map(([label,count])=>({label,count}));
}
function analysisFieldState(item,field){
  if(item.status==="pending")return "pending";
  if(item.status==="failed")return "failed";
  if(item.status!=="returned")return "missing";
  return field?.status==="returned"?"returned":field?.status==="unsupported"?"unsupported":"missing";
}
function analyzeRow(key,item,field){
  const state=analysisFieldState(item,field),row={asin:item.asin,state};
  if(state!=="returned")return row;
  const value=field.value;
  if(textKeys.has(key)){
    const {parts,limited}=textParts(value),text=parts.join("\n");
    return {...row,parts:parts.length,chars:countChars(text),limited,preview:cutText(text,550),textSample:text.slice(0,20000)};
  }
  if(key==="specs"){
    const pairs=specPairs(value);return {...row,attributeCount:new Set(pairs.map(p=>p.name.toLowerCase())).size,pairs:pairs.slice(0,8),attributeNames:[...new Set(pairs.map(p=>p.name.toLowerCase()))],preview:contentText(value)};
  }
  if(key==="aplus_images"){
    const {urls,previews}=safeImageUrls(value);return {...row,imageCount:urls.length,previewCount:previews.length,previews:previews.slice(0,4)};
  }
  if(key==="top_reviews"){
    const reviews=Array.isArray(value)?value.filter(r=>r&&typeof r==="object"):[],ratings=reviews.map(r=>reviewRating(r.rating)).filter(n=>n!==null);
    const low=reviews.filter(r=>{const n=reviewRating(r.rating);return n!==null&&n<=2;});
    const excerpts=(low.length?low:reviews).slice(0,2).map(r=>({rating:reviewRating(r.rating),text:cutText([r.title,r.text].filter(x=>typeof x==="string"&&x.trim()).join(" · "),230)})).filter(x=>x.text);
    return {...row,reviewCount:reviews.length,rated:ratings.length,mean:ratings.length?ratings.reduce((a,b)=>a+b,0)/ratings.length:null,high:ratings.filter(n=>n>=4).length,middle:ratings.filter(n=>n>2&&n<4).length,low:low.length,excerpts,lowSample:low.length>0,recognized:Array.isArray(value)};
  }
  return row;
}
export function buildListingAnalysis(items,batch){
  const parsed=items.map(item=>{let fields=[];try{const value=JSON.parse(item.data_json||"null");if(value?.asin===item.asin&&value?.market===batch?.market&&Array.isArray(value.fields))fields=value.fields;}catch{}return {item,fields};});
  return ANALYSIS_SECTIONS.map(([key,title,description])=>{
    const rows=parsed.map(({item,fields})=>analyzeRow(key,item,fields.find(f=>f.key===key)));
    const returned=rows.filter(r=>r.state==="returned"),missing=rows.length-returned.length;
    const common=textKeys.has(key)?repeatCounts(returned.map(r=>textTerms(r.textSample||"",batch?.market))):key==="specs"?repeatCounts(returned.map(r=>new Set(r.attributeNames||[]))):[];
    const range=prop=>{const values=returned.map(x=>x[prop]).filter(Number.isFinite);return values.length?{min:Math.min(...values),max:Math.max(...values)}:null;};
    return {key,title,description,rows,total:rows.length,returned:returned.length,missing,unsupported:rows.filter(r=>r.state==="unsupported").length,common,
      ...(textKeys.has(key)?{charRange:range("chars"),partRange:range("parts")}:key==="specs"?{attributeRange:range("attributeCount")}:key==="aplus_images"?{imageTotal:returned.reduce((n,x)=>n+x.imageCount,0),imageRange:range("imageCount")}:key==="top_reviews"?{reviewTotal:returned.reduce((n,x)=>n+x.reviewCount,0),ratedTotal:returned.reduce((n,x)=>n+x.rated,0),lowTotal:returned.reduce((n,x)=>n+x.low,0)}:{})};
  });
}
const ANALYSIS_STATES={pending:"等待采集",failed:"采集失败",missing:"未返回",unsupported:"数据源未确认支持"};
const rangeLabel=r=>r?r.min===r.max?String(r.min):r.min+"–"+r.max:"—";
function analysisHighlights(section){
  if(!section.returned)return "";
  const {key,common}=section;
  let highlights="";
  if(textKeys.has(key))highlights=`<span>原文字符 <strong>${rangeLabel(section.charRange)}</strong></span>`+(key==="title"?"":`<span>文本片段 <strong>${rangeLabel(section.partRange)}</strong></span>`);
  else if(key==="specs")highlights=`<span>可识别属性项 <strong>${rangeLabel(section.attributeRange)}</strong></span>`;
  else if(key==="aplus_images")highlights=`<span>图片网址合计 <strong>${section.imageTotal}</strong></span><span>每 ASIN <strong>${rangeLabel(section.imageRange)}</strong></span>`;
  else if(key==="top_reviews")highlights=`<span>评论样本 <strong>${section.reviewTotal}</strong></span><span>有效评分 <strong>${section.ratedTotal}</strong></span><span>低星（≤2） <strong>${section.lowTotal}</strong></span>`;
  return `<div class="listing-analysis-metrics">${highlights}</div>${common.length?`<div class="listing-analysis-common"><strong>${key==="specs"?"共同规格项":"重复表达（按 ASIN 去重，非搜索词）"}</strong><div>${common.map(x=>`<span>${e(x.label)} <b>${x.count}/${section.returned}</b></span>`).join("")}</div></div>`:""}`;
}
function analysisRowContent(key,row){
  if(row.state!=="returned")return `<span class="listing-analysis-unavailable">${e(ANALYSIS_STATES[row.state]||"未返回")}</span>`;
  if(textKeys.has(key))return `<div class="listing-analysis-fact">${row.chars} 个原文字符${key==="title"?"":" · "+row.parts+" 个文本片段"}${row.limited?" · 已截取统计样本":""}</div><div class="listing-analysis-copy">${e(row.preview||"空白内容")}</div>`;
  if(key==="specs")return `<div class="listing-analysis-fact">${row.attributeCount?"可识别 "+row.attributeCount+" 项规格":"未识别结构化规格项"}</div>${row.pairs.length?`<dl class="listing-analysis-specs">${row.pairs.map(x=>`<dt>${e(x.name)}</dt><dd>${e(x.value)}</dd>`).join("")}</dl>`:`<p class="listing-analysis-copy">${e(row.preview||"无可读规格")}</p>`}`;
  if(key==="aplus_images")return `<div class="listing-analysis-fact">${row.imageCount} 个 HTTPS 图片网址 · ${row.previewCount} 个可安全预览</div>${row.previews.length?`<div class="listing-analysis-images">${row.previews.map((url,i)=>`<a href="${e(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"><img src="${e(url)}" loading="lazy" referrerpolicy="no-referrer" alt="A+ 图片 ${i+1}"></a>`).join("")}</div>`:""}${row.imageCount>row.previews.length?'<small class="listing-muted">其余网址见上方竞品详情；仅预览 Amazon 官方图片域名。</small>':""}`;
  if(key==="top_reviews"){
    const stars=row.rated?` · 样本均分 ${row.mean.toFixed(2)}/5`:" · 评分未返回";
    return `<div class="listing-analysis-fact">${row.recognized?row.reviewCount+" 条样本 · "+row.rated+" 条有效评分"+stars:"评论格式未识别"}</div>${row.rated?`<div class="listing-rating-bar" aria-label="高星 ${row.high} 条，中间星级 ${row.middle} 条，低星 ${row.low} 条"><span class="listing-rating-high" style="flex:${row.high}"></span><span class="listing-rating-mid" style="flex:${row.middle}"></span><span class="listing-rating-low" style="flex:${row.low}"></span></div><div class="listing-analysis-rating-label">4–5 星 ${row.high} · &gt;2 且 &lt;4 星 ${row.middle} · 1–2 星 ${row.low}</div>`:""}${row.excerpts.length?`<div class="listing-analysis-review"><strong>${row.lowSample?"低星原文摘录":"评论原文摘录"}</strong>${row.excerpts.map(r=>`<p>${r.rating!==null?`<small>${r.rating} 星</small> `:""}${e(r.text)}</p>`).join("")}</div>`:""}`;
  }
  return "";
}
function renderListingAnalysis(items,batch){
  const sections=buildListingAnalysis(items,batch);
  const qaNote="当前 Apify Actor 未确认支持 QA；没有实际问答数据时不生成问答结论。";
  return `<section class="listing-analysis" aria-labelledby="listing-analysis-heading"><div class="listing-analysis-heading"><div><h3 id="listing-analysis-heading">竞品内容分析</h3><p>${batch?e(batch.market)+" · 当前采集批次 · "+items.length+" 个竞品":"采集完成后自动生成逐项对比"}</p></div></div><nav class="listing-analysis-nav" aria-label="分析板块">${sections.map(s=>`<a href="#listing-analysis-${s.key}">${e(s.title.replace("分析",""))}</a>`).join("")}</nav><div class="listing-analysis-grid ${items.length?"":"listing-analysis-empty"}">${sections.map(s=>`<section class="card listing-analysis-card" id="listing-analysis-${s.key}" data-analysis-key="${s.key}"><header><h3>${e(s.title)}</h3><span class="listing-analysis-coverage ${s.returned?"covered":""}">${items.length?`已返回 ${s.returned}/${s.total}`:s.key==="qa"?"数据源待确认":"待采集"} </span></header><p class="listing-analysis-description">${e(s.description)}</p>${s.key==="qa"&&!s.returned?`<div class="listing-analysis-notice">${qaNote}</div>`:""}${analysisHighlights(s)}${s.rows.length?`<div class="listing-analysis-scroll"><table><thead><tr><th>ASIN</th><th>采集证据 / 对比</th></tr></thead><tbody>${s.rows.map(row=>`<tr><td><strong>${e(row.asin)}</strong></td><td>${analysisRowContent(s.key,row)}</td></tr>`).join("")}</tbody></table></div>`:(s.key==="qa"?"":'<div class="listing-analysis-no-data">暂无竞品数据</div>')}${s.key==="aplus_images"&&s.returned?'<p class="listing-analysis-foot">仅比较实际返回的网址和图片数量；不推断图片中的卖点或视觉质量。</p>':s.key==="top_reviews"&&s.returned?'<p class="listing-analysis-foot">仅统计公开页返回的评论样本，不代表全部评论或商品整体星级。</p>':""}</section>`).join("")}</div></section>`;
}

export function renderListingWorkspace(data,notice=""){
  const {config,batches,batch,items,busy,busyId}=data;
  const isActive=active(batch);
  const formDisabled=!config||busy;
  const rows=items.map(item=>{
    let value=null;try{value=JSON.parse(item.data_json||"null");}catch{}
    const field=k=>value?.fields?.find(f=>f.key===k);
    const state=item.status==="returned"?"已返回":item.status==="pending"?"等待采集":"未获取";
    return `<tr><td class="listing-ID"><strong>${e(item.asin)}</strong><small>${e(batch.market)} · ${e(state)}</small>${value?.scrapedAt?`<small>${e(value.scrapedAt)}</small>`:""}${item.error_note?`<small class="listing-error">${e(item.error_note)}</small>`:""}</td>${cells.map(([key])=>"<td>"+contentCell(field(key))+"</td>").join("")}</tr>`;
  }).join("");
  const received=items.filter(x=>x.status==="returned").length;
  const failed=items.filter(x=>x.status==="failed").length;
  const opts=Object.entries(APIFY_MARKETS).map(([k,v])=>`<option value="${k}" ${(data.formInput?.market||batch?.market||"US")===k?"selected":""}>${k} · amazon.${v}</option>`).join("");
  const history=batches.length?`<form method="get" action="${APIFY_LISTING_PATH}" class="listing-history"><label>采集批次<select name="batch">${batches.map(b=>`<option value="${e(b.id)}" ${b.id===batch?.id?"selected":""}>${e(stamp(b.created_at))} · ${e(b.market)} · ${e(labels[b.status]||b.status)}</option>`).join("")}</select></label><button type="submit">查看</button></form>`:"";
  const error=notice||data.error;
  return `<style>
  .listing-page{display:grid;gap:16px;min-width:0;font-size:14px}.listing-page h2,.listing-page h3{margin:0 0 12px}.listing-head{display:flex;justify-content:space-between;gap:12px;align-items:start}.listing-head p{margin:4px 0;color:#66758c}.listing-form{display:grid;grid-template-columns:minmax(220px,1fr) minmax(170px,230px);gap:14px;align-items:start}.listing-form textarea{width:100%;resize:vertical;min-height:104px;box-sizing:border-box;border:1px solid #c9d6e5;border-radius:6px;padding:10px;font:inherit}.listing-form label,.listing-history label{font-weight:600;display:block}.listing-form select,.listing-history select{display:block;max-width:100%;min-width:145px;padding:8px;border:1px solid #c9d6e5;border-radius:5px;background:white;margin-top:5px}.listing-actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.listing-actions button{padding:9px 14px;background:#234e86;color:white;border:0;border-radius:5px;font-weight:650;cursor:pointer}.listing-actions button:disabled{background:#a3afbc;cursor:not-allowed}.listing-summary{display:grid;grid-template-columns:repeat(3,minmax(95px,1fr));gap:10px;margin:12px 0}.listing-stat{background:#f4f7fb;border:1px solid #dfe7f2;border-radius:7px;padding:12px}.listing-stat strong{font-size:22px;display:block;color:#243f60}.listing-history{display:flex;gap:8px;align-items:end}.listing-table{overflow-x:auto;border:1px solid #dbe4ef;border-radius:7px;width:100%}.listing-table table{border-collapse:collapse;width:max-content;min-width:100%;font-size:13px;background:white}.listing-table th,.listing-table td{border-bottom:1px solid #e1e8f0;border-right:1px solid #e1e8f0;padding:11px;vertical-align:top;width:230px;max-width:320px;text-align:left;overflow-wrap:anywhere}.listing-table th{background:#f3f6fa;font-weight:650;position:sticky;top:0}.listing-table th:first-child,.listing-ID{position:sticky;left:0;background:#f8faff;width:150px;z-index:1}.listing-ID small{display:block;margin-top:5px}.listing-table pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:380px;overflow:auto;font:inherit;font-size:12px;background:#f5f8fc;padding:8px;border-radius:4px}.listing-table summary{cursor:pointer;color:#244c80}.listing-muted{color:#738299}.listing-error{color:#af4545}.listing-badge{font-weight:600;color:#185f44;background:#eaf6ef;padding:5px 10px;border-radius:5px}.listing-badge.pending{color:#98600e;background:#fff6df}@media(max-width:750px){.listing-form{grid-template-columns:1fr}.listing-head{flex-wrap:wrap}.listing-summary{grid-template-columns:repeat(3,1fr)}}
  .listing-analysis{min-width:0;display:grid;gap:12px;margin:0;scroll-margin-top:110px}
  .listing-analysis-heading{display:flex;align-items:end;justify-content:space-between;gap:12px;padding:3px 2px 0}
  .listing-analysis-heading h3{font-size:17px;color:#223d5c;margin:0 0 4px}
  .listing-analysis-heading p{font-size:12px;color:#65768c;margin:0}
  .listing-analysis-nav{display:flex;gap:8px;flex-wrap:wrap;padding:9px 12px;background:#fff;border:1px solid #dfe7f0;border-radius:8px}
  .listing-analysis-nav a{font-size:12px;color:#34577e;text-decoration:none;background:#f4f7fb;border:1px solid #e0e8f2;padding:6px 10px;border-radius:5px;white-space:nowrap}
  .listing-analysis-nav a:hover{background:#e7f0fc;border-color:#b6cce9}
  .listing-analysis-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start;min-width:0}
  .listing-analysis-grid.listing-analysis-empty{grid-template-columns:repeat(3,minmax(0,1fr));align-items:stretch}
  .listing-analysis-card{min-width:0;margin:0;scroll-margin-top:110px;overflow:hidden;display:flex;flex-direction:column;gap:10px}
  .listing-analysis-card header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .listing-analysis-card header h3{margin:0;font-size:15px;line-height:1.4;color:#1d3554}
  .listing-analysis-coverage{font-size:11px;font-weight:650;white-space:nowrap;border:1px solid #e3e9ef;background:#f3f6f9;color:#69788b;border-radius:5px;padding:4px 7px}
  .listing-analysis-coverage.covered{background:#e9f6ed;border-color:#cce8d5;color:#226c44}
  .listing-analysis-description,.listing-analysis-foot{font-size:12px;color:#64748b;line-height:1.6;margin:0}
  .listing-analysis-no-data{min-height:52px;display:flex;align-items:center;justify-content:center;border:1px dashed #dce5ef;background:#f9fbfd;border-radius:7px;color:#8593a4;font-size:12px}
  .listing-analysis-notice{padding:10px 12px;border:1px solid #eeddb3;background:#fffaf0;color:#8f691e;border-radius:6px;font-size:12px;line-height:1.55}
  .listing-analysis-metrics{display:flex;align-items:stretch;flex-wrap:wrap;gap:7px}
  .listing-analysis-metrics>span{display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid #dfebf4;background:#f4f8fc;border-radius:6px;color:#5a6f86;font-size:11px}
  .listing-analysis-metrics strong{font-size:14px;color:#23486d;font-variant-numeric:tabular-nums}
  .listing-analysis-common{display:grid;gap:6px;font-size:12px;color:#486078}
  .listing-analysis-common>div{display:flex;gap:6px;flex-wrap:wrap}
  .listing-analysis-common>div span{border-radius:5px;padding:4px 7px;background:#f1f6fb;color:#3b587a;line-height:1.4;overflow-wrap:anywhere;max-width:100%}
  .listing-analysis-common b{font-size:10px;margin-left:4px;color:#6a829a;font-variant-numeric:tabular-nums}
  .listing-analysis-scroll{max-height:400px;overflow:auto;min-width:0;border:1px solid #e0e7ef;background:#fff;border-radius:7px}
  .listing-analysis-scroll table{border-collapse:collapse;width:100%;table-layout:fixed;margin:0;font-size:12px}
  .listing-analysis-scroll th{position:sticky;top:0;z-index:1;background:#f2f6fa;color:#526b84;font-size:11px;font-weight:650;text-align:left;padding:9px 10px;border-bottom:1px solid #e0e7ef}
  .listing-analysis-scroll th:first-child{width:116px}
  .listing-analysis-scroll td{vertical-align:top;padding:10px;border-bottom:1px solid #e8edf3;text-align:left;overflow-wrap:anywhere;line-height:1.45}
  .listing-analysis-scroll tr:last-child td{border-bottom:0}
  .listing-analysis-scroll td:first-child{background:#fafcfe;color:#375675;white-space:nowrap}
  .listing-analysis-fact{font-weight:650;color:#24496b;font-size:12px;margin-bottom:5px}
  .listing-analysis-copy{white-space:pre-wrap;color:#405268;line-height:1.5;margin:0;font-size:12px;overflow-wrap:anywhere}
  .listing-analysis-unavailable{font-size:11px;color:#8593a4}
  .listing-analysis-specs{display:grid;grid-template-columns:minmax(0,110px) minmax(0,1fr);gap:4px 8px;margin:0;font-size:12px}
  .listing-analysis-specs dt{color:#68788b;overflow-wrap:anywhere}
  .listing-analysis-specs dd{margin:0;color:#30485f;overflow-wrap:anywhere}
  .listing-analysis-images{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:7px 0}
  .listing-analysis-images a{display:flex;aspect-ratio:4/3;background:#f5f7fa;border:1px solid #e4ebf3;align-items:center;justify-content:center;border-radius:5px;overflow:hidden}
  .listing-analysis-images img{width:100%;height:100%;object-fit:contain}
  .listing-rating-bar{display:flex;gap:2px;height:7px;border-radius:4px;overflow:hidden;background:#edf1f5;margin:7px 0 4px}
  .listing-rating-high{background:#4f9e7a}.listing-rating-mid{background:#d9b35a}.listing-rating-low{background:#d56d6d}
  .listing-analysis-rating-label{font-size:10px;color:#65778b}
  .listing-analysis-review{margin-top:8px;padding:7px 9px;background:#f7f9fc;border-radius:5px;color:#405870;font-size:11px}
  .listing-analysis-review strong{font-size:11px}.listing-analysis-review p{margin:5px 0 0;line-height:1.5;overflow-wrap:anywhere}.listing-analysis-review small{font-weight:650;color:#a36532}
  @media(max-width:1050px){.listing-analysis-grid.listing-analysis-empty{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media(max-width:780px){.listing-analysis-grid,.listing-analysis-grid.listing-analysis-empty{grid-template-columns:minmax(0,1fr)}.listing-analysis-scroll th:first-child{width:100px}}
  </style><div class="listing-page"><section class="card"><div class="listing-head"><div><h2>Listing 优化 · 竞品商品详情</h2><p>批量输入竞品 ASIN，获取公开商品详情并按 ASIN 对照。</p></div></div>${error?`<p class="listing-error" role="alert">${e(error)}</p>`:""}
  <form method="post" action="${APIFY_LISTING_PATH}" class="listing-form"><input type="hidden" name="action" value="start">
  <label>竞品 ASIN（最多 ${APIFY_BATCH_MAX} 个）<textarea name="asins" required maxlength="3000" placeholder="一行一个，也可以用逗号、空格分隔" ${formDisabled?"disabled":""}>${e(data.formInput?.asins||"")}</textarea><small class="listing-muted">自动去重；同一批次使用同一个站点。</small></label>
  <div><label>亚马逊站点<select name="market" ${formDisabled?"disabled":""}>${opts}</select></label>${!config?`<p class="listing-muted">尚未接入数据源，<a href="/integrations/connections">请先完成软件接入</a>。</p>`:""}<p class="listing-muted">批次费用上限 = ASIN 数量 × $0.01，最多 $0.50；仅手动启动。</p><div class="listing-actions"><button type="submit" ${formDisabled?"disabled":""}>批量获取商品详情</button></div>${busy?`<p class="listing-muted"><a href="${APIFY_LISTING_PATH}?batch=${e(busyId)}">已有采集任务运行中，查看进度</a></p>`:""}</div></form>
  </section><section class="card"><div class="listing-head"><div><h3>竞品详情表格</h3><p>每个 ASIN 一行；实际返回值可展开查看。</p></div>${history}</div>${batch?`<div class="listing-head"><span class="listing-badge ${isActive?"pending":""}">${e(labels[batch.status]||batch.status)}</span><small>费用上限 $${Number(batch.charge_limit).toFixed(2)}${batch.actual_cost===null?" · 实际费用待确认":" · 上游报告消耗 $"+Number(batch.actual_cost).toFixed(4)}</small></div><div class="listing-summary"><div class="listing-stat"><strong>${items.length}</strong>已输入 ASIN</div><div class="listing-stat"><strong>${received}</strong>返回成功</div><div class="listing-stat"><strong>${failed}</strong>未获取</div></div>${batch.error_note?`<p class="listing-error">${e(batch.error_note)}</p>`:""}<div class="listing-table"><table><thead><tr><th>竞品 ASIN</th>${cells.map(([,label])=>"<th>"+e(label)+"</th>").join("")}</tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="listing-muted">尚未提交竞品 ASIN。</p>'}</section>${renderListingAnalysis(items,batch)}</div>`;
}
