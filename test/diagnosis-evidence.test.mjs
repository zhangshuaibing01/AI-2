import test from 'node:test'
import assert from 'node:assert/strict'
import {extractP02Conversion,periodOperatingValues} from '../src/p02_diagnosis.mjs'
import {feeIssue,extractSkuFees} from '../src/profile_mcp.mjs'
import {skuCoverage} from '../src/p02_ad_campaigns.mjs'
import {datedTraffic} from '../src/p02_period_traffic.mjs'
import {normalizeSifKeywordRanks} from '../src/p02_keyword_ranks.mjs'
const scope={storeId:'1',asin:'B123456789',sku:'example'},window={start:'2026-01-01',end:'2026-01-02'}
const item={sid:'1',asin:scope.asin,msku:scope.sku,currency_code:'USD',volume:4}
test('ASIN source values never become verified profit without a mapping',()=>{
 const raw={...item,order_items:3,sessions_total:0,gross_profit:-7,order_profit:'3.21',purchase_costs:null}
 const c=extractP02Conversion(raw,'1',scope.asin,window)
 assert.equal(c.cvr,null)
 assert.deepEqual(c.flags,['orders_without_sessions'])
 assert.deepEqual(c.rawAmounts,{gross_profit:-7,order_profit:3.21})
 assert.equal(periodOperatingValues(raw,'1',scope.asin,window,c,[]).profit,undefined)
 assert.equal(extractP02Conversion({...raw,currency:'GBP'},'1',scope.asin,window).rawAmounts,undefined)
})
test('fee diagnostics preserve identity, currency and zero',()=>{
 assert.match(feeIssue(item,scope,window),/未返回四项/)
 assert.match(feeIssue({...item,msku:'other'},scope,window),/MSKU/)
 assert.equal(extractSkuFees({...item,selling_fee:0},scope,window).amounts.selling_fee,0)
 assert.equal(extractSkuFees({...item,selling_fee:2,currency:'CAD'},scope,window),null)
})
test('same ASIN does not imply same SKU',()=>{
 const a={asin:scope.asin,sku:scope.sku}
 assert.equal(skuCoverage([a,{...a,sku:'other'}],a.asin,a.sku,true),'shared')
 assert.equal(skuCoverage([a],a.asin,a.sku,false),'unknown')
 assert.equal(skuCoverage([a],a.asin,a.sku,true),'exclusive')
})
test('traffic preserves real dates and gaps',()=>{
 const v=datedTraffic({asin:scope.asin,dates:[window.start],totalScore:[3],nfScore:[2],adScore:[1]},scope.asin,window)
 assert.equal(v.daily[0].nfScore,2)
 assert.equal(v.daily[1].totalScore,null)
})
test('rank dates are channel specific; conflicting days stay unknown',()=>{
 const r={keyword:'example',organic_rank:3,organic_rank_date:window.start,sp_rank:2,sp_rank_time:window.start,sp_rank_date:window.end}
 const x=normalizeSifKeywordRanks({top_keywords:[r]},scope.asin).rows.get('example')
 assert.equal(x.naturalDate,window.start)
 assert.equal(x.spDate,'')
})
import {skuObservation} from '../src/profile_mcp.mjs'
test('MSKU observations survive missing fee columns but never mismatches',()=>{
 const row={...item,gross_profit:-5,commission:null,unrelated:'hidden'}
 const x=skuObservation(row,scope,window)
 assert.equal(x.counts.volume,4)
 assert.equal(x.amountsVerified,false)
 assert.deepEqual(x.rawAmounts,{gross_profit:-5})
 assert.equal(extractSkuFees(row,scope,window),null)
 for(const bad of [{sid:'2'},{seller_sku:'other'},{date_start:window.end},{currency:'EUR'}])assert.equal(skuObservation({...row,...bad},scope,window),null)
})
import {skuWindows} from '../src/chatgpt_bridge.mjs'
test('MSKU windows are bounded calendar months or exact periods',()=>{
 const w={start:'2024-01-01',end:'2024-03-31',targets:['msku_months']}
 assert.equal(skuWindows(w)[1].end,'2024-02-29')
 assert.equal(skuWindows({...w,end:'2024-04-30'}).length,0)
 assert.equal(skuWindows({...w,end:'2024-03-30'}).length,0)
 assert.deepEqual(skuWindows({...window,targets:['msku_compare']})[1],{start:'2025-12-30',end:'2025-12-31'})
})

test('daily SKU windows are bounded and inclusive across month boundaries',()=>{
 const input={start:'2024-02-27',end:'2024-03-01',targets:['msku_days']}
 const days=skuWindows(input)
 assert.deepEqual(days.map(d=>d.start),['2024-02-27','2024-02-28','2024-02-29','2024-03-01'])
 assert.ok(days.every(d=>d.start===d.end))
 assert.deepEqual(skuWindows({...input,end:'2024-03-02'}),[])
})
