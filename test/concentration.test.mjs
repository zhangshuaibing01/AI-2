import {aggregate,parseMonth} from '../src/concentration.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
const allowed=new Set(['A','B','C','D','E'])
const sheet='月份\tASIN\t卖家\t上架日期\t销量\t销售额USD\n2025-02\tA\tDemo\t2024-12-31\t10\t1,020.10\n2025-02\tB\tdemo\t2024-11-30\t20\t0\n2025-02\tC\tSecond\t\t5\t\n2025-02\tD\tThird\t\t4\t15\n2025-02\tE\tOther\t\t1\t50'
test('seller aggregation uses entire eligible population and calendar months',()=>{
 const rows=[...parseMonth(sheet,allowed).get('2025-02').values()]
 const calc=(metric,only=false)=>aggregate(rows,'seller',metric,'2025-02',3,only)
 const r=calc('sales')
 assert.equal(r.total,40)
 assert.equal(r.cr3,39/40)
 assert.equal(r.list[0].value,30)
 assert.equal(r.list[0].young,10)
 assert.equal(calc('sales',true).total,10)
 assert.equal(calc('revenue').total,108510)
 assert.equal(calc('revenue').valid,4)
 assert.equal(calc('floor').valid,0)
 assert.equal(aggregate(rows,'brand','count','2025-02',3,false).valid,0)
})
test('duplicate, out of scope and tier inputs cannot become sales',()=>{
 for(const s of [sheet+'\n'+sheet.split('\n')[1],sheet.replace('\tA\t','\tX\t'),sheet.replace('\t10\t','\t10+\t')])assert.throws(()=>parseMonth(s,allowed))
})
