import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {pricePosition,loadPriceCompetitiveness,refreshPriceCompetitiveness} from "../src/p02_price_competitiveness.mjs";
import {priceCompetitionCard} from "../src/p02_evidence_overview.mjs";
const now=new Date("2026-12-19T08:00:00Z"),at=now.getTime()/1000;
const records=[10,20,25,30,40].map((price,i)=>({id:"c"+i,asin:"B00000000"+i,price,at}));
const get=(own,more={})=>pricePosition({own,ownAt:at,records,now,...more});
test("direct sample price range, quartiles, low-price rank, tied prices and premium judgement",()=>{
 const a=get(20);assert.equal(a.label,"价格有优势");assert.equal(a.rank,2);assert.equal(a.ties,1);assert.equal(a.median,25);assert.ok(Math.abs(a.gap+20)<1e-9);assert.equal(a.p25,20);assert.equal(a.p75,30);
 assert.equal(get(29.98).label,"价格偏高");assert.equal(get(25).label,"价格接近主流");
 assert.equal(get(8).position,"低于样本最低价");assert.equal(get(60).position,"高于样本最高价");
 assert.equal(get(25,{total:7}).label,"待判断");
 assert.equal(get(20,{ownAt:at-49*3600}).own,null);
 assert.equal(get(20,{records:records.map(r=>({...r,at:at-49*3600}))}).valid,0);
 assert.equal(get(0).own,null);
 assert.equal(get(25,{records:[],total:0}).note,"请先在竞品库录入直接竞品 ASIN。");
});
test("price tile emphasizes price position and comparison, not bare Listing price",()=>{
 const html=priceCompetitionCard({data:get(29.98),listingPrice:{value:"29.98",unit:"币种待核实"},href:p=>p});
 assert.match(html,/id="eo-price-competitiveness"/);assert.match(html,/价格偏高/);assert.match(html,/竞品中位价/);assert.match(html,/第 4 \/ 6 位/);assert.match(html,/\+19\.9%/);
 assert.match(html,/竞品价格分布/);assert.match(html,/单独展示，不混入排名/);assert.match(html,/update_child_price_competitiveness/);
 assert.match(priceCompetitionCard({data:get(25,{records:[],total:0}),href:p=>p}),/请先在竞品库录入/);
 assert.match(priceCompetitionCard({data:get(24.99),href:p=>p}),/-0\.04%/);
});
const scope={connectionName:"MCP",customerId:"cust",storeId:"7",marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",sku:"SKU"};
const product={asin:scope.asin,parentAsin:"B0PARENT01",sku:scope.sku};
const member={id:"a",generation:1,asin:scope.asin,store_id:"7",customer_id:"cust",connection_name:"MCP",connection_id:"lx"};
function fixture(){
 const sql=new DatabaseSync(":memory:");for(const name of ["0001_admin.sql","0012_p04_market_competition.sql","0017_p12_integration_center.sql","0031_p12_sif_mcp.sql","0033_p04_competitor_snapshot.sql","0043_p02_price_quotes.sql"])sql.exec(readFileSync(new URL("../migrations/"+name,import.meta.url),"utf8"));
 const db={prepare(q){return{bind(...a){const s=sql.prepare(q);return{all(){return{results:s.all(...a)}},first(){return s.get(...a)},run(){return{meta:s.run(...a)}}}}}}};
 sql.exec("INSERT INTO admin(id) VALUES(1); INSERT INTO ic_connections(id,owner_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('lx',1,'lingxing_mcp','MCP','enabled','connected','valid'),('sif',1,'sif_mcp','SIF','enabled','connected','valid'); INSERT INTO ic_stores(id,owner_id,customer_id,connection_id,store_key,name,marketplace_id,auth_status,mapping_status) VALUES('st',1,'cust','lx','7','US','ATVPDKIKX0DER','valid','verified'); INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_key,marketplace_id,asin,parent_asin,identity_type,identity_verified,mapping_status) VALUES('d',1,'lx','i','cust','7','ATVPDKIKX0DER','B000000001','B0PARENT01','child',1,'verified'); INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,connection_name,customer_id,store_id,asin,status,ops_enabled,identity_verified,generation) VALUES('a',1,'i','d','lx','MCP','cust','7','B000000001','completed',1,1,1); INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type) VALUES('t',1,'sif','market_get_asin_profile','unknown')");
 const ins=sql.prepare("INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,category,watch_level,monitor_status) VALUES(?,1,'MCP','cust',?,'ATVPDKIKX0DER','B0PARENT01','',?,?, 'normal',?)");
 for(let i=0;i<5;i++){const id="c"+i,asin="B10000000"+i;ins.run(id,"7",asin,"direct","active");sql.prepare("INSERT INTO market_competitor_snapshots(competitor_id,owner_id,profile_json,fetched_at,attempted_at,status) VALUES(?,1,?,?,?,'success')").run(id,JSON.stringify({price:records[i].price}),i===4?at-49*3600:at,i===4?at-49*3600:at);}
 ins.run("outside","8","B200000001","direct","active");ins.run("paused","7","B200000002","direct","paused");ins.run("target","7","B200000003","target","active");ins.run("own","7",scope.asin,"direct","active");
 return {db,sql};
}
test("SIF refresh exact child ASIN and stale direct peers only; cached data, quota, failure and authorization",async()=>{
 const {db,sql}=fixture();let calls=[],mode="good";
 const open=async()=>({call:async(name,args)=>{calls.push([name,args]);if(name==="query_quota")return {remainingTotal:mode==="low"?1:100};if(mode==="fail")throw Error("fail");return {country:"US",list:[{asin:scope.asin,price:29.98},{asin:"B100000004",price:40},{asin:"B200000001",price:1}]};}});
 const credentials=async()=>({address:"https://mcp.sif.com/mcp",key:"sifmcp_test_not_real"});
 const load=opts=>loadPriceCompetitiveness({db,owner:1,scope,product,member,now,...opts});
 const refresh=opts=>refreshPriceCompetitiveness({db,owner:1,scope,product,member,master:"m",open,credentials,now,...opts});
 let p=await load();assert.equal(p.total,5);assert.equal(p.valid,4);assert.equal(p.own,null);
 mode="low";assert.match(await refresh(),/额度不足/);assert.equal(calls.length,1);
 calls=[];mode="good";assert.match(await refresh(),/自身：已更新/);
 assert.deepEqual(calls[1][1].asins,[scope.asin,"B100000004"]);assert.equal(calls[1][1].country,"US");
 p=await load();assert.equal(p.total,5);assert.equal(p.valid,5);assert.equal(p.own,29.98);assert.equal(p.rank,4);assert.equal(p.label,"价格偏高");
 assert.equal(sql.prepare("SELECT count(*) n FROM p02_price_quotes").get().n,2);
 const before=calls.length;assert.match(await refresh(),/1分钟/);assert.equal(calls.length,before);
 mode="fail";assert.match(await refresh({now:new Date(now.getTime()+120000)}),/保留上次/);assert.equal((await load()).own,29.98);
 assert.equal(sql.prepare("SELECT price FROM p02_price_quotes WHERE subject_type='self'").get().price,29.98);
 sql.exec("UPDATE ic_product_admissions SET ops_enabled=0 WHERE id='a'");
 assert.match(await refresh({now:new Date(now.getTime()+240000)}),/授权待核实/);
 sql.close();
});
