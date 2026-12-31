import {planner,saveCycle} from './calendar_plan.mjs'
import {paceStyle} from './calendar_plan_style.mjs'
import {isDateStr,allRows} from './keywords_core.mjs'
import {calendarStyle} from './calendar_style.mjs'

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const types=['大促','参考价','活动','关键词','竞品','备货','广告','上新','价格','复盘','其他']
const statuses=['计划中','已完成','已取消']
const valid=x=>isDateStr(x)&&x>='1900-01-01'&&x<='2199-12-31'
const iso=d=>d.toISOString().slice(0,10)
const move=(day,n)=>iso(new Date(Date.parse(day)+n*86400000))
const diff=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000
const monday=d=>move(d,-((new Date(d).getUTCDay()+6)%7))
const month=(d,n)=>iso(new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7)-1+n,1)))
const short=d=>Number(d.slice(5,7))+'月'+Number(d.slice(8))+'日'
const opt=(v,label,current)=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(label)+'</option>'
const hidden=(name,v)=>'<input type="hidden" name="'+name+'" value="'+esc(v)+'">'
const productLabel=p=>p?[p.store_name,p.asin,p.sku].join(' · '):'全局安排'
// Reserve a scope outside product admissions for account-wide milestones.
const globalKey=['',0,'']
const identity=p=>p?[p.id,p.generation,p.sku]:globalKey
const keyOf=r=>JSON.stringify([r.admission_id,r.generation,r.sku])
const group=rows=>{
 const map=new Map()
 for(const row of rows){
  const key=keyOf(row)
  if(!map.has(key))map.set(key,[])
  map.get(key).push(row)
 }
 return map
}

// Use the same scoped journal and stage-plan parser as P05, in two bulk reads.
export async function loadCalendar({db,owner,selected,assembleContext,reportFields,id}){
 const scope=`WITH allowed(a,g,s) AS (
  SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)
 ) `
 const filter=' WHERE owner_id=? AND (admission_id,generation,sku) IN (SELECT a,g,s FROM allowed)'
 const keys=selected.map(identity)
 const [journal,reports]=await Promise.all([
  allRows(db,scope+'SELECT * FROM ops_journal'+filter+' ORDER BY id DESC',JSON.stringify([...keys,globalKey]),owner),
  selected.length?allRows(db,scope+'SELECT admission_id,generation,sku,'+reportFields+' FROM chatgpt_analysis_reports'+filter+' ORDER BY created_at DESC,id DESC',JSON.stringify(keys),owner):[]
 ])
 const bySku=group(journal),byReport=group(reports),events=[]
 for(const p of [null,...selected]){
  const key=JSON.stringify(identity(p)),logs=bySku.get(key)||[],seen=new Set()
  for(const row of logs){
   if(!row.item.startsWith('calendar-')||seen.has(row.item))continue
   seen.add(row.item)
   const x=JSON.parse(row.payload)
   if(x.kind==='calendar')events.push({...x,p,item:row.item,revision:row.revision,done:x.status!=='计划中'})
  }
  if(!p)continue
  const rs=byReport.get(key)||[],latest=rs[0]?.id
  const c=assembleContext(logs,rs.filter(r=>r.tasks&&r.tasks!=='[]'&&r.tasks!=='null'))
  function add(kind,t,status,done,report){
   const params=new URLSearchParams({tab:10,product:id(p),focus:t.item,...(report?{version:report}:{})})
   const href='/workspace?'+params+'#'+encodeURIComponent(t.item)
   events.push({kind,p,title:t.title,due:t.due,start:t.start,status,done,href,priority:t.priority,pending:!!t.note&&kind!=='goal'&&(!t.review||t.review.decision==='待验证')})
  }
  for(const t of c.tasks){
   if(t.phase==='已取消'||(!t.manual&&t.report!==latest&&!t.revision))continue
   add('task',t,t.phase,t.phase==='已完成',t.report)
  }
  for(const g of c.goals)if(!g.closed)add('goal',g,'待验收',false)
  for(const plan of c.plans)for(const g of plan.targets){
   if(plan.report!==latest&&!g.revision)continue
   if(g.outcome!=='停止执行')add('review',g,g.outcome,g.outcome!=='待验证',plan.report)
  }
 }
 return events.filter(x=>isDateStr(x.due))
}

async function save(args){
 const {request,owner,db,products,id,reply,redirect}=args
 const f=new URLSearchParams(await request.text()),get=k=>(f.get(k)||'').trim()
 if(get('op')==='cycle')return saveCycle(args,f)
 const fail=(msg,status=400)=>reply('<p>'+msg+'</p><a href="/workspace?tab=19">返回运营日历</a>',status)
 const product=get('scope'),p=products.find(x=>id(x)===product)
 if(!f.has('scope')||(product&&!p))return fail('商品未准入或版本已变更。',403)
 const item=get('item'),revision=Number(get('revision'))
 const title=get('title'),type=get('type'),start=get('start'),due=get('due'),note=get('note'),status=get('status')
 if(!/^calendar-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(item)||!Number.isSafeInteger(revision)||revision<0||
  !title||title.length>120||!types.includes(type)||!statuses.includes(status)||!valid(due)||!valid(start)||start>due||note.length>1500)
  return fail('请检查节点名称、类型和日期，准备日不能晚于截止日。')
 const keys=[owner,...identity(p),item]
 const prior=revision?await db.prepare('SELECT payload FROM ops_journal WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? AND item=? AND revision=?').bind(...keys,revision).first():null
 const cycle=prior&&JSON.parse(prior.payload).cycle
 const record=JSON.stringify({kind:'calendar',title,type,start,due,note,status,...(cycle?{cycle}:{})})
 const result=await db.prepare(`INSERT OR IGNORE INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload)
  SELECT ?,?,?,?,?,?,? WHERE ?=COALESCE((SELECT MAX(revision) FROM ops_journal WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? AND item=?),0)`)
  .bind(...keys,revision+1,record,revision,...keys).run()
 if(!result.meta.changes)return fail('节点已保存或被其他人更新，请刷新后核对。',409)
 return redirect('/workspace?'+new URLSearchParams({tab:19,day:due,view:'day',saved:item,...(product?{product}:{})})+'#agenda')
}

function editor({x,products,id,product,day}){
 const item=x?.item||'calendar-'+crypto.randomUUID()
 return `<form class="editor" method="post" action="/workspace?tab=19">
 ${hidden('item',item)}${hidden('revision',x?.revision||0)}
 ${x?hidden('scope',x.p?id(x.p):''):'<label class="wide">适用范围<select name="scope">'+opt('','全局安排 · 全部商品可见',product)+products.map(p=>opt(id(p),productLabel(p),product)).join('')+'</select></label>'}
 <label class="wide">节点名称<input name="title" required maxlength="120" placeholder="例如：春季备货确认" value="${esc(x?.title)}"></label>
 <label>类型<select name="type">${types.map(k=>opt(k,k,x?.type)).join('')}</select></label>
 <label>状态<select name="status">${statuses.map(k=>opt(k,k,x?.status)).join('')}</select></label>
 <label>开始准备<input name="start" type="date" required value="${esc(x?.start||day)}"></label>
 <label>截止日期<input name="due" type="date" required value="${esc(x?.due||day)}"></label>
 <label class="wide">执行说明（可选）<textarea rows="2" name="note" maxlength="1500" placeholder="准备内容、负责人或验收标准">${esc(x?.note)}</textarea></label>
 <button class="wide">${x?'保存变更':'保存节点'}</button></form>`
}

const names={task:'任务',review:'复核',goal:'目标',calendar:'节点'}
const label=x=>x.prep?'准备':x.type||names[x.kind]
const order=(a,b)=>a.due.localeCompare(b.due)||(a.priority||'P1').localeCompare(b.priority||'P1')||a.title.localeCompare(b.title)
const actionable=x=>!x.done
const weekDays=['一','二','三','四','五','六','日']

export async function calendarPage(args){
 const {q,products,id,request,reply,render}=args
 if(request.method==='POST')return save(args)
 if(!['GET','HEAD'].includes(request.method))return reply('不支持此请求',405)
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date())
 const day=valid(q.get('day'))?q.get('day'):today
 const product=q.get('product')||'',week=q.get('span')==='week'
 const selected=products.filter(p=>!product||id(p)===product)
 if(product&&!selected.length)return reply('商品未准入或版本已变更。<a href="/workspace?tab=19">查看全部商品</a>',403)
 const kind=Object.hasOwn(names,q.get('kind'))?q.get('kind'):''
 const view=['late','now','next','check','day','period'].includes(q.get('view'))?q.get('view'):'next'
 const params={tab:19,day,span:week?'week':'month',view,...(product?{product}:{}),...(kind?{kind}:{})}
 const link=(changes,hash='')=>esc('/workspace?'+new URLSearchParams({...params,...changes})+hash)
 const all=await loadCalendar({...args,selected})
 const events=all.filter(x=>!kind||x.kind===kind).sort(order)
 const live=events.filter(actionable)
 const first=week?monday(day):month(day,0),last=week?move(first,6):move(month(day,1),-1)
 const gridStart=monday(first),gridEnd=move(monday(last),6)
 const end=move(today,6)
 const pins=events.flatMap(x=>x.start&&x.start<x.due?[{...x,prep:true,due:x.start,deadline:x.due},x]:[x]).sort(order)
 const days=new Map()
 for(const x of pins){
  if(!days.has(x.due))days.set(x.due,[])
  days.get(x.due).push(x)
 }
 const lists={
  late:['已逾期',live.filter(x=>x.due<today)],
  now:['今日安排',pins.filter(x=>!x.done&&x.due===today)],
  next:['未来 7 天',pins.filter(x=>!x.done&&x.due>=today&&x.due<=end)],
  check:['待复盘与验收',events.filter(x=>x.pending||(!x.done&&(x.status==='待复盘'||x.kind==='review'||x.kind==='goal')))],
  day:[short(day)+' · '+ '周'+weekDays[(new Date(day).getUTCDay()+6)%7],days.get(day)||[]],
  period:[week?'本周安排':'本月安排',pins.filter(x=>x.due>=first&&x.due<=last)]
 }
 const summary=['late','now','next','check'].map(k=>{
  const [name,items]=lists[k]
  return `<a class="${k}" href="${link({view:k,day:today},'#agenda')}" ${view===k?'aria-current="true"':''}><span>${name}</span><b>${items.length}</b></a>`
 }).join('')
 const cells=[]
 for(let d=gridStart;d<=gridEnd;d=move(d,1)){
  const items=days.get(d)||[],n=items.length,cap=week?6:2
  const preview=items.slice().sort((a,b)=>Number(a.done)-Number(b.done)).slice(0,cap)
  const text=preview.map(x=>`<span class="pin ${x.done?'closed':x.prep?'prep':x.kind}">${x.done?esc(x.status)+' · ':!x.prep&&d<today?'逾期 · ':''}${label(x)} · ${esc(x.title)}</span>`).join('')
  cells.push(`<a href="${link({day:d,view:'day'},'#agenda')}" class="cell${d===today?' today':''}${d<first||d>last?' outside':''}" aria-label="${d}，${n} 项"${day===d?' aria-current="date"':''}>
  <span class="num">${+d.slice(8)}</span>${n?'<span class="count">'+n+'</span>':''}${text}${n>cap?'<span class="more">另有 '+(n-cap)+' 项</span>':''}</a>`)
 }
 const detail=x=>{
  const delta=diff(x.due,today)
  const timing=x.done?x.status:x.prep?(delta<0?'准备日':delta===0?'今天开始准备':delta+' 天后准备'):delta<0?'逾期 '+(-delta)+' 天':delta===0?'今天到期':'还剩 '+delta+' 天'
  const info=x.prep?'截止 '+x.deadline:x.start&&x.start!==x.due?'准备期 '+x.start+' 至 '+x.due:''
  return `<div class="entry" ${x.item&&q.get('saved')===x.item?'role="status"':''}>
   <div class="row"><small>${x.due} · ${label(x)}${x.priority?' · '+esc(x.priority):''}</small><span class="${!x.done&&delta<0&&!x.prep?'alert':''}">${esc(timing)}</span></div>
   <h3>${esc(x.title)}</h3><small>${esc(productLabel(x.p))}</small>
   ${info?'<small>'+esc(info)+'</small>':''}
   ${x.href?`<div class="row"><small>${esc(x.status)}${x.pending?' · 反馈待复盘':''}</small><a href="${esc(x.href)}">${x.kind==='task'?'查看任务':'查看目标'} →</a></div>`:
   `<p>${esc(x.note)}</p><details><summary>编辑节点与状态</summary>${editor({x:x.prep?{...x,due:x.deadline}:x,id})}</details>`}
  </div>`
 }
 const [heading,items]=lists[view]
 const underway=live.filter(x=>x.start&&x.start<today&&x.due>today)
 const inProgress=underway.length&&['now','next'].includes(view)?`<details class="underway"><summary>准备中 · ${underway.length} 项</summary>
 ${underway.map(x=>'<a href="'+link({day:x.due,view:'day'},'#agenda')+'">'+esc(x.title)+' · '+short(x.due)+' 截止 →</a>').join('')}</details>`:''
 const range=week?first.slice(0,4)+' 年 '+short(first)+' – '+short(last):day.slice(0,4)+' 年 '+Number(day.slice(5,7))+' 月'
 const turn=n=>link({day:week?move(day,7*n):month(day,n),view:'period'},'#board')
 const savedIndex=items.findIndex(x=>x.item&&x.item===q.get('saved'))
 const page=Math.min(Math.max(savedIndex>=0?1+Math.floor(savedIndex/20):parseInt(q.get('page'))||1,1),Math.max(1,Math.ceil(items.length/20)))
 const filters=Object.entries(params).filter(([k])=>!['product','kind'].includes(k)).map(([k,v])=>hidden(k,v)).join('')
 return render(`<div class="oc" data-page="P14">${calendarStyle}${paceStyle}
 <header><div><h1>运营日历</h1><small>${today} · 北京时间　${selected.length} 个 SKU</small></div>
 <a class="btn" href="${link({create:1},'#create')}">＋ 新建节点</a></header>
 ${q.has('create')?`<section id="create"><div class="row"><h2>新建运营节点</h2><a href="${link({})}">取消</a></div>${editor({products,id,product,day})}</section>`:''}
 ${await planner(args,today,all)}
 <form class="scope" method="get">${filters}
 <select aria-label="商品范围" name="product">${opt('','全部商品',product)}${products.map(p=>opt(id(p),productLabel(p),product)).join('')}</select>
 <select aria-label="节点类型" name="kind">${opt('','全部类型',kind)}${Object.keys(names).map(k=>opt(k,{calendar:'运营节点',review:'阶段复核',task:'运营任务',goal:'手动目标'}[k],kind)).join('')}</select>
 <button>筛选</button>${product||kind?'<a href="'+link({product:'',kind:''})+'">重置</a>':''}</form>
 <nav class="totals" aria-label="重点跟进">${summary}</nav>
 <div class="layout" id="board">
 <section class="board"><div class="row tools">
 <div class="switch"><a href="${turn(-1)}" aria-label="上一${week?'周':'月'}">‹</a><h2>${range}</h2><a href="${turn(1)}" aria-label="下一${week?'周':'月'}">›</a></div>
 <div class="switch"><a href="${link({day:today,view:'day'},'#board')}">今天</a><a ${!week?'aria-current="true"':''} href="${link({span:'month',view:'period'},'#board')}">月</a><a ${week?'aria-current="true"':''} href="${link({span:'week',view:'period'},'#board')}">周</a></div></div>
 <div class="days${week?' week':''}">${weekDays.map(x=>'<small>周'+x+'</small>').join('')}${cells.join('')}</div>
 <div class="row foot"><small>点击日期查看明细 · 准备日和截止日分别计入安排</small><a href="${link({view:'period'},'#agenda')}">查看整${week?'周':'月'} →</a></div>
 </section>
 <section id="agenda"><div class="row"><h2>${heading}</h2><small>${items.length} 项</small></div>
 ${view==='next'?'<small>'+short(today)+' – '+short(end)+' · 含今天</small>':''}
 ${savedIndex>=0?'<p class="tag">节点已保存</p>':''}
 ${inProgress}
 ${items.slice((page-1)*20,page*20).map(detail).join('')||'<p class="empty">暂无安排</p>'}
 <div class="row">${page>1?'<a href="'+link({page:page-1},'#agenda')+'">上一页</a>':''}${items.length>page*20?'<a href="'+link({page:page+1},'#agenda')+'">下一页</a>':''}</div>
 <a class="add" href="${link({create:1},'#create')}">＋ 为 ${short(day)} 安排节点</a>
 </section></div>
 <small>自动显示最新报告建议、手动任务、已反馈的往期任务及目标复核日。全局节点在所有商品下可见。日历仅用于排期，不会自动调整店铺。</small></div>`)
}
