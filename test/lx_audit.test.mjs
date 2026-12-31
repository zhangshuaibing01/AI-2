import {test} from 'node:test'
import assert from 'node:assert/strict'
import {auditRows} from '../src/lx_audit.mjs'
import {sheetCoverage} from '../src/sheet_coverage.mjs'
test('业务覆盖不使用公共列、其他商品或空值，零有效，题号唯一',()=>{
 const c=sheetCoverage({D27:[{child_asin:'B000000001',evidence_id:1,available_units:0},{child_asin:'B000000002',evidence_id:2,reserved_units:3}]},[],{asin:'B000000001'})
 assert.equal(c.data.reduce((n,x)=>n+x.fieldTotal,0),427)
 assert.equal(c.data.find(x=>x.id==='D27').fieldHits,1)
 assert.equal(new Set(c.analysis.flatMap(x=>x.fields.map(y=>y.key))).size,133)
})
test('最新取样为权限错误时不沿用旧数据',()=>{
 const d={},p=[],a={sku:'sku'}
 const row=(id,o)=>({id,dataset:'lx_probe',payload_json:JSON.stringify({tool:'amazon_sales_order_list',...o})})
 auditRows([row(2,{state:'业务响应 8002'}),row(1,{state:'返回记录',lines:[{order_id:1,ordered_at:'2026-01-01'}]})],a,d,p,[])
 assert.equal(d.D06,undefined)
 assert.equal(d.D30.length,1)
 assert.equal(p[0].rows.length,71)
 assert.ok(p[0].rows.some(r=>r[3]==='无查看权限'))
})
