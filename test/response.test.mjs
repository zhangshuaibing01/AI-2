import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../src/worker.mjs'
import {topics} from '../src/response_topics.mjs'
import {helpData} from '../src/help.mjs'
const a={id:'example',generation:3,connection_id:'source',connection_name:'test',customer_id:'c',store_id:'s',store_name:'Demo',sku:'abc',asin:'B000000001',parent_asin:'B000000002',marketplace_id:'US'}
const product=encodeURIComponent(JSON.stringify([a.id,a.generation,a.sku]))
function setup(){
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
 db.exec("INSERT INTO admin(id) VALUES(1)")
 const DB={prepare:sql=>({bind:(...args)=>({
  all:()=>({results:sql.startsWith('SELECT DISTINCT a.id,')?[a]:db.prepare(sql).all(...args)}),
  first:()=>sql.startsWith('SELECT admin_id FROM sessions')?{admin_id:1}:db.prepare(sql).get(...args),
  run:()=>({meta:db.prepare(sql).run(...args)})
 })})}
 const view=(tab,params='',form)=>worker.fetch(new Request('https://example.invalid/workspace?tab='+tab+params,{
  headers:{cookie:'__Host-ai2_session='+'a'.repeat(64),origin:'https://example.invalid'},
  ...(form?{method:'POST',body:new URLSearchParams(form)}:{})
 }),{DB})
 const record=(dataset,p,t,overrides={})=>db.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'sif',?,'k',?,?,?)").run(dataset,t,JSON.stringify({...a,admission_id:a.id,...overrides}),JSON.stringify(p))
 return {db,view,record}
}
test('20 monitor pages, scoped help and navigation. No scheduled or account writes',async()=>{
 const {db,view}=setup()
 assert.equal(topics.length,20)
 for(const t of topics){
  const res=await view(t.tab)
  assert.equal(res.status,200,t.code)
  const html=await res.text()
  assert.ok(helpData(t.tab).purpose)
  assert.ok(html.includes('<h1>'+t.title+'</h1>'))
  assert.equal((html.match(/data-monitor="/g)||[]).length,8)
  assert.match(html,/class="response-menu" open/)
  assert.ok(html.includes('tab=106&amp;product='+product))
  assert.equal((html.split("</aside>")[0].match(/aria-current="page"/g)||[]).length,1)
 }
 assert.equal((await view(106,'&product=wrong')).status,403)
 assert.equal((await view(106,'',{})).status,405)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM ops_journal').get().n,0)
})
test('keyword positions retain page and slot, ignore unrelated scope and isolate GPT appendix',async()=>{
 const {db,view,record}=setup()
 db.exec("INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key) VALUES('kw',1,'test','c','s','US','B000000002','','example','example')")
 const add=(natural,date,scope)=>record('live_sif_ranks',{rows:[{keyword:'example',natural,naturalDate:date,naturalObserved:true},{keyword:'unrelated',natural:1,naturalObserved:true}]},Date.parse(date)/1000,scope)
 add('第1页第2位（本页30位）','2026-01-01')
 add('第1页第9位（本页30位）','2026-01-02')
 add(301,'2026-01-03',{sku:'another'})
 add(401,'2026-01-04',{generation:2})
 const report={sections:[{title:'附表·动态监控与应变',body:'M06｜变化原因｜<script>example</script>\nM07｜变化原因｜other-note'}]}
 db.prepare("INSERT INTO chatgpt_analysis_reports VALUES('r',1,'r','example',3,'source','c','s','B000000001','abc','2026-01-01','2026-01-04',?,'[]',1)").run(JSON.stringify(report))
 const html=await (await view(106)).text()
 assert.match(html,/后移/)
 assert.match(html,/&lt;script&gt;example/)
 assert.doesNotMatch(html,/301 名|401 名|其他记录|unrelated|<script>example|other-note/)
})
test('operator-confirmed proposal creates one pending P05 task, never changes the original',async()=>{
 const {db,view}=setup()
 const input={op:'manual',token:crypto.randomUUID(),monitor:'M06',adjustment:'新增任务',title:'复查位置',reason:'对比两次观测',criteria:'核对原词位',due:'2027-02-01',priority:'P1'}
 const submit=form=>view(10,'&product='+product,form)
 assert.equal((await submit({...input,previous:'unknown'})).status,400)
 assert.ok((await submit(input)).status<400)
 assert.equal((await submit(input)).status,409)
 const payload=JSON.parse(db.prepare('SELECT payload FROM ops_journal').get().payload)
 assert.equal(payload.phase,'待确认')
 assert.match(payload.reason,/^\[M06\]/)
 assert.match(await (await view(106)).text(),/复查位置/)
 assert.equal(db.prepare('SELECT count(*) AS n FROM ops_journal').get().n,1)
})
