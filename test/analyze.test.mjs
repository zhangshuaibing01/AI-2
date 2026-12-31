import test from 'node:test'
import assert from 'node:assert/strict'
import {analyzeSheets} from '../src/analyze.mjs'
import {fFields,questionList} from '../src/sheet_config.mjs'

const context={asin:'B000000001',sku:'001',store:'fixture',marketplace:'US',asOf:'2026-02-01'}
const item={child_asin:context.asin,store_id:context.store,marketplace:'US',source_timezone:'America/Los_Angeles'}
const fixture=()=>{
  const D06=[],D07=[]
  for(const d of [1,2]){
    const date='2026-01-0'+d
    for(let i=1;i<=(d===1?4:5);i++) {
      D06.push({...item,order_id:date+'-'+i,order_line_id:'1',seller_sku:context.sku,
        order_status:'Shipped',source_code:'A02a',business_date:date,period_start:'2026-01-01',period_end:'2026-01-02',
        ordered_units:d===1?2:3,evidence_id:'o'+d+i})
    }
    D07.push({...item,source_code:'A03a',period_start:date,period_end:date,report_level:'子体',report_scope:'全量',
      sessions:d===1?100:200,ordered_units:d===1?8:15,evidence_id:'s'+d})
  }
  return {D06,D07}
}
const field=(rows,q,m)=>rows.find(r=>r.question_id===q && r.metric_name===m)
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)
const run=x=>analyzeSheets(x,context)
const contract=rows=>{
  const metrics=new Map(questionList.map(q=>[q[0],q[4]]))
  for(const r of rows){
    assert.deepEqual(Object.keys(r).sort(),fFields.map(f=>f[0]).sort())
    assert.ok(r.evidence_id && r.analysis_table_id==='F'+r.question_id.slice(0,2))
    assert.ok(metrics.get(r.question_id)?.includes(r.metric_name),r.question_id+' '+r.metric_name)
    assert.equal([r.value_numeric,r.value_text,r.value_date].filter(v=>v!=null && v!=='').length,1)
    if(r.value_numeric!==null) assert.ok(Number.isFinite(r.value_numeric))
    if(r.denominator!=null) assert.ok(r.denominator>0)
  }
}
test('07-04 reconciles units across both reports, deduplicates lines and handles offsets',()=>{
  const d=fixture(), r=d.D06[0]
  d.D06.push({...r},{...r,order_id:'wrong',store_id:'other'},{...r,order_id:'void',order_status:'Cancelled'})
  d.D07.push({...d.D07[0]},{...d.D07[1],report_level:'父体',sessions:1000})
  const out=run(d)
  contract(out)
  for(const [m,v] of [['访问影响件数',8],['转化影响件数',-6],['每单购买量影响件数',5],['差额残差',0],['订单差额',1]]){
    near(field(out,'07-04',m).value_numeric,v)
  }
  const lead=field(out,'07-04','主导因素')
  assert.equal(lead.value_text,'访问')
  assert.ok(lead.evidence_id.includes('s1') && lead.evidence_id.includes('o25'))
  near(field(out,'08-02','转化率差百分点').value_numeric,-1.5)
  near(field(out,'07-02','变化率').value_numeric,7/8)
})
test('08-01 counts orders independently of item lines, keeps the latest update and deducts partial cancellations once',()=>{
  const d=fixture(),r=d.D06[0]
  d.D06.push({...r,ordered_units:10,status_updated_at:'2026-01-02T00:00:00Z'})
  Object.assign(r,{ordered_units:2,cancelled_units:1,status_updated_at:'2026-01-03T00:00:00Z'})
  d.D06.push({...r,order_line_id:'2',evidence_id:'new'})
  const rows=run(d).filter(x=>x.current_window==='2026-01-01')
  const order=field(rows,'08-01','订单转化率')
  assert.equal(order.numerator,4)
  assert.equal(order.denominator,100)
  near(field(rows,'08-01','件数转化率').value_numeric,.08)
})
test('unverified windows, mixed scopes and missing evidence prevent decomposition',()=>{
  const checks=[d=>d.D06.pop(),d=>d.D07[0].sessions=0,d=>delete d.D07[0].ordered_units,
    d=>d.D07[0].report_scope='B2B',d=>d.D06[0].source_timezone='UTC',d=>d.D07[0].source_code='A03b',
    d=>d.D07[0].period_start='2025-12-31',d=>d.D07[0].period_start=d.D07[0].period_end='2026-02-01',
    d=>d.D06[1].order_status='Pending',d=>d.D06[1].evidence_id='',d=>d.D06[1].order_id=d.D06[0].order_id,
    d=>d.D06.push({...d.D06[0],order_line_id:''}),d=>d.D07.push({...d.D07[0],sessions:300})]
  for(const change of checks){
    const d=fixture();change(d);const out=run(d)
    assert.ok(!out.some(x=>x.question_id==='07-04'),String(change))
    contract(out)
  }
  const d=fixture()
  d.D07[0].sessions=0
  const rows=run(d).filter(x=>x.current_window==='2026-01-01')
  assert.equal(field(rows,'08-01','有效会话数').value_numeric,0)
  assert.equal(field(rows,'08-01','件数转化率'),undefined)
  assert.deepEqual(run({}),[])
})
test('actual contiguous traffic periods only; no zero filling',()=>{
  const d=fixture()
  const D07=Array.from({length:14},(_,i)=>({...d.D07[0],business_date:'2026-01-'+String(i+1).padStart(2,'0'),
    sessions:i<7?10:8,evidence_id:'x'+i}))
  assert.equal(field(run({D07}),'11-01','近7天会话差').value_numeric,-14)
  D07.splice(3,1)
  assert.equal(field(run({D07}),'11-01','近7天会话差'),undefined)
})
test('independent keyword sources, competitor lower bounds, price and stock limits',()=>{
  const rows=run({D01:[{...item,seller_sku:context.sku,evidence_id:'item'}],
    D02:[{...item,manual_role:'testing',use_case:'fixture',evidence_id:'manual'}],
    D12:[{...item,child_asin:'B000000002',purchase_lower_bound:50,evidence_id:'sale'}],
    D15:[{...item,query_raw:'term',source_code:'S03a',organic_rank:6,sp_position:'2',evidence_id:'s'},
      {...item,query_raw:'term',source_code:'E05a',organic_rank:2,evidence_id:'e'},
      {...item,query_raw:'term',source_code:'E05a',organic_rank:1,result_asin:'B000000002',evidence_id:'wrong'}],
    D22:[{...item,campaign_id:'fake',report_level:'活动',clicks:10,impressions:200,attributed_orders:1,attributed_sales:16,
      spend:4,currency_code:'USD',attribution_status:'已成熟',attribution_window:'7d',evidence_id:'ad'}],
    D25:[{...item,fee_type:'佣金',signed_amount:-2,currency_code:'USD',evidence_id:'fee'}],
    D27:[{...item,inventory_as_of:'2026-01-01',available_units:0,evidence_id:'stock'}]})
  contract(rows)
  assert.deepEqual(rows.filter(x=>x.metric_name==='自然排名分').map(r=>r.value_numeric),[85,100])
  assert.equal(field(rows,'03-02','观察日下限').value_basis,'下限')
  assert.equal(field(rows,'10-05','实际ACOS').value_numeric,.25)
  assert.equal(field(rows,'13-01','即时可售量').value_numeric,0)
  assert.ok(new Set(rows.map(x=>x.analysis_table_id)).size===10)
})
