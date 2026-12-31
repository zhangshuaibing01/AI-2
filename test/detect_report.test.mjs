import test from 'node:test'
import assert from 'node:assert/strict'
import {detectReport,inferOrigin,filePurpose} from '../src/detect_report.mjs'
import {reportGuide} from '../src/report_guide.mjs'
import {sources} from '../src/sheet_config.mjs'

const sample=(origin,cols,sourceName='export.xlsx',note='')=>detectReport({origin,sourceName,note,
 rows:[['US'],[],cols.split(','),cols.split(',').map(()=>1)]})

test('guide covers external sources once, SIF keyword reverse first',()=>{
 assert.deepEqual(reportGuide.map(x=>x[0]).sort(),sources.map(x=>x[0]).filter(s=>/^[AES]/.test(s)).sort())
 assert.deepEqual(reportGuide[0].slice(0,2),['S03a','关键词反查表'])
 assert.match(reportGuide[0][2],/^SIF → 关键词反查 → 下载表格/)
})
test('origin and report headers route the first six reports, ad types and internal files without choosing a table',()=>{
 for(const [code,table,cols] of [
  ['A01a','D01','seller-sku,asin1,status'],
  ['A02a','D06','amazon-order-id,sku,purchase-date,order-status,quantity'],
  ['A03a','D07','(Child) ASIN,Sessions - Total,Units Ordered'],
  ['E02a','D12','ASIN,品牌,月购买量,价格($)'],
  ['S03a','D15','关键词,自然排名,SP广告排名,月搜索量'],
  ['E05a','D15','关键词,自然排名,SP广告排名,月搜索量'],
  ['A12b','D22','Customer Search Term,Campaign ID,Clicks,Spend'],
  ['A11c','D22','Advertised ASIN,Campaign ID,Clicks,Spend'],
  ['A17a','D27','sku,asin,afn-fulfillable-quantity,afn-reserved-quantity'],
  ['E04a','D10','关键词,月搜索量,PPC竞价'],
  ['I01','D02','卖家SKU,用途场景,品牌型号'],
  ['I04','D24','SKU,采购价,单件头程']
 ]){
  const r=sample(code[0],cols,'订单-评论导出.xlsx')
  assert.deepEqual([r.code,r.table,r.headerIndex],[code,table,2],code)
 }
})
test('ambiguous or unidentified inputs do not default to a report',()=>{
 for(const [origin,cols] of [['A','ASIN,SKU'],['E','SKU,广告排名'],['S','关键词,流量占比,广告排名'],['S','seller-sku,asin1,status'],['A','asin,sku,数量'],['I','SKU,采购价,人工定位']]){
  assert.equal(sample(origin,cols,'关键词反查.xlsx','SIF 关键词反查').matched,false)
 }
 assert.throws(()=>sample('', 'Keyword,Organic Rank'))
 assert.equal(detectReport({origin:'S',rows:[['关键词','自然排名']]}).matched,false)
})
test('order range uses Pacific dates and ignores file name',()=>{
 const r=detectReport({origin:'A',sourceName:'销售与流量.xlsx', rows:[
  ['SKU','amazon-order-id','purchase-date','quantity'],
  ['1','2','2026-01-03T02:00:00Z',3],['1','1','2026-01-01T08:00:00Z',2]
 ]})
 assert.deepEqual([r.code,r.first,r.last],['A02a','2026-01-01','2026-01-02'])
})
test('infer only unambiguous platform names and require business columns with data',()=>{
 for(const [filename,origin] of [
  ['SIF-关键词反查-B000000001.xlsx','S'],['ＳｉＦ_反查流量词_美国.csv','S'],
  ['美国-卖家精灵-关键词反查.xlsx','E'],['SellerSprite_US_20261231.xlsx','E'],['seller-sprite-关键词.csv','E'],
  ['亚马逊后台-业务报告.txt','A'],['Seller Central_订单.csv','A'],['Amazon Ads-搜索词.csv','A'],
  ['自填产品资料.xlsx','I'],['内部台账.xlsx','I'],['SIF-卖家精灵-对比.xlsx',''],['Amazon_SellerSprite.csv',''],
  ['B0SIF00000.csv',''],['classify.xlsx',''],['关键词反查.xlsx',''],['SIF/export.xlsx','']
 ])assert.equal(inferOrigin(filename),origin,filename)
 assert.equal(sample('','关键词,自然搜索位次','SIF 关键词反查.csv').code,'S03a')
 assert.equal(sample('E','关键词,自然搜索位次','SIF 关键词反查.csv').code,'E05a')
 assert.equal(sample('','ASIN,SKU','卖家精灵_查竞品.xlsx').matched,false)
 assert.equal(sample('','关键词,流量占比,广告排名','SIF_关键词反查.xlsx').matched,false)
 assert.equal(detectReport({sourceName:'卖家精灵_反查.csv',rows:[['关键词','自然搜索位次']]}).matched,false)
})
test('distinguish keyword cost from demand only with supporting content and a clear hint',()=>{
 const cols='搜索词,月搜索量,PPC竞价($)'
 assert.equal(sample('S',cols).matched,false)
 assert.equal(sample('',cols,'SIF_推广成本.xlsx').code,'S02a')
 assert.equal(sample('',cols,'SIF_关键词需求.xlsx').code,'S01a')
 assert.equal(sample('','搜索词,月搜索量','SIF_推广成本.xlsx').code,'S01a')
 assert.equal(sample('','ASIN,Price(USD)','卖家精灵_查竞品.xlsx').code,'E02a')
 assert.equal(sample('','ASIN,预估月销量','SIF 调研销量.xlsx').code,'S05a')
 assert.equal(sample('','关键词,前三转化占比','卖家精灵_出单词.xlsx').code,'E04c')
 assert.equal(sample('','Traffic Source,Traffic Share','SIF 结构.xlsx').code,'S04a')
 assert.equal(sample('','ASIN,平均评分,评分数','卖家精灵_查竞品.xlsx').table,'D17')
 assert.equal(sample('','ASIN,属性名称,属性原值','卖家精灵_商品属性.xlsx').table,'D16')
})

const cpcFile='SIF-查关键词竞价cpcCategory_demo+search..._1234567890000.xlsx'
const adFile='SIF-查广告asinAdKwView_B000000001_1234567891111.xlsx'
test('dedicated bid and ad observations do not become search demand or measured ad performance',()=>{
 for(const field of ['市场CPC','PPC竞价($)','建议竞价']){
  const r=sample('','关键词,月搜索量,自然排名,'+field,cpcFile)
  assert.deepEqual([r.table,r.code],['D14','S02a'])
 }
 for(const rows of [
  [['关键词','月搜索量'],['query',100]],
  [['关键词','月搜索量','平均CPC'],['query',100,'-'],['',1,0.8]],
  [['关键词','市场CPA'],['query',100]]
 ]){
  const r=detectReport({sourceName:cpcFile,rows})
  assert.equal(r.matched,false)
  assert.match(r.reason,/竞价/)
 }
 for(const fields of ['关键词,月搜索量,广告排名','关键词,广告展示位置','Campaign ID,Clicks,Spend']){
  const r=sample('',fields,adFile)
  assert.equal(r.matched,false)
  assert.match(r.reason,/广告词观察/)
 }
})

test('file purpose distinguishes each extension without assigning an ASIN or business row',()=>{
 const cases=[
  [cpcFile,'D14'],[adFile,'D15'],
  ['SIF-查流量结构_美国站_20260101110000.xlsx','D20'],
  ['SIF-查推荐专栏-B000000001-US-推荐专栏流量趋势-2026.12.31.xlsx','D20'],
  ['SIF-查推荐专栏-B000000001-US-推荐专栏流量占比.xlsx','D20'],
  ['SIF-产品时光机asinSummary_demo+search.xlsx','D12'],
  ['SIF-流量时光机_流量变化_B000000001.xlsx','D20'],
  ['卖家精灵-关键词反查-ASIN透视-历史趋势keepa-B000000001.xlsx','D12'],
  ['卖家精灵-关键词反查-子ASIN透视-历史趋势keepa-B000000001.xlsx','D13'],
  ['卖家精灵-关联流量RelatedProducts-US-B000000001.xlsx','D20'],
  ['卖家精灵-关键词转化率KeywordConversionRate-US-demo query.xlsx','D14'],
  ['卖家精灵-关键词反查-AIN透视-销量趋势Sales-B000000001.xlsx','D13'],
  ['SIF-流量位竞争格局competePattern_20261231.xlsx','D14'],
  ['SIF-流量位竞品数量competeAsinAssay_20261231.xlsx','D14'],
  ['SIF-查销量boughtByAsin_20261231.xlsx','D12'],
  ['SIF-关键词转化率keywordConversion_light.xlsx','D14'],
  ['SIF-关键词反查asinKeywords_B000000001.xlsx','D15'],
  ['卖家精灵-查流量来源KeywordCompetitors-US-B000000001.xlsx','D20'],
  ['卖家精灵关键词反查-ReverseASIN-US-B000000001.xlsx','D15'],
  ['卖家精灵-关键词挖掘KeywordMining-US-light.xlsx','D10']
 ]
 const seen=new Set()
 for(const [file,target] of cases){
  const use=filePurpose(file)
  assert.equal(use?.target,target,file)
  assert.equal(use.asin,file.includes('B000000001')?'B000000001':'',file)
  assert.ok(use.usage.length>10)
  assert.doesNotMatch(use.title,/\d{4}/)
  assert.equal(sample('','说明,备注',file).matched,false)
  seen.add(use.title)
 }
 assert.equal(seen.size,cases.length)
 assert.equal(filePurpose('SIF-B000000001.xlsx'),null)
 assert.equal(filePurpose('sif_B000000001_b000000002.xlsx','查流量结构').asin,'')
 assert.equal(filePurpose('测试.xlsx','B000000001 关键词挖掘').asin,'')
 assert.equal(filePurpose('sif_b000000001.xlsx','查流量结构').asin,'B000000001')
})
