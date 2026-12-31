import {listingPage} from './listing_page.mjs'
import {topicAt,topics,groups} from './response_topics.mjs'
import {responsePage} from './response_page.mjs'
import {depthTabs,depthPage} from './depth_page.mjs'
import {sheetAPI} from './sheet_store.mjs'
import {sheetPage} from './sheet_ui.mjs'
import {pageHelp} from './help.mjs'
import {filterApplicable} from './keyword_scope.mjs'
import {dataReference} from './data_reference.mjs'
import {saveRole} from './family_roles.mjs'
import {annualPage} from './annual.mjs'
import {workflowPage} from './workflow.mjs'
import {inspectionPage,checkDeadlines} from './inspections.mjs'
import {calendarPage,loadCalendar} from './calendar.mjs'
import {parsePlan,planKey,reviews} from './stage_plan.mjs'
import {goalsPage} from './goals.mjs'
import {theme,symbol} from "./design.mjs"
import {archivePage,libraryPages} from './archive.mjs'
import {businessAnalysis,reportPages} from './business_analysis.mjs'
import {normalizeKeyword} from './keywords_core.mjs'
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const rows=async(db,q,...args)=>(await db.prepare(q).bind(...args).all()).results
const time=t=>new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const key=(owner,a,sku)=>[owner,a.id,a.generation,sku]
const where='owner_id=? AND admission_id=? AND generation=? AND sku=?'
const phases=['待确认','执行中','待复盘','已完成','已取消']
export function extras(b){
 const out={}
 for(const k of ['sections','tasks','monthly']){
  if(b[k]===undefined)continue
  if(!Array.isArray(b[k])||b[k].length>30)return null
  const fields=k==='tasks'?['title','priority','due','criteria','reason']:k==='monthly'?['month','sales']:['title','body']
  out[k]=[]
  for(const x of b[k]){
   if(!x||fields.some(f=>f==='sales'?(x[f]!==null&&(!Number.isSafeInteger(x[f])||x[f]<0)):typeof x[f]!=='string'||!x[f].trim()||x[f].length>4000))return null
   if(k==='monthly'&&!/^\d{4}-(0[1-9]|1[012])$/.test(x.month))return null
   if(k==='tasks'&&(!/^P[012]$/.test(x.priority)||!/^\d{4}-\d\d-\d\d$/.test(x.due)||!Number.isFinite(Date.parse(x.due))||new Date(x.due).toISOString().slice(0,10)!==x.due))return null
   out[k].push(Object.fromEntries(fields.map(f=>[f,x[f]])))
  }
 }
 return out
}
const reportFields="id,created_at,json_extract(report_json,'$.tasks') tasks,json_extract(report_json,'$.stage') stage,period_start,period_end,(SELECT json_extract(j.value,'$.body') FROM json_each(report_json,'$.sections') j WHERE json_extract(j.value,'$.title')='附表·阶段运营目标' LIMIT 1) plan,(SELECT json_extract(j.value,'$.body') FROM json_each(report_json,'$.sections') j WHERE json_extract(j.value,'$.title')='附表·执行复盘' LIMIT 1) review"
export async function context(db,owner,a,sku,feedbackOnly=false){
 const args=[owner,a.customer_id,a.store_id,a.connection_name,a.marketplace_id,a.parent_asin||a.asin,a.parent_asin?'':sku]
 const base='owner_id=? AND customer_id=? AND store_id=? AND connection_name=? AND marketplace_id=? AND '
 const [c,k,j,r]=await Promise.all([
 feedbackOnly?[]:rows(db,"SELECT DISTINCT asin FROM market_competitors WHERE "+base+"self_asin=? AND self_sku=? AND monitor_status='active' AND source='manual' ORDER BY asin",...args),
 feedbackOnly?[]:rows(db,"SELECT id,keyword FROM kw_keywords WHERE "+base+"asin=? AND (sku=? OR sku='') AND archived=0 AND source='manual' ORDER BY keyword",...args),
 rows(db,"SELECT * FROM ops_journal WHERE "+where+" ORDER BY id DESC",...key(owner,a,sku)),
 rows(db,"SELECT "+reportFields+" FROM chatgpt_analysis_reports WHERE "+where+" AND json_array_length(report_json,'$.tasks')>0 ORDER BY created_at DESC,id DESC",...key(owner,a,sku))])
 const childWords=await filterApplicable(db,owner,a,k)
 return {...assembleContext(j,r,c,childWords),parent_keywords:[...new Set(k.map(w=>w.keyword))]}
}
function assembleContext(j,r,c=[],k=[]){
 const log=j.map(x=>({item:x.item,revision:x.revision,at:x.created_at,...JSON.parse(x.payload)}))
 const latestByItem=new Map()
 for(const x of log)if(!latestByItem.has(x.item))latestByItem.set(x.item,x)
 const latest=item=>latestByItem.get(item)
 const goals=[...latestByItem.values()].filter(x=>x.kind==='goal')
 const plans=[],reviewLog=[]
 for(const x of r){
  try{for(const row of reviews(x.review))reviewLog.push({...row,report:x.id,at:x.created_at})}catch{/* unstructured legacy appendix */}
 }
 const tasks=r.flatMap(x=>{
  const list=JSON.parse(x.tasks)
  const targets=parsePlan(x.plan||latest('plan-'+x.id)?.body,list)
  const assigned=new Map()
  const entries=targets.map((g,i)=>{
   const item=planKey(x.id,i),feedback=latest(item)
   for(const n of g.indices)assigned.set(n,item)
   return {...g,item,revision:feedback?.revision||0,outcome:feedback?.outcome||'待验证',note:feedback?.note||''}
  })
  plans.push({report:x.id,stage:x.stage,start:x.period_start,end:x.period_end,targets:entries})
  return list.map((t,i)=>({item:x.id+'-'+i,report:x.id,at:x.created_at,...t,...(assigned.has(i)?{stageGoal:assigned.get(i)}:{})}))
 })
 for(const x of log)if(x.manual&&!tasks.some(t=>t.item===x.item))tasks.push({item:x.item,title:x.title,due:x.due,priority:x.priority,criteria:x.criteria,reason:x.reason,report:x.report})
 const feedback=tasks.map(t=>({phase:phases[0],revision:0,...t,...latest(t.item)}))
 const pendingReviews=[]
 for(const t of [...feedback,...plans.flatMap(p=>p.targets)]){
  if(!t.revision||!t.note)continue
  t.review=reviewLog.find(r=>r.item===t.item&&r.revision===t.revision)
  if(!t.review||t.review.decision==='待验证')pendingReviews.push({item:t.item,revision:t.revision,title:t.title})
 }
 return {plans,goals,reviewLog,pendingReviews:pendingReviews.sort((a,b)=>(reviewLog.find(r=>r.item===a.item&&r.revision===a.revision)?.at||0)-(reviewLog.find(r=>r.item===b.item&&r.revision===b.revision)?.at||0)).slice(0,10),competitors:c.map(x=>x.asin),keywords:[...new Set(k.map(x=>x.keyword))],brief:latest('brief')||{},tasks:feedback,log}
}
const tabs=['运营首页','产品档案','运营信息输入','经营分析','综合诊断','任务与记录','插件对接','商品准入','商品档案',]
for(const [key,page] of Object.entries({...reportPages,...libraryPages}))tabs[key]=page.title
tabs[19]='运营日历'
tabs[20]='巡检'
tabs[24]='AI-2流程'
tabs[25]='年度目标计划'
tabs[26]='数据对照表'
Object.assign(tabs,depthTabs)
const analysisTabs=[9,39,40,41,42,27,12,28,37,29,30,31,34,21,32,36,35]
for(const t of topics)tabs[t.tab]=t.title
tabs[38]='报表上传与分析'
tabs[43]='Listing 维护'
const navTabs=[24,26,6,7,8,...Object.keys(libraryPages).map(Number),38,43,9,25,10,19,20,11,22,13,14,15,16]
const css=`${theme}
aside .response-menu nav small{display:block;color:#90c7c9;margin:14px 0 5px 9px;font-size:13px}
aside .response-menu summary{white-space:nowrap}
*{box-sizing:border-box}body{margin:0;background:#f3f6f9;color:var(--ink);font:15px/1.65 var(--font)}a{text-decoration:none;color:#08776f}main{margin-left:222px;padding:30px clamp(18px,3vw,54px);max-width:1560px}aside{position:fixed;inset:0 auto 0 0;width:222px;padding:26px 17px;background:#102739;color:white;overflow:auto}strong{font-size:19px}aside strong{display:flex;align-items:center;gap:8px;margin:0 8px 36px}aside a{display:block;color:#b9cbd7;padding:12px 16px;border-radius:8px;margin:5px 0}aside a:hover,.active{background:#20505b;color:white}aside .nav-divider{border-top:1px solid #355060;margin:15px 10px}header,.row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}header{margin-bottom:20px}h1,h2,h3,p{margin:0 0 10px}h1{font-size:26px}h2{font-size:18px}h3{font-size:15px}small,.muted{color:var(--muted);font-size:13px}section,article{background:white;border:1px solid #dfe7ed;border-radius:13px;padding:22px;margin-bottom:16px;min-width:0;overflow-wrap:anywhere}article{background:linear-gradient(115deg,#11334a,#12645f);color:white;border:0;padding:28px}article small{color:#a9e5da}article p{font-size:16px;max-width:82ch}article a{color:white}b{display:block;font-size:26px;color:#123c53}.grid,.stats{display:grid;gap:16px;grid-template-columns:repeat(2,minmax(0,1fr))}.stats{grid-template-columns:repeat(4,minmax(0,1fr))}.stats a{background:white;border:1px solid #dfe7ed;padding:16px;border-radius:12px;margin-bottom:16px}button,.btn{display:inline-block;border:0;border-radius:7px;background:var(--accent);color:white;cursor:pointer;padding:9px 16px;font:inherit}button:hover,.btn:hover{background:#115551}form{margin:8px 0}input,select,textarea{max-width:100%;border:1px solid #cedbe3;padding:9px;font:inherit;border-radius:7px;background:white;color:inherit}textarea{width:100%;display:block;margin:6px 0 12px;min-height:95px}select{max-width:min(430px,65vw)}.tag{display:inline-block;margin:3px 4px 3px 0;background:#eaf5f3;color:#176b64;padding:3px 9px;border-radius:6px;font-size:13px}.line,details{padding:13px 0;border-top:1px solid #e6edf2}.body{white-space:pre-wrap;line-height:1.9}summary{cursor:pointer;color:#136961}.bar{display:grid;grid-template-columns:80px 1fr 60px;align-items:center;margin:8px 0}.bar i{background:#2ba795;height:12px;border-radius:3px}.warn{background:#fff5de;color:#855621;padding:12px;border-radius:8px;margin:10px 0}
@media(max-width:960px){aside{overflow-x:auto;position:static;width:auto;padding:10px;white-space:nowrap}aside a{scroll-snap-align:start}aside{scroll-snap-type:x proximity;scrollbar-width:thin}aside strong,aside a{display:inline-flex;vertical-align:middle;min-height:44px;margin:0;padding:8px}aside .nav-divider{display:inline-block;border:0;border-left:1px solid #355060;height:28px;vertical-align:middle;margin:0 5px}main{margin:0;padding:16px}.stats{grid-template-columns:1fr 1fr;gap:8px}.grid{display:block}section,article{padding:16px}.stats a{margin-bottom:8px}}
aside :is(.analysis-menu,.response-menu){margin:5px 0;padding:0;border:0;background:none}
aside :is(.analysis-menu,.response-menu) summary{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:48px;padding:10px 16px;list-style:none;color:#b9cbd7;border-radius:8px;font:inherit;cursor:pointer}
aside :is(.analysis-menu,.response-menu) summary::-webkit-details-marker{display:none}
aside :is(.analysis-menu,.response-menu) summary:after{content:'';width:7px;height:7px;transform:rotate(45deg);border:solid currentColor;border-width:0 2px 2px 0;margin:-4px 2px 0 0}
aside :is(.analysis-menu,.response-menu)[open] summary:after{transform:rotate(225deg);margin-top:4px}
aside :is(.analysis-menu,.response-menu)[open] summary,aside :is(.analysis-menu,.response-menu) summary:hover{background:#193b4b;color:white}
aside :is(.analysis-menu,.response-menu) summary:focus-visible{outline:2px solid #8ccdc6}
aside :is(.analysis-menu,.response-menu) nav{margin:4px 0 6px 20px;padding-left:8px;border-left:1px solid #41606d}
aside :is(.analysis-menu,.response-menu) a{display:flex;align-items:center;margin:2px 0;padding:8px 10px;min-height:44px}
aside :is(.analysis-menu,.response-menu) a.active{color:white;background:#20555c;box-shadow:inset 3px 0 #59d6c0}
@media(max-width:960px){aside :is(.analysis-menu,.response-menu){display:inline-block;vertical-align:top;scroll-snap-align:start;margin:0}aside :is(.analysis-menu,.response-menu) summary{min-height:44px;padding:8px}aside :is(.analysis-menu,.response-menu) nav{max-height:min(32vh,142px);overflow-y:auto}aside:has(:is(.analysis-menu,.response-menu)[open])>:is(strong,a){vertical-align:top}}

`
const layout=(title,content,help)=>`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · AI-2 智能运营管理平台</title><style>${css}</style><body>${content}${help}</body></html>`
// The archive and parent libraries share the selected admission ID.
const baseNav=(tab,product,version,{item,archive=false}={})=>{
 if(!item&&product){try{item=JSON.parse(product)[0]}catch{/* use default selection */}}
 const top=analysisTabs.includes(tab)?9:tab
 const href=i=>{
  const path='/workspace?tab='+i
  if(i===43)return path+(product?'&amp;product='+encodeURIComponent(product):item?'&amp;item='+encodeURIComponent(item):'')
  if((i===8||libraryPages[i]||topicAt(i)&&!product)&&item)return path+'&amp;item='+encodeURIComponent(item)
  if(!product||!(reportPages[i]||depthTabs[i]||topicAt(i)||i===38))return path
  return path+'&amp;product='+encodeURIComponent(product)+(version?'&amp;version='+encodeURIComponent(version):'')+(archive&&depthTabs[i]?'&amp;archive=1':'')
 }
 const link=(i,selected,label)=>'<a class="'+(selected?'active':'')+'" '+(selected?'aria-current="page"':'')+' href="'+href(i)+'">'+label+'</a>'
 const group='<details class="analysis-menu"'+(top===9?' open':'')+'><summary>'+tabs[9]+'</summary><nav aria-label="产品经营分析">'+analysisTabs.map(i=>link(i,tab===i,i===9?'分析总览':tabs[i])).join('')+'</nav></details>'
 const monitor='<details class="response-menu"'+(topicAt(tab)?' open':'')+'><summary>动态监控与应变</summary><nav aria-label="动态监控与应变">'+groups.map(name=>'<small>'+name+'</small>'+topics.filter(t=>t.group===name).map(t=>link(t.tab,tab===t.tab,t.title)).join('')).join('')+'</nav></details>'
 return '<aside><strong>'+symbol+'AI-2　<small style="color:#8ccdc6">V2.1</small></strong>'+navTabs.map(i=>i===9?group:link(i,tab===i,tabs[i])+(i===20?monitor:"")).join('')+'</aside><main>'
}
const listProducts=(db,owner,scopeSql,requested)=>rows(db,`SELECT DISTINCT a.id,a.generation,a.store_name,a.store_id,a.connection_id,a.connection_name,a.customer_id,a.asin,d.product_name,d.parent_asin,d.marketplace_id,k.sku,
 (SELECT max(created_at) FROM chatgpt_analysis_reports r WHERE r.admission_id=a.id AND r.generation=a.generation AND r.sku=k.sku AND r.owner_id=a.owner_id) recent`+scopeSql.replace(' WHERE a.ops_enabled',' JOIN ic_product_skus k ON k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND k.asin=d.asin WHERE a.ops_enabled')+' AND a.owner_id=? ORDER BY recent DESC,a.asin,k.sku'+([6,7].includes(requested)?' LIMIT 1':''),owner)
const id=p=>JSON.stringify([p.id,p.generation,p.sku])
export async function inspectCalendar(db,owner,scopeSql){
 const selected=await listProducts(db,owner,scopeSql)
 return checkDeadlines(await loadCalendar({db,owner,selected,id,assembleContext,reportFields}))
}
export async function desk({request,url,db,owner,reply:send,redirect,scopeSql,settings,admissions,master,service}){
 const nonce=crypto.randomUUID()
 const html=(title,body)=>{
  const tab=tabs.indexOf(title)
  const reveal=analysisTabs.includes(tab)||topicAt(tab)||tab===43?`<script nonce="${nonce}">document.querySelector('aside [aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'nearest'})</script>`:''
  return layout(title,body,pageHelp(tab,title,nonce)+reveal)
 }
 const reply=(body,...args)=>{
  const response=send(body,...args)
  if(response instanceof Response && typeof body==='string' && body.startsWith('<!doctype html>')){
   const csp=response.headers.get('Content-Security-Policy')
   if(csp)response.headers.set('Content-Security-Policy',csp+"; script-src 'nonce-"+nonce+"'"+((reportPages[requested]||depthTabs[requested]||requested===38)&&requested!==10?"; connect-src 'self'":""))
  }
  return response
 }
 const q=url.searchParams,post=request.method==='POST',requested=Number(q.get('tab'))||0
 if(depthTabs[requested]){
  if(!['GET','HEAD'].includes(request.method))return reply('分析页面只读。',405)
  const list=await listProducts(db,owner,scopeSql,requested)
  const a=q.has('product')?list.find(p=>id(p)===q.get('product')):list[0]
  const archive=q.get('archive')==='1'
  return reply(html(tabs[requested],baseNav(requested,a?id(a):null,null,{archive})+depthPage({tab:requested,list,a,id,e,nonce,archive})+'</main>'))
 }
 if(requested===38){
  if(post&&request.headers.get('Origin')!==url.origin)return reply('请求来源无效',403)
  const list=await listProducts(db,owner,scopeSql,38)
  const a=list.find(p=>id(p)===q.get('product'))
  if(post)return sheetAPI(request,db,owner,a)
  return reply(html(tabs[38],baseNav(38,a?id(a):null)+sheetPage({list,a:a||(!q.has('product')?list[0]:null),id,e,nonce})+'</main>'))
 }
 if(post&&(request.headers.get('Origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')))return reply('请求来源无效',403)
 if(requested===43){
  if(!['GET','HEAD','POST'].includes(request.method))return reply('不支持该操作',405)
  const list=await listProducts(db,owner,scopeSql,43)
  const a=q.has('product')?list.find(p=>id(p)===q.get('product')):q.has('item')?list.find(p=>p.id===q.get('item')):list[0]
  return listingPage({request,q,db,owner,scopeSql,reply,redirect,list,a,id,e,nonce,
   render:(body,status=200)=>reply(html(tabs[43],baseNav(43,a&&id(a))+body+'</main>'),status)})
 }
 if(requested===26){
  if(!['GET','HEAD'].includes(request.method))return reply('数据对照表为只读页面。',405)
  return reply(html(tabs[26],baseNav(26)+dataReference(q,tabs,navTabs.flatMap(i=>i===9?analysisTabs:i===20?[20,...topics.map(t=>t.tab)]:i),e)+'</main>'))
 }
 if(requested===24){
  if(post)return reply('流程指南为只读页面。',405)
  return reply(html(tabs[24],baseNav(24)+workflowPage()+'</main>'))
 }
 if(request.method==='GET'&&requested===9&&q.get('family')==='open'){
  const next=new URLSearchParams(q)
  next.set('tab','27')
  next.delete('family')
  return redirect('/workspace?'+next+'#family')
 }
 if(post&&requested===27)return saveRole({request,url,db,owner,reply,redirect})
 if(reportPages[requested]&&requested!==10){
  return businessAnalysis({service,request,url,db,owner,reply,master,scopeSql,nonce,tab:requested,render:(body,product,version)=>{
   const response=reply(html(tabs[requested],baseNav(requested,product,version)+body+'</main>'))
   return response
  }})
 }
 if(requested===8||libraryPages[requested]){
  return archivePage({request,url,db,owner,reply,redirect,scopeSql,master,service,nonce,tab:requested,render:(body,item)=>{
   const response=reply(html(tabs[requested],baseNav(requested,null,null,{item})+body+'</main>'))
   return response
  }})
 }
 if(requested===20)return inspectionPage({request,q,db,owner,reply,redirect,deadlines:()=>inspectCalendar(db,owner,scopeSql),
  render:body=>reply(html(tabs[20],baseNav(20)+body+'</main>'))})
 const products=await listProducts(db,owner,scopeSql,requested)
 if(requested===25)return annualPage({request,q,db,owner,products,id,reply,redirect,
  render:(body,status=200)=>reply(html(tabs[25],baseNav(25)+body+'</main>'),status)})
 if(requested===19)return calendarPage({request,q,db,owner,products,id,reply,redirect,assembleContext,reportFields,
  render:body=>reply(html(tabs[19],baseNav(19)+body+'</main>'))})
 // P01/P02 are account-level pages; keep all existing operational tab IDs stable.
 if(!post&&requested===6&&q.get('view')==='products'){
  const next=new URLSearchParams(q);next.set('tab','7');next.delete('view');next.delete('product');return redirect('/workspace?'+next)
 }
 if(!post&&!q.has('tab')&&!q.has('asin')&&!q.has('product')&&products.length)return redirect('/workspace?tab=17')
 const adminTab=requested===6||requested===7
 const topic=topicAt(requested)
 const a=adminTab?products[0]:q.has('product')?products.find(p=>id(p)===q.get('product')):topic&&q.has('item')?products.find(p=>p.id===q.get('item')):q.has('asin')?products.find(p=>p.asin===q.get('asin')&&p.sku===q.get('sku')&&String(p.store_id)===q.get('store')):products[0]
 if(!a&&!adminTab&&(post||q.has('product')||q.has('asin')||topic&&q.has('item')))return reply('商品未准入或授权已变更。<a href="/workspace">返回首页</a>',403)
 if(topic){
  if(!['GET','HEAD'].includes(request.method))return reply('监控页面只读。',405)
  const c=a?await context(db,owner,a,a.sku):null
  const body=await responsePage({db,owner,topic,products,a,c,id,e,q,nonce,tabs})
  return reply(html(topic.title,baseNav(requested,a&&id(a))+body+'</main>'))
 }
 const tab=adminTab?requested:a&&requested>=0&&requested<=5?requested:a?0:6
 const link=(t,p=a,v='')=>'/workspace?'+new URLSearchParams({tab:t,...(p&&t<6?{product:id(p)}:{}),...(v&&t<6?{version:v}:{})})
 const nav=baseNav(tab)
 if(requested===10){
  const c=a?await context(db,owner,a,a.sku):null
  const versions=a?await rows(db,'SELECT id,created_at,period_start,period_end FROM chatgpt_analysis_reports WHERE '+where+' ORDER BY created_at DESC,id DESC',...key(owner,a,a.sku)):[]
  const v=versions.find(x=>x.id===q.get('version'))
  if(q.get('version')&&!v)return reply('所选报告与当前商品不匹配',404)
  return goalsPage({request,q,db,owner,products,a,id,c,versions,v,phases,reply,redirect,render:body=>reply(html(tabs[10],baseNav(10,a&&id(a),v?.id||versions[0]?.id)+body+'</main>'))})
 }
 if(tab===6||tab===7){
  if(post)return reply('请使用页面上的操作按钮。',405)
  const render=tab===6?settings:admissions
  return reply(html(tabs[tab],nav+(render?await render(db,owner,e,q):'')+'</main>'))
 }
 const args=key(owner,a,a.sku),c=await context(db,owner,a,a.sku)
 const versions=await rows(db,'SELECT id,created_at,period_start,period_end FROM chatgpt_analysis_reports WHERE '+where+' ORDER BY created_at DESC,id DESC',...args)
 const v=q.has('version')?versions.find(x=>x.id===q.get('version')):versions[0]
 if(q.has('version')&&!v)return reply('报告版本不存在',404)
 const raw=v?await db.prepare('SELECT report_json,evidence_json FROM chatgpt_analysis_reports WHERE '+where+' AND id=?').bind(...args,v.id).first():null
 const report=raw?JSON.parse(raw.report_json):{},ids=raw?JSON.parse(raw.evidence_json):[]
 const scope={connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:a.asin,sku:a.sku,parentAsin:a.parent_asin}
 if(post){
  const f=new URLSearchParams(await request.text()),get=k=>(f.get(k)||'').trim(),op=f.getAll('op').at(-1)
  let item,payload,rev=0
  if(['words','competitors','remove_words','remove_competitors'].includes(op)){
   const words=op.endsWith('words'),remove=op.startsWith('remove')
   const list=[...new Set(get(words?'keywords':'asins').split(words?/[\r\n,，;；]+/:/[\s,，;；]+/).map(x=>words?x.trim().replace(/\s+/g,' '):x.toUpperCase()).filter(Boolean))]
   if(!list.length||list.length>50||list.some(x=>words?!normalizeKeyword(x)||x.length>160:!/^[A-Z0-9]{10}$/.test(x)))return reply('请检查格式，每次最多 50 项',400)
   if(!words&&!remove){
    const own=await rows(db,'SELECT DISTINCT asin,parent_asin FROM ic_discovered_products WHERE owner_id=? AND customer_id=? AND store_key=?',owner,a.customer_id,a.store_id)
    if(own.some(x=>list.includes(x.asin)||list.includes(x.parent_asin)))return reply('包含自身商品',400)
   }
   const keys=[owner,a.connection_name,a.customer_id,a.store_id,a.marketplace_id,a.parent_asin||a.asin,a.parent_asin?'':a.sku]
   const filter='owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND '+(words?'asin=? AND sku=? AND normalized_key=? AND archived=0':'self_asin=? AND self_sku=? AND asin=? AND monitor_status!="removed"').replace('"removed"',"'removed'")
   const results=await db.batch(list.map(x=>{
    const k=words?normalizeKeyword(x):x
    if(remove)return db.prepare((words?'UPDATE kw_keywords SET archived=1':"UPDATE market_competitors SET monitor_status='removed',removed_at=unixepoch()")+" WHERE source='manual' AND "+filter+' RETURNING id').bind(...keys,k)
    const sql=words?"INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,source) SELECT ?,?,?,?,?,?,?,?,?,?,'manual' WHERE NOT EXISTS(SELECT 1 FROM kw_keywords WHERE ":"INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,internal_name,category,watch_level,monitor_status,source) SELECT ?,?,?,?,?,?,?,?,?,?,'direct','normal','active','manual' WHERE NOT EXISTS(SELECT 1 FROM market_competitors WHERE "
    return db.prepare(sql+filter+')').bind(crypto.randomUUID(),...keys,x,k,...keys,k)
   }))
   return redirect(link(2)+'&notice='+encodeURIComponent('已更新 '+(remove?results.reduce((n,r)=>n+(r.results?.length||0),0):results.filter(r=>Number(r.meta.changes||0)>0).length)+' 项'))
  }
  if(op==='brief'){
   item='brief';rev=c.brief.revision||0;payload={role:get('role'),goal:get('goal'),note:get('note')}
  }else if(op==='new'){
   if(!get('title')||!/^P[012]$/.test(get('priority'))||!/^\d{4}-\d\d-\d\d$/.test(get('due')))return reply('请检查任务信息',400)
   item='manual-'+crypto.randomUUID();payload={manual:true,title:get('title'),priority:get('priority'),criteria:get('criteria'),due:get('due'),reason:get('reason'),phase:phases[0],report:v?.id||''}
  }else if(op==='update'){
   const t=c.tasks.find(x=>x.item===get('item'))
   if(!t||!phases.includes(get('phase'))||!get('note'))return reply('请检查任务及反馈',400)
   item=t.item;rev=t.revision;payload={phase:get('phase'),note:get('note'),goalId:t.goalId||""}
  }else return reply('无效操作',400)
  if(Object.values(payload).some(x=>String(x).length>4000))return reply('单项最多 4000 字',400)
  if(op!=='new'&&String(rev)!==get('revision'))return reply('记录已变化，请刷新后重试',409)
  const saved=await db.prepare('INSERT OR IGNORE INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload) VALUES(?,?,?,?,?,?,?)').bind(...args,item,rev+1,JSON.stringify(payload)).run()
  if(!saved.meta.changes)return reply('并发修改，请刷新后重试',409)
  return redirect(link(op==='brief'?2:5)+'&notice='+encodeURIComponent('已保存'))
 }
 const tag=x=>'<span class="tag">'+e(x)+'</span>'
 const btn=(t,x,ver='')=>'<a class="btn" href="'+e(link(t,a,ver))+'">'+x+'</a>'
 const form=(op,body,t=tab)=>`<form method="post" action="${e(link(t,a,v?.id))}"><input type="hidden" name="op" value="${op}">${body}</form>`
 const picker=`<form method="get" action="/workspace"><input type="hidden" name="tab" value="${tab}"><select aria-label="商品" name="product">${products.map(p=>`<option value="${e(id(p))}" ${p===a?'selected':''}>${e(p.asin+' · '+p.sku+' · '+p.store_name)}</option>`).join('')}</select> <button>切换</button></form>`
 const version=v?`<section><div class="row"><strong>ChatGPT　${tag('待人工复核')}</strong><small>归档于 ${time(v.created_at)} 北京时间</small></div>业务区间　${e(v.period_start)} — ${e(v.period_end)}<details><summary>报告版本（${versions.length}）</summary>${versions.map((x,i)=>`<div><a href="${e(link(tab,a,x.id))}">V${versions.length-i}　${time(x.created_at)}　${v.id===x.id?'当前':''}</a></div>`).join('')}</details></section>`:''
 const empty='<section><h2>等待 ChatGPT 回传报告</h2>请先核对人工清单，再到已授权的 ChatGPT 对话发起分析。<br><br>'+btn(2,'准备分析资料')+'</section>'
 const cards=items=>items.map(([title,body])=>`<section><h2>${e(title)}</h2><div class="body">${e(body||'未提供')}</div></section>`).join('')
 const questions=[['01　生命周期与季节阶段',report.stage],['02　经营状态及原因',report.state],['03　是否继续投入与下一步',report.next]]
 const todo=c.tasks.filter(t=>!['已完成','已取消'].includes(t.phase))
 const stats='<div class="stats">'+[[2,'人工竞品',c.competitors.length],[2,'关键词',c.keywords.length],[3,'报告版本',versions.length],[5,'待跟进任务',todo.length]].map(([t,l,n])=>`<a href="${e(link(t))}"><small>${l}　↗</small><b>${n}</b></a>`).join('')+'</div>'
 let body=''
 if(tab===0)body=`<article><small>${e(a.store_name)}　/　${e(a.sku)}</small><h1>${e(a.asin)}</h1><p>${e(a.product_name)}</p>${v?'最近报告　'+e(v.period_start)+' 至 '+e(v.period_end)+'　 ·　<a href="'+e(link(4))+'">查看诊断 →</a>':'尚无报告'}</article>${stats}<div class="grid"><section><h2>优先跟进</h2>${todo.sort((x,y)=>x.priority.localeCompare(y.priority)||x.due.localeCompare(y.due)).slice(0,5).map(t=>'<div class="line">'+tag(t.priority)+e(t.title)+'<br>'+e(t.due)+' · '+e(t.phase)+'</div>').join('')||'<p>暂无未完成任务</p>'}${btn(5,'管理任务')}</section><section><h2>最近诊断 · 待复核</h2><p>${e(report.state?.slice(0,240)||'暂无诊断')}</p>${btn(v?4:2,v?'阅读完整结论':'准备分析资料')}</section></div>`+(report.gaps?cards([['证据缺口',report.gaps]]):'')
 else if(tab===1)body=`<section><h2>已准入商品　${products.length}</h2>${products.map(p=>`<div class="line"><a href="${e(link(0,p))}">${e(p.asin)}　${e(p.sku)} →</a> ${tag(p.recent?'有报告':'待分析')}<br>${e(p.product_name)}<br><small>${e(p.store_name)}　父体 ${e(p.parent_asin||'独立商品')}</small></div>`).join('')}</section>`
 else if(tab===2)body=`<section><h2>${a.parent_asin?'父体共享清单':'商品清单'}　${e(a.parent_asin||a.asin)}</h2><div class="grid">${[['competitors','竞品 ASIN','asins',c.competitors,'competitors'],['words','关键词','keywords',c.keywords,'keyword-library']].map(([op,label,name,data,path])=>`<div><h3>${label} · ${data.length}</h3>${form(op,'<textarea required name="'+name+'" placeholder="每行一个'+label+'"></textarea><button>添加'+label+'</button> <button name="op" value="remove_'+op+'">移除所填项</button>')}${data.map(tag).join('')}</div>`).join('')}</div></section><section><h2>当前 SKU 的经营要求</h2>${form('brief','<input type="hidden" name="revision" value="'+(c.brief.revision||0)+'">'+[['role','产品定位'],['goal','经营目标'],['note','限制与补充说明']].map(([k,l])=>'<label>'+l+'<textarea maxlength="4000" name="'+k+'">'+e(c.brief[k])+'</textarea></label>').join('')+'<button>保存经营要求</button>')}</section><section><h2>发送给 ChatGPT</h2>保存后将下方指令复制到已授权的对话中。保存本身不会发起调用。<textarea readonly>深度分析 ${e(a.asin)}，SKU ${e(a.sku)}。用 ai2_operating_context 读取人工资料和任务反馈，重新从领星和 SIF 取数，按 ASIN 诊断模板 v1.0 完成三问、十五项分析、全年趋势、突降预案和任务，通过 ai2_save_analysis 回写并核验。</textarea></section>`

 else if(tab===3||tab===4){
  const monthly=report.monthly||[],max=Math.max(1,...monthly.map(m=>m.sales))
  const chart=monthly.length?'<section><h2>月度销量 · 件</h2>'+monthly.map(m=>`<div class="bar">${e(m.month)}<i style="width:${100*m.sales/max}%"></i>${e(m.sales??'缺失')}</div>`).join('')+'</section>':'<section>本版未提供月度序列，无法绘制全年趋势。</section>'
  const evidence=ids.length?await rows(db,'SELECT id,source,dataset,period_start,period_end FROM mcp_permanent_history WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))',owner,JSON.stringify(ids)):[]
  body=!v?empty:version+(tab===4?cards(questions):chart+cards(report.sections?.length?report.sections.map(x=>[x.title,x.body]):[questions[1]]))+(report.gaps?cards([['证据缺口与风险',report.gaps]]):'')+'<section><details><summary>数据来源与证据 · '+evidence.length+' / '+ids.length+'</summary>'+evidence.map(x=>'<div class="line">'+e([x.source,x.dataset,'#'+x.id,x.period_start,x.period_end].join('　'))+'</div>').join('')+'</details>'+btn(tab===4?3:4,tab===4?'经营分析':'综合诊断',v.id)+'　'+btn(5,'跟进此报告',v.id)+'</section>'
 }else if(tab===5){
 const tasks=q.has('version')?c.tasks.filter(t=>t.report===v?.id):c.tasks
 body='<section><div class="row"><h2>任务跟进 · '+tasks.length+'</h2>'+btn(5,'查看全部任务')+'</div><small>新增任务关联'+(v?time(v.created_at)+' 的报告':'当前 SKU')+'，不自动调整广告或库存。</small>'+form('new','<input name="title" placeholder="任务名称" required> <select name="priority"><option>P0</option><option selected>P1</option><option>P2</option></select> <input type="date" name="due" required><textarea name="reason" placeholder="操作依据与风险"></textarea><input name="criteria" placeholder="验收标准" required> <button>新增任务</button>')+'</section>'+tasks.map(t=>`<section><h2>${tag(t.priority)} ${e(t.title)}　${tag(t.phase)}</h2>截止 ${e(t.due)}　${t.report?'<a href="'+e(link(4,a,t.report))+'">来源报告 →</a>':''}<p>${e(t.reason)}</p>验收标准　${e(t.criteria)}${form('update','<input type="hidden" name="item" value="'+e(t.item)+'"><input type="hidden" name="revision" value="'+t.revision+'"><textarea name="note" required placeholder="记录执行结果、复盘结论或变更原因"></textarea><select name="phase">'+phases.map(p=>'<option '+(p===t.phase?'selected':'')+'>'+p+'</option>').join('')+'</select> <button>保存进度</button>')}${c.log.filter(x=>x.item===t.item).map(x=>'<div class="line">'+time(x.at)+'　'+tag(x.phase)+e(x.note||'创建任务')+'</div>').join('')}</section>`).join('')
 }else body=''
 return reply(html(tabs[tab]||'运营工作台',nav+`<header><div><small>AI-2　/　${e(a.asin)}</small><h1>${e(tabs[tab])}</h1></div>${picker}</header>${q.get('notice')?'<div class="warn">'+e(q.get('notice'))+'</div>':''}${body}</main>`))
}
