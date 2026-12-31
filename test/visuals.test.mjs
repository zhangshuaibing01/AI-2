import test from 'node:test'
import assert from 'node:assert/strict'
import {buildVisual,topics} from '../src/visual_model.mjs'
import {visualHTML,visualFrame,reportView} from '../src/visual_ui.mjs'
import {sheetCoverage} from '../src/sheet_coverage.mjs'
import {stageCoverage} from '../src/intake.mjs'
import {sheetTabs} from '../src/sheet_config.mjs'
const item={id:'one',asin:'A111111111',generation:2,sku:'SKU & A'}
const mock=(...panels)=>({active:stageCoverage(sheetCoverage()),panels:{39:[],40:panels,41:[],42:[]}})
const pairs={id:'pairedPeriods',rows:[
 ['7天本期','2026-03-08','2026-03-14',90,9,12,10,120,30,601,60],
 ['7天前期','2026-03-01','2026-03-07',100,20,23,20,230,40,602,160],
 ['30天本期','2026-02-13','2026-03-14',160,24,30,15,300,80,603,0]
]}
test('17 fixed question frames keep three slots and all 131 active drill downs on empty and populated products',()=>{
 assert.deepEqual(Object.keys(topics).map(Number).sort((a,b)=>a-b),[...sheetTabs,39,40,41,42].sort((a,b)=>a-b))
 let n=0
 for(const t of Object.keys(topics).map(Number)){
  const empty=buildVisual(mock(),t,item.asin)
  const full=buildVisual(mock(pairs),t,item.asin)
  assert.deepEqual(empty.views[0].charts.map(c=>c.name),topics[t].slice(1))
  assert.deepEqual(full.views[0].charts.map(c=>c.name),topics[t].slice(1))
  assert.ok(empty.views.every(v=>v.charts.length===3))
  assert.equal(full.question,empty.question)
  n+=empty.details.length
  const html=visualHTML(mock(),t,item,[])
  assert.ok(!/NaN|Infinity|undefined/.test(html),t)
  assert.ok(html.includes('vs-card'))
  assert.ok(visualFrame({tab:t,product:'one',nonce:'abc'}).includes('data-visual="'+t+'"'))
 }
 assert.equal(n,131)
})
test('adjacent window effects, percentage points, ASIN ad sales and zero denominator',()=>{
 const model=mock(pairs)
 const state=buildVisual(model,9,item.asin)
 assert.deepEqual(state.views[0].charts.map(c=>c.v),[12,90,10])
 assert.equal(state.views[0].charts[2].delta,-10)
 const effects=buildVisual(model,31,item.asin).views[0].charts[2]
 assert.deepEqual(effects.points.map(x=>x[1]),[-2,-9])
 assert.equal(effects.v,-11)
 const ad=buildVisual(model,21,item.asin).views
 assert.equal(ad[0].charts[2].v,50)
 assert.equal(ad[1].charts[2].v,null)
 assert.equal(ad[1].charts[2].delta,null)
 assert.equal(state.views[2].charts[0].name,'自身销量')
 assert.equal(state.views[3].charts[2].name,'库存变化')
})
test('break gaps in trends and never use grades or other variants to substitute values',()=>{
 const m=mock({id:'skuDays',rows:[['2026-01-01','',0],['2026-01-04','',10]]},
  {id:'variantScores',rows:[['B222222222','child',120,100,80,20,9]]})
 assert.equal(buildVisual(m,27,item.asin).views[0].charts[0].v,null)
 const s=buildVisual(m,30,item.asin).views[0].charts[1]
 assert.equal(s.points[0][1],0)
 assert.ok(s.points[1][2])
 const fallback=buildVisual(mock(),9,item.asin,['有效会话数','售出件数'].map((metric_name,i)=>({question_id:'08-01',metric_name,evidence_id:'42',value_numeric:10-i,current_window:'2026-01-01 至 2026-01-07'})))
 assert.deepEqual(fallback.views[0].charts.map(c=>c.v),[9,10,null])
})
test('untrusted report and CSV text never become markup; version views do not link to unrelated new raw data',()=>{
 const txt='<img src=x onerror="alert(1)">'
 const m=mock({id:'cost1',title:txt,rows:[[txt,10,2,3,4]],note:txt})
 const html=visualHTML(m,37,item,[],{version:'old'})
 assert.match(html,/&lt;img/)
 assert.doesNotMatch(html,/<img|href="\/workspace/)
 assert.doesNotMatch(reportView(9,{state:txt},{period_end:'2026-01-01'},()=>'/path',()=>null),/<img/)
 assert.doesNotMatch(visualFrame({tab:9,nonce:'a',product:'</script><img>'}),/<img>/)
})
