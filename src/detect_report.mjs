import { dFields,sources } from './sheet_config.mjs'
import { matchColumns,parseDay } from './normalize.mjs'

// A shortcut or filename can distinguish subtypes only after the original
// header supplies evidence. Never route by ordinal, file extension or ASIN alone.
const known=new Map(sources.map(x=>[x[0],x]))
const format=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'})
const str=v=>String(v??'').trim()

// Keep this self-contained: the same function runs in the upload control.
export function inferOrigin(filename){
 const name=String(filename??'').normalize('NFKC').split(/[\\/]/).pop().slice(0,512)
 const hits=[]
 if(/(?:^|[^a-z0-9])sif(?:tool)?(?![a-z])/i.test(name))hits.push('S')
 if(/卖家精灵|賣家精靈|(?:^|[^a-z0-9])seller[\s._-]*sprite(?![a-z])/i.test(name))hits.push('E')
 if(/亚马逊|亞馬遜|(?:^|[^a-z0-9])(?:amazon(?:ads)?|seller[\s._-]*central)(?![a-z])/i.test(name))hits.push('A')
 if(/自填产品|内部资料|内部台账|产品基础信息|产品基础资料/.test(name))hits.push('I')
 return hits.length===1?hits[0]:''
}

// A proposed analytical use is independent of the evidence needed to import.
// Only static descriptions and a single filename identifier leave this helper.
export function filePurpose(sourceName,sheetName=''){
 const file=String(sourceName??'').normalize('NFKC').split(/[\\/]/).pop().slice(0,512)
 const names=new Set(file.toUpperCase().match(/(?<![A-Z0-9])B0[A-Z0-9]{8}(?![A-Z0-9])/g)||[])
 const asin=names.size===1?[...names][0]:''
 const rules=[
  [/关键词竞价|cpcCategory/i,'关键词竞价参考','按词比较市场点击成本或建议出价。实际扣费和投入回报需用店铺广告数据验证。','D14'],
  [/查广告|asinAdKwView/i,'广告关键词观察','用于发现商品可能投放的关键词。不能据此认定 SP 广告位、真实花费、点击或成交。','D15'],
  [/推荐专栏.*(?:占比|份额)/,'推荐专栏流量占比','比较同一观察期、同一分母内的推荐入口份额。分母未核实前不能与全站流量占比合并。','D20'],
  [/推荐专栏|推荐位流量趋势/,'推荐专栏流量趋势','比较不同推荐入口的相对变化。推荐流量分值不能折算为会话数或订单量。','D20'],
  [/产品时光机|asinSummary/i,'产品时光机','按商品和观察时间对照可见的报价、排名或口碑变化。外部快照不能证明实际成交价或变动原因。','D12'],
  [/流量时光机|流量变化/,'流量时光机','跟踪同一商品各入口的流量变化。保留观察频率和原始单位，不能将相对变化折算为会话增量。','D20'],
  [/流量结构|流量入口分布|流量渠道分布/,'商品流量结构','比较同一口径的入口占比和流量分值。不能据此推算实际会话数或成交。','D20'],
  [/关联流量|RelatedProducts/i,'关联商品流量','识别关联展示的商品与来源入口。区分流入和流出方向，关联展示不证明带来访问或订单。','D20'],
  [/查流量来源|KeywordCompetitors/i,'竞品流量来源对比','按商品对照流量来源，以价格、评分辅助判断可比性。不能把参照商品的流量归到本品。','D20'],
  [/查销量|boughtByAsin/i,'查销量商品快照','按商品对照报价、评分和评论数。没有明确月销量时只用作商品快照，购买档位不能当作精确销量。','D12'],
  [/KeywordConversionRate|卖家精灵.*关键词转化率/i,'卖家精灵关键词转化率','按站点和期间比较词级转化参考值。与其他平台比较前须核对统计分母，不与本品实绩合并。','D14'],
  [/关键词转化率|KeywordConversion/i,'关键词转化率参考','核对关键词的站点、期间和转化分母。市场转化参考值不能代替本品广告转化率。','D14'],
  [/流量位竞争格局|competePattern/i,'流量位竞争格局','对照同一关键词下的流量位置与份额集中度。区分自然位和广告位，不能换算成销售份额。','D14'],
  [/流量位竞品数量|competeAsinAssay/i,'流量位竞品数量','比较同词、同观察深度下可见的不同 ASIN 数量。区分变体和父体，不能当作全市场竞争商品总数。','D14'],
  [/子(?:ASIN|AIN)透视.*(?:历史趋势|keepa)/i,'子 ASIN 月度销量估算','按月份比较子体预估销量和销售额。避免与父体合计重复计数，不能替代领星实际销量。','D13'],
  [/(?:ASIN|AIN)透视.*(?:历史趋势|keepa)|历史趋势keepa/i,'ASIN 价格与 BSR 历史','对照商品历史价格与 BSR 的观测时间。核实父子层级，排名变化不能推算为实际销量。','D12'],
  [/(?:ASIN|AIN)透视.*销量趋势|销量趋势Sales/i,'商品销量趋势','按商品层级和观察期间比较销量估计。避免父子体重复累加，与领星实际订单分开。','D13'],
  [/ReverseASIN|卖家精灵.*关键词反查/i,'卖家精灵关键词反查','观察词与商品的曝光关系，保留排名的观察时间和来源。不同工具的排名不能直接平均。','D15'],
  [/关键词反查|反查流量词|反查关键词|流量词反查|多商品关键词对比|asinKeywords/i,'关键词反查','对照不同商品的可见词和排名，区分自然位和明确标注的广告位。排名不能证明订单来源。','D15'],
  [/关键词挖掘|KeywordMining/i,'关键词挖掘','按市场需求和搜索意图筛选候选词。搜索量不能直接推算本品可获得的点击或订单。','D10'],
  [/关键词需求|关键词趋势|历史搜索量|搜索量趋势/,'关键词需求与趋势','比较同一市场和期间的搜索需求。市场搜索量不能当作本品访问量。','D10'],
  [/调研销量|竞品销量|月度销量|变体销量|历史销量|销量趋势/,'销量变化观察','核对商品、统计层级与期间后比较趋势。预估销量与店铺实销量分开。','D13'],
  [/查竞品|竞品列表|竞品快照/,'竞品商品概况','用于筛选可比商品，比较品牌、规格和报价。购买量档位仅作下限参考。','D12'],
  [/评论分析|原始评论|评论明细/,'评论与口碑观察','区分商品评价和单条评论。根据样本提取反馈主题，不能由样本推断总体差评率。','D17']
 ]
 for(const label of [file,String(sheetName??'').normalize('NFKC').slice(0,120)]){
  const compact=label.replace(/[\s._-]/g,'')
  for(const [rx,title,usage,target] of rules)if(rx.test(compact))return {title,usage,target,asin}
 }
 return null
}

// A name helps rank interpretations, but each candidate still requires business data.
const reportHint={
 D10:/关键词需求|关键词挖掘|搜索量趋势|关键词趋势|关键词选品|历史搜索量/,
 D12:/查竞品|竞品列表|商品概况|价格监控|竞品快照/,
 D13:/调研销量|月度销量|变体销量|销量明细|历史销量|销量趋势/,
 D14:/词级推广|推广成本|出单词|头部商品|竞争集中度|查转化率/,
 D15:/关键词反查|反查流量词|反查关键词|流量词反查|多商品关键词对比/,
 D17:/评论分析|原始评论|评论明细|评论下载/,
 D20:/流量结构|流量来源|流量渠道/
}
export function detectReport({origin,note='',sourceName='',sheetName='',rows}){
 if(origin==null||origin==='')origin=inferOrigin(sourceName)
 if(!['A','E','S','I'].includes(origin))throw Error('请注明文件来自哪里。')
 if(!Array.isArray(rows)||!rows.length)throw Error('工作表为空。')
 const hints=[note,sourceName,sheetName].map(v=>str(v).slice(0,200)).join(' ').normalize('NFKC')
 const purpose=origin==='S'?filePurpose(sourceName,sheetName):null
 const bid=purpose?.title==='关键词竞价参考'
 if(purpose?.title==='广告关键词观察'){
  return {matched:false,reason:'广告词观察保留为扩展资料，不能归为实际投放或 SP 排名。'}
 }
 const sample=rows.slice(0,65)
 const candidates=[],keys=new Map()
 const inspect=table=>{
  if(!keys.has(table)){
   const m=matchColumns(dFields[table],table,sample,{},()=>{})
   const cols=Object.keys(m.mapping)
   const data=sample.slice(m.headerIndex+1).filter(row=>Array.isArray(row)&&cols.some(k=>str(row[m.mapping[k]])))
   const business=cols.filter(k=>dFields[table].slice(22).some(f=>f[0]===k))
   keys.set(table,{...m,data,cols,business})
  }
  return keys.get(table)
 }
 const test=(table)=>{
  // Dedicated SIF exports may also carry incidental search volume columns.
  if(bid&&table!=='D14')return
  const {mapping,headers,data,business}=inspect(table)
  const has=(...names)=>names.some(k=>Object.hasOwn(mapping,k))
  const header=rx=>headers.some(t=>rx.test(t))
  const named=(origin==='E'||origin==='S')&&reportHint[table]?.test(hints)
  const add=(code,weight=6)=>{
   if(code[0]!==origin||!known.get(code)?.[3].includes(table)||!business.length||!data.length)return
   const used=business.filter(k=>data.some(r=>str(r[mapping[k]])))
   if(!used.length)return
   candidates.push({code,table,score:weight+Math.min(4,used.length)+(named?3:0),signals:used.map(k=>headers[mapping[k]]).slice(0,5)})
  }
  const product=has('child_asin','seller_sku')
  switch(table){
   case 'D01':
    if(product&&has('relation_type','admission_status','listing_status','merchant_id','admission_version'))
     add(origin==='I'?'I01':has('relation_type')?'A01b':'A01a')
    break
   case 'D06':
    if(product&&has('order_id')&&has('shipped_at','shipment_id')&&has('shipped_units','ordered_units'))add('A02b',11)
    else if(product&&has('order_id')&&has('ordered_at','order_status')&&has('ordered_units'))add('A02a',11)
    break
   case 'D07':
    if(has('sessions','page_views')&&(has('child_asin')||has('business_date')&&business.length>=2))
     add(has('child_asin')?'A03a':'A03b',10)
    break
   case 'D10':
    if(has('query_raw')&&has('search_volume','trend_index','market_clicks','market_purchases'))
     add(origin==='A'?'A06a':origin==='S'?'S01a':has('trend_index')||/历史趋势|关键词趋势/.test(hints)?'E04b':'E04a')
    break
   case 'D12':
    if(has('child_asin')&&has('purchase_badge','listed_price','rating','brand_raw','bsr','seller_name','review_count')&&(business.length>=2||has('purchase_badge')||named&&has('listed_price','bsr','rating')))
     add(origin==='E'?'E02a':has('purchase_badge')?'S05a':'S05b')
    break
   case 'D13':
    if(has('child_asin')&&has('sales_volume')&&(has('business_date','period_type','period_start')||named||/月度|历史/.test(hints)))add(origin==='S'?'S05a':'E03a',10)
    break
   case 'D14':
    if(bid){
     const amounts=['suggested_bid','market_cpc'].filter(k=>has(k))
     if(has('query_raw')&&data.some(row=>str(row[mapping.query_raw])&&amounts.some(k=>
      /^(?:\$|USD\s*)?(?:\d+(?:\.\d+)?|\.\d+)$/i.test(str(row[mapping[k]]).normalize('NFKC')))))add('S02a',12)
     break
    }
    if(has('query_raw')){
     const top=has('top_asin','top3_click_share','item_click_share')||
       origin!=='A'&&has('top3_conversion_share','item_conversion_share','top10_traffic_share')
     if(!top&&!has('market_cpa','market_cpc','suggested_bid')&&!(origin!=='A'&&has('market_click_cvr')))break
     add(origin==='A'?'A07a':origin==='S'?top?'S02b':'S02a':top?'E04c':'E04a',top?9:5)
    }
    break
   case 'D15':
    if(has('query_raw')&&has('organic_rank','sp_position','share_rank','organic_share','sp_share','total_share')){
     const multi=new Set(data.map(x=>str(x[mapping.child_asin])).filter(Boolean)).size>1
     if(origin==='S'&&(/词下榜单|单词下的商品榜/.test(hints)||multi&&new Set(data.map(x=>str(x[mapping.query_raw]))).size===1))add('S03c',14)
     else add(origin==='S'?(multi||/多商品|多ASIN|对比结果/i.test(hints)?'S03b':'S03a'):/历史累计|历史全量/.test(hints)?'E05b':'E05a',14)
    }
    break
   case 'D16':
    if(has('title_text','bullet_text','description_text','asset_ref')&&(business.length>1||product))add(origin==='E'?'E06b':origin==='I'?'I06':'A08a',4)
    else if(origin==='E'&&product&&has('attribute_name')&&has('attribute_raw'))add('E06b',4)
    break
   case 'D17':
    if(has('review_id','review_body','review_date')&&business.length>=2)add('E06a',9)
    else if(has('child_asin')&&has('rating')&&has('rating_count','review_count'))add(origin==='E'?'E02a':'S05b',4)
    break
   case 'D18':
    if(has('return_id','return_date','reason_code','disposition')&&has('order_id','returned_units'))add('A09a',14)
    break
   case 'D19':
    if(has('impressions','clicks','purchases')&&has('tracking_tag','scope_type','traffic_source','search_query'))add(has('tracking_tag')?'A15a':has('search_query')?'A06a':'A06b')
    break
   case 'D20':
    if(has('channel','parent_channel','referring_asin')&&has('reported_share','traffic_score'))add(origin==='S'?'S04a':/历史累计|历史全量/.test(hints)?'E05b':'E05a')
    break
   case 'D21':
    if(has('budget_status','budget_exhausted_at')&&business.length>1)add('A13c')
    else if(has('entity_level','entity_status','base_bid')&&business.length>1)add('A10a',11)
    break
   case 'D22':
    if(has('clicks','spend','impressions')&&business.length>1){
     const type=has('customer_search_term')?'A12b':has('placement')?'A13a':has('hour_bucket')?'A13b':has('target_expression','target_id')?'A12a':
      header(/推广的?(ASIN|SKU)|Advertised (ASIN|SKU)/i)?'A11c':has('ad_group_id')||header(/广告组名称|Ad Group Name/i)?'A11b':
      has('campaign_id')||header(/广告活动名称|Campaign Name/i)?'A11a':''
     if(type)add(type,9)
    }
    break
   case 'D23':break
   case 'D24':if(origin==='I'&&product&&has('purchase_unit_cost','inbound_unit_cost','commission_rate','fulfillment_fee'))add('I04',business.length>=2||/产品基础信息|产品基础资料/.test(hints)?15:6);break
   case 'D25':if(has('signed_amount')&&has('fee_type','transaction_type','settlement_id'))add(origin==='I'?'I04':'A16a',11);break
   case 'D27':if(product&&has('available_units','on_hand_units','age_bucket','aged_units','unsellable_units','reserved_units'))add(has('age_bucket','aged_units')||header(/inv-age|库龄/i)?'A17b':'A17a',10);break
   case 'D28':if(has('inbound_shipment_id','purchase_lot_id')&&business.length>=2)add(origin==='I'?'I05':has('received_units')?'A18a':'A18b');break
   default:{
    const standard={D02:'I01',D03:'I02',D04:'I03',D05:'I03',D08:'A04a',D09:origin==='I'?'I03':'A05a',D11:'E01a',D24:'I04',D26:origin==='I'?'I04':'A16a',D29:'I05'}
    if(standard[table]&&(business.length>=2||product&&['D02','D24'].includes(table)))add(standard[table])
   }
  }
 }
 for(const t of new Set(sources.filter(x=>x[0][0]===origin).flatMap(x=>x[3])))test(t)
 candidates.sort((x,y)=>y.score-x.score)
 const best=candidates[0]
 if(!best&&bid)return {matched:false,reason:'未同时识别出关键词和有效竞价或市场 CPC，保留为竞价扩展资料。'}
 if(!best||candidates[1]&&best.code!==candidates[1].code&&best.score-candidates[1].score<2){
  return {matched:false,reason:best?'有多种可能的用途，暂不写入。':'没有找到足够的特征列，暂不写入。'}
 }
 const {mapping,headerIndex}=inspect(best.table)
 const dateKey=best.code==='A02a'?'ordered_at':best.code==='A02b'?'shipped_at':'business_date'
 let first='',last=''
 if(Object.hasOwn(mapping,dateKey)){
  for(let i=headerIndex+1;i<rows.length;i++){
   const v=parseDay(str(rows[i]?.[mapping[dateKey]]),format,true)
   if(v&&(!first||first>v))first=v
   if(v&&v>last)last=v
  }
 }
 return {...best,matched:true,headerIndex,first,last}
}
