import {stockDefaults} from './intake.mjs'
import {icOne,icParse} from './integration_core.mjs'
import {selectedAdmission} from './p02_diagnosis.mjs'
import {refreshMcpProfile} from './profile_mcp.mjs'
import {amazonRefresh} from './chatgpt_bridge.mjs'

const count=x=>Number.isSafeInteger(x)&&x>=0?x:null
const date=(day,offset)=>new Date(Date.parse(day)+86400000*offset).toISOString().slice(0,10)
const pacific=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'})
const isAmazon=a=>String(a.store_id).startsWith('amazon:')

export async function updateInventory({db,owner,a,master,service}){
 const scope={customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,connectionName:a.connection_name,asin:a.asin,sku:a.sku}
 try{
  const active=await selectedAdmission(db,owner,scope)
  if(active?.id!==a.id||active.generation!==a.generation)return 'failed'
  if(!isAmazon(a)){
   const r=await refreshMcpProfile({db,owner,master,scope,inventoryOnly:true,listingOnly:true})
   return !r.ok?'failed':count(r.snapshot.listing.fba_available)===null||count(r.snapshot.listing.sales30)===null||count(r.snapshot.listing.sales7)===null?'partial':'ok'
  }
  if(owner!==1)return 'failed'
  const today=pacific(Date.now()),start=date(today,-30),end=date(today,-1)
  const read=operation=>amazonRefresh(db,{AMAZON:service},{selectedAdmission},a,scope,{operation,request_id:crypto.randomUUID(),start,end})
  const stock=await read('inventory')
  if(!stock?.data)return 'failed'
  if(!stock.complete||stock.data.rows?.length!==1||count(stock.data.rows[0]?.fulfillable)===null)return 'partial'
  const sales=await read('daily_sales').catch(()=>null)
  return sales?.complete?'ok':'partial'
 }catch{return 'failed'}
}

export function stockFacts(payload,amazon,sales,end){
 if(!amazon)return [payload.fba_available,payload.inbound_working,payload.inbound_shipped,payload.inbound_receiving,payload.reserved,payload.unfulfillable,payload.sales7,payload.sales30].map(count)
 const row=payload.complete===true&&payload.rows?.length===1?payload.rows[0]:null
 const units=n=>{
  if(!sales?.complete||sales.granularity!=='Day'||!Array.isArray(sales.rows))return null
  let total=0
  for(let i=0;i<n;i++){
   const day=date(end,-i),matches=sales.rows.filter(x=>x?.start===day)
   if(matches.length!==1||matches[0].endExclusive!==date(day,1)||count(matches[0].units)===null)return null
   total+=matches[0].units
  }
  return total
 }
 return [row?.fulfillable,row?.inboundWorking,row?.inboundShipped,row?.inboundReceiving,row?.reserved,row?.unfulfillable,units(7),units(30)].map(count)
}

async function latest(db,owner,a,amazon){
 if(!amazon){
  const row=await icOne(db,'SELECT listing_at AS at,listing_json AS body FROM w05_mcp_snapshots WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?',owner,a.connection_id,a.customer_id,a.store_id,a.marketplace_id,a.asin,a.sku)
  return {at:row?.at,facts:stockFacts(icParse(row?.body,{})||{},false)}
 }
 const sql=`SELECT acquired_at AS at,payload_json AS body FROM mcp_permanent_history WHERE owner_id=? AND dataset=?
 AND json_extract(scope_json,'$.admission_id')=? AND json_extract(scope_json,'$.generation')=?
 AND json_extract(scope_json,'$.connection_id')=? AND json_extract(scope_json,'$.store_id')=?
 AND json_extract(scope_json,'$.asin')=? AND json_extract(scope_json,'$.sku')=?`
 const read=(dataset,filter='',...args)=>icOne(db,sql+filter+' ORDER BY id DESC LIMIT 1',owner,dataset,a.id,a.generation,a.connection_id,a.store_id,a.asin,a.sku,...args)
 const row=await read('amazon_inventory')
 if(!row)return {}
 const end=date(pacific(row.at*1000),-1)
 const sales=await read('amazon_order_metrics',' AND period_start=? AND period_end=? AND acquired_at>=?',date(end,-29),end,row.at)
 return {at:row.at,end,facts:stockFacts(icParse(row.body,{})||{},true,icParse(sales?.body),end)}
}

export function forecast(stock,rate,lead,safe){
 const days=rate>0&&stock!==null?stock/rate:null
 const target=rate===null?null:Math.ceil((lead+safe)*rate-1e-9)
 const gap=target===null||stock===null?null:Math.max(0,target-stock)
 const status=stock===null?'可售量缺失':stock===0?'已无可售库存':rate===null?'缺少日销':rate===0?'零销量，核查积压':days<=lead?'到货前有断货风险':gap>0?'低于安全库存目标':days>Math.max(90,2*(lead+safe))?'覆盖偏长，核查积压':'库存覆盖充足'
 return {days,target,gap,status}
}

function planner(stock,s7,s30,forecast,scales){
 const root=document.getElementById('stock-health'),form=root.querySelector('form')
 form.addEventListener('submit',()=>{const b=form.querySelector('button');b.disabled=true;b.textContent='更新中…'})
 const input=k=>root.querySelector('#stock-'+k)
 if(!input('rate'))return
 const out=root.querySelector('output')
 function draw(){
  const [rate,lead,safe]=['rate','lead','safe'].map(input)
  if([rate,lead,safe].some(x=>!x.validity.valid)){out.textContent='请核对日销和天数，天数需为非负整数。';return}
  const r=rate.value===''?s30!==null?s30/30:s7!==null?s7/7:null:rate.valueAsNumber
  const calc=f=>forecast(stock,r===null?null:r*f,+lead.value,+safe.value)
  const f=calc(1)
  const fmt=(x,u)=>x===null?'—':x.toLocaleString('zh-CN',{maximumFractionDigits:2})+u
  out.innerHTML='<strong>'+f.status+'</strong>　可售 '+fmt(f.days,' 天')+'　补货缺口 '+fmt(f.gap,' 件')+
   '<div class="stock-grid">'+['需求下降 30%','基准需求','需求上涨 30%'].map((name,i)=>{
    const scale=scales[i],v=calc(scale)
    return '<div>'+name+'<b>'+fmt(v.gap,' 件')+'</b>目标 '+fmt(v.target,' 件')+' · 可售 '+fmt(v.days,' 天')+'</div>'
   }).join('')+'</div>'
 }
 root.addEventListener('input',draw)
 draw()
}

export async function inventoryPanel({db,owner,a,nonce,e,stamp,urlFor,q}){
 const amazon=isAmazon(a),{at,end,facts=[]}=await latest(db,owner,a,amazon)
 const [stock,,,,,,s7,s30]=facts
 const msg=new Map([['failed','更新失败，请检查连接和 SKU 授权。下方仅展示此前记录。'],['partial','部分数据未取得，请核对可售量和销量。'],['ok','库存已更新。']]).get(q.get('stock'))
 const baseline=s30!=null?s30/30:s7!=null?s7/7:null
 const cards=['FBA 可售','待发货','已发在途','接收中','预留','不可售','近 7 天销量','近 30 天销量']
 return `<section id="stock-health">
 <style>
 #stock-health{font-variant-numeric:tabular-nums}
 #stock-health .stock-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:12px;margin:16px 0}
 #stock-health dl.stock-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
 #stock-health .stock-grid>div{padding:15px;background:#f3f7fb;border-radius:12px;color:#475d74;overflow-wrap:anywhere}
 #stock-health .stock-grid>div:first-child{background:#e6f6f2;color:#075e56}
 #stock-health dd,#stock-health b{display:block;color:#142e4a;font-size:21px;font-weight:650;margin:6px 0 0}
 #stock-health input{display:block;width:100%;min-height:44px;margin-top:6px;font-size:16px}
 #stock-health output{display:block;margin-top:18px}#stock-health strong{color:#0f365b;font-size:19px}
 @media(max-width:850px){#stock-health dl.stock-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
 </style>
 <div class="ba-head"><h2>FBA 库存</h2><form method="post" action="${urlFor(35)}"><input type="hidden" name="op" value="stockUpdate"><button>手动更新</button></form></div>
 ${msg?'<p role="status">'+msg+'</p>':''}
 <small>${amazon?'亚马逊 SP-API':'领星 MCP'} · ${at?'采集于 '+e(stamp(at))+' 北京时间'+(Date.now()/1000-at>86400?' · 已超过 24 小时，建议更新':''):'尚未采集，请点击手动更新获取库存和销量。'}</small>
 ${at?`<dl class="stock-grid">${cards.map((label,i)=>'<div><dt>'+label+'</dt><dd>'+(facts[i]==null?'—':facts[i].toLocaleString('zh-CN')+' 件')+'</dd></div>').join('')}</dl>
 <small>— 表示数据缺失或无法唯一核对。${end?'销量截至美国太平洋时间 '+e(end)+'。':'销量采用领星采集时的滚动周期。'}</small>
 <h2>补货测算</h2>
 <div class="stock-grid"><label>预测日销（件）<input id="stock-rate" type="number" min="0" max="10000000" step="any" placeholder="${baseline===null?'请输入日销':baseline.toFixed(2)+' · 近 '+(s30!==null?30:7)+' 天均值'}"></label>
 <label>补货周期（天）<input id="stock-lead" type="number" required min="0" max="730" value="${stockDefaults.lead}"></label>
 <label>安全天数（天）<input id="stock-safe" type="number" required min="0" max="365" value="${stockDefaults.safe}"></label></div>
 <output aria-live="polite"></output>
 <small>缺口为覆盖补货周期和安全天数所需件数减去当前可售，最低为 0。请扣除能及时上架的在途量后再下单。覆盖超过 90 天且超过目标天数的两倍时提示积压。起订量与整箱数为可选项，不影响接入测算。参数仅用于本次试算。</small>`:''}
 <script nonce="${nonce}">(${planner.toString()})(${JSON.stringify(stock??null)},${JSON.stringify(s7??null)},${JSON.stringify(s30??null)},${forecast.toString()},${JSON.stringify(stockDefaults.scales)})</script></section>`
}
