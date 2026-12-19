import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readdirSync,readFileSync} from "node:fs";
import {queueP02Analysis,renderP02Documents,buildScopedParams,extractPerformance,perfWindows,runP02DiagnosisTick,readP02DataRefreshStatus,renderP02Diagnosis} from "../src/p02_diagnosis.mjs";
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const file of readdirSync(new URL("../migrations/",import.meta.url)).filter(f=>f.endsWith(".sql")).sort()){
  sql.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
  if(file.startsWith("0001"))sql.exec("INSERT INTO admin(id) VALUES(1)");
 }
 const db={prepare(q){return{bind(...a){const s=sql.prepare(q);return{all(){return{results:s.all(...a)}},first(){return s.get(...a)},run(){return{meta:s.run(...a)}}}}}},batch(stmts){sql.exec("BEGIN");try{const r=stmts.map(x=>x.run());sql.exec("COMMIT");return r}catch(e){sql.exec("ROLLBACK");throw e}}};
 sql.exec("INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('c',1,'lingxing_mcp','MCP','enabled','connected','valid')");
 sql.exec("INSERT INTO ic_stores(id,owner_id,customer_id,connection_id,store_key,name,auth_status,mapping_status) VALUES('store',1,'customer','c','7','US','valid','verified')");
 for(const [i,on] of [[1,1],[2,1],[3,0]]){
  const asin="B00000000"+i;
  sql.prepare("INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_key,marketplace_id,asin,parent_asin,identity_type,identity_verified) VALUES(?,1,'c',?,'customer','7','ATVPDKIKX0DER',?,'PARENT','child',1)").run("d"+i,"i"+i,asin);
  sql.prepare("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,connection_name,customer_id,store_id,asin,status,ops_enabled,identity_verified,diagnosis_status,diagnosis_task_id,profile_key,updated_at) VALUES(?,1,?,?,'c','MCP','customer','7',?,'initializing',?,1,?,?,?,unixepoch()-30)").run("a"+i,"i"+i,"d"+i,asin,on,on?"queued":"not_started","t"+i,"7|"+asin+"|sku"+i);
  sql.prepare("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku,status_text) VALUES(?,1,?,?,?,'在售')").run("sku"+i,"d"+i,asin,"sku"+i);
  sql.prepare("INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,executor) VALUES(?,1,'diagnosis','read only',2,'2026-12-18','pending','ai')").run("t"+i);
 }
 return {sql,db};
}
const evidence=async(_db,a)=>{
 const perfs=perfWindows(new Date("2026-12-18T12:00:00Z")).map((w,i)=>({id:a.asin+":PERF"+(i+1),window:w,values:{units:{value:12+i,verified:false},profit:{value:4,verified:false}}}));
 return {asin:a.asin,perfs,evidence:perfs,gaps:["未验证口径"]};
};
test("P02 scoped tool metadata and response must explicitly identify requested ASIN and store",()=>{
 const w={start:"2026-11-01",end:"2026-11-30"};
 const schema={properties:{sids:{type:"array",items:{type:"integer"}},asin:{type:"string"},start_date:{type:"string"},end_date:{type:"string"},offset:{type:"integer"}},required:["sids","asin","start_date","end_date"]};
 assert.deepEqual(buildScopedParams(schema,"7","A",w),{sids:[7],asin:"A",start_date:w.start,end_date:w.end,offset:0});
 const actual={properties:{sids:{type:"string"},search_field:{type:"string",enum:["asin","msku"]},search_value:{type:"array"},start_date:{type:"string"},end_date:{type:"string"},offset:{type:"integer"},length:{type:"integer"},summary_field:{type:"string",enum:["asin","sku"]},currency_code:{type:"string"},date_type:{type:"string",enum:["purchase","settlement"]},query_order_profit:{type:"boolean"}},required:["offset","length"]};
 const bound=buildScopedParams(actual,"7","A",w);
 assert.deepEqual(bound.search_value,["A"]);assert.equal(bound.search_field,"asin");assert.equal(bound.sids,"7");assert.equal(bound.currency_code,"USD");assert.equal(bound.summary_field,"asin");assert.equal(bound.query_order_profit,true);

 assert.equal(buildScopedParams({...schema,required:[...schema.required,"unknown"]},"7","A",w),null);
 assert.equal(extractPerformance({data:{list:[{asin:"A",sid:8,units:0}]}},7,"A",w),null);
 assert.equal(extractPerformance({data:{list:[{asin:"A",units:0}]}},7,"A",w),null);
 assert.equal(extractPerformance({data:{list:[{asin:"A",sid:7,units:1},{asin:"A",sid:7,units:2}]}},7,"A",w),null);
 const got=extractPerformance({data:{list:[{asin:"A",sid:7,units:0,amount:null}]}},7,"A",w);
 assert.equal(got.values.units.value,0);assert.equal(got.values.revenue,undefined);
});
test("P02 manual: no admission auto-run, separate parent and one child, archived documents",async()=>{
 const {sql,db}=fixture(),reads=[],calls=[];
 const call=async(_owner,args)=>{
  if(args.prompt.includes("先分析本次已准入")){calls.push("parent");return {ok:true,data:{structure:"独立父体结构",roles:[],evidence_ids:["B000000001:PERF1"]}}}
  calls.push("child");return {ok:true,data:{stage:"成熟期",state:"稳定",direction:"扩大投入",role:"主推款",reason:"子体候选",evidence_ids:["B000000001:PERF1","B000000001:PERF2"],knowledge_refs:[]}};
 };
 const tick=()=>runP02DiagnosisTick(db,call,null,{preflightIdle:false,collect:async(d,a)=>{reads.push(a.asin);return evidence(d,a)}});
 await tick();assert.equal(reads.length,0);
 assert.equal((await queueP02Analysis(db,2,"a1","parent")).ok,false);
 assert.equal((await queueP02Analysis(db,1,"a3","product")).ok,false);
 assert.equal((await queueP02Analysis(db,1,"a1","parent")).ok,true);
 assert.equal((await queueP02Analysis(db,1,"a2","parent")).already,true);
 for(let i=0;i<5;i++)await tick();
 assert.deepEqual(reads,["B000000001","B000000002"]);assert.deepEqual(calls,["parent"]);
 assert.equal(sql.prepare("SELECT count(*) n FROM p02_analysis_documents WHERE kind='parent'").get().n,1);
 assert.equal((await queueP02Analysis(db,1,"a1","product")).ok,true);
 for(let i=0;i<5;i++)await tick();
 assert.deepEqual(reads,["B000000001","B000000002","B000000001"]);assert.deepEqual(calls,["parent","child"]);
 const docs=sql.prepare("SELECT * FROM p02_analysis_documents WHERE kind='child'").all();
 assert.equal(docs.length,1);assert.equal(docs[0].asin,"B000000001");assert.equal(JSON.parse(docs[0].report_json).stage,"待判定");
 assert.equal(sql.prepare("SELECT count(*) n FROM plan_drafts").get().n,0);
 const q={customerId:"customer",storeId:"7",asin:"B000000001",connectionName:"MCP"};
 const page=await renderP02Diagnosis(db,1,q);assert.match(page,/AI 分析开关/);assert.match(page,/部分完成/);assert.match(page,/未开启/);assert.doesNotMatch(page,/B000000003/);
 assert.match(await renderP02Documents(db,1,q),/子体候选/);
 assert.match(await renderP02Documents(db,1,{...q,docScope:"parent"}),/独立父体结构/);
 sql.close();
});
test("P02 disabling an admitted child invalidates the in-flight group even during a fetch",async()=>{
 const {sql,db}=fixture();
 const tick=()=>runP02DiagnosisTick(db,()=>{throw Error("should not call AI")},null,{preflightIdle:false,collect:async(d,a)=>{sql.prepare("UPDATE ic_product_admissions SET ops_enabled=0,status='disabled',diagnosis_status='disabled' WHERE id='a2'").run();return evidence(d,a)}});
 await queueP02Analysis(db,1,"a1","parent");await tick();
 assert.equal(sql.prepare("SELECT state FROM p02_diagnosis_runs").get().state,"superseded");
 assert.equal(sql.prepare("SELECT diagnosis_status FROM ic_product_admissions WHERE id='a2'").get().diagnosis_status,"disabled");
 assert.equal(sql.prepare("SELECT diagnosis_status FROM ic_product_admissions WHERE id='a1'").get().diagnosis_status,"queued");
 assert.equal(sql.prepare("SELECT count(*) n FROM p02_diagnosis_members WHERE state='read'").get().n,0);
 sql.close();
});

import {diagnosisWindows,sourceChoice,sifSummary} from "../src/p02_diagnosis.mjs";
import {encryptConfig} from "../src/integration_core.mjs";
test("P02 multiwindow: continuous periods across DST, isolated primary, no invented SIF",()=>{
 const w=diagnosisWindows(new Date("2026-03-10T02:00:00Z"));
 assert.equal(w.length,12);assert.equal(w[0].end,"2026-03-08");
 for(const [i,n] of [30,7,14,90,180].entries()){
  const a=w[i*2],b=w[i*2+1];
  assert.equal(Date.parse(a.start)-Date.parse(b.end),86400000);
  assert.equal(Date.parse(a.end)-Date.parse(b.start),(2*n-1)*86400000);
 }
 assert.equal(Date.parse(w[1].start)-Date.parse(w[10].end),86400000);
 const a={connection_id:"c",owner_id:1,asin:"A",store_id:"7"},c={id:"c",owner_id:1,source_type:"amazon_api"};
 assert.equal(sourceChoice(c,[],a),"amazon_api");
 assert.equal(sourceChoice(c,[{connection_id:"wrong"}],a),"conflict");
 const d={asin:"A",dates:[w[6].end],naturalScore:[0]};
 assert.equal(sifSummary(d,"A",w[6]).values.naturalScore["近7天"].mean,0);
 assert.equal(sifSummary(d,"B",w[6]),null);
 assert.equal(sifSummary({...d,dates:["2000-01-01"]},"A",w[6]),null);
});
test("P02 actual tick collects every window without replacing failed periods by zero",async()=>{
 const {db,sql}=fixture(),key=btoa("x".repeat(32)),seen=[];
 const enc=await encryptConfig(key,[1,"c"],{address:"https://example.invalid",key:"test"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,status) VALUES('v',1,'c',1,?,'active')").run(enc);
 sql.exec("INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('s',1,'sif_mcp','SIF','enabled','connected','valid')");
 sql.exec("INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id) VALUES('st',1,'s','ops_get_asin_traffic_trend')");
 const sif=await encryptConfig(key,[1,"s"],{address:"https://mcp.sif.com/mcp",key:"sifmcp-test-only"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,status) VALUES('sv',1,'s',1,?,'active')").run(sif);
 const open=async()=>({call:async(name,args)=>{
  if(name==="ops_get_asin_traffic_trend"&&args.listingSearch===false&&args.country==="US")return {data:{asin:args.asin,dates:[args.endDate],naturalScore:[2]}};
  if(name==="search")return {data:{toolType:"read",inputSchema:{properties:{sid:{type:"string"},asin:{type:"string"},start_date:{type:"string"},end_date:{type:"string"}}}}};
  const p=args.params;seen.push(p);
  return {...p,sid:seen.length===4?"other":p.sid,volume:21,amount:35,currency:"USD"};
 }});
 await queueP02Analysis(db,1,"a1","product");
 await runP02DiagnosisTick(db,null,key,{open,preflightIdle:false});
 assert.equal(seen.length,12,sql.prepare("SELECT note FROM p02_diagnosis_runs").get().note);
 assert.ok(seen.every(p=>p.sid==="7"&&p.asin==="B000000001"));
 const data=JSON.parse(sql.prepare("SELECT evidence_json FROM p02_diagnosis_members WHERE admission_id='a1'").get().evidence_json);
 assert.equal(data.perfs.length,11);
 assert.equal(data.evidence.find(e=>e.id.endsWith(":SIF")).days,1);
 assert.equal(data.evidence.find(e=>e.id.endsWith(":AVG7")).safetyUnits,30);
 assert.ok(data.gaps.some(g=>g.includes("前7天")));
});

test("SIF actual daily objects: preserve score zero, exclude nulls, calculate BSR median",()=>{
 const dates=["2026-12-14","2026-12-15","2026-12-16"];
 const r=sifSummary({asin:"A",dates,nfScore:[{score:0},null,{score:6}],adScore:[{score:2},{score:null},null],totalScore:[{score:2},null,{score:7}],bsr:[21,10,11],star:[4,4,4],dealPrice:[9,null,11]},"A",{start:dates[0],end:dates[2]});
 assert.deepEqual(r.values.nfScore["近7天"],{days:2,mean:3});
 assert.equal(r.values.adScore["近30天"].days,1);
 assert.equal(r.values.bsr["近30天"].median,11);
 assert.equal(r.values.dealPrice["近30天"].mean,10);
});

test("P02 completes the analysis with confirmed sales comparisons while retaining uncertain conclusions",async()=>{
 const {sql,db}=fixture();
 const windows=diagnosisWindows(new Date("2026-12-18T12:00:00Z"));
 const collect=async(_db,a)=>{
  const perfs=windows.map((window,i)=>({id:a.asin+":PERF"+(i+1),window,values:{units:{field:"volume",value:i===0?598:i===1?121:100,verified:true,unit:"件",currency:"USD"},revenue:{field:"amount",value:2000,verified:true,currency:"USD"}}}));
  return {asin:a.asin,requested:12,perfs,evidence:perfs,gaps:["净利润尚未核验"]};
 };
 const call=async(_owner,args)=>({ok:true,data:{stage:"待判定",state:"近期销量增长",direction:"优化后投入",reason:"真实等长区间对比",evidence_ids:["B000000001:PERF1","B000000001:PERF2"],knowledge_refs:[],next:["核对净利润"]}});
 await queueP02Analysis(db,1,"a1","product");
 for(let i=0;i<3;i++)await runP02DiagnosisTick(db,call,null,{collect,preflightIdle:false});
 const run=sql.prepare("SELECT state,note FROM p02_diagnosis_runs").get();
 assert.equal(run.state,"complete");assert.match(run.note,/候选结论待补证/);
 const rep=JSON.parse(sql.prepare("SELECT report_json FROM p02_analysis_documents").get().report_json);
 assert.equal(rep.assessmentStatus,"provisional");assert.equal(rep.dataCoverage.received,12);assert.equal(rep.trend30.twoComparisons,2);assert.deepEqual(rep.trend30.units,[100,121,598]);assert.equal(rep.trend30.unitsBothUp15,true);assert.equal(rep.stage,"待判定");
 assert.match(rep.stageCandidate,/历史已售/);assert.equal(rep.stateCandidate,"近期销量增长");
 assert.equal(rep.direction,"暂不判定");assert.equal(rep.directionCandidate,"优化后投入");assert.deepEqual(rep.nextCandidate,["核对净利润"]);assert.deepEqual(rep.next,[]);
 const q={customerId:"customer",storeId:"7",asin:"B000000001",connectionName:"MCP"};
 assert.match(await renderP02Diagnosis(db,1,q),/候选 · 优化后投入/);
 assert.match(await renderP02Documents(db,1,q),/候选建议/);
 assert.equal(sql.prepare("SELECT count(*) n FROM plan_drafts").get().n,0);
 sql.close();
});

test("P02 verifies only documented Lingxing purchase sales mappings and keeps profit pending",async()=>{
 const {db,sql}=fixture(),key=btoa("x".repeat(32));
 const enc=await encryptConfig(key,[1,"c"],{address:"https://example.invalid",key:"test"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,status) VALUES('v',1,'c',1,?,'active')").run(enc);
 sql.exec("INSERT INTO k00_sources(id,owner_id,title,url,marketplace,kind) VALUES('map-src',1,'map','https://example.invalid/map','US','internal')");
 sql.exec("INSERT INTO k00_checks(id,owner_id,source_id,source_revision,source_url,state,note) VALUES('map-check',1,'map-src',1,'https://example.invalid/map','completed','test')");
 sql.exec("INSERT INTO k00_rule_candidates(id,owner_id,source_id,check_id,source_url,marketplace,kind,rule_key,content_hash,title,evidence,state,version) VALUES('map',1,'map-src','map-check','https://example.invalid/map','US','数据来源对照表','lifecycle:map','test-hash','map','query_product_performance_asin_lists；L表purchase→volume、amount','approved',1)");
 sql.exec("INSERT INTO k00_knowledge_catalog(number,owner_id,rule_key) VALUES(36,1,'lifecycle:map')");
 for(const [metric,field,unit] of [["sales.units","volume","件"],["sales.revenue","amount","币种"],["profit.gross_profit","gross_profit","币种"]]){
  sql.prepare("INSERT OR IGNORE INTO ic_metrics(id,owner_id,name,unit) VALUES(?,1,?,?)").run(metric,metric,unit);
  sql.prepare("INSERT INTO ic_capabilities(id,owner_id,connection_id,tool_id,metric_id,field_path,grain,unit,currency) VALUES(?,1,'c','query_product_performance_asin_lists',?,?,'store/asin/period',?,'USD')").run(metric,metric,field,unit);
 }
 const schema={properties:{sids:{type:"string"},search_field:{type:"string",enum:["asin"]},search_value:{type:"array"},start_date:{type:"string"},end_date:{type:"string"},offset:{type:"integer"},length:{type:"integer"},summary_field:{type:"string",enum:["asin"]},turn_on_summary:{type:"integer"},date_range_type:{type:"integer"},currency_code:{type:"string"},date_type:{type:"string",enum:["purchase","settlement"]}},required:["offset","length"]};
 const open=async()=>({call:async(name,args)=>name==="search"?{data:{toolType:"read",inputSchema:schema}}:{asin:args.params.search_value[0],sid:args.params.sids,volume:21,amount:35,gross_profit:3,currency:"USD"}});
 await queueP02Analysis(db,1,"a1","product");
 await runP02DiagnosisTick(db,null,key,{open,preflightIdle:false});
 const d=JSON.parse(sql.prepare("SELECT evidence_json FROM p02_diagnosis_members").get().evidence_json);
 assert.equal(d.perfs.length,12);assert.ok(d.perfs.every(p=>p.values.units.verified&&p.values.revenue.verified&&!p.values.profit.verified));
 assert.equal(sql.prepare("SELECT count(*) n FROM ic_capabilities WHERE status='verified' AND version=2").get().n,2);
 assert.equal(sql.prepare("SELECT count(*) n FROM ic_capability_versions").get().n,2);
 assert.equal(sql.prepare("SELECT status FROM ic_capabilities WHERE metric_id='profit.gross_profit'").get().status,"pending");
 sql.close();
});

import {renderP02Summary} from "../src/p02_diagnosis.mjs";
test("P02 dedicated diagnosis presents exactly three questions with separately scoped parent and child reports",async()=>{
 const {sql,db}=fixture();
 const q={customerId:"customer",storeId:"7",asin:"B000000001",sku:"sku1",connectionName:"MCP"};
 const blank=await renderP02Summary(db,1,q);
 assert.match(blank,/产品综合诊断/);
 assert.equal((blank.match(/class="pd-answer"/g)||[]).length,3);
 assert.match(blank,/产品处于什么生命周期阶段？/);
 assert.match(blank,/产品目前处于什么经营状态，为什么形成这种状态？/);
 assert.match(blank,/产品是否值得继续投入，下一阶段应该如何运营？/);
 assert.match(blank,/开始分析/);
 assert.doesNotMatch(await renderP02Summary(db,2,q),/class="pd-answer"/);
 const save=async(mode,report)=>{
  const r=await queueP02Analysis(db,1,"a1",mode);
  assert.ok(r.id);
  sql.prepare("INSERT INTO p02_analysis_documents(run_id,owner_id,connection_id,customer_id,store_id,asin,kind,report_json,scope_signature) SELECT id,owner_id,connection_id,customer_id,store_id,group_asin,group_type,?,signature FROM p02_diagnosis_runs WHERE id=?").run(JSON.stringify(report),r.id);
  sql.prepare("UPDATE p02_diagnosis_runs SET state='complete' WHERE id=?").run(r.id);
 };
 await save("parent",{diagnosis:{stage:"成长期",state:"健康",direction:"维持投入",stageReason:"父体阶段依据"},structure:"父体专属结构",roles:[{asin:"B000000002",role:"利润款"}],coverage:"2/3"});
 await save("product",{stage:"待判定",stageCandidate:"成熟期",state:"待判定",stateCandidate:"近期销量增长",direction:"暂不判定",directionCandidate:"优化后投入",nextCandidate:["先核实利润"],issues:["<script>unsafe</script>"],gaps:["缺少利润数据"]});
 const child=await renderP02Summary(db,1,q);
 assert.match(child,/候选 · 待核验/);
 assert.match(child,/成熟期/);
 assert.match(child,/先核实利润/);
 assert.match(child,/缺少利润数据/);
 assert.match(child,/&lt;script&gt;unsafe&lt;\/script&gt;/);
 assert.doesNotMatch(child,/父体专属结构|利润款|<script>unsafe/);
 assert.match(child,/name="mode" value="product"/);
 const parent=await renderP02Summary(db,1,{...q,summaryScope:"parent"});
 assert.match(parent,/父体专属结构/);
 assert.match(parent,/利润款/);
 assert.match(parent,/2\/3/);
 assert.match(parent,/name="mode" value="parent"/);
 assert.doesNotMatch(parent,/先核实利润/);
 const directParent=await renderP02Summary(db,1,{...q,asin:"PARENT",parentAsin:"PARENT",sku:"parent-sku"});
 assert.match(directParent,/父体专属结构/);
 assert.doesNotMatch(directParent,/当前子 ASIN|先核实利润/);
 sql.prepare("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a2'").run();
 assert.doesNotMatch(await renderP02Summary(db,1,{...q,summaryScope:"parent"}),/父体专属结构|利润款/);
 sql.prepare("UPDATE ic_product_admissions SET generation=generation+1 WHERE id='a1'").run();
 assert.doesNotMatch(await renderP02Summary(db,1,q),/近期销量增长|先核实利润/);
 sql.close();
});

import worker from "../src/worker.mjs";
test("P02 summary route is registered and protected behind login",async()=>{
 const {sql,db}=fixture();
 const res=await worker.fetch(new Request("https://ai-2.sorilo-uk.com/products/diagnostic-summary"),{DB:db,CONNECTION_MASTER_KEY:""});
 assert.equal(res.status,303);
 assert.equal(new URL(res.headers.get("Location"),"https://ai-2.sorilo-uk.com").pathname,"/login");
 sql.close();
});

import {renderP02EvidenceOverview,loadP02OverviewBasis,renderP02SelectedAnalysisAction,seriesPeriod,childSampleShare,salesPerformance,marketShareCard} from "../src/p02_evidence_overview.mjs";
test("P02 business evidence overview separates parent environmental data and structure from the 11 child dimensions",async()=>{
 const {sql,db}=fixture();
 sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'");
 const q={connectionName:"MCP",customerId:"customer",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01"};
 const product={asin:q.asin,sku:q.sku,parentAsin:q.parentAsin,storeId:q.storeId};
 const productHref=(p,path,params={})=>path+"?"+new URLSearchParams({asin:p.asin,sku:p.sku,store:p.storeId,...params});
 const windows=diagnosisWindows(new Date("2026-12-18T12:00:00Z"));
 const collect=async(_db,a)=>{const perfs=windows.map((window,i)=>({id:a.asin+":PERF"+(i+1),window,values:{units:{field:"volume",value:window.label==="近7天"?(a.asin.endsWith("1")?10:20):(a.asin.endsWith("1")?33:77),verified:true,unit:"件",currency:"USD"}}}));return {asin:a.asin,requested:12,perfs,evidence:perfs,gaps:[]}};
 const call=async()=>({ok:true,data:{stage:"成长期",state:"正常",direction:"维持投入",structure:"真实父体结构",roles:[],evidence_ids:["B000000001:PERF1","B000000001:PERF2"],reason:"运营表现待补证"}});
 await queueP02Analysis(db,1,"a1","parent");
 for(let i=0;i<5;i++)await runP02DiagnosisTick(db,call,null,{collect,preflightIdle:false});
 await queueP02Analysis(db,1,"a1","product");
 for(let i=0;i<3;i++)await runP02DiagnosisTick(db,call,null,{collect,preflightIdle:false});
 const args={db,owner:1,scope:q,product,products:[product],productHref,benchmarkNow:new Date("2026-12-18T12:00:00Z")};
 let child=await renderP02EvidenceOverview(args);
 assert.match(child,/<h2>父级分析<\/h2>/);
 assert.match(child,/<h2>当前子ASIN分析<\/h2>/);
 assert.ok(child.indexOf("<h2>父级分析")<child.indexOf("<h2>当前子ASIN分析"));
 const childPanel=child.slice(child.indexOf('<section class="eo-panel eo-child-panel" id="eo-child">'));
 const summaryStart=childPanel.indexOf('id="eo-series"');
 assert.ok(summaryStart>=0);
 const summaryEnd=childPanel.indexOf('<h3>产品自身经营');
 const summaryPanel=childPanel.slice(summaryStart,summaryEnd);
 assert.equal((summaryPanel.match(/class="eo-tile"/g)||[]).length,4);
 assert.equal((summaryPanel.match(/class="eo-data-time"/g)||[]).length,4);
 assert.doesNotMatch(summaryPanel,/<h4>市场份额<\/h4>/);
 assert.equal((child.match(/<h4>市场份额<\/h4>/g)||[]).length,1);
 assert.doesNotMatch(childPanel,/<h3>产品竞争力<\/h3>/);
 const ownPanel=childPanel.slice(summaryEnd);
 for(const name of ["销量表现","市场份额","关键词排名","流量结构","转化能力","广告表现","关键词分析","库存健康","产品差异化","价格竞争力","评论与口碑"]){
  assert.equal((ownPanel.match(new RegExp("<h4>"+name+"</h4>","g"))||[]).length,1,name);
  const cardStart=ownPanel.indexOf("<h4>"+name+"</h4>"),cardEnd=ownPanel.indexOf("</article>",cardStart);
  assert.match(ownPanel.slice(cardStart,cardEnd),/class="eo-data-time"/,name+" requires visible data period");
 }
 assert.match(childPanel,/class="eo-group eo-own"><h3>产品自身经营<\/h3><div class="eo-grid"><article class="eo-tile" id="eo-sales-performance"/);
 assert.ok(ownPanel.indexOf('id="eo-sales-performance"')<ownPanel.indexOf('id="eo-market-share"'));
 const jump=child.match(/<nav class="eo-jump"[^>]*>(.*?)<\/nav>/)?.[1]||"";
 assert.equal((jump.match(/href="#eo-/g)||[]).length,7);
 for(const [,id] of jump.matchAll(/href="#([^"]+)"/g))assert.ok(child.includes('id="'+id+'"'),id+" shortcut needs an existing target");
 const salesTile=ownPanel.slice(ownPanel.indexOf('id="eo-sales-performance"'),ownPanel.indexOf("</article>"));
 assert.doesNotMatch(salesTile,/竞品月销量|竞品销量对比|市场判断标准|更新市场对比|SIF|市场份额/);
 assert.match(salesTile,/更新曲线|查看趋势依据/);
 assert.equal((childPanel.slice(summaryEnd).match(/class="eo-tile(?:\s[^"]*)?"/g)||[]).length,11);
 assert.doesNotMatch(ownPanel,/<h4>盈利能力<\/h4>/);
 assert.match(summaryPanel,/<h4>利润<\/h4>/);
 assert.match(summaryPanel,/子ASIN经营汇总/);
 assert.match(summaryPanel,/33 件/);
 assert.doesNotMatch(child,/77 件|110 件|系列经营汇总/);
 assert.doesNotMatch(childPanel,/<h3>父子体结构|<h3>市场环境/);
 assert.doesNotMatch(child.slice(child.indexOf('<section class="eo-panel eo-parent-panel">'),child.indexOf('<section class="eo-panel eo-child-panel"')),/eo-series"|33 件/);
 const seven=await renderP02EvidenceOverview({...args,seriesDays:"7"});
 const sevenPanel=seven.slice(seven.indexOf('id="eo-series"'),seven.indexOf('<h3>产品自身经营'));
 const w7=windows.find(w=>w.label==="近7天");
 assert.match(sevenPanel,/10 件/);assert.doesNotMatch(sevenPanel,/30 件|110 件|33 件/);
 assert.match(sevenPanel,/update_child_performance/);
 assert.doesNotMatch(sevenPanel,/update_parent_performance/);
 assert.ok(sevenPanel.includes(w7.start+" 至 "+w7.end));
 for(const id of ["eo-sales-performance","eo-conversion","eo-ad-performance","eo-keyword-analysis"]){const start=seven.indexOf('id="'+id+'"'),end=seven.indexOf("</article>",start);assert.ok(seven.slice(start,end).includes(w7.start+" 至 "+w7.end),id+" selected range");}
 const traffic=seven.slice(seven.indexOf('id="eo-traffic"'),seven.indexOf("</article>",seven.indexOf('id="eo-traffic"')));assert.match(traffic,/SIF 原生周期，起止日期未返回/);
 assert.match(sevenPanel,/series_days=7"[^>]*><input[^>]*value="select_child_daily_period"><button[^>]*aria-current="page"[^>]*>近7天/);
 assert.match(seven,/近7天销量趋势/);assert.match(seven,/0\/7 天/);assert.doesNotMatch(seven,/最近三段30天销量/);
 const shareTile=seven.slice(seven.indexOf('id="eo-market-share"'),seven.indexOf('id="eo-market-share"')+seven.slice(seven.indexOf('id="eo-market-share"')).indexOf("</article>"));
 assert.match(shareTile,/name="action" value="update_child_market_share"/);
 assert.match(shareTile,/action="\/products\/overview\?[^"]*series_days=7/);
 assert.doesNotMatch(shareTile,/href="\/products\/market|更新竞品数据依据/);
 assert.match(shareTile,/查看详情/);
 assert.equal((seven.match(/<h4>市场份额<\/h4>/g)||[]).length,1);
 for(const d of [7,14,30,90,180])assert.ok(sevenPanel.includes("近"+d+"天"));
 assert.match(seven.slice(seven.indexOf('<h3>产品自身经营')),/10 件/);
 const fallback=seriesPeriod(null,7,new Date("2026-12-18T12:00:00Z"));
 assert.deepEqual(fallback.window,w7);
 const badWindow={...w7,start:"2026-12-01",end:"2026-12-07"};
 assert.deepEqual(seriesPeriod({rows:[{perfs:[{window:w7}]},{perfs:[{window:badWindow}]}]},7,new Date("2026-12-18T12:00:00Z")).window,w7);
 assert.match(child,/<h3>父子体结构/);
 assert.doesNotMatch(child,/子体逐项分析|eo-head"|B000000002|B000000003/);
 const selectedBasis=await loadP02OverviewBasis(db,1,q,product);
 const button=renderP02SelectedAnalysisAction(selectedBasis,productHref(product,"/products/overview"));
 assert.match(button,/action="\/products\/diagnosis"/);
 assert.match(button,/name="admission" value="a1"/);
 assert.match(button,/name="mode" value="product"/);
 assert.match(button,/重新分析此子ASIN/);
 assert.doesNotMatch(button,/a2/);
 assert.match(child,/name="mode" value="parent"/);
 const parentProduct={...product,asin:q.parentAsin,sku:"parent-sku"};
 const parentArgs={...args,scope:{...q,asin:q.parentAsin,sku:"parent-sku"},product:parentProduct};
 let parent=await renderP02EvidenceOverview(parentArgs);
 assert.match(parent,/<h3>市场环境/);
 assert.match(parent,/<h3>父子体结构/);
 assert.equal((parent.match(/class="eo-data-time"/g)||[]).length,4);
 assert.doesNotMatch(parent,/110 件|id="eo-series"|子ASIN经营汇总/);
 assert.doesNotMatch(parent,/<h2>当前子ASIN分析|<h3>产品自身经营/);
 await queueP02Analysis(db,1,"a1","product");
 const running=renderP02SelectedAnalysisAction(await loadP02OverviewBasis(db,1,q,product),productHref(product,"/products/overview"));
 assert.match(running,/disabled aria-disabled="true"/);
 assert.match(running,/刷新进度/);
 assert.equal(await loadP02OverviewBasis(db,1,{...q,sku:"other"},product),null);
 sql.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a2'");
 parent=await renderP02EvidenceOverview(parentArgs);
 assert.doesNotMatch(parent,/110 件|B000000002/);
 const forbidden=await renderP02EvidenceOverview({...args,owner:2});
 assert.doesNotMatch(forbidden,/33 件|class="eo-tile"/);
 sql.close();
});

test("Manual data-only updates run independently from AI diagnostics and preserve valid figures on failed retries",async()=>{
 const {sql,db}=fixture();
 sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'");
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01"};
 let modelCalls=0;
 const model=async()=>{modelCalls++;throw Error("AI must not run for manual data updates")};
 let fail=false;
 const collect=async(_db,a,_master,_open,date,kind)=>{
  assert.equal(a.asin,scope.asin);
  if(kind==="traffic")return {asin:a.asin,perfs:[],evidence:[{id:a.asin+":SIF_TRAFFIC_OVERVIEW",total:88,overview:[{name:"自然流量",score:88,ratio:1}],ad:[],recommend:[]} ]};
  assert.equal(kind,"performance");
  return {asin:a.asin,perfs:fail?[]:[{id:a.asin+":PERF1",window:diagnosisWindows(date)[0],values:{units:{field:"volume",value:51,verified:true,unit:"件",currency:"USD"}}}],evidence:[]};
 };
 const start=await queueP02Analysis(db,1,"a1","product","performance");
 assert.ok(start.ok);assert.match(start.id,/^manual-data-performance-/);
 assert.ok((await queueP02Analysis(db,1,"a1","product","performance")).already);
 const running=await loadP02OverviewBasis(db,1,scope,{parentAsin:scope.parentAsin});
 assert.equal(running.product.refreshes.performance.active,true);
 await runP02DiagnosisTick(db,model,null,{collect,preflightIdle:false});
 let basis=await loadP02OverviewBasis(db,1,scope,{parentAsin:scope.parentAsin});
 assert.equal(basis.product.rows[0].perfs[0].values.units.value,51);
 assert.equal(basis.product.run,null);
 assert.equal(basis.product.refreshes.performance.state,"complete");
 assert.equal(sql.prepare("SELECT count(*) n FROM p02_analysis_documents").get().n,0);
 assert.equal(modelCalls,0);
 fail=true;await queueP02Analysis(db,1,"a1","product","performance");
 for(let i=0;i<2;i++)await runP02DiagnosisTick(db,model,null,{collect,preflightIdle:false});
 basis=await loadP02OverviewBasis(db,1,scope,{parentAsin:scope.parentAsin});
 assert.equal(basis.product.refreshes.performance.state,"failed");
 assert.equal(basis.product.rows[0].perfs[0].values.units.value,51);
 await queueP02Analysis(db,1,"a1","product","traffic");
 for(let i=0;i<2;i++)await runP02DiagnosisTick(db,model,null,{collect,preflightIdle:false});
 basis=await loadP02OverviewBasis(db,1,scope,{parentAsin:scope.parentAsin});
 assert.equal(basis.product.rows[0].evidence[0].total,88);
 assert.equal(basis.product.rows[0].perfs[0].values.units.value,51);
 assert.equal(modelCalls,0);
 assert.equal(await loadP02OverviewBasis(db,2,scope,{parentAsin:scope.parentAsin}),null);
 sql.close();
});

test("Manual refresh is prioritized, publishes immediately, and recovers already-read evidence even during a parent AI lease",async()=>{
 const {sql,db}=fixture();
 sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'");
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01"};
 const product={asin:scope.asin,sku:scope.sku,parentAsin:scope.parentAsin,storeId:"7"};
 const parent=await queueP02Analysis(db,1,"a1","parent");
 sql.prepare("UPDATE p02_diagnosis_runs SET updated_at=unixepoch()-100 WHERE id=?").run(parent.id);
 const data=await queueP02Analysis(db,1,"a1","product","performance");
 let calls=0;
 const collect=async(_db,a,_master,_open,date,kind)=>{
  calls++;assert.equal(kind,"performance");
  return {asin:a.asin,perfs:[{id:a.asin+":PERF1",window:diagnosisWindows(date)[0],values:{units:{value:608,field:"volume",verified:true,unit:"件"}}}],evidence:[]};
 };
 const model=()=>{throw Error("Unexpected AI call")};
 await runP02DiagnosisTick(db,model,null,{collect,dataRunId:data.id,owner:2,readyOnly:true});
 await runP02DiagnosisTick(db,model,null,{collect,dataRunId:data.id,owner:1,readyOnly:true});
 assert.equal(calls,0);
 await runP02DiagnosisTick(db,model,null,{collect});
 assert.equal(calls,1);
 assert.equal((await readP02DataRefreshStatus(db,1,data.id)).state,"complete");
 assert.equal(await readP02DataRefreshStatus(db,2,data.id),null);
 assert.equal(sql.prepare("SELECT state FROM p02_diagnosis_runs WHERE id=?").get(parent.id).state,"collect");
 const stale=await queueP02Analysis(db,1,"a1","product","performance");
 const archived=sql.prepare("SELECT evidence_json FROM p02_diagnosis_members WHERE run_id=?").get(data.id).evidence_json;
 sql.prepare("UPDATE p02_diagnosis_members SET state='read',evidence_json=? WHERE run_id=?").run(archived,stale.id);
 sql.prepare("UPDATE p02_diagnosis_runs SET lease_until=unixepoch()+100,lease_token='parent-lease' WHERE id=?").run(parent.id);
 let basis=await loadP02OverviewBasis(db,1,scope,product);
 const html=await renderP02EvidenceOverview({db,owner:1,scope,product,basis,seriesDays:7,productHref:(p,path,params={})=>path+"?"+new URLSearchParams({store:"7",asin:p.asin,sku:p.sku,...params})});
 assert.match(html,/update_child_performance/);
 assert.doesNotMatch(html,/data-eo-refresh-id="manual-data-performance-/); // exact-window updates are independent of AI queue
 assert.match(html,/series_days=7/);
 await runP02DiagnosisTick(db,model,null,{collect,dataRunId:stale.id,owner:1,readyOnly:true});
 assert.equal(calls,1);
 assert.equal((await readP02DataRefreshStatus(db,1,stale.id)).state,"complete");
 assert.equal(sql.prepare("SELECT lease_token FROM p02_diagnosis_runs WHERE id=?").get(parent.id).lease_token,"parent-lease");
 basis=await loadP02OverviewBasis(db,1,scope,product);
 assert.equal(basis.product.rows[0].perfs[0].values.units.value,608);
 assert.equal(basis.product.refreshes.performance.active,false);
 assert.equal(sql.prepare("SELECT count(*) n FROM p02_analysis_documents").get().n,0);
 sql.close();
});

test("P02 ASIN admission accepts any exact registered SKU rather than only the archived profile pointer",async()=>{
 const {sql,db}=fixture();
 sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'; UPDATE ic_product_admissions SET profile_key='7|B000000001|amzn.deleted',status='completed' WHERE id='a1'; INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku,status_text) VALUES('deleted',1,'d1','B000000001','amzn.deleted','已删除'),('second-live',1,'d1','B000000001','new-live','在售')");
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01"};
 const product={asin:scope.asin,sku:scope.sku,parentAsin:scope.parentAsin};
 for(const sku of ["sku1","new-live","amzn.deleted"]){
  const basis=await loadP02OverviewBasis(db,1,{...scope,sku},{...product,sku});
  assert.equal(basis.admissionId,"a1");assert.equal(basis.product.members.length,1);
  assert.match(renderP02SelectedAnalysisAction(basis,"/products/overview"),/分析此子ASIN/);
  const html=await renderP02EvidenceOverview({db,owner:1,scope:{...scope,sku},product:{...product,sku,storeId:scope.storeId},basis,productHref:(p,path,params={})=>path+"?"+new URLSearchParams({store:scope.storeId,asin:p.asin,sku:p.sku,...params})});
  assert.match(html,/<h3>子ASIN经营汇总<\/h3>/);
  assert.doesNotMatch(html,/当前商品的准入、店铺授权或 SKU 归属尚未匹配|经营分析数据读取异常/);
  assert.match(await renderP02Summary(db,1,{...scope,sku}),/产品综合诊断/);
  assert.doesNotMatch(await renderP02Summary(db,1,{...scope,sku}),/未准入或数据授权不可用/);
 }
 for(const sku of ["sku2","nonexistent"])assert.equal(await loadP02OverviewBasis(db,1,{...scope,sku},{...product,sku}),null);
 assert.equal(await loadP02OverviewBasis(db,2,scope,product),null);
 assert.equal(await loadP02OverviewBasis(db,1,{...scope,storeId:"8"},product),null);
 sql.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a1'");
 assert.equal(await loadP02OverviewBasis(db,1,scope,product),null);
 sql.close();
});
test("Child share uses only current ASIN same-period verified sales, not parent self observations",()=>{
 const period={start:"2026-11-01",end:"2026-11-30",previousStart:"2026-10-02",previousEnd:"2026-10-31",yoyStart:"2025-11-01",yoyEnd:"2025-11-30"};
 const product={asin:"B000000001",parentAsin:"B0PARENT01"};
 const own={subject_type:"self",subject_asin:product.parentAsin,metric:"sales",nature:"actual",unit:"件",source:"manual",value:900,period_start:period.start,period_end:period.end};
 const rival={subject_type:"competitor",competitor_id:"comp1",subject_asin:"B000000009",metric:"sales",nature:"actual",unit:"件",source:"manual",value:100,period_start:period.start,period_end:period.end};
 const market={competitors:[{id:"comp1",asin:rival.subject_asin,monitor_status:"active"}],observations:[own,rival]};
 const perf={window:{start:period.start,end:period.end},values:{units:{verified:true,value:20,unit:"件"}}};
 let share=childSampleShare({market,product,perf,period,hasParent:true});assert.equal(share.status,"ok");assert.equal(share.share_pct,20/120*100);
 share=childSampleShare({market,product,perf:null,period,hasParent:true});assert.equal(share.share_pct,null);
 share=childSampleShare({market:{...market,observations:[own,{...rival,nature:"estimated"}]},product,perf,period,hasParent:true});assert.equal(share.share_pct,null);
 share=childSampleShare({market,product,perf:{...perf,window:{...perf.window,start:"2026-11-02"}},period,hasParent:true});assert.equal(share.share_pct,null);
 share=childSampleShare({market:{...market,competitors:[...market.competitors,{id:"c2",asin:"B000000008",monitor_status:"active"}]},product,perf,period,hasParent:true});assert.equal(share.share_pct,null);
});


import {salesBenchmark,loadSalesBenchmark,refreshSelfSalesBenchmark,marketSharePerformance,refreshAnnualMarket} from "../src/p02_market_annual.mjs";
test("Sales performance compares disjoint verified actual windows and never invents growth",()=>{
 const windows=diagnosisWindows(new Date("2026-12-19T06:30:00Z"));
 const vals={"近30天":608,"前30天":125,"近90天":872,"近7天":156,"近14天":342};
 const data={perfs:windows.filter(w=>Object.hasOwn(vals,w.label)).map(window=>({window,source:"lingxing",values:{units:{verified:true,value:vals[window.label],unit:"件",field:"volume",currency:"USD"}}}))};
 let t=salesPerformance(data);
 assert.equal(t.label,"明显增长");assert.ok(Math.abs(t.delta-386.4)<1e-8);
 assert.equal(t.far.value,139);assert.equal(t.far.derived,true);assert.equal(t.weekly.previous,186);assert.ok(t.weekly.delta< -15);
 const prior=data.perfs.find(p=>p.window.label==="前30天");
 prior.values.units.verified=false;t=salesPerformance(data);assert.equal(t.label,"趋势待判定");assert.equal(t.delta,null);assert.equal(t.far,null);
 prior.values.units.verified=true;prior.values.units.value=0;t=salesPerformance(data);assert.equal(t.label,"从零恢复出单");assert.equal(t.delta,null);
 prior.values.units.value=125;prior.window={...prior.window,start:"2026-10-01",end:"2026-10-30"};assert.equal(salesPerformance(data).delta,null);
});
test("SIF relative sales rank uses only same month and sufficient direct sample; zero base and ties stay explicit",()=>{
 const records=[100,200,300,400,500,600,700,800].map((v,i)=>({id:String(i),values:{"2026-11":v,"2026-10":v/2}}));
 let b=salesBenchmark({month:"2026-11",own:{"2026-11":650,"2026-10":325},records});
 assert.equal(b.label,"样本领先");assert.equal(b.rank,3);assert.equal(b.median,450);assert.equal(b.relative,0);
 b=salesBenchmark({month:"2026-11",own:{"2026-11":100},records});assert.equal(b.label,"样本落后");assert.equal(b.ties,1);assert.equal(b.growth,null);
 b=salesBenchmark({month:"2026-11",own:{"2026-11":800},records,total:12});assert.equal(b.rank,null);
 b=salesBenchmark({month:"2026-11",own:{"2026-10":800},records});assert.equal(b.rank,null);
 b=salesBenchmark({month:"2026-11",own:{"2026-11":10},records:records.map(r=>({...r,values:{"2026-11":10}}))});assert.equal(b.label,"样本中游");
});
test("market share: same-source direct cohort, rank, percentage points, twelve months, missing and zero handling",()=>{
 const records=[100,200,300,400,500,600].map((v,i)=>({id:String(i),values:{"2026-11":v,"2026-10":v}}));
 const call=(ownInput,peers=records,total=peers.length)=>marketSharePerformance({month:"2026-11",own:ownInput,records:peers,total});
 let x=call({"2026-11":700,"2026-10":300});
 assert.equal(x.share,25);assert.equal(x.rank,1);assert.equal(x.label,"样本头部");assert.equal(x.previous,12.5);assert.equal(x.change,12.5);assert.equal(x.sampleUnits,2800);assert.equal(x.points.length,12);assert.equal(x.points[0].month,"2025-12");assert.equal(x.points[0].share,null);
 x=call({"2026-11":0,"2026-10":0});assert.equal(x.share,0);assert.equal(x.label,"样本尾部");assert.equal(x.change,0);
 x=call({"2026-11":700},records,10);assert.equal(x.share,null);assert.equal(x.rank,null);
 x=call({"2026-10":700});assert.equal(x.share,null);
 x=call({"2026-11":700,"2026-10":300},records.map((r,i)=>i? r:{...r,values:{"2026-11":100}}));assert.equal(x.share,25);assert.equal(x.change,null);assert.equal(x.points.at(-2).share,null);
 x=call({"2026-11":0},records.map(r=>({...r,values:{"2026-11":0}})));assert.equal(x.share,null);
});
test("Market benchmark fetches only the authorized selected ASIN, reuses scoped rival histories and preserves previous result",async()=>{
 const {sql,db}=fixture();
 sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'; INSERT INTO ic_apps(id,owner_id,name,software_type) VALUES('app-bench',1,'SIF','sif_mcp'); INSERT INTO ic_connections(id,owner_id,app_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('sif-bench',1,'app-bench','sif_mcp','SIF','enabled','connected','valid'); INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type) VALUES('tool-bench',1,'sif-bench','ops_get_asin_sales_list','read')");
 const master=Buffer.alloc(32,3).toString("base64"),sealed=await encryptConfig(master,[1,"sif-bench"],{address:"https://mcp.sif.com/mcp",key:"sifmcp_test_not_real"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('bench-cred',1,'sif-bench',1,?,'masked','active')").run(sealed);
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01"};
 const product={asin:scope.asin,sku:scope.sku,parentAsin:scope.parentAsin,storeId:"7"};
 const member=(await loadP02OverviewBasis(db,1,scope,product)).product.members[0];
 const comp=sql.prepare("INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,parent_asin,category,watch_level,monitor_status) VALUES(?,1,'MCP','customer','7','ATVPDKIKX0DER','B0PARENT01','',?,?,?,'normal','active')");
 for(let i=0;i<6;i++){comp.run("r"+i,"B00000001"+i,"","direct");sql.prepare("INSERT INTO market_competitor_sales_history(competitor_id,owner_id,history_json,status) VALUES(?,1,?,'success')").run("r"+i,JSON.stringify({"2026-11":100+i*100,"2026-10":100}))}
 comp.run("sibling","B000000002","B0PARENT01","direct");comp.run("target","B000000020","","target");comp.run("parent","B000000021","B000000021","direct");
 const competitors=sql.prepare("SELECT * FROM market_competitors").all(),now=new Date("2026-12-19T06:30:00Z");
 let n=0,fail=false;
 const open=async()=>({call:async(name,args)=>{if(name==="query_quota")return {remainingTotal:10};assert.equal(name,"ops_get_asin_sales_list");assert.deepEqual(args.asins,[scope.asin]);n++;if(fail)throw Error("timeout");return {country:"US",asins:[{asin:scope.asin,boughtHistoryDates:["2026-10-01","2026-11-01"],boughtHistory:[200,700]}]}}});
 const get=()=>loadSalesBenchmark({db,owner:1,scope,product,member,competitors,now});
 const refresh=(extra={})=>refreshSelfSalesBenchmark({db,owner:1,scope,member,master,now,open,...extra});
 assert.equal((await get()).rank,null);
 assert.match(await refresh(),/已更新/);
 let b=await get();assert.equal(b.total,6);assert.equal(b.valid,6);assert.equal(b.rank,1);assert.equal(b.own,700);assert.equal(b.share.share,25);assert.equal(b.share.change,0);
 assert.match(await refresh(),/今日已尝试/);assert.equal(n,1);
 sql.exec("UPDATE p02_self_sales_history SET attempted_at=0");fail=true;assert.match(await refresh(),/保留历史/);assert.equal(n,2);assert.equal((await get()).own,700);
 const basis=await loadP02OverviewBasis(db,1,scope,product);
 const html=await renderP02EvidenceOverview({db,owner:1,scope,product,basis,benchmarkNow:now,productHref:(p,path,params={})=>path+"?"+new URLSearchParams({store:"7",asin:p.asin,sku:p.sku,...params})});
 const salesTile=html.slice(html.indexOf('id="eo-sales-performance"'),html.indexOf("</article>",html.indexOf('id="eo-sales-performance"')));
 const shareTile=html.slice(html.indexOf('id="eo-market-share"'),html.indexOf("</article>",html.indexOf('id="eo-market-share"')));
 assert.doesNotMatch(salesTile,/竞品|市场份额|更新市场对比|SIF/);
 assert.doesNotMatch(html,/更新市场对比|<h3>产品竞争力<\/h3>/);
 assert.match(shareTile,/第 1 \/ 7 位/);
 assert.match(shareTile,/竞品销量对比/);assert.match(shareTile,/自身月销量预估<\/span><strong>700 件/);
 assert.match(shareTile,/直接竞品销量中位<\/span><strong>350 件/);
 assert.match(shareTile,/与样本增速相同/);
 assert.equal((shareTile.match(/name="action" value="update_child_market_share"/g)||[]).length,1);
 assert.doesNotMatch(shareTile,/update_child_sales_benchmark/);
 assert.match(html,/更新市场份额/);assert.match(html,/样本头部/);assert.match(html,/25%/);assert.match(html,/份额持平/);assert.match(html,/近12个月/);assert.match(html,/非 Amazon 全市场份额/);
 // Updating share fetches only direct competitor individual ASINs in this parent's sample.
 let peerCalls=0;
 const peerOpen=async()=>({call:async(name,args)=>{if(name==="query_quota")return {remainingTotal:10};assert.equal(name,"ops_get_asin_sales_list");assert.deepEqual(args.asins.slice().sort(),Array.from({length:6},(_,i)=>"B00000001"+i));peerCalls++;return {country:"US",asins:args.asins.map(asin=>({asin,boughtHistoryDates:["2026-11-01"],boughtHistory:[100]}))}}});
 assert.match(await refreshAnnualMarket({db,owner:1,scope,product,master,kind:"sales",shareMember:member,open:peerOpen,now}),/6\/6/);
 assert.equal(peerCalls,1);
 assert.equal((await get()).share.share,700/1300*100);

 sql.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a1'");
 assert.match(await refresh(),/授权已变化/);assert.equal(n,2);
 sql.close();
});

import {normalizeSifKeywordRanks,loadKeywordRanks,refreshKeywordRanks} from "../src/p02_keyword_ranks.mjs";
test("SIF keyword ranks parse exact natural/SP fields, distinct dates, null and conflicting rows",()=>{
 const asin="B000000001";
 const testData={summary:{asin,country:"US"},top_keywords:[
  {keyword:" Steel  Cup ",organic_rank:5,organic_rank_time_date:"2026-12-17",sp_rank:12,sp_rank_time_date:"2026-12-18",rank:999},
  {keyword:"zero",organic_rank:null,sp_rank:0},
  {keyword:"page",organic_rank:"P2-14",sp_rank:"500+"},
  {keyword:"live sif shape",organic_rank:"p1,35/48",sp_rank:"p3,9/12"},
  {keyword:"live variable",organic_rank:"p1,41/48",sp_rank:"p1,3/11"},
  {keyword:"invalid live",organic_rank:"p1,49/48",sp_rank:"p0,9/12"},
  {keyword:"cn",organic_rank:"第１页，第１２位",sp_rank:"Page 2, Position 15"},
  {keyword:"object",organic_rank:{page:2,position:3},sp_rank:{rank:34}},
  {keyword:"slash",organic_rank:"P1/19",sp_rank:"P3:4"},
  {keyword:"ambiguous pair",organic_rank:"1-12",sp_rank:"500+"},
  {keyword:"conflict",organic_rank:1},{keyword:"conflict",organic_rank:2},
  {keyword:"bad identity",asin:"B000000002",organic_rank:1}
 ]};
 const result=normalizeSifKeywordRanks(testData,asin);
 assert.deepEqual(result.rows.get("steel cup"),{natural:5,sp:12,naturalObserved:true,spObserved:true,naturalDate:"2026-12-17",spDate:"2026-12-18"});
 assert.equal(result.rows.get("zero").naturalObserved,true);assert.equal(result.rows.get("zero").spObserved,false);
 assert.equal(result.rows.get("page").natural,"第2页第14位");assert.equal(result.rows.get("page").sp,null);assert.equal(result.rows.get("page").spRaw,"500+");
 assert.equal(result.rows.get("live sif shape").natural,"第1页第35位（本页48位）");assert.equal(result.rows.get("live sif shape").sp,"第3页第9位（本页12位）");
 assert.equal(result.rows.get("live variable").sp,"第1页第3位（本页11位）");assert.equal(result.rows.get("invalid live").natural,null);assert.equal(result.rows.get("invalid live").sp,null);
 assert.equal(result.rows.get("cn").natural,"第1页第12位");assert.equal(result.rows.get("cn").sp,"第2页第15位");
 assert.equal(result.rows.get("object").natural,"第2页第3位");assert.equal(result.rows.get("object").sp,34);
 assert.equal(result.rows.get("slash").natural,"第1页第19位");assert.equal(result.rows.get("slash").sp,"第3页第4位");
 assert.equal(result.rows.get("ambiguous pair").natural,null);assert.equal(result.rows.get("ambiguous pair").naturalRaw,"1-12");
 assert.ok(result.ambiguous.has("conflict"));assert.ok(!result.rows.has("bad identity"));
 assert.equal(normalizeSifKeywordRanks({...testData,summary:{asin:"B000000002"}},asin),null);
});
test("P02 keyword ranking refresh matches entered parent words to selected child only and preserves observations",async()=>{
 const {sql,db}=fixture();
 sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'; INSERT INTO ic_apps(id,owner_id,name,software_type) VALUES('app-rank',1,'SIF','sif_mcp'); INSERT INTO ic_connections(id,owner_id,app_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('sif-rank',1,'app-rank','sif_mcp','SIF','enabled','connected','valid'); INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type) VALUES('tool-rank',1,'sif-rank','market_get_asin_keyword_signals','read')");
 const master=Buffer.alloc(32,5).toString("base64"),sealed=await encryptConfig(master,[1,"sif-rank"],{address:"https://mcp.sif.com/mcp",key:"sifmcp_test_not_real"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('rank-cred',1,'sif-rank',1,?,'masked','active')").run(sealed);
 const kw=sql.prepare("INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,value,archived) VALUES(?,1,'MCP','customer',?,'ATVPDKIKX0DER','B0PARENT01','',?,?,?,?)");
 kw.run("k1","7","steel cup","steel cup","core",0);kw.run("k2","7","coffee cup","coffee cup","normal",0);kw.run("k3","7","rare term","rare term","normal",0);kw.run("old","7","archived term","archived term","normal",1);kw.run("k-other","8","other store","other store","normal",0);
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01"};
 const product={asin:scope.asin,sku:scope.sku,parentAsin:scope.parentAsin,storeId:"7"};
 const basis=await loadP02OverviewBasis(db,1,scope,product),member=basis.product.members[0];
 const args={db,owner:1,scope,product,member};
 let pages=[],fail=false,unsupported=false;
 const open=async()=>({call:async(name,input)=>{
  if(name==="query_quota")return {remainingTotal:6};
  assert.equal(name,"market_get_asin_keyword_signals");assert.equal(input.asin,scope.asin);assert.equal(input.listingSearch,false);assert.equal(input.time_value,"7");pages.push(input.pageNum);
  if(fail)throw Error("timeout");
  if(unsupported)return {top_keywords:[{keyword:"steel cup",organic_rank:"500+",sp_rank:null},{keyword:"coffee cup",organic_rank:"unknown",sp_rank:0},{keyword:"rare term",organic_rank:null,sp_rank:null}]};
  if(input.pageNum===1)return {summary:{asin:scope.asin,country:"US"},top_keywords:[{keyword:"steel cup",organic_rank:3,organic_rank_time_date:"2026-12-18",sp_rank:null},...Array.from({length:99},(_,i)=>({keyword:"extra "+i,organic_rank:1,sp_rank:1}))]};
  return {top_keywords:[{keyword:"coffee cup",organic_rank:15,sp_rank:4,sp_rank_time_date:"2026-12-19"},{keyword:"other store",organic_rank:1}]};
 }});
 const now=new Date("2026-12-19T06:50:00Z");
 const refresh=(n=now)=>refreshKeywordRanks({...args,master,open,now:n});
 assert.equal((await loadKeywordRanks(args)).rows.length,3);
 assert.match(await refresh(),/2\/3/);assert.deepEqual(pages,[1,2]);
 let result=await loadKeywordRanks(args);
 assert.equal(result.natural,2);assert.equal(result.sp,1);assert.equal(result.matched,2);assert.equal(result.rows.find(r=>r.id==="k1").natural,3);assert.equal(result.rows.find(r=>r.id==="k1").spObserved,true);
 assert.equal(result.rows.find(r=>r.id==="k3").matched,false);
 const siblingScope={...scope,asin:"B000000002",sku:"sku2"},sibling={...product,asin:siblingScope.asin,sku:siblingScope.sku};
 const siblingBasis=await loadP02OverviewBasis(db,1,siblingScope,sibling);
 assert.equal((await loadKeywordRanks({db,owner:1,scope:siblingScope,product:sibling,member:siblingBasis.product.members[0]})).matched,0);
 const html=await renderP02EvidenceOverview({db,owner:1,scope,product,basis,productHref:(p,path,params={})=>path+"?"+new URLSearchParams({asin:p.asin,sku:p.sku,store:p.storeId,...params})});
 const start=html.indexOf('id="eo-keyword-ranks"'),tile=html.slice(start,html.indexOf("</article>",start));
 assert.match(tile,/自然排名/);assert.match(tile,/广告排名/);assert.match(tile,/steel cup/);assert.match(tile,/#3/);assert.match(tile,/#4/);assert.match(tile,/rare term/);assert.match(tile,/未观测/);assert.doesNotMatch(tile,/extra 0|other store|archived term/);assert.match(tile,/update_child_keyword_ranks/);
 assert.match(await refresh(),/近10分钟/);assert.deepEqual(pages,[1,2]);
 unsupported=true;assert.match(await refresh(new Date(now.getTime()+601000)),/自然排名 0\/3/);
 result=await loadKeywordRanks(args);assert.equal(result.status,"partial");assert.equal(result.rows.find(r=>r.id==="k1").natural,3);assert.equal(result.rows.find(r=>r.id==="k1").naturalOld,true);assert.equal(result.rows.find(r=>r.id==="k1").naturalRaw,"500+");assert.equal(result.natural,0);
 fail=true;assert.match(await refresh(new Date(now.getTime()+1202000)),/失败/);
 result=await loadKeywordRanks(args);assert.equal(result.rows.find(r=>r.id==="k1").natural,3);assert.equal(result.rows.find(r=>r.id==="k1").stale,true);assert.equal(result.natural,0);
 const row=sql.prepare("SELECT ranks_json FROM p02_keyword_rank_snapshot WHERE admission_id='a1'").get();
 const legacy=JSON.parse(row.ranks_json);
 legacy.k1={key:"steel cup",at:Math.floor(now.getTime()/1000)+1202,natural:null,sp:null,naturalObserved:false,spObserved:false,naturalDate:"2026-12-14",spDate:"2026-12-17",naturalRaw:"p1,35/48",spRaw:"p3,9/12"};
 legacy.k2={key:"coffee cup",at:legacy.k1.at,natural:null,sp:null,naturalObserved:true,spObserved:false,spRaw:"p1,3/11"};
 legacy.k3={key:"rare term",at:legacy.k1.at,natural:null,sp:null,naturalObserved:true,spObserved:true};
 sql.prepare("UPDATE p02_keyword_rank_snapshot SET ranks_json=?,status='partial' WHERE admission_id='a1'").run(JSON.stringify(legacy));
 result=await loadKeywordRanks(args);assert.equal(result.natural,1);assert.equal(result.sp,2);assert.equal(result.status,"success");assert.equal(result.rows.find(r=>r.id==="k1").natural,"第1页第35位（本页48位）");assert.equal(result.rows.find(r=>r.id==="k1").naturalRaw,"");
 sql.exec("UPDATE kw_keywords SET archived=1 WHERE id='k1'");
 assert.equal((await loadKeywordRanks(args)).rows.some(r=>r.id==="k1"),false);
 sql.exec("UPDATE ic_product_admissions SET generation=generation+1 WHERE id='a1'");
 assert.match(await refresh(new Date(now.getTime()+1202000)),/授权已变化/);
 const newBasis=await loadP02OverviewBasis(db,1,scope,product);assert.equal((await loadKeywordRanks({...args,member:newBasis.product.members[0]})).matched,0);
 sql.close();
});

import {dailyDates,buildDailySalesParams,extractDailySales,loadP02DailySales,readP02DailySalesStatus,refreshP02DailySales} from "../src/p02_diagnosis.mjs";
import {dailySalesChart} from "../src/p02_evidence_overview.mjs";
const dailySchema={type:"object",properties:{offset:{type:"integer"},length:{type:"integer",maximum:500},sids:{type:"string"},search_field:{type:"string",enum:["asin","msku"]},search_value:{type:"array"},summary_field:{type:"string",enum:["asin","msku"]},summary_field_level1:{type:"string"},summary_field_level2:{type:"string"},turn_on_summary:{type:"integer"},date_type:{type:"string"},date_range_type:{type:"integer"},currency_code:{type:"string"},query_order_profit:{type:"boolean"},date_view_order_type:{type:"integer"},date_view_type:{type:"string"},date_sort_type:{type:"string"},start_date:{type:"string"},end_date:{type:"string"}},required:["offset","length"]};
test("Daily sales request explicitly groups verified ASIN/store by day; aggregate, mismatches and duplicate conflicts never become dates",()=>{
 const a={asin:"B000000001",store_id:"7"},window={start:"2026-12-11",end:"2026-12-17"};
 const args=buildDailySalesParams(dailySchema,a,window);assert.equal(args.date_view_type,"day");assert.equal(args.date_view_order_type,1);assert.equal(args.length,7);assert.deepEqual(args.search_value,[a.asin]);
 assert.equal(dailyDates({start:"2026-01-01",end:"2026-12-31"}).length,0);assert.equal(dailyDates({start:"2026-02-30",end:"2026-03-01"}).length,0);
 const r=(date,volume,extra={})=>({asin:a.asin,sid:"7",currency_code:"USD",date,volume,...extra});
 const payload={data:{list:[r("2026-12-11",8),r("2026-12-12",0),r("2026-12-13",8),r("2026-12-13",9),r("2026-12-14",22,{sid:"8"}),r("2026-12-15",5,{asin:"B000000002"}),r("2026-12-18",20),{asin:a.asin,sid:"7",currency_code:"USD",volume:150},{date:"2026-12-17",children:[{asin:a.asin,sid:"7",currency_code:"USD",volume:5}]}]}};
 assert.deepEqual(extractDailySales(payload,"7",a.asin,window,{contract:true}),[{date:"2026-12-11",units:8},{date:"2026-12-12",units:0},{date:"2026-12-17",units:5}]);
 assert.deepEqual(extractDailySales(payload,"7",a.asin,window),[]);
 const html=dailySalesChart({points:dailyDates(window).map((date,i)=>({date,units:[8,0,null,null,3,4,5][i]})),valid:5,total:7,days:7,window});
 assert.equal((html.match(/class="eo-daily-line"/g)||[]).length,2);assert.match(html,/2026-12-12 · 0 件/);assert.match(html,/缺失日期留空/);assert.match(html,/近7天销量趋势/);
});
test("Period switching reads and caches real daily sales, uses single-day fallback and refuses revoked ASINs",async()=>{
 const {sql,db}=fixture();sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'");
 const key=Buffer.alloc(32,4).toString("base64"),enc=await encryptConfig(key,[1,"c"],{address:"https://example.invalid",key:"test"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('daily-cred',1,'c',1,?,'masked','active')").run(enc);
 sql.prepare("INSERT INTO p02_data_preflight(owner_id,connection_id,tool_id,state,note,schema_json,checked_at) VALUES(1,'c','query_product_performance_asin_lists','ready','ok',?,unixepoch())").run(JSON.stringify(dailySchema));
 sql.prepare("INSERT INTO ic_capabilities(id,owner_id,connection_id,tool_id,metric_id,field_path,grain,unit,currency,status) VALUES('daily-units',1,'c','query_product_performance_asin_lists','sales.units','volume','store/asin/period','件','USD','verified')").run();
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01"},window={start:"2026-12-11",end:"2026-12-17"};
 let calls=[],fail=false;
 const open=async()=>({call:async(name,arg)=>{const p=arg.params;calls.push(p);assert.equal(name,"action");assert.deepEqual(p.search_value,[scope.asin]);if(fail)throw Error("timeout");
  if(p.date_view_type==="day")return {data:{list:dailyDates(window).slice(0,6).map((date,i)=>({asin:scope.asin,sid:"7",date,volume:i,currency_code:"USD"}))}};
  assert.equal(p.start_date,p.end_date);return {data:{list:[{asin:scope.asin,sid:"7",currency_code:"USD",volume:9}]}};
 }});
 const read=()=>loadP02DailySales(db,1,scope,window),refresh=(extra={})=>refreshP02DailySales(db,1,scope,window,key,{open,...extra});
 assert.equal((await read()).valid,0);
 assert.match(await refresh(),/7\/7 天/);assert.equal(calls.length,2);
 let d=await read();assert.deepEqual(d.points.map(p=>p.units),[0,1,2,3,4,5,9]);
 assert.match(await refresh(),/已取得/);assert.equal(calls.length,2);
 assert.equal((await loadP02DailySales(db,1,scope,{start:"2026-12-13",end:"2026-12-17"})).valid,5);
 assert.equal((await loadP02DailySales(db,2,scope,window)).valid,0);
 fail=true;assert.match(await refresh({force:true}),/保留历史覆盖/);assert.equal((await read()).valid,7);
 sql.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a1'");assert.equal((await read()).valid,0);
 assert.match(await refresh(),/授权待核实/);sql.close();
});

test("Daily refresh survives navigation, commits days incrementally, reports real status and reclaims expired leases",async()=>{
 const {sql,db}=fixture();
 const key=Buffer.alloc(32,5).toString("base64"),enc=await encryptConfig(key,[1,"c"],{address:"https://example.invalid",key:"test"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('daily-cred',1,'c',1,?,'masked','active')").run(enc);
 sql.prepare("INSERT INTO p02_data_preflight(owner_id,connection_id,tool_id,state,note,schema_json,checked_at) VALUES(1,'c','query_product_performance_asin_lists','ready','ok',?,unixepoch())").run(JSON.stringify(dailySchema));
 sql.prepare("INSERT INTO ic_capabilities(id,owner_id,connection_id,tool_id,metric_id,field_path,grain,unit,currency,status) VALUES('daily-units',1,'c','query_product_performance_asin_lists','sales.units','volume','store/asin/period','件','USD','verified')").run();
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",asin:"B000000001",sku:"sku1"},window={start:"2026-12-11",end:"2026-12-17"};
 sql.exec("INSERT INTO p02_daily_sales_refresh(owner_id,admission_id,generation,lease_until,lease_token,updated_at) SELECT owner_id,id,generation,unixepoch()-5,'expired',unixepoch()-105 FROM ic_product_admissions WHERE id='a1'");
 const read=()=>loadP02DailySales(db,1,scope,window);
 assert.match((await read()).note,/已超时/);
 let finishFallback,firstFallback;
 const waiting=new Promise(resolve=>{finishFallback=resolve}),entered=new Promise(resolve=>{firstFallback=resolve});
 let job,calls=0;
 const open=async()=>({call:async(_name,{params:p})=>{
  calls++;assert.equal(p.query_order_profit,false);
  const row={asin:scope.asin,sid:"7",currency_code:"USD",volume:12};
  if(p.date_view_type==="day")return {data:{list:[{...row,date:window.start}]}};
  firstFallback();await waiting;
  if(p.start_date==="2026-12-17")return {data:{list:[{...row,stat_date:"2026-12-10"}]}};
  if(p.start_date==="2026-12-16")throw Error("timeout");
  return {data:{list:[row]}};
 }});
 assert.match(await refreshP02DailySales(db,1,scope,window,key,{open,defer:p=>{job=p}}),/自动更新/);
 await entered;
 const mid=await read();assert.equal(mid.active,true);assert.equal(mid.valid,1);assert.equal(mid.points[0].units,12);
 const statusArgs={admission:"a1",sku:"sku1",...window};
 assert.equal((await readP02DailySalesStatus(db,1,statusArgs)).valid,1);
 assert.equal(await readP02DailySalesStatus(db,2,statusArgs),null);
 assert.equal(await readP02DailySalesStatus(db,1,{...statusArgs,sku:"sku2"}),null);
 assert.equal(await readP02DailySalesStatus(db,1,{...statusArgs,end:"2026-12-13"}),null);
 assert.match(await refreshP02DailySales(db,1,scope,window,key,{open}),/正在读取/);
 finishFallback();assert.match(await job,/5\/7 天/);
 const end=await read();assert.equal(end.active,false);assert.equal(end.valid,5);assert.match(end.note,/5\/7 天/);assert.equal(calls,7);
 assert.equal((await readP02DailySalesStatus(db,1,statusArgs)).active,false);
 assert.equal(end.points[5].units,null);assert.equal(end.points[6].units,null);
 assert.equal(sql.prepare("SELECT valid_objects FROM ic_runs WHERE feature_key='p02.daily_sales'").get().valid_objects,5);
 assert.match(dailySalesChart({...mid,days:7,window}),/1\/7 天/);
 sql.close();
});

test("Lingxing MCP concurrent calls keep their own JSON-RPC response IDs",async()=>{
 const {icMcpOpen}=await import("../src/integration_core.mjs");
 const original=globalThis.fetch;
 const json=(id,result)=>new Response(JSON.stringify({jsonrpc:"2.0",id,result}),{headers:{"content-type":"application/json"}});
 let releaseFirst,firstEntered;
 const gate=new Promise(resolve=>{releaseFirst=resolve}),entered=new Promise(resolve=>{firstEntered=resolve});
 try{
  globalThis.fetch=async(_url,options)=>{
   const msg=JSON.parse(options.body);
   if(msg.method==="initialize")return json(msg.id,{protocolVersion:"2025-03-26",capabilities:{tools:{}}});
   if(msg.method==="notifications/initialized")return new Response(null,{status:202});
   const date=msg.params.arguments.params.start_date;
   if(date==="2026-12-11"){firstEntered();await gate}
   return json(msg.id,{content:[{type:"text",text:JSON.stringify({date})}]});
  };
  const client=await icMcpOpen("https://example.invalid","key");
  const p1=client.call("action",{params:{start_date:"2026-12-11"}});
  await entered;
  const p2=await client.call("action",{params:{start_date:"2026-12-12"}});
  releaseFirst();assert.deepEqual(await p1,{date:"2026-12-11"});assert.deepEqual(p2,{date:"2026-12-12"});
 }finally{releaseFirst();globalThis.fetch=original}
});

import {trafficStructureCard} from "../src/p02_evidence_overview.mjs";
import {sifTrafficOverviewSummary} from "../src/p02_diagnosis.mjs";
const trafficApiFixture=asin=>({data:{asin,country:"US",isListingSearch:false,timePieceType:"latelyDay",timePieceValue:"30",total:{score:10000,name:"总流量",ratio:1},overview:{nf:{name:"自然流量",wholeName:"自然",score:4000,ratio:0.4},ad:{name:"广告流量",wholeName:"广告",score:6000,ratio:0.6}},ad:{sp:{name:"SP(常规)流量",score:3000,ratio:0.5},recSp:{name:"SP(推荐)流量",score:1800,ratio:0.3},sb:{name:"SB(常规)流量",score:1200,ratio:0.2}},recommend:{"Customers frequently viewed":{name:"Customers frequently viewed",score:1400,ratio:0.77777778},"Picks from Amazon Influencers":{name:"Picks from Amazon Influencers",score:400,ratio:0.22222222}}}});
test("Manual SIF traffic overview uses explicit child identity, period scores and channel composition, retains valid snapshot on failure",async()=>{
 const {db,sql}=fixture(),key=btoa("x".repeat(32)),calls=[];
 sql.exec("INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('s',1,'sif_mcp','SIF','enabled','connected','valid')");
 sql.exec("INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id) VALUES('st',1,'s','ops_get_listing_traffic_overview'),('old',1,'s','ops_get_asin_traffic_trend'),('sp',1,'s','market_get_asin_profile')");
 const sif=await encryptConfig(key,[1,"s"],{address:"https://mcp.sif.com/mcp",key:"sifmcp-test-only"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,status) VALUES('sv',1,'s',1,?,'active')").run(sif);
 let failure=false;
 const open=async()=>({call:async(name,args)=>{
  calls.push(name);assert.equal(name,"ops_get_listing_traffic_overview");assert.equal(args.asin,"B000000001");assert.equal(args.country,"US");assert.equal(args.isListingSearch,false);assert.equal(args.timePieceType,"latelyDay");assert.equal(args.timePieceValue,"30");
  if(failure)throw Error("timeout");
  return trafficApiFixture(args.asin);
 }});
 const start=await queueP02Analysis(db,1,"a1","product","traffic");
 await runP02DiagnosisTick(db,null,key,{open,dataRunId:start.id,owner:2,readyOnly:false});
 assert.equal(calls.length,0);
 await runP02DiagnosisTick(db,null,key,{open,dataRunId:start.id,owner:1,readyOnly:false});
 assert.deepEqual(calls,["ops_get_listing_traffic_overview"]);
 assert.equal((await readP02DataRefreshStatus(db,1,start.id)).state,"complete");
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",asin:"B000000001",sku:"sku1",parentAsin:"B0PARENT01",marketplaceId:"ATVPDKIKX0DER"};
 const basis=await loadP02OverviewBasis(db,1,scope,{parentAsin:scope.parentAsin});
 const got=basis.product.rows[0].evidence.find(e=>e.id.endsWith(":SIF_TRAFFIC_OVERVIEW"));
 const html=trafficStructureCard({observation:got});
 assert.match(html,/总流量得分/);assert.match(html,/10,000/);assert.match(html,/广告流量主导/);assert.match(html,/40\.0%/);assert.match(html,/60\.0%/);
 assert.match(html,/SP\(常规\)流量/);assert.match(html,/SP\(推荐\)流量/);assert.match(html,/SB\(常规\)流量/);assert.match(html,/Picks from Amazon Influencers/);assert.match(html,/不是实际访问人数或点击数/);
 assert.match(html,/3,000/);assert.match(html,/77\.8%/);assert.match(html,/占SP\(推荐\)流量得分/);
 failure=true;
 const retry=await queueP02Analysis(db,1,"a1","product","traffic");
 await runP02DiagnosisTick(db,null,key,{open,dataRunId:retry.id,owner:1,readyOnly:false});
 const status=await readP02DataRefreshStatus(db,1,retry.id);
 assert.equal(status.state,"failed");assert.match(status.note,/超时/);
 const retained=await loadP02OverviewBasis(db,1,scope,{parentAsin:scope.parentAsin});
 assert.deepEqual(retained.product.rows[0].evidence.find(e=>e.id.endsWith(":SIF_TRAFFIC_OVERVIEW")),got);
 assert.equal(sql.prepare("SELECT count(*) n FROM p02_analysis_documents").get().n,0);
 sql.close();
});
test("Traffic overview respects provider ratios, dynamic channels, zeros, missing data and exact ASIN scope",()=>{
 const asin="B000000001",d=trafficApiFixture(asin).data;
 assert.equal(sifTrafficOverviewSummary({data:{...d,asin:"B000000002"}},asin),null);
 assert.equal(sifTrafficOverviewSummary({data:{...d,isListingSearch:true}},asin),null);
 assert.equal(sifTrafficOverviewSummary({data:{...d,timePieceValue:"7"}},asin),null);
 const partial=sifTrafficOverviewSummary({data:{asin,total:0,overview:{nf:{name:"自然流量",score:0,ratio:0}},ad:{sp:{name:"SP(常规)流量",score:50,ratio:0.4},bad:{name:"未知",score:null,ratio:120}},recommend:{"custom":{name:"动态推荐来源",score:5,ratio:null}}}},asin);
 assert.equal(partial.total,0);assert.equal(partial.ad.length,1);assert.equal(partial.recommend[0].ratio,null);
 const html=trafficStructureCard({observation:partial});
 assert.match(html,/0\.0%/);assert.match(html,/40\.0%/);assert.match(html,/灰色：未覆盖比例/);assert.match(html,/动态推荐来源/);assert.doesNotMatch(html,/100\.0%/);
 assert.match(trafficStructureCard({observation:{total:20,overview:[],ad:[],recommend:[]}}),/SIF 未返回此组渠道数据/);
 assert.match(trafficStructureCard({observation:{total:36425.94,overview:[],ad:[{name:"SBV",score:0.34532773,ratio:0.00001291}],recommend:[]}}),/0\.0013%/);
 assert.match(trafficStructureCard({refresh:{state:"failed",note:"SIF请求超时"}}),/SIF请求超时/);
 assert.match(trafficStructureCard({legacyObservation:{values:{totalScore:{"近30天":{mean:1214.2}}}}}),/历史趋势参考.*非本卡片期间总分/);
});

test("Market share card follows the requested visual hierarchy and preserves true sample values",()=>{
 const href=path=>path+"?series_days=7",share={month:"2026-11",share:18.6,previous:15.4,change:3.2,valid:20,total:21,rank:3,ties:0,label:"样本头部",leaderShare:26.8,own:186,sampleUnits:1000,points:[{month:"2026-10",share:15.4},{month:"2026-11",share:18.6}]};
 const card=(overrides={})=>marketShareCard({benchmark:{share:{...share,...overrides}},href});
 const html=card();
 assert.match(html,/eo-share-card[^>]*id="eo-market-share"/);
 assert.match(html,/eo-share-badge head">样本头部/);
 assert.match(html,/eo-share-value">18.6%/);
 assert.match(html,/eo-share-direction up">↑ 3.2 个百分点/);
 assert.match(html,/eo-share-bar" role="img" aria-label="自身 18.6%，其他有效竞品 81.4%"><span style="width:18.60000%"><\/span>/);
 assert.match(html,/eo-share-legend"><span>自身 18.6%<\/span><span>其他竞品 81.4%/);
 assert.match(html,/当前样本排名<\/span><strong>第 3 \/ 21 位/);
 assert.match(html,/头部产品份额<\/span><strong>26.8%/);
 assert.match(html,/市场占有率较上月提升/);
 assert.match(html,/有效直接竞品 20\/21/);
 assert.ok(html.indexOf("eo-share-month")<html.indexOf("eo-share-main"));
 assert.ok(html.indexOf("eo-share-main")<html.indexOf("eo-share-bar"));
 assert.ok(html.indexOf("eo-share-bar")<html.indexOf("eo-share-metrics"));
 assert.match(html,/update_child_market_share/);
 assert.match(card({share:2.45,change:null,rank:12,valid:36,total:43,ties:1,label:"样本中游",leaderShare:11.04}),/eo-share-badge middle">样本中游/);
 assert.match(card({change:-3.2}),/eo-share-direction down">↓ 3.2 个百分点/);
 assert.match(card({change:0}),/eo-share-direction steady">份额持平/);
 assert.match(card({share:0}),/width:0.00000%/);
 const missing=card({share:null,change:null,rank:null,leaderShare:null,label:"占有水平待判定"});
 assert.match(missing,/eo-share-value missing">待获取/);
 assert.doesNotMatch(missing,/eo-share-bar|18.6%|26.8%/);
});

import {extractP02Conversion,loadP02Conversion,refreshP02Conversion} from "../src/p02_diagnosis.mjs";
import {conversionCard,advertisingPerformanceCard,advertisingMetrics} from "../src/p02_evidence_overview.mjs";
test("Conversion derives separate overall and advertising rates from exact aggregate counts, never browser sessions or missing values",()=>{
 const w={start:"2026-12-11",end:"2026-12-17"},r={asin:"B000000001",sid:"7",sessions:100,sessions_total:200,order_items:20,volume:30,clicks:50,ad_order_quantity:5,impressions:1000};
 const read=row=>extractP02Conversion({data:{list:[row]}},7,r.asin,w);
 assert.deepEqual(read(r),{sessions:200,orders:20,units:30,clicks:50,adOrders:5,impressions:1000,cvr:.1,unitCvr:.15,adCvr:.1,ctr:.05,advertising:{currency:null,spend:null,sales:null,totalSales:null}});
 assert.equal(read({...r,sessions_total:null}).cvr,null);assert.equal(read({...r,sessions_total:0}).cvr,null);assert.equal(read({...r,order_items:0}).cvr,0);assert.equal(read({...r,clicks:0}).adCvr,null);
 assert.equal(read({...r,sid:"8"}),null);assert.equal(read({...r,sids:["7","8"]}),null);assert.equal(read({...r,asin:"B000000002"}),null);assert.equal(read({...r,date:w.start}),null);assert.equal(read({...r,startDate:"2026-12-10"}),null);
 const html=conversionCard({data:{admissionId:"a1",current:read(r),previous:{cvr:.08,adCvr:.12},window:w},sku:"sku1"});
 assert.match(html,/商品整体转化率/);assert.match(html,/广告转化率/);assert.match(html,/10.00%/);assert.match(html,/\+2.00 个百分点/);assert.match(html,/-2.00 个百分点/);assert.match(html,/\/products\/conversion-refresh/);
});
test("Advertising performance uses exact scoped Lingxing spend, ad sales and total sales; no false zeros or currency assumptions",()=>{
 const w={start:"2026-12-11",end:"2026-12-17"},r={asin:"B000000001",sid:"7",currency:"USD",amount:"1000",spend:"200",ad_sales_amount:"500",clicks:100,ad_order_quantity:20,impressions:5000};
 const read=row=>extractP02Conversion({data:{list:[row]}},7,r.asin,w);
 const current=read(r),previous=read({...r,spend:250,ad_sales_amount:500}),m=advertisingMetrics(current);
 assert.deepEqual(m,{currency:"USD",spend:200,sales:500,totalSales:1000,clicks:100,orders:20,impressions:5000,acos:.4,roas:2.5,tacos:.2,cpc:2,cpa:10,ctr:.02,cvr:.2});
 assert.equal(advertisingMetrics(read({...r,ad_sales_amount:0})).acos,null);
 assert.equal(advertisingMetrics(read({...r,spend:null,ad_spend:100})).acos,null);
 assert.equal(advertisingMetrics(read({...r,currency:"EUR"})).cpc,null);
 assert.equal(advertisingMetrics(read({...r,currency_code:"EUR"})).roas,null);
 assert.equal(advertisingMetrics(read({...r,amount:""})).tacos,null);
 assert.equal(advertisingMetrics(read({...r,spend:"-1"})).cpa,null);
 const html=advertisingPerformanceCard({data:{admissionId:"a1",current,previous,window:w},sku:"sku1"});
 assert.match(html,/广告投入产出效率提升/);assert.match(html,/40.00%/);assert.match(html,/2.5×/);assert.match(html,/-10.00 个百分点/);assert.match(html,/更新广告表现/);assert.match(html,/name="panel" value="advertising"/);assert.match(html,/eo-ad-performance/);
 const partial=advertisingPerformanceCard({data:{current:{clicks:10,adOrders:1,impressions:200},window:w}});
 assert.match(partial,/广告金额未返回/);assert.doesNotMatch(partial,/广告花费，广告销售额为 0/);
});
test("Conversion refresh is scoped, compares adjacent periods, preserves snapshots on failure and refuses revoked permissions",async()=>{
 const {db,sql}=fixture(),key=Buffer.alloc(32,4).toString("base64"),enc=await encryptConfig(key,[1,"c"],{address:"https://example.invalid",key:"test"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('conversion-cred',1,'c',1,?,'masked','active')").run(enc);
 sql.prepare("INSERT INTO p02_data_preflight(owner_id,connection_id,tool_id,state,note,schema_json,checked_at) VALUES(1,'c','query_product_performance_asin_lists','ready','ok',?,unixepoch())").run(JSON.stringify(dailySchema));
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",asin:"B000000001",sku:"sku1"},window={start:"2026-12-11",end:"2026-12-17"},request={admission:"a1",sku:scope.sku,...window},calls=[];let fail=false;
 const open=async()=>({call:async(name,{params:p})=>{calls.push(p);assert.equal(name,"action");assert.equal(p.query_order_profit,false);assert.equal(p.date_view_order_type,0);assert.deepEqual(p.search_value,[scope.asin]);if(fail)throw Error("timeout");return {data:{list:[{asin:scope.asin,sid:"7",sessions_total:100,order_items:p.start_date===window.start?12:9,clicks:10,ad_order_quantity:1,currency:"USD",spend:"20.50",ad_sales_amount:"50.00",amount:"90.00",impressions:200}]}}}});
 const refresh=()=>refreshP02Conversion(db,1,request,key,{open,now:new Date("2026-12-19T12:00:00Z")});
 assert.equal((await loadP02Conversion(db,1,scope,window)).admissionId,"a1");
 const a=await refresh();assert.equal(a.data.current.cvr,.12);assert.equal(a.data.previous.cvr,.09);assert.equal(advertisingMetrics(a.data.current).acos,.41);assert.deepEqual(calls.map(x=>[x.start_date,x.end_date]),[["2026-12-11","2026-12-17"],["2026-12-04","2026-12-10"]]);
 const before=calls.length,cached=await refreshP02Conversion(db,1,{...request,includeMarket:false},key,{open,now:new Date("2026-12-19T12:00:00Z"),force:false});assert.equal(cached.data.current.cvr,.12);assert.equal(calls.length,before);assert.equal(cached.data.currentAt,a.data.currentAt);
 fail=true;const b=await refresh();assert.equal(b.data.current.cvr,.12);assert.equal(advertisingMetrics(b.data.current).acos,.41);assert.match(b.data.note,/保留/);
 assert.equal((await loadP02Conversion(db,2,scope,window)).admissionId,undefined);
 sql.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a1'");assert.equal(await refresh(),null);assert.equal((await loadP02Conversion(db,1,scope,window)).admissionId,undefined);sql.close();
});

import {computeP02MarketConversion} from "../src/p02_diagnosis.mjs";
test("Market conversion benchmark uses only one complete week of verified click CVR and same-week click weights",()=>{
 const window={start:"2026-11-18",end:"2026-12-17"};
 const row=(keyword,rate,clicks,period="2026-11-29",extra={})=>({keyword,returned_keyword:keyword,fetched:1,period,clicks,dates:JSON.stringify([period]),rates:JSON.stringify([rate]),...extra});
 const rows=[row("a",.1,100),row("b",.2,300),row("c",0,100),row("d",.9,900,"2026-11-22")];
 const m=computeP02MarketConversion(rows,window);
 assert.equal(m.rate,.14);assert.equal(m.clicks,500);assert.equal(m.valid,3);assert.equal(m.total,4);assert.equal(m.adequate,false);assert.deepEqual(m.window,{start:"2026-11-29",end:"2026-12-05"});
 assert.equal(computeP02MarketConversion(rows.slice(0,3),window).adequate,true);
 const bad=computeP02MarketConversion([row("a",null,100),row("b",.8,0),row("c",.9,100,"2026-12-13"),row("d",.2,10,"2026-11-29",{returned_keyword:"wrong"}),row("e",1.2,5),row("f",.2,10,"2026-11-29",{country:"JP"})],window);
 assert.equal(bad.rate,null);assert.equal(bad.valid,0);
 const past=computeP02MarketConversion(rows.slice(0,3),{start:"2026-12-11",end:"2026-12-17"});assert.equal(past.within,false);assert.equal(past.recent,true);
});
test("Market comparison shares only the admitted parent keyword scope and fetches same-week self metrics without SIF calls",async()=>{
 const {db,sql}=fixture(),key=Buffer.alloc(32,4).toString("base64"),enc=await encryptConfig(key,[1,"c"],{address:"https://example.invalid",key:"test"});
 sql.exec("UPDATE ic_discovered_products SET parent_asin='B0PARENT01'");
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('market-conversion-cred',1,'c',1,?,'masked','active')").run(enc);
 sql.prepare("INSERT INTO p02_data_preflight(owner_id,connection_id,tool_id,state,note,schema_json,checked_at) VALUES(1,'c','query_product_performance_asin_lists','ready','ok',?,unixepoch())").run(JSON.stringify(dailySchema));
 const kw=sql.prepare("INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,value,archived) VALUES(?,1,'MCP','customer',?,'ATVPDKIKX0DER',?,'',?,?,?,?)");
 const values=sql.prepare("INSERT INTO kw_tool_values(owner_id,keyword_id,tool,fields,fetched,state) VALUES(1,?,'market_assess_keyword_promotion',?,unixepoch(),'已获取')");
 function add(id,word,rate,clicks,store="7",asin="B0PARENT01",archived=0){
  kw.run(id,store,asin,word,word,"unverified",archived);
  values.run(id,JSON.stringify({keyword:word,"weekly_data.dates":["2026-11-29"],"weekly_data.click_cvr":[rate],"supporting_signals.ctr_data_period":"2026-11-29","supporting_signals.clicks_week":clicks,currency:"USD"}));
 }
 add("mc1","one",.1,100);add("mc2","two",.2,300);add("mc3","three",0,100);add("other","foreign",.9,900,"8");add("old","archived",.9,900,"7","B0PARENT01",1);add("child","other child",.9,900,"7","B000000002");
 const scope={connectionName:"MCP",customerId:"customer",storeId:"7",asin:"B000000001",sku:"sku1"},window={start:"2026-11-18",end:"2026-12-17"},request={admission:"a1",sku:scope.sku,...window},calls=[];let fail=false;
 const open=async()=>({call:async(name,{toolId,params:p})=>{assert.equal(toolId,"query_product_performance_asin_lists");assert.equal(name,"action");calls.push([p.start_date,p.end_date]);if(fail)throw Error("timeout");return {data:{list:[{asin:scope.asin,sid:"7",sessions_total:100,order_items:p.start_date==="2026-11-29"?16:12,clicks:100,ad_order_quantity:10}]}}}});
 let d=await loadP02Conversion(db,1,scope,window);assert.equal(d.market.rate,.14);assert.equal(d.market.valid,3);assert.equal(d.market.total,3);assert.equal(d.market.sameWeekAt,0);
 const first=await refreshP02Conversion(db,1,request,key,{open,now:new Date("2026-12-19T12:00:00Z")});
 assert.deepEqual(calls,[["2026-11-18","2026-12-17"],["2026-10-19","2026-11-17"],["2026-11-29","2026-12-05"]]);
 assert.equal(first.data.market.sameWeek.cvr,.16);assert.equal(first.data.market.sameWeek.adCvr,.1);assert.equal(first.data.current.cvr,.12);
 const html=conversionCard({data:first.data,sku:scope.sku});assert.match(html,/市场转化率对比/);assert.match(html,/同一统计周数值对照/);assert.match(html,/14.00%/);assert.match(html,/16.00%/);assert.match(html,/\+2.00 个百分点/);assert.match(html,/−4.00 个百分点/);assert.doesNotMatch(html,/foreign|archived|other child/);
 fail=true;const retry=await refreshP02Conversion(db,1,request,key,{open,now:new Date("2026-12-19T12:00:00Z")});assert.equal(retry.data.market.sameWeek.cvr,.16);
 sql.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a1'");assert.equal((await loadP02Conversion(db,1,scope,window)).market,undefined);
 sql.close();
});
