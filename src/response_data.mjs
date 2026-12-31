import {keywordObservations} from './p02_keyword_ranks.mjs'
import {schedule,result,names} from './annual_plan.mjs'
import {profitPeriods} from './profitability.mjs'

const datasets={
 demand:['live_sif_demand'],ranks:['live_sif_ranks'],peers:['live_sif_profiles'],new:['live_sif_profiles'],
 price:['listing','amazon_listing'],traffic:['live_sif_trend'],visits:['conversion','conversion_prior','amazon_sales_traffic'],
 ads:['ad_campaigns','amazon_sp_advertised_product'],conversion:['conversion','conversion_prior','amazon_sales_traffic'],
 sales:['daily_sales','conversion','conversion_prior','amazon_order_metrics','amazon_sales_traffic','msku_periods'],
 profit:['conversion','conversion_prior'],stock:['listing','amazon_inventory'],status:['listing','amazon_listing','amazon_sales_traffic'],
 reviews:['listing'],promo:['listing','amazon_listing','live_sif_profiles'],family:['daily_sales']
}
const array=x=>Array.isArray(x)?x:[]
const valid=Number.isFinite
const date=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&valid(Date.parse(x))
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date(t*1000))
const norm=s=>String(s).trim().toLowerCase().replace(/\s+/g,' ')
const ratio=(a,b)=>valid(a)&&valid(b)&&b>0?100*a/b:null
const sum=(rows,k)=>rows.length&&rows.every(x=>valid(x[k]))?rows.reduce((n,x)=>n+x[k],0):null
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results
export async function loadResponse({db,owner,a,products,topic,c,id}){
 const family=products.filter(p=>p.id===a.id||a.parent_asin&&p.parent_asin===a.parent_asin&&p.connection_id===a.connection_id&&p.customer_id===a.customer_id&&p.store_id===a.store_id&&p.marketplace_id===a.marketplace_id)
 const peers=topic.feeds.includes('family')?family:[a]
 const sets=topic.feeds.flatMap(f=>datasets[f]||[])
 const today=day(Date.now()/1000),year=+today.slice(0,4)
 const [reports,history,plan]=await Promise.all([
  all(db,'SELECT id,report_json,created_at,period_start,period_end FROM chatgpt_analysis_reports WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? ORDER BY created_at DESC,id DESC LIMIT 2',owner,a.id,a.generation,a.sku),
  !sets.length?[]:all(db,`WITH matching AS (
   SELECT id,dataset,row_number() OVER (PARTITION BY dataset ORDER BY acquired_at DESC,id DESC) rn
   FROM mcp_permanent_history WHERE owner_id=? AND dataset IN (SELECT value FROM json_each(?))
   AND json_extract(scope_json,'$.asin') IN (SELECT value FROM json_each(?))
   AND CAST(json_extract(scope_json,'$.store_id') AS TEXT)=?
   AND json_extract(scope_json,'$.connection_id')=? AND length(payload_json)<=500000
   AND (dataset='listing' OR json_extract(scope_json,'$.admission_id') IN (SELECT value FROM json_each(?))))
   SELECT h.id,h.dataset,h.scope_json,h.acquired_at,h.period_start,h.period_end,h.payload_json
   FROM matching m JOIN mcp_permanent_history h ON h.id=m.id
   WHERE m.rn<=CASE WHEN m.dataset='daily_sales' THEN 400 WHEN m.dataset LIKE 'live_sif_%' THEN 32 ELSE 18 END
   ORDER BY h.acquired_at DESC,h.id DESC`,owner,JSON.stringify(sets),JSON.stringify(peers.map(x=>x.asin)),String(a.store_id),a.connection_id,JSON.stringify(peers.map(x=>x.id))),
  topic.code==='M19'?db.prepare("SELECT payload FROM ops_journal WHERE owner_id=? AND admission_id='' AND generation=0 AND sku=? AND item=? ORDER BY revision DESC LIMIT 1").bind(owner,'annual:'+id(a),'annual-'+year).first():null
 ])
 if(topic.feeds.includes('ranks')&&c.keywords.length){
  const scope={customerId:a.customer_id,storeId:a.store_id,connectionName:a.connection_name,marketplaceId:a.marketplace_id,asin:a.asin,sku:a.sku}
  const {latest,words}=await keywordObservations({db,owner,member:a,scope,product:{parentAsin:a.parent_asin}})
  if(latest?.fetched_at){
   const rows=words.filter(w=>w.row?.at===latest.attempted_at).map(w=>({...w.row,keyword:w.keyword}))
   history.push({dataset:'live_sif_ranks',acquired_at:latest.fetched_at,scope_json:JSON.stringify({...a,admission_id:a.id}),payload_json:JSON.stringify({rows})})
  }
 }
 if(sets.includes('live_sif_profiles')&&c.competitors.length){
  const rivals=await all(db,`SELECT m.asin,s.profile_json,s.fetched_at FROM market_competitors m
   JOIN market_competitor_snapshots s ON s.owner_id=m.owner_id AND s.competitor_id=m.id
   WHERE m.owner_id=? AND m.customer_id=? AND m.store_id=? AND m.connection_name=? AND m.marketplace_id=?
   AND m.self_asin=? AND m.self_sku=? AND m.monitor_status='active' AND m.source='manual'
   AND s.status IN ('success','partial') AND s.fetched_at>0`,owner,a.customer_id,a.store_id,a.connection_name,a.marketplace_id,a.parent_asin||a.asin,a.parent_asin?'':a.sku)
  for(const x of rivals){
   const y=JSON.parse(x.profile_json)||{}
   history.push({dataset:'live_sif_profiles',acquired_at:x.fetched_at,scope_json:JSON.stringify({...a,admission_id:a.id}),payload_json:JSON.stringify({rows:[{...y,asin:x.asin,bsr:y.rank}]})})
  }
 }
 history.sort((x,y)=>y.acquired_at-x.acquired_at)
 const docs=reports.map(x=>({...x,body:JSON.parse(x.report_json)}))
 const records=history.flatMap(r=>{
  const s=JSON.parse(r.scope_json),p=JSON.parse(r.payload_json)
  const own=peers.find(x=>x.asin===s.asin&&String(s.customer_id)===String(x.customer_id)&&String(s.store_id)===String(x.store_id)&&s.connection_id===x.connection_id&&(!s.marketplace_id||s.marketplace_id===x.marketplace_id)&&
   (r.dataset==='listing'&&s.admission_id==null?s.sku===x.sku:s.admission_id===x.id&&Number(s.generation)===x.generation))
  if(!own||!p||p.complete===false||p.ok===false||p.history_fallback===true||s.sku!=null&&s.sku!==own.sku||p.sku!=null&&p.sku!==own.sku||p.asin&&p.asin!==own.asin)return []
  return [{...r,p,own}]
 })
 return {docs,today,family,series:buildSeries({topic,a,records,c,docs,plan:plan&&JSON.parse(plan.payload),today})}
}

// Preserve the original grain and separate observations from period totals.
export function buildSeries({topic,a,records,c,docs,plan,today}){
 const has=k=>topic.feeds.includes(k),series=new Map()
 const words=new Set(c.keywords.map(norm)),rivals=new Set(c.competitors)
 const add=(name,object,unit,value,end,source,ref,start='',target=null)=>{
  if(!valid(value)&&!(typeof value==='string'&&value.trim()))return
  if(!date(end)||start&&(!date(start)||start>end))return
  const days=start?1+(Date.parse(end)-Date.parse(start))/86400000:0
  const key=JSON.stringify([name,object,unit,source,days])
  if(!series.has(key))series.set(key,{name,object,unit,source,days,points:new Map()})
  const points=series.get(key).points
  if(!points.has(end))points.set(end,{value,end,start,ref,target})
 }
 for(const r of records){
  const {p,dataset:d,period_start:start,period_end:end,id}=r,rows=array(p.rows),snap=day(r.acquired_at)
  const at=(name,value,unit='',object=a.asin,source='领星 · SKU')=>add(name,object,unit,value,snap,source,id)
  const period=(name,value,unit='',source='领星 · ASIN',object=a.asin)=>{if(start)add(name,object,unit,value,end,source,id,start)}
  if(d==='live_sif_ranks')for(const x of rows){
   if(!words.has(norm(x.keyword)))continue
   for(const [k,label] of [['natural','自然排名'],['sp','广告排名']]){
    if(x[k+'Observed']!==true||x[k+'Old'])continue
    const v=x[k],pos=typeof v==='string'&&/^第\d+页第\d+位/.test(v)
    if(pos||valid(v)&&v>0)add(label,x.keyword,pos?'':'名',v,x[k+'Date']||snap,'SIF',id)
   }
  }
  if(d==='live_sif_demand')for(const x of rows){
   if(!words.has(norm(x.keyword)))continue
   for(const t of array(x.points)){
    add('搜索量',x.keyword,'次',t.volume,t.date,'SIF',id)
    if(t.rank>0)add('搜索排名',x.keyword,'名',t.rank,t.date,'SIF',id)
   }
  }
  if(d==='live_sif_profiles')for(const x of rows){
   if(!rivals.has(x.asin)||x.asin===a.asin)continue
   const peer=(name,value,unit)=>at(name,value,unit,x.asin,'SIF · 竞品')
   if(!has('new'))peer('竞品报价',x.price,'USD')
   if(has('promo')||has('price'))continue
   peer('评论数',x.reviews,'条')
   peer('评分',x.rating,'星')
   for(const b of array(x.bsr))if(b?.category&&b.rank>0)peer(b.category+' 排名',b.rank,'名')
  }
  if(d==='live_sif_trend')for(const x of rows){
   if(x.asin!==a.asin)continue
   for(const t of array(x.daily))for(const [k,label] of [['totalScore','总流量'],['nfScore','自然流量'],['adScore','广告流量']])
    add(label,a.asin,'分',t[k],t.date,'SIF · ASIN',id)
  }
  if(d==='listing'){
   if(has('price')||has('promo'))at('本品报价',p.price,'USD')
   if(has('reviews')){at('评分',p.rating,'星');at('评论数',p.reviews,'条')}
   if(has('stock'))for(const [k,label] of [['fba_available','可售'],['inbound_shipped','在途'],['unfulfillable','不可售']])at(label,p[k],'件')
   if(has('status'))at('在售状态',p.status)
  }
  if(d==='amazon_listing'){
   if(has('status'))at('商品状态',array(p.status).join(' / '),'',a.asin,'Amazon · SKU')
   else for(const x of array(p.offers))if(x.currency==='USD')at('本品报价',x.price,'USD',a.asin,'Amazon · '+(x.type||'SKU'))
  }
  if(d==='amazon_inventory')for(const [k,label] of [['fulfillable','可售'],['inboundShipped','在途'],['unfulfillable','不可售']])at(label,sum(rows,k),'件',a.asin,'Amazon · SKU')
  if(d==='ad_campaigns'&&p.sku===a.sku)for(const x of array(p.campaigns)){
   if(x.state!=='enabled')continue
   const campaign=(name,val,unit)=>period(name,val,unit,'领星 · 活动',x.name+' · '+x.id)
   campaign('花费',x.spend,'USD');campaign('广告销售额',x.sales,'USD');campaign('ACOS',ratio(x.spend,x.sales),'%');campaign('预算',x.budget,'USD')
  }
  if(d==='amazon_sp_advertised_product'){
   const byDay=new Map()
   for(const x of rows){
    if(!byDay.has(x.date))byDay.set(x.date,[])
    byDay.get(x.date).push(x)
   }
   for(const [date,list] of byDay){
    const cost=sum(list,'cost'),sales=sum(list,'sales7d')
    for(const [name,value,unit] of [['花费',cost,'USD'],['广告销售额',sales,'USD'],['ACOS',ratio(cost,sales),'%']])add(name,a.asin,unit,value,date,'Ads · SKU · 7日归因',id,date)
   }
  }
  if(d==='daily_sales')add('日销量',r.own.asin,'件',p.units,p.sales_date,'领星 · ASIN',id,p.sales_date)
  if(d==='amazon_order_metrics'&&p.granularity==='Day')for(const x of rows){
   add('日销量',a.asin,'件',x.units,x.start,'Amazon · SKU',id,x.start)
   if(p.currency==='USD')add('日销售额',a.asin,'USD',x.sales,x.start,'Amazon · SKU',id,x.start)
  }
  if(d==='msku_periods')for(const x of rows)if(x.grain==='store/msku/period'&&x.window?.start)add('销量',a.asin,'件',x.counts?.volume,x.window.end,'领星 · SKU',id,x.window.start)
  if(d==='conversion'||d==='conversion_prior'||d==='amazon_sales_traffic'){
   const amz=d==='amazon_sales_traffic'
   if(amz&&p.grain!=='sku_period')continue
   const sessions=amz?p.traffic?.sessions:p.sessions,units=amz?p.sales?.units:p.units,source=amz?'Amazon · SKU':'领星 · ASIN'
   if(has('status'))period('购物车获得率',p.traffic?.buyBoxPercentage,'%',source)
   if(has('visits')||has('conversion'))period('会话数',sessions,'次',source)
   if(has('conversion')){
    period('件数会话比',ratio(units,sessions),'%',source)
    if(!amz){period('订单数',p.orders,'单');period('订单转化率',ratio(p.orders,sessions),'%')}
   }
   if(has('sales')){
    period('销量',units,'件',source)
    const sales=p.operating?.revenue
    if(amz||sales?.verified&&sales.currency==='USD')period('销售额',amz?p.sales?.revenue:sales.value,'USD',source)
   }
  }
 }
 if(has('profit'))for(const x of profitPeriods(records,a,today)){
  for(const [label,val,unit] of [[x.kind,x.value,'USD'],[x.kind+'率',x.margin,'%'],['销售额',x.sales,'USD'],['广告支出',x.ads,'USD']])if(label)add(label,a.asin,unit,val,x.end,'领星 · ASIN','',x.start)
 }
 if(has('stage')){
  for(const doc of docs)add('阶段判断',a.asin,'',doc.body.stage,doc.period_end,'P04','')
  for(const m of array(docs[0]?.body.monthly))if(/^\d{4}-\d\d$/.test(m.month))add('月销量',a.asin,'件',m.sales,m.month+'-01','P04 · 月份按月初标记','')
 }
 if(has('targets')){
  if(plan)for(const part of schedule(+today.slice(0,4),plan).months.flatMap(x=>x.parts)){
   if(part.key>today||!part.actual)continue
   for(const k of Object.keys(names)){
    const {actual,target}=result(part,k),scale=['profit','sales'].includes(k)?100:1
    if(valid(actual)&&valid(target))add(names[k],a.asin,k==='units'?'件':k==='margin'?'%':'USD',actual/scale,part.end,'年度计划 · SKU','',part.key,target/scale)
   }
  }
  for(const g of c.goals)if(!g.closed)add('目标进度',g.title,g.unit,g.current,day(g.at),'P05 · 手动目标','', '',g.target)
 }
 if(has('strategy'))for(const [label,n] of [['任务总数',c.tasks.length],['待复盘',c.tasks.filter(x=>x.phase==='待复盘').length],['已验证有效',c.tasks.filter(x=>x.review?.decision==='有效').length],['已验证无效',c.tasks.filter(x=>x.review?.decision==='无效').length]])add(label,a.sku,'项',n,today,'P05','')
 return [...series.values()].map(({points,...x})=>{
  const list=[...points.values()].sort((a,b)=>b.end.localeCompare(a.end))
  const now=list[0],prior=x.days?list.find(t=>Date.parse(now.start)-Date.parse(t.end)===86400000):list[1]
  return {...x,list,now,prior}
 })
}
