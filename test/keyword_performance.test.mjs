import {test} from 'node:test'
import assert from 'node:assert/strict'
import {summarize} from '../src/keyword_performance.mjs'
import {desk} from '../src/workbench.mjs'
const row={at:12,key:'apple',natural:null,naturalObserved:true,sp:'第1页第3位',spObserved:true}
test('coverage excludes unmatched, stale and carried-forward channels independently',()=>{
 const words=[row,{...row,at:11},{...row,natural:4,spOld:true},null].map(row=>({row}))
 const result=summarize(words,12)
 assert.equal(result.natural.rate,'50.0%')
 assert.equal(result.sp.rate,'100.0%')
 assert.deepEqual(result.rows.map(r=>r.status),['仅 SP','待核实','待核实','待核实'])
 assert.equal(summarize([],0).sp.rate,'—')
})
test('keyword performance is accessible without a report and respects child exclusions',async()=>{
 const product={id:'a',asin:'B000000001',parent_asin:'B000000002',generation:1,sku:'a',connection_id:'c',marketplace_id:'ATVPDKIKX0DER'}
 const db={prepare(sql){return {bind(){return {all(){return {results:
 sql.includes('SELECT DISTINCT a.id')?[product]:
 sql.includes('FROM kw_keywords')?[{id:'x',keyword:'Apple',value:'core'},{id:'y',keyword:'Excluded'},{id:'z',keyword:'Test <text>'}]:
 sql.includes('FROM p03_product_events')?[{object_type:'keyword_scope_rule',object_id:'y',details_json:'{"mode":"none"}'}]:
 sql.includes('FROM p02_keyword_rank_snapshot')?[{attempted_at:12,status:'partial',ranks_json:JSON.stringify({x:row})}]:[]}}}}}}}
 const url=new URL('https://example.org/workspace?tab=34')
 const html=await desk({db,owner:1,url,request:new Request(url),reply:s=>s,scopeSql:''})
 assert.match(html,/关键词表现<\/a>/)
 assert.match(html,/第1页第3位/)
 assert.match(html,/Test &lt;text&gt;/)
 assert.doesNotMatch(html,/Excluded/)
})
