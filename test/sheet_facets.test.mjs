import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sheetFacets} from '../src/sheet_facets.mjs'

const asin='B012345678',peer='B011111111'
const facets=(rows,params={})=>sheetFacets({origin:'S',asin,file:'SIF-'+asin+'.xlsx',sheetName:asin,rows,...params})
const obs=(...x)=>facets(...x).records

test('monthly estimates retain joint observations, no dates or IDs inferred from file/order',()=>{
 const rows=[[],['销量趋势'],['ASIN','月份','月销量','月销售额($)','平均单价'],
  [asin,'2025年11月','1,059','$32,744','$30.92'],
  ['','2026-11-01',0,0,'-'],
  ['','2026-13',93,'',''],
  ['合计','',1059,32744,'']]
 assert.deepEqual(obs(rows,{origin:'E'}),[
  {row:4,asin,period:'2025-11',units:1059,revenue:32744,avgPrice:30.92},
  {row:5,period:'2026-11',units:0,revenue:0},{row:6,units:93}])
 assert.deepEqual(obs([['月份','销量','销售额$'],['2026/2','600+','--'],['2026/3','140',4500]]),[{row:3,period:'2026-03',units:140,revenue:4500}])
 assert.deepEqual(obs([['日期','价格','价格$','评分'],['2026-2-30',11,12,4.5]]),[{row:2,rating:4.5}])
})

test('daily observations keep simultaneous prices, ranking, rating count and traffic measures separate',()=>{
 const rows=[['ASIN','日期','Buy Box 价格','价格$','Prime价格','Deal价格','列表价格','大类BSR','小类BSR','评分','评分数','评论数','自然流量','广告流量','卖家数'],
  [asin,'2026/11/20 1:05','$32.99',33,27,'$26',42,'#21,000',110,4.4,1700,310,80,18,2]]
 assert.deepEqual(obs(rows),[{row:2,asin,period:'2026-11-20 01:05:00',buyBox:32.99,price:33,primePrice:27,dealPrice:26,listPrice:42,bsr:21000,subBsr:110,rating:4.4,ratings:1700,reviews:310,organicTraffic:80,adTraffic:18,sellers:2}])
})

test('traffic score and percentage by ASIN stay separate, including zero and unrelated scope',()=>{
 const r=obs([['ASIN','总流量得分','总流量占比','自然流量得分','广告流量得分','自然流量占比(%)','广告流量占比'],
  [asin,'5,805.62','77.6417%','5476.81','328.81',94,'6%'],
  [peer,'6.26','0.0008','6.26','0','-','105']])
 assert.deepEqual(r[0],{row:2,asin,score:5805.62,share:77.6417/100,organic:5476.81,ad:328.81,organicShare:0.94,adShare:0.06})
 assert.deepEqual(r[1],{row:3,asin:peer,score:6.26,share:0.0008,organic:6.26,ad:0})
})

test('keyword placement, ad and search data never imply ASIN or shopper-level results',()=>{
 const rows=[['广告词','搜索量','搜索量排名','市场平均点击转化率','广告排名','自然位','SP广告排名','CPC','排名日期'],
  ['Light Up Crochet Hooks',3200,'#439', '4.2%',4,'1',0,'$1.2','2026-12-1']]
 assert.deepEqual(obs(rows),[{row:2,keyword:'light up crochet hooks',searchVolume:3200,searchRank:439,conversion:4.2/100,adRank:4,organicRank:1,cpc:1.2,rankDate:'2026-12-01'}])
})

test('placement shares and score use validated labels and explicit date intervals',()=>{
 const rows=[['时间段','推荐专栏名称','本期流量占比','本期流量得分','广告活动数量','广告词数量'],
  ['2026-07-19 → 2026-07-25 (美国时间)','Customers frequently viewed','35%','0.74',4,15],
  ['2026-08-30 至 2026-08-26','Recently bought and rated','53%',3,3,7]]
 assert.deepEqual(obs(rows),[
  {row:2,period:'2026-07-19',end:'2026-07-25',placement:'Customers frequently viewed',share:0.35,score:0.74,campaigns:4,keywords:15},
  {row:3,placement:'Recently bought and rated',share:0.53,score:3,campaigns:3,keywords:7}])
 assert.deepEqual(obs([['ASIN','推荐专栏','2026-10','2026-11'],[asin,'Customers frequently viewed','0','30%']]),[
  {row:2,asin,placement:'Customers frequently viewed',period:'2026-10',placementValue:0},
  {row:2,asin,placement:'Customers frequently viewed',period:'2026-11',share:0.3}])
 assert.deepEqual(obs([['日期','Customers frequently viewed','4 stars and above'],['2026-07',100,'30%']]),[
  {row:2,period:'2026-07',placement:'Customers frequently viewed',placementValue:100},
  {row:2,period:'2026-07',placement:'4 stars and above',share:0.3}])
})

test('multiple relationship types do not create extra products or directional links',()=>{
 assert.deepEqual(obs([['关联ASIN','关联类型','关联数','引流时间','价格','销量(父)','子体销量'],
  [peer,'看了又看 / 商品广告',2,'2026.12.3',23,400,'300+']]),
  [{row:2,relatedAsin:peer,relation:'看了又看、商品广告',relations:2,seen:'2026-12-03',price:23,parentUnits:400}])
})

test('horizontal monthly axes retain source rows, omit non-business dates and raw keys',()=>{
 assert.deepEqual(obs([['月份','2026-07','2026-08','2026-13'],['月销量',100,220,90],['月销售额',3000,6000,6000],['姓名','xx','yy','zz']]),[
  {row:2,period:'2026-07',units:100},{row:2,period:'2026-08',units:220},{row:3,period:'2026-07',revenue:3000},{row:3,period:'2026-08',revenue:6000}])
})

test('no free text, buyer information, formulas, non-market files or arbitrary identifiers',()=>{
 const rows=[['姓名','关键词','日期','ASIN','关联类型','广告活动名称','推荐专栏名称','价格','评论数','评分','评分数'],
  ['John','John Smith','2026-11-22','1234567890','x@example.com','John','18000000000','=SUM(1)','18000000000','4.7','012345'],
  ['John','@delete','2026-11-14','112-2222222-3333333','@cmd','John','John','€5.8',0,'20','-23']]
 assert.deepEqual(obs(rows),[{row:2,period:'2026-11-22',rating:4.7},{row:3,period:'2026-11-14',reviews:0}])
 for(const origin of ['A','I','',null])assert.deepEqual(obs(rows,{origin}),[])
 assert.deepEqual(obs([]),[])
})

test('size limit reports partial materialization and does not split records',()=>{
 const r=facets([['ASIN','关键词','日期','自然排名','广告排名'],...Array(10000).fill([asin,'钩针套装','2026-10-11',10,3])])
 assert.equal(r.truncated,true)
 assert.ok(r.records.length>1200)
 assert.ok(Buffer.byteLength(JSON.stringify(r))<=350000)
 assert.equal(r.records.at(-1).row,r.records.length+1)
})
