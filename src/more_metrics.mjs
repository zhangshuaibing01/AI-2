import {evaluate} from './kc_model.mjs'
import {questionList} from './sheet_config.mjs'
const names=new Map(questionList.map(q=>[q[0],q[4]]))
const round=v=>Math.round(v*10000)/10000, num=Number.isFinite
const norm=x=>String(x??'').toLowerCase().trim().replace(/\s+/g,' ')
const sum=x=>x.reduce((a,b)=>a+b,0)
const days=(x,y)=>(Date.parse(x)-Date.parse(y))/86400000
const distinct=xs=>[...new Set(xs.filter(Boolean))]
export function computeMore(d,out,ctx,ads,lx){
 const rows=id=>(d[id]||[]).filter(x=>x.evidence_id&&!/冲突|待核|未通过|拒收|无效|失败|仅摘要|仅探索/.test(x.quality_status))
 function emit(source,win,object,kind='组合计算'){
  const ref=distinct(source.map(x=>x.evidence_id)).join(',')
  return (q,key,value,unit='',why='')=>{
   if(!ref||value==null||value===''||typeof value==='number'&&!num(value))return
   if(!names.get(q)?.includes(key))return
   out.push({analysis_run_id:ctx.runId,analysis_table_id:'F'+q.slice(0,2),question_id:q,metric_name:key,object_key:object,object_level:kind,detail_key:why,current_window:win,unit_currency:unit,value_numeric:num(value)?round(value):null,value_text:num(value)?'':String(value),evidence_id:ref,answer_status:'部分支持',value_basis:kind,rule_version:'证据计算 v2',reason:why})
  }
 }
 const words=rows('D03').filter(x=>x.raw_query),targets=rows('D03').filter(x=>x.competitor_asin)
 const match=new Set(targets.map(x=>x.competitor_asin))
 if(words.length){
  const add=emit(words,'当前适用范围',ctx.asin,'人工清单')
  add('09-01','适用词数',distinct(words.map(x=>x.normalized_query)).length,'词')
  if(words.every(x=>x.is_core))add('09-01','核心词数',words.filter(x=>x.is_core==='是').length,'词')
 }
 const rivals=rows('D12').filter(r=>r.specification&&r.source_code==='E02a'&&match.has(r.child_asin)&&!ctx.siblings?.includes(r.child_asin)&&r.child_asin!==ctx.asin)
 const unique=[...new Map(rivals.map(x=>[x.child_asin,x])).values()]
 if(unique.length){
  const add=emit([...unique,...targets],'同批关联展示 · 与人工竞品库交集','非全市场 · 子 ASIN','外部样本')
  add('03-01','扩展样本',unique.length,'个')
  add('04-01','可比类目',distinct(unique.map(r=>r.category_node)).join('、'),'','人工清单交集，需核对规格')
  const count=(key)=>{const m=new Map();for(const r of unique)if(norm(r[key]))m.set(norm(r[key]),1+(m.get(norm(r[key]))||0));return [...m].sort((a,b)=>b[1]-a[1])}
  const brands=count('brand_raw'),sellers=count('seller_name')
  add('04-04','未知品牌数',unique.filter(r=>!norm(r.brand_raw)).length,'个商品')
  for(const [b,c] of brands)add('04-04','品牌商品占比',c/unique.length,'比例',b)
  if(sellers.length){
   add('04-05','卖家覆盖数',sellers.length,'位')
   add('04-05','前三主卖家占比',sum(sellers.slice(0,3).map(x=>x[1]))/unique.length,'比例','BuyBox 卖家商品数 / 样本商品数')
   add('04-05','未知卖家数',unique.filter(x=>!norm(x.seller_name)).length,'个商品')
  }
 }
 const grid=rows('D12').filter(x=>x.source_code==='S05b'&&match.has(x.child_asin)&&x.purchase_badge&&!ctx.siblings?.includes(x.child_asin))
 if(grid.length)emit(grid,'竞争格局与人工竞品交集','外部样本')('05-04','榜单覆盖数',distinct(grid.map(x=>x.child_asin)).length,'个','具备子体月单量档位')
 const prices=rows('D08').filter(r=>r.source_code==='E-RAW'&&r.child_asin===ctx.asin&&r.offer_price>0).sort((a,b)=>a.business_date.localeCompare(b.business_date))
 const ratings=rows('D17').filter(r=>r.source_code==='E-RAW'&&r.child_asin===ctx.asin&&r.rating>0).sort((a,b)=>a.business_date.localeCompare(b.business_date))
 if(ratings.length){
  const last=ratings.at(-1),base=ratings.find(x=>days(last.business_date,x.business_date)===30)
  if(base)emit([base,last],base.business_date+' 至 '+last.business_date,ctx.asin,'页面评分')('06-03','星级差',last.rating-base.rating,'星','30 日变化，评分数不等同评论数')
 }
 const months=rows('D13').filter(r=>r.child_asin===ctx.asin&&r.model_id==='卖家精灵月估计'&&num(r.sales_volume)&&r.business_date).sort((a,b)=>a.business_date.localeCompare(b.business_date))
 const monthRows=lx.timePanels?.find(p=>p.id==='skuMonths')?.rows||[]
 for(const [start,end,u,,,id] of monthRows)if(num(u))emit([{evidence_id:id}],start+' 至 '+end,ctx.sku,'领星 MSKU')('07-06','月销量',u,'件')
 for(const x of months.slice(0,-1)){
  const y=months.find(v=>v.business_date.slice(5)===x.business_date.slice(5)&&+v.business_date.slice(0,4)===+x.business_date.slice(0,4)-1)
  if(y?.sales_volume>0)emit([x,y],x.business_date.slice(0,7)+' 同比',ctx.asin,'第三方月估计')('03-07','本品增幅',x.sales_volume/y.sales_volume-1,'比例','排除序列末月')
 }
 const weekly=rows('D10').filter(x=>x.volume_basis==='SIF 周搜索量'&&num(x.search_volume)).sort((a,b)=>a.business_date.localeCompare(b.business_date))
 for(const word of distinct(weekly.map(x=>x.query_raw))){
  const all=weekly.filter(x=>x.query_raw===word),w=all.slice(-8)
  if(w.length!==8||w.some((x,i)=>i&&days(x.business_date,w[i-1].business_date)!==7))continue
  const add=emit(w,w[0].business_date+' 至 '+w.at(-1).business_date,word,'SIF 周搜索量')
  const first=sum(w.slice(0,4).map(x=>x.search_volume)),second=sum(w.slice(4).map(x=>x.search_volume))
  add('05-02','有效周数',w.length,'周')
  add('05-02','两段搜索量',first+' → '+second,'次','相邻四周对照')
  if(first)add('05-02','需求增幅',second/first-1,'比例')
  add('03-03','趋势方向',second===first?'持平':second>first?'上升':'下降','','相邻四周搜索量')
  const start=w.findLastIndex((x,i)=>i>=2&&x.search_volume<w[i-1].search_volume&&w[i-1].search_volume>=w[i-2].search_volume)
  if(start>=0)add('03-09','搜索减速周',w[start].business_date,'周标签','近八周中最近一次由不降转降，不能据此认定旺季结束')
  for(const year of distinct(all.map(x=>x.business_date.slice(0,4)))){
   const yr=all.filter(x=>x.business_date.startsWith(year))
   if(yr.length<52||Date.parse(yr[0].business_date)>Date.parse(year+'-01-07')||Date.parse(yr.at(-1).business_date)<Date.parse(year+'-12-25')||yr.some((x,i)=>i&&days(x.business_date,yr[i-1].business_date)!==7))continue
   const peak=yr.reduce((a,b)=>a.search_volume>=b.search_volume?a:b)
   emit(yr,year,word,'单词周搜索')('03-06','峰值期',peak.business_date,'周标签','完整年度周标签峰值，仅该词')
  }
 }
 const queries=rows('D15').filter(r=>r.child_asin===ctx.asin&&r.source_code==='S03a'&&r.query_raw)
 const natural=queries.filter(x=>x.organic_rank>0&&x.business_date),sp=rows('D15').filter(x=>x.child_asin===ctx.asin&&x.rank_channel==='SP 常规'&&x.sp_position>0)
 const paid=new Set(sp.map(x=>norm(x.query_raw)))
 if(natural.length){
  const add=emit([...natural,...sp],'同批反查 · 不代表全市场',ctx.asin,'SIF 有位观测')
  add('09-02','自然有位词数',distinct(natural.map(x=>norm(x.query_raw))).length,'词')
  if(paid.size)add('09-04','双渠道词数',distinct(natural.map(x=>norm(x.query_raw)).filter(x=>paid.has(x))).length,'词','同批自然与 SP 均有记录，非同时曝光')
  for(const x of natural.filter(x=>words.some(w=>w.normalized_query===norm(x.query_raw)))){
   const f=emit([x],x.business_date,x.query_raw,'SIF 自然位')
   f('05-01','自然位证据',x.organic_rank,'位')
   f('05-11','自然位',x.organic_rank,'位')
  }
 }
 for(const x of sp)emit([x],x.business_date,x.query_raw,'SIF SP 观察')('09-03','最近观察位置',x.sp_position,'位')
 for(const x of rows('D14').filter(x=>x.currency_code==='USD'&&x.market_cpa>0&&['S-RAW','E-RAW'].includes(x.source_code)))emit([x],'原表窗口 · '+x.source_code,x.query_raw,'市场估计')('05-06','市场预估CPA',x.market_cpa,'USD','参考竞价，非本品实际 CPA')
 for(const x of rows('D14').filter(x=>x.query_raw&&['S-RAW','E-RAW'].includes(x.source_code))){
  const score=evaluate({click:x.top3_click_share,conversion:x.top3_conversion_share,top10:x.top10_traffic_share,list:[],m:{}},new Map(),ctx.asin,null)
  if(score.difficulty==null)continue
  const add=emit([x],'同一原表行 · '+x.source_code,x.query_raw,'竞争集中度')
  add('05-03','评分版本',score.partial?'简化 · 点击与转化 3:4':'完整 · 点击、转化、前十 3:4:3')
  add('05-03','竞争难度分',score.difficulty,'分','按同一行份额评分，不跨平台补数')
  add('05-03','难度等级',score.difficulty>=60?'较难':'集中压力较小','','不替代利润判断')
 }
 const daySales=rows('D07').filter(x=>x.source_code==='LX'&&x.report_level==='MSKU'&&num(x.ordered_units)).sort((a,b)=>a.business_date.localeCompare(b.business_date))
 const continuous=daySales.length===30&&daySales.every((x,i)=>!i||days(x.business_date,daySales[i-1].business_date)===1)
 if(continuous){
  const nums=daySales.map(x=>x.ordered_units),sorted=nums.slice().sort((a,b)=>a-b)
  const add=emit(daySales,daySales[0].business_date+' 至 '+daySales.at(-1).business_date,ctx.sku,'MSKU 原始日销')
  add('07-01','日销四分位距',sorted[22]-sorted[7],'件','上下半组中位数')
  const refs=nums.slice(0,21),lo=Math.min(...refs),hi=Math.max(...refs)
  const diff=nums.slice(21).map(x=>x<lo?-1:x>hi?1:0),first=diff.findIndex((v,i)=>v!==0&&v===diff[i+1])
  add('07-03','参考带上下限',lo+' – '+hi,'件','前 21 个自然日极值带，未剔除促销和断货，仅筛查')
  if(first>=0){
   let run=1
   while(diff[first+run]===diff[first])run++
   add('07-03','首次异常日',daySales[21+first].business_date,'','末七日连续两日同向越界起点')
   add('07-03','偏离方向',diff[first]<0?'低于参考带':'高于参考带')
   add('07-03','连续日数',run,'天')
   const rec=diff.findIndex((v,i)=>i>first&&v===0&&diff[i+1]===0)
   if(rec>=0)add('07-03','恢复日',daySales[21+rec].business_date)
   add('07-03','恢复状态',rec>=0?'连续两天回到范围':'未观察到连续两天恢复')
  }
  const latest=nums.slice(-7),earlier=nums.slice(-14,-7)
  add('07-01','基线方向',sum(latest)===sum(earlier)?'持平':sum(latest)>sum(earlier)?'上行':'下行','','末七日对前七日，含缺货影响')
  const anomalies=daySales.filter(x=>x.ordered_units===0)
  for(const x of anomalies){
   const same=rows('D27').find(v=>v.business_date===x.business_date&&v.available_units>0)
   if(same)emit([x,same],x.business_date,ctx.sku,'日销与库存对照')('07-10','可售与反证','销量为零，库存快照有 '+same.available_units+' 件，不能认定全天断货')
  }
  const daysWithPrice=prices.filter(x=>daySales.some(y=>x.business_date===y.business_date))
  for(let i=1;i<daysWithPrice.length;i++){
   const x=daysWithPrice[i],p=daysWithPrice[i-1]
   if(days(x.business_date,p.business_date)===1&&x.offer_price!==p.offer_price)emit([p,x],x.business_date,ctx.asin,'BuyBox 日快照')('08-06','购买条件变更时刻',x.business_date,'日','报价 '+p.offer_price+' → '+x.offer_price+' USD，非精确时分')
  }
 }
 for(const size of [7,30]){
  const pairs=lx.timePanels?.find(p=>p.id==='pairedPeriods')?.rows||[],x=pairs.find(v=>v[0]===size+'天本期'),y=pairs.find(v=>v[0]===size+'天前期')
  if(!x||!y||x[3]<=0||y[3]<=0||![x[5],y[5]].every(num))continue
  const add=emit([x,y].map(v=>({evidence_id:v[9]})),x[1]+' 至 '+x[2]+' 对前 '+size+' 天',ctx.asin,'领星 ASIN')
  add('11-01','近'+size+'天会话差',x[3]-y[3],'次')
  add('08-02','前后期样本量',y[3]+' → '+x[3],'会话')
  add('08-02','转化率差百分点',100*(x[5]/x[3]-y[5]/y[3]),'百分点','件数 / 会话，非去重订单转化率')
  const visit=(x[3]-y[3])*y[5]/y[3],eff=x[5]-y[5]-visit
  add('07-04','访问影响件数',visit,'件','固定前期每次会话件数')
  add('07-04','主导因素',Math.abs(visit)>Math.abs(eff)?'访问量':'每次会话件数','','未拆分下单率与每单件数')
  add('01-05','件数影响',x[5]-y[5],'件','访问 '+round(visit)+'，每次会话产出 '+round(eff)+'，仅作分解')
  if(num(x[7])&&num(y[7]))add('01-05','金额影响',x[7]-y[7],'USD','同一店铺 ASIN 销售额差')
  if(num(x[8])&&num(y[8]))add('10-11','新增广告费',x[8]-y[8],'USD','同期实际差额，不能替代增量试验')
  if(num(x[8])&&x[8]<y[8])add('11-07','总访问变化',x[3]-y[3],'会话','广告花费下降的同期观察，不代表因果')
 }
 for(const c of ads?.campaigns||[]){
  const r=rows('D21').find(x=>x.campaign_id===c.id&&x.evidence_id===String(ads.id))
  if(!r)continue
  Object.assign(r,{budget_amount:c.budget,budget_period:c.cycle||null,budget_status:c.over?'超预算':null})
  const add=emit([r],ads.start+' 至 '+ads.end,c.name,'启用活动整体 · 不跨层加总')
  if(c.clicks>0&&num(c.orders))add('10-04','广告点击转化率',c.orders/c.clicks,'比例')
  if(c.orders>0&&num(c.spend))add('10-05','实际CPA',c.spend/c.orders,'USD')
  if(c.sales>0&&num(c.spend))add('10-05','实际ACOS',c.spend/c.sales,'比例')
  if(num(c.orders)&&num(c.sales))add('10-02','归因订单与销售额',c.orders+' 单 · '+c.sales+' USD')
  if(c.exclusive&&num(c.spend))add('10-01','可归属花费',c.spend,'USD','仅独占活动')
  for(const g of c.detail||[]){
   const scope=g.exclusive?'独占':g.shared?'共享':'未拆分'
   d.D21.push({...r,entity_level:'广告组',ad_group_id:g.id,budget_amount:null,budget_period:null,budget_status:null,base_bid:g.bid,...(g.exclusive?{advertised_sku:ctx.sku}:{})})
   ;(d.D22??=[]).push({store_id:ctx.store,marketplace:'US',source_code:'LX',source_locator:'广告组',currency_code:'USD',profile_id:r.profile_id,ad_type:r.ad_type,evidence_id:r.evidence_id,campaign_id:c.id,ad_group_id:g.id,report_level:'广告组 · '+scope,attribution_scope:'不可与活动或搜索词加总',quality_status:'部分',period_start:ads.start,period_end:ads.end,impressions:g.impressions,clicks:g.clicks,spend:g.spend,attributed_sales:g.sales,attributed_orders:g.orders})
   add('10-01','启用组清单',g.id,'',scope)
   if(c.spend>0&&num(g.spend))add('10-03','组花费占比',g.spend/c.spend,'比例',g.id)
   if(num(g.bid))add('10-07','原竞价',g.bid,'USD',g.id+' · 快照基础出价')
   if(g.clicks>0&&num(g.spend))add('10-07','实际点击成本',g.spend/g.clicks,'USD',g.id)
  }
 }
 for(const r of rows('D22').filter(x=>x.report_level==='搜索词 · SKU 独享'&&x.customer_search_term&&x.seller_sku===ctx.sku)){
  ;(d.D19??=[]).push({store_id:ctx.store,marketplace:'US',child_asin:ctx.asin,seller_sku:ctx.sku,evidence_id:r.evidence_id,source_code:'LX',source_locator:'广告组 '+r.ad_group_id,period_start:r.period_start,period_end:r.period_end,currency_code:r.currency_code,quality_status:'部分',scope_type:'独享广告组搜索词',traffic_source:'广告',search_query:r.customer_search_term,clicks:r.clicks,impressions:r.impressions,purchases:r.attributed_orders,channel_units:r.attributed_units,channel_sales:r.attributed_sales,organic_flag:'否'})
 }
 const traffic=rows('D20').filter(x=>x.source_code==='S-RAW'&&x.channel==='全部'&&num(x.reported_share))
 for(const x of traffic)emit([x],'原表变体窗口',x.child_asin,'变体流量份额')('02-05','可验证渠道','SIF 变体总流量占比 '+round(100*x.reported_share)+'%','','得分占比不代表销量占比')
 const related=rows('D20').filter(x=>x.referring_asin)
 if(related.length)emit(related,'关联展示样本',ctx.asin,'外部观察')('11-05','关联来源',distinct(related.map(x=>x.referring_asin)).length,'个商品','关联展示不等于引流会话')
 const chan=rows('D20').filter(x=>x.time_grain==='日'&&x.child_asin===ctx.asin&&num(x.traffic_score))
 for(const name of distinct(chan.map(x=>x.channel))){
  const w=chan.filter(x=>x.channel===name).sort((a,b)=>a.business_date.localeCompare(b.business_date)).slice(-14)
  if(name==='SP(推荐)流量'&&w.length){
   const last=w.at(-1).business_date,n=w.filter(x=>days(last,x.business_date)<14).length
   emit(w,last+' 截止前 14 日',name,'SIF 明细')('11-05','明细覆盖',n+' / 14 日','','有缺日不计算两周总量差')
  }
  if(w.length!==14||!w.every((x,i)=>!i||days(x.business_date,w[i-1].business_date)===1))continue
  const add=emit(w,w[0].business_date+' 至 '+w.at(-1).business_date,name,'SIF 相邻七日')
  if(w.every(x=>num(x.reported_share)))add('11-03','份额差百分点',100*(sum(w.slice(7).map(x=>x.reported_share))-sum(w.slice(0,7).map(x=>x.reported_share)))/7,'百分点','日份额均值差')
  if(name==='SP(推荐)流量')add('11-05','推荐总量变化',sum(w.slice(7).map(x=>x.traffic_score))-sum(w.slice(0,7).map(x=>x.traffic_score)),'得分','仅 SP 推荐')
 }
 const variant=rows('D13').filter(x=>x.model_id==='卖家精灵变体对比')
 const labels=distinct(variant.map(x=>x.business_date)).sort().slice(-2)
 if(labels.length===2&&days(labels[1],labels[0])<=31){
  const pairs=[]
  for(const key of distinct(variant.map(x=>x.child_asin))){
   const [a,b]=labels.map(date=>variant.find(x=>x.child_asin===key&&x.business_date===date))
   if(a&&b)pairs.push({key,change:b.sales_volume-a.sales_volume,rows:[a,b]})
  }
  pairs.sort((a,b)=>b.change-a.change)
  for(const [i,p] of pairs.entries()){
   const add=emit(p.rows,labels.join(' → '),p.key,'变体月估计')
   add('07-07','子体件数差',p.change,'件','仅连续两月有观测的子体')
   if(pairs.length>1)add('07-07','增减贡献排序',i+1,'名','仅可比变体，非父体全量')
  }
 }
 for(const x of rows('D25').filter(r=>r.settlement_status==='ASIN360 结算利润'&&!['结算销售额','结算毛利'].includes(r.fee_type)&&num(r.signed_amount))){
  const add=emit([x],x.period_start+' 至 '+x.period_end,x.fee_type,'结算费用汇总')
  add('12-03','费项计入状态','领星已列示 '+x.signed_amount+' USD','','非逐笔流水，不重复扣减')
 }
 const costs=rows('D22').filter(x=>x.report_level?.startsWith('搜索词')&&x.customer_search_term&&x.ad_group_id&&num(x.spend))
 const groups=new Map()
 for(const x of costs){
  const key=norm(x.customer_search_term)
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(x)
 }
 for(const [q,rs] of groups){
  const g=distinct(rs.map(x=>x.ad_group_id))
  if(g.length<2||distinct(rs.map(x=>x.batch_id)).length!==1)continue
  const add=emit(rs,rs[0].period_start+' 至 '+rs[0].period_end,q,'广告组交集')
  add('10-10','重叠意图',q,'','完全相同搜索词，不合并近义词')
  add('10-10','重叠范围花费',sum(rs.map(x=>x.spend)),'USD','组级合计，含共享组，不能计作单 SKU 花费')
 }
 const snap=rows('D27').find(x=>x.inventory_as_of&&num(x.available_units))
 if(snap&&continuous&&days(snap.inventory_as_of.slice(0,10),daySales.at(-1).business_date)>=0&&days(snap.inventory_as_of.slice(0,10),daySales.at(-1).business_date)<=3){
  const add=emit([snap,...daySales],daySales.at(-1).business_date+' 截止，库存 '+snap.inventory_as_of.slice(0,10),ctx.sku,'销量压力测试')
  for(const k of [7,30]){
   const avg=sum(daySales.slice(-k).map(x=>x.ordered_units))/k
   if(avg>0)add('13-03','可售天数',snap.available_units/avg,'天','静态近 '+k+' 日速度，不含在途，未校正缺货和季节')
  }
 }
}
