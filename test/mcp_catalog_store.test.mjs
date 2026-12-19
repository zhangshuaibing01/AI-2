import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {loadCatalogSnapshot,catalogHash} from "../src/mcp_catalog_store.mjs";
function setup(){
 const db=new DatabaseSync(":memory:");
 db.exec("CREATE TABLE admin(id INTEGER PRIMARY KEY); INSERT INTO admin VALUES(1),(2); CREATE TABLE market_competitor_snapshots(competitor_id TEXT PRIMARY KEY,owner_id INTEGER,profile_json TEXT,fetched_at INTEGER,attempted_at INTEGER); CREATE TABLE kw_parent_market_snapshots(keyword_id TEXT PRIMARY KEY,owner_id INTEGER,metrics_json TEXT,fetched_at INTEGER); CREATE TABLE w05_mcp_snapshots(owner_id INTEGER,connection_id TEXT,customer_id TEXT,store_id TEXT,marketplace_id TEXT,asin TEXT,sku TEXT,listing_json TEXT,listing_at INTEGER,fees_json TEXT,fees_at INTEGER);");
 const migration=readFileSync(new URL("../migrations/0048_mcp_persistence.sql",import.meta.url),"utf8");
 db.exec(migration);db.exec(migration);
 const stmt=(sql,...args)=>({first:async()=>db.prepare(sql).get(...args),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})});
 return {db,stmt,migration}
}
const catalog=price=>({customer:{id:"c"},stores:[{id:"s"}],products:[{asin:"test",listingFacts:{price}}],productsIncomplete:false});
test("persists and reuses successful catalog, keeps actual timestamp, force refresh archives and failures preserve last result",async()=>{
 const {db,stmt}=setup();let calls=0,price=1;
 const options={stmt,owner:1,connectionName:"mock",sourceHash:await catalogHash("conn"),grantHash:await catalogHash("grant"),authorize:async()=>true,fetchCatalog:async()=>{calls++;return catalog(price)}};
 const first=await loadCatalogSnapshot(options);assert.equal(first.data.products[0].listingFacts.price,1);assert.equal(calls,1);
 price=2;
 const cached=await loadCatalogSnapshot(options);assert.equal(calls,1);assert.equal(cached.checkedAt,first.checkedAt);assert.equal(cached.data.products[0].listingFacts.price,1);
 const fresh=await loadCatalogSnapshot({...options,force:true});assert.equal(calls,2);assert.equal(fresh.data.products[0].listingFacts.price,2);
 assert.equal(db.prepare("SELECT count(*) n FROM mcp_catalog_snapshots").get().n,2);
 const failed=await loadCatalogSnapshot({...options,force:true,fetchCatalog:async()=>{throw Error("network")}});
 assert.equal(failed.error,"network");assert.ok(failed.data);assert.equal(db.prepare("SELECT count(*) n FROM mcp_catalog_snapshots").get().n,2);
 const unauthorized=await loadCatalogSnapshot({...options,force:true,fetchCatalog:async()=>{throw Error("auth")}});
 assert.equal(unauthorized.data,null);assert.equal((await loadCatalogSnapshot(options)).data,null);
});
test("isolates owner, connection credential and grant changes; concurrent lease blocks duplicate requests",async()=>{
 const {stmt}=setup();let calls=0,release;
 const options={stmt,owner:1,connectionName:"mock",sourceHash:"a",grantHash:"b",authorize:async()=>true,fetchCatalog:async()=>{calls++;return catalog(1)}};
 const first=await loadCatalogSnapshot(options);assert.ok(first.data);
 await loadCatalogSnapshot({...options,owner:2});await loadCatalogSnapshot({...options,sourceHash:"changed"});await loadCatalogSnapshot({...options,grantHash:"changed"});
 assert.equal(calls,4);
 const pending=loadCatalogSnapshot({...options,grantHash:"concurrent",fetchCatalog:async()=>{calls++;await new Promise(r=>release=r);return catalog(3)}});
 while(!release)await new Promise(r=>setTimeout(r,0));
 const second=await loadCatalogSnapshot({...options,grantHash:"concurrent"});
 assert.equal(second.error,"busy");assert.equal(calls,5);release();assert.ok((await pending).data);
});
test("SIF and Lingxing snapshot history keeps successful updates, not failed attempts; migration idempotent",()=>{
 const {db,migration}=setup();
 db.exec("INSERT INTO market_competitor_snapshots VALUES('x',1,'{\"price\":1}',1,1); UPDATE market_competitor_snapshots SET attempted_at=2 WHERE competitor_id='x'; UPDATE market_competitor_snapshots SET fetched_at=3,profile_json='{\"price\":2}' WHERE competitor_id='x'; INSERT INTO kw_parent_market_snapshots VALUES('k',1,'{\"cpa\":4}',2); INSERT INTO w05_mcp_snapshots VALUES(1,'c','a','s','m','x','sku','{\"price\":5}',4,'{\"fee\":2}',5)");
 assert.equal(db.prepare("SELECT count(*) n FROM mcp_business_snapshot_versions").get().n,5);
 db.exec(migration);assert.equal(db.prepare("SELECT count(*) n FROM mcp_business_snapshot_versions").get().n,5);
 db.exec("DELETE FROM market_competitor_snapshots WHERE competitor_id='x'");assert.equal(db.prepare("SELECT count(*) n FROM mcp_business_snapshot_versions WHERE dataset='competitor_profile'").get().n,0);
});
