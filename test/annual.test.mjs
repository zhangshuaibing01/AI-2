import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {calendar,schedule,editPlan,annualTarget,fields,result,metric,PlanError} from '../src/annual_plan.mjs'
import {desk} from '../src/workbench.mjs'

const form={op:'plan',units:'1023',sales:'26000.51',margin:'12.55',revision:'0'}
const target=annualTarget(new URLSearchParams(form))
const empty=()=>({target,fixed:{},actual:{}})
const grid=(rows,values={})=>Object.assign(Object.fromEntries(rows.flatMap(r=>fields.map(k=>[r.key+'-'+k,'']))),values)
test('P20 month and Monday-week totals reconcile, including leap days and short weeks',()=>{
 assert.equal(target.profit,326306)
 for(let year=1998;year<=2036;year++){
  const d=schedule(year,empty())
  const parts=d.months.flatMap(m=>m.parts)
  assert.deepEqual(parts,d.weeks.flatMap(w=>w.parts))
  assert.equal(parts[0].key,year+'-01-01')
  assert.equal(parts.at(-1).end,year+'-12-31')
  assert.equal(d.year.days,(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000)
  for(const w of d.weeks.slice(1,-1)){
   assert.equal(w.days,7)
   assert.equal(new Date(w.parts[0].key).getUTCDay(),1)
  }
  for(const list of [d.months,d.weeks,parts])for(const k of fields)
   assert.equal(list.reduce((sum,r)=>sum+r.target[k],0),target[k])
  assert.equal(d.year.actual,null)
 }
})
test('P20 custom months and weekly segments reserve fixed targets and reject over-allocation',()=>{
 const year=2024,{months}=calendar(year)
 const save=(p,m,rows,v)=>editPlan(year,p,new URLSearchParams(grid(rows,{op:'targets',...v})),m,'2025-01-01')
 const plan=save(empty(),0,months,{'m2-units':700,'m2-profit':'300.05'})
 const next=save(plan,2,months[1].parts,{'2024-02-01-units':'600'})
 const d=schedule(year,next)
 assert.equal(d.months[1].parts[0].target.units,600)
 assert.equal(d.months[1].target.units,700)
 assert.equal(d.months[1].target.profit,30005)
 assert.deepEqual(d.year.target,target)
 assert.throws(()=>save(next,0,months,{'m2-units':250}),PlanError)
 assert.throws(()=>save(next,0,months,{'m2-units':1200}),PlanError)
 for(const patch of [{units:'-1'},{units:'1.5'},{sales:'1.002'},{sales:'0'},{margin:'105'},{profit:'2'}])
  assert.throws(()=>annualTarget(new URLSearchParams({...form,...patch})),PlanError)
})
test('P20 cross-month actuals roll up once, with weighted margin, loss, zero, and overachievement',()=>{
 const plan=empty()
 plan.actual['2024-01-29']={sales:10000,profit:-1000,units:0}
 plan.actual['2024-02-01']={sales:40000,profit:11000,units:2000}
 plan.actual['2024-02-05']={sales:0,profit:0,units:0}
 const d=schedule(2024,plan)
 assert.deepEqual(d.weeks[4].actual,{sales:50000,profit:10000,units:2000})
 assert.equal(metric(d.year.actual,'margin'),20)
 assert.equal(result(d.weeks[5],'margin').completion,null)
 assert.equal(result(d.weeks[5],'units').completion,0)
 assert.equal(result(d.weeks[6],'units').completion,null)
 assert.ok(result(d.months[0],'profit').completion<0)
 assert.ok(result(d.year,'units').completion>100)
 assert.equal(d.year.filled,3)
})
test('P20 scoped edits, missing data, revision conflict, archive and navigation',async()=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8').match(/CREATE TABLE ops_journal[^;]+;/)[0])
 const product={id:'a',generation:1,sku:'<item>',asin:'TEST',store_id:'store',store_name:'<store>',marketplace_id:'US',connection_name:'connection',customer_id:'c'}
 const db={prepare(sql){return {bind(...args){return {
  all:()=>({results:sql.startsWith('SELECT DISTINCT a.id')?[product]:[]}),
  first:()=>d.prepare(sql).get(...args),run:()=>({meta:d.prepare(sql).run(...args)})
 }}}}}
 const run=(suffix='',data=null,owner=1,origin='https://example.org')=>{
  const url=new URL('https://example.org/workspace?tab=25&year=2024'+suffix)
  const request=new Request(url,data?{method:'POST',headers:{origin},body:new URLSearchParams(data)}:{})
  return desk({url,request,db,owner,scopeSql:'',reply:(body,status=200)=>({body,status}),redirect:location=>({location,status:303})})
 }
 const page=(await run()).body
 assert.match(page,/aria-current="page" href="\/workspace\?tab=25">年度目标计划/)
 assert.doesNotMatch(page,/<store>|<item>/)
 assert.equal((await run('',form,1,'https://other.org')).status,403)
 assert.equal((await run('&scope=bad',form)).status,403)
 assert.equal((await run('',form)).status,303)
 assert.equal((await run('',form)).status,409)
 assert.match((await run()).body,/调整年度目标/)
 assert.match((await run('&view=weeks')).body,/第 53 周/)
 assert.match((await run('',null,2)).body,/设置年度目标/)
 for(const key of [['a',1,'<item>'],['store','connection','c','store','US']]){
  const scope='&scope='+encodeURIComponent(JSON.stringify(key))
  assert.match((await run(scope)).body,/设置年度目标/)
  assert.equal((await run(scope,form)).status,303)
 }
 const parts=calendar(2024).months[0].parts
 const body=grid(parts,{revision:1,op:'actual','2024-01-01-units':0,'2024-01-01-profit':'-1.12'})
 assert.equal((await run('&month=1&edit=actual',body)).status,400)
 body['2024-01-01-sales']='0'
 assert.equal((await run('&month=1&edit=actual',body)).status,303)
 assert.match((await run()).body,/-1.12/)
 assert.equal((await run('',{...form,revision:2,reset:'yes',units:900})).status,303)
 assert.match((await run('&month=1')).body,/-1.12/)
 assert.equal(d.prepare('SELECT count(*) n FROM ops_journal').get().n,5)
 d.close()
})

test('P20 rounding near 100% margin preserves cents and caps each period',()=>{
 for(const [sales,profit] of [[101,100],[100000,99990],[50000,49999],[2,1]]){
  const plan={...empty(),target:{units:100,sales,profit}}
  const data=schedule(2026,plan)
  assert.deepEqual(data.year.target,plan.target)
  for(const part of data.months.flatMap(m=>m.parts))assert.ok(part.target.profit<=part.target.sales)
 }
})

test('P20 horizontal sheet compares the previous December and same-month sales without double counting',async()=>{
 const y=2024,p={id:'A',generation:3,asin:'ASIN-A',sku:'SKU-A',product_name:'<sample>',store_name:'Test',connection_name:'Source'}
 const prev=empty()
 for(const r of calendar(y-1).months[0].parts)prev.actual[r.key]={units:7,sales:2000,profit:250}
 prev.actual['2023-02-01']={units:8,sales:1000,profit:250}
 prev.actual['2023-12-01']={units:77,sales:5000,profit:250}
 const values=grid(calendar(y).months,{op:'targets','m1-units':15,'prior-m1':1,'prior-m2':0,'prior-m3':89})
 assert.throws(()=>editPlan(y,empty(),new URLSearchParams({...values,'prior-m3':'-1'}),0,'2025-01-01'),PlanError)
 const plan=editPlan(y,empty(),new URLSearchParams(values),0,'2025-01-01')
 plan.actual['2024-01-01']={units:30,sales:3000,profit:-100}
 const scope=JSON.stringify([p.id,p.generation,p.sku])
 const db={prepare(sql){return {bind(...args){return {
  all:()=>({results:[p]}),
  first:()=>{
   assert.match(sql,/ORDER BY revision DESC LIMIT 1/)
   assert.deepEqual(args.slice(0,4),[1,'',0,'annual:'+scope])
   assert.ok(['annual-2024','annual-2023'].includes(args[4]))
   return {revision:1,payload:JSON.stringify(args[4]==='annual-2024'?plan:prev)}
  }
 }}}}}
 async function page(extra){
  const url=new URL('https://example.org/workspace?tab=25&year=2024&scope='+encodeURIComponent(scope)+extra)
  return desk({url,request:new Request(url),db,owner:1,scopeSql:'',reply:body=>body})
 }
 const html=await page('')
 assert.match(html,/&lt;sample&gt;.*ASIN-A.*SKU-A/)
 assert.doesNotMatch(html,/<sample>/)
 const matrix=html.split('class="ap-sheet">')[1].split('</table>')[0]
 assert.equal((matrix.match(/scope="col"/g)||[]).length,15)
 assert.ok(matrix.includes('上年12月'))
 assert.equal((matrix.match(/&amp;month=/g)||[]).length,12)
 const cells=name=>[...matrix.split('data-help="'+name+'"')[1].split('</tr>')[0].matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map(m=>m[1])
 assert.deepEqual(cells('2023已销量').slice(0,5),['—','42','0','89','—'])
 assert.equal(cells('2023已销量').at(-1),'—')
 assert.equal(cells('2024目标销量')[1],'15')
 assert.equal(cells('2024目标销量').at(-1),'1,023')
 assert.equal(cells('2024销量')[0],'77')
 assert.equal(cells('2024销量').at(-1),'30')
 assert.equal(cells('销量完成度')[1],'200.0%')
 assert.equal(cells('利润率').at(-1),'-3.33%')
 assert.ok(cells('利润完成度')[1].startsWith('-'))
 const edit=await page('&edit=targets')
 assert.doesNotMatch(edit,/name="prior-m1"/)
 assert.match(edit,/name="prior-m2"[^>]*value="0"/)
 assert.match(edit,/name="m1-units"[^>]*value="15"/)
 assert.equal((edit.match(/name="m\d+-(units|sales|profit)"/g)||[]).length,36)
})

test('P20 filters limit parents and children to the selected store and preserve SKU links',async()=>{
 const base={generation:1,connection_name:'C',customer_id:'U',marketplace_id:'US',store_id:'S',store_name:'shop',parent_asin:'P'}
 const products=[{...base,id:'a',asin:'CHILD1',sku:'sku1'},{...base,id:'b',asin:'CHILD2',sku:'sku2',parent_asin:'Q'},{...base,id:'c',asin:'CHILD3',sku:'sku3',store_id:'T'}]
 const db={prepare:()=>({bind:()=>({all:()=>({results:products}),first:()=>null})})}
 const page=async scope=>{
  const url=new URL('https://example.org/workspace?tab=25&year=2024&scope='+encodeURIComponent(JSON.stringify(scope)))
  return desk({url,request:new Request(url),db,owner:1,scopeSql:'',reply:(s,status)=>status===403?status:s})
 }
 const parent=['parent','C','U','S','US','P']
 const html=await page(parent)
 assert.match(html,/CHILD1/)
 assert.doesNotMatch(html,/CHILD2|CHILD3/)
 assert.ok(html.includes(encodeURIComponent(JSON.stringify(['a',1,'sku1']))))
 assert.equal(await page([...parent.slice(0,-1),'invalid']),403)
 products.push({...products[0],sku:'sku4'})
 const child=await page(['child','C','U','S','US','a',1,'CHILD1'])
 assert.match(child,/sku4/)
 assert.doesNotMatch(child,/sku3/)
})
