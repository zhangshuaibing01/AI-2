import {concentration} from './concentration.mjs'
import {pricePosition} from './price_position.mjs'
import {icAll,icParse} from './integration_core.mjs'
import {loadParentKeywords} from './p05_parent_keywords.mjs'
import {isDateStr,normalizeKeyword} from './keywords_core.mjs'
import {readRows,compareProfiles} from './competitor_monitor.mjs'

const fmt=n=>Number.isFinite(n)?n.toLocaleString('zh-CN'):'—'
const money=n=>Number.isFinite(n)&&n>0?'$'+n.toFixed(2):'—'
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—'
const day=t=>new Date(t*1000+28800000).toISOString().slice(0,10)
function median(values){
 const a=values.filter(Number.isFinite).sort((x,y)=>x-y)
 return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null
}
const category=r=>r.rank?.categoryId?'id:'+r.rank.categoryId:r.rank?.category?'name:'+r.rank.category:''
export function competitionStats(rows){
 const brands=new Map(),prices=[],reviews=[],ratings=[]
 let known=0
 for(const {current:p} of rows){
  const name=p.brand?.trim(),key=name?.toLowerCase()
  if(key){
   if(!brands.has(key))brands.set(key,{name,count:0})
   brands.get(key).count++
   known++
  }
  if(Number.isFinite(p.price)&&p.price>0)prices.push(p.price)
  if(Number.isSafeInteger(p.reviews)&&p.reviews>=0)reviews.push(p.reviews)
  if(p.rating>0&&p.rating<=5&&Number.isFinite(p.rating))ratings.push(p.rating)
 }
 const price=median(prices)
 const bands=[0,0,0]
 for(const p of prices)bands[p<price*.9-1e-8?0:p>price*1.1+1e-8?2:1]++
 const comparable=rows.filter(r=>Number.isFinite(r.price))
 const cuts=comparable.filter(r=>r.drop)
 return {brands:[...brands.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)),known,price,bands,prices:prices.length,reviews:median(reviews),reviewCount:reviews.length,rating:median(ratings),ratingCount:ratings.length,comparable:comparable.length,cuts:cuts.length,rising:cuts.filter(r=>r.rise).length}
}
// Both SIF feeds are parent-scoped. Never combine different collection days to fill gaps.
export function competitionQuery(owner,a,products){
 const parent=a.parent_asin||a.asin
 const members=products.filter(p=>p.connection_id===a.connection_id&&p.customer_id===a.customer_id&&p.store_id===a.store_id&&p.marketplace_id===a.marketplace_id&&(p.parent_asin||p.asin)===parent)
 const keys=members.map(p=>[p.id,p.generation,p.sku,p.asin])
 return [`WITH scoped AS (
 SELECT h.id,h.dataset,h.acquired_at,h.payload_json,date(h.acquired_at,'unixepoch','+8 hours') batch
 FROM mcp_permanent_history h
 WHERE h.owner_id=? AND h.source='sif' AND h.dataset IN ('live_sif_profiles','live_sif_demand')
 AND json_extract(h.scope_json,'$.connection_id')=? AND json_extract(h.scope_json,'$.customer_id')=?
 AND json_extract(h.scope_json,'$.store_id')=? AND json_extract(h.payload_json,'$.parent')=?
 AND json_array(json_extract(h.scope_json,'$.admission_id'),json_extract(h.scope_json,'$.generation'),json_extract(h.scope_json,'$.sku'),json_extract(h.scope_json,'$.asin')) IN (SELECT value FROM json_each(?))
 ) SELECT dataset,acquired_at,json_extract(payload_json,'$.rows') items FROM scoped
 JOIN (SELECT dataset,max(batch) batch FROM scoped GROUP BY dataset) USING(dataset,batch)
 ORDER BY acquired_at DESC,id DESC`,owner,a.connection_id,a.customer_id,a.store_id,parent,JSON.stringify(keys)]
}
const share=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'—'
const ratio=n=>Number.isFinite(n)&&n>=0&&n<=1
export function keywordStats(words,history){
 const allowed=new Set(words.map(w=>normalizeKeyword(w.keyword)).filter(Boolean))
 const select=records=>{
  const byDate=new Map()
  for(const r of records){
   const key=normalizeKeyword(r?.keyword)
   if(!allowed.has(key)||!Array.isArray(r.points))continue
   for(const p of r.points){
    if(!isDateStr(p?.date)||new Date(p.date).getUTCDay()!==0)continue
    const volume=Number.isSafeInteger(p.volume)&&p.volume>=0?p.volume:null
    const click=ratio(p.clickShare)?p.clickShare:null,conversion=ratio(p.conversionShare)?p.conversionShare:null
    if(volume===null&&click===null&&conversion===null)continue
    if(!byDate.has(p.date))byDate.set(p.date,new Map())
    const terms=byDate.get(p.date)
    if(!terms.has(key))terms.set(key,{key,volume,click,conversion})
   }
  }
  const date=[...byDate.keys()].sort().at(-1)||''
  return {date,terms:[...(byDate.get(date)?.values()||[])].sort((a,b)=>(b.volume??-1)-(a.volume??-1))}
 }
 const library=select(words.map(w=>({keyword:w.keyword,points:icParse(w.history_json,[])})))
 const saved=select(history)
 const result=saved.date>library.date||saved.date===library.date&&saved.terms.length>library.terms.length?saved:library
 const clicks=result.terms.map(t=>t.click).filter(ratio),conversions=result.terms.map(t=>t.conversion).filter(ratio)
 return {...result,total:allowed.size,click:median(clicks),conversion:median(conversions),clicks:clicks.length,conversions:conversions.length,dominant:clicks.filter(x=>x>=.5).length}
}
const style=`<style>
.ba .competition{container-type:inline-size;overflow-wrap:anywhere}
.ba .competition section{padding:18px;margin:0 0 14px;border:1px solid #dce6eb;border-radius:14px;background:white;min-width:0}
.ba .competition h2{font-size:18px;margin:0}
.ba .competition .mc-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 12px}
.ba .competition .mc-cards,.ba .competition .mc-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}
.ba .competition .mc-cards div{background:#f3f7fa;border-radius:10px;padding:12px}
.ba .competition small{display:block;color:#526878;font-size:13px}
.ba .competition strong{display:block;color:#143a50;font-size:22px;font-variant-numeric:tabular-nums}
.ba .competition .mc-pair{grid-template-columns:repeat(2,minmax(0,1fr))}
.ba .competition .mc-bar{display:grid;gap:6px;margin-top:12px}
.ba .competition .mc-bar i{height:7px;background:#e9eff3;border-radius:5px;overflow:hidden}
.ba .competition .mc-bar b{display:block;height:100%;background:#14857a;border-radius:5px}
.ba .competition .mc-pair section+section b{background:#5077bb}
.ba .competition .mc-note{background:#eaf6f4;color:#155d56;border-radius:9px;padding:10px 14px;margin-top:12px}
.ba .competition select{width:min(100%,300px);font-size:16px;min-height:44px;min-width:0}
.ba .competition .mc-scroll{overflow:auto;margin-top:12px;max-height:370px}
.ba .competition thead th{position:sticky;top:0;z-index:2}
.ba .competition table{border-collapse:collapse;width:100%;white-space:nowrap;font-variant-numeric:tabular-nums}
.ba .competition :is(td,th){padding:10px;text-align:right;border-bottom:1px solid #e5edf0}
.ba .competition th{background:#f3f7fa}
.ba .competition :is(td,th):first-child{text-align:left;position:sticky;left:0;background:white;max-width:170px;white-space:normal}
.ba .competition summary{cursor:pointer;min-height:44px;padding:10px 0;color:#08665e}
@container(max-width:760px){.ba .competition .mc-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.ba .competition .mc-pair{display:block}.ba .competition section{padding:12px}.ba .competition strong{font-size:18px}}
</style>`
export async function comparisonRows({db,owner,a,products}){
 const parent=a.parent_asin||a.asin
 const all=await readRows({db,keys:[owner,a.connection_name,a.customer_id,a.store_id,a.marketplace_id,parent,''],condition:"owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND source='manual' AND monitor_status='active'"})
 const saved=a.marketplace_id==='ATVPDKIKX0DER'?await icAll(db,...competitionQuery(owner,a,products)):[]
 const profiles=new Map(),history=[]
 for(const batch of saved){
  const items=icParse(batch.items,[])
  if(!Array.isArray(items))continue
  if(batch.dataset==='live_sif_demand')history.push(...items)
  if(batch.dataset==='live_sif_profiles')for(const p of items){
   if(p?.asin&&!profiles.has(p.asin))profiles.set(p.asin,{...p,at:batch.acquired_at})
  }
 }
 const candidates=all.filter(r=>r.active&&profiles.has(r.asin))
 const archived=candidates.length>0&&Math.max(...candidates.map(r=>profiles.get(r.asin).at))>Math.max(0,...all.map(r=>r.attempted_at||r.fetched_at||0))
 const selected=archived?candidates.map(r=>{
  const p=profiles.get(r.asin)
  return compareProfiles({...r,status:'success',fetched_at:p.at,profile_json:{...p,rank:p.bsr,sifParentAsin:p.parentAsin},previous_json:null,previous_at:null})
 }):all
 const available=selected.filter(r=>r.active&&r.fetched_at>0&&['success','partial'].includes(r.status)&&![parent,a.asin].includes(r.asin)&&(r.current.sifParentAsin||r.parent_asin)!==parent)
 return {parent,all,selected,available,archived,history}
}
function reviewCurve(rows,scope,e,tip){
 const valid=new Map(rows.map(r=>[r.asin,r.current.reviews]))
 const items=[...new Set(scope.map(r=>r.asin))].sort().map(asin=>({asin,n:valid.get(asin)}))
 const known=items.filter(({n})=>Number.isSafeInteger(n)&&n>=0)
 const missing=items.filter(({n})=>!Number.isSafeInteger(n)||n<0)
 const note='<small>共 '+items.length+' 个竞品 · 有评论数 '+known.length+' 个 · 缺失 '+missing.length+' 个</small>'
 const gaps=missing.length?'<details><summary>未取得评论数 · '+missing.length+' 个</summary><p style="overflow-wrap:anywhere">'+missing.map(r=>e(r.asin)).join('、')+'</p>'+tip+'</details>':''
 if(!known.length)return note+'<p>暂无可绘制的评论数。</p>'+(gaps||tip)
 const step=Math.max(1,Math.ceil(Math.max(...known.map(r=>r.n))/4))
 const x=i=>(i+.5)*100/known.length+'%',y=n=>192-40*n/step
 const grid=Array.from({length:5},(_,i)=>`<line x1="0" x2="100%" y1="${192-40*i}" y2="${192-40*i}" stroke="#e4ebf1"/><text x="-9" y="${196-40*i}" text-anchor="end">${fmt(i*step)}</text>`).join('')
 const points=known.map(({asin,n},i)=>{
  const label=e(asin+' · '+fmt(n)+' 条评论')
  return `${i?'<line x1="'+x(i-1)+'" y1="'+y(known[i-1].n)+'" x2="'+x(i)+'" y2="'+y(n)+'" stroke="#597af2" stroke-width="2.4"/>':''}
  <svg x="${x(i)}" width="1" height="300" style="overflow:visible"><g tabindex="0" aria-label="${label}"><title>${label}</title>
  <circle cy="${y(n)}" r="4" fill="#597af2" stroke="white" stroke-width="1.5"/>
  <text y="${y(n)-10}" text-anchor="middle" fill="#2146a1" font-weight="600">${fmt(n)}</text>
  <text transform="translate(4 206) rotate(-65)" text-anchor="end">${e(asin)}</text></g></svg>`
 }).join('')
 const spacing=Math.max(36,fmt(4*step).length*8+8)
 return note+`<div class="mc-scroll" tabindex="0" role="region" aria-label="各竞品评论数，可横向滚动"><div style="padding:0 12px 0 ${Math.max(44,spacing)}px;min-width:${known.length*spacing+spacing+24}px;box-sizing:border-box"><svg width="100%" height="300" style="display:block;overflow:visible;font-size:12px;fill:#516579" aria-label="横轴为竞品 ASIN，纵轴为评论数（条）">${grid}${points}</svg></div></div>`+gaps
}
export async function competition({db,owner,a,e,q,products,nonce}){
 const {parent,all,selected,available,archived,history}=await comparisonRows({db,owner,a,products})
 const words=await loadParentKeywords(db,owner,{connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:parent,sku:a.parent_asin?'':a.sku})
 const kw=keywordStats(words,history)
 const groups=new Map()
 for(const r of available){
  const key=category(r)
  if(!key)continue
  if(!groups.has(key))groups.set(key,{name:r.rank.category||r.rank.categoryId,count:0})
  groups.get(key).count++
 }
 const filter=groups.has(q.get('cat'))?q.get('cat'):''
 const rows=filter?available.filter(r=>category(r)===filter):available
 const times=rows.map(r=>r.fetched_at).sort((a,b)=>a-b)
 const dates=times.length?[...new Set([day(times[0]),day(times.at(-1))])].join(' 至 '):'暂无有效记录'
 const ownFamily=new Set(selected.filter(v=>v.current?.sifParentAsin===parent).map(v=>v.asin))
 const s=competitionStats(rows)
 const choice=groups.size?`<form class="mc-row" method="get" action="/workspace"><input type="hidden" name="tab" value="28"><input type="hidden" name="product" value="${e(JSON.stringify([a.id,a.generation,a.sku]))}">${q.has('version')?'<input type="hidden" name="version" value="'+e(q.get('version'))+'">':''}<select aria-label="BSR 类目" name="cat"><option value="">全部样本（${available.length}）</option>${[...groups].map(([k,g])=>'<option value="'+e(k)+'" '+(filter===k?'selected':'')+'>'+e(g.name)+'（'+g.count+'）</option>').join('')}</select><button>筛选</button></form>`:''
 const detail=rows.sort((a,b)=>Number(b.drop&&b.rise)-Number(a.drop&&a.rise)||Number(b.drop)-Number(a.drop)||a.asin.localeCompare(b.asin)).map(r=>{
  const p=r.current
  return `<tr><td>${e(r.asin)}<small>${e(p.brand||'品牌未知')}</small></td><td>${money(p.price)}<small>${r.drop?'降价 '+money(-r.price):r.price>0?'涨价 '+money(r.price):r.price===0?'持平':'—'}</small></td><td>${fmt(p.rating)} / ${fmt(p.reviews)}</td><td>${e(p.salesTier||'—')}</td><td>${r.rank?'#'+fmt(r.rank.rank):'—'} ${r.bsr>0?'↑'+fmt(r.bsr):r.bsr<0?'↓'+fmt(-r.bsr):''}<small>${e(r.rank?.category||r.rank?.categoryId||'')}</small></td><td>${day(r.fetched_at)}<small>${r.previous_at?'前次 '+day(r.previous_at):'无前次对照'}</small></td></tr>`
 }).join('')
 const sample=(archived?'SIF 采集记录':'SIF 竞品监控')+' · '+dates+' · '+rows.length+' 个 ASIN'
 const termDate=kw.date?'SIF · '+kw.date+' 至 '+new Date(Date.parse(kw.date)+6*86400000).toISOString().slice(0,10):'暂无周记录'
 const termLink='<a class="ba-link" href="/workspace?tab=17&amp;item='+encodeURIComponent(a.id)+'#keywords">维护关键词 →</a>'
 const tip='<a class="ba-link" href="/workspace?tab='+ (all.length?23:18)+'&amp;item='+encodeURIComponent(a.id)+'">'+(all.length?'更新竞品资料':'添加竞品')+' →</a>'
 const keywordTable=kw.terms.map(t=>`<tr><td>${e(t.key)}</td><td>${fmt(t.volume)}</td><td>${share(t.click)}</td><td>${share(t.conversion)}</td><td>${t.click===null?'待核实':t.click>=.5?'头部至少占半':'前三低于一半'}</td></tr>`).join('')
 return style+`<div class="competition">
 ${choice}
 <section><h2>价格竞争</h2><small>${sample} · USD</small>
 ${await pricePosition(db,owner,a,rows,s.price,e)}
 ${s.prices?'':tip}
 </section>
 ${concentration(rows,dates,nonce,(filter?rows:all).filter(r=>r.active&&(!r.status||['success','partial'].includes(r.status))).map(r=>r.asin))}
 <section><div class="mc-row"><h2>关键词竞争</h2>${termLink}</div>
 <small>${termDate} · 同周覆盖 ${kw.terms.length} / ${kw.total} 个父体词 · 按搜索量排序，不随竞品类目筛选</small>
 ${keywordTable?`<div class="mc-scroll" tabindex="0"><table><thead><tr><th>关键词</th><th>周搜索量</th><th>前三点击占比</th><th>前三转化占比</th><th>点击集中情况</th></tr></thead><tbody>${keywordTable}</tbody></table></div>`:'<p>请在关键词库更新搜索历史，获取每周搜索量与头部商品占比。</p>'}
 </section>
 <section><h2>竞品评论数</h2><small>${archived?'SIF 采集记录':'SIF 竞品监控'} · ${dates} · 按 ASIN 排列</small>
 ${reviewCurve(rows,filter?rows:all.filter(r=>r.active&&![parent,a.asin].includes(r.asin)&&(r.current?.sifParentAsin||r.parent_asin)!==parent&&!ownFamily.has(r.asin)),e,tip)}
 <small>评论可能由同父体的多个变体共享，各 ASIN 的评论数不相加。</small></section>
 ${rows.length?`<section><details><summary>竞品明细 · ${rows.length} 个</summary><small>优先显示降价且排名上升的商品。排名仅与自身同类目上次记录比较，近月购买档位不作精确销量。</small>
 <div class="mc-scroll" tabindex="0"><table><thead><tr><th>竞品 ASIN</th><th>售价变化</th><th>评分 / 评论数</th><th>近月购买档位</th><th>BSR 排名</th><th>采集日期</th></tr></thead><tbody>${detail}</tbody></table></div></details>
 <details><summary>查看统计口径</summary>仅统计当前父体监控中的手动竞品。按采集时间选择竞品监控或最近一天的 SIF 采集记录，不混合补缺。价格样本至少 5 个且至少一半落在中位价上下 10% 时提示集中。关键词取有记录的最新一周，同周优先选覆盖更多的单一来源。缺失值显示为 —。</details></section>`:''}</div>`
}
