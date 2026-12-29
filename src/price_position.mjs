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
.ba .price-map .pm-axis{height:8px;background:#dfe9f3;position:relative;margin:40px 30px 30px;border-radius:6px}
.ba .price-map .pm-axis i{position:absolute;top:50%;left:var(--pos);width:9px;height:9px;border-radius:50%;background:#5f82b5;transform:translate(-50%,-50%)}
.ba .price-map .pm-axis b{position:absolute;bottom:15px;left:var(--pos);transform:translateX(-50%);color:#06675e;white-space:nowrap;font-size:14px}
.ba .price-map .pm-axis b:after{content:'';position:absolute;bottom:-18px;left:50%;width:12px;height:12px;transform:translateX(-50%);border-radius:50%;background:#08766d;border:2px solid white;box-shadow:0 0 0 2px #08766d}
.ba .price-map .pm-axis small{position:absolute;top:14px;transform:translateX(-50%)}
.ba .price-map .pm-axis small:last-child{left:100%}
.ba .price-map .pm-row{display:grid;grid-template-columns:74px minmax(120px,30%) 1fr;align-items:center;gap:8px 14px;padding:8px 12px;border-radius:8px;font-size:14px}
.ba .price-map .pm-row.pm-own{background:#e7f5f2;color:#075e56;box-shadow:inset 3px 0 #08766d}
.ba .price-map .pm-row span{display:flex;gap:5px;flex-wrap:wrap;align-items:center}
.ba .price-map .pm-row em{font-style:normal;padding:2px 7px;border:1px solid #dbe4ed;border-radius:5px;color:#334f65;background:white}
.ba .price-map .pm-row em.pm-self{background:#07685f;border-color:#07685f;color:white}
.ba .price-map .pm-row i{height:9px;background:#7799c8;border-radius:6px}
.ba .price-map .pm-own i{background:#08766d}
.ba .price-map .pm-caption{margin-top:20px;background:#f5f8fb;color:#4d6478}
.ba .price-map .pm-scale{position:relative}
.ba .price-map .pm-ruler{border-left:2px dashed #576b80;position:absolute;top:-5px;bottom:-5px}
@container(max-width:690px){.ba .price-map .pm-stats{grid-template-columns:1fr 1fr}.ba .price-map .pm-stats>div:first-child{grid-column:1/-1}.ba .price-map .pm-row{grid-template-columns:65px 1fr;gap:6px;padding:8px}.ba .price-map .pm-row span:last-child{grid-column:1/-1}.ba .price-map .pm-caption span:last-child{display:none}.ba .price-map .pm-stats>div{padding:9px}}
</style>`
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
 const min=levels[0],max=levels.at(-1)
 const at=v=>max===min?50:100*(v-min)/(max-min)
 const center=levels.indexOf(own?.price??levels[Math.floor(levels.length/2)])
 const start=Math.max(0,Math.min(center-2,levels.length-5))
 const line=value=>{
  const mine=value===own?.price
  return `<div class="pm-row${mine?' pm-own':''}"><b>${usd(value)}</b><span class="pm-scale"><i style="width:${100*value/max}%"></i>${median?'<span class="pm-ruler" style="left:'+100*median*100/max+'%"></span>':''}</span><span>${mine?'<em class="pm-self">本品 '+e(a.asin)+'</em>':''}${groups.get(value).map(asin=>'<em>'+e(asin)+'</em>').join('')}</span></div>`
 }
 const head='<div class="pm-row pm-caption"><span>售价</span><span>价格条 · 虚线为中位价</span><span>对应 ASIN</span></div>'
 const axis=count&&max!==min?`<div class="pm-axis" aria-hidden="true">${levels.map(v=>'<i style="--pos:'+at(v)+'%"></i>').join('')}${own?'<b style="--pos:'+at(own.price)+'%">本品 '+usd(own.price)+'</b>':''}<small>${usd(min)}</small><small>${usd(max)}</small></div>`:''
 const delta=position?(own.price/(median*100)-1)*100:null
 return css+`<div class="price-map"><div class="pm-stats">
 <div>本品 · ${e(a.asin)}<strong>${own?usd(own.price):'暂无可核实售价'}</strong><small>${own?own.source+' · '+own.date:'未取得当前 SKU 的美元零售价，不参与排序'}</small></div>
 <div>竞品中位价<strong>${count?'$'+median.toFixed(2):'—'}</strong><small>${position?(Math.abs(delta)<0.001?'本品与中位价相同':'本品'+(delta>0?'高于':'低于')+'中位价 '+Math.abs(delta).toFixed(1)+'%'):count+' 个有效价格'}</small></div>
 <div>价格从低到高<strong>${position?(equal?'并列':'')+'第 '+(lower+1)+' / '+(count+1)+' 位':'—'}</strong><small>${position?'低于本品 '+lower+' · 同价 '+equal+' · 高于本品 '+(count-lower-equal):'缺少可比价格'}</small></div></div>
 ${axis}
 ${count?head+levels.slice(start,start+5).map(line).join('')+(levels.length>5?'<details><summary>查看全部 '+levels.length+' 个价位及对应 ASIN</summary>'+head+levels.map(line).join('')+'</details>':''):''}
 <small>按美元标价比较，排名含本品，同价并列。竞品中位价不含本品。采集日期、规格和优惠条件可能不同。</small></div>`
}
