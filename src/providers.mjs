import {icOne,encryptConfig,decryptConfig,icConnectionCreds,icMcpOpen} from './integration_core.mjs'
import {sifTransportConfig,SIF_ENDPOINT} from './sif_mcp.mjs'

const api='https://api.apify.com/v2/'
const actor='hyperbach~amazon-product-details-scraper'
const ling='https://openmcp.lingxing.com/mcp-servers/lingxing-mcp'
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)
async function json(url,options){
 const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)})
 if(!r.ok)throw Error('api')
 return r.json()
}
export async function apify(db,owner,master,f,done){
 const op=f.get('op'),ctx=[owner,'apify_listing_v1']
 const row=await icOne(db,'SELECT encrypted_config FROM apify_listing_config WHERE owner_id=?',owner)
 const token=op==='save-apify'?f.get('key')?.trim():row&&(await decryptConfig(master,ctx,row.encrypted_config)).token
 if(!/^apify_api_[a-zA-Z0-9_-]{10,200}$/.test(token||''))return done('请填写有效的 Apify API Token')
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'}
 if(op==='scrape'){
  const asin=f.get('asin')?.toUpperCase().trim()
  if(!/^[A-Z0-9]{10}$/.test(asin||'')||f.get('confirm')!=='yes')return done('请检查 ASIN 并确认费用')
  try{
   const r=await json(api+'actors/'+actor+'/runs?maxTotalChargeUsd=0.01&timeout=300&restartOnError=false&waitForFinish=0',{method:'POST',headers,body:JSON.stringify({products:[asin],marketplace:'com',marketplaces:[],maxItems:1,maxVariantsPerProduct:0,includeSellerDetails:false})})
   if(!validId(r.data?.id))throw Error()
   return done('已提交 '+asin+' 的抓取任务，完成后可在 Apify 查看结果','&run='+r.data.id)
  }catch{return done('未确认抓取是否启动，请先在 Apify 核对运行记录，避免重复计费')}
 }
 const res=await json(api+'users/me',{headers})
 if(!validId(res.data?.id))throw Error('account')
 if(op==='save-apify'){
  const sealed=await encryptConfig(master,ctx,{token})
  await db.prepare("INSERT INTO apify_listing_config(owner_id,encrypted_config,masked_hint,account_id,verified_at) VALUES(?,?,'',?,unixepoch()) ON CONFLICT(owner_id) DO UPDATE SET encrypted_config=excluded.encrypted_config,masked_hint='',account_id=excluded.account_id,verified_at=unixepoch()").bind(owner,sealed,res.data.id).run()
 }else await db.prepare("UPDATE apify_listing_config SET verified_at=unixepoch() WHERE owner_id=? AND encrypted_config=?").bind(owner,row.encrypted_config).run()
 return done('Apify 账号验证成功，未启动抓取')
}
export async function configure(db,owner,master,f,done){
 const kind=f.get('kind'),id=f.get('id'),read=k=>(f.get(k)||'').trim()
 if(!['lingxing_mcp','sif_mcp'].includes(kind))throw Error('kind')
 const source=kind,sub='mcp'
 const old=id?await icOne(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND source_type=? AND subtype=? AND config_status='enabled'",owner,id,source,sub):null
 if(id&&!old)throw Error('scope')
 const save=f.get('op')==='configure',label=read('label')||old?.remark_name
 if(!label||label.length>80)return done('请填写连接备注')
 const key=read('key'),cid=old?.id||crypto.randomUUID()
 let cfg
 if(!save)cfg=await icConnectionCreds(db,owner,master,old)
 else if(old)cfg={...await icConnectionCreds(db,owner,master,old),key}
 else cfg=kind==='sif_mcp'?{address:SIF_ENDPOINT,key}:{address:ling,key,header_name:'X-Mcp-Key'}
 if(Object.values(cfg).some(v=>typeof v==='string'&&v.length>4096))throw Error('length')
 let count=0,tools=[]
 try{
   const c=kind==='sif_mcp'?sifTransportConfig(cfg):cfg
   if(!c.key||c.address!==(kind==='sif_mcp'?SIF_ENDPOINT:ling))throw Error('address')
   tools=await (await icMcpOpen(c.address,c.key,18000,c.header_name)).listTools()
   count=tools.length
   if(!count)throw Error('tools')
 }catch(err){
  if(old&&!save)await db.prepare("UPDATE ic_connections SET conn_status='error' WHERE owner_id=? AND id=?").bind(owner,id).run()
  return done('验证未通过，请检查密钥、接口权限或网络。原凭证未更改。')
 }
 const changes=[]
 if(old)changes.push(db.prepare("UPDATE ic_connections SET remark_name=?,auth_status='valid',conn_status='connected',last_error='',last_verified_at=unixepoch(),tool_count=? WHERE owner_id=? AND id=?").bind(old.remark_name,count,owner,cid))
 else {
  const principal=kind==='lingxing_mcp'?read('principal'):''
  if(kind==='lingxing_mcp'&&!/^\d{1,25}$/.test(principal))return done('请填写领星负责人 UID')
  changes.push(db.prepare("INSERT INTO ic_connections(id,owner_id,source_type,subtype,remark_name,address,auth_type,customer_bind,scope_json,config_status,conn_status,auth_status,tool_count,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,'enabled','connected','valid',?,unixepoch())").bind(cid,owner,source,sub,label,cfg.address||'',kind==='sif_mcp'?'bearer':'x_mcp_key',principal,JSON.stringify(principal?{principal_uid:principal}:{}),count))
 }
 if(save){
  const sealed=await encryptConfig(master,[owner,cid],cfg)
  if(old)changes.push(db.prepare("UPDATE ic_credential_versions SET encrypted_config=?,masked_hint='',verified_at=unixepoch() WHERE owner_id=? AND connection_id=? AND status='active'").bind(sealed,owner,cid))
  else changes.push(db.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,status,verified_at,activated_at) VALUES(?,?,?,1,?,'active',unixepoch(),unixepoch())").bind(crypto.randomUUID(),owner,cid,sealed))
 }
 if(kind==='sif_mcp'){
  const allowed=new Set(['market_get_asin_profile','market_get_asin_keyword_signals','market_get_keyword_demand','market_get_keyword_history','market_get_keyword_competition','market_assess_keyword_promotion','market_get_keyword_root_trend','ops_get_listing_traffic_overview','ops_get_asin_traffic_trend'])
  for(const tool of tools)if(allowed.has(tool.name))changes.push(db.prepare("INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type,status) VALUES(?,?,?,?,'read','discovered') ON CONFLICT(owner_id,connection_id,tool_id) DO NOTHING").bind(crypto.randomUUID(),owner,cid,tool.name))
 }
 await db.batch(changes)
 return done(label+(save?' 已验证并保存':' 验证成功'))
}
