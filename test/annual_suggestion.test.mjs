import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {addMonth,monthAt,forecast,combine,adopt,basket} from '../src/annual_model.mjs'
import {schedule} from '../src/annual_plan.mjs'
import {planner} from '../src/calendar_plan.mjs'
import {annualPage} from '../src/annual.mjs'

function make(){
 return {year:2027,end:'2026-12',own:new Map(),search:new Map(),competitors:new Map(),economics:{price:12.5,profit:3.25}}
}
function fill(pool,key,f,n=12){
 for(let i=0;i<n;i++)addMonth(pool,'sample',key,monthAt('2026-12',-i),f(i))
}
test('Same-basket seasonality moves demand without equating search counts to unit sales',()=>{
 const input=make()
 fill(input.own,'own',()=>10)
 fill(input.competitors,'a',i=>i?10:200)
 fill(input.competitors,'b',i=>i?10:200)
 fill(input.search,'term',i=>i===2?100000:100)
 const base=forecast(input)
 assert.equal(base.signals.length,3)
 assert.ok(base.months[11].units>base.months[0].units)
 assert.ok(base.months[9].units>base.months[0].units)
 const draft=combine(2027,[base])
 assert.deepEqual(draft.target,{units:120,sales:150000,profit:39000})
 const actual={'2027-01-01':{units:1,sales:1200,profit:-100}}
 const old={actual,fixed:{'2027-01-01':{units:1}},priorUnits:{m1:0}}
 const plan=adopt(draft,old,'2026-12-30','test')
 assert.deepEqual(plan.actual,actual)
 assert.deepEqual(plan.priorUnits,old.priorUnits)
 assert.equal(schedule(2027,plan).weeks[0].target.units,1)
 assert.equal(schedule(2027,plan).year.actual.profit,-100)
 assert.throws(()=>adopt(draft,{...old,fixed:{'2027-01-01':{units:300}}},'',''))
})
test('Conflicts, incomplete cohorts and changing samples cannot generate a false growth rate',()=>{
 const input=make()
 fill(input.own,'own',i=>i<12?100:10,24)
 fill(input.competitors,'a',()=>100)
 fill(input.competitors,'b',()=>10,11)
 addMonth(input.competitors,'sample','a','2026-11',0)
 assert.equal(basket(input.competitors,input.end),null)
 const item=forecast(input)
 assert.equal(item.growth,.15)
 assert.equal(combine(2027,[item]).target.units,1380)
 assert.equal(combine(2027,[item,forecast(make())]).usable,false)
 assert.equal(combine(2027,[item,forecast(make())]).target,null)
})
test('New products need four full competitors to get an explicit standalone benchmark, not an aggregate',()=>{
 const x=make()
 for(const k of [4,1,2,3])fill(x.competitors,String(k),()=>k)
 assert.equal(forecast(x).months,null)
 x.allowReference=true
 assert.equal(forecast(x).reference,true)
 assert.equal(forecast(x).volume,12)
 fill(x.own,'zero',()=>0)
 assert.equal(forecast(x).blocked,true)
 assert.equal(forecast(x).reference,false)
})
test('Loss, absent margin, and zero activity never become approved profitable plans',()=>{
 const x=make()
 fill(x.own,'x',()=>10)
 for(const p of [null,{profit:-2,price:15},{profit:0,price:1}]){
  const item=forecast({...x,economics:p})
  assert.ok(item.months)
  assert.equal(combine(x.year,[item]).usable,false)
 }
})
test('SQLite annual preview reads registered rivals, reports, keywords and costs, verifies inputs and appends once',async t=>{
 const d=new DatabaseSync(':memory:')
 t.after(()=>d.close())
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec("INSERT INTO admin(id) VALUES(1)")
 const db={prepare(sql){return {bind(...args){const stmt=d.prepare(sql);return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})}}}}}
 const a={id:'A',generation:1,connection_id:'C',connection_name:'shop',customer_id:'K',store_id:'S',marketplace_id:'ATVPDKIKX0DER',parent_asin:'PARENT0001',asin:'SELF000001',sku:'S1',store_name:'Test <b>'}
 const id=p=>JSON.stringify([p.id,p.generation,p.sku])
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date())
 const end=monthAt(today.slice(0,7),-1)
 const year=Number(today.slice(0,4))+1
 const monthly=Array.from({length:12},(_,i)=>({month:monthAt(end,i-11),sales:10}))
 const history=[],rows=[]
 for(const m of monthly){
  for(let day=1;day<=31;day++){
   const date=m.month+'-'+String(day).padStart(2,'0')
   if(new Date(date).getUTCDay()===0&&new Date(date).toISOString().startsWith(date))history.push({date,volume:m.month.endsWith('-06')?300:20})
  }
  for(const asin of ['RIVAL00001','RIVAL00002','SELF000001','PAUSED0001'])rows.push({business_date:m.month+'-01',period_type:'月',entity_level:'子 ASIN',child_asin:asin,sales_volume:m.month.endsWith('-12')?1000:30})
 }
 d.prepare("INSERT INTO chatgpt_analysis_reports VALUES('rep',1,'req','A',1,'C','K','S','SELF000001','S1',?,?,?,'[]',1)").run(monthly[0].month+'-01',end+'-28',JSON.stringify({monthly}))
 d.exec("INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,asin,sku,keyword,normalized_key) VALUES('w',1,'shop','K','S','PARENT0001','','sample','sample')")
 d.prepare("INSERT INTO kw_parent_keyword_history(keyword_id,owner_id,history_json,status) VALUES('w',1,?,'success')").run(JSON.stringify(history))
 for(const asin of ['RIVAL00001','RIVAL00002','SELF000001','PAUSED0001'])d.prepare("INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,category,watch_level,monitor_status) VALUES(?,1,'shop','K','S','ATVPDKIKX0DER','PARENT0001','',?,'direct','normal',?)").run(asin,asin,asin.startsWith('PAUSED')?'paused':'active')
 const sc={...a,admission_id:a.id,code:'E03a',table:'D13',batch:'batch1',file:'test',count:rows.length,pages:1}
 d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'mixed','sheet_upload','doc',1,?,?)").run(JSON.stringify(sc),JSON.stringify({...sc,rows}))
 const cost=(revision,sale)=>d.prepare("INSERT INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload) VALUES(1,'A',1,'S1','unit-profit',?,?)").run(revision,JSON.stringify({asin:a.asin,inputs:{purchase:7,packing:0,freight:0,fx:7,sale,commission:10,returns:0,promotion:1,delivery:1,storage:1,extra:0}}))
 const run=(body,owner=1,scope=id(a),products=[a])=>{
  const url=new URL('https://example.org/workspace?tab=25&edit=suggest&year='+year+'&scope='+encodeURIComponent(scope))
  const request=new Request(url,body?{method:'POST',body:new URLSearchParams(body)}:{})
  return annualPage({db,owner,products,id,request,q:url.searchParams,render:(body,status)=>({body,status}),reply:(body,status)=>({body,status}),redirect:location=>({location,status:303})})
 }
 const missing=await run()
 assert.match(missing.body,/缺售价/)
 assert.doesNotMatch(missing.body,/确认采用草案/)
 cost(1,15)
 const html=(await run()).body
 assert.match(html,/确认采用草案/)
 assert.match(html,/关键词库 SIF/)
 assert.match(html,/RIVAL00001/)
 assert.doesNotMatch(html,/PAUSED0001/)
 assert.match(html,/竞品 25[.]0%/)
 assert.match(html,/Test &lt;b&gt;/)
 assert.doesNotMatch((await run(null,2)).body,/确认采用草案/)
 const token=s=>s.match(/name="token" value="([a-f0-9]+)"/)[1]
 const form={op:'suggest',accept:'yes',revision:0,token:token(html)}
 assert.equal((await run({...form,accept:''})).status,400)
 assert.equal((await run({...form,token:'invalid'})).status,409)
 cost(2,16)
 assert.equal((await run(form)).status,409)
 form.token=token((await run()).body)
 assert.equal((await run(form)).status,303)
 assert.equal((await run(form)).status,409)
 const logs=d.prepare("SELECT payload FROM ops_journal WHERE item LIKE 'annual-%'").all()
 assert.equal(logs.length,1)
 const saved=JSON.parse(logs[0].payload)
 assert.equal(saved.target.units,120)
 assert.equal(saved.target.sales,192000)
 assert.equal(saved.basis.items[0].signals.length,3)
 assert.ok(saved.fixed.m12.units>saved.fixed.m1.units)
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
 const date=monthAt(day.slice(0,7),3)+'-01'
 const q=new URLSearchParams({plan:1,product:id(a),date})
 const pace=await planner({q,products:[a],id,db,owner:1},day,[])
 assert.match(pace,/已采用 3 \/ 3 类趋势/)
 assert.match(pace,/1 个适用词/)
 assert.match(pace,/将勾选节点排入日历/)
 if(date.startsWith(year+'-'))assert.ok(pace.includes('窗口首月目标 '+saved.fixed['m'+Number(date.slice(5,7))].units+' 件'))
 assert.deepEqual(schedule(year,saved).year.target,saved.target)
 assert.match((await run(null,1,'',[a,{...a,sku:'S2'}])).body,/暂不能采用/)
})
