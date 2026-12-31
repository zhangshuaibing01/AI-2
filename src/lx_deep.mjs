import {readContent} from './lx_content.mjs'
import {icConnectionCreds,icMcpOpen} from './integration_core.mjs'
import {profileConnection} from './profile_mcp.mjs'
const unwrap=x=>x?.data?.data??x?.data??x
const rows=x=>[x,x?.list,x?.rows,x?.records,x?.data].find(Array.isArray)||[]
const keys=x=>Object.keys(x||{}).slice(0,250)
const scalar=(x,rx)=>Object.fromEntries(Object.entries(x||{}).filter(([k,v])=>rx.test(k)&&(['number','boolean'].includes(typeof v)||typeof v==='string'&&v.length<250)))
export async function deepRead(db,master,a,scope,b,check){
 const c=await profileConnection(db,1,scope)
 if(!c||c.id!==a.connection_id||c.admission_id!==a.id||c.admission_generation!==a.generation)throw Error('scope')
 const cred=await icConnectionCreds(db,1,master,c),url=new URL(cred.address)
 if(url.protocol!=='https:'||!/(^|\.)lingxing\.com$/.test(url.hostname))throw Error('source')
 const m=await icMcpOpen(cred.address,cred.key,18000,cred.header_name),schemas=new Map()
 const sid=String(a.store_id),asin=a.asin,msku=scope.sku,start=b.start,end=b.end
 const identity={customer_id:a.customer_id,store_id:a.store_id,connection_id:a.connection_id,admission_id:a.id,generation:a.generation,asin,sku:msku}
 const evidence=[],issues=[]
 async function call(toolId,params){
  if(!schemas.has(toolId))schemas.set(toolId,unwrap(await m.call('search',{toolId})))
  const d=schemas.get(toolId)
  if(d?.toolType!=='read'||d.toolId!==toolId||Object.keys(params).some(k=>!d.inputSchema.properties[k])||!await check())throw Error('scope')
  return unwrap(await m.call('action',{toolId,params}))
 }
 async function save(dataset,payload){
  if(!await check())throw Error('scope')
  const raw=JSON.stringify(payload)
  for(let i=0;i<raw.length;i+=16000){
   const data=raw.length<=16000?raw:JSON.stringify({part:i/16000,parts:Math.ceil(raw.length/16000),fragment:raw.slice(i,i+16000)})
   const rec=await db.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(1,'lingxing',?,?,unixepoch(),?,?,?,?)").bind(dataset,b.request_id+':'+evidence.length,start,end,JSON.stringify(identity),data).run()
   evidence.push({id:rec.meta.last_row_id,source:'lingxing',dataset,period_start:start,period_end:end})
  }
 }
 async function attempt(name,fn){try{await fn()}catch{issues.push(name)}}
 const mode=b.targets[0]
 if(mode.startsWith('lx_content')){
  const checks=await readContent(call,save,{asin,sid,msku,start,end},mode)
  return {evidence,complete:checks.every(x=>!x.failed&&x.returned!=null),note:checks.map(x=>x.tool+' '+(x.failed?'读取失败':x.returned==null?'无明细列表':x.items.length+' 条匹配')).join('，')}
 }
 if(mode==='lx_finance'||mode==='lx_deep'){
  await attempt('利润报表',async()=>{
   const args={sids:[Number(sid)],startDate:start,endDate:end,searchField:'seller_sku',searchValue:[msku],currencyCode:'USD',isMonthly:false}
   const d=await call('finance_amazon_profit_msku_total',args)
   await save('lx_finance',{tool:'finance_amazon_profit_msku_total',args,fields:keys(d),values:scalar(d,/./)})
  })
 }
 if(mode==='lx_360'||mode==='lx_retry'||mode==='lx_deep'){
  await attempt('商品范围',async()=>{
   const stores=await call('asin360_product_store_options',{search_type:'msku',search_value:msku})
   const hit=rows(stores).some(x=>String(x.sid??x.store_id)===sid)
   if(!hit){await save('lx_shape',{storeKeys:keys(stores),fields:keys(rows(stores)[0])});throw Error('shop')}
   const base={summary_field:'msku',msku,turn_on_summary:'0',currency_code:'USD'}
   const detail=await call('asin360_product_detail',{...base,sids:[Number(sid)]})
   const item=rows(detail)[0]||detail
   if(!item||item.msku&&item.msku!==msku||item.asin!==asin||item.parent_asin&&item.parent_asin!==a.parent_asin){await save('lx_shape',{detail:keys(item),hasMsku:item?.msku===msku,hasAsin:item?.asin===asin});throw Error('item')}
   const period={...base,date_start:start,date_end:end,sids:[sid]}
   for(const tool of ['asin360_settlement_profit_summary','asin360_settlement_fee_breakdown','sales_stats_stockout_daily_history','asin360_overview_trend'])await attempt(tool,async()=>{
    const args=tool.startsWith('sales_')?{storeId:sid,asin,msku,beginDate:start,endDate:end}:tool.endsWith('trend')?{...period,sids:sid,date_summary_type:'1',same_week_compare:0,week_day:-1}:period
    const d=await call(tool,args)
    if(tool.endsWith('trend'))await save('lx_overview',{fields:keys(d),rowFields:keys(rows(d)[0]),rows:rows(d).map(x=>scalar(x,/date|stock|available|inventory|deliver|promise|ship|fba|quantity|sessions|volume|order_items/i))})
    else await save('lx_'+tool.replace('asin360_','').replace('sales_stats_',''),{tool,data:d})
   })
  })
 }
 if(mode==='lx_terms'||mode==='lx_retry'||mode==='lx_deep')await attempt('广告搜索词',async()=>{
  const snap=await db.prepare('SELECT snapshot_json FROM p02_ad_campaign_diagnostics WHERE owner_id=1 AND admission_id=? AND generation=? AND start_date=? AND end_date=?').bind(a.id,a.generation,start,end).first()
  const data=JSON.parse(snap.snapshot_json)
  if(data.sku!==msku||!data.profile)throw Error('scope')
  const active=new Map(data.campaigns.filter(c=>c.state==='enabled').map(c=>[c.id,c]))
  const list=[],seen=new Set()
  let fields=[],complete=false
  for(let page=1;page<=15;page++){
   const d=await call('ad_campaign_search_term_report',{profile_ids:[Number(data.profile)],report_date:start+' - '+end,asin,page,length:200,with_ring:false})
   const part=rows(d)
   if(!fields.length)fields=keys(part[0])
   const sig=JSON.stringify(part)
   if(seen.has(sig))break
   seen.add(sig)
   for(const x of part){
    const c=active.get(String(x.campaign_id))
    if(!c||x.profile_id&&String(x.profile_id)!==String(data.profile)||x.asin&&x.asin!==asin)continue
    list.push({...scalar(x,/^(campaign_id|ad_group_id|query|search_term|customer_search_term|search_text|target|keyword|match_type|clicks|impressions|spends|sales|orders|direct_sales|direct_orders|ad_units|acos|cpc|currency_code)$/),coverage:c.skuCoverage,activity:c.name})
   }
   if(part.length<200){complete=true;break}
  }
  await save('lx_search_terms',{fields,complete,list})
 })
 if(mode==='lx_delivery'||mode==='lx_retry'||mode==='lx_deep')await attempt('配送',async()=>{
  const page=Number(b.targets[1]||1)
  if(!Number.isInteger(page)||page<1||page>100)throw Error('page')
  const orders=rows(await call('amazon_sales_order_list',{sids:sid,startDate:start,endDate:end,searchField:'asin',searchValue:asin,exactSearch:1,pageNo:page,pageSize:200,isMcfOrder:'0'}))
  const own=orders.filter(x=>String(x.sid)===sid&&Array.isArray(x.slist)&&x.slist.some(y=>y.asin===asin||y.msku===msku||y.sellerSku===msku))
  const output={page,matched:own.length,returned:orders.length,fields:keys(orders[0]?.slist?.[0]),samples:[]}
  const grouped=new Map()
  for(const x of own)if(x.purchaseDateLocal&&x.amazonOrderId)grouped.set(x.purchaseDateLocal.slice(0,10),x)
  for(const [day,x] of [...grouped].slice(-15))await attempt(day,async()=>{
   const detail=await call('amazon_sc_order_detail',{sid,amazonOrderId:x.amazonOrderId})
   if(String(detail.sid)!==sid||detail.amazonOrderId!==x.amazonOrderId||detail.purchaseDateLocal?.slice(0,10)!==day)throw Error('scope')
   const date=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d/.test(v)?v.slice(0,19):null
   output.samples.push({day,ordered:date(x.purchaseDateLocal),earliest:date(detail.earliestDeliveryDateLocaleISO),latest:date(detail.latestDeliveryDateLocaleISO),estimated:date(detail.estimatedArrivalDateLocaleISO)||date(detail.estimatedArrivalDate),shipped:date(detail.shipmentDate)})
  })
  await save('lx_delivery',output)
 })
 return {evidence,complete:false,note:'领星专项读取 '+evidence.length+' 个分片。'+(issues.length?'未完成 '+issues.join('、'):'按各报表口径核对。')}
}
