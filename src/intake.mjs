// Keep archival IDs stable. Only the intake view excludes deferred inputs.
export const offTables={D05:'接入阶段免提供',D23:'已停用',D26:'暂缓',D28:'暂缓'}
export const offQuestions={'02-08':'不分析推广品与成交品关系','06-05':'不要求提供退货原因'}
export const optional={D18:['reason_code','reason_note'],D29:['minimum_order_units','units_per_carton']}
export const stockDefaults={lead:30,safe:7,scales:[0.7,1,1.3]}
const distinct=xs=>[...new Set(xs.filter(Boolean))]
const valid=x=>/^[A-Z0-9]{10}$/.test(x)
const count=x=>/^\d+(?:\.0+)?$/.test(String(x??'').replaceAll(',',''))&&Number.isSafeInteger(Number(String(x).replaceAll(',','')))?Number(String(x).replaceAll(',','')):null
const sum=xs=>xs.reduce((s,x)=>s+x,0)
const panel=(id,title,note,head,rows)=>({id,title,note,head:head.split('|'),rows})
export function benchmark(d,ctx,tabs,out){
 const self=new Set([ctx.asin,ctx.parent,...(ctx.siblings||[])])
 const manual=(d.D03||[]).filter(x=>valid(x.competitor_asin)&&!self.has(x.competitor_asin)&&x.evidence_id&&!/排除|停用/.test(x.scope_action))
 const pool=new Set(manual.map(x=>x.competitor_asin))
 const snapshots=[],detail=[]
 const stamp=(name,kind,n,total,id,how)=>{
  const x={store_id:ctx.store,marketplace:'US',source_code:kind,source_locator:name,evidence_id:String(id),value_basis:'第三方样本估计',quality_status:'部分',time_grain:'导出窗口',segment_name:'登记竞品',filter_scope:'去重外部 ASIN，排除本品和已知同父',entity_level:kind==='S-RAW'?'子体订单档位':'子 ASIN',coverage_scope:n+' / '+pool.size+' 个登记竞品',sample_count:n,includes_own:'否',sales_basis:how}
  if(kind==='E-RAW'&&n)x.segment_units=total
  ;(d.D11??=[]).push(x)
  const rows=(q,metric,value,unit='')=>out.push({analysis_run_id:ctx.runId,analysis_table_id:'F03',question_id:q,metric_name:metric,value_numeric:typeof value==='number'?value:null,value_text:typeof value==='string'?value:'',unit_currency:unit,current_window:name+' · 原表窗口',object_key:'登记竞品',object_level:'竞品样本',answer_status:'部分支持',detail_key:how,value_basis:x.value_basis,evidence_id:distinct([String(id),...manual.map(z=>z.evidence_id)]).join(','),rule_version:'接入样本 v1'})
  rows('03-02','容量口径',how)
  rows('03-02','有效样本数',n,'个')
  if(kind==='S-RAW'&&n)rows('03-02','观察日下限',total,'单')
  if(kind==='E-RAW'&&n){rows('03-08','分母范围',x.coverage_scope+'，仅外部参照');rows('03-08','估算标记','卖家精灵子体月估计，不推算全市场份额')}
 }
 // Recorded ASIN-months can be compared only within one source and month.
 const byMonth=new Map()
 for(const x of d.D13||[]){
  if(!pool.has(x.child_asin)||self.has(x.parent_asin)||!x.evidence_id||x.period_type!=='月'||!/^\d{4}-\d\d-01$/.test(x.business_date)||count(x.sales_volume)==null||!/子体|子 ASIN|子ASIN|child/i.test(x.entity_level||'')||/冲突|无效|待核/.test(x.quality_status))continue
  const key=[x.source_code,x.model_id||x.sales_basis,x.business_date].join(' · ')
  if(!byMonth.has(key))byMonth.set(key,[])
  byMonth.get(key).push(x)
 }
 for(const [name,items] of byMonth){
  const groups=new Map()
  for(const x of items){
   if(!groups.has(x.child_asin))groups.set(x.child_asin,new Set())
   groups.get(x.child_asin).add(count(x.sales_volume))
  }
  const matched=[...groups.values()].filter(v=>v.size===1).map(v=>[...v][0])
  if(!matched.length)continue
  const ref=distinct(items.map(x=>x.evidence_id)).join(','),n=matched.length,v=sum(matched)
  snapshots.push([name,pool.size,groups.size,n,v,'逐月子体样本',pool.size-n,ref])
  stamp(name,'D13',n,v,ref,'同源同月子体样本')
  Object.assign(d.D11.at(-1),{business_date:items[0].business_date,time_grain:'月',segment_units:v})
  out.push({analysis_run_id:ctx.runId,analysis_table_id:'F03',question_id:'03-02',metric_name:'各月销量',value_numeric:v,unit_currency:'件',current_window:name,object_key:'登记竞品',object_level:'子 ASIN',value_basis:'同源同月样本',answer_status:'部分支持',evidence_id:ref,rule_version:'接入样本 v1'})
 }
 const used=new Set()
 for(const t of [...tabs].sort((a,b)=>+b.id- +a.id)){
  const [h=[],s=[]]=t.rows
  const e=h[0]==='ASIN'&&h[2]==='关联ASIN'&&h[10]==='父体'&&h[18]==='月销量'&&h[21]==='子体销量'
  const sif=s[1]==='ASIN'&&s[7]==='子体月订单量'
  if(!pool.size||!e&&!sif||e&&t.origin!=='E'||sif&&t.origin!=='S')continue
  const hits=t.rows.slice(e?1:2).filter(x=>pool.has(x[e?0:1])&&(!e||!self.has(x[10])))
  if(!hits.length||used.has(t.name))continue
  used.add(t.name)
  const groups=new Map(),parents=new Map()
  for(const x of hits){
   const asin=x[e?0:1],v=e?count(x[21]):/^[0-9,]+\+$/.test(x[7])?count(x[7].slice(0,-1)):null
   if(!groups.has(asin))groups.set(asin,new Set())
   if(v!=null)groups.get(asin).add(v)
   if(e&&valid(x[10])&&count(x[18])!=null){
    if(!parents.has(x[10]))parents.set(x[10],new Set())
    parents.get(x[10]).add(count(x[18]))
   }
  }
  const units=[...groups.values()].filter(x=>x.size===1).map(x=>[...x][0])
  const how=e?'子体月销量估算':'子体月订单量档位下限'
  const name=e?'卖家精灵 · '+t.name:'SIF · '+String(h[0]||t.name)
  snapshots.push([name,pool.size,groups.size,units.length,units.length?sum(units):null,how,pool.size-units.length,t.id])
  if(units.length)stamp(name,e?'E-RAW':'S-RAW',units.length,sum(units),t.id,how)
  const parent=[...parents.values()].filter(x=>x.size===1).map(x=>[...x][0])
  if(parent.length)snapshots.push(['父体对照 · 含未登记的同父变体',null,null,parent.length,sum(parent),'父体月估计，按父 ASIN 去重',null,t.id])
  for(const asin of pool){
   const v=groups.get(asin),x=hits.find(z=>z[e?0:1]===asin)
   detail.push([asin,name,v?.size===1?[...v][0]:null,v?.size===1?how:v?.size?'数值冲突，未汇总':x?'无同口径数值':'本表未出现',e?x?.[10]:null,e?x?.[44]:null,e?x?.[49]:null,e?x?.[47]:null,t.id])
  }
 }
 return [panel('baseline','D11 · 竞品样本体量','以手动登记的 '+pool.size+' 个外部竞品为范围。各原表独立核算，缺数留空。父体、子体与订单档位不可相加，导出窗口不冒充自然月。','来源|登记 ASIN|匹配|有值|合计|口径|未计入|证据',snapshots),panel('baselineDetail','竞品逐项核对','A+ 标志只说明原表记录的状态。尺寸与重量按原文展示。','竞品|来源|计入量|说明|父 ASIN|A+ 标志|商品尺寸|商品重量|证据',detail)]
}
export async function contentReceipts(db,owner,a){
 if(!a.connection_id)return []
 const rows=(await db.prepare(`SELECT h.id,h.acquired_at at,h.period_start start,h.period_end end,h.payload_json body,q.request_id
 FROM chatgpt_mcp_requests q JOIN json_each(q.result_json,'$.evidence') e
 JOIN mcp_permanent_history h ON h.id=json_extract(e.value,'$.id') AND h.owner_id=q.owner_id
 WHERE q.owner_id=? AND q.admission_id=? AND q.generation=? AND json_extract(q.args_json,'$.sku')=? AND q.operation='profile'
 AND q.state IN ('partial','complete') AND h.source='lingxing' AND h.dataset='lx_content'
 AND json_extract(h.scope_json,'$.connection_id')=? AND json_extract(h.scope_json,'$.sku')=? AND json_extract(h.scope_json,'$.asin')=?
 AND json_extract(h.scope_json,'$.store_id')=? AND json_extract(h.scope_json,'$.customer_id')=?
 AND json_extract(h.scope_json,'$.generation')=? AND json_extract(h.scope_json,'$.admission_id')=?
 AND h.id>q.baseline_id AND h.acquired_at BETWEEN q.started_at AND q.completed_at ORDER BY h.id DESC LIMIT 120`).bind(owner,a.id,a.generation,a.sku,a.connection_id,a.sku,a.asin,a.store_id,a.customer_id,a.generation,a.id).all()).results
 const records=new Map()
 for(const request of distinct(rows.map(x=>x.request_id))){
  const batch=rows.filter(r=>r.request_id===request).reverse(),parts=batch.map(x=>JSON.parse(x.body))
  if(parts.some(x=>x.fragment!=null)&&parts.some((x,i)=>x.part!==i||x.parts!==batch.length))continue
  const report=parts.length===1?parts[0]:JSON.parse(parts.map(p=>p.fragment).join(''))
  for(const t of report.checks||[])if(!records.has(t.tool))records.set(t.tool,{...t,id:batch.map(x=>x.id).join(','),at:new Date(batch[0].at*1000).toISOString(),period:batch[0].start+' 至 '+batch[0].end})
 }
 return [...records.values()]
}
export function intakeDetails(d,ctx,tabs,checks){
 const base={child_asin:ctx.asin,seller_sku:ctx.sku,store_id:ctx.store,marketplace:'US',quality_status:'部分'}
 const add=(id,obj)=>{(d[id]??=[]).push({...base,...obj})}
 const rows=[],aplus=[]
 const addRow=(key,value,why,src='')=>rows.push([key,value||'未取到',why,src])
 for(const t of checks){
  const ref={source_code:'LX',evidence_id:t.id,source_locator:t.tool,observed_at:t.at,value_basis:'领星内容读取'}
  for(const [i,x] of t.items.entries()){
   const entry={...ref,product_scope:'本品',source_locator:t.tool+' #'+(i+1)}
   if(t.tool==='erp_listing'){
    if(x.title)add('D16',{...entry,content_slot:'领星完整标题',title_text:x.title})
    if(x.brand)add('D02',{...ref,attribute_name:'Listing 品牌',attribute_value:x.brand,fact_reference:t.id})
    if(x.description)add('D16',{...entry,content_slot:'长描述',description_text:x.description})
    if(x.search)add('D16',{...entry,content_slot:'后台搜索词',attribute_name:'Search Terms',attribute_raw:x.search})
    for(const [j,txt] of (x.bullets||[]).entries())add('D16',{...entry,content_slot:'五点',slot_order:j+1,bullet_text:txt})
   }
   if(t.tool==='sales_aplus_content_list'){
    aplus.push([x.name,x.badge,x.status,x.updated,x.matched?'原行关联确认':'按 ASIN 筛选',x.contentLength??null,t.id])
    if(x.matched&&x.content)add('D16',{...entry,content_slot:'A+ 内容',description_text:x.content,production_status:x.status})
   }
   if(t.tool==='customer_review_detail_list'&&x.body)add('D17',{...ref,record_type:'领星评论样本',review_body:x.body,review_date:x.day,review_stars:x.star,sampling_scope:t.period})
  }
 }
 for(const t of tabs){
  const h=t.rows[0]||[]
  if(h[0]==='ASIN'&&h[1]==='标题'&&h[2]==='亮点')for(const [i,x] of t.rows.entries()){
   if(x[0]!==ctx.asin||!x[2])continue
   add('D16',{source_code:t.origin+'-RAW',source_locator:t.name+'!'+(i+1),evidence_id:String(t.id),product_scope:'本品',content_slot:'导出亮点',attribute_name:'亮点',attribute_raw:x[2],value_basis:'导出字段，非五点'})
  }
 }
 suppliedContent(d,ctx,tabs)
 const own=(d.D16||[]).filter(x=>(x.child_asin===ctx.asin||!x.child_asin&&x.seller_sku===ctx.sku)&&x.product_scope!=='关联样本')
 const title=own.find(x=>x.content_slot==='领星完整标题')||own.find(x=>x.title_text)
 const highlight=own.find(x=>x.attribute_name==='亮点'),spec=own.find(x=>x.variation_label||x.attribute_name==='Size')
 const bullets=own.filter(x=>x.bullet_text),desc=own.find(x=>x.description_text&&!/A\+/.test(x.content_slot)),search=own.find(x=>x.content_slot==='后台搜索词')
 const rated=(d.D17||[]).filter(x=>x.child_asin===ctx.asin&&x.rating_count!=null).sort((a,b)=>String(b.business_date).localeCompare(String(a.business_date)))[0]
 const reviews=(d.D17||[]).filter(x=>x.child_asin===ctx.asin&&x.review_body)
 const review=checks.find(t=>t.tool==='customer_review_detail_list'),draft=checks.find(t=>t.tool==='amazon_publish_draft_list')
 const src=x=>x?.evidence_id?x.source_code+' #'+x.evidence_id:''
 addRow('产品标题',title?.title_text,title?.source_code==='LX'?'按店铺、ASIN 和 SKU 核对 item_name':'原表标题列，可能经过拆分',src(title))
 addRow('亮点',highlight?.attribute_raw,highlight&&title?.title_text?.includes(highlight.attribute_raw)?'与标题后段重合，不重复计入五点':'仅采用原表亮点列',src(highlight))
 addRow('五点描述',bullets.map(x=>x.bullet_text).join(' / '),'逐条采用原文，不由标题生成',src(bullets[0]))
 addRow('长描述',desc?.description_text,'与 A+ 分开记录，自填为草稿',src(desc))
 addRow('后台关键词栏',search?.source_code==='I-RAW'?'自填 · '+search.attribute_raw:search?.attribute_raw,'不以反查词、广告词或 AC 推荐词替代',src(search))
 addRow('变体规格',spec?.variation_label||spec?.attribute_raw,'展示规格，需与实物核对',src(spec))
 const parts=(d.D02||[]).find(x=>x.child_asin===ctx.asin&&x.product_contents)
 addRow('配件及数量',parts?.product_contents,'以产品基础资料为准，标题提及不证明装箱数量',src(parts))
 const draftPlus=own.find(x=>x.content_slot==='A+ 自填')
 if(draftPlus)addRow('A+ 自填文案',draftPlus.description_text,'自填草稿，未核对线上展示',src(draftPlus))
 addRow('A+ 与品牌故事',aplus.length?aplus.length+' 条筛选记录，'+aplus.filter(x=>x[5]>0).length+' 条含内容':null,'批准状态不能证明在本品实际展示。模块正文、图片需独立核对。',aplus[0]?.[6])
 addRow('评分与评分数',rated?rated.rating+' 星 · '+rated.rating_count+' 个评分':null,'评分数不能当作文字评论数',src(rated))
 addRow('评论正文',reviews.length?reviews.length+' 条样本':review?.returned===0?'查询返回 0 条':null,review?review.period+'，仅限领星收录范围':'需脱敏评论明细',review?.id)
 addRow('刊登草稿',draft?.failed?'读取失败':draft?draft.items.length+' 条匹配':null,'未上架产品可用自有文案和产品事实，不推测线上表现',draft?.id)
 return [panel('listingCheck','产品内容 · 逐项取值','本品与竞品分开。领星内容快照独立于销量窗口，未取得的字段不由模型补写。','内容|已取得的值|判断依据|证据',rows),
 panel('aplusCheck','A+ 记录与关联范围','领星按店铺和 ASIN 筛选返回，名称可能重复。仅有名称和审批状态时不评价模块。','名称|类型|状态|更新时间|范围|内容字符数|证据',aplus),
 panel('contentSources','领星内容读取记录','仅显示同一准入版本、SKU 和连接下各工具最近一次回执。','工具|读取时间 UTC|返回行|筛选后|说明|证据',checks.map(t=>[t.tool,t.at,t.returned,t.items.length,t.failed?'读取失败':t.returned==null?'未返回列表':t.returned?'已读取':'空列表',t.id]))]
}
export function stageCoverage(coverage){
 const data=coverage.data.filter(d=>!offTables[d.id]).map(d=>{
  const fields=d.fields.filter(x=>!optional[d.id]?.includes(x.key))
  const business=fields.filter(x=>x.business),fieldHits=business.filter(x=>x.count).length
  const fieldTotal=business.length
  return {...d,fields,fieldTotal,fieldHits,rate:Math.round(fieldHits*1000/fieldTotal)/10}
 })
 const analysis=coverage.analysis.map(f=>{
  const fields=f.fields.filter(x=>!offQuestions[x.key]).map(x=>({...x,inputs:x.inputs.filter(k=>!offTables[k]),empty:x.empty.filter(k=>!offTables[k])}))
  const total=fields.length,covered=fields.filter(x=>x.count).length
  return {...f,fields,total,covered,gaps:fields.filter(x=>!x.count).map(x=>x.label),source:'接入阶段 · '+distinct(fields.flatMap(x=>x.inputs)).join('、')}
 })
 return {data,analysis}
}
export function intakePanels(d,ctx,tabs,checks,results){
 const [baseline,detail]=benchmark(d,ctx,tabs,results)
 const content=intakeDetails(d,ctx,tabs,checks)
 const stock=panel('stockRules','D29 · 补货测算依据','沿用库存健康页试算参数，不代表已确认采购条款。未设置起订量和箱规时，不推算实际下单批量。','参数|默认值|使用方式',[
 ['补货周期',stockDefaults.lead+' 天','实际采购提前期可另设'],['安全天数',stockDefaults.safe+' 天','与补货周期相加得到目标覆盖期'],['日销量','近 30 天均值','缺少近 30 天数据时采用近 7 天均值，无销量资料时留空'],['情景',stockDefaults.scales.map(x=>Math.round(x*100)+'%').join(' / '),'需求量向上取整，扣除当前可售，负缺口归零']])
 const scope=panel('scopeIntake','接入阶段 · 分析范围','已上架商品用本品实绩，未上架产品以自有资料和竞品为依据。原始记录保留，不把未发生的业务记为零。','表号|接入阶段|采用规则',[
 ['D05','后续运营复盘','无需提供动作与对照记录'],['D11','登记竞品','仅累计有同口径销量的外部 ASIN，未匹配的单列'],['D18','按可用退货行','无需提供退货原因或备注'],['D23','停用','不分析推广品与成交品关系'],['D24','产品基础表','采购与头程按单位、币种及生效日核对。领星区间费用仅作交叉核验。'],['D26 / D28','暂缓','现金支出、采购与入库批次不计缺口'],['D29','库存健康规则','补货周期 '+stockDefaults.lead+' 天，安全 '+stockDefaults.safe+' 天为试算默认值。起订量和整箱数不作接入前提。']])
 return {F01:[scope],F03:[baseline,detail],F06:content,F13:[stock]}
}

// One self-authored workbook can contain product facts and listings alongside costs.
// Only consume data explicitly assigned to this product. Store drafts apart from live copy.
export function suppliedContent(d,ctx,tabs){
 for(const t of tabs){
  if(t.origin!=='I'||!t.rows.length)continue
  const h=t.rows[0].map(x=>String(x??'').normalize('NFKC').trim().toLowerCase())
  const col=(...names)=>h.findIndex(x=>names.includes(x))
  const a=col('asin','子asin','子 asin','child_asin'),s=col('sku','msku','seller_sku','卖家sku')
  if(a<0&&s<0)continue
  for(const [i,x] of t.rows.entries()){
   if(!i||a>=0&&String(x[a]||'').trim().toUpperCase()!==ctx.asin||s>=0&&String(x[s]||'').trim()!==ctx.sku)continue
   const get=(...names)=>String(x[col(...names)]??'').trim().slice(0,12000)
   const row={child_asin:ctx.asin,seller_sku:ctx.sku,store_id:ctx.store,marketplace:'US',quality_status:'部分',source_code:'I-RAW',evidence_id:String(t.id),source_locator:t.name+'!'+(i+1),value_basis:'自填产品基础资料'}
   const add=(slot,obj)=>{(d.D16??=[]).push({...row,product_scope:'本品',content_slot:slot,...obj})}
   const parts=get('配件清单','配件及数量','产品包含物','包装清单','套装内容','product_contents')
   if(parts&&!(d.D02||[]).some(r=>r.product_contents===parts&&r.child_asin===ctx.asin))(d.D02??=[]).push({...row,product_contents:parts})
   const text=get('标题','产品标题','商品标题','item_name'),desc=get('长描述','长描','产品描述','商品描述','product_description'),search=get('关键词栏','后台关键词','后台搜索词','search terms','generic_keyword')
   if(text&&!(d.D16||[]).some(r=>r.child_asin===ctx.asin&&r.title_text===text))add('自填标题',{title_text:text})
   if(desc&&!(d.D16||[]).some(r=>r.child_asin===ctx.asin&&r.description_text===desc))add('自填长描述',{description_text:desc})
   if(search)add('后台搜索词',{attribute_name:'Search Terms',attribute_raw:search})
   for(let j=1;j<=5;j++){
    const bullet=get('五点'+j,'卖点'+j,'五点描述'+j,'bullet point '+j,'bullet_point'+j)
    if(bullet)add('自填五点',{slot_order:j,bullet_text:bullet})
   }
   const ap=get('a+文案','a+正文','a+内容')
   if(ap)add('A+ 自填',{description_text:ap})
  }
 }
}
