import { SCOPE_SQL, selfArgs, allRows, oneRow, runDb, normalizeKeyword, addKeywordHistory, bumpScopeVersion, isDateStr } from "./keywords_core.mjs";
import { icConnectionCreds, icMcpOpen, recordRun } from "./integration_core.mjs";
import { sifTransportConfig } from "./sif_mcp.mjs";

export const PARENT_KEYWORD_TAB = "parent-library";
const TOOL = "market_assess_keyword_promotion";
const US = "ATVPDKIKX0DER";
export const PARENT_KEYWORD_PAGE_SIZES = [20,50,100];
const MAX_PAGE = 100;
const SIF_BATCH_SIZE = 20;
const SORTABLE = new Set(["keyword","searchVolume","clicks","cpa"]);
export function parentKeywordView(params) {
  const size=Number(params.get("pksize"));
  const page=Number(params.get("pkpage"));
  const sort=params.get("pksort")||"";
  return {pkq:String(params.get("pkq")||"").slice(0,160),pksort:SORTABLE.has(sort)?sort:"",pkdir:params.get("pkdir")==="asc"?"asc":"desc",pksize:PARENT_KEYWORD_PAGE_SIZES.includes(size)?size:20,pkpage:Number.isSafeInteger(page)&&page>0?page:1};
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
    form.addEventListener("submit",event=>{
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
  return allRows(db,`SELECT k.*,s.metrics_json,s.fetched_at,s.attempted_at,s.status AS market_status,s.error AS market_error FROM kw_keywords k LEFT JOIN kw_parent_market_snapshots s ON s.keyword_id=k.id AND s.owner_id=k.owner_id WHERE ${qualified} AND k.archived=0 ORDER BY k.created_at DESC,k.id`,...selfArgs(owner,scope));
}
const numeric=(v,integer=false)=>{
  if(typeof v!=="number"&&typeof v!=="string")return null;
  if(typeof v==="string"&&!/^\d+(?:\.\d+)?$/.test(v.trim()))return null;
  const n=Number(v);return Number.isFinite(n)&&n>=0&&(!integer||Number.isInteger(n))?n:null;
};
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
    if(metrics.searchVolume!==null||metrics.clicks!==null||metrics.cpa!==null)out.set(key,metrics);
  }
  return out;
}
async function refresh({db,owner,scope,master,ids,open=icMcpOpen}){
  if(scope.marketplaceId!==US)return "当前仅支持美国站 SIF 查询。";
  const rows=await loadParentKeywords(db,owner,scope);
  const chosen=rows.filter(r=>ids.includes(r.id));
  if(!ids.length||ids.length>MAX_PAGE||chosen.length!==ids.length)return "请选择当前父体词库内的 1–100 个有效关键词。";
  const connRows=await allRows(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
    AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
    AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
    AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`,owner,scope.customerId,scope.customerId,TOOL);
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
    let values=new Map(),batchUpdated=0;
    try{
      if(client){
        const data=await client.call(TOOL,{keywords:words,country:"US",returnFields:["currency","assessments[].keyword","assessments[].supporting_signals.search_volume_t7","assessments[].supporting_signals.clicks_week","assessments[].supporting_signals.ctr_data_period","assessments[].supporting_signals.cpa_fixed_exact"]});
        values=normalizeKeywordMarket(data,words);
      }
    }catch{}
    const writes=batch.map(row=>{
      const value=values.get(row.normalized_key);
      if(value){
        batchUpdated++;
        return db.prepare(`INSERT INTO kw_parent_market_snapshots(keyword_id,owner_id,metrics_json,fetched_at,attempted_at,status,error) VALUES(?,?,?,unixepoch(),unixepoch(),'partial','部分指标待验证') ON CONFLICT(keyword_id) DO UPDATE SET metrics_json=excluded.metrics_json,fetched_at=unixepoch(),attempted_at=unixepoch(),status='partial',error=excluded.error WHERE owner_id=excluded.owner_id`).bind(row.id,owner,JSON.stringify(value));
      }
      return db.prepare(`INSERT INTO kw_parent_market_snapshots(keyword_id,owner_id,attempted_at,status,error) VALUES(?,?,unixepoch(),'error','未取得目标词有效数据，保留上次快照') ON CONFLICT(keyword_id) DO UPDATE SET attempted_at=unixepoch(),status='error',error=excluded.error WHERE owner_id=excluded.owner_id`).bind(row.id,owner);
    });
    if(typeof db.batch==="function")await db.batch(writes);
    else for(const statement of writes)await statement.run();
    updated+=batchUpdated;
    await recordRun(db,owner,{connectionId:conn.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p05.parent_keyword_refresh",status:batchUpdated?"partial":"error",durationMs:Date.now()-start,requestSummary:{keywords:words},responseSummary:{updated:batchUpdated},validObjects:batchUpdated,expectedObjects:batch.length,fieldsComplete:0}).catch(()=>{});
  }
  return `SIF 更新完成：${updated} 个取得部分数据，${chosen.length-updated} 个未取得有效数据。`;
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
    return result(await refresh({db,owner,scope:parent,master,ids,open}));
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
  const filters={pkq:search,pksort:other.pksort,pkdir:other.pkdir,pksize:pageSize};
  let filtered=rows.filter(r=>r.keyword.toLowerCase().includes(search.toLowerCase())).map(r=>{let m={};try{m=JSON.parse(r.metrics_json||"{}")}catch{}return {...r,m}});
  const columns=[["keyword","关键词"],["searchVolume","搜索量"],["clicks","点击量"],["purchases","购买量"],["cvr","点击转化率"],["bid","建议竞价"],["cpa","CPA"],["price","产品均价"],["acos","ACOS"],["topCvr","ABA Top3 单变体点击转化率"],["topShare","ABA Top3 集中度"]];
  const sortable=SORTABLE;
  const sort=sortable.has(filters.pksort)?filters.pksort:"";
  const dir=filters.pkdir==="asc"?1:-1;
  if(sort)filtered.sort((a,b)=>{if(sort==="keyword")return dir*a.keyword.localeCompare(b.keyword);const x=a.m[sort],y=b.m[sort];return x==null?y==null?0:1:y==null?-1:dir*(x-y)});
  const totalPages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const page=Math.max(1,Math.min(totalPages,view.pkpage));
  const visible=filtered.slice((page-1)*pageSize,page*pageSize);
  const formAction=e(href());
  const viewFields=Object.entries({...filters,pkpage:page}).map(([key,value])=>`<input type="hidden" name="${e(key)}" value="${e(value)}">`).join("");
  const sizeLinks=PARENT_KEYWORD_PAGE_SIZES.map(size=>`<a href="${e(href({...filters,pksize:size,pkpage:1}))}"${size===pageSize?' aria-current="true" class="pkw-size-active"':""}>${size}</a>`).join("");
  const identityFields=`<input type="hidden" name="store" value="${e(product.storeId)}"><input type="hidden" name="asin" value="${e(product.asin)}"><input type="hidden" name="sku" value="${e(product.sku)}">`;
  const fmt=(v,prefix="")=>typeof v==="number"&&Number.isFinite(v)?prefix+v.toLocaleString("en-US",{maximumFractionDigits:2}):"—";
  const sortHeader=(k,label)=>`<a href="${e(href({...filters,pksort:k,pkdir:sort===k&&dir===-1?"asc":"desc"}))}">${e(label)} <span>${sort===k?(dir===1?"↑":"↓"):"↕"}</span></a>`;
  const rowHtml=visible.map((r,i)=>`<tr><td class="pkw-check"><input type="checkbox" name="ids" form="pkw-selected-form" value="${e(r.id)}" data-pkw-select-row aria-label="选择关键词 ${e(r.keyword)}"></td><td class="pkw-index">${(page-1)*pageSize+i+1}</td><td class="pkw-word"><strong>${e(r.keyword)}</strong><small>${e(r.m.period||"未获取统计周")}</small></td><td>${fmt(r.m.searchVolume)}</td><td>${fmt(r.m.clicks)}</td><td>—</td><td>—</td><td>—</td><td>${fmt(r.m.cpa,"$")}</td><td>—</td><td>—</td><td>—</td><td>—</td><td><span class="pkw-state ${r.market_status==="error"?"err":r.market_status==="partial"?"ok":""}">${r.market_status==="error"?"更新失败":r.market_status==="partial"?"部分已获取":"待更新"}</span>${r.fetched_at?`<small>${e(new Date(r.fetched_at*1000).toISOString().slice(0,10))} 更新</small>`:""}</td><td><div class="pkw-row-actions"><form method="post" action="${formAction}" data-pkw-refresh>${viewFields}<input type="hidden" name="action" value="parent_keyword_refresh"><input type="hidden" name="ids" value="${e(r.id)}"><button type="submit" class="pkw-link">更新</button></form><form method="post" action="${formAction}" data-pkw-delete-single data-word="${e(r.keyword)}">${viewFields}<input type="hidden" name="action" value="parent_keyword_remove"><input type="hidden" name="confirmed" value=""><input type="hidden" name="id" value="${e(r.id)}"><button type="submit" class="pkw-link pkw-remove">删除</button></form></div></td></tr>`).join("");
  return `<div class="pkw-workspace" id="parent-keyword-library">
  <section class="pkw-card pkw-entry"><div class="pkw-head"><div><h2>关键词库</h2><div class="pkw-sub">父 ASIN <strong>${e(parent.asin)}</strong> <span>同父体共享</span> · 美国站</div></div><a class="pkw-link" href="${e(productHref(product,"/products/keyword-library",{archive:1,tab:"parent-keywords"}))}#w05-drawer">查看父体词库档案</a></div>
  <form method="post" action="${formAction}" class="pkw-add">${viewFields}<input type="hidden" name="action" value="parent_keyword_add"><label for="pk-input">输入关键词</label><div class="pkw-input-row"><textarea required maxlength="10000" rows="3" name="keywords" id="pk-input" placeholder="输入关键词，一行一个；支持批量粘贴"></textarea><button type="submit" class="pkw-primary">＋ 添加关键词</button></div><small>每次最多 50 个，支持换行、逗号、分号分隔；重复词自动跳过。</small></form>
  ${q.get("pk_notice")?`<p class="pkw-alert" role="status">${e(q.get("pk_notice"))}</p>`:""}${q.get("error")?`<p class="pkw-alert err" role="alert">${e(q.get("error"))}</p>`:""}</section>
  <section class="pkw-card pkw-table-card"><div class="pkw-head"><div><h2>全部关键词 <span class="pkw-count">${rows.length}</span></h2><p class="pkw-sub">市场指标 · SIF 最新可用统计周</p></div><div class="pkw-tools"><form method="get" action="/products/keyword-library">${identityFields}<input type="hidden" name="pksize" value="${pageSize}"><input type="hidden" name="pksort" value="${e(filters.pksort)}"><input type="hidden" name="pkdir" value="${e(filters.pkdir)}"><input name="pkq" aria-label="搜索关键词" placeholder="搜索关键词" value="${e(search)}"><button type="submit" class="pkw-secondary">搜索</button></form><form method="post" action="${formAction}" data-pkw-refresh>${viewFields}<input type="hidden" name="action" value="parent_keyword_refresh">${visible.map(r=>`<input type="hidden" name="ids" value="${e(r.id)}">`).join("")}<button type="submit" class="pkw-primary" ${visible.length?"":"disabled"}>↻ 一键更新本页</button></form></div></div>
  <div class="pkw-selection"><div class="pkw-selection-status" aria-live="polite">已选 <strong data-pkw-selected-count>0</strong> / ${visible.length} 条 <span>· 全选仅当前页</span></div><div class="pkw-selection-tools"><div class="pkw-pagination"><nav aria-label="顶部每页条数"><span>每页</span>${sizeLinks}<span>条</span></nav></div><form id="pkw-selected-form" method="post" action="${formAction}" data-pkw-refresh>${viewFields}<input type="hidden" name="action" value="parent_keyword_refresh"><input type="hidden" name="confirmed" value=""><button data-pkw-update-selected type="submit" class="pkw-secondary" disabled>更新选中</button><button data-pkw-delete-selected type="submit" class="pkw-danger" disabled>删除选中</button></form><form method="post" action="${formAction}" data-pkw-delete-all data-parent="${e(parent.asin)}" data-total="${rows.length}">${viewFields}<input type="hidden" name="action" value="parent_keyword_delete_all"><input type="hidden" name="confirmed" value=""><input type="hidden" name="expected_count" value="${rows.length}"><input type="hidden" name="expected_set" value="${activeSet}"><button type="submit" class="pkw-danger" ${rows.length?"":"disabled"}>删除全部 (${rows.length})</button></form></div></div>
  <div class="pkw-table-wrap"><table class="pkw-table"><thead><tr><th class="pkw-check"><input type="checkbox" data-pkw-select-all aria-label="全选本页关键词" title="全选本页关键词"${visible.length?"":" disabled"}></th><th class="pkw-index">#</th>${columns.map(([k,l])=>`<th${k==="keyword"?' class="pkw-word"':""}>${sortable.has(k)?sortHeader(k,l):e(l)}</th>`).join("")}<th>数据状态</th><th>操作</th></tr></thead><tbody>${rowHtml||`<tr><td colspan="15" class="pkw-empty">${search?"没有匹配的关键词":"还没有关键词，请先在上方录入。"}</td></tr>`}</tbody></table></div>
  <div class="pkw-foot"><small>“—”为缺失或尚未核实口径。搜索量、点击量为 SIF 统计周市场数据，CPA 为固定精准估算；不代表自身广告实绩。刷新按每批最多 20 词请求 SIF，可能消耗 SIF 额度。</small><div class="pkw-pagination"><span>共 ${filtered.length} 条 · ${visible.length?(page-1)*pageSize+1:0}–${Math.min(page*pageSize,filtered.length)} 条</span><nav aria-label="底部每页条数"><span>每页</span>${sizeLinks}<span>条</span></nav><nav aria-label="关键词库分页">${page>1?`<a href="${e(href({...filters,pkpage:page-1}))}">上一页</a>`:'<span class="pkw-page-disabled">上一页</span>'}<span>${page} / ${totalPages}</span>${page<totalPages?`<a href="${e(href({...filters,pkpage:page+1}))}">下一页</a>`:'<span class="pkw-page-disabled">下一页</span>'}</nav></div></div></section></div>`;
}
export const PARENT_KEYWORD_CSS=`
.pkw-workspace{display:grid;gap:14px;min-width:0}.pkw-card{background:white;border:1px solid #e1e7ef;border-radius:12px;padding:17px 20px;box-shadow:0 2px 8px #24365308;min-width:0}.pkw-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}.pkw-head h2,.pkw-card h3{margin:0 0 6px;color:#17283f;font-size:19px;font-weight:650}.pkw-sub{font-size:12px;color:#65758a;margin:0}.pkw-sub span{color:#1b56b1;background:#edf4ff;border-radius:5px;padding:3px 7px;margin:0 5px}.pkw-add label{display:block;font-weight:600;color:#344357;margin-bottom:6px}.pkw-input-row{display:flex;gap:10px;align-items:stretch}.pkw-input-row textarea{resize:vertical;flex:1;min-width:0;border:1px solid #cbd6e5;border-radius:8px;padding:11px 12px;font:inherit;background:#fbfcfe;line-height:1.65}.pkw-add small,.pkw-foot small{display:block;color:#718096;font-size:12px;margin-top:8px}.pkw-primary,.pkw-secondary{border:0;border-radius:7px;padding:9px 15px;white-space:nowrap;font:inherit;font-weight:600;cursor:pointer}.pkw-primary{background:#285acb;color:white}.pkw-primary:hover{background:#214eae}.pkw-primary:disabled,.pkw-secondary:disabled{background:#aab9cd;cursor:not-allowed}.pkw-secondary{background:#f0f4fa;color:#344966}.pkw-link{color:#245db7;border:0;background:transparent;font:inherit;cursor:pointer;padding:0;text-decoration:none}.pkw-tools,.pkw-tools form{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0}.pkw-tools input{border:1px solid #d6e0ec;border-radius:7px;padding:8px;max-width:190px}.pkw-count{font-size:14px;font-weight:500;color:#285acb;background:#edf3ff;border-radius:20px;padding:2px 10px;vertical-align:middle}.pkw-table-card{padding-bottom:12px}.pkw-table-wrap{overflow:auto;border:1px solid #e5ebf3;border-radius:9px;max-width:100%}.pkw-table{border-collapse:separate;border-spacing:0;width:100%;min-width:1420px;font-size:13px;color:#26354a;font-variant-numeric:tabular-nums}.pkw-table th,.pkw-table td{padding:12px 10px;text-align:right;vertical-align:middle;white-space:nowrap;border-bottom:1px solid #edf1f6}.pkw-table th{background:#f5f7fa;color:#64748b;font-weight:600;font-size:12px;white-space:normal;min-width:76px}.pkw-table th a{color:inherit;text-decoration:none}.pkw-table th span{color:#8fa0b4}.pkw-table th.pkw-word,.pkw-table td.pkw-word{text-align:left;position:sticky;left:80px;z-index:1;background:#fff;min-width:180px;max-width:250px;white-space:normal;overflow-wrap:anywhere;box-shadow:4px 0 6px #182b4510}.pkw-table th.pkw-word{background:#f5f7fa}.pkw-table .pkw-check,.pkw-table .pkw-index{text-align:center;width:40px;min-width:40px;max-width:40px;padding:8px 4px;box-sizing:border-box;position:sticky;z-index:2;background:#fff}.pkw-table .pkw-check{left:0}.pkw-table .pkw-index{left:40px}.pkw-table th.pkw-check,.pkw-table th.pkw-index{background:#f5f7fa}.pkw-table .pkw-check input{width:16px;height:16px;margin:0;padding:0;accent-color:#285acb;cursor:pointer;vertical-align:middle}.pkw-table tr:hover td{background:#f7faff}.pkw-table td small{display:block;font-size:11px;color:#8090a4;margin-top:4px}.pkw-table td:last-child{white-space:nowrap}.pkw-state{display:inline-block;border-radius:12px;background:#eef2f7;color:#67778b;padding:4px 8px;font-size:11px}.pkw-state.ok{color:#14674a;background:#e6f6ed}.pkw-state.err,.pkw-alert.err{color:#a12e34;background:#fff1f0}.pkw-row-actions{display:flex;gap:9px;justify-content:flex-end}.pkw-row-actions form{margin:0}.pkw-remove{color:#b42335}.pkw-danger{border:1px solid #ecc5cb;background:#fff5f6;color:#b42335;border-radius:7px;padding:8px 12px;white-space:nowrap;font:inherit;font-weight:600;cursor:pointer}.pkw-danger:hover:not(:disabled){background:#ffe4e7}.pkw-danger:disabled{opacity:.45;cursor:not-allowed}#pkw-selected-form{display:flex;gap:8px;flex-wrap:wrap}.pkw-table .pkw-empty{text-align:center!important;padding:48px 20px;color:#8190a4}.pkw-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.pkw-foot nav{display:flex;align-items:center;gap:12px;font-size:12px}.pkw-alert{background:#eaf4ff;color:#2455a0;border-radius:7px;padding:9px 12px;margin:10px 0 0}.pkw-doc-list{display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0}.pkw-doc-list li{padding:5px 9px;border:1px solid #dfe8f5;border-radius:5px;overflow-wrap:anywhere;max-width:100%}.pkw-selection{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0 10px;border-top:1px solid #edf1f6}.pkw-selection form{margin:0}.pkw-selection-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.pkw-selection-tools .pkw-pagination{margin:0}.pkw-selection{flex-wrap:wrap}.pkw-selection-status{font-size:13px;color:#52637a}.pkw-selection-status strong{color:#2456ba}.pkw-selection-status span{font-size:12px;color:#75859a}.pkw-pagination{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:#62738a;margin-top:6px}.pkw-pagination nav{gap:5px}.pkw-pagination nav a{display:inline-block;border:1px solid #dde6f1;border-radius:5px;padding:5px 9px;text-decoration:none;color:#285acb;white-space:nowrap}.pkw-pagination nav a.pkw-size-active{border-color:#285acb;background:#eaf1ff;font-weight:600}.pkw-page-disabled{color:#a7b2c0;padding:5px 9px;white-space:nowrap}@media(max-width:660px){.pkw-card{padding:13px}.pkw-input-row{display:grid}.pkw-input-row button{justify-self:start}.pkw-tools{align-items:stretch}}
`;
