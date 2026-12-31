import {filterApplicable} from './keyword_scope.mjs'
const norm=x=>String(x??'').trim().toLowerCase().replace(/\s+/g,' ')
const asin=s=>/^[A-Z0-9]{10}$/.test(s)
const n=x=>{const s=String(x??'').trim().replaceAll(',','').replace(/^\$/,'');return /^-?\d+(\.\d+)?%?$/.test(s)?parseFloat(s)/(s.endsWith('%')?100:1):null}
const day=x=>{const s=String(x??'').replaceAll('/','-').replace(/-(\d)(?=-|$)/g,'-0$1');return /^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s)?s:null}
export async function research(db,o,a){
 if(!a.connection_name||!a.marketplace_id)return []
 const p=[o,a.customer_id,a.store_id,a.connection_name,a.marketplace_id,a.parent_asin||a.asin,a.parent_asin?'':a.sku]
 const where=" WHERE owner_id=? AND customer_id=? AND store_id=? AND connection_name=? AND marketplace_id=? AND source='manual' AND "
 const words=(await db.prepare('SELECT id,keyword,value,updated_at FROM kw_keywords'+where+"asin=? AND (sku=? OR sku='') AND archived=0 ORDER BY id").bind(...p).all()).results
 const rivals=(await db.prepare('SELECT id,asin,category,updated_at FROM market_competitors'+where+"self_asin=? AND self_sku=? AND monitor_status='active' ORDER BY id").bind(...p).all()).results
 const active=await filterApplicable(db,o,a,words)
 return [...active,...rivals].map(x=>({store_id:a.store_id,marketplace:'US',parent_asin:a.parent_asin,child_asin:a.asin,source_code:'AI2',evidence_id:(x.keyword?'kw-':'cmp-')+x.id,source_locator:x.keyword?'关键词库':'竞品库',list_version:String(x.updated_at),list_type:x.keyword?'关键词':'竞品',scope_action:'包含',target_scope:x.keyword?a.asin:(a.parent_asin||a.asin),...(x.keyword?{raw_query:x.keyword,normalized_query:norm(x.keyword),is_core:x.value==='unverified'?null:x.value==='core'?'是':'否'}:{competitor_asin:x.asin}),value_basis:'当前人工清单',quality_status:'通过'}))
}
export function expandRaw(tabs,data,a,used){
 const index=new Map()
 for(const d of ['D10','D12','D13','D15'])for(const row of data[d]||[])index.set(d+'|'+row.source_locator,row)
 for(const t of tabs){
  const [h=[],s=[]]=t.rows,id=String(t.id),target=t.file.toUpperCase().includes(a.asin)
  const add=(d,i,obj)=>{
   used.add(id)
   ;(data[d]??=[]).push({store_id:a.store_id,marketplace:'US',source_code:t.origin+'-RAW',source_locator:t.name+'!'+i,evidence_id:id,value_basis:'第三方观察',quality_status:'部分',batch_id:'raw-'+id,revision_id:'raw-'+id,...obj})
  }
  for(let j=1;j<t.rows.length;j++){
   const x=t.rows[j],i=j+1,loc=t.name+'!'+i
   const get=d=>index.get(d+'|'+loc)
   if(!x?.length)continue
   if(j>=2&&s[12]==='ABA Top3集中度-点击'&&s[13]==='ABA Top3集中度-转化'&&x[1]){
    add('D14',i,{query_raw:x[1],top3_click_share:n(x[12]),top3_conversion_share:n(x[13]),time_grain:'导出窗口'})
   }
   if(target&&j>=2&&s[8]==='子体近30天销量'&&x[1]===a.asin&&x[3]){
    add('D16',i,{child_asin:x[1],product_scope:'本品',content_slot:'商品标题与变体规格',title_text:x[3],attribute_name:s[7],attribute_raw:x[7]})
   }
   if(target&&h[0]==='日期'&&h[1]==='Buybox价格($)'&&h[17]==='评分'&&h[18]==='评分数'&&day(x[0])){
    const b={child_asin:a.asin,business_date:day(x[0]),time_grain:'日'}
    if(n(x[1])>0||n(x[2])>0)add('D08',i,{...b,currency_code:'USD',listing_price:n(x[2]),offer_price:n(x[1]),...(n(x[4])>0?{offer_discount:n(x[4]),offer_discount_type:'一次性券 USD'}:{})})
    if(n(x[17])>0&&n(x[18])!=null)add('D17',i,{...b,record_type:'历史评分快照',rating:n(x[17]),rating_count:n(x[18]),sampling_scope:'商品页展示，可能跨变体共享'})
   }
   if(target&&h[5]==='日销量'&&x[0]==='US'&&x[2]===a.asin&&day(x[1])&&n(x[5])!=null)add('D13',i,{child_asin:a.asin,business_date:day(x[1]),period_type:'日',time_grain:'日',sales_unit:'件',entity_level:'ASIN 透视',model_id:'卖家精灵日估计',sales_basis:'第三方估计，勿与月值累加',sales_volume:n(x[5]),covered_days:1})
   if(target&&h[5]==='月销量'&&x[2]===a.asin&&get('D13')?.sales_volume===n(x[5]))Object.assign(get('D13'),{entity_level:'ASIN 透视',model_id:'卖家精灵月估计',sales_unit:'件'})
   if(target&&h[1]==='ASIN'&&h[2]==='SKU'&&asin(x[1])&&/变体对比/.test(t.name)){
    for(let k=3;k<h.length;k++)if(/^\d{4}-\d\d$/.test(h[k])&&n(x[k])!=null)add('D13',i,{child_asin:x[1],source_locator:loc+'!'+h[k],business_date:h[k]+'-01',time_grain:'月',period_type:'月',entity_level:'子 ASIN',model_id:'卖家精灵变体对比',sales_basis:'子体月估计，不与 ASIN 透视相加',sales_volume:n(x[k]),sales_unit:'件'})
   }
   if(target&&h[0]==='ASIN'&&h[1]==='标题'&&h[7]==='SKU'&&asin(x[0])){
    add('D16',i,{child_asin:x[0],product_scope:x[0]===a.asin?'本品':'同表商品',content_slot:'商品标题及变体选项',title_text:x[1],variation_label:x[7]})
    if(x[0]===a.asin&&x[7])add('D02',i,{child_asin:x[0],attribute_name:'页面规格（非实测）',attribute_value:x[7],fact_reference:loc})
   }
   if(target&&h[2]==='关联ASIN'&&h[37]==='BuyBox卖家'&&asin(x[0])){
    const row=get('D12')
    if(row?.child_asin===x[0]){
     delete row.seller_sku
     Object.assign(row,{parent_asin:asin(x[10])?x[10]:null,category_node:x[16],seller_name:x[37],specification:x[4],feature_text:x[7],shipping_fee:n(x[33]),currency_code:'USD',bsr:n(x[17])})
    }
    add('D16',i,{child_asin:x[0],product_scope:'关联样本',content_slot:'商品标题与主图',title_text:x[6],asset_ref:/^https:\/\//.test(x[9])?x[9]:null,variation_label:x[4]})
    if(String(x[2]||'').includes(a.asin))add('D20',i,{child_asin:a.asin,channel:'关联展示',parent_channel:'商品详情',referring_asin:x[0],channel_level:2,referral_placement:x[3],business_date:day(x[56]),detail_coverage:'关联样本，非实际访问'})
   }
   if(j>=2&&s[7]==='子体月订单量'&&s[1]==='ASIN'&&asin(x[1])){
    const row=get('D12')
    if(row?.child_asin===x[1]&&/^[\d,]+\+$/.test(x[7]))Object.assign(row,{purchase_badge:x[7],purchase_level:'子体月订单档位',purchase_lower_bound:n(x[7].slice(0,-1)),review_count:n(x[5])})
   }
   if(h[0]==='关键词'&&x[0]&&['周搜索量','月搜索量'].some(k=>h.includes(k))){
    const weekly=h[2]==='周搜索量',row=get('D10'),vol=n(x[weekly?2:6])
    if(row&&norm(row.query_raw)===norm(x[0])&&vol!=null)Object.assign(row,{query_norm:norm(x[0]),search_volume:vol,market_scope:'美国站',period_type:weekly?'周':'月',market_purchases:n(x[weekly?4:9]),purchase_unit:'来源购买量',volume_basis:'卖家精灵 · 原表周期'})
    const k=h.indexOf('#1 前三ASIN')
    if(k>0)for(let z=0;z<3;z++){
     const p=k+3*z
     if(asin(x[p]))add('D14',i,{query_raw:x[0],top_asin:x[p],top_position:z+1,item_click_share:n(x[p+1]),item_conversion_share:n(x[p+2]),time_grain:weekly?'周':'月',source_locator:loc+'!'+(z+1)})
    }
   }
   if(target&&j>=2&&s[56]==='自然排名'&&s[59]==='SP(常规)排名'&&x[1]){
    const row=get('D15'),rank=n(x[56]),pos=n(x[59])
    if(row&&norm(row.query_raw)===norm(x[1])){
     Object.assign(row,{total_share:n(x[4]),organic_share:n(x[9]),sp_share:n(x[19]),share_basis:'分别以本品全部、自然、SP 流量为分母'})
     if(rank>0)Object.assign(row,{result_asin:a.asin,organic_rank:rank,business_date:day(x[58]),page_number:n(/^p(\d+)/.exec(x[57])?.[1])})
    }
    if(pos>0&&day(x[61]))add('D15',i,{child_asin:a.asin,result_asin:a.asin,query_raw:x[1],record_type:'反查位置',query_status:'有位',rank_channel:'SP 常规',business_date:day(x[61]),sp_position:pos,page_number:n(/^p(\d+)/.exec(x[60])?.[1])})
   }
   if(target&&h[9]==='自然排名'&&h[12]==='广告排名'&&get('D15')&&norm(get('D15').query_raw)===norm(x[0])){
    const row=get('D15')
    Object.assign(row,{total_share:n(x[2]),share_basis:'卖家精灵商品反查流量',page_number:n(/^第(\d+)页/.exec(x[10])?.[1])})
    if(n(x[9])>0)row.result_asin=a.asin
    if(x[9]==='前3页无排名')Object.assign(row,{search_depth:3,depth_unit:'页',query_status:'前三页未见'})
   }
  }
 }
}
export async function goals(db,o,a){
 const rows=(await db.prepare("SELECT id,item,revision,payload FROM ops_journal WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? ORDER BY id DESC LIMIT 300").bind(o,a.id,a.generation,a.sku).all()).results
 const seen=new Set(),items=[]
 for(const r of rows){
  if(seen.has(r.item))continue
  seen.add(r.item)
  const x=JSON.parse(r.payload)
  if(x.kind!=='stagePlan'||typeof x.body!=='string')continue
  for(const [i,line] of x.body.split('\n').entries()){
   const [title,,,due]=line.split('｜')
   if(title&&day(due))items.push({store_id:a.store_id,marketplace:'US',child_asin:a.asin,seller_sku:a.sku,source_code:'AI2',evidence_id:'plan-'+r.id,source_locator:r.item,revision_id:String(r.revision),constraint_id:r.item+'-'+i,metric_name:title,deadline:due,value_basis:'历史阶段计划 · 不视为执行',quality_status:'部分'})
  }
 }
 return items
}
