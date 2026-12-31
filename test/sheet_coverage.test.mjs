import test from 'node:test'
import assert from 'node:assert/strict'
import {sheetCoverage} from '../src/sheet_coverage.mjs'
import {analyzeSheets} from '../src/analyze.mjs'
import {dFields,questionList} from '../src/sheet_config.mjs'

const own='B000000001',sibling='B000000002',competitor='B000000003'
const ctx={store:'s',asin:own,sku:'a',marketplace:'US',siblings:[sibling],asOf:'2026-12-31'}
const base={evidence_id:'99',store_id:'s',marketplace:'US',child_asin:own,quality_status:'通过',source_code:'LX'}
const traffic={...base,report_level:'子 ASIN',report_scope:'全量',period_start:'2026-11-01',period_end:'2026-11-30',
 sessions:100,ordered_units:9,ordered_sales:245,currency_code:'USD'}
const lookup=(a,id)=>a.find(x=>x.id===id)

test('entire dictionary is represented, empty inputs have no coverage or fabricated zeros',()=>{
 const {data,analysis}=sheetCoverage()
 assert.equal(data.length,30)
 assert.equal(analysis.length,13)
 assert.equal(analysis.reduce((sum,x)=>sum+x.total,0),133)
 assert.equal(analysis.flatMap(x=>x.fields).length,questionList.length)
 for(const table of [...data,...analysis]){
  assert.equal(table.covered,0)
  assert.equal(table.valid,0)
  assert.equal(table.rows,0)
  assert.equal(table.total,table.gaps.length)
  assert.ok(table.source)
  assert.ok(table.gaps.every(x=>x&& !x.includes('undefined')))
  assert.ok(table.fields.every(x=>x.label&&x.key&&x.count===0))
 }
 for(const t of data)assert.ok(t.fields.every(f=>dFields[t.id].some(([k])=>f.key===k)))
})
test('do not reconstruct dates from observation timestamps or combine fields across rows',()=>{
 const r={...base,sales_volume:0,entity_level:'子体',sales_basis:'预估',period_type:'月',observed_at:'2026-12-31T02:00:00Z'}
 const incomplete=lookup(sheetCoverage({D13:[r]},[],ctx).data,'D13')
 assert.equal(incomplete.valid,0)
 assert.ok(incomplete.gaps.some(n=>n.includes('周期')))
 assert.equal(incomplete.fields.find(x=>x.key==='sales_volume').count,1)
 const complementary=lookup(sheetCoverage({D13:[r,{...r,sales_volume:null,business_date:'2026-10-01'}]},[],ctx).data,'D13')
 assert.equal(complementary.covered,complementary.total)
 assert.equal(complementary.valid,0)
 assert.ok(complementary.gaps.some(g=>g.includes('同一行')))
})
test('quality, evidence, period and ownership gate row readiness',()=>{
 const rows=[traffic,{...traffic,sessions:0,ordered_units:0,ordered_sales:0},
  ...[{quality_status:'待核'},{child_asin:sibling},{store_id:'other'},{evidence_id:null},{report_scope:'仅对照，上传期间重叠'},
    {period_start:'2026-11-31'},{period_start:'2026-12-01'},{sessions:0},{sessions:' '},{sessions:-1},{ordered_units:0.5},
    {dataset:'sheet_review'},{value_basis:'摘要'},{summaryOnly:true}].map(x=>({...traffic,...x}))]
 const d=lookup(sheetCoverage({D07:rows},[],ctx).data,'D07')
 assert.equal(d.valid,2)
 assert.equal(d.rows,rows.length)
 assert.equal(d.status,'部分覆盖')
 assert.equal(lookup(sheetCoverage({D07:[traffic]},[],ctx).data,'D07').status,'关键项齐备')
})
test('exclude siblings from competition, require share scope, do not turn relative scores into sessions',()=>{
 const offers=[own,sibling,competitor].map(child_asin=>({...base,child_asin,offer_time:'2026-11-01',brand_raw:'x',listed_price:10,currency_code:'USD'}))
 const channel={...base,business_date:'2026-11-01',channel:'推荐位',reported_share:0.2}
 const {data}=sheetCoverage({D12:offers,D20:[channel,{...channel,traffic_score:0},{...channel,share_base_scope:'推荐专栏'}]},[],ctx)
 assert.equal(lookup(data,'D12').valid,1)
 assert.equal(lookup(data,'D20').valid,2)
 assert.equal(lookup(data,'D19').valid,0)
})
test('stock, ledger, fee and ad rows require internally consistent evidence',()=>{
 const stock={...base,inventory_as_of:'2026-11-01T08:00:00Z',inventory_view:'FBA 快照',available_units:1}
 const fee={...base,posted_date:'2026-11-01',settlement_id:'X',fee_type:'佣金',signed_amount:-3,currency_code:'USD'}
 const ad={...base,campaign_id:'Z',report_level:'活动',business_date:'2026-12-01',impressions:100,clicks:2,
   spend:20,currency_code:'USD',attribution_status:'已成熟',attribution_window:'7天',attributed_orders:1,attributed_sales:41}
 const {data}=sheetCoverage({D27:[stock,{...stock,on_hand_units:0}],D25:[fee],D22:[ad,{...ad,clicks:101},{...ad,attribution_status:'未成熟'}]},[],ctx)
 for(const id of ['D22','D25','D27'])assert.equal(lookup(data,id).valid,1)
})
test('F tables count distinct questions and metrics only on accepted, evidenced results',()=>{
 const data={D07:[traffic]}
 const report=analyzeSheets(data,ctx)
 const {analysis}=sheetCoverage(data,[...report,...report,
  {question_id:'08-01',analysis_table_id:'F08',metric_name:'订单转化率',value_numeric:0.9},
  {question_id:'08-01',analysis_table_id:'F08',metric_name:'订单转化率',value_numeric:null,evidence_id:'99'},
  {question_id:'08-01',analysis_table_id:'F08',metric_name:'无关',value_numeric:1,evidence_id:'99'}],ctx)
 const f=lookup(analysis,'F08')
 assert.equal(f.covered,1)
 assert.equal(f.fields[0].count,3)
 assert.deepEqual(f.fields[0].missing,['去重订单数','订单转化率'])
 assert.equal(f.valid,6)
 assert.equal(lookup(analysis,'F11').covered,1)
 assert.ok(f.source.includes('D06'))
})
