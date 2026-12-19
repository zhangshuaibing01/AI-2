import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {normalizeSifConfig, openSifCatalog, SIF_ENDPOINT} from "../src/sif_mcp.mjs";
import {handleP12Action} from "../src/integration_actions.mjs";
import {decryptConfig} from "../src/integration_core.mjs";
import {renderIntegrationPage} from "../src/integration_views.mjs";
const key = "sifmcp_test_only_fake";
const key2 = "sifmcp_test_only_replacement";
const master = Buffer.alloc(32,7).toString("base64");
function fakeFetch(t, {rejectKey="",tools}={}) {
  const requests=[];
  const def=tools || [{name:"sif_lookup",description:"test fixture",annotations:{readOnlyHint:true},inputSchema:{type:"object"}},{name:"unknown_tool",inputSchema:{type:"object"}},{name:"write_tool",annotations:{readOnlyHint:false},inputSchema:{type:"object"}}];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    const h=new Headers(options.headers), m=JSON.parse(options.body);
    requests.push({url,auth:h.get("Authorization"),method:m.method,session:h.get("Mcp-Session-Id"),version:h.get("MCP-Protocol-Version"),params:m.params});
    assert.equal(url,SIF_ENDPOINT);
    assert.equal(options.redirect,"manual");
    if(rejectKey && h.get("Authorization")==="Bearer "+rejectKey) return new Response("",{status:401});
    if(m.method==="initialize") return Response.json({jsonrpc:"2.0",id:m.id,result:{protocolVersion:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"fixture"}}},{headers:{"Mcp-Session-Id":"fixture-session"}});
    if(m.method==="notifications/initialized") return new Response(null,{status:202});
    if(m.method==="tools/list") return Response.json({jsonrpc:"2.0",id:m.id,result:m.params?.cursor?{tools:def.slice(1)}:{tools:def.slice(0,1),nextCursor:"page2"}});
    assert.fail("Unexpected business tool call: "+m.method);
  });
  return requests;
}
function makeDb() {
  const sqlite=new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys=ON");
  for(const path of ["0001_admin.sql","0003_connections.sql","0017_p12_integration_center.sql","0041_apify_listing_batches.sql"]) sqlite.exec(readFileSync(new URL("../migrations/"+path,import.meta.url),"utf8"));
  sqlite.exec("INSERT INTO admin(id) VALUES(1); INSERT INTO ic_apps(id,owner_id,name,software_type) VALUES('app_old',1,'old','lingxing_mcp'); INSERT INTO ic_connections(id,owner_id,app_id,source_type,remark_name) VALUES('conn_old',1,'app_old','lingxing_mcp','old');");
  sqlite.exec(readFileSync(new URL("../migrations/0031_p12_sif_mcp.sql",import.meta.url),"utf8"));
  function prepare(sql){return {bind(...args){const statement=sqlite.prepare(sql); return {first:async()=>statement.get(...args),all:async()=>({results:statement.all(...args)}),run:async()=>statement.run(...args),runSync:()=>statement.run(...args)};}}}
  return {sqlite,prepare,batch:async(ops)=>{sqlite.exec("BEGIN");try{for(const op of ops)op.runSync();sqlite.exec("COMMIT");}catch(e){sqlite.exec("ROLLBACK");throw e;}}};
}
const form = (action, params={}) => ({action,return_to:"/integrations/connections",...params});
const read = (db,sql,...args) => db.sqlite.prepare(sql).get(...args);
test("normalizes separate key and quick URL without storing secret query; rejects foreign host and conflicts",()=>{
  assert.deepEqual(normalizeSifConfig(SIF_ENDPOINT,key),{address:SIF_ENDPOINT,key});
  assert.deepEqual(normalizeSifConfig(SIF_ENDPOINT+"?secret-key="+key,""),{address:SIF_ENDPOINT,key});
  for(const address of ["http://mcp.sif.com/mcp","https://mcp.sif.com.evil.test/mcp","https://mcp.sif.com/other","https://mcp.sif.com/mcp?secret-key="+key+"&secret-key="+key,"https://mcp.sif.com/mcp?unexpected=abc"]) assert.throws(()=>normalizeSifConfig(address,key));
  assert.throws(()=>normalizeSifConfig(SIF_ENDPOINT+"?secret-key="+key,key2));
  assert.throws(()=>normalizeSifConfig(SIF_ENDPOINT,"bad"));
});
test("MCP handshake negotiates 2025-06-18, sends Bearer only and follows pagination",async t=>{
  const requests=fakeFetch(t);
  const r=await openSifCatalog({address:SIF_ENDPOINT,key});
  assert.equal(r.defs.length,3);
  assert.deepEqual(requests.map(r=>r.method),["initialize","notifications/initialized","tools/list","tools/list"]);
  assert.ok(requests.every(r=>r.auth==="Bearer "+key));
  assert.equal(requests[0].params.protocolVersion,"2025-06-18");
  assert.equal(requests[1].session,"fixture-session");
});
test("P12 SIF creation, isolated tools, encrypted credential, rotation failure and successful rotation",async t=>{
  const db=makeDb();
  t.after(()=>db.sqlite.close());
  assert.equal(read(db,"SELECT source_type FROM ic_connections WHERE id='conn_old'").source_type,"lingxing_mcp");
  assert.equal(db.sqlite.prepare("PRAGMA foreign_key_check").all().length,0);
  const req=fakeFetch(t,{rejectKey:key2});
  const result=await handleP12Action(db,1,form("connection_create",{source_type:"sif_mcp",remark_name:"SIF test",address:SIF_ENDPOINT+"?secret-key="+key}),{master});
  assert.equal(result.ok,true,result.error);
  assert.match(decodeURIComponent(result.redirect),/发现.3.个工具/);
  const c=read(db,"SELECT * FROM ic_connections WHERE source_type='sif_mcp'");
  assert.equal(c.address,SIF_ENDPOINT);assert.equal(c.tool_count,3);assert.equal(c.auth_status,"valid");assert.equal(c.capability_status,"pending");
  const cred=read(db,"SELECT * FROM ic_credential_versions WHERE connection_id=?",c.id);
  assert.ok(!cred.encrypted_config.includes(key));assert.ok(!cred.masked_hint.includes(key));
  assert.deepEqual(await decryptConfig(master,[1,c.id],cred.encrypted_config),{address:SIF_ENDPOINT,key});
  assert.equal(read(db,"SELECT count(*) AS n FROM mcp_connections").n,0);
  assert.equal(read(db,"SELECT count(*) AS n FROM ic_stores").n,0);
  assert.equal(read(db,"SELECT count(*) AS n FROM ic_capabilities WHERE connection_id=?",c.id).n,0);
  assert.equal(read(db,"SELECT tool_type FROM ic_interface_tools WHERE tool_id='unknown_tool'").tool_type,"unknown");
  assert.equal(read(db,"SELECT tool_type FROM ic_interface_tools WHERE tool_id='write_tool'").tool_type,"write");
  const failed=await handleP12Action(db,1,form("credential_replace",{connection_id:c.id,address:SIF_ENDPOINT,key:key2}),{master});
  assert.equal(failed.ok,false);assert.ok(!failed.error.includes(key2));
  assert.equal(read(db,"SELECT version FROM ic_credential_versions WHERE connection_id=? AND status='active'",c.id).version,1);
  const replaced=await handleP12Action(db,1,form("credential_replace",{connection_id:c.id,address:SIF_ENDPOINT,key:"sifmcp_test_only_new"}),{master});
  assert.equal(replaced.ok,true,replaced.error);
  assert.equal(read(db,"SELECT COUNT(*) AS n FROM ic_credential_versions WHERE connection_id=? AND status='active'",c.id).n,1);
  assert.equal(read(db,"SELECT version FROM ic_credential_versions WHERE connection_id=? AND status='active'",c.id).version,2);
  const page=await renderIntegrationPage({url:new URL("https://example.test/integrations/connections?p12_panel=connection_edit&conn_id="+c.id),db,owner:1,master,modelRows:[]});
  assert.match(page.sections,/SIF MCP 接入/);
  assert.match(page.sections,/name="source_type" value="sif_mcp"/);
  assert.match(page.overlays,/新 SIF 密钥/);
  assert.ok(!(page.sections+page.overlays).includes(key));
  assert.ok(!(page.sections+page.overlays).includes("sifmcp_test_only_new"));
  const paused=await handleP12Action(db,1,form("connection_set_status",{connection_id:c.id,status:"paused"}),{master});
  assert.equal(paused.ok,true);
  const before=req.length;
  const blocked=await handleP12Action(db,1,form("tools_refresh",{connection_id:c.id}),{master});
  assert.equal(blocked.ok,false);
  assert.equal(req.length,before);
  const restored=await handleP12Action(db,1,form("connection_set_status",{connection_id:c.id,status:"enabled"}),{master});
  assert.equal(restored.ok,true,restored.error);
  assert.ok(req.length>before);
  assert.ok(req.every(r=>r.method!=="tools/call"));
  assert.ok(!JSON.stringify(db.sqlite.prepare("SELECT * FROM ic_runs").all()).includes(key));
});
