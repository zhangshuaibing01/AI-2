export const reasons={ok:'已验证',missing:'未找到美国站授权',lwa:'令牌换取失败',limited:'请求受限',denied:'权限不足',error:'服务暂不可用'}
export async function verifyAmazon(db,owner,service){
 if(owner!==1)throw Error('admin')
 let data
 try{
  const r=await service.fetch('https://amazon.internal/verify-us',{method:'POST',signal:AbortSignal.timeout(26000)})
  if(r.ok)data=await r.json();else console.warn('Amazon service status',r.status)
 }catch(err){console.warn('Amazon service unavailable',err.name)}
 const result={}
 const changes=['sp','ads'].map(k=>{
  const value=data?.[k]
  const code=typeof value==='string'&&Object.hasOwn(reasons,value)?value:'error'
  result[k]=code
  const good=code==='ok'
  return db.prepare(`INSERT INTO ic_connections
  (id,owner_id,source_type,subtype,remark_name,address,auth_type,config_status,conn_status,auth_status,last_error,last_verified_at)
  VALUES(?,?,'amazon_api',?,?,'amazon-api-integration','service_binding','enabled',?,?,?,unixepoch())
  ON CONFLICT(id) DO UPDATE SET conn_status=excluded.conn_status,auth_status=excluded.auth_status,last_error=excluded.last_error,
  last_verified_at=unixepoch(),updated_at=unixepoch() WHERE ic_connections.owner_id=excluded.owner_id AND ic_connections.auth_type='service_binding'`)
  .bind('amazon-us-'+owner+'-'+k,owner,k+'_api',k==='sp'?'SP-API':'Ads API',good?'connected':code==='limited'?'rate_limited':'error',good?'valid':['missing','denied'].includes(code)?'insufficient':'pending',good?'':code)
 })
 await db.batch(changes)
 return result
}

// Amazon catalog discovery is scoped to the already-authorized US seller.
// No SP-API credential leaves the dedicated service binding.
import {icAll,icOne,icRun,icParse,icUid,ensureStore} from './integration_core.mjs'
const market='ATVPDKIKX0DER',validSeller=x=>typeof x==='string'&&/^[A-Z0-9]{5,40}$/.test(x)
const validAsin=x=>typeof x==='string'&&/^[A-Z0-9]{10}$/.test(x)
const clean=x=>typeof x==='string'?x.slice(0,300):''
const lookupError={invalid:'请核对 Seller ID；若同步令牌已过期，请重新同步。',missing:'未找到美国站参与资格。',lwa:'亚马逊令牌换取失败，请检查插件对接。',denied:'商品读取授权不足，请检查 SP-API Product Listing 权限及 Seller ID。',limited:'亚马逊接口限流，请稍后继续同步。',error:'亚马逊商品接口暂不可用，请稍后重试。'}
export async function syncAmazonProducts(db,owner,connection,service,suppliedSeller){
 if(owner!==1||connection.source_type!=='amazon_api'||connection.subtype!=='sp_api'||connection.auth_type!=='service_binding'||connection.address!=='amazon-api-integration'||connection.config_status!=='enabled')return {ok:false,message:'亚马逊连接不可用'}
 const seller=String(suppliedSeller||connection.external_account_id||'').trim().toUpperCase()
 if(!validSeller(seller))return {ok:false,message:'请填写亚马逊卖家 Seller ID（Merchant Token）'}
 if(connection.external_account_id&&seller!==connection.external_account_id)return {ok:false,message:'此连接已绑定卖家，不允许在商品准入中切换账号。'}
 const cfg=icParse(connection.scope_json,{})||{},old=cfg.catalogStage
 const stage=old?.seller===seller&&typeof old.cursor==='string'&&Array.isArray(old.items)?old:null
 let result
 try{
  const res=await service.fetch('https://amazon.internal/listings-us',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sellerId:seller,cursor:stage?.cursor||''}),signal:AbortSignal.timeout(120000)})
  result=await res.json()
  if(!res.ok||!result.ok){
   // An expired cursor can be restarted without affecting any finalized records.
   if(stage&&result.reason==='invalid'){delete cfg.catalogStage;await icRun(db,'UPDATE ic_connections SET scope_json=? WHERE owner_id=? AND id=?',JSON.stringify(cfg),owner,connection.id)}
   return {ok:false,message:lookupError[result.reason]||lookupError.error}
  }
 }catch{return {ok:false,message:lookupError.error}}
 if(result.sellerId!==seller||!Array.isArray(result.items)||result.items.length>160||typeof result.cursor!=='string'||result.cursor.length>8192||!Number.isInteger(result.total)||result.total<0)return {ok:false,message:'商品响应格式不符合授权范围，未写入'}
 const received=new Map((stage?.items||[]).map(x=>[x.sku,x]))
 for(const item of result.items){
  if(!validAsin(item.asin)||!clean(item.sku)||!Array.isArray(item.parentSkus)||item.parentSkus.length>20||item.parentSkus.some(x=>typeof x!=='string'||!x||x.length>300)||typeof item.known!=='boolean'||typeof item.isParent!=='boolean')return {ok:false,message:'商品身份返回不完整，未写入'}
  received.set(item.sku,{sku:clean(item.sku),asin:item.asin,title:clean(item.title).slice(0,250),known:item.known,parentSkus:item.parentSkus,isParent:item.isParent})
 }
 const items=[...received.values()]
 if(items.length>1000)return {ok:false,message:'本次同步超出亚马逊单次搜索上限，请检查商品范围。'}
 const storeKey='amazon:'+seller+':US',customerId='amazon:'+seller,storeName=clean(result.storeName)||stage?.storeName||'美国站 · '+seller
 await ensureStore(db,owner,{connectionId:connection.id,customerId,storeKey,stableStoreKey:seller,name:storeName,marketplaceId:market,externalAccountId:seller,extra:{source:'sp_api'}})
 const more=!!result.cursor&&items.length<1000
 if(more){
  cfg.catalogStage={seller,cursor:result.cursor,items,storeName}
  const serialized=JSON.stringify(cfg)
  if(new TextEncoder().encode(serialized).length>1500000)return {ok:false,message:'商品同步缓存已达安全上限，未覆盖已保存商品。'}
  await icRun(db,"UPDATE ic_connections SET scope_json=?,external_account_id=?,customer_bind=?,conn_status='connected',auth_status='valid',last_error='',last_verified_at=unixepoch(),updated_at=unixepoch() WHERE owner_id=? AND id=?",serialized,seller,customerId,owner,connection.id)
  return {ok:true,message:'已读取 '+items.length+' 个 SKU，尚有后续分页，请点击继续同步。'}
 }
 const groups=new Map()
 for(const x of items){if(!groups.has(x.asin))groups.set(x.asin,[]);groups.get(x.asin).push(x)}
 const identities=new Map((await icAll(db,'SELECT * FROM ic_product_identities WHERE owner_id=? AND customer_id=? AND connection_id=?',owner,customerId,connection.id)).map(x=>[x.asin,x]))
 const discoveries=new Map((await icAll(db,'SELECT * FROM ic_discovered_products WHERE owner_id=? AND connection_id=? AND store_key=? AND marketplace_id=?',owner,connection.id,storeKey,market)).map(x=>[x.asin,x]))
 const admissions=new Map((await icAll(db,'SELECT * FROM ic_product_admissions WHERE owner_id=? AND connection_id=? AND customer_id=?',owner,connection.id,customerId)).map(x=>[x.asin,x]))
 const syncId=icUid('amazon_sync')
 let writes=[],verified=0,unknown=0
 const queue=(sql,...args)=>writes.push(db.prepare(sql).bind(...args))
 for(const [asin,rows] of groups){
  const parents=new Set(),known=rows.every(r=>r.known)
  let missing=false
  for(const r of rows)for(const sku of r.parentSkus){const parent=received.get(sku)?.asin;if(!parent||parent===asin)missing=true;else parents.add(parent)}
  const parent=[...parents][0]||'',isParent=rows.some(r=>r.isParent),hasChild=rows.some(r=>r.parentSkus.length>0)
  const conflicting=parents.size>1||isParent&&hasChild||hasChild&&rows.some(r=>!r.parentSkus.length)
  const type=conflicting?'conflict':!known||missing?'unknown':isParent?'parent_group':parent?'child':'standalone'
  const eligible=type==='child'||type==='standalone'
  const parentAsin=type==='child'?parent:type==='standalone'?asin:''
  const reason=eligible?'':type==='parent_group'?'父体不可单独准入':'父子关系尚未核实，暂不可准入'
  if(eligible)verified++;else if(type!=='parent_group')unknown++
  const title=rows.find(r=>r.title)?.title||'',identity=identities.get(asin)?.id||icUid('prod'),disc=discoveries.get(asin)?.id||icUid('disc')
  const stableKey=connection.id+'|'+storeKey+'|'+market+'|'+asin
  queue(`INSERT INTO ic_product_identities(id,owner_id,customer_id,connection_id,connection_name,stable_key,store_key,marketplace_id,asin,parent_asin,display_name,identity_type,identity_verified)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET parent_asin=excluded.parent_asin,display_name=COALESCE(NULLIF(excluded.display_name,''),display_name),identity_type=excluded.identity_type,identity_verified=excluded.identity_verified,updated_at=unixepoch()`,
    identity,owner,customerId,connection.id,connection.remark_name,stableKey,storeKey,market,asin,parentAsin,title,type,eligible?1:0)
  queue(`INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_id,store_key,store_name,marketplace_id,asin,parent_asin,product_name,identity_type,mapping_status,identity_verified,conflict_reason,sync_id)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET store_name=excluded.store_name,parent_asin=excluded.parent_asin,product_name=COALESCE(NULLIF(excluded.product_name,''),product_name),identity_type=excluded.identity_type,mapping_status=excluded.mapping_status,identity_verified=excluded.identity_verified,conflict_reason=excluded.conflict_reason,sync_id=excluded.sync_id,last_sync_at=unixepoch(),updated_at=unixepoch()`,
    disc,owner,connection.id,identity,customerId,storeKey,storeKey,storeName,market,asin,parentAsin,title,type,eligible?'verified':type==='conflict'?'conflict':'unknown',eligible?1:0,reason,syncId)
  for(const x of rows)queue(`INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku,title,source_json) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner_id,discovery_product_id,sku) DO UPDATE SET title=COALESCE(NULLIF(excluded.title,''),title),source_json=excluded.source_json,last_sync_at=unixepoch()`,icUid('sku'),owner,disc,asin,x.sku,x.title,JSON.stringify({source:'sp_api',parent_skus:x.parentSkus,marketplace_id:market}))
  queue(`INSERT INTO ic_product_sources(id,owner_id,product_identity_id,connection_id,discovery_product_id,source_type,external_store_id,asin,sku) VALUES(?,?,?,?,?,'amazon_api',?,?,?) ON CONFLICT(owner_id,connection_id,discovery_product_id) DO UPDATE SET last_sync_at=unixepoch(),sku=excluded.sku`,icUid('src'),owner,identity,connection.id,disc,seller,asin,rows[0].sku)
  if(type!=='parent_group'||admissions.has(asin)){
   const old=admissions.get(asin)
   const status=!eligible?'blocked':old?.status==='blocked'?(old.ops_enabled?'initializing':'pending'):old?.status||'pending'
   queue(`INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,connection_name,customer_id,store_id,store_name,asin,status,identity_verified,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET store_name=excluded.store_name,status=excluded.status,identity_verified=excluded.identity_verified,reason=excluded.reason,updated_at=unixepoch()`,old?.id||icUid('adm'),owner,identity,disc,connection.id,connection.remark_name,customerId,storeKey,storeName,asin,status,eligible?1:0,reason||old?.reason||'新发现商品默认关闭，待人工开启')
  }
  while(writes.length>=50)await db.batch(writes.splice(0,50))
 }
 delete cfg.catalogStage
 queue("UPDATE ic_connections SET scope_json=?,external_account_id=?,customer_bind=?,conn_status='connected',auth_status='valid',last_error='',last_verified_at=unixepoch(),updated_at=unixepoch() WHERE owner_id=? AND id=?",JSON.stringify(cfg),seller,customerId,owner,connection.id)
 if(writes.length)await db.batch(writes)
 const partial=result.total>items.length||!!result.cursor
 return {ok:true,message:(partial?'已同步部分商品（Amazon 单次搜索上限或返回不完整）':'同步完成')+' · '+items.length+' 个 SKU，'+verified+' 个已核实 ASIN'+(unknown?'，'+unknown+' 个待核实':'')+'。新商品默认关闭准入。'}
}
