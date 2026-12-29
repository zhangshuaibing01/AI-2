import test from 'node:test'
import assert from 'node:assert/strict'
import {searchSeries} from '../src/search_totals.mjs'
const word=(id,keyword,values)=>({id,keyword,history_json:JSON.stringify(values.map((volume,i)=>({date:'2026-02-'+['01','08','15','22'][i],volume})))})
const terms=[word(1,'Alpha',[2,0,6,8]),word(2,'beta',[3,4,null,9]),word(3,' ALPHA ',[2,0,6,8])]
test('same-period totals include all parent terms exactly once, retaining child restrictions for individual choices',()=>{
 const [total,one,...rest]=searchSeries(terms,[],new Set([1]))
 assert.equal(total.count,2)
 assert.deepEqual(total.week.map(p=>p.slice(1)),[[5,2],[4,2],[6,1],[17,2]])
 assert.deepEqual(total.month,[['2026-02',16,1]])
 assert.equal(total.derived,true)
 assert.equal(one.name,'Alpha')
 assert.equal(rest.length,0)
 assert.deepEqual(searchSeries([],[],new Set()),[])
})
test('direct monthly and daily totals use unique term/date pairs, with conflicts excluded',()=>{
 const [total]=searchSeries(terms,[
 {body:'关键词｜月份｜月搜索量\nAlpha｜2026-02｜1,000\nbeta｜2026-02｜21'},
 {body:'关键词｜日期｜日搜索量\nAlpha｜2026-02-01｜7\nbeta｜2026-02-01｜12\nbeta｜2026-02-01｜12\nAlpha｜2026-02-02｜1\nAlpha｜2026-02-02｜2\nbeta｜2026-02-02｜0\nAlpha｜2026-02-30｜99\nother｜2026-02-01｜100'}],new Set())
 assert.equal(total.derived,false)
 assert.deepEqual(total.month,[['2026-02',1021,2]])
 assert.deepEqual(total.day,[['2026-02-01',19,2],['2026-02-02',0,1]])
})
