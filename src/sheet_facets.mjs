// Supplementary SIF / SellerSprite observations. A record can feed several
// analyses. It is never a merchant transaction or evidence of causality.
// Keep an explicit allowlist for both headers and non-numeric cell contents.
const clean=v=>typeof v==='string'||typeof v==='number'?String(v).trim().normalize('NFKC'):''
const key=v=>clean(v).toLowerCase().replace(/[\s_.:()【】\[\]‐‑–—-]/g,'')
const dict=new Map()
const groups={
 id:{
  asin:'ASIN|ASIN1|子体ASIN|子ASIN|ASIN(子)|商品ASIN|ASIN(子商品)|子商品ASIN|Child ASIN',
  parentAsin:'父ASIN|父体ASIN|Parent ASIN|ASIN(父)|父商品ASIN',
  sourceAsin:'来源ASIN|来源商品ASIN|查询ASIN|主ASIN|Source ASIN',
  relatedAsin:'关联ASIN|关联商品ASIN|推荐ASIN|推荐商品ASIN|Related ASIN',
  resultAsin:'曝光变体ASIN|曝光变体|结果ASIN|Result ASIN',
  competitorAsin:'竞品ASIN|竞争商品ASIN|Competitor ASIN'
 },
 date:{
  period:'日期|时间|年月|月份|月度|日期时间|统计月份|统计日|统计日期|时间段|观察日期|采集日期|采集时间|时间区间|统计周期|周次|周区间|统计时间|起始日期|开始日期|周开始日期|Date|Time|Month|Timestamp|Day|Week|Start Date',
  end:'结束日期|截止日期|周结束日期|End Date',
  firstSeen:'首次出现时间|首次关联时间|首次引流时间|首次出现日期|First Seen',
  lastSeen:'最近出现时间|最后出现时间|最后关联时间|最近关联时间|最近引流时间|最后引流时间|最后出现日期|Last Seen',
  seen:'引流时间|关联时间|关联日期|观察时间',
  rankDate:'排名日期|排名时间|采集排名时间|Rank Date',
  launchDate:'上架日期|上架时间|Date First Available'
 },
 count:{
  units:'销量|月销量|预估月销量|月度销量|预估销量|销量(件)|月销量(件)|Monthly Sales|Monthly Units Sold|Units',
  parentUnits:'父体销量|父体月销量|销量(父)|月销量(父)|父ASIN销量',childUnits:'子体销量|子体月销量|销量(子)|月销量(子)|子ASIN销量',
  ratings:'评分数量|评分数|Rating Count|Ratings',reviews:'评论数|评论数量|评价数|Review Count|Reviews',
  sellers:'卖家数|卖家数量|跟卖数量|Seller Count',
  campaigns:'广告活动数|广告活动数量|关联广告活动数|获得推荐专栏的广告活动数量|Campaign Count',
  keywords:'广告词数量|广告词数|广告关键词数量|广告关键词数|Ad Keyword Count',
  relations:'关联数|关联数量|关联次数|引流次数|关联ASIN数|Related Count',
  days:'曝光天数|上榜天数',searchVolume:'搜索量|Search Volume',
  monthlySearchVolume:'月搜索量|月均搜索量|月度搜索量|Monthly Search Volume',
  weeklySearchVolume:'周搜索量|Weekly Search Volume',clicks:'点击量|点击次数|Clicks',impressions:'曝光量|展示量|展示次数|Impressions',
  newCampaigns:'新增广告活动数|新增广告活动数量',organicTerms:'自然词数量|自然词数|自然流量词数',totalTerms:'流量词数|流量词数量|去重流量词数'
 },
 rank:{
  bsr:'BSR|BSR排名|大类BSR|大类BSR排名|大类排名|Best Sellers Rank',subBsr:'小类BSR|小类BSR排名|小类排名|子类目排名',
  organicRank:'自然排名|自然位|自然位次|自然位排名|自然排名(位)|自然搜索排名|自然搜索位|自然搜索位次|Organic Rank|Organic Ranking',
  adRank:'广告排名|广告位排名|广告位次|广告排名(位)|Ad Rank|Sponsored Rank',
  spRank:'SP广告排名|SP排名|SP广告位排名|SP广告位次|SP Rank|SP Ad Rank',
  abaRank:'ABA排名|周ABA排名|ABA周排名|ABA Rank',searchRank:'搜索量排名|搜索频率排名'
 },
 money:{
  revenue:'销售额|月销售额|月度销售额|预估销售额|预估月销售额|Revenue|Monthly Revenue',
  avgPrice:'均价|月均价|平均单价|平均售价|平均价格|平均销售价格|Average Price|Average Unit Price',
  price:'价格|售价|Price',buyBox:'Buy Box|Buybox价格|购物车价格|Buy Box Price',
  primePrice:'Prime价格|Prime会员价格|Prime会员价|Prime Price',dealPrice:'Deal价格|秒杀价|Deal Price',
  finalPrice:'最终成交价格|最终成交价|到手价|折后价|Final Price',
  listPrice:'列表价格|列表价|划线价|List Price',fbaPrice:'FBA价格|FBA价|FBA Price',fbmPrice:'FBM价格|FBM价|FBM Price',
  cpc:'CPC|平均CPC|市场CPC|点击单价|市场平均CPC',bid:'PPC竞价|建议竞价|建议出价|PPC建议竞价|参考竞价|Suggested Bid',
  spend:'广告花费|广告支出|广告费|Spend'
 },
 score:{
  score:'总流量得分|流量得分|本期流量得分|流量分|总流量分|流量总分|totalScore|Traffic Score',
  organic:'自然流量得分|自然流量分|nfScore|Organic Traffic Score',
  ad:'广告流量得分|广告流量分|adScore|Ad Traffic Score',
  sp:'SP流量得分|SP流量分|spScore',recSp:'SP推荐流量得分|SP推荐流量分|recSpScore',
  sb:'SB流量得分|SB流量分|sbScore',sbv:'SB视频流量分|SBV流量得分|sbvScore',
  // No "score" suffix on these columns. Keep their units independent.
  organicTraffic:'自然流量|Organic Traffic',adTraffic:'广告流量|Ad Traffic',traffic:'流量|总流量|Total Traffic'
 },
 rating:{rating:'评分|平均评分|评分星级|星级评分|星级|Rating|Star Rating'},
 share:{
  share:'总流量占比|流量占比|本期流量占比|流量份额|Traffic Share|Total Traffic Share',
  organicShare:'自然流量占比|自然流量份额|Organic Traffic Share',adShare:'广告流量占比|广告流量份额|Ad Traffic Share',
  conversion:'点击转化率|市场平均点击转化率|市场点击转化率',ctr:'点击率|市场平均点击率|CTR'
 },
 text:{
  keyword:'关键词|关键词名称|反查关键词|流量词|搜索词|查询词|广告关键词|广告词|广告搜索词|投放词|Keyword|Keywords|Search Term|Search Query|Ad Keyword',
  relation:'关联类型|关联方式|关联位置|关联来源|关联流量类型|Relation|Relationship',
  placement:'推荐专栏名称|推荐专栏类型|推荐专栏|专栏名称|专栏|推荐位|推荐位置|推荐类型|广告位|广告位类型|广告位置|Placement',
  channel:'流量来源|流量渠道|流量类型|广告类型|广告形式|流量词类型|Channel|Traffic Source',
  metric:'指标|指标名|指标名称|数据类型|数据项|系列|趋势指标|Metric'
 }
}
for(const [type,labels] of Object.entries(groups)){
 for(const [name,list] of Object.entries(labels)){
  for(const label of list.split('|'))dict.set(key(label),{name,type})
 }
}
const categories=list=>new Map(list.split('|').map(x=>[key(x),x]))
const placements=categories('Recently bought and rated|Customers frequently viewed|4 stars and above|4 stars & above|4+ star picks|Black Friday deals|Browse Handy Household Kits|Customers mention|Explore Amazon Influencer picks|From frequently shopped brands|Highly rated|Inspired By Your Views|Inspired by similar searches|Other items to consider|Picks from Amazon Influencers|Prime Big Deals|Prime Day Deals|Rated 4+ stars by customers|Seen on social media|Shop by positive mentions|Shoppers also explored|Today’s deals|Today\'s deals|Trending styles|Frequently Bought Together|Customers Also Bought|Customers who viewed this item also viewed|Sponsored products related to this item|Compare with similar items|Related products|Top of search|Rest of search|Product pages')
const relations=categories('免费关联|付费关联|看了又看|看了还看|看了又买|看了还买|看了买了|相似产品|相似商品|捆绑销售|组合购买|经常一起购买|更多相关|买了又买|品牌推荐|商品广告|四星产品|品牌广告|BAB|VAV|VAB|FBT|Also viewed|Also bought')
const channels=categories('自然|广告|自然流量|广告流量|推荐流量|关联流量|推荐专栏|推荐广告|常规广告|商品推广|品牌推广|展示型推广|SP|SB|SD|SBV|SP(常规)|SP(推荐)|SB(常规)|SB(视频)|自然位|广告位|搜索页|详情页|搜索结果顶部|搜索结果其余位置|商品页面|自然搜索|广告搜索|搜索流量|搜索广告|搜索推荐|推荐位置|关联推荐')
// Unknown search queries can contain customer information, free text or
// instructions. Retain only catalogue vocabulary, never raw query examples.
const vocabulary=new Set(('a an and the for in with to of on set sets pack piece pieces pcs large small long short soft hard steel plastic metal wood wooden silicone cotton blue white green black pink red gold yellow purple grey gray color colors new best top mini size sizes mm crochet crocheting hook hooks kit kits yarn needle needles knitting knit stitch stitches marker markers ergonomic handle handles beginner beginners adult adults kids women men baby light up lighted illuminated led accessories supplies tools bag bags case organizer travel handmade craft crafts blanket sweater gift gifts christmas diy loom pattern patterns book books amigurumi lace thread wire basket storage box cover mat holder sewing scissors aluminum aluminium grip grips interchangeable tunisian double ended bamboo complete starter learn easy tutorial various multiple different wide extra thick chunky fine arthritis hands hand right left counting counter counters row stitch digital rechargeable battery electric replacement everything ergonomic adjustable silicone crochet hook').split(' '))
function safeQuery(value){
 if(!value||value.length>90)return
 if(/^(?:钩针|钩织|编织|毛线|针织|棒针|配件|工具|套装|套盒|收纳|套|包|针|材料|新手|入门|初学者|儿童|成人|蓝色|粉色|彩色|手工|毛衣|金属|缝纫|教程|人体工学|硅胶|铝合金|手柄|软柄|礼物|玩偶|玩具|花样|组合|发光|计数|电子|充电){1,10}$/.test(value))return value
 const words=value.toLowerCase().split(/\s+/)
 if(words.length<=12&&words.every(w=>vocabulary.has(w)))return words.join(' ')
}
function label(type,v){
 const k=key(v)
 const map=type==='relation'?relations:type==='channel'?channels:placements
 if(map.has(k))return map.get(k)
 if(type!=='channel'&&placements.has(k))return placements.get(k)
 if(type==='placement'&&channels.has(k))return channels.get(k)
 if(type!=='relation')return
 // Multi-valued associations remain one observation, never counted as visits.
 const parts=v.split(/[,、;\/|]+/).map(x=>relations.get(key(x)))
 if(parts.length<=10&&parts.every(Boolean))return [...new Set(parts)].join('、')
}
const pad=n=>String(n).padStart(2,'0')
function stamp(v) {
 const m=v.match(/^(20\d\d)[年./-](\d{1,2})(?:[月./-](\d{1,2})日?|月)?(?:[ T](\d{1,2}):(\d\d)(?::(\d\d))?)?$/)
 if(!m||m[4]&&!m[3]||+m[4]>23||+m[5]>59||+m[6]>59)return
 const date=m[1]+'-'+pad(m[2])+'-'+pad(m[3]||1)
 if(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return
 if(!m[3])return date.slice(0,7)
 return m[4]?date+' '+pad(m[4])+':'+m[5]+':'+(m[6]||'00'):date
}
function windowOf(v){
 const parts=v.replace(/\s*\((?:美国时间|美西时间|太平洋时间)\)$/,'').split(/\s*(?:至|到|~|→|–|—|->|-(?=\s*20\d\d[年./-]))\s*/)
 const period=stamp(parts[0])
 if(!period)return
 if(parts.length===1)return {period}
 const end=stamp(parts[1])
 if(end&&parts.length===2&&period.length===end.length&&end>=period)return {period,end}
}
function field(value){
 const k=key(value)
 if(k.length>90)return
 const base=dict.get(k.replace(/(?:美元|usd|\$|%)$/,''))
 if(base){
  if(/(?:美元|usd|\$)$/.test(k)&&base.type!=='money'||k.endsWith('%')&&base.type!=='share')return
  return {...base,pct:k.endsWith('%'),monthly:/^(?:月份|年月|月度|统计月份|month)$/.test(k)}
 }
 if(/^(?:大类|小类)bsr\[[^\]]+\]$/i.test(clean(value)))return dict.get(k.startsWith('大')?'大类bsr':'小类bsr')
}
function number(v,c){
 if(c.type==='money')v=v.replace(/^(?:\$|USD)\s*/i,'')
 if(c.type==='rank')v=v.replace(/^#\s*/,'')
 if(!/^(?:(?:[1-9]\d{0,2}(?:,\d{3})+)|0|[1-9]\d*)(?:\.\d{1,8})?%?$/.test(v))return
 const pct=v.endsWith('%')
 if(pct&&c.type!=='share')return
 const n=Number(v.replace(/[,%]/g,''))
 if(!Number.isFinite(n)||n>=1e8)return
 if(c.type==='share'){
  const fraction=pct||c.pct?n/100:n
  if(fraction<=1)return fraction
  return
 }
 if(c.type==='rating'&&(!n||n>5))return
 if(c.type==='rank'&&(!n||!Number.isSafeInteger(n)))return
 if(c.type==='count'&&!Number.isSafeInteger(n))return
 return n
}
const summary=/^(?:合计|汇总|总计|全部|小计|均值|平均值?|总和|total|sub[ -]?total|grand total|average)$/i
const measures=new Set(['rank','money','count','share','score','rating'])
function findHeader(rows){
 let best
 for(let i=0;i<Math.min(rows.length,65);i++){
  if(!Array.isArray(rows[i]))continue
  const cols=new Map(),dates=[],wide=[]
  rows[i].forEach((v,j)=>{
   const raw=clean(v)
   if(!raw||raw.length>100)return
   const c=field(raw)
   if(c){
    // A repeated header without an explicit dimension is ambiguous.
    cols.set(c.name,cols.has(c.name)?null:{...c,j})
    return
   }
   const when=windowOf(raw)
   if(when)dates.push({...when,j})
   else if(placements.has(key(raw)))wide.push({placement:placements.get(key(raw)),j})
  })
  const fields=[...cols.values()].filter(Boolean)
  const pivot=dates.length>=2||dates.length&&cols.has('metric')
  const score=fields.length*10+(pivot?20:0)+(wide.length&&cols.has('period')?10:0)
  if(!score||(!pivot&&fields.length<2&&!wide.length))continue
  if(!best||score>best.score)best={i,fields,dates:pivot?dates:[],wide,score}
 }
 return best
}
function point(v,c,row){
 if(!v||v.length>110)return
 if(c.type==='id'){
  if(/^B[A-Z\d]{9}$/i.test(v))row[c.name]=v.toUpperCase()
 }else if(c.type==='date'){
  if(c.name==='period'){
   const interval=windowOf(v)
   if(interval){
    if(c.monthly&&!interval.end)interval.period=interval.period.slice(0,7)
    Object.assign(row,interval)
   }
  }else {
   const date=stamp(v)
   if(date)row[c.name]=date
  }
 }else if(c.type==='text'){
  const text=c.name==='keyword'?safeQuery(v):label(c.name,v)
  if(text)row[c.name]=text
 }else {
  const n=number(v,c)
  if(n!==undefined)row[c.name]=n
 }
}
const hasMeasure=r=>Object.keys(r).some(name=>!['row','period','end','rankDate','seen','firstSeen','lastSeen','launchDate','asin','parentAsin','placement','channel','sourceAsin'].includes(name)) || !!(r.asin&&r.sourceAsin||r.asin&&r.parentAsin)
// When a placement is present but its unit is not, retain the numeric
// observation as untyped. It cannot be added to scores or converted to sales.
function pivotValue(record,v,m){
 if(m&&measures.has(m.type))point(v,m,record)
 else if(record.placement)point(v,v.endsWith('%')?{name:'share',type:'share'}:{name:'placementValue',type:'score'},record)
}
const enc=new TextEncoder()
export function sheetFacets({rows,file,sheetName,origin,asin}={}){
 const out={version:1,records:[],truncated:false}
 // Filenames, tab labels and the selected SKU can help route uploads, but
 // cannot establish the identity, time or units of any individual row.
 if(!['E','S'].includes(origin)||!Array.isArray(rows))return out
 const h=findHeader(rows)
 if(!h)return out
 let bytes=64
 function add(record){
  if(!hasMeasure(record))return true
  bytes+=1+enc.encode(JSON.stringify(record)).length
  if(bytes>350000){out.truncated=true;return false}
  out.records.push(record)
  return true
 }
 for(let i=h.i+1;i<rows.length;i++){
  const raw=rows[i]
  if(!Array.isArray(raw)||!raw.length||raw.some(v=>summary.test(clean(v))))continue
  const record={row:i+1}
  let metric
  for(const c of h.fields){
   const v=clean(raw[c.j])
   if(c.name==='metric')metric=field(v)
   else point(v,c,record)
  }
  if(record.end&&(!record.period||record.end<record.period||record.end.length!==record.period.length)){
   delete record.end
   delete record.period
  }
  if(h.dates.length){
   // Capture one record per axis, without multiplying unrelated row totals.
   const dims={}
   for(const k of ['asin','parentAsin','sourceAsin','relatedAsin','keyword','placement','channel','relation'])if(record[k])dims[k]=record[k]
   if(!metric&&!h.fields.some(c=>c.name==='metric')&&!h.fields.some(c=>c.j===0&&!['period','channel'].includes(c.name))){
    metric=field(raw[0])
    const p=placements.get(key(raw[0]))
    if(p)dims.placement=p
   }
   for(const {j,...axis} of h.dates){
    const item={row:i+1,...dims,...axis}
    const v=clean(raw[j])
    if(!v)continue
    const n=Object.keys(item).length
    pivotValue(item,v,metric)
    if(Object.keys(item).length>n&&!add(item))return out
   }
   continue
  }
  if(h.wide.length&&record.period){
   for(const {j,placement} of h.wide){
    const item={row:i+1,period:record.period,placement}
    for(const k of ['end','asin','parentAsin'])if(record[k])item[k]=record[k]
    const n=Object.keys(item).length
    pivotValue(item,clean(raw[j]),metric)
    if(Object.keys(item).length>n&&!add(item))return out
   }
  }
  if(!add(record))return out
 }
 return out
}
