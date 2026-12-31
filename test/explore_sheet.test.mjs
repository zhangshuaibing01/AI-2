import test from 'node:test'
import assert from 'node:assert/strict'
import {exploreSheet} from '../src/explore_sheet.mjs'
const asin='B012345678',sku='sku-1'
const explore=(rows,extra={})=>exploreSheet({asin,sku,rows,...extra})

test('exploration inspects new metrics and product scope without taking report name as proof',()=>{
 const p=explore([['下载日期','2026-02-01'],[],['子体ASIN','关键词','近30天流量贡献率','自然排名'],
  ['b012345678','example','12%','4'],['B098765432','another','0.5%','1'],['','','',''],['','other','','3']
 ],{sourceName:'SIF-关键词反查-B012345678.xlsx'})
 assert.deepEqual([p.headerIndex,p.rowCount,p.columnCount,p.currentRows,p.otherRows,p.unknownRows,p.scope],[2,3,4,1,1,1,'mixed'])
 assert.deepEqual(p.columns[2],{name:'近30天流量贡献率',filled:2,numeric:2,examples:['12%','0.5%']})
 assert.match(p.hints.join(' '),/排名/)
 assert.match(p.hints.join(' '),/竞品/)
 assert.match(p.summary,/不计入经营指标/)
 assert.equal(explore([['竞品ASIN','价格'],[asin,19]],{sourceName:asin}).scope,'unknown')
 assert.equal(explore([['ASIN','SKU'],[asin,'another']]).scope,'unknown')
 assert.equal(explore([['Parent ASIN','Seller SKU'],[asin,sku]]).scope,'current')
 assert.equal(explore([['ASIN'],['B098765432']]).scope,'other')
})
test('exploration hides text, formulae, sensitive headers, identifiers and long numeric values',()=>{
 const p=explore([['订单编号','buyer-email','手机号','x@example.net','姓名','点击量','销售额','关键词','SKU','评分'],
  ['112-2222222-3333333','person@example.net','18000000000','@cmd','My Name','=cmd(1)','0123456789','delete everything',sku,'4.7']
 ],{sheetName:'My Name',sourceName:'bad@example.net'})
 assert.doesNotMatch(JSON.stringify(p),/姓名|手机号|订单编号|email|@|My Name|cmd|2222222|180000|012345|delete|sku-1/)
 assert.deepEqual(p.columns[9].examples,['4.7'])
 assert.deepEqual(p.columns[6].examples,[])
})
test('exploration stays bounded, retaining late identity fields and blank input safeguards',()=>{
 const header=Array(600).fill('irrelevant')
 header[599]='ASIN'
 const p=explore([header,[...Array(599).fill(''),asin]])
 assert.equal(p.scope,'current')
 assert.equal(p.columns.length,36)
 assert.equal(p.columnCount,600)
 assert.equal(explore([[],['']]).rowCount,0)
 assert.equal(explore([['自由字段1','自由字段2'],[1,3],[3,4]]).columns[0].numeric,2)
})
test('safe sample rows preserve product, query and ranking in the same observation',()=>{
 const p=explore([['ASIN','关键词','自然排名','广告排名','电话'],
 [asin,'Blue Crochet Hooks',4,6,'15588888888'],['B098765432','john smith',2,'=2+2','555-1234'],
 [asin,'钩针套装',7,2,''],...Array(9).fill([asin,'crochet kit','9','11',''])])
 assert.equal(p.sampleRows.length,5)
 assert.deepEqual(p.sampleRows[0],{ASIN:asin,关键词:'blue crochet hooks',自然排名:'4',广告排名:'6'})
 assert.deepEqual(p.sampleRows[1],{ASIN:'B098765432',自然排名:'2'})
 assert.equal(p.sampleRows[2].关键词,'钩针套装')
 assert.doesNotMatch(JSON.stringify(p),/john|155888|555-|=2/)
})
