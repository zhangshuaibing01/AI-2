import {keywordObservations,refreshKeywordRanks} from './p02_keyword_ranks.mjs'

function observation(row,key,attempt){
 const rank=row?.[key], observed=row?.[key+'Observed']===true
 const old=observed&&(row.at!==attempt||row[key+'Old']===true)
 return {rank,old,valid:observed&&!old,has:observed&&!old&&rank!=null,date:row?.[key+'Date']}
}
export function summarize(words,attempt){
 const rows=words.map(w=>{
  const natural=observation(w.row,'natural',attempt),sp=observation(w.row,'sp',attempt)
  const status=!natural.valid||!sp.valid?'待核实':natural.has?sp.has?'双渠道':'仅自然':sp.has?'仅 SP':'均未观测到排名'
  return {...w,natural,sp,status}
 })
 const coverage=k=>{
  const total=rows.filter(r=>r[k].valid).length,n=rows.filter(r=>r[k].has).length
  return {rate:total?(100*n/total).toFixed(1)+'%':'—',detail:n+' / '+total+' 个有效观测词'}
 }
 return {rows,natural:coverage('natural'),sp:coverage('sp')}
}

export async function keywordPerformance({db,owner,a,master,refresh,e,stamp,nonce,urlFor}){
 const scope={connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:a.asin,sku:a.sku}
 const args={db,owner,member:a,scope,product:{parentAsin:a.parent_asin}}
 let notice=''
 if(refresh){
  try{notice=await refreshKeywordRanks({...args,master,force:true})}
  catch{notice='更新失败，请检查 SIF 连接后重试。'}
 }
 const {latest,words}=await keywordObservations(args)
 const {rows,natural,sp}=summarize(words,latest?.attempted_at)
 const cell=x=>'<td>'+(x.old?'<small>历史记录</small>':'')+
  (x.valid||x.old?x.rank==null?'未观测到排名':typeof x.rank==='number'?'第 '+x.rank+' 名':e(x.rank):'待核实')+
  (x.valid||x.old?'<small>'+e(x.date||'观察日期未知')+'</small>':'')+'</td>'
 const card=(label,value,detail)=>'<div><span>'+label+'</span><strong>'+value+'</strong><small>'+detail+'</small></div>'
 const count=s=>rows.filter(r=>r.status===s).length
 const state={pending:'更新尚未完成',success:'已更新',partial:'部分返回',error:'查询失败'}[latest?.status]||'尚未更新'
 return `<style>
 .kwp{min-width:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
 .kwp small{display:block;color:#50667a;font-size:13px}
 .kwp .metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:12px;margin:18px 0}
 .kwp .metrics div{background:#f1f7f8;padding:16px;border-radius:12px}
 .kwp .metrics strong{display:block;font-size:26px;color:#066960;margin:6px 0}
 .kwp :is(select,input,button){min-height:44px;max-width:100%;min-width:0;font-size:16px}
 .kwp table{width:100%;border-collapse:collapse;text-align:left;font-size:15px}
 .kwp :is(th,td){padding:14px 10px;border-bottom:1px solid #dae6ec;text-align:left}
 .kwp thead{background:#edf4f7}
 @media(max-width:680px){.kwp thead{display:none}.kwp table,.kwp tbody{display:block}.kwp tr{display:grid;grid-template-columns:1fr 1fr;border-top:2px solid #c7dbe1}.kwp td:nth-child(2):before,.kwp td:nth-child(3):before{display:block;font-size:13px;color:#50667a}.kwp td:nth-child(2):before{content:"自然排名"}.kwp td:nth-child(3):before{content:"SP 广告排名"}.kwp tr th{grid-column:1/-1}.kwp td:last-child{grid-column:1/-1}}
 </style><section class="kwp">
 <div class="row"><h2>关键词覆盖</h2><a class="ba-link" href="/workspace?tab=17&amp;item=${encodeURIComponent(a.id)}#keywords">维护关键词库 →</a>
 <a class="ba-link" href="${urlFor(14)}">查看关键词分析 →</a></div>
 ${notice?'<p role="status">'+e(notice)+'</p>':''}
 ${!words.length?'<p>当前 ASIN 暂无适用词。请在关键词库添加关键词或检查子体分组及排除设置。</p></section>':`
 <div class="row"><div>SIF · 近 7 天 · ${state}<small>最近请求（北京时间）　${stamp(latest?.attempted_at)}</small></div>
 <form id="kw-update" method="post" action="${urlFor(34)}"><input type="hidden" name="op" value="refreshRanks"><button>更新排名</button><small>每次最多查询 3 页，预计最多消耗 9 点</small></form></div>
 <div class="metrics">${card('适用关键词',rows.length,'其中核心词 '+rows.filter(r=>r.value==='core').length+' 个')}${card('自然排名覆盖率',natural.rate,natural.detail)}${card('SP 广告覆盖率',sp.rate,sp.detail)}${card('仅 SP 有排名',count('仅 SP'),'另有 '+count('待核实')+' 个词待核实')}</div>
 <p>覆盖率按各渠道本次有排名词数除以有效观测词数计算。历史记录和待核实项不计入。仅 SP 有排名的词，建议结合搜索词订单与花费复核投放。</p>
 <div class="row"><input type="search" id="kw-search" aria-label="搜索关键词" placeholder="搜索关键词"><select id="kw-state" aria-label="排名筛选"><option value="">全部关键词</option><option>核心词</option>${['双渠道','仅自然','仅 SP','均未观测到排名','待核实'].map(s=>'<option>'+s+'</option>').join('')}</select><span role="status" id="kw-count">共 ${rows.length} 个词</span></div>
 <table aria-label="关键词排名明细"><thead><tr><th>关键词</th><th>自然排名</th><th>SP 广告排名</th><th>本次表现</th></tr></thead><tbody>${rows.map(r=>'<tr data-core="'+(r.value==='core')+'"><th scope="row"><span>'+e(r.keyword)+'</span><small>'+({core:'核心词',key:'重点词',normal:'普通词'}[r.value]||'待分类')+'</small></th>'+cell(r.natural)+cell(r.sp)+'<td>'+r.status+'</td></tr>').join('')}</tbody></table></section>
 <script nonce="${nonce}">(()=>{
 const search=document.getElementById('kw-search'),filter=document.getElementById('kw-state')
 function apply(){
  let n=0
  for(const row of document.querySelectorAll('.kwp tbody tr')){
   const match=row.querySelector('th span').textContent.toLowerCase().includes(search.value.trim().toLowerCase())&&
    (!filter.value||(filter.value==='核心词'?row.dataset.core==='true':row.lastElementChild.textContent===filter.value))
   row.style.display=match?'':'none'
   if(match)n++
  }
  document.getElementById('kw-count').textContent=n?'共 '+n+' 个词':'没有匹配的关键词'
 }
 search.oninput=filter.onchange=apply
 document.getElementById('kw-update').onsubmit=function(){const b=this.querySelector('button');b.disabled=true;b.textContent='更新中…'}
 })()</script>`}`
}
