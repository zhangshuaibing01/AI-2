import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate,selectPromotion,titleMatch,commonWeek,priorityOrder,fourWeeks} from '../src/kc_model.mjs'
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
test('onboarding screens applicable terms without campaign history or entered targets',()=>{
 const r={volume:1200,difficulty:35,cpa:5,cvr:.1,match:true,roi:.4,priceScore:null}
 assert.equal(selectPromotion(r,7).decision,'优先推广')
 assert.equal(selectPromotion(r,null).decision,'推广候选')
 assert.equal(selectPromotion({...r,mismatch:true},7).decision,'待核对')
 assert.equal(selectPromotion({...r,match:false},7).decision,'待核实相关性')
 assert.equal(selectPromotion({...r,cpa:null},7).decision,'待接入数据')
 assert.equal(selectPromotion({...r,pos:1},7).decision,'防守观察')
 assert.equal(selectPromotion({...r,difficulty:75},7).decision,'谨慎评估')
 assert.equal(selectPromotion({...r,trend:{growth:-.3}},7).decision,'谨慎评估')
 assert.equal(selectPromotion(r,5).decision,'暂缓')
 assert.equal(selectPromotion({...r,roi:.1},5.5).decision,'小额验证')
 assert.ok(priorityOrder({priority:0},{priority:2})<0)
 assert.ok(titleMatch('kit for adults','Craft Kit - Adults'))
 assert.ok(!titleMatch('hat','that'))
})
test('align on promotion week, keeping a real zero',()=>{
 const p=[{date:'2026-11-29',clickShare:0,conversionShare:.2,volume:100}]
 assert.equal(commonWeek(p,'2026-11-29').click,0)
 assert.equal(commonWeek(p,'2026-12-06'),null)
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
