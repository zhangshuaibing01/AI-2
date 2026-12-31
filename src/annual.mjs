import {buildDraft} from './annual_data.mjs'
import {signature,adopt} from './annual_model.mjs'
import {preview,suggestionEntry} from './annual_preview.mjs'
import {calendar,fields,names,metric,result,editPlan,schedule,PlanError} from './annual_plan.mjs'
import {annualStyle} from './annual_style.mjs'

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const metrics=[...fields,'margin']
const short=date=>date.slice(5).replace('-','/')
const period=parts=>short(parts[0].key)+' – '+short(parts.at(-1).end)
const current=(parts,today)=>parts[0].key<=today&&today<=parts.at(-1).end
const decimal=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})
const fmt=(v,k)=>v==null?'—':k==='units'?v.toLocaleString('zh-CN'):k==='margin'?decimal.format(v)+'%':decimal.format(v/100)
const rate=v=>v==null?'—':v.toFixed(1)+'%'
const raw=(v,k)=>v==null?'':k==='units'?v:(v/100).toFixed(2)
const unit=k=>k==='units'?'件':k==='margin'?'%':'USD'
const hidden=(key,v)=>`<input type="hidden" name="${key}" value="${esc(v)}">`
const coverage=r=>!r.filled?'待录入':r.filled===r.count?'已填齐':`已填 ${r.filled}/${r.count} 段`
const tone=p=>p==null?'':p>=100?'good':p<0?'loss':''
const bar=p=>`<div class="ap-track" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,p??0))}%"></i></div>`
const fixedLabel=(plan,r)=>plan.fixed[r.key]?'<small>手动调整</small>':''
function cards(row){
 return '<div class="ap-cards">'+metrics.map(k=>{
  const {target,actual,completion}=result(row,k)
  const gap=actual==null||target==null?null:actual-target
  const delta=gap==null?'':(gap>0?'+':'')+(k==='margin'?decimal.format(gap)+' 个百分点':fmt(gap,k))
  return `<div><div class="row"><span>${names[k]} <small>${unit(k)}</small></span><strong class="${tone(completion)}">${rate(completion)}</strong></div>
   <b>${fmt(actual,k)}</b>${bar(completion)}<small>目标　${fmt(target,k)}</small>
   <small>${delta?'实际 − 目标　'+delta:row.actual?'销售额为零时不计算利润率':'待录入实际值'}</small></div>`
 }).join('')+'</div>'
}
function input(name,k,v,placeholder='',required=false,signed=false){
 return `<input name="${name}" type="number" ${signed?'':'min="0"'} step="${k==='units'?1:'0.01'}" inputmode="${k==='units'?'numeric':'decimal'}" value="${raw(v,k)}" placeholder="${esc(placeholder)}" ${required?'required':''}>`
}
function editor({plan,form,link}){
 const target=plan?.target
 return `<section class="ap-editor" id="annual-setup"><h2>${target?'调整':'设置'}年度目标</h2>
 <p>填写全年销量、销售额，再选填利润或利润率中的一项。系统会计算另一项，并自动生成月度和周度目标。</p>
 ${form('plan')}<div class="ap-inputs">${['units','sales','profit','margin'].map(k=>`<label>${names[k]} · ${unit(k)}${input(k,k,target?.[k],k==='margin'&&target?fmt(metric(target,k),k):['margin','profit'].includes(k)?'二选一':'必填',k==='sales'||k==='units')}</label>`).join('')}</div>
 ${plan&&Object.keys(plan.fixed).length?'<label class="ap-reset"><input type="checkbox" name="reset" value="yes"> 取消全部月、周自定义目标，按天数重新分配。已录入的实际值保留。</label>':''}
 <div class="ap-actions"><button>保存年度目标</button>${target?link({},'取消'):''}</div></form></section>`
}
function gridEditor(ctx,rows,actual,month){
 const {plan,form,link,today}=ctx
 const title=actual?'录入周实际值':'调整周目标'
 const data=actual?plan.actual:plan.fixed
 const eligible=rows.filter(r=>!actual||r.key<=today)
 const back=month?{month}:{}
 if(!eligible.length)return '<section>该月尚未开始，暂不能录入实际值。 '+link(back,'返回')+'</section>'
 return `<section id="edit"><h2>${month?month+' 月 · ':''}${title}</h2>
 <p>${actual?'按日期范围填写，跨月周只填本月部分。未结算的行可整行留空，已填数值可更正。利润可为负数。':'填入需要固定的目标，留空的时段按天数分配剩余目标。浅色提示为当前目标，填 0 可指定该项为零。'}</p>
 ${form(actual?'actual':'targets')}
 ${eligible.map(r=>`<div class="ap-entry"><div>${month?'第 '+r.n+' 周<small>'+period([r])+'</small>':r.m+' 月'}</div>
 ${fields.map(k=>`<label>${names[k]} · ${unit(k)}${input(r.key+'-'+k,k,data[r.key]?.[k],actual?'待录入':raw(r.target[k],k),false,actual&&k==='profit')}</label>`).join('')}
 ${actual&&ctx.hints.has(r.key)?'<small class="ap-hint">本 ASIN 已存日销量合计 '+ctx.hints.get(r.key)+' 件，供核对</small>':''}</div>`).join('')}
 <div class="ap-actions"><button>${actual?'保存实际值':'保存分配'}</button>${link(back,'取消')}</div></form></section>`
}
// Only complete prior months qualify as a baseline. Manual comparisons belong
// to this year's plan and never change the earlier year's journal.
function monthlySheet(ctx,data,editing=false){
 const {plan,year,today,previous,selected,form,link}=ctx
 const months=data?.months??calendar(year).months
 const last=previous?.months[11]
 const now=Number(today.slice(0,4))===year?Number(today.slice(5,7)):0
 const base=months.map(({m,key})=>{
  const saved=previous?.months[m-1]
  const complete=saved&&saved.filled===saved.count
  const manual=plan?.priorUnits?.[key]
  return {complete,manual,units:complete?saved.actual.units:manual??null}
 })
 const baseTotal=base.every(v=>v.units!=null)?base.reduce((s,v)=>s+v.units,0):null
 const {p}=selected
 const product=p?`<div class="ap-product"><strong title="${esc(p.product_name)}">${esc(p.product_name||p.sku)}</strong><span>ASIN　${esc(p.asin)}</span><span>SKU　${esc(p.sku)}</span></div>`:''
 const field=(key,k,v,ph,label)=>`<label><span class="ap-sr">${label}</span>${input(key,k,v,ph)}</label>`
 const cols=months.map(m=>{
  const text=m.m+'月'
  return `<th scope="col" class="${m.m===now?'ap-this':''}">${plan&&!editing?link({month:m.m},text):'<span>'+text+'</span>'}</th>`
 }).join('')
 const rows=[
  ['baseline',(year-1)+'已销量','units','history'],
  ['goal',year+'目标销量','units','target'],
  ['real',year+'销量','units','actual'],
  ['ratio','销量完成度','units','completion'],
  ['goal','目标利润','profit','target'],
  ['real','完成利润','profit','actual'],
  ['margin','利润率','margin','actual'],
  ['ratio','利润完成度','profit','completion']
 ]
 const more=[
  ['goal','目标销售额','sales','target'],
  ['real','实际销售额','sales','actual'],
  ['margin','目标利润率','margin','target']
 ]
 function line([style,title,k,source]){
  const history=source==='history'
  const show=r=>{
   if(!r?.target)return '—'
   if(source==='completion')return rate(result(r,k).completion)
   const v=metric(r[source],k)
   return v!=null&&['profit','sales'].includes(k)&&v%100===0?(v/100).toLocaleString('zh-CN'):fmt(v,k)
  }
  const cells=months.map((r,i)=>{
   const prior=base[i],editable=editing&&source==='target'&&k!=='margin'
   let content=history?fmt(prior.units,k):show(r)
   if(editable)content=field(r.key+'-'+k,k,plan.fixed[r.key]?.[k],raw(r.target[k],k),r.m+'月'+title)
   else if(history&&editing&&!prior.complete)content=field('prior-'+r.key,k,prior.manual,'—',title+' '+r.m+'月')
   const css=[r.m===now?'ap-this':'',!history&&source!=='target'&&r.filled&&r.filled<r.count?'ap-partial':'',
    history&&!prior.complete&&prior.units!=null?'ap-manual':'',source==='completion'&&r.target?tone(result(r,k).completion):'',source==='actual'&&r.actual?.[k]<0?'loss':''].filter(Boolean).join(' ')
   return `<td class="${css}">${content}</td>`
  }).join('')
  return `<tr class="ap-${style}"><th scope="row" data-help="${title}">${title}</th><td class="ap-ref">${history?'—':show(last)}</td>${cells}<td class="ap-sum">${history?fmt(baseTotal,k):show(data?.year)}</td></tr>`
 }
 const table=(list,caption)=>`<div class="ap-scroll" tabindex="0" role="region" aria-label="${caption}"><table class="ap-sheet">
 <thead><tr><th scope="col"><span>标注</span></th><th scope="col" class="ap-ref"><span>上年12月</span></th>${cols}<th scope="col" class="ap-sum"><span>全年</span></th></tr></thead>
 <tbody>${list.map(line).join('')}</tbody></table></div>`
 const notes=[plan&&!editing?'点击月份查看周明细':'','上年12月仅作对照，不计入全年',
  months.some(r=>r.filled&&r.filled<r.count)?'橙点表示仅填了部分周段':'',
  base.some(r=>!r.complete&&r.units!=null)?'蓝点表示手动补录的上年销量':'',
  last?.filled&&last.filled<last.count?'上年12月实际值仅含已填周段':''].filter(Boolean)
 return `${product}${editing?form('targets')+'<p>固定目标请直接填入，留空则自动分配。浅色提示和全年合计为保存前的数值。上年销量可按月补录，完整周记录优先。</p>':''}
 ${table(editing?[...rows,...more]:rows,'年度月度对照表')}
 <small class="ap-legend">${notes.join('　·　')}。</small>
 ${editing?'<div class="ap-actions"><button>保存月表</button>'+link({},'取消')+'</div></form>':plan?'<details><summary>销售额与目标利润率</summary>'+table(more,'销售额与目标利润率')+'</details>':''}`
}

function breakdown(ctx,rows,mode){
 const {today,link,plan}=ctx
 const weekly=mode==='weeks'
 return `<div class="ap-table" role="region" aria-label="目标与实际明细" tabindex="0"><table>
 <thead><tr><th>年度周次</th>${metrics.map(k=>'<th>'+names[k]+' <small>'+unit(k)+'</small></th>').join('')}<th>明细</th></tr></thead>
 <tbody>${rows.map(r=>{
  const parts=r.parts||[r],now=current(parts,today)
  const title='第 '+r.n+' 周'
  const dest=weekly?parts.map(p=>link({month:p.m},p.m+' 月')).join(' '):''
  const row=r.parts?r:{...r,filled:r.actual?1:0,count:1}
  return `<tr class="${now?'ap-now':''}"><th scope="row">${title} ${now?'<em>当前</em>':''}<small>${period(parts)}</small>${fixedLabel(plan,r)}</th>
  ${metrics.map(k=>{
   const {actual,target,completion}=result(row,k)
   return `<td data-name="${names[k]}"><span>${fmt(actual,k)}</span><small>目标 ${fmt(target,k)}</small><span class="ap-rate ${tone(completion)}">${rate(completion)}</span></td>`
  }).join('')}<td class="ap-detail"><small>${coverage(row)}</small>${dest}</td></tr>`
 }).join('')}</tbody></table></div>`
}
function dashboard(ctx,view,month,edit){
 const {plan,year,link,today}=ctx
 if(edit==='plan')return editor(ctx)
 if(!plan)return '<section class="ap-list"><div class="row"><h2>'+year+' 年度月表</h2><a class="btn" href="#annual-setup">设置年度目标</a></div><small>保存年度目标后，可编辑各月目标、补录上年销量并查看周明细。</small>'+monthlySheet(ctx,null)+'</section>'+editor(ctx)
 const data=schedule(year,plan),selected=data.months[month-1]
 const rows=selected?.parts??(view==='weeks'?data.weeks:data.months)
 if(edit==='targets'&&!month)return '<section class="ap-list"><h2>编辑月度目标与上年销量</h2>'+monthlySheet(ctx,data,true)+'</section>'
 if(edit==='targets'||edit==='actual')return gridEditor(ctx,selected.parts,edit==='actual',month)
 const row=selected||data.year
 const firstGap=data.months.flatMap(m=>m.parts).find(p=>!p.actual&&p.end<today)
 const activeMonth=month||Number(today.slice(5,7))
 const canFill=(selected?.parts[0].key??year+'-01-01')<=today
 const cta=canFill?link({month:month||(year===Number(today.slice(0,4))?activeMonth:firstGap?.m||1),edit:'actual'},'录入周实际值','btn'):''
 const mode=month?'parts':view
 return `<div class="row ap-title"><div><h2>${month?month+' 月':'全年'}完成情况</h2><small>已填 ${row.filled} / ${row.count} 个周段 · 仅汇总已录入的实际值</small></div><div class="ap-actions">${link({edit:'plan'},'调整年度目标')}${cta}</div></div>
 ${cards(row)}
 ${!month&&firstGap?`<div class="ap-note">最早待补　${period([firstGap])}　${link({month:firstGap.m,edit:'actual'},'补录实际值 →')}</div>`:''}
 <section class="ap-list"><div class="row"><div class="ap-switch">${link({},'按月',mode==='months'?'chosen':'')}${link({view:'weeks'},'按周',mode==='weeks'?'chosen':'')}${month?'<span>'+month+' 月周明细</span>':''}</div>
 ${month?'<div class="ap-actions">'+(month>1?link({month:month-1},'上月'):'')+(month<12?link({month:month+1},'下月'):'')+link({month,edit:'targets'},'调整周目标')+'</div>':mode==='months'?link({edit:'targets'},'编辑月表'):'<small>进入月份可调整周目标和录入实际值</small>'}</div>
 ${mode==='months'?monthlySheet(ctx,data):'<p>每项依次显示实际值、目标和完成度。周一至周日为一周，跨月周分段录入，按周查看时合并。</p>'+breakdown(ctx,rows,mode)}</section>`
}

function scopes(products,id){
 const list=new Map([['',{title:'全局计划'}]])
 for(const p of products){
  const path=[p.connection_name,p.customer_id,p.store_id,p.marketplace_id]
  const store=JSON.stringify(['store',...path])
  const parent=p.parent_asin?JSON.stringify(['parent',...path,p.parent_asin]):''
  const child=JSON.stringify(['child',...path,p.id,p.generation,p.asin])
  list.set(store,{level:'store',store,label:p.store_name+' / '+p.connection_name,title:'店铺 · '+p.store_name+' / '+p.connection_name})
  if(parent)list.set(parent,{level:'parent',store,parent,label:p.parent_asin,title:p.store_name+' · 父 ASIN '+p.parent_asin})
  if(!list.has(child))list.set(child,{level:'child',store,parent,child,label:p.asin+(parent?'':' · 独立商品'),title:p.store_name+' · 子 ASIN '+p.asin,skus:[]})
  list.get(child).skus.push(id(p))
  list.set(id(p),{level:'sku',store,parent,child,label:p.sku,title:[p.store_name,p.asin,p.sku,p.connection_name].join(' · '),p})
 }
 return list
}
function filters(options,scope,link){
 const {store,parent,child,p}=options.get(scope)
 const entries=[...options]
 const menu=(title,current,base,items,empty)=>{
  const choice=(key,label)=>link({scope:key},esc(label),key===current?'chosen':'')
  return `<details name="annual-range"><summary><small>${title}</small><span>${esc(options.get(current)?.label||empty)}</span></summary><div>${choice(base,empty)}${items.map(([key,item])=>choice(item.skus?.length===1?item.skus[0]:key,item.label)).join('')}</div></details>`
 }
 const stores=entries.filter(([,v])=>v.level==='store')
 const parents=entries.filter(([,v])=>v.level==='parent'&&v.store===store)
 const children=entries.filter(([,v])=>v.level==='child'&&v.store===store&&(!parent||parent===v.parent))
 const skus=entries.filter(([,v])=>v.level==='sku'&&v.child===child)
 return '<section class="ap-filters">'+menu('店铺',store,'',stores,'全部店铺')+
 menu('父 ASIN',parent,store||'',parents,store?'全部父 ASIN':'先选择店铺')+
 menu('子 ASIN',child,parent||store||'',children,store?'全部子 ASIN':'先选择店铺')+
 (skus.length>1?menu('SKU',p?scope:null,child,skus,'全部 SKU'):'')+'</section>'
}
async function salesHints(db,owner,p,parts){
 const hints=new Map()
 // The daily series is scoped to the admission, never treat it as verified SKU sales.
 const {results}=await db.prepare('SELECT sales_date,units FROM p02_daily_sales WHERE owner_id=? AND admission_id=? AND generation=? AND sales_date BETWEEN ? AND ?')
  .bind(owner,p.id,p.generation,parts[0].key,parts.at(-1).end).all()
 for(const part of parts){
  const days=results.filter(d=>d.sales_date>=part.key&&d.sales_date<=part.end)
  if(days.length===part.days)hints.set(part.key,days.reduce((n,d)=>n+d.units,0))
 }
 return hints
}
export async function annualPage({request,q,db,owner,products,id,reply,redirect,render}){
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
 const year=Number(q.get('year')??today.slice(0,4)),month=Number(q.get('month')??0)
 const view=q.get('view')==='weeks'?'weeks':'months',edit=q.get('edit')
 const scope=q.get('scope')??'',options=scopes(products,id),selected=options.get(scope)
 const fail=(message,status)=>reply('<p>'+message+'</p><a href="/workspace?tab=25">返回年度目标计划</a>',status)
 if(!selected)return fail('所选店铺或 SKU 的准入范围已变更。',403)
 if(!Number.isInteger(year)||year<1900||year>2199||!Number.isInteger(month)||month<0||month>12||(edit==='actual'&&!month))
  return fail('请检查计划年份和月份。',400)
 const url=params=>'/workspace?'+new URLSearchParams({tab:25,year,scope,...params})
 const link=(params,text,cls='')=>`<a class="${cls}" href="${esc(url(params))}">${text}</a>`
 // Isolate annual documents from task and calendar events. One revision per scope/year.
 const keys=[owner,'',0,'annual:'+scope,'annual-'+year]
 const where='owner_id=? AND admission_id=? AND generation=? AND sku=? AND item=?'
 const read=args=>db.prepare('SELECT revision,payload FROM ops_journal WHERE '+where+' ORDER BY revision DESC LIMIT 1').bind(...args).first()
 const record=await read(keys)
 const revision=record?.revision||0,plan=record?JSON.parse(record.payload):null
 let draft,token
 if(edit==='suggest'){
  if(month)return fail('请从年度范围生成草案。',400)
  const marketDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date())
  draft=await buildDraft({db,owner,products,options,scope,year,today:marketDay,id})
  token=await signature({draft,owner,scope,revision,marketDay})
 }
 let error='',submitted
 if(request.method==='POST'){
  submitted=new URLSearchParams(await request.text())
  if(submitted.get('revision')!==String(revision))return fail('计划已在其他页面更新，请重新打开后再提交。',409)
  try{
   const op=submitted.get('op')
   if(op==='suggest'&&(!draft||submitted.get('accept')!=='yes'))return fail('请预览并确认草案。',400)
   if(draft&&(op!=='suggest'||submitted.get('token')!==token))return fail('数据或准入范围已变化，请重新测算。',409)
   const next=draft?adopt(draft,plan,today,token):editPlan(year,plan,submitted,month,today)
   if(!draft&&next.basis&&op!=='actual')next.basis.edited=true
   const saved=await db.prepare(`INSERT OR IGNORE INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload)
    SELECT ?,?,?,?,?,?,? WHERE ?=COALESCE((SELECT MAX(revision) FROM ops_journal WHERE ${where}),0)`)
    .bind(...keys,revision+1,JSON.stringify(next),revision,...keys).run()
   if(!saved.meta.changes)return fail('计划已被更新，请刷新后重新提交。',409)
   return redirect(url({...(month?{month}:{}),saved:revision+1}))
  }catch(err){
   if(!(err instanceof PlanError))throw err
   error=err.message
  }
 }
 const form=op=>`<form method="post" action="${esc(url({edit:op,...(month?{month}:{})}))}">${hidden('revision',revision)}${hidden('op',op)}`
 const hints=selected.p&&edit==='actual'&&plan?await salesHints(db,owner,selected.p,schedule(year,plan).months[month-1].parts):new Map()
 const prior=!draft&&!month&&year>1900&&edit!=='plan'&&(view==='months'||!plan||edit==='targets')
  ?await read([...keys.slice(0,-1),'annual-'+(year-1)]):null
 const previous=prior?schedule(year-1,JSON.parse(prior.payload)):null
 let body=draft?preview({draft,token,plan,today,form,link}):dashboard({plan,year,form,today,link,hints,previous,selected},view,month,edit)
 if(error)body=body.replace(/(<input name="([^"]+)" type="number"[^>]* value=")[^"]*"/g,(_,prefix,k)=>prefix+esc(submitted.get(k))+'"')
 return render(`<style>${annualStyle}</style><div class="ap" data-page="P20">
 <header><div><h1>年度目标计划</h1><small>${year} 年　/　${esc(selected.title)}　/　美元 · 件</small></div>
 <form action="/workspace" class="ap-picker">${hidden('tab',25)}<input aria-label="计划年份" type="number" min="1900" max="2199" required name="year" value="${year}">
 ${hidden('scope',scope)}<button>切换年份</button></form></header>
 ${filters(options,scope,link)}
 ${error?'<div class="warn" role="alert">'+esc(error)+'</div>':revision&&q.get('saved')===String(revision)?'<div class="ap-note" role="status">已保存，目标和完成度已更新。</div>':''}
 ${!edit&&!month&&view==='months'?suggestionEntry(plan,link):''}
 ${body}
 <section class="ap-foot"><h2>计算口径</h2>
 <p>各范围独立制定和填报，不互相累加。默认按天数分配，金额精确到分，销量精确到件。年初和年末只计当年日期。</p>
 <p>利润率 = 同期利润合计 ÷ 销售额合计。完成度 = 已填实际值 ÷ 全期目标，允许超过 100%。分母为零或没有数据时显示「—」。</p>
 <small>实际值由人工录入，请保持利润口径一致。日期按北京时间。当前版本 ${revision}　·　<a href="/workspace?tab=10${selected.p?'&amp;product='+encodeURIComponent(scope):''}">运营目标与任务 ↗</a>　<a href="/workspace?tab=19">运营日历 ↗</a></small></section></div>`,error?400:200)
}
