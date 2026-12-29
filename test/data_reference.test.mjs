import {pageHelp} from '../src/help.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {desk} from '../src/workbench.mjs'
import {questions} from '../src/operating_questions.mjs'
import worker from '../src/worker.mjs'

async function get(query='',method='GET'){
 const url=new URL('https://example.org/workspace?tab=26'+query)
 const request=new Request(url,method==='GET'?{}:{method,headers:{origin:url.origin},body:new URLSearchParams()})
 return desk({request,url,db:{prepare(){assert.fail('unexpected business query')}},reply:(html,status=200)=>({html,status})})
}
const targets=html=>[...html.matchAll(/<tr data-target="(\d+)"/g)].map(m=>Number(m[1]))
test('reference is authenticated, read-only and covers every other main navigation destination',async()=>{
 const r=await worker.fetch(new Request('https://example.org/workspace?tab=26'),{})
 assert.equal(r.status,303)
 assert.equal(r.headers.get('location'),'/login')
 assert.equal((await get('','POST')).status,405)
 const {html}=await get()
 assert.match(html,/aria-current="page" href="\/workspace\?tab=26">数据对照表/)
 const links=html.match(/<aside>.*?<\/aside>/)[0]
 const ids=[...links.matchAll(/href="\/workspace\?tab=(\d+)"/g)].map(x=>Number(x[1])).filter(t=>t!==26)
 assert.deepEqual([...new Set(targets(html))],ids.flatMap(i=>i===9?[9,27,12]:i))
 const nonce=html.match(/<script nonce="([^"]+)">/)[1]
 const help=pageHelp(26,'数据对照表',nonce)
 assert.ok(html.includes(help))
 assert.doesNotMatch(html.replace(help,''),/undefined|<script|method="post"/)
 for(const row of html.matchAll(/<tr data-target="(\d+)">([\s\S]*?)<\/tr>/g)){
  assert.ok(row[2].includes('href="/workspace?tab='+row[1]+'"'))
  assert.equal((row[2].match(/<td data-label=/g)||[]).length,4)
  assert.match(row[2],/class="tag">[^<]+</)
 }
})
test('review questions share P04 order, exact wording and destination pages',async()=>{
 const {html}=await get('&page=review')
 assert.deepEqual(targets(html),questions.map(q=>q[3]))
 const operating=(await get('&page=9')).html
 for(const [,q] of questions){
  assert.ok(html.includes(q)&&operating.includes(q))
 }
})
test('filters intersect, tool names are searchable and empty results escape input',async()=>{
 const {html}=await get('&page=23&source=sif&q=MARKET_get_asin_profile')
 assert.deepEqual(targets(html),[23])
 assert.match(html,/value="sif" selected/)
 assert.match((await get('&page=23&source=ads')).html,/没有符合条件/)
 const empty=(await get('&q='+encodeURIComponent('"><script>alert(1)</script>'))).html
 assert.doesNotMatch(empty,/<script>/)
 assert.match(empty,/&lt;script&gt;/)
 assert.match(empty,/查看全部对照项/)
})
