import {installSheetCodec} from './codec.mjs'
import {fields,origins,latestByASIN,validAsin,competitorChoices,loadMaterial} from './listing_inputs.mjs'

const when=t=>new Date(t*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
const url=(path,role,asin='',version='')=>path+'&amp;materials='+role+(asin?'&amp;peer='+encodeURIComponent(asin):'')+(version?'&amp;input_version='+version:'')+'#lm-editor'
const openMaterial=(path,x,view=false)=>url(path,x.role,x.role==='peer'?x.asin:'',view?x.id:'')
function inventory(x,e){
 if(!x)return '<p class="lm-dim">尚未提供，可分次填写</p>'
 const filled=x.filled,count=filled.filter(v=>/^第 \d 点$/.test(v)).length
 const tags=['商品标题','商品亮点','商品详情','五点','长描述','评论']
 return `<p class="lm-dim">${e(x.origin)} · #${x.id} · 保存于 ${when(x.acquired_at)}</p>
 <div class="lm-tags">${tags.map(label=>{
  const ok=label==='五点'?count>0:filled.includes(label)
  return `<span class="${ok?'filled':''}">${label==='五点'?'五点 '+count+'/5':(ok?'✓ ':'待填 ')+label.replace('商品','')}</span>`
 }).join('')}</div>`
}

export function inputPanel({rows,a,q,e,path}){
 const latest=latestByASIN(rows),self=latest.get(a.asin)
 const peers=[...latest.values()].filter(x=>x.role==='peer')
 const saved=rows.find(x=>String(x.id)===q.get('material_saved'))
 return `<section id="lm-inputs">
 <div class="lm-line"><h2>Listing 原始资料</h2><span class="lm-dim">可分次补充 · 保留历史版本</span></div>
 ${saved?`<div class="lm-saved" role="status">${saved.role==='peer'?'竞品':'本品'} ${e(saved.asin)} 资料已保存 · #${saved.id}　<a href="#lm-ask" data-toggle="ask">发起 GPT 分析 ↓</a></div>`:''}
 <div class="lm-two">
 <div class="lm-input-card">
 <div class="lm-line"><h3>本品资料</h3><a class="lm-enter" href="${url(path,'self')}">${self?'查看与补充本品':'填写本品资料'}</a></div>
 ${inventory(self,e)}
 </div>
 <div class="lm-input-card">
 <div class="lm-line"><h3>竞品资料 · ${peers.length} 个</h3><a class="lm-sub" href="${url(path,'peer')}">录入竞品资料</a></div>
 ${peers.length?`<div class="lm-peers">${peers.map(x=>`<a href="${openMaterial(path,x)}"><strong>${e(x.asin)}</strong><span>${x.filled.length} 项 · #${x.id}　查看与补充 →</span></a>`).join('')}</div>`:'<p class="lm-dim">从竞品库选择，或直接输入 ASIN，按相同字段逐个录入。</p>'}
 </div></div>
 ${!self?'<p class="lm-dim lm-intro">可先填标题、亮点、商品详情、五点、长描述和评论。未提供的字段会保留为空。</p>':''}
 </section>`
}

export function materialLinks(rows,ids,e,path){
 if(!rows.length)return ''
 const current=latestByASIN(rows),used=rows.filter(x=>ids?.includes(x.id))
 const old=used.some(x=>current.get(x.asin).id!==x.id)
 const missing=[...current.values()].filter(x=>!used.some(y=>y.asin===x.asin))
 return `<div class="lm-material-links">
 ${used.length?`<div class="lm-dim">本版关联资料　${used.map(x=>`<a href="${openMaterial(path,x,true)}">${x.role==='self'?'本品':'竞品 '+e(x.asin)} #${x.id} ↗</a>`).join('　')}</div>`:''}
 ${old||missing.length?`<p class="lm-alert">${old?'本版引用的资料已有更新。':''}${missing.length?'本版未关联'+(missing.some(x=>x.role==='self')?'本品资料':'')+(missing.some(x=>x.role==='peer')?' '+missing.filter(x=>x.role==='peer').length+' 个竞品的资料':'')+'。':''}请用最新资料复核建议。</p>`:''}
 </div>`
}

function editorControls(createCodec){
 const form=document.getElementById('lm-entry')
 const pick=document.getElementById('lm-peer-picker')
 if(pick)pick.onchange=()=>pick.form.requestSubmit()
 if(!form)return
 const by=id=>document.getElementById(id)
 let changed=false
 const count=()=>{
  const inputs=Array.from(form.querySelectorAll('[data-content]'))
  by('lm-how-many').textContent='已填写 '+inputs.filter(x=>x.value.trim()).length+' 项'
 }
 count()
 form.addEventListener('input',()=>{changed=true;count()})
 form.addEventListener('submit',event=>{
  if(!Array.from(form.querySelectorAll('[data-content]')).some(x=>x.value.trim())){
   event.preventDefault()
   by('lm-problem').textContent='请至少填写一项 Listing 内容。'
   by('lm-problem').focus()
   return
  }
  changed=false
 })
 window.addEventListener('beforeunload',event=>{
  if(changed){event.preventDefault();event.returnValue=true}
 })
 const file=by('lm-review-file'),reviews=form.elements.namedItem('reviews')
 const status=by('lm-review-status'),picker=by('lm-review-sheet'),box=by('lm-sheet-chooser')
 let tabs=[]
 const append=body=>{
  body=body.replace(/\r\n?/g,'\n').trim()
  if(!body||body.includes('\u0000'))throw Error('未读取到有效文本。')
  const value=[reviews.value,body].filter(Boolean).join('\n')
  if(value.length>reviews.maxLength)throw Error('合并后超过评论字数上限，请缩小样本。')
  reviews.value=value
  reviews.dispatchEvent(new Event('input',{bubbles:true}))
  box.hidden=true
  tabs=[]
  status.textContent='已追加到评论框，请核对内容并去除个人信息后保存。'
 }
 const appendSheet=i=>append(tabs[i].rows.map(row=>row.join('\t')).join('\n'))
 by('lm-use-sheet').onclick=()=>{
  try{appendSheet(Number(picker.value))}catch(err){status.textContent=err.message}
 }
 by('lm-cancel-sheet').onclick=()=>{box.hidden=true;tabs=[];status.textContent='已取消本次导入。'}
 file.onchange=async()=>{
  const f=file.files[0]
  if(!f)return
  file.disabled=true
  tabs=[]
  box.hidden=true
  status.textContent='正在读取文件…'
  try{
   if(/\.xlsx$/i.test(f.name)){
    tabs=await createCodec().readFile(f)
    if(tabs.length===1)appendSheet(0)
    else{
     picker.replaceChildren(...tabs.map((x,i)=>new Option(x.name+' · '+x.rows.length+' 行',String(i))))
     box.hidden=false
     status.textContent='请选择要追加的评论工作表。'
    }
   }else{
    if(f.size>600000||!/(\.txt|\.csv|\.tsv)$/i.test(f.name))throw Error('请使用 XLSX 或 600 KB 以内的 UTF-8 TXT、CSV、TSV。')
    append(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()))
   }
  }catch(err){status.textContent=err instanceof TypeError?'请将文件另存为 UTF-8 文本。':err.message}
  finally{file.value='';file.disabled=false}
 }
 form.addEventListener('submit',ev=>{
  if(file.disabled||!box.hidden){
   ev.preventDefault()
   changed=true
   status.textContent=file.disabled?'请等文件读取结束后保存。':'请先追加评论工作表或取消导入。'
   status.scrollIntoView({block:'center'})
  }
 })
 const paste=by('lm-paste')
 by('lm-split').onclick=()=>{
  const lines=paste.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
  const inputs=Array.from(form.querySelectorAll('[name^="bullet"]'))
  const status=by('lm-split-status')
  if(!lines.length||lines.length>5||lines.some(x=>x.length>3000)){status.textContent='请粘贴 1 至 5 行，每行不超过 3000 字。';return}
  if(inputs.some(x=>x.value.trim())){status.textContent='已有卖点，请直接编辑，或清空五点后再拆分。';return}
  lines.forEach((x,i)=>{inputs[i].value=x})
  paste.value=''
  status.textContent='已填入 '+lines.length+' 条卖点。'
  inputs[0].dispatchEvent(new Event('input',{bubbles:true}))
 }
 form.addEventListener('submit',ev=>{
  if(paste.value.trim()){ev.preventDefault();changed=true;by('lm-split-status').textContent='还有未拆分的文字，请先拆分或清空粘贴框。';paste.focus()}
 })
}

export async function editor({db,owner,a,q,e,id,path,nonce,rows}){
 const role=q.get('materials'),peer=role==='peer',subject=peer?(q.get('peer')||''):a.asin
 const label=peer?'竞品':'本品'
 const back=`<a href="${path}#lm-inputs">← 返回 Listing 维护</a>`
 if(!['peer','self'].includes(role)||(!peer&&q.has('peer'))||(peer&&subject&&(!validAsin(subject)||[a.asin,a.parent_asin].includes(subject))))return null
 const versions=rows.filter(x=>x.role===role&&x.asin===subject)
 const historical=q.has('input_version')
 const chosen=historical?versions.find(x=>String(x.id)===q.get('input_version')):versions[0]
 if(historical&&!chosen)return null
 const data=chosen?await loadMaterial(db,owner,a,chosen.id):null
 if(chosen&&!data)return null
 const values=data?.fields||{}
 const saved=latestByASIN(rows.filter(r=>r.role==='peer'))
 const peers=peer?[...new Set([...saved.keys(),...await competitorChoices(db,owner,a)])]:[]
 const select=peer&&!historical?`<div class="lm-peer-select">
 <form method="get" action="/workspace#lm-editor"><input type="hidden" name="tab" value="43"><input type="hidden" name="product" value="${e(id(a))}"><input type="hidden" name="materials" value="peer">
 <label>从竞品库或已录入的竞品中选择<select id="lm-peer-picker" name="peer"><option value="">手动输入新 ASIN</option>${peers.map(asin=>`<option value="${e(asin)}"${asin===subject?' selected':''}>${e(asin)} · ${saved.has(asin)?'已录入':'竞品库'}</option>`).join('')}</select></label><noscript><button>打开</button></noscript></form>
 <a href="/workspace?tab=18&amp;item=${encodeURIComponent(a.id)}">查看竞品库 ↗</a>${subject?`<a href="${url(path,'peer')}">＋ 录入另一竞品</a>`:''}
 </div><p class="lm-dim">竞品资料仅用于当前 SKU 的对照。手动输入 ASIN 不会更改父体竞品库。</p>`:''
 const history=versions.length?`<details class="lm-versions"><summary>资料历史 · ${versions.length} 版</summary>
 ${versions.map((r,i)=>`<a href="${openMaterial(path,r,true)}">${i?'':'最新 · '}#${r.id}　${when(r.acquired_at)}　${e(r.origin)}　${r.filled.length} 项</a>`).join('')}</details>`:''
 const top=`<section id="lm-editor"><div class="lm-line"><h2>${label}资料${historical?' · 历史原文':'录入'}${subject?' · '+e(subject):''}</h2>${back}</div>
 <p class="lm-dim">对应本品　${e(a.asin)} · ${e(a.sku)}　${e(a.store_name)}</p>${select}${history}`
 if(historical)return top+`<p class="lm-alert">只读资料 #${chosen.id} · ${e(data.origin)} · 采集日期 ${e(data.observed||'未填')} · 保存于 ${when(chosen.acquired_at)}</p>
 <p>${e(data.reference)}</p>${fields.filter(([k])=>values[k]).map(([k,name])=>`<div class="lm-read"><h3>${e(name)}</h3><div>${e(values[k])}</div></div>`).join('')}
 <a class="lm-enter" href="${openMaterial(path,chosen)}">打开最新版</a></section>`
 const control=(name)=>{
  const [,caption,max,placeholder]=fields.find(([k])=>k===name)
  return `<label class="lm-field">${e(caption)}<textarea data-content name="${name}" maxlength="${max}" rows="${name==='reviews'?7:['description','details'].includes(name)?5:2}" placeholder="${e(placeholder)}">${e(values[name]||'')}</textarea></label>`
 }
 const save=chosen?'另存为新版本':'保存'+label+'资料'
 return top+`<form id="lm-entry" method="post" action="${url(path,role,peer?subject:'')}">
 <input type="hidden" name="op" value="material"><input type="hidden" name="scope" value="${e(id(a))}">
 <input type="hidden" name="role" value="${role}"><input type="hidden" name="base" value="${chosen?.id||0}">
 ${peer&&!subject?'<label class="lm-field">竞品 ASIN（必填）<input name="subject" required minlength="10" maxlength="10" pattern="[A-Za-z0-9]{10}" placeholder="输入 10 位竞品 ASIN" autocomplete="off"></label>':'<input type="hidden" name="subject" value="'+e(subject)+'">'}
 <div class="lm-meta-fields"><label class="lm-field">资料来源<select name="origin">${origins.map(v=>`<option${v===data?.origin?' selected':''}>${e(v)}</option>`).join('')}</select></label>
 <label class="lm-field">采集日期<input type="date" name="observed" value="${e(data?.observed||'')}"></label>
 <label class="lm-field">来源链接或备注<input name="reference" maxlength="1000" value="${e(data?.reference||'')}" placeholder="可选，粘贴商品链接或填写来源"></label></div>
 <div class="lm-part"><h3>标题与亮点</h3>${control('title')}${control('highlights')}${control('details')}</div>
 <div class="lm-part"><h3>五点描述</h3>
 <details><summary>整段粘贴五点，每行一条</summary><textarea id="lm-paste" aria-label="按行粘贴五点" maxlength="15010"></textarea><button class="lm-sub" type="button" id="lm-split">拆分到五点</button><p class="lm-dim" role="status" id="lm-split-status"></p></details>
 ${[1,2,3,4,5].map(i=>control('bullet'+i)).join('')}</div>
 <div class="lm-part"><h3>描述与评价</h3>${control('description')}${control('reviews')}
 <label class="lm-file">从 XLSX / TXT / CSV / TSV 追加评论<input id="lm-review-file" type="file" accept=".xlsx,.csv,.txt,.tsv"></label>
 <div class="lm-flex" id="lm-sheet-chooser" hidden><select aria-label="评论工作表" id="lm-review-sheet"></select><button type="button" id="lm-use-sheet">追加所选工作表</button><button type="button" class="lm-sub" id="lm-cancel-sheet">取消导入</button></div>
 <p class="lm-dim" id="lm-review-status" role="status">Excel 可选择工作表，文本文件请使用 UTF-8。最多 12 万字，保存前请去除买家个人信息。</p></div>
 <details class="lm-part"><summary>补充资料 · 品牌、价格、实物、图片说明、A+、问答与关键词</summary>
 ${fields.slice(10).map(([k])=>control(k)).join('')}</details>
 <p class="lm-dim">${chosen?'已带入上一版，请核对采集日期及保留内容。清空字段后仅新版留空。':'至少填写一项原文即可保存，后续可继续补充。'}仅保存至 AI-2，未提交的内容不会用于分析。</p>
 <p id="lm-problem" role="alert" tabindex="-1"></p>
 <div class="lm-save"><span class="lm-dim" id="lm-how-many"></span><button>${save}</button>${back}</div>
 </form></section><script nonce="${nonce}">(${editorControls.toString()})(${installSheetCodec.toString()})</script>`
}
