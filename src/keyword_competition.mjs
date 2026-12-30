import {keywordObservations} from './p02_keyword_ranks.mjs'
import {summarize} from './keyword_performance.mjs'
import {evaluate,scenario,fourWeeks} from './kc_model.mjs'
const pending='待接入数据'
import {icAll,icOne,icParse} from './integration_core.mjs'
import {filterApplicable} from './keyword_scope.mjs'
import {loadParentKeywords} from './p05_parent_keywords.mjs'
import {comparisonRows,keywordStats} from './market_competition.mjs'
import {estimate} from './unit_profit.mjs'

const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null
const usd=n=>Number.isFinite(n)?'$'+n.toFixed(2):pending
const percent=n=>Number.isFinite(n)?(100*n).toFixed(1)+'%':pending
const share=v=>typeof v==='string'&&/^\d+(\.\d+)?%$/.test(v)&&parseFloat(v)<=100?parseFloat(v)/100:num(v)!==null&&v<=1?v:null
const count=(list,key)=>list.some(p=>p[key]!=null)?list.filter(p=>p[key]>0).length:pending
export function competitionRecord(fields,cap,cpa){
 const list=[],ids=new Set()
 for(const p of Array.isArray(fields?.top_competitors)?fields.top_competitors:[]){
  if(!/^[A-Z0-9]{10}$/.test(p?.asin)||ids.has(p.asin))continue
  ids.add(p.asin)
  list.push({asin:p.asin,price:num(p.price),rating:num(p.rating),reviews:num(p.review_count),orders:p.monthly_orders,age:num(p.listed_age_days),raw:num(p.total_share),total:share(p.total_share),natural:share(p.organic_share),sp:share(p.sp_share)})
 }
 list.sort((a,b)=>(b.raw??b.total??-1)-(a.raw??a.total??-1))
 const verified=list.every(p=>p.total!==null)&&list.reduce((s,p)=>s+p.total,0)<=1.001
 if(!verified)for(const p of list)p.total=null
 const top=list.slice(0,10),sum=top.reduce((s,p)=>s+p.total,0)
 const top10=top.length===10&&top.every(p=>p.total!==null)&&sum<=1.001?Math.min(sum,1):null
 const net=Number.isFinite(cap)&&num(cpa)>0?cap-cpa:null
 return {list,top10,net,roi:net===null?null:net/cpa}
}

export async function keywordCompetition({db,owner,a,products,e,stamp,nonce,urlFor}){
 const scope={connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:a.parent_asin||a.asin,sku:a.parent_asin?'':a.sku}
 const words=await filterApplicable(db,owner,a,await loadParentKeywords(db,owner,scope))
 const link='<a class="ba-link" href="/workspace?tab=17&amp;item='+encodeURIComponent(a.id)+'">维护与更新关键词 →</a>'
 if(!words.length)return '<section><h2>暂无适用关键词 · 待接入数据</h2><p>在父体关键词库添加关键词，并确认当前子体的适用范围。</p>'+link+'</section>'
 const saved=await icOne(db,"SELECT payload FROM ops_journal WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? AND item='unit-profit' ORDER BY revision DESC LIMIT 1",owner,a.id,a.generation,a.sku)
 const input=icParse(saved?.payload,{})?.inputs
 const result=input?estimate(input):null
 const cap=Number.isFinite(result?.acos)&&input.sale>0?Number((input.sale*result.acos/100).toFixed(8)):null
 const {history,available}=await comparisonRows({db,owner,a,products})
 const profiles=new Map(available.map(r=>[r.asin,r.current]))
 const observed=await keywordObservations({db,owner,member:a,scope:{...scope,asin:a.asin,sku:a.sku},product:{parentAsin:a.parent_asin}})
 const ranks=new Map(summarize(observed.words,observed.latest?.attempted_at).rows.map(x=>[x.id,x]))
 const tools=new Map()
 for(const t of await icAll(db,"SELECT keyword_id,tool,fields,fetched,state FROM kw_tool_values WHERE owner_id=? AND keyword_id IN (SELECT value FROM json_each(?)) AND tool IN ('market_get_keyword_competition','market_assess_keyword_promotion')",owner,JSON.stringify(words.map(w=>w.id)))){
  tools.set(t.keyword_id+t.tool,{...icParse(t.fields,{}),at:t.fetched,status:t.state})
 }
 const data=words.map(w=>{
  const k=keywordStats([w],history)
  const c=tools.get(w.id+'market_get_keyword_competition'),p=tools.get(w.id+'market_assess_keyword_promotion')
  const m=icParse(w.metrics_json,{})||{}
  const dates=p?.['weekly_data.dates'],series=p?.['weekly_data.cpc_fixed_exact']??p?.['weekly_data.cpc']
  const i=Array.isArray(dates)?dates.indexOf(m.period):-1
  const cpc=p?.status!=='未取得数据'&&i>=0&&Array.isArray(series)?num(series[i]):null
  const cpa=w.market_status==='error'||p?.status==='未取得数据'?null:num(m.cpa)
  const {natural,sp}=ranks.get(w.id)||{}
  const trend=fourWeeks(icParse(w.history_json,[]),k.date)
  const r={natural,sp,trend,word:w.keyword,date:k.date,...k.terms[0],m,cpa,cpc,c,p,at:w.fetched_at,failed:w.market_status==='error'||w.history_status==='error'||c?.status==='未取得数据'||p?.status==='未取得数据',...competitionRecord(c?.status==='未取得数据'?null:c,cap,cpa)}
  for(const item of r.list){
   const v=profiles.get(item.asin)
   item.profile={price:item.price>0?item.price:v?.price,rating:item.rating>0&&item.rating<=5?item.rating:v?.rating,reviews:item.reviews??v?.reviews,brand:v?.brand}
  }
  const week=c?.['query_context.data_window.week_start']
  const aligned=week&&week===r.date
  if(aligned){
   r.click??=share(c['market_structure.top3_click_share'])
   r.conversion??=share(c['market_structure.top3_conversion_share'])
  }
  const score=evaluate({...r,click:r.failed?null:r.click,top10:aligned?r.top10:null},profiles,a.asin,input?.sale)
  const mismatch=cpa!==null&&(!k.date||!m.period||m.period!==k.date)
  const decision=r.failed||mismatch?'待核对':cap!==null&&cap<=0?'暂缓':r.roi===null||score.difficulty===null?'待接入数据':r.roi<0?'暂缓':score.pos>0&&score.pos<=10?'防守候选':'测试候选'
  return {...r,...score,decision,mismatch}
 }).sort((a,b)=>(b.volume??-1)-(a.volume??-1))
 const valid=data.filter(r=>r.roi!==null&&!r.failed&&!r.mismatch),n=valid.length
 const stats=[['适用关键词',words.length],['有竞争榜',data.filter(r=>r.list.length).length],['单件广告前利润',usd(cap)],['预估正回报 / 可测算',valid.filter(r=>r.roi>0).length+' / '+n]]
 const rank=x=>x?.has?e(String(x.rank))+' · '+e(x.date||pending):x?.valid?'未观测到排名':pending
 const time=t=>t?e(stamp(t)):pending
 const matrix=['低难度 · 正回报','高难度 · 正回报','低难度 · 非正回报','高难度 · 非正回报']
 const quadrant=r=>r.failed||r.mismatch||r.difficulty===null||r.roi===null?-1:Number(r.difficulty>=60)+2*Number(r.roi<=0)
 const rows=data.map((r,index)=>{
  const cells=r.list.map(p=>{
   const v=p.profile
   return '<tr><td>'+e(p.asin)+(p.asin===a.asin?' · 本品':'')+'</td><td>'+percent(p.total)+'</td><td>'+percent(p.natural)+'</td><td>'+percent(p.sp)+'</td><td>'+e(v?.brand||pending)+'</td><td>'+usd(v?.price)+'</td><td>'+e(v?.rating??pending)+'</td><td>'+e(v?.reviews??pending)+'</td><td>'+e(String(p.orders??pending))+'</td><td>'+(p.age??pending)+'</td></tr>'
  }).join('')
  const details=cells?'<div class="kc-scroll"><table><thead><tr><th>ASIN</th><th>总流量份额</th><th>自然份额</th><th>SP 份额</th><th>品牌</th><th>售价</th><th>评分</th><th>评论数</th><th>月订单</th><th>上架天数</th></tr></thead><tbody>'+cells+'</tbody></table></div>':'<p>待接入数据 · 暂无有效竞争榜，可在关键词库选中该词更新。</p>'
  const tone=r.roi===null?'':r.roi>0?'up':r.roi<0?'down':''
  const facts=items=>'<dl>'+items.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+(v??pending)+'</dd></div>').join('')+'</dl>'
  const reason=r.failed?'本次采集不完整，先更新关键词。':r.mismatch?'搜索与推广周不一致，请先核对统计周期。':cap===null?'请在商品档案补齐单件成本和售价。':cap<=0?'单件广告前利润不足，先复核售价与成本。':r.roi===null?'缺少有效的精准匹配 CPA。':r.difficulty===null?'需要同周前三点击与转化份额。':r.roi<0?'预计单件亏损 '+usd(-r.net)+'，优先改善转化或降低获客成本。':r.decision==='防守候选'?'本品已进入自然前十，先核查付费订单是否替代自然订单。':r.difficulty>=60?'头部集中度高，先核实产品差异和可承受亏损。':'先小额测试，按本品搜索词实际 CPA 复核。'
  return `<tbody data-kc="${index}" data-roi="${r.roi??''}" data-volume="${r.volume??''}" data-top="${r.top10??''}" data-difficulty="${r.difficulty??''}" data-strength="${r.strength??''}" data-cpa="${r.cpa??''}" data-q="${quadrant(r)}" data-decision="${r.decision}">
  <tr><td><button type="button" aria-expanded="false" aria-controls="kc-d-${index}">${e(r.word)}</button><small>${e(r.date||pending)}${r.failed?' · 更新未完成':r.mismatch?' · 跨周':''}</small></td>
  <td>${r.decision}</td><td>${r.volume??pending}</td>
  <td>${r.difficulty===null?pending:r.difficulty+' / 100'}<small>${r.difficulty===null?'缺集中度':(r.difficulty>=60?'较高':'较低')+(r.partial?' · 两项参考':'')}</small></td>
  <td>${r.strength===null?pending:r.strength+' / 100'}<small>价格与排名分项</small></td>
  <td>${usd(r.cpa)}<small>市场预估 / 单</small></td><td class="${tone}">${percent(r.roi)}</td>
  <td class="total">${pending}</td><td class="combined">${pending}</td></tr>
  <tr hidden id="kc-d-${index}"><td colspan="9"><article>
  <h3>${e(r.word)} · ${r.decision}</h3><p class="advice">${reason}</p>
  <h4>市场需求与竞争格局</h4>
  ${facts([['竞争榜统计周',e(String(r.c?.['query_context.data_window.week_start']??pending))],['市场可见 ASIN',num(r.c?.['market_structure.visible_asin_count'])],['SIF 预估月搜索量',num(r.c?.['demand_snapshot.est_monthly_volume'])],['SIF 集中度',new Map([['low','低'],['medium','中'],['high','高']]).get(r.c?.['market_structure.concentration_level'])||pending],['近四周搜索量',r.trend?.total],['较前四周',percent(r.trend?.growth)],['前三点击占比',percent(r.click)],['前三转化占比',percent(r.conversion)],['成交集中差',r.gap===null?pending:(100*r.gap).toFixed(1)+' 个百分点'],['前十流量份额',percent(r.top10)],['榜内 ASIN',r.list.length||pending],['自然 / SP 商品数',count(r.list,'natural')+' / '+count(r.list,'sp')]])}
  <h4>本品竞争能力</h4>
  ${facts([['自然排名',rank(r.natural)],['SP 排名',rank(r.sp)],['本品档案售价',usd(input?.sale)],['前十竞品售价中位数',usd(r.price)],['评分中位数',r.ratings],['评论数中位数',r.reviews],['价格分 · '+r.coverage+' 个有效竞品',r.priceScore],['排名分',r.rankScore],['完整八维竞争力',pending]])}
  <small>相关性、本品词级转化、口碑、销量及差异化尚未齐备。分项分数不代表成功概率。</small>
  <details><summary>流量份额榜 · ${r.list.length} 个 ASIN</summary>${details}</details>
  <h4>广告竞争与保本线</h4>
  ${facts([['市场 CPC',usd(r.cpc)],['市场点击转化率',percent(r.cvr)],['预估 CPA',usd(r.cpa)],['每单净贡献',usd(r.net)],['保本 CPA',cap>0?usd(cap):cap===null?pending:'无正预算'],['保本 ACOS',cap>0?percent(cap/input.sale):pending],['按市场转化率保本 CPC',usd(cap>0&&r.cvr>0?cap*r.cvr:null)],['按市场 CPC 所需转化率',percent(cap>0&&r.cpc>0?r.cpc/cap:null)],['本品搜索词实际 CPA',pending]])}
  <h4>竞争投入成本与综合回报率试算</h4>
  <small>仅本次页面有效，金额为美元。每单一件，填写剔除订单转移后的增量。未产生的费用请填 0。试算不修改广告。</small>
  <div class="inputs">${['投入天数','日增广告单','额外促销总费','维持天数','日增自然单','每日维持费','试算 CPA（可替换市场值）','试算单件广告前利润'].map((label,i)=>`<label>${label}<input type="number" min="${i===0||i===3?1:i===7?-10000000:0}" max="${i===0||i===3?3650:10000000}" step="${i===0||i===3?1:'any'}" placeholder="${i===6&&r.cpa>0?usd(r.cpa):i===7&&cap!==null?usd(cap):'待填写'}"></label>`).join('')}</div>
  <p class="result" aria-live="polite">待接入数据 · 请补齐试算参数。</p>
  <details><summary>生成任务草稿</summary><p class="draft"></p><a class="ba-link" href="${urlFor(10)}">前往运营任务与复盘 →</a></details>
  <small>榜单采集 ${time(r.c?.at)}　推广周起始 ${e(r.m.period||pending)}　推广采集 ${time(r.at)}　CPC 采集 ${time(r.p?.at)}</small>
  </article></td></tr></tbody>`
 }).join('')
 return `<style>
 .kc{min-width:0;container-type:inline-size}.kc .facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(165px,100%),1fr));gap:10px;margin:14px 0}
 .kc .facts div{background:#f1f7f8;padding:14px;border-radius:10px;color:#516a77}.kc strong{display:block;color:#123e4c;font-size:23px}
 .kc .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.kc .row>*{max-width:100%;min-width:0}
 .kc .kc-scroll{overflow:auto;max-height:660px;margin:14px 0}.kc table{border-collapse:separate;border-spacing:0;width:100%;font-variant-numeric:tabular-nums}
 .kc th,.kc td{text-align:right;padding:12px 10px;white-space:nowrap;border-bottom:1px solid #e4ebef;font-size:14px}
 .kc th{background:#eff5f7;position:sticky;top:0;z-index:2}.kc td:first-child,.kc th:first-child{text-align:left}
 .kc [data-kc]>tr:first-child>td:first-child{position:sticky;left:0;background:white;z-index:1}
 .kc button[aria-controls]{white-space:normal;overflow-wrap:anywhere;text-align:left;width:clamp(120px,21cqw,265px);background:none;color:#08776f;padding:4px 0;border:none;font-weight:600}
 .kc button[aria-expanded=false]:before{content:'▸ '}.kc button[aria-expanded=true]:before{content:'▾ '}
 .kc small{display:block;font-size:12px;color:#647885}.kc td[colspan]{background:#f6fafb}.kc .up{color:#08776f}.kc .down{color:#b54132}.kc [hidden]{display:none}
 .kc small{color:#53687a;font-size:13px}.kc td[colspan]{white-space:normal;text-align:left;padding:0}
 .kc article{width:min(940px,92cqw);padding:16px;box-sizing:border-box;position:sticky;left:0;overflow-wrap:anywhere}
 .kc .kc-scroll{max-width:100%}.kc article .kc-scroll{max-height:360px}
 .kc dl,.kc .inputs,.kc .matrix{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,175px),1fr));gap:10px}
 .kc dl div,.kc .matrix button{background:white;border:1px solid #d8e4e9;border-radius:10px;padding:10px;color:#214057;text-align:left}
 .kc .matrix button[aria-pressed=true]{background:#08675e;color:white}
 .kc dt,.kc label{font-size:14px;color:#465e70}.kc dd{margin:5px 0 0;font-weight:600}
 .kc :is(button,input,select,summary){min-height:44px;max-width:100%;font-size:16px;cursor:pointer}
 .kc input{width:100%;box-sizing:border-box;cursor:text}.kc .row input{max-width:260px}
 .kc .advice,.kc .result{background:#e2f3ef;color:#11564f;padding:12px;border-radius:8px}
 .kc summary{line-height:44px;color:#08675e}.kc h4{margin:20px 0 8px}.kc .matrix{grid-template-columns:repeat(2,minmax(0,1fr));margin:12px 0}
 </style><section class="kc" id="kc"><div class="row"><h2 style="margin-right:auto">竞争与回报</h2><a href="${urlFor(34)}">查看与更新本品排名</a>${link}</div>
 <div class="facts">${stats.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')}</div>
 <details><summary>竞争难度 × 广告直接预估回报率 · 点击筛选</summary>
 <div class="matrix">${matrix.map((label,i)=>`<button type="button" aria-pressed="false">${label}　${data.filter(r=>quadrant(r)===i).length} 词</button>`).join('')}</div>
 <small>跨周、更新失败或缺少指标的 ${data.filter(r=>quadrant(r)<0).length} 个词未分组。再次点击取消。</small></details>
 <div class="row"><input type="search" placeholder="搜索关键词" aria-label="搜索关键词"><select aria-label="排序"><option value="volume">周搜索量 ↓</option><option value="difficulty">竞争难度 ↓</option><option value="strength">本品分项 ↓</option><option value="roi">直接预估回报率 ↓</option><option value="top">前十流量份额 ↓</option></select><select aria-label="建议"><option value="">全部建议</option>${[...new Set(data.map(r=>r.decision))].map(x=>`<option>${x}</option>`).join('')}</select><output>${data.length} 个词</output></div>
 <p>展开关键词查看依据和试算。实际词级花费、可归因的增量订单及维持费用缺失时，综合回报率显示待接入数据。</p>
 <div class="kc-scroll"><table id="kc-table"><thead><tr><th>关键词 / 搜索周起始日</th><th>初筛建议</th><th>周搜索量</th><th>竞争难度</th><th>本品竞争能力</th><th>预估 CPA</th><th>直接预估回报率</th><th>竞争投入成本</th><th>综合竞争回报率</th></tr></thead>${rows}</table></div>
 <details><summary>数据来源与计算规则</summary>
 <p>SIF 榜单首批最多 20 个商品，按总份额降序去重，自然和 SP 可重叠。价格、评分、评论优先使用榜单，缺项补充已匹配竞品资料。总份额合计异常时不展示百分比。周指标按各词最近记录，榜单采集时间不等于统计周。</p>
 <p>难度为集中度参考分，前三点击占 30%、前三转化占 40%、前十流量占 30%，前十份额缺失、异常或跨周时仅按同周点击和转化 3:4 折算并标注两项参考。60 分起列为较高。本品价格分为售价高于本品的样本比例，同价计一半，至少 3 个有效对手。自然前 3、10、20、50 及更后分别计 100、85、65、40、20 分。按价格 15、排名 5 的权重折算分项，完整评分仍待接入数据。</p>
 <p>直接预估回报率＝（单件广告前利润 − SIF 精准匹配 CPA）÷ CPA。试算总投入＝投入天数 × 日增广告单 × CPA ＋ 额外促销费 ＋ 维持天数 × 每日维持费。综合 ROI＝（广告及自然增量总单数 × 单件广告前利润 − 总投入）÷ 总投入。回本天数从维持期开始计算。试算不保证排名提升。</p></details>
 </section><script nonce="${nonce}">
 (()=>{
 const calc=${scenario.toString()},cap=${JSON.stringify(cap)}
 const box=document.getElementById('kc'),table=document.getElementById('kc-table'),groups=Array.from(table.tBodies),input=box.querySelector('input'),[order,decision]=box.querySelectorAll('select')
 const money=v=>Number.isFinite(v)?'$'+v.toFixed(2):'待接入数据',pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+'%':'待接入数据'
 for(const group of groups){
  const b=group.querySelector('button[aria-controls]'),row=group.rows[1],fields=Array.from(row.querySelectorAll('input'))
  b.onclick=()=>{row.hidden=!row.hidden;b.setAttribute('aria-expanded',String(!row.hidden))}
  function update(){
   const vs=fields.map(x=>x.value!==''&&x.checkValidity()?x.valueAsNumber:null)
   const cpa=fields[6].value===''&&!fields[6].validity.badInput?Number(group.dataset.cpa):vs[6]
   const margin=fields[7].value===''&&!fields[7].validity.badInput?cap:vs[7]
   const v=calc(margin,cpa,vs)
   const recovery=v.recovery==null?'暂无回本依据':v.recovery>vs[3]?'维持期内未回本':v.recovery+' 天'
   group.querySelector('.total').textContent=v.cost!=null?'试算 '+money(v.cost):'待接入数据'
   group.querySelector('.combined').textContent=v.roi!=null?'试算 '+pct(v.roi):'待接入数据'
   row.querySelector('.result').textContent=fields.some(f=>!f.checkValidity())?'请检查输入范围，天数需为正整数。':'日预算 '+money(v.daily)+' · 阶段广告费 '+money(v.budget)+' · 总投入 '+money(v.cost)+' · 增量净利润 '+money(v.net)+' · 综合 ROI '+pct(v.roi)+' · '+recovery+(v.threshold!=null?' · 日增自然单保本线 '+v.threshold.toFixed(2):'')+(margin===null?' · 请补齐单件广告前利润':'')
   row.querySelector('.draft').textContent=b.textContent+' ｜ '+group.dataset.decision+' ｜ '+row.querySelector('.advice').textContent+' 核对搜索词花费、增量订单及自然排名。试算预算 '+money(v.cost)+'，综合 ROI '+pct(v.roi)+'。若实际 CPA 超过保本线且排名无改善，暂停追加预算并复盘。'
  }
  fields.forEach(f=>f.oninput=update)
  update()
 }
 let q=-1
 function filter(){let n=0;for(const g of groups){g.hidden=(q!==-1&&Number(g.dataset.q)!==q)||(decision.value&&g.dataset.decision!==decision.value)||!g.querySelector('button[aria-controls]').textContent.toLowerCase().includes(input.value.trim().toLowerCase());if(!g.hidden)n++}box.querySelector('output').textContent=n+' 个词'}
 input.oninput=decision.onchange=filter
 const buttons=box.querySelectorAll('.matrix button')
 buttons.forEach((button,i)=>button.onclick=()=>{q=q===i?-1:i;buttons.forEach((x,j)=>x.setAttribute('aria-pressed',String(q===j)));filter()})
 order.onchange=()=>{const value=g=>g.dataset[order.value]===''?-Infinity:Number(g.dataset[order.value]);groups.sort((a,b)=>value(b)-value(a)).forEach(g=>table.append(g))}
 })()</script>`
}
