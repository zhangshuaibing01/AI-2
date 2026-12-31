const ids=["ad_auth_shops", "ad_campaign_group_report", "ad_campaign_keyword_report", "ad_campaign_product_report", "ad_campaign_report", "ad_campaign_search_term_report", "ad_campaign_targeting_report", "ad_operation_log_standard", "advertising_ad_analyze_keyword", "amazon_after_sales_order_list", "amazon_coupon_activity_list_v2", "amazon_deal_activity_list_v2", "amazon_listing_variant_options", "amazon_price_discount_activity_list_v2", "amazon_promotion_listing_board_v2", "amazon_publish_document_list", "amazon_review_asin_rating_distribution", "amazon_review_product_detail", "amazon_review_variant_options", "amazon_sales_order_list", "amazon_sales_stat_product_daily", "amazon_sc_order_detail", "amazon_sc_order_fee_items", "amazon_sc_order_profit", "amazon_sc_seller_list", "analytics_log_list_v2", "analytics_order_analysis_lists", "asin360_fba_return_orders", "asin360_fba_shipment_analysis", "asin360_keyword_rank_curve", "asin360_overview_trend", "asin360_product_detail", "asin360_return_reason_items", "asin360_settlement_fee_breakdown", "asin360_settlement_profit_summary", "asin360_stock_age_distribution", "asin360_sub_asin_comparison", "erp_listing", "fba_inventory_summary", "finance_amazon_profit_msku_total", "finance_order_transcation_list", "funds_pool_cash_list", "get_delivery_order_list", "get_sb_ad_group_hour_data", "get_sb_ad_placement_hour_data", "get_sb_campaign_hour_data", "get_sb_campaign_placement_report", "get_sb_target_hour_data", "get_sd_ad_group_hour_data", "get_sd_advertise_hour_data", "get_sd_campaign_hour_data", "get_sd_target_hour_data", "get_sp_ad_group_hour_data", "get_sp_ad_placement_hour_data", "get_sp_advertise_hour_data", "get_sp_campaign_amazon_placement_report", "get_sp_campaign_hour_data", "get_sp_campaign_placement_report", "get_sp_target_hour_data", "purchase_order_detail", "purchase_order_page_list", "query_erp_competitive_monitor", "query_erp_follow_sale_monitor", "query_erp_keyword_ranking_asin", "query_erp_keyword_ranking_keyword", "query_fba_valid_list", "query_product_performance_asin_lists", "sales_stats_stockout_daily_history", "settlement_sc_summary_list", "settlement_sc_transaction_list", "settlement_sc_transfer_trend"]
export async function probe({db,a,call,save,rows,asin,msku,sid,start,end,b,evidence}){
 const ns=b.targets.slice(1).map(Number)
 if(!ns.length||ns.length>8||ns.some(i=>!Number.isInteger(i)||!ids[i]))throw Error('scope')
 const snap=await db.prepare("SELECT snapshot_json FROM p02_ad_campaign_diagnostics WHERE owner_id=1 AND admission_id=? AND generation=? AND start_date=? AND end_date=?").bind(a.id,a.generation,start,end).first()
 const s=JSON.parse(snap.snapshot_json)
 if(s.sku!==msku||!s.profile)throw Error('scope')
 const profile_id=Number(s.profile),S=Number(sid),camps=s.campaigns.filter(c=>c.state==='enabled'),sp=camps.find(c=>c.type==='sp'&&c.skuCoverage==='exclusive'),sb=camps.find(c=>c.type==='sb2')
 const report_date=start+' - '+end,ad={report_date,profile_ids:[profile_id],page:1,length:50,sort_field:'spends',sort_type:'desc'},dates={startDate:start,endDate:end},page={offset:0,length:20},range={start_date:start,end_date:end},period={date_start:start,date_end:end},base={summary_field:'msku',msku,sids:sid,turn_on_summary:'0',currency_code:'USD'},od={...dates,sids:sid,searchField:'asin',searchValue:asin,exactSearch:1,pageNo:1,pageSize:50,isMcfOrder:'0'},keyword='light up crochet hook'
 let orders,po,detail,reason,listing,sd
 const sku=async()=>{
  listing??=await call(ids[37],await cfg(37))
  return rows(listing).find(x=>x.msku===msku&&x.asin===asin&&String(x.store_id)===sid)?.local_sku
 }
 const find=(o,key)=>o&&typeof o==='object'?(o[key]??Object.values(o).map(x=>find(x,key)).find(Boolean)):null
 const cfg=async i=>{
  const cid=sp?.id
  if([1,2,3,6,7].includes(i)&&!cid)return null
  if(i>=43&&i<=58){
   if([46,55,57].includes(i))return {profile_id:String(profile_id),report_date,length:20,page:1,asin:[asin],...(i===46?{sort_field:'spends',sort_type:'desc'}:{})}
   const campaigns=camps.filter(c=>c.type.startsWith(ids[i].slice(4,6))).map(c=>Number(c.id)).filter(Number.isSafeInteger)
   if(!campaigns.length&&ids[i].startsWith('get_sd_')){
    sd??=rows(await call(ids[4],{...ad,asin,length:200})).filter(x=>String(x.profile_id)===String(profile_id)&&String(x.sponsored_type||x.ad_sponsored_type).toLowerCase()==='sd'&&x.asin===asin)
    campaigns.push(...sd.map(x=>Number(x.campaign_id)).filter(Number.isSafeInteger).slice(0,50))
   }
   if(!campaigns.length)return null
   return {campaign_ids:campaigns,report_date:end,...([47,51,58].includes(i)?{agg_dimension:'target'}:[49,54].includes(i)?{agg_dimension:'ad'}:{})}
  }
  switch(i){
  case 0:case 12:return {}
  case 1:case 2:case 6:return {...ad,...(i===6?{length:'25'}:{}),campaign_id:[Number(cid)],...(i===2?{}:{with_ring:0})}
  case 3:return {profile_id,report_date,campaign_id:String(cid),page:1,length:50}
  case 4:return {...ad,asin}
  case 5:return {profile_ids:[profile_id],report_date,asin,page:1,length:100,with_ring:false}
  case 7:return {log_type:'api_log',profile_id:String(profile_id),campaign_id:[String(cid)],report_date,page:1,order:[]}
  case 8:return {...range,profile_id,asin:[asin]}
  case 9:return {...dates,storeIds:sid,searchField:'asin',searchValue:asin}
  case 10:case 11:case 13:return {storeIds:[S],searchField:'sellerSku',searchValues:[msku]}
  case 14:return {storeId:S,sellerSku:msku}
  case 15:return await sku()?{...page,time_type:1,is_new:1,search_field:'sku',search_value:[await sku()]}:null
  case 16:case 18:return {mode:'data',namespace:'chat_gpt',...(i===16?{url:'https://www.amazon.com/hz/reviews-render/ajax/reviews/get/?asin='+asin}:{urls:['https://www.amazon.com/gp/product-reviews/'+asin]})}
  case 17:return {asin,countryCode:'US'}
  case 19:return od
  case 20:{
   const list=await call('amazon_sales_stat_product_list',{...dates,queryType:'volume',groupType:'asin',filterDateType:'day',page:1,pageSize:20,sids:[S],searchField:'asin',searchValue:asin})
   const relKey=find(list,'rel_key')
   return relKey?{...dates,relKey,dateType:1}:null}
  case 21:case 22:case 23:case 40:{
   orders??=await call(ids[19],od)
   const x=rows(orders).find(x=>String(x.sid)===sid&&x.slist?.some(y=>y.asin===asin&&y.sellerSku===msku))
   if(!x?.amazonOrderId)return null
   const amazonOrderId=x.amazonOrderId
   if(i===40)return {...dates,sids:[S],searchDateField:'posted_date_locale',searchField:'order_id',searchValue:[amazonOrderId]}
   if(i===21)return {sid,amazonOrderId}
   if(i===22)return {requestList:[{sid:S,amazonOrderId,purchaseDateLocal:x.purchaseDateLocal}]}
   detail??=await call(ids[21],{sid,amazonOrderId})
   return detail.amazonOrderId===amazonOrderId?{orderReqList:[{sid:S,amazonOrderId}]}:null}
  case 24:return {sids:sid,seller_type:1}
  case 25:return {...range,summary_type:'msku',page_size:20,sids:[sid],search_field:'msku',search_value:[msku]}
  case 26:return {...dates,...page,asinType:'asin',dateType:0,searchField:'asin',searchValue:[asin],storeId:[sid]}
  case 27:return {...dates,sids:sid,searchFieldTime:'returnDateLocale',pageNo:1,pageSize:20,reason:'',hasComment:1,searchField:'asin',searchValue:asin}
  case 28:case 35:return base
  case 29:return {sid,asin,keyword,...period,type:'0'}
  case 30:return {...base,...period,date_summary_type:'1',same_week_compare:0,week_day:-1}
  case 31:return {...base,sids:[S]}
  case 32:{
   const args={...base,...period,date_type:'return'}
   const dist=await call('asin360_return_reason_distribution',args);reason=rows(dist).find(x=>x.reason&&typeof x.reason==='string')?.reason||find(dist,'reason')
   return reason?{...args,reason}:null}
  case 33:case 34:return {...period,...base,sids:[sid]}
  case 36:return {...period,sids:sid,summary_field:'parent_asin',parent_asin:a.parent_asin,compare_type:'seller',sort_field:'sales_volume',turn_on_summary:'0'}
  case 37:return {...page,pvi_ids:'',sids:sid,search_field:'msku',search_value:[msku]}
  case 38:return {...page,sid,status:'',cid:'',bid:'',attribute:'',asin_principal:'',search_field:'asin',search_value:asin,senior_search_list:'[]',fulfillment_channel_type:'FBA',is_hide_zero_stock:'0',is_parant_asin_merge:'0',is_cost_page:0}
  case 39:return {...dates,sids:[S],searchField:'seller_sku',searchValue:[msku],currencyCode:'USD',isMonthly:false}
  case 41:case 59:{
   po??=await call(ids[60],await cfg(60))
   const local=await sku();if(!local)return null
   const sn=rows(po).find(x=>String(x.sid)===sid&&JSON.stringify(x).includes(local))?.order_sn
   return sn?(i===59?{order_sn:sn}:{search_field:'order_sn',search_value:sn}):null}
  case 42:return {...range,sids:sid,search_field:'msku',search_value:msku}
  case 60:return await sku()?{...page,search_field:'sku',search_value:await sku()}:null
  case 61:case 62:return {...page,search_field:'asin',search_value:asin}
  case 63:case 64:return {...page,search_value:i===63?asin:keyword}
  case 65:return {storeIdList:[S],searchField:'asin',searchValue:asin}
  case 66:return {...page,...range,sids:sid,mids:'1',search_field:'msku',search_value:[msku],summary_field:'msku',summary_field_level1:'msku',summary_field_level2:'',turn_on_summary:0,date_type:'purchase',date_range_type:0,currency_code:'USD',query_order_profit:true,date_view_order_type:0}
  case 67:return {storeId:sid,beginDate:start,endDate:end,asin,msku}
  case 68:case 69:return {...dates,...page,sids:sid,...(i===69?{searchField:'seller_sku',searchValue:[msku]}:{})}
  case 70:return {...dates,sids:[sid]}
  }
 }
 for(const i of ns){
  const tool=ids[i],item={i,tool}
  let phase='前置查询'
  try{
   const params=await cfg(i)
   if(!params)item.state='缺少匹配对象'
   else{
    phase='目标查询'
    const d=await call(tool,params)
    if(i===19)orders=d
    if(i===21)detail=d
    if(i===60)po=d
    const list=[d,d?.list,d?.rows,d?.records,d?.data,d?.reportList,d?.items,d?.data?.list,d?.data?.records,d?.data?.data].find(Array.isArray)
    const body=list||[d],fields=new Set(),values=new Set()
    for(const row of body)for(const [k,v] of Object.entries(row||{}))if(/^[a-zA-Z_][a-zA-Z0-9_]{0,75}$/.test(k)){
     fields.add(k)
     if(v!=null&&v!==''&&typeof v!=='object')values.add(k)
    }
    item.state=list?list.length?'返回记录':'空列表':values.size?'返回对象':fields.size?'嵌套结构':'空响应'
    if(d?.code!=null&&d?.msg&&!list&&Object.keys(d).length<=6){item.state='业务响应 '+String(d.code).slice(0,10);item.error=String(d.msg).replace(/[a-zA-Z0-9_-]{10,}/g,'…').slice(0,90)}
    if(i===27&&!list)item.total=d?.total
    if(d?.total===0&&!list)item.state='空列表'
    item.n=list?.length??null;item.fields=[...fields].slice(0,450);item.values=[...values].slice(0,450)
    item.outer=Array.isArray(d)?[]:Object.keys(d||{}).filter(k=>/^[a-zA-Z_]\w{0,60}$/.test(k)).slice(0,40)
    if(i===30)item.daily=body.map(x=>[x.r_date,x.volume,x.order_items,x.amount,x.afn_fulfillable_quantity])
    if(i===19)item.lines=body.flatMap(x=>String(x.sid)!==sid?[]:(x.slist||[]).filter(y=>y.asin===asin&&y.sellerSku===msku).map(y=>({order_id:x.amazonOrderId,ordered_at:x.purchaseDateLocal,order_status:x.orderStatus,ordered_units:y.quantityOrdered,shipment:x.shipmentDate})))
    if([9,10,11,13,19,21,26,27,30,31,33,34,35,37,38,67,69].includes(i))item.sample=body.slice(0,50).map(x=>Object.fromEntries(Object.entries(x||{}).filter(([k,v])=>/^(asin|sellerSku|msku|seller_sku|status|listing_status|price|quantity|returnDateLocale|returnDate|reason|returnReason|disposition|returnStatus|purchaseDateLocal|shipmentDate|orderStatus|orderTotalAmount|beginDate|endDate|outStockDays|estimatedSalesQuantity|afn_fulfillable_quantity|afn_reserved_quantity|afn_unsellable_quantity|afn_inbound_receiving_quantity|grossProfit|grossRate|totalSalesQuantity|totalSalesAmount|date|stat_date|posted_date_locale|settlement_id|transaction_type|currency_code|amount|type|event_type|startDate|endDate|startTime|endTime|discount|couponId|promotionId|promotionStartTime|promotionEndTime|age|volume|sessions_total|page_views_total|buy_box_percentage|order_items)$/i.test(k)&&v!=null&&typeof v!=='object'&&String(v).length<90)))
   }
  }catch(err){item.state=phase+'失败';item.error=['scope','tool','http','auth','protocol'].includes(err.message)?err.message:'request'}
  if(JSON.stringify(item).length>15500)item.sample=item.sample?.slice(0,3)
  await save('lx_probe',item)
 }
 return {evidence,complete:false,note:'仅取样，不代表全量经营数据'}
}
