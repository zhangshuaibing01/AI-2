import {icAll,icOne,icParse} from './integration_core.mjs'
import {filterApplicable} from './keyword_scope.mjs'
import {loadParentKeywords} from './p05_parent_keywords.mjs'
import {comparisonRows,keywordStats} from './market_competition.mjs'
import {estimate} from './unit_profit.mjs'

const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null
const usd=n=>Number.isFinite(n)?'$'+n.toFixed(2):'—'
const percent=n=>Number.isFinite(n)?(100*n).toFixed(1)+'%':'—'
const share=v=>typeof v==='string'&&/^\d+(\.\d+)?%$/.test(v)&&parseFloat(v)<=100?parseFloat(v)/100:num(v)!==null&&v<=1?v:null
const count=(list,key)=>list.some(p=>p[key]!=null)?list.filter(p=>p[key]>0).length:'—'
export function competitionRecord(fields,cap,cpa){
 const list=[],ids=new Set()
 for(const p of Array.isArray(fields?.top_competitors)?fields.top_competitors:[]){
  if(!/^[A-Z0-9]{10}$/.test(p?.asin)||ids.has(p.asin))continue
  ids.add(p.asin)
  list.push({asin:p.asin,total:share(p.total_share),natural:share(p.organic_share),sp:share(p.sp_share)})
 }
 list.sort((a,b)=>(b.total??-1)-(a.total??-1))
 const top=list.slice(0,10),sum=top.reduce((s,p)=>s+p.total,0)
 const top10=top.length===10&&top.every(p=>p.total!==null)&&sum<=1.001?Math.min(sum,1):null
 const net=Number.isFinite(cap)&&num(cpa)>0?cap-cpa:null
 return {list,top10,net,roi:net===null?null:net/cpa}
}

export async function keywordCompetition({db,owner,a,products,e,stamp,nonce,urlFor}){
 const scope={connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:a.parent_asin||a.asin,sku:a.parent_asin?'':a.sku}
 const words=await filterApplicable(db,owner,a,await loadParentKeywords(db,owner,scope))
 const link='<a class="ba-link" href="/workspace?tab=17&amp;item='+encodeURIComponent(a.id)+'">维护与更新关键词 →</a>'
 if(!words.length)return '<section><h2>暂无适用关键词</h2><p>在父体关键词库添加关键词，并确认当前子体的适用范围。</p>'+link+'</section>'
 const saved=await icOne(db,"SELECT payload FROM ops_journal WHERE owner_id=? AND admission_id=? AND generation=? AND sku=? AND item='unit-profit' ORDER BY revision DESC LIMIT 1",owner,a.id,a.generation,a.sku)
 const input=icParse(saved?.payload,{})?.inputs
 const result=input?estimate(input):null
 const cap=Number.isFinite(result?.acos)&&input.sale>0?input.sale*result.acos/100:null
 const {history,available}=await comparisonRows({db,owner,a,products})
 const profiles=new Map(available.map(r=>[r.asin,r.current]))
 const tools=new Map()
 for(const t of await icAll(db,"SELECT keyword_id,tool,fields,fetched,state FROM kw_tool_values WHERE owner_id=? AND keyword_id IN (SELECT value FROM json_each(?)) AND tool IN ('market_get_keyword_competition','market_assess_keyword_promotion')",owner,JSON.stringify(words.map(w=>w.id)))){
  tools.set(t.keyword_id+t.tool,{...icParse(t.fields,{}),at:t.fetched,status:t.state})
 }
 const data=words.map(w=>{
  const k=keywordStats([w],history)
  const c=tools.get(w.id+'market_get_keyword_competition'),p=tools.get(w.id+'market_assess_keyword_promotion')
  const m=icParse(w.metrics_json,{})||{}
  const dates=p?.['weekly_data.dates'],series=p?.['weekly_data.cpc']
  const i=Array.isArray(dates)?dates.indexOf(m.period):-1
  const cpc=i>=0&&Array.isArray(series)?num(series[i]):null
  const cpa=num(m.cpa)
  return {word:w.keyword,date:k.date,...k.terms[0],m,cpa,cpc,c,p,at:w.fetched_at,failed:w.market_status==='error'||w.history_status==='error'||c?.status==='未取得数据'||p?.status==='未取得数据',...competitionRecord(c,cap,cpa)}
 }).sort((a,b)=>(b.volume??-1)-(a.volume??-1))
 const n=data.filter(r=>r.roi!==null).length
 const stats=[['适用关键词',words.length],['有竞争榜',data.filter(r=>r.list.length).length],['单件广告前利润',usd(cap)],['预估正回报 / 可测算',data.filter(r=>r.roi>0).length+' / '+n]]
 const rows=data.map((r,index)=>{
  const cells=r.list.map(p=>{
   const v=profiles.get(p.asin)
   return '<tr><td>'+e(p.asin)+(p.asin===a.asin?' · 本品':'')+'</td><td>'+percent(p.total)+'</td><td>'+percent(p.natural)+'</td><td>'+percent(p.sp)+'</td><td>'+e(v?.brand||'—')+'</td><td>'+usd(v?.price)+'</td><td>'+e(v?.rating??'—')+'</td><td>'+e(v?.reviews??'—')+'</td></tr>'
  }).join('')
  const details=cells?'<div class="kc-scroll"><table><thead><tr><th>ASIN</th><th>总流量份额</th><th>自然份额</th><th>SP 份额</th><th>品牌</th><th>售价</th><th>评分</th><th>评论数</th></tr></thead><tbody>'+cells+'</tbody></table></div>':'<p>暂无有效竞争榜，可在关键词库选中该词更新。</p>'
  const tone=r.roi===null?'':r.roi>0?'up':r.roi<0?'down':''
  return `<tbody data-kc="${index}" data-roi="${r.roi??''}" data-volume="${r.volume??''}" data-top="${r.top10??''}">
  <tr><td><button type="button" aria-expanded="false" aria-controls="kc-d-${index}">${e(r.word)}</button><small>${e(r.date||'周数据待补')}${r.failed?' · 更新未完成':''}</small></td>
  <td>${r.volume??'—'}</td><td>${percent(r.click)}</td><td>${percent(r.conversion)}</td><td>${percent(r.top10)}</td>
  <td>${r.list.length||'—'}</td><td>${count(r.list,'natural')} / ${count(r.list,'sp')}</td><td>${usd(r.cpc)}</td><td>${usd(r.cpa)}</td>
  <td class="${tone}">${usd(r.net)}</td><td class="${tone}"><b>${percent(r.roi)}</b></td></tr>
  <tr hidden id="kc-d-${index}"><td colspan="11"><b>${e(r.word)} · 流量份额榜</b>
  <p>榜单采集 ${e(stamp(r.c?.at))}　推广统计周起始日 ${e(r.m.period||'—')}　推广采集 ${e(stamp(r.at))}</p>
  ${details}</td></tr></tbody>`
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
 </style><section class="kc" id="kc"><div class="row"><h2 style="margin-right:auto">竞争与回报</h2><a href="${urlFor(34)}">查看本品排名</a>${link}</div>
 <div class="facts">${stats.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')}</div>
 ${cap===null?'<p>请在商品档案补齐当前 SKU 的售价和成本，启用回报测算。</p>':''}
 <div class="row"><input type="search" placeholder="搜索关键词" aria-label="搜索关键词"><select aria-label="排序"><option value="volume">周搜索量从高到低</option><option value="roi">预估回报率从高到低</option><option value="top">头部流量份额从高到低</option></select><output>${data.length} 个词</output></div>
 <p>点击关键词查看竞品。榜单取 SIF 首页最多 20 条，按总流量排序。自然与 SP 分别统计有份额的 ASIN，可重叠。品牌、价格与评价取自已匹配的竞品资料。</p>
 <div class="kc-scroll" tabindex="0"><table id="kc-table"><thead><tr><th>关键词 / 搜索周起始日</th><th>周搜索量</th><th>前三点击占比</th><th>前三转化占比</th><th>前十流量份额</th><th>榜内 ASIN</th><th>自然 / SP</th><th>市场 CPC</th><th>预估 CPA</th><th>每单净贡献</th><th>预估回报率</th></tr></thead>${rows}</table></div>
 <small>按各词最近可用记录展示，统计周可能不同。— 表示缺失或无法测算。按每单 1 件，预估回报率＝（单件广告前利润 − SIF 精准匹配预估 CPA）÷ 预估 CPA。未计自然增量及额外促销成本，实际回报需用本品投放数据复核。</small>
 </section><script nonce="${nonce}">
 (()=>{
 const box=document.getElementById('kc'),table=document.getElementById('kc-table'),groups=Array.from(table.tBodies),input=box.querySelector('input'),order=box.querySelector('select')
 for(const group of groups){
  const b=group.querySelector('button[aria-controls]'),row=group.rows[1]
  b.onclick=()=>{row.hidden=!row.hidden;b.setAttribute('aria-expanded',String(!row.hidden))}
 }
 input.oninput=()=>{let n=0;for(const g of groups){g.hidden=!g.querySelector('button[aria-controls]').textContent.toLowerCase().includes(input.value.trim().toLowerCase());if(!g.hidden)n++}box.querySelector('output').textContent=n+' 个词'}
 order.onchange=()=>{const value=g=>g.dataset[order.value]===''?-Infinity:Number(g.dataset[order.value]);groups.sort((a,b)=>value(b)-value(a)).forEach(g=>table.append(g))}
 })()</script>`
}
