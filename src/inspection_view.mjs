import {inspectionCatalog,inspectionNav,catalogStyle} from './inspection_catalog.mjs'
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=t=>t==null?'—':new Date((t+28800)*1000).toISOString().slice(0,19).replace('T',' ')
const pad=n=>String(n).padStart(2,'0')+':00'
const statuses={running:'执行中',success:'执行成功',warning:'发现异常',failed:'执行失败'}
const triggers={scheduled:'定时',manual:'手动'}
const base='/workspace?tab=20'
const options=(list,value)=>Object.entries(list).map(([k,name])=>`<option value="${k}"${k===String(value)?' selected':''}>${name}</option>`).join('')
const badge=r=>r?`<span class="badge ${r.state}">${statuses[r.state]}</span>`:'<span class="badge">尚未执行</span>'
const hours=Object.fromEntries(Array.from({length:24},(_,i)=>[i,pad(i)]))

function card(p,at){
 const r=p.latest,busy=r?.state==='running'&&r.started>at-600
 const hidden=`<input type="hidden" name="job" value="${p.job}"><input type="hidden" name="revision" value="${p.revision}">`
 const cadence={off:'已暂停',daily:'每天 '+pad(p.hour),hourly:'每小时整点'}[p.cadence]
 const delayed=p.next!=null&&p.next<at-600
 return `<section class="job">
  <div class="row"><h2>${p.name}</h2>${badge(r)}</div>
  <p class="desc">${p.description}</p>
  <div class="outcome"><small>${r?fmt(r.started)+' · '+triggers[r.trigger_type]+'执行':'最近结果'}</small>
  <div>${r?esc(r.summary)||(busy?'正在检查，请稍后刷新。':'执行长时间未返回，可重新执行。'):'暂无记录，可立即执行一次。'}</div></div>
  <div class="timing"><div><small>执行频率</small>${cadence}</div><div><small>${delayed?'已过计划时间，请核对调度':'下次计划'}</small><span class="${delayed?'late':''}">${p.next==null?'—':fmt(p.next).slice(0,16)}</span></div></div>
  <div class="controls">
   <form method="post" action="${base}">${hidden}<input type="hidden" name="token" value="${crypto.randomUUID()}">
    <button name="action" value="run" ${busy?'disabled':''}>${busy?'执行中':r?.state==='failed'?'重新执行':'立即执行'}</button></form>
   <details><summary>设置计划</summary><form method="post" action="${base}">${hidden}
    <label>频率<select name="cadence">${options({daily:'每天',hourly:'每小时整点',off:'暂停定时执行'},p.cadence)}</select></label>
    <label>每日执行时间<select name="hour">${options(hours,p.hour)}</select></label>
    <small>仅「每天」使用所选时间，手动执行不影响计划。</small>
    <button name="action" value="plan">保存计划</button></form></details>
  </div></section>`
}

function row(r,job,open){
 const details=JSON.parse(r.details),duration=r.finished==null?'—':r.finished===r.started?'不足 1 秒':(r.finished-r.started)+' 秒'
 return `<details class="record" ${open?'open':''}>
 <summary><span>${fmt(r.started)}</span><span>${job.name}<small> · ${triggers[r.trigger_type]}</small></span>
 ${badge(r)}<span>${esc(r.summary)||'正在检查，请稍后刷新。'}</span></summary>
 <div class="detail">
 <div class="facts"><span>执行编号 #${r.job.startsWith('X')?r.job+'-':''}${r.id}</span><span>计划时间 ${fmt(r.due)}</span><span>结束时间 ${fmt(r.finished)}</span><span>耗时 ${duration}</span></div>
 ${details.length?'<ul>'+details.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':''}
 <a href="${esc(job.href)}">${job.link} →</a></div></details>`
}

export function inspectionTaskView(q,plans){
 return `<div class="patrol" data-page="P15">${styles}${catalogStyle}
 <header><div><h1>巡检</h1><small>展开分类，选择执行频率后点击开关。仅保存频率不会开启任务。时间按北京时间显示。</small></div></header>
 ${inspectionNav(false)}${inspectionCatalog(q,plans)}</div>`
}

export function inspectionView({cards,history,filters,page,jobs,q,at}){
 const saved=cards.find(p=>q.get('saved')===p.job)
 const link=n=>esc('/workspace?'+new URLSearchParams({tab:20,view:"runs",...filters,page:n})+'#history')
 const jobNames=Object.fromEntries(Object.entries(jobs).map(([id,p])=>[id,p.name]))
 const refresh=esc('/workspace?'+new URLSearchParams({tab:20,view:"runs",...filters,page}))
 return `<div class="patrol" data-page="P15">${styles}${catalogStyle}
 <header><div><h1>巡检</h1><small>北京时间 · ${fmt(at)} 更新</small></div><a class="refresh" href="${refresh}">刷新结果</a></header>
 ${inspectionNav(true)}
 ${saved?'<p class="notice" role="status">'+saved.name+'的执行计划已保存。</p>':''}
 <h2>专项检查</h2><p class="muted">以下两项与 X44、X54 共用开关。其他任务的数据更新检查可在下方执行记录中查看。</p>
 <div class="grid">${cards.map(p=>card(p,at)).join('')}</div>
 <section id="history"><div class="row"><h2>执行记录</h2><small>展开记录查看明细和耗时</small></div>
 <form class="filter" action="/workspace" method="get"><input type="hidden" name="tab" value="20"><input type="hidden" name="view" value="runs">
 <select name="job" aria-label="巡检任务">${options({'':'全部任务',...jobNames},filters.job)}</select>
 <select name="trigger_type" aria-label="执行方式">${options({'':'全部方式',...triggers},filters.trigger_type)}</select>
 <select name="state" aria-label="执行结果">${options({'':'全部结果',...statuses},filters.state)}</select>
 <button>筛选</button><a href="${base}&amp;view=runs#history">重置</a></form>
 ${history.length?`<div class="columns"><span>开始时间</span><span>任务与方式</span><span>执行结果</span><span>结果摘要</span></div>
 ${history.slice(0,20).map((r,i)=>row(r,jobs[r.job],!i&&q.get('latest')==='1')).join('')}`:
 '<p class="empty">'+(page>1||Object.values(filters).some(Boolean)?'没有符合条件的记录，请调整筛选条件。':'暂无执行记录。首次巡检结束后，结果将保存在这里。')+'</p>'}
 ${page>1||history.length>20?`<div class="row">${page>1?'<a href="'+link(page-1)+'">上一页</a>':''}第 ${page} 页${history.length>20?'<a href="'+link(page+1)+'">下一页</a>':''}</div>`:''}
 </section>
 <small>仅检查 AI-2 内已有记录，不调用外部接口，不改变店铺数据。「发现异常」表示巡检已完成，有事项需要核对。</small>
 </div>`
}

const styles=`<style>
.patrol{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.patrol :is(h1,h2,form){margin:0}
.patrol .grid{align-items:start}
.patrol :is(button,select,summary,a){min-height:44px;display:inline-flex;align-items:center;justify-content:center}
.patrol select{font-size:16px;max-width:100%}
.patrol .refresh,.patrol .filter button{background:white;border:1px solid #b6cece;border-radius:8px;color:#08645e;padding:6px 16px}
.patrol .refresh:hover,.patrol .filter button:hover{background:#e4f2f1}
.patrol .badge{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;padding:4px 10px;border-radius:16px;color:#506472;background:#edf1f4;justify-self:start}
.patrol .badge:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.patrol .success,.patrol .notice{color:#06635d;background:#e2f5ef}
.patrol .warning{background:#fff1d7;color:#814805}
.patrol .failed{background:#ffebea;color:#9b2e29}
.patrol .running{background:#e8f2ff;color:#215a96}
.patrol .desc{margin:8px 0 16px;color:var(--muted);min-height:3.3em}
.patrol .outcome,.patrol .detail,.patrol .empty{background:#f4f8fb;border-radius:9px;padding:12px 16px}
.patrol .outcome{font-weight:600}
.patrol .job small{display:block;margin-bottom:3px;font-weight:400}
.patrol .timing,.patrol .facts,.patrol .filter,.patrol .controls{display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px}
.patrol .timing{margin:16px 0;justify-content:space-between}
.patrol .late{color:#a13729}
.patrol .controls{align-items:start;gap:16px}
.patrol .controls details{flex:1;min-width:100px}
.patrol details{padding:0}
.patrol .controls details{border:0}
.patrol .controls details[open]{flex-basis:100%}
.patrol summary:after{content:"";display:inline-block;width:8px;height:8px;border:solid #41707a;border-width:0 2px 2px 0;transform:rotate(45deg);margin:0 4px 5px 10px}
.patrol details[open]>summary:after{transform:rotate(225deg);margin-bottom:-3px}
.patrol .controls details form{display:grid;gap:10px}
.patrol label{display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap}
.patrol button:disabled{background:#516e79}
.patrol .filter{gap:10px;margin:16px 0}
.patrol .record summary,.patrol .columns{display:grid;grid-template-columns:170px 180px 100px minmax(0,1fr) 26px;gap:10px;padding:15px 6px;color:var(--ink)}
.patrol .columns,.patrol .facts{background:#f4f8fb;color:var(--muted);font-size:13px}
.patrol .columns{padding-block:10px}
.patrol .record summary:hover{background:#f3faf9}
.patrol .detail{margin-bottom:14px}
.patrol .empty{text-align:center;padding:32px 12px;color:var(--muted)}
.patrol .notice{padding:10px 14px;border-radius:8px}
@media(max-width:1150px){
.patrol .columns{display:none}
.patrol .record summary{grid-template-columns:1fr auto 26px;gap:6px}
.patrol .record summary span:first-child{grid-area:2/1/3/4;font-size:13px;color:var(--muted)}
.patrol .record summary span:last-child{grid-area:3/1/4/4}
}
@media(min-width:721px) and (max-width:960px){.patrol .grid{display:grid}}
@media(max-width:720px){
.patrol .desc{min-height:0}
.patrol .filter select:first-of-type{width:100%}
.patrol .timing{gap:8px}
.patrol .controls details{min-width:90px}
}
</style>`
