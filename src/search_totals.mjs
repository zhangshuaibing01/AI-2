import {isDateStr,normalizeKeyword} from './keywords_core.mjs'

// Conflicting values for one term and period cannot be added or resolved by row order.
function record(map,date,value){
 if(!Number.isSafeInteger(value)||value<0)return
 map.set(date,map.has(date)&&map.get(date)!==value?null:value)
}
function completeMonths(weeks){
 const out=new Map()
 for(const month of new Set([...weeks.keys()].map(d=>d.slice(0,7)))){
  const t=new Date(month+'-01')
  t.setUTCDate(1+(7-t.getUTCDay())%7)
  let total=0
  while(t.toISOString().startsWith(month)){
   const v=weeks.get(t.toISOString().slice(0,10))
   if(v==null){total=null;break}
   total+=v
   t.setUTCDate(t.getUTCDate()+7)
  }
  record(out,month,total)
 }
 return out
}
function sum(items,key){
 const dates=new Map()
 for(const item of items)for(const [date,n] of item[key]){
  if(n==null)continue
  const [total,count]=dates.get(date)||[0,0]
  dates.set(date,[total+n,count+1])
 }
 return [...dates].filter(([,p])=>Number.isSafeInteger(p[0])).map(([date,[total,count]])=>[date,total,count])
}
export function searchSeries(words,sections,applicable){
 const series=new Map()
 for(const w of words){
  const key=normalizeKeyword(w.keyword)
  if(!key)continue
  if(!series.has(key))series.set(key,{name:w.keyword,day:new Map(),week:new Map(),month:new Map(),show:false})
  const item=series.get(key)
  item.show ||= applicable.has(w.id)
  let history
  try{history=JSON.parse(w.history_json||'[]')}catch{continue}
  if(Array.isArray(history))for(const p of history){
   if(isDateStr(p?.date)&&new Date(p.date).getUTCDay()===0)record(item.week,p.date,p.volume)
  }
 }
 for(const s of Array.isArray(sections)?sections:[]){
  if(typeof s?.body!=='string'||!s.body.includes('搜索量')||/周搜索|周度|周趋势|广告/.test(s.title))continue
  const [header,...rows]=s.body.trim().split('\n').map(l=>l.trim().replaceAll('｜','|').replace(/^\||\|$/g,'').split('|').map(x=>x.trim()))
  const k=header.indexOf('关键词'),v=header.findIndex(h=>/^(日|月|每日|每月)?搜索量$/.test(h))
  const d=header.findIndex(h=>/^(日期|月份|年月)$/.test(h))
  if(Math.min(k,v,d)<0)continue
  for(const row of rows){
   const item=series.get(normalizeKeyword(row[k])),date=row[d],n=row[v]
   if(!item||!/^([0-9]+|[0-9]{1,3}(,[0-9]{3})+)$/.test(n))continue
   const volume=Number(n.replaceAll(',',''))
   if(/^\d{4}-(0[1-9]|1[012])$/.test(date)&&!header[v].includes('日'))record(item.month,date,volume)
   else if(isDateStr(date)&&!header[v].includes('月'))record(item.day,date,volume)
  }
 }
 const items=[...series.values()]
 if(!items.length)return []
 for(const item of items)item.byWeek=completeMonths(item.week)
 const summary={name:'全部关键词汇总（'+items.length+' 个词）',count:items.length,day:sum(items,'day'),week:sum(items,'week'),month:sum(items,'month')}
 // A monthly curve uses one basis throughout. Prefer complete direct observations.
 summary.derived=!summary.month.some(p=>p[2]===items.length)&&items.some(i=>i.byWeek.size)
 if(summary.derived)summary.month=sum(items,'byWeek')
 const singles=items.filter(i=>i.show).map(i=>{
  const month=sum([i],'month')
  return {name:i.name,day:sum([i],'day'),week:sum([i],'week'),month:month.length?month:sum([i],'byWeek'),derived:!month.length}
 }).sort((a,b)=>Number(!!b.week.length)-Number(!!a.week.length))
 return [summary,...singles]
}
