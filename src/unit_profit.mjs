import {icOne,icParse} from './integration_core.mjs'

// Percentages are entered as points. Empty inputs stay unknown, including zero-cost items.
const fields={
 purchase:['产品采购价','¥'],freight:['头程费用','¥'],packing:['另计包装费','¥',0],fx:['汇率（1 美元兑人民币）','¥'],
 sale:['售价','$'],competitor:['竞品价格（选填）','$'],commission:['佣金率','%',15],
 delivery:['尾程配送费','$'],returns:['退货率','%',3],promotion:['推广花费','$'],
 storage:['仓储费','$'],extra:['其他费用','$',0],
 wSale:['WOOT 售价','$'],wBuy:['预计 WOOT 采购价','$'],discount:['让利比例','%',5],wAds:['WOOT 广告费率','%',10]
}
const item='unit-profit'
const key='owner_id=? AND admission_id=? AND generation=? AND sku=? AND item=?'

// Shared by the worker and the nonce-authorized preview. Round only for display.
export function estimate(x){
 const ready=(...v)=>v.every(Number.isFinite)
 const convert=v=>ready(v,x.fx)&&x.fx>0?v/x.fx:null
 const rate=(v,r)=>ready(v,r)?v*r/100:null
 const sum=(...v)=>ready(...v)?v.reduce((a,b)=>a+b,0):null
 const subtract=(a,b)=>ready(a,b)?a-b:null
 const percent=(v,d)=>ready(v,d)&&d>0?v/d*100:null
 const purchaseUSD=convert(x.purchase),freightUSD=convert(x.freight)
 const commissionUSD=rate(x.sale,x.commission),refund=rate(x.sale,x.returns)
 const base=sum(purchaseUSD,freightUSD,convert(x.packing),refund,x.extra)
 const beforeAds=sum(base,commissionUSD,x.delivery,x.storage)
 const total=sum(beforeAds,x.promotion)
 const raw=subtract(x.sale,total)
 const profit=raw!==null&&Math.abs(raw)<1e-9?0:raw
 const margin=percent(profit,x.sale)
 const headroom=subtract(x.sale,beforeAds)
 const breakRate=ready(x.returns,x.commission)?1-(x.returns+x.commission)/100:null
 const fixed=sum(purchaseUSD,freightUSD,convert(x.packing),x.extra,x.delivery,x.storage,x.promotion)
 const gap=subtract(x.sale,x.wSale)
 const allowance=gap===null?null:rate(Math.max(0,gap),x.discount)
 const wAdCost=rate(x.wSale,x.wAds)
 const wProfit=subtract(x.wBuy,sum(base,allowance,wAdCost))
 return {purchaseUSD,freightUSD,commissionUSD,refund,total,profit,margin,
  breakPrice:breakRate>0&&fixed!==null?fixed/breakRate:null,
  acos:percent(headroom,x.sale),remaining:margin,roi:profit>0?x.sale/profit:null,
  diff:subtract(x.sale,x.competitor),base,allowance,wAdCost,wProfit,wMargin:percent(wProfit,x.wBuy)}
}

function format(v,unit){
 if(!Number.isFinite(v))return '—'
 return (unit==='$'?'$':'')+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+(unit==='$'?'':unit)
}

export async function saveUnitProfit({db,owner,selected,scopeSql,form,reply,redirect,href}){
 const sku=form.get('sku'),rev=Number(form.get('revision'))
 if(!sku||!form.get('revision')||!Number.isSafeInteger(rev)||rev<0||rev>=Number.MAX_SAFE_INTEGER||form.get('admission')!==selected.id)
  return reply('商品或记录版本无效，请返回商品档案刷新。',409)
 const inputs={}
 for(const [k,[label,unit]] of Object.entries(fields)){
  const raw=form.get(k)?.trim()
  if(!raw){inputs[k]=null;continue}
  const n=Number(raw)
  if(!/^\d{1,8}(?:\.\d{1,6})?$|^\.\d{1,6}$/.test(raw)||n>limit(unit)||n<minimum(k))
   return reply('请返回检查「'+label+'」的金额或比例，最多保留六位小数。',400)
  inputs[k]=n
 }
 if(!Object.values(inputs).some(Number.isFinite))return reply('请至少填写一项数据。',400)
 const result=estimate(inputs)
 const payload=JSON.stringify({kind:'unit-profit',title:'利润计算 · '+(result.profit===null?'待补全':'单件毛利润 '+format(result.profit,'$')),source:'商品档案手填',asin:selected.asin,formula:1,inputs,result})
 const saved=await db.prepare(`INSERT OR IGNORE INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload)
 SELECT a.owner_id,a.id,a.generation,?,?,?,? ${scopeSql}
 AND a.owner_id=? AND a.id=? AND a.generation=? AND a.asin=?
 AND EXISTS(SELECT 1 FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND k.asin=a.asin AND k.sku=?)
 AND ?=COALESCE((SELECT MAX(revision) FROM ops_journal WHERE ${key}),0)`)
 .bind(sku,item,rev+1,payload,owner,selected.id,selected.generation,selected.asin,sku,rev,owner,selected.id,selected.generation,sku,item).run()
 if(!saved.meta.changes)return reply('SKU、准入或利润表版本已变化，未保存。请返回并刷新后重试。',409)
 return redirect(href({profitSku:sku,profitSaved:rev+1})+'#unit-profit')
}

const limit=unit=>unit==='%'?100:99999999
const minimum=k=>['sale','fx','wSale','wBuy'].includes(k)?0.000001:0
function preview(calc,display){
 const panel=document.getElementById('unit-profit'),form=panel.querySelector('form')
 const controls=[...form.querySelectorAll('input[type=number]')]
 const message=panel.querySelector('[data-message]')
 function update(){
  const x=Object.fromEntries(controls.map(el=>[el.name,el.validity.valid&&el.value!==''?el.valueAsNumber:null]))
  const r=calc(x)
  for(const el of panel.querySelectorAll('[data-result]')){
   const v=r[el.dataset.result]
   el.textContent=display(v,el.dataset.unit)
   el.classList.toggle('loss',v<0)
  }
  const bad=controls.find(el=>!el.validity.valid)
  message.textContent=bad?'请检查输入范围和小数位数。':r.profit===null?'尚未保存 · 请补齐费用，无费用填 0。':'尚未保存 · '+(r.profit<0?'预计每件亏损 ':r.profit>0?'预计每件盈利 ':'预计持平 ')+display(Math.abs(r.profit),'$')
 }
 const warn=e=>{e.preventDefault();e.returnValue=true}
 form.addEventListener('input',()=>{update();window.addEventListener('beforeunload',warn)})
 form.addEventListener('submit',()=>{window.removeEventListener('beforeunload',warn);message.textContent='正在保存…'})
}

const css=`<style>
#unit-profit{container-type:inline-size;scroll-margin-top:16px;font-variant-numeric:tabular-nums}
#unit-profit form{margin:0;display:block}
#unit-profit .up-head,#unit-profit .up-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
#unit-profit .up-head a{display:inline-flex;align-items:center;min-height:44px;padding:6px 12px;background:#edf3f7;border-radius:8px;max-width:100%}
#unit-profit .up-head a[aria-current]{background:#173d55;color:#fff}
#unit-profit .up-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:#dce6eb;border:1px solid #dce6eb;border-radius:10px;overflow:hidden;margin:14px 0}
#unit-profit .up-grid>div{padding:10px 12px;background:#f6f9fb}
#unit-profit dt{font-size:14px;color:#405d70}
#unit-profit dd{margin:2px 0 0;color:#163950;font-size:18px;font-weight:650}
#unit-profit .up-grid .gain{background:#e4f6ef}
#unit-profit .gain dd{color:#076456;font-size:21px}
#unit-profit dd.loss{color:#aa3131}
#unit-profit table{border-collapse:collapse;width:100%;table-layout:fixed;margin:12px 0}
#unit-profit th,#unit-profit td{padding:10px;text-align:left;border-bottom:1px solid #e2e9ef;vertical-align:top;white-space:normal}
#unit-profit th{background:#1b3e55;color:#fff;font-weight:550}
#unit-profit th:first-child{border-radius:8px 0 0 8px}
#unit-profit th:last-child{border-radius:0 8px 8px 0}
#unit-profit label{display:block;color:#274257;font-size:15px;margin:0 0 6px}
#unit-profit .up-input{display:flex;align-items:center;gap:6px;border-radius:7px;border:1px solid #d9b990;padding:0 9px;background:#fffbf3;color:#775426}
#unit-profit input[type=number]{background:transparent;border:0;border-radius:5px;color:#172f41;text-align:right;min-width:0;width:100%;min-height:44px;padding:6px 0}
#unit-profit summary{cursor:pointer;font-weight:650;color:#17475b;min-height:44px;padding:10px 0}
#unit-profit details{border-top:1px solid #dde8ed}
#unit-profit .up-foot{margin-top:12px;border-top:1px solid #dde8ed;padding-top:16px}
#unit-profit .up-foot button{min-height:44px;max-width:100%}
@container(min-width:651px){#unit-profit details .up-grid{grid-template-columns:repeat(5,minmax(0,1fr))}}
@container(max-width:650px){#unit-profit .up-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#unit-profit details .up-grid>div:last-child{grid-column:1/-1}#unit-profit table,#unit-profit tbody,#unit-profit tr,#unit-profit td{display:block;width:100%}#unit-profit thead{display:none}#unit-profit td:empty{display:none}#unit-profit td{padding:8px 0}#unit-profit .up-foot button{width:100%}}
@container(max-width:300px){#unit-profit .up-grid{grid-template-columns:minmax(0,1fr)}}
</style>`

export async function unitProfit({db,owner,selected,ownSkus,href,q,nonce,E,stamp}){
 const skuRow=q.has('profitSku')?ownSkus.find(s=>s.sku===q.get('profitSku')):ownSkus[0]
 const start=css+'<section id="unit-profit" data-block="W06"><div class="up-head"><h2>利润计算</h2><small>单件试算 · 美元 USD</small></div>'
 if(!skuRow&&ownSkus.length)return start+'<p>所选 SKU 已变更。<a href="'+E(href()+'#unit-profit')+'">重新选择 SKU</a></p></section>'
 if(!skuRow)return start+'<p>暂无 SKU，请先在商品准入中同步商品。</p></section>'
 const {sku,fnsku}=skuRow
 const row=await icOne(db,'SELECT revision,payload,created_at FROM ops_journal WHERE '+key+' ORDER BY revision DESC LIMIT 1',owner,selected.id,selected.generation,sku,item)
 const data=icParse(row?.payload,{})?.inputs||Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v[2]??null]))
 const results=estimate(data)
 const cell=k=>{
  const [label,unit]=fields[k]
  return `<td><label for="up-${k}">${label}</label><div class="up-input"><span>${unit}</span><input type="number" inputmode="decimal" id="up-${k}" name="${k}" step="0.000001" min="${minimum(k)}" max="${limit(unit)}" value="${E(data[k]??'')}" placeholder="待填"></div></td>`
 }
 const table=(headers,rows)=>`<table><thead><tr>${headers.map(t=>'<th scope="col">'+t+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(cell).join('')+'</tr>').join('')}</tbody></table>`
 const grid=entries=>'<dl class="up-grid">'+entries.map(([k,label,u='$',highlight=false])=>`<div class="${highlight?'gain':''}"><dt>${label}</dt><dd data-result="${k}" data-unit="${u}" class="${results[k]<0?'loss':''}">${format(results[k],u)}</dd></div>`).join('')+'</dl>'
 const saved=row?.revision&&String(row.revision)===q.get('profitSaved')
 return start+`
 ${ownSkus.length>1?'<nav class="up-head" aria-label="利润计算 SKU">'+ownSkus.map(s=>'<a '+(s.sku===sku?'aria-current="page" ':'')+'href="'+E(href({profitSku:s.sku})+'#unit-profit')+'">'+E(s.sku)+'</a>').join('')+'</nav>':''}
 <p>${E(selected.asin)} · SKU ${E(sku)} · FNSKU ${E(fnsku||'待同步')}</p>
 <small>${row?.revision?'第 '+row.revision+' 版 · '+stamp(row.created_at)+' 北京时间':'首次填写 · 请核对预填费率'} · <a href="${E(href({dossier:'operations'})+'#dossier')}">查看历史记录</a></small>
 <form method="post" action="${E(href())}">
 <input type="hidden" name="kind" value="unit-profit"><input type="hidden" name="op" value="save"><input type="hidden" name="generation" value="${selected.generation}"><input type="hidden" name="admission" value="${E(selected.id)}"><input type="hidden" name="sku" value="${E(sku)}"><input type="hidden" name="revision" value="${row?.revision||0}">
 ${grid([['total','单件总成本'],['profit','单件毛利润','$',true],['margin','利润率','%',true],['breakPrice','保本售价']])}
 <p>按每件填写浅黄色输入框。无费用填 0，留空可先保存，缺项时不估算利润。</p>
 ${table(['采购与换算','销售与费率','履约与推广'],[['purchase','sale','delivery'],['freight','commission','promotion'],['fx','returns','storage'],['packing','competitor','extra']])}
 ${grid([['purchaseUSD','采购成本'],['freightUSD','头程费用'],['commissionUSD','佣金'],['refund','退货预留'],['diff','售价减竞品价'],['acos','保本 ACOS','%'],['remaining','追加 ACOS 分界线','%'],['roi','追加 ROI 分界线',' 倍']])}
 <details${data.wSale!=null||data.wBuy!=null?' open':''}><summary>WOOT 利润试算（选填）</summary>
 <p>预计采购价按让利前的每件结算额填写。此处不再扣除常规佣金、尾程、仓储和推广费。</p>
 ${table(['WOOT 定价','费率'],[['wSale','discount'],['wBuy','wAds']])}
 ${grid([['base','报 WOOT 成本'],['allowance','让利金额'],['wAdCost','WOOT 广告费'],['wProfit','WOOT 利润','$',true],['wMargin','WOOT 利润率','%',true]])}
 <p>报 WOOT 成本含采购、头程、包装、常规退货预留和其他费用。让利按常规售价高于 WOOT 售价的差额乘让利比例估算。广告费按 WOOT 售价计。利润率以预计采购价为分母。</p></details>
 <details><summary>计算公式与填表说明</summary>
 <p>采购、头程与另计包装费各自除以汇率。头程已含包装时，另计包装费填 0。佣金、退货预留分别按售价乘费率。总成本含以上五项及尾程、推广、仓储和其他费用。毛利润为售价减总成本，利润率为毛利润除以售价。竞品价仅供对照。</p>
 <p>保本售价＝固定单件费用（含推广）÷（1 − 佣金率 − 退货率）。保本 ACOS＝推广前利润 ÷ 售价。按每单对应一件测算。负值表示不投广告也亏损。</p>
 <p>按参考表，追加 ACOS 分界线＝已扣推广后的利润率，追加 ROI 分界线＝售价 ÷ 毛利润。毛利润非正时没有追加投放空间，倍数显示「—」。采用未舍入金额计算，结果保留两位小数。</p></details>
 <div class="up-foot"><p data-message role="status">${saved?'已保存本版试算。':results.profit===null?'补齐费用后实时计算。':'已载入上次保存的试算。'}</p><button>保存利润表</button></div>
 </form></section><script nonce="${E(nonce)}">(${preview})(${estimate},${format})</script>`
}
