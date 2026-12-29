import {readRows} from './competitor_monitor.mjs'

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
const style=`<style>
.ba .competition{container-type:inline-size;overflow-wrap:anywhere}
.ba .competition section{padding:18px;margin:0 0 14px;border:1px solid #dce6eb;border-radius:14px;background:white;min-width:0}
.ba .competition h2{font-size:18px;margin:0}
.ba .competition .mc-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 12px}
.ba .competition .mc-cards,.ba .competition .mc-pair{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:14px}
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
.ba .competition .mc-scroll{overflow:auto;margin-top:12px}
.ba .competition table{border-collapse:collapse;width:100%;white-space:nowrap;font-variant-numeric:tabular-nums}
.ba .competition :is(td,th){padding:10px;text-align:right;border-bottom:1px solid #e5edf0}
.ba .competition th{background:#f3f7fa}
.ba .competition :is(td,th):first-child{text-align:left;position:sticky;left:0;background:white;max-width:170px;white-space:normal}
.ba .competition summary{cursor:pointer;min-height:44px;padding:10px 0;color:#08665e}
@container(max-width:760px){.ba .competition .mc-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.ba .competition .mc-pair{display:block}.ba .competition section{padding:12px}.ba .competition strong{font-size:18px}}
</style>`
export async function competition({db,owner,a,e,q}){
 const parent=a.parent_asin||a.asin
 const all=await readRows({db,keys:[owner,a.connection_name,a.customer_id,a.store_id,a.marketplace_id,parent,''],condition:"owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND source='manual' AND monitor_status='active'"})
 const available=all.filter(r=>r.active&&r.fetched_at>0&&['success','partial'].includes(r.status)&&![parent,a.asin].includes(r.asin)&&(r.current.sifParentAsin||r.parent_asin)!==parent)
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
 const actions=[['管理竞品',18],['前往竞品监控更新 →',23]].map(([name,t])=>'<a class="ba-link" href="/workspace?tab='+t+'&amp;item='+encodeURIComponent(a.id)+'">'+name+'</a>').join('')
 const header=style+`<div class="competition"><section><div class="mc-row"><h2>竞争格局</h2><div class="mc-row">${actions}</div></div><p class="ba-quiet">SIF · 最近采集日期（北京时间）　${dates}　·　有效样本 ${available.length} / ${all.length} 个监控中 ASIN</p>`
 if(!rows.length)return header+'<p>'+(all.length?'暂无可用竞品数据，请在竞品监控中更新。':'请先在竞品库添加同类商品，并在竞品监控中更新数据。')+'</p></section></div>'
 const s=competitionStats(rows)
 const card=(label,value,n)=>'<div>'+label+'<strong>'+value+'</strong><small>有效样本 '+n+' 个</small></div>'
 const bar=(label,n,d)=>'<div class="mc-bar"><div class="mc-row"><span>'+e(label)+'</span><span>'+n+' 个 · '+pct(n,d)+'</span></div><i><b style="width:'+pct(n,d)+'"></b></i></div>'
 const insight=[]
 if(s.known>=5){
  const first=s.brands[0],tied=s.brands.filter(b=>b.count===first.count).length
  insight.push((tied===1?e(first.name)+' 的样本数最多':tied+' 个品牌并列第一，每个品牌')+'，占已知品牌样本的 '+pct(first.count,s.known)+'。')
 }
 if(s.prices>=5)insight.push('售价中位数上下 10% 内有 '+s.bands[1]+' 个竞品，占 '+pct(s.bands[1],s.prices)+'。'+(s.bands[1]*2>=s.prices?'至少一半样本集中在相近价位，优先对比规格与评价。':'价格分布较分散，先按规格筛选直接对手。'))
 else insight.push('有效价格不足 5 个，暂不判断价格是否集中。')
 if(s.reviewCount>=5&&s.reviews>0)insight.push('至少一半有评价数据的竞品已积累 '+fmt(Math.floor(s.reviews))+' 条以上评论。')
 if(s.comparable)insight.push('与各自前次采集相比，'+s.comparable+' 个可比竞品中有 '+s.cuts+' 个降价，其中 '+s.rising+' 个同类目排名上升。')
 const choice=groups.size?`<form class="mc-row" method="get" action="/workspace"><input type="hidden" name="tab" value="28"><input type="hidden" name="product" value="${e(JSON.stringify([a.id,a.generation,a.sku]))}">${q.has('version')?'<input type="hidden" name="version" value="'+e(q.get('version'))+'">':''}<select aria-label="BSR 类目" name="cat"><option value="">全部样本（${available.length}）</option>${[...groups].map(([k,g])=>'<option value="'+e(k)+'" '+(filter===k?'selected':'')+'>'+e(g.name)+'（'+g.count+'）</option>').join('')}</select><button>筛选</button></form>`:''
 const detail=rows.sort((a,b)=>Number(b.drop&&b.rise)-Number(a.drop&&a.rise)||Number(b.drop)-Number(a.drop)||a.asin.localeCompare(b.asin)).map(r=>{
  const p=r.current
  return `<tr><td>${e(r.asin)}<small>${e(p.brand||'品牌未知')}</small></td><td>${money(p.price)}<small>${r.drop?'降价 '+money(-r.price):r.price>0?'涨价 '+money(r.price):r.price===0?'持平':'—'}</small></td><td>${fmt(p.rating)} / ${fmt(p.reviews)}</td><td>${e(p.salesTier||'—')}</td><td>${r.rank?'#'+fmt(r.rank.rank):'—'} ${r.bsr>0?'↑'+fmt(r.bsr):r.bsr<0?'↓'+fmt(-r.bsr):''}<small>${e(r.rank?.category||r.rank?.categoryId||'')}</small></td><td>${day(r.fetched_at)}<small>${r.previous_at?'前次 '+day(r.previous_at):'首次采集'}</small></td></tr>`
 }).join('')
 return header+choice+`<div class="mc-cards">${card('品牌数',s.brands.length||'—',s.known)+card('售价中位数',money(s.price),s.prices)+card('评分中位数',fmt(s.rating),s.ratingCount)+card('评论数中位数',fmt(s.reviews),s.reviewCount)}</div>
 <div class="mc-note">${insight.join(' ')}</div></section>
 <div class="mc-pair"><section><h2>品牌分布 · 前五名</h2><small>按已知品牌的 ASIN 数计算，不代表销量份额</small>${s.brands.slice(0,5).map(b=>bar(b.name,b.count,s.known)).join('')||'暂无品牌数据'}</section>
 <section><h2>价格分布</h2><small>以样本售价中位数为基准 · USD</small>${s.prices?['低于中位数 10% 以上','中位数 ±10%','高于中位数 10% 以上'].map((x,i)=>bar(x,s.bands[i],s.prices)).join(''):'暂无价格数据'}</section></div>
 <section><h2>竞品明细 · ${rows.length} 个</h2><small>优先显示降价且排名上升的商品。排名仅与自身同类目上次记录比较，近月购买档位不作精确销量。</small>
 <div class="mc-scroll" tabindex="0"><table><thead><tr><th>竞品 ASIN</th><th>售价变化</th><th>评分 / 评论数</th><th>近月购买档位</th><th>BSR 排名</th><th>采集日期</th></tr></thead><tbody>${detail}</tbody></table></div>
 <details><summary>查看统计口径</summary>按当前父体的手动竞品清单统计，每个 ASIN 单独计数，同品牌或同父体的多个变体可能提高样本占比。品牌分布展示前五名。过滤暂停、移除和最近更新失败的记录，缺失字段不计入对应指标。类目使用首个有效 BSR。不同商品的采集时间可能不同，降价和排名变化不能证明因果关系。</details></section></div>`
}
