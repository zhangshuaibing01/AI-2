import test from "node:test";
import assert from "node:assert/strict";
import {handleChatgptBridge,historyMatches} from "../src/chatgpt_bridge.mjs";
const endpoint="https://ai2.internal/api/internal/chatgpt-mcp";
const a={id:"a",generation:2,customer_id:"u",store_id:"s",asin:"B012345678",parent_asin:"B012345679",connection_id:"c",connection_name:"C"};
const scope={sku:"sku",marketplaceId:"ATVPDKIKX0DER"};
const row=(s,dataset="daily_sales")=>({dataset,scope_json:JSON.stringify({customer_id:"u",store_id:"s",...s})});
test("scope denies revoked generation, different SKU and unrelated parent data",()=>{assert.equal(historyMatches(row({admission_id:"a",generation:2}),a,scope),true);assert.equal(historyMatches(row({admission_id:"a",generation:1}),a,scope),false);assert.equal(historyMatches(row({admission_id:"a",generation:2,sku:"other"}),a,scope),false);assert.equal(historyMatches(row({self_asin:a.parent_asin},"competitor_profile"),a,scope),true);assert.equal(historyMatches(row({asin:a.parent_asin}),a,scope),false);});
test("internal endpoint rejects unauthenticated access before DB",async()=>{const r=await handleChatgptBridge(new Request(endpoint,{method:"POST",body:"{}"}),{},null,{});assert.equal(r.status,401)});
test("internal endpoint rejects invalid secret before DB",async()=>{const r=await handleChatgptBridge(new Request(endpoint,{method:"POST",headers:{"X-AI2-Gateway-Secret":"wrong"},body:"{}"}),{MCP_GATEWAY_SECRET:"a".repeat(64)},null,{});assert.equal(r.status,401)});

import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {dispatchTool} from '../gateway/worker.mjs'
import {desk} from '../src/workbench.mjs'
test('ChatGPT saves a scoped report, verifies its receipt and opens the matching P04 SKU',async()=>{
 const d=new DatabaseSync(':memory:')
 const schema=readFileSync('schema.sql','utf8')
 d.exec(schema.match(/CREATE TABLE chatgpt_mcp_audit[^;]+;/)[0])
 d.exec(schema.match(/CREATE TABLE chatgpt_analysis_reports[^;]+;/)[0]+schema.match(/CREATE TABLE mcp_permanent_history[^;]+;/)[0])
 d.exec("CREATE TABLE ic_product_admissions(id,owner_id,generation,external_accessible,identity_verified,ops_enabled);INSERT INTO ic_product_admissions VALUES('a',1,2,1,1,1)")
 d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'lingxing','daily_sales','key',1,?,'{}')").run(row({admission_id:'a',generation:2,sku:'sku'}).scope_json)
 const db={prepare(sql){return {bind(...args){return {first:()=>d.prepare(sql).get(...args),run:()=>({meta:d.prepare(sql).run(...args)}),all:()=>({results:sql.startsWith('SELECT DISTINCT a.id')?[{...a,sku:'sku'}]:d.prepare(sql).all(...args)})}}}}}
 const secret=crypto.randomUUID(),payload={request_id:'fixture_readback',admission_id:'a',sku:'sku'}
 const env={MCP_GATEWAY_SECRET:secret,AI2:{fetch:req=>handleChatgptBridge(req,{DB:db,MCP_GATEWAY_SECRET:secret},{},{selectedAdmission:async()=>a})}}
 const call=async(action,extra)=>(await dispatchTool('ai2_'+action,{...payload,...extra},env)).structuredContent
 const saved=await call('save_analysis',{start:'2026-01-01',end:'2026-01-07',evidence_ids:[1],report:{stage:'fixture stage',state:'fixture conclusion',next:'fixture plan'}})
 assert.equal(saved.ok,true)
 const history=await call('analysis_history')
 assert.equal(history.reports[0].id,saved.id)
 const url=new URL(saved.url)
 assert.equal(url.searchParams.get('tab'),'9')
 assert.equal(url.searchParams.get('version'),saved.id)
 assert.equal(history.url,saved.url)
 const newer=await call('save_analysis',{request_id:'fixture_new_report',start:'2026-02-01',end:'2026-02-07',evidence_ids:[1],report:{stage:'newer',state:'later conclusion',next:'later plan'}})
 assert.notEqual(newer.id,saved.id)
 d.prepare('UPDATE chatgpt_analysis_reports SET created_at=created_at+1 WHERE id=?').run(newer.id)
 const body=await desk({request:new Request(url),url,db,owner:1,scopeSql:'',reply:s=>s})
 assert.match(body,/fixture conclusion/)
 assert.match(body,/data-page="P04"/)
 d.close()
})
