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
   case 'D23':if(has('purchased_asin')&&has('advertised_asin'))add('A14a',13);break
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
