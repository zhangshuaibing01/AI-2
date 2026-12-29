import {icOne,icParse} from './integration_core.mjs'

const style=`<style>
.ba .purchase{container-type:inline-size;margin-top:12px;color:#173d52}
.ba .purchase-head,.ba .purchase-key{display:flex;align-items:center;flex-wrap:wrap;gap:6px 18px}
.ba .purchase-head{justify-content:space-between}
.ba .purchase-key{margin:12px 0;font-size:14px}
.ba .purchase-key span:before{content:'';display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;background:#0e8277}
.ba .purchase-key span+span:before{background:#7695d1}
.ba .purchase-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:6px;margin:16px 0}
.ba .purchase-point{display:grid;gap:5px;justify-items:center;font-size:13px;font-variant-numeric:tabular-nums}
.ba .purchase-point i{height:138px;width:78%;max-width:46px;display:flex;flex-direction:column-reverse;border-radius:5px;overflow:hidden;background:#f0f4f7}
.ba .purchase-point i.empty{background:repeating-linear-gradient(135deg,#e5ebef 0 4px,#f7f9fb 4px 9px)}
.ba .purchase-point i span{background:#0e8277}
.ba .purchase-point i span+span{background:#7695d1}
.ba .purchase-point small{color:#536b7b;font-size:13px}
.ba .purchase summary{cursor:pointer;color:#096c64;min-height:44px;padding:10px 0}
.ba .purchase table{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}
.ba .purchase :is(th,td){text-align:right;padding:8px;border-bottom:1px solid #e4ebee}
.ba .purchase th{background:#f3f7fa}
@container(max-width:760px){.ba .purchase-grid{grid-template-columns:repeat(6,minmax(0,1fr));row-gap:16px}.ba .purchase-point i{height:90px}}
@container(max-width:360px){.ba .purchase-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
</style>`
export async function purchaseSnapshots(db,owner,a,e){
 const row=await icOne(db,`SELECT details_json FROM p03_product_events WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND subject_asin=? AND event_scope='parent' AND object_type='market_purchase_snapshot' ORDER BY id DESC LIMIT 1`,owner,a.connection_id,a.customer_id,a.store_id,a.marketplace_id,a.parent_asin||a.asin)
 const p=icParse(row?.details_json)
 if(!Array.isArray(p?.sizes)||p.sizes.length!==2||!p.sizes.every(n=>Number.isSafeInteger(n)&&n>=0)||!Array.isArray(p.monthly)||p.monthly.length!==12)return ''
 const valid=m=>Array.isArray(m)&&m.length===2&&m.every((v,i)=>Array.isArray(v)&&Number.isInteger(v[1])&&v[1]>=0&&v[1]<=p.sizes[i]&&(v[1]===0?v[0]===null:Number.isSafeInteger(v[0])&&v[0]>=0))
 if(!p.monthly.every(valid))return ''
 const count=p.sizes[0]+p.sizes[1]
 const points=p.monthly.map(([[x,n],[y,k]],i)=>({month:i+1,x,y,n,k,total:n+k?(x??0)+(y??0):null}))
 const max=Math.max(1,...points.map(r=>r.total??0))
 const fmt=n=>n===null?'—':n.toLocaleString('zh-CN')+'+'
 const bars=points.map(({month,x,y,total,n,k})=>`<div class="purchase-point" role="listitem" aria-label="${month}月，${total===null?'无快照':'至少 '+total+' 件'}，覆盖 ${n+k} 个 ASIN"><b>${fmt(total)}</b><i class="${total===null?'empty':''}"><span style="height:${100*(x??0)/max}%"></span><span style="height:${100*(y??0)/max}%"></span></i><span>${month}月</span><small>${n+k}/${count}</small></div>`).join('')
 const rows=points.map(({month,x,y,total,n,k})=>`<tr><td>${month}月</td><td>${fmt(x)}</td><td>${fmt(y)}</td><td><b>${fmt(total)}</b></td><td>${n+k} / ${count}</td></tr>`).join('')
 return style+`<div class="purchase"><div class="purchase-head"><h3>${e(p.year)} 年 · 样本月购买量下限（件）</h3><span class="ba-quiet">${e(p.source)} · 截至 ${e(p.asOf)}</span></div>
 <div class="purchase-key"><span>已确认子体 ${p.sizes[0]}</span><span>变体关系未确认 ${p.sizes[1]}</span>月下方为有记录的 ASIN 数 / 样本数</div>
 <div class="purchase-grid" role="list">${bars}</div>
 <p class="ba-quiet">按表中全部 ASIN 汇总，包含自身商品。+ 表示快照时过去一个月的最低购买量，不能当作自然月销量。— 表示无快照。各月覆盖不同，请结合样本数看变化。</p>
 <details><summary>查看逐月汇总明细</summary><div style="overflow:auto"><table><thead><tr><th>月份</th><th>已确认子体</th><th>关系未确认</th><th>合计下限</th><th>覆盖 ASIN</th></tr></thead><tbody>${rows}</tbody></table></div><p class="ba-quiet">来源文件　${e(p.file)}</p></details></div>`
}
