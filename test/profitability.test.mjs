import test from 'node:test'
import assert from 'node:assert/strict'
import {profitPeriods} from '../src/profitability.mjs'

const a={id:'a',generation:1,connection_id:2,store_id:3,customer_id:4,asin:'A',sku:'S'}
const metric=value=>({verified:true,currency:'USD',value})
function record(value,prior=false,field='gross_profit',count=5,sales=100){
 return {period_start:prior?'2026-01-01':'2026-01-08',period_end:prior?'2026-01-07':'2026-01-14',
 scope_json:JSON.stringify({...a,admission_id:a.id}),payload_json:JSON.stringify({advertising:{currency:'USD'},operating:{
 profit:{...metric(value),field},units:metric(count),revenue:metric(sales),ad_spend:metric(9)}})}
}
test('profit keeps losses, ignores overlapping duplicates and compares equal periods only',()=>{
 const [x]=profitPeriods([record(-10),record(100),record(5,true)],a,'2026-01-14')
 assert.deepEqual([x.value,x.margin,x.per,x.delta,x.ads],[-10,-10,-2,-15,9])
})
test('zero denominators, mixed profit definitions, unverified values and other admissions',()=>{
 const [x]=profitPeriods([record(0,false,'net_profit',0,0),record(10,true)],a,'2026-01-14')
 assert.deepEqual([x.value,x.margin,x.per,x.delta],[0,null,null,null])
 const r=record(15)
 r.payload_json=r.payload_json.replace('"verified":true','"verified":false')
 assert.equal(profitPeriods([r],a,'2026-01-14')[0].value,null)
 assert.equal(profitPeriods([r],{...a,generation:2},'2026-01-14').length,0)
})
