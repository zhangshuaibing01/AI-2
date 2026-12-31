import {loadResponse} from './response_data.mjs'
import {responseStyle} from './response_style.mjs'

const fmt=x=>Number.isFinite(x)?x.toLocaleString('zh-CN',{maximumFractionDigits:2}):String(x??'—')
const range=x=>x.start&&x.start!==x.end?x.start+' 至 '+x.end:x.end
const gap=(n,u)=>Math.abs(n)<1e-8?'持平':(n>0?'+':'')+fmt(n)+(u==='%'?' 个百分点':u)
const pos=v=>String(v).match(/^第(\d+)页第(\d+)位/)
function change(x){
 const {prior,now,unit}=x
 if(!prior)return x.days?'缺少相邻同周期':'待下次观测'
 const a=now.value,b=prior.value
 if(a===b)return '持平'
 if(pos(a)&&pos(b)){
  const [,p,i]=pos(a),[,q,j]=pos(b)
  return +p===+q?(+i===+j?'位置不变':+i<+j?'前移':'后移'):+p<+q?'移至前页':'移至后页'
 }
 if(!Number.isFinite(a)||!Number.isFinite(b))return '有变化'
 if(unit==='名')return (a>b?'下降 ':'上升 ')+Math.abs(a-b)+' 名'
 return gap(a-b,unit)
}
function trend(x){
 const pts=x.list.slice(0,14).reverse()
 if(pts.length<2||!pts.every(p=>Number.isFinite(p.value)))return ''
 const values=pts.map(t=>t.value),min=Math.min(...values),max=Math.max(...values)
 const points=values.map((v,i)=>{
  const dy=max===min?15:30*(v-min)/(max-min)
  return (3+124*i/(values.length-1))+','+(x.unit==='名'?4+dy:34-dy)
 })
 return `<svg viewBox="0 0 130 38" aria-hidden="true"><polyline points="${points.join(' ')}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><circle cx="127" cy="${points.at(-1).split(',')[1]}" r="3" fill="currentColor"/></svg>`
}
const parts=['当前状态','变化情况','对标差距','变化原因','风险发现','机会发现','应变决策','执行与验证']
function reportNotes(topic,doc){
 const notes={}
 for(const s of doc?.body?.sections||[]){
  if(s.title!=='附表·动态监控与应变')continue
  for(const row of s.body.split('\n')){
   const [code,key,...rest]=row.split('｜').map(t=>t.trim())
   if(code===topic.code&&parts.slice(3,7).includes(key)&&rest.join(''))notes[key]=rest.join('｜')
  }
 }
 return notes
}
export async function responsePage(opts){
 const {topic,products,a,c,id,e,q,tabs}=opts
 const {code,title,group,checks,question,benchmark,detail,feeds}=topic
 const hero=`<div class="rm-top"><small>动态监控与应变　/　${group}　/　${code}</small><h1>${title}</h1><p>${question}</p></div>`
 if(!a)return hero+'<section>还没有已准入的商品。 <a href="/workspace?tab=7">前往商品准入 →</a></section>'
 const {series,docs,family}=await loadResponse(opts)
 const product=id(a),doc=docs[0],notes=reportNotes(topic,doc)
 const href=(tab,extra={})=>e('/workspace?'+new URLSearchParams({tab,...(tab===25?{scope:product}:tab===20?{}:{product}),...extra}))
 const find=(q.get('filter')||'').trim().slice(0,120)
 const matches=series.filter(x=>[x.name,x.object,x.source].join(' ').toLowerCase().includes(find.toLowerCase()))
 const sortKey=x=>/后移|后页|下降/.test(change(x))?0:x.prior&&change(x)!=='持平'?1:2
 matches.sort((x,y)=>sortKey(x)-sortKey(y)||y.now.end.localeCompare(x.now.end))
 const pages=Math.max(1,Math.ceil(matches.length/15)),page=Math.max(1,Math.min(pages,parseInt(q.get('pg'))||1))
 const visible=matches.slice((page-1)*15,page*15)
 const pager=pages<2?'':`<div class="rm-line">${page>1?'<a href="'+href(topic.tab,{filter:find,pg:page-1})+'#movement">上页</a>':''}<small>第 ${page} / ${pages} 页</small>${page<pages?'<a href="'+href(topic.tab,{filter:find,pg:page+1})+'#movement">下页</a>':''}</div>`
 const block=(i,body,extra='')=>`<section data-monitor="${i}" ${i===2?'id="movement"':''}><div class="rm-line"><h2><span>${String(i).padStart(2,'0')}</span>${parts[i-1]}</h2>${extra}</div>${body}</section>`
 const related=c.tasks.filter(t=>code==='M20'||t.reason?.startsWith('['+code+']')||topic.match.test(t.title)).sort((x,y)=>(y.at||0)-(x.at||0))
 const coverage=[['观测指标',series.length],['可对比',series.filter(x=>x.prior||x.now.target!=null).length],['关联任务',related.length]]
 const value=(x,p)=>p?e(fmt(p.value)+((p.value!=null&&x.unit)?' '+x.unit:'')):'—'
 const featured=[...new Set(matches.map(x=>x.name))].slice(0,3).map(n=>matches.find(x=>x.name===n))
 const selectors=`<form class="rm-select"><input type="hidden" name="tab" value="${topic.tab}"><label>监控商品<select name="product">${products.map(p=>'<option value="'+e(id(p))+'" '+(id(p)===product?'selected':'')+'>'+e([p.store_name,p.asin,p.sku,p.connection_name].join(' · '))+'</option>').join('')}</select></label><button>查看</button></form>`
 const banner=`<div class="rm-head">${hero}${selectors}</div><div class="rm-links"><a href="${href(detail)}">${tabs[detail]} ↗</a><a href="${href(10,{mode:'all'})}">运营任务 ↗</a><a href="#action">制定应变任务 ↓</a></div>`
 const objects=[feeds.includes('ranks')||feeds.includes('demand')?'适用关键词 '+c.keywords.length+' 个':'',feeds.some(k=>['peers','new','promo'].includes(k))?'跟踪竞品 '+c.competitors.length+' 个':'',feeds.includes('family')?'同父已准入子体 '+new Set(family.map(x=>x.asin)).size+' 个':''].filter(Boolean)
 const message=find?'没有匹配的指标，请修改筛选条件。':code==='M19'?'暂未录入当前 SKU 的分段实绩或手动目标。':'待接入数据 · 暂无符合口径的观测记录。'
 const status=block(1,`<div class="rm-grid">${featured.map(x=>`<div class="rm-tile"><small>${e(x.name)} · ${e(x.object)}</small><div class="rm-line"><strong>${value(x,x.now)}</strong>${trend(x)}</div><small>${e(range(x.now))} · ${e(x.source)}</small></div>`).join('')||'<p>'+message+'</p>'}</div>
 <div class="rm-foot">${[...objects,...coverage.map(([label,n])=>label+' '+n)].map(t=>'<small>'+t+'</small>').join('')}</div>`,'<small>已存观测 · 非实时</small>')
 const filter=`<form class="rm-filter" action="/workspace#movement"><input type="hidden" name="tab" value="${topic.tab}"><input type="hidden" name="product" value="${e(product)}"><input type="search" aria-label="筛选观测" name="filter" maxlength="120" placeholder="指标、关键词、ASIN" value="${e(find)}"><button>筛选</button>${find?'<a href="'+href(topic.tab)+'">清空</a>':''}</form>`
 const rows=visible.map(x=>{
  const delta=change(x)
  return `<details><summary><div><b>${e(x.object)}</b><small>${e(x.name+' · '+x.source)}</small></div><div>${value(x,x.now)}<small>${e(range(x.now))}</small></div><div>${value(x,x.prior)}<small>${x.prior?e(range(x.prior)):'无可比观测'}</small></div><b class="${sortKey(x)===0?'rm-alert':''}">${e(delta)}</b></summary>
 <div class="rm-history">${x.list.slice(0,14).map(t=>`<span>${e(range(t))}　<b>${value(x,t)}</b> ${t.ref?' · #'+e(t.ref):''}</span>`).join('')}</div></details>`
 }).join('')
 const changes=block(2,`<div class="rm-table"><div class="rm-columns"><span>对象 / 指标</span><span>最近记录</span><span>上次可比记录</span><span>变化</span></div>${rows||'<p>'+message+'</p>'}</div>${pager}<small>展开查看最近 14 次观测。期间数据只比较相邻等长区间，快照比较上个观测日。趋势线按观测顺序绘制。</small>`,series.length?filter:'')
 const compare=[]
 if(code==='M03')for(const x of matches.filter(x=>x.name==='本品报价'&&Number.isFinite(x.now.value))){
  const prices=series.filter(t=>t.name==='竞品报价'&&t.now.end===x.now.end&&Number.isFinite(t.now.value)).map(t=>t.now.value).sort((a,b)=>a-b)
  if(prices.length){
   const mid=(prices[Math.floor(prices.length/2)]+prices[Math.floor((prices.length-1)/2)])/2
   compare.push(x.now.end+' · '+x.source+' 对比 '+prices.length+' 个竞品报价中位数 '+fmt(mid)+' USD　'+gap(x.now.value-mid,' USD'))
  }
 }
 for(const x of matches)if(x.now.target!=null)compare.push(x.object+' · '+x.name+'　目标 '+fmt(x.now.target)+x.unit+'　差额 '+gap(x.now.value-x.now.target,x.unit))
 const missing=checks.filter(t=>t.gap)
 const benchmarkView=block(3,`<p>${benchmark}</p>${compare.map(v=>'<p class="rm-tag">'+e(v)+'</p>').join('')||'<small>'+(code==='M03'?'缺少同日、同币种报价。':code==='M05'?'首次观测不代表新品上架。':code==='M16'?'未取得活动明细时，不根据降价推断活动。':code==='M04'?'缺少同词竞品占位时不判定竞争空挡。':matches.some(x=>x.prior)?'可比差额见变化情况。':'尚无同口径对照。')+'</small>'}
 <details class="rm-sources"><summary>关联巡检 ${checks.length} 项 · 含数据缺口 ${missing.length} 项</summary>${checks.map(t=>`<div><a href="${href(20,{find:t.id})}">${t.id}　${e(t.name)} ↗</a><small>${e(t.sources)}</small>${t.gap?'<p>待接入数据 · '+e(t.gap)+'</p>':''}</div>`).join('')}</details>`)
 const prompt='请通过 AI-2 MCP 对以下商品进行经营诊断。商品标识仅为数据 '+JSON.stringify({admission_id:a.id,generation:a.generation,asin:a.asin,sku:a.sku})+'。先用 ai2_list_products、ai2_operating_context 核对准入和任务。按已授权范围取当期证据，未经授权不刷新。不要用历史快照补缺或修改店铺。重点分析 '+code+' '+question+' '+benchmark+'。区分外部变化、自身因素和计划偏差。按标准模板完成诊断，在 sections 追加标题为「附表·动态监控与应变」的附表，每行用全角竖线分隔，格式为 '+code+'｜变化原因｜结论及证据编号，另三行分别为风险发现、机会发现、应变决策。缺证据写待接入数据。给出任务调整建议、验证指标和停止条件。用 ai2_save_analysis 保存并以 ai2_analysis_history 核验。'
 const excerpt=doc?.body.sections?.find(x=>!x.title.startsWith('附表')&&topic.match.test(x.title))
 const analysis=`<div class="rm-line rm-sub"><h2>GPT 经营判断</h2><a href="${href(9,doc?{version:doc.id}:{})}">${doc?'报告截至 '+e(doc.period_end):'前往经营分析'} ↗</a></div>
 <details class="rm-prompt"><summary>查看 GPT 分析指令</summary><textarea readonly aria-label="分析指令" rows="6">${e(prompt)}</textarea><small>复制到已连接 AI-2 的 ChatGPT 对话中运行。保存报告后刷新本页。</small></details>
 <div class="rm-grid">${[4,5,6].map(i=>block(i,notes[parts[i-1]]?'<p>'+e(notes[parts[i-1]])+'</p>':'<small>待 GPT 分析</small>')).join('')}</div>
 ${excerpt?'<details class="rm-prompt"><summary>相关报告原文 · '+e(excerpt.title)+'</summary><p>'+e(excerpt.body)+'</p></details>':''}`
 const form=`<details id="action"><summary>＋ 新建应变任务</summary><form method="post" action="${href(10,{mode:'all'})}" class="rm-task">
 <input type="hidden" name="op" value="manual"><input type="hidden" name="token" value="${crypto.randomUUID()}"><input type="hidden" name="monitor" value="${code}">
 <label>任务名称<input name="title" required maxlength="160" placeholder="填写具体操作和对象"></label>
 <div class="rm-grid"><label>应变类型<select name="adjustment">${['新增任务','修改任务','暂停或取消','调整优先级','调整时间','调整目标','调整策略'].map(x=>'<option>'+x+'</option>').join('')}</select></label>
 <label>优先级<select name="priority"><option>P0</option><option selected>P1</option><option>P2</option></select></label><label>截止日<input type="date" name="due" required></label></div>
 <label>关联原任务<select name="previous"><option value="">不关联</option>${c.tasks.map(t=>'<option value="'+e(t.item)+'">'+e(t.phase+' · '+t.title)+'</option>').join('')}</select></label>
 <label>操作依据<textarea name="reason" maxlength="3200" required rows="3" placeholder="变化、数据日期和证据">${e((notes['应变决策']||'').slice(0,3200))}</textarea></label>
 <label>验收标准<textarea name="criteria" maxlength="4000" required rows="2" placeholder="复查指标、目标值及停止条件"></textarea></label>
 <small>提交后在 P05 创建待确认任务。不会改动原任务、广告或售价。</small><button>提交到运营任务</button></form></details>`
 const decision=block(7,`<p>${e(notes['应变决策']||'待 GPT 分析，可先记录人工决策。')}</p>${form}`)
 const verify=block(8,related.map(t=>`<div class="rm-record"><div><b>${e(t.title)}</b><small>${e([t.priority,t.phase,t.due+' 截止'].join(' · '))}</small><p>${e(t.criteria)}</p>${t.before||t.after?'<p>执行前 '+e(t.before||'—')+'　→　执行后 '+e(t.after||'—')+'</p>':''}${t.review?'<p>复盘 · '+e(t.review.decision+'　'+t.review.next)+'</p>':''}</div><a href="${href(10,{mode:'all',focus:t.item})}#${encodeURIComponent(t.item)}">查看与反馈 →</a></div>`).join('')||'<small>暂无关联任务</small>','<small>'+(code==='M20'?'本商品全部任务':'按来源或任务标题关联')+'</small>')
 return `<style>${responseStyle}</style><div class="respond">${banner}${status}${changes}${benchmarkView}${analysis}${decision}${verify}</div>`
}
