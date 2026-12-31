import {sheetCoverage} from './sheet_coverage.mjs'
import {compareLx} from './lx_sheet.mjs'
import {dFields} from './sheet_config.mjs'

const num=Number.isFinite
const round=n=>num(n)?Math.round(n*100)/100:null
const rate=(v,d)=>num(v)&&d>0?round(100*v/d):null
const diff=(v,d)=>num(v)&&d>0?rate(v-d,d):null
const uniq=a=>[...new Set(a.filter(Boolean))]
const validASIN=x=>/^[A-Z0-9]{10}$/.test(x||'')
const norm=x=>String(x||'').trim().toLowerCase().replace(/\s+/g,' ')
const fmt=n=>num(n)?round(n).toLocaleString('zh-CN'):'—'
const fmtPct=n=>num(n)?fmt(n)+'%':'—'
const iso=s=>/^\d{4}-\d\d-\d\d$/.test(s||'')&&num(Date.parse(s))
const shift=(s,n)=>new Date(Date.parse(s)+86400000*n).toISOString().slice(0,10)
function numeric(x){
 const s=String(x??'').replaceAll(',','').trim()
 return /^\d+(\.\d+)?%?$/.test(s)?parseFloat(s)/(s.endsWith('%')?100:1):null
}
export function excludedFamily(data,a,obs){
 const family=new Set()
 if(obs?.asin===a.asin&&obs.family?.some(x=>x[0]===a.asin))
  for(const [id] of obs.family)if(validASIN(id)&&id!==a.asin)family.add(id)
 const parent=a.parent_asin||data.D01?.find(r=>r.child_asin===a.asin)?.parent_asin
 for(const row of [...(data.D01||[]),...(data.D12||[])])
  if(parent&&row.parent_asin===parent&&validASIN(row.child_asin)&&row.child_asin!==a.asin)family.add(row.child_asin)
 return [...family]
}
// Supplement selected normalized rows only. Explicit dates and row identity
// stay together. Never promote a filename or an old review sample to fact.
export function projectFacets(data,files,a){
 for(const f of files){
  if(!f.facets?.records?.length||!['S','E'].includes(f.origin))continue
  const byRow=new Map()
  for(const row of data[f.table]||[])if(row.batch_id===f.batch)byRow.set(+row.source_locator?.split('!').pop(),row)
  for(const v of f.facets.records){
   const row=byRow.get(v.row)
   if(!row||v.asin&&row.child_asin!==v.asin)continue
   const stamp=iso(v.period)?{business_date:v.period}: {}
   const meta={store_id:a.store_id,marketplace:'US',batch_id:f.batch,revision_id:f.batch,source_code:f.code,
    source_locator:row.source_locator,evidence_id:row.evidence_id,observed_at:row.observed_at,value_basis:'预估',quality_status:'部分',...stamp}
   if(f.table==='D13'&&v.asin&&row.sales_volume===v.units&&!v.end&&/^\d{4}-\d\d$/.test(v.period)){
    row.period_start=v.period+'-01'
    row.period_end=new Date(Date.UTC(+v.period.slice(0,4),+v.period.slice(5),0)).toISOString().slice(0,10)
    Object.assign(row,{time_grain:'月',period_type:'月',sales_basis:'第三方预估',sales_unit:'件'})
    if(num(v.avgPrice))Object.assign(row,{period_price:v.avgPrice,price_basis:'原表均价'})
   }
   if(f.table==='D10'&&v.keyword&&norm(v.keyword)===norm(row.query_raw)&&(num(v.conversion)||num(v.bid)||num(v.cpc))){
    ;(data.D14??=[]).push({...meta,query_raw:row.query_raw,market_click_cvr:v.conversion,market_cpc:v.cpc,suggested_bid:v.bid})
   }
   if(f.table!=='D20'&&v.asin&&v.asin===row.child_asin&&iso(v.period)&&!v.end){
    for(const [channel,score] of [['总流量',v.score],['自然',v.organic],['广告',v.ad]])
     if(num(score))(data.D20??=[]).push({...meta,child_asin:v.asin,channel,traffic_score:score,overlap_status:'不同层级不累加'})
   }
  }
 }
}
function audit(files,pending){
 const out=[]
 for(const f of [...files,...pending]){
  const info=f.info||f.extraProfile,extra=f.facets?.records||[],title=f.assessment?.title||f.purpose?.title||f.table
  const cols=f.table?Object.entries(f.columns||{}).map(([k,v])=>v+' → '+(dFields[f.table].find(x=>x[0]===k)?.[1]||k)):info.columns.filter(c=>c.filled&&!/未核|未识别/.test(c.name)).map(c=>c.name)
  let gap=f.assessment?.note||f.description||f.purpose?.usage||''
  if(f.table==='D12')gap+=' 逐行核对商品关系及观察日。'
  if(title==='关联商品流量')gap+=' 还需位置、方向与时间，不能按出现次数换算访客。'
  if(f.table==='D15')gap+=' 需同来源多期同词排名，未检出不能当作掉出排名。'
  if(f.table==='D10')gap+=' 核对统计期间与指标分母。'
  if(extra.length)gap+=' 扩展字段另存 '+extra.length+' 条。'+(f.facets.truncated?'已达保留上限，请分期上传。':'')
  out.push([f.id,title,f.table||'补充资料',f.count??info.rowCount,f.purpose?.target||f.assessment?.target||f.table,cols.join('、')||'无可配对字段',gap,f.file,f.sheetName])
 }
 return out.sort((x,y)=>x[0]-y[0])
}
function monthly(files,obs,asin){
 const byMonth=new Map()
 const groups=[]
 for(const f of files){
  const rows=f.facets?.records?.filter(x=>x.asin===asin&&/^\d{4}-\d\d$/.test(x.period)&&!x.end&&num(x.units))||[]
  if(rows.length)groups.push([f,rows])
 }
 // Keep distinct source series separate. Never infer a missing date by row order.
 const series=[]
 if(obs?.monthly?.length)series.push(['卖家精灵 · 截图 #'+obs.id,obs.monthly])
 for(const [f,rows] of groups)series.push([(f.origin==='S'?'SIF':'卖家精灵')+' · #'+f.id,rows.map(x=>[x.period,x.units,x.revenue,x.avgPrice])])
 const rows=[]
 for(const [src,seriesRows] of series){
  byMonth.clear()
  for(const r of seriesRows)byMonth.set(r[0],byMonth.has(r[0])?null:r)
  for(const m of [...byMonth.keys()].sort()){
   const r=byMonth.get(m),prior=byMonth.get((+m.slice(0,4)-1)+m.slice(4))
   const caution=!r?'同月多行，暂不汇总':r[4]||prior?.[4]||''
   rows.push([m,r?.[1],r?.[2],r?.[3],caution?null:diff(r[1],prior?.[1]),caution,src])
  }
 }
 return rows
}
function season(rows){
 const out=[]
 for(const src of uniq(rows.map(x=>x[6]))){
  const set=rows.filter(x=>x[6]===src&&!x[5]&&num(x[1]))
  for(const year of uniq(set.map(x=>x[0].slice(0,4)))){
   const at=m=>set.find(r=>r[0]===year+'-'+m)?.[1],base=['07','08','09'].map(at)
   if(!base.every(num))continue
   const total=base.reduce((a,b)=>a+b,0)
   out.push([year,total,round(total/3),at('11'),total&&num(at('11'))?round(3*at('11')/total):null,src])
  }
 }
 return out
}
function familyScores(all,obs,asin){
 const source=all.filter(x=>(x.assessment||x.purpose)?.title==='商品流量结构').sort((a,b)=>b.id-a.id)[0]
 const full=source?.facets?.records?.filter(x=>x.asin&&num(x.score))
 const samples=full?.length?full:(source?.info?.sampleRows||[]).map(x=>({asin:x.ASIN,score:numeric(x['总流量得分']),organic:numeric(x['自然流量得分']),ad:numeric(x['广告流量得分']),share:numeric(x['总流量占比'])}))
 const ids=uniq([...samples.map(x=>x.asin),...(obs?.family||[]).map(x=>x[0])])
 return ids.map(id=>{
  const s=samples.find(x=>x.asin===id),snap=obs?.family?.find(x=>x[0]===id)
  const v=s||{score:snap[1],share:snap[2]}
  return [id,id===asin?'当前子体':snap?'同父样本':'对照样本',v.score,rate(v.share,1),v.organic,v.ad,rate(v.ad,v.score),s?'#'+source.id+(full?.length?' 扩展':' 摘要样例'):'#'+obs.id+' 截图约数']
 }).sort((a,b)=>b[2]-a[2])
}
function candidates(data,files,ctx){
 const sets=['流量位竞争格局','关联商品流量'].map(name=>{
  const batches=new Set(files.filter(f=>f.purpose?.title===name).map(f=>f.batch))
  return new Map((data.D12||[]).filter(r=>batches.has(r.batch_id)&&validASIN(r.child_asin)&&r.child_asin!==ctx.asin).map(r=>[r.child_asin,r]))
 })
 const [s,e]=sets
 const rows=uniq([...s.keys(),...e.keys()]).map(k=>{
  const x=s.get(k),y=e.get(k),both=x&&y,own=ctx.siblings.includes(k)
  return [k,own?'同父隔离':both?'双渠道候选':x?'搜索竞争样本':'关联样本',x?.listed_price,y?.listed_price,y?.brand_raw,y?.bsr,uniq([x?.evidence_id,y?.evidence_id]).join('、')]
 })
 rows.sort((x,y)=>y[6].length-x[6].length||x[0].localeCompare(y[0]))
 return {rows,s:s.size,e:e.size,both:rows.filter(r=>r[1]==='双渠道候选').length,inside:ctx.siblings.filter(k=>s.has(k)&&e.has(k)).length}
}
function keywords(data,ctx){
 const sets=['S03a','E05a'].map(code=>{
  const set=new Map()
  for(const r of data.D15||[]){
   const k=norm(r.query_raw)
   if(!k||r.source_code!==code||r.child_asin!==ctx.asin||r.result_asin&&r.result_asin!==ctx.asin)continue
   if(!set.has(k))set.set(k,{ranks:new Set(),ads:new Set(),ids:new Set()})
   const v=set.get(k)
   if(r.organic_rank>0)v.ranks.add(r.organic_rank)
   if(r.sp_position)v.ads.add(r.sp_position)
   v.ids.add(r.evidence_id)
  }
  return set
 })
 const [s,e]=sets
 const rows=uniq([...s.keys(),...e.keys()]).map(k=>{
  const a=s.get(k),b=e.get(k)
  const level=v=>v?.ranks.size===1?[...v.ranks][0]:v?.ranks.size?'多期或多位置':null
  return [k,a&&b?'共同覆盖':a?'仅 SIF':'仅卖家精灵',level(a),level(b),[...(a?.ads||[])].join('、'),[...(b?.ads||[])].join('、'),uniq([...(a?.ids||[]),...(b?.ids||[])]).join('、')]
 })
 return {s:s.size,e:e.size,both:rows.filter(x=>x[1]==='共同覆盖').length,rows:rows.sort((x,y)=>(x[1]==='共同覆盖'?0:1)-(y[1]==='共同覆盖'?0:1)||(num(x[2])?x[2]:1e6)-(num(y[2])?y[2]:1e6))}
}

function transitions(all,asin){
 const byKey=new Map()
 for(const f of all)for(const v of f.facets?.records||[]){
  const t=v.rankDate||v.period
  if(v.asin!==asin||!v.keyword||!iso(t)||!num(v.organicRank)||v.end)continue
  const k=[f.origin,norm(v.keyword)].join(' · ')
  if(!byKey.has(k))byKey.set(k,new Map())
  const dates=byKey.get(k)
  const old=dates.get(t)
  dates.set(t,old!==undefined&&old?.[0]!==v.organicRank?null:[v.organicRank,f.id])
 }
 const out=[]
 for(const [k,dates] of byKey){
  const pair=[...dates.keys()].sort().slice(-2),[x,y]=pair
  if(!y||!dates.get(x)||!dates.get(y))continue
  const [r,i]=dates.get(x),[s,j]=dates.get(y)
  out.push([k,x,r,y,s,r-s,r>s?'改善':r<s?'回落':'持平',i+'、'+j])
 }
 return out
}
function eventWindows(data,daily){
 const days=new Map(daily.map(r=>[r[0],r[1]]))
 const out=[]
 for(const r of data.D05||[]){
  const day=r.executed_at?.slice(0,10)
  if(!iso(day)||!r.action_type)continue
  for(const n of [7,14,30]){
   const window=sign=>Array.from({length:n},(_,i)=>days.get(shift(day,sign*(i+1)))).filter(num)
   const a=window(-1),b=window(1),sum=l=>l.length===n?l.reduce((x,y)=>x+y,0):null
   out.push([day,r.action_type,n,a.length,b.length,sum(a),sum(b),diff(sum(b),sum(a)),r.evidence_id])
  }
 }
 return out
}
function panel(id,title,note,head,rows,chart=null){
 return {id,title,note,head:head.split('|'),rows,chart}
}
const fieldLabels={row:'原表行',asin:'ASIN',parentAsin:'父体',period:'观察期',end:'截止期',units:'预估销量',revenue:'预估销售额',avgPrice:'平均价格',price:'价格',buyBox:'购物车价',dealPrice:'活动价',finalPrice:'到手价',bsr:'大类BSR',subBsr:'小类BSR',rating:'评分',reviews:'评论数',ratings:'评分数',keyword:'关键词',organicRank:'自然位',adRank:'广告位',spRank:'SP位置',share:'占比（小数）',organic:'自然得分',ad:'广告得分',score:'总得分',placement:'专栏',seen:'引流时间',relation:'关联类型',relatedAsin:'关联商品',sourceAsin:'来源商品',searchVolume:'搜索量',cpc:'CPC',campaigns:'活动数',keywords:'广告词数',channel:'渠道',traffic:'总流量',organicTraffic:'自然流量',adTraffic:'广告流量',conversion:'点击转化率（小数）'}
export function depthModel({data,results,context:ctx,files,pending,lx,ads,observation:o}){
 const coverage=sheetCoverage(data,results,ctx)
 const all=[...files,...pending],list=audit(files,pending),f=familyScores(all,o,ctx.asin),k=keywords(data,ctx),c=candidates(data,files,ctx)
 const metrics=compareLx(lx),cur=lx.find(r=>r.dataset==='conversion'),pre=lx.find(r=>r.dataset==='conversion_prior')
 const m=monthly(all,o,ctx.asin),seasons=season(m)
 const d=(data.D07||[]).filter(r=>r.source_code==='LX'&&r.report_level!=='MSKU'&&r.business_date&&num(r.ordered_units)).map(r=>[r.business_date,r.ordered_units,r.evidence_id]).sort((a,b)=>a[0].localeCompare(b[0]))
 const changes=eventWindows(data,d),ranks=transitions(all,ctx.asin)
 const enabled=ads?.campaigns||[],checked=enabled.filter(x=>x.detailComplete),dedicated=checked.filter(x=>x.exclusive)
 const sources=lx.flatMap(r=>r.metrics.map(([n,v,u])=>[r.id,r.label,r.start,r.end,r.scope,n,v,u]))
 const placements=[],edges=[],timeline=[],extras=[],rivals=[]
 for(const f of all){
  const title=f.assessment?.title||f.purpose?.title
  for(const v of f.facets?.records||[]){
   if(extras.length<25000)extras.push([f.id,v])
   if(v.placement&&/推荐专栏/.test(title)&&(!v.asin||v.asin===ctx.asin))
    placements.push([v.placement,v.period,v.end,rate(v.share,1),v.score,v.campaigns,v.keywords,'#'+f.id+(v.asin?'':' · 主体待核')])
   if(v.relation||v.relatedAsin)edges.push([v.sourceAsin,v.relatedAsin||v.asin,v.relation,v.firstSeen,v.lastSeen||v.seen,f.id])
   if(v.period&&[v.bsr,v.price,v.finalPrice,v.rating,v.organic,v.ad,v.buyBox,v.organicTraffic,v.adTraffic].some(num)){
    const row=[v.period,v.asin||'行内未标明',v.price,v.buyBox,v.finalPrice,v.bsr,v.rating,v.ratings,v.organic,v.ad,v.organicTraffic,v.adTraffic,f.id]
    if(v.asin&&v.asin!==ctx.asin&&!ctx.siblings.includes(v.asin))rivals.push(row)
    else timeline.push(row)
   }
  }
 }
 const tracks='日期|ASIN|价格|购物车价|到手价|大类BSR|评分|评分数|自然得分|广告得分|自然流量（原值）|广告流量（原值）|证据'
 const seasonHint=seasons.length>1&&seasons[0][5]===seasons[1][5]&&+seasons[0][0]+1===+seasons[1][0]?
  '相邻两年 7—9 月合计变化 '+fmtPct(diff(seasons[1][1],seasons[0][1]))+'。11 月放大倍数以当年 7—9 月月均销量为基准。':'需有完整 7—9 月及 11 月数据，基准为零时不算倍数。'
 const avg=metrics.find(x=>x.name==='件数转化率')
 const metric=n=>metrics.find(x=>x.name===n)
 const effect=avg&&metric('会话')&&metric('订购件数')?'会话变化 '+fmtPct(rate(metric('会话').rate,1))+'，件数转化率变化 '+fmt(avg.change)+' 个百分点。销量变化 '+fmtPct(rate(metric('订购件数').rate,1))+'。优先检查访客构成与促销日历。':'等待同一回执中两个完整且等长的相邻期间。'
 const ranges=metrics.length?pre.start+' 至 '+pre.end+'（#'+pre.id+'）对比 '+cur.start+' 至 '+cur.end+'（#'+cur.id+'）。':''
 const t=o?.traffic7
 const organic=t?[['仅自然',t[3]-t[5],t[0]-t[2]],['仅广告',t[3]-t[4],t[0]-t[1]],['两者共有',t[4]+t[5]-t[3],t[1]+t[2]-t[0]]]:[]
 const familyNote='SIF 观察值仅作结构比较。广告比例按广告得分 ÷ 自身总得分计算。摘要缺失的数值不补零。'
 const known=o?'截图 #'+o.id+' · '+o.observed+'。':''
 const proof=uniq([...files.map(f=>f.id),...pending.map(f=>f.id)]).length
 const panels={
  39:[panel('files','报表逐份核验','标准化记录与补充资料分开。目标表表示该资料原本希望回答的问题，列名匹配不等于具备完整指标。','证据|文件用途|当前归类|行数|目标表|已识别字段|可用范围及限制|文件|工作表',list),
   panel('receipts','领星取数凭证','按店铺、ASIN 和 SKU 区分。日记录仅用于观察，区间重叠时不累加。启用活动单独列在运营时光机。','证据|类型|开始|截止|对象|字段|数值|单位',sources)],
  40:[
   panel('compare','经营变化与策略复盘',ranges+effect+' 不能用同期变化证明广告增量。','指标|前期|本期|单位|差值|相对变化 %',metrics.map(x=>[x.name,round(x.prior),round(x.current),x.unit,round(x.change),x.rate==null?null:round(x.rate*100)])),
   panel('history','月度发展历史',known+'第三方预估单列，父子口径尚需原表确认。带提示月份不算同比。','月份|预估件数|销售额 $|均价 $|同比 %|提示|来源',m,{x:0,y:1,series:6}),
   panel('season','淡季基准与旺季放大',seasonHint+' 比较同市场需求后再判断产品是否衰退。','年度|7—9 月合计|月均|11 月销量|放大倍数|来源',seasons),
   panel('daily','领星逐日销量','仅展示本轮取回的逐日明细和证据编号。缺失日保留空白，不能将样本之和当成区间销量。','业务日|实际件数|证据',d,{x:0,y:1,daily:true}),
   panel('events','运营时间轴',known+'日期仅精确到阶段的观察不进入定量事件窗口。','发生阶段|来源|观察与核验方向',o?.events||[]),
   panel('windows','运营动作前后对照','按 D05 执行日分割，剔除当天。两侧每天都有领星销量才计算变化，需再控制节假日、库存与价格。','执行日|动作|窗口天数|前期覆盖天|后期覆盖天|前期件数|后期件数|变化 %|动作证据',changes),
   panel('ads','启用广告活动',ads?'领星 #'+ads.id+' · '+ads.start+' 至 '+ads.end+'。'+checked.length+' 个活动核实到商品关系，'+dedicated.length+' 个确认独占。下列为活动整体指标，禁止合算为本品支出。':'未取得已验明归属的广告活动回执。','活动名称|类型|归属范围|活动花费 $|销售额 $|曝光|点击|订单|活动 ID',enabled.map(x=>[x.name,x.type,x.exclusive?'独占':x.skuCoverage==='shared'?'共享':'待验证',x.spend,x.sales,x.impressions,x.clicks,x.orders,x.id])),
   panel('timeline','价格、排名与口碑联动','仅保留同一原表行中明确的价格类型、排名和流量单位。按 ASIN 搜索，时间顺序对照。',tracks,timeline.sort((a,b)=>a[0].localeCompare(b[0])))],
  41:[
   panel('family','父子体流量分工',known+familyNote,'子 ASIN|角色|总得分|样本占比 %|自然得分|广告得分|广告占自身 %|依据',f,{x:0,y:2}),
   panel('related','关联与搜索竞争交集','SIF '+c.s+' 个，卖家精灵 '+c.e+' 个。交集 '+(c.both+c.inside)+' 个，其中同父样本 '+c.inside+' 个。剩余 '+c.both+' 个优先核对用途和规格。互补商品另列，不能直接认作竞品。','ASIN|关系|SIF 价格 $|卖家精灵价格 $|品牌|大类 BSR|证据',c.rows),
   panel('structure','关联记录构成',known+'分母为关联记录。一个商品可以对应多个位置，记录占比不能换算成访客占比。','来源|关联记录|占比 %',o?.relation?[['免费关联',o.relation[1],rate(o.relation[1],o.relation[0])],['付费关联',o.relation[2],rate(o.relation[2],o.relation[0])]]:[]),
   panel('edges','关联路径与时间','需保留来源商品、目标商品、位置和时间，缺少方向时不推断流入或流出。','来源 ASIN|关联 ASIN|类型|首次|最近或观察日|证据',edges),
   panel('rivals','竞品历史行为','逐商品查看价格及排名，不以本次采集时间代替历史日期。需同一竞品多期数据才可复盘。',tracks,rivals.sort((a,b)=>a[0].localeCompare(b[0])))],
  42:[
   panel('keywords','关键词交叉覆盖','SIF '+k.s+' 词，卖家精灵 '+k.e+' 词，共同 '+k.both+' 词，合并 '+k.rows.length+' 词。各渠道观察窗口可能不同，排名分列保留。','关键词|覆盖|SIF 自然位|卖家精灵自然位|SIF SP|卖家精灵 SP|证据',k.rows),
   panel('changes','关键词生命周期','同来源、同一子体、同词且有两个明确观察日时比较最近两次自然位。缺少点击、投放和成交数据时不能判定广告带动自然成交。','来源及词|前期|排名|近期|排名|提升位数|状态|证据',ranks),
   panel('split','自然与广告覆盖变化',known+'仅当去重流量词为两类并集时成立。数量变化不能说明哪些词发生了迁移。','覆盖方式|上个 7 天|本次 7 天|净变化',organic.map(([x,a,b])=>[x,a,b,b-a])),
   panel('placement','推荐专栏结构',known+'仅在专栏自身分母内比较。截图仅转录完整可见行，不与其他时间段的悬浮提示混用。','专栏|起始|截止|流量占比 %|得分|活动数|广告词数|来源',[...(o?.placements||[]).map(([n,s,a,b])=>[n,null,null,rate(s,1),null,a,b,'截图 #'+o.id]),...placements])]
 }
 const ruleRows=[]
 function rule(tab,key,q,method,result,need,next){
  ruleRows.push(['X'+String(ruleRows.length+1).padStart(2,'0'),tab,key,q,method,result||'证据不足',need,next])
 }
 const pair=seasons.filter(x=>num(x[4])),baseline=pair.length>1&&pair[0][5]===pair[1][5]?pair.slice(0,2):[]
 rule(40,'F03 / F07','淡季基准走弱了吗？','同来源同层级比较完整 7—9 月合计',baseline.length?seasonHint:null,'D13 月份与商品层级、市场同期','核对同类需求与市占变化')
 rule(40,'F01 / F07','旺季反弹能力是否变弱？','11 月 ÷ 当年 7—9 月月均，区分相对放大和绝对销量',baseline.length?baseline.map(x=>x[0]+' 年 '+x[4]+' 倍').join('，'):null,'完整月及同类对照','相对倍数升高时仍须核对低基数效应')
 rule(40,'F07 / F08','销量变化是否伴随流量质量变化？','等长相邻期间分开比较会话和件数转化率',metrics.length?effect:null,'相同站点、子体、业务期间','先查低质量入口及季节效应')
 rule(40,'F07 / F12','历史动作是否值得复制？','事件前后同长度且逐日完整，比较利润和销量',changes.length?changes.filter(r=>num(r[7])).length+' 组完整销量窗口，增量利润待核':null,'D05 执行日、D25 利润和对照组','先复原活动日历，再做小范围验证')
 rule(40,'F10','能把活动支出归给本品吗？','仅对已核验且独占商品的活动认定范围',ads?enabled.length+' 个启用，'+dedicated.length+' 个确认独占':null,'广告组、投放商品、购买商品','共享活动拆到商品后再调预算')
 rule(40,'F06','评分跳升来自什么？','比对同日评价增量、共享评论组和合并记录',o?.events?.length?'截图有变化线索，原因未确认':null,'D01 变体时间、D17 评价组','排除合并影响再计算留评率')
 rule(41,'F02','流量集中在哪些子体？','按子体流量分值与同一分母份额排序',f.length?f[0][0]+' 最高，份额 '+fmtPct(f[0][3]):null,'D20 同期完整子体流量','优先核对主力子体库存和转化')
 rule(41,'F02 / F10','哪些子体有引流作用？','逐子体比较广告得分占比，再核实实际购买 ASIN',f.some(r=>num(r[6]))?'有流量结构观察，尚不能确认跨体成交':null,'D23 投放及购买商品配对','核对父体新增成交后再判断引流价值')
 rule(41,'F04','哪些是双渠道竞争候选？','取搜索竞争和关联集合交集，再隔离同父样本',c.s&&c.e?c.both+' 个候选，同父隔离 '+c.inside+' 个':null,'同用途、套装、价格及配送条件','按规格复筛，互补品转入商品投放观察')
 rule(41,'F11','哪些位置带来访问？','按关联类型与方向记录，再与点击匹配',o?.relation?o.relation[0]+' 条关联，未确认访客流向':null,'位置方向、时间与点击','优先尝试高相关的互补品位置')
 rule(41,'F04 / F07','竞品何时发生变化？','同商品多日价格、BSR 与口碑对照',rivals.length?rivals.length+' 条有时间的候选记录':null,'同一竞品连续快照','结合排名领先时间核对促销节奏')
 rule(42,'F05 / F09','哪些词值得优先复查？','两渠道词标准化去重，保留不同来源排名',k.s&&k.e?k.both+' 个共同词，合并 '+k.rows.length+' 词':null,'各来源日期与排名深度','对照共同词自然位与广告表现')
 rule(42,'F09 / F10','广告退出后自然位置能保留吗？','同词同渠道比较投放前后自然位，排除缺测',ranks.length?ranks.length+' 个词可比较自然位置':null,'停投日期、同口径排名和订单','核实退投后 7 天及 14 天的自然位')
 rule(42,'F11','覆盖结构是否改变？','自然词加广告词减去并集得到交集',organic.length?'双覆盖 '+organic[2][1]+' → '+organic[2][2]+' 词，条件推算':null,'去重规则、逐词记录','检查高流量词流失，避免用词数代替流量')
 rule(42,'F11','推荐入口集中吗？','同一期间内已确认的前两位份额相加',o?.placements?.length>=2?'截图前两位合计 '+fmtPct(rate(o.placements[0][1]+o.placements[1][1],1)):null,'专栏名称、期间、分母','观察核心专栏流失及替代位置')
 rule(42,'F10 / F11','专栏由哪些活动获得？','位置、活动 ID、广告词与期间同时配对',placements.length?placements.length+' 条位置记录，活动归属另核':null,'活动 ID 与专栏投放明细','识别重复覆盖，先核对费用归属')
 const keys=uniq(extras.flatMap(([,r])=>Object.keys(r)))
 if(extras.length)panels[39].push({id:'extra',title:'扩展业务字段',note:'按原表行保留，一行可以服务多个问题。原始单位未确认的字段仅供探索。单次展示最多 25,000 条。',head:['证据',...keys.map(k=>fieldLabels[k]||k)],rows:extras.map(([id,r])=>[id,...keys.map(k=>r[k])])})
 const counts={files:proof,standard:files.length,other:pending.length,lx:lx.length,candidates:c.both,inside:c.inside,words:k.rows.length,common:k.both,children:f.length,days:d.length,active:enabled.length,checked:checked.length,months:m.length}
 return {coverage,panels,counts,observation:o?{id:o.id,date:o.observed}:null,
  rules:panel('rules','扩展经营问题','沿用 133 个基础问题，扩展问题独立编号。观察和假设不计入固定表完成率。','编号|页面|对应板块|经营问题|计算与判定|当前证据能回答什么|仍需补充|建议',ruleRows)}
}
