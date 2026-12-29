import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {manage,settings} from '../src/manage.mjs'
test('five sources, encryption, credential failure, billing confirmation',async t=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec('INSERT INTO admin(id) VALUES(1)')
 const db={prepare(sql){return{bind(...args){const s=d.prepare(sql);return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}}}},batch:qs=>qs.map(x=>x.run())}
 const key=crypto.randomUUID(),master=Buffer.alloc(32,9).toString('base64')
 const post=async body=>decodeURIComponent(await manage(new Request('https://test.invalid/manage',{method:'POST',body:new URLSearchParams(body)}),db,1,master,x=>x,()=>'' ))
 let runs=0
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.ok(['manual','error'].includes(options.redirect))
  if(url.includes('/actors/')){runs++;return Response.json({data:{id:'run123'}})}
  if(url.endsWith('/users/me'))return Response.json({data:{id:'owner'}})
  if(url.endsWith('/token'))return Response.json({access_token:'token'})
  if(url.endsWith('/profiles'))return Response.json([{countryCode:'US',profileId:1}])
  if(url.endsWith('marketplaceParticipations'))return Response.json({payload:[{marketplace:{id:'ATVPDKIKX0DER'},participation:{isParticipating:true}}]})
  const {id,method}=JSON.parse(options.body)
  return Response.json({jsonrpc:'2.0',id,result:method==='initialize'?{protocolVersion:'2025-03-26',capabilities:{tools:{}}}:{tools:[{name:'market_get_keyword_history'}]}})
 })
 for(const kind of ['lingxing_mcp','sif_mcp']){
  const input={op:'configure',kind,label:kind,key:'sifmcp'+key,principal:'123',client_id:'id',client_secret:key,refresh_token:key}
  assert.match(await post(input),/已验证并保存/)
  const {id}=d.prepare('SELECT id FROM ic_connections WHERE remark_name=?').get(kind)
  assert.match(await post({op:'verify',kind,id}),/验证成功/)
  const cipher=()=>d.prepare('SELECT encrypted_config FROM ic_credential_versions WHERE connection_id=?').get(id).encrypted_config
  const old=cipher()
  assert.ok(!old.includes(key))
  assert.match(await post({...input,id,key:'',refresh_token:''}),/验证未通过/)
  assert.equal(cipher(),old)
 }
 assert.match(await post({op:'save-apify',key:'apify_api_'+key}),/验证成功/)
 assert.match(await post({op:'verify-apify'}),/验证成功/)
 await post({op:'scrape',asin:'B012345678'})
 assert.equal(runs,0)
 assert.match(await post({op:'scrape',asin:'B012345678',confirm:'yes'}),/run123/)
 const {verifyAmazon}=await import('../src/amazon.mjs')
 const check=ads=>verifyAmazon(db,1,{fetch:async(url,opt)=>{
  assert.equal(url,'https://amazon.internal/verify-us')
  assert.equal(opt.method,'POST')
  return Response.json({sp:'ok',ads})
 }})
 assert.deepEqual(await check('ok'),{sp:'ok',ads:'ok'})
 assert.deepEqual(await check('unexpected'),{sp:'ok',ads:'error'})
 assert.equal(d.prepare("select count(*) n from ic_connections where source_type='amazon_api'").get().n,2)
 const html=await settings(db,1,x=>x,new URLSearchParams())
 assert.equal(html.match(/class="tile"/g).length,5)
 assert.match(html,/部分已验证/)
 assert.ok(!html.includes('refresh_token'))
 assert.ok(!html.includes(key))
 d.close()
})
test('private Amazon entrypoint checks active US seller and US ad profile only',async()=>{
 const source=readFileSync('scripts/amazon-entrypoint.js','utf8').replace(/^import .*$/m,'').replace(/^export default .*$/m,'').replace('export class','return class')
 let calls=0,active=false
 const Entry=Function('WorkerEntrypoint','fetch',source)(
  class {env={AMAZON_ADS_CLIENT_ID:'ads',AMAZON_ADS_CLIENT_SECRET:'a',AMAZON_ADS_REFRESH_TOKEN:'aa',AMAZON_SP_API_CLIENT_ID:'sp',AMAZON_SP_API_CLIENT_SECRET:'s',AMAZON_LWA_REFRESH_TOKEN:'ss'}},
  async(url,options)=>{
   if(url==='https://api.amazon.com/auth/o2/token'){
    const f=new URLSearchParams(options.body)
    assert.equal(f.get('refresh_token'),f.get('client_id')==='ads'?'aa':'ss')
    return Response.json({access_token:'test'})
   }
   calls++
   assert.equal(options.redirect,'manual')
   return Response.json(url.endsWith('/profiles')?[{profileId:1,countryCode:active?'US':'CA'}]:{payload:[{marketplace:{id:'ATVPDKIKX0DER'},participation:{isParticipating:active}}]})
  })
 const service=new Entry()
 const check=async()=> (await service.fetch(new Request('https://local/verify-us',{method:'POST'}))).json()
 assert.equal((await service.fetch(new Request('https://local/verify-us'))).status,404)
 assert.deepEqual(await check(),{sp:'missing',ads:'missing'})
 active=true
 assert.deepEqual(await check(),{sp:'ok',ads:'ok'})
 assert.equal(calls,4)
})
test('SellerSprite V2 verifies quota before saving, preserves valid credentials and isolates owner',async t=>{
 const d=new DatabaseSync(':memory:')
 d.exec(readFileSync('schema.sql','utf8'))
 d.exec('INSERT INTO admin(id) VALUES(1)')
 const db={prepare(sql){return{bind(...args){const s=d.prepare(sql);return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:s.run(...args)})}}}},batch:qs=>qs.map(x=>x.run())}
 const master=Buffer.alloc(32,7).toString('base64'),key=crypto.randomUUID()
 const post=async body=>decodeURIComponent(await manage(new Request('https://test.invalid/manage',{method:'POST',body:new URLSearchParams({kind:'sellersprite_mcp',...body})}),db,1,master,x=>x,()=>''))
 let quota=0, calls=0
 t.mock.method(globalThis,'fetch',async(url,opt)=>{
  assert.equal(url,'https://mcp.sellersprite.com/v2/mcp')
  assert.equal(opt.redirect,'manual')
  assert.ok(!url.includes(key))
  if(opt.headers['secret-key']!==key)return new Response(null,{status:401})
  const {id,method,params}=JSON.parse(opt.body)
  if(method==='notifications/initialized')return new Response(null,{status:202})
  if(method==='tools/call'){assert.equal(params.name,'quota_remaining');calls++}
  const result=method==='initialize'?{protocolVersion:'2025-06-18',capabilities:{tools:{}}}:method==='tools/list'?{tools:[{name:'quota_remaining'},{name:'sample'}]}:{structuredContent:{remainingUnits:quota}}
  return Response.json({jsonrpc:'2.0',id,result})
 })
 assert.match(await post({op:'configure',key:'bad'}),/验证失败/)
 assert.equal(d.prepare('SELECT COUNT(*) n FROM ic_connections').get().n,0)
 assert.match(await post({op:'configure',key}),/已验证并保存/)
 const {id}=d.prepare("SELECT id FROM ic_connections WHERE app_id='sellersprite'").get()
 const cipher=()=>d.prepare('SELECT encrypted_config FROM ic_credential_versions WHERE connection_id=?').get(id).encrypted_config
 const old=cipher()
 assert.ok(!old.includes(key))
 assert.match(await post({op:'configure',id,key:'bad'}),/原密钥已保留/)
 assert.equal(cipher(),old)
 quota=23
 assert.match(await post({op:'verify',id}),/验证成功/)
 assert.equal(calls,2)
 const html=await settings(db,1,x=>x,new URLSearchParams())
 assert.match(html,/W05/);assert.match(html,/当时剩余 23 次/);assert.ok(!html.includes(key))
 assert.equal(d.prepare("SELECT COUNT(*) n FROM ic_interface_tools WHERE connection_id=?").get(id).n,2)
 assert.match(await post({op:'verify',id:'foreign'}),/连接已变化/)
 d.close()
})
