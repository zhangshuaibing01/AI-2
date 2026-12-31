import {visualFrame} from './visual_ui.mjs'
import {installSheetCodec} from './codec.mjs'
const js=v=>JSON.stringify(v).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
export const depthTabs={39:'数据覆盖与缺口',40:'运营时光机',41:'父子体与关联竞争',42:'关键词与推荐专栏'}
const styles='<style>'+ `
.dx{--dark:#102e40;--soft:#eff7f6;--gray:#596d7b;color:var(--dark);font-size:15px;overflow-wrap:anywhere}
.dx h1{font-size:26px;letter-spacing:.02em;margin:0}.dx h2{font-size:18px;margin:0}.dx h3{font-size:15px;margin:0}
.dx .dxbar,.dx .line{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.dx .dxbar{justify-content:space-between}
.dx p{margin:5px 0 10px;color:var(--gray);line-height:1.7}.dx .line{border:0;padding:0;max-width:100%;min-width:0}
.dx :is(input,select,button,.btn){font:inherit;background:white;border:1px solid #cbd9df;border-radius:7px;padding:9px 12px;color:var(--dark);max-width:100%;min-height:44px}
.dx button:hover,.dx .btn:hover{background:#eef8f7;border-color:#86bcb4}.dx button:disabled{opacity:.45;cursor:default}.dx .go{background:#066c65;color:white;border-color:#066c65}.dx button.go:hover{background:#02554d}
.dx select,.dx input.search{font-size:16px}.dx select{min-width:0}
.dx .stats6{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:16px 0}
.dx .stat,.dx .block{background:white;border:1px solid #dce5e9;border-radius:12px;padding:20px;margin:0;box-shadow:0 3px 10px #11334304;min-width:0}
.dx .stat:first-child{background:#123b49;color:white}.dx .stat:first-child span,.dx .stat:first-child small{color:#c0e6e1}
.dx .stat b{color:inherit;display:block;font-size:27px;line-height:1.4;margin:6px 0}.dx .stat span,.dx small{color:var(--gray);font-size:13px}
.dx .block{margin:14px 0;scroll-margin-top:10px}
.dx .notice{border-left:3px solid #0c8278;background:#e6f4f1;color:#215851;padding:10px 14px;margin:12px 0}
.dx .chip{border-radius:5px;color:#06675f;background:#e3f4ef;padding:4px 9px;font-size:12px;white-space:nowrap}.dx .dim{color:#8a5413;background:#fff2df}
.dx .scroll{overflow:auto;max-height:520px;margin-top:12px}.dx table{border-spacing:0;width:100%;font-size:13px;text-align:left;line-height:1.6;border-collapse:separate}
.dx td,.dx th{padding:10px 12px;border:0;border-bottom:1px solid #e2e9eb;text-align:left;white-space:nowrap;vertical-align:top}
.dx th{background:#f1f6f8;color:#435c6b;position:sticky;top:0;z-index:1}.dx td.wrap{white-space:normal;min-width:170px;max-width:350px}.dx tr:hover{background:#f7fbfb}
.dx details{background:white;border:0;border-bottom:1px solid #e2eaee;padding:0;margin:0}.dx summary{display:flex;align-items:center;gap:12px;cursor:pointer;padding:12px 0;list-style:none;flex-wrap:wrap}
.dx summary:before{content:'+';color:#08766e;font-weight:bold}.dx details[open] summary:before{content:'−'}.dx summary b{font-size:16px;flex:1;min-width:146px}
.dx .track{width:110px;height:6px;background:#e6edee;border-radius:20px;overflow:hidden}.dx .track i{background:#0a8d80;height:100%;display:block}
.dx .plot{display:flex;gap:7px;align-items:end;min-height:190px;background:repeating-linear-gradient(to top,#e9eff2 0 1px,transparent 1px 36px);padding:10px 0;overflow:auto}
.dx .col{min-width:48px;flex:1;text-align:center;display:flex;flex-direction:column;justify-content:end;align-items:center;color:#486473;font-size:11px}
.dx .col i{width:65%;max-width:46px;background:#13897f;border-radius:4px 4px 0 0;margin:5px 0}.dx .col em{font-style:normal;white-space:nowrap;background:white}
.dx .col i.flag{background:#cc853c}.dx .col i.off{background:#bcc9ce}.dx .col b{font-size:12px}
.dx .jump{display:flex;flex-wrap:wrap;gap:8px 14px;padding:5px 0}.dx .jump a{font-size:13px}
.dx details.dx-fold{padding:0;background:white;border:1px solid #dbe5eb;border-radius:10px;margin:9px 0;overflow:hidden;scroll-margin-top:10px}
.dx .dx-fold>summary{padding:12px 16px;min-height:48px;list-style:none;cursor:pointer;font-size:16px;color:#173c50;font-weight:600;display:flex;align-items:center;gap:8px}
.dx .dx-fold>summary>*{flex:1;margin:0}.dx .dx-fold>summary h2{font-size:16px}.dx .dx-fold>summary:after{content:'⌄';margin-left:auto;font-size:16px}.dx .dx-fold[open]>summary:after{transform:rotate(180deg)}
.dx .dx-fold>.block{margin:0;border:0;box-shadow:none;padding-top:6px}
.dx .error{color:#ad3828}.dx .search{min-width:170px;max-width:100%}.dx .meta{padding:10px 0}
@media(max-width:820px){.dx .stats6{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.dx .stat,.dx .block{padding:13px}.dx .stat b{font-size:22px}.dx h1{font-size:21px}.dx .track{display:none}.dx .line{gap:6px}.dx summary{gap:7px}.dx select{width:100%}.dx .dxbar{gap:8px}}
`+'</style>'
export function depthPage({tab,list,a,id,e,nonce,archive=false}){
 const opts=list.map(x=>'<option value="'+e(id(x))+'" '+(a&&id(x)===id(a)?'selected':'')+'>'+e([x.store_name,x.asin,x.sku].join(' · '))+'</option>').join('')
 const top=styles+'<div class="dx" id="depth"><div class="dxbar"><h1>'+depthTabs[tab]+'</h1>'+
  '<form action="/workspace" method="get" class="line"><input type="hidden" name="tab" value="'+tab+'"><select aria-label="选择商品" name="product">'+opts+'</select><button>切换</button></form></div>'
 if(!a)return top+'<p>请先选择已准入商品。</p></div>'
 return top+'<div class="dxbar meta"><div id="dxnote" role="status">正在核对已保存的证据…</div>'+
 '<div class="line"><button id="dxhistory">回看领星实测</button><button id="dxreload">重新核对</button><button class="go" id="dxexport" disabled>下载扩展分析 Excel</button></div></div>'+
 visualFrame({tab,product:id(a),nonce})+'<div id="dxbody"></div></div><script nonce="'+nonce+'">('+client.toString()+')('+js({product:id(a),asin:a.asin,tab,archive})+','+installSheetCodec.toString()+')</script>'
}
function client(cfg,codec){
 const $=id=>document.getElementById(id),body=$('dxbody'),note=$('dxnote'),download=$('dxexport'),reload=$('dxreload')
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
 const human=x=>x==null||x===''?'—':typeof x==='number'?x.toLocaleString('zh-CN',{maximumFractionDigits:4}):String(x)
 const link=(i,archive=cfg.archive)=>'/workspace?tab='+i+'&product='+encodeURIComponent(cfg.product)+(archive?'&archive=1':'')
 const div=(tag,cls,html)=>{const box=document.createElement(tag);box.className=cls;box.innerHTML=html;return box}
 function table(head,rows){
  return '<div class="scroll"><table><thead><tr>'+head.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
   rows.map(r=>'<tr>'+r.map(v=>'<td'+(String(v||'').length>18?' class="wrap"':'')+'>'+esc(human(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 }
 function plot(rows,spec,box){
  const {x,y,series,daily}=spec
  if(series&&rows.length){
   const choice=div('select','','')
   for(const name of new Set(rows.map(r=>r[series])))choice.add(new Option(name,name))
   choice.setAttribute('aria-label','曲线数据来源')
   const child=div('div','','')
   choice.onchange=()=>{child.replaceChildren();plot(rows.filter(r=>r[series]===choice.value),{x,y},child)}
   box.append(choice,child);choice.onchange();return
  }
  if(daily&&rows.length>1){
   const dict=new Map(rows.map(r=>[r[0],r])),days=[]
   for(let dt=Date.parse(rows[0][0]);dt<=Date.parse(rows.at(-1)[0])&&days.length<366;dt+=86400000){
    const key=new Date(dt).toISOString().slice(0,10)
    days.push(dict.get(key)||[key,null])
   }
   rows=days
  }
  const peak=Math.max(1,...rows.map(r=>r[y]||0))
  if(rows.length>1&&rows.length<=366)box.append(div('div','plot',rows.map(r=>{
   const v=r[y],cl=v==null?'off':series==null&&r.length===7&&r[5]?'flag':''
   return '<div class="col" title="'+esc(r[x]+'　'+human(v))+'"><b>'+esc(human(v))+'</b><i class="'+cl+'" style="height:'+(v==null?2:Math.max(1,Math.round(140*v/peak)))+'px"></i><em>'+esc(daily?r[x].slice(5):r[x])+'</em></div>'
  }).join('')))
 }
 function grid(p){
  const node=div('section','block','<div class="dxbar"><h2>'+esc(p.title)+'</h2><span class="chip'+(!p.rows.length?' dim':'')+'">'+(p.rows.length?p.rows.length+' 条':'待补数据')+'</span></div><p>'+esc(p.note)+'</p>')
  node.id=p.id
  if(!p.rows.length)return node
  if(p.chart)plot(p.rows,p.chart,node)
  const wrap=div('div','','')
  if(p.rows.length>10){
   const bar=div('div','dxbar','<input class="search" type="search" placeholder="搜索本表" aria-label="搜索'+esc(p.title)+'"><div class="line"><button>上一页</button><span></span><button>下一页</button></div>')
   const input=bar.querySelector('input'),[prev,next]=bar.querySelectorAll('button'),stat=bar.querySelector('span')
   let page=0
   function paint(){
    const query=input.value.trim().toLowerCase()
    const rows=query?p.rows.filter(r=>r.some(v=>String(v??'').toLowerCase().includes(query))):p.rows
    prev.disabled=page===0;next.disabled=(page+1)*20>=rows.length
    stat.textContent=rows.length+' 条 · '+(page+1)+' / '+Math.max(1,Math.ceil(rows.length/20))
    wrap.innerHTML=table(p.head,rows.slice(20*page,20*(page+1)))
   }
   input.oninput=()=>{page=0;paint()};prev.onclick=()=>{page--;paint()};next.onclick=()=>{page++;paint()}
   paint();node.append(bar)
  }else wrap.innerHTML=table(p.head,p.rows)
  node.append(wrap)
  return node
 }
 function matrix(all,analysis){
  const node=div('section','block','<div class="dxbar"><h2>'+(analysis?'13 张分析表 · 逐题核对':'接入阶段 · 逐字段核对')+'</h2><div class="line"><input class="search" type="search" placeholder="搜索表名、字段或题目" aria-label="查找固定表"><select aria-label="覆盖情况"><option>全部</option><option>有内容</option><option>有缺口</option></select></div></div>'+
    '<p>'+(analysis?'进度为至少有一个指标的题数。展开查看完整问题及其缺失指标。':'进度按有有效值的业务字段数计算。22 个公共列单列，不进分母。关键组齐备要求同一行通过校验。')+'</p>')
  node.id=analysis?'answers':'coverage'
  const list=div('div','',''),input=node.querySelector('input'),choice=node.querySelector('select')
  const selector=d=>analysis?d.covered:d.valid
  function render(){
   list.replaceChildren()
   const value=input.value.toLowerCase().trim()
   for(const d of all){
    if(choice.selectedIndex===1&&!d.rows||choice.selectedIndex===2&&!(d.gaps.length||!selector(d)))continue
    const fields=d.fields.filter(f=>!value||(f.key+f.label).toLowerCase().includes(value))
    if(!fields.length&&!(d.id+d.name).toLowerCase().includes(value))continue
    const summary='<summary><b>'+esc(d.id+'　'+d.name)+'</b><div class="track"><i style="width:'+(analysis?Math.round(100*d.covered/d.total):d.rate)+'%"></i></div><span>'+(analysis?d.covered+' / '+d.total+' 题':d.fieldHits+' / '+d.fieldTotal+' · '+d.rate+'%')+'</span><span class="chip'+(!selector(d)||d.gaps.length?' dim':'')+'">'+esc(d.status)+'</span></summary>'
    const block=div('details','',summary+'<p>'+esc(analysis?d.valid+' 行有依据的指标':d.valid+' / '+d.rows+' 行关键条件齐备')+'　'+esc(d.source)+'</p><p>'+esc(d.gaps.join('、')||'关键条件已满足，仍需检查代表性。')+'</p>')
    block.ontoggle=()=>{if(block.open&&!block.querySelector('table'))block.insertAdjacentHTML('beforeend',table(['编号',analysis?'经营问题':'字段',analysis?'已有指标 / 预期':'有效值 / 总行数','待补项'],(fields.length?fields:d.fields).map(f=>[f.key,analysis?f.level+' · '+f.label:(f.business?'':'公共 · ')+f.label,f.count+' / '+f.total,analysis?f.missing.join('、'):f.count?'':'缺有效值'])))}
    if(value)block.open=true
    list.append(block)
   }
   if(!list.childElementCount)list.textContent='没有符合条件的表。'
  }
  input.oninput=choice.onchange=render;render();node.append(list);return node
 }
 function show(m){
  if(m.visual)$('vs-main').innerHTML=m.visual
  const scope=m.active||m.coverage,c=m.counts,d=scope.data,f=scope.analysis,eligible=f.reduce((n,x)=>n+x.total,0),q=f.reduce((n,x)=>n+x.covered,0)
  const has=d.filter(x=>x.rows).length,valid=d.filter(x=>x.valid).length
  const dat={
   39:[['上传原件',c.originals||c.files,c.originals?c.tabs+' 张工作表 · '+c.files+' 条处理记录':'标准及补充记录'],['领星证据',c.lx,'含日记录及活动凭证'],['有记录的数据表',has+' / '+d.length,valid+' 张至少一行关键项齐备'],['有指标的问题',q+' / '+eligible,f.filter(x=>x.covered).length+' / 13 个板块有指标']],
   40:[['月度观察',c.months,'第三方估算记录'],['ASIN 逐日实绩',c.days+' 天','不推算缺失日'],['启用活动',c.active,'活动级指标'],['归属已核',c.checked,'含共享活动']],
   41:[['结构样本',c.children,'按 ASIN 区分'],['两渠道交集',c.candidates+c.inside,'搜索竞争与关联展示'],['交集中同父',c.inside,'从外部候选中隔离'],['优先比对',c.candidates,'仍需核实规格与用途']],
   42:[['合并关键词',c.words,'反查词去重'],['共同覆盖',c.common,'两平台均有记录'],['独有词合计',c.words-c.common,'分别核实搜索深度'],['专栏观察',m.panels[42].find(x=>x.id==='placement').rows.length,'含截图可读行']]
  }
  const stats=dat[cfg.tab].map(([n,v,t])=>'<div class="stat"><span>'+esc(n)+'</span><b>'+esc(human(v))+'</b><small>'+esc(t)+'</small></div>').join('')
  body.innerHTML='<div class="stats6">'+stats+'</div>'
  const filed=m.observation?'<a href="'+link(cfg.tab,!cfg.archive)+'">'+(cfg.archive?'切回近期领星':'查看 '+esc(m.observation.date)+' 领星核验批次')+' →</a>':''
  note.innerHTML=esc(cfg.asin)+' · 最新有效报表 + '+(cfg.archive?'已固定的领星证据（历史）':'近 24 小时领星回执')+'　'+filed
  if(!c.files&&!c.lx)body.append(div('p','notice','当前 SKU 没有匹配的报表或领星证据。请核对所选 SKU，或从上传页导入。'))
  else if(m.observation)body.append(div('div','notice','截图转录 #'+esc(m.observation.id)+' 与补充样例只供对照，不计入店铺实绩或固定表完成率。'+(!c.lx?' 当前无近期回执，可切换至领星核验批次。':'')))
  if(cfg.tab===39){
   const total=d.reduce((n,x)=>n+x.fieldTotal,0),hit=d.reduce((n,x)=>n+x.fieldHits,0)
   const all=f.flatMap(x=>x.fields),nums=all.reduce((a,x)=>a+x.count,0),expected=all.reduce((a,x)=>a+x.total,0)
   const full=all.filter(x=>x.level==='指标齐备').length
   body.append(div('p','notice','接入适用 '+eligible+' 题（保留原题号） · 业务字段 '+hit+' / '+total+'（'+(100*hit/total).toFixed(1)+'%）　·　已算指标 '+nums+' / '+expected+'　·　指标齐备 '+full+' 题　·　部分可分析 '+(q-full)+' 题　·　无已算指标 '+(eligible-q)+' 题。样本有值不等于全期齐备，未算出指标不代表数据源缺失。'))
  }
  if(m.cutoff)note.textContent=cfg.asin+' · 当前报表 + 实测历史（截至 '+new Date(m.cutoff*1000).toISOString().slice(0,10)+' UTC 前 24 小时）'
  if(m.cutoff&&cfg.tab===39)body.append(div('a','btn','<span>按实测批次下载固定表 →</span>'))
  if(m.cutoff&&cfg.tab===39)body.children[body.children.length-1].href=link(38,false)+'&probe=1'
  const blocks=m.panels[cfg.tab].map(grid)
  if(cfg.tab===39)blocks.splice(1,0,matrix(d,false),matrix(f,true))
  if(cfg.tab===39)blocks.push(grid({id:'inputMap',title:'逐题证据与缺项',note:'主用和分支表按题列示。空表不一定是必需项，指标齐备也需检查是否同一对象与期间。',head:['题号','程度','题目','已算指标','缺少指标','主用及分支表','无业务值的表'],rows:f.flatMap(t=>t.fields.map(x=>[x.key,x.level,x.label,x.present.join('、'),x.missing.join('、'),x.inputs.join('、'),x.empty.join('、')]))}))
  const rules=m.rules.rows.filter(r=>cfg.tab===39||r[1]===cfg.tab)
  const hints=div('section','block','<h2>经营问题与建议</h2><p>'+esc(m.rules.note)+'</p>');hints.id='questions'
  for(const [code,tab,key,name,rule,result,gap,action] of rules){
   hints.append(div('details','','<summary><span class="chip">'+esc(code)+'</span><b>'+esc(name)+'</b><small>'+esc(key)+'</small></summary><p>'+esc(rule)+'</p><div class="notice">'+esc(result)+'</div><p>还需核对　'+esc(gap)+'</p><p>建议　'+esc(action)+'</p>'+(cfg.tab===39?'<a href="'+link(tab)+'">查看对应分析 →</a>':'')))
  }
  blocks.splice(1,0,hints)
  const links=div('div','jump',blocks.map(x=>'<a href="#'+x.id+'">'+esc(x.querySelector('h2').textContent)+'</a>').join(''))
  const contents=div('details','block','<summary>本页目录</summary>')
  contents.append(links)
  body.append(contents,...blocks)
  for(const block of blocks){
   const title=block.firstElementChild
   const box=div('details','dx-fold',''),summary=div('summary','','')
   block.replaceWith(box)
   box.id=block.id;block.removeAttribute('id')
   // Keep each table's search and pagination in the original DOM.
   if(title.classList.contains('dxbar')&&title.querySelector('input'))summary.textContent=title.querySelector('h2').textContent
   else summary.append(title)
   box.append(summary,block)
  }
  reveal()
  download.onclick=()=>{
   try{
    const sheets=[{name:'核验口径',rows:[['商品','SKU','报表批次','领星范围','截图观察'],[cfg.asin,JSON.parse(cfg.product)[2],m.runId,m.cutoff?'历史实测 UTC '+new Date(m.cutoff*1000).toISOString():cfg.archive?'已固定的历史回执':'近期回执',m.observation?.id||'无']]}]
    sheets.push({name:'业务字段覆盖率',rows:[['表号','名称','有值业务列','业务列总数','覆盖率 %','关键组齐备行','缺少业务列'],...d.map(x=>[x.id,x.name,x.fieldHits,x.fieldTotal,x.rate,x.valid,x.fields.filter(y=>y.business&&!y.count).map(y=>y.label).join('、')])]})
    sheets.push({name:'逐题可分析程度',rows:[['分析表','题号','经营问题','程度','实际指标数','应有指标数','未算出指标','已算指标','主用及分支表','无业务值的表'],...f.flatMap(x=>x.fields.map(y=>[x.id,y.key,y.label,y.level,y.count,y.total,y.missing.join('、'),y.present.join('、'),y.inputs.join('、'),y.empty.join('、')]))]})
    for(const [name,set] of [['数据表字段',d],['分析表逐题',f]])sheets.push({name,rows:[['表号','名称','状态','总行数','可用行数','编号','字段或经营问题','有效数','总数','缺口','核验来源'],...set.flatMap(v=>v.fields.map(x=>[v.id,v.name,v.status,v.rows,v.valid,x.key,x.label,x.count,x.total,x.missing?.join('、')??v.gaps.join('、'),v.source]))]})
    const panels=[m.rules,...Object.values(m.panels).flat()]
    sheets.push({name:'各表口径',rows:[['表名','依据与限制'],...panels.map(p=>[p.title,p.note])]})
    for(const p of panels)sheets.push({name:p.title,rows:[p.head,...p.rows]})
    codec().downloadXlsx(sheets,'AI-2_'+cfg.asin+'_扩展分析_'+m.runId+'.xlsx')
   }catch(e){note.textContent=e.message}
  }
  download.disabled=false
 }
 function reveal(){
  if(!location.hash)return
  const node=$(location.hash.slice(1))
  if(node?.classList.contains('dx-fold')){
   node.open=true
   node.scrollIntoView()
  }
 }
 window.addEventListener('hashchange',reveal)
 document.addEventListener('click',ev=>{
  const target=ev.target.closest('a[href^="#"]')
  if(target&&target.hash===location.hash)reveal()
 })
 const frame=$('vs-main'),placeholder=frame.innerHTML
 async function load(probeHistory=false){
  frame.innerHTML=placeholder
  $('dxhistory').disabled=true
  download.disabled=reload.disabled=true;note.textContent='正在读取已保存的证据…';body.replaceChildren()
  try{
   const response=await fetch(link(38,false),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'depth',visualTab:cfg.tab,archive:!probeHistory&&cfg.archive,probeHistory})})
   if(!response.headers.get('content-type')?.includes('application/json'))throw Error('登录已过期，请重新登录。')
   const model=await response.json()
   if(!model.ok)throw Error(model.error||'读取失败')
   show(model)
  }catch(e){frame.querySelector('[role=status]').textContent='数据不可用';note.textContent=e.message;body.append(div('a','btn','打开最新核验页面'));body.lastChild.href=link(39,false)}
  finally{reload.disabled=false;$('dxhistory').disabled=false}
 }
 $('dxhistory').onclick=()=>load(true);reload.onclick=()=>load();load(new URLSearchParams(location.search).get('probe')==='1')
}
