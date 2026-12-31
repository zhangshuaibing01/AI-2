import {auditRows,measured} from './lx_audit.mjs'
// Only combine pages of one receipt. Never aggregate overlapping reports.
export async function deepViews(db,o,a,cutoff=null){
 const sql=`SELECT h.dataset,h.id,h.payload_json,q.request_id,h.period_start start,h.period_end end
 FROM chatgpt_mcp_requests q JOIN json_each(q.result_json,'$.evidence') e
 JOIN mcp_permanent_history h ON h.id=json_extract(e.value,'$.id') AND h.owner_id=q.owner_id
 WHERE q.owner_id=? AND q.admission_id=? AND q.generation=? AND json_extract(q.args_json,'$.sku')=? AND q.operation='conversion'
 AND q.state IN ('partial','complete') AND h.source='lingxing' AND h.dataset LIKE 'lx_%' AND h.dataset NOT IN ('lx_catalog','lx_shape')
 AND json_extract(h.scope_json,'$.connection_id')=? AND json_extract(h.scope_json,'$.sku')=? AND json_extract(h.scope_json,'$.asin')=?
 AND json_extract(h.scope_json,'$.store_id')=? AND json_extract(h.scope_json,'$.customer_id')=?
 AND json_extract(h.scope_json,'$.generation')=? AND json_extract(h.scope_json,'$.admission_id')=?
 AND h.id>q.baseline_id AND h.acquired_at>=q.started_at AND h.acquired_at<=q.completed_at AND h.acquired_at BETWEEN coalesce(?,unixepoch())-86400 AND coalesce(?,unixepoch()) ORDER BY h.id DESC LIMIT 220`
 const rows=(await db.prepare(sql).bind(o,a.id,a.generation,a.sku,a.connection_id,a.sku,a.asin,a.store_id,a.customer_id,a.generation,a.id,cutoff,cutoff).all()).results
 const panels=[],data={},seen=new Set(),metrics=[],outages=[]
 auditRows(rows,a,data,panels,metrics)
 for(const r of rows){
  if(r.dataset==="lx_probe"||seen.has(r.dataset))continue
  seen.add(r.dataset)
  const parts=rows.filter(x=>x.dataset===r.dataset&&x.request_id===r.request_id).reverse()
  const fields=parts.map(x=>JSON.parse(x.payload_json))
  if(fields[0].fragment&&fields.some((x,i)=>x.part!==i||x.parts!==parts.length))continue
  const d=fields[0].fragment?JSON.parse(fields.map(x=>x.fragment).join('')):fields[0]
  const ids=parts.map(x=>x.id).join(','),period=r.start+' 至 '+r.end
  const base={source_code:'LX',evidence_id:ids,store_id:a.store_id,marketplace:'US',batch_id:r.request_id,revision_id:r.request_id,period_start:r.start,period_end:r.end,source_locator:r.dataset,value_basis:'领星报表',time_grain:'区间',quality_status:'部分'}
  const panel=(page,title,note,head,items)=>{if(items.length)panels.push({page,id:r.dataset,title,note:period+' · '+note+' · #'+ids,head:head.split('|'),rows:items})}
  if(r.dataset==='lx_settlement_profit_summary'){
   const v=d.data
   const labels={totalSalesQuantity:'结算件数',totalSalesAmount:'结算销售额',grossProfit:'结算毛利',grossRate:'毛利率（小数）',cgPrice:'采购成本',cgTransportCosts:'头程成本',cgOtherCostsTotal:'其他成本',platformFee:'平台费',fbaDeliveryFee:'配送费',totalAdsCost:'广告费',totalStorageFee:'仓储费',totalSalesRefunds:'销售退款',promotionFee:'促销费'}
   const entries=Object.entries(labels).filter(([k])=>Number.isFinite(v[k]))
   if(Number.isFinite(v.grossProfit)){
    const add=(q,n,x,u)=>measured(metrics,r,a,q,n,x,u)
    add('12-01','核算层级','店铺 MSKU')
    add('12-01','币种与期间','USD · '+period)
    add('12-01','已覆盖费项',entries.slice(4).map(x=>x[1]).join('、'))
    add('12-01','可确认利润类型','ASIN360 结算毛利，非到账净利')
    add('12-02','利润总额',v.grossProfit,'USD · 结算毛利')
    if(Number.isFinite(v.grossRate))add('12-02','利润率',v.grossRate,'比例 · 结算毛利率')
    if(v.totalSalesQuantity>0)add('12-02','单件利润',Math.round(v.grossProfit*100/v.totalSalesQuantity)/100,'USD/件 · 结算毛利')
    add('12-08','结算利润',v.grossProfit,'USD · 结算毛利')
   }
   panel(40,'ASIN360 · 结算毛利','领星结算日期，当前 MSKU，美元。与下单件数、到账现金分开，费用不可重复相加。','指标|值|原字段',entries.map(([k,l])=>[l,v[k],k]))
   for(const [k,l] of entries)if(!['totalSalesQuantity','grossRate'].includes(k))(data.D25??=[]).push({...base,child_asin:a.asin,seller_sku:a.sku,transaction_type:'结算区间汇总 · 不累加',fee_type:l,signed_amount:v[k],currency_code:'USD',settlement_status:'ASIN360 结算利润'})
  }
  if(r.dataset==='lx_settlement_fee_breakdown')panel(40,'结算费用构成','仅列非零金额和原始字段，部分明细包含在上级合计中。','领星字段|原值',Object.entries(d.data).filter(([k,v])=>Number.isFinite(v)&&v!==0))
  if(r.dataset==='lx_overview'){
   const series=d.rows.filter(x=>x.r_date>=r.start&&x.r_date<=r.end&&Number.isFinite(x.afn_fulfillable_quantity))
   const end=series.find(x=>x.r_date===r.end)
   if(end)measured(metrics,r,a,'13-03','日末可售余额',end.afn_fulfillable_quantity,'件 · 期末趋势快照')
   panel(40,'逐日 FBA 可售与销量','经营趋势的可售快照。与历史断货报告独立，日内缺货可能无法由快照反映。','日期|可售|预留|不可售|销量',series.map(x=>[x.r_date,x.afn_fulfillable_quantity,x.afn_reserved_quantity,x.afn_unsellable_quantity,x.volume]))
   for(const x of series)(data.D27??=[]).push({...base,child_asin:a.asin,seller_sku:a.sku,business_date:x.r_date,time_grain:'日',inventory_view:'FBA 经营趋势',available_units:x.afn_fulfillable_quantity,reserved_units:x.afn_reserved_quantity,unsellable_units:x.afn_unsellable_quantity})
  }
  if(r.dataset==='lx_stockout_daily_history')for(const x of d.data.reportList||[])if(x.beginDate===x.endDate&&x.outStockDays>0)outages.push({base,r,x})
  if(r.dataset==='lx_stockout_daily_history')panel(40,'历史断货报告','领星模型估计。与同日可售快照不一致时，不能单独据此判定全天断货。','开始|结束|断货天数|估计损失件数|估计损失金额',(d.data.reportList||[]).map(x=>[x.beginDate,x.endDate,x.outStockDays,x.estimatedSalesQuantity,x.estimatedSalesAmountLost]))
  if(r.dataset==='lx_delivery'&&d.samples)panel(40,'订单配送承诺抽样','每个有订单的日期抽取一单。预计到达不代表实际签收，空白表示接口未给日期。','下单|最早送达|最晚送达|预计到达|发货',d.samples.map(x=>[x.ordered,x.earliest,x.latest,x.estimated,x.shipped]))
  if(r.dataset==='lx_search_terms'){
   const values=[],asNum=x=>x==null||x===''||!Number.isFinite(+x)?null:+x
   for(const x of d.list){
    const scope=x.coverage==='exclusive'?'SKU 独享':x.coverage==='shared'?'共享':'未拆分'
    const spend=asNum(x.spends),sales=asNum(x.sales)
    values.push([x.query,x.activity,x.ad_group_id,scope,x.clicks,spend,x.orders,sales,asNum(x.direct_sales),sales>0&&spend!=null?Math.round(10000*spend/sales)/100:null])
    ;(data.D22??=[]).push({...base,...(scope==='SKU 独享'?{seller_sku:a.sku,child_asin:a.asin}:{}),currency_code:'USD',report_level:'搜索词 · '+scope,campaign_id:x.campaign_id,ad_group_id:x.ad_group_id,customer_search_term:x.query,match_type:x.match_type,impressions:asNum(x.impressions),clicks:asNum(x.clicks),spend,attributed_units:asNum(x.ad_units),attributed_orders:asNum(x.orders),attributed_sales:sales,attribution_scope:'广告组搜索词，不能与活动合计相加'})
   }
   const terms=[...new Set(d.list.filter(x=>x.coverage==='exclusive'&&x.query).map(x=>x.query))]
   if(terms.length)measured(metrics,{...r,id:ids},a,'10-08','真实搜索词',terms.length+' 个独享活动搜索词，详见关键词与推荐专栏')
   panel(42,'领星 · 实际广告搜索词','仅启用活动，按花费降序。共享活动不能整体归给本品。销售额扣广告费仍需扣除商品与履约成本。'+(d.complete?'':'数据分页未结束。'),'搜索词|活动|组ID|归属|点击|花费 $|订单|归因销售 $|直接销售 $|ACOS %',values.sort((a,b)=>b[5]-a[5]))
  }
  if(r.dataset==='lx_finance'){
   const v=d.values
   const labels={totalSalesQuantity:'销量（件）',totalSalesAmount:'销售额',grossProfitIncome:'毛利收入',totalCost:'成本合计',platformFee:'平台费',totalFbaDeliveryFee:'配送费',totalAdsCost:'广告费',totalStorageFee:'仓储费',totalSalesRefunds:'销售退款',grossProfit:'毛利',grossRate:'毛利率（小数）'}
   const entries=Object.entries(labels).filter(([k])=>Number.isFinite(v[k]))
   panel(40,'领星 MSKU 利润报表','美元。报表默认交易状态，含汇总项，禁止逐行相加。与下单口径和已放款口径分开。','科目|值|原字段',entries.map(([k,l])=>[l,v[k],k]))
   for(const [k,l] of entries)if(!['totalSalesQuantity','grossRate'].includes(k))(data.D25??=[]).push({...base,child_asin:a.asin,seller_sku:a.sku,transaction_type:'利润报表区间汇总 · 不累加',fee_type:l,signed_amount:v[k],currency_code:'USD',settlement_status:'默认交易范围'})
  }
 }
 for(const {base,r,x} of outages){
  const snapshot=data.D27?.find(t=>t.business_date===x.beginDate&&t.period_start===r.start&&t.period_end===r.end&&t.available_units>0)
  if(!snapshot)continue
  const pair={...r,id:base.evidence_id+','+snapshot.evidence_id}
  const issue=x.beginDate+' 断货报告 '+x.outStockDays+' 天，可售快照 '+snapshot.available_units+' 件'
  ;(data.D30??=[]).push({...base,evidence_id:pair.id,report_type:'断货与日快照交叉核验',business_date:x.beginDate,raw_value:String(x.outStockDays),conflicting_values:issue,issue_code:'时点口径不一致',coverage_scope:'MSKU · 非全天结论'})
  measured(metrics,pair,a,'01-09','冲突证据',issue)
  measured(metrics,pair,a,'01-09','缺口对象','仓库与日内可售时段')
  measured(metrics,pair,a,'01-09','补查顺序','先对齐仓库和时区，再查日内库存与配送可达性')
 }
 return {panels,data,metrics}
}
