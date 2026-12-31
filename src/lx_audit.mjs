const routes=new Map([["ad_auth_shops", ["查询广告授权店铺列表", "D21"]], ["ad_campaign_group_report", ["查询广告活动下的广告组报告", "D21,D22"]], ["ad_campaign_keyword_report", ["查询广告活动下的关键词报告", "D22"]], ["ad_campaign_product_report", ["查询广告活动下的广告商品报告", "D21,D22,D23"]], ["ad_campaign_report", ["查询广告活动报告", "D21,D22"]], ["ad_campaign_search_term_report", ["查询广告活动下的搜索词报告", "D19,D21,D22,D23"]], ["ad_campaign_targeting_report", ["查询广告活动下的投放报告", "D21,D22"]], ["ad_operation_log_standard", ["广告操作日志-查询列表", "D05"]], ["advertising_ad_analyze_keyword", ["查询广告关键词分析", "D22"]], ["amazon_after_sales_order_list", ["售后订单-查询列表", "D18"]], ["amazon_coupon_activity_list_v2", ["优惠券-查询活动列表-V2", "D09"]], ["amazon_deal_activity_list_v2", ["秒杀活动-查询列表-V2", "D09"]], ["amazon_listing_variant_options", ["亚马逊Listing-查询变体属性目录", "D02"]], ["amazon_price_discount_activity_list_v2", ["价格折扣-查询活动列表-V2", "D09"]], ["amazon_promotion_listing_board_v2", ["促销商品-查询活动明细-V2", "D09"]], ["amazon_publish_document_list", ["刊登管理-查询新版刊登资料", "D16"]], ["amazon_review_asin_rating_distribution", ["ASIN360-查询美国站星级分布", "D17"]], ["amazon_review_product_detail", ["ASIN360-查询评论分析商品详情", "D17"]], ["amazon_review_variant_options", ["ASIN360-查询美国站变体评论占比", "D17"]], ["amazon_sales_order_list", ["销售订单-查询列表", "D06"]], ["amazon_sales_stat_product_daily", ["销量统计-商品查询日粒度指标", "D07"]], ["amazon_sc_order_detail", ["亚马逊SC订单-查询订单详情", "D06,D08,D23"]], ["amazon_sc_order_fee_items", ["亚马逊SC订单-查询商品费用", "D24"]], ["amazon_sc_order_profit", ["亚马逊SC订单-查询订单利润", "D25"]], ["amazon_sc_seller_list", ["查询亚马逊SC店铺列表", "D01"]], ["analytics_log_list_v2", ["查询运营日志", "D05"]], ["analytics_order_analysis_lists", ["查询退货分析", "D18"]], ["asin360_fba_return_orders", ["ASIN360-查询退货订单", "D18"]], ["asin360_fba_shipment_analysis", ["ASIN360-查询FBA货件构成", "D28"]], ["asin360_keyword_rank_curve", ["ASIN360-查询关键词排名曲线", "D15"]], ["asin360_overview_trend", ["ASIN360-查询商品经营趋势", "D07,D08,D19,D27"]], ["asin360_product_detail", ["ASIN360-查询当前商品详情", "D02"]], ["asin360_return_reason_items", ["ASIN360-查询退货原因对应子体", "D18"]], ["asin360_settlement_fee_breakdown", ["ASIN360-查询结算费用构成", "D25"]], ["asin360_settlement_profit_summary", ["ASIN360-查询结算利润", "D25"]], ["asin360_stock_age_distribution", ["ASIN360-查询商品库龄分布", "D27,D29"]], ["asin360_sub_asin_comparison", ["ASIN360-查询父ASIN子体对比", "D01"]], ["erp_listing", ["查询 Listing 列表", "D01,D08,D16,D17,D27"]], ["fba_inventory_summary", ["FBA库存明细-查询库存与成本合计", "D24,D27"]], ["finance_amazon_profit_msku_total", ["利润报表-查询MSKU利润合计", "D24"]], ["finance_order_transcation_list", ["查询订单维度利润交易明细", "D25"]], ["funds_pool_cash_list", ["请款池-现结货款列表", "D26"]], ["get_delivery_order_list", ["发货单列表", "D28"]], ["get_sb_ad_group_hour_data", ["SB广告组小时数据", "D22"]], ["get_sb_ad_placement_hour_data", ["SB广告位小时数据", "D22"]], ["get_sb_campaign_hour_data", ["SB广告活动小时数据", "D22"]], ["get_sb_campaign_placement_report", ["SB广告活动层级的广告位报告", "D22"]], ["get_sb_target_hour_data", ["SB投放小时数据", "D22"]], ["get_sd_ad_group_hour_data", ["SD广告组小时数据", "D22"]], ["get_sd_advertise_hour_data", ["SD广告小时数据", "D22"]], ["get_sd_campaign_hour_data", ["SD广告活动小时数据", "D22"]], ["get_sd_target_hour_data", ["SD投放小时数据", "D22"]], ["get_sp_ad_group_hour_data", ["SP广告组小时数据", "D22"]], ["get_sp_ad_placement_hour_data", ["SP广告位小时数据", "D22"]], ["get_sp_advertise_hour_data", ["SP广告小时数据", "D22"]], ["get_sp_campaign_amazon_placement_report", ["SP广告活动层级的广告位报告-企业购", "D22"]], ["get_sp_campaign_hour_data", ["SP广告活动小时数据", "D22"]], ["get_sp_campaign_placement_report", ["SP广告活动层级的广告位报告-全部位置", "D22"]], ["get_sp_target_hour_data", ["SP投放小时数据", "D22"]], ["purchase_order_detail", ["采购单-查询详情", "D28"]], ["purchase_order_page_list", ["查询各状态采购单列表", "D28"]], ["query_erp_competitive_monitor", ["查询竞品监控列表", "D03,D12,D13"]], ["query_erp_follow_sale_monitor", ["查询 ASIN 跟卖监控列表", "D08,D12"]], ["query_erp_keyword_ranking_asin", ["查询 ASIN 维度关键词排名", "D15"]], ["query_erp_keyword_ranking_keyword", ["查询关键词维度排名", "D03,D15"]], ["query_fba_valid_list", ["查询 FBA 补货建议", "D29"]], ["query_product_performance_asin_lists", ["查询 ASIN 维度产品表现", "D07"]], ["sales_stats_stockout_daily_history", ["ASIN360-查询商品历史断货", "D08,D27"]], ["settlement_sc_summary_list", ["结算中心-SC结算汇总列表", "D26"]], ["settlement_sc_transaction_list", ["结算中心-SC交易明细列表", "D25"]], ["settlement_sc_transfer_trend", ["结算中心-SC回款趋势", "D26"]]])
// Probes are non-additive observations. Only explicitly mapped values reach D/F.
export function auditRows(rows,a,data,panels,metrics){
 const tests=new Map()
 for(const r of rows){
  if(r.dataset!=='lx_probe')continue
  const t=JSON.parse(r.payload_json)
  if(!routes.has(t.tool)||tests.has(t.tool))continue
  tests.set(t.tool,{...t,r})
 }
 if(!tests.size)return
 const list=[],inventory=[]
 for(const [tool,[name,dest]] of routes){
  const t=tests.get(tool)
  if(!t){list.push([tool,name,dest,'未调用']);continue}
  const {r}=t
  const label=t.state==='缺少匹配对象'?(tool.startsWith('get_sd')?'无匹配 SD 活动':'无关联采购单'):t.state==='业务响应 8002'?'无查看权限':t.state==='业务响应 0'?'查询异常':t.state
  list.push([tool,name,dest,label,t.n??'',t.values?.length??0,r.id,t.error||'',(t.values||[]).join('、')])
  const retained=new Set((t.sample||[]).flatMap(v=>Object.keys(v)))
  if(t.daily?.length)for(const key of ['r_date','volume','order_items','amount','afn_fulfillable_quantity'])retained.add(key)
  const notKept=(t.values||[]).filter(k=>!retained.has(k))
  const use=[0,1,3,4,5,21,31,33,34,37,39,66,67].includes(t.i)?'另有专项回执':t.lines?.length||t.daily?.length||[10,11,13].includes(t.i)&&retained.size?'部分已映射':!/^返回|嵌套/.test(label)?label:retained.size?'样本缺关联或粒度':'未保留业务行'
  inventory.push([name,dest,use,retained.size,notKept.length,notKept.join('、'),r.id])
  const base={store_id:a.store_id,marketplace:'US',child_asin:a.asin,seller_sku:a.sku,source_code:'LX',source_locator:tool,batch_id:r.request_id,revision_id:r.request_id,evidence_id:String(r.id),quality_status:'部分',value_basis:'领星抽样 · 不累加'}
  ;(data.D30??=[]).push({...base,report_type:tool,coverage_scope:'只读实测 · '+label,record_count:t.n,report_version:'probe-'+r.id,source_header:t.fields?.join(',')||undefined,issue_code:/失败|无|异常|空/.test(label)?label:undefined})
  if(tool==='amazon_sales_order_list')for(const l of t.lines||[]){
   if(!l.order_id||!l.ordered_at||l.ordered_at.slice(0,10)<r.start||l.ordered_at.slice(0,10)>r.end)continue
   ;(data.D06??=[]).push({...base,order_id:l.order_id,ordered_at:l.ordered_at,order_status:l.order_status,ordered_units:l.ordered_units,shipped_at:l.shipment,business_date:l.ordered_at.slice(0,10)})
  }
  if(tool==='asin360_fba_return_orders'&&Number.isInteger(t.total))panels.push({id:'returnSample',page:40,title:'退货查询范围',head:['报告开始','报告结束','接口总数','证据'],note:'带评论条件的退货查询，仅有总数，不作为实退件数或订单行。',rows:[[r.start,r.end,t.total,r.id]]})
  if(tool==='asin360_overview_trend'&&Array.isArray(t.daily)){
   const series=t.daily.filter(([date,u])=>date>=r.start&&date<=r.end&&Number.isSafeInteger(u)&&u>=0).sort((x,y)=>x[0].localeCompare(y[0]))
   const full=series.length===30&&new Set(series.map(x=>x[0])).size===30&&Date.parse(r.end)-Date.parse(r.start)===29*86400000
   if(full){
    for(const [date,units,items,amount] of series)(data.D07??=[]).push({...base,business_date:date,report_level:'MSKU',report_scope:'单 SKU · 不与 ASIN 合并',time_grain:'日',report_grain:'日',currency_code:'USD',ordered_units:units,order_item_count:items,ordered_sales:amount!==null&&amount!==''&&Number.isFinite(+amount)?+amount:null})
    const counts=series.map(x=>x[1]),sum=arr=>arr.reduce((a,b)=>a+b,0),sorted=[...counts].sort((a,b)=>a-b)
    const add=(q,n,v,u)=>measured(metrics,r,a,q,n,v,u)
    add('07-01','周期总件数',sum(counts),'件')
    add('07-01','日均与中位数',(sum(counts)/30).toFixed(2)+' / '+(sorted[14]+sorted[15])/2,'件')
    add('07-01','零销量与缺失日数',counts.filter(x=>x===0).length+' 天为零，0 天缺失')
    const w=sum(counts.slice(-7)),prev=sum(counts.slice(-14,-7))
    add('07-02','本期与前期件数','末 7 日 '+w+' 件，前 7 日 '+prev+' 件')
    add('07-02','件数差',w-prev,'件 · 末7日环比')
    if(prev)add('07-02','变化率',Math.round((w/prev-1)*10000)/100,'% · 末7日环比')
    add('07-02','有效日数','两期各 7 天')
    panels.push({id:'skuDaily',page:40,title:'MSKU 日销与可售快照',head:['日期','销量','商品项目数','销售额 USD','可售量'],note:a.sku+' · '+r.start+' 至 '+r.end+' · '+sum(counts)+' 件。末 7 天 '+w+' 件，前 7 天 '+prev+' 件。不同 SKU 和 ASIN 口径不合并。',rows:series})
   }
  }
  const kind={amazon_coupon_activity_list_v2:'优惠券',amazon_deal_activity_list_v2:'秒杀',amazon_price_discount_activity_list_v2:'价格折扣'}[tool]
  if(kind)for(const x of t.sample||[]){
   if(!x.promotionId||!x.promotionStartTime||!x.promotionEndTime||x.status==='CANCELLED'||x.promotionStartTime.slice(0,10)>r.end||x.promotionEndTime.slice(0,10)<r.start)continue
   ;(data.D09??=[]).push({...base,event_id:x.promotionId,event_type:kind,event_channel:'Amazon',event_stage:x.status,event_start_at:x.promotionStartTime,event_end_at:x.promotionEndTime})
  }
 }
 const blocked=list.filter(x=>x[3]==='无查看权限').length
 panels.push({page:39,id:'retained',title:'领星回包利用情况',note:'仅检查最近的工具取样，不替代其他专项回执。只留字段名的列不能还原原值，下一次取数需按需保存。外层字段不等于有效明细。',head:['工具','候选表','利用情况','样本保留列','仅有名称','待补取列（不含独立订单行）','回执'],rows:inventory})
 panels.unshift({page:39,id:'lxcheck',title:'领星只读工具实测',note:'已检查 '+tests.size+' 项，'+blocked+' 项权限不足。取样行数为接口返回量，含可能的合计行。字段名和空外层不计入固定表覆盖。无关联对象时不跨商品查询。',head:['工具','名称','候选表','实测结果','样本行','非空标量列','证据','说明','返回列'],rows:list})
}
export function measured(metrics,r,a,q,name,v,unit='',obj=a.sku){
 if(v==null||v===''||typeof v==='number'&&!Number.isFinite(v))return
 metrics.push({analysis_table_id:'F'+q.slice(0,2),question_id:q,metric_name:name,value_numeric:typeof v==='number'?v:null,value_text:typeof v==='string'?v:'',current_window:r.start+' 至 '+r.end,object_level:'MSKU',object_key:obj,unit_currency:unit,evidence_id:String(r.id),answer_status:'部分',value_basis:'领星实绩',rule_version:'领星实测 v1'})
}
