// Read only persisted Lingxing refresh receipts. An admission is shared by its
// SKUs, but SKU observations and listing snapshots are not interchangeable.
const localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'})
const day=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v
const quantity=v=>Number.isSafeInteger(v)&&v>=0?v:null
const money=v=>Number.isFinite(v)&&v>=0?v:null
const verified=v=>v?.verified===true&&v.currency==='USD'?money(v.value):null
const defined=entries=>entries.filter(([,v])=>v!=null)
const empty=()=>({data:{D07:[],D08:[],D27:[],D30:[]},summary:[]})

async function receipts(db,owner,a,ids){
 // Snapshots without a matching receipt are not substitutes for this request.
 // In particular listing history has no generation of its own. Require both
 // the receipt for the current admission generation and the exact SKU.
 const query=`SELECT h.id,h.dataset,h.period_start start,h.period_end end,h.acquired_at at,
 h.payload_json,h.scope_json,q.request_id,q.args_json
 FROM chatgpt_mcp_requests q
 JOIN ic_product_admissions p ON p.owner_id=q.owner_id AND p.id=q.admission_id AND p.generation=q.generation
 JOIN ic_connections c ON c.id=p.connection_id AND c.owner_id=p.owner_id AND c.source_type='lingxing_mcp'
 JOIN json_each(q.result_json,'$.evidence') e
 JOIN mcp_permanent_history h ON h.owner_id=q.owner_id AND h.id=json_extract(e.value,'$.id')
 WHERE q.owner_id=? AND q.admission_id=? AND q.generation=? AND p.asin=? AND p.store_id=? AND p.customer_id=? AND p.connection_id=?
 AND p.identity_verified=1 AND p.external_accessible=1 AND p.ops_enabled=1 AND p.status NOT IN ('disabled','blocked','auth_invalid')
 AND q.state IN ('complete','partial') AND q.operation IN ('conversion','profile','inventory')
 AND h.source='lingxing' AND h.dataset IN ('conversion','conversion_prior','msku_periods','listing')
 AND h.id>q.baseline_id AND h.acquired_at>=max(p.created_at,coalesce(p.enabled_at,0),q.started_at)
 AND h.acquired_at<=min(q.completed_at,unixepoch()) AND length(h.payload_json)<65536
 AND ${ids?'h.id IN (SELECT value FROM json_each(?))':'h.acquired_at>=unixepoch()-86400 AND q.completed_at>=unixepoch()-86400'}
 ORDER BY h.acquired_at DESC,h.id DESC LIMIT 120`
 const result=await db.prepare(query).bind(owner,a.id,a.generation,a.asin,a.store_id,a.customer_id,a.connection_id,...(ids?[JSON.stringify(ids)]:[])).all()
 const rows=[]
 for(const r of result.results){
  const s=JSON.parse(r.scope_json),args=JSON.parse(r.args_json)
  if(!s||!args||s.customer_id!==a.customer_id||s.store_id!==a.store_id||s.asin!==a.asin||
    (s.connection_id!=null&&s.connection_id!==a.connection_id)||(s.sku!=null&&s.sku!==a.sku))continue
  if(r.dataset==='listing'){
   if(!['profile','inventory'].includes(args.operation)||args.sku!==a.sku||s.connection_id!==a.connection_id||
      s.marketplace_id!==a.marketplace_id||s.sku!==a.sku||
      (s.admission_id!=null&&s.admission_id!==a.id)||(s.generation!=null&&s.generation!==a.generation))continue
  }else{
   if(s.admission_id!==a.id||s.generation!==a.generation||args.operation!=='conversion'||
      !day(r.start)||!day(r.end)||r.end<r.start||r.end>=localDay.format(r.at*1000))continue
   if(r.dataset==='msku_periods'){
    if(s.connection_id!==a.connection_id||s.sku!==a.sku||args.sku!==a.sku)continue
   }else if(r.dataset==='conversion'&&(r.start!==args.start||r.end!==args.end))continue
  }
  const values=JSON.parse(r.payload_json)
  if(values&&typeof values==='object')rows.push({...r,values})
 }
 return rows
}

export async function lxSheets(db,owner,a,{ids}={}){
 const out=empty(),{data,summary}=out
 if(ids!==undefined&&(!Array.isArray(ids)||!ids.length||ids.length>120||ids.some(i=>!Number.isSafeInteger(i)||i<=0)))return out
 if(!a?.sku||!a.store_id||!a.asin||!a.connection_id||!a.customer_id||a.marketplace_id!=='ATVPDKIKX0DER')return out
 const rows=await receipts(db,owner,a,ids)
 const base=(r,sku=false)=>({
  store_id:a.store_id,marketplace:'US',child_asin:a.asin,...(sku?{seller_sku:a.sku}:{}),
  source_code:'LX',source_locator:'领星 MCP · '+r.dataset,batch_id:'lx-'+r.id,revision_id:'lx-'+r.id,
  evidence_id:String(r.id),observed_at:new Date(r.at*1000).toISOString(),
  period_start:r.start,period_end:r.end,time_grain:r.start?'区间':'时点',value_basis:'实测',quality_status:'通过'
 })
 function record(r,label,sku,entries,tables){
  const metrics=defined(entries)
  if(!metrics.length)return
  const scope=sku?'SKU · '+a.sku:'店铺 / ASIN · '+a.asin
  const {id,dataset,start,end,at}=r
  summary.push({id,dataset,start,end,at,label,scope,metrics})
  data.D30.push({...base(r,sku),coverage_scope:scope,report_type:label,record_count:tables.length,
   report_version:'lx-'+id,source_header:JSON.stringify({dataset,tables}),time_grain:'批次'})
 }
 const current=rows.find(r=>r.dataset==='conversion')
 if(current?.values.scopeGrain==='store/asin/period'){
  // The prior period must come from the same live refresh, not a prior run
  // which incidentally covers the same dates.
  const prior=rows.find(r=>r.dataset==='conversion_prior'&&r.request_id===current.request_id&&
    Date.parse(current.start)-Date.parse(r.end)===86400000&&
    Date.parse(current.end)-Date.parse(current.start)===Date.parse(r.end)-Date.parse(r.start))
  for(const r of [current,prior]){
   const v=r?.values
   if(v?.scopeGrain!=='store/asin/period')continue
   const units=quantity(v.units),items=quantity(v.orders),sales=verified(v.operating?.revenue)
   const sessions=v.sessions===0&&(items>0||units>0)?null:quantity(v.sessions)
   const tables=[]
   if([sessions,units,items,sales].some(x=>x!=null)){
    data.D07.push({...base(r),source_timezone:'America/Los_Angeles',currency_code:'USD',
     report_level:'子 ASIN',report_scope:'全量',report_grain:'区间',sessions,ordered_units:units,
     order_item_count:items,ordered_sales:sales})
    tables.push('D07')
   }
   record(r,r===current?'本期经营':'前期经营',false,[
    ['会话',sessions,'次'],['订购件数',units,'件'],['订单商品项目',items,'项'],['销售额',sales,'USD'],
    ['广告花费',verified(v.operating?.ad_spend),'USD'],['广告销售额',v.advertising?.currency==='USD'?money(v.advertising.sales):null,'USD'],
    ['广告点击',quantity(v.clicks),'次'],['广告曝光',quantity(v.impressions),'次']
   ],tables)
  }
  const msku=rows.find(r=>r.dataset==='msku_periods'&&r.end===current.end&&
   (r.start===current.start||r.start===prior?.start))
  if(msku&&Array.isArray(msku.values.rows)){
   const metrics=[]
   for(const w of [current,prior].filter(Boolean)){
    const matches=msku.values.rows.filter(x=>x?.grain==='store/msku/period'&&x.window?.start===w.start&&x.window?.end===w.end)
    if(matches.length!==1)continue
    const v=matches[0].counts,tag=w===current?'本期':'前期'
    metrics.push([tag+'订购件数',quantity(v?.volume),'件'],[tag+'订单商品项目',quantity(v?.order_items),'项'])
   }
   record(msku,'SKU 经营对照',true,metrics,[])
  }
 }
 const listing=rows.find(r=>r.dataset==='listing')
 if(listing){
  const v=listing.values,b=base(listing,true),tables=[]
  const avail=quantity(v.fba_available),reserved=quantity(v.reserved),bad=quantity(v.unfulfillable),receiving=quantity(v.inbound_receiving)
  if([avail,reserved,bad,receiving].some(x=>x!=null)){
   data.D27.push({...b,inventory_as_of:b.observed_at,inventory_view:'FBA 快照',fnsku:v.fnsku||null,
    available_units:avail,reserved_units:reserved,unsellable_units:bad,receiving_units:receiving})
   tables.push('D27')
  }
  const price=v.currency==='USD'?money(v.price):null
  const status=typeof v.status==='string'&&v.status.trim()?v.status.trim().slice(0,60):null
  if(price!=null||status){
   data.D08.push({...b,offer_observed_at:b.observed_at,listing_price:price,currency_code:price!=null?'USD':null,listing_status:status})
   tables.push('D08')
  }
  record(listing,'在售与库存快照',true,[['可售',avail,'件'],['预留',reserved,'件'],['不可售',bad,'件'],
   ['接收中',receiving,'件'],['挂牌价',price,'USD'],['在售状态',status,'']],tables)
 }
 return out
}
