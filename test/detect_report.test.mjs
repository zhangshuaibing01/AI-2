import test from 'node:test'
import assert from 'node:assert/strict'
import {detectReport} from '../src/detect_report.mjs'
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
