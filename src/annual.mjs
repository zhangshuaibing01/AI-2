import {fields,names,metric,result,editPlan,schedule,PlanError} from './annual_plan.mjs'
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
const option=(key,title,selected)=>`<option value="${esc(key)}" ${key===selected?'selected':''}>${esc(title)}</option>`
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
 return `<section class="ap-editor"><h2>${target?'调整':'设置'}年度目标</h2>
 <p>填写全年销量、销售额，再选填利润或利润率中的一项。系统会计算另一项，并自动生成月度和周度目标。</p>
 ${form('plan')}<div class="ap-inputs">${['units','sales','profit','margin'].map(k=>`<label>${names[k]} · ${unit(k)}${input(k,k,target?.[k],k==='margin'&&target?fmt(metric(target,k),k):['margin','profit'].includes(k)?'二选一':'必填',k==='sales'||k==='units')}</label>`).join('')}</div>
 ${plan&&Object.keys(plan.fixed).length?'<label class="ap-reset"><input type="checkbox" name="reset" value="yes"> 取消全部月、周自定义目标，按天数重新分配。已录入的实际值保留。</label>':''}
 <div class="ap-actions"><button>保存年度目标</button>${target?link({},'取消'):''}</div></form></section>`
}
function gridEditor(ctx,rows,actual,month){
 const {plan,form,link,today}=ctx
 const title=actual?'录入周实际值':month?'调整周目标':'调整月目标'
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
function breakdown(ctx,rows,mode){
 const {today,link,plan}=ctx
 const monthly=mode==='months',weekly=mode==='weeks'
 return `<div class="ap-table" role="region" aria-label="目标与实际明细" tabindex="0"><table>
 <thead><tr><th>${monthly?'月份':'年度周次'}</th>${metrics.map(k=>'<th>'+names[k]+' <small>'+unit(k)+'</small></th>').join('')}<th>明细</th></tr></thead>
 <tbody>${rows.map(r=>{
  const parts=r.parts||[r],now=current(parts,today)
  const title=monthly?r.m+' 月':'第 '+r.n+' 周'
  const dest=weekly?parts.map(p=>link({month:p.m},p.m+' 月')).join(' '):monthly?link({month:r.m},'查看周 →'):''
  const row=r.parts?r:{...r,filled:r.actual?1:0,count:1}
  return `<tr class="${now?'ap-now':''}"><th scope="row">${title} ${now?'<em>当前</em>':''}<small>${monthly?r.days+' 天':period(parts)}</small>${fixedLabel(plan,r)}</th>
  ${metrics.map(k=>{
   const {actual,target,completion}=result(row,k)
   return `<td data-name="${names[k]}"><span>${fmt(actual,k)}</span><small>目标 ${fmt(target,k)}</small><span class="ap-rate ${tone(completion)}">${rate(completion)}</span></td>`
  }).join('')}<td class="ap-detail"><small>${coverage(row)}</small>${dest}</td></tr>`
 }).join('')}</tbody></table></div>`
}
function dashboard(ctx,view,month,edit){
 const {plan,year,link,today}=ctx
 if(!plan||edit==='plan')return editor(ctx)
 const data=schedule(year,plan),selected=data.months[month-1]
 const rows=selected?.parts??(view==='weeks'?data.weeks:data.months)
 if(edit==='targets'||edit==='actual')return gridEditor(ctx,selected?.parts??data.months,edit==='actual',month)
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
 ${month?'<div class="ap-actions">'+(month>1?link({month:month-1},'上月'):'')+(month<12?link({month:month+1},'下月'):'')+link({month,edit:'targets'},'调整周目标')+'</div>':mode==='months'?link({edit:'targets'},'调整月目标'):'<small>进入月份可调整周目标和录入实际值</small>'}</div>
 <p>每项依次显示实际值、目标和完成度。周一至周日为一周，跨月周分段录入，按周查看时合并。</p>
 ${breakdown(ctx,rows,mode)}</section>`
}

function scopes(products,id){
 const list=new Map([['',{title:'全局计划'}]])
 for(const p of products){
  const key=JSON.stringify(['store',p.connection_name,p.customer_id,p.store_id,p.marketplace_id])
  list.set(key,{title:'店铺 · '+p.store_name+' / '+p.connection_name})
 }
 for(const p of products)list.set(id(p),{title:[p.store_name,p.asin,p.sku,p.connection_name].join(' · '),p})
 return list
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
 const record=await db.prepare('SELECT revision,payload FROM ops_journal WHERE '+where+' ORDER BY revision DESC LIMIT 1').bind(...keys).first()
 const revision=record?.revision||0,plan=record?JSON.parse(record.payload):null
 let error='',submitted
 if(request.method==='POST'){
  submitted=new URLSearchParams(await request.text())
  if(submitted.get('revision')!==String(revision))return fail('计划已在其他页面更新，请重新打开后再提交。',409)
  try{
   const next=editPlan(year,plan,submitted,month,today)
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
 let body=dashboard({plan,year,form,today,link,hints},view,month,edit)
 if(error)body=body.replace(/(<input name="([^"]+)" type="number"[^>]* value=")[^"]*"/g,(_,prefix,k)=>prefix+esc(submitted.get(k))+'"')
 return render(`<style>${annualStyle}</style><div class="ap" data-page="P20">
 <header><div><h1>年度目标计划</h1><small>${year} 年　/　${esc(selected.title)}　/　美元 · 件</small></div>
 <form action="/workspace" class="ap-picker">${hidden('tab',25)}<input aria-label="计划年份" type="number" min="1900" max="2199" required name="year" value="${year}">
 <select name="scope" aria-label="计划范围">${[...options].map(([key,s])=>option(key,s.title,scope)).join('')}</select><button>切换</button></form></header>
 ${error?'<div class="warn" role="alert">'+esc(error)+'</div>':revision&&q.get('saved')===String(revision)?'<div class="ap-note" role="status">已保存，目标和完成度已更新。</div>':''}
 ${body}
 <section class="ap-foot"><h2>计算口径</h2>
 <p>各范围独立制定和填报，不互相累加。默认按天数分配，金额精确到分，销量精确到件。年初和年末只计当年日期。</p>
 <p>利润率 = 同期利润合计 ÷ 销售额合计。完成度 = 已填实际值 ÷ 全期目标，允许超过 100%。分母为零或没有数据时显示「—」。</p>
 <small>实际值由人工录入，请保持利润口径一致。日期按北京时间。当前版本 ${revision}　·　<a href="/workspace?tab=10${selected.p?'&amp;product='+encodeURIComponent(scope):''}">运营目标与任务 ↗</a>　<a href="/workspace?tab=19">运营日历 ↗</a></small></section></div>`,error?400:200)
}
