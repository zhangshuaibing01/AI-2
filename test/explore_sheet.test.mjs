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
test('SIF traffic and keyword fields keep current product, peer ranges and unrelated data separate',()=>{
 const fields='总流量得分、总流量占比、自然流量得分、广告流量得分、市场平均点击转化率、搜索量排名、自然流量、点击转化率、月销售额$、销售额$、价格$、销量、日期、月份、BSR排名、评分数、预估周曝光量、周ABA排名'.split('、')
 const point=(product,v)=>[product,...fields.map(name=>name==='日期'?'2026-02-01':name==='月份'?'2026-02':name==='总流量占比'?v+'%':v)]
 const p=explore([['ASIN',...fields],point(asin,3),...[5,6,7,8,9].map((v,i)=>point('B11111111'+i,v))],{sourceName:'查流量结构_美国站.xlsx'})
 assert.deepEqual(p.headers.slice(1),fields)
 assert.deepEqual([p.currentRows,p.otherRows,p.unknownRows],[1,5,0])
 assert.doesNotMatch(p.summary,/待核|待审/)
 assert.equal(p.breakdown.length,32)
 const find=(name,g)=>p.breakdown.find(x=>x.name===name&&x.scope===g)
 assert.deepEqual(find('总流量得分','current'),{name:'总流量得分',scope:'current',count:1,min:3,max:3,unit:'分'})
 assert.deepEqual(find('总流量占比','other'),{name:'总流量占比',scope:'other',count:5,min:5,max:9,unit:'%'})
 assert.equal(find('价格$','current').unit,'$')
 assert.equal(find('周ABA排名','current').unit,'名')
 assert.equal(p.sampleRows[0].日期,'2026-02-01')
 assert.equal(p.sampleRows[0].月份,'2026-02')
 assert.ok(p.hints.includes('日期字段覆盖 2026-02-01'))
 assert.ok(p.hints.includes('月份字段覆盖 2026-02'))
})
test('SIF date pivots retain channel and calendar granularity, including columns beyond the preview',()=>{
 const dates=Array.from({length:60},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10))
 const p=explore([['下载说明'],['ASIN','推荐专栏',...dates,'2026-01'],[asin,'Frequently Bought Together',...dates.map((_,i)=>i),120],
  [asin,'SP(推荐)',...dates.map((_,i)=>i*2)],['B999999999','SP(推荐)',200],['','汇总',300]],{sourceName:'查推荐专栏-B012345678-US-推荐专栏流量趋势'})
 assert.equal(p.headerIndex,1)
 assert.equal(p.breakdown.length,4)
 const f=p.breakdown.find(x=>x.name.startsWith('Frequently')&&x.count===60)
 assert.deepEqual([f.min,f.max,f.scope],[0,59,'current'])
 assert.match(f.name,/2026-01-01 至 2026-03-01/)
 assert.equal(p.breakdown.find(x=>x.scope==='other').min,200)
 assert.match(p.hints.join(' '),/推荐专栏/)
 assert.ok(!p.breakdown.some(x=>x.max===300))
})
test('unknown scope date trend, ad placements, distinct units and non-business cells',()=>{
 const p=explore([['广告位','广告排名','点击转化率','价格','电话','广告词'],
 ['SP(推荐)','3','2%','$3.20','18000000000','my name'],
 ['SP(推荐)','0',0.03,'€1.24','999999','crochet hooks'],
 ['SP(常规)','2','#N/A',null,'999999','knitting'],
 ['合计','500',0.44,600,'100000',''],
 ['SP(推荐)','18000000000','=sum(1)','1234567890','1234567890','']
 ],{sourceName:'查广告asinAdKwView_'+asin})
 assert.equal(p.scope,'unknown')
 assert.ok(p.breakdown.every(r=>r.scope==='unknown'))
 assert.deepEqual(p.breakdown.filter(x=>x.name.includes('点击转化率')).map(x=>x.unit),['%','原值'])
 assert.deepEqual(p.breakdown.filter(x=>x.name.includes('价格')).map(x=>x.unit),['$','€'])
 assert.equal(p.breakdown.filter(x=>x.unit==='名').length,2)
 assert.doesNotMatch(JSON.stringify(p),/180000|999999|my name|123456789|sum\(/)
 assert.ok(!p.breakdown.some(x=>x.max>=500))
 const d=explore([['指标','2026/02/01 10:00','2026/02/01 11:00','2026/02/31 12:00'],['广告流量','0','2',50]])
 assert.equal(d.breakdown[0].count,2)
 assert.equal(d.breakdown[0].max,2)
})
test('exploration remains bounded on very wide, mixed product spreadsheets',()=>{
 const header=['ASIN','推荐专栏',...Array(590).fill('近365天推荐专栏广告流量贡献率')]
 const p=explore([header,...[asin,'B123456789',''].map(id=>[id,'Customers who viewed this item also viewed',...Array(590).fill('1.20%')])])
 assert.equal(p.breakdown.length>0,true)
 assert.ok(p.breakdown.length<=48)
 assert.ok(Buffer.byteLength(JSON.stringify(p))<41000)
})
