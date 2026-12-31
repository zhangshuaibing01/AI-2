import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {databasePanel} from '../src/database.mjs'

function fixture(){
 const sqlite=new DatabaseSync(':memory:')
 sqlite.exec('CREATE TABLE mcp_permanent_history(id INTEGER PRIMARY KEY,owner_id,source,dataset,scope_json,period_start,period_end,acquired_at,archived_at)')
 const a={id:'a1',generation:1,connection_id:'c',customer_id:'u',store_id:'s',asin:'A',marketplace_id:'US',sku:'one'}
 const put=(dataset,scope={},owner=1,source='lingxing',from='2025-12-01',to='2025-12-31')=>{
  sqlite.prepare('INSERT INTO mcp_permanent_history VALUES(NULL,?,?,?,?,?,?,?,?)').run(owner,source,dataset,JSON.stringify({...a,admission_id:a.id,...scope}),from,to,1,Date.parse('2026-12-30T16:00:00Z')/1000)
 }
 const db={prepare(sql){
  assert.match(sql,/^SELECT /)
  assert.doesNotMatch(sql,/payload_json/)
  return {bind:(...args)=>({all:async()=>({results:sqlite.prepare(sql).all(...args)})})}
 }}
 const read=(query,version)=>databasePanel({db,owner:1,version,a,product:'a1',q:new URLSearchParams(query),e:v=>String(v).replaceAll('<','&lt;'),stamp:String})
 return {put,read}
}
test('database scopes metadata without requiring a report and excludes storage fragments',async()=>{
 const {read,put}=fixture()
 put('daily_sales',{sku:undefined})
 put('sheet_original',{},1,'mixed','','')
 put('sheet_original_chunk')
 put('sheet_raw_page')
 put('not_visible',{},2)
 for(const key of ['generation','admission_id','store_id','customer_id','connection_id','asin','sku','marketplace_id'])put('not_visible',{[key]:'other'})
 const page=await read('')
 assert.match(page,/子 ASIN 共享/)
 assert.match(page,/上传原件<b>1/)
 assert.doesNotMatch(page,/not_visible|sheet_original_chunk|sheet_raw_page/)
 assert.match(await read('source=sheet'),/<small>#2</)
 assert.doesNotMatch(await read('source=sheet'),/<small>#1</)
 assert.match(await read('by=business&from=2025-12-31&to=2026-01-03'),/<small>#1</)
 assert.doesNotMatch(await read('by=business&from=2025-12-31'),/<small>#2</)
 assert.doesNotMatch(await read('to=2026-12-30'),/<small>#1</)
 assert.match(await read('from=2026-12-31&to=2026-12-31'),/<small>#1</)
 assert.match(await read('from=2026-02-30'),/检查日期/)
 assert.doesNotMatch(await read("kind=' OR 1=1 --"),/<small>#1</)
})
test('pagination, correct channel and safe metadata',async()=>{
 const {put,read}=fixture()
 for(let i=0;i<21;i++)put('amazon_sp_ad_states',{},1,'mixed')
 put('<script>')
 const html=await read('source=ads')
 assert.match(html,/下一页/)
 assert.doesNotMatch(html,/<script>|<small>#1</)
 assert.match(await read('source=ads&pg=2'),/<small>#1</)
 assert.doesNotMatch(await read('source=amazon'),/<small>#1</)
})

test('choosing a report keeps the same database counts and record IDs',async()=>{
 const {put,read}=fixture()
 put('sheet_original',{},1,'mixed')
 put('daily_sales')
 const extract=html=>html.match(/<div class="db-stats">.*?<\/div><\/div>|<small>#\d+<\/small>/gs)
 const first=await read('','report-1'),second=await read('','report-2')
 assert.match(second,/name="version" value="report-2"/)
 assert.equal(extract(first).length,3)
 assert.deepEqual(extract(first),extract(second))
})
