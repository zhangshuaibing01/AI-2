import {loadKeywordScope,keywordMembers,memberDetails,changeKeywordScope,applicable} from './keyword_scope.mjs'
import {keywordScopeStyle,groupPanel,keywordRow,bulkPanel,keywordScript} from './keyword_scope_view.mjs'
import {monitorView,monitorAction} from './competitor_monitor.mjs'
import {unitProfit,saveUnitProfit} from './unit_profit.mjs'
import {productDossier} from './product_dossier.mjs'
import {latestArchiveSync,syncArchive,safeArchiveFacts} from './archive_sync.mjs'
import {icAll,icOne,icParse} from './integration_core.mjs'
import {normalizeKeyword} from './keywords_core.mjs'
import {catalogFacts,catalogImage} from './catalog_facts.mjs'
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const text=x=>typeof x==='string'?x.trim():''
const stamp=t=>Number(t)>0?new Date(Number(t)*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'暂无'
const validAsin=x=>/^[A-Z0-9]{10}$/.test(x)
const pageNumber=x=>Math.max(1,Math.min(1000000,Math.floor(Number(x))||1))
const layout=`<style>
.archive{max-width:1420px;margin:auto}
.archive h1{font-size:28px;margin:0 0 4px}.archive header{align-items:start;margin-bottom:22px}
.archive p{margin:0;color:var(--muted)}.archive h2{font-size:19px;margin:0}
.archive .archive-grid{display:grid;grid-template-columns:minmax(240px,280px) minmax(0,1fr);gap:20px;align-items:start}
.archive .archive-main{display:grid;gap:18px;min-width:0}
.archive section{margin:0;padding:22px;border-radius:14px;box-shadow:0 3px 16px #20395706;min-width:0}
.archive input:not([type=checkbox]),.archive select,.archive textarea,.archive button{font-size:16px;min-height:44px}
.archive input,.archive textarea{max-width:100%}.archive textarea{min-height:92px;margin:7px 0 11px;resize:vertical}
.archive .quiet-button,.archive .subtle{display:inline-flex;align-items:center;justify-content:center;border:1px solid #ccdce1;background:#fff;color:#255664;border-radius:8px;padding:9px 13px;min-height:44px;font-size:15px}
.archive .quiet-button:hover,.archive .subtle:hover{background:#edf8f7;border-color:#80bdb6;color:var(--hover)}
.archive .sidebar-card{padding:16px;position:sticky;top:22px;max-height:calc(100vh - 44px);overflow:auto}
.archive .library-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}
.archive .library-title strong{font-size:17px}
.archive .search-form{margin:0 0 16px;display:flex;flex-direction:column;gap:7px}
.archive .search-form input{width:100%}.archive .search-actions{display:flex;gap:8px;align-items:center;justify-content:space-between}
.archive .search-actions button{flex:1}
.archive .tree-shop{border:0;border-radius:8px;padding:0;margin:6px 0;background:#f5f8fa}
.archive .tree-shop summary,.archive .tree-family summary{display:flex;align-items:center;gap:8px;list-style:none;min-height:44px;padding:10px 9px;font-weight:650;color:#173c51}
.archive .tree-shop summary::-webkit-details-marker,.archive .tree-family summary::-webkit-details-marker{display:none}
.archive .tree-shop summary::before,.archive .tree-family summary::before{content:"";border-top:5px solid transparent;border-bottom:5px solid transparent;border-left:7px solid #63818b;flex:none}
.archive .tree-shop[open]>summary::before,.archive .tree-family[open]>summary::before{transform:rotate(90deg)}
.archive .tree-shop summary span,.archive .tree-family summary span{min-width:0;overflow-wrap:anywhere}
.archive .tree-shop summary small{display:block;font-weight:400;margin-top:1px}
.archive .tree-family{padding:0;border-top:1px solid #dce7e9;margin:0 5px 0 12px}
.archive .tree-family summary{font-size:14px;padding-left:8px}
.archive .tree-children{border-left:1px solid #bdd6d3;margin:0 4px 6px 13px;padding-left:6px}
.archive .tree-item{display:block;padding:9px 8px;min-height:44px;border-radius:7px;font-size:14px;font-weight:550;color:#254f60;overflow-wrap:anywhere}
.archive .tree-item small{display:block;font-weight:400}
.archive .tree-item:hover,.archive .tree-item[aria-current=true]{background:#dcefeb;color:#075d55}
.archive .section-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px}
.archive .section-head p{font-size:14px;margin-top:3px}
.archive .archive-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:20px;background:#e6f6ee;color:#126747;font-size:13px;font-weight:600;white-space:nowrap}
.archive .archive-badge:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.archive .product-hero{display:grid;grid-template-columns:112px minmax(0,1fr);gap:18px;align-items:start;margin-bottom:16px}
.archive .product-photo{width:112px;height:112px;border:1px solid #e0e8ed;background:#f5f8fa;border-radius:11px;display:grid;place-items:center;overflow:hidden}
.archive .product-photo img{width:100%;height:100%;object-fit:contain;background:#fff}
.archive .photo-placeholder{font-size:13px;color:var(--muted);text-align:center;padding:6px}
.archive .hero-asin{font-size:21px;font-weight:700;color:#183e54;overflow-wrap:anywhere;margin-bottom:4px}
.archive .product-title{font-size:16px;font-weight:600;color:#172f3e;line-height:1.55;overflow-wrap:anywhere}
.archive .facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid #e0e8ed;gap:0;margin:0}
.archive .facts>div{padding:13px 12px 13px 0;border-bottom:1px solid #edf1f4;min-width:0}
.archive dt{font-size:13px;color:var(--muted);margin:0 0 4px}
.archive dd{font-size:15px;font-weight:500;margin:0;overflow-wrap:anywhere}
.archive .sku-panel{margin-top:16px;border:1px solid #dfe8ed;border-radius:9px;padding:0 12px}
.archive .sku-panel summary{padding:10px 0;min-height:44px;font-size:15px;font-weight:600}
.archive .sku-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;padding:10px 0;border-top:1px solid #e3eaef}
.archive .sku-row span{overflow-wrap:anywhere}
.archive .sku-row small{display:block}
.archive .lists{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start;min-width:0}
.archive .sync-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.archive .sync-actions form{margin:0}
.archive .sync-status{padding:10px 12px;border-radius:8px;background:#eef6f5;color:#176b64;font-size:14px;margin:0 0 16px}
.archive .sync-status.failed{background:#fff1eb;color:#8b3021}.archive .sync-status.partial{background:#fff5de;color:#855621}
.archive .list-card{padding:0;overflow:hidden}
.archive .list-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;min-height:66px;color:#173c51}
.archive .list-heading h2{font-size:18px;overflow-wrap:anywhere}
.archive .list-heading small{display:block;font-weight:400;font-size:13px}
.archive .fold-count{color:#08766e;font-size:18px;font-weight:650;white-space:nowrap}
.archive .fold-count small{display:inline;font-size:13px;font-weight:400}
.archive .fold-body{border-top:1px solid #e0e8ed;padding:18px 20px}
.archive .fold-body .page-size{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin:14px 0 0;justify-content:flex-end}
.archive .fold-body .page-size select{min-height:44px}
.archive .archive-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.archive .family-item{margin:2px 6px 6px 12px}
@media(max-width:720px){.archive .list-card{padding:0}.archive .list-heading,.archive .fold-body{padding:14px}}
.archive .list-card label{font-size:14px;font-weight:600}
.archive .list-card .hint{font-size:13px;font-weight:400;margin-top:9px}
.archive .list-card form{margin:0}
.archive .list-items{border-top:1px solid #e0e8ed;margin-top:16px;padding-top:5px}
.archive .list-item{display:grid;grid-template-columns:20px minmax(0,1fr) auto;align-items:center;gap:9px;padding:9px 0;border-bottom:1px solid #e9eef2}
.archive .list-item input{width:18px;height:18px;accent-color:var(--accent);margin:0}
.archive .list-item .item-value{min-width:0;overflow-wrap:anywhere;font-size:15px;font-weight:550}
.archive .list-item .item-value small{display:block;font-weight:400}
.archive .remove{background:#fff;color:#93432f;border:1px solid #ead7cf;padding:7px 11px;min-height:44px;font-size:13px}
.archive .remove:hover{background:#fff1eb;color:#8b3021}
.archive .batch-action{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px}
.archive .pagination{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px;font-size:13px;color:var(--muted)}
.archive .pagination nav{display:flex;gap:8px}.archive .empty{padding:20px 8px;text-align:center;color:var(--muted)}
.archive .notice{padding:12px 16px;border-radius:10px;margin:10px 0 16px;background:#e7f4ee;color:#165940;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px}
.archive .notice.failed{background:#fff1eb;color:#8b3021}
.archive .empty-page{display:grid;place-items:center;min-height:240px;text-align:center;gap:8px}
.archive .archive-note{font-size:13px;margin-top:12px}
@media(max-width:1260px){.archive .lists{grid-template-columns:minmax(0,1fr)}}
@media(max-width:960px){.archive .archive-grid{grid-template-columns:minmax(0,1fr)}.archive .sidebar-card{position:static;max-height:380px}.archive .lists{grid-template-columns:minmax(0,1fr)}}
@media(max-width:720px){.archive section{padding:16px}.archive .lists{grid-template-columns:minmax(0,1fr)}.archive .facts{grid-template-columns:repeat(2,minmax(0,1fr))}.archive .product-hero{grid-template-columns:84px minmax(0,1fr);gap:12px}.archive .product-photo{width:84px;height:84px}.archive h1{font-size:24px}.archive .hero-asin{font-size:18px}.archive .list-item{gap:7px}.archive .list-card .remove{padding:7px 9px}}
</style>`
const parentOf=p=>p.parent_asin||p.asin
const familyKey=p=>JSON.stringify([p.connection_id,p.customer_id,p.store_id,p.marketplace_id,parentOf(p)])
const shopKey=p=>JSON.stringify([p.connection_id,p.customer_id,p.store_id,p.marketplace_id])
const sharedKeys=(owner,p)=>[owner,p.connection_name,p.customer_id,p.store_id,p.marketplace_id,parentOf(p),'']
const scopePrefix='owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND '
const listSpec={
 competitors:{table:'market_competitors',base:scopePrefix+'self_asin=? AND self_sku=?',active:"monitor_status<>'removed'",value:'asin',norm:'asin',title:'竞品库',placeholder:'每行一个竞品 ASIN，也支持逗号分隔'},
 keywords:{table:'kw_keywords',base:scopePrefix+'asin=? AND sku=?',active:'archived=0',value:'keyword',norm:'normalized_key',title:'关键词库',placeholder:'每行一个关键词，例如 portable camping light'}
}
const listCondition=s=>s.base+" AND "+s.active+" AND source='manual'"
// The existing P03 tables and original archive link stay intact; only navigation changes.
export const libraryPages={
 17:{kind:'keywords',title:'关键词库',code:'W04',pageParam:'kpage',page:'P12'},
 18:{kind:'competitors',title:'竞品库',code:'W03',pageParam:'cpage',page:'P13'},
 23:{kind:'monitor',title:'竞品监控',page:'P18'}
}
const libraryTab=kind=>Number(Object.keys(libraryPages).find(t=>libraryPages[t].kind===kind))||8

export async function archivePage({request,url,db,owner,reply,redirect,scopeSql,render,master,service,tab=8,nonce=''}){
 const q=url.searchParams,post=request.method==='POST',query=text(q.get('find')).slice(0,100),library=libraryPages[tab],title=library?.title||'商品档案'
 // Old bookmarked list URLs and pre-deployment pagination/receipt links open the new page.
 if(!post&&tab===8&&!q.has('dossier')){
  const kind=q.get('notice_kind')||q.get('open'),target=libraryTab(kind)
  if(target!==8){const next=new URLSearchParams(q);next.set('tab',String(target));next.delete('open');return redirect('/workspace?'+next+'#'+kind)}
 }
 const limit=[20,50,100].includes(Number(q.get('limit')))?Number(q.get('limit')):20
 const admitted=await icAll(db,`SELECT a.id,a.generation,a.connection_id,a.connection_name,a.customer_id,a.store_id,a.store_name,a.asin,d.id discovery_id,d.product_name,d.parent_asin,d.marketplace_id,d.identity_type,d.last_sync_at,d.site_code,c.source_type${scopeSql} AND a.owner_id=? ORDER BY a.store_name,d.parent_asin,a.asin,a.id`,owner)
 // Search can match a SKU, but retain its complete parent group for navigation.
 let matchedIds=null
 if(query){
  const ids=await icAll(db,"SELECT DISTINCT a.id"+scopeSql+" AND a.owner_id=? AND (instr(lower(a.asin),lower(?))>0 OR instr(lower(d.parent_asin),lower(?))>0 OR instr(lower(d.product_name),lower(?))>0 OR instr(lower(a.store_name),lower(?))>0 OR EXISTS(SELECT 1 FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND instr(lower(k.sku),lower(?))>0))",owner,query,query,query,query,query)
  matchedIds=new Set(ids.map(x=>x.id))
 }
 const selected=q.has('item')?admitted.find(p=>p.id===q.get('item')):admitted.find(p=>matchedIds?.has(p.id))||(library&&query?null:admitted[0])
 if(q.has('item')&&!selected&&post)return reply('商品已取消准入或授权已变化，请重新选择。',403)
 const href=(changes={})=>'/workspace?'+new URLSearchParams({tab:String(tab),...(selected?{item:selected.id}:{}),...(query?{find:query}:{}),limit:String(limit),cpage:String(pageNumber(q.get('cpage'))),kpage:String(pageNumber(q.get('kpage'))),...(tab===17&&q.get('word_find')?{word_find:text(q.get('word_find')).slice(0,100)}:{}),...(tab===17&&q.get('for_child')?{for_child:text(q.get('for_child')).slice(0,10)}:{}),...changes})
 const notice=(message,anchor='',status='')=>redirect(href({tab:libraryTab(anchor.slice(1)),notice:message,notice_kind:anchor.slice(1),...(status?{notice_status:status}:{})})+anchor)
 const monitor=tab===23
 const monitorScope=()=>({db,owner,selected,keys:sharedKeys(owner,selected),condition:listCondition(listSpec.competitors),q,query})
 if(post){
  if(!selected)return reply('请先在商品准入中选择商品。',403)
  const form=new URLSearchParams(await request.text()),kind=form.get('kind'),s=Object.hasOwn(listSpec,kind)?listSpec[kind]:null,op=form.get('op')||(form.has('remove_id')?'remove':'')
  if(library&&kind!==library.kind)return reply('此页面不支持该操作，请在相应页面重试。',409)
  if(form.get('generation')!==String(selected.generation))return reply('商品准入版本已变化或操作无效，请刷新。',409)
  if(monitor)return monitorAction({...monitorScope(),form,master,reply,redirect})
  if(tab===17&&kind==='keywords'&&['group-save','group-archive','scope-save','scope-exclude','scope-unexclude'].includes(op)){
   const result=await changeKeywordScope({db,owner,selected,members:keywordMembers(admitted,selected),scopeSql,form})
   return notice(result.message,'#keywords',result.ok?'success':'failed')
  }

  if(tab===8&&kind==='unit-profit'&&op==='save'&&q.has('item'))
   return saveUnitProfit({db,owner,selected,scopeSql,form,reply,redirect,href})
  if(kind==='basic'&&op==='sync'){
   const result=await syncArchive({db,owner,selected,scopeSql,master,service})
   return notice(result.note,'#basic',result.status)
  }
  if(!s||!['add','remove'].includes(op))return reply('操作无效，请刷新。',409)
  const keys=sharedKeys(owner,selected)
  // Parent key and all authority originate from the current admission, never from form input.
  if(op==='add'){
   const raw=text(form.get('values'))
   if(raw.length>12000)return notice('单次输入过长，请分批添加。','#'+kind)
   if(kind==='competitors'){
    // Pasted plain lists, Excel cells and Markdown tables all work. Never reject unrelated valid ASINs.
    const vals=raw.split(/[\s,，;；|]+/).map(v=>v.trim().toUpperCase()).filter(v=>v&&!/^:?-{3,}:?$/.test(v))
    if(!vals.length||vals.length>50)return notice('每次可录入 1–50 个 ASIN；本次识别 '+vals.length+' 项，未写入，请分批。','#'+kind)
    const invalid=[],duplicates=[],unique=new Set()
    vals.forEach((v,i)=>{
     if(!validAsin(v))invalid.push('第 '+(i+1)+' 项'+(/^[A-Z0-9_-]{1,20}$/.test(v)?'（'+v+'）':''))
     else if(unique.has(v))duplicates.push(v)
     else unique.add(v)
    })
    const candidates=JSON.stringify([...unique])
    const owned=await icAll(db,`SELECT DISTINCT asin,parent_asin FROM ic_discovered_products WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_key=? AND marketplace_id=? AND (asin IN (SELECT value FROM json_each(?)) OR parent_asin IN (SELECT value FROM json_each(?)))`,owner,selected.connection_id,selected.customer_id,selected.store_id,selected.marketplace_id,candidates,candidates)
    const ownSet=new Set([selected.asin,parentOf(selected),...owned.flatMap(r=>[r.asin,r.parent_asin])])
    const own=[...unique].filter(v=>ownSet.has(v))
    const eligible=[...unique].filter(v=>!ownSet.has(v))
    const existingRows=await icAll(db,"SELECT asin FROM market_competitors WHERE "+s.base+" AND "+s.active+" AND asin IN (SELECT value FROM json_each(?))",...keys,JSON.stringify(eligible))
    const existingSet=new Set(existingRows.map(r=>r.asin))
    const existing=eligible.filter(v=>existingSet.has(v))
    const pending=eligible.filter(v=>!existingSet.has(v))
    const sql="INSERT OR IGNORE INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,internal_name,category,watch_level,monitor_status,source) SELECT ?,?,?,?,?,?,?,?,?,?,'direct','normal','active','manual' WHERE NOT EXISTS(SELECT 1 FROM market_competitors WHERE "+s.base+" AND "+s.active+" AND asin=?)"
    const results=pending.length?await db.batch(pending.map(v=>db.prepare(sql).bind(crypto.randomUUID(),...keys,v,v,...keys,v))):[]
    const added=results.filter(r=>Number(r.meta.changes||0)>0).length
    const failed=pending.filter((v,i)=>!Number(results[i]?.meta?.changes||0))
    const detail=(label,values)=>values.length?'\n'+label+'：'+values.join('、'):''
    return notice('录入 '+vals.length+' 项 · 新增 '+added+' 项 · 已存在 '+existing.length+' 项 · 重复 '+duplicates.length+' 项 · 自有商品 '+own.length+' 项 · 格式错误 '+invalid.length+' 项 · 未保存 '+failed.length+' 项'+detail('本店铺自有商品（已跳过）',own)+detail('本次重复',duplicates)+detail('已存在',existing)+detail('格式错误',invalid)+detail('未保存，请核对连接或重试',failed),'#'+kind)
   }
   const vals=raw.split(/[\r\n,，;；]+/).map(v=>v.trim().replace(/\s+/g,' ')).filter(Boolean)
   if(!vals.length||vals.length>50||vals.some(v=>v.length>160||!normalizeKeyword(v)))return notice('请检查格式，每次添加 1–50 项。','#'+kind)
   const unique=new Map(vals.map(v=>[normalizeKeyword(v),v]))
   const results=await db.batch([...unique].map(([norm,v])=>{
    const sql="INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,source) SELECT ?,?,?,?,?,?,?,?,?,?,'manual'"
    return db.prepare(sql+' WHERE NOT EXISTS(SELECT 1 FROM '+s.table+' WHERE '+s.base+' AND '+s.active+' AND '+s.norm+'=?)').bind(crypto.randomUUID(),...keys,v,norm,...keys,norm)
   }))
   const added=results.filter(r=>Number(r.meta.changes||0)>0).length
   return notice('已添加 '+added+' 项'+(unique.size>added?'，'+(unique.size-added)+' 项已存在。':'。'),'#'+kind)
  }
  const ids=[...new Set(form.has('remove_id')?[form.get('remove_id')]:form.getAll('ids'))]
  if(!ids.length||ids.length>100||ids.some(x=>!x||x.length>160))return notice('请先勾选需要移除的项目。','#'+kind)
  const sql=kind==='competitors'?"UPDATE market_competitors SET monitor_status='removed',removed_at=unixepoch(),removed_reason='商品档案人工移除',updated_at=unixepoch()":"UPDATE kw_keywords SET archived=1,removed_at=unixepoch(),removed_reason='商品档案人工移除',updated_at=unixepoch()"
  const result=await db.prepare(sql+' WHERE '+listCondition(s)+' AND id IN (SELECT value FROM json_each(?)) RETURNING id').bind(...keys,JSON.stringify(ids)).all()
  return notice('已移除 '+result.results.length+' 项，历史记录仍保留。','#'+kind)
 }
 const feedback=kind=>q.get('notice')&&q.get('notice_kind')===kind?'<div class="'+(kind==='basic'?'sync-status '+(['success','partial','failed'].includes(q.get('notice_status'))?q.get('notice_status'):''):'notice'+(q.get('notice_status')==='failed'?' failed':''))+'" role="status">'+E(q.get('notice'))+'</div>':''
 const sibling=selected&&(monitor||tab===18)?'<a class="subtle" href="'+E(href({tab:monitor?18:23}))+'">'+(monitor?'管理竞品库':'查看竞品监控')+'</a>':''
 const actions=selected?(library?'<a class="subtle" href="'+E(href({tab:8}))+'">查看商品档案</a>':'<a class="subtle" href="#unit-profit">利润计算</a><a class="subtle" href="'+E(href({tab:17}))+'">关键词库</a><a class="subtle" href="'+E(href({tab:18}))+'">竞品库</a>'):''
 const head=layout+`<div class="archive" data-page="${library?.page||'P03'}"><header><div><h1>${title}</h1><p>${monitor?'对比最近两次有效记录，跟踪价格、排名和口碑变化。':tab===17?'按父体维护关键词，按分组或子体设置适用范围。':library?'按店铺及父 ASIN 维护'+title+'，同一父体的子体共享。':'查看商品资料，按 SKU 试算利润，追溯分析和操作记录。'}</p></div><div class="archive-actions">${sibling}${actions}<a class="subtle" href="/workspace?tab=7">管理商品准入</a></div></header>`+(!monitor&&!q.get('notice_kind')&&q.get('notice')?'<div class="notice" role="status">'+E(q.get('notice'))+'</div>':'')
 if(!selected)return render(head+`<section class="empty-page"><div><h2>${admitted.length?(library&&query&&!q.has('item')?'没有匹配的商品':'商品不可用'):'暂无已准入商品'}</h2><p>${admitted.length?(library&&query&&!q.has('item')?'未找到与搜索条件匹配的父体或独立商品。':'该商品未在当前有效准入范围内，请重新选择。'):'在商品准入中开启商品后，会自动出现在此处。'}</p><a class="btn" style="margin-top:14px" href="/workspace?tab=${admitted.length?tab:7}">${admitted.length?'重新选择商品':'前往商品准入'}</a></div></section></div>`)
 const shopGroups=new Map()
 for(const p of admitted){
  const k=shopKey(p),fk=familyKey(p)
  if(!shopGroups.has(k))shopGroups.set(k,{product:p,families:new Map()})
  const shop=shopGroups.get(k)
  if(!shop.families.has(fk))shop.families.set(fk,[])
  shop.families.get(fk).push(p)
 }
 const itemLink=p=>href({item:p.id,cpage:1,kpage:1,...(tab===17?{for_child:''}:{})})
 const familyCount=[...shopGroups.values()].reduce((n,shop)=>n+shop.families.size,0)
 const sidebar=`<section class="sidebar-card" data-block="W01"><div class="library-title"><strong>${library?'父体 / 独立商品':'已准入商品'}</strong><span class="archive-badge">${library?familyCount:admitted.length}</span></div><form class="search-form" action="/workspace" method="get"><input type="hidden" name="tab" value="${tab}"><input type="hidden" name="limit" value="${limit}"><input type="search" name="find" placeholder="搜索 ASIN / SKU / 标题" aria-label="搜索准入商品" value="${E(query)}" maxlength="100"><div class="search-actions"><button>搜索</button>${query?'<a class="subtle" href="/workspace?tab='+tab+'">清空</a>':''}</div></form>
 ${[...shopGroups.values()].map(shop=>{
  const families=[...shop.families.values()].filter(v=>!matchedIds||v.some(p=>matchedIds.has(p.id)))
  if(!families.length)return ''
  const p=shop.product,active=shopKey(p)===shopKey(selected)
  return `<details class="tree-shop" ${active||query?'open':''}><summary><span>${E(p.store_name||'未命名店铺')}<small>${E(p.connection_name)} · ${families.length} 个档案</small></span></summary>${families.map(v=>{
   const a=v[0],current=v.some(p=>p.id===selected.id)
   if(library){
    const representative=current?selected:v.find(p=>matchedIds?.has(p.id))||a
    return `<a class="tree-item family-item" href="${E(itemLink(representative))}" aria-current="${current}">${E(parentOf(a))}<small>${a.identity_type==='standalone'?'独立商品':'父 ASIN · '+v.length+' 个已准入子体'}</small></a>`
   }
   return a.identity_type==='standalone'?`<a class="tree-item" href="${E(itemLink(a))}" aria-current="${current}">${E(a.asin)}<small>独立商品</small></a>`:`<details class="tree-family" ${current||query?'open':''}><summary><span>${E(parentOf(a))}<small style="display:block">父 ASIN · ${v.length} 个已准入子体</small></span></summary><div class="tree-children">${v.map(p=>`<a class="tree-item" href="${E(itemLink(p))}" aria-current="${p.id===selected.id}">${E(p.asin)}</a>`).join('')}</div></details>`
  }).join('')}</details>`
 }).join('')||'<p class="empty">没有匹配的档案。</p>'}</section>`
 const keys=sharedKeys(owner,selected)
 const scopedKeywordCard=async()=>{
  const state=await loadKeywordScope(db,owner,selected),members=await memberDetails(db,owner,keywordMembers(admitted,selected))
  const term=text(q.get('word_find')).slice(0,100),child=members.find(m=>m.asin===q.get('for_child'))?.asin||''
  const omitted=child?[...state.rules].filter(([id,rule])=>!applicable(rule,state.groups,child)).map(([id])=>id):[]
  const condition=listCondition(listSpec.keywords)+" AND instr(lower(keyword),lower(?))>0 AND id NOT IN (SELECT value FROM json_each(?))"
  const args=[...keys,term,JSON.stringify(omitted)]
  const total=Number((await icOne(db,'SELECT count(*) total FROM kw_keywords WHERE '+condition,...args))?.total)||0
  const pages=Math.max(1,Math.ceil(total/limit)),page=Math.min(pageNumber(q.get('kpage')),pages)
  const entries=await icAll(db,'SELECT id,keyword value FROM kw_keywords WHERE '+condition+' ORDER BY created_at DESC,id LIMIT ? OFFSET ?',...args,limit,(page-1)*limit)
  const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+E(value)+'">'
  const formStart=op=>`<form method="post" action="${E(href())}">${hidden('kind','keywords')}${op?hidden('op',op):''}${hidden('generation',selected.generation)}`
  const pager=(p,label)=>`<a class="subtle" href="${E(href({kpage:p})+'#keywords')}">${label}</a>`
  return keywordScopeStyle()+`<section id="keywords" class="list-card" data-block="W04"><div class="list-heading"><div><h2>${selected.identity_type==='standalone'?'归属商品':'父 ASIN'}：${E(parentOf(selected))}</h2><small>${E(selected.store_name||'—')} · ${E(selected.connection_name)} · ${E(selected.site_code||'—')} · ${members.length} 个已准入商品</small></div><span class="fold-count">${total} <small>项</small></span></div><div class="fold-body">
  ${feedback('keywords')}${formStart('add')}<label>输入关键词<textarea name="values" required maxlength="12000" placeholder="${E(listSpec.keywords.placeholder)}"></textarea></label><button>添加关键词</button><p class="hint">一次最多 50 项，自动去重。新增及原有未设置规则的词默认全部子体适用。</p></form>
  ${groupPanel({state,members,selected,q,href})}
  <form class="kw-filter" action="/workspace" method="get">${hidden('tab',17)}${hidden('item',selected.id)}${hidden('find',query)}<input type="search" name="word_find" value="${E(term)}" placeholder="搜索关键词" aria-label="搜索关键词"><select name="for_child" aria-label="查看指定子体适用关键词"><option value="">全部关键词</option>${members.map(m=>`<option value="${E(m.asin)}"${child===m.asin?' selected':''}>${E(m.asin)} · 适用关键词</option>`).join('')}</select><label for="limit-keywords" class="muted">每页</label><select id="limit-keywords" name="limit">${[20,50,100].map(n=>`<option value="${n}" ${n===limit?'selected':''}>${n} 项</option>`).join('')}</select><button class="quiet-button">应用</button></form>
  <div class="list-items">${entries.length?`${formStart('')}${hidden('scope_version',state.version)}<div class="kw-table"><div class="kw-table-head"><input type="checkbox" id="kw-all-words" data-kw-all-words aria-label="全选本页关键词"><label for="kw-all-words">全选本页</label><span>适用范围</span><span>操作</span></div>${entries.map(w=>keywordRow({w,state,members,href,q})).join('')}</div><div class="batch-action"><button class="quiet-button" name="op" value="remove">移除选中</button><span data-kw-word-count style="font-size:13px;color:var(--muted)">勾选关键词后进行批量操作</span></div>${bulkPanel({state,members,entries,q})}</form>`:'<p class="empty">当前范围暂无关键词。</p>'}
  ${pages>1?`<div class="pagination"><span>第 ${page} / ${pages} 页 · ${total} 项</span><nav aria-label="关键词库分页">${page>1?pager(page-1,'上一页'):''}${page<pages?pager(page+1,'下一页'):''}</nav></div>`:''}</div></div></section>`+keywordScript(nonce)
 }
 const listCard=async(kind,code,pageParam)=>{
  const s=listSpec[kind],condition=listCondition(s)
  const n=await icOne(db,'SELECT count(*) total FROM '+s.table+' WHERE '+condition,...keys)
  const total=Number(n?.total)||0,pages=Math.max(1,Math.ceil(total/limit)),page=Math.min(pageNumber(q.get(pageParam)),pages)
  const entries=await icAll(db,'SELECT id,'+s.value+' value'+(kind==='competitors'?',title':'')+' FROM '+s.table+' WHERE '+condition+' ORDER BY created_at DESC,id LIMIT ? OFFSET ?',...keys,limit,(page-1)*limit)
  const formStart=op=>`<form method="post" action="${E(href())}"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="op" value="${op}"><input type="hidden" name="generation" value="${selected.generation}">`
  const pager=(p,label)=>`<a class="subtle" href="${E(href({[pageParam]:p})+'#'+kind)}">${label}</a>`
  const sizeForm=`<form action="/workspace" method="get" class="page-size"><input type="hidden" name="tab" value="${tab}"><input type="hidden" name="item" value="${E(selected.id)}"><input type="hidden" name="find" value="${E(query)}"><label for="limit-${kind}" class="muted">每页</label><select id="limit-${kind}" name="limit">${[20,50,100].map(n=>`<option value="${n}" ${n===limit?'selected':''}>${n} 项</option>`).join('')}</select><button class="quiet-button">应用</button></form>`
  return `<section id="${kind}" class="list-card" data-block="${code}"><div class="list-heading"><div><h2>${selected.identity_type==='standalone'?'归属商品':'父 ASIN'}：${E(parentOf(selected))}</h2><small>${E(selected.store_name||'—')} · ${E(selected.connection_name)} · ${E(selected.site_code||'—')}</small></div><span class="fold-count">${total} <small>项</small></span></div><div class="fold-body">
  ${feedback(kind)}${formStart('add')}<label>${kind==='competitors'?'输入竞品 ASIN':'输入关键词'}<textarea name="values" required maxlength="12000" placeholder="${E(s.placeholder)}"></textarea></label><button>添加${kind==='competitors'?'竞品':'关键词'}</button><p class="hint">一次最多 50 项，自动去重。${kind==='competitors'?'自有商品及无效格式将跳过，其他有效 ASIN 正常保存。':''}</p></form>
  ${sizeForm}<div class="list-items">${entries.length?`${formStart('remove')}${entries.map(r=>`<div class="list-item"><input name="ids" type="checkbox" value="${E(r.id)}" aria-label="${E('选择 '+r.value)}"><span class="item-value">${E(r.value)}${r.title?'<small>'+E(r.title)+'</small>':''}</span><button name="remove_id" value="${E(r.id)}" class="remove" aria-label="${E('移除 '+r.value)}">移除</button></div>`).join('')}<div class="batch-action"><button class="quiet-button">移除选中</button><span style="font-size:13px;color:var(--muted)">保留历史记录</span></div></form>`:'<p class="empty">尚未添加'+(kind==='competitors'?'竞品':'关键词')+'</p>'}
  ${pages>1?`<div class="pagination"><span>第 ${page} / ${pages} 页 · ${total} 项</span><nav aria-label="${s.title}分页">${page>1?pager(page-1,'上一页'):''}${page<pages?pager(page+1,'下一页'):''}</nav></div>`:''}</div></div></section>`
 }
 if(library){
  const list=monitor?await monitorView(monitorScope()):tab===17?await scopedKeywordCard():await listCard(library.kind,library.code,library.pageParam)
  return render(head+`<div class="archive-grid">${sidebar}<div class="archive-main">${list}</div></div></div>`,selected.id)
 }
 // The legacy archive detail is still reachable from both libraries and report history.
 const synced=await latestArchiveSync(db,owner,selected)
 const syncedFacts=safeArchiveFacts(icParse(synced?.display_json,{}))
 const ownSkus=await icAll(db,`SELECT k.sku,k.fnsku,k.title,k.status_text,k.source_json,k.last_sync_at,w.listing_json,w.listing_at FROM ic_product_skus k LEFT JOIN w05_mcp_snapshots w ON w.owner_id=k.owner_id AND w.connection_id=? AND w.customer_id=? AND w.store_id=? AND w.marketplace_id=? AND w.asin=k.asin AND w.sku=k.sku WHERE k.owner_id=? AND k.discovery_product_id=? AND k.asin=? ORDER BY k.sku`,selected.connection_id,selected.customer_id,selected.store_id,selected.marketplace_id,owner,selected.discovery_id,selected.asin)
 // Do not invent images, attributes, brands or parent titles if discovery did not provide them.
 const savedFacts=ownSkus.map(k=>({...catalogFacts(icParse(k.source_json,{})),...catalogFacts(icParse(k.listing_json,{}))}))
 const values=field=>syncedFacts[field]?[syncedFacts[field]]:[...new Set(savedFacts.map(f=>f[field]).filter(Boolean))]
 const field=key=>values(key).join(' / ')||(synced?.last_success_at?'来源未提供':'待同步')
 const image=values('image_url').map(catalogImage).find(Boolean)
 const skuLabel=!ownSkus.length?'待同步':ownSkus.length===1?ownSkus[0].sku:ownSkus.length+' 个 SKU'
 const photo=image?`<img src="${E(image)}" alt="商品主图" loading="lazy" referrerpolicy="no-referrer">`:'<span class="photo-placeholder">暂无商品图片</span>'
 const facts=[['父 ASIN',selected.identity_type==='standalone'?'独立商品':parentOf(selected)],['SKU',skuLabel],['品牌',field('brand')],['类目 / 商品类型',field('category')],['商品属性 / 变体',field('variation')],['店铺 / 站点',(selected.store_name||'—')+' · '+(selected.site_code||'—')],['数据源',selected.connection_name],['基础信息同步',synced?.last_success_at?stamp(synced.last_success_at)+' 北京时间':'待同步']]
 const basic=`<section data-block="W02" id="basic"><div class="section-head"><div><h2>商品基础信息</h2><p>${selected.identity_type==='standalone'?'独立商品档案':'当前子 ASIN · 父体资料共享'}</p></div><div class="sync-actions"><span class="archive-badge">已准入</span><form method="post" action="${E(href())}"><input type="hidden" name="kind" value="basic"><input type="hidden" name="op" value="sync"><input type="hidden" name="generation" value="${selected.generation}"><button class="sync-button">同步基础信息</button></form></div></div>
 ${feedback('basic')|| (synced?.note?'<div class="sync-status '+E(synced.status)+'" role="status">'+E(synced.note)+'</div>':'')}
 <div class="product-hero"><div class="product-photo">${photo}</div><div><div class="hero-asin">${E(selected.asin)}</div><div class="product-title">${E(syncedFacts.title||selected.product_name||ownSkus.find(s=>s.title)?.title||'商品标题待同步')}</div><p style="margin-top:8px">${E(selected.source_type==='amazon_api'?'亚马逊 API':'领星 MCP')} · ${E(selected.store_name||'—')}</p></div></div>
 <dl class="facts">${facts.map(([label,v])=>`<div><dt>${label}</dt><dd>${E(v)}</dd></div>`).join('')}</dl>
 ${ownSkus.length?`<details class="sku-panel"><summary>查看 SKU 明细（${ownSkus.length}）</summary>${ownSkus.map(s=>`<div class="sku-row"><span><small>SKU</small>${E(s.sku)}</span><span><small>FNSKU</small>${E(s.fnsku||'待同步')}</span></div>`).join('')}</details>`:'<p class="archive-note">暂无 SKU 明细。</p>'}
 <p class="archive-note">点击同步读取当前商品所属数据源；未返回的字段不会由 AI 填写。</p></section>`
 const profit=await unitProfit({db,owner,selected,ownSkus,href,q,nonce,E,stamp})
 const dossier=await productDossier({db,owner,selected,q,href})
 return render(head+`<div class="archive-grid">${sidebar}<div class="archive-main"><div class="archive-top">${basic}${dossier.card}</div>${profit}${dossier.detail}</div></div></div>`,selected.id)
}
