import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate,scenario,fourWeeks} from '../src/kc_model.mjs'
test('competition uses three shares and a matched price sample, never missing-as-zero',()=>{
 const r={click:.5,conversion:.7,top10:.8,m:{},list:['own','a','b','c'].map(asin=>({asin})),natural:{has:true,rank:'第1页第8位'}}
 const p=new Map([['own',{price:1}],['a',{price:18}],['b',{price:20}],['c',{price:22}]])
 const score=evaluate(r,p,'own',20)
 assert.equal(score.difficulty,67)
 assert.equal(score.priceScore,50)
 assert.equal(score.strength,59)
 assert.equal(evaluate({...r,top10:null},p,'own',20).difficulty,61)
 assert.equal(evaluate(r,p,'own',null).strength,null)
 assert.equal(evaluate({...r,natural:{has:false,rank:2}},p,'own',20).strength,null)
})
test('incremental contribution includes maintenance and promotion once',()=>{
 const v=scenario(6,8,[14,15,0,30,8,10])
 assert.equal(v.cost,1980)
 assert.equal(v.net,720)
 assert.equal(v.roi,720/1980)
 assert.equal(v.recovery,12)
 assert.equal(scenario(6,8,[14,15,50,30,0,10]).net,-770)
 assert.equal(scenario(null,8,[14,15,0,30,8,10]).roi,undefined)
 assert.equal(scenario(6,8,[14,15,null,30,8,10]).cost,undefined)
 assert.equal(scenario(6,8,[14,0,0,30,0,0]).roi,undefined)
})
test('growth never bridges a missing week',()=>{
 const points=Array.from({length:8},(_,i)=>({date:new Date(Date.UTC(2026,0,4+7*i)).toISOString().slice(0,10),volume:i>=4?20:10}))
 assert.deepEqual(fourWeeks(points,points[7].date),{total:80,growth:1})
 assert.equal(fourWeeks(points.slice(0,7),points[7].date),null)
})

test('inconsistent SIF totals stay unknown while preserving rank and peer fields',async()=>{
 const {competitionRecord}=await import('../src/keyword_competition.mjs')
 const row=competitionRecord({top_competitors:[{asin:'B000000001',total_share:0.9},{asin:'B000000002',total_share:1.2,price:15,monthly_orders:'20+'}]},null,null)
 assert.equal(row.list[0].price,15)
 assert.equal(row.list[0].orders,'20+')
 assert.ok(row.list.every(p=>p.total===null))
})
