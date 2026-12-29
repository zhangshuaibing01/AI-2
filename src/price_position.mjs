import {icOne,icParse} from './integration_core.mjs'
const cents=n=>Number.isFinite(n)&&n>0&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):0
const usd=n=>'$'+(n/100).toFixed(2)
export function ownPriceQuery(owner,a){
 return [`SELECT dataset,acquired_at,payload_json FROM mcp_permanent_history
 WHERE owner_id=? AND json_extract(scope_json,'$.connection_id')=? AND json_extract(scope_json,'$.customer_id')=?
 AND json_extract(scope_json,'$.store_id')=? AND json_extract(scope_json,'$.marketplace_id')=?
 AND json_extract(scope_json,'$.asin')=? AND json_extract(scope_json,'$.sku')=?
 AND ((dataset='amazon_listing' AND json_extract(scope_json,'$.admission_id')=? AND json_extract(scope_json,'$.generation')=?)
 OR (source='lingxing' AND dataset='listing'))
 ORDER BY acquired_at DESC,id DESC LIMIT 1`,owner,a.connection_id,a.customer_id,a.store_id,a.marketplace_id,a.asin,a.sku,a.id,a.generation]
}
export function listingPrice(row,a){
 if(!row?.acquired_at||a.marketplace_id!=='ATVPDKIKX0DER')return null
 const p=icParse(row.payload_json,{})
 if(!p)return null
 const amazon=row.dataset==='amazon_listing'
 if(amazon&&(p.ok!==true||p.asin!==a.asin||p.sku!==a.sku||p.marketplaceId!==a.marketplace_id||!Array.isArray(p.offers)))return null
 const offers=amazon?p.offers.filter(o=>o?.type==='B2C'):[p]
 const amounts=new Set(offers.map(o=>o.currency==='USD'?cents(o.price):0))
 const [price]=amounts
 if(!price||amounts.size!==1)return null
 return {price,source:amazon?'Amazon 消费者价':'领星 Listing 售价',date:new Date(row.acquired_at*1000+28800000).toISOString().slice(0,10)}
}
const css=`<style>
.ba .price-map{margin:14px 0 0;font-variant-numeric:tabular-nums}
.ba .price-map .pm-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.ba .price-map .pm-stats>div{background:#f4f7fa;border-radius:10px;padding:12px 15px;line-height:1.6}
.ba .price-map .pm-stats>div:first-child{background:#e7f5f2}
.ba .price-map .pm-stats>div:first-child strong{color:#07685f}
.price-map .key{display:flex;flex-wrap:wrap;align-items:center;gap:6px 18px;font-size:13px;color:#41586e;margin:16px 0 4px}
.price-map .key span:before{content:'';display:inline-block;width:11px;height:11px;border-radius:3px;background:#ffad31;margin-right:6px}
.price-map .key span:nth-child(2):before{background:#7164c9}
.price-map .key span:nth-child(3):before{width:18px;background:#359443;height:3px;vertical-align:middle}
.price-map .viewport{overflow-x:auto;scrollbar-width:thin;padding:6px 0 0}
.price-map .plot{margin:50px 2px 48px 32px;height:170px;position:relative;display:flex;isolation:isolate}
.price-map .tick{position:absolute;left:0;right:0;border-top:1px dashed #dae3eb;pointer-events:none}
.price-map .tick span{position:absolute;right:calc(100% + 6px);transform:translateY(-50%);font-size:13px;color:#53677c}
.price-map .bin{flex:1;min-width:0;position:relative;text-align:center;border-bottom:1px solid #bccbd6}
.price-map .bin input[type=radio]{position:absolute;inset:-46px 0 -40px;width:100%;height:calc(100% + 86px);cursor:pointer;opacity:0;margin:0;z-index:3}
.price-map .bin:hover,.price-map .bin:has(:checked){background:#7264c90d;box-shadow:0 3px #7164c9}
.price-map .bin:has(:focus-visible){outline:2px solid #14655c}
.price-map .stack{position:absolute;bottom:0;left:50%;transform:translateX(-50%);width:52%;max-width:84px;background:#ffad31;border-radius:3px 3px 0 0}
.price-map .stack i{display:block;background:#7164c9;border-radius:3px 3px 0 0}
.price-map .bin .value{position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);font-size:14px;white-space:nowrap;line-height:1.3;color:#28435b}
.price-map .value mark{display:block;border-radius:4px;background:#6153b4;color:white;padding:2px 6px;font-size:13px;margin-bottom:2px}
.price-map .bin .range{position:absolute;top:calc(100% + 10px);left:0;width:100%;font-size:13px;line-height:1.3;white-space:nowrap}
.price-map .home .range{color:#5947ac;font-weight:700}
.price-map .plot svg{pointer-events:none;position:absolute;inset:0;width:100%;height:100%;z-index:1;overflow:visible}
.price-map .dot{position:absolute;left:50%;width:9px;height:9px;border-radius:50%;background:white;border:2px solid #359443;transform:translate(-50%,50%);z-index:2}
.price-map .band-detail{display:none;margin:5px 0 10px;padding:12px 14px;background:#f6f8fb;border-radius:10px;max-height:230px;overflow:auto}
.price-map .band-detail h3{font-size:15px;margin:0 0 6px}
.price-map .pm-row{display:flex;align-items:baseline;gap:6px 12px;padding:4px 0;flex-wrap:wrap}
.price-map .pm-row b{min-width:69px;white-space:nowrap;font-size:15px;line-height:1.4}
.price-map .pm-row span{display:flex;flex-wrap:wrap;gap:5px;flex:1 1 160px}
.price-map .pm-row em{font:13px/1.6 var(--font);background:white;border:1px solid #dbe5ed;padding:2px 7px;border-radius:5px;white-space:nowrap}
.price-map .pm-row .pm-self{color:white;background:#6153b4;border-color:#6153b4}
@container(max-width:690px){.ba .price-map .pm-stats{grid-template-columns:1fr 1fr}.ba .price-map .pm-stats>div:first-child{grid-column:1/-1}.ba .price-map .pm-stats>div{padding:9px}.price-map .plot{height:135px}}
</style>`
export function priceBands(levels,groups,ratings,own){
 if(!levels.length)return []
 const min=levels[0],max=levels.at(-1)
 const span=Math.max(1,Math.ceil((max-min)/7))
 const unit=10**Math.floor(Math.log10(span))
 const step=[1,2,5,10].map(n=>n*unit).find(n=>n>=span)
 const origin=Math.floor(min/step)*step
 return Array.from({length:Math.floor((max-origin)/step)+1},(_,index)=>{
  const low=origin+index*step,high=low+step
  const prices=levels.filter(v=>v>=low&&v<high)
  const ids=prices.flatMap(v=>groups.get(v))
  const stars=ids.map(id=>ratings.get(id))
  const rated=stars.every(n=>Number.isFinite(n)&&n>0&&n<=5)?stars.filter(n=>n>=4.5).length:null
  const mine=prices.includes(own?.price)
  return {low,high,prices,rated,mine,n:ids.length+Number(mine)}
 })
}
function distribution(levels,groups,ratings,own,asin,e){
 const bins=priceBands(levels,groups,ratings,own)
 const peak=Math.max(...bins.map(b=>b.n)),step=Math.ceil(peak/5),top=step*Math.ceil(peak/step)
 const focus=own?bins.findIndex(b=>b.mine):bins.findIndex(b=>b.n===peak)
 const rules=bins.map((_,i)=>'.price-map:has(#price-band-'+i+':checked) .band-'+i+'{display:block}').join('')
 const ticks=Array.from({length:top/step+1},(_,i)=>'<div class="tick" style="bottom:'+100*i*step/top+'%"><span>'+i*step+'</span></div>').join('')
 const short=n=>usd(n).replace(/\.00$/,'')
 const range=b=>short(b.low)+'–'+short(b.high)
 const bars=bins.map((b,i)=>`<div class="bin ${b.mine?'home':''}">
 <input type="radio" name="price-band" id="price-band-${i}" aria-labelledby="price-text-${i} price-count-${i}" ${i===focus?'checked':''}>
 <div class="stack" style="height:${100*b.n/top}%"><div class="value" id="price-count-${i}">${b.mine?'<mark>本品 '+usd(own.price)+'</mark>':''}${b.n}</div>${b.mine?'<i style="height:'+100/b.n+'%"></i>':''}</div>
 <span id="price-text-${i}" class="range">${range(b)}</span>
 ${b.rated==null?'':'<span class="dot" style="bottom:'+100*b.rated/top+'%"></span>'}</div>`).join('')
 const x=i=>(i+.5)*1000/bins.length,y=b=>100*(1-b.rated/top)
 const path=bins.map((b,i)=>{
  const prev=bins[i-1]
  if(b.rated==null||prev?.rated==null)return ''
  const mid=(x(i)+x(i-1))/2
  return 'M'+x(i-1)+' '+y(prev)+' C'+mid+' '+y(prev)+' '+mid+' '+y(b)+' '+x(i)+' '+y(b)
 }).join(' ')
 const panels=bins.map((b,i)=>`<div class="band-detail band-${i}" role="region" aria-label="${range(b)} 对应 ASIN">
 <h3>${range(b)} · ${b.n} 个 ASIN · ${b.rated==null?'评分数据不全':'高评分竞品 '+b.rated+' 个'}</h3>
 ${b.prices.map(v=>'<div class="pm-row"><b>'+usd(v)+'</b><span>'+(own?.price===v?'<em class="pm-self">本品 '+e(asin)+'</em>':'')+groups.get(v).map(id=>'<em>'+e(id)+'</em>').join('')+'</span></div>').join('')}</div>`).join('')
 return `<style>${rules}</style><div class="key"><span>竞品数量</span><span>本品</span><span>评分 ≥ 4.5 星的竞品数量</span></div>
 <div class="viewport"><div class="plot" role="radiogroup" aria-label="按价格区间查看 ASIN" style="min-width:${bins.length*92}px">${ticks}${bars}
 <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" stroke="#359443" fill="none" stroke-width="2.3" vector-effect="non-scaling-stroke"/></svg></div></div>
 <small>点击柱子查看对应 ASIN 和售价。区间含下限、不含上限。评分不全时绿线断开。</small>${panels}`
}
export async function pricePosition(db,owner,a,rows,median,e){
 const own=listingPrice(await icOne(db,...ownPriceQuery(owner,a)),a)
 const groups=new Map()
 for(const r of rows){
  const value=cents(r.current.price)
  if(!value||r.asin===a.asin)continue
  if(!groups.has(value))groups.set(value,[])
  groups.get(value).push(r.asin)
 }
 if(own&&!groups.has(own.price))groups.set(own.price,[])
 const levels=[...groups.keys()].sort((a,b)=>a-b)
 const count=levels.reduce((n,v)=>n+groups.get(v).length,0)
 const lower=levels.reduce((n,v)=>n+(v<own?.price?groups.get(v).length:0),0)
 const equal=own?groups.get(own.price).length:0
 const position=own&&count
 const ratings=new Map(rows.map(r=>[r.asin,r.current.rating]))
 const delta=position?(own.price/(median*100)-1)*100:null
 return css+`<div class="price-map"><div class="pm-stats">
 <div>本品 · ${e(a.asin)}<strong>${own?usd(own.price):'暂无可核实售价'}</strong><small>${own?own.source+' · '+own.date:'未取得当前 SKU 的美元零售价，不参与排序'}</small></div>
 <div>竞品中位价<strong>${count?'$'+median.toFixed(2):'—'}</strong><small>${position?(Math.abs(delta)<0.001?'本品与中位价相同':'本品'+(delta>0?'高于':'低于')+'中位价 '+Math.abs(delta).toFixed(1)+'%'):count+' 个有效价格'}</small></div>
 <div>价格从低到高<strong>${position?(equal?'并列':'')+'第 '+(lower+1)+' / '+(count+1)+' 位':'—'}</strong><small>${position?'低于本品 '+lower+' · 同价 '+equal+' · 高于本品 '+(count-lower-equal):'缺少可比价格'}</small></div></div>
 ${count?distribution(levels,groups,ratings,own,a.asin,e):''}
 <small>按美元标价比较，排名含本品，同价并列。竞品中位价不含本品。采集日期、规格和优惠条件可能不同。</small></div>`
}
