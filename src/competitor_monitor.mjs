import {icAll,icParse} from './integration_core.mjs'
import {catalogImage} from './catalog_facts.mjs'
import {refreshCompetitors} from './p04_competitors.mjs'
import {monitorStyle} from './monitor_style.mjs'

const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const stamp=t=>t>0?new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'暂无'
const input=(k,v)=>`<input type="hidden" name="${k}" value="${esc(v)}">`
const pageSize=20
const states={
 focus:['watch_level','normal','focus','已设为重点关注'],
 normal:['watch_level','focus','normal','已取消重点关注'],
 pause:['monitor_status','active','paused','已暂停监控，保留历史记录'],
 resume:['monitor_status','paused','active','已恢复监控']
}
function location({selected,q,query},changes={}){
 const params=new URLSearchParams({tab:23,item:selected.id})
 if(query)params.set('find',query)
 for(const key of ['filter','term','page','history']){
  const val=Object.hasOwn(changes,key)?changes[key]:q.get(key)
  if(val)params.set(key,String(val).slice(0,100))
 }
 return '/workspace?'+params
}
export async function monitorAction(ctx){
 const {db,owner,selected,keys,condition,form,master,reply,redirect,q}=ctx
 const op=form.get('op'),ids=form.getAll('id')
 const reject=()=>reply('竞品或监控范围已变化，请刷新页面后重试。',409)
 if(q.get('item')!==selected.id||form.get('parent')!==keys[5]||!ids.length||ids.length>pageSize||new Set(ids).size!==ids.length)return reject()
 const done=msg=>redirect(location(ctx)+'&notice='+encodeURIComponent(msg)+'#monitor-notice')
 if(Object.hasOwn(states,op)&&ids.length===1){
  const [col,from,to,msg]=states[op]
  const result=await db.prepare(`UPDATE market_competitors SET ${col}=?,updated_at=unixepoch() WHERE ${condition} AND id=? AND ${col}=?`).bind(to,...keys,ids[0],from).run()
  return result.meta?.changes?done(msg):reject()
 }
 if(op!=='refresh')return reject()
 const targets=await icAll(db,`SELECT id,asin FROM market_competitors WHERE ${condition} AND monitor_status='active' AND id IN (SELECT value FROM json_each(?))`,...keys,JSON.stringify(ids))
 if(targets.length!==ids.length)return reject()
 const own=await icAll(db,'SELECT asin FROM ic_discovered_products WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_key=? AND (parent_asin=? OR asin=?)',owner,selected.connection_id,selected.customer_id,selected.store_id,keys[5],keys[5])
 const scope={connectionName:selected.connection_name,customerId:selected.customer_id,storeId:selected.store_id,marketplaceId:selected.marketplace_id,asin:keys[5],sku:''}
 const result=await refreshCompetitors({db,owner,scope,master,ids,ownAsins:own.map(r=>r.asin)})
 await db.prepare(`INSERT INTO p03_product_events(owner_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
  VALUES(?,?,?,?,?,?,'parent','competitor_refresh',?,'手动更新竞品监控',?)`).bind(...keys.slice(0,6),crypto.randomUUID(),JSON.stringify({source:'SIF',asins:targets.map(t=>t.asin),result:result.message})).run()
 return done(result.message)
}

const money=v=>Number.isFinite(v)?'$'+v.toFixed(2):'—'
const num=v=>Number.isFinite(v)?v.toLocaleString('en-US'):'—'
const rankOf=p=>Array.isArray(p.rank)?p.rank.find(r=>r?.rank>0):null
const rankText=r=>r?'#'+num(r.rank):'—'
const change=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?Number((a-b).toFixed(2)):null
function sameCategory(a,b){
 if(!a||!b)return false
 if(a.categoryId&&b.categoryId)return a.categoryId===b.categoryId
 return Boolean(a.category&&a.category===b.category)
}
export function compareProfiles(row){
 const current=icParse(row.profile_json)||{},previous=icParse(row.previous_json)||{}
 const rank=rankOf(current),oldRank=Array.isArray(previous.rank)?previous.rank.find(r=>sameCategory(rank,r)):null
 const active=row.monitor_status==='active',focus=row.watch_level==='focus'
 const price=change(current.price,previous.price),bsr=change(oldRank?.rank,rank?.rank)
 const fresh=active&&row.fetched_at>0&&['success','partial'].includes(row.status)
 return {...row,current,previous,rank,oldRank,price,bsr,active,focus,drop:fresh&&price<0,rise:fresh&&bsr>0,gap:active&&row.status!=='success'}
}

export async function readRows({db,condition,keys}){
 // The latest valid snapshot is already appended by the permanent-history triggers.
 // Skip its own entry, including when two different results have the same timestamp.
 const rows=await icAll(db,`SELECT m.id,m.asin,m.title,m.image_url,m.brand,m.parent_asin,m.monitor_status,m.watch_level,
 s.profile_json,s.status,s.error,s.attempted_at,s.fetched_at,h.payload_json previous_json,h.acquired_at previous_at
 FROM (SELECT * FROM market_competitors WHERE ${condition}) m
 LEFT JOIN market_competitor_snapshots s ON s.competitor_id=m.id AND s.owner_id=m.owner_id
 LEFT JOIN mcp_permanent_history h ON h.id=(
  SELECT p.id FROM mcp_permanent_history p WHERE p.owner_id=m.owner_id AND p.source='sif' AND p.dataset='competitor_profile'
  AND p.entity_key=m.id AND p.acquired_at<=s.fetched_at
  AND (p.acquired_at<s.fetched_at OR p.payload_json<>s.profile_json)
  ORDER BY p.acquired_at DESC,p.id DESC LIMIT 1)
 ORDER BY m.watch_level='focus' DESC,m.monitor_status='active' DESC,m.asin`,...keys)
 return rows.map(compareProfiles)
}

const filters={all:'全部',focus:'重点关注',active:'监控中',drop:'降价',rise:'排名上升',gap:'待补数据',paused:'已暂停'}
const matches=(r,k)=>k==='all'||(k==='paused'?!r.active:r[k])
function delta(n,format=num){
 if(n===null)return ''
 return n===0?'持平':(n>0?'+':'−')+format(Math.abs(n))
}
function metrics(r){
 const {current:p,previous:b,rank,bsr,price}=r
 const place=bsr===null?'':bsr===0?'持平':(bsr>0?'上升 ':'下降 ')+num(Math.abs(bsr))+' 名'
 const values=[
  ['售价 · USD',money(p.price),delta(price,money)],
  ['BSR 排名',rankText(rank),place],
  ['近月购买档位',p.salesTier||'—',p.salesTier&&b.salesTier&&p.salesTier!==b.salesTier?'前次 '+b.salesTier:''],
  ['评分 / 5',num(p.rating),delta(change(p.rating,b.rating))],
  ['评论数',num(p.reviews),delta(change(p.reviews,b.reviews))]
 ]
 return '<dl class="mw-values">'+values.map(([name,value,diff])=>`<div><dt>${name}</dt><dd>${esc(value)}<small>${esc(diff)}</small></dd></div>`).join('')+'</dl>'
}
async function timeline({db,owner},r){
 const list=await icAll(db,`SELECT acquired_at,payload_json FROM mcp_permanent_history WHERE owner_id=? AND source='sif' AND dataset='competitor_profile' AND entity_key=? ORDER BY acquired_at DESC,id DESC LIMIT 10`,owner,r.id)
 if(!list.length)return '<p>暂无历史记录。</p>'
 return `<div class="mw-scroll" tabindex="0" role="region" aria-label="竞品历史"><table><caption>最近 10 次有效记录 · 北京时间</caption><thead><tr><th>采集时间</th><th>售价 USD</th><th>BSR / 类目</th><th>近月购买档位</th><th>评分</th><th>评论数</th></tr></thead><tbody>${list.map(x=>{
  const p=icParse(x.payload_json)||{},rank=rankOf(p)
  return '<tr>'+[stamp(x.acquired_at),money(p.price),rankText(rank)+' '+(rank?.category||rank?.categoryId||''),p.salesTier||'—',num(p.rating),num(p.reviews)].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>'
 }).join('')}</tbody></table></div>`
}

export async function monitorView(ctx){
 const {selected,keys,q,query}=ctx
 const rows=await readRows(ctx)
 const filter=Object.hasOwn(filters,q.get('filter'))?q.get('filter'):'all'
 const term=(q.get('term')||'').trim().slice(0,100)
 const found=rows.filter(r=>[r.asin,r.title,r.brand,r.parent_asin].some(v=>String(v||'').toLowerCase().includes(term.toLowerCase())))
 const filtered=found.filter(r=>matches(r,filter))
 const pages=Math.max(1,Math.ceil(filtered.length/pageSize)),page=Math.min(pages,Math.max(1,Math.floor(Number(q.get('page')))||1))
 const visible=filtered.slice((page-1)*pageSize,page*pageSize)
 const targets=visible.filter(r=>r.active)
 const url=(changes={},anchor='watch')=>esc(location(ctx,changes)+'#'+encodeURIComponent(anchor))
 const form=(ids,buttons,anchor='watch')=>`<form method="post" action="${url({},anchor)}">${input('kind','monitor')}${input('parent',keys[5])}${input('generation',selected.generation)}${ids.map(id=>input('id',id)).join('')}${buttons}</form>`
 const chip=k=>`<a href="${url({filter:k,page:null,history:null})}" ${filter===k?'aria-current="true"':''}>${filters[k]} <span>${found.filter(r=>matches(r,k)).length}</span></a>`
 const header=`<div class="row"><div><small>${esc(selected.store_name)} · ${esc(selected.connection_name)}</small><h2>${selected.identity_type==='standalone'?'独立商品':'父 ASIN'} · ${esc(keys[5])}</h2></div>
 ${targets.length?form(targets.map(r=>r.id),`<button name="op" value="refresh">更新本页 · ${targets.length} 个</button>`):''}</div>`
 const feedback=q.get('notice')?'<div id="monitor-notice" class="notice" role="status">'+esc(q.get('notice'))+'</div>':''
 const start=monitorStyle+'<section class="mw" id="watch">'+feedback+header
 if(!rows.length)return start+`<div class="mw-empty"><h2>暂无监控对象</h2><p>在竞品库添加 ASIN 后，即可在这里更新和跟踪。</p><a class="btn" href="/workspace?tab=18&amp;item=${encodeURIComponent(selected.id)}">添加竞品</a></div></section>`
 const tools=`<p class="mw-note">手动更新会消耗 SIF 额度，每页最多 20 个。暂停后不参与更新和诊断取数。</p>
 <div class="mw-stats">${['active','drop','rise','gap'].map(chip).join('')}</div>
 <div class="row"><div class="mw-filters">${['all','focus','paused'].map(chip).join('')}</div>
 <form method="get" action="/workspace#watch">${input('tab',23)}${input('item',selected.id)}${input('filter',filter)}${query?input('find',query):''}
 <input type="search" name="term" value="${esc(term)}" maxlength="100" placeholder="竞品 ASIN / 品牌 / 标题" aria-label="搜索竞品"><button class="quiet-button">筛选</button>${term?`<a href="${url({term:null,page:null,history:null})}">清除</a>`:''}</form></div>
 <p class="mw-note">按各竞品最近两次记录对比，时间为北京时间。BSR 仅比较相同类目。待补数据包括未更新、缺项和失败。</p>`
 const cards=[]
 for(const r of visible){
  const id='watch-'+r.asin,p=r.current,photo=catalogImage(p.image||r.image_url)
  const expanded=q.get('history')===r.id
  const status=!r.active?'已暂停':r.status==='error'?'更新失败':r.status==='partial'?'数据缺项':r.fetched_at?'':'待首次更新'
  const tags=[r.focus?'重点关注':'',status,r.drop?'降价':'',r.rise?'排名上升':''].filter(Boolean)
  const buttons=`${r.active?'<button name="op" value="refresh">更新此项</button>':''}
   <button name="op" value="${r.focus?'normal':'focus'}">${r.focus?'取消重点':'设为重点'}</button>
   <button name="op" value="${r.active?'pause':'resume'}">${r.active?'暂停监控':'恢复监控'}</button>`
  const category=r.rank?.category||r.rank?.categoryId
  cards.push(`<div class="mw-card" id="${esc(id)}">
   <div class="mw-intro">${photo?`<img src="${esc(photo)}" alt="" width="52" height="52" loading="lazy" referrerpolicy="no-referrer">`:''}
   <div><h3>${esc(r.asin)}　${esc(p.brand||r.brand)} ${tags.map(t=>'<span class="tag">'+t+'</span>').join('')}</h3>
   <p>${esc(p.title||r.title||'暂无商品标题')}</p></div></div>
   ${r.status==='error'?`<div class="warn">${stamp(r.attempted_at)} 更新失败 · ${esc(r.error||'请稍后重试')}${r.fetched_at?'。下方为上次有效数据。':''}</div>`:''}
   ${r.fetched_at?metrics(r):''}
   <small>${[r.parent_asin?'竞品父体 '+r.parent_asin:'',category?'BSR 类目 '+category:'',r.fetched_at?'采集 '+stamp(r.fetched_at):'暂无有效记录',r.previous_at?'前次 '+stamp(r.previous_at):r.fetched_at?'首次记录，暂无对比':''].filter(Boolean).map(esc).join(' · ')}</small>
   <div class="row mw-actions">${r.fetched_at?`<a href="${url({history:expanded?null:r.id},id)}" aria-expanded="${expanded}">${expanded?'收起历史':'查看历史'}</a>`:''}${form([r.id],buttons,id)}</div>
   ${expanded?await timeline(ctx,r):''}</div>`)
 }
 return start+tools+(cards.join('')||`<div class="mw-empty"><p>没有符合条件的竞品。</p><a href="${url({page:null,filter:null,term:null,history:null})}">查看全部竞品</a></div>`)+
 (pages>1?`<div class="row"><small>共 ${filtered.length} 个 · 第 ${page} / ${pages} 页</small><div>${page>1?`<a class="subtle" href="${url({page:page-1,history:null})}">上一页</a>`:''} ${page<pages?`<a class="subtle" href="${url({page:page+1,history:null})}">下一页</a>`:''}</div></div>`:'')+'</section>'
}
