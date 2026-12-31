import assert from "node:assert/strict";
const origin = "https://ai-2.sorilo-uk.com";
const get = path => fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(20000) });
const home = await get("/");
assert.equal(home.status, 200);
assert.match(await home.text(), /AI-2 智能运营管理平台/);
const session = await get("/api/session");
assert.equal(session.status, 401);
assert.deepEqual(await session.json(), {authenticated:false});
assert.equal((await get("/workspace")).status,303)
const entry=await get("/login");assert.equal(entry.status,200);assert.match(await entry.text(),/登录工作台/)
if(process.env.POST_DEPLOY){
 const listing=await get('/workspace?tab=43')
 assert.equal(listing.status,303)
 assert.equal(listing.headers.get('location'),'/login')
 for(const role of ['self','peer']){
  const editor=await get('/workspace?tab=43&materials='+role)
  assert.equal(editor.status,303)
  assert.equal(editor.headers.get('location'),'/login')
 }
 const upload=await get('/workspace?tab=38')
 assert.equal(upload.status,303)
 assert.equal(upload.headers.get('location'),'/login')
 assert.match(await (await get("/")).text(),/V2\.1/)
 for(const path of ["/knowledge","/tasks","/integrations","/products/overview","/ai"])assert.equal((await get(path)).status,404)
}
