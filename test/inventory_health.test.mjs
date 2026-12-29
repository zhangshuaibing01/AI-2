import test from 'node:test'
import assert from 'node:assert/strict'
import {forecast,stockFacts,updateInventory} from '../src/inventory_health.mjs'
import {reportPages} from '../src/business_analysis.mjs'
import {questions} from '../src/operating_questions.mjs'

test('库存健康 opens a dedicated page',()=>{
 assert.equal(reportPages[questions.find(r=>r[0]==='库存健康')[3]].title,'库存健康')
})
test('inbound never increases sellable coverage and missing is not zero',()=>{
 const f=stockFacts({fba_available:0,inbound_shipped:50,sales7:0},false)
 assert.deepEqual(f,[0,null,50,null,null,null,0,null])
 assert.equal(forecast(f[0],2,30,7).gap,74)
 assert.equal(forecast(null,2,30,7).gap,null)
 assert.equal(forecast(12,null,30,7).gap,null)
 assert.match(forecast(12,0,30,7).status,/零销量/)
 assert.match(forecast(120,1,30,7).status,/积压/)
 assert.match(forecast(20,1,30,7).status,/断货/)
 assert.equal(forecast(10,1.1,10,1).gap,3)
})
test('Amazon requires unique inventory and complete days',()=>{
 const rows=Array.from({length:7},(_,i)=>({start:'2026-01-0'+(i+1),endExclusive:'2026-01-0'+(i+2),units:2}))
 const sales={rows,complete:true,granularity:'Day'}
 const inv={rows:[{fulfillable:3,reserved:0}],complete:true}
 assert.deepEqual(stockFacts(inv,true,sales,'2026-01-07'),[3,null,null,null,0,null,14,null])
 inv.rows.push(inv.rows[0])
 rows.pop()
 assert.deepEqual(stockFacts(inv,true,sales,'2026-01-07'),Array(8).fill(null))
})
test('stale admission blocked before calling Amazon',async()=>{
 let calls=0
 const db={prepare:()=>({bind:()=>({all:()=>({results:[{id:'a',generation:2}]})})})}
 assert.equal(await updateInventory({db,owner:1,a:{id:'a',generation:1,store_id:'amazon:TESTA:US'},service:{fetch(){calls++}}}),'failed')
 assert.equal(calls,0)
})

import {inventoryPanel} from '../src/inventory_health.mjs'
import {runInNewContext} from 'node:vm'
test('rendered planner handles edits without another request',async()=>{
 const db={prepare:()=>({bind:()=>({first:()=>({at:100,body:{fba_available:45,sales30:60}})})})}
 const html=await inventoryPanel({db,owner:1,a:{},nonce:'x',e:String,stamp:String,urlFor:()=>'',q:new URLSearchParams()})
 const field=value=>({value,valueAsNumber:Number(value),validity:{valid:true}})
 const fields={form:{addEventListener(){}},output:{},'#stock-rate':field(''),'#stock-lead':field('30'),'#stock-safe':field('7')}
 let draw
 const root={querySelector:k=>fields[k],addEventListener:(name,fn)=>{draw=fn}}
 runInNewContext(html.match(/<script nonce="x">([\s\S]*?)<\/script>/)[1],{document:{getElementById:()=>root}})
 assert.match(fields.output.innerHTML,/补货缺口 29 件/)
 fields['#stock-rate']=field('0')
 draw()
 assert.match(fields.output.innerHTML,/零销量/)
})
