import {productData} from './annual_data.mjs'
import {monthAt,signature} from './annual_model.mjs'
import {schedule} from './annual_plan.mjs'
import {promotionCandidates} from './keyword_competition.mjs'
import {listingPrice,ownPriceQuery} from './price_position.mjs'
import {icOne} from './integration_core.mjs'
import {isDateStr} from './keywords_core.mjs'

const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
const label=m=>Number(m.slice(5))+' 月'
const money=n=>Number.isFinite(n)?'$'+n.toFixed(2):'待接入数据'
const name=x=>x>=115?'旺季':x<=85?'淡季':'平季'
const later=(a,b)=>a>b?a:b
const ordinal=d=>Number(d.slice(5,7))-1
export function outlook(signals,today){
 const sources=signals.filter(x=>x.label!=='日历')
 const weight=sources.reduce((s,x)=>s+x.weight,0)
 // Compare daily intensity so February isn't automatically a slow month.
 const series=sources.map(x=>{
  const daily=x.monthly.map((n,i)=>{
   const year=Number(x.end.slice(0,4))-(i>ordinal(x.end)?1:0)
   return n/new Date(Date.UTC(year,i+1,0)).getUTCDate()
  })
  const mean=daily.reduce((a,b)=>a+b)/12
  return {...x,index:daily.map(n=>100*n/mean)}
 })
 const at=i=>weight?Math.round(series.reduce((s,x)=>s+x.index[i]*x.weight,0)/weight):null
 return Array.from({length:12},(_,n)=>{
  const month=monthAt(today.slice(0,7),n+1),i=ordinal(month),index=at(i)
  const prev=at((i+11)%12),delta=index===null?null:index-prev
  const stage=index===null?'待核实':name(index)
  const action=index===null?'补齐趋势':index<=85?'控制投入':delta<=-15?'回收预算':delta>=15?'提前测词':index>=115?'守住转化':'稳定验证'
  return {month,index,stage,delta,action,parts:Object.fromEntries(series.map(s=>[s.label,Math.round(s.index[i])]))}
 })
}
export function makeCycle(input,today,date='',duration=7,lead=45){
 const {signals,listing,median,drops,priceCount,cap,words,targets,economics}=input
 const months=outlook(signals,today)
 const earliest=shift(today,lead)
 const recommended=months.find(x=>x.index>=115&&x.month+'-01'>=earliest)||
  months.find(x=>x.index>=115)||months.find(x=>x.delta>=15&&x.index>=100&&x.month+'-01'>=earliest)
 const anchor=date||(recommended?recommended.month+'-01':'')
 if(!date&&!recommended)return {months,steps:[],reason:months[0].index==null?'没有完整年度序列，暂不推断旺季。':'未来 12 个月未见明显旺季或集中上升期。'}
 const m=months.find(x=>x.month===anchor.slice(0,7))||outlook(signals,monthAt(today.slice(0,7),-1)+'-01')[0]
 const stage=m?.stage||'待核实'
 const premium=!!(listing&&median&&priceCount>=2&&listing.price/100>median*1.1)
 const pressure=drops.length>=2||premium
 const slow=stage==='淡季'||(m?.delta??0)<=-15
 const test=slow||pressure||signals.length<2||!(cap>0)||!(economics?.profit>0)||!words.length||!m?.index||!listing||priceCount<2
 const reason=[stage==='待核实'?'按指定日期倒排':label(m.month)+' · '+stage+' · 需求指数 '+m.index,
  signals.length===1?'仅有一类趋势，需交叉验证':'',slow?'需求偏弱或回落':'',premium?'本品报价高于竞品中位价超过 10%':'',drops.length>=2?drops.length+' 个竞品近期降价':'',
  !listing||priceCount<2?'缺近期可比价格':'',!(cap>0)||!(economics?.profit>0)?'缺正向利润依据':'',!words.length?'暂无已通过筛选的推广词':''].filter(Boolean).join(' · ')
 const end=shift(anchor,duration-1)
 const steps=[]
 const add=(key,type,title,start,due,detail)=>{
  const from=shift(anchor,start),until=shift(anchor,due)
  steps.push({key,type,title,start:later(today,from),due:later(today,until),compressed:from<today,detail})
 }
 const target=targets[anchor.slice(0,7)]
 const list=words.map(x=>x.word.slice(0,60)).join('、')
 const stock=target!=null?'当月目标 '+target+' 件。':'未设 SKU 月目标。'
 add('stock','备货','核对可售天数与到货时间',-lead,-Math.min(28,lead),stock+'核对可售、在途和到仓日。若覆盖不到活动结束，缩小范围，暂停扩量。')
 add('price','参考价','核验参考价与成交记录',-35,-28,
  '核对后台参考价、实际成交价、优惠叠加和活动资格。'+(listing?'最近报价 '+money(listing.price/100)+'，仅作对照。':'')+'无有效参考价时先查明原因，不依赖划线折扣。')
 add('deal','活动',test?'核算活动成本，保留小规模方案':'确认活动报名及折扣边界',-28,-21,
  '核对站点报名截止日、费用和最低到手价。扣除折扣、活动费、广告及履约成本后若无正贡献，取消报名或缩减范围。')
 add('trial','关键词',list?'分组试投与排名记录':'补齐关键词投放依据',pressure?-28:-21,-14,
  (list?'本轮候选 '+list+'。逐词记录自然位、广告位、点击、转化和实际 CPA。':'核实适用词、相关性、同周需求、市场 CPA 与本品保本线，缺项时不扩投。')+
  (cap>0?'档案保本 CPA '+money(cap)+'，活动前须按折后利润重算。':''))
 add('rival','竞品',pressure?'优先复核竞品降价与价差':'检查竞争变化和推广效果',pressure?-14:-10,-7,
  (drops.length?'复查 '+drops.slice(0,3).join('、')+' 的降价是否仍在持续。':'对照同规格竞品的到手价、优惠和排名。')+'若流量增加但转化走低，先排查价差与详情页，暂缓加价抢位。')
 add('check','参考价','复核资格、库存和预算上限',-6,-1,
  '重新核验后台参考价和活动状态。确认优惠不叠加超支、履约可用。若试投 CPA 高于折后保本线，暂停扩投并重算。')
 add('live','活动',test?'窗口期保守验证，按日检查':'窗口期分批推进，按日检查',0,duration-1,
  (test?'先解决限制条件，仅保留已验证动作。':'仅对已验证正贡献且库存充足的词分批增加投入。')+'逐日核对销量、转化、广告成本和剩余库存。若增量贡献转负或有断货风险，停止加量。')
 add('review','复盘','活动后收缩投放并验收',duration,duration+6,
  '比对活动前后同星期日均销量、自然位、实际 CPA 和增量毛利。撤回未产生增量的临时预算，保留有效词，更新下一轮排期。')
 steps.sort((a,b)=>a.start.localeCompare(b.start)||a.due.localeCompare(b.due))
 return {months,anchor,end,stage,reason,steps,mode:test?'先验证，再决定投入':'分批推进',target}
}

async function facts(args,a,today){
 const {db,owner,products,id}=args
 const year=Number(today.slice(0,4))+1
 const data=await productData({db,owner,products,id,cache:new Map(),year,today,includePlanning:true},a,false)
 const {terms,market,rivals,cost,journals}=data.planning
 const scope={connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:a.parent_asin||a.asin,sku:a.parent_asin?'':a.sku}
 const [own,rank]=await Promise.all([
  icOne(db,...ownPriceQuery(owner,a)),
  terms.length?promotionCandidates({db,owner,a,products,scope,words:terms,market,cost:cost||null}):{data:[],cap:null}
 ])
 const listing=listingPrice(own,a)
 const recent=t=>t>0&&t*1000>=Date.parse(shift(today,-14)+'T00:00:00+08:00')&&t*1000<=Date.now()
 const priced=market.available.filter(x=>rivals.has(x.asin)&&recent(x.fetched_at)&&x.current.price>0&&Number.isFinite(x.current.price))
 const prices=priced.map(x=>x.current.price).sort((a,b)=>a-b)
 const n=prices.length
 const pairs=priced.filter(x=>x.previous?.price>0&&recent(x.previous_at)&&x.previous_at<x.fetched_at)
 const drops=pairs.filter(x=>x.drop).map(x=>x.asin).sort()
 const targets={}
 for(const r of journals){
  const y=Number(r.item.slice(7))
  if(y<year-1)continue
  for(const m of schedule(y,JSON.parse(r.payload)).months)targets[y+'-'+String(m.m).padStart(2,'0')]=m.target.units
 }
 const words=rank.data.filter(x=>x.priority<=1&&x.date<=today&&x.date>=shift(today,-56)).slice(0,3).map(({word,date,decision,cpa})=>({word,date,decision,cpa}))
 const signals=data.signals.filter(s=>s.label!=='日历').map(({label,weight,start,end,monthly,source,members})=>({label,weight,start,end,monthly,source,count:members.length}))
 return {signals,targets,words,cap:rank.cap,economics:data.economics,terms:terms.length,registered:rivals.size,
  listing:listing&&recent(own.acquired_at)?listing:null,drops,pairs:pairs.length,priceCount:n,median:n?(prices[Math.floor(n/2)]+prices[Math.floor((n-1)/2)])/2:null}
}


const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+e(v)+'">'
const href=params=>'/workspace?'+new URLSearchParams({tab:19,...params})
const dayKey=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
const windowEnd=today=>shift(monthAt(today.slice(0,7),13)+'-01',-1)
const limits=({date,duration,lead},today)=>(!date||isDateStr(date)&&date>=today&&date<=windowEnd(today))&&Number.isInteger(duration)&&duration>=1&&duration<=31&&Number.isInteger(lead)&&lead>=1&&lead<=180
const config=f=>({date:f.get('date')||'',duration:Number(f.get('duration')??7),lead:Number(f.get('lead')??45)})
const itemKey=async (anchor,key)=>{
 const s=await signature(['pace',anchor,key])
 return 'calendar-'+[s.slice(0,8),s.slice(8,12),s.slice(12,16),s.slice(16,20),s.slice(20,32)].join('-')
}
async function generate(args,a,today,options){
 const input=await facts(args,a,today)
 const plan=makeCycle(input,today,options.date,options.duration,options.lead)
 const token=await signature({sku:args.id(a),today,options,plan,input})
 const steps=await Promise.all(plan.steps.map(async s=>({...s,item:await itemKey(plan.anchor,s.key)})))
 return {input,plan:{...plan,steps},token}
}
export async function saveCycle(args,f){
 const {owner,db,products,id,reply,redirect}=args,today=dayKey()
 const a=products.find(p=>id(p)===f.get('product')),options=config(f)
 const fail=(msg,status)=>reply('<p>'+msg+'</p><a href="'+e(href(a?{product:id(a),plan:1}:{}))+'">返回节奏规划</a>',status)
 if(!a)return fail('商品准入已变更。',403)
 if(!limits(options,today))return fail('请检查活动日期、持续天数与备货提前量。',400)
 const {plan,token,input}=await generate(args,a,today,options)
 if(token!==f.get('token'))return fail('日期或数据已变化，请重新预览。',409)
 const selected=new Set(f.getAll('step')),steps=plan.steps.filter(x=>selected.has(x.key))
 if(!steps.length||steps.length!==selected.size)return fail('请勾选需要排入日历的节点。',400)
 const rows=steps.map(s=>({item:s.item,body:{kind:'calendar',title:s.title,type:s.type,status:'计划中',start:s.start,due:s.due,
  note:s.detail+'\n计划窗口 '+plan.anchor+' 至 '+plan.end+'。'+plan.reason,
  cycle:{anchor:plan.anchor,end:plan.end,key:s.key,token,created:today,mode:plan.mode,reason:plan.reason,options,
   sources:input.signals.map(({monthly,...r})=>r)}}}))
 // One atomic insert. Never replace a node that was already reviewed, moved or cancelled.
 const result=await db.prepare(`INSERT OR IGNORE INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload)
  SELECT ?,?,?,?,json_extract(value,'$.item'),1,json_extract(value,'$.body') FROM json_each(?)`)
  .bind(owner,a.id,a.generation,a.sku,JSON.stringify(rows)).run()
 if(!result.meta.changes)return fail('这些节点已经排入日历，请在原记录上调整。',409)
 return redirect(href({product:id(a),day:steps[0].start,view:'period',cycle:plan.anchor})+'#cycles')
}

function cycles(events,today,id){
 const groups=new Map()
 for(const x of events){
  if(!x.cycle||!x.p||x.kind!=='calendar')continue
  const key=JSON.stringify([id(x.p),x.cycle.anchor])
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(x)
 }
 if(!groups.size)return ''
 const rows=[...groups.values()].sort((a,b)=>a[0].cycle.anchor.localeCompare(b[0].cycle.anchor))
 return '<section id="cycles" class="pace"><h2>已排期的运营计划</h2>'+rows.map(group=>{
  group.sort((a,b)=>a.due.localeCompare(b.due))
  const {p,cycle:c}=group[0],active=group.filter(x=>!x.done),late=active.filter(x=>x.due<today)
  const next=active.find(x=>x.start<=today)||active.slice().sort((a,b)=>a.start.localeCompare(b.start))[0],done=group.filter(x=>x.status==='已完成').length
  const monitor=[[103,'价格竞争'],[116,'营销活动'],[106,'关键词动态'],[113,'库存与供应链']].map(([tab,title])=>'<a href="'+e('/workspace?'+new URLSearchParams({tab,product:id(p)}))+'">'+title+' ↗</a>').join('')
  const path=x=>e(href({product:id(p),day:x.due,view:'day'}))+'#agenda'
  const target=next?'<a href="'+path(next)+'">'+(late.length?late.length+' 项逾期 · ':next.start<=today?'进行中 · ':'下一步 · ')+e(next.title)+' →</a>':'本轮已结束'
  return `<details><summary>${e(p.sku)} · ${e(c.anchor)} 至 ${e(c.end)}　完成 ${done} / ${group.length} 项</summary>
   <small>${e(p.store_name)} · ${e(p.asin)} · ${e(c.reason)}</small>
   ${group.map(x=>'<a class="pace-line" href="'+path(x)+'">'+e(x.due)+'　'+e(x.title)+' · '+e(x.status)+' →</a>').join('')}
   <nav class="row">${monitor}</nav>
   <a href="${e(href({product:id(p),plan:1,...c.options,date:c.anchor>=today?c.anchor:''}))}#pace">按最新数据重新评估 →</a>
  </details><div class="row">${target}<small>${next?'截止 '+e(next.due):''}</small></div>`
 }).join('')+'</section>'
}

function chart(plan,product,opts){
 const high=Math.max(115,...plan.months.map(x=>x.index||0))
 return '<div class="pace-months">'+plan.months.map(m=>{
  const target=m.month+'-01',selected=plan.anchor?.startsWith(m.month)
  const url=href({product,plan:1,...opts,date:target})
  return `<a class="pace-month ${m.index===null?'empty-month':m.index>=115?'peak':m.index<=85?'low':''}" ${selected?'aria-current="true"':''} href="${e(url)}#pace" title="${e(m.month+' · '+Object.entries(m.parts).map(([k,v])=>k+' '+v).join(' · '))}">
   <small>${m.month}</small><span class="pace-bar"><i style="height:${100*(m.index??0)/high}%"></i></span>
   <strong>${m.index??'—'}</strong><span>${m.stage}</span><small>${m.action}</small></a>`
 }).join('')+'</div>'
}

function signalsPanel(input,product,plan,today){
 const {signals,median,priceCount,listing,words,cap,terms,drops,registered}=input
 const total=signals.reduce((s,x)=>s+x.weight,0)
 const source=['本品','竞品','搜索'].map(k=>{
  const x=signals.find(t=>t.label===k)
  return '<p>'+k+' · '+(x?e(x.source)+' · '+x.start+' 至 '+x.end+' · '+x.count+' 个样本 · 权重 '+(x.weight/total*100).toFixed(1)+'%':'缺连续 12 个月同口径数据，未计权')+'</p>'
 }).join('')
 const year=(plan.anchor||today).slice(0,4)
 const annual=e('/workspace?'+new URLSearchParams({tab:25,scope:product,year}))
 return `<div class="pace-facts">
 <div><h3>价格与竞争</h3><p>本品报价 ${listing?money(listing.price/100)+' · '+listing.date:'待接入数据'}<br>竞品中位价 ${money(median)} · ${priceCount} / ${registered} 个</p>
 <small>近 14 天 · ${input.pairs?input.pairs+' 个可比竞品中 '+drops.length+' 个降价':'缺少竞品前后两次报价'}。平台参考价与活动资格需在后台核实。</small></div>
 <div><h3>关键词推广</h3><p>${terms} 个适用词 · 保本 CPA ${money(cap)}</p>
 ${words.map(w=>'<small>'+e(w.word)+' · '+e(w.decision)+' · 市场 CPA '+money(w.cpa)+' · '+e(w.date)+'</small>').join('')||'<small>暂无可试投词，需核对同周需求、竞争和获客成本。</small>'}
 <a href="/workspace?tab=37&amp;product=${encodeURIComponent(product)}">查看关键词竞争 →</a></div>
 <div><h3>目标与利润</h3><p>窗口首月目标 ${plan.target==null?'待设置':plan.target+' 件'}<br>单件毛利 ${money(input.economics?.profit)}</p><small>${e(input.economics?.label||'待补充成本与售价')}</small><a href="${annual}">查看年度目标 →</a></div></div>
 <details><summary>预测依据与数据缺口 · 已采用 ${signals.length} / 3 类趋势</summary>${source}
 <p>以各来源历史月日均值相对全年 12 个月日均值的平均数计算指数，基准 100。本品、竞品与搜索默认权重 60、25、15，缺项按剩余权重折算。竞品至少两个。指数 ≥115 为旺季，≤85 为淡季，环比变化 15 点提示节奏变化。</p>
 <p>仅用已存记录估计季节性，促销、缺货和上新可能影响历史表现。近 14 天价差与降价是当前风险提示，不能预测竞品未来报价。各提前天数用于内部准备，实际活动日期与规则以站点后台为准。</p></details>`
}


export async function planner(args,today,events){
 const {products,id,q}=args,product=q.get('product')||''
 const a=products.find(p=>id(p)===product)
 const opts=config(q),show=a&&q.get('plan')==='1'
 const ongoing=cycles(events,today,id)
 if(!products.length)return '<section><h2>运营节奏规划</h2>准入商品后，可按 SKU 预测淡旺季并安排推广。<a href="/workspace?tab=7">前往商品准入 →</a></section>'
 const form=`<form method="get" action="/workspace#pace" class="pace-form">
 ${hidden('tab',19)}${hidden('plan',1)}
 <label>规划商品<select required name="product"><option value="">选择 SKU</option>${products.map(p=>'<option value="'+e(id(p))+'"'+(product===id(p)?' selected':'')+'>'+e([p.store_name,p.asin,p.sku].join(' · '))+'</option>').join('')}</select></label>
 <label>指定开始日（可选）<input type="date" name="date" min="${today}" max="${windowEnd(today)}" value="${e(opts.date)}"></label>
 <label>持续天数<input required type="number" name="duration" min="1" max="31" value="${opts.duration}"></label>
 <label>备货提前天数<input required type="number" name="lead" min="1" max="180" value="${opts.lead}"></label>
 <button>生成节奏草案</button></form>`
 const head=`<section id="pace" class="pace"><div class="row"><h2>运营节奏规划</h2>${show?'<a href="'+e(href({product}))+'">收起草案</a>':'<small>参考价 · 活动 · 关键词 · 备货</small>'}</div>
 <small>留空开始日，按未来 12 个月的需求趋势推荐窗口。已有活动档期可直接指定。</small>${form}`
 if(!show)return head+'</section>'+ongoing
 if(!limits(opts,today))return head+'<p class="warn">请检查日期与天数。</p></section>'+ongoing
 let result
 try{result=await generate(args,a,today,opts)}catch{return head+'<p class="warn">规划数据读取失败，请重新生成。现有排期仍可使用。</p></section>'+ongoing}
 const {input,plan,token}=result
 const trend=chart(plan,product,opts)+signalsPanel(input,product,plan,today)
 const active=events.filter(x=>x.kind==='calendar'&&!x.done)
 const comparable=t=>t==='大促'?'活动':t==='价格'?'参考价':t==='广告'?'关键词':t
 const known=new Map(events.filter(x=>x.p&&id(x.p)===product).map(x=>[x.item,x]))
 const rows=plan.steps.map(s=>{
  const old=known.get(s.item)
  const overlaps=active.filter(x=>x.cycle?.anchor!==plan.anchor&&x.start<=s.due&&x.due>=s.start&&comparable(x.type)===s.type)
  const check=old?'<a href="'+e(href({product,day:old.due,view:'day'}))+'#agenda">'+e(old.status)+' · '+e(old.due)+' →</a>':'<label><input name="step" type="checkbox" value="'+s.key+'" '+(overlaps.length?'':'checked')+'>加入</label>'
  return `<div class="pace-step"><div><span class="tag">${s.type}</span><small>${s.start} 至 ${s.due}</small>${s.compressed?'<small class="alert">准备时间不足，需优先核查</small>':''}</div>
   <div><h3>${e(s.title)}</h3><small>${e(s.detail)}</small>${overlaps.length?'<small class="alert">与已有安排重叠 · '+e(overlaps[0].title)+'</small>':''}</div>${check}</div>`
 }).join('')
 const canSave=plan.steps.some(x=>!known.has(x.item))
 const original=events.find(x=>x.cycle?.anchor===plan.anchor&&x.p&&id(x.p)===product)
 const changes=original&&original.cycle.reason!==plan.reason?'<p class="warn">排期依据已有变化。原判断为 '+e(original.cycle.reason)+'。请核对尚未执行的节点，原排期不会自动变动。</p>':''
 const next=plan.anchor?`<div class="pace-head"><h2>${plan.anchor} 至 ${plan.end} · ${plan.mode}</h2>
  <p>${e(plan.reason)}</p><small>${opts.date?'指定窗口':'按月初估排，非官方活动日期'} · 距开始 ${(Date.parse(plan.anchor)-Date.parse(today))/86400000} 天</small></div>${changes}
  <form method="post" action="/workspace?tab=19">${Object.entries({op:'cycle',product,token,...opts}).map(([k,v])=>hidden(k,v)).join('')}
  ${rows}<div class="row"><small>同一开始日已排的节点保留原设置。仅保存勾选项，不修改价格、库存或广告。</small>
  ${canSave?'<button>将勾选节点排入日历</button>':'<a href="#cycles">查看已排计划 →</a>'}</div></form>`:
  '<p class="warn">'+e(plan.reason)+' 可点击月份排期，或指定已知活动日期。</p>'
 return head+'<h3>未来 12 个月 · 相对需求指数</h3><small>点击月份，以当月 1 日倒排。100 为历史平均水平。</small>'+trend+next+'</section>'+ongoing
}

