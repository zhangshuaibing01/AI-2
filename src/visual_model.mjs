import {sheetTabs} from './sheet_config.mjs'

// One ordering per page. Inputs may change the marks, never the question or slot order.
export const topics={
 9:['经营表现怎样，下一步往哪走？','销量','访问','转化'],
 39:['哪些问题已有数据支撑？','业务字段','经营问题','板块覆盖'],
 40:['销量拐点与哪些变化同步？','日销量','自然流量','成交价格'],
 41:['谁在承接流量，哪些商品值得对比？','变体份额','外部样本','关联来源'],
 42:['关键词和推荐入口集中在哪？','词库交集','广告词贡献','推荐专栏'],
 27:['哪个子体是主力，谁依赖广告？','流量贡献','自然与广告','广告依赖'],
 12:['需求如何变化，样本市场有多大？','搜索趋势','销量季节性','竞品体量'],
 28:['竞争集中在哪些品牌与价格带？','样本结构','报价分布','品牌集中度'],
 37:['哪些词有需求，争取成交要花多少？','搜索需求','点击转化','获客成本'],
 29:['卖点是否讲清，口碑有何变化？','内容资料','评分表现','评论数趋势'],
 30:['销量在增长还是回落？','销量对比','日销波动','月度节奏'],
 31:['成交变化主要来自访问还是转化？','访问规模','成交效率','变化拆解'],
 34:['关键词覆盖如何，排名集中在哪？','渠道覆盖','自然位','广告位'],
 21:['广告投入换来了多少销售？','广告花费','广告销售额','投入效率'],
 32:['哪些流量入口在变化？','自然流量','常规 SP','品牌广告 SB'],
 36:['结算赚了多少，成本集中在哪？','结算毛利率','单件毛利','主要扣费'],
 35:['库存够卖多久，有没有积压风险？','可售走势','库存结构','可售天数']
}
const num=Number.isFinite
const parse=v=>num(v)?v:typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v.trim())?Number(v):null
const ratio=(v,n)=>num(v)&&n>0?v/n:null
const percent=(v,n)=>ratio(v,n)==null?null:100*v/n
const plus=values=>values.reduce((a,b)=>a+b,0)
const sum=values=>values.length&&values.every(num)?plus(values):null

const range=rows=>rows.length?[rows[0][0],rows.at(-1)[0]].join(' – '):''
const dayMs=86400000
const recent=(a,b)=>Number(b.id.match(/\d+$/)?.[0]||0)-Number(a.id.match(/\d+$/)?.[0]||0)
const group=(rows,i)=>{
 const counts=new Map()
 for(const row of rows)if(row[i])counts.set(row[i],(counts.get(row[i])||0)+1)
 return [...counts].sort((a,b)=>b[1]-a[1])
}
const titleOf=(p)=>p?.title||''
const groupId=tab=>'F'+String(sheetTabs.indexOf(tab)+1).padStart(2,'0')
function series(p,c,unit,source,limit=30,step=1){
 const rows=(p?.rows||[]).slice(-limit)
 const points=rows.map((r,i)=>{
  const previous=rows[i-1],date=r[0]
  const month=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7))
  const gap=i>0&&(step==='month'?month(date)-month(previous[0])!==1:Date.parse(date)-Date.parse(previous[0])!==step*dayMs)
  return [date,parse(r[c]),gap]
 })
 return {type:'series',v:points.at(-1)?.[1],unit,points,source,legend:range(rows),label:'末期',p}
}
function rank(p,rows,unit,source,label='最高',v){
 const points=rows.filter(x=>num(x[1])).sort((a,b)=>b[1]-a[1]).slice(0,5)
 return {type:'rank',points,v:v===undefined?points[0]?.[1]:v,unit,source,label,p}
}
function ring(p,rows,v,unit,label,source){
 return {type:'ring',points:rows,v,unit,label,source,p}
}
// Only compare adjacent, complete, independently validated D07 intervals.
// An uploaded units/session rate never stands in for the order-item rate.
function uploadedPairs(results){
 const groups=new Map()
 for(const x of results){
  if(x.question_id!=='08-01'||!x.evidence_id||!num(x.value_numeric))continue
  const dates=String(x.current_window||'').match(/\d{4}-\d{2}-\d{2}/g)
  if(!dates?.length)continue
  const start=dates[0],end=dates.at(-1),key=start+'/'+end
  if(!groups.has(key))groups.set(key,{start,end,ref:x.evidence_id})
  groups.get(key)[x.metric_name]=x.value_numeric
 }
 const rows=[]
 for(const n of [7,30]){
  const valid=[...groups.values()].filter(x=>Date.parse(x.end)-Date.parse(x.start)===(n-1)*dayMs)
  const now=valid.sort((a,b)=>b.end.localeCompare(a.end))[0]
  if(!now)continue
  const prev=valid.find(x=>Date.parse(now.start)-Date.parse(x.end)===dayMs)
  for(const v of [now,prev].filter(Boolean))rows.push([n+'天'+(v===now?'本期':'前期'),v.start,v.end,v['有效会话数'],null,v['售出件数'],null,null,null,v.ref])
 }
 return rows.length?{id:'businessReport',title:'D07 · 子 ASIN 业务报告',rows,note:'仅使用同周期全量记录。缺少订单商品项目数时不计算商品项目率。'}:null
}
function paired(p,period,c,unit){
 const [prev,now]=['前期','本期'].map(k=>p?.rows.find(r=>r[0]===period+'天'+k))
 const value=r=>c===11?percent(r?.[8],r?.[10]):r?.[c]
 const points=[['前期',value(prev)],['本期',value(now)]]
 const [a,b]=points.map(x=>x[1])
 const delta=num(a)&&num(b)?unit==='%'?b-a:percent(b-a,a):null
 return {type:'pair',v:b,unit,points,delta,label:'本期',source:p?.id==='businessReport'?'D07 · 子 ASIN':'领星 · 子 ASIN',legend:now?now[1]+' – '+now[2]:'',
  p,note:[prev,now].filter(Boolean).map(r=>r[0]+' '+r[1]+' 至 '+r[2]+' #'+r[9]).join(' ／ ')}
}
function decomposition(p,days){
 const [prev,now]=['前期','本期'].map(k=>p?.rows.find(r=>r[0]===days+'天'+k))
 const ok=[prev,now].every(r=>r?.[3]>0&&num(r[4]))
 const diff=ok?now[4]-prev[4]:null
 const visits=ok?(now[3]-prev[3])*prev[4]/prev[3]:null
 return {type:'signed',v:diff,unit:'项',label:'净变化',source:'领星 · 订单商品项目',p,
  points:[['会话影响',visits],['转化影响',ok?diff-visits:null]],
  note:'会话影响＝会话差 × 前期商品项目率。转化影响＝本期会话 × 商品项目率差。算术分解不证明因果。'}
}
function keywordRank(p,col,channel){
 const points=(p?.rows||[]).map(r=>parse(r[col])).filter(v=>v>0)
 const top=points.filter(v=>v<=10).length,mid=points.filter(v=>v>10&&v<=30).length
 return ring(p,[['1–10 名',top],['11–30 名',mid],['31 名后',points.length-top-mid]],points.length||null,'词','有排名',channel)
}
export function buildVisual(m,tab,asin,results=[]){
 if(!Object.hasOwn(topics,tab))throw Error('未知分析页')
 const sources=Object.entries(m.panels).flatMap(([k,v])=>v.map(x=>({...x,page:+k})))
 const at=id=>sources.find(p=>p.id===id),rows=id=>at(id)?.rows||[]
 const scope=m.active||m.coverage,analysis=scope.analysis
 const pairedRows=at('pairedPeriods')||uploadedPairs(results),variant=at('variantScores'),keywords=at('keywords')
 const members=variant?.rows||[],self=members.find(r=>r[0]===asin)
 const compact=r=>r[0]===asin?'本品':r[1]||r[0]
 const share=()=>rank(variant,members.map(r=>[compact(r),r[3],r[0]]),'%','SIF · 变体流量得分','本品',self?.[3]??null)
 const cross=()=>ring(keywords,group(rows('keywords'),1),rows('keywords').length||null,'词','去重','SIF × 卖家精灵')
 const related=at('related'),pool=rows('related').filter(r=>r[1]!=='同父隔离')
 const sample=()=>ring(related,group(pool,1),pool.length||null,'个','候选 ASIN','搜索 × 关联 · 排除已知同父')
 const stocks=at('lx_overview'),stock=rows('lx_overview').at(-1)
 const traffic=at('organicDaily'),kwCost=sources.filter(x=>/^cost\d+$/.test(x.id)&&x.rows.length).sort(recent)
 const daily=at('skuDaily')||at('skuDays')
 const dailySales=()=>series(daily,daily?.id==='skuDays'?2:1,'件','领星 · SKU 日销')
 const time=(col,unit='分')=>series(traffic,col,unit,'SIF · 观察值')
 const periodTab=[9,30,31,21].includes(tab)
 let modes=periodTab?[7,30]:tab===34?['SIF','卖家精灵']:tab===37&&kwCost.length?kwCost.slice(0,6).map(p=>p.title):['']
 if(periodTab&&!pairedRows?.rows.some(x=>x[0]==='7天本期')&&pairedRows?.rows.some(x=>x[0]==='30天本期'))modes.reverse()
 if(tab===9)modes.push('所处阶段','优化方向')
 const panels=mode=>{
  const compare=(col,unit)=>paired(pairedRows,mode,col,unit)
  switch(tab){
  case 9:{
   if(mode==='所处阶段')return [series(at('skuMonths'),2,'件','领星 · SKU 月销',12,'month'),series(at('weeklyQuery'),1,'次','SIF · 主词周搜索',52,7),series(at('salesMonths'),1,'件','卖家精灵 · 本品月估计',24,'month')]
   if(mode==='优化方向'){
    const finance=at('lx_settlement_profit_summary'),v=finance?.rows.find(x=>x[2]==='grossRate')?.[1]
    const pct=num(v)?v*100:null
    return [{...paired(pairedRows,7,11,'%'),label:'7 天 ACOS'},ring(finance,[['毛利占比 %',pct],['其余 %',num(pct)?100-pct:null]],pct,'%','毛利率','领星 · 结算口径'),series(stocks,1,'件','领星 · 可售快照')]
   }
   return [compare(5,'件'),compare(3,'次'),compare(6,'%')]
  }
  case 30:return [compare(5,'件'),dailySales(),series(at('skuMonths'),2,'件','领星 · SKU 月销',12,'month')]
  case 31:return [compare(3,'次'),compare(6,'%'),decomposition(pairedRows,mode)]
  case 21:return [compare(8,'$'),compare(10,'$'),{...compare(11,'%'),label:'ACOS',note:'广告花费 ÷ 广告销售额。广告销售额为零时不计算。'}]
  case 32:return [time(1),time(2),time(4)]
  case 40:return [dailySales(),time(1),time(6,'$')]
  case 27:return [share(),ring(variant,[['自然',self?.[4]],['广告',self?.[5]]],self?.[4],'%','本品自然占比','SIF · 本品流量得分'),
    rank(variant,members.map(r=>[compact(r),r[5],r[0]]),'%','SIF · 各子体广告占比')]
  case 41:return [share(),sample(),ring(at('structure'),rows('structure').map(x=>[x[0],x[1]]),sum(rows('structure').map(x=>x[1])),'条','关联记录','截图观察 · 非访问量')]
  case 42:{
   const p=sources.filter(x=>/^adTerms\d+$/.test(x.id)).sort(recent)[0]
   return [cross(),rank(p,(p?.rows||[]).map(x=>[x[0],x[1]]),'%','SIF · 广告词贡献'),
    rank(at('recentPositions'),rows('recentPositions').map(x=>[x[1],x[2]]),'%','SIF · 专栏内份额')]
  }
  case 34:return [cross(),keywordRank(keywords,mode==='SIF'?2:3,mode+' · 自然位'),keywordRank(keywords,mode==='SIF'?4:5,mode+' · SP 位')]
  case 37:{
   const p=kwCost.find(x=>x.title===mode)
   const top=[...(p?.rows||[])].filter(r=>num(r[1])).sort((a,b)=>b[1]-a[1]).slice(0,4)
   return [1,2,4].map((i,j)=>({type:'rank',v:top[0]?.[i],points:top.map(r=>[r[0],r[i]]),unit:['次','%','$'][j],label:'首词',source:['搜索量前四','市场点击转化','市场预估 CPA'][j],p,
    note:'三图按同一组关键词的搜索量排序。首词指搜索量最高的词。'}))
  }
  case 12:{
   const base=rows('baseline').filter(r=>r[5]==='逐月子体样本'&&num(r[4])).sort((a,b)=>String(b[0]).slice(-10).localeCompare(String(a[0]).slice(-10)))[0]||rows('baseline').find(r=>r[5]==='子体月销量估算'&&num(r[4]))
   const p=at('weeklyQuery')
   return [series(p,1,'次','SIF · 主词周搜索',52,7),series(at('salesMonths'),1,'件','卖家精灵 · 本品月估计',24,'month'),
    {type:'rank',points:base?[['登记',base[1]],['匹配',base[2]],['有销量',base[3]]]:[],v:base?.[4],label:'样本合计',unit:'件',source:'D11 · 子体样本估计',p:at('baseline'),note:base?.[0],legend:'样本数 · ASIN'}]
  }
  case 28:{
   const prices=pool.map(r=>r[2]).filter(v=>num(v)&&v>0).sort((a,b)=>a-b)
   const n=prices.length,i=Math.floor(n/2),mid=n?(n%2?prices[i]:(prices[i-1]+prices[i])/2):null
   const bands=[0,10,20,30,40].map((v,k)=>[k===4?'$40+':'$'+v+'–'+(v+10),prices.filter(x=>x>=v&&(k===4||x<v+10)).length])
   return [sample(),{type:'rank',v:mid,unit:'$',points:n?bands:[],label:'中位价',source:'SIF · 区间内商品数',legend:'含下限，不含上限',p:related,note:'仅有报价的外部样本，未筛选同规格。'},
    rank(related,group(pool,4),'个','候选商品数 · 非销量','首位品牌')]
  }
  case 29:{
   const contents=rows('listingCheck'),check=k=>contents.find(r=>r[0]===k)?.[1]
   const facts=['产品标题','五点描述','长描述','后台关键词栏','变体规格','配件及数量']
   const points=facts.map(x=>[x,check(x)&&check(x)!=='未取到'?1:0])
   const stars=String(check('评分与评分数')||'').match(/([0-5](?:\.\d+)?)\s*星.*?([\d,]+)\s*个评分/)
   const score=stars?Number(stars[1]):null
   return [{type:'checks',v:contents.length?plus(points.map(x=>x[1])):null,unit:' / '+facts.length,points,label:'已读字段',source:'资料存在性 · 非质量分',p:at('listingCheck')},
    {type:'stars',v:score,unit:' / 5',label:'评分',points:[],legend:stars?stars[2]+' 个评分':'',source:'评分数与评论正文分列',p:at('listingCheck')},
    {...time(8,'个'),source:'SIF · 评论数快照'}]
  }
  case 35:{
   const days=rows('lx_overview').slice(-7)
   const recent=days.length===7&&days.every((r,i)=>Date.parse(r[0])-Date.parse(days[0][0])===i*dayMs)
   const velocity=recent?sum(days.map(r=>r[4])):null
   const cover=velocity>0&&num(stock?.[1])?stock[1]*7/velocity:null
   const mix=['可售','预留','不可售'].map((x,i)=>[x,stock?.[i+1]])
   return [series(stocks,1,'件','领星 · 可售快照'),ring(stocks,mix,sum(mix.map(r=>r[1])),'件','三项合计',stock?.[0]||'末日快照'),
    {type:'rank',v:cover,unit:'天',points:recent?days.map(r=>[r[0].slice(5),r[4]]):[],label:'静态覆盖',source:'近 7 日日销 · 件',p:stocks,note:'末日可售 ÷ 连续七天平均销量。未计在途。缺日或无销量时不推算。'}]
  }
  case 36:{
   const p=at('lx_settlement_profit_summary'),values=p?.rows||[]
   const get=k=>values.find(x=>x[2]===k)?.[1],rate=get('grossRate'),profit=get('grossProfit'),qty=get('totalSalesQuantity')
   const unit=ratio(profit,qty)
   const rates=[['毛利',profit],['其余',num(get('totalSalesAmount'))&&num(profit)?get('totalSalesAmount')-profit:null]]
   const costs=values.filter(r=>r[1]<0&&r[2]!=='grossProfit').map(r=>[r[0],-r[1]])
   return [ring(p,rates,num(rate)?rate*100:null,'%','毛利率','领星 · 结算口径 USD'),
    {type:'signed',v:unit,unit:'$',label:'单件毛利',source:'按结算件数分摊',points:[['收入',ratio(get('totalSalesAmount'),qty)],['毛利',unit]],p},
    rank(p,costs,'$','结算负项绝对值','最大扣费')]
  }
  case 39:{
   const data=scope.data,all=analysis.flatMap(x=>x.fields)
   const total=sum(data.map(x=>x.fieldTotal)),hit=sum(data.map(x=>x.fieldHits))
   const covered=all.filter(x=>x.count>0).length
   return [ring(at('businessFields'),[['有值',hit],['无值',total-hit]],percent(hit,total),'%','有值','接入范围 · 业务字段'),
    ring(at('decisionRules'),group(all.map(x=>[x.level]),0),covered,' / '+all.length,'有指标','按问题统计'),
    rank(at('decisionRules'),analysis.map(x=>[x.name,percent(x.covered,x.total)]),'%','各板块有指标题数占比','最高')]
  }
  }
 }
 const f=analysis.find(x=>x.id===groupId(tab))
 const details=f?.fields.map(q=>{
  const values=results.filter(y=>y.question_id===q.key&&q.present.includes(y.metric_name))
  const example=q.present.map(k=>values.find(y=>y.metric_name===k)).filter(Boolean)
   .map(x=>[x.metric_name,x.value_numeric??(x.value_date||x.value_text),x.unit_currency,x.object_key,x.current_window,x.evidence_id])
  return {...q,example,rule:rows('decisionRules').find(x=>x[0]===q.key)?.slice(8,10)}
 })||[]
 const views=modes.map(mode=>({mode,charts:panels(mode).map(({p,...obj},i)=>({...obj,name:mode==='所处阶段'?['自身销量','市场需求','季节参照'][i]:mode==='优化方向'?['广告效率','利润空间','库存变化'][i]:topics[tab][i+1],id:p?.id,page:p?.page,title:titleOf(p),basis:p?.note}))}))
 return {question:topics[tab][0],views,details}
}
