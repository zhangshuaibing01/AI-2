import {buildVisual,topics} from './visual_model.mjs'
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const js=x=>JSON.stringify(x).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
const num=Number.isFinite
const number=v=>num(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—'
const value=(v,u)=>!num(v)?'—':u==='$'?'$'+number(v):number(v)+esc(u)
const pct=v=>Math.max(0,Math.min(100,v||0))
const tones=['#087f75','#5277bf','#e6a044','#8b72c1','#64879a','#b4c7cc']
const tip=(k,v)=>'<span class="vs-dot" style="background:'+tones[k%tones.length]+'"></span>'+esc(v)

function spark(c,index){
 const pts=c.points
 const max=Math.max(0,...pts.map(r=>r[1]||0))||1
 const x=i=>+(6+288*(pts.length===1?.5:i/(pts.length-1))).toFixed(2)
 const y=v=>+(91-80*v/max).toFixed(2)
 const groups=[]
 for(let i=0;i<pts.length;i++){
  const [,v,broken]=pts[i]
  if(!num(v))continue
  if(!groups.length||broken||!num(pts[i-1]?.[1]))groups.push([])
  groups.at(-1).push([x(i),y(v),i])
 }
 const id='area'+index
 const shapes=groups.map(g=>{
  const line='M'+g.map(([x,y])=>x+','+y).join(' L')
  return '<path d="'+line+' V91 H'+g[0][0]+' Z" fill="url(#'+id+')"/><path d="'+line+'" fill="none" stroke="var(--vs-tone)" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>'
 }).join('')
 const dots=pts.map(([k,v],i)=>!num(v)?'':'<g class="vs-point"><circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(pts.length<=14||i===pts.length-1||v===max?3.3:1.3)+'" fill="var(--vs-tone)"/><rect x="'+(x(i)-144/pts.length)+'" y="0" width="'+(288/pts.length)+'" height="100" fill="transparent"><title>'+esc(k)+' · '+value(v,c.unit)+'</title></rect></g>').join('')
 return '<svg class="vs-plot" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="'+id+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--vs-tone)" stop-opacity=".25"/><stop offset="1" stop-color="var(--vs-tone)" stop-opacity=".03"/></linearGradient></defs><path d="M4 11H296 M4 51H296 M4 91H296" stroke="#dce5e8" stroke-dasharray="3 3"/>'+shapes+dots+'</svg>'
}
function ring(c){
 const ok=c.points.every(([,v])=>num(v)&&v>=0)
 const total=ok?c.points.reduce((s,x)=>s+x[1],0):0
 const parts=[],legend=[]
 let offset=0
 c.points.forEach(([name,v],i)=>{
  if(total&&v>0){
   const width=v/total*100
   parts.push('<circle cx="52" cy="52" r="39" fill="none" stroke="'+tones[i%tones.length]+'" stroke-width="13" pathLength="100" stroke-dasharray="'+width+' '+(100-width)+'" stroke-dashoffset="'+(-offset)+'"><title>'+esc(name)+' '+number(v)+'</title></circle>')
   offset+=width
  }
  legend.push('<span>'+tip(i,name)+'<b>'+number(v)+'</b></span>')
 })
 return '<span class="vs-wheel">'+(total?'<svg viewBox="0 0 104 104" aria-hidden="true" style="transform:rotate(-90deg)">'+parts.join('')+'</svg>':'')+'<span>'+legend.join('')+'</span></span>'
}
function graphic(c,id){
 const rows=c.points||[]
 if(!num(c.v)&&!rows.some(r=>num(r[1])))return '<span class="vs-empty">暂无可比数据</span>'
 if(c.type==='series')return spark(c,id)
 if(c.type==='ring')return ring(c)
 if(c.type==='checks')return '<span class="vs-flags">'+rows.map(([k,v])=>'<span class="'+(v?'seen':'')+'">'+(v?'✓ ':'· ')+esc(k)+'</span>').join('')+'</span>'
 if(c.type==='stars')return '<span class="vs-stars"><span>★★★★★</span><span style="width:'+pct(c.v*20)+'%">★★★★★</span></span>'
 const max=Math.max(...rows.map(r=>Math.abs(r[1]||0)))||1
 return '<span class="vs-bars '+(rows.length<=3?'vs-big':'')+'">'+rows.map(([name,v,extra],i)=>{
  const color=c.type==='pair'&&!i?'#b5c9d2':c.type==='signed'&&v<0?'#cc654b':'var(--vs-tone)'
  const width=pct(Math.abs(v||0)/max)*(c.type==='signed'?.5:1)
  const from=c.type==='signed'?(v<0?50-width:50):0
  return '<span class="vs-row" title="'+esc([name,extra].filter(Boolean).join(' · '))+'"><span>'+esc(name)+'</span><i><i style="margin-left:'+from+'%;width:'+width+'%;background:'+color+'"></i></i><b>'+number(v)+'</b></span>'
 }).join('')+'</span>'
}
function panel(c,i,mode){
 const d=c.delta
 const flag=num(d)?'<span class="vs-diff '+(d<0?'vs-down':'')+'">'+(d>0?'↑ ':d<0?'↓ ':'')+number(Math.abs(d))+(c.unit==='%'?' 个百分点':'%')+'</span>':''
 const annotation=c.legend||(c.type==='pair'?'相邻等长周期':c.title)
 return '<button type="button" class="vs-card" style="--vs-tone:'+tones[[0,1,3][i]]+'" data-slot="'+i+'" aria-expanded="false" aria-controls="vs-detail-'+mode+'-'+i+'">'+
  '<span class="vs-cap"><b><i></i>'+esc(c.name)+'</b><span>'+esc(c.source)+'</span></span>'+
  '<span class="vs-value"><b>'+value(c.v,c.unit)+'</b><span>'+esc(c.label)+'</span>'+flag+'</span>'+
  '<span class="vs-graph vs-'+c.type+'">'+graphic(c,mode+'-'+i)+'</span>'+
  '<span class="vs-legend"><span>'+esc(annotation||'暂无来源')+'</span><b>依据 ›</b></span></button>'
}
function trace(c,i,mode,ctx){
 const target=c.page&&c.id&&!ctx.version?'/workspace?tab='+c.page+'&product='+encodeURIComponent(ctx.product)+(ctx.probe?'&probe=1':ctx.archive?'&archive=1':'')+'#'+encodeURIComponent(c.id):''
 const direct=c.page===ctx.tab
 const href=direct?'#'+encodeURIComponent(c.id):target
 const stat=c.type==='pair'&&c.name==='转化'?'商品项目数 ÷ 会话数。':''
 return '<div id="vs-detail-'+mode+'-'+i+'" class="vs-trace" hidden><div class="vs-flex"><b>'+esc(c.name)+' · '+esc(c.title||c.source)+'</b>'+
 (href?'<a href="'+esc(href)+'">'+(direct?'展开原表':'查看来源页')+' →</a>':'')+'</div>'+
 '<div class="vs-points">'+c.points.map(([k,v,extra])=>'<span>'+esc(k)+(typeof extra==='string'?' · '+esc(extra):'')+' <b>'+number(v)+'</b></span>').join('')+'</div>'+
 '<div>'+esc([c.note,c.basis,stat].filter(Boolean).join(' ' )||'本批次没有该维度的可用记录。')+'</div></div>'
}
function questions(fields){
 if(!fields.length)return ''
 const n=fields.filter(x=>x.count).length
 return '<details class="vs-list"><summary><b>逐题看依据</b><span>'+n+' / '+fields.length+' 题有指标</span><span class="vs-dashes">'+fields.map(q=>'<i class="'+(q.count===q.total&&q.total?'all':q.count?'some':'')+'"></i>').join('')+'</span></summary>'+
 fields.map(q=>'<details class="vs-q"><summary><small>'+esc(q.key)+'</small><b>'+esc(q.label)+'</b><span>'+q.count+' / '+q.total+'</span></summary>'+
 '<div class="vs-qbody"><div class="vs-chips">'+q.inputs.map(k=>'<span>'+esc(k)+'</span>').join('')+'</div>'+
 (q.example.length?'<b>已算指标 · 各取一条</b><div class="vs-examples">'+q.example.map(([k,v,u,obj,win,ref])=>'<div><small>'+esc(k)+'</small><b>'+esc(num(v)?number(v):v)+esc(u)+'</b><small>'+esc([obj,win,ref?'#'+ref:''].filter(Boolean).join(' · '))+'</small></div>').join('')+'</div>':'')+
 (q.missing.length?'<div>缺少指标　'+esc(q.missing.join('、'))+'</div>':'')+
 (q.rule||[]).map((t,i)=>'<div><b>'+(i?'判断':'计算')+'　</b>'+esc(t)+'</div>').join('')+'</div></details>').join('')+'</details>'
}
export function visualHTML(m,tab,a,results,opts={}){
 const vm=buildVisual(m,tab,a.asin,results)
 const ctx={tab,product:JSON.stringify([a.id,a.generation,a.sku]),probe:!!m.cutoff,archive:!!m.archive,version:opts.version}
 const label=ctx.version?'所选报告引用的证据':ctx.probe?'当前上传 + 领星实测批次':ctx.archive?'已固定的领星批次':'当前上传 + 近期领星'
 const modes=vm.views.length>1?'<div class="vs-modes" role="group" aria-label="切换对比范围">'+vm.views.map(({mode},j)=>'<button type="button" data-mode="'+j+'" aria-pressed="'+(!j)+'">'+esc(typeof mode==='number'?mode+' 天':mode)+'</button>').join('')+'</div>':''
 const body=vm.views.map(({charts,mode},j)=>{
  let observation=''
  const [a,b,c]=charts
  if(tab===31&&num(c.v))observation='商品项目变化  '+number(c.v)+' 项　＝　访问影响 '+number(c.points[0][1])+'　＋　转化影响 '+number(c.points[1][1])
  if([9,31].includes(tab)&&typeof mode==='number')observation+=(observation?'　·　':'')+'转化按商品项目数 ÷ 会话数'
  if(mode==='所处阶段')observation='实际销量与第三方估计分开，按各自日期读图'
  if(mode==='优化方向')observation='广告看子 ASIN，结算看 SKU，库存看每日快照'
  if(tab===39)observation='有指标不代表整题已能下结论'
  if(tab===41&&num(a.v)&&num(b.v))observation='本品占变体样本得分 '+number(a.v)+'% · 外部候选 '+number(b.v)+' 个'
  if(tab===42&&num(c.v))observation='占比最高的推荐入口 · '+c.points[0][0]+' '+number(c.v)+'%'
  if(tab===21)observation='ACOS ＝ 广告费 ÷ 广告销售额'
  if(tab===37)observation='三图按同一搜索量排序 · 市场估计'
  if(tab===40)observation='各图独立日期轴 · 同步变化不证明因果'
  if(tab===12)observation='竞品仅累计同口径样本 · 本品与市场分列'
  if(tab===36)observation=(a.basis||'').match(/\d{4}-\d\d-\d\d 至 \d{4}-\d\d-\d\d/)?.[0]||''
  if(tab===32)observation='SIF 流量得分 · 独立纵轴，不能换算访问人数'
  return '<div class="vs-mode" '+(j?'hidden':'')+'><div class="vs-grid">'+charts.map((chart,i)=>panel(chart,i,j)).join('')+'</div>'+
   (observation?'<div class="vs-note">'+esc(observation)+'</div>':'')+charts.map((chart,i)=>trace(chart,i,j,ctx)).join('')+'</div>'
 }).join('')
 return '<div class="vs-flex vs-head"><div><small>'+esc(label)+'</small><h2>'+esc(vm.question)+'</h2></div>'+modes+'</div>'+body+questions(vm.details)
}
function bindings(){
 document.addEventListener('click',e=>{
  const root=e.target.closest('.vs-root')
  if(!root)return
  const aim=e.target.closest('[data-aim]')
  if(aim){
   const btn=root.querySelectorAll('[data-mode]')[Number(aim.dataset.aim)]
   if(btn){btn.click();btn.focus()}
   return
  }
  const btn=e.target.closest('button')
  if(!btn)return
  if(btn.hasAttribute('data-mode')){
   root.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)))
   root.querySelectorAll('.vs-mode').forEach((v,i)=>v.hidden=i!==Number(btn.dataset.mode))
  }else if(btn.hasAttribute('data-slot')){
   const mode=btn.closest('.vs-mode'),show=btn.getAttribute('aria-expanded')!=='true'
   mode.querySelectorAll('[data-slot]').forEach(b=>{
    const open=b===btn&&show
    b.setAttribute('aria-expanded',String(open))
    document.getElementById(b.getAttribute('aria-controls')).hidden=!open
   })
  }
 })
}
function loadMain(ctx){
 const root=document.getElementById('vs-main')
 async function run(){
  root.setAttribute('aria-busy','true')
  try{
   const r=await fetch('/workspace?tab=38&product='+encodeURIComponent(ctx.product),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'depth',visualTab:ctx.tab,version:ctx.version,probeHistory:ctx.probe})})
   if(!r.headers.get('content-type')?.includes('application/json'))throw Error('登录已过期，请重新登录。')
   const data=await r.json()
   if(!data.ok||!data.visual)throw Error(data.error||'读取失败')
   root.innerHTML=data.visual
  }catch(err){
   const status=root.querySelector('[role=status]')
   status.textContent=err.message+' '
   const retry=document.createElement('button');retry.textContent='重试';retry.onclick=run;status.append(retry)
  }finally{root.removeAttribute('aria-busy')}
 }
 run()
}
const reportChapters={27:1,12:4,28:5,37:10,29:6,30:8,31:11,34:10,21:12,32:9,36:13,35:14}
function quote(title,text){
 const str=String(text||'').trim()
 const short=str.match(/^.{1,55}?[。！？\n]/u)?.[0]||Array.from(str).slice(0,50).join('')
 return '<div><small>'+title+'</small><b>'+esc(short+(short&&short.length<str.length&&!/[。！？\n]$/.test(short)?'…':'')||'暂无结论')+'</b></div>'
}
export function reportView(tab,report,selected,urlFor,findDimension){
 const sections=Array.isArray(report.sections)?report.sections:[]
 const chapter=sections.find(s=>typeof s?.title==='string'&&!s.title.startsWith('附表')&&findDimension(s.title)===String(reportChapters[tab]))
 const field=rx=>String(chapter?.body||'').split('\n').find(s=>rx.test(s.trim()))?.trim().replace(rx,'')
 const lines=tab===9?[['所处阶段',report.stage],['当前状态',report.state],['下一步',report.next]]:
  [['判断',field(/^判断与反证[：:]\s*/)],['下一步',field(/^动作与复核[：:]\s*/)]]
 const detail=tab===9?[report.stage,report.state,report.next]:lines.some(x=>x[1])?[chapter?.body]:[]
 return '<div class="vs-answer"><div class="vs-flex"><span>GPT 诊断 '+(selected?' · 截至 '+esc(selected.period_end):' · 暂无报告')+'</span><a href="'+urlFor(9)+(selected?'&amp;view=full':'')+'">'+(selected?'完整报告':'前往分析')+' →</a></div>'+
 '<div class="vs-guides">'+lines.map((x,i)=>tab===9?'<button type="button" data-aim="'+[2,0,3][i]+'">'+quote(...x).replace('</small>','　↘</small>')+'</button>':quote(...x)).join('')+'</div>'+
 (detail.some(Boolean)?'<details><summary>查看判断原文与依据</summary>'+detail.filter(Boolean).map(t=>'<p>'+esc(t)+'</p>').join('')+'</details>':'')+'</div>'
}
export function visualFrame({tab,product,nonce,version,probe=false,answer=''}) {
 if(!Object.hasOwn(topics,tab))return ''
 const inner='<div class="vs-flex vs-head"><h2>'+esc(topics[tab][0])+'</h2><small role="status">读取数据中…</small></div><div class="vs-grid">'+topics[tab].slice(1).map(name=>'<div class="vs-card"><b>'+esc(name)+'</b><span class="vs-empty">—</span></div>').join('')+'</div>'
 const extra=tab>=39
 return style+'<div class="vs-root" data-visual="'+tab+'">'+(tab===9?answer:'')+'<div id="vs-main">'+inner+'</div>'+(tab===9?'':answer)+'</div>'+
 '<script nonce="'+esc(nonce)+'">('+bindings.toString()+')();'+(extra?'':'('+loadMain.toString()+')('+js({product,version,tab,probe})+');')+'</script>'
}
const style=`<style>
.ba .product-panel:has(.vs-tools){padding:9px 18px;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px}
.ba .product-panel:has(.vs-tools) .pick{grid-column:1/-1}.ba .product-panel:has(.vs-tools) .ba-product-title{grid-column:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;margin:0}
.ba .product-panel:has(.vs-tools) dl{grid-row:3;grid-column:1/-1;display:flex;align-items:center;flex-wrap:wrap;gap:2px 20px;margin:0;padding:0;border:none}
.ba .product-panel:has(.vs-tools) dl>div{display:flex;align-items:center;gap:6px}.ba .product-panel:has(.vs-tools) dd{margin:0;font-size:13px}
.ba .product-panel .vs-tools{padding:0;border:0;margin:0;grid-area:2/2;justify-self:end}.ba .product-panel .vs-tools[open]{grid-area:4/1/5/-1;justify-self:stretch}
.ba .vs-tools>summary,.ba .vs-more>summary{color:#066f68;cursor:pointer;min-height:36px;line-height:36px;font-size:14px;font-weight:600}
.ba .vs-more{padding:8px 16px;border:1px solid #dbe6e9;border-radius:12px;background:white;margin:0}.ba .vs-more>summary{font-size:16px;color:#123649}
.vs-root{color:#123649;--vs-border:#dbe6e9;font-size:14px;line-height:1.5;min-width:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;container-type:inline-size;display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
.vs-root [hidden]{display:none!important}.vs-root *{box-sizing:border-box;min-width:0}.vs-root b{display:inline;font-size:inherit;color:inherit}.vs-root .vs-cap>b{font-size:15px}.vs-root .vs-value>b{font-size:clamp(23px,2.55vw,32px)}.vs-root .vs-guides b{font-size:16px}.vs-root small{font-size:13px;color:#536d7c}
.vs-root button{font:inherit;cursor:pointer;box-shadow:none;margin:0;white-space:normal;letter-spacing:normal;max-width:100%;min-height:40px}
.vs-root :is(button,a,summary):focus-visible{outline:3px solid #2e78cb;outline-offset:2px}
.vs-root .vs-flex{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 14px}
.vs-root h2{font-size:21px;letter-spacing:0;margin:2px 0 0;line-height:1.45}.vs-head{padding:2px 0 13px}
.vs-modes{display:flex;flex-wrap:wrap;border-radius:10px;background:#e5edef;padding:3px;gap:3px}
.vs-root .vs-modes button{border:0;border-radius:7px;font-size:14px;padding:5px 16px;min-height:36px;color:#38546a;background:transparent}
.vs-root .vs-modes button[aria-pressed=true]{color:#00695f;background:#fff;box-shadow:0 1px 3px #20334524;font-weight:650}
.vs-root .vs-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.vs-root .vs-card{display:flex;align-items:stretch;flex-direction:column;text-align:left;border:1px solid var(--vs-border);border-radius:14px;background:white;color:inherit;gap:10px;padding:16px 18px 12px;min-height:238px;justify-content:space-between;box-shadow:0 3px 8px #183a5205;transition:box-shadow .15s}
.vs-root button.vs-card:is(:hover,[aria-expanded=true]){border-color:var(--vs-tone);background:#fff;box-shadow:0 4px 12px #16324310;color:#103349}
.vs-root .vs-cap,.vs-value,.vs-legend,.vs-wheel,.vs-wheel>span>span,.vs-row{display:flex;align-items:center;gap:8px}
.vs-root .vs-cap,.vs-legend{justify-content:space-between}.vs-cap b{font-size:15px;flex:none}.vs-cap b i{display:inline-block;width:4px;height:14px;border-radius:3px;background:var(--vs-tone);vertical-align:-1px;margin-right:7px}
.vs-cap>span,.vs-legend>span,.vs-row>span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.vs-cap>span,.vs-legend,.vs-value>span,.vs-note{font-size:12px;color:#526d7b}
.vs-value{gap:7px;flex-wrap:wrap}.vs-value>b{font-size:clamp(23px,2.55vw,32px);line-height:1.2;letter-spacing:-.5px}
.vs-value .vs-diff{margin-left:auto;padding:3px 7px;border-radius:6px;background:#e6f5f2;color:#00685d;font-weight:650}
.vs-value .vs-down{color:#ab452b;background:#fff1ea}.vs-legend{padding-top:10px;border-top:1px solid #edf1f3}.vs-legend>b{color:#14685f;flex:none}
.vs-graph{display:flex;flex:1;min-height:110px;align-items:center}.vs-empty{display:grid;place-items:center;border:1px dashed #d7e4e7;border-radius:8px;color:#627984;background:#f8fbfb;font-size:13px;width:100%;height:108px}
.vs-plot{height:110px;overflow:visible;width:100%}.vs-point:hover circle{stroke:white;stroke-width:1;r:5px}
.vs-bars{display:grid;width:100%;font-size:12px;gap:3px}.vs-row>span{flex:0 0 42%}.vs-row>b{flex:none}.vs-row>i{height:7px;flex:1;border-radius:4px;background:#eaf0f3;overflow:hidden}.vs-row>i>i{display:block;border-radius:4px;height:100%}
.vs-signed .vs-row>i{background:linear-gradient(90deg,#eff3f6 49.5%,#7492a3 49.5% 50.5%,#eff3f6 50.5%)}.vs-big{gap:15px;font-size:13px}.vs-big .vs-row>span{flex-basis:27%}.vs-big .vs-row>i{height:11px}.vs-pair .vs-row>span{flex-basis:18%}
.vs-wheel{width:100%;gap:8%}.vs-wheel svg{width:39%;max-width:112px;flex:none}.vs-wheel>span{flex:1;display:grid;gap:6px;font-size:12px}.vs-wheel>span>span>b{margin-left:auto}.vs-dot{display:inline-block;width:8px;height:8px;border-radius:2px;flex:none}
.vs-flags{display:grid;width:100%;grid-template-columns:1fr 1fr;gap:6px;font-size:12px}.vs-flags>span{padding:6px 9px;background:#f2f5f7;border-radius:6px;color:#536b79}.vs-flags .seen{background:#dff4ee;color:#01645c}
.vs-stars{position:relative;font-size:clamp(24px,3vw,37px);color:#e3ebf0;letter-spacing:4px}.vs-stars span+span{position:absolute;left:0;top:0;overflow:hidden;color:#e6a044}
.vs-note{margin:8px 0 0}
.vs-trace,.vs-root .vs-list,.vs-answer{background:white;border:1px solid var(--vs-border);border-radius:12px;padding:12px 17px}
.vs-root .vs-list{margin:12px 0 0;padding-block:0}
.vs-root details{padding:0;border:0;margin:0}
.vs-root summary{cursor:pointer;display:flex;align-items:center;gap:12px;min-height:46px;color:#244c5b;font-weight:500;list-style:none;line-height:1.55}
.vs-root summary:after{content:"⌄";font-size:18px;color:#25726d;margin-left:4px;flex:none}.vs-root details[open]>summary:after{transform:rotate(180deg)}
.vs-list summary>b{flex:1;font-size:14px}.vs-list summary>span{color:#516d7d;font-size:13px}
.vs-dashes{display:flex;gap:3px}.vs-dashes i{width:7px;height:16px;background:#dce6ea;border-radius:2px}.vs-dashes i.some{background:#54a79f}.vs-dashes i.all{background:#006358}
.vs-root .vs-q{border-top:1px solid #e8edef}.vs-root .vs-q>summary{padding:10px 0}.vs-qbody{display:grid;gap:10px;color:#475f6f;line-height:1.7;padding:0 0 16px}
.vs-examples{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:8px}
.vs-examples>div{padding:10px 14px;background:#f1f6f7;border-radius:8px;display:grid;gap:4px}
.vs-examples b{color:#0d4654;font-size:16px}.vs-points,.vs-chips{display:flex;flex-wrap:wrap;gap:6px}
.vs-chips span,.vs-points span{padding:4px 9px;border-radius:6px;color:#235664;font-size:13px;background:#e8f3f2}
.vs-trace{margin-top:12px;color:#486676;font-size:13px}.vs-points{margin:9px 0;max-height:176px;overflow:auto}.vs-trace b{color:#123649}
.vs-answer{padding:14px 19px;background:linear-gradient(110deg,#123449,#125254);color:white;border:none}
.vs-answer .vs-flex{font-size:13px;color:#b3e6df;font-weight:600}.vs-answer a{color:#c0f8f1}
.vs-guides{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;margin:12px 0 4px;gap:16px}
.vs-root .vs-guides button{background:transparent;border:0;padding:5px 9px;text-align:left;color:white;display:block;line-height:1.55}
.vs-root .vs-guides button:hover,.vs-root .vs-guides button:focus-visible{background:#ffffff14}
.vs-guides div+div,.vs-root .vs-guides button+button{border-left:1px solid #ffffff38;padding-left:18px}.vs-answer small{display:block;color:#b3d5db;margin-bottom:3px}
.vs-guides b{font-size:16px;color:white;font-weight:600;line-height:1.6}.vs-answer summary{color:#b3d5db;font-size:13px;min-height:34px;gap:4px}.vs-answer summary:after{color:inherit}.vs-answer p{color:#f5ffff;white-space:pre-line;padding-top:8px}
.dx .vs-root{margin-bottom:14px}.dx .vs-root summary{justify-content:flex-start}.dx .vs-root summary:before{display:none}
@container (max-width:830px){.vs-root .vs-grid{gap:9px}.vs-root .vs-card{padding:12px;gap:7px}.vs-cap{flex-wrap:wrap}.vs-root .vs-cap>span{flex-basis:100%}.vs-value>b{font-size:23px}.vs-wheel{gap:4%}.vs-wheel>span>span{gap:4px}.vs-root .vs-dashes{display:none}.vs-root .vs-modes button{padding:5px 9px}}
@container (max-width:680px){.vs-root .vs-grid,.vs-guides{grid-template-columns:minmax(0,1fr);grid-auto-flow:row}.vs-guides{gap:8px}.vs-guides div+div,.vs-root .vs-guides button+button{padding:8px 0 0;border-left:none;border-top:1px solid #ffffff38}.vs-root .vs-card{min-height:185px}.vs-root .vs-cap>span{flex:initial}.vs-root .vs-cap{flex-wrap:nowrap}.vs-graph,.vs-empty{min-height:74px}.vs-wheel svg,.vs-plot{height:80px}.vs-root .vs-list{padding-inline:10px}.vs-root summary{gap:5px}.vs-head h2{font-size:18px}.vs-root .vs-big .vs-row>span{flex-basis:26%}}
</style>`
