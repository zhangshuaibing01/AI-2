import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import worker from '../src/worker.mjs'
import {nextSlot,checkDeadlines,scheduledInspections} from '../src/inspections.mjs'

function setup(){
 const db=new DatabaseSync(':memory:')
 db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
 db.exec(readFileSync(new URL('../migrations/003_inspections.sql',import.meta.url),'utf8'))
 const token='a'.repeat(64),origin='https://example.invalid'
 db.exec('INSERT INTO admin(id) VALUES(1)')
 db.prepare('INSERT INTO sessions VALUES(?,1,unixepoch()+60)').run(createHash('sha256').update(token).digest('hex'))
 const DB={prepare:sql=>({bind:(...args)=>({
  all:()=>({results:db.prepare(sql).all(...args)}),
  first:()=>db.prepare(sql).get(...args),
  run:()=>({meta:db.prepare(sql).run(...args)})
 })})}
 const page=(data,query='',from=origin)=>worker.fetch(new Request(origin+'/workspace?tab=20'+query,{
  headers:{cookie:'__Host-ai2_session='+token,origin:from},
  ...(data?{method:'POST',body:new URLSearchParams(data)}:{})}),{DB})
 const tick=()=>worker.scheduled({cron:'*/5 * * * *'},{DB})
 const history=()=>db.prepare('SELECT * FROM inspection_runs ORDER BY id').all()
 return {db,DB,page,tick,history}
}
const seed="INSERT INTO inspection_plans(owner_id,job,revision,cadence,hour,first_due) VALUES(1,'deadlines',1,'daily',9,unixepoch()-1)"
test('Beijing day boundaries and hourly cadence',()=>{
 const t=Date.parse('2026-01-01T16:00:00Z')/1000
 assert.equal(nextSlot('daily',0,t),t+86400)
 assert.equal(nextSlot('daily',9,t),t+9*3600)
 assert.equal(nextSlot('hourly',0,t-1),t)
 assert.equal(nextSlot('off',9,t),null)
 const events=[{due:'2026-01-01',kind:'task',title:'late'},{due:'2026-01-02'},{due:'2025-12-20',done:true}]
 assert.equal(checkDeadlines(events,t-1).warning,false)
 assert.deepEqual(checkDeadlines(events,t).details,['2026-01-01 · 任务 · 全局 · late'])
})
test('authenticated manual run, replay protection, filters and paused plan',async()=>{
 const {db,page,tick,history}=setup()
 const post={action:'run',job:'deadlines',revision:0,token:crypto.randomUUID()}
 assert.equal((await page(post,'','https://other.invalid')).status,403)
 assert.equal((await page({...post,job:'__proto__'})).status,400)
 assert.match(await (await page(null,'&view=runs')).text(),/暂无执行记录/)
 assert.equal(history().length,0)
 db.exec(`INSERT INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload)
 VALUES(1,'',0,'','calendar-test',1,'{"kind":"calendar","due":"2020-01-01","title":"<test>","status":"计划中"}')`)
 assert.equal((await page(post)).status,303)
 assert.equal((await page(post)).status,409)
 assert.equal(history()[0].state,'warning')
 assert.match(await (await page(null,'&state=warning')).text(),/&lt;test&gt;/)
 assert.match(await (await page(null,'&trigger_type=scheduled')).text(),/没有符合条件/)
 const plan={action:'plan',job:'deadlines',revision:0,hour:10,cadence:'daily'}
 assert.equal((await page(plan)).status,303)
 assert.equal((await page(plan)).status,409)
 assert.equal((await page({...plan,revision:1,cadence:'off'})).status,303)
 await tick()
 assert.equal(history().length,1)
 assert.match(await (await page(null,'&view=runs')).text(),/已暂停/)
})
test('one automatic execution per slot, including parallel ticks, keeps manual history',async()=>{
 const {db,tick,page,history}=setup()
 db.exec(seed)
 await page({action:'run',job:'deadlines',revision:1,token:crypto.randomUUID()})
 await Promise.all([tick(),tick()])
 await tick()
 assert.deepEqual(history().map(r=>[r.trigger_type,r.state]),[['manual','success'],['scheduled','success']])
 assert.match(await (await page(null,'&view=runs')).text(),/每天 09:00/)
})
test('failed and interrupted runs remain visible, retry succeeds',async()=>{
 const {db,DB,page,history}=setup()
 db.exec(seed)
 db.exec("INSERT INTO inspection_runs(owner_id,job,revision,trigger_type,run_key,started,state) VALUES(1,'deadlines',1,'manual','stale',unixepoch()-601,'running')")
 await scheduledInspections(DB,async()=>{throw Error('sensitive')})
 assert.equal((await page({action:'run',job:'deadlines',revision:1,token:crypto.randomUUID()})).status,303)
 assert.deepEqual(history().map(r=>r.state),['failed','failed','success'])
 assert.doesNotMatch(JSON.stringify(history()),/sensitive/)
})
test('data request timeouts, partial and old requests, no request payload in result',async()=>{
 const {db,page,history}=setup()
 const insert=db.prepare(`INSERT INTO chatgpt_mcp_requests(owner_id,request_id,admission_id,generation,operation,args_json,state,started_at,result_json)
  VALUES(1,?,'test',1,?,'{}',?,unixepoch()-?,?)`)
 for(const [op,state,age,pending] of [['a','failed',5],['b','partial',10],['c','running',181],['d','running',500,true],['ad_campaigns','running',87000,true],['f','failed',90000]]){
  insert.run(op,op,state,age,JSON.stringify({secret:'sensitive',amazonPending:pending}))
 }
 assert.equal((await page({action:'run',job:'requests',revision:0,token:crypto.randomUUID()})).status,303)
 assert.equal(history()[0].summary,'失败 1 · 部分完成 1 · 超时 2 · 完成 0 · 处理中 1')
 assert.doesNotMatch(JSON.stringify(history()),/sensitive/)
 assert.match(history()[0].details,/广告活动 · 超时 1 次 · 最近发起于 .*Amazon 异步报表超过 24 小时未取回/)
})

test('history pagination, exact filters and manual runs while paused',async()=>{
 const {db,page,tick,history}=setup()
 db.exec(seed)
 const plan={action:'plan',job:'deadlines',revision:1,hour:9,cadence:'off'}
 assert.equal((await page(plan)).status,303)
 await tick()
 assert.equal(history().length,0)
 for(let i=0;i<21;i++){
  const r=await page({action:'run',job:'deadlines',revision:2,token:crypto.randomUUID()})
  assert.equal(r.status,303)
 }
 const first=await (await page(null,'&job=deadlines&state=success&trigger_type=manual')).text()
 assert.equal(first.match(/class="record"/g).length,20)
 assert.match(first,/下一页/)
 const second=await (await page(null,'&job=deadlines&state=success&trigger_type=manual&page=2')).text()
 assert.equal(second.match(/class="record"/g).length,1)
 assert.match(second,/执行编号 #1</)
 assert.doesNotMatch(second,/下一页/)
})

test('P15 defaults to the collapsed 55 task catalog, no job or run is created',async()=>{
 const {db,page,history}=setup()
 const doc=await (await page()).text()
 assert.match(doc,/巡检任务 · 55/)
 assert.match(doc,/tab=20&amp;view=runs/)
 assert.doesNotMatch(doc,/class="ic-group" open|aria-checked="true"|undefined/)
 assert.equal((doc.match(/class="ic-group"/g)||[]).length,10)
 assert.equal((doc.match(/role="switch" aria-checked="false"/g)||[]).length,55)
 assert.equal((doc.match(/name="choice"/g)||[]).length,55)
 assert.equal((doc.match(/disabled title="核心数据待接入"/g)||[]).length,14)
 assert.equal((await (await page(null,'&fold=open')).text()).match(/class="ic-group" open/g).length,10)
 assert.equal((doc.match(/class="ic-block"/g)||[]).length,10)
 const rows=[...doc.matchAll(/<details data-task="(X\d+)" data-capacity="([ABCD])"[^>]*>([\s\S]*?)<\/details>/g)]
 assert.deepEqual(rows.map(m=>m[1]),Array.from({length:55},(_,i)=>'X'+String(i+1).padStart(2,'0')))
 assert.deepEqual([...'ABCD'].map(k=>rows.filter(m=>m[2]===k).length),[11,8,22,14])
 for(const [,id,cap,row] of rows){
  for(const key of ['数据需求','数据来源','当前可用范围','接口与判断依据','开启后检查'])assert.ok(row.includes(key),id+' '+key)
  assert.equal(row.includes('待接入数据'),['C','D'].includes(cap),id)
 }
 for(const action of ['run','plan']){
  assert.equal((await page({action,job:'X01',revision:0,token:crypto.randomUUID(),hour:7,cadence:'daily'})).status,400)
 }
 assert.equal(db.prepare('SELECT count(*) n FROM inspection_plans').get().n,0)
 assert.equal(history().length,0)
 assert.equal((await worker.fetch(new Request('https://example.invalid/workspace?tab=20'),{})).status,303)
})
test('P15 filters by capability, category, task and interface, preserves old execution links',async()=>{
 const {page}=setup()
 const get=async q=>(await page(null,q)).text()
 assert.match(await get('&group=广告&cap=D'),/显示 2 \/ 55 项/)
 assert.match(await get('&cap=C&find=购物车'),/data-task="X02"/)
 assert.match(await get('&find=ad_campaign_keyword_report'),/id="X21" open/)
 assert.match(await get('&find=x55'),/显示 1 \/ 55 项/)
 const unsafe=await get('&find='+encodeURIComponent('"><svg onload=alert(1)>'))
 assert.match(unsafe,/没有符合条件的巡检任务/)
 assert.doesNotMatch(unsafe,/<svg onload/)
 assert.match(await get('&job=requests&latest=1'),/id="history"/)
 assert.match(await get('&saved=deadlines'),/执行计划已保存/)
})

test('task schedule persists independently, checks stored inputs once, and stops on switch off',async()=>{
 const {db,DB,page,tick}=setup()
 const data={action:'schedule',task:'X01',choice:'daily-16',enable:'0',revision:0}
 assert.equal((await page(data)).status,303)
 assert.equal((await page(data)).status,409)
 const doc=await (await page(null,'&find=x01')).text()
 assert.match(doc,/value="daily-16" selected/)
 assert.match(doc,/aria-checked="false"/)
 assert.equal((await page({...data,task:'X03',enable:'1'})).status,400)
 assert.equal((await page({...data,task:'X56'})).status,400)
 assert.equal((await page({...data,choice:'daily-24'})).status,400)
 assert.equal((await page({...data,enable:'1',revision:1,choice:'hourly'})).status,303)
 assert.match(await (await page(null,'&find=x01')).text(),/aria-checked="true"/)
 const due=db.prepare('SELECT first_due FROM inspection_task_plans WHERE revision=2').get().first_due
 db.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES (1,'lingxing','listing','test',?,'{}','{}')").run(due-1)
 const {checkSavedInputs}=await import('../src/inspection_schedule.mjs')
 const count=()=>db.prepare('SELECT count(*) n FROM inspection_task_runs').get().n
 await tick()
 await checkSavedInputs(DB,due-1)
 assert.equal(count(),0)
 await Promise.all([checkSavedInputs(DB,due),checkSavedInputs(DB,due)])
 await checkSavedInputs(DB,due+5)
 assert.equal(count(),1)
 assert.match(await (await page(null,'&job=X01')).text(),/有更新的相关数据集 1 个/)
 await checkSavedInputs(DB,due+3600)
 assert.equal(count(),2)
 assert.match(await (await page(null,'&job=X01&state=warning')).text(),/未发现本周期更新/)
 assert.equal((await page({...data,revision:2,choice:'hourly'})).status,303)
 await checkSavedInputs(DB,due+7200)
 assert.equal(count(),2)
})

test('linked schedules use one timer and both editors see changes, stale settings refused',async()=>{
 const {db,page,history,tick}=setup()
 db.exec(seed)
 const post={action:'schedule',task:'X44',revision:1,choice:'daily-12',enable:0}
 assert.equal((await page(post)).status,303)
 await tick()
 assert.equal(history().length,0)
 assert.match(await (await page(null,'&view=runs')).text(),/已暂停/)
 assert.equal((await page({...post,revision:2,enable:1})).status,303)
 assert.match(await (await page(null,'&view=runs')).text(),/每天 12:00/)
 assert.equal((await page({action:'plan',job:'deadlines',revision:3,hour:8,cadence:'off'})).status,303)
 assert.equal((await page({...post,revision:3})).status,409)
 assert.match(await (await page(null,'&find=X44')).text(),/aria-checked="false"/)
 assert.equal((await page({...post,task:'X54',revision:0,enable:1})).status,303)
 assert.match(await (await page(null,'&find=X54')).text(),/aria-checked="true"/)
})
