import {verifyAmazon,reasons,syncAmazonProducts} from './amazon.mjs'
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
.hub .tile[data-block="W05"]{grid-column:1/-1;min-height:0;overflow-wrap:anywhere}.hub .tile{display:flex;flex-direction:column;box-shadow:0 4px 18px #20395708;margin:0;padding:24px;border-radius:16px;min-height:260px}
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
.hub .sync-panel select{max-width:330px}
.hub .source-panel{padding:22px;margin-bottom:18px}
.hub .source-panel h2{margin:0 0 4px}
.hub .source-picker{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin-top:16px!important}
.hub .source-picker label{margin:0;flex:1;min-width:min(100%,240px)}
.hub .source-picker select{display:block;width:100%;max-width:100%;margin-top:5px}
.hub .selected-source{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:18px 0 0;margin-top:18px;border-top:1px solid #e3eaef;flex-wrap:wrap}
.hub .selected-source h3{font-size:16px;margin:0 0 4px}
.hub .selected-source form{display:flex;align-items:end;gap:10px;flex-wrap:wrap}
.hub .selected-source label{margin:0;min-width:min(100%,215px)}
.hub .selected-source .info{max-width:60ch}
.hub .selected-source .note{flex-basis:100%;margin-top:0}
@media(max-width:720px){.hub .source-panel{padding:16px}.hub .source-picker,.hub .selected-source form{width:100%}.hub .source-picker label,.hub .selected-source label{flex:1;min-width:100%}}
.hub .catalog{padding:0;overflow:hidden}
.hub .filters{padding:20px;display:grid;grid-template-columns:minmax(180px,2fr) minmax(124px,1fr) minmax(116px,1fr) minmax(84px,.65fr) auto;gap:12px;align-items:end}
.hub .filters label{margin:0;min-width:0}
.hub .filters select{width:100%;margin-top:4px;display:block}
.hub .filters input{min-width:0}
.hub .listing-summary{padding:0 20px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.hub .listing-summary a{font-size:14px}
.hub .shop-tree{padding:0 20px 12px}
.hub .shop-node{border:1px solid #dfe7ed;border-radius:12px;margin-bottom:10px;overflow:hidden;background:#fff}
.hub .tree-toggle{display:grid;grid-template-columns:16px minmax(0,1fr) auto;gap:12px;align-items:center;min-height:58px;padding:13px 16px;color:var(--ink)}
.hub .tree-toggle:hover{background:#f0f7f6;color:var(--hover)}
.hub .tree-toggle[aria-expanded=true]{background:#edf6f5;color:#174f4b}
.hub .tree-triangle{width:0;height:0;border-top:6px solid transparent;border-bottom:6px solid transparent;border-left:8px solid #5b747d;transition:transform .15s}
.hub .tree-toggle[aria-expanded=true] .tree-triangle{transform:rotate(90deg);border-left-color:var(--accent)}
.hub .tree-title{display:block;min-width:0;overflow-wrap:anywhere;font-weight:650;font-size:16px;line-height:1.5}
.hub .tree-subtitle{display:block;font-size:13px;font-weight:400;color:var(--muted);line-height:1.5;margin-top:2px}
.hub .tree-meta{font-size:13px;color:var(--muted);display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px 14px;text-align:right}
.hub .tree-meta .admitted{color:#096849;font-weight:600}
.hub .shop-children{padding:5px 16px 10px 28px;border-top:1px solid #dfe7ed;background:#f8fafb}
.hub .parent-node{border-left:2px solid #d8e6e9;margin-left:5px}
.hub .parent-node+.parent-node{border-top:1px solid #e3eaef}
.hub .parent-node .tree-toggle{min-height:50px;border-radius:6px;padding:10px 12px}
.hub .child-list{margin:0 0 8px 16px;border-left:2px solid #b4d4ce;padding:0 0 4px 12px}
.hub .tree-child{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:center;padding:13px 12px;border-top:1px solid #e3eaef;background:#fff}
.hub .tree-child .asin{font-size:16px;font-weight:650;color:#173c51;letter-spacing:.025em}
.hub .tree-child .child-title{font-size:15px;line-height:1.5;overflow-wrap:anywhere;margin-top:3px}
.hub .tree-child .child-meta{font-size:13px;margin-top:4px}
.hub .tree-child .admission-action{text-align:right}
.hub .tree-empty{font-size:14px;padding:14px 16px;color:var(--muted)}
.hub .branch-pagination{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px 12px}
.hub .branch-pagination nav{display:flex;gap:8px;align-items:center}
.hub .branch-pagination .quiet{display:inline-flex;align-items:center;min-height:44px}
.hub .branch-pagination .disabled{padding:9px 10px;color:#75848e;font-size:14px}
@media(max-width:720px){.hub .shop-tree{padding:0 12px 10px}.hub .tree-toggle{grid-template-columns:12px minmax(0,1fr);gap:4px 9px;padding:12px}.hub .tree-meta{grid-column:2;justify-content:flex-start;text-align:left}.hub .shop-children{padding:4px 7px 8px 12px}.hub .parent-node .tree-toggle{padding:10px 8px}.hub .child-list{margin-left:8px;padding-left:6px}.hub .tree-child{grid-template-columns:minmax(0,1fr);gap:8px;padding:12px 9px}.hub .tree-child .admission-action{text-align:left}.hub .branch-pagination{padding:8px 4px}}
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
@media(max-width:720px){.hub .metrics{gap:8px}.hub .metric{padding:12px 10px}.hub .metric b{font-size:25px}.hub .filters,.hub .listing-summary,.hub .pagination{padding-left:16px;padding-right:16px}.hub .sync-panel form,.hub .sync-panel select{width:100%;max-width:100%}}
@media(max-width:380px){.hub .filters{grid-template-columns:minmax(0,1fr)}.hub .filters label:first-child{grid-column:auto}.hub .metric{padding:10px 8px}.hub .metric p{font-size:13px}}
@media(max-width:1050px) and (min-width:961px), (max-width:760px){.hub .cards{grid-template-columns:minmax(0,1fr)}}
@media(max-width:540px){.hub .tile,.hub section{padding:16px}.hub .top{gap:8px}.hub .top h2{font-size:17px}.hub .mark{width:36px;height:36px}.hub .state{padding:4px 8px}.hub h1{font-size:23px}.hub header{margin:0 0 16px}.hub .cards{gap:14px}.hub .quiet,.hub summary{padding:9px 11px}}
</style>`
const icons=[
 ['#2065cf','#eaf2ff','<path d="M4 23 14 5h6l-10 18zm11 0 6-10 6 10z" fill="currentColor"/>'],
 ['#6a49c2','#f1edff','<g stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 23v-8m7 8V8m7 15V12m7 11V5"/></g>'],
 ['#233344','#fff3df','<text x="8" y="20" font-family="Georgia,serif" font-size="26" font-weight="bold" fill="currentColor">a</text><path d="M3 22q11 8 24 0m-5 0h5l-2 5" fill="none" stroke="#d67900" stroke-width="2"/>'],
 ['#137e6f','#e6f5f0','<path d="M3 4h23L15 24z" fill="#ff9950"/><path d="M3 4h12v20L3 17z" fill="#298d87"/><path d="M15 13 27 7v10L15 25z" fill="#445abd"/>'],
 ['#b84a13','#fff0df','<g fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="13" cy="13" r="9"/><path d="m20 20 6 6M8 15l4-4 3 3 3-4"/></g>']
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
 const conns=await icAll(db,"SELECT id,remark_name,source_type,subtype,app_id,tool_count,scope_json,last_error,auth_status,conn_status,last_verified_at FROM ic_connections WHERE owner_id=? AND config_status='enabled' AND ((source_type='other' AND app_id='sellersprite' AND subtype='mcp') OR source_type IN ('lingxing_mcp','sif_mcp') OR (source_type='amazon_api' AND auth_type='service_binding' AND address='amazon-api-integration')) ORDER BY updated_at DESC",owner)
 const ap=await icOne(db,'SELECT verified_at FROM apify_listing_config WHERE owner_id=?',owner)
 const form=(id,op,body,kind='')=>manageForm(e,id,op,body,kind)
 const find=k=>conns.find(c=>c.source_type===k||c.subtype===k)
 const lx=find('lingxing_mcp'),sif=find('sif_mcp'),sp=find('sp_api'),ads=find('ads_api')
 const sprite=conns.find(c=>c.app_id==='sellersprite'&&c.source_type==='other')
 const units=sprite?JSON.parse(sprite.scope_json||'{}').remainingUnits:null
 const spriteInfo=sprite?'<div class="info">上次验证 '+stamp(sprite.last_verified_at)+' · '+Number(sprite.tool_count)+' 个工具'+(Number.isSafeInteger(units)?' · 当时剩余 '+units+' 次':'')+'</div>':'<div class="info">使用官网 MCP 密钥，验证时仅查询工具和额度。</div>'
 const head=pageHead(e,q,'P01','插件对接','管理数据源授权与连接状态。')
 const info=c=>c?'<div class="info">'+e(c.remark_name)+'　·　上次验证 '+stamp(c.last_verified_at)+'</div>':'<div class="info">尚未添加授权</div>'
 const verify=(c,k)=>c?form(c.id,'verify','<button>验证连接</button>',k):''
 const spriteActions=verify(sprite,'sellersprite_mcp')+fold(sprite?'更新密钥':'配置连接',form(sprite?.id||'','configure','<p class="info">官方 V2 地址 · https://mcp.sellersprite.com/v2/mcp</p>'+field('key','卖家精灵 MCP 密钥（secret-key）')+'<button>验证并保存</button>','sellersprite_mcp'))+'<a class="quiet" href="https://open.sellersprite.com/pricing/mcp" target="_blank" rel="noopener noreferrer">前往官网获取密钥 ↗</a>'
 const mcp=(c,k)=>verify(c,k)+fold(c?'更新密钥':'配置连接',form(c?.id,'configure',(c?'':field('label','连接备注','text')+(k==='lingxing_mcp'?field('principal','领星负责人 UID','text'):''))+field('key',k==='lingxing_mcp'?'领星 X-Mcp-Key':'SIF Secret Key')+'<button>验证并保存</button>',k))
 const amazon=(c,label)=>'<div class="info">'+label+'　'+(!c?state('待验证'):ok(c)?badge(c):state(Object.hasOwn(reasons,c.last_error)?reasons[c.last_error]:'验证失败','bad'))+'</div>'
 const apiState=ok(sp)&&ok(ads)?state('已验证','ok'):ok(sp)||ok(ads)?state('部分已验证','bad'):sp||ads?state('验证失败','bad'):state('待验证')
 const scrape=ap?fold('抓取商品',form('','scrape',field('asin','美国站 ASIN','text')+'<label><input type="checkbox" required name="confirm" value="yes"> 确认运行一次 Apify，可能计费。每次提交一个商品。</label><button>确认抓取</button>')):''
 return head+'<div class="cards">'+
 box(0,'领星 MCP',badge(lx),'店铺商品、销量、广告、利润与库存。',info(lx),mcp(lx,'lingxing_mcp'))+
 box(1,'SIF MCP',badge(sif),'查询竞品表现、关键词排名和市场需求趋势。',info(sif),mcp(sif,'sif_mcp'))+
 box(2,'亚马逊 API',apiState,'美国站 · 卖家与广告账户授权验证。',amazon(sp,'卖家 SP-API')+amazon(ads,'广告 Ads API')+'<div class="info">上次检查 '+stamp(sp?.last_verified_at)+'</div>',form('','verify-amazon','<button>验证连接</button>'))+
 box(3,'Apify',ap?state('已配置','ok'):state('未配置'),'按 ASIN 抓取亚马逊前台商品详情、图片与卖点。','<div class="info">'+(ap?'上次验证 '+stamp(ap.verified_at)+' · 验证账号不启动抓取':'使用 Apify API Token 连接')+'</div>',(ap?form('','verify-apify','<button>验证账号</button>'):'')+fold(ap?'更新密钥':'配置连接',form('','save-apify',field('key','Apify API Token')+'<button>验证并保存</button>'))+scrape)+
 box(4,'卖家精灵 MCP',badge(sprite),'商品、关键词与评论数据服务 · V2',spriteInfo,spriteActions)+
 '</div><p class="note">连接状态取自最近一次验证记录，时间均为北京时间。</p></div>'
}
// P02: selecting existing admission records never changes discovery history or credentials.
const pageValue=v=>String(Math.max(1,Math.min(1000000,Math.floor(Number(v))||1)))
const filters=q=>({
 find:(q.get('find')||'').trim().slice(0,100),
 source:(q.get('source')||'').slice(0,120),
 store:(q.get('store')||'').slice(0,160),
 status:['on','off'].includes(q.get('status'))?q.get('status'):'',
 limit:[20,50,100].includes(Number(q.get('limit')))?String(Number(q.get('limit'))):'20',
 page:pageValue(q.get('page')),
 open_connection:(q.get('open_connection')||'').slice(0,120),
 open_store:(q.get('open_store')||'').slice(0,160),
 open_parent:(q.get('open_parent')||'').slice(0,100),
 parent_page:pageValue(q.get('parent_page')),
 child_page:pageValue(q.get('child_page'))
})
export async function admissions(db,owner,e,q){
 const f=filters(q),pageHeadHtml=pageHead(e,q,'P02','商品准入','先选择数据源连接，再按店铺、父 ASIN、子 ASIN 逐级展开和准入。')
 const allowed="(c.source_type='lingxing_mcp' OR (c.source_type='amazon_api' AND c.subtype='sp_api' AND c.auth_type='service_binding' AND c.address='amazon-api-integration'))"
 const sources=await icAll(db,"SELECT c.id,c.remark_name,c.source_type,c.auth_status,c.conn_status,c.last_verified_at,c.external_account_id,json_extract(c.scope_json,'$.catalogStage.cursor') catalog_cursor FROM ic_connections c WHERE c.owner_id=? AND c.config_status='enabled' AND "+allowed+" ORDER BY c.source_type DESC,c.remark_name,c.id",owner)
 const selected=sources.find(s=>s.id===f.source)
 const stores=await icAll(db,"SELECT DISTINCT s.connection_id,s.store_key store_id,s.name store_name,c.remark_name,c.source_type FROM ic_stores s JOIN ic_connections c ON c.owner_id=s.owner_id AND c.id=s.connection_id WHERE s.owner_id=? AND "+allowed+" AND s.marketplace_id='ATVPDKIKX0DER' AND (?='' OR s.connection_id=?) ORDER BY s.name,s.store_key",owner,f.source,f.source)
 const scope=" FROM ic_product_admissions a JOIN ic_discovered_products d ON d.owner_id=a.owner_id AND d.id=a.discovery_product_id AND d.connection_id=a.connection_id AND d.customer_id=a.customer_id AND d.store_key=a.store_id AND d.asin=a.asin JOIN ic_connections c ON c.owner_id=a.owner_id AND c.id=a.connection_id LEFT JOIN ic_stores s ON s.owner_id=a.owner_id AND s.connection_id=a.connection_id AND s.store_key=a.store_id WHERE a.owner_id=? AND d.marketplace_id='ATVPDKIKX0DER' AND "+allowed+" AND (c.source_type='amazon_api' AND d.identity_type<>'parent_group' OR a.identity_verified=1 AND d.identity_verified=1 AND d.identity_type IN ('child','standalone'))"
 const condition=[],args=[owner]
 if(f.source){condition.push('a.connection_id=?');args.push(f.source)}
 if(f.store){condition.push('a.store_id=?');args.push(f.store)}
 const count=await icOne(db,"SELECT count(*) total,coalesce(sum(a.ops_enabled=1),0) enabled"+scope+condition.map(x=>' AND '+x).join(''),...args)
 if(f.status){condition.push('a.ops_enabled=?');args.push(f.status==='on'?1:0)}
 if(f.find){condition.push("(instr(lower(a.asin),lower(?))>0 OR instr(lower(d.product_name),lower(?))>0 OR instr(lower(d.parent_asin),lower(?))>0 OR EXISTS(SELECT 1 FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND instr(lower(k.sku),lower(?))>0))");args.push(f.find,f.find,f.find,f.find)}
 const where=scope+condition.map(x=>' AND '+x).join('')
 // Fetch aggregate counts at the store level; request only one expanded store
 // and its selected parent branch. Parent families never split across store pages.
 const groupKey="CASE WHEN a.identity_verified=1 AND d.identity_verified=1 AND d.identity_type='child' AND d.parent_asin<>'' THEN 'parent:'||d.parent_asin WHEN a.identity_verified=1 AND d.identity_verified=1 AND d.identity_type='standalone' THEN 'standalone' ELSE 'unverified' END"
 const groupedStores=await icAll(db,`SELECT a.connection_id,a.store_id,max(a.store_name) store_name,c.remark_name,c.source_type,count(*) total,coalesce(sum(a.ops_enabled=1),0) enabled,count(DISTINCT CASE WHEN ${groupKey} LIKE 'parent:%' THEN d.parent_asin END) parents${where} GROUP BY a.connection_id,a.store_id,c.remark_name,c.source_type ORDER BY store_name,a.connection_id,a.store_id`,...args)
 const key=s=>JSON.stringify([s.connection_id,s.store_id])
 const root=new Map(groupedStores.map(s=>[key(s),s]))
 // A synchronized store with no identified listings still has its own node.
 if(!f.find&&!f.status)for(const s of stores)if(!f.store||s.store_id===f.store){
  const previous=root.get(key(s))
  root.set(key(s),previous?{...previous,store_name:s.store_name||previous.store_name}:{...s,total:0,enabled:0,parents:0})
 }
 const storeList=[...root.values()].sort((a,b)=>String(a.store_name||'').localeCompare(String(b.store_name||''),'zh-CN')||String(a.connection_id).localeCompare(String(b.connection_id))||String(a.store_id).localeCompare(String(b.store_id)))
 const total=groupedStores.reduce((n,s)=>n+Number(s.total||0),0)
 const limit=Number(f.limit),pageCount=n=>Math.max(1,Math.ceil(n/limit)),pages=pageCount(storeList.length),page=Math.min(Number(f.page),pages)
 f.page=String(page)
 const visibleStores=storeList.slice((page-1)*limit,page*limit)
 const opened=visibleStores.find(s=>s.connection_id===f.open_connection&&s.store_id===f.open_store)
 let parentList=[],parentTotal=0,parentPages=1,parentPage=1,openedParent=null,childList=[],childTotal=0,childPages=1,childPage=1
 if(opened){
  const branchWhere=where+' AND a.connection_id=? AND a.store_id=?',branchArgs=[...args,opened.connection_id,opened.store_id]
  const parentCount=await icOne(db,`SELECT count(DISTINCT ${groupKey}) total${branchWhere}`,...branchArgs)
  parentTotal=Number(parentCount.total)||0;parentPages=pageCount(parentTotal);parentPage=Math.min(Number(f.parent_page),parentPages)
  f.parent_page=String(parentPage)
  parentList=await icAll(db,`SELECT ${groupKey} group_key,count(*) total,coalesce(sum(a.ops_enabled=1),0) enabled${branchWhere} GROUP BY group_key ORDER BY CASE WHEN group_key LIKE 'parent:%' THEN 0 WHEN group_key='standalone' THEN 1 ELSE 2 END,group_key LIMIT ? OFFSET ?`,...branchArgs,limit,(parentPage-1)*limit)
  openedParent=parentList.find(p=>p.group_key===f.open_parent)
  if(openedParent){
   childTotal=Number(openedParent.total)||0;childPages=pageCount(childTotal);childPage=Math.min(Number(f.child_page),childPages)
   f.child_page=String(childPage)
   childList=await icAll(db,"SELECT a.id,a.asin,a.store_name,a.ops_enabled,a.status,a.external_accessible,a.identity_verified,d.identity_type,d.product_name,d.parent_asin,d.mapping_status,c.remark_name,c.config_status,c.auth_status,c.conn_status,s.auth_status store_auth,s.mapping_status store_mapping,(SELECT count(*) FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id) sku_count"+branchWhere+" AND ("+groupKey+")=? ORDER BY a.asin,a.id LIMIT ? OFFSET ?",...branchArgs,openedParent.group_key,limit,(childPage-1)*limit)
  }else{f.open_parent='';f.child_page='1'}
 }else{f.open_connection='';f.open_store='';f.open_parent='';f.parent_page='1';f.child_page='1'}
 const href=changes=>'/workspace?'+new URLSearchParams({tab:'7',...f,...changes})
 const hidden=Object.entries(f).map(([k,v])=>`<input type="hidden" name="${k}" value="${e(v)}">`).join('')
 const reset={find:'',status:'',store:'',page:1,open_connection:'',open_store:'',open_parent:'',parent_page:1,child_page:1}
 const option=(v,l,selected)=>`<option value="${e(v)}"${v===selected?' selected':''}>${e(l)}</option>`
 const sourceLabel=s=>s.source_type==='amazon_api'?'亚马逊 API · '+(s.remark_name||'SP-API'):'领星 MCP · '+s.remark_name
 const providerOptions=sources.map(s=>option(s.id,sourceLabel(s),f.source)).join('')
 const amazonAvailable=sources.some(s=>s.source_type==='amazon_api')
 const lingxingAvailable=sources.some(s=>s.source_type==='lingxing_mcp')
 const picker=`<form class="source-picker" action="/workspace" method="get"><input type="hidden" name="tab" value="7"><label>数据源连接<select name="source" aria-label="选择数据源连接">${option('','请选择连接',f.source)}${providerOptions}${amazonAvailable?'':'<option disabled>亚马逊 API（待在插件对接验证）</option>'}${lingxingAvailable?'':'<option disabled>领星 MCP（待配置）</option>'}</select></label><button class="quiet">选择连接</button></form>`
 const isAmazon=selected?.source_type==='amazon_api'
 let sync=''
 if(selected){
  const sellerField=isAmazon?`<label>Seller ID（卖家标识）<input name="seller" autocomplete="off" required pattern="[A-Z0-9]{5,40}" maxlength="40" placeholder="Merchant Token" value="${e(selected.external_account_id||'')}" ${selected.external_account_id?'readonly':''}></label>`:''
  const label=isAmazon?(selected.catalog_cursor?'继续同步':'同步亚马逊商品'):'同步领星商品'
  sync=`<div class="selected-source"><div><h3>${e(sourceLabel(selected))}　${badge(selected)}</h3><p class="info">${isAmazon?'美国站 SP-API；读取店铺、ASIN 及 SKU。Ads API 用于广告，不单独识别商品。':'通过当前领星连接同步美国站店铺与商品。'}</p></div>${manageForm(e,selected.id,'sync',sellerField+'<button>'+label+'</button>','',hidden)}${isAmazon?'<p class="note">首次同步请填写 Seller Central 的 Merchant Token（Seller ID）。商品准入后可建立档案；亚马逊经营数据分析仍需独立接入相应接口。</p>':''}</div>`
 }else sync='<p class="note">选择已配置的领星 MCP 或亚马逊 SP-API 后，即可同步该连接下的店铺与商品。　<a href="/workspace?tab=6">管理插件授权</a></p>'
 const stat=(label,n,cls='')=>`<section class="metric"><p>${label}</p><b class="${cls}">${Number(n)||0}</b></section>`
 const filtersHtml=`<form action="/workspace" method="get" class="filters"><input type="hidden" name="tab" value="7">
 <label>搜索商品<input type="search" name="find" placeholder="ASIN、SKU 或商品标题" value="${e(f.find)}" maxlength="100"></label>
 <input type="hidden" name="source" value="${e(f.source)}">
 <label>店铺<select name="store">${option('','全部店铺',f.store)}${stores.map(s=>option(s.store_id,(s.store_name||s.store_id)+(f.source?'':' · '+s.remark_name),f.store)).join('')}</select></label>
 <label>准入状态<select name="status">${option('','全部状态',f.status)}${option('on','已准入',f.status)}${option('off','未准入',f.status)}</select></label>
 <label>每页<select name="limit">${[20,50,100].map(n=>option(String(n),n+' 项',f.limit)).join('')}</select></label><button class="quiet">筛选</button>
 </form>`
 const row=p=>{
  const on=!!p.ops_enabled,blocked=!p.identity_verified||!p.external_accessible||['blocked','auth_invalid'].includes(p.status)||p.config_status!=='enabled'||p.auth_status!=='valid'||p.conn_status==='error'||p.store_auth!=='valid'||p.store_mapping==='conflict'||p.mapping_status==='conflict'
  const title=on?'已准入':!p.identity_verified?'待核实':'未准入', button=`<button type="submit" class="switch${on?' is-on':''}" role="switch" aria-checked="${on}" aria-label="${e('商品 '+p.asin+' 准入')}" ${!on&&blocked?'disabled':''}><span class="track" aria-hidden="true"></span>${title}</button>`
  return `<div class="tree-child"><div><div class="asin">${e(p.asin)}</div><p class="child-title">${e(p.product_name||'暂无商品标题')}</p><p class="child-meta">${p.identity_type==='standalone'?'独立商品':!p.identity_verified?'父子关系待核实':'子 ASIN'} · ${Number(p.sku_count)||0} 个 SKU</p></div><div class="admission-action">${manageForm(e,p.id,on?'off':'on',button,'',hidden)}${blocked?'<p class="info">授权或身份待核实</p>':''}</div></div>`
 }
 const empty=`<div class="blank"><h2>${count.total?'没有匹配的商品':'暂无可准入商品'}</h2><p>${count.total?'请调整筛选条件或清空搜索。':selected?'使用上方同步按钮读取所选连接的商品。':sources.length?'请选择连接，随后同步或筛选商品。':'先在插件对接中配置领星 MCP 或验证亚马逊 SP-API。'}</p>${count.total?'<a class="quiet link" style="margin-top:12px" href="'+e(href(reset))+'">清空筛选</a>':''}</div>`
 const pageLink=(target,label,disabled)=>disabled?'<span class="disabled">'+label+'</span>':`<a class="quiet" href="${e(target)}">${label}</a>`
 const pagination=(kind,n,max,length,label,changes,anchor,rootLevel=false)=>{
  if(max===1)return ''
  return `<div class="${rootLevel?'pagination':'branch-pagination'}"><span class="info">${label} · 第 ${n} / ${max} 页 · ${(n-1)*limit+1}–${Math.min(n*limit,length)} / ${length} 项</span><nav aria-label="${label}分页">${pageLink(href({...changes,[kind]:n-1})+anchor,'上一页',n<=1)}${pageLink(href({...changes,[kind]:n+1})+anchor,'下一页',n>=max)}</nav></div>`
 }
 const parentTitle=p=>p.group_key.startsWith('parent:')?p.group_key.slice(7):p.group_key==='standalone'?'独立商品':'父子关系待核实'
 const treeMeta=(total,enabled,parents)=>`<span class="tree-meta">${parents===undefined?'':`<span>${Number(parents)||0} 个父体</span>`}<span>${Number(total)||0} 个商品</span><span class="admitted">已准入 ${Number(enabled)||0}</span></span>`
 const groupRow=(p,i,shopAnchor)=>{
  const active=p===openedParent,anchor=shopAnchor+'-parent-'+i
  const target=href({open_parent:active?'':p.group_key,child_page:1})+'#'+anchor
  return `<div class="parent-node" id="${anchor}"><a class="tree-toggle" aria-expanded="${active}" href="${e(target)}"><span aria-hidden="true" class="tree-triangle"></span><span class="tree-title">${e(parentTitle(p))}${p.group_key.startsWith('parent:')?'<span class="tree-subtitle">父 ASIN</span>':''}</span>${treeMeta(p.total,p.enabled)}</a>${active?`<div class="child-list">${childList.map(row).join('')||'<p class="tree-empty">暂无匹配的商品</p>'}${pagination('child_page',childPage,childPages,childTotal,'商品',{},'#'+anchor)}</div>`:''}</div>`
 }
 const storeRow=(s,i)=>{
  const active=s===opened,anchor='shop-'+i
  const target=href({open_connection:active?'':s.connection_id,open_store:active?'':s.store_id,open_parent:'',parent_page:1,child_page:1})+'#'+anchor
  return `<div class="shop-node" id="${anchor}"><a class="tree-toggle" aria-expanded="${active}" href="${e(target)}"><span aria-hidden="true" class="tree-triangle"></span><span class="tree-title">${e(s.store_name||'未命名店铺')}<span class="tree-subtitle">${e(s.source_type==='amazon_api'?'亚马逊 API · '+s.remark_name:'领星 MCP · '+s.remark_name)}</span></span>${treeMeta(s.total,s.enabled,s.parents)}</a>${active?`<div class="shop-children">${parentList.length?parentList.map((p,i)=>groupRow(p,i,anchor)).join(''):'<p class="tree-empty">该店铺暂无可显示商品，请先同步。</p>'}${pagination('parent_page',parentPage,parentPages,parentTotal,'父体及商品分组',{open_parent:'',child_page:1},'#'+anchor)}</div>`:''}</div>`
 }
 return pageHeadHtml+`<section class="source-panel"><h2>选择同步连接</h2><p>先选连接，再同步该连接的店铺与商品。新增商品默认关闭准入。</p>${picker}${sync}</section><div class="metrics">${stat('已识别商品',count.total)}${stat('已准入',count.enabled,'green')}${stat('未准入',count.total-count.enabled)}</div>
 <section class="catalog" id="catalog" aria-label="商品准入列表">${filtersHtml}<div class="listing-summary"><span class="info">共 ${storeList.length} 家店铺 · ${total} 个符合条件的商品</span><a href="${e(href(reset))}">重置筛选</a></div>
 ${visibleStores.length?`<div class="shop-tree">${visibleStores.map(storeRow).join('')}</div>`:empty}
 ${pagination('page',page,pages,storeList.length,'店铺',{open_connection:'',open_store:'',open_parent:'',parent_page:1,child_page:1},'#catalog',true)}</section>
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
 const conn=await icOne(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status='enabled' AND (source_type='lingxing_mcp' OR (source_type='amazon_api' AND subtype='sp_api' AND auth_type='service_binding' AND address='amazon-api-integration'))",owner,id)
 if(!conn)return done('连接不可用，请重新选择')
 f.set('source',conn.id)
 if(conn.source_type==='amazon_api'){
  const r=await syncAmazonProducts(db,owner,conn,service,f.get('seller'))
  return done(r.message)
 }
 const r=await syncLingxingProducts(db,owner,conn,await icConnectionCreds(db,owner,master,conn))
 return done(r.ok?'已读取 '+r.fetched+' 条，'+(r.partial?'部分数据未完成，请检查连接':'请手动选择准入商品'):'同步失败，请检查领星授权')
 }catch{return done('操作未完成，请检查连接与授权')}
}
