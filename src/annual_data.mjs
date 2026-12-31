import {icAll,icParse} from './integration_core.mjs'
import {sheetHistory} from './sheet_store.mjs'
import {loadParentKeywords} from './p05_parent_keywords.mjs'
import {loadKeywordScope,applicable,getKeywordRule} from './keyword_scope.mjs'
import {normalizeKeyword,isDateStr} from './keywords_core.mjs'
import {searchSeries} from './search_totals.mjs'
import {comparisonRows} from './market_competition.mjs'
import {salesComparisons} from './sales.mjs'
import {profitPeriods} from './profitability.mjs'
import {estimate} from './unit_profit.mjs'
import {schedule} from './annual_plan.mjs'
import {addMonth,combine,forecast,monthAt,ok,sum} from './annual_model.mjs'

const shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10)
const fullMonth=(start,end)=>isDateStr(start)&&start.endsWith('-01')&&shift(monthAt(start.slice(0,7),1)+'-01',-1)===end
const validMonth=d=>/^\d{4}-(0[1-9]|1[012])$/.test(d)
function daily(input,rows,label){
 const map=new Map()
 for(const [d,n] of rows){
  if(!ok(n)||!isDateStr(d)||d>=input.today)continue
  map.set(d,map.has(d)&&map.get(d)!==n?null:n)
 }
 const dates=[...map.keys()].sort(),end=dates.at(-1)
 for(const d of dates){
  if(!d.endsWith('-01'))continue
  const values=[]
  for(let t=d;t.slice(0,7)===d.slice(0,7);t=shift(t,1))values.push(map.get(t))
  if(values.every(ok))addMonth(input.own,label,'self',d.slice(0,7),sum(values))
 }
 if(!end||end<shift(input.today,-45))return
 for(const days of [90,30]){
  const values=Array.from({length:days},(_,i)=>map.get(shift(end,-i)))
  if(values.every(ok))input.periods.push({start:shift(end,1-days),end,units:sum(values),source:label})
 }
}
function keywordData(input,words,sections,label){
 const series=searchSeries(words,sections,new Set(words.map(w=>w.id))).slice(1)
 for(const item of series)for(const [date,n] of item.month)
  addMonth(input.search,item.derived?label+' · 完整周汇总':'报告月搜索量',normalizeKeyword(item.name),date,n)
}
function uploads(input,files,ctx){
 const {a,allowed,rivals,single,family}=ctx
 const sales=[],weekly=new Map()
 const index=new Map(files.filter(f=>f.facets?.records).map(f=>[f.batch,new Map(f.facets.records.map(x=>[x.row,x]))]))
 for(const f of files){
  const facets=index.get(f.batch)||new Map()
  for(const x of f.rows){
   if(/无效|冲突|待核|隔离/.test(x.quality_status)||x.marketplace&&x.marketplace!=='US')continue
   const facet=facets.get(Number(x.source_locator?.split('!').pop()))
   const month=validMonth(x.period_type)?x.period_type:!x.business_date&&fullMonth(x.period_start,x.period_end)?x.period_start.slice(0,7):
    (x.period_type==='月'||x.time_grain==='月')&&isDateStr(x.business_date)?x.business_date.slice(0,7):null
   if(f.table==='D13'&&rivals.has(x.child_asin)&&!family.has(x.parent_asin)&&/子体|子\s*ASIN|child/i.test(x.entity_level||'')){
    const date=month||(facet?.asin===x.child_asin&&facet.units===x.sales_volume?facet.period:null)
    if(validMonth(date))addMonth(input.competitors,f.code+' · '+(x.model_id||x.sales_basis||'子体月销量'),x.child_asin,date,x.sales_volume)
   }
   if(f.table==='D10'&&allowed.has(normalizeKeyword(x.query_raw))){
    const term=normalizeKeyword(x.query_raw)
    if(month&&x.time_grain!=='周'&&x.period_type!=='周')addMonth(input.search,f.code+' 月搜索量',term,month,x.search_volume)
    else if((x.period_type==='周'||x.time_grain==='周')&&isDateStr(x.business_date)){
     if(!weekly.has(f.code))weekly.set(f.code,new Map())
     const g=weekly.get(f.code)
     if(!g.has(term))g.set(term,[])
     g.get(term).push({date:x.business_date,volume:x.search_volume})
    }
   }
   if(f.table==='D07'&&single&&x.child_asin===a.asin&&x.report_scope==='全量'&&/子体|子\s*ASIN/i.test(x.report_level)){
    if(x.report_grain==='日')sales.push([x.business_date,x.ordered_units])
    else if(fullMonth(x.period_start,x.period_end))addMonth(input.own,'亚马逊业务报告','self',x.period_start.slice(0,7),x.ordered_units)
   }
  }
 }
 daily(input,sales,'亚马逊业务报告')
 for(const [label,g] of weekly)keywordData(input,[...g].map(([keyword,history],id)=>({keyword,id,history_json:JSON.stringify(history)})),[],label)
}
// Only complete, currently selected batches. Never combine old and new versions of a sheet.
async function sheets(db,o,a,input,ctx){
 const selected=(await sheetHistory(db,o,a)).filter(x=>x.selected&&['D07','D10','D13'].includes(x.table))
 const ids=selected.flatMap(x=>x.ids)
 if(!ids.length)return
 if(ids.length>120){input.notes.push('上传表超过 120 个分片，本轮未引用。');return}
 const rows=await icAll(db,`SELECT id,payload_json FROM mcp_permanent_history WHERE owner_id=? AND dataset='sheet_upload'
 AND source='mixed' AND id IN (SELECT value FROM json_each(?)) AND json_extract(scope_json,'$.connection_id')=?
 AND json_extract(scope_json,'$.asin')=? ORDER BY id DESC`,o,JSON.stringify(ids),a.connection_id,a.asin)
 if(rows.length!==ids.length){input.notes.push('上传批次不完整，未计入。');return}
 const files=rows.map(r=>JSON.parse(r.payload_json))
 input.refs.push(...ids)
 uploads(input,files,ctx)
}
// Variant comparison tabs and weekly SIF exports can exist only as raw evidence.
// Select their headers before loading page fragments, preserving the upload scope.
async function rawTrends(db,o,a,input,ctx){
 const where=`owner_id=? AND source='mixed' AND json_extract(scope_json,'$.admission_id')=?
 AND json_extract(scope_json,'$.generation')=? AND json_extract(scope_json,'$.sku')=?
 AND json_extract(scope_json,'$.store_id')=? AND json_extract(scope_json,'$.customer_id')=?
 AND json_extract(scope_json,'$.connection_id')=? AND json_extract(scope_json,'$.asin')=?`
 const keys=[o,a.id,a.generation,a.sku,a.store_id,a.customer_id,a.connection_id,a.asin]
 const meta=await icAll(db,`SELECT id,dataset,entity_key,payload_json FROM mcp_permanent_history WHERE ${where}
 AND (dataset IN ('sheet_raw_tab','sheet_original') OR (dataset='sheet_raw_page' AND entity_key LIKE '%:0'
 AND instr(substr(payload_json,1,600),'周搜索量')>0)) ORDER BY id DESC`,...keys)
 const headers=new Set(meta.filter(r=>r.dataset==='sheet_raw_page').map(r=>r.entity_key.slice(0,-2)))
 const files=new Map(meta.filter(r=>r.dataset==='sheet_original').map(r=>[r.entity_key,JSON.parse(r.payload_json)]))
 const tabs=[],seen=new Set()
 let size=0
 for(const r of meta.filter(r=>r.dataset==='sheet_raw_tab')){
  const t=JSON.parse(r.payload_json),f=files.get('raw:'+t.upload)
  if(!f||!['S','E'].includes(f.origin))continue
  const k=JSON.stringify([f.name,t.name])
  if(seen.has(k))continue
  seen.add(k)
  const variants=/变体对比/.test(t.name)&&f.origin==='E'&&String(f.name).toUpperCase().includes(a.asin)
  if(!variants&&!headers.has(r.entity_key))continue
  if(!t.parts||size+t.characters>3000000){input.notes.push('部分原表过大或不完整，未计入。');continue}
  size+=t.characters
  tabs.push({...t,variants,id:r.id,prefix:r.entity_key+':'})
 }
 if(!tabs.length)return
 const parts=await icAll(db,`SELECT entity_key,json_extract(payload_json,'$.data') part FROM mcp_permanent_history
 WHERE ${where} AND dataset='sheet_raw_page' AND rtrim(entity_key,'0123456789') IN (SELECT value FROM json_each(?))`,...keys,JSON.stringify(tabs.map(t=>t.prefix)))
 const pages=new Map(parts.map(r=>[r.entity_key,r.part]))
 for(const t of tabs){
  const text=Array.from({length:t.parts},(_,i)=>pages.get(t.prefix+i)).join('')
  const tab=text.length===t.characters&&icParse(text)
  if(tab?.name!==t.name||!Array.isArray(tab.rows)||tab.rows.length!==t.rows)continue
  const [h=[],...rows]=tab.rows
  if(t.variants&&h[1]==='ASIN'&&h[2]==='SKU'){
   for(const row of rows)if(ctx.rivals.has(row[1])){
    for(let j=3;j<h.length;j++){
     const n=String(row[j]??'').replaceAll(',','').trim()
     if(validMonth(h[j])&&/^\d+$/.test(n))addMonth(input.competitors,'卖家精灵 · 变体对比',row[1],h[j],Number(n))
    }
   }
  }else if(h[0]==='日期'&&String(h[1]).includes('周搜索量')){
   const keyword=normalizeKeyword(String(h[1]).split('的')[0])
   if(!ctx.allowed.has(keyword))continue
   const history=rows.map(r=>({date:String(r[0]).replace(/^周:/,''),volume:/^\d[\d,]*$/.test(r[1])?Number(String(r[1]).replaceAll(',','')):null}))
   keywordData(input,[{keyword,id:t.id,history_json:JSON.stringify(history)}],[],'SIF 原表')
  }else continue
  input.refs.push(t.id)
 }
}
async function marketData(db,owner,a,products){
 const [market,words,state]=await Promise.all([
  comparisonRows({db,owner,a,products}),
  loadParentKeywords(db,owner,{connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:a.parent_asin||a.asin,sku:a.parent_asin?'':a.sku}),
  loadKeywordScope(db,owner,a)
 ])
 return {market,words,state}
}
export async function productData({db,owner,year,today,products,cache,id,includePlanning=false},a,allowReference){
 const key=id(a),parent=a.parent_asin||a.asin
 const peers=products.filter(p=>p.connection_id===a.connection_id&&p.store_id===a.store_id&&p.customer_id===a.customer_id&&p.marketplace_id===a.marketplace_id)
 const single=peers.filter(p=>p.asin===a.asin).length===1
 const family=new Set(peers.flatMap(p=>[p.asin,p.parent_asin]).filter(Boolean))
 const cacheKey=JSON.stringify([a.connection_id,a.customer_id,a.store_id,a.marketplace_id,parent,a.parent_asin?'':a.sku])
 if(!cache.has(cacheKey))cache.set(cacheKey,marketData(db,owner,a,products))
 const {market,words,state}=await cache.get(cacheKey)
 const terms=words.filter(w=>applicable(getKeywordRule(state,w.id),state.groups,a.asin))
 const allowed=new Set(terms.map(x=>normalizeKeyword(x.keyword)))
 const rivals=new Set(market.all.filter(r=>r.active&&!family.has(r.asin)&&!family.has(r.parent_asin)&&!family.has(r.current?.sifParentAsin)).map(r=>r.asin))
 const prices=market.available.filter(r=>rivals.has(r.asin)&&r.fetched_at*1000>=Date.parse(today)-90*86400000).map(r=>r.current.price).filter(Number.isFinite)
 const input={year,today,end:monthAt(today.slice(0,7),-1),own:new Map(),competitors:new Map(),search:new Map(),periods:[],prices,allowReference,notes:[],refs:[]}
 const args=[owner,a.id,a.generation,a.sku]
 const [cost,report,days,journals]=await Promise.all([
  db.prepare("SELECT revision,payload FROM ops_journal WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? AND item='unit-profit' ORDER BY revision DESC LIMIT 1").bind(...args).first(),
  db.prepare('SELECT id,report_json,evidence_json,period_end FROM chatgpt_analysis_reports WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? AND asin=? AND connection_id=? AND store_id=? AND customer_id=? ORDER BY created_at DESC,id DESC LIMIT 1').bind(...args,a.asin,a.connection_id,a.store_id,a.customer_id).first(),
  single?icAll(db,'SELECT sales_date,units FROM p02_daily_sales WHERE owner_id=? AND admission_id=? AND generation=? AND sales_date BETWEEN ? AND ? ORDER BY sales_date',owner,a.id,a.generation,monthAt(input.end,-25)+'-01',today):[],
  icAll(db,`SELECT item,revision,payload FROM ops_journal WHERE id IN (
   SELECT max(id) FROM ops_journal WHERE owner_id=? AND admission_id='' AND generation=0 AND sku=?
   AND item BETWEEN ? AND ? GROUP BY item) ORDER BY item`,owner,'annual:'+key,'annual-'+(Number(today.slice(0,4))-3),'annual-'+Math.max(year,Number(today.slice(0,4))))
 ])
 daily(input,days.map(d=>[d.sales_date,d.units]),'领星日销量 · 单 SKU 子体')
 const actuals=[],seen=new Set()
 for(const r of journals){
  if(seen.has(r.item))continue
  seen.add(r.item)
  const y=Number(r.item.slice(7)),plan=JSON.parse(r.payload)
  for(const m of schedule(y,plan).months){
   const date=y+'-'+String(m.m).padStart(2,'0')
   if(m.filled===m.count&&date<=input.end){
    addMonth(input.own,'年度计划实绩','self',date,m.actual.units)
    if(m.actual.units>0&&m.actual.sales>0&&date>=monthAt(input.end,-11))actuals.push({...m.actual,date})
   }
   if(y===year)addMonth(input.own,'上年手动补录','self',(y-1)+date.slice(4),plan.priorUnits?.[m.key])
  }
 }
 const data=icParse(report?.report_json,{})
 if(single)for(const m of data.monthly||[])if(validMonth(m.month)&&m.month<=report.period_end.slice(0,7))addMonth(input.own,'P04 报告月销量','self',m.month,m.sales)
 if(report){
  input.report=report.id
  const records=await icAll(db,`SELECT id,dataset,scope_json,payload_json,period_start,period_end FROM mcp_permanent_history
   WHERE owner_id=? AND id IN (SELECT value FROM json_each(?)) AND dataset IN ('conversion','conversion_prior','msku_periods','amazon_order_metrics','amazon_sales_traffic','daily_sales')
   ORDER BY acquired_at DESC,id DESC`,owner,report.evidence_json)
  input.refs.push(...records.map(r=>r.id))
  if(report.period_end<today&&report.period_end>=shift(today,-45)){
   for(const r of salesComparisons(records,a,report.period_end))if((single||r.name.includes('SKU'))&&ok(r.now))input.periods.push({start:r.start,end:r.end,units:r.now,source:r.name})
  }
  const period=single&&profitPeriods(records, a,shift(today,-1)).find(r=>r.kind==='毛利'&&r.days>=30&&r.count>0&&r.sales>0&&r.value!=null&&r.end>=shift(today,-90))
  if(period)input.economics={price:period.sales/period.count,profit:period.per,label:'领星毛利 '+period.start+' 至 '+period.end}
 }
 if(!single)input.notes.push('同一子体有多个 SKU，已排除 ASIN 日销量、未拆分的报告月销量和合并毛利。')
 const unit=icParse(cost?.payload)
 if(unit?.asin===a.asin&&unit.inputs){
  const {profit}=estimate(unit.inputs)
  if(unit.inputs.sale>0&&profit!=null)input.economics={price:unit.inputs.sale,profit,label:'商品档案 · 试算 V'+cost.revision}
 }
 if(!input.economics&&actuals.length){
  const per=k=>sum(actuals.map(r=>r[k]))/100/sum(actuals.map(r=>r.units))
  input.economics={price:per('sales'),profit:per('profit'),label:'已填实绩 · '+actuals.map(x=>x.date).join('、')}
 }
 if(!input.economics&&unit?.asin===a.asin&&unit.inputs?.sale>0)
  input.economics={price:unit.inputs.sale,profit:null,label:'商品档案 · 仅售价'}
 keywordData(input,terms,data.sections,'关键词库 SIF')
 keywordData(input,market.history.filter(x=>allowed.has(normalizeKeyword(x.keyword))).map((x,id)=>({id,keyword:x.keyword,history_json:JSON.stringify(x.points)})),[],'SIF 存档')
 const ctx={a,allowed,rivals,single,family}
 await sheets(db,owner,a,input,ctx)
 await rawTrends(db,owner,a,input,ctx)
 const result=forecast(input)
 return {...result,...(includePlanning?{planning:{terms,market,rivals,cost,journals}}:{}),key,asin:a.asin,sku:a.sku,store:a.store_name,refs:input.refs,report:input.report,registered:rivals.size,terms:allowed.size,gaps:[...input.notes,...result.gaps]}
}
export async function buildDraft({db,owner,products,options,scope,year,today,id}){
 const selected=options.get(scope)
 const list=products.filter(p=>!scope||(selected.p?id(p)===scope:options.get(id(p))[selected.level]===scope))
 list.sort((a,b)=>id(a).localeCompare(id(b)))
 const items=[],cache=new Map()
 for(let i=0;i<list.length;i+=3){
  const batch=await Promise.all(list.slice(i,i+3).map(a=>productData({db,owner,products,year,today,id,cache},a,list.length===1)))
  items.push(...batch)
 }
 return combine(year,items)
}
