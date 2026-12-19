import { readFile } from "node:fs/promises";

const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) throw new Error("Configure the repository secret CLOUDFLARE_API_TOKEN for Worker deployment.");
const account = "bc7efad100a5eb6c7bf5c5b4363dce37";
const metadata = {
  keep_bindings: ["secret_text"],
  main_module: "worker.mjs",
  compatibility_date: "2026-03-24",
  compatibility_flags: ["fetch_redirect_error"],
  bindings: [{ type: "d1", name: "DB", id: "93b52431-259b-4df1-9d75-63c45e3471b8" }, {type:"browser",name:"BROWSER"}]
};
const modules = [
  "worker.mjs",
  "mcp_catalog_store.mjs",
  "mcp_history.mjs",
  "profile_costs.mjs",
  "profile_mcp.mjs",
  "p02_diagnosis.mjs",
  "p02_ad_campaigns.mjs",
  "p02_keyword_analysis.mjs",
  "p02_period_traffic.mjs",
  "p02_evidence_overview.mjs",
  "p02_data_time.mjs",
  "p02_market_annual.mjs",
  "p02_keyword_ranks.mjs",
  "p02_inventory_health.mjs",
  "p02_price_competitiveness.mjs",
  "p02_review_reputation.mjs",
  "ai_capabilities.mjs",
  "k00.mjs",
  "plans.mjs",
  "p03_phase2.mjs",
  "market.mjs",
  "p04_competitors.mjs",
  "market_ai.mjs",
  "keywords.mjs",
  "p05_parent_keywords.mjs",
  "keywords_ui.mjs",
  "keywords_view.mjs",
  "keywords_core.mjs",
  "keywords_ai.mjs",
  "keywords_plan.mjs",
  "keywords_actions.mjs",
  "keywords_actions_shared.mjs",
  "keywords_actions_kw.mjs",
  "keywords_actions_data.mjs",
  "keywords_actions_ai.mjs",
  "keywords_overlays_data.mjs",
  "keywords_overlays_data2.mjs",
  "keywords_overlays_ai.mjs",
  "price.mjs",
  "price_core.mjs",
  "price_ai.mjs",
  "price_actions.mjs",
  "price_views.mjs",
  "price_overlays.mjs",
  "inventory.mjs",
  "inventory_core.mjs",
  "inventory_ai.mjs",
  "inventory_actions.mjs",
  "inventory_views.mjs",
  "inventory_overlays.mjs",
  "integration_core.mjs",
  "integration_ai.mjs",
  "integration_actions.mjs",
  "integration_views.mjs",
  "integration_gateway.mjs",
  "sif_mcp.mjs",
  "apify_listing.mjs",
  "apify_listing_workspace.mjs"
];
// Idempotent additive migration, before publishing the Worker that reads the table.
const archiveMigration = await readFile("migrations/0018_p12_archive_numbers.sql","utf8");
const migrated = await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:archiveMigration})});
const migrationResult=await migrated.json();
if(!migrated.ok||!migrationResult.success) throw Error("P12 archive migration failed: HTTP "+migrated.status);
console.log("P12 archive migration verified");
const k00Migration = await readFile("migrations/0019_k00_official_rules.sql","utf8");
const k00Migrated = await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:k00Migration})});
const k00Result=await k00Migrated.json();
if(!k00Migrated.ok||!k00Result.success)throw Error("K00 migration failed: HTTP "+k00Migrated.status);
console.log("K00 migration verified");
const k00ReviewMigration=await readFile("migrations/0020_k00_collection_review.sql","utf8");
const reviewMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:k00ReviewMigration})});
if(!reviewMigrated.ok||!(await reviewMigrated.json()).success)throw Error("K00 review migration failed: HTTP "+reviewMigrated.status);
console.log("K00 collection and review migration verified");
const k00AiMigration=await readFile("migrations/0021_k00_ai_research.sql","utf8");
const aiMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:k00AiMigration})});
if(!aiMigrated.ok||!(await aiMigrated.json()).success)throw Error("K00 AI migration failed: HTTP "+aiMigrated.status);
console.log("K00 AI research migration verified");
const k00AutoMigration=await readFile("migrations/0022_k00_official_auto_publish.sql","utf8");
const autoMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:k00AutoMigration})});
const autoResult=await autoMigrated.json();
if(!autoMigrated.ok||!autoResult.success)throw Error("K00 automatic publication migration failed: HTTP "+autoMigrated.status+" "+JSON.stringify(autoResult.errors||[]).slice(0,500));
console.log("K00 automatic rule publication migration verified");
const applicabilityMigration=await readFile("migrations/0023_k00_applicability.sql","utf8");
const applicabilityMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:applicabilityMigration})});
if(!applicabilityMigrated.ok||!(await applicabilityMigrated.json()).success)throw Error("K00 applicability migration failed: HTTP "+applicabilityMigrated.status);
console.log("K00 applicability migration verified");
const catalogMigration=await readFile("migrations/0024_k00_knowledge_questions.sql","utf8");
const catalogMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:catalogMigration})});
const catalogResult=await catalogMigrated.json();
if(!catalogMigrated.ok||!catalogResult.success)throw Error("K00 knowledge catalog migration failed: HTTP "+catalogMigrated.status+" "+JSON.stringify(catalogResult.errors||[]).slice(0,500));
console.log("K00 knowledge catalog and question migration verified");
const researchMigration=await readFile("migrations/0025_k00_research_v2.sql","utf8");
const researchMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:researchMigration})});
const researchResult=await researchMigrated.json();
if(!researchMigrated.ok||!researchResult.success)throw Error("K00 research migration failed: HTTP "+researchMigrated.status+" "+JSON.stringify(researchResult.errors||[]).slice(0,500));
console.log("K00 autonomous research migration verified");
const directoryMigration=await readFile("migrations/0026_k00_directory_continuation.sql","utf8");
const directoryMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:directoryMigration})});
if(!directoryMigrated.ok||!(await directoryMigrated.json()).success)throw Error("K00 directory continuation migration failed");
console.log("K00 directory continuation migration verified");
const questionAiMigration=await readFile("migrations/0027_k00_question_ai.sql","utf8");
const questionAiMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:questionAiMigration})});
if(!questionAiMigrated.ok||!(await questionAiMigrated.json()).success)throw Error("K00 question AI migration failed");
console.log("K00 question AI migration verified");
const capabilityMigration=await readFile("migrations/0028_ai_capability_versions.sql","utf8");
const capabilityMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:capabilityMigration})});
if(!capabilityMigrated.ok||!(await capabilityMigrated.json()).success)throw Error("AI capability migration failed");
console.log("AI capability migration verified");
const aiLimitsMigration=await readFile("migrations/0029_ai_request_limits.sql","utf8");
const aiLimitsMigrated=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:aiLimitsMigration})});
if(!aiLimitsMigrated.ok||!(await aiLimitsMigrated.json()).success)throw Error("AI request limits migration failed");
console.log("AI request limits migration verified");
const p02DiagSql=await readFile("migrations/0030_p02_initial_diagnosis.sql","utf8");
const p02DiagMigration=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({sql:p02DiagSql})});
if(!p02DiagMigration.ok||!(await p02DiagMigration.json()).success)throw Error("P02 diagnosis migration failed");
console.log("P02 diagnosis migration verified");
// The enum extension rebuilds two P12 tables once; do not rebuild on later deployments.
const sifD1Url="https://api.cloudflare.com/client/v4/accounts/"+account+"/d1/database/"+metadata.bindings[0].id+"/query";
const sifHeaders={Authorization:"Bearer "+token,"Content-Type":"application/json"};
const sifSchemaResponse=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:"SELECT name,sql FROM sqlite_schema WHERE type='table' AND name IN ('ic_apps','ic_connections')"})});
const sifSchema=await sifSchemaResponse.json();
if(!sifSchemaResponse.ok||!sifSchema.success) throw Error("P12 SIF schema inspection failed");
const sifTables=sifSchema.result?.[0]?.results||[];
if(sifTables.length!==2) throw Error("P12 base tables missing, cannot migrate SIF");
if(!sifTables.every(t=>String(t.sql).includes("'sif_mcp'"))) {
  const sifSql=await readFile("migrations/0031_p12_sif_mcp.sql","utf8");
  const sifMigrated=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:sifSql})});
  if(!sifMigrated.ok||!(await sifMigrated.json()).success) throw Error("P12 SIF migration failed; Worker not published");
}
console.log("P12 SIF schema verified");
const p02ManualSql=await readFile("migrations/0032_p02_manual_analysis.sql","utf8");
const p02ManualMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:p02ManualSql})});
if(!p02ManualMigration.ok||!(await p02ManualMigration.json()).success)throw Error("P02 manual analysis migration failed");
const p04SnapshotSql=await readFile("migrations/0033_p04_competitor_snapshot.sql","utf8");
const p04SnapshotMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:p04SnapshotSql})});
if(!p04SnapshotMigration.ok||!(await p04SnapshotMigration.json()).success)throw Error("P04 competitor snapshot migration failed");
const p05ParentKeywordSql=await readFile("migrations/0034_p05_parent_keyword_snapshot.sql","utf8");
const p05ParentKeywordMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:p05ParentKeywordSql})});
if(!p05ParentKeywordMigration.ok||!(await p05ParentKeywordMigration.json()).success)throw Error("P05 parent keyword snapshot migration failed");
const w05McpSql=await readFile("migrations/0035_w05_profile_mcp.sql","utf8");
const w05McpMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:w05McpSql})});
if(!w05McpMigration.ok||!(await w05McpMigration.json()).success)throw Error("W05 MCP profile snapshot migration failed");
console.log("W05 MCP profile snapshot migration verified");
const p05HistorySql=await readFile("migrations/0036_p05_keyword_history.sql","utf8");
const p05HistoryMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:p05HistorySql})});
if(!p05HistoryMigration.ok||!(await p05HistoryMigration.json()).success)throw Error("P05 keyword history migration failed");
const annualSql=await readFile("migrations/0037_p02_market_annual.sql","utf8");
const annualMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:annualSql})});
if(!annualMigration.ok||!(await annualMigration.json()).success)throw Error("P02 annual market evidence migration failed");
const benchmarkSql=await readFile("migrations/0038_p02_sales_benchmark.sql","utf8");
const benchmarkMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:benchmarkSql})});
if(!benchmarkMigration.ok||!(await benchmarkMigration.json()).success)throw Error("P02 sales benchmark migration failed");
const dailySql=await readFile("migrations/0039_p02_daily_sales.sql","utf8");
const dailyMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:dailySql})});
if(!dailyMigration.ok||!(await dailyMigration.json()).success)throw Error("P02 daily sales migration failed");
const keywordRankSql=await readFile("migrations/0040_p02_keyword_rank_snapshot.sql","utf8");
const keywordRankMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:keywordRankSql})});
if(!keywordRankMigration.ok||!(await keywordRankMigration.json()).success)throw Error("P02 keyword rank snapshot migration failed");
const listingSql=await readFile("migrations/0041_apify_listing_batches.sql","utf8");
const listingMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:listingSql})});
if(!listingMigration.ok||!(await listingMigration.json()).success)throw Error("Apify Listing migration failed");
const conversionSql=await readFile("migrations/0042_p02_conversion_snapshot.sql","utf8");
const conversionMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:conversionSql})});
if(!conversionMigration.ok||!(await conversionMigration.json()).success)throw Error("P02 conversion migration failed");
const priceQuoteSql=await readFile("migrations/0043_p02_price_quotes.sql","utf8");
const priceQuoteMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:priceQuoteSql})});
if(!priceQuoteMigration.ok||!(await priceQuoteMigration.json()).success)throw Error("P02 price quote migration failed");
const reviewSql=await readFile("migrations/0044_p02_review_reputation.sql","utf8");
const reviewMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:reviewSql})});
if(!reviewMigration.ok||!(await reviewMigration.json()).success)throw Error("P02 review reputation migration failed");
const adCampaignSql=await readFile("migrations/0045_p02_ad_campaign_diagnostics.sql","utf8");
const adCampaignMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:adCampaignSql})});
if(!adCampaignMigration.ok||!(await adCampaignMigration.json()).success)throw Error("P02 ad campaign migration failed");
const periodTrafficSql=await readFile("migrations/0046_p02_period_traffic.sql","utf8");
const periodTrafficMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:periodTrafficSql})});
if(!periodTrafficMigration.ok||!(await periodTrafficMigration.json()).success)throw Error("P02 period traffic migration failed");
const keywordAnalysisSql=await readFile("migrations/0047_p02_keyword_analysis.sql","utf8");
const keywordAnalysisMigration=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql:keywordAnalysisSql})});
if(!keywordAnalysisMigration.ok||!(await keywordAnalysisMigration.json()).success)throw Error("P02 keyword analysis migration failed");
async function historyMigration(sql){
 const r=await fetch(sifD1Url,{method:"POST",headers:sifHeaders,body:JSON.stringify({sql})});
 const j=await r.json();
 if(!r.ok||!j.success)throw Error("MCP permanent history migration failed: "+JSON.stringify(j.errors||[]));
 return j;
}
const historyCheck=await historyMigration("SELECT name FROM sqlite_master WHERE type='table' AND name='mcp_permanent_history'");
if(!historyCheck.result[0].results.length)await historyMigration(await readFile("migrations/0048_mcp_persistence.sql","utf8"));
const permanentSql=await readFile("migrations/0049_mcp_permanent_history.sql","utf8");
const historyReady=await historyMigration("SELECT name FROM sqlite_master WHERE type='table' AND name='mcp_history_migrations'");
let done=false;
if(historyReady.result[0].results.length){
 const marker=await historyMigration("SELECT name FROM mcp_history_migrations WHERE name='0049_complete'");
 done=marker.result[0].results.length>0;
}
if(!done){
 for(const batch of permanentSql.split("-- AI2_BATCH"))if(batch.trim())await historyMigration(batch);
 await historyMigration("INSERT OR IGNORE INTO mcp_history_migrations(name) VALUES('0049_complete')");
}
console.log("MCP permanent business history schema verified");
const form = new FormData();
form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
for (const file of modules) {
  form.append(file, new Blob([await readFile(`dist/${file}`)], { type: "application/javascript+module" }), file);
}
const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + "/workers/scripts/ai-2", {
  method: "PUT", headers: { Authorization: "Bearer " + token }, body: form
});
if (!response.ok) throw new Error("Worker upload failed: HTTP " + response.status);
const result = await response.json();
if (!result.success) throw new Error("Worker deployment failed");
console.log("Deployed AI-2", result.result.etag);
const schedule=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/scripts/ai-2/schedules",{method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify([{cron:"*/2 * * * *"}])});
if(!schedule.ok||!(await schedule.json()).success)throw Error("K00 background schedule setup failed: HTTP "+schedule.status);
console.log("K00 background research schedule verified");
