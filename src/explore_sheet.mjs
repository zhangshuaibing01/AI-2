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
const categories=('自然流量|广告流量|推荐流量|关联流量|推荐专栏|推荐广告|常规广告|商品推广|品牌推广|展示型推广|SP|SB|SD|SBV|SP(常规)|SP(推荐)|SB(常规)|SB(视频)|自然位|广告位|搜索页|详情页|搜索结果顶部|搜索结果其余位置|商品页面|自然搜索|广告搜索|搜索流量|搜索广告|搜索推荐|推荐位置|关联推荐|一起购买|经常一起购买|相似商品|Frequently Bought Together|Customers Also Bought|Customers who viewed this item also viewed|Sponsored products related to this item|Products related to this item|Compare with similar items|Related products|Also viewed|Also bought|Top of search|Rest of search|Product pages').split('|')
const channels=new Map(categories.map(label=>[key(label),label]))
const dimensions=('指标|指标名|指标名称|数据类型|数据项|系列|类型|渠道|渠道名称|流量类型|流量来源|流量渠道|上级渠道|推荐类型|推荐专栏名称|推荐专栏类型|推荐专栏|专栏|专栏名称|推荐位|推荐位置|广告位|广告位类型|广告位置|广告类型|广告形式|流量词类型|时间|时间段|趋势指标|Metric|Channel|Placement|Traffic Source|Traffic Channel').split('|')
const dimensionNames=new Set(dimensions.map(key))
for(const label of [...categories,...dimensions,...('时间趋势|统计日期|统计时间|观察日期|采集日期|日期时间|流量结构|流量趋势|总分|流量总分|曝光次数|广告词|投放词|广告关键词|广告搜索词|关键词数|推荐ASIN|关联ASIN|来源ASIN|推荐商品ASIN|关联商品ASIN|广告ASIN|广告商品ASIN|广告位次|自然位次|上榜天数|曝光天数|流量占比变化|广告流量占比变化|广告流量贡献|预估流量|流量值|流量得分|流量贡献|流量贡献值|流量权重|曝光占比|点击占比|排名变化|流量变化|总流量|流量|Traffic Score|Traffic Share|Total Traffic|Organic Traffic|Ad Traffic|Sponsored Rank|Ad Rank|Ad Position|Ad Keyword|Time|Timestamp|Day|Week').split('|')])known.set(key(label),label)
for(const [token,name] of Object.entries({totalScore:'总流量分',nfScore:'自然流量分',adScore:'广告流量分',spScore:'SP流量分',recSpScore:'SP推荐流量分',sbScore:'SB流量分',sbvScore:'SB视频流量分'}))known.set(key(token),name)
const identities=new Map()
for(const [type,labels] of [['ASIN','ASIN|ASIN1|子ASIN|子体ASIN|ASIN子|子商品ASIN|ASIN子商品|Child ASIN|推广的ASIN|Advertised ASIN|商品ASIN'],['SKU','SKU|Seller SKU|MSKU|卖家SKU|商家SKU|推广的SKU|Advertised SKU']]){
 for(const label of labels.split('|'))identities.set(key(label),type)
}
// Treat a date as a time axis only after validating the complete calendar value.
function stamp(value){
 const v=text(value).replace(/^(20\d{2}年\d{1,2})月$/,'$1')
 if(v.length>28||!/^\d/.test(v))return
 const m=v.match(/^(20\d\d)[-\/年.](\d{1,2})(?:[-\/月.](\d{1,2})日?)?(?:[ T](\d{1,2}):(\d\d)(?::(\d\d))?)?$/)
 if(!m||m[4]&&!m[3]||+m[4]>23||+m[5]>59||+m[6]>59)return
 const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+(m[3]||'1').padStart(2,'0')
 if(!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)return
 if(!m[3])return d.slice(0,7)
 return m[4]?d+' '+m[4].padStart(2,'0')+':'+m[5]+(m[6]?':'+m[6]:''):d
}
// Full matches only. Platform labels can combine channel, time, metric and unit.
const terms=/^(?:近(?:7|14|30|60|90|180|365)天|日|周|月|年|平均|预估|总|环比|市场|自然|广告|sbv|sp|sb|sd|aba|bsr|推荐专栏|推荐|关联|搜索|详情页|视频|专栏|常规|商品|关键词|点击率|点击量|点击|购买量|购买|转化率|转化量|转化|流量|销量|价格|排名|位置|位次|位|名次|份额|占比|指数|趋势|增长率|曝光量|曝光|展示量|搜索量|销售额|贡献率|贡献|得分|评分数|评分|评论数|竞价|出价|数量|次数|天数|变化|分|值|词数|词|量|cpc|cpa|ppc|acos|ctr|cvr|roas)/i
function businessLabel(token){
 if(token.length>26)return
 let rem=token
 for(let i=0;i<7;i++){
  const term=rem.match(terms)
  if(!term)return
  rem=rem.slice(term[0].length)
  if(/^(?:%|\$|usd)?$/.test(rem))return token.toUpperCase()
 }
}
function describe(value,index){
 const token=key(value),id=identities.get(token)
 const date=stamp(value),name=id||known.get(token)||date||businessLabel(token)
 return {index,id,date,name:name||'第'+(index+1)+'列（字段未识别）',known:!!name}
}
const numeric=/^(?:[$¥€£#]|USD\s*)?[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/i
const metrics=/流量|总分|流量分|流量值|曝光|天数|词数|名次|购买率|traffic|position|量|价|额|率|位次|占比|份额|次数|排名|分值|得分|竞价|CPC|CPA|ACOS|ROAS|CTR|CVR|BSR|Rank|Volume|Sales|Price|Impressions|Clicks|Spend|Sessions|Views|库存|花费|利润|评分|评论数|访客数|转化数|指数|件数|成本/i
// Only retain terms built from an explicit product vocabulary. Unknown words,
// names and arbitrary cell content are omitted from the archived profile.
const queryWords=new Set(('a an and the for in with to of on set sets pack piece pieces pcs large small long short soft hard steel plastic metal wood wooden silicone cotton blue white green black pink red gold yellow purple grey gray color colors new best top mini size sizes mm crochet crocheting hook hooks kit kits yarn needle needles knitting knit stitch stitches marker markers ergonomic handle handles beginner beginners adult adults kids women men baby light lighted led accessories supplies tools bag bags case organizer travel handmade craft crafts blanket sweater gift gifts christmas diy loom pattern patterns book books amigurumi lace thread wire basket storage box cover mat holder sewing scissors aluminum aluminium grip grips interchangeable tunisian double ended bamboo complete starter learn easy tutorial various multiple different wide extra thick chunky fine arthritis hands hand right left').split(' '))
const queryCN=/^(?:钩针|钩织|编织|毛线|针织|棒针|配件|工具|套装|套盒|收纳|套|包|针|材料|新手|入门|初学者|儿童|成人|蓝色|粉色|彩色|手工|毛衣|金属|缝纫|教程|人体工学|硅胶|铝合金|手柄|软柄|礼物|玩偶|玩具|花样|组合){1,8}$/
const isQuery=/^(?:广告词|广告关键词|广告搜索词|投放词|Ad Keyword|关键词|关键词名称|流量词|反查关键词|搜索词|查询词|查询词原文|真实搜索词|原始词|search term|search query|keywords?)$/i
function safeExample(c,v,isNumber){
 if(v.length>55)return
 if(timeKey.test(c.name))return stamp(v)
 if(c.dimension)return channels.get(key(v))||businessLabel(key(v))
 if(/asin/i.test(c.name)&&/^B[A-Z0-9]{9}$/i.test(v))return v.toUpperCase()
 if(isQuery.test(c.name)){
  if(queryCN.test(v))return v
  const words=v.toLowerCase().split(/ +/)
  if(words.length<=8&&words.every(word=>queryWords.has(word)))return words.join(' ')
 }
 if(isNumber&&(c.date||metrics.test(c.name))&&v.replace(/\D/g,'').length<=6)return v
}
const topics=[
 [/关键词|查询词|搜索词|流量词|搜索量|keyword|search (query|term|volume)/i,'关键词需求与竞争'],
 [/位次|自然|广告排名|流量|份额|rank|traffic|SP排名/i,'流量来源与排名'],
 [/推荐|专栏|关联流量|frequently bought|also viewed/i,'推荐专栏与关联流量'],
 [/竞品|价格|售价|标价|品牌|类目|BSR|月销量|competitor|price|brand/i,'竞品与市场对比'],
 [/库存|库龄|在库|在途|可售量/,'库存与补货'],
 [/广告|竞价|花费|CPC|CPA|ACOS|ROAS|PPC|campaign|spend|ad group|asinadkwview|ad (position|keyword|traffic)/i,'广告投放'],
 [/会话|转化率|访客|访问量|浏览量|销量|销售额|sessions|views|ordered|sales/i,'销售与转化'],
 [/星级|评分|评论|卖点|标题|属性|review|rating|title/i,'商品内容与口碑'],
 [/费用|成本|利润|毛利|采购价|佣金|头程/,'成本与利润']
]
const timeKey=/^(?:日期|日期时间|业务日|时间|月份|排名日期|排名时间|统计日期|统计时间|观察日期|采集日期|Date|Time|Timestamp|Day|Month)$/i
const skipMetric=/编号|标识|时间|日期|计量|口径|原文|类型|范围|渠道|来源|状态|归属|定义|单位|分母|名称|趋势|关键词|流量词$|交易|订单号|ASIN|SKU/i
const rollup=/^(?:汇总|合计|小计|总计|平均值?|全部|总和|total|sub[ -]?total|grand total|average)$/i
function scale(label,value){
 // Keep a literal percentage separate from an unmarked raw fraction. A
 // placement is not an ordinal unless its header actually describes a rank.
 if(value.endsWith('%'))return /^[$€£¥#]|^USD/i.test(value)?'':'%'
 const currency=value.match(/^(?:[$€£¥]|USD)/i)?.[0]
 if(currency)return currency.toUpperCase()
 if(label.endsWith('%'))return '%'
 if(label.endsWith('$'))return '$'
 if(/USD$/i.test(label))return 'USD'
 if(/名次|排名|位次|Rank|BSR|^周ABA排名$/i.test(label)&&!/变化|增减|涨跌/.test(label))return '名'
 if(value.startsWith('#'))return '#'
 if(/总分$|流量分$|得分$|分值$|score$/i.test(label))return '分'
 if(/天数$/.test(label))return '天'
 return '原值'
}
function rangeStore(){
 const groups={current:new Map(),other:new Map(),unknown:new Map()}
 function add(scope,name,v,day){
  if(v.length>26||!numeric.test(v)||!/^\D*\d{1,8}(?:\.\d{1,8})?$/.test(v.replace(/[,％%]/g,''))||/^(?:\D*)0\d/.test(v))return
  const n=Number(v.replace(/^(?:[$¥€£#]|USD\s*)/i,'').replace(/[,%]/g,''))
  const unit=scale(name,v)
  if(!unit||!Number.isFinite(n)||unit==='名'&&(!Number.isInteger(n)||n<1))return
  const k=name+'|'+unit+'|'+(day?.length||0),bucket=groups[scope]
  let entry=bucket.get(k)
  if(!entry){
   if(bucket.size>=48)return
   entry={name,scope,count:0,min:n,max:n,unit,first:day,last:day}
   bucket.set(k,entry)
  }
  entry.count++
  entry.min=Math.min(entry.min,n)
  entry.max=Math.max(entry.max,n)
  if(day&&day<entry.first)entry.first=day
  if(day&&day>entry.last)entry.last=day
 }
 function result(){
  // Round robin avoids hiding the current product when many other products
  // appeared early in the file. No additive totals are computed.
  const out=[]
  const lists=Object.values(groups).map(g=>Array.from(g.values()))
  for(let i=0;i<48;i++)for(const list of lists)if(list[i]){
   const {first,last,...r}=list[i]
   if(first)r.name+='（'+first+(first===last?'':' 至 '+last)+'）'
   out.push(r)
   if(out.length>=48)return out
  }
  return out
 }
 return {add,result}
}
export function exploreSheet({rows,asin,sku,sourceName,sheetName}){
 const input=Array.isArray(rows)?rows:[]
 const target=text(asin).toUpperCase(),targetSku=text(sku)
 let headerIndex=-1,labels=[],best=-1
 for(let i=0;i<Math.min(65,input.length);i++){
  const row=input[i]
  if(!Array.isArray(row)||!row.some(text))continue
  const cols=Array.from(row,(v,j)=>describe(v,j))
  const recognized=new Set(cols.filter(c=>c.known&&!c.date).map(c=>c.name)).size
  const ticks=cols.filter(c=>c.date).length
  const score=recognized*10+(ticks>1?Math.min(20,ticks*5):0)+Math.min(8,row.filter(text).length)
  if(score>best){best=score;headerIndex=i;labels=cols}
 }
 const identity=labels.filter(c=>c.id)
 const axes=labels.filter(c=>c.date)
 const dimensions=labels.filter(c=>dimensionNames.has(key(c.name))||axes.length&&c.index===0&&!c.known)
 const dates=labels.filter(c=>timeKey.test(c.name))
 const measures=labels.filter(c=>c.known&&!c.date&&metrics.test(c.name)&&!c.id&&!skipMetric.test(c.name)&&!isQuery.test(c.name)&&!dimensions.includes(c))
 const seen=new Set()
 for(const c of measures){
  c.measure=seen.has(c.name)?c.name+'（列'+(c.index+1)+'）':c.name
  seen.add(c.name)
 }
 const ranges=rangeStore()
 const periods=new Map()
 const selected=labels.filter(c=>c.id).concat(labels.filter(c=>c.known&&!c.id&&!c.date),axes,labels.filter(c=>!c.known)).slice(0,36).sort((a,b)=>a.index-b.index)
 const columns=selected.map(c=>({name:c.name,filled:0,numeric:0,examples:[]}))
 const sampleRows=[]
 // Keep sibling values together, prioritizing product and keyword dimensions.
 const priority=c=>Number(/asin/i.test(c.name)||isQuery.test(c.name)||timeKey.test(c.name)||dimensions.includes(c))
 const ordered=selected.map((c,i)=>i).sort((a,b)=>priority(selected[b])-priority(selected[a]))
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
  const group=uncertain||match&&other?'unknown':other?'other':match?'current':'unknown'
  if(group==='current')currentRows++
  else if(group==='other')otherRows++
  else unknownRows++
  const category=[]
  let blocked=false
  for(const dim of dimensions){
   const raw=text(row[dim.index])
   if(!raw)continue
   const token=key(raw)
   const value=channels.get(token)||businessLabel(token)
   if(value)category.push(value)
   else blocked=true
  }
  const series=category.length<=2?category.join(' · '):''
  if(category.length>2)blocked=true
  const subtotal=row.some(v=>rollup.test(text(v)))
  if(!subtotal){
   for(const c of dates){
    const day=stamp(row[c.index])
    if(!day)continue
    const key=c.name+'|'+day.length
    if(!periods.has(key)&&periods.size<4)periods.set(key,{name:c.name,start:day,end:day})
    const span=periods.get(key)
    if(span&&day<span.start)span.start=day
    if(span&&day>span.end)span.end=day
   }
   for(const col of measures){
    const raw=text(row[col.index])
    if(!raw||blocked&&/^(?:流量分|占比|流量占比|得分|流量值|流量|Traffic Score|Traffic Share)$/i.test(col.name))continue
    ranges.add(group,series?series+' · '+col.measure:col.measure,raw)
   }
   // Date columns contain different observations of one named metric per
   // row. No cross-series aggregation, no inferred title from the filename.
   if(axes.length&&series&&!blocked&&category.length<=2){
    for(const axis of axes)ranges.add(group,series,text(row[axis.index]),axis.date)
   }
  }
  const sample=sampleRows.length<5?{}:null
  let retained=0
  for(const k of ordered){
   const c=columns[k],v=text(row[selected[k].index])
   if(!v)continue
   c.filled++
   const isNumber=v.length<=26&&numeric.test(v)
   if(isNumber)c.numeric++
   if(!sample&&c.examples.length>=2)continue
   const col=selected[k]
   if(col.date&&(!series||blocked)||subtotal)continue
   const example=safeExample({name:c.name,date:col.date,dimension:dimensions.includes(col)},v,isNumber)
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
 const evidence=columns.filter(c=>c.filled).map(c=>[c.name,...c.examples].join(" ")).join(' ')
 const hints=topics.filter(([pattern])=>pattern.test(evidence)).map(([,name])=>'字段可探索'+name)
 for(const [pattern,name] of topics){
  if(pattern.test(context)&&!pattern.test(evidence))hints.push('文件名或页签提示'+name)
 }
 for(const {name,start,end} of periods.values())hints.push(name+'字段覆盖 '+start+(end===start?'':' 至 '+end))
 if(axes.length)hints.push('横向日期列 '+axes.length+' 列，按指标和时间粒度分开读取')
 if(target&&context.toUpperCase().includes(target))hints.push('文件名或页签出现当前 ASIN，不能据此认定行归属')
 if(otherRows)hints.push('其他商品行可核对是否属于竞品样本')
 if(!hints.length)hints.push('可核对表头结构与字段类型')
 const summary='读取 '+rowCount+' 行、'+labels.length+' 列。归属当前商品 '+currentRows+' 行，其他商品 '+otherRows+' 行，未标明归属或标识冲突 '+unknownRows+' 行。仅供探索，不计入经营指标。'
 const info={headerIndex,rowCount,columnCount:labels.length,headers:columns.map(c=>c.name),columns,sampleRows,scope,currentRows,otherRows,unknownRows,hints,summary,breakdown:ranges.result()}
 // Leave headroom for the envelope and the extraProfile metadata in D30.
 const encoder=new TextEncoder()
 while(info.breakdown.length&&encoder.encode(JSON.stringify(info)).byteLength>23000)info.breakdown.splice(-6)
 return info
}
