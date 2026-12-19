import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {renderBusinessHistory,deleteBusinessHistory} from "../src/mcp_history.mjs";
const directory=new URL("../migrations/",import.meta.url);
const migration=readFileSync(new URL("0049_mcp_permanent_history.sql",directory),"utf8");
function setup(){
 const sql=new DatabaseSync(":memory:");sql.exec("PRAGMA foreign_keys=OFF");
 for(const f of readdirSync(directory).filter(f=>f<"0049").sort())sql.exec(readFileSync(new URL(f,directory),"utf8"));
 sql.exec("INSERT INTO kw_keywords(id,owner_id,customer_id,store_id,asin,sku,keyword,normalized_key) VALUES('k',1,'c','s','B012345678','SKU','sample word','sample word'); INSERT INTO kw_parent_market_snapshots(keyword_id,owner_id,fetched_at,metrics_json) VALUES('k',1,1700000000,'{\"cpa\":4}')");
 sql.exec(migration);
 const db={prepare(q){const st=sql.prepare(q);return {bind(...a){return {first:async()=>st.get(...a),all:async()=>({results:st.all(...a)}),run:async()=>st.run(...a)}}}},async batch(queries){sql.exec("BEGIN");try{for(const q of queries)await q.run();sql.exec("COMMIT")}catch(e){sql.exec("ROLLBACK");throw e}}};
 return {sql,db};
}
test("all migrations install; existing legacy and source facts backfill; new versions immutable; source removal and retry do not erase history",()=>{
 const {sql}=setup();
 const rows=()=>sql.prepare("SELECT * FROM mcp_permanent_history WHERE dataset='keyword_economics' ORDER BY id").all();
 assert.equal(rows().length,1);
 assert.equal(JSON.parse(rows()[0].scope_json).keyword,"sample word");
 sql.exec("UPDATE kw_parent_market_snapshots SET fetched_at=1700000001,metrics_json='{\"cpa\":5}' WHERE keyword_id='k'; UPDATE kw_parent_market_snapshots SET attempted_at=1700000002,status='error' WHERE keyword_id='k'");
 assert.deepEqual(rows().map(r=>JSON.parse(r.payload_json).cpa),[4,5]);
 sql.exec("INSERT INTO kw_parent_keyword_history(keyword_id,owner_id,fetched_at,history_json) VALUES('k',1,1700000001,'[{\"date\":\"2023-01-01\",\"volume\":0},{\"date\":\"2023-02-01\",\"volume\":6}]')");
 assert.equal(sql.prepare("SELECT period_start FROM mcp_permanent_history WHERE dataset='keyword_history'").get().period_start,"2023-01-01");
 sql.exec("DELETE FROM kw_parent_market_snapshots WHERE keyword_id='k'; DELETE FROM kw_keywords WHERE id='k'");
 assert.equal(rows().length,2);
 assert.throws(()=>sql.exec("UPDATE mcp_permanent_history SET payload_json='{}'"));
 assert.throws(()=>sql.exec("DELETE FROM mcp_permanent_history"));
 sql.exec(migration);assert.equal(rows().length,2);
});
test("report filters preserve cutoff dates, zero and owner boundaries; only explicit deletion, legacy copies not restored",async()=>{
 const {sql,db}=setup();
 sql.exec("INSERT INTO p02_daily_sales(owner_id,admission_id,generation,sales_date,units,source,fetched_at) VALUES(1,'a',1,'2023-01-01',0,'tool',1700000000); INSERT INTO p02_daily_sales(owner_id,admission_id,generation,sales_date,units,source,fetched_at) VALUES(2,'a',1,'2023-01-01',99,'tool',1700000000)");
 const page=await renderBusinessHistory(db,1,new URL("https://example.test/integrations/history?business_history=1&mode=period&from=2023-01-01&to=2023-01-01"));
 assert.match(page,/每日销量/);assert.doesNotMatch(page,/99/);
 const row=sql.prepare("SELECT id FROM mcp_permanent_history WHERE owner_id=1 AND dataset='keyword_economics'").get();
 const no=new URLSearchParams({id:String(row.id)});
 assert.equal(await deleteBusinessHistory(db,1,no),false);
 const yes=new URLSearchParams({id:String(row.id),confirm:"1"});
 await deleteBusinessHistory(db,2,yes);assert.equal(sql.prepare("SELECT count(*) n FROM mcp_permanent_history WHERE id=?").get(row.id).n,1);
 await deleteBusinessHistory(db,1,yes);sql.exec(migration);
 assert.equal(sql.prepare("SELECT count(*) n FROM mcp_permanent_history WHERE dataset='keyword_economics'").get().n,0);
 assert.equal(sql.prepare("SELECT count(*) n FROM mcp_business_snapshot_versions").get().n,0);
});
