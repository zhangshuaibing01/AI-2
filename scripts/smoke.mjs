import assert from "node:assert/strict";
const origin = "https://ai-2.sorilo-uk.com";
const get = path => fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(20000) });
const home = await get("/");
assert.equal(home.status, 200);
assert.match(await home.text(), /AI-2 智能运营管理平台/);
const session = await get("/api/session");
assert.equal(session.status, 401);
assert.deepEqual(await session.json(), {authenticated:false});
for (const path of ["/workspace", "/products/market", "/products/keywords-ads", "/products/price-profit", "/products/inventory", "/tasks", "/knowledge", "/knowledge/organize", "/knowledge/review", "/knowledge/manage", "/ai", "/integrations", "/integrations/connections", "/integrations/stores", "/integrations/mapping", "/integrations/permissions", "/integrations/history"]) {
  const res = await get(path);
  assert.equal(res.status, 303);
  assert.equal(new URL(res.headers.get("location"), origin).pathname, "/login");
}
if (process.env.AI2_EXPECT_COMPETITOR_TAB === "1") {
  const competitors = await get("/products/competitors");
  assert.equal(competitors.status,303);
  assert.equal(new URL(competitors.headers.get("location"),origin).pathname,"/login");
}
if (process.env.AI2_EXPECT_KNOWLEDGE_CATALOG === "1") {
  const diagnosticSummary=await get("/products/diagnostic-summary");
  assert.equal(diagnosticSummary.status,303);
  assert.equal(new URL(diagnosticSummary.headers.get("location"),origin).pathname,"/login");
  const keywordLibrary=await get("/products/keyword-library");
  assert.equal(keywordLibrary.status,303);
  assert.equal(new URL(keywordLibrary.headers.get("location"),origin).pathname,"/login");
  const questions = await get("/knowledge/questions");
  assert.equal(questions.status,303);
  assert.equal(new URL(questions.headers.get("location"),origin).pathname,"/login");
  const oldRules = await get("/knowledge/rules");
  assert.equal(oldRules.status,303);
  assert.equal(new URL(oldRules.headers.get("location"),origin).pathname,"/knowledge/manage");
}
const gateway = await fetch(origin + "/api/p12/gateway", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(20000) });
assert.equal(gateway.status, 401);
const gatewayBody = await gateway.json();
assert.equal(gatewayBody.ok, false);
assert.match(gatewayBody.error, /令牌/);
console.log("Public HTTPS, P12 protected routes and external gateway auth passed");
