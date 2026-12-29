import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {desk,context,extras} from '../src/workbench.mjs'
test('versioned desk pages, manual inputs, task feedback and scope',async()=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8').match(/CREATE TABLE ops_journal[^;]+;/)[0])
 d.exec(`CREATE TABLE market_competitors(owner_id,customer_id,store_id,connection_name,marketplace_id,self_asin,self_sku,monitor_status,source,asin);
 CREATE TABLE kw_keywords(id,owner_id,customer_id,store_id,connection_name,marketplace_id,asin,sku,archived,source,keyword);
 INSERT INTO kw_keywords VALUES('kw1',1,'customer','store','name','us','parent','',0,'manual','test keyword');
 CREATE TABLE chatgpt_analysis_reports(id,admission_id,owner_id,generation,sku,report_json,created_at,period_start,period_end,evidence_json);
 CREATE TABLE mcp_permanent_history(id,owner_id,source,dataset,period_start,period_end);`)
 const a={id:'a',generation:1,customer_id:'customer',store_id:'store',connection_name:'name',marketplace_id:'us',parent_asin:'parent',sku:'s',asin:'child'}
 const db={prepare(sql){return {bind(...args){return {all:()=>({results:sql.startsWith('SELECT DISTINCT a.id')?[a]:d.prepare(sql).all(...args)}),first:()=>d.prepare(sql).get(...args),run:()=>({meta:d.prepare(sql).run(...args)})}}}}}
 const report={state:'<unsafe>',stage:'stage',next:'next',tasks:[{title:'task',priority:'P1',due:'2027-01-01',criteria:'metric',reason:'reason'}],monthly:[{month:'2026-01',sales:33}]}
 assert.ok(extras(report));assert.equal(extras({monthly:[{month:'2026-01',sales:-1}]}),null)
 d.prepare("INSERT INTO chatgpt_analysis_reports VALUES('r','a',1,1,'s',?,1,'start','end','[]')").run(JSON.stringify(report))
 const run=(tab,body,origin='https://example.org')=>{
  const url=new URL('https://example.org/workspace?tab='+tab)
  return desk({request:new Request(url,body?{method:'POST',headers:{origin},body:new URLSearchParams(body)}:{}),url,db,owner:1,reply:(s,n)=>n||s,redirect:()=>303,scopeSql:''})
 }
 for(let i=0;i<7;i++){const body=await run(i);assert.ok(body.includes('AI-2'));assert.ok(!body.includes('<unsafe>'))}
 assert.match(await run(2),/test keyword/)
 assert.equal(await run(2,{op:'brief',goal:'test',revision:0}),303)
 const f={op:'update',revision:0,item:'r-0',phase:'执行中',note:'done'}
 assert.equal(await run(5,f,'https://other.org'),403)
 assert.equal(await run(5,f),303);assert.equal(await run(5,f),409)
 assert.equal(await run(5,{op:'new',priority:'P1',title:'manual',due:'2027-01-02'}),303)
 const c=await context(db,1,a,'s')
 assert.equal(c.brief.goal,'test');assert.equal(c.tasks.length,2);assert.equal(c.tasks[0].note,'done')
 assert.equal((await context(db,1,a,'another')).tasks.length,0)
 d.close()
})

import {progress} from '../src/goals.mjs'
test('P05 links a report task, preserves goal history and separates completion from progress',async()=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8').match(/CREATE TABLE ops_journal[^;]+;/)[0])
 d.exec("CREATE TABLE chatgpt_analysis_reports(id,admission_id,owner_id,generation,sku,report_json,created_at,period_start,period_end,evidence_json)")
 const t={title:'inspect ads',priority:'P0',due:'2026-01-01',reason:'reason',criteria:'metric'}
 d.prepare("INSERT INTO chatgpt_analysis_reports VALUES('r','a',1,1,'s',?,1,'start','end','[]')").run(JSON.stringify({tasks:[t]}))
 const a={id:'a',generation:1,customer_id:'c',store_id:'store',connection_name:'name',marketplace_id:'us',parent_asin:'parent',sku:'s',asin:'child'}
 const db={prepare(sql){return {bind(...args){return {all:()=>({results:sql.startsWith('SELECT DISTINCT a.id')?[a]:/market_competitors|kw_keywords/.test(sql)?[]:d.prepare(sql).all(...args)}),run:()=>({meta:d.prepare(sql).run(...args)})}}}}}
 const run=(body,query='')=>{
  const url=new URL('https://example.org/workspace?tab=10&product='+encodeURIComponent(JSON.stringify(['a',1,'s']))+query)
  return desk({request:new Request(url,body?{method:'POST',headers:{origin:url.origin},body:new URLSearchParams(body)}:{}),url,db,owner:1,reply:(s,n)=>n||s,redirect:()=>303,scopeSql:''})
 }
 assert.match(await run(),/inspect ads/)
 const goal={op:'goal',title:'ACOS <x>',start:'2026-01-01',due:'2026-01-31',unit:'%',baseline:'30',target:'20',token:crypto.randomUUID()}
 assert.equal(await run({...goal,due:'2026-02-30'}),400)
 assert.equal(await run(goal),303);assert.equal(await run(goal),409)
 const goalId='goal-'+goal.token
 const edit={op:'measure',item:goalId,revision:1,current:25,note:'manual'}
 assert.equal(await run(edit),303);assert.equal(await run(edit),409)
 const update={op:'feedback',item:'r-0',revision:0,goalId,phase:'已完成',note:'review',executed:'2025-06-01',before:'3%',after:'4%'}
 assert.equal(await run(update,'&version=missing'),404)
 assert.equal(await run({...update,goalId:'other'}),400)
 assert.equal(await run(update,'&version=r'),303)
 const html=await run(null,'&goal='+goalId)
 assert.match(html,/已完成 1 \/ 1/);assert.match(html,/50%/);assert.match(html,/ACOS &lt;x&gt;/)
 const c=await context(db,1,a,'s')
 assert.equal(c.goals.length,1);assert.equal(c.tasks[0].goalId,goalId);assert.equal(c.log.length,3)
 assert.equal((await context(db,1,a,'z')).goals.length,0)
 assert.equal((await context(db,1,{...a,generation:2},'s')).tasks.length,0)
 const planned={stage:'试销验证期',tasks:[t],sections:[{title:planTitle,body:'验证贡献｜销售不稳定｜核对单位贡献｜2026-01-10｜非正暂停｜1'}]}
 d.prepare("UPDATE chatgpt_analysis_reports SET report_json=? WHERE id='r'").run(JSON.stringify(planned))
 const plan=(await context(db,1,a,'s')).plans[0]
 assert.equal(plan.targets[0].outcome,'待验证')
 const screen=await run(null,'&version=r')
 assert.match(screen,/试销验证期/);assert.match(screen,/核对单位贡献/);assert.match(screen,/已完成 1 \/ 1/)
 const review={op:'review',item:plan.targets[0].item,revision:0,outcome:'未达标',note:'仍无费用'}
 assert.equal(await run(review,'&version=r'),303)
 assert.equal(await run(review,'&version=r'),409)
 assert.equal((await context(db,1,a,'s')).plans[0].targets[0].outcome,'未达标')
 d.prepare("UPDATE chatgpt_analysis_reports SET report_json=? WHERE id='r'").run(JSON.stringify({tasks:[t]}))
 d.prepare("INSERT INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload) VALUES(1,'a',1,'s','plan-r',1,?)").run(JSON.stringify({kind:'stagePlan',body:planned.sections[0].body}))
 assert.match(await run(),/验证贡献/)
 assert.match(await run(),/在 ChatGPT 中复盘/)
 assert.equal((await context(db,1,a,'s')).pendingReviews.length,2)
 const revised={...planned,sections:[...planned.sections,{title:'附表·执行复盘',body:'r-0｜1｜有效｜改善 #3｜保持观察\nstage-r-0｜1｜待验证｜缺少费用｜核对'}]}
 d.prepare("INSERT INTO chatgpt_analysis_reports VALUES('new','a',1,1,'s',?,2,'start','end','[3]')").run(JSON.stringify(revised))
 const after=await context(db,1,a,'s')
 assert.equal(after.pendingReviews.length,1)
 assert.equal(after.tasks.find(t=>t.item==='r-0').review.decision,'有效')
 assert.match(await run(),/保持观察/)
 assert.match(await run(null,'&version=r'),/执行前 3%/)
 assert.equal(await run({...update,revision:1,note:'supplement'},'&version=r'),303)
 const updated=await context(db,1,a,'s')
 assert.equal(updated.tasks.find(t=>t.item==='r-0').review,undefined)
 assert.equal(updated.pendingReviews.length,2)
 assert.equal(updated.reviewLog.length,2)
 assert.equal(progress({baseline:0,current:21,target:20}),100)
 d.close()
})

import {parsePlan,planTitle} from '../src/stage_plan.mjs'
test('stage targets require unique and exhaustive task coverage within deadline',()=>{
 const tasks=[{due:'2026-12-26'},{due:'2026-12-28'}]
 const row='保供｜阶段依据｜验证供给｜2026-12-28｜不加量｜'
 assert.deepEqual(parsePlan(row+'1,2',tasks)[0].indices,[0,1])
 for(const s of ['1','1,1','1,2,3','2,0',''])assert.deepEqual(parsePlan(row+s,tasks),[])
 assert.deepEqual(parsePlan(row.replace('12-28','12-27')+'1,2',tasks),[])
})

import {checkReviews,reviewTitle} from '../src/stage_plan.mjs'
test('ChatGPT reviews bind current scoped feedback and report evidence',()=>{
 const t={item:'a',revision:2,note:'done'}
 const verify=body=>checkReviews({sections:body?[{title:reviewTitle,body}]:[]},{tasks:[t],plans:[],pendingReviews:[t]},[3])
 const ok='a｜2｜有效｜对比 #3｜保留'
 verify(ok)
 verify('a｜2｜待验证｜缺后期数据｜下周复查')
 for(const bad of ['',ok.replace('2','1'),ok.replace('a','b'),ok.replace('3','4'),ok+'\n'+ok,ok.replace('#3','')])assert.throws(()=>verify(bad))
})

import {pendingReports} from '../src/stage_plan.mjs'
test('resume Amazon reports only for the exact active SKU scope',async()=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8').match(/CREATE TABLE chatgpt_mcp_requests[^;]+;/)[0])
 const db={prepare:q=>({bind:(...args)=>({all:()=>({results:d.prepare(q).all(...args)})})})}
 d.prepare("INSERT INTO chatgpt_mcp_requests(owner_id,request_id,admission_id,generation,operation,args_json,state,result_json) VALUES(1,'test','a',1,'conversion',?,'running',?)").run(JSON.stringify({sku:'s'}),JSON.stringify({amazonPending:{id:'private',nextPoll:10}}))
 const read=(sku,generation=1)=>pendingReports(db,1,{id:'a',generation},sku)
 assert.equal((await read('s'))[0].request_id,'test')
 assert.ok(!JSON.stringify(await read('s')).includes('private'))
 assert.equal((await read('s',2)).length,0)
 assert.equal((await read('z')).length,0)
 d.exec("UPDATE chatgpt_mcp_requests SET state='complete'")
 assert.equal((await read('s')).length,0)
})
