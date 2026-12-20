import test from "node:test";
import assert from "node:assert/strict";
import {handle,verifyAccess} from "./worker.mjs";
const url="https://mcp-ai2.sorilo-uk.com/mcp";
const base={jsonrpc:"2.0",id:1};
const request=(method,params={})=>new Request(url,{method:"POST",headers:{"content-type":"application/json","Cf-Access-Jwt-Assertion":"test"},body:JSON.stringify({...base,method,params})});
test("anonymous denied before database",async()=>assert.equal((await handle(request("tools/list"),{},async()=>false)).status,401));
test("MCP handshake + list",async()=>{
 const r=await handle(request("initialize",{protocolVersion:"2025-06-18"}),{},async()=>true);
 assert.equal((await r.json()).result.protocolVersion,"2025-06-18");
 const list=await (await handle(request("tools/list"),{},async()=>true)).json();
 assert.equal(list.result.tools.length,10);assert.equal(list.result.tools.filter(t=>!t.annotations.readOnlyHint).length,3)
});
test("unscoped history is not exposed",async()=>{ for(const name of ["ai2_history_search","ai2_history_detail"]){const r=await (await handle(request("tools/call",{name}),{},async()=>true)).json();assert.equal(r.result.isError,true)}})
test("unknown tools are denied",async()=>{
 const r=await (await handle(request("tools/call",{name:"upstream_proxy"}),{},async()=>true)).json();assert.equal(r.result.isError,true);
});
test("JWT verifies key signature and rejects other audiences and expired tokens",async()=>{
 const key=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const jwk=await crypto.subtle.exportKey("jwk",key.publicKey);jwk.kid="test";
 const fetcher=async(url,options)=>{
  assert.equal(options.redirect,'manual')
  assert.equal(url,'https://still-dew-e77d.cloudflareaccess.com/cdn-cgi/access/certs')
  return new Response(JSON.stringify({keys:[jwk]}))
 };
 const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const mk=async(overrides={})=>{const text=enc({alg:"RS256",kid:"test"})+"."+enc({iss:"https://still-dew-e77d.cloudflareaccess.com",aud:["61138aca671bdb4ce55bd3534c324d95f636a4f36e212985ae757e0d2c4ef091"],email:"zhangshuaibing01@gmail.com",sub:"test",iat:100,exp:200,...overrides});return text+"."+Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key.privateKey,new TextEncoder().encode(text))).toString("base64url")};
 assert.equal(await verifyAccess(await mk(),fetcher,150),true);
 assert.equal(await verifyAccess(await mk(),async()=>new Response(null,{status:302}),150),false)
 const aud=JSON.parse(Buffer.from((await mk()).split('.')[1],'base64url')).aud[0]
 assert.equal(await verifyAccess(await mk({aud}),fetcher,150),true)
 assert.equal(await verifyAccess(await mk({aud:'wrong'}),fetcher,150),false)
 let failure
 assert.equal(await verifyAccess(await mk({email:'wrong'}),fetcher,150,v=>failure=v),false)
 assert.equal(failure,'email')
 assert.equal(await verifyAccess(await mk({aud:["other"]}),fetcher,150),false);
 assert.equal(await verifyAccess(await mk({exp:120}),fetcher,150),false);
 assert.equal(await verifyAccess(await mk({email:"other@example.com"}),fetcher,150),false);
 assert.equal(await verifyAccess((await mk()).replace(/\.[^.]+$/,".AAAA"),fetcher,150),false);
});

test("bridge fixes action and passes secret only to service",async()=>{let seen;const env={MCP_GATEWAY_SECRET:"test",AI2:{fetch:async r=>{seen={headers:r.headers,body:await r.json()};return Response.json({ok:true,products:[]})}}};const r=await(await handle(request("tools/call",{name:"ai2_list_products",arguments:{action:"save_analysis"}}),env,async()=>true)).json();assert.equal(seen.body.action,"list_products");assert.equal(seen.headers.get("X-AI2-Gateway-Secret"),"test");assert.equal(r.result.structuredContent.ok,true)});
test("authenticated tools list is audited without arguments",async()=>{let entries=[];const DB={prepare(){return{bind(...args){return{run:async()=>entries.push(args)}}}}};await handle(request("tools/list"),{DB},async()=>true);assert.deepEqual(entries,[[1,"tools/list","",1]]);await handle(request("tools/list"),{DB},async()=>false);assert.deepEqual(entries[1],[1,"access_denied","denied",0])});
