import {icAll,icOne,icConnectionCreds,syncLingxingProducts,enableAdmission,disableAdmission,discoverTools,encryptConfig} from "./integration_core.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";
export async function settings(db,owner,e,q){
 const conns=await icAll(db,"SELECT id,remark_name,source_type,auth_status,conn_status FROM ic_connections WHERE owner_id=? AND config_status='enabled' AND source_type IN ('lingxing_mcp','sif_mcp')",owner)
 const term=(q.get('find')||'').trim()
 const products=await icAll(db,"SELECT a.id,a.asin,a.store_name,a.ops_enabled,d.product_name FROM ic_product_admissions a JOIN ic_discovered_products d ON d.owner_id=a.owner_id AND d.id=a.discovery_product_id WHERE a.owner_id=? AND a.identity_verified=1 AND d.identity_type IN ('child','standalone') AND (a.asin LIKE ? OR d.product_name LIKE ?) ORDER BY a.ops_enabled DESC,a.asin LIMIT 100",owner,'%'+term+'%','%'+term+'%')
 const form=(id,body)=>'<form action="/manage" method="post"><input type="hidden" name="id" value="'+e(id)+'">'+body+'</form>'
 return '<section><h2>连接授权</h2>'+e(q.get('message'))+conns.map(c=>'<div class="line">'+e(c.remark_name)+' · '+e(c.source_type)+' · '+e(c.auth_status)+' / '+e(c.conn_status)+form(c.id,'<button name="op" value="verify">验证连接</button> '+(c.source_type==='lingxing_mcp'?'<button name="op" value="sync">同步领星商品</button>':'')+'<details><summary>更新密钥</summary><input type="password" autocomplete="off" name="key" placeholder="仅填写新密钥"> <button name="op" value="rotate">验证并更新</button></details>')+'</div>').join('')+'</section><section><h2>商品准入</h2><form action="/workspace"><input type="hidden" name="tab" value="6"><input name="find" placeholder="搜索 ASIN 或标题" value="'+e(term)+'"> <button>搜索</button></form>最多显示 100 条，按 ASIN 可缩小范围。'+products.map(p=>'<div class="line">'+e(p.asin)+' · '+e(p.store_name)+'<br>'+e(p.product_name)+form(p.id,p.ops_enabled?'<button name="op" value="off">关闭准入</button>':'<button name="op" value="on">准入商品</button>')+'</div>').join('')+'</section><form method="post" action="/logout"><button>退出登录</button></form>'
}
export async function manage(request,db,owner,master,redirect,reply){
 if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return reply("表单格式无效",415)
 const f=new URLSearchParams(await request.text()),op=f.get('op'),id=f.get('id')
 const done=m=>redirect('/workspace?tab=6&message='+encodeURIComponent(m))
 try{
 if(['on','off'].includes(op)){
  const a=await icOne(db,"SELECT * FROM ic_product_admissions WHERE owner_id=? AND id=?",owner,id)
  if(!a||op==='on'&&(!a.external_accessible||['blocked','auth_invalid'].includes(a.status)))return done('商品授权受限')
  const r=await (op==='on'?enableAdmission:disableAdmission)(db,owner,id)
  return done(r.ok?'准入状态已更新':r.error)
 }
 const conn=await icOne(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status='enabled' AND source_type IN ('lingxing_mcp','sif_mcp')",owner,id)
 if(!conn)return reply('连接不可用',403)
 const creds=await icConnectionCreds(db,owner,master,conn)
 if(op==='sync'&&conn.source_type==='lingxing_mcp'){
  const r=await syncLingxingProducts(db,owner,conn,creds)
  return done(r.ok?'已读取 '+r.fetched+' 条，'+(r.partial?'部分数据未完成，请检查连接':'请手动选择准入商品'):'同步失败，请检查领星授权')
 }
 if(!['verify','rotate'].includes(op))return reply("无效操作",400)
 if(op==='rotate'){
  const key=(f.get('key')||'').trim()
  if(!key||key.length>2048)return done('密钥格式无效')
  creds.key=key
 }
 const cfg=conn.source_type==='sif_mcp'?sifTransportConfig(creds):creds
 const count=await discoverTools(cfg.address,cfg.key,cfg.header_name)
 if(!count)return done('无法获取工具列表')
 const changes=[db.prepare("UPDATE ic_connections SET auth_status='valid',conn_status='connected',last_error='',last_verified_at=unixepoch(),tool_count=? WHERE owner_id=? AND id=?").bind(count,owner,id)]
 if(op==='rotate')changes.push(db.prepare("UPDATE ic_credential_versions SET encrypted_config=?,masked_hint='',verified_at=unixepoch() WHERE owner_id=? AND connection_id=? AND status='active'").bind(await encryptConfig(master,[owner,id],creds),owner,id))
 await db.batch(changes)
 return done(op==='verify'?'验证成功':'新密钥已验证并保存')
 }catch{return done('未完成，请检查连接与授权')}
}
