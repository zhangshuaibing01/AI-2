import test from 'node:test'
import assert from 'node:assert/strict'
import {trafficData,trafficPanel} from '../src/traffic.mjs'
import {datedTraffic} from '../src/p02_period_traffic.mjs'

const a={id:'sample',generation:1,customer_id:'c',store_id:'s',connection_id:'p',asin:'B000000001',sku:'sku1'}
const window={start:'2025-02-01',end:'2025-02-03'}
const record=(id,dataset,payload,scope={})=>({id,dataset,source:dataset.startsWith('amazon')?'mixed':dataset==='conversion'?'lingxing':'sif',acquired_at:100,
 period_start:window.start,period_end:window.end,scope_json:JSON.stringify({...a,admission_id:a.id,...scope}),payload_json:JSON.stringify(payload)})
const panel=(records,query='',tab=22)=>trafficPanel({db:{prepare:()=>({bind:()=>({all:()=>({results:records})})})},a,owner:1,evidenceIds:records.map(r=>r.id),q:new URLSearchParams(query),selected:{id:'report'},tab,e:x=>String(x).replaceAll('<','&lt;'),stamp:String,urlFor:String})

test('ASIN sessions and SKU sessions stay separate, zero sessions never yield a conversion rate',async()=>{
 const p={sku:a.sku,asin:a.asin,grain:'sku_period',traffic:{sessions:0,pageViews:10,mobileAppSessions:0},sales:{units:2}}
 const rows=[record(1,'conversion',{sessions:40,units:5},{sku:undefined}),record(2,'amazon_sales_traffic',p),
 record(3,'amazon_sales_traffic',{...p,sku:'other'}),record(4,'amazon_sales_traffic',p,{connection_id:'other'})]
 assert.deepEqual(trafficData(rows,a).visits.map(x=>x.id),[2,1])
 const html=await panel(rows)
 assert.match(html,/会话数（次）<\/span><b>0<\/b>/)
 assert.match(html,/件数 \/ 会话<\/span><b>—<\/b>/)
 assert.match(html,/移动应用会话 0 次/)
 assert.doesNotMatch(html,/Infinity|NaN/)
 assert.match(await panel(rows,'sessions=1-2025-02-01'),/领星 · 店铺 ASIN · 2025-02-01 至 2025-02-03 · #1/)
})

test('SIF dated scores keep gaps and overview ratios stay scoped to their channel',async()=>{
 const t=datedTraffic({asin:a.asin,dates:[window.start,window.end],totalScore:[0,8],nfScore:[0,6],adScore:[0,2]},a.asin,window)
 const overview={asin:a.asin,period:'近7天',mode:'relative',total:10,overview:[{name:'广告',ratio:0.2,score:2}],ad:[{name:'<img>',ratio:1,score:2}]}
 const rows=[record(5,'live_sif_trend',{rows:[t]}),record(6,'period_traffic',overview,{sku:undefined})]
 const html=await panel(rows)
 assert.match(html,/总分有效 2 \/ 3 天/)
 assert.match(html,/2025-02-02<\/td><td>—<\/td>/)
 assert.match(html,/2025-02-01<\/td><td>0<\/td>/)
 assert.doesNotMatch(html,/100%<\/span>|<img>/)
 const other=await panel(rows,'sif=6-sif')
 assert.match(other,/广告渠道细分/)
 assert.match(other,/20%<\/span>/)
 assert.match(other,/100%<\/span>/)
 assert.match(other,/&lt;img>/)
 assert.doesNotMatch(other,/<img>|逐日明细/)
})

test('conversion pairs adjacent periods and only matches complete same-SKU Amazon orders',async()=>{
 const prior={...record(2,'conversion_prior',{sessions:100,orders:8,units:10}),period_start:'2025-01-29',period_end:'2025-01-31'}
 const current=record(1,'conversion',{sessions:100,orders:10,units:15})
 const page=await panel([prior,current],'',31)
 assert.match(page,/前期 8% · \+2 个百分点/)
 assert.match(page,/前期 10% · \+5 个百分点/)
 assert.match(await panel([record(4,'conversion',{sessions:0,orders:0})],'',31),/本期会话为 0/)
 const sku={sku:a.sku,asin:a.asin}
 const visits=record(6,'amazon_sales_traffic',{...sku,grain:'sku_period',traffic:{sessions:50},sales:{units:8,orderItems:7}})
 const metric={...sku,complete:true,rows:[{orders:2},{orders:3}]}
 const rows=[visits,record(7,'amazon_order_metrics',metric,{sku:'other'}),record(8,'amazon_order_metrics',{...metric,complete:false})]
 assert.match(await panel(rows,'',31),/缺少同周期订单数/)
 assert.match(await panel([...rows,record(9,'amazon_order_metrics',metric)],'',31),/订单转化率<\/span><b>10%/)
})

test('traffic structure keeps report and source selection separate from actual sessions',async()=>{
 const row={asin:a.asin,period:'近7天',mode:'relative',total:12,overview:[{name:'自然流量',ratio:0.75,score:9}]}
 const rows=[record(1,'conversion',{sessions:40}),record(2,'period_traffic',row),record(3,'period_traffic',{...row,period:'近30天'})]
 const html=await panel(rows,'sif=3-sif',32)
 assert.match(html,/渠道占比与趋势/)
 assert.match(html,/75%/)
 assert.match(html,/name="tab" value="32"/)
 assert.match(html,/name="version" value="report"/)
 assert.match(html,/value="3-sif" selected/)
 assert.doesNotMatch(html,/id="tf-sessions"/)
 assert.match(await panel(rows.slice(0,1),'',32),/未关联可核实的 SIF/)
})

test('structure connects ad and recommended SP slices only with matching child data',async()=>{
 const item=(name,ratio)=>({name,ratio})
 const overview={asin:a.asin,period:'近30天',mode:'relative',overview:[item('自然流量',.91),item('广告流量',.09)],ad:[item('SP(推荐)',.12),item('SB(常规)',.88)],recommend:[item('Customers frequently viewed',.33),item('<img>',.67)]}
 const render=t=>panel([record(9,'period_traffic',t)],'',32)
 const html=await render(overview)
 assert.equal((html.match(/<polygon /g)||[]).length,2)
 assert.match(html,/91%/)
 assert.match(html,/12%/)
 assert.match(html,/33%/)
 assert.doesNotMatch(html,/<img>|NaN|Infinity/)
 const partial=await render({...overview,recommend:[]})
 assert.equal((partial.match(/<polygon /g)||[]).length,1)
 assert.match(partial,/暂无可用占比/)
 assert.match(await render({...overview,ad:[item('SP',.5)]}),/未细分/)
 assert.match(await render({...overview,ad:[item('SP',.8),item('SB',.8)]}),/占比合计异常/)
})

test('structure can open an independent SIF observation with no report and isolates stores',async()=>{
 const t={asin:a.asin,mode:'relative',period:'近30天',overview:[{name:'自然流量',ratio:.59},{name:'广告流量',ratio:.41}],ad:[{name:'SP(常规)',ratio:1}]}
 const rows=[record(11,'period_traffic',t,{sku:undefined}),record(12,'period_traffic',t,{store_id:'another'}),record(13,'period_traffic',t,{generation:2})]
 const html=await panel(rows,'',32)
 assert.match(html,/59%/)
 assert.match(html,/更新 SIF 流量/)
 assert.doesNotMatch(html,/#12|#13/)
 const db={prepare:()=>({bind:()=>({all:()=>({results:rows})})})}
 const page=await trafficPanel({db,owner:1,a,evidenceIds:[],q:new URLSearchParams(),tab:32,e:String,stamp:String,urlFor:String})
 assert.match(page,/59%/)
 assert.match(page,/商品独立采集记录/)
 assert.doesNotMatch(page,/name="version"/)
 assert.match(await panel([],'',32),/tf-breakdown/)
})
