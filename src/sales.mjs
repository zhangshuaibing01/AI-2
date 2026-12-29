import {icAll,icParse} from './integration_core.mjs'
import {dailyDates} from './p02_diagnosis.mjs'

const shift=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10)
const valid=n=>Number.isSafeInteger(n)&&n>=0
const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2})

export function salesComparisons(records,a,until){
 const sources=new Map()
 for(const r of records){
  const s=icParse(r.scope_json,null),p=icParse(r.payload_json,null)
  if(!p||s?.admission_id!==a.id||Number(s.generation)!==a.generation||
     s.connection_id!==a.connection_id||String(s.customer_id)!==String(a.customer_id)||
     String(s.store_id)!==String(a.store_id)||s.asin!==a.asin||s.sku!==a.sku)continue
  const add=(name,start,end,value)=>{
   if(!valid(value)||!dailyDates({start,end}).length||start<r.period_start||end>r.period_end||end>until)return
   if(!sources.has(name))sources.set(name,{end,values:new Map()})
   const source=sources.get(name),key=start+'/'+end
   if(end>source.end)source.end=end
   // Records come newest first. Never add overlapping snapshots together.
   if(!source.values.has(key))source.values.set(key,value)
  }
  const rows=Array.isArray(p.rows)?p.rows:[]
  if(r.dataset==='msku_periods'){
   for(const x of rows)if(x?.grain==='store/msku/period')add('领星',x.window?.start,x.window?.end,x.counts?.volume)
  }else if(p.sku===a.sku&&p.asin===a.asin){
   if(r.dataset==='amazon_order_metrics'&&p.granularity==='Day'){
    for(const x of rows)if(x?.start&&dailyDates({start:x.start,end:x.start}).length&&x.endExclusive===shift(x.start,1))
     add('亚马逊订单',x.start,x.start,x.units)
   }
   if(r.dataset==='amazon_sales_traffic'&&p.grain==='sku_period')
    add('亚马逊销售与流量',r.period_start,r.period_end,p.sales?.units)
  }
 }
 const result=[]
 for(const [name,{end,values}] of sources){
  function total(start,last){
   const exact=values.get(start+'/'+last)
   if(valid(exact))return exact
   const units=dailyDates({start,end:last}).map(d=>values.get(d+'/'+d))
   return units.length&&units.every(valid)?units.reduce((a,b)=>a+b,0):null
  }
  for(const days of [7,30]){
   const start=shift(end,1-days),priorStart=shift(start,-days),priorEnd=shift(start,-1)
   result.push({name,days,start,end,priorStart,priorEnd,now:total(start,end),prior:total(priorStart,priorEnd)})
  }
 }
 return result
}

export async function salesPanel({db,owner,a,evidenceIds,selected,e,urlFor}){
 const records=evidenceIds.length?await icAll(db,`SELECT dataset,scope_json,payload_json,period_start,period_end
 FROM mcp_permanent_history WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))
 AND dataset IN ('amazon_order_metrics','amazon_sales_traffic','msku_periods')
 ORDER BY acquired_at DESC,id DESC`,owner,JSON.stringify(evidenceIds)):[]
 const rows=salesComparisons(records,a,selected.period_end)
 const cards=rows.map(({name,days,start,end,priorStart,priorEnd,now,prior})=>{
  const delta=now===null||prior===null?'缺少可比数据':now===prior?'持平':
   (now>prior?'增加 ':'减少 ')+fmt(Math.abs(now-prior))+' 件'+(prior?'（'+fmt(Math.abs(now-prior)*100/prior)+'%）':'')
  return `<div class="ba-summary-card"><h3>近 ${days} 天 · ${name}</h3>
   <small>${e(start)} 至 ${e(end)}</small>
   <b>${now===null?'数据不完整':fmt(now)+' 件'}</b>
   <p>${now===null?'':('日均 '+fmt(now/days)+' 件 · ')}${delta}</p>
   <small>前期 ${e(priorStart)} 至 ${e(priorEnd)} · ${prior===null?'未齐':fmt(prior)+' 件'}</small></div>`
 }).join('')
 return `<section style="font-variant-numeric:tabular-nums"><div class="ba-head"><h2>本期与前期销量</h2>
 <a class="ba-link" href="${urlFor(16)}">查看证据 →</a></div>
 ${cards?'<div class="grid">'+cards+'</div>':'<p>本报告缺少可用于近 7 天、30 天对比的 SKU 销量记录。</p>'}
 <p class="ba-quiet">各来源按报告期末前（含当日）最后一个有销量记录的日期计算。缺日不按零件计。</p>
 <div class="row"><a class="ba-link" href="${urlFor(22)}">查看流量变化 →</a><a class="ba-link" href="${urlFor(11)}">核对转化能力 →</a></div></section>`
}
