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
  </style><div class="listing-page"><section class="card"><div class="listing-head"><div><h2>Listing 优化 · 竞品商品详情</h2><p>批量输入竞品 ASIN，获取公开商品详情并按 ASIN 对照。</p></div><a href="/integrations/connections">Apify ${config?"已验证 · 管理连接":"未连接 · 前往接入"}</a></div>${error?`<p class="listing-error" role="alert">${e(error)}</p>`:""}
  <form method="post" action="${APIFY_LISTING_PATH}" class="listing-form"><input type="hidden" name="action" value="start">
  <label>竞品 ASIN（最多 ${APIFY_BATCH_MAX} 个）<textarea name="asins" required maxlength="3000" placeholder="一行一个，也可以用逗号、空格分隔" ${formDisabled?"disabled":""}>${e(data.formInput?.asins||"")}</textarea><small class="listing-muted">自动去重；同一批次使用同一个站点。</small></label>
  <div><label>亚马逊站点<select name="market" ${formDisabled?"disabled":""}>${opts}</select></label><p class="listing-muted">批次费用上限 = ASIN 数量 × $0.01，最多 $0.50；仅手动启动。</p><div class="listing-actions"><button type="submit" ${formDisabled?"disabled":""}>批量获取商品详情</button></div>${busy?`<p class="listing-muted"><a href="${APIFY_LISTING_PATH}?batch=${e(busyId)}">已有采集任务运行中，查看进度</a></p>`:""}</div></form>
  </section><section class="card"><div class="listing-head"><div><h3>竞品详情表格</h3><p>每个 ASIN 一行；实际返回值可展开查看。</p></div>${history}</div>${batch?`<div class="listing-head"><span class="listing-badge ${isActive?"pending":""}">${e(labels[batch.status]||batch.status)}</span><small>费用上限 $${Number(batch.charge_limit).toFixed(2)}${batch.actual_cost===null?" · 实际费用待确认":" · 上游报告消耗 $"+Number(batch.actual_cost).toFixed(4)}</small></div><div class="listing-summary"><div class="listing-stat"><strong>${items.length}</strong>已输入 ASIN</div><div class="listing-stat"><strong>${received}</strong>返回成功</div><div class="listing-stat"><strong>${failed}</strong>未获取</div></div>${batch.error_note?`<p class="listing-error">${e(batch.error_note)}</p>`:""}<div class="listing-table"><table><thead><tr><th>竞品 ASIN</th>${cells.map(([,label])=>"<th>"+e(label)+"</th>").join("")}</tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="listing-muted">尚未提交竞品 ASIN。</p>'}</section></div>`;
}
