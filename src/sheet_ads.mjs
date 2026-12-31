// Read-only campaign context. The figures belong to whole campaigns. They
// must never be added to product spend, D07 traffic or D22 ASIN actuals. Only campaign-level rows are exported.
const localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'})
const day=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x
const text=(x,max)=>typeof x==='string'?x.trim().slice(0,max):''
const money=x=>Number.isFinite(x)&&x>=0?x:null
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null

export async function sheetAds(db,owner,a,{ids}={}){
 if(!a?.sku||!a.id||!a.generation||!a.connection_id||!a.asin||!a.store_id||!a.customer_id||a.marketplace_id!=='ATVPDKIKX0DER')return null
 if(ids!==undefined&&(!Array.isArray(ids)||!ids.length||ids.length>120||ids.some(x=>!Number.isSafeInteger(x)||x<=0)))return null
 // Scope is stored at ASIN level by the history trigger. Require the exact
 // SKU from both the request and the snapshot. Filter before picking one
 // receipt and discard group payloads inside D1 (snapshots exceed 100 kB).
 const query=`WITH selected AS (
 SELECT h.id,h.period_start start,h.period_end end,h.acquired_at at,h.payload_json
 FROM chatgpt_mcp_requests q
 JOIN ic_product_admissions p ON p.owner_id=q.owner_id AND p.id=q.admission_id AND p.generation=q.generation
 JOIN ic_connections c ON c.id=p.connection_id AND c.owner_id=p.owner_id AND c.source_type='lingxing_mcp'
 JOIN json_each(q.result_json,'$.evidence') e
 JOIN mcp_permanent_history h ON h.owner_id=q.owner_id AND h.id=json_extract(e.value,'$.id')
 WHERE q.owner_id=? AND q.admission_id=? AND q.generation=? AND p.asin=? AND p.store_id=? AND p.customer_id=? AND p.connection_id=?
 AND p.identity_verified=1 AND p.external_accessible=1 AND p.ops_enabled=1 AND p.status NOT IN ('disabled','blocked','auth_invalid')
 AND q.state IN ('complete','partial') AND q.operation='ad_campaigns' AND json_extract(q.args_json,'$.operation')=q.operation
 AND h.source='lingxing' AND h.dataset='ad_campaigns'
 AND h.id>q.baseline_id AND h.acquired_at>=max(p.created_at,coalesce(p.enabled_at,0),q.started_at)
 AND h.acquired_at<=min(q.completed_at,unixepoch())
 AND json_extract(h.scope_json,'$.admission_id')=p.id AND json_extract(h.scope_json,'$.generation')=p.generation
 AND json_extract(h.scope_json,'$.customer_id')=p.customer_id AND json_extract(h.scope_json,'$.store_id')=p.store_id
 AND json_extract(h.scope_json,'$.connection_id')=p.connection_id AND json_extract(h.scope_json,'$.asin')=p.asin
 AND coalesce(json_extract(h.scope_json,'$.marketplace_id'),'ATVPDKIKX0DER')='ATVPDKIKX0DER'
 AND json_extract(q.args_json,'$.sku')=? AND json_extract(h.payload_json,'$.sku')=json_extract(q.args_json,'$.sku')
 AND coalesce(json_extract(h.scope_json,'$.sku'),json_extract(q.args_json,'$.sku'))=json_extract(q.args_json,'$.sku')
 AND json_extract(q.args_json,'$.start')=h.period_start AND json_extract(q.args_json,'$.end')=h.period_end
 AND json_extract(h.payload_json,'$.window.start')=h.period_start AND json_extract(h.payload_json,'$.window.end')=h.period_end
 AND json_type(h.payload_json,'$.campaigns')='array'
 AND ${ids?'h.id IN (SELECT value FROM json_each(?))':'h.acquired_at>=unixepoch()-86400 AND q.completed_at>=unixepoch()-86400'}
 ORDER BY h.acquired_at DESC,h.id DESC LIMIT 1)
 SELECT s.id,s.start,s.end,s.at,json_extract(s.payload_json,'$.profile') profile,CASE WHEN x.type='object' THEN x.value END item
 FROM selected s LEFT JOIN json_each(s.payload_json,'$.campaigns') x ON x.type='object'`
 const {results}=await db.prepare(query).bind(owner,a.id,a.generation,a.asin,a.store_id,a.customer_id,a.connection_id,a.sku,
  ...(ids?[JSON.stringify(ids)]:[])).all()
 if(!results.length)return null
 const {id,start,end,at}=results[0]
 if(!day(start)||!day(end)||start>end||Date.parse(end)-Date.parse(start)>=180*86400000||end>=localDay.format(at*1000))return null
 const unique=new Map()
 for(const row of results){
  if(!row.item)continue
  const c=JSON.parse(row.item)
  const key=typeof c.id==='string'&&c.id.trim().length<=200?c.id.trim():''
  if(!key)continue
  // An ambiguous campaign ID must not pick an arbitrary copy or state.
  if(unique.has(key)||!['enabled','active','启用','已启用'].includes(text(c.state,40).toLowerCase())){
   unique.set(key,null)
   continue
  }
  const detailComplete=c.detailComplete===true
  const detail=detailComplete&&Array.isArray(c.groups)?c.groups.filter(g=>g&&g.belongs===true&&/^\d+$/.test(g.id)&&['enabled','active'].includes(g.state)).map(g=>({id:String(g.id),bid:money(g.bid),exclusive:g.exclusive===true&&g.skuCoverage==='exclusive',shared:g.skuCoverage==='shared',spend:money(g.spend),clicks:count(g.clicks),orders:count(g.orders),sales:money(g.sales),impressions:count(g.impressions)})):[]
  unique.set(key,{detail,budget:money(c.budget),cycle:text(c.budgetType,32),over:c.overBudget===true,id:key,name:text(c.name,220)||key,type:text(c.type,60),
   spend:money(c.spend),sales:money(c.sales),orders:count(c.orders),clicks:count(c.clicks),impressions:count(c.impressions),
   skuCoverage:detailComplete&&['exclusive','shared','other'].includes(c.skuCoverage)?c.skuCoverage:'unknown',
   exclusive:detailComplete&&c.exclusive===true,detailComplete})
 }
 const campaigns=[...unique.values()].filter(Boolean).sort((a,b)=>(b.spend??-1)-(a.spend??-1))
 return {id,start,end,at,campaigns,profile:String(results[0].profile||'')}
}

// No SKU or child_asin on campaign rows. An observation date is not an
// effective date. Missing attribution maturity is preserved, not inferred.
export function addCampaignEvidence(lx,ads,a){
 if(!ads)return
 const {id,start,end,at,campaigns,profile}=ads
 const b={store_id:a.store_id,marketplace:'US',source_code:'LX',source_locator:'领星 · 启用广告活动',
  batch_id:'lx-'+id,revision_id:'lx-'+id,evidence_id:String(id),observed_at:new Date(at*1000).toISOString(),
  value_basis:'实测',quality_status:'部分',time_grain:'区间'}
 for(const c of campaigns){
  const row={...b,campaign_id:c.id,profile_id:profile,ad_type:c.type,currency_code:'USD'}
  const scope=c.exclusive?'独占':c.skuCoverage==='shared'?'共享':'归属待核'
  ;(lx.data.D21??=[]).push({...row,time_grain:'时点',entity_level:'活动',entity_status:'启用'})
  ;(lx.data.D22??=[]).push({...row,report_level:'活动整体 · '+scope,period_start:start,period_end:end,
   impressions:c.impressions,clicks:c.clicks,spend:c.spend,attributed_sales:c.sales,attributed_orders:c.orders,
   attribution_scope:'活动整体 · '+scope})
 }
 lx.data.D30.push({...b,period_start:start,period_end:end,report_type:'启用广告活动',coverage_scope:'活动整体，非本品合计',report_version:'lx-'+id,record_count:campaigns.length})
 lx.summary.push({id,start,end,at,dataset:'ad_campaigns',label:'启用广告活动',scope:'活动整体，非本品合计',
  metrics:[['启用活动',campaigns.length,'个'],['已核实归属',campaigns.filter(c=>c.detailComplete).length,'个']]})
}
