import { readFile } from "node:fs/promises";

const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) throw new Error("Configure the repository secret CLOUDFLARE_API_TOKEN for Worker deployment.");
const account = "bc7efad100a5eb6c7bf5c5b4363dce37";
const metadata = {
  keep_bindings: ["secret_text"],
  main_module: "worker.mjs",
  compatibility_date: "2026-03-24",
  compatibility_flags: ["fetch_redirect_error"],
  bindings: [{ type:"service", name:"AMAZON", service:"amazon-api-integration", entrypoint:"Ai2Amazon" },{ type: "d1", name: "DB", id: "93b52431-259b-4df1-9d75-63c45e3471b8" }]
};
const modules=(await (await import("node:fs/promises")).readdir("src")).filter(f=>f.endsWith(".mjs"));
import {randomBytes,createHash} from 'node:crypto'
const nonce=randomBytes(32).toString('hex')
const proof=createHash('sha256').update(nonce).digest('hex')
const until=Date.now()+180000
async function publish(probe){
const form = new FormData();
form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
for (const file of modules) {
  let code=await readFile('src/'+file,'utf8')
  if(probe&&file==='worker.mjs')code="import {verifyAmazon} from './amazon.mjs';\n"+code.replace(' async fetch(request,env,ctx){',` async fetch(request,env,ctx){
  if(request.method==='POST'&&new URL(request.url).pathname==='/internal/amazon-check'&&Date.now()<${until}&&await digest(request.headers.get('x-check')||'')==='${proof}')return Response.json(await verifyAmazon(env.DB,1,env.AMAZON));
  `)
  form.append(file, new Blob([code], { type: "application/javascript+module" }), file);
}
const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + "/workers/scripts/ai-2", {
  method: "PUT", headers: { Authorization: "Bearer " + token }, body: form
});
if (!response.ok) throw new Error("Worker upload failed: HTTP " + response.status);
const result = await response.json();
if (!result.success) throw new Error("Worker deployment failed");
console.log("Deployed AI-2", result.result.etag);

}
await publish(true)
try{
for(let i=0;i<5;i++){
 await new Promise(resolve=>setTimeout(resolve,4000))
 const r=await fetch('https://ai-2.sorilo-uk.com/internal/amazon-check',{method:'POST',headers:{'x-check':nonce},redirect:'error'})
 if(r.status===404)continue
 if(!r.ok)throw Error('probe '+r.status)
 const {sp,ads}=await r.json()
 console.log('Amazon verification',sp,ads)
 break
}

}finally{await publish(false)}
