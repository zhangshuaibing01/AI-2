import {inspectionTasks as tasks} from './inspection_tasks.mjs'
import {dNames} from './sheet_config.mjs'

const labels={A:'可直接读取',B:'可计算',C:'部分可获取',D:'待接入数据'}
const descriptions={A:'已有核心字段',B:'需按同一口径计算',C:'仍有字段缺失',D:'缺少核心取数路径'}
const groups=[...new Set(tasks.map(t=>t.category))]
const base='/workspace?tab=20'
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const tableName=k=>k==='扩展'?'建议扩展':k+' '+dNames[k]
const index=tasks.map(t=>[...Object.values(t),labels[t.capacity],t.gap?'待接入数据':'',...t.tables.map(tableName)].join(' ').toLowerCase())
const counts=Object.keys(labels).map(k=>[k,tasks.filter(t=>t.capacity===k).length])

export function inspectionNav(runs){
 return `<nav class="ic-tabs" aria-label="巡检视图">
 <a href="${base}" ${runs?'':'aria-current="page"'}>巡检任务 · ${tasks.length}</a>
 <a href="${base}&amp;view=runs" ${runs?'aria-current="page"':''}>执行与记录</a></nav>`
}

function taskRow(t,open){
 const related=t.id==='X44'?['deadlines','运营事项逾期']:t.id==='X54'?['requests','数据请求异常']:null
 return `<details data-task="${t.id}" data-capacity="${t.capacity}" id="${t.id}" ${open?'open':''}>
 <summary>
 <span class="ic-name"><small>${t.id}</small>${esc(t.name)}</span>
 <span><small class="ic-caption">数据需求</small>${esc(t.fields)}</span>
 <span><small class="ic-caption">数据来源</small>${esc(t.sources)}</span>
 <span><span class="ic-chip">${labels[t.capacity]}</span>${t.gap?`<span class="ic-gap">${t.capacity==='C'?'待接入数据 · ':''}${esc(t.gap)}</span>`:''}</span>
 </summary>
 <div class="ic-extra">
 <div><h3>当前可用范围</h3>${esc(t.available)}
 <h3>接口与判断依据</h3>${esc(t.basis)}</div>
 <div><h3>建议关联的固定表</h3>${t.tables.map(k=>esc(tableName(k))).join('、')}
 <h3>执行计划</h3>执行频率 · 待确定　执行时间 · 待确定
 ${related?`<br><a href="${base}&amp;view=runs&amp;job=${related[0]}#history">查看已有「${related[1]}」记录 →</a>`:''}</div>
 </div></details>`
}

export function inspectionCatalog(q){
 const group=groups.includes(q.get('group'))?q.get('group'):''
 const cap=Object.hasOwn(labels,q.get('cap'))?q.get('cap'):''
 const find=(q.get('find')||'').trim().slice(0,100)
 const terms=find.toLowerCase().split(/\s+/)
 const filtered=tasks.filter((t,i)=>(!group||t.category===group)&&(!cap||t.capacity===cap)&&terms.every(s=>index[i].includes(s)))
 const url=k=>esc('/workspace?'+new URLSearchParams({tab:20,...(group?{group}:{}),...(find?{find}:{}),...(k?{cap:k}:{})}))
 const blocks=groups.map(g=>{
  const list=filtered.filter(t=>t.category===g)
  return list.length?`<section class="ic-block"><h2>${g}<small>${list.length} 项</small></h2>
   <div class="ic-head"><span>巡检任务</span><span data-help="数据需求">数据需求</span><span data-help="巡检数据来源">数据来源</span><span data-help="接口获取能力">接口获取能力</span></div>
   ${list.map(t=>taskRow(t,filtered.length===1)).join('')}</section>`:''
 }).join('')
 return `<div class="ic-catalog">
 <div class="ic-intro"><span>共 ${groups.length} 类 · ${tasks.length} 项</span><span>执行频率 · 待确定</span><span>执行时间 · 待确定</span></div>
 <div class="ic-counts" aria-label="按接口获取能力筛选">
 ${counts.map(([k,n])=>`<a data-capacity="${k}" href="${url(cap===k?'':k)}" ${cap===k?'aria-current="true"':''}>
 <span>${labels[k]}</span><b>${n}</b><small>${descriptions[k]}</small></a>`).join('')}</div>
 <section class="ic-filter">
 <form action="/workspace" method="get">
 <input type="hidden" name="tab" value="20">
 <label>搜索任务<input type="search" name="find" maxlength="100" value="${esc(find)}" placeholder="编号、任务、字段或接口"></label>
 <label>巡检分类<select name="group"><option value="">全部分类</option>${groups.map(g=>`<option ${group===g?'selected':''}>${g}</option>`).join('')}</select></label>
 <label>接口获取能力<select name="cap"><option value="">全部能力</option>${counts.map(([k])=>`<option value="${k}" ${cap===k?'selected':''}>${labels[k]}</option>`).join('')}</select></label>
 <button>筛选</button><a href="${base}">重置</a>
 </form>
 <div class="row"><span role="status">显示 ${filtered.length} / ${tasks.length} 项</span><small>点击任务查看可用范围、接口依据和关联表。</small></div></section>
 ${blocks||`<section class="empty">没有符合条件的巡检任务。<a href="${base}">查看全部任务</a></section>`}
 <small>核对日期 2026-12-31 · 美国站。按已验证的取数路径评估，具体商品仍受授权和数据覆盖限制。一次性测试、空列表和手工上传不能证明接口可持续取数。</small>
 </div>`
}

export const catalogStyle=`<style>
.patrol .ic-tabs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid #cfdee6;margin-bottom:18px}
.patrol .ic-tabs a{padding:8px 16px;color:#49616f;border-bottom:3px solid transparent}
.patrol .ic-tabs a[aria-current]{color:#076b62;border-color:#08766e;font-weight:650}
.patrol .ic-tabs a:hover,.patrol .ic-block summary:hover{background:#edf7f6}
.ic-intro{display:flex;flex-wrap:wrap;gap:4px 22px;color:var(--muted);margin-bottom:12px}
.ic-intro span:first-child{color:var(--ink);font-weight:650}
.ic-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:16px}
.ic-catalog [data-capacity=A]{--tone:#07665b;--tint:#e3f6f0}
.ic-catalog [data-capacity=B]{--tone:#235695;--tint:#e9f3ff}
.ic-catalog [data-capacity=C]{--tone:#80520a;--tint:#fff1d9}
.ic-catalog [data-capacity=D]{--tone:#98353a;--tint:#fff0ee}
.patrol .ic-counts a{display:block;padding:14px 18px;border-radius:12px;background:white;border:1px solid #d8e3ea;color:var(--ink);font-weight:600}
.ic-counts b{color:var(--tone);line-height:1.4;margin:3px 0}
.ic-counts small{font-weight:400}
.patrol .ic-counts a:is(:hover,[aria-current]){background:var(--tint);border-color:var(--tone)}
.patrol .ic-filter{padding:16px 20px}
.patrol .ic-filter form{display:flex;align-items:end;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.patrol .ic-filter label{display:grid;flex:1 1 155px;gap:5px;min-width:0;grid-template-columns:minmax(0,1fr);font-size:13px;color:#415965}
.patrol .ic-filter label:first-of-type{flex:2 1 225px}
.patrol .ic-filter :is(select,input){font-size:16px;color:var(--ink);min-width:0;width:100%;min-height:46px}
.patrol .ic-filter :is(a,button){min-height:46px;min-width:44px}
.patrol .ic-block{padding:0}
.patrol .ic-block h2{padding:15px 18px}
.ic-block h2 small{margin-left:12px;font-weight:400}
.patrol .ic-block summary,.patrol .ic-head{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.55fr) minmax(0,1.3fr) minmax(0,1.45fr) 20px;gap:16px;padding:15px 18px;align-items:start;color:var(--ink);list-style:none}
.patrol .ic-block summary::-webkit-details-marker{display:none}
.patrol .ic-block summary:after{margin:7px auto 0}
.patrol .ic-head{background:#f1f6f8;font-size:13px;color:#425c6e;padding-block:9px}
.ic-name{font-weight:650}
.ic-name small,.ic-gap{display:block}
.ic-name small{font-weight:500;letter-spacing:.04em}
.ic-gap{margin-top:5px;color:#495f6e}
.ic-chip{display:inline-block;padding:3px 10px;background:var(--tint);color:var(--tone);font-size:13px;border-radius:6px;font-weight:600}
.ic-extra{margin:0 16px 16px;border-radius:9px;padding:14px 18px;display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px;color:#354e5d;background:#f1f7fa}
.ic-extra h3{margin:12px 0 2px;color:var(--ink)}
.ic-extra h3:first-child{margin-top:0}
.ic-caption{display:none}
@media(max-width:1100px){
.patrol .ic-block summary{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 20px;gap:10px 16px}
.ic-name{grid-column:1/3}
.ic-name small{display:inline;margin-right:10px}
.patrol .ic-block summary:after{grid-area:1/3}
.patrol .ic-head{display:none}
.ic-caption{display:block}
.patrol .ic-block summary>span:last-of-type{grid-column:1/-1}
}
@media(max-width:740px){
.ic-counts{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.patrol .ic-counts a,.patrol .ic-filter{padding:12px}
.patrol .ic-tabs a{padding:7px 10px}
.ic-extra{grid-template-columns:minmax(0,1fr);margin:0 10px 10px;padding:12px}
.patrol .ic-block summary{grid-template-columns:minmax(0,1fr) 20px;padding:14px}
.patrol .ic-block summary>span{grid-column:1/-1}
.patrol .ic-block summary>.ic-name{grid-column:1}
.patrol .ic-block summary:after{grid-area:1/2}
.patrol .ic-filter label,.patrol .ic-filter label:first-of-type{flex-basis:100%}
}
</style>`
