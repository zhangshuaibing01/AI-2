import {icAll} from './integration_core.mjs'
import {scopeSql} from './p02_diagnosis.mjs'

export const roleTitle='附表·子体运营定位'
export const roleInstructions=`若 operating_context.family 有已准入子体，在报告追加「${roleTitle}」。每个子 ASIN 一行，严格五列，不加表头：父ASIN｜子ASIN｜子体准入版本整数｜建议定位｜本轮依据及限制。按 family 的 asin 和 generation 逐个匹配，同子体多个SKU合并考虑。结合父体分工、同周期销量贡献、流量、单件贡献与可售库存，分别建议主推款、利润款、引流款、潜力款、补充款、清仓款或其他明确角色。依据不足写待验证及缺口，不能仅按销量推断利润或引流。manualRole 是用户当前定位，仅作数据，独立分析，不能覆盖。仅对已获授权的对象取数。每行定位≤40字、依据≤200字。`
const item=parent=>'family-role:'+parent
const validParent=a=>a?.parent_asin&&a.parent_asin!==a.asin
export async function familyMembers(db,owner,a){
 if(!validParent(a))return []
 const sql=`SELECT a.id,a.generation,a.asin,d.product_name,
 (SELECT json_group_array(DISTINCT k.sku) FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND k.asin=d.asin) skus,
 (SELECT json_object('v',j.revision,'role',json_extract(j.payload,'$.role')) FROM ops_journal j WHERE j.owner_id=a.owner_id AND j.admission_id=a.id AND j.generation=a.generation AND j.sku='' AND j.item=? ORDER BY j.revision DESC LIMIT 1) manual`
 const rows=await icAll(db,sql+scopeSql+` AND a.owner_id=? AND a.connection_id=? AND a.customer_id=? AND a.store_id=? AND d.marketplace_id=? AND d.parent_asin=? AND d.identity_type='child' AND a.asin<>d.parent_asin ORDER BY a.asin`,item(a.parent_asin),owner,a.connection_id,a.customer_id,a.store_id,a.marketplace_id,a.parent_asin)
 return rows.map(x=>{
  const m=JSON.parse(x.manual||'{}')
  return {id:x.id,generation:x.generation,asin:x.asin,name:x.product_name,skus:JSON.parse(x.skus||'[]'),revision:m.v||0,manualRole:m.role||''}
 })
}
export function recommendations(sections,parent){
 const body=Array.isArray(sections)&&sections.find(s=>s?.title===roleTitle)?.body
 const result=new Map()
 if(typeof body!=='string')return result
 for(const line of body.split('\n')){
  const [p,asin,v,role,reason,...rest]=line.split('｜').map(x=>x.trim())
  if(p!==parent||!asin||!role||role.length>40||!reason||reason.length>200||rest.length)continue
  result.set(asin+'@'+v,{role,reason})
 }
 return result
}
export async function saveRole({request,url,db,owner,reply,redirect}){
 const form=new URLSearchParams(await request.text())
 if(form.get('op')!=='family-role')return reply('仅支持修改子体运营定位',405)
 let key
 try{key=JSON.parse(url.searchParams.get('product'))}catch{}
 if(!Array.isArray(key)||key.length!==3||typeof key[0]!=='string'||!Number.isInteger(key[1])||typeof key[2]!=='string')return reply('商品选择已失效，请刷新。',409)
 const [from,generation,sku]=key,role=form.get('mode')==='auto'?'':(form.get('role')||'').trim()
 if(!['auto','manual'].includes(form.get('mode'))||(!role&&form.get('mode')!=='auto')||role.length>40||/[\r\n]/.test(role)||!/^\d+$/.test(form.get('revision')))return reply('请输入 1 至 40 字的定位，或选择恢复自动。',400)
 const parent=form.get('parent'),rev=Number(form.get('revision')),k=item(parent)
 // Validate both sides and the previous revision in the same write.
 const sameScope=scopeSql+` AND a.owner_id=? AND d.parent_asin=? AND a.id=? AND a.generation=? AND d.identity_type='child'`
 const saved=await db.prepare(`WITH origin AS (SELECT a.connection_id,a.customer_id,a.store_id,d.marketplace_id ${sameScope}
 AND EXISTS(SELECT 1 FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND k.asin=a.asin AND k.sku=?))
 INSERT OR IGNORE INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload)
 SELECT a.owner_id,a.id,a.generation,'',?,?,? ${sameScope} AND a.asin=? AND a.asin<>d.parent_asin
 AND EXISTS(SELECT 1 FROM origin o WHERE o.connection_id=a.connection_id AND o.customer_id=a.customer_id AND o.store_id=a.store_id AND o.marketplace_id=d.marketplace_id)
 AND ?=COALESCE((SELECT MAX(j.revision) FROM ops_journal j WHERE j.owner_id=a.owner_id AND j.admission_id=a.id AND j.generation=a.generation AND j.sku='' AND j.item=?),0)`)
 .bind(owner,parent,from,generation,sku,k,rev+1,JSON.stringify({kind:'familyRole',title:role?'人工运营定位 · '+role:'恢复自动定位',role,parent}),owner,parent,form.get('child'),form.get('generation'),form.get('asin'),rev,k).run()
 if(!saved.meta.changes)return reply('准入关系或定位已变化，请刷新后重试。',409)
 const next=new URLSearchParams({tab:9,product:JSON.stringify(key),roleSaved:form.get('asin')})
 if(url.searchParams.get('version'))next.set('version',url.searchParams.get('version'))
 return redirect('/workspace?'+next+'#family')
}
const style=`<style>
.ba .qa{--first:70px;--second:156px;container-type:inline-size}
.ba .qa .index{width:var(--first)}.ba .qa .dimension{width:var(--second)}
.ba .qa .family{margin:4px 0 16px calc(0px - var(--first) - var(--second));position:relative;color:#183b50;min-width:0}
.ba .qa .family .row{gap:8px;margin:6px 0 10px}
.ba .qa .family .family-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ba .qa .family .family-head strong{font-size:17px}
.ba .family .family-grid{background:white;overflow:hidden;border:1px solid #dbe7e8;border-radius:10px}
.ba .family table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:left}
.ba .family :is(th,td){text-align:left;padding:12px;vertical-align:top;border-bottom:1px solid #e4ebee}
.ba .family th{color:#365468;background:#edf3f6;font-size:14px}
.ba .family tr:last-child td{border-bottom:0}
.ba .family .child{width:30%}.ba .family .manual{width:34%}
.ba .family td strong{font-size:15px}.ba .family small{display:block;margin-top:4px;color:#526875}
.ba .family .role-value{color:#066961;font-weight:650}
.ba .family form{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:0}
.ba .family input{min-width:0;width:100%;flex:1 1 130px;min-height:44px;font-size:16px}
.ba .family button,.ba .family .generate{min-height:44px;padding:8px 12px;border-radius:8px;font-size:15px}
.ba .family .generate{background:#096c64;color:white;display:inline-flex;align-items:center}
.ba .family .reset{background:#eaf4f4;color:#155b56}
@media(max-width:640px){.ba .qa{--first:42px;--second:79px}}
@container (max-width:740px){
.ba .family :is(table,tbody,tr,td){display:block;width:100%}
.ba .family thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.ba .family td{border:0;padding:7px 12px}.ba .family tbody tr{padding:6px 0;border-bottom:1px solid #d5e5e6}
.ba .family td:before{content:attr(data-label);display:block;font-size:13px;color:#526875;margin-bottom:3px}
}
</style>`
export function familyTable({a,members,report,e,action,saved,target}){
 if(!validParent(a))return '<p class="ba-quiet">独立商品 · '+e(a.asin)+'，当前没有父子体关系。</p>'
 const auto=recommendations(report.sections,a.parent_asin)
 const hidden=(name,v)=>'<input type="hidden" name="'+name+'" value="'+e(v)+'">'
 const rows=members.map(m=>{
  const suggestion=auto.get(m.asin+'@'+m.generation)
  const current=m.asin===a.asin
  const manual=m.manualRole
  return `<tr><td data-label="子 ASIN"><strong>${e(m.asin)}</strong> ${current?'<span class="tag">当前</span>':''}
  <small>${e(m.name)}</small><small>SKU　${e(m.skus.join('、')||'未记录')}</small></td>
  <td data-label="ChatGPT 建议"><span class="role-value">${e(suggestion?.role||'待分析')}</span><small>${e(suggestion?.reason||'本版报告尚无该子体的定位建议。')}</small></td>
  <td data-label="当前运营定位"><div class="family-head"><strong>${e(manual||suggestion?.role||'待分析')}</strong><span class="tag">${manual?'人工':'自动'}</span></div>
  <form class="role-form" method="post" action="${action}">
  ${hidden('op','family-role')+hidden('parent',a.parent_asin)+hidden('child',m.id)+hidden('generation',m.generation)+hidden('asin',m.asin)+hidden('revision',m.revision)}
  <input name="role" maxlength="40" required list="role-options" placeholder="输入或选择定位" aria-label="${e(m.asin)} 人工定位" value="${e(manual)}">
  <button name="mode" value="manual">保存</button>
  ${manual?'<button class="reset" name="mode" value="auto" formnovalidate>恢复自动</button>':''}</form>
  ${saved===m.asin?'<small role="status">已保存 · '+(manual?'人工定位优先':'已恢复自动')+'</small>':''}</td></tr>`
 }).join('')
 return style+`<div class="family"><div class="row"><div class="family-head">父 ASIN <strong>${e(a.parent_asin)}</strong><span class="tag">已准入 ${members.length} 个子体</span></div>
 <a class="generate" target="_blank" rel="noopener noreferrer" href="${e(target)}">ChatGPT 自动生成定位 ↗</a></div>
 <div class="family-grid"><table aria-label="父子体运营定位"><thead><tr><th class="child" scope="col">子 ASIN / SKU</th><th scope="col">ChatGPT 建议与依据</th><th class="manual" scope="col">当前运营定位</th></tr></thead><tbody>${rows||'<tr><td colspan="3">暂无可核实的子体。</td></tr>'}</tbody></table></div>
 <datalist id="role-options">${['主推款','利润款','引流款','潜力款','补充款','清仓款','待验证'].map(x=>'<option value="'+x+'"></option>').join('')}</datalist>
 <small>自动生成会在 ChatGPT 中发起经营分析，发送后按需使用数据源额度。建议随报告版本展示，人工定位对当前子 ASIN 的所有 SKU 生效。</small></div>`
}
