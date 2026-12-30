const finite=Number.isFinite
const fraction=x=>finite(x)&&x>=0&&x<=1
export function midpoint(xs){
 const a=xs.filter(finite).sort((x,y)=>x-y)
 return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null
}
export function evaluate(r,profiles,asin,sale){
 const {click,conversion,top10,list}=r
 const gap=[click,conversion].every(fraction)?conversion-click:null
 const partial=!fraction(top10)
 const difficulty=gap===null?null:partial?Math.round(100*(3*click+4*conversion)/7):Math.round(30*click+40*conversion+30*top10)
 const peers=list.slice(0,10).filter(x=>x.asin!==asin).map(x=>x.profile||profiles.get(x.asin)).filter(Boolean)
 const prices=peers.map(p=>p.price).filter(v=>finite(v)&&v>0)
 const price=midpoint(prices)
 const priceScore=prices.length>=3&&finite(sale)&&sale>0?Math.round(100*prices.reduce((s,x)=>s+(x===sale ? 0.5:x>sale?1:0),0)/prices.length):null
 const rank=r.natural?.has?r.natural.rank:null
 const pos=Number.isSafeInteger(rank)?rank:typeof rank==='string'&&/^第1页第\d+位$/.test(rank)?Number(rank.slice(4,-1)):null
 const rankScore=pos>0?(pos<=3?100:pos<=10?85:pos<=20?65:pos<=50?40:20):null
 const strength=rankScore!==null&&priceScore!==null?Math.round((rankScore+3*priceScore)/4):null
 const cvr=r.m.cvr?.unit==='percent'&&finite(r.m.cvr.value)&&fraction(r.m.cvr.value/100)?r.m.cvr.value/100:null
 return {difficulty,partial,gap,price,priceScore,rankScore,strength,pos,cvr,coverage:prices.length,
 ratings:midpoint(peers.map(x=>x.rating)),reviews:midpoint(peers.map(x=>x.reviews))}
}
// Use a common observation week; never substitute a different week's concentration.
export function commonWeek(points,period){
 if(!Array.isArray(points)||!/^\d{4}-\d{2}-\d{2}$/.test(period)||new Date(period).getUTCDay()!==0)return null
 const p=points.find(x=>x?.date===period)
 return p&&Number.isSafeInteger(p.volume)&&p.volume>=0&&fraction(p.clickShare)&&fraction(p.conversionShare)
  ?{date:p.date,volume:p.volume,click:p.clickShare,conversion:p.conversionShare}:null
}
export function titleMatch(word,title){
 const tokens=v=>String(v||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
 const words=tokens(word).filter(w=>!['for','the','of','with','a','and','to','in'].includes(w))
 const terms=new Set(tokens(title))
 return !!words.length&&words.every(w=>terms.has(w))
}
export function selectPromotion(r,cap){
 const answer=(priority,decision,reason)=>({priority,decision,reason})
 if(r.failed)return answer(6,'待核对','最近一次更新未完成')
 if(r.expired)return answer(6,'待核对','分析周已超过 8 周，需更新')
 if(r.mismatch)return answer(6,'待核对','缺同周需求与推广成本')
 if(!finite(r.volume)||!finite(r.difficulty)||!(r.cpa>0))return answer(7,'待接入数据','缺'+[!finite(r.volume)&&'周搜索量',!finite(r.difficulty)&&'集中度',!(r.cpa>0)&&'市场 CPA'].filter(Boolean).join('、'))
 if(r.volume===0||r.cvr===0)return answer(5,'暂缓',r.volume===0?'当周无搜索量':'市场点击转化为零')
 if(finite(cap)&&cap<=r.cpa)return answer(5,'暂缓','市场获客成本已达保本线')
 if(!r.match&&!r.natural?.has)return answer(4,'待核实相关性','标题未覆盖且无自然排名佐证')
 if(r.pos>0&&r.pos<=3)return answer(3,'防守观察','自然前三，先核查增量空间')
 if(r.difficulty>=60)return answer(3,'谨慎评估','头部集中度较高')
 if(r.trend?.growth<=-0.2)return answer(3,'谨慎评估','近四周搜索量下降至少 20%')
 if(!finite(cap))return answer(2,'推广候选','竞争较低，单件利润待接入')
 if(r.priceScore!==null&&r.priceScore<25)return answer(1,'小额验证','售价处于竞品高位')
 if(!finite(r.cvr)||r.roi<0.2)return answer(1,'小额验证',!finite(r.cvr)?'市场转化率待接入':'预估回报不足 20%')
 return answer(0,'优先推广','相关、有需求且预估回报 ≥ 20%')
}
export function priorityOrder(a,b){
 return a.priority-b.priority||(b.date||'').localeCompare(a.date||'')||
  (a.difficulty??101)-(b.difficulty??101)||(a.cpa??Infinity)-(b.cpa??Infinity)||(b.volume??0)-(a.volume??0)
}
export function fourWeeks(points,end){
 if(!Array.isArray(points)||!Number.isFinite(Date.parse(end)))return null
 const byDay=new Map(points.filter(p=>p&&Number.isSafeInteger(p.volume)&&p.volume>=0).map(p=>[p.date,p.volume]))
 const week=i=>byDay.get(new Date(Date.parse(end)-604800000*i).toISOString().slice(0,10))
 const sum=i=>[0,1,2,3].reduce((s,j)=>s+week(i+j),0)
 const total=sum(0),before=sum(4)
 return Number.isFinite(total)?{total,growth:before>0?total/before-1:null}:null
}
