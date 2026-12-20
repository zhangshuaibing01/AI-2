import {verifyAmazon,reasons} from './amazon.mjs'
import {icAll,icOne,icConnectionCreds,syncLingxingProducts,enableAdmission,disableAdmission} from "./integration_core.mjs"
import {configure,apify} from './providers.mjs'
const css=`<style>
.hub{max-width:1240px;margin:auto}
.hub header{margin:4px 0 24px}
.hub h1{font-size:28px;letter-spacing:.02em;margin:0 0 5px}
.hub p{color:var(--muted);margin:0}
.hub button,.hub summary,.hub input:not([type=checkbox]),.hub .go{min-height:44px;font-size:16px}
.hub .quiet,.hub summary{border:1px solid #cddce1;border-radius:8px;background:white;color:#245265;font-size:15px;padding:9px 14px}
.hub summary{display:inline-flex;align-items:center;gap:10px;list-style:none}
.hub summary::-webkit-details-marker{display:none}
.hub summary:after{content:"⌄";font-size:16px;line-height:1;transform:translateY(-2px)}
.hub details[open]>summary:after{transform:rotate(180deg)}
.hub .quiet:hover,.hub summary:hover{background:#edf8f7;color:var(--hover);border-color:#86bcb6}
.hub .tabs{display:flex;gap:28px;border-bottom:1px solid #d6e1e7;margin-bottom:24px}
.hub .tabs a{padding:6px 3px 12px;color:var(--muted);font-weight:500;font-size:16px}
.hub .tabs a[aria-current]{color:var(--accent);border-bottom:3px solid;font-weight:650}
.hub .cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.hub .tile{display:flex;flex-direction:column;box-shadow:0 3px 12px #20395705;margin:0;padding:24px;border-radius:16px}
.hub .top{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.hub .top h2{margin:0 auto 0 0;font-size:20px}
.hub .mark{display:grid;place-items:center;width:46px;height:46px;border-radius:13px;color:var(--brand);background:var(--wash)}
.hub .state{font-size:13px;display:inline-flex;align-items:center;gap:7px;border-radius:30px;background:#f0f3f7;color:#536678;padding:4px 11px;white-space:nowrap}
.hub .state:before{content:"";width:7px;height:7px;background:currentColor;border-radius:50%}
.hub .ok{background:#e4f7ef;color:#096849}
.hub .bad{background:#fff1df;color:#93460c}
.hub .desc{margin:15px 0 17px}
.hub .info{color:var(--muted);font-size:14px;margin:4px 0}
.hub .actions{display:flex;gap:10px;align-items:start;flex-wrap:wrap;margin-top:auto;border-top:1px solid #e8edf1;padding-top:16px}
.hub details,.hub form{border:0;padding:0;margin:0}
.hub details[open]{flex-basis:100%;width:100%}
.hub .actions details[open] form,.hub .fields{background:#f5f8fa;padding:16px;margin-top:10px;border-radius:10px}
.hub .fields form{margin-top:10px}
.hub label{display:block;font-size:14px;font-weight:600;margin-bottom:12px}
.hub input:not([type=checkbox]){width:100%;display:block;margin-top:4px;font-weight:400}
.hub input[type=checkbox]{width:17px;height:17px;vertical-align:middle;accent-color:var(--accent)}
.hub .go{display:inline-flex;align-items:center;background:var(--accent);color:white;padding:8px 16px;border-radius:8px}
.hub .how{margin-top:22px;background:#e7f3f2;color:#164d4b;border-radius:12px;padding:18px 22px}
.hub .how h3{font-size:16px;margin-bottom:3px}
.hub .how div{max-width:80%}
.hub .notice{padding:14px 18px;background:#e5edf8;border-radius:10px;margin-bottom:18px;overflow-wrap:anywhere}
.hub .notice a{text-decoration:underline}
.hub .pair{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.hub .pair input{flex:1;min-width:150px;margin:0}
.hub .product{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-top:1px solid #dfe8ef;margin-top:18px;padding-top:18px}
.hub .product div{flex:1;min-width:min(100%,200px)}
.hub .product strong{font-size:16px}
.hub .blank{text-align:center;padding:36px 8px 16px}
.hub .blank h2{margin:8px 0}
@media(max-width:1050px) and (min-width:961px), (max-width:760px){.hub .cards{grid-template-columns:minmax(0,1fr)}.hub .how div{max-width:100%}}
@media(max-width:540px){.hub .tile,.hub section{padding:16px}.hub .top{gap:8px}.hub .top h2{font-size:17px}.hub .mark{width:36px;height:36px}.hub .state{padding:4px 8px}.hub h1{font-size:23px}.hub header{margin:0 0 16px}.hub .tabs{margin-bottom:16px}.hub .cards{gap:14px}.hub .quiet,.hub summary{padding:9px 11px}.hub .how{padding:16px}}
</style>`
const icons=[
 ['#2065cf','#eaf2ff','<path d="M4 23 14 5h6l-10 18zm11 0 6-10 6 10z" fill="currentColor"/>'],
 ['#6a49c2','#f1edff','<g stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 23v-8m7 8V8m7 15V12m7 11V5"/></g>'],
 ['#233344','#fff3df','<text x="8" y="20" font-family="Georgia,serif" font-size="26" font-weight="bold" fill="currentColor">a</text><path d="M3 22q11 8 24 0m-5 0h5l-2 5" fill="none" stroke="#d67900" stroke-width="2"/>'],
 ['#137e6f','#e6f5f0','<path d="M3 4h23L15 24z" fill="#ff9950"/><path d="M3 4h12v20L3 17z" fill="#298d87"/><path d="M15 13 27 7v10L15 25z" fill="#445abd"/>']
]
const stamp=t=>t?new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'暂无'
const ok=c=>c?.auth_status==='valid'&&c.conn_status==='connected'
const state=(label,cls='')=>'<span class="state '+cls+'">'+label+'</span>'
const badge=c=>!c?state('未配置'):ok(c)?state('已验证','ok'):state('待验证','bad')
const field=(name,title,type='password')=>'<label>'+title+'<input name="'+name+'" type="'+type+'" autocomplete="'+(type==='password'?'new-password':'off')+'" maxlength="'+(name==='label'?80:4096)+'" required></label>'
const fold=(title,content)=>'<details><summary>'+title+'</summary>'+content+'</details>'
const box=(i,title,status,desc,info,actions)=>{
 const [brand,wash,svg]=icons[i]
 return `<section class="tile"><div class="top"><div class="mark" style="--brand:${brand};--wash:${wash}"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 30 30">${svg}</svg></div><h2>${title}</h2>${status}</div><p class="desc">${desc}</p><div style="margin-bottom:16px">${info}</div><div class="actions">${actions}</div></section>`
}
export async function settings(db,owner,e,q){
 const conns=await icAll(db,"SELECT id,remark_name,source_type,subtype,last_error,auth_status,conn_status,last_verified_at FROM ic_connections WHERE owner_id=? AND config_status='enabled' AND (source_type IN ('lingxing_mcp','sif_mcp') OR (source_type='amazon_api' AND auth_type='service_binding' AND address='amazon-api-integration')) ORDER BY updated_at DESC",owner)
 const ap=await icOne(db,'SELECT verified_at FROM apify_listing_config WHERE owner_id=?',owner)
 const products=q.get('view')==='products',base='/workspace?tab=6',productLink=base+'&amp;view=products'
 const form=(id,op,body,kind='')=>`<form method="post" action="/manage"><input type="hidden" name="id" value="${e(id)}"><input type="hidden" name="op" value="${op}"><input type="hidden" name="kind" value="${kind}">${body}</form>`
 const find=k=>conns.find(c=>c.source_type===k||c.subtype===k)
 const lx=find('lingxing_mcp'),sif=find('sif_mcp'),sp=find('sp_api'),ads=find('ads_api')
 const sync=lx?form(lx.id,'sync','<button>同步领星商品</button>'):''
 const run=q.get('run'),result=/^[\w-]{1,100}$/.test(run||'')?'　<a target="_blank" rel="noopener" href="https://console.apify.com/actors/runs/'+run+'">查看运行结果 ↗</a>':''
 const head=css+`<div class="hub"><header><div><h1>数据源与商品</h1><p>管理接口授权，选择进入工作台的商品。</p></div><form method="post" action="/logout"><button class="quiet">退出登录</button></form></header>
 <nav class="tabs"><a ${products?'':'aria-current="page"'} href="${base}">数据源连接</a><a ${products?'aria-current="page"':''} href="${productLink}">商品准入</a></nav>`+(q.get('message')?'<div class="notice" role="status">'+e(q.get('message'))+result+'</div>':'')
 if(products){
  const term=(q.get('find')||'').trim().slice(0,100)
  const list=await icAll(db,"SELECT a.id,a.asin,a.store_name,a.ops_enabled,d.product_name FROM ic_product_admissions a JOIN ic_discovered_products d ON d.owner_id=a.owner_id AND d.id=a.discovery_product_id WHERE a.owner_id=? AND a.identity_verified=1 AND d.identity_type IN ('child','standalone') AND (a.asin LIKE ? OR d.product_name LIKE ?) ORDER BY a.ops_enabled DESC,a.asin LIMIT 100",owner,'%'+term+'%','%'+term+'%')
  return head+'<section><div class="row"><form class="pair" action="/workspace"><input type="hidden" name="tab" value="6"><input type="hidden" name="view" value="products"><input name="find" aria-label="ASIN 或标题" placeholder="搜索 ASIN 或商品标题" value="'+e(term)+'"><button class="quiet">搜索</button></form>'+sync+'</div>'+(list.length?'<p class="info">最多显示 100 条，可按 ASIN 搜索。同步后需手动准入。</p>'+list.map(p=>'<div class="product"><div><strong>'+e(p.asin)+'</strong>　'+e(p.store_name)+'<p>'+e(p.product_name)+'</p></div>'+form(p.id,p.ops_enabled?'off':'on',p.ops_enabled?'<button class="quiet">关闭准入</button>':'<button>准入商品</button>')+'</div>').join(''):'<div class="blank"><h2>'+(term?'没有匹配的商品':'暂无可准入商品')+'</h2><p>'+(term?'请调整关键词或清空搜索。':lx?'先同步领星商品，再按 ASIN 选择。':'请先连接领星 MCP。')+'</p></div>')+'</section></div>'
 }
 const info=c=>c?'<div class="info">'+e(c.remark_name)+'　·　上次验证 '+stamp(c.last_verified_at)+'</div>':'<div class="info">尚未添加授权</div>'
 const verify=(c,k)=>c?form(c.id,'verify','<button class="quiet">验证连接</button>',k):''
 const mcp=(c,k)=>verify(c,k)+fold(c?'更新密钥':'配置连接',form(c?.id,'configure',(c?'':field('label','连接备注','text')+(k==='lingxing_mcp'?field('principal','领星负责人 UID','text'):''))+field('key',k==='lingxing_mcp'?'领星 X-Mcp-Key':'SIF Secret Key')+'<button>验证并保存</button>',k))
 const amazon=(c,label)=>'<div class="info">'+label+'　'+(!c?state('待验证'):ok(c)?badge(c):state(Object.hasOwn(reasons,c.last_error)?reasons[c.last_error]:'验证失败','bad'))+'</div>'
 const apiState=ok(sp)&&ok(ads)?state('已验证','ok'):ok(sp)||ok(ads)?state('部分已验证','bad'):sp||ads?state('验证失败','bad'):state('待验证')
 const scrape=ap?fold('抓取商品',form('','scrape',field('asin','美国站 ASIN','text')+'<label><input type="checkbox" required name="confirm" value="yes"> 确认运行一次 Apify，可能计费。每次提交一个商品。</label><button>确认抓取</button>')):''
 return head+'<div class="cards">'+
 box(0,'领星 MCP',badge(lx),'同步店铺商品，读取销量、广告、利润与库存。',info(lx),mcp(lx,'lingxing_mcp'))+
 box(1,'SIF MCP',badge(sif),'查询竞品表现、关键词排名和市场需求趋势。',info(sif),mcp(sif,'sif_mcp'))+
 box(2,'亚马逊 API',apiState,'美国站 · 通过 amazon-api-integration 验证授权。',amazon(sp,'卖家 SP-API')+amazon(ads,'广告 Ads API')+'<div class="info">上次检查 '+stamp(sp?.last_verified_at)+'</div>',form('','verify-amazon','<button>验证连接</button>'))+
 box(3,'Apify',ap?state('已配置','ok'):state('未配置'),'按 ASIN 抓取亚马逊前台商品详情、图片与卖点。','<div class="info">'+(ap?'上次验证 '+stamp(ap.verified_at)+' · 验证账号不启动抓取':'使用 Apify API Token 连接')+'</div>',(ap?form('','verify-apify','<button class="quiet">验证账号</button>'):'')+fold(ap?'更新密钥':'配置连接',form('','save-apify',field('key','Apify API Token')+'<button>验证并保存</button>'))+scrape)+
 '</div><div class="row how"><div><h3>商品准入</h3>从领星同步商品，再选择要分析的 ASIN。同步不会自动准入。</div><div class="pair">'+sync+'<a class="quiet" href="'+productLink+'">管理商品 →</a></div></div><p class="info">时间为北京时间。状态取自最近一次验证记录。</p></div>'
}
export async function manage(request,db,owner,master,redirect,reply,service){
 if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return reply("表单格式无效",415)
 const f=new URLSearchParams(await request.text()),op=f.get('op'),id=f.get('id')
 const done=(m,extra='')=>redirect('/workspace?tab=6'+(['sync','on','off'].includes(op)?'&view=products':'')+'&message='+encodeURIComponent(m)+extra)
 try{
 if(op==='verify-amazon'){
  const r=await verifyAmazon(db,owner,service)
  return done('美国站卖家 · '+reasons[r.sp]+'　广告 · '+reasons[r.ads])
 }
 if(['verify-apify','save-apify','scrape'].includes(op))return await apify(db,owner,master,f,done)
 if(['verify','configure'].includes(op))return await configure(db,owner,master,f,done)
 if(['on','off'].includes(op)){
  const a=await icOne(db,"SELECT * FROM ic_product_admissions WHERE owner_id=? AND id=?",owner,id)
  if(!a||op==='on'&&(!a.external_accessible||['blocked','auth_invalid'].includes(a.status)))return done('商品授权受限')
  const r=await (op==='on'?enableAdmission:disableAdmission)(db,owner,id)
  return done(r.ok?'准入状态已更新':r.error)
 }
 if(op!=='sync')return reply('无效操作',400)
 const conn=await icOne(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status='enabled' AND source_type='lingxing_mcp'",owner,id)
 if(!conn)return reply('连接不可用',403)
 const r=await syncLingxingProducts(db,owner,conn,await icConnectionCreds(db,owner,master,conn))
 return done(r.ok?'已读取 '+r.fetched+' 条，'+(r.partial?'部分数据未完成，请检查连接':'请手动选择准入商品'):'同步失败，请检查领星授权')
 }catch{return done('操作未完成，请检查连接与授权')}
}
