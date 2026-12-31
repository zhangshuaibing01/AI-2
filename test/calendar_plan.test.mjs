import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {outlook,makeCycle,planner,saveCycle} from '../src/calendar_plan.mjs'
import {monthAt} from '../src/annual_model.mjs'
import {calendarPage} from '../src/calendar.mjs'

const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(2024,i+1,0)).getUTCDate())
const signal={label:'本品',end:'2024-12',weight:60,monthly:months}
const input={signals:[signal],listing:{price:1500},priceCount:4,median:14,drops:[],targets:{},economics:{profit:4},words:[{word:'fixture'}],cap:5}
test('P14 normalizes month length, avoids invented seasons, and accounts for changes in competitive pressure',()=>{
 assert.ok(outlook([signal],'2025-10-30').every(m=>m.index===100))
 assert.equal(makeCycle(input,'2025-10-30').steps.length,0)
 assert.equal(makeCycle({...input,signals:[]},'2025-10-30').months[0].index,null)
 const peak={...signal,monthly:months.map((x,i)=>i===2?x*4:x)}
 const before={...input,signals:[peak,{...peak,label:'搜索',weight:15}]}
 const p=makeCycle(before,'2025-12-30')
 assert.equal(p.anchor,'2026-03-01')
 assert.equal(p.mode,'分批推进')
 assert.equal(p.steps[0].start,'2026-01-15')
 const risk=makeCycle({...before,drops:['A','B']},'2025-12-30')
 assert.equal(risk.mode,'先验证，再决定投入')
 assert.ok(risk.steps.find(s=>s.key==='trial').start<p.steps.find(s=>s.key==='trial').start)
 const close=makeCycle(before,'2025-12-30','2026-01-01',4)
 assert.equal(close.end,'2026-01-04')
 assert.ok(close.steps.every(s=>s.start>='2025-12-30'&&s.start<=s.due))
 assert.ok(close.steps.some(s=>s.compressed))
})
test('P14 preview, stale evidence, SKU isolation, atomic adoption, manual adjustments and no duplicate milestones',async t=>{
 const d=new DatabaseSync(':memory:')
 t.after(()=>d.close())
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec('INSERT INTO admin(id) VALUES(1)')
 const db={prepare(sql){return {bind(...args){const stmt=d.prepare(sql);return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})}}}}}
 const a={id:'A',generation:1,connection_id:'C',connection_name:'shop',customer_id:'K',store_id:'S',marketplace_id:'ATVPDKIKX0DER',parent_asin:'PARENT0001',asin:'SELF000001',sku:'S1',store_name:'Test <b>'}
 const id=p=>JSON.stringify([p.id,p.generation,p.sku])
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
 const end=monthAt(today.slice(0,7),-1),date=monthAt(today.slice(0,7),3)+'-05'
 const q=new URLSearchParams({plan:1,product:id(a),date})
 const args={q,id,db,owner:1,products:[a],reply:(body,status)=>({body,status}),redirect:location=>({location,status:303})}
 const empty=await planner(args,today,[])
 assert.match(empty,/缺连续 12 个月/)
 assert.doesNotMatch(empty,/Test <b>/)
 const token=s=>s.match(/name="token" value="([a-f0-9]+)"/)[1]
 const f=new URLSearchParams({product:id(a),date,token:token(empty)})
 for(const k of ['price','trial','review'])f.append('step',k)
 const monthly=Array.from({length:12},(_,i)=>({month:monthAt(end,i-11),sales:10+i}))
 d.prepare("INSERT INTO chatgpt_analysis_reports VALUES('rep',1,'req','A',1,'C','K','S','SELF000001','S1',?,?,?,'[]',1)").run(monthly[0].month+'-01',end+'-28',JSON.stringify({monthly}))
 assert.equal((await saveCycle(args,f)).status,409)
 const actual=await planner(args,today,[])
 assert.match(actual,/P04 报告月销量/)
 assert.equal(d.prepare('SELECT count(*) n FROM ops_journal').get().n,0)
 f.set('token',token(actual))
 assert.equal((await saveCycle({...args,products:[]},f)).status,403)
 assert.equal((await saveCycle(args,f)).status,303)
 assert.equal((await saveCycle(args,f)).status,409)
 const rows=d.prepare('SELECT * FROM ops_journal').all()
 assert.equal(rows.length,3)
 const r=rows[0],x=JSON.parse(r.payload)
 assert.equal(x.cycle.anchor,date)
 const body=new URLSearchParams({...x,scope:id(a),item:r.item,revision:1,status:'已完成'})
 const request=new Request('https://test.invalid/workspace?tab=19',{method:'POST',body})
 assert.equal((await calendarPage({...args,request})).status,303)
 const saved=JSON.parse(d.prepare('SELECT payload FROM ops_journal WHERE revision=2').get().payload)
 assert.equal(saved.cycle.anchor,date)
 assert.equal(saved.status,'已完成')
 const preview=await planner(args,today,[{...saved,p:a,item:r.item,done:true}])
 assert.match(preview,/完成 1 \/ 1 项/)
 assert.match(preview,/已排期的运营计划/)
})
