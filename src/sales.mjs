import {icAll,icParse} from './integration_core.mjs'
import {dailyDates} from './p02_diagnosis.mjs'

const shift=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10)
const valid=n=>Number.isSafeInteger(n)&&n>=0
const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2})

export function salesComparisons(records,a,until){
 const sources=new Map()
 if(!dailyDates({start:until,end:until}).length)return []
 for(const r of records){
  const s=icParse(r.scope_json,null),p=icParse(r.payload_json,null)
  if(!p||s?.admission_id!==a.id||Number(s.generation)!==a.generation||
     s.connection_id!==a.connection_id||String(s.customer_id)!==String(a.customer_id)||
     String(s.store_id)!==String(a.store_id)||s.asin!==a.asin||
     (r.dataset==='daily_sales'?s.sku!=null:s.sku!==a.sku))continue
  const add=(name,start,end,value)=>{
   if(!valid(value)||!dailyDates({start,end}).length||start<r.period_start||end>r.period_end||end>until)return
   if(!sources.has(name))sources.set(name,{values:new Map()})
   const source=sources.get(name),key=start+'/'+end

   // Records come newest first. Never add overlapping snapshots together.
   if(!source.values.has(key))source.values.set(key,value)
  }
  const rows=Array.isArray(p.rows)?p.rows:[]
  if(r.dataset==='daily_sales'&&p.sales_date===r.period_start&&r.period_start===r.period_end){
   add('领星 · 店铺 ASIN',p.sales_date,p.sales_date,p.units)
  }else if(r.dataset==='msku_periods'){
   for(const x of rows)if(x?.grain==='store/msku/period')add('领星 · SKU',x.window?.start,x.window?.end,x.counts?.volume)
  }else if(p.sku===a.sku&&p.asin===a.asin){
   if(r.dataset==='amazon_order_metrics'&&p.granularity==='Day'){
    for(const x of rows)if(x?.start&&dailyDates({start:x.start,end:x.start}).length&&x.endExclusive===shift(x.start,1))
     add('亚马逊订单 · SKU',x.start,x.start,x.units)
   }
   if(r.dataset==='amazon_sales_traffic'&&p.grain==='sku_period')
    add('亚马逊销售与流量 · SKU',r.period_start,r.period_end,p.sales?.units)
  }
 }
 const result=[]
 for(const [name,{values}] of sources){
  const end=until
  function total(start,last){
   const units=dailyDates({start,end:last}).map(d=>values.get(d+'/'+d))
   return units.length&&units.every(valid)?units.reduce((a,b)=>a+b,0):values.get(start+'/'+last)??null
  }
  for(const days of [30,90]){
   const start=shift(end,1-days),priorStart=shift(start,-days),priorEnd=shift(start,-1)
   const points=dailyDates({start,end}).map(date=>({date,units:values.get(date+'/'+date)??null}))
   result.push({name,days,start,end,points,priorStart,priorEnd,now:total(start,end),prior:total(priorStart,priorEnd)})
  }
 }
 return result
}

const count=row=>row.points.filter(p=>valid(p.units)).length

function summary(row){
 const {days,start,end,now,prior}=row
 const change=now===null||prior===null?'':now===prior?' · 与前期持平':
  ' · 较前期'+(now>prior?'增加 ':'减少 ')+fmt(Math.abs(now-prior))+' 件'+(prior?'（'+fmt(Math.abs(now-prior)*100/prior)+'%）':'')
 return `<div class="ba-summary-card"><h3>近 ${days} 天销量</h3>
 <b>${now===null?'—':fmt(now)+' 件'}</b>
 <small>${start} 至 ${end}</small>
 <p>${now===null?'缺少完整周期数据':'日均 '+fmt(now/days)+' 件'+change}</p>
 <small>逐日记录 ${count(row)} / ${days} 天${now!==null&&count(row)<days?' · 总量取自整期汇总':''}</small></div>`
}

function curve(row,nonce){
 const {points,days}=row
 if(!count(row))return '<p class="ba-quiet">此区间暂无逐日销量。请在经营分析中获取按日明细，周期汇总无法还原每天的销量。</p>'
 const step=Math.max(1,Math.ceil(Math.max(...points.map(p=>p.units??0))/4))
 const pitch=66,width=days*pitch
 const x=i=>pitch*(i+.5),y=n=>218-46*n/step
 const levels=Array.from({length:5},(_,i)=>step*i)
 const ticks=levels.map(n=>`<line x1="0" x2="${width}" y1="${y(n)}" y2="${y(n)}" stroke="#d8e4e9"/>`).join('')
 const axis=levels.map(n=>`<text x="92%" y="${y(n)+5}" text-anchor="end">${fmt(n)}</text>`).join('')
 const path=points.map(({units},i)=>units===null?'':(i&&valid(points[i-1].units)?'L':'M')+x(i)+' '+y(units)).join(' ')
 const marks=points.map(({date,units},i)=>{
  const title=date+' · '+(units===null?'未提供':fmt(units)+' 件')
  return `<g data-date="${date}"><title>${title}</title>
   <rect x="${i*pitch}" y="12" width="${pitch}" height="248" fill="transparent"/>
   <text x="${x(i)}" y="249">${date.slice(5)}</text>
   ${units===null?`<text x="${x(i)}" y="204" fill="#8295a4">—</text>`:
    `<circle cx="${x(i)}" cy="${y(units)}" r="4.5" fill="#08776f"/>
    <text x="${x(i)}" y="${y(units)-12}" fill="#075d55" font-weight="600">${fmt(units)}</text>`}</g>`
 }).join('')
 return `<style>
 #daily-sales .daily-plot{display:grid;grid-template-columns:max-content minmax(0,1fr);margin-top:16px}
 #daily-sales .daily-plot svg{display:block;max-width:none;font-size:14px;fill:#41596a}
 #daily-sales .daily-scroll{overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin}
 #daily-sales .daily-scroll g:hover rect{fill:#08776f10}
 #daily-sales .daily-nav{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:12px}
 #daily-sales .daily-nav[hidden]{display:none}
 #daily-sales .daily-nav input{width:100%;margin:0;padding:0;height:44px;accent-color:#08776f;cursor:pointer}
 #daily-sales .daily-nav button{height:44px;padding:0;font-size:22px}
 #daily-sales .daily-nav button:disabled{background:#e6eef1;color:#526b7a;cursor:default}
 </style>
 <div class="daily-plot">
 <svg width="${Math.max(40,fmt(4*step).length*10+12)}" height="266" aria-hidden="true"><text x="4" y="16">件</text>${axis}</svg>
 <div class="daily-scroll" tabindex="0" role="region" aria-label="每日销量曲线，可横向滚动">
 <svg role="img" aria-label="近 ${days} 天每日销量，单位件" width="${width}" height="266" text-anchor="middle" style="width:${width}px;height:266px">
 ${ticks}<path d="${path}" stroke="#08776f" stroke-width="2.6" fill="none" stroke-linejoin="round"/>${marks}</svg></div></div>
 <div class="daily-nav" hidden>
 <button type="button" aria-label="向前一天">‹</button>
 <input type="range" aria-label="滑动查看每日销量" min="0" step="1" max="${days-1}">
 <button type="button" aria-label="向后一天">›</button></div>
 <div class="row"><output></output><small>— 缺少记录 · 0 表示当天无销量</small></div>
 <script nonce="${nonce}">
 (()=>{
  const root=document.getElementById('daily-sales')
  const view=root.querySelector('.daily-scroll'),nav=root.querySelector('.daily-nav')
  const range=nav.querySelector('input'),[prev,next]=nav.querySelectorAll('button')
  const dates=Array.from(view.querySelectorAll('[data-date]'),g=>g.dataset.date)
  const pitch=${pitch},last=${points.findLastIndex(p=>valid(p.units))}
  let right=last
  function sync(){
   const first=Math.max(0,Math.round(view.scrollLeft/pitch))
   right=Math.min(dates.length-1,Math.floor((view.scrollLeft+view.clientWidth)/pitch-.5))
   range.value=view.scrollLeft+view.clientWidth>=view.scrollWidth-1?range.max:String(first)
   const label=dates[first]+' 至 '+dates[Math.max(first,right)]
   range.setAttribute('aria-valuetext',label)
   root.querySelector('output').textContent=label
   prev.disabled=view.scrollLeft<1
   next.disabled=view.scrollLeft+view.clientWidth>=view.scrollWidth-1
  }
  function move(i){
   view.scrollLeft=i>=Number(range.max)?view.scrollWidth:i*pitch
   sync()
  }
  function resize(){
   if(!view.clientWidth)return
   range.max=String(Math.ceil((view.scrollWidth-view.clientWidth)/pitch))
   nav.hidden=view.scrollWidth<=view.clientWidth
   view.scrollLeft=Math.max(0,(right+1)*pitch-view.clientWidth)
   sync()
  }
  range.oninput=()=>move(Number(range.value))
  prev.onclick=()=>move(Math.ceil(view.scrollLeft/pitch)-1)
  next.onclick=()=>move(Math.floor(view.scrollLeft/pitch)+1)
  view.addEventListener('scroll',sync,{passive:true})
  resize()
  new ResizeObserver(resize).observe(view)
 })()
 </script>
 <details><summary>每日明细（${count(row)} / ${days} 天有记录）</summary>
 <div style="max-height:320px;overflow:auto" tabindex="0"><table style="width:100%;text-align:left"><thead><tr><th>日期</th><th>销量（件）</th></tr></thead>
 <tbody>${points.slice().reverse().map(p=>'<tr><td>'+p.date+'</td><td>'+(p.units===null?'未提供':fmt(p.units))+'</td></tr>').join('')}</tbody></table></div></details>`
}

export async function salesPanel({db,owner,a,evidenceIds,selected,urlFor,q,nonce=""}){
 const records=evidenceIds.length?await icAll(db,`SELECT dataset,scope_json,payload_json,period_start,period_end
 FROM mcp_permanent_history WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))
 AND dataset IN ('amazon_order_metrics','amazon_sales_traffic','msku_periods','daily_sales')
 ORDER BY acquired_at DESC,id DESC`,owner,JSON.stringify(evidenceIds)):[]
 const rows=salesComparisons(records,a,selected.period_end)
 const days=q.get('days')==='30'?30:90
 const names=rows.filter(r=>r.days===90).sort((a,b)=>count(b)-count(a)).map(r=>r.name)
 const name=names.find(n=>n===q.get('source'))||names[0]
 const current=rows.filter(r=>r.name===name)
 const link=(n,d,label,active)=>`<a class="ba-link" style="display:inline-flex;min-height:44px;align-items:center;padding:0 12px;border-radius:8px;${active?'background:#e0f3ef;color:#075d55':''}" ${active?'aria-current="true"':''} href="${urlFor(30)}&amp;days=${d}&amp;source=${encodeURIComponent(n)}#daily-sales">${label}</a>`
 return `<section id="daily-sales" style="font-variant-numeric:tabular-nums">
 <div class="ba-head"><h2>每日销量</h2><a class="ba-link" href="${urlFor(16)}">查看证据 →</a></div>
 <div class="row"><div>${names.length>1?names.map(n=>link(n,days,n,n===name)).join(''):name||'当前报告'}</div>
 <div>${[30,90].map(d=>link(name||'',d,d+' 天',days===d)).join('')}</div></div>
 ${name==='领星 · 店铺 ASIN'?'<p class="ba-quiet">包含该店铺此 ASIN 下的全部 SKU。</p>':''}
 ${name?'<div class="grid">'+current.map(summary).join('')+'</div>'+curve(current.find(r=>r.days===days),nonce):
 '<div class="grid"><div class="ba-summary-card"><h3>近 30 天销量</h3><b>—</b></div><div class="ba-summary-card"><h3>近 90 天销量</h3><b>—</b></div></div><p>当前报告未提供逐日销量和完整周期汇总。请获取逐日销量后重新归档。</p>'}
 <div class="row"><a class="ba-link" href="${urlFor(22)}">查看流量变化 →</a><a class="ba-link" href="${urlFor(31)}">核对转化能力 →</a></div></section>`
}
