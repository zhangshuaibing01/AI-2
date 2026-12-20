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
 const DB={prepare:()=>({bind:()=>({first:()=>({admin_id:1,verified_at:1700000000}),all:()=>({results:[]})})})}
 const system=await worker.fetch(new Request('https://example.invalid/workspace?tab=6',{headers:{cookie:'__Host-ai2_session='+'a'.repeat(64)}}),{DB})
 const admin=(await system.text()).replaceAll('&','&amp;').replaceAll('"','&quot;')
 const page=join(directory,'check.html')
 writeFileSync(page,`<!doctype html><meta charset=utf-8><title>checking</title>
 ${sizes.map(([w,h])=>`<iframe width="${w}" height="${h}" srcdoc="${src}"></iframe>`).join('')}
 ${sizes.map(([w,h])=>`<iframe data-admin width="${w}" height="${h}" srcdoc="${admin}"></iframe>`).join('')}
 <script>window.onload=()=>{
 const errors=[]
 for(const frame of document.querySelectorAll('iframe')){
  const d=frame.contentDocument, w=+frame.width, h=+frame.height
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
 const rendered=execFileSync('google-chrome',['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+directory+'/chrome','--dump-dom',pathToFileURL(page).href],{encoding:'utf8',timeout:30000,maxBuffer:4000000,stdio:['ignore','pipe','pipe']})
 const result=rendered.match(/<title>([^<]*)<\/title>/)?.[1]
 assert.equal(result,'layout passed')
 console.log(result,sizes)
}finally{rmSync(directory,{recursive:true,force:true,maxRetries:3})}
