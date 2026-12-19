// Persistent read-through cache for normalized Lingxing catalog facts.
// Scope inputs must come from current authenticated owner, selected credential and admission grants.
const errCodes=new Set(["auth","http","timeout","network","protocol","size","rpc","tool","config","empty","partial","scope_changed","storage"]);
const codeOf=e=>errCodes.has(e?.message)?e.message:"tool";
export async function catalogHash(value){
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(value)));
 return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
}
const decode=r=>{if(!r)return null;try{const data=JSON.parse(r.payload_json);return Array.isArray(data.products)&&Array.isArray(data.stores)&&data.customer?{data,checkedAt:r.fetched_at,error:r.is_partial?"partial":null}:null}catch{return null}};
export async function loadCatalogSnapshot({stmt,owner,connectionName,sourceHash,grantHash,force=false,fetchCatalog,authorize}){
 const key=[owner,sourceHash,grantHash];
 const latest=await stmt("SELECT payload_json,fetched_at,is_partial FROM mcp_catalog_snapshots WHERE owner_id=? AND source_hash=? AND grant_hash=? ORDER BY fetched_at DESC,rowid DESC LIMIT 1",...key).first();
 const old=decode(latest);
 const state=await stmt("SELECT lease_until,last_error,attempted_at,unixepoch() AS now FROM mcp_catalog_refresh WHERE owner_id=? AND source_hash=? AND grant_hash=?",...key).first();
 // Never treat old business facts as freshly fetched; auth failures hide the old
 // scope until the owner explicitly retries or replaces the connection.
 const usable=state?.last_error==="auth"?null:old;
 if(!force&&usable)return {...usable,error:state?.last_error||usable.error};
 if(!force&&state?.last_error==="auth")return {data:null,error:"auth"};
 if(!force&&state?.attempted_at&&state.now-state.attempted_at<60)return {data:null,error:state.last_error||"busy"};
 const token=crypto.randomUUID();
 const claim=await stmt("INSERT INTO mcp_catalog_refresh(owner_id,source_hash,grant_hash,lease_token,lease_until,attempted_at) VALUES(?,?,?,?,unixepoch()+90,unixepoch()) ON CONFLICT(owner_id,source_hash,grant_hash) DO UPDATE SET lease_token=excluded.lease_token,lease_until=excluded.lease_until,attempted_at=excluded.attempted_at WHERE mcp_catalog_refresh.lease_until<=unixepoch() AND (?=1 OR mcp_catalog_refresh.attempted_at<=unixepoch()-60)",...key,token,force?1:0).run();
 if(!claim.meta?.changes)return usable?{...usable,error:"busy"}:{data:null,error:"busy"};
 let err="";
 try{
  if(!await authorize())throw Error("scope_changed");
  const data=await fetchCatalog();
  if(!data||!Array.isArray(data.products)||!Array.isArray(data.stores)||!data.customer||!data.stores.length)throw Error("empty");
  if(!await authorize())throw Error("scope_changed");
  if(data.productsIncomplete&&usable&&!usable.data.productsIncomplete){err="partial";return {...usable,error:err}}
  const json=JSON.stringify(data);
  // D1 row-size headroom. A response exceeding this cap is not silently truncated.
  if(new TextEncoder().encode(json).byteLength>1500000)throw Error("size");
  const stamp=Math.floor(Date.now()/1000);
  const saved=await stmt("INSERT INTO mcp_catalog_snapshots(id,owner_id,connection_name,source_hash,grant_hash,fetched_at,payload_json,is_partial) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM mcp_catalog_refresh WHERE owner_id=? AND source_hash=? AND grant_hash=? AND lease_token=? AND lease_until>unixepoch())",token,owner,connectionName,sourceHash,grantHash,stamp,json,data.productsIncomplete?1:0,...key,token).run();
  if(!saved.meta?.changes)throw Error("storage");
  return {data,checkedAt:stamp,error:data.productsIncomplete?"partial":null};
 }catch(e){
  err=codeOf(e);
  return usable&&!["auth","scope_changed"].includes(err)?{...usable,error:err}:{data:null,error:err};
 }finally{
  await stmt("UPDATE mcp_catalog_refresh SET lease_token='',lease_until=0,last_error=? WHERE owner_id=? AND source_hash=? AND grant_hash=? AND lease_token=?",err,...key,token).run();
 }
}
