import test from 'node:test'
import assert from 'node:assert/strict'
import {benchmark,stageCoverage,intakeDetails} from '../src/intake.mjs'
import {sheetCoverage} from '../src/sheet_coverage.mjs'
import {detectReport} from '../src/detect_report.mjs'
const ctx={store:'1',asin:'B000000000',sku:'one',parent:'B000000009',siblings:['B000000004']}
test('intake scope keeps original IDs, removes optional obligations and inactive questions',()=>{
 const r=stageCoverage(sheetCoverage())
 assert.equal(r.data.length,26)
 assert.equal(r.analysis.flatMap(x=>x.fields).length,131)
 assert.equal(r.data.filter(x=>['D05','D23','D26','D28'].includes(x.id)).length,0)
 assert.ok(r.data.flatMap(x=>x.fields).every(x=>!['reason_code','reason_note','minimum_order_units','units_per_carton'].includes(x.key)))
 assert.ok(!r.analysis.flatMap(x=>x.fields).some(x=>x.inputs.includes('D23')))
})
test('competitive volume excludes self and siblings and de-duplicates the parent line',()=>{
 const h=['ASIN','','关联ASIN'];h[10]='父体';h[18]='月销量';h[21]='子体销量'
 const rows=[h],d={D03:[]}
 for(const i of [0,1,2,2,3,4,5]){
  const asin='B00000000'+i
  const row=[asin];row[10]='B123456789';row[18]='102';row[21]=i===3?'':i
  rows.push(row)
  if(i!==5)d.D03.push({evidence_id:'c'+i,competitor_asin:asin})
 }
 const panels=benchmark(d,ctx,[{origin:'E',id:7,name:'related',rows}],[])
 assert.deepEqual(panels[0].rows[0].slice(1,5),[3,3,2,3])
 assert.equal(panels[0].rows[1][4],102)
 assert.equal(d.D11[0].segment_units,3)
})
test('a product sheet can supply unit costs, copy and accessory facts without cross-SKU leakage',()=>{
 const rows=[['ASIN','SKU','采购成本','头程物流','币种','标题','五点1','配件清单','后台关键词'],[ctx.asin,'two','4','3','USD','other','other'],[ctx.asin,'one','2','1','USD','mine','point','kit','keys']]
 assert.equal(detectReport({origin:'I',rows}).table,'D24')
 const d={}
 intakeDetails(d,ctx,[{origin:'I',name:'产品',id:1,rows}],[])
 assert.equal(d.D02[0].product_contents,'kit')
 assert.equal(d.D16.find(r=>r.bullet_text).bullet_text,'point')
 assert.ok(!JSON.stringify(d).includes('other'))
})
