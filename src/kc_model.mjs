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
// Self-contained to share the exact formula with the nonce-protected browser preview.
export function scenario(cap,cpa,values){
 const [days,paid,extra,hold,organic,maintenance]=values
 const valid=n=>Number.isFinite(n)&&n>=0
 if(!(cpa>0&&valid(cpa)&&days>0&&Number.isInteger(days)&&valid(paid)))return {}
 const daily=paid*cpa,budget=days*daily
 if(!valid(extra))return {daily,budget}
 const initial=budget+extra
 if(!(hold>0&&Number.isInteger(hold)&&valid(maintenance)))return {daily,budget,initial}
 const cost=initial+hold*maintenance
 if(!Number.isFinite(cap)||!valid(organic)||!cost)return {daily,budget,initial,cost}
 const first=days*paid*cap-initial,dayNet=organic*cap-maintenance
 const net=first+hold*dayNet
 const recovery=first>=0?0:dayNet>0?Math.ceil(-first/dayNet):null
 return {daily,budget,initial,cost,net,roi:net/cost,recovery,threshold:cap>0?Math.max(0,(cost/cap-days*paid)/hold):null}
}
export function fourWeeks(points,end){
 if(!Array.isArray(points)||!Number.isFinite(Date.parse(end)))return null
 const byDay=new Map(points.filter(p=>p&&Number.isSafeInteger(p.volume)&&p.volume>=0).map(p=>[p.date,p.volume]))
 const week=i=>byDay.get(new Date(Date.parse(end)-604800000*i).toISOString().slice(0,10))
 const sum=i=>[0,1,2,3].reduce((s,j)=>s+week(i+j),0)
 const total=sum(0),before=sum(4)
 return Number.isFinite(total)?{total,growth:before>0?total/before-1:null}:null
}
