import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {desk,context,extras} from '../src/workbench.mjs'
test('versioned desk pages, manual inputs, task feedback and scope',async()=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8').match(/CREATE TABLE ops_journal[^;]+;/)[0])
 d.exec(`CREATE TABLE market_competitors(owner_id,customer_id,store_id,connection_name,marketplace_id,self_asin,self_sku,monitor_status,source,asin);
 CREATE TABLE kw_keywords(owner_id,customer_id,store_id,connection_name,marketplace_id,asin,sku,archived,source,keyword);
 INSERT INTO kw_keywords VALUES(1,'customer','store','name','us','parent','',0,'manual','test keyword');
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
 const update={op:'feedback',item:'r-0',revision:0,goalId,phase:'已完成',note:'review'}
 assert.equal(await run(update,'&version=missing'),404)
 assert.equal(await run({...update,goalId:'other'}),400)
 assert.equal(await run(update,'&version=r'),303)
 const html=await run(null,'&goal='+goalId)
 assert.match(html,/已完成 1 \/ 1/);assert.match(html,/50%/);assert.match(html,/ACOS &lt;x&gt;/)
 const c=await context(db,1,a,'s')
 assert.equal(c.goals.length,1);assert.equal(c.tasks[0].goalId,goalId);assert.equal(c.log.length,3)
 assert.equal((await context(db,1,a,'z')).goals.length,0)
 assert.equal((await context(db,1,{...a,generation:2},'s')).tasks.length,0)
 assert.equal(progress({baseline:0,current:21,target:20}),100)
 d.close()
})
