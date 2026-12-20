import {test} from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/worker.mjs'
import {login} from '../src/login.mjs'
import {runInNewContext} from 'node:vm'
const origin='https://example.invalid'
test('root and login share one password form and use a fresh script nonce',async()=>{
 const seen=new Set()
 for(const path of ['/','/login']){
  const response=await app.fetch(new Request(origin+path),{})
  assert.equal(response.status,200)
  const body=await response.text()
  assert.match(body,/action="\/login"/)
  assert.match(body,/autocomplete="current-password"/)
  assert.match(body,/name="viewport"/)
  const [,nonce,script]=body.match(/<script nonce="([^"]+)">([\s\S]*?)<\/script>/)
  assert.ok(response.headers.get('Content-Security-Policy').includes("script-src 'nonce-"+nonce+"'"))
  seen.add(nonce)
  const nodes={password:{type:'password',form:{}},caps:{},toggle:{setAttribute(){}}}
  const button={querySelector:()=>({})}
  runInNewContext(script,{document:{getElementById:id=>nodes[id],querySelector:()=>button},window:{}})
  nodes.toggle.onclick()
  assert.equal(nodes.password.type,'text')
  nodes.password.onkeyup({getModifierState:()=>true})
  assert.equal(nodes.caps.hidden,false)
  nodes.password.form.onsubmit()
  assert.equal(nodes.password.type,'password')
  assert.equal(button.disabled,true)
 }
 assert.equal(seen.size,2)
})
test('errors remain inline, cross-origin requests are refused',async()=>{
 for(const code of [400,401,429,503]){
  const r=login((body,status)=>new Response(body,{status}),code)
  assert.equal(r.status,code)
  assert.match(await r.text(),/role="alert" id="error" >[^<]+/)
 }
 assert.equal((await app.fetch(new Request(origin+'/login',{method:'POST',headers:{origin:'https://other.invalid'}}),{})).status,403)
})
