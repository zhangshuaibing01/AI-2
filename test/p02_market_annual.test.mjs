import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readdirSync,readFileSync} from "node:fs";
import {annualWindow,normalizeMonthlyKeywords,normalizeMonthlySales,judgeCompetition,refreshAnnualMarket,loadAnnualMarket} from "../src/p02_market_annual.mjs";
import {encryptConfig} from "../src/integration_core.mjs";
import {loadParentKeywords,parentKeywordScope} from "../src/p05_parent_keywords.mjs";
import {renderP02EvidenceOverview,capacityChart} from "../src/p02_evidence_overview.mjs";

const now=new Date("2026-12-19T12:00:00Z"),window=annualWindow("rolling",now);
const scope={connectionName:"lingxing",customerId:"cust",storeId:"store",marketplaceId:"ATVPDKIKX0DER",asin:"B0CHILD001",sku:"first"};
const product={asin:scope.asin,parentAsin:"B0PARENT01",sku:scope.sku,storeId:scope.storeId};
const dates=window.months.map(m=>m+"-01");
const volumes=Array(12).fill(100);
test("P02 full year uses completed calendar months; current calendar year keeps future months blank",()=>{
 assert.deepEqual([window.months[0],window.months[11]],["2025-12","2026-11"]);
 const calendar=annualWindow("2026",now);
 assert.deepEqual([calendar.months[0],calendar.months[11]],["2026-01","2026-12"]);
 assert.equal(calendar.last,"2026-11");
 assert.equal(annualWindow("invalid",now).choice,"rolling");
});
test("monthly SIF normalizers align dates and reject tiers, mismatch, duplicate, unknown parent and uncollected periods",()=>{
 const k=normalizeMonthlyKeywords({country:"US",granularity:"month",keywords:[{keyword:"steel cup",dates,volumes:[null,0,...volumes.slice(2)],ranks:[1,0,...volumes.slice(2)]}]},["Steel cup"]);
 assert.equal(k.get("steel cup")["2025-12"],undefined);
 assert.equal(k.get("steel cup")["2026-01"],undefined);
 assert.equal(k.get("steel cup")["2026-02"],100);
 assert.equal(normalizeMonthlyKeywords({granularity:"week",keywords:[{keyword:"steel cup",dates,volumes}]},["steel cup"]).size,0);
 const row={asin:"B000000001",boughtHistoryDates:dates,boughtHistory:[null,"500+",...volumes.slice(2)],boughtInPastMonth:"5000+",pasinBoughtHistory:Array(12).fill(999)};
 const sales=normalizeMonthlySales({asins:[row]},["B000000001","B000000002"]);
 assert.equal(sales.size,1);assert.equal(sales.get(row.asin)["2025-12"],undefined);assert.equal(sales.get(row.asin)["2026-01"],undefined);assert.equal(sales.get(row.asin)["2026-02"],100);
 assert.equal(normalizeMonthlySales({asins:[row,row]},[row.asin]).size,0);
 assert.equal(normalizeMonthlySales({asins:[row]},["B000000002"],["B000000002"]).size,0);
 const linked={...row,pasin:"B000000002"};
 assert.equal(normalizeMonthlySales({asins:[linked]},["B000000002"],["B000000002"]).get("B000000002")["2026-02"],999);
 assert.equal(normalizeMonthlySales({asins:[linked,{...linked,asin:"B000000003",pasinBoughtHistory:volumes}]},["B000000002"],["B000000002"]).size,0);
});
test("competition judgment uses evidence and adequate coverage, not competitor count or tiers",()=>{
 const records=Array.from({length:8},(_,i)=>({id:String(i),values:{"2026-11":i<3?1000:50}}));
 const profiles=new Map(records.map(r=>[r.id,{price:20,reviews:700,brand:"brand"}]));
 const c=judgeCompetition(records,profiles,"2026-11");
 assert.equal(c.label,"竞争压力高");assert.equal(c.structure,"头部集中");assert.ok(c.top3>.9);
 assert.equal(judgeCompetition(records.map((r,i)=>i<4?r:{...r,values:{}}),profiles,"2026-11").label,"待判定");
 assert.equal(judgeCompetition(records,new Map(),"2026-11").label,"待判定");
});
test("manual update retrieves real monthly tools, scopes by parent, preserves evidence and skips duplicate charge; full year is fixed cohort",async()=>{
 const sql=new DatabaseSync(":memory:");
 for(const f of readdirSync(new URL("../migrations/",import.meta.url)).filter(f=>f.endsWith(".sql")).sort()){
  sql.exec(readFileSync(new URL("../migrations/"+f,import.meta.url),"utf8"));if(f.startsWith("0001"))sql.exec("INSERT INTO admin(id) VALUES(1)");
 }
 const db={prepare(q){return{bind(...a){const s=sql.prepare(q);return{all(){return{results:s.all(...a)}},first(){return s.get(...a)},run(){return{meta:s.run(...a)}}}}}},batch(w){return w.map(x=>x.run())}};
 sql.exec("INSERT INTO ic_apps(id,owner_id,name,software_type) VALUES('app',1,'SIF','sif_mcp'); INSERT INTO ic_connections(id,owner_id,app_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('sif',1,'app','sif_mcp','SIF','enabled','connected','valid'); INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type) VALUES('t1',1,'sif','market_get_keyword_history','read'),('t2',1,'sif','ops_get_asin_sales_list','read');");
 const master=Buffer.alloc(32,3).toString("base64");
 const sealed=await encryptConfig(master,[1,"sif"],{address:"https://mcp.sif.com/mcp",key:"sifmcp_test_not_real"});
 sql.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('cred',1,'sif',1,?,'masked','active')").run(sealed);
 const kw=sql.prepare("INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,value) VALUES(?,1,'lingxing','cust',?,'ATVPDKIKX0DER','B0PARENT01','',?,?,?)");
 kw.run("k1","store","steel cup","steel cup","core");kw.run("k2","store","insulated cup","insulated cup","normal");kw.run("k-other","other","other","other","core");
 const comp=sql.prepare("INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,category,watch_level,monitor_status) VALUES(?,1,'lingxing','cust',?,'ATVPDKIKX0DER','B0PARENT01','',?,'direct','normal','active')");
 for(let i=1;i<=8;i++){comp.run("c"+i,"store","B00000000"+i);sql.prepare("INSERT INTO market_competitor_snapshots(competitor_id,owner_id,profile_json,status) VALUES(?,1,?,'success')").run("c"+i,JSON.stringify({brand:"brand",price:20,reviews:700}))}
 comp.run("other","other","B000000009");
 let calls=[],fail=false;
 const open=async()=>({call:async(name,args)=>{
  calls.push([name,args]);if(name==="query_quota")return {remainingTotal:100};
  if(fail)throw Error("timeout");
  if(name==="market_get_keyword_history"){assert.equal(args.granularity,"month");assert.deepEqual(args.keywords,["steel cup"]);return {country:"US",granularity:"month",keywords:[{keyword:"steel cup",dates,volumes}]}}
  assert.equal(name,"ops_get_asin_sales_list");assert.equal(args.asins.length,8);assert.ok(!args.asins.includes("B000000009"));return {country:"US",asins:args.asins.map((asin,i)=>({asin,boughtHistoryDates:dates,boughtHistory:Array(12).fill(i<3?1000:50),boughtInPastMonth:"5000+"}))};
 }});
 const run=kind=>refreshAnnualMarket({db,owner:1,scope,product,master,kind,open,now});
 assert.match(await run("keywords"),/1\/1/);assert.match(await run("sales"),/8\/8/);
 assert.equal(calls.filter(c=>c[0]==="query_quota").length,2);
 assert.equal(sql.prepare("SELECT count(*) n FROM market_competitor_sales_history").get().n,8);
 const keywords=await loadParentKeywords(db,1,parentKeywordScope(scope,product));
 const competitors=sql.prepare("SELECT * FROM market_competitors WHERE store_id='store'").all();
 const get=opts=>loadAnnualMarket({db,owner:1,scope,product,keywords,competitors,observations:[],window,...opts});
 let a=await get(); assert.equal(a.trend.total,1200);assert.equal(a.trend.points.length,12);assert.equal(a.capacity.total,39000);assert.equal(a.capacity.points[0].value,3250);assert.equal(a.competition.label,"竞争压力高");
 const basis={parentSelected:false,parentAsin:product.parentAsin,admissionId:"a",parent:{members:[],rows:[]},product:{members:[{}],rows:[]}};
 const html=await renderP02EvidenceOverview({db,owner:1,scope,product,basis,productHref:(p,path,params={})=>path+"?"+new URLSearchParams({store:p.storeId,asin:p.asin,sku:p.sku,...params}),marketYear:"2026"});
 assert.match(html,/全年月度搜索量趋势/);assert.match(html,/逐月销量预估/);assert.match(html,/name="action" value="annual_market_sales"/);assert.match(html,/12月/);
 assert.match(html,/annual_market_competition/);
 assert.match(html,/逐月销量预估柱状图/);
 assert.match(html,/class="eo-capacity-bar" style="--bar-height:100.000%"/);
 assert.match(html,/update_child_performance/);
 assert.match(html,/update_child_traffic/);
 assert.match(html,/update_child_reviews/);assert.match(html,/update_child_price_competitiveness/);
 assert.match(html,/Listing 专项待接入/);
 assert.match(html,/id="eo-ad-performance"/);assert.doesNotMatch(html,/手动录入 \/ 更新/);
 const chart=capacityChart({totalCount:1,points:[{month:"2026-01",value:0,count:1},{month:"2026-02",value:20,count:1},{month:"2026-03",value:null,count:0},{month:"2026-04",value:null,count:0,future:true}]});
 assert.equal((chart.match(/class="eo-capacity-bar/g)||[]).length,2);
 assert.match(chart,/eo-capacity-bar zero/);
 assert.match(chart,/--bar-height:100.000%/);
 assert.match(chart,/缺少数据/);assert.match(chart,/本月未结束/);
 const before=calls.length;
 // Test clock and SQL clock need explicit matching timestamps for duplicate policy.
 sql.exec("UPDATE market_competitor_sales_history SET attempted_at="+Math.floor(now.getTime()/1000));
 assert.match(await run("sales"),/今日已尝试/);assert.equal(calls.length,before);
 fail=true;sql.exec("UPDATE market_competitor_sales_history SET attempted_at=0");assert.match(await run("sales"),/0\/8/);
 assert.equal((await get()).capacity.total,39000);
 // One ASIN only partially collected: fixed cohort excludes it rather than summing incomplete values.
 sql.prepare("UPDATE market_competitor_sales_history SET history_json=? WHERE competitor_id='c8'").run(JSON.stringify({"2026-11":50}));
 a=await get();assert.equal(a.capacity.complete,7);assert.equal(a.capacity.total,38400);
 assert.equal((await get({window:annualWindow("2026",now)})).capacity.total,null);
 sql.close();
});
