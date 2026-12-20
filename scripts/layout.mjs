// Render the local Worker response at exact CSS viewport sizes without credentials.
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import worker from '../src/worker.mjs'
const directory=mkdtempSync(join(tmpdir(),'ai2-layout-'))
try {
 const response=await worker.fetch(new Request('https://example.invalid/login'),{})
 const src=(await response.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const sizes=[[320,568],[390,844],[768,1024],[1024,768],[1440,900]]
 const store={connection_id:'amazon-test',store_id:'store',store_name:'美国站测试店铺',remark_name:'SP-API',source_type:'amazon_api',total:1,enabled:1,parents:1}
 const ar={id:'test',generation:1,connection_id:'amazon-test',connection_name:'SP-API',customer_id:'customer',store_id:'store',store_name:store.store_name,asin:'B012345678',discovery_id:'d',product_name:'测试商品标题 · 用于多尺寸布局检查 · Long test listing title',parent_asin:'B012345679',marketplace_id:'ATVPDKIKX0DER',identity_type:'child',last_sync_at:1700000000,site_code:'US',source_type:'amazon_api'}
 const DB={prepare:sql=>({bind:()=>({
  first:()=>({admin_id:1,verified_at:1700000000,total:1,enabled:1}),
  all:()=>({results:sql.startsWith('SELECT a.id,a.generation,a.connection_id')?[ar]:sql.startsWith('SELECT k.sku,k.fnsku')?[{sku:'SAMPLE-LONG-SKU-123456789',fnsku:'',source_json:'{"brand":"Example Brand","category":"Camping","variation":"Size"}'}]:sql.startsWith('SELECT id,asin value')?[{id:'comp',value:'B012345670',title:'长标题测试竞品'}]:sql.startsWith('SELECT id,keyword value')?[{id:'kw',value:'extra long outdoor camping portable fixture test keyword'}]:sql.startsWith('SELECT DISTINCT a.id')?[{id:'test',generation:1,sku:'SAMPLE',asin:'B012345678'}]:sql.includes('SELECT a.id,a.asin')?[{id:'test',asin:'B012345678',store_name:store.store_name,identity_verified:1,identity_type:'child',product_name:'测试商品标题 · 用于多尺寸布局检查',ops_enabled:1,remark_name:'SP-API',parent_asin:'B012345679',sku_count:2,external_accessible:1,config_status:'enabled',auth_status:'valid',store_auth:'valid'}]:sql.includes('SELECT c.id,c.remark_name')?[{id:'test',remark_name:'领星测试连接',source_type:'lingxing_mcp',auth_status:'valid',conn_status:'connected'},{id:'amazon-test',remark_name:'SP-API',source_type:'amazon_api',auth_status:'valid',conn_status:'connected'}]:sql.includes('SELECT DISTINCT s.connection_id')?[store]:sql.includes('SELECT a.connection_id,a.store_id,max(a.store_name)')?[store]:sql.includes('group_key,count(*)')?[{group_key:'parent:B012345679',total:1,enabled:1}]:[]})
 })})}
 const system=await worker.fetch(new Request('https://example.invalid/workspace?tab=6',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 const admin=(await system.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const getAdmission=async query=>{
  const r=await worker.fetch(new Request('https://example.invalid/workspace?tab=7&source=amazon-test'+query,{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
  assert.equal(r.status,200)
  return r.text()
 }
 const initial=await getAdmission('')
 assert.match(initial,/class="shop-node"/)
 assert.doesNotMatch(initial,/B012345678|B012345679|role="switch"|class="parent-node"/)
 const shop=await getAdmission('&open_connection=amazon-test&open_store=store')
 assert.match(shop,/B012345679/)
 assert.doesNotMatch(shop,/B012345678|role="switch"/)
 const expanded=await getAdmission('&open_connection=amazon-test&open_store=store&open_parent=parent%3AB012345679')
 assert.match(expanded,/B012345678/)
 const admission=expanded.replaceAll('&','&amp;').replaceAll('"','&quot;')
 const archiveResponse=await worker.fetch(new Request('https://example.invalid/workspace?tab=8',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 assert.equal(archiveResponse.status,200)
 const archive=await archiveResponse.text()
 assert.match(archive,/data-page="P03"/)
 for(let i=1;i<=5;i++)assert.ok(archive.includes('data-block="W0'+i+'"'))
 const archiveDoc=archive.replaceAll('&','&amp;').replaceAll('"','&quot;')
 const page=join(directory,'check.html')
 writeFileSync(page,`<!doctype html><meta charset=utf-8><title>checking</title>
 ${sizes.map(([w,h])=>`<iframe width="${w}" height="${h}" srcdoc="${src}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-admin width="${w}" height="${h}" srcdoc="${admin}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-admission width="${w}" height="${h}" srcdoc="${admission}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-archive width="${w}" height="${h}" srcdoc="${archiveDoc}"></iframe>`).join('')}
 <script>window.onload=()=>{
 const errors=[]
 for(const frame of document.querySelectorAll('iframe')){
  const d=frame.contentDocument, w=+frame.width, h=+frame.height
  if(frame.hasAttribute('data-archive')){
   if(d.querySelectorAll('aside a').length!==3||d.querySelector('aside [aria-current=page]')?.textContent!=='商品档案'||d.querySelectorAll('[data-block]').length!==5)errors.push(w+' missing archive')
   const dossier=d.querySelector('[data-block=W05]'),basic=d.querySelector('[data-block=W02]')
   if(!dossier||dossier.querySelectorAll('.dossier-link').length!==6)errors.push(w+' missing dossier categories')
   if(w===1440&&dossier.getBoundingClientRect().left<=basic.getBoundingClientRect().left)errors.push(w+' dossier not to right')
   const folds=[...d.querySelectorAll('.list-fold')]
   if(folds.length!==2||folds.some(el=>el.open)||!d.querySelector('.sync-button'))errors.push(w+' archive fold or sync missing')
   if(folds.some(el=>el.querySelector('textarea').getBoundingClientRect().height!==0))errors.push(w+' archive not collapsed')
   if(d.documentElement.scrollWidth>w)errors.push(w+' archive overflow')
   for(const el of folds)el.querySelector('summary').click()
   if(folds.some(el=>!el.open)||d.documentElement.scrollWidth>w)errors.push(w+' expanded archive overflow')
   for(const el of d.querySelectorAll('.archive button,.archive textarea,.archive select,.archive input[type=search],.archive summary')){
    const r=el.getBoundingClientRect(),panel=el.closest('section')?.getBoundingClientRect()
    if(r.height<44||panel&&(r.right>panel.right+1||r.left<panel.left-1))errors.push(w+' archive control clipped or too small: '+el.tagName+' '+el.textContent.slice(0,10))
   }
   continue
  }
  if(frame.hasAttribute('data-admission')){
   const sw=d.querySelector('[role=switch]'),search=d.querySelector('input[type=search]')
   if(d.querySelectorAll('.tree-toggle[aria-expanded=true]').length!==2||!d.querySelector('.tree-child'))errors.push(w+' missing tree branches')
   if(!sw||!search||!d.querySelector('[name=seller]')||!d.querySelector('.source-picker select')||d.querySelector('[data-page=P02] h1')?.textContent!=='商品准入')errors.push(w+' missing admission')
   if(d.documentElement.scrollWidth>w)errors.push(w+' admission overflow')
   const panel=d.querySelector('.catalog').getBoundingClientRect()
   const sourcePanel=d.querySelector('.source-panel').getBoundingClientRect()
   for(const el of d.querySelectorAll('.source-panel button,.source-panel select,.source-panel input:not([type=hidden])')){
    const r=el.getBoundingClientRect();if(r.right>sourcePanel.right+1||r.left<sourcePanel.left-1)errors.push(w+' source control clipped')
   }
   for(const el of d.querySelectorAll('.catalog button,.catalog select,.catalog input:not([type=hidden]),.catalog a')){
    const r=el.getBoundingClientRect()
    if(r.right>panel.right+1||r.left<panel.left-1)errors.push(w+' admission control clipped')
   }
   if([...d.querySelectorAll('.tree-toggle')].some(a=>a.getBoundingClientRect().height<44))errors.push(w+' tree control too small')
   if(sw?.getBoundingClientRect().height<44||search?.getBoundingClientRect().height<44||d.querySelector('[name=seller]')?.getBoundingClientRect().height<44)errors.push(w+' admission controls too small')
   continue
  }
  if(frame.hasAttribute('data-admin')){
   if(d.querySelectorAll('.tile').length!==4||!d.querySelector('aside svg'))errors.push(w+' missing data source')
   for(const el of d.querySelectorAll('details'))el.open=true
   if(d.documentElement.scrollWidth>w)errors.push(w+' admin overflow')
   continue
  }
  const rect=s=>d.querySelector(s).getBoundingClientRect()
  const button=rect('.enter'),input=rect('input')
  if(d.documentElement.scrollWidth>w)errors.push(w+' overflow')
  if(input.width<135||input.height<44||input.bottom>button.top)errors.push(w+' input')
  if(button.height<44||button.bottom>h||button.right>w||button.bottom>rect('footer').top)errors.push(w+' button')
  if(d.elementFromPoint(button.x+10,button.y+20)?.closest('button')!==d.querySelector('.enter'))errors.push(w+' covered')
  d.querySelector('#toggle').click()
  if(d.querySelector('input').type!=='text')errors.push(w+' toggle')
  d.querySelector('#toggle').click()
 }
 document.title=errors.join(', ')||'layout passed'
}</script>`)
 const rendered=execFileSync(process.env.CHROME_BIN||'google-chrome',['--headless',...(process.env.CHROME_NO_SANDBOX?['--no-sandbox']:[]),'--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+directory+'/chrome','--dump-dom',pathToFileURL(page).href],{encoding:'utf8',timeout:30000,maxBuffer:4000000,stdio:['ignore','pipe','pipe']})
 const result=rendered.match(/<title>([^<]*)<\/title>/)?.[1]
 assert.equal(result,'layout passed')
 console.log(result,sizes)
}finally{rmSync(directory,{recursive:true,force:true,maxRetries:3})}
