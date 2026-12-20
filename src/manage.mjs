import {verifyAmazon,reasons} from './amazon.mjs'
import {icAll,icOne,icConnectionCreds,syncLingxingProducts,enableAdmission,disableAdmission} from "./integration_core.mjs"
import {configure,apify} from './providers.mjs'
const css=`<style>
.hub{max-width:1240px;margin:auto}
.hub header{margin:4px 0 26px;align-items:flex-start}
.hub header p{max-width:65ch}
.hub header form{margin-top:2px}
.hub h1{font-size:28px;letter-spacing:.02em;margin:0 0 5px}
.hub p{color:var(--muted);margin:0}
.hub button,.hub summary,.hub input:not([type=checkbox]),.hub .go{min-height:44px;font-size:16px}
.hub .quiet,.hub summary{border:1px solid #cddce1;border-radius:8px;background:white;color:#245265;font-size:15px;padding:9px 14px}
.hub summary{display:inline-flex;align-items:center;gap:10px;list-style:none}
.hub summary::-webkit-details-marker{display:none}
.hub summary:after{content:"⌄";font-size:16px;line-height:1;transform:translateY(-2px)}
.hub details[open]>summary:after{transform:rotate(180deg)}
.hub .quiet:hover,.hub summary:hover{background:#edf8f7;color:var(--hover);border-color:#86bcb6}
.hub .cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.hub .tile{display:flex;flex-direction:column;box-shadow:0 4px 18px #20395708;margin:0;padding:24px;border-radius:16px;min-height:260px}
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
.hub .notice{padding:14px 18px;background:#e5edf8;border-radius:10px;margin-bottom:18px;overflow-wrap:anywhere}
.hub .notice a{text-decoration:underline}
.hub .blank{text-align:center;padding:36px 8px 16px}
.hub .blank h2{margin:8px 0;font-size:19px}
.hub select{min-height:44px;font-size:16px;max-width:100%;min-width:0}
.hub .metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:20px}
.hub .metric{padding:18px 20px;margin:0;border-radius:14px}
.hub .metric b{font-size:30px;margin-top:2px}
.hub .metric b.green{color:var(--accent)}
.hub .sync-panel{display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap;margin-bottom:20px}
.hub .sync-panel h2{margin:0 0 3px}
.hub .sync-panel form{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.hub .sync-panel select{max-width:250px}
.hub .catalog{padding:0;overflow:hidden}
.hub .filters{padding:20px;display:grid;grid-template-columns:minmax(180px,2fr) minmax(124px,1fr) minmax(124px,1fr) minmax(116px,1fr) minmax(84px,.65fr) auto;gap:12px;align-items:end}
.hub .filters label{margin:0;min-width:0}
.hub .filters select{width:100%;margin-top:4px;display:block}
.hub .filters input{min-width:0}
.hub .listing-summary{padding:0 20px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.hub .listing-summary a{font-size:14px}
.hub .product-grid{display:grid;grid-template-columns:minmax(0,2.3fr) minmax(0,1.25fr) minmax(0,1fr) minmax(125px,.85fr);gap:18px;align-items:center;padding:17px 20px;border-top:1px solid #e3eaef}
.hub .table-head{background:#f5f8fa;color:var(--muted);font-size:13px;font-weight:650;padding-top:10px;padding-bottom:10px}
.hub .product-grid>div{min-width:0}
.hub .product-grid .asin{font-size:16px;font-weight:700;color:#173c51;letter-spacing:.025em}
.hub .product-grid p{font-size:14px;line-height:1.5;margin-top:3px;overflow-wrap:anywhere}
.hub .product-grid .store{font-weight:550}
.hub .product-grid .admission-action{justify-self:end}
.hub .product-grid form{width:100%}
.hub .switch{display:inline-flex;gap:9px;align-items:center;justify-content:flex-start;border:1px solid #d6e0e5;color:#4c6271;background:#fff;border-radius:9px;padding:9px 11px;font-size:14px;white-space:nowrap;min-width:126px}
.hub .switch:hover{background:#f0f7f6;border-color:#83bcb6;color:var(--hover)}
.hub .switch.is-on{color:#096849;border-color:#a8d7c6;background:#f0faf5}
.hub .switch[disabled]{cursor:not-allowed;opacity:.65}
.hub button:active:not([disabled]),.hub summary:active{transform:translateY(1px)}
.hub .track{width:32px;height:19px;background:#8b9ba6;border-radius:20px;position:relative;flex:none}
.hub .track:after{content:"";position:absolute;top:3px;left:3px;width:13px;height:13px;background:#fff;border-radius:50%}
.hub .is-on .track{background:#11815d}
.hub .is-on .track:after{left:16px}
.hub .pagination{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 20px;border-top:1px solid #e3eaef}
.hub .pagination .quiet,.hub .quiet.link{display:inline-flex;align-items:center;min-height:44px}
.hub .pagination nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.hub .pagination .disabled{padding:9px 14px;color:#75848e;font-size:14px}
.hub .note{margin-top:14px;line-height:1.65;font-size:13px}
@media(max-width:1160px){.hub .filters{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.hub .filters label:first-child{grid-column:span 2}.hub .filters button{align-self:end;justify-self:start}}
@media(max-width:720px){.hub .product-grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px 18px;padding:15px 16px}.hub .product-grid>div:first-child{grid-column:span 2}.hub .table-head{display:none}.hub .product-grid .admission-action{justify-self:start;grid-column:span 2}.hub .product-grid .mobile-label:before{content:attr(data-label);display:block;font-size:13px;color:var(--muted)}.hub .metrics{gap:8px}.hub .metric{padding:12px 10px}.hub .metric b{font-size:25px}.hub .filters,.hub .listing-summary,.hub .pagination{padding-left:16px;padding-right:16px}.hub .sync-panel form,.hub .sync-panel select{width:100%;max-width:100%}}
@media(max-width:380px){.hub .filters{grid-template-columns:minmax(0,1fr)}.hub .filters label:first-child{grid-column:auto}.hub .metric{padding:10px 8px}.hub .metric p{font-size:13px}}
@media(max-width:1050px) and (min-width:961px), (max-width:760px){.hub .cards{grid-template-columns:minmax(0,1fr)}}
@media(max-width:540px){.hub .tile,.hub section{padding:16px}.hub .top{gap:8px}.hub .top h2{font-size:17px}.hub .mark{width:36px;height:36px}.hub .state{padding:4px 8px}.hub h1{font-size:23px}.hub header{margin:0 0 16px}.hub .cards{gap:14px}.hub .quiet,.hub summary{padding:9px 11px}}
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
const badge=c=>!c?state('未配置'):ok(c)?state('已验证','ok'):c.conn_status==='error'||c.auth_status==='invalid'?state('验证失败','bad'):state('待验证','bad')
const field=(name,title,type='password')=>'<label>'+title+'<input name="'+name+'" type="'+type+'" autocomplete="'+(type==='password'?'new-password':'off')+'" maxlength="'+(name==='label'?80:4096)+'" required></label>'
const fold=(title,content)=>'<details><summary>'+title+'</summary>'+content+'</details>'
const box=(i,title,status,desc,info,actions)=>{
 const [brand,wash,svg]=icons[i]
 return `<section class="tile" data-block="W0${i+1}"><div class="top"><div class="mark" style="--brand:${brand};--wash:${wash}"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 30 30">${svg}</svg></div><h2>${title}</h2>${status}</div><p class="desc">${desc}</p><div style="margin-bottom:16px">${info}</div><div class="actions">${actions}</div></section>`
}
const manageForm=(e,id,op,body,kind='',extra='')=>`<form method="post" action="/manage"><input type="hidden" name="id" value="${e(id)}"><input type="hidden" name="op" value="${op}"><input type="hidden" name="kind" value="${kind}">${extra}${body}</form>`
const pageHead=(e,q,code,title,desc)=>{
 const run=q.get('run'),result=code==='P01'&&/^[\w-]{1,100}$/.test(run||'')?'　<a target="_blank" rel="noopener" href="https://console.apify.com/actors/runs/'+run+'">查看运行结果 ↗</a>':''
 return css+`<div class="hub" data-page="${code}"><header><div><h1>${title}</h1><p>${desc}</p></div><form method="post" action="/logout"><button class="quiet">退出登录</button></form></header>`+(q.get('message')?'<div class="notice" role="status">'+e(q.get('message'))+result+'</div>':'')
}
export async function settings(db,owner,e,q){
 const conns=await icAll(db,"SELECT id,remark_name,source_type,subtype,last_error,auth_status,conn_status,last_verified_at FROM ic_connections WHERE owner_id=? AND config_status='enabled' AND (source_type IN ('lingxing_mcp','sif_mcp') OR (source_type='amazon_api' AND auth_type='service_binding' AND address='amazon-api-integration')) ORDER BY updated_at DESC",owner)
 const ap=await icOne(db,'SELECT verified_at FROM apify_listing_config WHERE owner_id=?',owner)
 const form=(id,op,body,kind='')=>manageForm(e,id,op,body,kind)
 const find=k=>conns.find(c=>c.source_type===k||c.subtype===k)
 const lx=find('lingxing_mcp'),sif=find('sif_mcp'),sp=find('sp_api'),ads=find('ads_api')
 const head=pageHead(e,q,'P01','插件对接','管理数据源授权与连接状态。')
 const info=c=>c?'<div class="info">'+e(c.remark_name)+'　·　上次验证 '+stamp(c.last_verified_at)+'</div>':'<div class="info">尚未添加授权</div>'
 const verify=(c,k)=>c?form(c.id,'verify','<button>验证连接</button>',k):''
 const mcp=(c,k)=>verify(c,k)+fold(c?'更新密钥':'配置连接',form(c?.id,'configure',(c?'':field('label','连接备注','text')+(k==='lingxing_mcp'?field('principal','领星负责人 UID','text'):''))+field('key',k==='lingxing_mcp'?'领星 X-Mcp-Key':'SIF Secret Key')+'<button>验证并保存</button>',k))
 const amazon=(c,label)=>'<div class="info">'+label+'　'+(!c?state('待验证'):ok(c)?badge(c):state(Object.hasOwn(reasons,c.last_error)?reasons[c.last_error]:'验证失败','bad'))+'</div>'
 const apiState=ok(sp)&&ok(ads)?state('已验证','ok'):ok(sp)||ok(ads)?state('部分已验证','bad'):sp||ads?state('验证失败','bad'):state('待验证')
 const scrape=ap?fold('抓取商品',form('','scrape',field('asin','美国站 ASIN','text')+'<label><input type="checkbox" required name="confirm" value="yes"> 确认运行一次 Apify，可能计费。每次提交一个商品。</label><button>确认抓取</button>')):''
 return head+'<div class="cards">'+
 box(0,'领星 MCP',badge(lx),'店铺商品、销量、广告、利润与库存。',info(lx),mcp(lx,'lingxing_mcp'))+
 box(1,'SIF MCP',badge(sif),'查询竞品表现、关键词排名和市场需求趋势。',info(sif),mcp(sif,'sif_mcp'))+
 box(2,'亚马逊 API',apiState,'美国站 · 卖家与广告账户授权验证。',amazon(sp,'卖家 SP-API')+amazon(ads,'广告 Ads API')+'<div class="info">上次检查 '+stamp(sp?.last_verified_at)+'</div>',form('','verify-amazon','<button>验证连接</button>'))+
 box(3,'Apify',ap?state('已配置','ok'):state('未配置'),'按 ASIN 抓取亚马逊前台商品详情、图片与卖点。','<div class="info">'+(ap?'上次验证 '+stamp(ap.verified_at)+' · 验证账号不启动抓取':'使用 Apify API Token 连接')+'</div>',(ap?form('','verify-apify','<button>验证账号</button>'):'')+fold(ap?'更新密钥':'配置连接',form('','save-apify',field('key','Apify API Token')+'<button>验证并保存</button>'))+scrape)+
 '</div><p class="note">连接状态取自最近一次验证记录，时间均为北京时间。</p></div>'
}
// P02: selecting existing admission records never changes discovery history or credentials.
const filters=q=>({
 find:(q.get('find')||'').trim().slice(0,100),
 source:(q.get('source')||'').slice(0,120),
 store:(q.get('store')||'').slice(0,160),
 status:['on','off'].includes(q.get('status'))?q.get('status'):'',
 limit:[20,50,100].includes(Number(q.get('limit')))?String(Number(q.get('limit'))):'20',
 page:String(Math.max(1,Math.min(1000000,Math.floor(Number(q.get('page'))) || 1)))
})
export async function admissions(db,owner,e,q){
 const f=filters(q),pageHeadHtml=pageHead(e,q,'P02','商品准入','从领星同步商品，选择需要进入 AI-2 运营工作台的 ASIN。')
 const sources=await icAll(db,"SELECT id,remark_name,auth_status,conn_status,last_verified_at FROM ic_connections WHERE owner_id=? AND source_type='lingxing_mcp' AND config_status='enabled' ORDER BY remark_name,id",owner)
 const stores=await icAll(db,"SELECT DISTINCT a.store_id,a.store_name FROM ic_product_admissions a JOIN ic_connections c ON c.owner_id=a.owner_id AND c.id=a.connection_id WHERE a.owner_id=? AND c.source_type='lingxing_mcp' ORDER BY a.store_name,a.store_id",owner)
 const scope=" FROM ic_product_admissions a JOIN ic_discovered_products d ON d.owner_id=a.owner_id AND d.id=a.discovery_product_id AND d.connection_id=a.connection_id AND d.customer_id=a.customer_id AND d.store_key=a.store_id AND d.asin=a.asin JOIN ic_connections c ON c.owner_id=a.owner_id AND c.id=a.connection_id LEFT JOIN ic_stores s ON s.owner_id=a.owner_id AND s.connection_id=a.connection_id AND s.store_key=a.store_id WHERE a.owner_id=? AND a.identity_verified=1 AND d.identity_verified=1 AND d.identity_type IN ('child','standalone') AND d.marketplace_id='ATVPDKIKX0DER' AND c.source_type='lingxing_mcp'"
 const count=await icOne(db,"SELECT count(*) total,coalesce(sum(a.ops_enabled=1),0) enabled"+scope,owner)
 const condition=[],args=[owner]
 if(f.source){condition.push('a.connection_id=?');args.push(f.source)}
 if(f.store){condition.push('a.store_id=?');args.push(f.store)}
 if(f.status){condition.push('a.ops_enabled=?');args.push(f.status==='on'?1:0)}
 if(f.find){condition.push("(instr(lower(a.asin),lower(?))>0 OR instr(lower(d.product_name),lower(?))>0 OR instr(lower(d.parent_asin),lower(?))>0 OR EXISTS(SELECT 1 FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND instr(lower(k.sku),lower(?))>0))");args.push(f.find,f.find,f.find,f.find)}
 const where=scope+condition.map(x=>' AND '+x).join('')
 const {total}=await icOne(db,'SELECT count(*) total'+where,...args)
 const pages=Math.max(1,Math.ceil(total/Number(f.limit))),page=Math.min(Number(f.page),pages)
 f.page=String(page)
 const list=await icAll(db,"SELECT a.id,a.asin,a.store_name,a.ops_enabled,a.status,a.external_accessible,d.product_name,d.parent_asin,d.mapping_status,c.remark_name,c.config_status,c.auth_status,c.conn_status,s.auth_status store_auth,s.mapping_status store_mapping,(SELECT count(*) FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id) sku_count"+where+" ORDER BY a.store_name,d.parent_asin,a.asin,a.id LIMIT ? OFFSET ?",...args,Number(f.limit),(page-1)*Number(f.limit))
 const href=changes=>'/workspace?'+new URLSearchParams({tab:'7',...f,...changes})
 const hidden=Object.entries(f).map(([k,v])=>`<input type="hidden" name="${k}" value="${e(v)}">`).join('')
 const option=(v,l,selected)=>`<option value="${e(v)}"${v===selected?' selected':''}>${e(l)}</option>`
 const sync=sources.length?manageForm(e,'','sync',`<select name="connection" aria-label="选择要同步的领星连接" required>${sources.map(s=>option(s.id,s.remark_name,f.source||sources[0].id)).join('')}</select><button>同步领星商品</button>`,'',hidden):'<a class="go" href="/workspace?tab=6">配置领星 MCP</a>'
 const stat=(label,n,cls='')=>`<section class="metric"><p>${label}</p><b class="${cls}">${Number(n)||0}</b></section>`
 const filtersHtml=`<form action="/workspace" method="get" class="filters"><input type="hidden" name="tab" value="7">
 <label>搜索商品<input type="search" name="find" placeholder="ASIN、SKU 或商品标题" value="${e(f.find)}" maxlength="100"></label>
 <label>领星连接<select name="source">${option('','全部连接',f.source)}${sources.map(s=>option(s.id,s.remark_name,f.source)).join('')}</select></label>
 <label>店铺<select name="store">${option('','全部店铺',f.store)}${stores.map(s=>option(s.store_id,s.store_name||s.store_id,f.store)).join('')}</select></label>
 <label>准入状态<select name="status">${option('','全部状态',f.status)}${option('on','已准入',f.status)}${option('off','未准入',f.status)}</select></label>
 <label>每页<select name="limit">${[20,50,100].map(n=>option(String(n),n+' 条',f.limit)).join('')}</select></label><button class="quiet">筛选</button>
 </form>`
 const row=p=>{
  const on=!!p.ops_enabled,blocked=!p.external_accessible||['blocked','auth_invalid'].includes(p.status)||p.config_status!=='enabled'||p.auth_status!=='valid'||p.conn_status==='error'||p.store_auth!=='valid'||p.store_mapping==='conflict'||p.mapping_status==='conflict'
  const title=on?'已准入':'未准入', button=`<button type="submit" class="switch${on?' is-on':''}" role="switch" aria-checked="${on}" aria-label="${e('商品 '+p.asin+' 准入')}" ${!on&&blocked?'disabled':''}><span class="track" aria-hidden="true"></span>${title}</button>`
  return `<div class="product-grid"><div><div class="asin">${e(p.asin)}</div><p>${e(p.product_name||'暂无商品标题')}</p></div><div class="mobile-label" data-label="店铺 / 来源"><div class="store">${e(p.store_name||'未命名店铺')}</div><p>${e(p.remark_name)}</p></div><div class="mobile-label" data-label="父体 / SKU"><div>${e(p.parent_asin||'独立商品')}</div><p>${p.sku_count} 个 SKU</p></div><div class="admission-action">${manageForm(e,p.id,on?'off':'on',button,'',hidden)}${blocked?'<p>授权或身份受限</p>':''}</div></div>`
 }
 const empty=`<div class="blank"><h2>${count.total?'没有匹配的商品':'暂无可准入商品'}</h2><p>${count.total?'请调整筛选条件或清空搜索。':sources.length?'使用上方同步按钮读取领星商品，成功后会显示在此处。':'先在插件对接中配置领星 MCP。'}</p>${count.total?'<a class="quiet link" style="margin-top:12px" href="/workspace?tab=7">清空筛选</a>':''}</div>`
 const pager=(n,label,disabled)=>disabled?'<span class="disabled">'+label+'</span>':`<a class="quiet" href="${e(href({page:n}))}">${label}</a>`
 return pageHeadHtml+`<div class="metrics">${stat('已核实商品',count.total)}${stat('已准入',count.enabled,'green')}${stat('未准入',count.total-count.enabled)}</div>
 <section class="sync-panel"><div><h2>同步商品</h2><p>仅同步美国站；新增商品默认关闭准入。</p></div>${sync}</section>
 <section class="catalog" aria-label="商品准入列表">${filtersHtml}<div class="listing-summary"><span class="info">共 ${total} 个符合条件的 ASIN</span><a href="/workspace?tab=7">重置筛选</a></div>
 ${list.length?'<div class="product-grid table-head" aria-hidden="true"><div>商品 / ASIN</div><div>店铺 / 数据源</div><div>父 ASIN / SKU</div><div style="text-align:right">准入开关</div></div>'+list.map(row).join(''):empty}
 <div class="pagination"><span class="info">第 ${page} / ${pages} 页 · ${total?((page-1)*Number(f.limit)+1)+'–'+Math.min(page*Number(f.limit),total):'0'} / ${total} 条</span><nav aria-label="分页">${pager(page-1,'上一页',page<=1)}${pager(page+1,'下一页',page>=pages)}</nav></div></section>
 <p class="note">绿色表示已准入，灰色表示未准入。关闭准入不会删除历史数据；重新开启将建立新的准入版本。</p></div>`
}
export async function manage(request,db,owner,master,redirect,reply,service){
 if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return reply("表单格式无效",415)
 const f=new URLSearchParams(await request.text()),op=f.get('op'),id=op==='sync'?(f.get('connection')||f.get('id')):f.get('id')
 const done=(m,extra='')=>{
  const admission=['sync','on','off'].includes(op),q=new URLSearchParams({tab:admission?'7':'6'})
  if(admission)for(const [k,v] of Object.entries(filters(f)))if(v)q.set(k,v)
  q.set('message',m)
  return redirect('/workspace?'+q+extra)
 }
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
