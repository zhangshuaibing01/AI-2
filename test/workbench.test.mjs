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
