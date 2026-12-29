import {icOne as one,icAll as all,icRun as run,icParse as parse} from './integration_core.mjs'
import {perfWindows,selectedAdmission} from './p02_diagnosis.mjs'
import {refreshAdCampaigns,currentAdDiagnosticRows} from './p02_ad_campaigns.mjs'

const pair=(c,g)=>JSON.stringify([c,g])
const sum=(rows,key)=>rows.length&&rows.every(x=>Number.isFinite(x[key]))?rows.reduce((n,x)=>n+x[key],0):null
const totals=rows=>Object.fromEntries(['impressions','clicks','spend','orders','sales'].map(k=>[k,sum(rows,k)]))
const enabled=x=>['enabled','active'].includes(String(x.state).toLowerCase())
export function groupAds(rows,states=[]){
 const campaigns=new Map(),groups=new Map(),byCampaign=new Map(),byGroup=new Map()
 for(const s of states){
  for(const c of s.campaigns)byCampaign.set(c.id,c)
  for(const g of s.groups)byGroup.set(pair(g.campaignId,g.id),g)
 }
 for(const r of rows){
  const id=r.campaignId,key=pair(id,r.adGroupId)
  if(!campaigns.has(id))campaigns.set(id,{id,name:r.campaignName||id,...byCampaign.get(id),groups:[]})
  if(!groups.has(key)){
   const g={id:r.adGroupId,name:r.adGroupName||r.adGroupId,bid:byGroup.get(key)?.defaultBid,state:byGroup.get(key)?.state,rows:[]}
   groups.set(key,g)
   campaigns.get(id).groups.push(g)
  }
  groups.get(key).rows.push({impressions:r.impressions,clicks:r.clicks,spend:r.cost,orders:r.purchases7d,sales:r.sales7d})
 }
 for(const g of groups.values()){Object.assign(g,totals(g.rows));delete g.rows}
 return currentAdDiagnosticRows([...campaigns.values()]).filter(c=>!c.allGroupsStopped).map(c=>{
  const active=c.groups.filter(enabled)
  return {...c,...totals(enabled(c)?active:[]),detailComplete:enabled(c)&&active.length===c.groups.length}
 })
}

export function batches(rows){
 const ids=[...new Map(rows.map(r=>[pair(r.campaignId,r.adGroupId),r])).values()],out=[]
 for(let i=0;i<ids.length;i+=100){
  const slice=ids.slice(i,i+100)
  out.push({campaignIds:[...new Set(slice.map(x=>x.campaignId))],adGroupIds:[...new Set(slice.map(x=>x.adGroupId))]})
 }
 return out
}
const jobWhere='owner_id=? AND admission_id=? AND generation=? AND operation=?'
const jobKey=(owner,a,w)=>[owner,a.id,a.generation,JSON.stringify(['ad_view',a.sku,w.start,w.end])]
const history=async(db,owner,key)=>all(db,"SELECT dataset,payload_json,acquired_at FROM mcp_permanent_history WHERE owner_id=? AND source='mixed' AND entity_key=? ORDER BY id",owner,key)
const progress=(note,delay=0)=>({note,delay})
// Continue only previously requested reports. Never create reports from the scheduler.
export async function resumeAds(db,service){
 if(!service)return
 const jobs=await all(db,`SELECT r.owner_id,r.admission_id,r.generation,r.args_json,r.operation,r.request_id,
 a.customer_id,a.store_id,a.connection_name,a.asin
 FROM chatgpt_mcp_requests r JOIN ic_product_admissions a
 ON a.owner_id=r.owner_id AND a.id=r.admission_id AND a.generation=r.generation
 WHERE r.state='running' AND r.operation LIKE '["ad_view",%'
 AND json_extract(r.result_json,'$.reportId') IS NOT NULL
 AND COALESCE(json_extract(r.result_json,'$.next'),0)<=unixepoch()
 ORDER BY r.started_at LIMIT 6`)
 for(const j of jobs){
  try{
   const {owner_id:owner}=j,{sku,start,end}=parse(j.args_json,{}),w={start,end}
   if(!sku)continue
   const a=await selectedAdmission(db,owner,{sku,customerId:j.customer_id,storeId:j.store_id,connectionName:j.connection_name,asin:j.asin})
   if(a?.id!==j.admission_id||a.generation!==j.generation)continue
   const product={...a,sku}
   if(jobKey(owner,product,w)[3]!==j.operation)continue
   const conn=await one(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND source_type='amazon_api'",owner,a.connection_id)
   if(!conn)continue
   for(let i=0;i<4;i++){
    const r=await amazon({db,owner,a:product,w,service,conn,resume:true,expected:j.request_id})
    if(r.delay!==1)break
    await new Promise(resolve=>setTimeout(resolve,1050))
   }
  }catch(err){console.warn('ad report continuation failed',err.name)}
 }
}
async function amazon({db,owner,a,w,service,conn,resume=false,expected}){
 const sellerId=a.store_id.match(/^amazon:([A-Z0-9]{5,40}):US$/)?.[1]
 if(!service||!sellerId||a.customer_id!=='amazon:'+sellerId||conn.subtype!=='sp_api'||conn.address!=='amazon-api-integration'||conn.auth_type!=='service_binding')return progress('请检查美国站卖家身份和 Amazon 服务绑定。')
 const args=jobKey(owner,a,w),now=Math.floor(Date.now()/1000)
 let job=await one(db,"SELECT * FROM chatgpt_mcp_requests WHERE "+jobWhere+" AND state='running'",...args)
 if(expected&&job?.request_id!==expected)return progress('任务已结束，正在加载结果。')
 if(job&&now-(parse(job.result_json,{}).created||job.started_at)>86400){
  await run(db,"UPDATE chatgpt_mcp_requests SET state='failed',completed_at=unixepoch(),result_json=json_set(result_json,'$.note','报表超过 24 小时未完成，请重新更新。') WHERE owner_id=? AND request_id=? AND state='running'",owner,job.request_id)
  return progress("报表超过 24 小时未完成，请重新更新。")
 }
 if(!job&&resume)return progress("正在加载最新报表状态。")
 if(!job){
  const id='view_'+crypto.randomUUID()
  const row=await run(db,"INSERT OR IGNORE INTO chatgpt_mcp_requests(owner_id,admission_id,generation,operation,request_id,args_json,state) VALUES(?,?,?,?,?,?,'running')",...args,id,JSON.stringify({...w,sku:a.sku}))
  if(!row.meta.changes)return progress('同一商品正在更新，正在读取进度。',5)
  job={request_id:id,result_json:'{}'}
 }
 const info=parse(job.result_json,{}),key=job.request_id
 info.created??=now
 if(info.next>now)return progress('正在等待下一次查询…',Math.min(30,info.next-now))
 if(resume&&!info.reportId){
  await run(db,"UPDATE chatgpt_mcp_requests SET state='failed',completed_at=unixepoch(),result_json=? WHERE owner_id=? AND request_id=? AND state='running' AND result_json=?",JSON.stringify({note:'请求中断，未取得报表编号，请重新更新。'}),owner,key,job.result_json)
  return progress('请求中断，未取得报表编号，请重新更新。')
 }
 const lock=JSON.stringify({...info,next:now+120,token:crypto.randomUUID()})
 const claim=await run(db,"UPDATE chatgpt_mcp_requests SET result_json=?,started_at=unixepoch() WHERE owner_id=? AND request_id=? AND result_json=? AND state='running'",lock,owner,key,job.result_json)
 if(!claim.meta.changes)return progress('已有更新正在执行。',5)
 async function finish(state,note,delay=0){
  await run(db,"UPDATE chatgpt_mcp_requests SET state=?,result_json=?,completed_at=CASE WHEN ?='running' THEN NULL ELSE unixepoch() END WHERE owner_id=? AND request_id=? AND result_json=?",state,JSON.stringify({...info,note,next:Math.floor(Date.now()/1000)+delay}),state,owner,key,lock)
  return progress(note,delay)
 }
 async function retry(reason){
  info.errors=(info.errors||0)+1
  const again=info.reportId&&info.errors<=4
  return finish(again?'running':'failed',reason+(again?'，稍后自动重试。':'，请重新更新。'),again?60:0)
 }
 try{
  const saved=await history(db,owner,key)
  const report=parse(saved[0]?.payload_json),kind=report?'states':'ads'
  const chunks=report?batches(report.rows):[],index=saved.length-1
  if(report&&index>=chunks.length)return finish(info.partial?'partial':'complete','广告报表已更新。')
  const body={sellerId,asin:a.asin,sku:a.sku,kind,...w,...(report?chunks[index]:{reportId:info.reportId||''})}
  const res=await service.fetch('https://amazon.internal/operating-report-us',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
  const d=await res.json()
  if(!res.ok||!d.ok){
   const empty=d.reason==='no_scoped_ads_rows'
   if(empty)return finish('failed','Amazon 已完成报表，未返回当前 SKU 的 SP 记录。')
   const code=/^[a-zA-Z0-9_]{1,64}$/.test(d.reason||'')?d.reason:'HTTP '+res.status
   if(/FAILED|CANCELLED|denied/.test(code))return finish('failed','Amazon Ads 未完成请求（'+code+'），请检查授权或重新更新。')
   return retry('Amazon Ads 读取失败（'+code+'）')
  }
  const check=await selectedAdmission(db,owner,{customerId:a.customer_id,storeId:a.store_id,connectionName:a.connection_name,asin:a.asin,sku:a.sku})
  if(check?.id!==a.id||check.generation!==a.generation||check.connection_id!==a.connection_id||d.sku!==a.sku||d.asin!==a.asin||d.marketplaceId!==a.marketplace_id||d.period_start!==w.start||d.period_end!==w.end)throw Error('scope')
  if(!report&&d.pending&&/^[A-Za-z0-9_-]{1,100}$/.test(d.reportId||'')){
   if(info.reportId&&info.reportId!==d.reportId)throw Error('scope')
   info.reportId=d.reportId
   info.errors=0
   return finish('running','Amazon 正在生成 SP 广告报表，已等待 '+Math.floor((now-info.created)/60)+' 分钟。后台会继续查询。',30)
  }
  if(report){
   if(d.dataset!=='amazon_sp_ad_states'||!d.campaigns.every(x=>body.campaignIds.includes(x.id))||!d.groups.every(x=>body.adGroupIds.includes(x.id)&&body.campaignIds.includes(x.campaignId)))throw Error('states')
  }else if(d.dataset!=='amazon_sp_advertised_product'||d.currency!=='USD'||!d.rows?.length||!d.rows.every(x=>x.date>=w.start&&x.date<=w.end&&[x.campaignId,x.adGroupId].every(v=>typeof v==='string'&&/^\d{1,25}$/.test(v))))throw Error('rows')
  const scope={customer_id:a.customer_id,store_id:a.store_id,connection_id:a.connection_id,admission_id:a.id,generation:a.generation,asin:a.asin,sku:a.sku,marketplace_id:a.marketplace_id}
  await run(db,"INSERT INTO mcp_permanent_history(owner_id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,payload_json) VALUES(?,'mixed',?,?,unixepoch(),?,?,?,?)",owner,d.dataset,key,report?'':w.start,report?'':w.end,JSON.stringify(scope),JSON.stringify(d))
  info.errors=0
  if(!report)return finish('running','已取得广告数据，正在逐组核验投放状态…',1)
  if(!d.complete)info.partial=true
  if(index+1<chunks.length)return finish('running','已核验 '+(index+1)+' / '+chunks.length+' 批广告状态…',1)
  return finish(info.partial?'partial':'complete',info.partial?'部分状态未返回，已单独标明。':'广告报表已更新。')
 }catch(err){
  if(['scope','states','rows'].includes(err.message))return finish('failed','广告数据范围或字段核验失败（'+err.message+'），未计入本次结果。')
  return retry('报表读取或保存暂时失败')
 }
}

const fmt=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
const rate=(x,y,pct=false)=>Number.isFinite(x)&&y>0?fmt(x/y*(pct?100:1),2)+(pct?'%':''):'—'
const status=x=>enabled(x)?'启用':'状态待核实'
const label=x=>({shared:'共享投放',exclusive:'SKU 独享',unknown:'归属待核实'})[x.skuCoverage]||''
const cells=x=>[fmt(x.impressions),fmt(x.clicks),rate(x.clicks,x.impressions,true),fmt(x.spend,2),rate(x.spend,x.clicks),fmt(x.orders),fmt(x.sales,2),rate(x.orders,x.clicks,true),rate(x.spend,x.sales,true),rate(x.sales,x.spend)]
function table(c,e){
 const row=(x,first)=>'<tr><th scope="row">'+(first?'活动合计':e(x.name||x.id)+'<small>'+e(x.id)+'</small>')+'</th><td>'+status(x)+'<small>'+label(x)+'</small></td><td>'+fmt(first?x.budget:x.bid,2)+'</td>'+cells(x).map(v=>'<td>'+v+'</td>').join('')+'</tr>'
 return '<details class="ad-c"><summary><span>'+e(c.name||c.id)+'<small>'+e(c.id)+' · '+status(c)+' · '+c.groups.length+' 个广告组 '+label(c)+(c.detailComplete?'':' · 核验未完成')+'</small></span><span>花费 '+fmt(c.spend,2)+'　订单 '+fmt(c.orders)+'　ACOS '+rate(c.spend,c.sales,true)+'</span></summary>'+
 (c.detailNote?'<p>'+e(c.detailNote)+'</p>':'')+
 '<div tabindex="0" role="region" aria-label="广告组指标"><table><thead><tr>'+['广告组','状态','预算 / 默认竞价','曝光','点击','CTR','花费','CPC','订单','广告销售额','CVR','ACOS','ROAS'].map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+row(c,true)+c.groups.map(g=>row(g,false)).join('')+'</tbody></table></div></details>'
}
export async function adPanel({db,owner,a,master,service,q,nonce,e,stamp,urlFor,update}){
 const days=[7,14,30].find(n=>String(n)===q.get('adDays'))||30
 const end=perfWindows()[0].end,w={start:new Date(Date.parse(end)-(days-1)*86400000).toISOString().slice(0,10),end}
 const conn=await one(db,'SELECT * FROM ic_connections WHERE owner_id=? AND id=?',owner,a.connection_id)
 const am=conn?.source_type==='amazon_api',lx=conn?.source_type==='lingxing_mcp'
 if(update){
  if(am)return amazon({db,owner,a,w,service,conn,resume:update==='continue'})
  if(!lx)return progress('当前连接暂不支持广告报告。')
  const r=await refreshAdCampaigns(db,owner,{admission:a.id,sku:a.sku,...w},master,{freshOnly:update==='start'})
  if(!r?.ok)return progress(r?.note||'该商品正在更新或授权不可用，请稍后重试。')
  return r.remaining?progress('还有 '+r.remaining+' 个活动待核验，正在读取下一批…',1):progress(r.note)
 }
 let rows=[],at=0,note='',pending=false
 if(am){
  const args=jobKey(owner,a,w)
  const job=await one(db,'SELECT request_id,state,result_json FROM chatgpt_mcp_requests WHERE '+jobWhere+' ORDER BY started_at DESC,rowid DESC LIMIT 1',...args)
  if(job){
   pending=job.state==='running'
   note=parse(job.result_json,{}).note||''
   if(pending)note='已提交 Amazon 报表，正在同步进度。离开此页后后台仍会查询。'
   const saved=await history(db,owner,job.request_id)
   if(saved.length){
    at=saved.at(-1).acquired_at
    rows=groupAds(parse(saved[0].payload_json).rows,saved.slice(1).map(x=>parse(x.payload_json)))
   }
  }
 }else if(lx){
  const h=await one(db,"SELECT payload_json,acquired_at FROM mcp_permanent_history WHERE owner_id=? AND source='lingxing' AND dataset='ad_campaigns' AND entity_key=json_array(?,?,?,?) AND json_extract(payload_json,'$.sku')=? ORDER BY id DESC LIMIT 1",owner,a.id,a.generation,w.start,w.end,a.sku)
  if(h){
   at=h.acquired_at
   const data=parse(h.payload_json)
   rows=currentAdDiagnosticRows(data.campaigns).filter(c=>!c.allGroupsStopped&&c.skuCoverage!=='other').map(c=>({...c,groups:c.groups.filter(g=>g.skuCoverage!=='other')}))
   pending=rows.some(c=>!c.detailAttempted)
   if(!data.complete)note='上游返回的清单不完整，当前仅展示已取得部分。'
  }
 }
 rows.sort((a,b)=>(b.spend??-1)-(a.spend??-1))
 const href=urlFor(21)+'&amp;adDays=',groups=rows.flatMap(c=>c.groups)
 return `<style>
 .adpanel{font-variant-numeric:tabular-nums;min-width:0}
 .adpanel small{display:block;white-space:normal;overflow-wrap:anywhere}
 .adpanel .row{margin-bottom:12px}
 .adpanel input{font-size:16px;min-height:44px;width:min(100%,320px)}
 .adpanel a{display:inline-flex;padding:10px;align-items:center;min-height:44px}
 .adpanel a[aria-current]{background:#e4f4f0;border-radius:7px;font-weight:700}
 .ad-c summary{display:flex;flex-wrap:wrap;align-items:center;gap:10px;justify-content:space-between;min-height:48px}
 .ad-c summary span:first-child{font-weight:600;min-width:0;overflow-wrap:anywhere}
 .ad-c summary span:first-child:before{content:'＋ ';color:#08776f}
 .ad-c[open] summary span:first-child:before{content:'− '}
 .ad-c>div{overflow:auto;max-height:440px;margin-top:12px}
 .ad-c table{border-collapse:separate;border-spacing:0;width:100%;text-align:right;white-space:nowrap}
 .ad-c td,.ad-c th{background:white;padding:12px;border-bottom:1px solid #e2ebee}
 .ad-c th:first-child{position:sticky;left:0;text-align:left;min-width:120px;max-width:210px;white-space:normal;overflow-wrap:anywhere}
 .ad-c thead th{position:sticky;top:0;background:#edf4f7;z-index:1}
 .ad-c thead th:first-child{z-index:2}
 .ad-c tbody tr:first-child>*{background:#eff9f7}
 </style><section class="adpanel" id="campaigns">
 <div class="row"><div><h2>广告活动与广告组</h2><small>${am?'Amazon Ads · SP 商品广告':lx?'领星 · 广告报表':'连接待核实'} · ${w.start} 至 ${w.end} · USD</small></div>
 <div>${[7,14,30].map(n=>'<a '+(days===n?'aria-current="true"':'')+' href="'+href+n+'#campaigns">'+n+' 天</a>').join('')} <button id="ad-update" data-url="${href+days}" ${am||lx?'':'disabled'}>${pending?'继续更新':'更新广告数据'}</button></div></div>
 <p id="ad-note" role="status">${e(note)}</p>
 ${at?'<div class="row"><span>'+rows.length+' 个活动 · '+groups.length+' 个广告组 · '+rows.filter(x=>x.detailComplete).length+' 个活动完成核验</span><input type="search" id="ad-search" aria-label="查找广告活动或广告组" placeholder="活动、广告组名称或 ID"></div><small>最近采集 '+e(stamp(at))+' 北京时间 · 展开活动查看广告组。暂停及归档项已排除，缺失值显示为 —。</small>':''}
 <small>${am?'仅覆盖报表返回的当前 SKU。活动合计只计状态已核实的启用组。销售额按点击后 7 天归因，可能包含其他 SKU，近 7 天可能回补。':'按 ASIN 发现活动，按商品报告核实 SKU。活动和组为各自报表口径，可能含其他商品及历史投放，不能相加或直接视为当前 SKU 的贡献。'}</small>
 <p id="ad-empty" ${rows.length?'hidden':''}>${at?'当前没有可展示的活动，请核对范围和状态。':pending||note?'':'本期暂无明细。点击更新广告数据，按活动和广告组读取。'}</p>
 ${rows.map(c=>table(c,e)).join('')}
 </section><script nonce="${nonce}">
 (()=>{
 const btn=document.querySelector('#ad-update'),msg=document.querySelector('#ad-note'),input=document.querySelector('#ad-search')
 input?.addEventListener('input',()=>{
  const key=input.value.trim().toLowerCase()
  let found=0
  document.querySelectorAll('.ad-c').forEach(c=>{
   c.hidden=![...c.querySelectorAll('summary,tbody th')].map(x=>x.textContent).join(' ').toLowerCase().includes(key)
   if(!c.hidden)found++
   c.open=!!key&&!c.hidden
  })
  const empty=document.querySelector('#ad-empty')
  empty.hidden=!!found
  empty.textContent='没有匹配的活动或广告组。'
 })
 btn.onclick=async()=>{
  if(btn.disabled)return
  btn.disabled=true
  btn.textContent='正在更新…'
  const empty=document.querySelector('#ad-empty')
  if(empty)empty.hidden=true
  msg.textContent='正在读取活动和广告组…'
  try{
   let op='${pending?'continue':'start'}'
   for(let i=0;i<120;i++){
    const r=await fetch(btn.dataset.url,{method:'POST',body:new URLSearchParams({op:'adUpdate',step:op})})
    if(!r.ok)throw Error()
    const data=await r.json()
    msg.textContent=data.note
    if(!data.delay){
     if(!${am})sessionStorage.setItem('ad-result:'+btn.dataset.url,data.note)
     location.replace(btn.dataset.url+'&adRefresh='+Date.now()+'#campaigns')
     return
    }
    op='continue'
    for(let left=data.delay;left>0;left--){
     msg.textContent=data.note+' '+left+' 秒后查询'
     await new Promise(resolve=>setTimeout(resolve,1000))
    }
   }
   msg.textContent='更新尚未结束，请刷新页面后继续。'
  }catch{msg.textContent='连接中断，请刷新页面查看已保存进度。'}
  finally{btn.disabled=false;btn.textContent='继续更新'}
 }
 if(${am&&pending})btn.click()
 const k='ad-result:'+btn.dataset.url,last=sessionStorage.getItem(k)
 if(last&&!${am}){msg.textContent=last;sessionStorage.removeItem(k)}
 })()
 </script>`
}
