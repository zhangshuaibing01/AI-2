import {icAll,icOne,icParse,icRun} from './integration_core.mjs'
import {catalogFacts} from './catalog_facts.mjs'
import {refreshMcpProfile} from './profile_mcp.mjs'

const base='owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=?'
const keys=(owner,p)=>[owner,p.connection_id,p.customer_id,p.store_id,p.marketplace_id,p.asin]
const fields={title:'标题',image_url:'商品图片',brand:'品牌',category:'类目 / 商品类型',variation:'商品属性 / 变体'}
const trim=(x,n=400)=>typeof x==='string'?x.trim().slice(0,n):''
export function safeArchiveFacts(row){
 const title=trim(row?.title)
 return {...catalogFacts(row),...(title?{title}:{})}
}
export async function latestArchiveSync(db,owner,p){
 return icOne(db,'SELECT status,display_json,note,attempted_at,last_success_at FROM p03_catalog_history WHERE '+base+' ORDER BY id DESC LIMIT 1',...keys(owner,p))
}
const messages={denied:'亚马逊商品目录权限不足，请检查 SP-API 授权',limited:'亚马逊接口限流，请稍后重试',missing:'亚马逊未返回当前商品目录',lwa:'亚马逊授权令牌换取失败',invalid:'亚马逊目录请求不符合要求',error:'亚马逊商品目录暂不可用'}
export async function syncArchive({db,owner,selected,scopeSql,master,service,refresh=refreshMcpProfile}){
 const current=()=>icOne(db,`SELECT a.id,a.generation,a.connection_id,a.customer_id,a.store_id,a.asin,a.connection_name,d.id discovery_id,d.marketplace_id,d.parent_asin,c.source_type,c.subtype,c.auth_type,c.address,c.external_account_id${scopeSql} AND a.owner_id=? AND a.id=? AND a.generation=?`,owner,selected.id,selected.generation)
 const p=await current()
 if(!p||p.connection_id!==selected.connection_id||p.asin!==selected.asin)return {status:'failed',note:'准入或授权已变化，请重新选择商品。'}
 const original=await latestArchiveSync(db,owner,p)
 let facts={},failure=''
 try{
  if(p.source_type==='amazon_api'){
   if(p.subtype!=='sp_api'||p.auth_type!=='service_binding'||p.address!=='amazon-api-integration'||!p.external_account_id||p.store_id!=='amazon:'+p.external_account_id+':US'||p.marketplace_id!=='ATVPDKIKX0DER'||!service)throw Error('scope')
   const r=await service.fetch('https://amazon.internal/catalog-item-us',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({asin:p.asin}),signal:AbortSignal.timeout(35000)})
   const data=await r.json()
   if(!r.ok||!data.ok)failure=messages[data.reason]||messages.error
   else if(data.asin!==p.asin||data.marketplaceId!==p.marketplace_id)failure='目录返回的 ASIN 或站点不匹配，未保存'
   else facts=safeArchiveFacts(data.facts)
  }else if(p.source_type==='lingxing_mcp'){
   // Catalog facts are ASIN-level. Use one identified SKU, never an arbitrary SKU from another ASIN.
   const sku=await icOne(db,'SELECT sku FROM ic_product_skus WHERE owner_id=? AND discovery_product_id=? AND asin=? ORDER BY sku LIMIT 1',owner,p.discovery_id,p.asin)
   if(!sku?.sku)failure='当前商品没有已核实 SKU，请先在商品准入同步'
   else{
    const res=await refresh({db,owner,master,scope:{connectionName:p.connection_name,customerId:p.customer_id,storeId:p.store_id,marketplaceId:p.marketplace_id,asin:p.asin,sku:sku.sku},listingOnly:true})
    if(!res?.ok)failure=res?.note||'领星商品资料未取得'
    else facts=safeArchiveFacts(res.snapshot?.listing)
   }
  }else failure='当前数据源暂不支持商品基础资料同步'
 }catch{failure='商品资料读取失败，请检查数据源授权后重试'}
 const after=await current()
 if(!after||after.connection_id!==p.connection_id||after.asin!==p.asin||after.store_id!==p.store_id||after.marketplace_id!==p.marketplace_id||after.customer_id!==p.customer_id||after.parent_asin!==p.parent_asin)return {status:'failed',note:'读取期间商品准入或归属已变化，未保存。'}
 const count=Object.keys(facts).length,missing=Object.keys(fields).filter(k=>!facts[k])
 const status=count?missing.length?'partial':'success':'failed'
 const note=status==='success'?'商品基础信息已同步。':status==='partial'?'部分资料已同步；数据源未返回：'+missing.map(k=>fields[k]).join('、')+'。旧资料仍保留。':(failure||'数据源未返回有效基础资料')+'。原有资料仍保留。'
 // Re-read latest before append so one failed request cannot overwrite a concurrent successful result.
 const prior=await latestArchiveSync(db,owner,p)||original
 const now=Math.floor(Date.now()/1000)
 await icRun(db,'INSERT INTO p03_catalog_history(owner_id,connection_id,customer_id,store_id,marketplace_id,asin,admission_id,generation,status,facts_json,display_json,note,attempted_at,last_success_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',...keys(owner,p),p.id,p.generation,status,JSON.stringify(facts),JSON.stringify({...safeArchiveFacts(icParse(prior?.display_json,{})),...facts}),note,now,count?now:prior?.last_success_at??null)
 return {status,note}
}
