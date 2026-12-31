import test from 'node:test'
import assert from 'node:assert/strict'
import {logic,evidencePlan} from '../src/decision_rules.mjs'
import {sheetCoverage} from '../src/sheet_coverage.mjs'
import {expandRaw} from '../src/reuse.mjs'
import {computeMore} from '../src/more_metrics.mjs'
const ctx={asin:'B012345678',sku:'demo',store:'s',store_id:'s',marketplace:'US'}
test('all business columns and question rules have a path even with no evidence',()=>{
 const m={coverage:sheetCoverage(),panels:{39:[]}}
 evidencePlan(m)
 const get=id=>m.panels[39].find(p=>p.id===id).rows
 assert.equal(get('businessFields').length,427)
 assert.equal(get('evidencePlan').length,30)
 assert.equal(get('decisionRules').length,133)
 for(const [key,,status] of get('decisionRules')){
  assert.equal(status,'无已算指标')
  assert.equal(logic[key].filter(Boolean).length,3)
 }
})
test('third party observations keep zeros and do not promote sibling relations',()=>{
 const header=['日期','Buybox价格($)'];header[17]='评分';header[18]='评分数'
 const row=['2026/1/1','32'];row[17]='4.5';row[18]='0'
 const h=[];h[2]='关联ASIN';h[37]='BuyBox卖家'
 const data={D12:[{source_locator:'related!2',seller_sku:'wrong',child_asin:'B098765432'}]}
 const tab={file:ctx.asin,id:1,origin:'E'}
 expandRaw([{...tab,name:'price',rows:[header,row,['2026/1/2','']]},{...tab,id:2,name:'related',rows:[h,['B098765432','','B876543210','','Blue']]}],data,ctx,new Set())
 assert.equal(data.D17[0].rating_count,0)
 assert.equal(data.D08.length,1)
 assert.equal(data.D12[0].seller_sku,undefined)
 assert.equal(data.D12[0].specification,'Blue')
 assert.equal(data.D20,undefined)
})
test('use only exclusive attributed terms and same-row shares, never impute missing shares',()=>{
 const term={seller_sku:'demo',customer_search_term:'light',evidence_id:'a',attributed_orders:0}
 const d={D22:[{...term,report_level:'搜索词 · 共享'},{...term,report_level:'搜索词 · SKU 独享'}],D14:[{query_raw:'bag',evidence_id:'b',source_code:'E-RAW',top3_click_share:.5,top3_conversion_share:.85},{query_raw:'other',evidence_id:'c',source_code:'E-RAW',top3_click_share:.5}]}
 const out=[]
 computeMore(d,out,ctx,{},{});assert.equal(d.D19.length,1);assert.equal(d.D19[0].purchases,0)
 assert.deepEqual(out.filter(x=>x.metric_name==='竞争难度分').map(x=>x.value_numeric),[70])
})
test('paired sessions split units without treating order items as unique orders',()=>{
 const rows=[['7天前期','a','b',100,10,20,null,80,4,7],['7天本期','c','d',90,6,9,null,48,2,8]]
 const out=[]
 computeMore({},out,ctx,{},{timePanels:[{id:'pairedPeriods',rows}]})
 assert.equal(out.find(x=>x.metric_name==='访问影响件数').value_numeric,-2)
 assert.equal(out.find(x=>x.metric_name==='件数影响').value_numeric,-11)
 assert.ok(!out.some(x=>x.metric_name==='去重订单数'))
})
