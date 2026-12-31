import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSheet } from '../src/normalize.mjs';

const ctx={marketplace:'US',store:'test',asin:'B000000001',sku:'001',dateFrom:'2026-02-01',dateTo:'2026-02-28',sheetName:'sheet1',timezone:'America/Los_Angeles'};
const run=(code, table, rows, extra)=>normalizeSheet({...ctx,code,table,rows,...extra});
const orders=['amazon-order-id','order-item-id','asin','sku','purchase-date','order-status','item-status','quantity','item-price','last-updated-date','currency'];
const line=['001-0000000-0000001','0007',ctx.asin,ctx.sku,'2026-02-03T03:20:00Z','Shipped','Shipped','3','$1,287.50','2026-02-03T09:00:00Z','USD'];
const alter=changes=>Object.assign([...line],changes);
test('A01a: preserve SKU text, select only current identity, leave relation pending',()=>{
  const x=run('A01a','D01',[['Report'],[],['seller-sku','asin1','status','open-date'],['001','b000000001','Active','2025-09-14'],['001','B000000002','Active'],['002','B000000001','Active']]);
  assert.equal(x.headerIndex,2);
  assert.equal(x.records.length,1);
  const r=x.records[0];
  assert.equal(r.seller_sku,'001');assert.equal(r.source_locator,'sheet1!4');
  assert.equal(r.first_available_date,undefined);
  assert.ok(x.unverified.includes('relation_type'));
});
test('A02a: choose latest before excluding cancellations, retain distinct lines and partial cancellation',()=>{
  const same=alter({1:'0008'}),settled=alter({1:'0009'}),cancelled=alter({1:'0009',5:'Cancelled',9:'2026-02-04T00:00:00Z'});
  const x=run('A02a','D06',[[...orders,'取消件数'],line,line,[...same,1],settled,cancelled,alter({0:'P',5:'Pending'}),alter({0:'Q',6:'Canceled'}),alter({0:'R',4:'2026-03-02'}),alter({2:'B000000002'})]);
  assert.equal(x.records.length,2);
  const [a,b]=x.records;
  assert.equal(a.order_line_id,'0007');
  assert.equal(a.business_date,'2026-02-02');
  assert.equal(a.period_end,ctx.dateTo);
  assert.equal(a.item_amount,1287.5);
  assert.equal(b.ordered_units,3);assert.equal(b.cancelled_units,1);
});
test('A02a: no line ID is not a deduplication key, conflicting lines do not sum',()=>{
  const x=run('A02a','D06',[orders,alter({1:''}),alter({1:'',7:'4'}),alter({0:'S',1:''}),alter({0:'T'}),alter({0:'T',7:'4'})]);
  assert.deepEqual(x.records.map(r=>r.order_id),['S']);assert.equal(x.records[0].quality_status,'部分');
  assert.ok(x.issues.some(x=>x.includes('多行缺行号')));
});
test('A03a: interval sessions kept at child level, zero versus blank, no B2B or SKU duplication',()=>{
  const h=['(Parent) ASIN','(Child) ASIN','SKU','Sessions - Total','Sessions - Total - B2B','Page Views - Total','Units Ordered','Total Order Items','Ordered Product Sales','Featured Offer (Buy Box) Percentage'];
  const body=['B000000009',ctx.asin,'001','1,120','2','1,350',0,'',0,'75%'];
  const x=run('A03a','D07',[h,body,Object.assign([...body],{2:'002'}),Object.assign([...body],{1:'B000000003'})]);
  assert.equal(x.records.length,1);
  const r=x.records[0];assert.equal(r.seller_sku,undefined);
  assert.equal(r.sessions,1120);assert.equal(r.ordered_units,0);assert.equal(r.order_item_count,undefined);
  assert.equal(r.buy_box_share,.75);assert.equal(r.report_grain,'区间');assert.equal(r.business_date,undefined);
  assert.equal(run('A03a','D07',[h,body,Object.assign([...body],{3:0})]).records.length,0);
});
test('E02a: ignore self and price range, keep 50+ as lower bound only',()=>{
  const x=run('E02a','D12',[['ASIN','品牌','价格($)','评分','评论数','月购买量'],[ctx.asin,'self',1],['B000000002','Test','$10-15',4.7,'2,300','50+'],['B000000003','Test','$12.50',6,'','1.2K+ bought in past month']]);
  const [a,b]=x.records;
  assert.equal(a.child_asin,'B000000002');assert.equal(a.purchase_lower_bound,50);assert.equal(a.listed_price,undefined);assert.equal(a.review_count,2300);
  assert.equal(b.purchase_lower_bound,1200);assert.equal(b.rating,undefined);assert.equal(b.listed_price,12.5);
});
test('E05a/S03a: unknown and SP are distinct, reverse share is not keyword share',()=>{
  const x=run('E05a','D15',[['关键词','自然排名','广告排名','流量占比'],['term',0,3,'70%']]);
  const r=x.records[0];
  assert.equal(r.query_status,'待核');assert.equal(r.sp_position,undefined);assert.equal(r.total_share,undefined);
  const y=run('S03a','D15',[['关键词','自然排名','SP广告排名','曝光变体'],['term',6,3,'B000000003']]);
  const s=y.records[0];
  assert.equal(s.query_status,'有位');assert.equal(s.organic_rank,6);assert.equal(s.sp_position,'3');assert.equal(s.result_asin,'B000000003');
});
test('rank, share, demand and cost aliases stay source-specific, with ambiguous columns left out',()=>{
  const x=run('S03a','D15',[
    ['反查流量词','自然搜索位次','SP广告位排名','自然流量占比','SP广告流量占比','总流量占比','流量占比'],
    ['test',12,4,'15%','3%','18%','71%']
  ]);
  const [r]=x.records;
  assert.deepEqual([r.query_raw,r.organic_rank,r.sp_position,r.organic_share,r.sp_share,r.total_share],['test',12,'4',.15,.03,.18]);
  assert.ok(!Object.values(x.mapping).includes(6));
  const e=run('E05a','D15',[['Search Query','Organic Ranking','SP Ad Rank'],['test',10,3]]).records[0];
  assert.deepEqual([e.query_raw,e.organic_rank,e.sp_position],['test',10,'3']);
  const demand=run('E04a','D10',[['搜索词','月搜索量（次）'],['test','1,200']]);
  assert.equal(demand.records[0].search_volume,1200);
  const mixed=run('E04a','D10',[['搜索词','月搜索量（次）','周搜索量'],['test','1,200',240]]);
  assert.equal(mixed.records[0].search_volume,undefined);
  const cost=run('S02a','D14',[['流量词','PPC竞价($)'],['test','$1.50']]);
  assert.equal(cost.records[0].suggested_bid,1.5);
});
test('I01: facts remain manual. Other sheets accept explicit mapping; no inherited identity or forged evidence',()=>{
  const x=run('I01','D02',[['ASIN','用途','属性名','属性值','人工定位'],[ctx.asin,'A','size','S','主推']]);
  assert.equal(x.records[0].manual_role,'主推');
  assert.equal(x.records[0].value_basis,'人工事实');
  const rows=[['日期','甲','广告花费','来源编号','证据编号'],['2/10/2026','10','90','I01','fake']];
  const y=run('A11a','D22',rows,{mapping:{spend:2,clicks:1}});
  assert.equal(y.records[0].evidence_id,undefined);
  assert.equal(y.records[0].spend,90);assert.equal(y.records[0].clicks,10);
  assert.equal(y.records[0].business_date,'2026-02-10');assert.equal(y.records[0].source_code,'A11a');
  assert.throws(()=>run('A11a','D22',rows,{mapping:{spend:1,clicks:1}}));
});

test('E05a and S03a: independent source and rank for the same term, same day',()=>{
  const rows=[['关键词','自然排名','SP广告排名','排名日期'],['same term',5,3,'2026-02-04']];
  const other=[rows[0],['same term',8,1,'2026-02-04']];
  const items=[...run('E05a','D15',rows).records,...run('S03a','D15',other).records];
  assert.deepEqual(items.map(v=>[v.source_code,v.organic_rank,v.child_asin]),[['E05a',5,ctx.asin],['S03a',8,ctx.asin]]);
});
test('cross-site and invalid date guardrails. D27 snapshots stay per selected item',()=>{
  assert.equal(run('A02a','D06',[[...orders,'sales-channel'],[...line,'Amazon.ca']]).records.length,0);
  assert.throws(()=>run('A02a','D06',[orders,line],{dateTo:'2026-02-29'}));
  const x=run('A17a','D27',[['sku','asin','afn-fulfillable-quantity','afn-reserved-quantity'],['001',ctx.asin,'12',0],['002','B000000009',15,2]]);
  assert.equal(x.records.length,1);assert.equal(x.records[0].available_units,12);
  assert.equal(x.records[0].reserved_units,0);assert.equal(x.records[0].inventory_as_of,undefined);
});

test('reject other SKUs and ASINs in supporting tables, allow market rows and unaffiliated report layers',()=>{
  const ad=run('A11c','D22',[['Advertised SKU','Advertised ASIN','Campaign ID','Clicks'],['999',ctx.asin,'c',99],['001','B000000009','c',100],['001',ctx.asin,'c',1]]);
  assert.equal(ad.records.length,1);assert.equal(ad.records[0].clicks,1);
  assert.equal(run('A11a','D22',[['Campaign ID','Clicks'],['c',2]]).records.length,1);
  assert.equal(run('E03a','D13',[['ASIN','sales_volume'],['B000000009',15]]).records.length,1);
  assert.equal(run('A08a','D16',[['ASIN','title_text'],['B000000009','other']]).records.length,0);
});
