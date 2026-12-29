// Monetary amounts are integer cents. A blank entry is distinct from a recorded zero.
export const fields=['profit','units','sales']
export const names={profit:'利润',units:'销量',sales:'销售额',margin:'利润率'}
export class PlanError extends Error {}
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0)
const date=d=>d.toISOString().slice(0,10)
export function calendar(year){
 const months=[],weeks=[]
 for(let m=1;m<=12;m++){
  const days=new Date(Date.UTC(year,m,0)).getUTCDate()
  const month={m,days,key:'m'+m,parts:[]}
  for(let d=1;d<=days;){
   const start=new Date(Date.UTC(year,m-1,d))
   const daysLeft=7-(start.getUTCDay()+6)%7
   if(!weeks.length||daysLeft===7)weeks.push({n:weeks.length+1,parts:[]})
   const w=weeks.at(-1),len=Math.min(daysLeft,days+1-d)
   const part={key:date(start),end:date(new Date(Date.UTC(year,m-1,d+len-1))),days:len,m,n:w.n}
   month.parts.push(part)
   w.parts.push(part)
   d+=len
  }
  months.push(month)
 }
 return {months,weeks}
}
export function value(raw,k,signed=false){
 if(raw==null||!raw.trim())return null
 const s=raw.trim()
 if(!(k==='units'?/^\d{1,10}$/:/^-?\d{1,10}(?:\.\d{1,2})?$/).test(s)||(!signed&&s.startsWith('-')))
  throw new PlanError(k==='units'?'销量请填非负整数，最多 10 位。':'请检查金额或利润率，整数最多 10 位，小数最多两位。仅实际利润可填负数。')
 return k==='units'?Number(s):Math.round(Number(s)*100)
}
export function annualTarget(form){
 const target=Object.fromEntries(fields.map(k=>[k,value(form.get(k),k)]))
 const rate=value(form.get('margin'),'margin')
 if(!(target.units>0&&target.sales>0))throw new PlanError('年度销量和销售额必须大于零。')
 if(rate!=null){
  if(target.profit!=null||rate>10000)throw new PlanError('利润与利润率请二选一填写，目标利润率不能超过 100%。')
  target.profit=Number((BigInt(target.sales)*BigInt(rate)+5000n)/10000n)
 }
 if(target.profit==null||target.profit>target.sales)throw new PlanError('请填写目标利润或利润率，利润不能超过销售额。')
 return target
}

// Distribute the remainder by days, applying cumulative rounding so totals reconcile.
function allocate(rows,total,fixed,label){
 for(const row of rows)row.target={}
 for(const k of fields){
  const free=rows.filter(r=>fixed[r.key]?.[k]==null)
  const days=sum(free,'days')
  const left=total[k]-rows.reduce((s,r)=>s+(fixed[r.key]?.[k]??0),0)
  if(left<0||(!days&&left!==0))throw new PlanError(label+'的'+names[k]+'分配不平衡。请核对固定值，或留空部分时段用于自动分配。')
  let elapsed=0,used=0
  for(const r of rows){
   const custom=fixed[r.key]?.[k]
   if(custom!=null)r.target[k]=custom
   else{
    elapsed+=r.days
    const next=Math.round(left*elapsed/days)
    r.target[k]=next-used
    used=next
   }
  }
 }
 // Independent rounding can put an extra cent of profit in a period with no room.
 // Move only unfixed profit, preserving both the total and all manual assignments.
 const flexible=rows.filter(r=>fixed[r.key]?.profit==null)
 let excess=0
 for(const {target} of flexible){
  excess+=Math.max(0,target.profit-target.sales)
  target.profit=Math.min(target.profit,target.sales)
 }
 for(const {target} of flexible){
  const transfer=Math.min(excess,target.sales-target.profit)
  target.profit+=transfer
  excess-=transfer
 }
 if(excess||rows.some(r=>r.target.profit>r.target.sales))throw new PlanError(label+'内存在目标利润高于销售额的时段，请同时调整两项。')
}
export function summary(parts){
 const data=parts.filter(p=>p.actual).map(p=>p.actual)
 const totals=rows=>Object.fromEntries(fields.map(k=>[k,sum(rows,k)]))
 return {target:totals(parts.map(p=>p.target)),actual:data.length?totals(data):null,
  days:sum(parts,'days'),filled:data.length,count:parts.length}
}
export function schedule(year,plan){
 const {months,weeks}=calendar(year)
 allocate(months,plan.target,plan.fixed,'全年')
 for(const month of months){
  allocate(month.parts,month.target,plan.fixed,month.m+' 月')
  for(const p of month.parts)p.actual=plan.actual[p.key]??null
  Object.assign(month,summary(month.parts))
 }
 for(const week of weeks)Object.assign(week,summary(week.parts))
 return {months,weeks,year:summary(months.flatMap(m=>m.parts))}
}
export function metric(row,k){
 if(!row)return null
 return k==='margin'?row.sales?100*row.profit/row.sales:null:row[k]
}
export function result(row,k){
 const target=metric(row.target,k),actual=metric(row.actual,k)
 return {target,actual,completion:actual!=null&&target>0?100*actual/target:null}
}

export function editPlan(year,plan,form,month,today){
 const next=structuredClone(plan||{fixed:{},actual:{}})
 const {months}=calendar(year)
 const op=form.get('op')
 if(op==='plan'){
  next.target=annualTarget(form)
  if(form.get('reset')==='yes')next.fixed={}
 }else if(!plan)throw new PlanError('请先设定年度目标。')
 else if(op==='targets'||(op==='actual'&&month)){
  const actual=op==='actual',map=actual?next.actual:next.fixed
  for(const r of month?months[month-1].parts:months){
   if(actual&&r.key>today)continue
   const priorKey='prior-'+r.key
   if(!month&&form.has(priorKey)){
    const units=value(form.get(priorKey),'units')
    next.priorUnits??={}
    if(units==null)delete next.priorUnits[r.key]
    else next.priorUnits[r.key]=units
   }
   const row={}
   for(const k of fields){
    const key=r.key+'-'+k
    if(!form.has(key))throw new PlanError('表单不完整，请刷新后重新填写。')
    const n=value(form.get(key),k,actual&&k==='profit')
    if(n!=null)row[k]=n
   }
   if(!Object.keys(row).length){
    if(actual&&map[r.key])throw new PlanError('已保存的实际值不能直接清空，请填写更正后的数值。')
    delete map[r.key]
   }else{
    if(actual&&Object.keys(row).length!==3)throw new PlanError(r.key+' 起的时段请完整填写三项实际值，或整行留空。')
    map[r.key]=row
   }
  }
 }else throw new PlanError('未知操作，请刷新页面。')
 schedule(year,next)
 return next
}
