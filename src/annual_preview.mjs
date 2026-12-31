import {schedule} from './annual_plan.mjs'
import {sum,adopt} from './annual_model.mjs'
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const num=n=>Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—'
const usd=x=>Number.isFinite(x)?'$'+num(x):'—'
const pct=x=>Number.isFinite(x)?(x*100).toFixed(1)+'%':'—'
const show=(row,k)=>k==='units'?num(row?.units):k==='margin'?pct(row?.sales>0&&row.profit!=null?row.profit/row.sales:null):usd(row?.[k]==null?null:row[k]/100)
const labels=[['units','销量 · 件'],['sales','销售额'],['profit','利润'],['margin','利润率']]
function chart(values){
 const peak=Math.max(...values,1e-9)
 return '<div class="ap-season" aria-label="月度分配">'+values.map((v,i)=>`<div><small>${pct(v)}</small><div><i style="height:${Math.max(0,v/peak*100)}%"></i></div>${i+1}月</div>`).join('')+'</div>'
}
function sheet(months,old,signals=[]){
 const line=(key,values,cls='')=>'<tr class="'+cls+'"><th scope="row">'+key+'</th>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
 return `<div class="ap-scroll" tabindex="0" role="region" aria-label="建议月度目标"><table class="ap-sheet">
 <thead><tr><th><span>月度分解</span></th>${months.map((_,i)=>'<th><span>'+(i+1)+'月</span></th>').join('')}</tr></thead><tbody>
 ${signals.filter(s=>s.monthly).map(s=>line(s.label+(s.label==='搜索'?' · 次':' · 件'),s.monthly.map(num),'ap-baseline')).join('')}
 ${old?line('原销量目标',old.months.map(r=>num(r.target.units))):''}
 ${labels.map(([k,label],i)=>line(label,months.map(m=>show(m,k)),i%2?'ap-real':'ap-goal')).join('')}
 </tbody></table></div>`
}
function detail(x,link,many){
 const total=x.months?sum(x.months.map(m=>m.units)):null
 const denom=sum(x.signals.map(s=>s.weight))
 const price=x.economics
 const sample=x.median&&price?' · 本品相对价差 '+pct(price.price/x.median-1):''
 const url='/workspace?tab=8&amp;item='+encodeURIComponent(JSON.parse(x.key)[0])
 return `<details ${many?'':'open'} class="ap-facts"><summary>${esc(x.store)}　${esc(x.asin)} · ${esc(x.sku)}　${total==null?'待补销量':num(total)+' 件'} ${x.blocked?' · 待核对':''}</summary>
 <div class="ap-factgrid"><div><small>销量基数 · 件 / 年</small><strong>${num(x.volume)}</strong><small>${esc(x.source||'待接入数据')}　${esc(x.window)}</small></div>
 <div><small>年度调整</small><strong>${pct(x.growth)}</strong><small>${x.signals.some(s=>s.yoy!=null)&&!x.reference?'同组年度变化加权':'未使用同比增长假设'}</small></div>
 <div><small>单价 / 单件利润</small><strong>${usd(price?.price)} / ${usd(price?.profit)}</strong><small>${esc(price?.label||'待接入数据')}</small></div>
 <div><small>竞品中位价 · 近 90 天</small><strong>${usd(x.median)}</strong><small>${x.priceCount} 个有效价格${sample}</small></div></div>
 <p>已登记竞品 ${x.registered} 个 · 适用关键词 ${x.terms} 个</p>
 ${x.signals.map(s=>`<div class="line"><span class="tag">${s.label} ${pct(s.weight/denom)}</span> ${esc(s.source||'自然天数')} ${s.start?esc(s.start+' 至 '+s.end)+' · '+s.members.length+' 项 · 同比 '+pct(s.yoy):''}
 ${s.members&&s.label!=='本品'?'<small>'+esc(s.members.slice(0,12).join('、'))+(s.members.length>12?' 等':'')+'</small>':''}</div>`).join('')}
 ${x.gaps.map(g=>'<div class="line">'+esc(g)+'</div>').join('')}
 ${x.report||x.refs.length?'<small>'+esc([x.report?'P04 '+x.report:'',x.refs.length?'核对记录 #'+x.refs.join('、#'):''].filter(Boolean).join(' · '))+'</small>':''}
 <div class="ap-actions">${many?link({scope:x.key,edit:'suggest'},'查看单品草案 →'):''}<a href="${url}">商品档案 ↗</a><a href="/workspace?tab=38&amp;product=${encodeURIComponent(x.key)}">上传与核验 ↗</a></div></details>`
}
export function preview({draft,token,plan,today,form,link}){
 const {items,months,target,year,usable}=draft
 const old=plan?schedule(year,plan):null
 const one=items.length===1?items[0]:null
 const missing=items.filter(x=>x.blocked).length
 const weights=target?.units?months.map(r=>r.units/target.units):one?.signals.some(s=>s.monthly)?one.weights:null
 let conflict='',weeks=''
 if(usable){
  try{
   const calculated=schedule(year,adopt(draft,plan,today,token))
   weeks='<details><summary>查看每周目标 · 跨月按周合并</summary>'+calculated.weeks.map(w=>'<div class="line">第 '+w.n+' 周　'+w.parts[0].key+' 至 '+w.parts.at(-1).end+'　'+num(w.target.units)+' 件 · 销售额 '+show(w.target,'sales')+' · 利润 '+show(w.target,'profit')+' · 利润率 '+show(w.target,'margin')+'</div>').join('')+'</details>'
  }catch(e){conflict='保留已固定的周目标后无法平衡，请先调整原周目标。'+e.message}
 }
 const intro=`<div class="row"><h2>${year} 年 · ${one?.reference?'竞品对标情景':'数据测算草案'}</h2>${link({},'返回原计划')}</div>`
 if(!items.length)return '<section>'+intro+'<p>当前没有可用于测算的已准入商品。</p><a href="/workspace?tab=7">查看商品准入 →</a></section>'
 return `<section>${intro}<p>${items.length} 个 SKU · ${items.length-missing} 个可测算 · 尚未保存</p>
 ${one?.reference?'<div class="warn">本品无可用销售基数。以下按同一批竞品年销量下四分位演示，不代表可实现销量。</div>':''}
 ${target?'<div class="ap-factgrid">'+labels.map(([k,l])=>'<div><small>'+l+'</small><b>'+show(target,k)+'</b><small>原目标　'+show(plan?.target,k)+'</small></div>').join('')+'</div>':''}
 ${!usable||conflict?'<div class="warn">'+esc(conflict||(!missing?'测算超出计划数值范围，请检查销量与单价。':'数据不足或利润异常，暂不能采用。下方按 SKU 列出缺项，未将缺失值计为零。'))+'</div>':''}
 ${weights?'<h3>月度占比 · '+(target?.units?'建议销量':'仅供安排节奏')+'</h3>'+chart(weights):''}
 ${months?sheet(months,old,one?.signals):''}
 ${weeks}
 ${usable&&!conflict?form('suggest')+'<input type="hidden" name="token" value="'+token+'"><label class="ap-reset"><input required type="checkbox" name="accept" value="yes"> 确认采用当前范围的全年及 12 个月目标，替换已有月目标，保留周固定值、已录入实绩和历史版本。不会改动其他范围。</label><button>确认采用草案</button></form>':''}
 </section><section><h2>测算依据与缺口</h2>${items.map(x=>detail(x,link,!one)).join('')}
 <details><summary>计算方法与适用范围</summary>
 <p>以美国太平洋时间为准，参考最近已结束的 12 个月，允许数据滞后两个月。只选同源、全程可比的登记子体和适用关键词。竞品估算不代表市场总量，搜索量不折算为销量。</p>
 <p>本品、竞品、搜索的月度占比按 60、25、15 加权，缺项时其余权重等比放大。无全年曲线时按天数。若本品仅有部分月份或连续 30 / 90 天，用已售件数除以对应日期权重，折算全年。</p>
 <p>只对连续两年的同组数据计算同比，每项限制在 ±15% 后按可用权重求平均，无同比时不加增长。金额按建议件数乘单价和单件利润计算。优先使用商品档案试算，其次为已核验的领星毛利，再次为已填齐月份的实际利润。竞品报价仅作定价对照。以上权重与限幅是预算假设，未校正断货或促销。</p>
 <p>汇总只加总所选范围内已准入的 SKU 草案，不叠加已有店铺或父体计划。采用后周目标按月内天数分配，优先保留人工固定周目标。</p></details></section>`
}
export function suggestionEntry(plan,link){
 const basis=plan?.basis
 return `<section class="row ap-entrypoint"><div><h2>根据经营数据制定计划</h2><small>本品销量 · 竞品趋势 · 关键词需求 · 单件利润　仅使用 AI-2 已存数据</small>
 ${basis?'<small>上次采用 '+esc(basis.date)+' · '+basis.items.length+' 个 SKU · '+(basis.edited?'已人工调整':'已采用')+'</small>':''}</div>${link({edit:'suggest'},'生成年度草案','btn')}</section>`
}
