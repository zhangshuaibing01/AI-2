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
import {readVersions} from '../src/listing_store.mjs'
import {desk} from '../src/workbench.mjs'
import {diagnosisTitles,expectedMonths,diagnosisQuality} from '../src/diagnosis_contract.mjs'
const fixtureReport=(end,base)=>({...base,gaps:'费用和市场证据待补齐',sections:diagnosisTitles.map(title=>({title,body:'状态：部分\n业务问题：测试\n数据与对照：证据不足\n判断与反证：还需核实\n经营影响：暂不扩大\n动作与复核：继续核验\n来源与缺口：测试证据'})).concat({title:'附表·阶段运营目标',body:'测试目标｜样本少｜确认口径｜2027-01-02｜范围不符则停止｜1'}),monthly:expectedMonths(end).map(month=>({month,sales:null})),tasks:[{title:'验证数据',priority:'P0',due:end,reason:'需要数据',criteria:'核对原始证据'}]})
test('ChatGPT saves a scoped report, verifies its receipt and opens the matching P04 SKU',async()=>{
 const d=new DatabaseSync(':memory:')
 const schema=readFileSync('schema.sql','utf8')
 d.exec(schema.match(/CREATE TABLE chatgpt_mcp_audit[^;]+;/)[0])
 d.exec(schema.match(/CREATE TABLE ops_journal[^;]+;/)[0])
 d.exec(schema.match(/CREATE TABLE chatgpt_analysis_reports[^;]+;/)[0]+schema.match(/CREATE TABLE mcp_permanent_history[^;]+;/)[0])
 d.exec("CREATE TABLE ic_product_admissions(id,owner_id,generation,external_accessible,identity_verified,ops_enabled);INSERT INTO ic_product_admissions VALUES('a',1,2,1,1,1)")
 d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'lingxing','daily_sales','key',1,?,'{}')").run(row({admission_id:'a',generation:2,sku:'sku'}).scope_json)
 const db={prepare(sql){return {bind(...args){return {first:()=>d.prepare(sql).get(...args),run:()=>({meta:d.prepare(sql).run(...args)}),all:()=>({results:sql.includes('json_group_array(DISTINCT k.sku)')?[{...a,skus:'["sku"]'}]:sql.startsWith('SELECT DISTINCT a.id')?[{...a,sku:'sku'}]:d.prepare(sql).all(...args)})}}}}}
 const secret=crypto.randomUUID(),payload={request_id:'fixture_readback',admission_id:'a',sku:'sku'}
 const env={MCP_GATEWAY_SECRET:secret,AI2:{fetch:req=>handleChatgptBridge(req,{DB:db,MCP_GATEWAY_SECRET:secret},{},{selectedAdmission:async()=>a})}}
 const call=async(action,extra)=>(await dispatchTool('ai2_'+action,{...payload,...extra},env)).structuredContent
 const report=fixtureReport('2026-01-07',{stage:'fixture stage',state:'fixture conclusion',next:'fixture plan'})
 const bad=await call('save_analysis',{start:'2026-01-01',end:'2026-01-07',evidence_ids:[1],report:{stage:'fixture stage',state:'fixture conclusion',next:'fixture plan'}})
 assert.equal(bad.ok,false);assert.match(bad.error,/V1.0/);assert.equal(d.prepare('SELECT count(*) n FROM chatgpt_analysis_reports').get().n,0)
 const saved=await call('save_analysis',{start:'2026-01-01',end:'2026-01-07',evidence_ids:[1],report})
 assert.equal(saved.ok,true);assert.equal(saved.quality.state,'partial');assert.equal(saved.quality.counts.partial,15)
 const history=await call('analysis_history')
 assert.equal(history.reports[0].id,saved.id);assert.equal(saved.goals_url,history.reports[0].goals_url);assert.match(saved.goals_url,/tab=10/)
 const url=new URL(saved.url)
 assert.equal(url.searchParams.get('tab'),'9')
 assert.equal(url.searchParams.get('version'),saved.id)
 assert.equal(history.url,saved.url)
 const newer=await call('save_analysis',{request_id:'fixture_new_report',start:'2026-02-01',end:'2026-02-07',evidence_ids:[1],report:fixtureReport('2026-02-07',{stage:'newer',state:'later conclusion',next:'later plan'})})
 assert.notEqual(newer.id,saved.id)
 d.prepare('UPDATE chatgpt_analysis_reports SET created_at=created_at+1 WHERE id=?').run(newer.id)
 const body=await desk({request:new Request(url),url,db,owner:1,scopeSql:'',reply:s=>s})
 assert.match(body,/当前阶段运营目标/);assert.match(body,/fixture conclusion/);assert.match(body,/部分分析 · 待补齐/);assert.equal(history.reports[0].report.sections.length,16)
 assert.match(body,/data-page="P04"/)
 d.close()
})

test('V1.0 validates fixed titles, actual calendar months, six fields and quality gaps',()=>{
 const end='2026-12-19',r=fixtureReport(end,{stage:'fixture',state:'fixture',next:'fixture'});
 assert.deepEqual(expectedMonths(end),['2025-12',...Array.from({length:11},(_,i)=>'2026-'+String(i+1).padStart(2,'0'))]);
 const q=diagnosisQuality(r,end,[{source:'lingxing',dataset:'daily_sales'}]);assert.deepEqual(q.errors,[]);assert.equal(q.quality.state,'partial');
 r.sections[12].title='广告分析';assert.ok(diagnosisQuality(r,end,[]).errors.length);
 r.sections[12].title=diagnosisTitles[12];r.sections[1].body='状态：完整';assert.ok(diagnosisQuality(r,end,[]).errors.length);
 r.monthly[0].month='2026-12';assert.ok(diagnosisQuality(r,end,[]).errors.some(e=>e.includes('monthly')));
 assert.equal(expectedMonths('2026-12-31').at(-1),'2026-12');
});

test('same verified parent sibling sales may be linked only in report saving',async()=>{
 const d=new DatabaseSync(':memory:'),schema=readFileSync('schema.sql','utf8');
 d.exec(schema.match(/CREATE TABLE ops_journal[^;]+;/)[0])
 d.exec(schema.match(/CREATE TABLE chatgpt_analysis_reports[^;]+;/)[0]+schema.match(/CREATE TABLE mcp_permanent_history[^;]+;/)[0]);
 d.exec("CREATE TABLE ic_product_admissions(id,owner_id,generation,external_accessible,identity_verified,ops_enabled,asin,customer_id,store_id,connection_id,connection_name,parent_asin)");
 const sibling={...a,id:'b',asin:'B012345680'},other={...a,id:'c2',asin:'B012345681',parent_asin:'B012345682'};
 for(const x of [a,sibling,other])d.prepare("INSERT INTO ic_product_admissions VALUES(?,1,2,1,1,1,?,?,?,?,?,?)").run(x.id,x.asin,x.customer_id,x.store_id,x.connection_id,x.connection_name,x.parent_asin);
 const add=(x,sku)=>d.prepare("INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,scope_json,payload_json) VALUES(1,'mixed','amazon_order_metrics',?,1,?,'{}')").run(x.id,JSON.stringify({customer_id:x.customer_id,store_id:x.store_id,connection_id:x.connection_id,marketplace_id:'ATVPDKIKX0DER',admission_id:x.id,generation:2,asin:x.asin,sku})).lastInsertRowid;
 const own=add(a,'sku'),sameFamily=add(sibling,'sku-b'),bad=add(other,'sku-c');
 const db={prepare(sql){return {bind(...args){return {first:()=>d.prepare(sql).get(...args),run:()=>({meta:d.prepare(sql).run(...args)}),all:()=>({results:d.prepare(sql).all(...args)})}}}}}
 const secret=crypto.randomUUID(),env={DB:db,MCP_GATEWAY_SECRET:secret},deps={selectedAdmission:async(db,owner,s)=>[a,sibling,other].find(x=>x.asin===s.asin)};
 const send=async(body)=>await handleChatgptBridge(new Request(endpoint,{method:'POST',headers:{"X-AI2-Gateway-Secret":secret},body:JSON.stringify({admission_id:a.id,sku:'sku',...body})}),env,null,deps);
 const report=fixtureReport('2026-12-19',{stage:'fixture',state:'fixture',next:'fixture'});
 const saved=await send({action:'save_analysis',request_id:'family_test_01',start:'2026-11-20',end:'2026-12-19',report,evidence_ids:[own,sameFamily]});
 assert.equal(saved.status,200);
 const failed=await send({action:'save_analysis',request_id:'family_test_02',start:'2026-11-20',end:'2026-12-19',report,evidence_ids:[own,bad]});assert.equal(failed.status,403);
 assert.equal((await send({action:'evidence_detail',id:sameFamily})).status,403);
 const append=evidence_id=>({title:'附表·Listing维护',body:JSON.stringify({items:[{rule:'M01-02',priority:'P1',where:'标题',issue:'测试原文',why:'测试原因',how:'测试改法',check:'核对',evidence:'测试依据',evidence_id}]})})
 const submit=(row,key)=>send({action:'save_analysis',request_id:'listing_test_'+key,start:'2026-11-20',end:'2026-12-19',report:{...report,sections:[...report.sections,row]},evidence_ids:[own,sameFamily]})
 assert.equal((await submit(append(sameFamily),'01')).status,422)
 assert.equal((await submit(append(own),'02')).status,200)
 const savedListing=await readVersions(db,1,{...a,sku:'sku'})
 assert.equal(savedListing.versions.length,1)
 assert.equal(savedListing.data.items[0].evidence_id,own)
 assert.equal(savedListing.data.items[0].how,'测试改法')
 d.close();
});
