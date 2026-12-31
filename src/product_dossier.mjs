// P03-W05: one selected ASIN's complete retained records, plus explicitly labelled parent-shared records.
// All scopes derive from the server-validated admission; archive browsing performs no upstream calls.
import {icAll,icOne,icParse} from './integration_core.mjs'
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const timestamp=x=>Number(x)>0?new Date(Number(x)*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'时间未记录'
const json=x=>'CASE WHEN json_valid('+x+') THEN json('+x+') ELSE json_quote('+x+') END'
const labels={goalId:'关联目标编号',baseline:'起始值',current:'当前值',target:'目标值',closed:'已归档',unit:'单位',title:'标题',brand:'品牌',category:'商品类目',variation:'商品属性 / 变体',image_url:'图片地址',asin:'ASIN',sku:'SKU',fnsku:'FNSKU',parent_asin:'父 ASIN',status:'状态',source:'来源',generation:'准入版本',period_start:'业务开始日期',period_end:'业务结束日期',stage:'生命周期阶段',state:'经营状态与成因',next:'是否继续投入与下一阶段策略',gaps:'证据缺口与风险',sections:'经营分析',monthly:'月度数据',tasks:'运营任务',reason:'操作原因',criteria:'验收标准',priority:'优先级',record:'记录正文',archived:'已移除',identity_type:'商品身份',mapping_status:'映射状态',feature:'业务功能',error_type:'异常类型',due:'截止日期',note:'记录 / 说明',phase:'任务状态',role:'产品定位',goal:'经营目标',revision:'记录版本',analysis:'分析内容',evidence:'证据编号',before:'变更前',after:'变更后',keyword:'关键词',added_reason:'录入原因',removed_reason:'移除原因',created_at:'创建时间',updated_at:'更新时间',removed_at:'移除时间',ops_enabled:'商品准入',automation_enabled:'自动化状态',external_accessible:'外部访问权限',identity_verified:'身份核实',facts:'本次返回资料',display:'最近有效资料',operation:'操作',tool:'工具',duration_ms:'耗时（毫秒）',http_status:'HTTP 状态',started_at:'开始时间',completed_at:'完成时间',value:'值',item:'记录对象',report:'关联报告',sales:'销量',month:'月份'}
const titleFor=k=>labels[k]||k
const displayValue=(k,v)=>typeof v==='number'&&v>0&&/(?:_at|timestamp)$/.test(k)&&v<4102444800?timestamp(v):['ops_enabled','automation_enabled','external_accessible','identity_verified','archived'].includes(k)&&typeof v==='number'?(v?'是':'否'):v
function content(value,depth=0){
 if(value===null||value===undefined||value==='')return '<span class="muted">未提供</span>'
 if(typeof value!=='object')return '<span class="dossier-value">'+e(typeof value==='boolean'?(value?'是':'否'):value)+'</span>'
 if(depth>9)return '<pre>'+e(JSON.stringify(value,null,2))+'</pre>'
 if(Array.isArray(value))return value.length?'<div class="dossier-array">'+value.map((v,i)=>typeof v==='object'&&v!==null?'<div class="dossier-array-item">'+(v.title?'<h3>'+e(v.title)+'</h3>':'')+content(v,depth+1)+'</div>':'<div>'+content(v,depth+1)+'</div>').join('')+'</div>':'<span class="muted">无记录</span>'
 return Object.keys(value).length?'<dl class="dossier-content">'+Object.entries(value).map(([k,v])=>'<div><dt>'+e(titleFor(k))+'</dt><dd>'+content(displayValue(k,v),depth+1)+'</dd></div>').join('')+'</dl>':'<span class="muted">无记录</span>'
}
const css=`<style>
.archive .archive-main{container-type:inline-size}
.archive .archive-top{display:grid;gap:16px;grid-template-columns:minmax(0,1fr);align-items:start}
@container(min-width:680px){.archive .archive-top{grid-template-columns:minmax(0,1.8fr) minmax(235px,1fr)}.archive .archive-top .facts{grid-template-columns:repeat(2,minmax(0,1fr))}}
.archive .dossier-index{padding:18px}
.archive .dossier-index h2{margin-bottom:4px}
.archive .dossier-index .dossier-caption{font-size:13px;margin-bottom:13px}
.archive .dossier-link{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:49px;padding:10px 0;border-top:1px solid #e4ecee;color:#254f60}
.archive .dossier-link:hover,.archive .dossier-link[aria-current=true]{color:#08766e;background:#edf7f5}
.archive .dossier-link strong{font-size:15px;font-weight:600;overflow-wrap:anywhere}
.archive .dossier-link .dossier-count{color:#08766e;font-size:16px;white-space:nowrap;font-weight:650}
.archive .dossier-link .dossier-count::after{content:" ›";color:#78949b;font-weight:400}
.archive .dossier-detail{min-width:0;scroll-margin-top:12px}
.archive .dossier-detail h2{font-size:21px}
.archive .dossier-detail .dossier-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 0;border-top:1px solid #e4ecee;min-height:56px}
.archive .dossier-row>div{min-width:0}
.archive .dossier-row .record-title{font-size:15px;color:#183f52;font-weight:650;overflow-wrap:anywhere}
.archive .dossier-row small{display:block;overflow-wrap:anywhere;line-height:1.6}
.archive .dossier-row .subtle{flex:none}
.archive .dossier-detail .dossier-record{margin:12px 0 20px;border:1px solid #dce8eb;border-radius:10px;padding:15px;background:#f8fafb}
.archive .dossier-detail .dossier-content{margin:0;min-width:0}
.archive .dossier-content>div{display:grid;grid-template-columns:minmax(90px,145px) minmax(0,1fr);gap:10px;padding:8px 0;border-bottom:1px solid #e8eef0;align-items:start}
.archive .dossier-content>div:last-child{border-bottom:0}
.archive .dossier-content dt{margin:0;font-size:13px;color:#546977;overflow-wrap:anywhere}
.archive .dossier-content dd{font-size:15px;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}
.archive .dossier-array{display:grid;gap:8px;min-width:0}
.archive .dossier-array-item{border:1px solid #e1e9ec;border-radius:8px;padding:10px;background:white;min-width:0}
.archive .dossier-array-item h3{margin:0 0 5px;font-size:15px}
.archive .dossier-detail pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font:13px/1.65 system-ui,sans-serif}
@media(max-width:480px){.archive .dossier-content>div{grid-template-columns:minmax(0,1fr);gap:4px}.archive .dossier-row .subtle{padding:8px 9px}}
</style>`
const categories=[['catalog','资料与同步记录'],['lists','竞品与关键词档案'],['reports','分析报告'],['operations','运营与任务记录'],['data','业务数据历史'],['actions','操作日志']]
const parent=p=>p.parent_asin||p.asin
const info=(sql,args)=>({sql,args})
// D1 limits compound SELECT terms; nest the union to stay within that limit.
const join=(...parts)=>parts.length<=4?info(parts.map(x=>x.sql).join(' UNION ALL '),parts.flatMap(x=>x.args)):join(...Array.from({length:Math.ceil(parts.length/4)},(_,i)=>{const group=join(...parts.slice(i*4,i*4+4));return info('SELECT * FROM ('+group.sql+')',group.args)}))
function sources(owner,p){
 const scope=[owner,p.connection_id,p.customer_id,p.store_id,p.marketplace_id,p.asin]
 const parentScope=[owner,p.connection_name,p.customer_id,p.store_id,p.marketplace_id,p.asin,parent(p)]
 const base="owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=?"
 const listBase="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND "
 const compBase=listBase+"self_asin IN (?,?)"
 const kwBase=listBase+"asin IN (?,?)"
 const byAdmission=[owner,p.id]
 const reportWhere="owner_id=? AND admission_id=? AND connection_id=? AND customer_id=? AND store_id=? AND asin=?"
 const reportArgs=[owner,p.id,p.connection_id,p.customer_id,p.store_id,p.asin]
 const catalog=info("SELECT 'sync:'||id record_id,attempted_at at,'商品基础信息同步' title,status meta,json_object('status',status,'generation',generation,'note',note,'facts',json(facts_json),'display',json(display_json)) payload FROM p03_catalog_history WHERE "+base,scope)
 const admission=info("SELECT 'admission:'||id record_id,updated_at at,'当前准入档案' title,'当前状态' meta,json_object('asin',asin,'status',status,'generation',generation,'ops_enabled',ops_enabled,'automation_enabled',automation_enabled,'external_accessible',external_accessible,'identity_verified',identity_verified,'reason',reason,'created_at',created_at,'updated_at',updated_at,'enabled_at',enabled_at,'disabled_at',disabled_at) payload FROM ic_product_admissions WHERE owner_id=? AND id=?",byAdmission)
 const sku=info("SELECT 'sku:'||k.id record_id,k.last_sync_at at,'SKU · '||k.sku title,'当前商品' meta,json_object('asin',k.asin,'sku',k.sku,'fnsku',k.fnsku,'title',k.title,'status',k.status_text,'source',"+json('k.source_json')+") payload FROM ic_product_skus k WHERE k.owner_id=? AND k.discovery_product_id=? AND k.asin=?",[owner,p.discovery_id,p.asin])
 const comps=info("SELECT 'competitor:'||id record_id,updated_at at,asin title,'竞品 · '||CASE monitor_status WHEN 'removed' THEN '已移除' WHEN 'paused' THEN '暂停' ELSE '有效' END||' · 归属 '||self_asin meta,json_object('asin',asin,'parent_asin',self_asin,'sku',self_sku,'status',monitor_status,'source',source,'title',title,'brand',brand,'category',category_name,'added_reason',added_reason,'notes',notes,'created_at',created_at,'updated_at',updated_at,'removed_at',removed_at,'removed_reason',removed_reason) payload FROM market_competitors WHERE "+compBase,parentScope)
 const words=info("SELECT 'keyword:'||id record_id,updated_at at,keyword title,'关键词 · '||CASE archived WHEN 1 THEN '已移除' ELSE '有效' END||' · 归属 '||asin meta,json_object('keyword',keyword,'parent_asin',asin,'sku',sku,'archived',archived,'source',source,'note',source_note,'value',value,'promo_status',promo_status,'tags',"+json('tags_json')+",'relevance',relevance,'target_natural_rank',target_natural_rank,'target_ad_rank',target_ad_rank,'target_period_days',target_period_days,'cost_budget_limit',cost_budget_limit,'budget_currency',budget_currency,'review_date',review_date,'created_at',created_at,'updated_at',updated_at,'removed_at',removed_at,'removed_reason',removed_reason) payload FROM kw_keywords WHERE "+kwBase,parentScope)
 const reports=info("SELECT 'report:'||id record_id,created_at at,'经营分析 / 综合诊断' title,'SKU '||sku||' · 准入版本 '||generation||' · '||period_start||' — '||period_end meta,json_object('sku',sku,'generation',generation,'period_start',period_start,'period_end',period_end,'analysis',"+json('report_json')+",'evidence',"+json('evidence_json')+") payload FROM chatgpt_analysis_reports WHERE "+reportWhere,reportArgs)
 // Keep every old generation and SKU of this exact admission; no sibling's operational feedback.
 const journal=info("SELECT 'journal:'||id record_id,created_at at,CASE WHEN item='brief' THEN '经营要求' WHEN json_extract(payload,'$.kind')='goal' THEN '运营目标 · '||json_extract(payload,'$.title') ELSE COALESCE(NULLIF(json_extract(payload,'$.title'),''),'任务执行 / 复盘') END title,'SKU '||sku||' · 准入版本 '||generation||' · 记录版本 '||revision meta,json_object('sku',sku,'generation',generation,'item',item,'revision',revision,'record',json(payload)) payload FROM ops_journal WHERE owner_id=? AND admission_id=?",byAdmission)
 const sj=k=>"json_extract(scope_json,'$."+k+"')"
 // Old parent data is shared only for explicitly parent-scoped competitor/keyword datasets.
 const historyWhere="owner_id=? AND CAST("+sj('customer_id')+" AS TEXT)=? AND CAST(COALESCE("+sj('store_id')+","+sj('store_key')+") AS TEXT)=? AND COALESCE(NULLIF("+sj('connection_id')+",''),?)=? AND COALESCE(NULLIF("+sj('connection_name')+",''),?)=? AND COALESCE(NULLIF("+sj('marketplace_id')+",''),?)=? AND (("+sj('admission_id')+"=? AND COALESCE("+sj('asin')+",?)=?) OR ("+sj('admission_id')+" IS NULL AND (COALESCE("+sj('self_asin')+","+sj('asin')+")=? OR (COALESCE("+sj('self_asin')+","+sj('asin')+")=? AND dataset IN ('competitor_profile','competitor_sales_history','keyword_economics','keyword_history','keyword_month_history','keyword_tool')))))"
 const historyArgs=[owner,String(p.customer_id),String(p.store_id),p.connection_id,p.connection_id,p.connection_name,p.connection_name,p.marketplace_id,p.marketplace_id,p.id,p.asin,p.asin,p.asin,parent(p)]
 const history=info("SELECT 'data:'||id record_id,acquired_at at,CASE dataset WHEN 'product_sku' THEN '商品 SKU 快照' WHEN 'discovered_product' THEN '商品发现快照' WHEN 'product_identity' THEN '商品身份快照' WHEN 'product_source' THEN '数据来源快照' WHEN 'daily_sales' THEN '每日销量' WHEN 'ad_campaigns' THEN '广告活动' WHEN 'keyword_history' THEN '关键词趋势' WHEN 'competitor_profile' THEN '竞品资料' WHEN 'listing' THEN 'Listing 资料' WHEN 'listing_material' THEN 'Listing 原文 · '||CASE WHEN json_extract(scope_json,'$.role')='peer' THEN '竞品 ' ELSE '本品 ' END||json_extract(scope_json,'$.subject_asin') ELSE dataset END title,source||' · '||CASE WHEN period_start<>'' THEN period_start||' — '||period_end ELSE '已保存数据' END||COALESCE(' · SKU '||NULLIF("+sj('sku')+",''),'') meta,payload_json payload FROM mcp_permanent_history WHERE "+historyWhere,historyArgs)
 const events=info("SELECT 'event:'||id record_id,created_at at,action title,CASE event_scope WHEN 'parent' THEN '父体共享 · '||subject_asin ELSE '当前 ASIN' END meta,details_json payload FROM p03_product_events WHERE owner_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND ((event_scope='product' AND admission_id IN ('',?) AND connection_id=? AND subject_asin=?) OR (event_scope='parent' AND ((connection_id='' AND connection_name=?) OR connection_id=?) AND subject_asin IN (?,?)))",[owner,p.customer_id,p.store_id,p.marketplace_id,p.id,p.connection_id,p.asin,p.connection_name,p.connection_id,p.asin,parent(p)])
 const requests=info("SELECT 'request:'||request_id record_id,started_at at,'AI / MCP · '||operation title,'准入版本 '||generation||' · '||state meta,json_object('operation',operation,'generation',generation,'status',state,'started_at',started_at,'completed_at',completed_at) payload FROM chatgpt_mcp_requests WHERE owner_id=? AND admission_id=?",byAdmission)
 const runJson="CASE WHEN json_valid(request_summary_json) THEN request_summary_json ELSE '{}' END"
 const runs=info("SELECT 'run:'||id record_id,created_at at,'接口请求 · '||tool_id title,status||' · '||feature_key meta,json_object('tool',tool_id,'status',status,'http_status',http_status,'duration_ms',duration_ms,'error_type',error_type,'feature',feature_key) payload FROM ic_runs WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND (json_extract("+runJson+",'$.asin')=? OR json_extract("+runJson+",'$.self_asin')=?)",[owner,p.connection_id,p.customer_id,p.store_id,p.asin,parent(p)])
 const oldComps=info("SELECT 'prior-comp:'||id record_id,created_at at,'既有竞品录入' title,'父体共享 · '||self_asin meta,json_object('asin',asin,'source',source,'status',monitor_status,'added_reason',added_reason,'created_at',created_at,'removed_at',removed_at,'removed_reason',removed_reason) payload FROM market_competitors m WHERE "+compBase+" AND NOT EXISTS(SELECT 1 FROM p03_product_events x WHERE x.owner_id=m.owner_id AND x.object_type='competitor' AND x.object_id=m.id AND x.action='添加竞品')",parentScope)
 const oldWords=info("SELECT 'prior-keyword:'||id record_id,created_at at,'既有关键词录入' title,'父体共享 · '||asin meta,json_object('keyword',keyword,'source',source,'archived',archived,'created_at',created_at,'removed_at',removed_at,'removed_reason',removed_reason) payload FROM kw_keywords k WHERE "+kwBase+" AND NOT EXISTS(SELECT 1 FROM p03_product_events x WHERE x.owner_id=k.owner_id AND x.object_type='keyword' AND x.object_id=k.id AND x.action='添加关键词')",parentScope)
 return {catalog:join(admission,sku,catalog),lists:join(comps,words),reports,operations:journal,data:history,actions:join(events,requests,runs,catalog,reports,journal,oldComps,oldWords)}
}
const page=x=>Math.max(1,Math.min(1000000,Math.floor(Number(x))||1))
export async function productDossier({db,owner,selected,q,href}){
 const groups=sources(owner,selected)
 const counts=Object.fromEntries(await Promise.all(categories.map(async([key])=>[key,Number((await icOne(db,'SELECT count(*) total FROM ('+groups[key].sql+')',...groups[key].args))?.total)||0])))
 const group=Object.hasOwn(groups,q.get('dossier'))?q.get('dossier'):null
 const link=(opts={})=>href(opts)+'#dossier'
 const card=css+`<section class="dossier-index" data-block="W05"><h2>商品档案</h2><p class="dossier-caption">${e(selected.asin)} · 当前 ASIN 及父体共享资料</p>${categories.map(([key,label])=>`<a class="dossier-link" href="${e(link({dossier:key,dpage:1}))}" aria-current="${group===key}"><strong>${label}</strong><span class="dossier-count">${counts[key]}</span></a>`).join('')}<p class="archive-note">汇总已保存资料和历史版本。操作日志自启用归档后持续记录。</p></section>`
 if(!group)return {card,detail:''}
 const spec=groups[group],label=categories.find(x=>x[0]===group)[1],total=counts[group],pages=Math.max(1,Math.ceil(total/20)),current=Math.min(page(q.get('dpage')),pages)
 const rows=await icAll(db,'SELECT record_id,at,title,meta FROM ('+spec.sql+') ORDER BY at DESC,record_id DESC LIMIT 20 OFFSET ?',...spec.args,(current-1)*20)
 let detail=''
 const wanted=q.get('record')
 if(wanted&&wanted.length<=220){
  const size=12000,part=page(q.get('part'))
  const r=await icOne(db,'SELECT record_id,at,title,meta,length(payload) total_chars,substr(payload,?,?) chunk FROM ('+spec.sql+') WHERE record_id=? LIMIT 1',(part-1)*size+1,size,...spec.args,wanted)
  if(r){
   const n=Math.max(1,Math.ceil(Number(r.total_chars)/size)),actual=Math.min(part,n),chunk=part>n?'':r.chunk
   const parsed=n===1?icParse(chunk,null):null
   const partLink=i=>link({dossier:group,dpage:current,record:wanted,part:i})
   detail=`<div class="dossier-record"><div class="section-head"><div><h2>${e(r.title)}</h2><p>${e(timestamp(r.at))} · ${e(r.meta)}</p></div><a class="subtle" href="${e(link({dossier:group,dpage:current}))}">收起详情</a></div>${parsed!==null?content(parsed):`<pre>${e(chunk)}</pre>`}${n>1?`<div class="pagination"><span>内容分段 ${actual} / ${n}</span><nav>${actual>1?`<a class="subtle" href="${e(partLink(actual-1))}">上一段</a>`:''}${actual<n?`<a class="subtle" href="${e(partLink(actual+1))}">下一段</a>`:''}</nav></div>`:''}</div>`
  }else detail='<p class="empty">该记录不存在或不属于当前商品档案。</p>'
 }
 const pager=(p,label)=>`<a class="subtle" href="${e(link({dossier:group,dpage:p}))}">${label}</a>`
 return {card,detail:`<section class="dossier-detail" id="dossier"><div class="section-head"><div><h2>${label}</h2><p>${e(selected.asin)} · 已保存 ${total} 条</p></div><a class="subtle" href="${e(href())}">收起档案</a></div>${group==='actions'?'<p class="archive-note">包含有据可查的既有记录及启用日志后的变更；系统外操作或此前未保存的动作不补造。</p>':''}${detail}${rows.length?rows.map(r=>`<div class="dossier-row"><div><div class="record-title">${e(r.title)}</div><small>${e(timestamp(r.at))} · ${e(r.meta)}</small></div><a class="subtle" href="${e(link({dossier:group,dpage:current,record:r.record_id,part:1}))}">查看详情</a></div>`).join(''):'<p class="empty">暂无已保存记录。</p>'}${pages>1?`<div class="pagination"><span>第 ${current} / ${pages} 页</span><nav>${current>1?pager(current-1,'上一页'):''}${current<pages?pager(current+1,'下一页'):''}</nav></div>`:''}</section>`}
}
