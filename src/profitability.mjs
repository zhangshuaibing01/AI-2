import {icAll,icParse} from './integration_core.mjs'
import {dailyDates} from './p02_diagnosis.mjs'
import {questionData} from './operating_questions.mjs'

const money=x=>Number.isFinite(x)?x.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}):'—'
const usd=x=>x?.verified===true&&x.currency==='USD'&&Number.isFinite(x.value)?x.value:null
const offset=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10)

export function profitPeriods(records,a,until){
 const periods=new Map()
 for(const r of records){
  const s=icParse(r.scope_json,null),p=icParse(r.payload_json,null)
  if(!s||s.admission_id!==a.id||Number(s.generation)!==a.generation||s.connection_id!==a.connection_id||
     String(s.store_id)!==String(a.store_id)||String(s.customer_id)!==String(a.customer_id)||s.asin!==a.asin||
     (s.sku!=null&&s.sku!==a.sku)||p?.advertising?.currency!=='USD'||!p.operating||!Object.keys(p.operating).length)continue
  const start=r.period_start,end=r.period_end,key=start+'/'+end
  const days=dailyDates({start,end}).length
  if(!days||end>until||periods.has(key))continue
  const {profit,revenue,units,ad_spend}=p.operating
  const kind=profit?.field==='gross_profit'?'毛利':profit?.field==='net_profit'?'净利润':null
  const value=kind?usd(profit):null,sales=usd(revenue)
  const count=units?.verified===true&&Number.isSafeInteger(units.value)&&units.value>=0?units.value:null
  periods.set(key,{start,end,days,kind,value,sales,count,ads:usd(ad_spend),
   margin:value!==null&&sales>0?100*value/sales:null,per:value!==null&&count>0?value/count:null})
 }
 return [...periods.values()].sort((a,b)=>b.end.localeCompare(a.end)||a.days-b.days).map(x=>{
  const prev=periods.get(offset(x.start,-x.days)+'/'+offset(x.start,-1))
  const delta=prev?.kind===x.kind&&prev.value!==null&&x.value!==null?x.value-prev.value:null
  return {...x,delta}
 })
}

export async function profitPanel({db,owner,a,evidenceIds,selected,q,urlFor,report,prose}){
 const records=evidenceIds.length?await icAll(db,`SELECT scope_json,payload_json,period_start,period_end
 FROM mcp_permanent_history WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))
 AND source='lingxing' AND dataset IN ('conversion','conversion_prior') ORDER BY acquired_at DESC,id DESC`,owner,JSON.stringify(evidenceIds)):[]
 const rows=profitPeriods(records,a,selected.period_end)
 const answer=questionData(report.sections).answers.get('13')
 const key=x=>x.start+'_'+x.end
 const row=rows.find(x=>key(x)===q.get('period'))||rows.find(x=>x.end===rows[0].end&&x.days===30)||rows[0]
 const card=(title,v)=>'<div><span>'+title+'</span><strong>'+v+'</strong></div>'
 const details=row?`<nav aria-label="盈利统计周期">${rows.map(x=>'<a '+(x===row?'aria-current="true" ':'')+'href="'+urlFor(36)+'&amp;period='+key(x)+'#profit">'+x.start+' 至 '+x.end+' · '+x.days+' 天</a>').join('')}</nav>
 <div class="pf-grid">${card(row.kind||'利润',money(row.value))}${card((row.kind||'利润')+'率',row.margin===null?'—':money(row.margin)+'%')}${card('单件'+(row.kind||'利润'),money(row.per))}${card('销售额',money(row.sales))}${card('销量（件）',row.count??'—')}${card('广告花费',money(row.ads))}</div>
 <p>${row.value===null?'利润字段尚未核验，暂无法判断盈亏。':(row.value<0?'本期亏损':row.value>0?'本期盈利':'本期持平')+' · '+(row.delta===null?'缺少同口径前期数据':row.kind+'较前 '+row.days+' 天'+(row.delta===0?'持平':(row.delta>0?'增加 ':'减少 ')+money(Math.abs(row.delta))+' USD'))}</p>`:
 '<p>本报告暂无可展示的领星经营指标。请在下次分析中核验销售额、销量和毛利或净利润。</p>'
 return `<style>
 #profit{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
 #profit nav{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}
 #profit nav a{display:flex;align-items:center;min-height:44px;border-radius:9px;padding:6px 12px;background:#edf5f6;color:#165961}
 #profit nav a[aria-current]{background:#086964;color:white}
 .pf-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:10px}
 .pf-grid>div{padding:16px;background:#f3f7fa;border-radius:12px;color:#455a70}
 .pf-grid strong{display:block;color:#142f4b;font-size:23px}
 .pf-grid>div:first-child{background:#def3ee}
 </style><section id="profit"><div class="ba-head"><h2>盈利概览</h2><span>领星 · 店铺 ASIN 汇总 · USD</span></div>
 ${details}${answer?'<h3>报告结论</h3>'+prose(answer):''}
 <details><summary>计算口径与数据范围</summary><p>仅展示所选报告引用的已核验指标。同一 ASIN 下多个 SKU 合并统计。利润率＝利润 ÷ 销售额，单件利润＝利润 ÷ 销量。分母非正或数据缺失显示「—」。广告花费仅供对照，不重复扣减。</p></details></section>`
}
