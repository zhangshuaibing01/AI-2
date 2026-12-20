import {icConnectionCreds,icMcpOpen,recordRun} from "./integration_core.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";
const TOOL="market_get_asin_profile";
const asinKey=v=>String(v||"").trim().toUpperCase();
const validAsin=v=>/^[A-Z0-9]{10}$/.test(v);
const clean=(v,max=240)=>typeof v==="string"?v.trim().slice(0,max):"";
const numeric=(v,min,max=Infinity,integer=false)=>{
  if(v===null||v===undefined||v===""||!["string","number"].includes(typeof v))return null;
  if(typeof v==="string"&&!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v.trim()))return null;
  const n=Number(typeof v==="string"?v.replaceAll(",",""):v);return Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isInteger(n))?n:null;
};
export function parentMarketScope(scope,product){
  const parent=asinKey(product?.parentAsin);
  // Stable parent ASIN key, independent of which child SKU or parent SKU is open.
  return validAsin(parent)?{...scope,asin:parent,sku:""}:scope;
}
export function safeImage(v){
  try{const u=new URL(String(v||""));return u.protocol==="https:"&&!u.username&&!u.password?u.href.slice(0,1000):""}catch{return ""}
}
function normalizeRanks(value){
  if(!Array.isArray(value))return [];
  return value.slice(0,12).map(v=>{
    if(!v||typeof v!=="object")return null;
    const rank=numeric(v.rank??v.bsr??v.bsrRank??v.bsr_rank??v.ranking,1,Infinity,true);
    const category=clean(v.category_name??v.categoryName??v.catName??v.cat_name??v.category??v.name,100);
    const categoryId=clean(String(v.category_id??v.categoryId??v.catId??v.cat_id??""),80);
    return rank===null?null:{rank,category,categoryId};
  }).filter(Boolean);
}
function sifProfileData(payload){return payload?.data?.data??payload?.data??payload;}
function explicitParent(row){
  const values=[...new Set([row?.parent_asin,row?.parentAsin,row?.pasin].map(asinKey).filter(validAsin))];
  return values.length===1?values[0]:"";
}
export function normalizeSifRelationships(payload,asins){
  const d=sifProfileData(payload), out=new Map();
  if(!d||d.country&&d.country!=="US"||!Array.isArray(d.list))return out;
  for(const asin of asins){
    const exact=d.list.filter(r=>asinKey(r?.asin)===asin);
    if(exact.length>1)continue;
    const linked=d.list.some(r=>validAsin(asinKey(r?.asin))&&asinKey(r.asin)!==asin&&explicitParent(r)===asin);
    const direct=exact.length===1?explicitParent(exact[0]):"";
    if(direct&&linked&&direct!==asin)continue;
    if(direct||linked)out.set(asin,direct||asin);
  }
  const invalid=[...out].filter(([asin,parent])=>asin!==parent&&out.has(parent)&&out.get(parent)!==parent);for(const [asin] of invalid)out.delete(asin);
  return out;
}
export function normalizeSifProfiles(payload,asins){
  const d=sifProfileData(payload);
  const result=new Map();
  if(!d||d.country&&d.country!=="US"||!Array.isArray(d.list))return result;
  for(const asin of asins){
    const matches=d.list.filter(v=>asinKey(v?.asin)===asin);
    if(matches.length!==1)continue; // Never substitute an expanded child for the requested parent.
    const r=matches[0];
    const tier=typeof r.bought_in_past_month==="string"?clean(r.bought_in_past_month,40):
      numeric(r.bought_in_past_month,0,Infinity,true)!==null?String(r.bought_in_past_month):"";
    const price=numeric(r.price,0.01);
    const snapshot={variationCount:numeric(r.variation_num,0,Infinity,true),sifParentAsin:explicitParent(r),title:clean(r.title,240),image:safeImage(r.img),brand:clean(r.brand,100),price,rank:normalizeRanks(r.bsr_list),salesTier:tier,rating:numeric(r.star_rating,0,5),reviews:numeric(r.rating_num,0,Infinity,true)};
    if(snapshot.variationCount!==null||snapshot.sifParentAsin||snapshot.title||snapshot.image||snapshot.brand||price!==null||snapshot.rank.length||tier||snapshot.rating!==null||snapshot.reviews!==null)result.set(asin,snapshot);
  }
  return result;
}
const args=(owner,s)=>[owner,s.connectionName||"",s.customerId,s.storeId,s.marketplaceId||"ATVPDKIKX0DER",s.asin,s.sku];
const where="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
async function saveFailure(db,owner,id,message){
  await db.prepare("INSERT INTO market_competitor_snapshots(competitor_id,owner_id,attempted_at,status,error) VALUES(?,?,unixepoch(),'error',?) ON CONFLICT(competitor_id) DO UPDATE SET attempted_at=unixepoch(),status='error',error=excluded.error WHERE owner_id=excluded.owner_id").bind(id,owner,message).run();
}
export async function refreshCompetitors({db,owner,scope,master,ids=null,ownAsins=[],open=icMcpOpen}){
  const rows=(await db.prepare("SELECT * FROM market_competitors WHERE "+where+" AND monitor_status='active' ORDER BY created_at,id").bind(...args(owner,scope)).all()).results||[];
  const subjects=ids?rows.filter(r=>ids.includes(r.id)):rows;
  if(!subjects.length)return {message:"没有监控中的竞品可更新。",updated:0,failed:0};
  if(scope.marketplaceId!=="ATVPDKIKX0DER")return {message:"SIF 基础信息工具目前仅支持美国站。",updated:0,failed:subjects.length};
  const connections=(await db.prepare(`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
    AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
    AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
    AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`).bind(owner,scope.customerId,scope.customerId,TOOL).all()).results||[];
  if(connections.length!==1)return {message:"SIF 尚未唯一授权或基础商品查询工具不可用，请在软件对接中心检查 SIF MCP。",updated:0,failed:subjects.length};
  const conn=connections[0];let client;
  try{const c=sifTransportConfig(await icConnectionCreds(db,owner,master,conn));client=await open(c.address,c.key,16000,c.header_name,"2025-06-18",true)}catch{
    for(const comp of subjects)await saveFailure(db,owner,comp.id,"SIF 连接失败，保留上次有效数据");
    return {message:"SIF 连接失败，已保留上次有效数据。",updated:0,failed:subjects.length};
  }
  let updated=0,failed=0,partial=0;const relationshipChanges=[];const ownSet=new Set([scope.asin,...ownAsins].map(asinKey));
  for(let i=0;i<subjects.length;i+=20){
    const chunk=subjects.slice(i,i+20),asins=chunk.map(c=>c.asin),start=Date.now();
    let profiles=new Map(),relationships=new Map();
    try{
      const r=await client.call(TOOL,{asins,country:"US",returnFields:["country","list"]});
      profiles=normalizeSifProfiles(r,asins);relationships=normalizeSifRelationships(r,asins);
    }catch{}
    let batchOk=0,batchPartial=0;
    for(const comp of chunk){
      const snapshot=profiles.get(comp.asin), parent=relationships.get(comp.asin);
      // Fill only an unknown relation. Never overwrite a previously asserted or manually verified parent.
      if(parent&&!comp.parent_asin&&!ownSet.has(parent)){
        const result=await db.prepare("UPDATE market_competitors SET parent_asin=?,updated_at=unixepoch() WHERE id=? AND parent_asin='' AND monitor_status='active' AND "+where).bind(parent,comp.id,...args(owner,scope)).run();
        if(result.meta?.changes)relationshipChanges.push({id:comp.id,asin:comp.asin,parentAsin:parent});
      }
      if(snapshot&&parent)snapshot.sifParentAsin=parent;
      if(!snapshot){failed++;await saveFailure(db,owner,comp.id,parent&&comp.parent_asin&&parent!==comp.parent_asin?`SIF 父 ASIN ${parent} 与档案不一致，请核实；保留上次商品数据`:parent&&ownSet.has(parent)?"SIF 父 ASIN 属于自身档案，请核实竞品身份": "未返回目标 ASIN 的有效商品数据，保留上次有效数据");continue}
      const complete=Boolean(snapshot.brand&&snapshot.image&&snapshot.price!==null&&snapshot.rank.length&&snapshot.salesTier&&snapshot.rating!==null&&snapshot.reviews!==null);
      if(!complete){partial++;batchPartial++}
      await db.prepare("INSERT INTO market_competitor_snapshots(competitor_id,owner_id,profile_json,fetched_at,attempted_at,status,error) VALUES(?,?,?,unixepoch(),unixepoch(),?,?) ON CONFLICT(competitor_id) DO UPDATE SET profile_json=excluded.profile_json,fetched_at=unixepoch(),attempted_at=unixepoch(),status=excluded.status,error=excluded.error WHERE owner_id=excluded.owner_id").bind(comp.id,owner,JSON.stringify(snapshot),complete?"success":"partial",complete?"":"SIF 返回部分字段，缺失项未填充").run();
      await db.prepare("UPDATE market_competitors SET title=CASE WHEN ?<>'' THEN ? ELSE title END,brand=CASE WHEN ?<>'' THEN ? ELSE brand END,image_url=CASE WHEN ?<>'' THEN ? ELSE image_url END,identity_verified=1,updated_at=unixepoch() WHERE id=? AND "+where).bind(snapshot.title,snapshot.title,snapshot.brand,snapshot.brand,snapshot.image,snapshot.image,comp.id,...args(owner,scope)).run();
      updated++;batchOk++;
    }
    await recordRun(db,owner,{connectionId:conn.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p04.competitor_refresh",status:batchOk===chunk.length&&!batchPartial?"success":batchOk?"partial":"error",durationMs:Date.now()-start,requestSummary:{asins},responseSummary:{updated:batchOk,partial:batchPartial},validObjects:batchOk,expectedObjects:chunk.length,fieldsComplete:batchOk===chunk.length&&!batchPartial?1:0}).catch(()=>{});
  }
  return {message:`更新完成：${updated} 个已取得数据（其中 ${partial} 个部分缺失），${failed} 个资料未取得。${relationshipChanges.length?`已确认 ${relationshipChanges.length} 个父子关系。`:""}`,updated,failed,partial,relationshipChanges};
}
