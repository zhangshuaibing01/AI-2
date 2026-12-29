import {icAll,icParse} from './integration_core.mjs'
import {dailyDates} from './p02_diagnosis.mjs'

const list=value=>Array.isArray(value)?value:[]
const valid=n=>Number.isFinite(n)&&n>=0
const number=n=>valid(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—'
const percent=n=>valid(n)?number(n*100)+'%':'—'
const day=86400000
const iso=t=>new Date(t).toISOString().slice(0,10)
const delta=(now,prior)=>{
 if(!valid(now)||!valid(prior))return '缺少可比数据'
 if(!prior)return now?'前期为 0':'持平'
 const change=(now-prior)/prior
 return change?(change>0?'增加 ':'减少 ')+percent(Math.abs(change)):'持平'
}

// Never supplement a report from a different report, an ASIN sibling or a later refresh.
export function trafficData(records,a){
 const visits=[],sources=[],orders=new Map()
 for(const r of records){
  const s=icParse(r.scope_json,null),p=icParse(r.payload_json,null)
  if(!s||!p||s.admission_id!==a.id||Number(s.generation)!==a.generation||s.asin!==a.asin||
     String(s.customer_id)!==String(a.customer_id)||String(s.store_id)!==String(a.store_id)||
     s.connection_id!==a.connection_id||(s.sku!=null&&s.sku!==a.sku))continue
  const window={start:r.period_start,end:r.period_end}
  const add=(label,w,sessions,units,extra={})=>{
   const days=dailyDates(w).length
   if(!days||!valid(sessions)||w.start<window.start||w.end>window.end)return
   visits.push({id:r.id,label,start:w.start,end:w.end,days,sessions,units,...extra})
  }
  if(r.dataset==='amazon_order_metrics'&&s.sku===a.sku&&p.sku===a.sku&&p.asin===a.asin&&p.complete===true){
   const rows=list(p.rows),key=window.start+'/'+window.end
   if(!orders.has(key)&&rows.length&&rows.every(x=>valid(x?.orders)))orders.set(key,{orders:rows.reduce((n,x)=>n+x.orders,0),orderId:r.id})
  }else if(r.dataset==='amazon_sales_traffic'&&s.sku===a.sku&&p.sku===a.sku&&p.asin===a.asin&&p.grain==='sku_period'){
   const t=p.traffic
   add('亚马逊 · SKU',window,t?.sessions,p.sales?.units,{views:t?.pageViews,browser:t?.browserSessions,app:t?.mobileAppSessions})
  }else if(r.dataset==='msku_periods'&&s.sku===a.sku){
   for(const row of list(p.rows)){
    const c=row?.counts
    if(row?.grain==='store/msku/period')add('领星 · SKU',row.window,c?.sessions_total,c?.volume,{clicks:c?.clicks,orders:c?.order_items})
   }
  }else if(['conversion','conversion_prior'].includes(r.dataset)){
   add('领星 · 店铺 ASIN',window,p.sessions,p.units,{clicks:p.clicks,orders:p.orders})
  }else if(r.source==='sif'&&['period_traffic','live_sif_trend'].includes(r.dataset)){
   const t=r.dataset==='live_sif_trend'?p.rows?.[0]:p
   if(t?.asin!==a.asin)continue
   const relative=t.mode==='relative',dates=dailyDates(window)
   if(relative?!/^近(7|30)天$/.test(t.period):t.mode!=='dated'||!dates.length||
      t.window?.start!==window.start||t.window?.end!==window.end)continue
   const daily=list(t.daily)
   const aligned=dates.length&&daily.length===dates.length&&dates.every((d,i)=>daily[i]?.date===d)
   sources.push({id:r.id,t,daily:aligned?daily:[],acquired:r.acquired_at,
    label:relative?'概览 · '+t.period:'逐日 · '+dates.length+' 天 · '+window.start+' 至 '+window.end})
  }
 }
 // Input is newest acquisition first. Prefer recent SKU windows to ASIN aggregates.
 for(const v of visits)if(v.label==='亚马逊 · SKU')Object.assign(v,orders.get(v.start+'/'+v.end))
 visits.sort((x,y)=>Number(y.label.endsWith('SKU'))-Number(x.label.endsWith('SKU'))||
  y.end.localeCompare(x.end)||Number(y.days===7)-Number(x.days===7)||y.days-x.days)
 return {visits,sources}
}

const style=`<style>
.ba .traffic{font-variant-numeric:tabular-nums;scroll-margin-top:14px}
.traffic .ba-select{min-width:0;max-width:100%}.traffic .ba-select select{min-width:0}
.traffic .tf-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:10px;margin:14px 0}
.traffic .tf-cards>div{background:#f2f6f8;padding:13px 16px;border-radius:10px}
.traffic .tf-cards>div:first-child{background:#e7f5f1}.traffic .tf-cards>div:first-child b{color:#07695f}
.traffic .tf-cards b{font-size:24px}.traffic .tf-cards span{font-size:14px;color:#385466}
.traffic summary{display:flex;align-items:center;min-height:44px;gap:8px;font-weight:600}
.traffic summary:before{content:'＋'}.traffic details[open]>summary:before{content:'−'}
.traffic details{margin-top:12px;padding:4px 0}.traffic .tf-key{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px}
.traffic .tf-key i{display:inline-block;width:12px;height:4px;margin:0 6px 3px 0}
.traffic .tf-share{display:grid;grid-template-columns:minmax(92px,1fr) 2fr 75px 90px;align-items:center;gap:12px;margin:12px 0}
.tf-share span{text-align:right}.tf-share i{display:block;border-radius:6px;height:10px;background:#ebf0f3}
.tf-share i i{background:#08776f}.traffic .ba-table-scroll{max-height:360px}.traffic th{position:sticky;top:0}
.tf-breakdown{container-type:inline-size;margin:14px 0}
.tf-breakdown svg{display:block;width:100%;height:auto;font-family:var(--font)}
.tf-stack{display:none}
@container(max-width:860px){.tf-wide{display:none}.tf-stack{display:block;max-width:480px;margin:auto}.tf-stack svg+svg{border-top:1px solid #e7edf1}}
.traffic .tf-plot{margin-top:12px;background:linear-gradient(#f4f8fa,#fff);padding:12px;border-radius:10px}
.traffic .tf-plot svg{display:block;width:100%;height:145px;overflow:visible}
.traffic .tf-plot small{display:flex;justify-content:space-between}
@media(max-width:650px){.traffic .tf-share{grid-template-columns:1fr auto auto;gap:6px 14px}.tf-share>i{grid-area:2/1/3/-1}}
</style>`

function conversionBlock(v,visits,e){
 if(!v)return '<p>本版报告缺少有效会话数据，暂不能计算转化率。请在下次分析时补充同期会话、订单和销量。</p>'
 const prev=visits.find(x=>x.label===v.label&&x.days===v.days&&x.end===iso(Date.parse(v.start)-day))
 const ratio=(x,k,d='sessions')=>x?.[d]>0&&valid(x[k])?x[k]/x[d]:null
 const rateCard=(title,k)=>{
  const now=ratio(v,k),before=ratio(prev,k)
  const diff=now===null||before===null?null:Number(((now-before)*100).toFixed(2))
  const change=diff===null?'':diff===0?' · 持平':' · '+(diff>0?'+':'')+diff+' 个百分点'
  return '<div><span>'+title+'</span><b>'+percent(now)+'</b><small>前期 '+percent(before)+change+'</small></div>'
 }
 const count=(title,k)=>'<div><span>'+title+'</span><b>'+number(v[k])+'</b><small>前期 '+number(prev?.[k])+'</small></div>'
 const period=x=>e(x.start+' 至 '+x.end+' · #'+x.id+(x.orderId?' / 订单 #'+x.orderId:''))
 return '<p>'+e(v.label)+' · '+v.days+' 天 · '+period(v)+'</p><p class="ba-quiet">'+(prev?'前期 '+period(prev):'缺少同来源、同范围的相邻等长前期')+'</p>'+
 '<div class="tf-cards">'+rateCard('订单转化率','orders')+rateCard('件数转化率','units')+count('会话（次）','sessions')+count('订单（单）','orders')+count('销量（件）','units')+'</div>'+
 (!v.sessions?'<p class="warn">本期会话为 0，无法计算转化率。</p>':'')+
 (!valid(v.orders)?'<p>缺少同周期订单数，不能用销量或订单商品项代替订单数。</p>':'')+
 '<p>每单件数　'+number(ratio(v,'units','orders'))+'　·　前期 '+number(ratio(prev,'units','orders'))+'</p>'+
 '<details><summary>计算方式与市场对比条件</summary><p>订单转化率＝订单 ÷ 会话，件数转化率＝销量 ÷ 会话。两者走势不同时可核查每单件数。领星订单沿用其商品表现字段 order_items。</p><p>市场对比以本版诊断中同周期、同范围、同分母的基准为准。广告点击转化率和头部商品转化份额不能直接对比。</p></details>'
}

function visitBlock(v,visits){
 const end=Date.parse(v.start)-day
 const prev=visits.find(x=>x.label===v.label&&x.days===v.days&&x.end===iso(end))
 const rate=x=>x?.sessions>0&&valid(x.units)?x.units/x.sessions:null
 const card=(name,value,foot='')=>'<div><span>'+name+'</span><b>'+value+'</b><small>'+foot+'</small></div>'
 const compare=prev?'对比 '+prev.start+' 至 '+prev.end+' · #'+prev.id:'本报告缺少同来源、同范围的相邻等长前期'
 const extra=valid(v.views)?card('浏览量（次）',number(v.views),'每次会话浏览 '+(v.sessions?number(v.views/v.sessions)+' 页':'—')):
  valid(v.clicks)?card('广告点击（次）',number(v.clicks),'点击与会话口径不同'):''
 return `<p>${v.label} · ${v.start} 至 ${v.end} · #${v.id}</p>
 <div class="tf-cards">${card('会话数（次）',number(v.sessions),prev?'前期 '+number(prev.sessions)+' · '+delta(v.sessions,prev.sessions):'日均 '+number(v.sessions/v.days))}
 ${extra}${card('销量（件）',number(v.units),prev?'前期 '+number(prev.units):'')}
 ${card('件数 / 会话',percent(rate(v)),prev?'前期 '+percent(rate(prev)):'销量 ÷ 会话数')}</div>
 ${valid(v.browser)||valid(v.app)?'<p>浏览器会话 '+number(v.browser)+' 次　移动应用会话 '+number(v.app)+' 次</p>':''}
 <p class="ba-quiet">${compare}</p>`
}

const series=[['totalScore','总分','#193e60'],['nfScore','自然','#08776f'],['adScore','广告','#b45c17']]
function trend(rows){
 if(!rows.length)return ''
 const max=Math.max(0,...rows.flatMap(r=>series.map(([k])=>valid(r[k])?r[k]:0)))
 const lines=series.map(([k,,color])=>{
  let path='',dots=''
  rows.forEach((r,i)=>{
   if(!valid(r[k]))return
   const x=rows.length===1?300:600*i/(rows.length-1),y=120-120*r[k]/(max||1)
   const connected=valid(rows[i-1]?.[k])
   path+=(connected?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)
   if(!connected&&!valid(rows[i+1]?.[k]))dots+='<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+color+'"/>'
  })
  return '<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2.5" vector-effect="non-scaling-stroke"/>'+dots
 }).join('')
 const count=rows.filter(r=>valid(r.totalScore)).length
 return `<div class="tf-plot"><div class="tf-key">${series.map(([,name,c])=>'<span><i style="background:'+c+'"></i>'+name+'</span>').join('')}<span>总分有效 ${count} / ${rows.length} 天</span></div>
 <small>${number(max)} 分</small><svg role="img" aria-label="SIF 每日流量分，缺失日期断开，具体数值见逐日明细" viewBox="0 0 600 120" preserveAspectRatio="none"><path d="M0 60H600 M0 120H600" stroke="#c5d5dc" stroke-dasharray="4 4"/>${lines}</svg>
 <small><span>${rows[0].date}</span><span>${rows.at(-1).date}</span></small></div>
 <details><summary>逐日明细 · 流量分</summary><div class="ba-table-scroll" tabindex="0" role="region" aria-label="逐日流量分"><table>
 <thead><tr><th scope="col">日期</th>${series.map(([,name])=>'<th scope="col">'+name+'</th>').join('')}</tr></thead>
 <tbody>${rows.map(r=>'<tr><td>'+r.date+'</td>'+series.map(([k])=>'<td>'+number(r[k])+'</td>').join('')+'</tr>').join('')}</tbody></table></div></details>`
}

// Center the expanded slice on the right, facing its child pie.
function trafficBreakdown(t,e){
 const palette=[['#17ae69','#f5a914','#4784bb'],['#ffb400','#ef7534','#ff941b','#be6250'],['#8aa893','#76ba00','#ed6caf','#6b92c5','#9367b6']]
 const titles=['流量构成','广告渠道','推荐来源']
 const groups=[t.overview,t.ad,t.recommend]
 const selected=(x,i)=>i===0?/广告|^ad(?:score)?$/i.test(x.name)||x.key==='ad':
  i===1&&(/recSp/i.test(x.key)||/SP.*推荐|推荐.*SP|recommended SP/i.test(x.wholeName||x.name))
 const tau=2*Math.PI
 const coord=(r,a)=>[r*Math.cos(a),r*Math.sin(a)]
 const wrap=name=>{
  const words=String(name).trim().split(/\s+/)
  if(/^[ -~]+$/.test(name)&&words.length>1&&words.every(w=>w.length<=15)){
   const result=['']
   for(const w of words){
    const next=(result.at(-1)+' '+w).trim()
    if(next.length>15)result.push(w)
    else result[result.length-1]=next
   }
   if(result.length<=3)return result
  }
  const lines=['']
  let width=0
  for(const ch of String(name)){
   const size=ch.charCodeAt(0)>127?1:0.56
   if(width+size>8){lines.push('');width=0}
   lines[lines.length-1]+=ch
   width+=size
  }
  return lines.length>2?[lines[0],lines[1].slice(0,-1)+'…']:lines
 }
 const pies=groups.map((group,i)=>{
  const rows=list(group).filter(x=>x?.name&&valid(x.ratio)&&x.ratio>0&&x.ratio<=1)
  const sum=rows.reduce((a,x)=>a+x.ratio,0)
  const parent=rows.find(x=>selected(x,i))
  const radius=85-i*5
  const empty=!sum||sum>1.005
  const cx=222+444*i
  const title='<text y="-130" text-anchor="middle" fill="#41596a" font-size="16" font-weight="600">'+titles[i]+'</text>'
  if(empty){
   const reason=sum?'占比合计异常':i===2&&t.mode==='dated'?'仅概览提供推荐明细':'暂无可用占比'
   return {cx,radius,body:title+'<circle r="'+radius+'" fill="#f6f9fb" stroke="#b8cbd5" stroke-width="2" stroke-dasharray="5 5"/><text text-anchor="middle" fill="#607584" font-size="15" y="5">'+reason+'</text>'}
  }
  const scale=sum>=.995?sum:1
  if(i===2&&sum>=.995){
   rows.sort((a,b)=>b.ratio-a.ratio)
   rows.push(...rows.splice(1).reverse())
  }
  let angle=i===2?Math.PI/2:parent?-Math.PI*parent.ratio/scale:-Math.PI/2
  const slices=[],labels=[]
  if(parent)rows.unshift(...rows.splice(rows.indexOf(parent),1))
  if(sum<.995)rows.push({name:'未细分',ratio:1-sum,unknown:true})
  for(const [j,x] of rows.entries()){
   const arc=tau*x.ratio/scale,mid=angle+arc/2
   const color=x.unknown?'#dbe3ea':x===parent?palette[i][i===1?2:1]:
    i===0&&/自然/.test(x.name)?palette[0][0]:
    i===1&&/^SBV/i.test(x.name)?'#be6250':
    i===1&&/^SB.*常规/i.test(x.name)?palette[1][0]:
    i===1&&/^SP.*常规/i.test(x.name)?palette[1][1]:
    i===2&&sum>=.995?palette[2][(j===0?0:rows.length-j)%palette[2].length]:
    palette[i][(j-Number(!!parent))%palette[i].length]
   const start=coord(radius,angle),end=coord(radius,angle+arc)
   const desc=e(x.name)+' '+percent(x.ratio)
   const shape=arc>=tau-1e-8?'<circle r="'+radius+'"':'<path d="M0 0L'+start+'A'+radius+' '+radius+' 0 '+Number(arc>Math.PI)+' 1 '+end+'Z"'
   slices.push(shape+' stroke="white" stroke-width="1.1" fill="'+color+'"><title>'+desc+'</title></'+(arc>=tau-1e-8?'circle':'path')+'>')
   const [px,py]=coord(radius,mid)
   labels.push({px,py,color,x,desc})
   angle+=arc
  }
  const lines=[]
  for(const side of [-1,1]){
   const items=labels.filter(v=>side*v.px>=0&&!(side===-1&&v.px===0)).sort((a,b)=>a.py-b.py)
   let prev=-136
   for(const [k,v] of items.entries()){
    const y=Math.min(100-54*(Math.min(4,items.length)-k-1),Math.max(prev+54,v.py*1.16))
    prev=y
    if(items.length>4&&k>=4)continue
    const tx=side*104,parts=wrap(v.x.name)
    if(items.length>3&&parts.length>2)parts.splice(1,2,parts[1]+'…')
    lines.push('<path d="M'+v.px+' '+v.py+' L'+side*94+' '+y+' H'+side*101+'" stroke="'+v.color+'" fill="none"/>'+
     '<text x="'+tx+'" text-anchor="'+(side===1?'start':'end')+'" font-size="14" fill="#193347"><title>'+v.desc+'</title>'+
     parts.map((line,n)=>'<tspan x="'+tx+'" y="'+(y-3+16*(n-parts.length+1))+'">'+e(line)+'</tspan>').join('')+
     '<tspan x="'+tx+'" y="'+(y+15)+'" font-weight="700">'+percent(v.x.ratio)+'</tspan></text>')
   }
  }
  return {cx,radius,body:title+slices.join('')+lines.join(''),angle:parent?Math.min(Math.PI/2,Math.PI*parent.ratio/scale):0,ready:true}
 })
 const bridges=pies.slice(0,2).map((p,i)=>{
  const child=pies[i+1]
  if(!p.angle||!child.ready)return ''
  const [x,y]=coord(p.radius,p.angle)
  return '<polygon fill="#f0f3f5" points="'+[p.cx+x,-y,child.cx,-child.radius,child.cx,child.radius,p.cx+x,y].join(' ')+'"/>'
 }).join('')
 const diagram=(content,w,label)=>'<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+label+'" viewBox="0 -158 '+w+' 300">'+content+'</svg>'
 return '<div class="tf-breakdown"><div class="tf-wide">'+diagram(bridges+pies.map(p=>'<g transform="translate('+p.cx+' 0)">'+p.body+'</g>').join(''),1332,'流量构成、广告渠道与推荐来源，具体占比见下方明细')+'</div><div class="tf-stack">'+pies.map((p,i)=>diagram('<g transform="translate(222 0)">'+p.body+'</g>',444,titles[i])).join('')+'</div></div>'
}

function sourceBlock({t,id,label,daily,acquired},e,stamp,structure=false){
 const bars=group=>list(group).filter(x=>x?.name).map(x=>{
  const ratio=valid(x.ratio)&&x.ratio<=1?x.ratio:null
  return '<div class="tf-share"><div>'+e(x.name)+'</div><i aria-hidden="true">'+(ratio===null?'':'<i style="width:'+100*ratio+'%"></i>')+'</i><span>'+percent(ratio)+'</span><span>'+number(x.score)+' 分</span></div>'
 }).join('')
 const detail=(title,items)=>list(items).length?'<details><summary>'+title+'</summary>'+bars(items)+'</details>':''
 return `<p>SIF · ASIN · ${e(label)} · #${id}</p>
 <p class="ba-quiet">采集于 ${e(stamp(acquired))} 北京时间${t.mode==='relative'?' · 截止日以 SIF 为准':''}</p>
 <div class="row" style="margin-top:16px"><h3>${t.mode==='relative'?'概览得分':'逐日合计'}　${number(t.total)} 分</h3><small>占比以所属上级渠道为基准</small></div>
 ${structure?trafficBreakdown(t,e)+'<details><summary>渠道占比与流量分明细</summary>':''}
 ${bars(t.overview)||'<p>缺少完整的渠道构成。</p>'}
 ${detail('广告渠道细分',t.ad)}${detail('推荐来源细分',t.recommend)}
 ${structure?'</details>':''}
 ${trend(daily)}
 <p class="ba-quiet">流量分衡量相对表现，不能换算为会话数。仅展示来源提供的渠道，未单列的站外流量无法推算。缺失值以 — 标记。</p>`
}

export async function trafficPanel({db,owner,a,evidenceIds,q,selected,tab,e,stamp,urlFor}){
 const records=evidenceIds.length?await icAll(db,`SELECT id,dataset,source,scope_json,payload_json,period_start,period_end,acquired_at
 FROM mcp_permanent_history WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))
 AND dataset IN ('amazon_order_metrics','amazon_sales_traffic','msku_periods','conversion','conversion_prior','live_sif_trend','period_traffic')
 ORDER BY acquired_at DESC,id DESC`,owner,JSON.stringify(evidenceIds)):[]
 if(tab===32){
  // The chart is an ASIN-level observation. Report text and its evidence stay immutable.
  const history=await icAll(db,`SELECT id,dataset,source,scope_json,payload_json,period_start,period_end,acquired_at
   FROM mcp_permanent_history WHERE owner_id=? AND source='sif' AND dataset IN ('period_traffic','live_sif_trend')
   AND json_extract(scope_json,'$.admission_id')=? AND json_extract(scope_json,'$.generation')=?
   AND json_extract(scope_json,'$.asin')=? AND json_extract(scope_json,'$.store_id')=?
   AND json_extract(scope_json,'$.customer_id')=? AND json_extract(scope_json,'$.connection_id')=?
   AND (json_extract(scope_json,'$.sku') IS NULL OR json_extract(scope_json,'$.sku')=?)
   ORDER BY acquired_at DESC,id DESC LIMIT 80`,owner,a.id,a.generation,a.asin,a.store_id,a.customer_id,a.connection_id,a.sku)
  const known=new Set(records.map(r=>r.id))
  records.push(...history.filter(r=>!known.has(r.id)))
 }
 const {visits,sources}=trafficData(records,a)
 const key=x=>x.id+'-'+(x.start||'sif')+(tab===31?'-'+x.end:'')
 const pick=(rows,name)=>rows.find(x=>key(x)===q.get(name))||rows[0]
 if(tab===32)sources.sort((a,b)=>Number(b.t.mode==='relative')-Number(a.t.mode==='relative')||b.acquired-a.acquired||b.id-a.id)
 const visit=pick(visits,'sessions'),source=(tab===32&&sources.find(x=>x.t.period==='近'+q.get('days')+'天'))||pick(sources,'sif')
 const choose=(rows,name,current,other,second,title)=>{
  if(rows.length<2)return ''
  const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+e(v)+'">'
  return `<form class="ba-select" method="get" action="/workspace#tf-${name}">
  ${hidden('tab',tab)+hidden('item',a.id)+hidden('sku',a.sku)+(selected?hidden('version',selected.id):'')+(second?hidden(other,key(second)):'')}
  <select name="${name}" aria-label="${title}统计区间">${rows.map(x=>'<option value="'+key(x)+'" '+(current===x?'selected':'')+'>'+e(x.label+(x.start?' · '+x.days+' 天 · '+x.start+' 至 '+x.end:'')+(tab===32?' · '+stamp(x.acquired):'')+' · #'+x.id)+'</option>').join('')}</select><button>切换</button></form>`
 }
 if(tab===31)return style+'<section class="traffic" id="tf-sessions"><div class="ba-head"><h2>会话与成交</h2>'+choose(visits,'sessions',visit,null,null,'转化')+'</div>'+conversionBlock(visit,visits,e)+'<div class="row">'+[[30,'销量表现'],[22,'流量分析'],[16,'查看证据']].map(([n,title])=>'<a class="ba-link" href="'+urlFor(n)+'">'+title+' →</a>').join('')+'</div></section>'
 if(tab===32){
  const channels=source?sourceBlock(source,e,stamp,true):trafficBreakdown({},e)+'<p>当前商品未关联可核实的 SIF 流量分。请选择周期并点击更新。</p>'
  const issue=new Map([['quota','SIF 额度不足或无法核实'],['auth','请检查 SIF 连接和接口授权'],['busy','该周期正在更新，请稍后查看'],['unavailable','未取得有效的 SIF 流量数据，请稍后重试']]).get(q.get('issue'))
  const note=source&&evidenceIds.includes(source.id)?'本报告关联的 SIF 记录':selected?'商品独立采集记录 · 与历史报告分开统计':'商品独立采集记录'
  return style+`<section class="traffic" id="tf-sif"><div class="ba-head"><h2>渠道占比与趋势</h2>
  <form class="ba-select" method="post" id="tf-update" action="${urlFor(32)}">
   <input type="hidden" name="op" value="refreshTraffic">
   <select aria-label="更新流量周期" name="days"><option value="30">近 30 天</option><option value="7" ${source?.t.period==='近7天'?'selected':''}>近 7 天</option></select>
   <button>更新 SIF 流量</button>
  </form></div>
  <div class="ba-head"><small>${source?note+' · ':''}手动更新消耗 SIF 额度</small>${choose(sources,'sif',source,'sessions',null,'流量分')}</div>
  ${issue?'<p role="alert">'+issue+'。原有记录已保留。</p>':''}
  ${channels}
  ${source&&!list(source.t.recommend).length?'<p class="ba-quiet">该记录未提供推荐来源明细，第三级不推算占比。</p>':''}</section>
  <div class="row"><a class="ba-link" href="${urlFor(22)+(source&&evidenceIds.includes(source.id)?'&amp;sif='+key(source):'')}">查看实际会话与成交 →</a>
  <a class="ba-link" href="${urlFor(21)}">广告表现 →</a><a class="ba-link" href="${urlFor(16)}">查看证据 →</a>
  <a class="ba-link" href="${urlFor(9)}">分析总览 →</a></div>`
 }
 return style+`<section class="traffic" id="tf-sessions"><div class="ba-head"><h2>访问与成交</h2>${choose(visits,'sessions',visit,'sif',source,'会话')}</div>
 ${visit?visitBlock(visit,visits):'<p>本报告未关联可核实的会话数。可从产品经营分析发起新分析，补充亚马逊或领星的会话数据。</p>'}</section>
 <section class="traffic" id="tf-sif"><div class="ba-head"><h2>流量来源与趋势</h2>${choose(sources,'sif',source,'sessions',visit,'流量分')}</div>
 ${source?sourceBlock(source,e,stamp):'<p>本报告未关联 SIF 流量数据，无法判断自然、广告或站外流量占比。</p>'}</section>
 <div class="row">${[[30,'销量表现'],[31,'转化能力'],[14,'关键词分析'],[21,'广告表现'],[16,'查看证据'],[9,'前往经营分析']].map(([n,name])=>'<a class="ba-link" href="'+urlFor(n)+'">'+name+' →</a>').join('')}</div>`
}
