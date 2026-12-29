// Shared by the browser chart and the calculation tests. No cross-period joins.
export function aggregate(items,dim,metric,period,months,onlyNew){
 const groups=new Map()
 let total=0,valid=0,dated=0
 const index=d=>Number(d.slice(0,4))*12+Number(d.slice(5,7))
 for(const r of items){
  const label=String(r[dim]||'').trim(),amount=metric==='count'?1:r[metric]
  if(!label||!Number.isFinite(amount)||amount<0)continue
  const age=r.listed?index(period)-index(r.listed):null
  const fresh=age!==null&&age>=0&&age<months
  if(onlyNew&&!fresh)continue
  const key=label.toLowerCase()
  if(!groups.has(key))groups.set(key,{label,value:0,young:0,ids:[],newCount:0})
  const g=groups.get(key)
  g.ids.push(r.asin)
  g.value+=amount
  if(age!==null&&age>=0)dated++
  if(fresh){g.young+=amount;g.newCount++}
  total+=amount
  valid++
 }
 const list=[...groups.values()].sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label))
 return {list,total,valid,dated,cr3:total?list.slice(0,3).reduce((s,g)=>s+g.value,0)/total:null}
}

export function parseMonth(text,allowed){
 const lines=text.trim().split(/\r?\n/).map(row=>row.split('\t').map(s=>s.trim()))
 const fields=lines.shift()
 if(!fields.includes('ASIN')||!fields.includes('月份')||!lines.length||new Set(fields).size!==fields.length)throw Error('请包含表头、月份、ASIN 和至少一行数据。')
 const result=new Map()
 for(const [i,values] of lines.entries()){
  const read=k=>values[fields.indexOf(k)]||''
  const month=read('月份'),asin=read('ASIN').toUpperCase(),listed=read('上架日期')
  const fail=reason=>{throw Error('第 '+(i+2)+' 行'+reason)}
  if(values.length>fields.length)fail('列数超过表头。')
  if(!allowed.has(asin))fail('的 ASIN 不在当前竞品样本中。')
  if(!/^20\d\d-(0[1-9]|1[012])$/.test(month))fail('月份应为 YYYY-MM。')
  if(listed&&(!/^\d{4}-\d\d-\d\d$/.test(listed)||!Number.isFinite(Date.parse(listed))||new Date(listed).toISOString().slice(0,10)!==listed||listed.slice(0,7)>month))fail('上架日期无效。')
  if(!result.has(month))result.set(month,new Map())
  if(result.get(month).has(asin))fail('同一月份的 ASIN 重复。')
  const number=(k,money=false)=>{
   const value=read(k)
   if(!value)return null
   if(!/^([0-9]+|[0-9]{1,3}(,[0-9]{3})+)(\.\d{1,2})?$/.test(value)||!money&&value.includes('.'))fail(k+'格式不正确。')
   const n=Number(value.replaceAll(',',''))
   if(!Number.isSafeInteger(Math.round(n*100)))fail(k+'超出范围。')
   return money?Math.round(n*100):n
  }
  const row={asin,listed,brand:read('品牌'),seller:read('卖家'),parent:read('父ASIN'),sales:number('销量'),revenue:number('销售额USD',true)}
  if(!row.brand&&!row.seller&&!row.parent)fail('缺少品牌、卖家或父 ASIN。')
  result.get(month).set(asin,row)
 }
 return result
}
const style=`<style>
.ba .mix{--accent:#ad5400;overflow:hidden;container-type:inline-size}
.ba .mix .tools,.ba .mix .tabs,.ba .mix .legend{display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px}
.ba .mix .tools{justify-content:space-between;margin:8px 0}
.ba .mix .tabs{border-bottom:1px solid #e5eaf0;gap:4px 18px}
.ba .mix button{background:transparent;border:0;border-radius:0;color:#445769;padding:5px 2px;min-height:44px;font-size:15px;box-shadow:none}
.ba .mix button[aria-pressed=true]{color:var(--accent);box-shadow:inset 0 -3px #ec951c;font-weight:650}
.ba .mix button:hover{color:var(--accent);background:#fff8eb}
.ba .mix .tools select{width:auto;max-width:100%;min-height:44px;padding:6px 10px}
.ba .mix label{display:inline-flex;align-items:center;gap:6px;width:auto;margin:0;color:#455e71;font-size:14px;min-height:42px}
.ba .mix input[type=checkbox]{width:17px;min-height:17px;height:17px;accent-color:#c8750c}
.ba .mix .legend{justify-content:center;font-size:13px;color:#455e71;margin:14px 0 4px}
.ba .mix .legend span:before{content:'';display:inline-block;border-radius:50%;width:11px;height:11px;margin-right:6px;background:#f8aa2c}
.ba .mix .legend .fresh:before{background:#999bea}
.ba .mix .legend .curve:before{background:#359643;width:20px;height:3px;vertical-align:middle}
.ba .mix .scroller{overflow-x:auto;scrollbar-width:thin}
.ba .mix .graph{display:block;width:100%;height:310px;max-width:none}
.ba .mix .graph text{font:13px var(--font);fill:#496076}
.ba .mix .graph g[role=button]{cursor:pointer}
.ba .mix .graph g:is(:hover,:focus,[aria-pressed=true]) .shade{fill:#f7ad3020}
.ba .mix .graph g:focus-visible{outline:2px solid #08796a}
.ba .mix .info{display:block;background:#f4f7fa;padding:10px 14px;border-radius:8px;color:#27465b;overflow-wrap:anywhere;max-height:124px;overflow:auto}
.ba .mix .status{margin:12px 0 4px;color:#294b62}
.ba .mix textarea{width:100%;box-sizing:border-box;font:15px/1.5 var(--font)}
.ba .mix .apply{background:#08766d;color:white;padding:8px 16px;border-radius:8px}
.ba .mix .apply:hover{background:#075950;color:white}
.ba .mix [hidden]{display:none!important}
</style>`
export function concentration(rows,dates,nonce,allowed){
 const items=rows.map(({asin,current:p,parent_asin})=>{
  const tier=String(p.salesTier||'').trim().match(/^(\d+(?:\.\d+)?)([kK]?)\+?$/)
  const floor=tier?Number(tier[1])*(tier[2]?1000:1):null
  return {asin,brand:p.brand,seller:p.sellerName||p.sellerId,parent:p.sifParentAsin||p.parentAsin||parent_asin,
   floor:floor>0&&Number.isSafeInteger(floor)?floor:null}
 })
 const data=JSON.stringify({items,dates,allowed}).replaceAll('<','\\u003c')
 return style+`<section class="mix" id="mc-distribution">
 <div class="tools"><h2>品牌分布与卖家集中度</h2><select class="period" aria-label="统计月份"><option value="">SIF 采集记录</option></select></div>
 <div class="tabs dimensions"><button data-key="brand">品牌</button><button data-key="seller">卖家</button><button data-key="parent">父 ASIN</button></div>
 <div class="tools"><div class="tabs measures"><button data-key="count">商品数量</button><button data-key="floor">购买量下限</button><button data-key="sales">销量分布</button><button data-key="revenue">销售额分布</button></div></div>
 <div class="tools"><label>范围<select class="range"><option value="10">前 10 名</option><option value="half">前 50%</option><option value="all" selected>全部</option></select></label>
 <div class="tools"><label><input type="checkbox" class="new-only">只看新品</label><label>新品定义<select class="age">${[1,3,6,12].map(n=>'<option '+(n===6?'selected':'')+' value="'+n+'">'+n+' 个月</option>').join('')}</select></label></div></div>
 <p class="status" aria-live="polite"></p><small class="note"></small>
 <div class="legend"><span class="main-key"></span><span class="fresh">新品贡献</span><span class="curve">占比</span></div>
 <div class="scroller" tabindex="0"></div><output class="info"></output>
 <details class="import"><summary>补充月报数据</summary>
 <small>从 Excel 复制带表头的数据，按当前竞品 ASIN 匹配。每个 ASIN 每月一行，月份用 YYYY-MM，上架日期用 YYYY-MM-DD，金额为美元。仅在此页预览，刷新后清除。</small>
 <pre style="overflow:auto;user-select:all">月份\tASIN\t品牌\t卖家\t父ASIN\t上架日期\t销量\t销售额USD</pre>
 <textarea rows="4" aria-label="粘贴月报" placeholder="粘贴带表头的数据"></textarea><button type="button" class="apply">显示月报</button> <span role="alert"></span></details>
 </section><script nonce="${nonce}">(${mount.toString()})(${data},${aggregate.toString()},${parseMonth.toString()})</script>`
}
function mount(data,group,parse){
 const root=document.getElementById('mc-distribution'),get=s=>root.querySelector(s)
 const period=get('.period'),range=get('.range'),age=get('.age'),only=get('.new-only'),stage=get('.scroller'),info=get('.info')
 const label={brand:'品牌',seller:'卖家',parent:'父 ASIN',count:'商品数',floor:'购买量下限',sales:'销量',revenue:'销售额'}
 let dim='brand',metric='count',months=new Map()
 const percent=n=>n==null?'—':(n*100).toFixed(1)+'%'
 const format=n=>metric==='revenue'?'$'+(n/100).toLocaleString('en-US',{minimumFractionDigits:2}):n.toLocaleString('en-US')
 const opts=[...root.querySelectorAll('button[data-key]')]
 for(const b of opts)b.onclick=()=>{
  if(b.closest('.dimensions'))dim=b.dataset.key
  else metric=b.dataset.key
  render()
 }
 period.onchange=()=>{metric=period.value?'sales':'count';only.checked=false;render()}
 range.onchange=age.onchange=only.onchange=()=>render()
 get('.apply').onclick=()=>{
  const msg=get('[role=alert]')
  try{
   const next=parse(get('textarea').value,new Set(data.allowed))
   months=next
   period.length=1
   for(const month of [...months.keys()].sort().reverse())period.add(new Option(month+' · 月报',month))
   period.selectedIndex=1
   msg.textContent='已载入 '+months.size+' 个月'
   get('.import').open=false
   const first=[...months.get(period.value).values()]
   dim=['brand','seller','parent'].find(k=>first.some(r=>r[k]))||'brand'
   metric=first.some(r=>r.sales!=null)?'sales':first.some(r=>r.revenue!=null)?'revenue':'count'
   only.checked=false
   render()
  }catch(e){msg.textContent=e.message}
 }
 function render(){
  for(const b of opts)b.setAttribute('aria-pressed',String([dim,metric].includes(b.dataset.key)))
  const monthly=!!period.value,items=monthly?[...months.get(period.value).values()]:data.items
  const dated=items.some(r=>r.listed&&r[dim])
  if(!dated)only.checked=false
  only.disabled=age.disabled=!dated
  get('.fresh').hidden=!dated
  const result=group(items,dim,metric,period.value,+age.value,only.checked)
  const {list,valid,total,cr3}=result
  const shown=list.slice(0,range.value==='all'?list.length:range.value==='half'?Math.ceil(list.length/2):10)
  const stat=label[dim]+' · '+label[metric]
  get('.status').textContent=(period.value||data.dates)+'　'+stat+'　覆盖 '+valid+' / '+items.length+' 个 ASIN'+(valid?'　前 3 名合计占比 '+percent(cr3):'')
  const note=get('.note')
  note.textContent=(metric==='floor'?'按近月购买档位下限计算，仅比较有记录的样本。':metric==='count'?'按有效 ASIN 数统计，不代表销量份额。':'按所选月报的有效记录计算。')+(dated?' ▼ 表示包含新品，按统计月及之前连续自然月计算。已知上架日期 '+result.dated+' 个。':' 缺少上架日期，无法区分新品。')
  stage.replaceChildren()
  info.textContent=''
  get('.legend').hidden=info.hidden=stage.hidden=!shown.length
  if(!shown.length){
   note.textContent=only.checked?'所选期间没有符合条件的新品。':monthly&&metric==='floor'?'购买档位请切换到 SIF 采集记录。':'缺少可用的'+label[dim]+'或'+label[metric]+'数据。可在下方补充月报。'
   return
  }
  get('.main-key').textContent=label[metric]+(dated?'（不含已识别新品）':'')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('class','graph')
  svg.setAttribute('role','group')
  svg.setAttribute('aria-label',stat+'及占比')
  stage.append(svg)
  const left=78,right=55,W=Math.max(stage.clientWidth,Math.min(shown.length,6)*80+left+right,shown.length*48+left+right)
  const step=(W-left-right)/shown.length,bar=Math.min(65,step*.54),base=205
  svg.style.width=W+'px'
  svg.setAttribute('viewBox','0 0 '+W+' 310')
  function add(type,attrs,text,parent=svg){
   const el=document.createElementNS(svg.namespaceURI,type)
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v)
   if(text!=null)el.textContent=text
   parent.append(el)
   return el
  }
  const max=Math.ceil(Math.max(1,shown[0].value)/4)*4
  const limit=total?Math.min(1,Math.ceil(shown[0].value/total*20)/20):1
  for(let i=0;i<=4;i++){
   const y=base-i*40
   add('line',{x1:left,x2:W-right,y1:y,y2:y,stroke:'#dce5ec','stroke-dasharray':i?'4 4':'none'})
   const v=i*max/4
   add('text',{x:left-8,y:y+4,'text-anchor':'end'},v>=100000?(metric==='revenue'?'$':'')+(v/(metric==='revenue'?100000:1000)).toFixed(1)+'k':format(v))
   add('text',{x:W-right+7,y:y+4},total?percent(limit*i/4):'—')
  }
  const dots=[],buttons=[]
  const select=i=>{
   const g=shown[i]
   buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
   info.textContent=g.label+'　'+label[metric]+' '+format(g.value)+'　占比 '+percent(total?g.value/total:null)+(dated?'　新品贡献 '+format(g.young):'')+'　·　'+g.ids.join('、')
  }
  shown.forEach((g,i)=>{
   const x=left+(i+.5)*step,h=g.value*160/max,newH=g.young*160/max,txt=g.label+' · '+format(g.value)+' · '+percent(total?g.value/total:null)
   const button=add('g',{tabindex:0,role:'button','aria-label':txt})
   buttons.push(button)
   add('title',{},txt,button)
   add('rect',{x:x-step/2,y:6,width:step,height:240,fill:'transparent',class:'shade'},null,button)
   add('rect',{x:x-bar/2,y:base-h+newH,width:bar,height:h-newH,fill:'#ffae31'},null,button)
   if(newH)add('rect',{x:x-bar/2,y:base-h,width:bar,height:newH,fill:'#989de9'},null,button)
   if(g.newCount)add('text',{x,y:base-h-23,'text-anchor':'middle',style:'fill:#777cd3'},'▼',button)
   if(metric!=='revenue'||step>=84)add('text',{x,y:base-h-8,'text-anchor':'middle'},format(g.value),button)
   add('text',{transform:'translate('+x+' 224) rotate(-40)','text-anchor':'end'},g.label.length>12?g.label.slice(0,11)+'…':g.label,button)
   if(total)dots.push([x,base-160*g.value/total/limit])
   button.onclick=button.onfocus=button.onmouseenter=()=>select(i)
   button.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();select(i)}}
  })
  if(dots.length){
   add('polyline',{points:dots.map(d=>d.join(',')).join(' '),fill:'none',stroke:'#48a449','stroke-width':2,'pointer-events':'none'})
   for(const [cx,cy] of dots)add('circle',{cx,cy,r:3.5,fill:'white',stroke:'#48a449','stroke-width':1.8,'pointer-events':'none'})
  }
  select(0)
 }
 let width=0
 new ResizeObserver(()=>{if(root.clientWidth!==width){width=root.clientWidth;render()}}).observe(root)
 render()
}
