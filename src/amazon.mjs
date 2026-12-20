export const reasons={ok:'已验证',missing:'未找到美国站授权',lwa:'令牌换取失败',limited:'请求受限',denied:'权限不足',error:'服务暂不可用'}
export async function verifyAmazon(db,owner,service){
 if(owner!==1)throw Error('admin')
 let data
 try{
  const r=await service.fetch('https://amazon.internal/verify-us',{method:'POST',signal:AbortSignal.timeout(26000)})
  if(r.ok)data=await r.json();else console.warn('Amazon service status',r.status)
 }catch(err){console.warn('Amazon service unavailable',err.name,err.message?.slice(0,120))}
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
