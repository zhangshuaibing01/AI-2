import {applicable,getKeywordRule} from './keyword_scope.mjs'
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+e(v)+'">'
const check=(v,yes)=>yes?' checked':''
const css=`<style>
.archive .kw-scope{margin:16px 0 0;border:1px solid #dbe6e9;border-radius:10px;padding:0;overflow:hidden;background:#f8fbfc}
.archive .kw-scope>summary{min-height:44px;padding:11px 13px;font-size:15px;font-weight:650;color:#173e50}
.archive .kw-body{padding:12px 14px;border-top:1px solid #dbe6e9;min-width:0}
.archive .kw-body h3{font-size:16px;margin:0 0 8px}
.archive .kw-help{font-size:13px;color:#536975;margin:6px 0 12px}
.archive .kw-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}
.archive .kw-tools input{flex:1 1 160px;min-width:0}
.archive .kw-tools select{max-width:100%;min-width:0}
.archive .kw-group-list{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 14px}
.archive .kw-group-list a{display:inline-flex;align-items:center;gap:6px;overflow-wrap:anywhere}
.archive .kw-picker{margin:9px 0 14px;min-width:0}
.archive .kw-picker-list{border:1px solid #dbe6e9;border-radius:8px;background:white;max-height:240px;overflow:auto;padding:0 8px}
.archive .kw-picker-list label{display:grid;grid-template-columns:20px minmax(0,1fr);align-items:center;gap:9px;min-height:44px;padding:7px 0;border-bottom:1px solid #edf1f4;font-size:15px;cursor:pointer;overflow-wrap:anywhere}
.archive .kw-picker-list label[hidden]{display:none}.archive .kw-picker-list small{display:block;font-weight:400;line-height:1.4}
.archive .kw-picker-list input,.archive .kw-table input{width:18px;height:18px;accent-color:var(--accent);margin:0}
.archive .kw-table{display:grid;gap:0}
.archive .kw-table-head,.archive .kw-table .list-item{display:grid;grid-template-columns:22px minmax(0,1fr) minmax(96px,.62fr) auto;gap:9px;align-items:center}
.archive .kw-table-head{padding:9px 0;border-bottom:1px solid #dbe6e9;font-size:13px;color:#536975;font-weight:600}
.archive .kw-row-state b{display:inline;font-size:14px;color:#1b5361}.archive .kw-row-state small{display:block;font-weight:400;overflow-wrap:anywhere}
.archive .kw-row-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px}
.archive .kw-row-actions a{font-size:13px;padding:7px 9px}
.archive .kw-filter{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:14px 0}
.archive .kw-filter input,.archive .kw-filter select{flex:1 1 170px;min-width:0;max-width:100%}
.archive .kw-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;min-width:0}
.archive .kw-group-form>label{display:block}.archive .kw-group-form>label input{display:block;width:100%}
.archive .kw-primary{padding:10px 0 0;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
@media(max-width:760px){.archive .kw-cols{grid-template-columns:minmax(0,1fr)}.archive .kw-table-head{grid-template-columns:22px minmax(0,1fr)}.archive .kw-table-head span{display:none}.archive .kw-table .list-item{grid-template-columns:22px minmax(0,1fr) auto;gap:6px}.archive .kw-row-state{grid-column:2}.archive .kw-row-actions{grid-column:3;grid-row:1 / span 2;flex-direction:column}.archive .kw-body{padding:10px}.archive .kw-filter input,.archive .kw-filter select{flex-basis:100%}}
</style>`
export function keywordScopeStyle(){return css}
function picker(title,name,members,selected=[]){
 const set=new Set(selected)
 return `<div class="kw-picker" data-kw-picker><h3>${e(title)}</h3><div class="kw-tools"><input type="search" data-kw-search placeholder="搜索 ASIN / SKU / 标题" aria-label="${e(title)}搜索"><button type="button" class="quiet-button" data-kw-all>勾选匹配项</button><button type="button" class="quiet-button" data-kw-clear>清除勾选</button></div><div class="kw-picker-list">${members.map(m=>`<label><input type="checkbox" name="${name}" value="${e(m.asin)}"${check(m.asin,set.has(m.asin))}><span><strong style="font-size:15px">${e(m.asin)}</strong><small>${e([m.product_name,...(m.skus||[])].filter(Boolean).join(' · '))}</small></span></label>`).join('')||'<p class="empty">暂无可用子体。</p>'}</div><p class="kw-help" data-kw-count aria-live="polite">已选 ${members.filter(m=>set.has(m.asin)).length} / ${members.length} 个</p></div>`
}
export function groupPanel({state,members,selected,q,href}){
 const group=state.groups.get(q.get('group')),open=!!group||q.get('groups')==='open'
 const n=group?group.name:''
 return `<details class="kw-scope" id="kw-groups" ${open?'open':''}><summary>子体分组 · ${state.groups.size} 组 / ${members.length} 个已准入商品</summary><div class="kw-body"><p class="kw-help">同一子体可加入多个分组。按功能、颜色、规格、运营定位或其他实际需要自定义分组；分组成员变更后，关联关键词自动生效。</p><div class="kw-group-list">${[...state.groups.values()].map(g=>`<a class="subtle" href="${e(href({group:g.id})+'#kw-groups')}">${e(g.name)} · ${members.filter(m=>g.members.includes(m.asin)).length}</a>`).join('')}<a class="subtle" href="${e(href({groups:'open'})+'#kw-groups')}">新建分组</a></div>
 <form method="post" action="${e(href())}" class="kw-group-form">${hidden('kind','keywords')}${hidden('generation',selected.generation)}${hidden('scope_version',state.version)}${hidden('group_id',group?.id||'')}<label>${group?'编辑分组':'分组名称'}<input name="group_name" maxlength="60" value="${e(n)}" placeholder="例如 带灯款 / 主推款"></label>
 ${picker('选择分组成员','member',members,group?.members||[])}
 <div class="kw-primary"><button name="op" value="group-save">${group?'保存分组':'创建分组'}</button>${group?'<button class="quiet-button" name="op" value="group-archive">归档此分组</button>':''}</div>${group?'<p class="kw-help">归档分组后，该分组不再参与匹配，既有关键词及历史记录仍保留。</p>':''}</form></div></details>`
}
export function keywordRow({w,state,members,href,q}){
 const rule=getKeywordRule(state,w.id),count=members.filter(m=>applicable(rule,state.groups,m.asin)).length
 const label=rule.mode==='all'?(rule.exclude.length?'通用 · 有排除':'父体通用'):rule.mode==='none'?'待分配':rule.groups.length?(rule.include.length?'分组 + 指定':'分组关联'):'指定子体'
 return `<div class="list-item"><input type="checkbox" name="ids" value="${e(w.id)}" data-kw-word${check(w.id,q.get('word')===w.id)} aria-label="${e('选择 '+w.value)}"><span class="item-value">${e(w.value)}</span><div class="kw-row-state"><b>${e(label)}</b><small>${count} / ${members.length} 个适用${rule.exclude.length?' · 排除 '+members.filter(m=>rule.exclude.includes(m.asin)).length+' 个':''}</small></div><div class="kw-row-actions"><a class="subtle" href="${e(href({word:w.id})+'#kw-batch')}">归属设置</a><button class="remove" name="remove_id" value="${e(w.id)}" aria-label="${e('移除 '+w.value)}">移除</button></div></div>`
}
export function bulkPanel({state,members,entries,q}){
 const word=entries.find(w=>w.id===q.get('word')),rule=word?getKeywordRule(state,word.id):null
 return `<details class="kw-scope" id="kw-batch" ${word?'open':''}><summary>${word?'归属设置 · '+e(word.value):'批量关联 / 排除子体'}</summary><div class="kw-body">
 <p class="kw-help">勾选上方关键词后设置。替换适用范围会覆盖所选词的当前规则；追加或取消排除仅改变排除项，保留原关联。排除优先于通用、分组及指定关联。</p>
 <label>适用类型 <select name="mode"><option value="">请选择</option>${[['all','全部子体（含未来新增）'],['targeted','指定分组 / 子体'],['none','待分配（不适用任何子体）']].map(([v,l])=>`<option value="${v}"${rule?.mode===v?' selected':''}>${l}</option>`).join('')}</select></label>
 <div class="kw-picker"><h3>关联子体分组</h3><div class="kw-picker-list">${[...state.groups.values()].map(g=>`<label><input type="checkbox" name="group" value="${e(g.id)}"${check(g.id,rule?.groups.includes(g.id))}><span>${e(g.name)}<small>${members.filter(m=>g.members.includes(m.asin)).length} 个已准入子体</small></span></label>`).join('')||'<p class="empty">还没有分组，可在上方创建。</p>'}</div></div>
 <div class="kw-cols">${picker('直接关联指定子体','include',members,rule?.include)}${picker('排除指定子体','exclude',members,rule?.exclude)}</div>
 <div class="kw-primary"><button name="op" value="scope-save">保存适用范围</button><button class="quiet-button" name="op" value="scope-exclude">追加排除</button><button class="quiet-button" name="op" value="scope-unexclude">取消所选排除</button></div>
 </div></details>`
}
export function keywordScript(nonce){
 return `<script nonce="${e(nonce)}">(()=>{for(const p of document.querySelectorAll('[data-kw-picker]')){const s=p.querySelector('[data-kw-search]'),labels=[...p.querySelectorAll('.kw-picker-list label')],count=p.querySelector('[data-kw-count]');const update=()=>{count.textContent='已选 '+labels.filter(l=>l.querySelector('input').checked).length+' / '+labels.length+' 个'};s.addEventListener('input',()=>{const q=s.value.trim().toLowerCase();for(const l of labels)l.hidden=!l.textContent.toLowerCase().includes(q)});p.querySelector('[data-kw-all]').addEventListener('click',()=>{for(const l of labels)if(!l.hidden)l.querySelector('input').checked=true;update()});p.querySelector('[data-kw-clear]').addEventListener('click',()=>{for(const l of labels)l.querySelector('input').checked=false;update()});p.addEventListener('change',update)}const all=document.querySelector('[data-kw-all-words]');if(all){const boxes=[...document.querySelectorAll('[data-kw-word]')];const update=()=>{all.checked=boxes.length>0&&boxes.every(b=>b.checked);all.indeterminate=boxes.some(b=>b.checked)&&!all.checked;document.querySelector('[data-kw-word-count]').textContent='已选 '+boxes.filter(b=>b.checked).length+' 个关键词'};all.addEventListener('change',()=>{for(const b of boxes)b.checked=all.checked;update()});boxes.forEach(b=>b.addEventListener('change',update));update()}})();</script>`
}
