import {icConnectionCreds, icMcpOpen, recordRun} from "./integration_core.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";

const TOOL="market_get_asin_profile";
const asinKey=v=>String(v||"").trim().toUpperCase();
const validAsin=v=>/^[A-Z0-9]{10}$/.test(v);
const clean=(v,max=240)=>typeof v==="string"?v.trim().slice(0,max):"";
const numeric=(v,min,max=Infinity,integer=false)=>{
  if(v===null||v===undefined||v===""||!["string","number"].includes(typeof v))return null;
  if(typeof v==="string"&&!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v.trim()))return null;
  const n=Number(typeof v==="string"?v.replaceAll(",",""):v);return Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isInteger(n))?n:null;
};
export function parentMarketScope(scope,product){
  const parent=asinKey(product?.parentAsin);
  // Stable parent ASIN key, independent of which child SKU or parent SKU is open.
  return validAsin(parent)?{...scope,asin:parent,sku:""}:scope;
}
export function parseCompetitorAsins(input){
  const raw=String(input||"").trim().toUpperCase();
  const entries=raw.split(/[\s,，;；、]+/).filter(Boolean);
  if(!entries.length||entries.length>20||entries.some(a=>!validAsin(a)))throw Error("请输入 1–20 个有效的 10 位竞品 ASIN，可用空格、逗号或换行分隔。");
  return [...new Set(entries)];
}
export function safeImage(v){
  try{const u=new URL(String(v||""));return u.protocol==="https:"&&!u.username&&!u.password?u.href.slice(0,1000):""}catch{return ""}
}
function normalizeRanks(value){
  if(!Array.isArray(value))return [];
  return value.slice(0,12).map(v=>{
    if(!v||typeof v!=="object")return null;
    const rank=numeric(v.rank??v.bsr??v.bsrRank??v.bsr_rank??v.ranking,1,Infinity,true);
    const category=clean(v.category_name??v.categoryName??v.catName??v.cat_name??v.category??v.name,100);
    const categoryId=clean(String(v.category_id??v.categoryId??v.catId??v.cat_id??""),80);
    return rank===null?null:{rank,category,categoryId};
  }).filter(Boolean);
}
function sifProfileData(payload){return payload?.data?.data??payload?.data??payload;}
function explicitParent(row){
  const values=[...new Set([row?.parent_asin,row?.parentAsin,row?.pasin].map(asinKey).filter(validAsin))];
  return values.length===1?values[0]:"";
}
// A parent can be expanded by SIF; an explicit child→parent field must name the requested parent.
export function normalizeSifRelationships(payload,asins){
  const d=sifProfileData(payload), out=new Map();
  if(!d||d.country&&d.country!=="US"||!Array.isArray(d.list))return out;
  for(const asin of asins){
    const exact=d.list.filter(r=>asinKey(r?.asin)===asin);
    if(exact.length>1)continue;
    const linked=d.list.some(r=>validAsin(asinKey(r?.asin))&&asinKey(r.asin)!==asin&&explicitParent(r)===asin);
    const direct=exact.length===1?explicitParent(exact[0]):"";
    if(direct&&linked&&direct!==asin)continue;
    if(direct||linked)out.set(asin,direct||asin);
  }
  const invalid=[...out].filter(([asin,parent])=>asin!==parent&&out.has(parent)&&out.get(parent)!==parent);for(const [asin] of invalid)out.delete(asin);
  return out;
}
export function competitorRelationship(comp,rows=[],profile={}){
  const asin=asinKey(comp.asin),parent=asinKey(comp.parent_asin);
  const valid=validAsin(parent),inferred=rows.some(r=>r.monitor_status!=="removed"&&asinKey(r.asin)!==asin&&asinKey(r.parent_asin)===asin);
  const conflicting=valid&&parent!==asin&&inferred||validAsin(asinKey(profile.sifParentAsin))&&valid&&asinKey(profile.sifParentAsin)!==parent;
  const type=conflicting?"关系冲突":valid&&parent!==asin?"子体":valid&&parent===asin||inferred?"父体":"待核实";
  return {type,parentAsin:valid?parent:inferred?asin:"",variationCount:numeric(profile.variationCount,0,Infinity,true)};
}
function relationCell(c,rows,profile,esc){
  const r=competitorRelationship(c,rows,profile);
  return `<strong class="mc-relation${r.type==="待核实"||r.type==="关系冲突"?" mc-muted":""}">${esc(r.type)}</strong><span class="mc-cell-sub">父 ASIN：${esc(r.parentAsin||"—")}</span><span class="mc-cell-sub">变体数：${r.variationCount===null?"—":esc(r.variationCount)}</span>${r.type==="关系冲突"&&validAsin(asinKey(profile.sifParentAsin))?`<span class="mc-cell-sub">SIF 父 ASIN：${esc(asinKey(profile.sifParentAsin))}</span>`:""}`;
}
export function normalizeSifProfiles(payload,asins){
  const d=sifProfileData(payload);
  const result=new Map();
  if(!d||d.country&&d.country!=="US"||!Array.isArray(d.list))return result;
  for(const asin of asins){
    const matches=d.list.filter(v=>asinKey(v?.asin)===asin);
    if(matches.length!==1)continue; // Never substitute an expanded child for the requested parent.
    const r=matches[0];
    const tier=typeof r.bought_in_past_month==="string"?clean(r.bought_in_past_month,40):
      numeric(r.bought_in_past_month,0,Infinity,true)!==null?String(r.bought_in_past_month):"";
    const price=numeric(r.price,0.01);
    const snapshot={variationCount:numeric(r.variation_num,0,Infinity,true),sifParentAsin:explicitParent(r),title:clean(r.title,240),image:safeImage(r.img),brand:clean(r.brand,100),price,rank:normalizeRanks(r.bsr_list),salesTier:tier,rating:numeric(r.star_rating,0,5),reviews:numeric(r.rating_num,0,Infinity,true)};
    if(snapshot.variationCount!==null||snapshot.sifParentAsin||snapshot.title||snapshot.image||snapshot.brand||price!==null||snapshot.rank.length||tier||snapshot.rating!==null||snapshot.reviews!==null)result.set(asin,snapshot);
  }
  return result;
}
const args=(owner,s)=>[owner,s.connectionName||"",s.customerId,s.storeId,s.marketplaceId||"ATVPDKIKX0DER",s.asin,s.sku];
const where="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
export async function loadCompetitorSnapshots(db,owner,scope){
  return (await db.prepare("SELECT s.* FROM market_competitor_snapshots s JOIN market_competitors c ON c.id=s.competitor_id AND c.owner_id=s.owner_id WHERE "+where.split(" AND ").map(x=>"c."+x).join(" AND ")).bind(...args(owner,scope)).all()).results||[];
}
async function saveFailure(db,owner,id,message){
  await db.prepare("INSERT INTO market_competitor_snapshots(competitor_id,owner_id,attempted_at,status,error) VALUES(?,?,unixepoch(),'error',?) ON CONFLICT(competitor_id) DO UPDATE SET attempted_at=unixepoch(),status='error',error=excluded.error WHERE owner_id=excluded.owner_id").bind(id,owner,message).run();
}
export async function refreshCompetitors({db,owner,scope,master,ids=null,ownAsins=[],open=icMcpOpen}){
  const rows=(await db.prepare("SELECT * FROM market_competitors WHERE "+where+" AND monitor_status='active' ORDER BY created_at,id").bind(...args(owner,scope)).all()).results||[];
  const subjects=ids?rows.filter(r=>ids.includes(r.id)):rows;
  if(!subjects.length)return {message:"没有监控中的竞品可更新。",updated:0,failed:0};
  if(scope.marketplaceId!=="ATVPDKIKX0DER")return {message:"SIF 基础信息工具目前仅支持美国站。",updated:0,failed:subjects.length};
  const connections=(await db.prepare(`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
    AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
    AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
    AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`).bind(owner,scope.customerId,scope.customerId,TOOL).all()).results||[];
  if(connections.length!==1)return {message:"SIF 尚未唯一授权或基础商品查询工具不可用，请在软件对接中心检查 SIF MCP。",updated:0,failed:subjects.length};
  const conn=connections[0];let client;
  try{const c=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));client=await open(c.address,c.key,16000,c.header_name,"2025-06-18",true)}catch{
    for(const comp of subjects)await saveFailure(db,owner,comp.id,"SIF 连接失败，保留上次有效数据");
    return {message:"SIF 连接失败，已保留上次有效数据。",updated:0,failed:subjects.length};
  }
  let updated=0,failed=0,partial=0;const relationshipChanges=[];const ownSet=new Set([scope.asin,...ownAsins].map(asinKey));
  for(let i=0;i<subjects.length;i+=20){
    const chunk=subjects.slice(i,i+20),asins=chunk.map(c=>c.asin),start=Date.now();
    let profiles=new Map(),relationships=new Map();
    try{
      const r=await client.call(TOOL,{asins,country:"US",returnFields:["country","list"]});
      profiles=normalizeSifProfiles(r,asins);relationships=normalizeSifRelationships(r,asins);
    }catch{}
    let batchOk=0,batchPartial=0;
    for(const comp of chunk){
      const snapshot=profiles.get(comp.asin), parent=relationships.get(comp.asin);
      // Fill only an unknown relation. Never overwrite a previously asserted or manually verified parent.
      if(parent&&!comp.parent_asin&&!ownSet.has(parent)){
        const result=await db.prepare("UPDATE market_competitors SET parent_asin=?,updated_at=unixepoch() WHERE id=? AND parent_asin='' AND monitor_status='active' AND "+where).bind(parent,comp.id,...args(owner,scope)).run();
        if(result.meta?.changes)relationshipChanges.push({id:comp.id,asin:comp.asin,parentAsin:parent});
      }
      if(snapshot&&parent)snapshot.sifParentAsin=parent;
      if(!snapshot){failed++;await saveFailure(db,owner,comp.id,parent&&comp.parent_asin&&parent!==comp.parent_asin?`SIF 父 ASIN ${parent} 与档案不一致，请核实；保留上次商品数据`:parent&&ownSet.has(parent)?"SIF 父 ASIN 属于自身档案，请核实竞品身份": "未返回目标 ASIN 的有效商品数据，保留上次有效数据");continue}
      const complete=Boolean(snapshot.brand&&snapshot.image&&snapshot.price!==null&&snapshot.rank.length&&snapshot.salesTier&&snapshot.rating!==null&&snapshot.reviews!==null);
      if(!complete){partial++;batchPartial++}
      await db.prepare("INSERT INTO market_competitor_snapshots(competitor_id,owner_id,profile_json,fetched_at,attempted_at,status,error) VALUES(?,?,?,unixepoch(),unixepoch(),?,?) ON CONFLICT(competitor_id) DO UPDATE SET profile_json=excluded.profile_json,fetched_at=unixepoch(),attempted_at=unixepoch(),status=excluded.status,error=excluded.error WHERE owner_id=excluded.owner_id").bind(comp.id,owner,JSON.stringify(snapshot),complete?"success":"partial",complete?"":"SIF 返回部分字段，缺失项未填充").run();
      await db.prepare("UPDATE market_competitors SET title=CASE WHEN ?<>'' THEN ? ELSE title END,brand=CASE WHEN ?<>'' THEN ? ELSE brand END,image_url=CASE WHEN ?<>'' THEN ? ELSE image_url END,identity_verified=1,updated_at=unixepoch() WHERE id=? AND "+where).bind(snapshot.title,snapshot.title,snapshot.brand,snapshot.brand,snapshot.image,snapshot.image,comp.id,...args(owner,scope)).run();
      updated++;batchOk++;
    }
    await recordRun(db,owner,{connectionId:conn.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p04.competitor_refresh",status:batchOk===chunk.length&&!batchPartial?"success":batchOk?"partial":"error",durationMs:Date.now()-start,requestSummary:{asins},responseSummary:{updated:batchOk,partial:batchPartial},validObjects:batchOk,expectedObjects:chunk.length,fieldsComplete:batchOk===chunk.length&&!batchPartial?1:0}).catch(()=>{});
  }
  return {message:`更新完成：${updated} 个已取得数据（其中 ${partial} 个部分缺失），${failed} 个资料未取得。${relationshipChanges.length?`已确认 ${relationshipChanges.length} 个父子关系。`:""}`,updated,failed,partial,relationshipChanges};
}

export function competitorPaging(pageValue,sizeValue,total=null){
  const size=[20,50,100].includes(Number(sizeValue))?Number(sizeValue):20;
  const raw=Number(pageValue);
  const requested=Number.isSafeInteger(raw)&&raw>0?raw:1;
  const pages=total===null?requested:Math.max(1,Math.ceil(total/size));
  const page=Math.min(requested,pages);
  return {page,size,pages,start:(page-1)*size,end:total===null?page*size:Math.min(total,page*size)};
}
// Embedded inside the existing nonce-protected product workspace script.
export function installCompetitorSelection(root){
  const workspace=root.querySelector("#mc-workspace");
  if(!workspace)return;
  const confirmDelete=(form,message,event)=>{
    const field=form.querySelector('input[name="confirm_delete"]');
    if(!field||!globalThis.confirm(message)){event.preventDefault();return false;}
    field.value="yes";
    return true;
  };
  workspace.querySelectorAll("form[data-mc-delete]").forEach(form=>{
    form.addEventListener("submit",event=>{
      if(!confirmDelete(form,form.dataset.mcDelete,event))return;
    });
  });
  const all=workspace.querySelector("[data-mc-select-all]");
  const form=workspace.querySelector("#mc-selected-form");
  if(!all||!form)return;
  const boxes=Array.from(workspace.querySelectorAll("input[data-mc-row]:not(:disabled)"));
  const count=workspace.querySelector("[data-mc-select-count]");
  const submit=form.querySelector("[data-mc-submit-selected]");
  const remove=form.querySelector("[data-mc-delete-selected]");
  const clear=workspace.querySelector("[data-mc-clear]");
  const selectedBoxes=()=>boxes.filter(box=>box.checked);
  const sync=()=>{
    const selected=selectedBoxes();
    const active=selected.filter(box=>box.dataset.mcActive==="true").length;
    all.checked=boxes.length>0&&selected.length===boxes.length;
    all.indeterminate=selected.length>0&&selected.length<boxes.length;
    all.disabled=boxes.length===0;
    count.textContent="已选 "+selected.length+" 项"+(active!==selected.length?"（"+active+" 项可更新）":"");
    submit.disabled=active===0;
    remove.disabled=selected.length===0;
    clear.disabled=selected.length===0;
    boxes.forEach(box=>box.closest("tr")?.classList.toggle("mc-selected",box.checked));
  };
  all.addEventListener("change",()=>{boxes.forEach(box=>box.checked=all.checked);sync();});
  boxes.forEach(box=>box.addEventListener("change",sync));
  clear.addEventListener("click",()=>{boxes.forEach(box=>box.checked=false);sync();});
  form.addEventListener("submit",event=>{
    const selected=selectedBoxes();
    if(!selected.length){event.preventDefault();return;}
    if(event.submitter===remove){
      confirmDelete(form,"确认删除所选 "+selected.length+" 个竞品？将从当前档案移除，历史记录保留。",event);
    }else if(event.submitter!==submit||!selected.some(box=>box.dataset.mcActive==="true"))event.preventDefault();
  });
  sync();
}

export function renderCompetitorWorkspace({competitors,snapshots,scope,product,esc,href,periodHidden,notice,error,saved,page=1,pageSize=20}){
  const rows=competitors.filter(c=>c.monitor_status!=="removed");
  const active=rows.filter(c=>c.monitor_status==="active");
  const paging=competitorPaging(page,pageSize,rows.length);
  const pageRows=rows.slice(paging.start,paging.end);
  const selectable=pageRows.length;
  const sm=new Map(snapshots.map(x=>[x.competitor_id,x]));
  const profile=c=>{try{return JSON.parse(sm.get(c.id)?.profile_json||"{}")}catch{return {}}};
  const fmt=n=>n===null||n===undefined||n===""?"—":Number(n).toLocaleString("en-US");
  const fetched=rows.map(c=>sm.get(c.id)?.fetched_at||0).reduce((a,b)=>Math.max(a,b),0);
  const prices=active.map(c=>profile(c).price).filter(n=>typeof n==="number"&&Number.isFinite(n));
  const range=prices.length?"$"+Math.min(...prices).toFixed(2)+(Math.max(...prices)!==Math.min(...prices)?" – $"+Math.max(...prices).toFixed(2):""):"—";
  const action=extra=>esc(href(extra||{}));
  const pageLink=(p,size=paging.size)=>action({mc_page:p,mc_size:size})+"#mc-list";
  const pageNumbers=[...new Set([1,paging.page-1,paging.page,paging.page+1,paging.pages].filter(n=>n>=1&&n<=paging.pages))].sort((a,b)=>a-b);
  const pagination=`<nav class="mc-paging" aria-label="竞品分页"><span class="mc-pagination-info">${rows.length?`第 ${paging.start+1}–${paging.end} 条，共 ${rows.length} 条`:"共 0 条"}</span><div class="mc-page-links">${paging.page>1?`<a href="${pageLink(paging.page-1)}" aria-label="上一页">‹ 上一页</a>`:'<span class="mc-page-disabled">‹ 上一页</span>'}${pageNumbers.map((n,i)=>`${i>0&&n>pageNumbers[i-1]+1?'<span class="mc-ellipsis">…</span>':""}${n===paging.page?`<span aria-current="page">${n}</span>`:`<a href="${pageLink(n)}" aria-label="第 ${n} 页">${n}</a>`}`).join("")}${paging.page<paging.pages?`<a href="${pageLink(paging.page+1)}" aria-label="下一页">下一页 ›</a>`:'<span class="mc-page-disabled">下一页 ›</span>'}</div><span class="mc-pagination-info">第 ${paging.page}/${paging.pages} 页</span></nav>`;
  const label=scope.sku===""?"父 ASIN":"独立 ASIN";
  return `<style>
  .p04-market .identity-body h2{font-size:18px;line-height:1.35;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;margin:3px 0}
  .p04-market .product-identity{padding:15px 18px!important;margin-bottom:12px!important}
  .p04-market .identity-body .p02-mark-fold{margin:6px 0 0}
  .p04-market .identity-body .p02-mark-fold>summary{cursor:pointer;color:#526e8c;font-size:12px}
  .mc-shell{--mc-ink:#142b45;--mc-muted:#687d94;--mc-border:#e4ebf3;display:grid;gap:16px;color:var(--mc-ink);margin:0 0 16px;font-size:14px}
  .mc-shell .mc-card{background:#fff;border:1px solid var(--mc-border);border-radius:14px;box-shadow:0 3px 16px #19354c08;padding:22px;min-width:0}
  .mc-shell h2,.mc-shell h3{margin:0;color:var(--mc-ink);font-weight:700}.mc-shell h2{font-size:23px;letter-spacing:-.4px}.mc-shell h3{font-size:17px}.mc-sub{margin:7px 0 0;color:var(--mc-muted);font-size:13px;line-height:1.5}
  .mc-top,.mc-table-head{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
  .mc-parent{display:inline-flex;gap:6px;align-items:center;background:#edf4fd;color:#275b99;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:600;white-space:nowrap}
  .mc-add{display:flex;gap:10px;align-items:stretch;margin-top:18px}.mc-add textarea{flex:1;min-height:52px;max-height:128px;resize:vertical;border:1px solid #c9d9ec;background:#f8fbff;border-radius:9px;padding:13px;outline:none;font-size:14px;min-width:0}.mc-add textarea:focus{border-color:#3677c6;box-shadow:0 0 0 3px #377ac519}
  .mc-shell button.mc-primary{background:#2464ac;color:white;border:1px solid #2464ac;box-shadow:0 3px 6px #2464ac22;border-radius:9px;font-weight:650;font-size:14px;padding:12px 20px;white-space:nowrap}.mc-shell button.mc-secondary{border:1px solid #c8d8e9;color:#285b94;background:white;border-radius:8px;padding:10px 15px;font-weight:600;white-space:nowrap}.mc-shell button:disabled{opacity:.5;cursor:not-allowed}
  .mc-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.mc-summary .mc-card{padding:16px 20px}.mc-summary span{display:block;color:var(--mc-muted);font-size:12px}.mc-summary strong{display:block;font-size:25px;margin-top:8px;font-variant-numeric:tabular-nums;line-height:1.25}.mc-summary small{color:var(--mc-muted);font-size:12px}
  .mc-list{padding:0!important;overflow:hidden}.mc-table-head{padding:20px 22px 16px}.mc-scroll{overflow:auto}.mc-table{width:100%;min-width:1090px;border-collapse:collapse;text-align:left;font-variant-numeric:tabular-nums}.mc-table th{padding:12px 14px;background:#f5f8fc;color:#577088;font-size:12px;font-weight:650;border-top:1px solid var(--mc-border);border-bottom:1px solid var(--mc-border);white-space:nowrap}.mc-table td{padding:15px 14px;border-bottom:1px solid var(--mc-border);vertical-align:middle;font-size:14px}.mc-table tbody tr:hover{background:#f9fbff}.mc-table tr:last-child td{border-bottom:none}
  .mc-product{display:flex;align-items:center;gap:12px;min-width:220px;max-width:340px}.mc-thumb{width:66px;height:66px;object-fit:contain;background:#f4f7fa;border:1px solid #e4ebf3;border-radius:9px;flex:none}.mc-placeholder{display:grid;place-items:center;color:#879bb1;font-size:11px}.mc-name{min-width:0}.mc-title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-weight:650;line-height:1.3}.mc-code{display:block;color:#5e7895;font-size:12px;margin-top:5px;font-family:monospace}.mc-cell-sub{display:block;color:var(--mc-muted);font-size:11px;line-height:1.4;margin-top:5px;max-width:140px}.mc-relation{display:block;font-size:13px;white-space:nowrap}.mc-brand{display:block;min-width:78px;max-width:150px;font-weight:600;color:var(--mc-ink);overflow-wrap:anywhere}.mc-value{font-weight:650;white-space:nowrap}.mc-muted{color:#a3b1c0}.mc-state{font-size:11px;color:#18765a;font-weight:650}.mc-state.warn{color:#ac711c}.mc-row-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.mc-row-actions a{color:#2464ac;font-weight:600;font-size:12px}.mc-row-actions button{font-size:12px;background:#fff;color:#2464ac;border:1px solid #d3e0ed;border-radius:6px;padding:6px 8px}
  .mc-empty{text-align:center;padding:48px 16px;color:var(--mc-muted);background:linear-gradient(#fff,#f9fbfe)}.mc-empty strong{display:block;color:#324f6d;font-size:17px;margin-bottom:8px}.mc-more{border:1px solid var(--mc-border);background:#fff;border-radius:12px;padding:16px 20px;margin-top:5px}.mc-more>summary{font-size:15px;color:#265d9d;font-weight:650;cursor:pointer}.mc-more .m4-page{margin-top:15px}.mc-note{padding:12px 22px;margin:0;border-top:1px solid var(--mc-border);color:var(--mc-muted);font-size:12px}
  .mc-select-col{width:60px;min-width:60px;text-align:center!important}.mc-select-col input{width:17px;height:17px;accent-color:#2464ac;cursor:pointer;vertical-align:middle}.mc-select-col input:disabled{cursor:not-allowed;opacity:.45}.mc-select-all-label{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}.mc-table tbody tr.mc-selected{background:#edf5ff}.mc-tools,.mc-paging,.mc-page-links,.mc-size-options,.mc-selected-actions,.mc-selected-actions form{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mc-tools{padding:12px 20px;border-top:1px solid var(--mc-border);justify-content:space-between;background:#fafcfe}.mc-paging{justify-content:space-between;padding:14px 20px;border-top:1px solid var(--mc-border)}.mc-size-options a,.mc-page-links a,.mc-size-options [aria-current],.mc-page-links [aria-current],.mc-page-disabled{display:inline-flex;align-items:center;justify-content:center;min-width:32px;padding:6px 10px;border:1px solid #dce6f0;border-radius:7px;font-size:12px;text-decoration:none;color:#285b94;background:white}.mc-size-options [aria-current],.mc-page-links [aria-current]{background:#2464ac;border-color:#2464ac;color:white;font-weight:650}.mc-page-disabled{color:#a0afbe;background:#f4f6f9}.mc-pagination-info,.mc-selected-count{font-size:12px;color:var(--mc-muted)}.mc-ellipsis{color:var(--mc-muted)}.mc-shell button.mc-clear{border:0;background:transparent;color:#285b94;font-size:12px;padding:6px}.mc-tools .mc-secondary{padding:7px 12px!important;font-size:12px!important}.mc-toolbar-label{font-size:12px;color:var(--mc-muted)}.mc-table{min-width:1150px}
  .mc-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mc-shell button.mc-danger{background:#fff;color:#b4232e;border:1px solid #f0c3c7;border-radius:8px;padding:10px 15px;font-weight:600;white-space:nowrap}.mc-shell button.mc-danger:not(:disabled):hover{background:#fff1f2;border-color:#d85c65}.mc-row-actions button.mc-danger{padding:6px 8px;font-size:12px}.mc-tools button.mc-danger{padding:7px 12px;font-size:12px}
  @media(max-width:800px){.mc-summary{grid-template-columns:1fr 1fr}.mc-summary .mc-card:last-child{grid-column:1/-1}.mc-shell .mc-card{padding:16px}.mc-add{flex-direction:column}.mc-top{align-items:flex-start}.mc-table-head{padding:16px}.mc-shell h2{font-size:20px}}
  </style><div class="mc-shell" id="mc-workspace">
  <section class="mc-card"><div class="mc-top"><div><h2>竞品</h2><p class="mc-sub">${scope.sku===""?"添加并监控当前产品系列的竞品，所有子 ASIN 共享同一份竞品档案。":"添加并监控当前商品的竞品；父子关系待识别。"}</p></div><span class="mc-parent">${label} · ${esc(scope.asin)}</span></div>
  <form class="mc-add" method="post" action="${action()}" data-market-loading><input type="hidden" name="action" value="competitor_quick_add">${periodHidden()}<textarea name="asins" required maxlength="600" aria-label="输入竞品 ASIN" placeholder="输入竞品 ASIN（支持多个，空格、逗号或换行分隔）" rows="2"></textarea><button class="mc-primary" type="submit">＋ 添加竞品</button></form>
  <p class="mc-sub">每次最多 20 个 ASIN；自动去重，禁止添加自身商品。</p>${error?`<p class="alert error" role="alert">${esc(error)}</p>`:""}${notice?`<p class="alert ok" role="status">${esc(notice)}</p>`:""}${!notice&&saved?`<p class="alert ok">${esc(saved)}</p>`:""}</section>
  <div class="mc-summary"><div class="mc-card"><span>监控竞品</span><strong>${active.length}</strong><small>${rows.length-active.length} 个已暂停</small></div><div class="mc-card"><span>竞品售价区间</span><strong>${esc(range)}</strong><small>${prices.length}/${active.length} 个竞品已取得售价</small></div><div class="mc-card"><span>最近数据更新</span><strong style="font-size:18px">${fetched?esc(new Date(fetched*1000).toISOString().slice(0,16).replace("T"," ")):"尚未更新"}</strong><small>UTC · SIF MCP</small></div></div>
  <section class="mc-card mc-list" id="mc-list"><div class="mc-table-head"><div><h3>竞品监控列表 <span style="color:#748ba4;font-size:13px">(${rows.length})</span></h3><p class="mc-sub">按需查询 SIF 商品档案，缺失字段显示 —</p></div><div class="mc-head-actions"><form method="post" action="${action()}" data-market-loading>${periodHidden()}<input type="hidden" name="action" value="competitor_refresh"><button type="submit" class="mc-primary"${active.length?"":" disabled"}>↻ 一键更新全部</button></form><form method="post" action="${action()}" data-mc-delete="${esc(`确认删除当前档案全部 ${rows.length} 个竞品（含所有分页及暂停项）？历史数据保留。`)}">${periodHidden()}<input type="hidden" name="action" value="competitor_delete_all"><input type="hidden" name="confirm_delete" value=""><input type="hidden" name="expected_count" value="${rows.length}"><button type="submit" class="mc-danger"${rows.length?"":" disabled"}>删除全部</button></form></div></div>
  <div class="mc-tools"><div class="mc-selected-actions"><form id="mc-selected-form" method="post" action="${action()}" >${periodHidden()}<input type="hidden" name="confirm_delete" value=""><button class="mc-secondary" type="submit" name="action" value="competitor_refresh_selected" data-mc-submit-selected disabled>更新所选</button><button class="mc-danger" type="submit" name="action" value="competitor_delete_selected" data-mc-delete-selected disabled>删除所选</button></form><span class="mc-selected-count" data-mc-select-count aria-live="polite">已选 0 项</span><button type="button" class="mc-clear" data-mc-clear disabled>清除选择</button><span class="mc-toolbar-label">全选当前页；更新仅监控中竞品</span></div><div class="mc-size-options" aria-label="每页条数"><span class="mc-toolbar-label">每页</span>${[20,50,100].map(n=>n===paging.size?`<span aria-current="true">${n} 条</span>`:`<a href="${pageLink(1,n)}" aria-label="每页 ${n} 条">${n} 条</a>`).join("")}</div></div>
  ${rows.length?`<div class="mc-scroll"><table class="mc-table"><thead><tr><th class="mc-select-col"><label class="mc-select-all-label"><input type="checkbox" data-mc-select-all aria-label="全选本页竞品"${selectable?"":" disabled"}>全选</label></th><th>竞品 / ASIN</th><th>品牌</th><th>父子关系</th><th>售价</th><th>排名 (BSR)</th><th>近30天销量</th><th>评分</th><th>评论数</th><th>数据状态</th><th>操作</th></tr></thead><tbody>${pageRows.map(c=>{
  const p=profile(c),snap=sm.get(c.id),img=safeImage(p.image||c.image_url),brand=clean(p.brand,100)||clean(c.brand,100),rank=p.rank?.[0],status=c.monitor_status==="paused"?"已暂停":snap?.status==="success"?"已更新":snap?.status==="partial"?"部分缺失":snap?.status==="error"?"更新失败":"待获取";
  return `<tr><td class="mc-select-col"><input type="checkbox" data-mc-row name="ids" value="${esc(c.id)}" form="mc-selected-form" aria-label="选择竞品 ${esc(c.asin)}" data-mc-active="${c.monitor_status==="active"}"></td><td><div class="mc-product">${img?`<img class="mc-thumb" src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:'<div class="mc-thumb mc-placeholder">无图片</div>'}<div class="mc-name"><div class="mc-title" title="${esc(p.title||c.title||c.internal_name||c.asin)}">${esc(p.title||c.title||c.internal_name||c.asin)}</div><a class="mc-code" href="https://www.amazon.com/dp/${esc(c.asin)}" target="_blank" rel="noopener noreferrer">${esc(c.asin)}</a></div></div></td><td><span class="mc-brand${brand?"":" mc-muted"}">${esc(brand||"—")}</span></td><td>${relationCell(c,rows,p,esc)}<a class="mc-cell-sub" href="${action({m4_panel:"competitor",id:c.id,ctab:"profile"})}#m4-drawer">核实关系</a></td><td><span class="mc-value">${p.price!=null?"$"+Number(p.price).toFixed(2):"—"}</span></td><td><span class="mc-value">${rank?"#"+fmt(rank.rank):"—"}</span>${rank?.category?`<span class="mc-cell-sub">${esc(rank.category)}</span>`:""}${p.rank?.length>1?`<details><summary class="mc-cell-sub">全部类目 (${p.rank.length})</summary>${p.rank.slice(1).map(x=>`<small class="mc-cell-sub">#${fmt(x.rank)} ${esc(x.category)}</small>`).join("")}</details>`:""}</td><td><span class="mc-value">${esc(p.salesTier||"—")}</span>${p.salesTier?'<span class="mc-cell-sub">前台销量档位</span>':""}</td><td><span class="mc-value">${p.rating!=null?"★ "+fmt(p.rating):"—"}</span></td><td><span class="mc-value">${fmt(p.reviews)}</span></td><td><span class="mc-state ${status==="已更新"?"":"warn"}">${status}</span>${snap?.fetched_at?`<span class="mc-cell-sub">${esc(new Date(snap.fetched_at*1000).toISOString().slice(0,10))} UTC</span>`:""}${snap?.error?`<span class="mc-cell-sub">${esc(snap.error)}</span>`:""}</td><td><div class="mc-row-actions"><a href="${action({m4_panel:"competitor",id:c.id,ctab:"profile"})}#m4-drawer">详情</a>${c.monitor_status==="active"?`<form method="post" action="${action()}" data-market-loading>${periodHidden()}<input type="hidden" name="action" value="competitor_refresh"><input type="hidden" name="id" value="${esc(c.id)}"><button type="submit">更新</button></form>`:""}<form method="post" action="${action()}" data-mc-delete="${esc(`确认删除竞品 ${c.asin}？将从当前档案移除，历史记录保留。`)}">${periodHidden()}<input type="hidden" name="action" value="competitor_delete_single"><input type="hidden" name="id" value="${esc(c.id)}"><input type="hidden" name="confirm_delete" value=""><button type="submit" class="mc-danger">删除</button></form></div></td></tr>`}).join("")}</tbody></table></div>`:'<div class="mc-empty"><strong>还没有竞品</strong>在上方输入竞品 ASIN，添加后点击一键更新获取商品资料。</div>'}
  ${pagination}<p class="mc-note">数据来源：SIF MCP 商品快照（基础查询按 2 点/ASIN 消耗额度）。近30天销量为亚马逊前台档位，不是精确销量；不将其用于市场容量合计。BSR 仅同类目可比。更新失败时保留此前有效数据。父子关系以明确的父 ASIN 为准；变体数不等于已确认的父子关系。</p></section></div>`;
}

export async function renderParentCompetitorDocument({db,owner,scope,product,esc,href}){
  const marketScope=parentMarketScope(scope,product);
  const candidates=(await db.prepare("SELECT id,asin,title,internal_name,brand,parent_asin,monitor_status FROM market_competitors WHERE "+where+" AND monitor_status!='removed' ORDER BY created_at,id").bind(...args(owner,marketScope)).all()).results||[];
  const profiles=new Map((await loadCompetitorSnapshots(db,owner,marketScope)).map(x=>{try{return [x.competitor_id,JSON.parse(x.profile_json||"{}")]}catch{return [x.competitor_id,{}]}}));
  return `<section><h3>${marketScope.sku===""?"父体竞品档案":"产品竞品档案"} · ${esc(marketScope.asin)}</h3><p class="field-note">共 ${candidates.length} 个关联竞品。${marketScope.sku===""?"所有同父体子 ASIN 引用同一档案，不重复存储。":"父子关系尚未识别，暂按当前商品独立管理。"}</p><p><a class="button-link" href="${esc(href)}">管理竞品及一键更新 →</a></p>${candidates.length?`<div class="table-scroll"><table class="product-table"><thead><tr><th>竞品 ASIN</th><th>商品名称</th><th>品牌</th><th>父子关系</th><th>监控状态</th></tr></thead><tbody>${candidates.map(c=>`<tr><td>${esc(c.asin)}</td><td>${esc(c.title||c.internal_name||c.asin)}</td><td>${esc(clean(c.brand,100)||"—")}</td><td>${relationCell(c,candidates,profiles.get(c.id)||{},esc)}</td><td>${c.monitor_status==="active"?"监控中":"已暂停"}</td></tr>`).join("")}</tbody></table></div>`:"<p>暂无竞品，请在竞品页添加。</p>"}</section>`;
}
