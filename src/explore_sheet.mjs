import {dFields} from './sheet_config.mjs'

// An exploratory profile is not a normalized report. Never retain rows, arbitrary
// labels, identifiers, comments or text values, even when a report has no header.
const text=v=>typeof v==='string'||typeof v==='number'?String(v).trim():''
const key=v=>text(v).slice(0,90).normalize('NFKC').toLowerCase().replace(/[\s_.:/()【】\[\]‐‑–—-]/g,'')
const known=new Map()
for(const [id,label] of Object.values(dFields).flat()){
 if(/编号|账号|账户|标识|凭证|键|批次号|卖家主体号|流水行号|关联退货号|入库货件号/.test(label))continue
 known.set(key(id),label)
 known.set(key(label),label)
}
for(const label of ('父体ASIN|父ASIN|竞品ASIN|头部ASIN|点击前三ASIN|主ASIN|子类目|Sub-Category|购买率|加购率|购买转化率|广告转化率|购买占比|自然位排名|广告位排名|搜索频率排名|参考价|PPC建议竞价|曝光变体ASIN|品牌|类目|小类|价格|售价|星级评分|评分|评分数|评论数|评论数量|商品标题|商品描述|五点描述|卖点|上架时间|日期|月份|关键词|关键词名称|流量词|反查关键词|搜索词|查询词|关键词翻译|搜索量趋势|趋势|流量来源|流量渠道|流量占比|流量得分|流量词类型|流量分|自然位|广告位|自然排名|自然搜索排名|广告排名|SP广告排名|排名时间|排名日期|ABA排名|BSR排名|类目排名|大类BSR|购买量|月购买量|销量|销量趋势|月销量|预估销量|月搜索量|周搜索量|建议竞价|PPC竞价|竞品数|商品数|供需比|点击集中度|转化集中度|转化率|点击率|展示量|展示次数|点击次数|访问量|访客数|广告花费|花费|销售额|利润|毛利率|采购价|库存|可售库存|广告活动名称|广告组名称|广告活动|广告组|ASIN|SKU|CPC|CPA|ACOS|ROAS|CTR|CVR|PPC|BSR|Search Term|Keyword|Keywords|Organic Rank|SP Rank|Search Volume|Search Query|Monthly Sales|Price|Brand|Title|Rating|Reviews|Impressions|Clicks|Spend|Sessions|Units Ordered|Page Views|Campaign Name|Ad Group Name|Parent ASIN|Competitor ASIN|Date|Month').split('|'))known.set(key(label),label)
const identities=new Map()
for(const [type,labels] of [['ASIN','ASIN|ASIN1|子ASIN|子体ASIN|ASIN子|子商品ASIN|ASIN子商品|Child ASIN|推广的ASIN|Advertised ASIN|商品ASIN'],['SKU','SKU|Seller SKU|MSKU|卖家SKU|商家SKU|推广的SKU|Advertised SKU']]){
 for(const label of labels.split('|'))identities.set(key(label),type)
}
function describe(value,index){
 const token=key(value),id=identities.get(token)
 let name=id||known.get(token)
 // Admit only bounded combinations of business terms for emerging export variants.
 if(!name&&/^(?:近(?:7|14|30|60|90|180|365)天|日|周|月|年|平均|预估|总|环比|市场|自然|广告|sp|sb|sd|aba|bsr|自然搜索|商品|关键词|搜索|点击|购买|转化|流量|销量|价格|排名|位置|份额|占比|指数|趋势|增长率|转化率|点击率|曝光量|展示量|搜索量|点击量|购买量|销售额|贡献率|得分|转化量|评分|评论数|竞价|出价|cpc|cpa|ppc|acos|ctr|cvr){1,5}(?:%|\$|usd)?$/i.test(token))name=token.toUpperCase()
 return {index,id,name:name||'第'+(index+1)+'列（未核）',known:!!name}
}
const numeric=/^(?:[$¥€£#]|USD\s*)?[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/i
const metrics=/量|价|额|率|位次|占比|份额|次数|排名|分值|得分|竞价|CPC|CPA|ACOS|ROAS|CTR|CVR|BSR|Rank|Volume|Sales|Price|Impressions|Clicks|Spend|Sessions|Views|库存|花费|利润|评分|评论数|访客数|转化数|指数|件数|成本/i
// Only retain terms built from an explicit product vocabulary. Unknown words,
// names and arbitrary cell content are omitted from the archived profile.
const queryWords=new Set(('a an and the for in with to of on set sets pack piece pieces pcs large small long short soft hard steel plastic metal wood wooden silicone cotton blue white green black pink red gold yellow purple grey gray color colors new best top mini size sizes mm crochet crocheting hook hooks kit kits yarn needle needles knitting knit stitch stitches marker markers ergonomic handle handles beginner beginners adult adults kids women men baby light lighted led accessories supplies tools bag bags case organizer travel handmade craft crafts blanket sweater gift gifts christmas diy loom pattern patterns book books amigurumi lace thread wire basket storage box cover mat holder sewing scissors aluminum aluminium grip grips interchangeable tunisian double ended bamboo complete starter learn easy tutorial various multiple different wide extra thick chunky fine arthritis hands hand right left').split(' '))
const queryCN=/^(?:钩针|钩织|编织|毛线|针织|棒针|配件|工具|套装|套盒|收纳|套|包|针|材料|新手|入门|初学者|儿童|成人|蓝色|粉色|彩色|手工|毛衣|金属|缝纫|教程|人体工学|硅胶|铝合金|手柄|软柄|礼物|玩偶|玩具|花样|组合){1,8}$/
const isQuery=/^(?:关键词|关键词名称|流量词|反查关键词|搜索词|查询词|查询词原文|真实搜索词|原始词|search term|search query|keywords?)$/i
function safeExample(c,v,isNumber){
 if(v.length>55)return
 if(/asin/i.test(c.name)&&/^B[A-Z0-9]{9}$/i.test(v))return v.toUpperCase()
 if(isQuery.test(c.name)){
  if(queryCN.test(v))return v
  const words=v.toLowerCase().split(/ +/)
  if(words.length<=8&&words.every(word=>queryWords.has(word)))return words.join(' ')
 }
 if(isNumber&&metrics.test(c.name)&&v.replace(/\D/g,'').length<=6)return v
}
const topics=[
 [/关键词|查询词|搜索词|流量词|搜索量|keyword|search (query|term|volume)/i,'关键词需求与竞争'],
 [/位次|自然|广告排名|流量|份额|rank|SP排名/i,'流量来源与排名'],
 [/竞品|价格|售价|标价|品牌|类目|BSR|月销量|competitor|price|brand/i,'竞品与市场对比'],
 [/库存|库龄|在库|在途|可售量/,'库存与补货'],
 [/广告|竞价|花费|CPC|CPA|ACOS|ROAS|PPC|campaign|spend|ad group/i,'广告投放'],
 [/会话|转化率|访客|访问量|浏览量|销量|销售额|sessions|views|ordered|sales/i,'销售与转化'],
 [/星级|评分|评论|卖点|标题|属性|review|rating|title/i,'商品内容与口碑'],
 [/费用|成本|利润|毛利|采购价|佣金|头程/,'成本与利润']
]
export function exploreSheet({rows,asin,sku,sourceName,sheetName}){
 const input=Array.isArray(rows)?rows:[]
 const target=text(asin).toUpperCase(),targetSku=text(sku)
 let headerIndex=-1,labels=[],best=-1
 for(let i=0;i<Math.min(65,input.length);i++){
  const row=input[i]
  if(!Array.isArray(row)||!row.some(text))continue
  const cols=Array.from(row,(v,j)=>describe(v,j))
  const recognized=new Set(cols.filter(c=>c.known).map(c=>c.name)).size
  const score=recognized*10+Math.min(8,row.filter(text).length)
  if(score>best){best=score;headerIndex=i;labels=cols}
 }
 const identity=labels.filter(c=>c.id)
 const selected=labels.filter(c=>c.known).concat(labels.filter(c=>!c.known)).slice(0,36).sort((a,b)=>a.index-b.index)
 const columns=selected.map(c=>({name:c.name,filled:0,numeric:0,examples:[]}))
 const sampleRows=[]
 // Keep sibling values together, prioritizing product and keyword dimensions.
 const ordered=selected.map((c,i)=>i).sort((a,b)=>Number(/asin/i.test(selected[b].name)||isQuery.test(selected[b].name))-Number(/asin/i.test(selected[a].name)||isQuery.test(selected[a].name)))
 let rowCount=0,currentRows=0,otherRows=0,unknownRows=0
 for(let i=headerIndex+1;i<input.length;i++){
  const row=input[i]
  if(!Array.isArray(row)||!row.some(text))continue
  rowCount++
  let match=false,other=false,uncertain=false
  for(const field of identity){
   const v=text(row[field.index])
   if(!v)continue
   if(field.id==='ASIN'){
    if(!target||!/^[A-Z\d]{10}$/i.test(v))uncertain=true
    else if(v.toUpperCase()===target)match=true
    else other=true
   }else if(targetSku){
    if(v===targetSku)match=true
    else if(/^(?:n\/?a|null|未知|--?|—)$/i.test(v))uncertain=true
    else other=true
   }
  }
  if(uncertain||match&&other)unknownRows++
  else if(other)otherRows++
  else if(match)currentRows++
  else unknownRows++
  const sample=sampleRows.length<5?{}:null
  let retained=0
  for(const k of ordered){
   const c=columns[k],v=text(row[selected[k].index])
   if(!v)continue
   c.filled++
   const isNumber=v.length<=26&&numeric.test(v)
   if(isNumber)c.numeric++
   if(!sample&&c.examples.length>=2)continue
   const example=safeExample(c,v,isNumber)
   if(!example)continue
   if(c.examples.length<2&&!c.examples.includes(example))c.examples.push(example)
   if(sample&&retained<10){
    const label=Object.hasOwn(sample,c.name)?c.name+'（列'+(selected[k].index+1)+'）':c.name
    sample[label]=example
    retained++
   }
  }
  if(retained)sampleRows.push(sample)
 }
 const scope=[currentRows,otherRows,unknownRows].filter(Boolean).length>1?'mixed':currentRows?'current':otherRows?'other':'unknown'
 const context=[sourceName,sheetName].map(v=>text(v).slice(0,180)).join(' ')
 const evidence=columns.filter(c=>c.filled).map(c=>c.name).join(' ')
 const hints=topics.filter(([pattern])=>pattern.test(evidence)).map(([,name])=>'字段可探索'+name)
 if(!hints.length){
  const topic=topics.find(([pattern])=>pattern.test(context))
  if(topic)hints.push('文件名或页签提示'+topic[1]+'，待核字段')
 }
 if(target&&context.toUpperCase().includes(target))hints.push('文件名或页签出现当前 ASIN，不能据此认定行归属')
 if(otherRows)hints.push('其他商品行可核对是否属于竞品样本')
 if(!hints.length)hints.push('可核对表头结构与字段类型')
 const summary='读取 '+rowCount+' 行、'+labels.length+' 列。商品标识匹配 '+currentRows+' 行，其他 '+otherRows+' 行，待核 '+unknownRows+' 行。仅供探索，不计入经营指标。'
 return {headerIndex,rowCount,columnCount:labels.length,headers:columns.map(c=>c.name),columns,sampleRows,scope,currentRows,otherRows,unknownRows,hints,summary}
}
