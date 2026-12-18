import {allRows,parseJson,isDateStr} from "./keywords_core.mjs";
import {activeCostVersion,ppNumber,ppToday} from "./price_core.mjs";

const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const detailFields=[['domestic_freight','国内物流/集货'],['head_freight','头程国际物流'],['customs_duty','关税及清关'],['inbound_fee','入仓/配置服务费'],['packaging','包装及贴标'],['storage','仓储分摊'],['other_detail','其他单件费用']];
const mainFields=[['cogs_unit','产品采购成本/件'],['fulfillment_fee','FBA/FBM 履约配送费/件'],['referral_fee_pct','平台销售佣金率（%）'],['other_unit_cost','其他单件成本合计'],['fixed_cost','周期固定费用']];
const usd=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?'待录入':`USD ${Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4})}`;
const fmtPct=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?'待录入':`${Number((Number(v)*100).toFixed(4))}%`;
const skuKey=p=>JSON.stringify([p.asin,p.sku]);
const isParent=p=>!!p.parentAsin&&p.parentAsin===p.asin;
function details(v){const d=parseJson(v?.components_json,{});return d?.schema==='profile_cost_v1'?d:{};}
export function parseProfileCost(form){
  const activate=form.get('activate')==='1';
  const vals={};
  for(const [name,label] of mainFields){const r=ppNumber(form,name,label,{required:activate,min:0,max:name==='referral_fee_pct'?100:100000000});if(!r.ok)return r;vals[name]=r.value;}
  const split={};
  for(const [name,label] of detailFields){const r=ppNumber(form,name,label,{min:0,max:100000000});if(!r.ok)return r;split[name]=r.value;}
  const sum=Object.values(split).reduce((a,b)=>a+(b??0),0);
  if(sum>0&&vals.other_unit_cost===null)return {ok:false,error:'已填写物流等费用明细，请填写其他单件成本合计。'};
  if(vals.other_unit_cost!==null&&sum>vals.other_unit_cost+0.000001)return {ok:false,error:'费用明细之和不能超过其他单件成本合计，避免重复计算。'};
  const method=String(form.get('fulfillment_method')||'');
  if(!['','FBA','FBM','other'].includes(method))return {ok:false,error:'配送方式无效。'};
  const source=String(form.get('cost_source')||'').trim().slice(0,160);
  if(activate&&!source)return {ok:false,error:'请填写成本来源（例如采购单、物流账单、亚马逊费用报表）。'};
  const metadata={schema:'profile_cost_v1',currency:'USD',detail:split,fulfillment_method:method,source,evidence:String(form.get('cost_evidence')||'').trim().slice(0,400),missing:mainFields.filter(([k])=>vals[k]===null).map(([k])=>k),note:String(form.get('cost_note')||'').trim().slice(0,400)};
  return {ok:true,values:{cogs_unit:vals.cogs_unit??0,fulfillment_fee:vals.fulfillment_fee??0,referral_fee_rate:(vals.referral_fee_pct??0)/100,other_unit_cost:vals.other_unit_cost??0,fixed_cost:vals.fixed_cost??0,components_json:JSON.stringify(metadata)}};
}

export async function loadArchiveCosts(db,owner,scope,product,relatedProducts){
  const parent=isParent(product);
  const candidates=parent?(relatedProducts||[]).filter(p=>p.storeId===product.storeId&&p.parentAsin===product.asin&&p.asin!==product.asin):(relatedProducts||[]).filter(p=>p.storeId===product.storeId&&p.asin===product.asin);
  const products=[...new Map((parent?candidates:[product,...candidates]).map(p=>[skuKey(p),p])).values()];
  const groups=new Map(products.map(p=>[skuKey(p),{product:p,versions:[],active:null}]));
  if(!products.length)return {parent,groups:[...groups.values()],unavailable:false};
  const asins=[...new Set(products.map(p=>p.asin))];
  try{
    for(let i=0;i<asins.length;i+=40){const chunk=asins.slice(i,i+40);const rows=await allRows(db,`SELECT * FROM pp_cost_versions WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin IN (${chunk.map(()=>'?').join(',')}) ORDER BY version DESC,created_at DESC`,owner,scope.connectionName||'',scope.customerId,product.storeId,scope.marketplaceId||'ATVPDKIKX0DER',...chunk);for(const row of rows)groups.get(skuKey(row))?.versions.push(row);}
    for(const group of groups.values())group.active=activeCostVersion(group.versions,ppToday());
    return {parent,groups:[...groups.values()],unavailable:false};
  }catch{return {parent,groups:[...groups.values()],unavailable:true};}
}
export function profileCostValue(v,key){const missing=details(v).missing||[];return missing.includes(key==='referral_fee_rate'?'referral_fee_pct':key)?null:v?.[key];}
export function profileCostSourceSummary(v){const d=details(v);return d.schema?[d.source,d.evidence,d.note].filter(Boolean).join(' · '):v?.components_json==='{}'?'':v?.components_json||'';}
const brief=(v)=>v?`${usd(v.cogs_unit)} · ${usd(v.fulfillment_fee)} · ${fmtPct(v.referral_fee_rate)}`:'采购/配送/佣金待录入';
function keyMetrics(v){return `<div class="archive-cost-metrics">${[['采购成本',usd(v?.cogs_unit)],['履约配送费',usd(v?.fulfillment_fee)],['平台佣金率',fmtPct(v?.referral_fee_rate)],['其他单件成本',usd(v?.other_unit_cost)]].map(([k,val])=>`<div><span>${k}</span><strong>${esc(val)}</strong></div>`).join('')}</div>`;}
function selectedGroup(bundle,product){return bundle?.groups.find(g=>skuKey(g.product)===skuKey(product));}
export function renderArchiveCostSummary({bundle,product,href}){
  if(!bundle)return '';
  const group=selectedGroup(bundle,product),v=group?.active;
  return `<section class="archive-cost-summary"><div class="archive-cost-title"><h3>成本与费用</h3><a class="button-link" href="${esc(href(product))}">查看明细 / 维护</a></div>${bundle.unavailable?'<p class="field-note">成本数据读取失败，请稍后重试。</p>':bundle.parent?`<p class="field-note">已有成本档案 ${bundle.groups.filter(g=>g.active).length}/${bundle.groups.length} 个子体 SKU；父体不直接使用单件成本。</p>`:`${keyMetrics(v)}<p class="field-note">${v?`当前生效 v${esc(v.version)} · ${esc(v.effective_date)} · P06 同源`:'暂无生效成本版本；缺失不作为 0。'}</p>`}</section>`;
}
function input(name,label,value,max=100000000){return `<label>${esc(label)}<input type="number" name="${name}" min="0" max="${max}" step="any" value="${esc(value??'')}" placeholder="未填写"></label>`;}
export function renderCostVersionFields(v,{today=ppToday()}={}){
  const d=details(v),split=d.detail||{},missing=d.missing||[];
  const val=k=>missing.includes(k)?'':k==='referral_fee_pct'?v?Number((Number(v.referral_fee_rate)*100).toFixed(4)):'':v?.[k]??'';
  const oldNote=d.schema?d.note:(v?.components_json&&v.components_json!=='{}'?v.components_json:'');
  return `<input type="hidden" name="cost_detail_v1" value="1"><div class="archive-cost-form-grid"><label>生效日期（UTC）<input type="date" name="effective_date" value="${esc(today)}" required></label>${mainFields.map(([k,l])=>input(k,l+(k==='referral_fee_pct'?'':'（USD）'),val(k),k==='referral_fee_pct'?100:100000000)).join('')}<label>配送方式<select name="fulfillment_method"><option value="">待核实</option>${[['FBA','FBA 亚马逊配送'],['FBM','FBM 自配送'],['other','其他']].map(([k,l])=>`<option value="${k}"${d.fulfillment_method===k?' selected':''}>${l}</option>`).join('')}</select></label></div><p class="field-note">确认没有该项费用才填 0；生效版本须填写全部 5 项基础金额/费率。佣金按售价比例单独计入，不包含在下列费用合计中。</p><h3>物流、入仓及其他成本拆分</h3><p class="field-note">以下为“其他单件成本合计”的可选明细（USD/件），仅用于解释构成，不能超过合计，不重复计费；未填表示未核实。</p><div class="archive-cost-form-grid">${detailFields.map(([k,l])=>input(k,l,split[k])).join('')}</div><h3>来源与生效</h3><label>成本来源<input name="cost_source" maxlength="160" value="${esc(d.source||'')}" placeholder="采购单 / 物流账单 / ERP 报表"></label><label>凭证或口径说明<input name="cost_evidence" maxlength="400" value="${esc(d.evidence||'')}" placeholder="原始币种、汇率/凭证编号或结算口径"></label><label>补充备注<textarea name="cost_note" maxlength="400" rows="2">${esc(oldNote||'')}</textarea></label><label>修订原因（必填）<input name="reason" maxlength="500" required placeholder="说明修改原因"></label><label class="archive-cost-check"><input type="checkbox" name="activate" value="1" checked> 保存并生效（取消勾选则只保存草稿）</label>`;
}
export function renderArchiveCostPanel({bundle,product,href,action,returnPath,priceHref}){
  if(!bundle||bundle.unavailable)return '<p class="alert error">成本数据暂时无法读取，请稍后重新打开档案。</p>';
  if(bundle.parent)return `<section class="archive-cost-summary"><h3>子体 SKU 成本档案</h3><p class="field-note">父体用于管理子 ASIN，不能把不同 SKU 的单件成本直接加总。请选择需要维护的子体。</p>${bundle.groups.length?`<div class="archive-cost-selector">${bundle.groups.map(g=>`<a href="${esc(href(g.product))}"><strong>${esc(g.product.manualName||g.product.title||g.product.asin)}</strong><small>${esc(g.product.asin)} · ${esc(g.product.sku)}</small><span>${esc(brief(g.active))}</span></a>`).join('')}</div>`:'<p>暂无已授权子体 SKU。</p>'}</section>`;
  const group=selectedGroup(bundle,product),v=group?.active||null,d=details(v),split=d.detail||{};
  const draft=group?.versions.find(x=>x.status==='draft');
  const inputVersion=v||draft||null;
  const fixedTotal=v?Number(v.cogs_unit)+Number(v.fulfillment_fee)+Number(v.other_unit_cost):null;
  const rows=group?.versions||[];
  return `<section class="archive-cost-summary"><div class="archive-cost-title"><h3>当前 SKU · 成本与费用</h3><a class="button-link" href="${esc(priceHref)}">价格与利润</a></div><p class="archive-cost-identity">${esc(product.asin)} · ${esc(product.sku)} · USD</p>${bundle.groups.length>1?`<div class="archive-cost-sku">${bundle.groups.map(g=>`<a href="${esc(href(g.product))}"${skuKey(g.product)===skuKey(product)?' aria-current="page"':''}>${esc(g.product.sku)}</a>`).join('')}</div>`:''}${keyMetrics(v)}<div class="archive-cost-total"><span>基础单件成本（不含佣金、广告及固定费用）</span><strong>${esc(usd(fixedTotal))}</strong></div><p class="field-note">${v?`当前生效 v${esc(v.version)} · ${esc(v.effective_date)} · ${esc(d.source||'P06 人工成本版本（明细来源待核实）')}`:'未建立生效版本，不能用 0 代替缺失数据。'}</p><dl class="archive-cost-details"><dt>配送方式</dt><dd>${esc(d.fulfillment_method||'待核实')}</dd>${detailFields.map(([k,l])=>`<dt>${l}</dt><dd>${esc(usd(split[k]))}</dd>`).join('')}<dt>周期固定费用</dt><dd>${esc(usd(v?.fixed_cost))}</dd><dt>凭证/口径</dt><dd>${esc(d.evidence||'待核实')}</dd></dl></section><section class="archive-cost-summary"><div class="archive-cost-title"><h3>维护成本版本</h3>${draft&&!v?'<span class="status-tag warn">载入最近草稿</span>':''}</div><form method="post" class="archive-cost-form" action="${esc(action)}"><input type="hidden" name="action" value="cost_save"><input type="hidden" name="archive_cost_return" value="${esc(returnPath)}">${renderCostVersionFields(inputVersion)}<button type="submit">保存新成本版本</button></form></section><section class="archive-cost-summary"><h3>成本版本记录</h3>${rows.length?`<div class="table-scroll"><table class="archive-cost-history"><thead><tr><th>版本 / 生效日</th><th>状态</th><th>来源 / 原因</th></tr></thead><tbody>${rows.map(x=>`<tr><td>v${esc(x.version)}<br>${esc(x.effective_date)}</td><td>${x.id===v?.id?'当前生效':x.status==='draft'?'草稿':x.status==='active'?'尚未到生效日期':'历史'}</td><td>${esc(details(x).source||'P06 人工维护')}<br>${esc(x.reason||'未填写')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="field-note">暂无版本记录。</p>'}</section>`;
}
export const PROFILE_COST_CSS=`.archive-cost-summary{margin:0 0 14px;padding:15px;border:1px solid #dbe4ef;border-radius:10px;background:white}.archive-cost-title{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.archive-cost-title h3,.archive-cost-summary>h3{margin:0 0 10px}.archive-cost-identity{font-size:12px;color:#52637c;overflow-wrap:anywhere}.archive-cost-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.archive-cost-metrics>div{min-width:0;padding:12px;background:#f4f7fc;border:1px solid #e1e8f3;border-radius:8px;display:grid;gap:6px}.archive-cost-metrics span,.archive-cost-total span{font-size:12px;color:#536784}.archive-cost-metrics strong{font-size:18px;color:#203a68;overflow-wrap:anywhere}.archive-cost-total{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;background:#edf3ff;padding:12px;border-radius:8px}.archive-cost-total strong{font-size:18px;color:#2551a3}.archive-cost-details{display:grid;grid-template-columns:1fr 1fr;gap:0;margin:10px 0;font-size:13px}.archive-cost-details dt,.archive-cost-details dd{border-bottom:1px solid #e7edf4;padding:8px 4px;margin:0;overflow-wrap:anywhere}.archive-cost-details dt{color:#52637c}.archive-cost-details dd{text-align:right}.archive-cost-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.archive-cost-form label,.archive-cost-form-grid label{display:flex;flex-direction:column;gap:5px;color:#52637c;font-size:13px;margin-bottom:8px}.archive-cost-form input:not([type=checkbox]),.archive-cost-form select,.archive-cost-form textarea,.archive-cost-form-grid input,.archive-cost-form-grid select{width:100%;min-width:0;padding:8px;border:1px solid #b9c8da;border-radius:6px;font:inherit;background:white}.archive-cost-check{display:flex!important;flex-direction:row!important;align-items:center;gap:7px}.archive-cost-history{width:100%;border-collapse:collapse;font-size:12px}.archive-cost-history th,.archive-cost-history td{padding:8px;text-align:left;border-bottom:1px solid #e2e8f1;vertical-align:top;overflow-wrap:anywhere}.archive-cost-history th{color:#536784;background:#f5f8fc}.archive-cost-selector{display:grid;gap:8px}.archive-cost-selector a{display:grid;gap:3px;border:1px solid #dbe4f0;border-radius:7px;padding:10px;text-decoration:none;color:#233d67;overflow-wrap:anywhere}.archive-cost-selector small{color:#60738e}.archive-cost-selector span{font-size:12px;color:#2454ad}.archive-cost-sku{display:flex;gap:5px;flex-wrap:wrap}.archive-cost-sku a{font-size:12px;padding:6px;border:1px solid #dbe4ef;border-radius:5px;text-decoration:none;overflow-wrap:anywhere}.archive-cost-sku a[aria-current]{background:#eaf0ff;border-color:#2956ad;color:#244a98}@media(max-width:400px){.archive-cost-form-grid{grid-template-columns:1fr}.archive-cost-metrics strong{font-size:15px}}`;
