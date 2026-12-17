import assert from "node:assert/strict";
const origin = "https://ai-2.sorilo-uk.com";
const get = path => fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(20000) });
const home = await get("/");
assert.equal(home.status, 200);
assert.match(await home.text(), /AI-2 智能运营管理平台/);
const session = await get("/api/session");
assert.equal(session.status, 401);
assert.deepEqual(await session.json(), {authenticated:false});
for (const path of ["/workspace", "/products/market", "/products/keywords-ads", "/products/price-profit", "/products/inventory", "/tasks", "/knowledge", "/ai", "/integrations"]) {
  const res = await get(path);
  assert.equal(res.status, 303);
  assert.equal(new URL(res.headers.get("location"), origin).pathname, "/login");
}
console.log("Public HTTPS and protected routes passed");
