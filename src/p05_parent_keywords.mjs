import { SCOPE_SQL, selfArgs, allRows, oneRow, runDb, normalizeKeyword, addKeywordHistory, bumpScopeVersion, isDateStr } from "./keywords_core.mjs";
import { icConnectionCreds, icMcpOpen, recordRun } from "./integration_core.mjs";
import { sifTransportConfig } from "./sif_mcp.mjs";

export const PARENT_KEYWORD_TAB = "parent-library";
const TOOL = "market_assess_keyword_promotion";
const US = "ATVPDKIKX0DER";
const MAX_PAGE = 20;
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
  if(!ids.length||ids.length>MAX_PAGE||chosen.length!==ids.length)return "请选择当前父体词库内的 1–20 个有效关键词。";
  const connRows=await allRows(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
    AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
    AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
    AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`,owner,scope.customerId,scope.customerId,TOOL);
  if(connRows.length!==1)return "SIF 未唯一授权或关键词评估工具不可用，请检查软件对接中心。";
  let values=new Map();const start=Date.now();
  const conn=connRows[0];const words=chosen.map(r=>r.keyword);
  try{
    const transport=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));
    const client=await open(transport.address,transport.key,16000,transport.header_name,"2025-06-18",true);
    const data=await client.call(TOOL,{keywords:words,country:"US",returnFields:["currency","assessments[].keyword","assessments[].supporting_signals.search_volume_t7","assessments[].supporting_signals.clicks_week","assessments[].supporting_signals.ctr_data_period","assessments[].supporting_signals.cpa_fixed_exact"]});
    values=normalizeKeywordMarket(data,words);
  }catch{}
  let updated=0;
  for(const row of chosen){
    const value=values.get(row.normalized_key);
    if(value){
      await runDb(db,`INSERT INTO kw_parent_market_snapshots(keyword_id,owner_id,metrics_json,fetched_at,attempted_at,status,error) VALUES(?,?,?,unixepoch(),unixepoch(),'partial','部分指标待验证') ON CONFLICT(keyword_id) DO UPDATE SET metrics_json=excluded.metrics_json,fetched_at=unixepoch(),attempted_at=unixepoch(),status='partial',error=excluded.error WHERE owner_id=excluded.owner_id`,row.id,owner,JSON.stringify(value));updated++;
    }else await runDb(db,`INSERT INTO kw_parent_market_snapshots(keyword_id,owner_id,attempted_at,status,error) VALUES(?,?,unixepoch(),'error','未取得目标词有效数据，保留上次快照') ON CONFLICT(keyword_id) DO UPDATE SET attempted_at=unixepoch(),status='error',error=excluded.error WHERE owner_id=excluded.owner_id`,row.id,owner);
  }
  await recordRun(db,owner,{connectionId:conn.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p05.parent_keyword_refresh",status:updated?"partial":"error",durationMs:Date.now()-start,requestSummary:{keywords:words},responseSummary:{updated},validObjects:updated,expectedObjects:chosen.length,fieldsComplete:0}).catch(()=>{});
  return `SIF 更新完成：${updated} 个取得部分数据，${chosen.length-updated} 个未取得有效数据。`;
}
export async function handleParentKeywordAction({db,owner,scope,product,master,form,open}){
  const parent=parentKeywordScope(scope,product);
  const result=(message,error=false)=>({params:{tab:PARENT_KEYWORD_TAB,[error?"error":"pk_notice"]:message},hash:"#parent-keyword-library"});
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
  if(action==="parent_keyword_remove"){
    const id=String(form.get("id")||"");
    const row=await oneRow(db,`SELECT * FROM kw_keywords WHERE id=? AND ${SCOPE_SQL} AND archived=0`,id,...args);
    if(!row)return result("该关键词不在当前父体词库。",true);
    await runDb(db,`UPDATE kw_keywords SET archived=1,removed_reason='父体关键词库移除',removed_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,id,...args);
    await addKeywordHistory(db,owner,parent,id,"remove","archived","0","1","父体关键词库移除（保留历史）");
    await bumpScopeVersion(db,owner,parent,"parent_keyword_remove","移除 "+row.keyword);
    return result("已移除关键词，历史记录仍保留。");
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
  const q=url.searchParams;
  const search=(q.get("pkq")||"").slice(0,160);
  const filters={pkq:search,pksort:q.get("pksort")||"",pkdir:q.get("pkdir")||""};
  let filtered=rows.filter(r=>r.keyword.toLowerCase().includes(search.toLowerCase())).map(r=>{let m={};try{m=JSON.parse(r.metrics_json||"{}")}catch{}return {...r,m}});
  const columns=[["keyword","关键词"],["searchVolume","搜索量"],["clicks","点击量"],["purchases","购买量"],["cvr","点击转化率"],["bid","建议竞价"],["cpa","CPA"],["price","产品均价"],["acos","ACOS"],["topCvr","ABA Top3 单变体点击转化率"],["topShare","ABA Top3 集中度"]];
  const sortable=new Set(["keyword","searchVolume","clicks","cpa"]);
  const sort=sortable.has(filters.pksort)?filters.pksort:"";
  const dir=filters.pkdir==="asc"?1:-1;
  if(sort)filtered.sort((a,b)=>{if(sort==="keyword")return dir*a.keyword.localeCompare(b.keyword);const x=a.m[sort],y=b.m[sort];return x==null?y==null?0:1:y==null?-1:dir*(x-y)});
  const totalPages=Math.max(1,Math.ceil(filtered.length/MAX_PAGE));
  const page=Math.max(1,Math.min(totalPages,Math.trunc(Number(q.get("pkpage"))||1)));
  const visible=filtered.slice((page-1)*MAX_PAGE,page*MAX_PAGE);
  const formAction=e(href());
  const fmt=(v,prefix="")=>typeof v==="number"&&Number.isFinite(v)?prefix+v.toLocaleString("en-US",{maximumFractionDigits:2}):"—";
  const sortHeader=(k,label)=>`<a href="${e(href({...filters,pksort:k,pkdir:sort===k&&dir===-1?"asc":"desc"}))}">${e(label)} <span>${sort===k?(dir===1?"↑":"↓"):"↕"}</span></a>`;
  const rowHtml=visible.map((r,i)=>`<tr><td>${(page-1)*MAX_PAGE+i+1}</td><td class="pkw-word"><strong>${e(r.keyword)}</strong><small>${e(r.m.period||"未获取统计周")}</small></td><td>${fmt(r.m.searchVolume)}</td><td>${fmt(r.m.clicks)}</td><td>—</td><td>—</td><td>—</td><td>${fmt(r.m.cpa,"$")}</td><td>—</td><td>—</td><td>—</td><td>—</td><td><span class="pkw-state ${r.market_status==="error"?"err":r.market_status==="partial"?"ok":""}">${r.market_status==="error"?"更新失败":r.market_status==="partial"?"部分已获取":"待更新"}</span>${r.fetched_at?`<small>${e(new Date(r.fetched_at*1000).toISOString().slice(0,10))} 更新</small>`:""}</td><td><div class="pkw-row-actions"><form method="post" action="${formAction}"><input type="hidden" name="action" value="parent_keyword_refresh"><input type="hidden" name="ids" value="${e(r.id)}"><button type="submit" class="pkw-link">更新</button></form><form method="post" action="${formAction}"><input type="hidden" name="action" value="parent_keyword_remove"><input type="hidden" name="id" value="${e(r.id)}"><button type="submit" class="pkw-link pkw-remove">移除</button></form></div></td></tr>`).join("");
  return `<div class="pkw-workspace" id="parent-keyword-library">
  <section class="pkw-card pkw-entry"><div class="pkw-head"><div><h2>关键词库</h2><div class="pkw-sub">父 ASIN <strong>${e(parent.asin)}</strong> <span>同父体共享</span> · 美国站</div></div><a class="pkw-link" href="${e(productHref(product,"/products/keyword-library",{archive:1,tab:"parent-keywords"}))}#w05-drawer">查看父体词库档案</a></div>
  <form method="post" action="${formAction}" class="pkw-add"><input type="hidden" name="action" value="parent_keyword_add"><label for="pk-input">输入关键词</label><div class="pkw-input-row"><textarea required maxlength="10000" rows="3" name="keywords" id="pk-input" placeholder="输入关键词，一行一个；支持批量粘贴"></textarea><button type="submit" class="pkw-primary">＋ 添加关键词</button></div><small>每次最多 50 个，支持换行、逗号、分号分隔；重复词自动跳过。</small></form>
  ${q.get("pk_notice")?`<p class="pkw-alert" role="status">${e(q.get("pk_notice"))}</p>`:""}${q.get("error")?`<p class="pkw-alert err" role="alert">${e(q.get("error"))}</p>`:""}</section>
  <section class="pkw-card pkw-table-card"><div class="pkw-head"><div><h2>全部关键词 <span class="pkw-count">${rows.length}</span></h2><p class="pkw-sub">市场指标 · SIF 最新可用统计周</p></div><div class="pkw-tools"><form method="get" action="/products/keyword-library"><input type="hidden" name="store" value="${e(product.storeId)}"><input type="hidden" name="asin" value="${e(product.asin)}"><input type="hidden" name="sku" value="${e(product.sku)}"><input name="pkq" aria-label="搜索关键词" placeholder="搜索关键词" value="${e(search)}"><button type="submit" class="pkw-secondary">搜索</button></form><form method="post" action="${formAction}"><input type="hidden" name="action" value="parent_keyword_refresh">${visible.map(r=>`<input type="hidden" name="ids" value="${e(r.id)}">`).join("")}<button type="submit" class="pkw-primary" ${visible.length?"":"disabled"}>↻ 一键更新本页</button></form></div></div>
  <div class="pkw-table-wrap"><table class="pkw-table"><thead><tr><th>#</th>${columns.map(([k,l])=>`<th>${sortable.has(k)?sortHeader(k,l):e(l)}</th>`).join("")}<th>数据状态</th><th>操作</th></tr></thead><tbody>${rowHtml||`<tr><td colspan="14" class="pkw-empty">${search?"没有匹配的关键词":"还没有关键词，请先在上方录入。"}</td></tr>`}</tbody></table></div>
  <div class="pkw-foot"><small>共 ${filtered.length} 个 · 每页 ${MAX_PAGE} 个 · “—”为缺失或尚未核实口径。搜索量、点击量为 SIF 统计周市场数据，CPA 为固定精准估算；不代表自身广告实绩。刷新可能消耗 SIF 额度。</small><nav>${page>1?`<a href="${e(href({...filters,pkpage:page-1}))}">上一页</a>`:""}<span>${page} / ${totalPages}</span>${page<totalPages?`<a href="${e(href({...filters,pkpage:page+1}))}">下一页</a>`:""}</nav></div></section></div>`;
}
export const PARENT_KEYWORD_CSS=`
.pkw-workspace{display:grid;gap:14px;min-width:0}.pkw-card{background:white;border:1px solid #e1e7ef;border-radius:12px;padding:17px 20px;box-shadow:0 2px 8px #24365308;min-width:0}.pkw-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}.pkw-head h2,.pkw-card h3{margin:0 0 6px;color:#17283f;font-size:19px;font-weight:650}.pkw-sub{font-size:12px;color:#65758a;margin:0}.pkw-sub span{color:#1b56b1;background:#edf4ff;border-radius:5px;padding:3px 7px;margin:0 5px}.pkw-add label{display:block;font-weight:600;color:#344357;margin-bottom:6px}.pkw-input-row{display:flex;gap:10px;align-items:stretch}.pkw-input-row textarea{resize:vertical;flex:1;min-width:0;border:1px solid #cbd6e5;border-radius:8px;padding:11px 12px;font:inherit;background:#fbfcfe;line-height:1.65}.pkw-add small,.pkw-foot small{display:block;color:#718096;font-size:12px;margin-top:8px}.pkw-primary,.pkw-secondary{border:0;border-radius:7px;padding:9px 15px;white-space:nowrap;font:inherit;font-weight:600;cursor:pointer}.pkw-primary{background:#285acb;color:white}.pkw-primary:hover{background:#214eae}.pkw-primary:disabled{background:#aab9cd;cursor:not-allowed}.pkw-secondary{background:#f0f4fa;color:#344966}.pkw-link{color:#245db7;border:0;background:transparent;font:inherit;cursor:pointer;padding:0;text-decoration:none}.pkw-tools,.pkw-tools form{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0}.pkw-tools input{border:1px solid #d6e0ec;border-radius:7px;padding:8px;max-width:190px}.pkw-count{font-size:14px;font-weight:500;color:#285acb;background:#edf3ff;border-radius:20px;padding:2px 10px;vertical-align:middle}.pkw-table-card{padding-bottom:12px}.pkw-table-wrap{overflow:auto;border:1px solid #e5ebf3;border-radius:9px;max-width:100%}.pkw-table{border-collapse:separate;border-spacing:0;width:100%;min-width:1420px;font-size:13px;color:#26354a;font-variant-numeric:tabular-nums}.pkw-table th,.pkw-table td{padding:12px 10px;text-align:right;vertical-align:middle;white-space:nowrap;border-bottom:1px solid #edf1f6}.pkw-table th{background:#f5f7fa;color:#64748b;font-weight:600;font-size:12px;white-space:normal;min-width:76px}.pkw-table th a{color:inherit;text-decoration:none}.pkw-table th span{color:#8fa0b4}.pkw-table th:nth-child(2),.pkw-table td:nth-child(2){text-align:left;position:sticky;left:0;z-index:1;background:#fff;min-width:180px;max-width:250px;white-space:normal;overflow-wrap:anywhere;box-shadow:4px 0 6px #182b4510}.pkw-table th:nth-child(2){background:#f5f7fa}.pkw-table th:first-child,.pkw-table td:first-child{text-align:center;min-width:28px}.pkw-table tr:hover td{background:#f7faff}.pkw-table td small{display:block;font-size:11px;color:#8090a4;margin-top:4px}.pkw-table td:last-child{white-space:nowrap}.pkw-state{display:inline-block;border-radius:12px;background:#eef2f7;color:#67778b;padding:4px 8px;font-size:11px}.pkw-state.ok{color:#14674a;background:#e6f6ed}.pkw-state.err,.pkw-alert.err{color:#a12e34;background:#fff1f0}.pkw-row-actions{display:flex;gap:9px;justify-content:flex-end}.pkw-row-actions form{margin:0}.pkw-remove{color:#9b5261}.pkw-table .pkw-empty{text-align:center!important;padding:48px 20px;color:#8190a4}.pkw-foot{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.pkw-foot nav{display:flex;align-items:center;gap:12px;font-size:12px}.pkw-alert{background:#eaf4ff;color:#2455a0;border-radius:7px;padding:9px 12px;margin:10px 0 0}.pkw-doc-list{display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0}.pkw-doc-list li{padding:5px 9px;border:1px solid #dfe8f5;border-radius:5px;overflow-wrap:anywhere;max-width:100%}@media(max-width:660px){.pkw-card{padding:13px}.pkw-input-row{display:grid}.pkw-input-row button{justify-self:start}.pkw-tools{align-items:stretch}}
`;
