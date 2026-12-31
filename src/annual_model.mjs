// These rules construct a reviewable budget, not a diagnosis or store action.
import {calendar,schedule,fields,PlanError} from './annual_plan.mjs'
export const sum=xs=>xs.reduce((a,b)=>a+b,0)
export const ok=n=>Number.isSafeInteger(n)&&n>=0
const ratio=xs=>xs.map(n=>n/sum(xs))
const indices=Array.from({length:12},(_,i)=>i)
export const monthAt=(end,offset)=>new Date(Date.UTC(+end.slice(0,4),+end.slice(5,7)-1+offset,1)).toISOString().slice(0,7)
export function observe(map,date,value){
 if(!ok(value)||!/^\d{4}-(0[1-9]|1[012])$/.test(date))return
 map.set(date,map.has(date)&&map.get(date)!==value?null:value)
}
export function addMonth(pool,source,key,date,n){
 if(!pool.has(source))pool.set(source,new Map())
 const group=pool.get(source)
 if(!group.has(key))group.set(key,new Map())
 observe(group.get(key),date,n)
}
// An index uses the same members, source, and units throughout the full window.
// Moving the window back by at most two months accommodates publication delays.
export function basket(pool,end,min=1){
 const choices=[]
 for(let lag=0;lag<3;lag++){
  const dates=indices.map(i=>monthAt(end,i-11-lag))
  for(const [source,group] of pool){
   const valid=[...group].filter(([,seq])=>dates.every(d=>ok(seq.get(d))))
   if(valid.length<min)continue
   const values=dates.map(d=>sum(valid.map(([,seq])=>seq.get(d))))
   if(!sum(values))continue
   const prior=dates.map(d=>monthAt(d,-12))
   const priorTotal=valid.every(([,s])=>prior.every(d=>ok(s.get(d))))?sum(prior.map(d=>sum(valid.map(([,s])=>s.get(d))))):null
   const monthly=indices.map(i=>values[dates.findIndex(d=>+d.slice(5)===i+1)])
   choices.push({source,start:dates[0],end:dates.at(-1),members:valid.map(([key])=>key).sort(),monthly,
    totals:valid.map(([,seq])=>sum(dates.map(d=>seq.get(d)))).sort((a,b)=>a-b),
    yoy:priorTotal>0?sum(monthly)/priorTotal-1:null})
  }
  if(choices.length)return choices.sort((a,b)=>b.members.length-a.members.length)[0]
 }
 return null
}
function split(total,weights){
 let acc=0,used=0
 return weights.map((w,i)=>{
  acc+=w
  const next=i===11?total:Math.round(acc*total),value=next-used
  used=next
  return value
 })
}
function blend(parts){
 const weights=ratio(parts.map(p=>p.weight))
 return indices.map(i=>sum(parts.map((p,j)=>p.profile[i]*weights[j])))
}
export function forecast({year,end,own,competitors,search,periods=[],economics,prices=[],allowReference=false}){
 const days=calendar(year).months.map(r=>r.days)
 const self=basket(own,end),rivals=basket(competitors,end,2),words=basket(search,end)
 const signals=[]
 for(const [data,weight,label] of [[self,60,'本品'],[rivals,25,'竞品'],[words,15,'搜索']]){
  if(data)signals.push({label,weight,profile:ratio(data.monthly),...data})
 }
 const market=signals.filter(s=>s.label!=='本品')
 const fallback={label:'日历',weight:100,profile:ratio(days)}
 if(!signals.length)signals.push(fallback)
 const weights=blend(signals)
 const gaps=[]
 let volume=self?sum(self.monthly):null,source=self?.source,window=self?self.start+' — '+self.end:null
 let reference=false
 if(!self){
  const samples=[]
  for(const [name,groups] of own)for(const series of groups.values()){
   for(let lag=0;lag<3;lag++){
    const dates=[]
    for(let j=0;j<12;j++){
     const d=monthAt(end,-j-lag)
     if(!ok(series.get(d)))break
     dates.unshift(d)
    }
    if(!dates.length)continue
    const share=sum(dates.map(d=>weights[+d.slice(5)-1]))
    if(share>0)samples.push({source:name,window:dates[0]+' — '+dates.at(-1),volume:sum(dates.map(d=>series.get(d)))/share,days:dates.length*30,lag})
    break
   }
  }
  for(const p of periods){
   const counts=indices.map(()=>0)
   for(let d=Date.parse(p.start);d<=Date.parse(p.end);d+=86400000)counts[new Date(d).getUTCMonth()]++
   const share=sum(counts.map((n,i)=>n*weights[i]/days[i]))
   if(share>0&&ok(p.units)&&sum(counts)>=30)samples.push({source:p.source,window:p.start+' — '+p.end,volume:p.units/share,days:sum(counts),lag:0})
  }
  const best=samples.sort((a,b)=>b.days-a.days||a.lag-b.lag)[0]
  if(best){
   ;({source,window,volume}=best)
   gaps.push('不足完整一年，按已覆盖月份或日期的季节权重折算，需核对促销、断货和上架日。')
  }else if(allowReference&&rivals?.totals.length>=4){
   volume=rivals.totals[Math.ceil(rivals.totals.length/4)-1]
   reference=true
   source='竞品年销量下四分位 · 对标情景'
   window=rivals.start+' — '+rivals.end
   gaps.push('缺本品销量。这是竞品参照，不代表新品可直接达到。请先验证定价、转化和供应能力。')
  }
 }
 if(!rivals)gaps.push('缺少至少 2 个登记竞品的同源连续 12 个月子体销量，未计竞品季节权重。')
 if(!words)gaps.push('适用关键词无完整年度搜索序列，未计搜索权重。')
 if(!market.length&&!self)gaps.push('缺全年走势，暂按自然天数分配。')
 const growthInputs=signals.filter(s=>s.yoy!=null)
 const growth=reference||!growthInputs.length?0:sum(growthInputs.map(s=>Math.max(-.15,Math.min(.15,s.yoy))*s.weight))/sum(growthInputs.map(s=>s.weight))
 const units=volume==null?null:Math.round(volume*(1+growth))
 let blocked=false
 if(!ok(units)||units<=0||units>9999999999){
  blocked=true
  gaps.push(units===0?'有效销量为零，需核实可售天数。':'缺可用销量基数，请补齐本品连续 30 天销量或完整月销量。')
 }
 if(!economics||!(economics.price>0)||!Number.isFinite(economics.profit)){
  blocked=true
  gaps.push('缺售价或单件毛利，请在商品档案补全利润计算。')
 }else if(economics.profit<=0||economics.profit>economics.price){
  blocked=true
  gaps.push('单件毛利非正或异常，请先复核成本和定价。')
 }
 const valid=prices.filter(n=>n>0).sort((a,b)=>a-b)
 const median=valid.length?(valid[Math.floor(valid.length/2)]+valid[Math.floor((valid.length-1)/2)])/2:null
 if(median&&economics?.price>median)gaps.push('本品售价高于竞品中位价，需验证溢价下的转化率。')
 const months=ok(units)&&units<=9999999999?split(units,weights).map(n=>({
  units:n,sales:economics?.price>0?Math.round(n*economics.price*100):null,
  profit:Number.isFinite(economics?.profit)?Math.round(n*economics.profit*100):null
 })):null
 if(months?.some(m=>!Number.isSafeInteger(m.sales)||!Number.isSafeInteger(m.profit)))blocked=true
 return {source,window,volume:volume==null?null:Math.round(volume),growth,signals,weights,reference,economics,median,priceCount:valid.length,months,gaps,blocked}
}
export function combine(year,items){
 const missing=items.filter(i=>!i.months||i.blocked)
 const months=items.length&&items.every(i=>i.months)?indices.map(i=>Object.fromEntries(fields.map(k=>{
  const values=items.map(x=>x.months[i][k])
  return [k,values.every(Number.isSafeInteger)?sum(values):null]
 }))):null
 const target=months?Object.fromEntries(fields.map(k=>[k,months.every(m=>m[k]!=null)?sum(months.map(m=>m[k])):null])):null
 const usable=!!target&&!missing.length&&target.units<=9999999999&&target.sales>0&&target.sales<=999999999999&&target.profit>0&&target.profit<=target.sales
 const fixed=months?Object.fromEntries(months.map((r,i)=>['m'+(i+1),r])):{}
 const draft={year,items,months,target,usable,fixed}
 if(usable)schedule(year,{target,fixed,actual:{}})
 return draft
}
export async function signature(draft){
 const data=new TextEncoder().encode(JSON.stringify(draft))
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('')
}
export function adopt(draft,old,today,token){
 if(!draft.usable)throw new PlanError('依据不足，无法采用。')
 const fixed={...old?.fixed,...draft.fixed}
 const next={...old,target:draft.target,fixed,actual:old?.actual||{},basis:{
  date:today,token,version:1,items:draft.items.map(x=>({key:x.key,source:x.source,window:x.window,volume:x.volume,growth:x.growth,
   economics:x.economics,signals:x.signals.map(s=>[s.label,s.source,s.start,s.end,s.members?.length]),refs:x.refs,reference:x.reference}))
 }}
 schedule(draft.year,next)
 return next
}
