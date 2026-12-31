const requiredTables={"01-01": ["D01", "D30"], "01-02": ["D01", "D06", "D08", "D09", "D10", "D03"], "01-03": ["D03", "D06", "D08", "D10", "D13"], "01-04": ["D06", "D22", "D24", "D25", "D27", "D28", "D29"], "01-05": ["D06", "D07", "D08", "D22", "D24", "D25", "D03"], "01-06": ["D04", "D06", "D22", "D24", "D25", "D26", "D27", "D29"], "01-07": ["D04", "D05", "D30"], "01-08": ["D06", "D07", "D08", "D10", "D22", "D30", "D03"], "01-09": ["D01", "D30"], "01-10": ["D04", "D05", "D30"], "01-11": ["D01", "D02", "D06", "D22", "D24", "D25"], "02-01": ["D01"], "02-02": ["D01", "D06", "D07", "D22", "D24", "D25"], "02-03": ["D02", "D06", "D07", "D08", "D22", "D24", "D25", "D27"], "02-04": ["D02", "D04", "D06", "D22", "D24", "D25"], "02-05": ["D02", "D06", "D09", "D22", "D24", "D25", "D27"], "02-06": ["D04", "D08", "D09", "D24", "D27", "D29", "D06", "D28"], "02-07": ["D01", "D05", "D06", "D22", "D24", "D25"], "02-08": ["D05", "D06", "D22", "D23", "D24", "D25", "D02"], "02-09": ["D03", "D06", "D21", "D22", "D24", "D25"], "02-10": ["D02", "D06", "D24", "D27", "D28", "D29"], "03-01": ["D02", "D03", "D12"], "03-02": ["D03", "D11", "D13", "D12"], "03-03": ["D03", "D10"], "03-04": ["D03", "D10"], "03-05": ["D03", "D10", "D13", "D12"], "03-06": ["D03", "D06", "D10"], "03-07": ["D03", "D06", "D13"], "03-08": ["D03", "D06", "D11", "D13"], "03-09": ["D03", "D10", "D13"], "03-10": ["D04", "D06", "D10", "D27", "D28", "D29"], "03-11": ["D03", "D10", "D13"], "04-01": ["D02", "D03", "D12"], "04-02": ["D02", "D03", "D08", "D12"], "04-03": ["D02", "D08", "D12"], "04-04": ["D03", "D12"], "04-05": ["D03", "D12"], "04-06": ["D03", "D08", "D12", "D17"], "04-07": ["D02", "D03", "D08", "D12", "D17"], "04-08": ["D03", "D06", "D13"], "04-09": ["D06", "D08", "D12", "D24", "D27"], "04-10": ["D02", "D03", "D10", "D12"], "05-01": ["D02", "D03", "D16", "D15"], "05-02": ["D03", "D10", "D14"], "05-03": ["D03", "D14"], "05-04": ["D02", "D03", "D12", "D15"], "05-05": ["D02", "D03", "D08", "D12", "D15"], "05-06": ["D03", "D08", "D14", "D24"], "05-07": ["D03", "D08", "D14", "D24"], "05-08": ["D05", "D06", "D22", "D24", "D25"], "05-09": ["D02", "D03", "D08", "D10", "D12", "D14", "D15", "D24"], "05-10": ["D05", "D06", "D15", "D22", "D24", "D25"], "05-11": ["D02", "D03", "D08", "D14", "D15", "D24", "D27"], "06-01": ["D02", "D03", "D12"], "06-02": ["D02", "D17"], "06-03": ["D03", "D17"], "06-04": ["D17"], "06-05": ["D06", "D17", "D18"], "06-06": ["D02", "D16"], "06-07": ["D02", "D16"], "06-08": ["D01", "D02", "D16"], "06-09": ["D02", "D16"], "06-10": ["D02", "D05", "D06", "D16", "D18"], "07-01": ["D06", "D08"], "07-02": ["D06", "D08"], "07-03": ["D06", "D08", "D09"], "07-04": ["D06", "D07"], "07-05": ["D06"], "07-06": ["D06", "D08"], "07-07": ["D01", "D06"], "07-08": ["D06", "D08", "D09"], "07-09": ["D06", "D08"], "07-10": ["D06", "D07", "D08", "D10", "D03"], "08-01": ["D06", "D07"], "08-02": ["D06", "D07"], "08-03": ["D06", "D07"], "08-04": ["D06", "D07", "D11"], "08-05": ["D19"], "08-06": ["D06", "D07", "D08"], "08-07": ["D06", "D07", "D16", "D17"], "08-08": ["D08", "D19"], "08-09": ["D06", "D07"], "09-01": ["D03", "D15"], "09-02": ["D03", "D15"], "09-03": ["D03", "D15"], "09-04": ["D03", "D15"], "09-05": ["D15"], "09-06": ["D10", "D15", "D19"], "09-07": ["D15", "D19", "D22"], "09-08": ["D02", "D03", "D15", "D08"], "09-09": ["D05", "D15", "D22"], "10-01": ["D21"], "10-02": ["D21", "D22"], "10-03": ["D21", "D22"], "10-04": ["D21", "D22"], "10-05": ["D21", "D22", "D24"], "10-06": ["D21", "D22"], "10-07": ["D21", "D22", "D24"], "10-08": ["D21", "D22"], "10-09": ["D21", "D22", "D24"], "10-10": ["D21", "D22", "D03"], "10-11": ["D05", "D06", "D21", "D22", "D24"], "10-12": ["D21", "D22", "D04"], "11-01": ["D07"], "11-02": ["D20", "D19"], "11-03": ["D20", "D19"], "11-04": ["D20", "D19"], "11-05": ["D20", "D19"], "11-06": ["D09", "D19"], "11-07": ["D05", "D06", "D07", "D22"], "11-08": ["D19"], "11-09": ["D07", "D08"], "12-01": ["D06", "D24"], "12-02": ["D06", "D24"], "12-03": ["D06", "D22", "D24", "D25"], "12-04": ["D06", "D22", "D24", "D25"], "12-05": ["D06", "D24"], "12-06": ["D06", "D22", "D24", "D25", "D26"], "12-07": ["D06", "D22", "D24", "D25"], "12-08": ["D06", "D24", "D25"], "12-09": ["D06", "D09", "D24"], "12-10": ["D06", "D24", "D26", "D27"], "13-01": ["D27", "D28"], "13-02": ["D06", "D08", "D03"], "13-03": ["D06", "D08", "D27", "D28", "D29"], "13-04": ["D06", "D08", "D27", "D28", "D29"], "13-05": ["D06", "D08", "D27", "D28", "D29"], "13-06": ["D06", "D08", "D27", "D28", "D29"], "13-07": ["D06", "D08", "D27", "D29"], "13-08": ["D06", "D08", "D24", "D27", "D28", "D29"], "13-09": ["D01", "D02", "D06", "D08", "D27", "D28", "D29"], "13-10": ["D06", "D08", "D24", "D27", "D28", "D29"], "13-11": ["D06", "D08", "D24", "D27", "D29"]}
import {dFields,dNames,fNames,questionList} from './sheet_config.mjs'

// Minimum evidence groups, not a completeness claim about the whole workbook.
// Space = AND across groups, | = alternatives, + = values required on the SAME row.
// The acquisition timestamp is not a substitute for a business date.
const period='business_date|period_start+period_end'
const product='child_asin|seller_sku'
const scope='child_asin|parent_asin|seller_sku'
const rules={
 D01:[`child_asin seller_sku parent_asin|relation_type valid_from|${period}`,'商品准入、父子关系清单及生效日期'],
 D02:[`${product} physical_version|valid_from product_model|attribute_name+attribute_value use_case|product_contents`,'产品基础表及实物版本'],
 D03:[`${scope}|target_scope list_version list_type raw_query|competitor_asin|segment_id scope_action`,'关键词库、竞品库与适用范围'],
 D04:[`${scope} metric_name limit_value target_direction metric_unit deadline`,'年度目标、预算及验收期限'],
 D05:['changed_object executed_at action_type before_value after_value execution_ref','运营日志及操作前后记录'],
 D06:[`${product} order_id order_line_id business_date|ordered_at order_status ordered_units`,'逐笔订单商品行、订单状态和取消明细'],
 D07:[`child_asin ${period} report_scope report_level sessions ordered_units ordered_sales currency_code`,'领星 MCP 子 ASIN 经营数据或分日业务报告'],
 D08:[`${product} offer_observed_at|business_date listing_price|offer_price currency_code listing_status|purchasable_flag|stock_status`,'领星 MCP 在售快照及历史报价'],
 D09:[`${product} event_type event_start_at event_end_at event_price|discount_value+discount_type`,'促销、优惠券或活动备案表'],
 D10:[`query_raw ${period} search_volume|trend_index market_scope volume_basis`,'SIF 或卖家精灵逐词搜索趋势及统计范围'],
 D11:[`segment_name|category_node ${period} coverage_scope entity_level sample_count sales_basis segment_units`,'卖家精灵细分市场报告和筛选条件'],
 D12:['child_asin offer_time|business_date brand_raw|seller_name listed_price currency_code','卖家精灵商品详情或 SIF 竞品报价快照，排除同父体'],
 D13:[`child_asin|parent_asin ${period} entity_level period_type sales_basis sales_volume`,'卖家精灵月销量或 SIF 历史销量，保留年月和父子层级'],
 D14:[`query_raw ${period} market_cpc+currency_code|market_cpa+currency_code|suggested_bid+currency_code|top3_click_share|top3_conversion_share|top10_traffic_share`,'SIF 关键词竞价、卖家精灵竞争份额'],
 D15:['child_asin|result_asin query_raw event_observed_at|business_date record_type organic_rank|sp_position|share_rank','SIF、卖家精灵反查词及排名观测时间'],
 D16:['child_asin|parent_asin content_slot displayed_at|valid_from|business_date title_text|bullet_text|description_text|attribute_name+attribute_raw|asset_ref','Listing 各版内容及展示时间'],
 D17:['child_asin|parent_asin review_date|business_date|period_start+period_end record_type rating+rating_count|rating+review_count|review_id+review_stars','卖家精灵评分历史、脱敏评论及共享组'],
 D18:[`${product} order_id return_date returned_units return_status reason_code`,'退货明细及关联订单行'],
 D19:[`${scope} ${period} scope_type traffic_source sessions|clicks|purchases dedup_scope|attribution_window`,'实际入口访问或归因报告，流量得分不折算为访客'],
 D20:[`child_asin|parent_asin ${period} channel|referral_placement|referring_asin traffic_score|reported_share+share_base_scope`,'SIF 流量结构、推荐专栏原表及占比分母'],
 D21:['profile_id campaign_id entity_level entity_status status_effective_at|business_date','广告设置、对象状态及生效时间'],
 D22:[`campaign_id report_level ${period} impressions clicks spend currency_code attribution_window attribution_status attributed_orders attributed_sales`,'逐活动、广告组、投放或搜索词的广告归因实绩'],
 D23:[`relationship_type advertised_asin|child_asin purchased_asin|paired_asin ${period} order_id|campaign_id+attribution_window purchased_units|attributed_orders`,'推广品与购买品明细或同单商品，关联展示不能证明成交'],
 D24:[`${product} valid_from|business_date purchase_unit_cost inbound_unit_cost commission_rate fulfillment_fee currency_code`,'商品档案中的采购、头程、佣金和配送成本'],
 D25:['settlement_id|transaction_id posted_date fee_type signed_amount currency_code order_id|child_asin|seller_sku','按交易和订单关联的结算明细'],
 D26:['cash_record_id|settlement_id cash_type cash_state actual_cash_date|expected_cash_date cash_amount currency_code','收付款记录及对应结算单'],
 D27:[`${product} inventory_as_of inventory_view available_units|aged_units+age_bucket`,'领星 MCP 库存快照及分仓库龄'],
 D28:[`${product} purchase_lot_id|inbound_shipment_id logistics_stage expected_stage_at|actual_stage_at confirmed_units|shipped_units|received_units|stocked_units|transit_units`,'采购及入库货件明细、物流节点'],
 D29:[`${product} supply_option_id lead_days|lead_stage+stage_lead_days safety_days minimum_order_units units_per_carton`,'采购方案中的交期、安全库存、起订量和装箱数'],
 D30:['source_code report_type coverage_scope observed_at record_count report_version','AI-2 按标准批次和领星证据自动登记']
}
const inputs={
 F01:'D01 D04 D05 D07 D11 D25 D27 D30',F02:'D01 D02 D03 D07 D20 D23',
 F03:'D03 D07 D10 D11 D13',F04:'D03 D08 D12 D13 D17',F05:'D03 D10 D14 D15 D22 D24',
 F06:'D02 D05 D16 D17 D18',F07:'D05 D06 D07 D08 D09',F08:'D06 D07 D08 D11 D19',
 F09:'D03 D10 D15 D19 D22',F10:'D21 D22 D23 D24',F11:'D07 D19 D20 D22',
 F12:'D06 D09 D22 D24 D25 D26',F13:'D06 D07 D27 D28 D29'
}
const text=v=>typeof v==='number'&&Number.isFinite(v)||typeof v==='string'?String(v).trim():''
const present=v=>!!text(v)&&!/^(?:[-—–]+|n\/?a|null|undefined|nan|待核.*|待补.*|未识别|未知|暂无|未查|无效|缺失|仅摘要)$/i.test(text(v))
const date=v=>{
 const s=text(v),d=s.slice(0,10)
 return /^\d{4}-\d\d-\d\d(?:$|[ T]\d\d:\d\d)/.test(s)&&Number.isFinite(Date.parse(s))&&
   Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
}
const numeric=v=>/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(text(v))&&Number.isFinite(+v)
function fieldOK(key,type,v){
 if(!present(v))return false
 if(key.endsWith('_asin'))return /^[A-Z0-9]{10}$/.test(text(v))
 if(key==='currency_code')return /^[A-Z]{3}$/.test(text(v))
 if(type==='日期')return text(v).length===10&&date(v)
 if(/^(?:时间|日期时间|时间戳)$/.test(type))return date(v)
 if(type==='星')return numeric(v)&&v>0&&v<=5
 if(type==='比例')return numeric(v)&&v>=0&&(key==='placement_adjustment'||v<=1)
 if(/^(?:正整数|页|件每套|件／套|件每箱)$/.test(type))return numeric(v)&&Number.isSafeInteger(+v)&&v>0
 if(/^(?:件|次|单|条|项|个|整数|序号|层|行)$/.test(type))return numeric(v)&&Number.isSafeInteger(+v)&&v>=0
 if(/^(?:金额.*|数值|比率|分|天|倍数|体积每件|指数)$/.test(type)){
  if(!numeric(v))return false
  if(['listed_price','offer_price','listing_price','share_base_value'].includes(key))return v>0
  return ['signed_amount','settled_net_amount','cash_amount','baseline','limit_value','before_value','after_value'].includes(key)||v>=0
 }
 return key!=='sp_position'||!/^(?:0|无|未见|未上榜|榜外)$/.test(text(v))
}
const excluded=/冲突|待核|未通过|拒收|隔离|无效|失败|仅摘要|仅探索|未确认/
const marketTables=new Set(['D10','D11','D12','D13','D14','D16','D17','D20'])
function trusted(id,r,ctx){
 if(!r||typeof r!=='object'||!(present(r.evidence_id)||present(r.batch_id))||excluded.test(r.quality_status)||
    r.dataset==='sheet_review'||r.summaryOnly||/摘要|探索/.test(r.value_basis)||/仅对照/.test(r.report_scope))return false
 if((ctx.store&&r.store_id!==ctx.store)||(ctx.marketplace&&r.marketplace!==ctx.marketplace))return false
 if(id==='D12')return !(ctx.asin&&r.child_asin===ctx.asin||ctx.siblings?.includes(r.child_asin))
 if(marketTables.has(id))return true
 if(ctx.asin&&r.child_asin&&r.child_asin!==ctx.asin)return false
 if(ctx.sku&&r.seller_sku&&r.seller_sku!==ctx.sku&&id!=='D07')return false
 if(id==='D15'&&ctx.asin&&r.result_asin&&r.result_asin!==ctx.asin)return false
 if(id==='D23'&&ctx.asin&&r.advertised_asin&&![r.advertised_asin,r.purchased_asin].includes(ctx.asin))return false
 return true
}
function coherent(id,r){
 if((r.period_start||r.period_end)&&(!date(r.period_start)||!date(r.period_end)||r.period_start>r.period_end||
    r.business_date&&(r.business_date<r.period_start||r.business_date>r.period_end)))return false
 if(id==='D06')return r.ordered_units>0&&(r.cancelled_units??0)<r.ordered_units&&!/取消|待确认|待处理|pending|cancell?ed/i.test([r.order_status,r.line_status].join(' '))
 if(id==='D07')return /^(子体|子商品|子asin|child|childasin)$/i.test(text(r.report_level).replace(/[-_ ]/g,''))&&
    /^(全量|全部|整体|总计|total|all)$/i.test(text(r.report_scope))&&(r.sessions>0||+r.ordered_units===0)
 if(id==='D09')return Date.parse(r.event_start_at)<=Date.parse(r.event_end_at)
 if(id==='D15')return !/未查|未见|失败|待核|未上榜|榜外/.test(r.query_status)
 if(id==='D22')return +r.impressions>=+r.clicks&&/^(已成熟|成熟|已回补|完整|mature|complete)$/i.test(text(r.attribution_status))
 if(id==='D27'&&r.on_hand_units!=null)return [r.available_units,r.reserved_units,r.unsellable_units].reduce((n,v)=>n+Number(v??0),0)<=+r.on_hand_units
 return true
}
function inspect(id,rows,ctx){
 const [spec,source]=rules[id], groups=spec.split(' ').map(token=>token.split('|').map(alt=>alt.split('+')))
 const wanted=new Set(groups.flat(2))
 const columns=dFields[id].filter(([key],i)=>i>=22||wanted.has(key))
 const fields=columns.map(([key,label])=>({key,label,count:0,total:rows.length,business:dFields[id].slice(22).some(x=>x[0]===key)}))
 const labels=Object.fromEntries(columns)
 const groupHits=groups.map(()=>0)
 let valid=0,skipped=0,conflicts=0,partial=0
 for(const row of rows){
  if(!trusted(id,row,ctx)){skipped++;continue}
  const good=new Set()
  for(const [i,[key,,type]] of columns.entries()){
   if(fieldOK(key,type,row[key])){const f=fields[i]
    f.count++
    if(f.business){
     const src=String(row.source_code||'标准报表')
     if(!f.sources)f.sources=[]
     if(!f.sources.includes(src))f.sources.push(src)
     if(!f.example)f.example=[row.evidence_id||row.batch_id,row.source_locator].filter(Boolean).join(' · ')
    }
    good.add(key)}
  }
  let ok=true
  for(const [i,g] of groups.entries()){
   if(g.some(alt=>alt.every(k=>good.has(k))))groupHits[i]++
   else ok=false
  }
  if(!ok)continue
  if(!coherent(id,row)){conflicts++;continue}
  if(row.quality_status==='部分')partial++
  valid++
 }
 const gaps=groups.flatMap((g,i)=>groupHits[i]===0?
    [g.map(alt=>alt.map(k=>labels[k]).join('和')).join('或')]:[])
 const covered=groups.length-gaps.length
 if(skipped)gaps.push(skipped+' 行归属、证据或状态不适用')
 if(conflicts)gaps.push(conflicts+' 行时间、口径或数值不一致')
 if(partial)gaps.push(partial+' 行其他原列待核')
 if(covered===groups.length&&valid<rows.length-skipped-conflicts)gaps.push('部分关键项未在同一行齐备')
 const business=fields.filter(f=>f.business),hits=business.filter(f=>f.count).length
 return {fieldHits:hits,fieldTotal:business.length,rate:Math.round(1000*hits/business.length)/10,id,name:dNames[id],status:!rows.length?'待补充':valid===rows.length&&!partial?'关键项齐备':
   valid?'部分覆盖':covered?'字段待补齐':'无可用行',rows:rows.length,valid,total:groups.length,covered,gaps,source,fields}
}
function answers(id,report,data){
 const questions=questionList.filter(q=>'F'+q[0].slice(0,2)===id)
 const seen=new Map(questions.map(([key])=>[key,new Set()]))
 const metrics=new Map(questions.map(([key,,, ,names])=>[key,names]))
 let valid=0,rows=0
 for(const r of report){
  if(r?.analysis_table_id!==id)continue
  rows++
  if(!present(r.evidence_id)||excluded.test(r.answer_status)||!metrics.get(r.question_id)?.includes(r.metric_name)||
    !(numeric(r.value_numeric)||present(r.value_text)||date(r.value_date)))continue
  seen.get(r.question_id).add(r.metric_name)
  valid++
 }
 const fields=questions.map(([key,,label,,names])=>({key,label,count:seen.get(key).size,total:names.length,missing:names.filter(n=>!seen.get(key).has(n))}))
 for(const f of fields){
  f.level=!f.count?'无已算指标':f.missing.length?'部分可分析':'指标齐备'
  f.inputs=requiredTables[f.key]||[]
  f.empty=f.inputs.filter(id=>!data.find(x=>x.id===id)?.fieldHits)
  f.present=metrics.get(f.key).filter(n=>seen.get(f.key).has(n))
 }
 const total=fields.length,covered=fields.filter(f=>f.count).length
 const gaps=fields.filter(f=>!f.count).map(f=>f.label)
 const partial=fields.filter(f=>f.count&&f.missing.length)
 if(partial.length)gaps.push(partial.length+' 题仅有部分指标')
 const refs=inputs[id].split(' ').map(k=>data.find(d=>d.id===k))
 const missing=refs.filter(d=>!d.valid)
 const source=(missing.length?'优先核对 ':'关联数据 ')+(missing.length?missing:refs).map(d=>d.id+' '+d.name).join('、')
 return {id,name:fNames[id],status:!covered?'暂无指标':covered<total?'部分题有指标':'各题均有指标',rows,valid,total,covered,gaps,source,fields}
}
// Data field counts are independent. Only "valid" requires all groups on one row.
// Analysis coverage counts distinct questions, never keyword rows or projections.
export function sheetCoverage(data={},report=[],context={}){
 const d=Object.keys(dNames).map(id=>inspect(id,Array.isArray(data?.[id])?data[id]:[],context))
 return {data:d,analysis:Object.keys(fNames).map(id=>answers(id,Array.isArray(report)?report:[],d))}
}
