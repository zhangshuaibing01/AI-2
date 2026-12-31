import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createHash, randomBytes} from 'node:crypto'
import worker from '../src/worker.mjs'
import {dispatchTool} from '../gateway/worker.mjs'
import {diagnosisTitles,expectedMonths} from '../src/diagnosis_contract.mjs'

const origin='https://workspace.example.test'
const a={id:'a',generation:2,asin:'B012345678',sku:'sku'}
const start='2026-01-01', end='2026-01-02'

// Keep the session, product list, permanent evidence and report entirely in memory.
// The only stand-ins are D1's statement API and the local Worker service binding.
function fixture(t) {
  const d=new DatabaseSync(':memory:')
  t.after(()=>d.close())
  d.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'))
  d.exec(`
    INSERT INTO admin(id) VALUES(1);
    INSERT INTO ic_connections(id,owner_id,source_type,remark_name,auth_status,config_status)
      VALUES('c',1,'amazon_api','Fixture','valid','enabled');
    INSERT INTO ic_stores(id,owner_id,customer_id,connection_id,store_key,name)
      VALUES('s',1,'u','c','s','Fixture US');
    INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_key,asin,parent_asin,identity_type,identity_verified)
      VALUES('p',1,'c','item','u','s','B012345678','B012345679','child',1);
    INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,connection_name,customer_id,store_id,asin,generation,identity_verified,ops_enabled)
      VALUES('a',1,'item','p','c','Fixture','u','s','B012345678',2,1,1);
    INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku)
      VALUES('k',1,'p','B012345678','sku');
  `)
  const token=randomBytes(32).toString('hex')
  d.prepare('INSERT INTO sessions VALUES(?,1,unixepoch()+3600)').run(createHash('sha256').update(token).digest('hex'))
  const cookie='__Host-ai2_session='+token
  const DB={prepare(sql){
    const stmt=d.prepare(sql)
    return {bind(...args){return {
      first:()=>stmt.get(...args) ?? null,
      all:()=>({results:stmt.all(...args)}),
      run:()=>{
        const r=stmt.run(...args)
        return {success:true,meta:{...r,last_row_id:r.lastInsertRowid}}
      }
    }}}
  }}
  const env={DB,MCP_GATEWAY_SECRET:crypto.randomUUID()}
  const gateway={MCP_GATEWAY_SECRET:env.MCP_GATEWAY_SECRET,AI2:{fetch:req=>worker.fetch(req,env,{})}}
  const call=async(name,options={})=>(await dispatchTool('ai2_'+name,{admission_id:a.id,sku:a.sku,...options},gateway)).structuredContent
  const post=(body,sku=a.sku,headers={})=>{
    const query=new URLSearchParams({tab:38,product:JSON.stringify([a.id,a.generation,sku])})
    return worker.fetch(new Request(origin+'/workspace?'+query,{
      method:'POST',headers:{'Content-Type':'application/json',Origin:origin,Cookie:cookie,...headers},body:JSON.stringify(body)
    }),env,{})
  }
  const send=async(body,sku)=>{
    const response=await post(body,sku)
    const raw=await response.text()
    assert.equal(response.status,200,raw.slice(0,500))
    const result=JSON.parse(raw)
    assert.equal(result.ok,true,result.error)
    return result
  }
  const page=url=>worker.fetch(new Request(url,{headers:{Cookie:cookie}}),env,{})
  const form=(url,data,originHeader=origin)=>worker.fetch(new Request(url,{method:'POST',headers:{Cookie:cookie,Origin:originHeader},body:new URLSearchParams(data)}),env,{})
  return {d,call,post,send,page,form}
}

function files() {
  const params={op:'save',dateFrom:start,dateTo:end,sheetName:'数据',confirmed:true}
  const orders=[['amazon-order-id','order-item-id','asin','sku','purchase-date','order-status','item-status','quantity']]
  const traffic=[['Date','(Child) ASIN','Sessions - Total','Units Ordered']]
  for (const [day,count,units,sessions] of [[start,4,2,100],[end,5,3,200]]) {
    for(let i=1;i<=count;i++) orders.push([day+'-'+i,'0001',a.asin,a.sku,day,'Shipped','Shipped',String(units)])
    traffic.push([day,a.asin,String(sessions),String(units*count)])
  }
  return [
    {...params,code:'A02a',table:'D06',sourceName:'test.csv',rows:orders},
    {...params,code:'A03a',table:'D07',sourceName:'traffic.csv',rows:traffic}
  ]
}

function reportFor(state) {
  return {stage:'测试期，生命周期待核',state,next:'核对下一完整周期',gaps:'缺少全年、库存和费用证据',
    sections:diagnosisTitles.map(title=>({title,body:'状态：部分\n业务问题：测试\n数据与对照：'+state+'\n判断与反证：还需核实\n经营影响：暂不扩大\n动作与复核：继续核验\n来源与缺口：两份测试报表'})).concat({title:'附表·阶段运营目标',body:'复核访问变化｜两日观测｜下期对平｜2026-01-02｜口径不合则停止｜1'}),
    monthly:expectedMonths(end).map(month=>({month,sales:null})),
    tasks:[{title:'验证流量变化',priority:'P0',due:end,reason:'销量分解仅覆盖两天',criteria:'完整期间对账'}]}
}

test('sheet upload → D06/D07 → F07 → scoped MCP evidence → saved report → matching P04 version', async t=>{
  const {d,call,post,send,page}=fixture(t)
  const [orders,traffic]=files()
  const count=()=>d.prepare("SELECT count(*) n FROM mcp_permanent_history WHERE dataset='sheet_upload'").get().n
  assert.equal((await post(orders,a.sku,{Origin:'https://other.example.test'})).status,403)
  assert.equal((await post(orders,a.sku,{Cookie:''})).status,303)
  assert.equal(count(),0)

  const preview=await send({...orders,op:'preview',confirmed:false})
  assert.equal(preview.count,9)
  assert.equal(count(),0)
  assert.equal((await post({...orders,confirmed:false})).status,400)
  const first=await send(orders)
  const second=await send(traffic)
  const ids=[first.id,second.id]
  assert.ok(ids.every(id=>Number.isSafeInteger(id)&&id>0))
  assert.notEqual(first.id,second.id)
  assert.equal(count(),2)
  const again=await send(orders)
  assert.equal(again.id,first.id)
  assert.equal(again.duplicate,true)
  assert.equal(count(),2)

  const {data,results}=await send({op:'read'})
  assert.equal(data.D06.length,9)
  assert.equal(data.D07.length,2)
  assert.equal(data.D30.length,2)
  assert.deepEqual(data.D30.map(r=>+r.evidence_id).sort((a,b)=>a-b),ids)
  const metrics=results.filter(r=>r.analysis_table_id==='F07'&&r.question_id==='07-04')
  const metric=name=>metrics.find(x=>x.metric_name===name)
  for (const [name,value] of [['访问影响件数',8],['转化影响件数',-6],['每单购买量影响件数',5],['差额残差',0]]) {
    const row=metric(name)
    assert.ok(row && row.answer_status==='已支持' && Math.abs(row.value_numeric-value)<1e-8,name)
  }
  const leader=metric('主导因素')
  assert.equal(leader.value_text,'访问')
  assert.equal(leader.current_window,end)
  assert.equal(leader.comparison_window,start)

  const context=await call('operating_context')
  assert.equal(context.uploaded_tables.dataset,'sheet_upload')
  assert.deepEqual(context.uploaded_tables.batches.flatMap(b=>b.ids).sort((a,b)=>a-b),ids)
  const query={dataset:'sheet_upload',start,end}
  const evidence=await call('product_evidence',query)
  assert.equal(evidence.ok,true)
  assert.deepEqual(evidence.evidence.map(e=>e.id).sort((a,b)=>a-b),ids)
  for (const id of ids) {
    const detail=await call('evidence_detail',{id})
    assert.equal(detail.ok,true)
    assert.equal(detail.id,id)
    assert.equal(detail.dataset,'sheet_upload')
    assert.equal(detail.code,id===first.id?'A02a':'A03a')
    assert.equal(detail.rows.length,id===first.id?9:2)
    assert.ok(detail.question_fields['07-04'].includes('主导因素'))
  }
  const window1=await call('evidence_detail',{id:first.id,offset:0,limit:4})
  assert.equal(window1.next_offset,4)
  const window2=await call('evidence_detail',{id:first.id,offset:window1.next_offset,limit:5})
  assert.equal(window2.next_offset,null)
  assert.equal(new Set([...window1.rows,...window2.rows].map(r=>r.order_id)).size,9)
  const state='合成样本主导因素为'+leader.value_text+'，仅做流程测试'
  const request_id='test_sheet_flow_'+crypto.randomUUID()
  const save={request_id,start,end,evidence_ids:ids,report:reportFor(state)}
  save.report.sections.push({title:'附表·固定分析',
    body:['07-04','主导因素',leader.value_text,'','访问增加','两日件数对账通过','复核后续会话',ids.join('、')].join('|')})
  const saved=await call('save_analysis',save)
  assert.equal(saved.ok,true,JSON.stringify(saved.details || saved.error))
  assert.equal(saved.quality.state,'partial')
  assert.ok(!saved.quality.reasons.includes('缺少自身经营证据'))
  const history=await call('analysis_history',{request_id})
  assert.equal(history.reports[0].id,saved.id)
  assert.deepEqual(history.reports[0].evidence_ids,ids)
  assert.equal(history.reports[0].report.state,state)
  assert.equal(history.url,saved.url)
  const url=new URL(saved.url)
  assert.equal(url.searchParams.get('version'),saved.id)
  assert.equal(url.searchParams.get('tab'),'9')
  const p04=await page(url)
  assert.equal(p04.status,200)
  const html=await p04.text()
  assert.match(html,/data-page="P04"/)
  assert.ok(html.includes(state))
  const reviewed=await send({op:'read'})
  assert.equal(reviewed.review.id,saved.id)
  assert.equal(reviewed.review.count,1)
  const linked=reviewed.results.filter(r=>r.analysis_run_id===saved.id)
  assert.equal(linked.length,1)
  assert.equal(linked[0].question_id,'07-04')
  assert.equal(linked[0].value_text,leader.value_text)

  // Do not reuse a joint order and traffic conclusion for just one input.
  const subset=await send({op:'read',batches:[first.batch]})
  assert.equal(subset.review,null)
  assert.ok(!subset.results.some(r=>r.analysis_run_id===saved.id || r.question_id==='07-04'))
  const newTraffic=structuredClone(traffic)
  newTraffic.rows[2][2]='160'
  const replacement=await send(newTraffic)
  const revised=await send({op:'read'})
  assert.equal(revised.review,null)
  const scoped=await call('operating_context')
  assert.deepEqual(scoped.uploaded_tables.batches.flatMap(b=>b.ids).sort((a,b)=>a-b),[first.id,replacement.id])
  assert.equal(revised.data.D07.find(r=>r.business_date===end).sessions,160)
  assert.equal((await post({op:'read',batches:[first.batch,second.batch,replacement.batch]})).status,400)
  const historical=await send({op:'read',batches:[second.batch,first.batch]})
  assert.equal(historical.review.id,saved.id)
  const viaVersion=await send({op:'read',version:saved.id,focus:'F07'})
  assert.equal(viaVersion.runId,historical.runId)
  assert.ok(viaVersion.results.every(x=>x.analysis_table_id==='F07'))
  assert.equal((await post({op:'read',version:'no-such-id'})).status,403)
  assert.equal(historical.data.D07.find(r=>r.business_date===end).sessions,200)
  assert.equal(historical.runId,reviewed.runId)
  assert.notEqual(revised.runId,historical.runId)

  // A second valid SKU on the same admitted child cannot retrieve or cite this upload.
  d.exec("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku) VALUES('sibling',1,'p','B012345678','other')")
  const isolated=await send({op:'read'},'other')
  assert.equal(isolated.data.D06?.length??0,0)
  assert.equal(isolated.data.D07?.length??0,0)
  assert.equal(isolated.results.length,0)
  assert.equal((await call('operating_context',{sku:'other'})).uploaded_tables,undefined)
  assert.deepEqual((await call('product_evidence',{...query,sku:'other'})).evidence,[])
  assert.equal((await call('evidence_detail',{sku:'other',id:first.id})).ok,false)
  assert.equal((await call('save_analysis',{...save,sku:'other',request_id:request_id+'_other'})).ok,false)
  assert.deepEqual((await call('analysis_history',{sku:'other'})).reports,[])
})

test('listing, competitor and two reverse lookups stay isolated by product, source, observation date and revision',async t=>{
  const {send,post,call}=fixture(t)
  const rival='B012345680'
  const upload=(code,table,rows,date=end)=>send({
    op:'save',dateFrom:date,dateTo:date,sheetName:'商品',sourceName:code+'.xlsx',confirmed:true,code,table,rows})
  const listing=await upload('A01a','D01',[
    ['seller-sku','asin1','status'],[a.sku,a.asin,'Active'],['other',a.asin,'Active']])
  const competition=await upload('E02a','D12',[
    ['ASIN','品牌','价格($)','月购买量'],[a.asin,'self','10','300+'],[rival,'fixture','12.50','50+']])
  const ranks=(code,rank,date=end)=>upload(code,'D15',[
    ['关键词','ASIN','自然排名','SP广告排名','排名日期'],
    ['sample term',rival,'1','1',date],['sample term',a.asin,String(rank),'3',date]],date)
  const sprite=await ranks('E05a',5),sif=await ranks('S03a',8)
  const initial=await send({op:'read'})
  assert.deepEqual(initial.data.D01.map(r=>r.seller_sku),[a.sku])
  assert.deepEqual(initial.data.D12.map(r=>r.child_asin),[rival])
  const floor=initial.results.find(r=>r.question_id==='03-02' && r.metric_name==='观察日下限')
  assert.equal(floor.value_numeric,50)
  assert.equal(floor.value_basis,'下限')
  assert.equal(initial.data.D15.length,2)
  assert.ok(initial.data.D15.every(r=>r.child_asin===a.asin && r.query_raw==='sample term'))
  const rankValues=result=>Object.fromEntries(result.results
    .filter(r=>r.question_id==='09-02' && r.metric_name==='最近页码与名次')
    .map(r=>[r.detail_key.split(' ')[0],r.value_numeric]))
  assert.deepEqual(rankValues(initial),{E05a:5,S03a:8})
  for (const item of [listing,competition,sprite,sif]) {
    const detail=await call('evidence_detail',{id:item.id})
    assert.equal(detail.batch,item.batch)
    assert.equal(detail.rows.length,1)
  }

  // A revision supersedes only the matching source and overlapping period.
  const updated=await ranks('E05a',2)
  const prior=await ranks('E05a',11,start)
  const current=await send({op:'read'})
  assert.deepEqual(rankValues(current),{E05a:2,S03a:8})
  assert.deepEqual(current.data.D15.map(r=>r.organic_rank).sort((x,y)=>x-y),[2,8,11])
  assert.equal(current.history.find(r=>r.batch===sprite.batch).selected,false)
  assert.equal(current.history.find(r=>r.batch===sif.batch).selected,true)
  const previous=await send({op:'read',batches:[sprite.batch,sif.batch]})
  assert.deepEqual(rankValues(previous),{E05a:5,S03a:8})
  assert.equal(previous.data.D30.length,2)
  assert.equal((await post({op:'read',batches:[updated.batch,sprite.batch]})).status,400)
  assert.equal((await post({op:'read',batches:['absent']})).status,409)
  const old=await call('product_evidence',{dataset:'sheet_upload',start,end:start})
  assert.deepEqual(old.evidence.map(r=>r.id),[prior.id])
  assert.equal((await call('evidence_detail',{id:sprite.id})).rows[0].organic_rank,5)
})


// Chrome on the delivery runner drives the real file controls. Only a loopback
// server backed by the disposable SQLite fixture is reachable by this test.
import {createServer} from 'node:http'
import {spawn,spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installSheetCodec} from '../src/codec.mjs'
const chrome=process.env.CHROME_BIN||'google-chrome'
const chromeReady=spawnSync(chrome,['--version']).status===0
async function verifySheetPage(factory){
 const $=name=>document.getElementById(name+'5')
 const wait=async(predicate,label)=>{
  for(let i=0;i<200;i++){
   if(predicate())return
   await new Promise(resolve=>setTimeout(resolve,40))
  }
  throw Error('Timed out at '+label+' '+$('state').textContent+' '+$('stateRun').textContent+' '+$('queue').textContent.slice(-230))
 }
 try{
  await wait(()=>$('stateRun').textContent==='已更新','first paint')
  const codec=factory()
  const rows=[['amazon-order-id','order-item-id','asin','sku','purchase-date','order-status','quantity'],['001','0001','B012345678','sku','2026-01-01','Shipped','3']]
  const data=new DataTransfer()
  data.items.add(new File([codec.buildXlsx([{name:'订单',rows}])],'mock.xlsx'))
  if($('code')||$('dst')||document.querySelectorAll('input[type=file]').length!==1)throw Error('upload control mismatch')
  $('guide').open=true
  const help=$('list').querySelector('[data-route="0"]')
  help.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}))
  if($('route').hidden||!$('route').textContent.includes('SIF → 关键词反查 → 下载表格'))throw Error('guide unavailable')
  help.dispatchEvent(new MouseEvent('mouseout',{bubbles:true}))
  $('guide').open=false
  $('source').querySelector('button[value=A]').click()
  $('file').files=data.files
  $('file').dispatchEvent(new Event('change'))
  await wait(()=>!$('batchFields').disabled&&$('history').textContent.includes('mock.xlsx')&&$('summary').textContent.includes('1 个批次'),'automatic save')
  if($('confirm')||$('batchConfirm')||$('batchSave')||$('queue').querySelector('input[type=checkbox]'))throw Error('manual confirmation remains')
  if(!$('queue').textContent.includes('mock.xlsx')||!$('queue').textContent.includes('已保存'))throw Error('original missing')
  $('f').value='F07';$('f').dispatchEvent(new Event('change'))
  if(!$('panel').textContent.includes('周期总件数'))throw Error('F07 not rendered')
  let blob
  URL.createObjectURL=b=>{blob=b;return 'blob:mock'}
  HTMLAnchorElement.prototype.click=()=>{}
  for(const [id,tag,name] of [['data','D06','001'],['results','F07','周期总件数']]){
   blob=null;$(id).click()
   const tabs=await codec.readFile(new File([blob],id+'.xlsx'))
   if(!tabs.find(t=>t.name.startsWith(tag))?.rows.some(r=>r.includes(name)))throw Error('failed '+tag+' download')
  }
  if(!$('task').value.includes('evidence_ids'))throw Error('no analysis prompt')
  let opened=0
  $('file').click=()=>{opened++}
  $('guide').open=true
  $('list').querySelector('[data-upload="0"]').click()
  if(opened!==1)throw Error('shared input not opened')
  const reverse=new DataTransfer()
  reverse.items.add(new File([codec.buildXlsx([{name:'说明',rows:[['导出提示']]},{name:'流量词',rows:[['关键词','自然排名'],['basket',4]]}])],'other.xlsx'))
  $('file').files=reverse.files
  $('file').dispatchEvent(new Event('change'))
  await wait(()=>!$('batchFields').disabled&&$('history').textContent.includes('other.xlsx'),'automatic SIF import')
  const last=$('queue').lastElementChild
  if(!last.textContent.includes('说明')||!last.textContent.includes('流量词'))throw Error('not all sheets archived')
  $('source').querySelector('button[value=S]').click()
  if(!$('file').multiple)throw Error('multi-select disabled')
  const many=new DataTransfer()
  many.items.add(reverse.files[0])
  many.items.add(new File(['bad'],'bad.xlsx'))
  many.items.add(reverse.files[0])
  many.items.add(new File(['关键词,自然排名\nterm,7'],'more.csv'))
  $('file').files=many.files
  $('file').dispatchEvent(new Event('change'))
  await wait(()=>!$('batchFields').disabled&&$('history').textContent.includes('more.csv'),'automatic multi')
  if(!$('state').textContent.includes('1 份读取或网络错误'))throw Error('missing error')
  $('source').querySelector('button[value=A]').click()
  const dropped=new DataTransfer()
  dropped.items.add(new File([codec.buildXlsx([{name:'订单',rows}])],'copy.xlsx'))
  $('drop').dispatchEvent(new DragEvent('drop',{dataTransfer:dropped,bubbles:true,cancelable:true}))
  await wait(()=>!$('batchFields').disabled&&$('state').textContent.includes('已保存 7 / 7'),'append')
  if(!$('state').textContent.includes('已保存 7 / 7'))throw Error($('state').textContent)
  $('clearBatch').click()
  if(!$('batch').hidden)throw Error('queue not cleared')
  const incoming=new DataTransfer()
  incoming.items.add(new File(['ASIN,关键词,自然排名\nB098765432,crochet hooks,8'],'SIF_反查.csv'))
  incoming.items.add(new File(['关键词,未知指标\nblue,3'],'卖家精灵_新表.csv'))
  incoming.items.add(new File(['关键词,自然排名\nhook,2'],'SIF_反查词.csv'))
  $('drop').dispatchEvent(new DragEvent('drop',{dataTransfer:incoming,bubbles:true,cancelable:true}))
  await wait(()=>!$('batchFields').disabled&&$('pending').textContent.includes('卖家精灵_新表.csv')&&$('history').textContent.includes('SIF_反查词.csv'),'automatic supplementary archive')
  if(!$('queue').textContent.includes('卖家精灵')||!$('queue').textContent.includes('SIF')||!$('state').textContent.includes('已保存 3 / 3'))throw Error('filename source')
  $('clearBatch').click()
  const unknown=new DataTransfer()
  unknown.items.add(new File(['mystery,feature\none,2'],'unknown.csv'))
  $('drop').dispatchEvent(new DragEvent('drop',{dataTransfer:unknown,bubbles:true,cancelable:true}))
  await wait(()=>!$('batchFields').disabled&&$('pending').textContent.includes('unknown.csv')&&$('task').value.includes('original_ids'),'single automatic archive')
  location.assign('/workspace?tab=39')
 }catch(e){await fetch('/done',{method:'POST',body:String(e.message).slice(0,400)})}
}
async function verifyDepth(factory){
 try{
  const tab=Number(new URL(location).searchParams.get('tab'))
  const button=document.getElementById('dxexport')
  for(let i=0;i<150&&button?.disabled;i++)await new Promise(ok=>setTimeout(ok,30))
  if(!button||button.disabled||document.querySelectorAll('.stats6 .stat').length!==4||!document.querySelector('#questions details'))throw Error('depth page '+tab+' '+document.getElementById('dxnote')?.textContent)
  const visual=document.querySelector('[data-visual="'+tab+'"]')
  if(visual?.querySelectorAll('.vs-mode:not([hidden]) .vs-card').length!==3)throw Error('visual slots '+tab)
  visual.querySelector('[data-slot]').click()
  if(visual.querySelector('.vs-trace').hidden)throw Error('visual trace '+tab)
  if(tab===39){
   if(document.querySelectorAll('#coverage details').length!==26||document.querySelectorAll('#answers details').length!==13)throw Error('coverage layout')
   let blob
   URL.createObjectURL=b=>{blob=b;return 'blob:mock'}
   const click=HTMLAnchorElement.prototype.click
   HTMLAnchorElement.prototype.click=()=>{}
   try{button.click()}finally{HTMLAnchorElement.prototype.click=click}
   const tabs=await factory().readFile(new File([blob],'analysis.xlsx'))
   if(tabs.find(t=>t.name==='分析表逐题')?.rows.length!==132||tabs.find(t=>t.name==='扩展经营问题')?.rows.length!==17)throw Error('incomplete workbook')
  }
  const menu=document.querySelector('aside .analysis-menu[open]')
  if(!menu?.querySelector('a[aria-current="page"][href*="tab='+tab+'"]')||document.querySelector('main nav'))throw Error('duplicate or missing navigation '+tab)
  if(tab<42){menu.querySelector('a[href*="tab='+(tab+1)+'"]').click();return}
  location.assign('/workspace?tab=9')
 }catch(e){await fetch('/done',{method:'POST',body:String(e.message).slice(0,400)})}
}
async function verifyOverview(){
 try{
  const root=document.getElementById('vs-main')
  for(let i=0;i<150&&!root.querySelector('[data-mode]');i++)await new Promise(ok=>setTimeout(ok,30))
  if(root.querySelectorAll('.vs-q').length!==11)throw Error('visual questions '+root.textContent.slice(0,100))
  document.querySelector('[data-aim="2"]').click()
  if(!root.querySelector('.vs-mode:not([hidden])').textContent.includes('自身销量'))throw Error('stage evidence')
  root.querySelector('[data-mode="1"]').click()
  if(root.querySelector('[data-mode="1"]').getAttribute('aria-pressed')!=='true')throw Error('period switch')
  root.querySelector('.vs-list summary').click()
  root.querySelector('.vs-q summary').click()
  if(!root.querySelector('.vs-q[open] .vs-qbody'))throw Error('question details')
  await fetch('/done',{method:'POST',body:'passed'})
 }catch(e){await fetch('/done',{method:'POST',body:String(e.message).slice(0,400)})}
}
async function verifyListingEntry(factory){
 const by=id=>document.getElementById(id)
 const done=msg=>location.replace('/done?listing='+encodeURIComponent(msg))
 try{
  if(new URL(location).searchParams.has('material_saved')){
   if(!by('lm-inputs')?.textContent.includes('竞品 B012345680 资料已保存'))throw Error('missing peer save receipt')
   return done('passed')
  }
  const form=by('lm-entry')
  form.elements.namedItem('subject').value='B012345680'
  by('lm-paste').value='first\nsecond\nthird\nfourth\nfifth'
  by('lm-split').click()
  if(form.elements.namedItem('bullet5').value!=='fifth')throw Error('split failed')
  const file=by('lm-review-file')
  async function load(data,name){
   const files=new DataTransfer()
   files.items.add(new File([data],name))
   file.files=files.files
   await file.onchange()
  }
  await load(factory().buildXlsx([{name:'封面',rows:[['忽略']]},{name:'评论',rows:[['星级','正文'],['4','保留此条']]}]),'review.xlsx')
  if(by('lm-sheet-chooser').hidden)throw Error('missing review selector '+by('lm-review-status').textContent)
  by('lm-review-sheet').value='1'
  by('lm-use-sheet').click()
  await load('5,second review','reviews.csv')
  const reviews=form.elements.namedItem('reviews').value
  if(reviews.includes('忽略')||!reviews.includes('保留此条')||!reviews.includes('second review'))throw Error('review import failed')
  form.requestSubmit()
 }catch(err){done(err.message)}
}
for(const listing of [false,true])test(listing?'Chrome · Listing peer entry, five points, XLSX sheet choice, CSV append and save':'Chrome · mixed batch, drag, dedup, automatic XLSX ingest and assessment, read F07, download D and F, re-open both',
 {skip:!chromeReady,timeout:45000},async t=>{
 const {page,post,form}=fixture(t)
 const dir=mkdtempSync(join(tmpdir(),'ai2-sheets-'))
 let done
 const outcome=new Promise(resolve=>{done=resolve})
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin)
   if(u.pathname==='/favicon.ico'){res.writeHead(204);return res.end()}
   let body=''
   for await(const chunk of req)body+=chunk.toString()
   if(u.pathname==='/done'){res.end('ok');done(listing?u.searchParams.get('listing'):body);return}
   if(u.pathname!=='/workspace'){res.writeHead(404);return res.end()}
   const r=req.method==='POST'?(listing?await form(u,body):await post(JSON.parse(body))):await page(u)
   if(listing&&r.status>=400)done('editor response '+r.status+' '+(await r.clone().text()).slice(0,120))
   let html=await r.text()
   if(req.method==='GET'){
    const nonce=html.match(/<script nonce="([^"]+)"/)?.[1]
    html=html.replace('</body>','<script nonce="'+nonce+'">('+(listing?verifyListingEntry:u.searchParams.get('tab')==='38'?verifySheetPage:u.searchParams.get('tab')==='9'?verifyOverview:verifyDepth)+')('+installSheetCodec+')</script></body>')
   }
   res.writeHead(r.status,Object.fromEntries(r.headers))
   res.end(html)
  }catch(err){done(String(err));res.end()}
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const proc=spawn(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+dir,...(process.env.CHROME_NO_SANDBOX?['--no-sandbox']:[]),'http://127.0.0.1:'+server.address().port+(listing?'/workspace?tab=43&materials=peer':'/workspace?tab=38')],{stdio:'ignore'})
 let timer
 try{
  proc.once('exit',code=>done('Unexpected browser exit '+code))
  timer=setTimeout(()=>done('No response from browser'),35000)
  assert.equal(await outcome,'passed')
 }finally{
  clearTimeout(timer)
  server.closeAllConnections();server.close()
  if(proc.exitCode==null){const end=new Promise(resolve=>proc.once('exit',resolve));proc.kill();await end}
  rmSync(dir,{force:true,recursive:true,maxRetries:3})
 }
})

test('origin-only upload previews, rechecks on save and leaves unclassified rows out of history',async t=>{
 const {send,post,d}=fixture(t)
 const first=files()[0]
 const body={origin:'A',sourceName:'traffic.csv',sheetName:'Sales',rows:first.rows,note:'全部订单',op:'preview'}
 const r=await send(body)
 assert.deepEqual([r.matched,r.code,r.table,r.count,r.dateFrom,r.dateTo],[true,'A02a','D06',9,start,end])
 const other={...body,origin:'S'}
 assert.equal((await send(other)).matched,false)
 assert.equal((await post({...other,op:'save',confirmed:true})).status,400)
 const save={...body,op:'save',confirmed:true,dateFrom:r.dateFrom,dateTo:r.dateTo}
 assert.equal((await post({...save,code:'A03a',table:'D07'})).status,400)
 assert.equal(d.prepare("SELECT count(*) n FROM mcp_permanent_history WHERE dataset='sheet_upload'").get().n,0)
 await send(save)
 const read=await send({op:'read'})
 assert.equal(read.data.D06.length,9)
 assert.equal(JSON.parse(read.data.D30[0].source_header).note,'全部订单')
 const scan=await send({op:'scan',origin:'S',tabs:[{name:'Intro',rows:[['Instructions']]},{name:'Data',rows:[['关键词','自然排名'],['alpha',3]]}]})
 assert.deepEqual(scan.tabs.map(r=>r.matched),[false,true])
})

test('provisional reports remain readable through MCP but cannot become confirmed metrics',async t=>{
 const {send,post,d,call}=fixture(t)
 const input={sourceName:'SIF_关键词反查.xlsx',sheetName:'数据',op:'preview',rows:[['ASIN','关键词','自然排名','buyer-email'],['B098765432','crochet hooks',5,'buyer@example.com']]}
 const r=await send(input)
 assert.equal(r.review.origin,'S')
 assert.equal(r.review.info.otherRows,1)
 assert.equal(r.count,0)
 assert.equal((await post({...input,op:'save',confirmed:true})).status,400)
 assert.equal((await post({...input,op:'review'})).status,400)
 assert.equal((await send({op:'read'})).pending.length,0)
 const body={...input,op:'review',confirmed:true,info:{forged:true}}
 const {id}=await send(body)
 assert.equal((await send(body)).duplicate,true)
 const received=await send({op:'reviewDetail',id})
 assert.equal(received.review.info.sampleRows[0].自然排名,'5')
 assert.doesNotMatch(JSON.stringify(received),/forged|buyer@example/)
 const unmapped={op:'preview',sourceName:'卖家精灵_市场补充.csv',rows:[['流量来源','补充字段'],['other',23]]}
 const missing=await send(unmapped)
 assert.equal(missing.matched,false)
 assert.equal(missing.review.origin,'E')
 assert.equal(missing.review.info.rowCount,1)
 await send({...unmapped,op:'review',confirmed:true})
 const read=await send({op:'read'})
 assert.deepEqual([read.history.length,read.results.length,read.data.D30.length,read.pending.length],[0,0,0,2])
 const ctx=await call('operating_context')
 assert.equal(ctx.pending_sheets.files[1].file,input.sourceName)
 assert.equal((await call('evidence_detail',{id})).payload.info.otherRows,1)
 assert.equal((await call('save_analysis',{request_id:'test_review_'+crypto.randomUUID(),start,end,evidence_ids:[id],report:reportFor('test')})).ok,false)
 d.exec("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku) VALUES('other',1,'p','B012345678','other')")
 assert.equal((await call('evidence_detail',{id,sku:'other'})).ok,false)
 assert.equal((await post({op:'reviewDetail',id},'other')).status,403)
 const competitor={op:'preview',sourceName:'SIF_B098765432_反查.csv',rows:[['关键词','自然排名'],['crochet',5]]}
 assert.match((await send(competitor)).review.reason,/其他 ASIN/)
 assert.equal((await post({...competitor,op:'save',confirmed:true})).status,400)
})
test('upload + MCP joint analysis isolates traffic overlaps and retains extra business clues',async t=>{
 const {d,send,call}=fixture(t)
 d.exec("UPDATE ic_connections SET source_type='lingxing_mcp' WHERE id='c'")
 const current={sessions:912,orders:101,units:152,scopeGrain:'store/asin/period'}
 d.prepare("INSERT INTO p02_conversion_snapshots(owner_id,admission_id,generation,start_date,end_date,current_json,fetched_at) VALUES(1,'a',2,?,?,?,unixepoch())").run(start,end,JSON.stringify(current))
 const {id}=d.prepare("SELECT id FROM mcp_permanent_history WHERE dataset='conversion'").get()
 d.prepare("INSERT INTO chatgpt_mcp_requests(owner_id,request_id,admission_id,generation,operation,args_json,state,completed_at,result_json) VALUES(1,'r','a',2,'conversion',?,'complete',unixepoch(),?)")
  .run(JSON.stringify({operation:'conversion',sku:a.sku,start,end}),JSON.stringify({evidence:[{id}]}))
 const file=await send({op:'save',confirmed:true,sourceName:'SIF-反查.csv',rows:[['关键词','自然排名','近30天流量贡献率'],['hooks',5,'23%']]})
 assert.ok((await call('evidence_detail',{id:file.id})).extraProfile.columns.find(x=>x.name.includes('贡献率')))
 const combined=await send({op:'read'})
 assert.equal(combined.lx[0].id,id)
 assert.equal(combined.data.D30.length,2)
 assert.equal(combined.data.D15.length,1)
 assert.ok(combined.results.some(x=>x.value_numeric===912))
 assert.equal((await call('operating_context')).linked_lingxing.items[0].id,id)
 await send(files()[1])
 const compared=await send({op:'read'})
 assert.equal(compared.compared,1)
 assert.equal(compared.data.D07.length,3)
 assert.ok(compared.results.some(x=>x.value_numeric===200))
 assert.ok(!compared.results.some(x=>x.value_numeric===912))
})

test('ingest automatically separates supplements and distinct market purposes, retaining revisions',async t=>{
 const {send,post,call}=fixture(t)
 const ingest=(sourceName,rows)=>send({op:'ingest',sourceName,rows})
 const term=await ingest('卖家精灵-关键词挖掘KeywordMining.csv',[['关键词','月搜索量'],['term',24]])
 const conversion=await ingest('卖家精灵-关键词转化率KeywordConversionRate.csv',[['关键词','周搜索量'],['term',3]])
 assert.equal(term.table,conversion.table)
 assert.equal(term.code,conversion.code)
 const latest=await ingest('卖家精灵-关键词挖掘KeywordMining-new.csv',[['关键词','月搜索量'],['term',31]])
 const ads=await ingest('SIF-查广告asinAdKwView_B012345678.csv',[['关键词','月搜索量'],['term',123]])
 assert.ok(ads.review)
 assert.equal(ads.profile.assessment.title,'广告关键词观察')
 assert.ok((await ingest('SIF-查关键词竞价cpcCategory_123.xlsx',[['关键词','月搜索量'],['hook',70]])).review)
 const other=await ingest('SIF-查流量结构_美国站.xlsx',[['ASIN','总流量得分','总流量占比'],[a.asin,570,'60%'],['B098765432',380,'40%']])
 assert.match(other.profile.assessment.note,/60%/)
 assert.equal((await call('evidence_detail',{id:other.id})).assessment.title,other.profile.assessment.title)
 const result=await send({op:'read'})
 assert.deepEqual(result.data.D07,undefined)
 assert.equal(result.data.D30.length,2)
 assert.equal(result.pending.length,3)
 assert.deepEqual(result.history.filter(x=>x.selected).map(x=>x.batch),[latest.batch,conversion.batch])
 assert.equal((await send({op:'read',batches:[conversion.batch,term.batch]})).data.D10.length,2)
 assert.equal((await post({op:'read',batches:[term.batch,latest.batch]})).status,400)
 assert.equal((await post({op:'ingest',table:'D10',code:'S01a',rows:[['关键词','月搜索量'],['term',10]]})).status,400)
 const legacy=await send({op:'review',confirmed:true,sourceName:'卖家精灵-关键词反查-子ASIN透视-历史趋势keepa-B012345678.xlsx',rows:[['月份','销量'],['2025-01',12]]})
 const ctx=await call('operating_context')
 assert.equal(ctx.pending_sheets.files.find(x=>x.id===legacy.id).assessment.target,'D13')
 assert.equal(ctx.uploaded_tables.batches.length,2)
})

test('re-upload enriches old summaries without overwriting evidence or counting two copies',async t=>{
 const {d,send,call}=fixture(t)
 const body={op:'ingest',sourceName:'SIF-查广告asinAdKwView_B012345678.csv',rows:[['关键词','搜索量'],['hook',153]]}
 const identity={admission_id:a.id,generation:a.generation,connection_id:'c',customer_id:'u',store_id:'s',sku:a.sku,asin:a.asin,marketplace_id:'ATVPDKIKX0DER'}
 const digest=createHash('sha256').update(JSON.stringify([identity,'S',body.sourceName,'工作表',body.rows])).digest('hex')
 const old={file:body.sourceName,origin:'S',sheetName:'工作表',sourceDigest:digest,info:{rowCount:1,columnCount:2,summary:'原摘要',columns:[],hints:[],sampleRows:[]}}
 const oldId=d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'mixed','sheet_review',?,unixepoch(),?,?)")
  .run('review:'+digest,JSON.stringify(identity),JSON.stringify(old)).lastInsertRowid
 const richer=await send(body)
 assert.equal(richer.upgraded,true)
 assert.notEqual(oldId,richer.id)
 assert.ok(richer.profile.info.breakdown.length)
 assert.equal((await send(body)).duplicate,true)
 assert.deepEqual((await send({op:'read'})).pending.map(x=>x.id),[richer.id])
 assert.deepEqual((await call('evidence_detail',{id:oldId})).payload,old)
})

test('archived evidence stays selected between analysis pages in the sidebar',async t=>{
 const {page}=fixture(t)
 const product=encodeURIComponent(JSON.stringify([a.id,a.generation,a.sku]))
 const html=await (await page(origin+'/workspace?tab=40&archive=1&product='+product)).text()
 const sidebar=html.split('</aside>')[0]
 for(const tab of [39,40,41,42])assert.ok(sidebar.includes('href="/workspace?tab='+tab+'&amp;product='+product+'&amp;archive=1"'))
 assert.ok(sidebar.includes('href="/workspace?tab=38&amp;product='+product+'"'))
})

test('four analytical routes and a multi-tab workbook keep source observations separate from actuals',async t=>{
 const {send,page,post,d}=fixture(t)
 for(const [tab,title] of [[39,'数据覆盖与缺口'],[40,'运营时光机'],[41,'父子体与关联竞争'],[42,'关键词与推荐专栏']]){
  const r=await page(origin+'/workspace?tab='+tab)
  assert.equal(r.status,200)
  assert.match(r.headers.get('Content-Security-Policy'),/connect-src 'self'/)
  const html=await r.text()
  assert.ok(html.includes('<h1>'+title+'</h1>'))
  const [sidebar,main]=html.split('<main>')
  assert.equal(sidebar.split('aria-current="page"').length-1,1)
  assert.ok(sidebar.includes('aria-current="page" href="/workspace?tab='+tab+'&amp;product='))
  assert.doesNotMatch(main,/<nav\b|报表与领星|上传与固定表下载/)
  for(const script of html.matchAll(/<script nonce="[^"]+">([\s\S]+?)<\/script>/g))assert.doesNotThrow(()=>new Function(script[1]))
 }
 const base={op:'ingest',multi:true,sourceName:'卖家精灵-销量趋势Sales-B012345678.xlsx'}
 const summary=await send({...base,sheetName:'月度',rows:[['ASIN','月份','月销量','平均单价'],[a.asin,'2024-02',12,23.5],[a.asin,'2025-02',18,24]]})
 const second=await send({...base,sheetName:'子体趋势',rows:[['ASIN','月份','月销量','平均单价'],[a.asin,'2024-01',7,23.5]]})
 const upload=await send({op:'read'})
 assert.equal(upload.history.filter(x=>x.selected).length,2)
 assert.notEqual(summary.id,second.id)
 assert.equal(upload.data.D13.find(r=>r.sales_volume===12).period_end,'2024-02-29')
 const detail=await send({op:'depth'})
 assert.equal(detail.coverage.data.length,30)
 assert.equal(detail.coverage.analysis.flatMap(x=>x.fields).length,133)
 assert.equal(detail.rules.rows.length,16)
 assert.equal(detail.panels[40].find(x=>x.id==='history').rows.find(x=>x[0]==='2025-02')[4],50)
 assert.equal(detail.panels[40].find(x=>x.id==='daily').rows.length,0)
 assert.equal((await post({op:'depth'},'other')).status,403)
 assert.equal((await post({op:'depth',archive:true})).status,400)
 const scope=d.prepare("SELECT scope_json FROM mcp_permanent_history WHERE id=?").get(summary.id).scope_json
 d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'mixed','sheet_observation','fixture',unixepoch(),?,?)").run(scope,JSON.stringify({version:1,asin:a.asin,monthly:[['2025-03',8,20,2.5]],family:[[a.asin,50,1]],linked:[99999]}))
 const reread=await send({op:'depth',archive:true})
 assert.equal(reread.counts.months,4)
 assert.equal(reread.counts.files,2)
 assert.equal(reread.counts.lx,0)
 assert.equal((await send({op:'read'})).data.D13.length,3)
})

test('original files and every raw worksheet survive unknown schema, page boundaries, and MCP readback',async t=>{
 const {send,call,post}=fixture(t)
 const upload=crypto.randomUUID(), key={upload,kind:'file'}
 const bytes=Buffer.from('unclassified original bytes')
 const data=bytes.toString('base64')
 await send({...key,op:'rawPart',index:0,data})
 assert.equal((await post({...key,op:'rawComplete',parts:2,total:bytes.length,name:'SIF-unknown.xlsx'})).status,400)
 const f=await send({...key,op:'rawComplete',parts:1,total:bytes.length,name:'SIF-unknown.xlsx'})
 const file=await send({...key,op:'rawRead',index:0})
 assert.deepEqual(Buffer.from(file.data,'base64'),bytes)
 const tabs=[{name:'说明',rows:[['说明']]},{name:'隐藏页',state:'hidden',rows:[['未知字段','ASIN'],['值'.repeat(17000),'B098765432']],formulas:[{cell:'C2',formula:'1+1',cached:null}]}]
 const expected=[]
 for(const [tab,p] of tabs.entries()){
  const k={upload,kind:'tab',tab},raw=JSON.stringify(p),step=12000
  let parts=0
  for(let i=0;i<raw.length;i+=step)await send({...k,op:'rawPart',index:parts++,data:raw.slice(i,i+step)})
  expected.push(await send({...k,op:'rawComplete',parts,total:raw.length,name:p.name,state:p.state,rows:p.rows.length,columns:p.rows[0].length}))
 }
 const context=await call('operating_context')
 const original=context.original_files.files.find(x=>x.id===f.id)
 assert.equal(original.tabs.length,2)
 for(const [i,tab] of original.tabs.entries()){
  let offset=0,raw=''
  while(offset!==null){const d=await call('evidence_detail',{id:tab.id,offset});assert.equal(d.ok,true);raw+=d.raw_json_fragment;offset=d.next_offset}
  assert.deepEqual(JSON.parse(raw),tabs[i])
 }
 assert.equal((await call('evidence_detail',{id:f.id})).tabs.length,2)
 assert.equal((await send({op:'read'})).originals.length,1)
})

test('original weekly search series feeds current D10 and F03 without affecting explicit selections',async t=>{
 const {send}=fixture(t),upload=crypto.randomUUID()
 const key={upload,kind:'file'}
 await send({...key,op:'rawPart',index:0,data:'YQ=='})
 await send({...key,op:'rawComplete',parts:1,total:1,name:'SIF-产品时光机.xlsx',origin:'S'})
 const rows=[['日期','hook的周搜索量'],['周:2026-12-13','100'],['周:2026-12-20','80']]
 const raw=JSON.stringify({name:'搜索趋势',rows}),tab={upload,kind:'tab',tab:0}
 await send({...tab,op:'rawPart',index:0,data:raw})
 await send({...tab,op:'rawComplete',parts:1,total:raw.length,name:'搜索趋势',rows:3,columns:2})
 const res=await send({op:'read'})
 assert.equal(res.data.D10.length,2)
 assert.ok(Math.abs(res.results.find(x=>x.question_id==='03-03').value_numeric+0.2)<1e-8)
 assert.equal((await send({op:'depth'})).panels[40].find(x=>x.id==='weeklyQuery').rows.length,2)
 assert.equal((await send({op:'read',batches:[]})).data.D10?.length||0,0)
})

test('Listing inputs → scoped manual evidence → ChatGPT material references, revisions and stale notices',async t=>{
 const {d,page,form,call}=fixture(t)
 const scope=JSON.stringify([a.id,a.generation,a.sku])
 const root=origin+'/workspace?tab=43&product='+encodeURIComponent(scope)
 const self=root+'&materials=self',peer=root+'&materials=peer'
 const manual={op:'material',scope,subject:a.asin,role:'self',base:'0',observed:'2026-01-02',origin:'前台商品页'}
 const reviews='测'.repeat(11997)+'🌷'.repeat(16001)+'最后一条'
 const own={...manual,title:'测试标题</textarea><script>bad()</script>',highlights:'亮点测试',details:'产品详情',bullet1:'第一点',bullet5:'第五点',description:'长描述',reviews}
 const other={...manual,role:'peer',subject:'B012345680',title:'竞品独立标题',details:'竞品规格',aplus:'竞品A+'}
 const index=async()=> (await call('operating_context')).listing_maintenance.materials
 const landing=await (await page(root)).text()
 assert.ok(landing.includes('填写本品资料')&&landing.includes('录入竞品资料'))
 assert.equal((await index()).self,null)
 assert.equal((await form(self,own,'https://other.invalid')).status,403)
 assert.equal((await form(self,manual)).status,400)
 assert.equal((await form(self,{...own,observed:'2026-02-30'})).status,400)
 assert.equal((await form(self,other)).status,409)
 assert.equal((await form(peer,{...other,subject:a.asin})).status,400)
 assert.equal((await form(peer,{...other,subject:'bad'})).status,400)
 const r=await form(self,own)
 assert.equal(r.status,303)
 assert.match(r.headers.get('location'),/material_saved=\d+#lm-inputs/)
 assert.equal((await form(self,own)).status,409)
 assert.equal((await form(peer,other)).status,303)
 const meta=await index()
 const id=meta.self.id,pid=meta.competitors[0].id
 assert.equal(meta.competitors.length,1)
 assert.equal(meta.self.observed,manual.observed)
 assert.ok(meta.self.filled.includes('第 5 点'))
 assert.ok(!JSON.stringify(meta).includes('最后一条'))
 const read=(id,offset=0)=>call('evidence_detail',{id,offset})
 const pr=await read(pid)
 assert.equal(pr.payload.fields.title,'竞品独立标题')
 assert.equal(pr.payload.role,'peer')
 assert.equal(pr.payload.subject_asin,other.subject)
 let offset=0,actual=''
 while(offset!==null){
  const chunk=await read(id,offset)
  assert.equal(chunk.ok,true)
  actual+=chunk.payload.fields.reviews||''
  offset=chunk.next_offset
 }
 assert.equal(actual,reviews)
 assert.equal((await read(id,100)).ok,false)
 const edit=await (await page(self)).text()
 assert.ok(edit.includes('测试标题&lt;/textarea&gt;')&&!edit.includes('<script>bad()'))
 assert.ok(!edit.includes('竞品独立标题'))
 assert.equal((await page(self+'&input_version='+pid)).status,404)
 assert.ok((await (await page(peer+'&peer='+other.subject)).text()).includes('竞品独立标题'))
 const report=reportFor('测试')
 report.sections.push({title:'附表·Listing维护',body:JSON.stringify({items:[{rule:'M01-02',priority:'P1',where:'标题',issue:'测试原文',why:'测试原因',how:'测试建议',evidence:'测试依据',check:'测试验收',evidence_id:id}]})})
 const saved=await call('save_analysis',{request_id:'test_listing_material',start,end,evidence_ids:[id,pid],report})
 assert.ok(saved.ok,saved.error)
 assert.ok((await (await page(root)).text()).includes('本版关联资料'))
 assert.equal((await form(self,{...manual,base:id,title:'本品第二版'})).status,303)
 const latest=await index()
 assert.notEqual(latest.self.id,id)
 assert.equal(latest.competitors[0].id,pid)
 assert.ok((await (await page(root)).text()).includes('本版引用的资料已有更新'))
 assert.ok((await (await page(self+'&input_version='+id)).text()).includes('最后一条'))
 assert.equal((await read(id)).payload.fields.highlights,own.highlights)
 assert.equal((await read(latest.self.id)).payload.fields.title,'本品第二版')
 assert.equal(d.prepare('SELECT COUNT(*) n FROM market_competitors').get().n,0)
 d.exec("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku) VALUES('new',1,'p','B012345678','sku2')")
 assert.equal((await call('evidence_detail',{id,sku:'sku2'})).ok,false)
 assert.equal((await call('operating_context',{sku:'sku2'})).listing_maintenance.materials.self,null)
 d.exec("UPDATE ic_product_admissions SET generation=3 WHERE id='a'")
 assert.equal((await read(id)).ok,false)
 assert.equal((await form(self,own)).status,409)
})
