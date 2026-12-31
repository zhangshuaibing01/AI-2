import {visualFrame,reportView} from './visual_ui.mjs'
import {topics} from './visual_model.mjs'
import {databasePanel} from './database.mjs'
import {sheetPanel} from './sheet_ui.mjs';
import {keywordCompetition} from './keyword_competition.mjs'
import {profitPanel} from './profitability.mjs'
import {inventoryPanel,updateInventory} from './inventory_health.mjs'
import {adPanel} from './ad_panel.mjs'
import {keywordPerformance} from './keyword_performance.mjs'
import {salesPanel} from './sales.mjs'
import {purchaseSnapshots} from './purchase_snapshots.mjs'
import {competition} from './market_competition.mjs'
import {searchSeries} from './search_totals.mjs'
import {filterApplicable} from './keyword_scope.mjs'
import {loadParentKeywords} from './p05_parent_keywords.mjs'
import {familyTable,familyMembers,roleTitle} from './family_roles.mjs'
import {questionTable,answerTitle,productContent} from './operating_questions.mjs'
import {refreshPeriodTraffic} from './p02_period_traffic.mjs'
import {perfWindows} from './p02_diagnosis.mjs'
import {trafficPanel} from './traffic.mjs'
import {pendingReports} from './stage_plan.mjs'
import {parsePlan,planTitle,planBody,planPath} from './stage_plan.mjs'
import {diagnosisInstructions} from "./diagnosis_contract.mjs";
// Report rendering is read-only. Manual role edits use a separate validated journal write.
import {icAll,icOne,icParse} from './integration_core.mjs'
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const stamp=x=>Number(x)>0?new Date(Number(x)*1000).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'未记录'
const fmt=x=>Number(x).toLocaleString('zh-CN')
const id=p=>JSON.stringify([p.id,p.generation,p.sku])
// Independent top-level routes share one immutable, SKU-scoped report.
export const reportPages={
 37:{title:'关键词竞争',ids:[]},
 36:{title:'盈利能力',ids:[13]},
 35:{title:'库存健康',ids:[14]},
 32:{title:'流量结构',ids:[9]},
 34:{title:'关键词表现',ids:[]},
 29:{title:'产品与内容竞争力',ids:[6,7]},
 30:{title:'销量表现',ids:[8]},
 28:{title:'市场竞争',ids:[]},
 27:{title:'父子体运营规则',ids:[]},
 9:{title:'产品经营分析',ids:[1,2,15]},
 10:{title:'运营目标与任务'},
 11:{title:'销量与转化',ids:[8,11]},
 31:{title:'转化能力',ids:[11]},
 22:{title:'流量分析',ids:[9]},
 12:{title:'市场与趋势',ids:[3,4,5]},
 13:{title:'商品竞争力',ids:[6,7]},
 14:{title:'关键词分析',ids:[10]},
 21:{title:'广告表现',ids:[12]},
 15:{title:'利润与库存',ids:[13,14]},
 16:{title:'数据库',ids:[]}
}
function appendixTab(title){
 if(/执行复盘/.test(title))return 9
 if(/库存|情景|压力测试|毛利/.test(title))return 15
 if(/流量结构|流量来源|流量趋势|流量分析|渠道构成|访问来源/.test(title))return 22
 if(/广告|投放|搜索词|竞价|campaign|ad group/i.test(title))return 21
 if(/关键词|词库|词位|自然排名/.test(title))return 14
 if(/竞品|口碑|差评|价格/.test(title))return 13
 if(/转化/.test(title))return 31
 if(/全年|年度|市场/.test(title))return 12
 if(/逐日异常/.test(title))return 11
 if(/流量|会话|访问量|访客/.test(title))return 22
 if(/逐日|异常/.test(title))return 11
 return 16
}
const groups=[
 ['产品与经营定位',[
  ['1','产品身份和父子结构',/父子|父体结构|产品身份|商品身份|产品定位|商品定位/],
  ['2','生命周期',/生命周期|季节阶段/]]],
 ['全年市场与季节',[
  ['3','全年自身销量与利润',/全年.*(?:自身|销量|利润)|年度.*(?:自身|销量|利润)|月度销量/],
  ['4','全年市场趋势与容量',/市场趋势|市场容量|市场需求|市场季节/],
  ['5','竞争与市场份额',/市场份额|市场竞争|竞争格局|竞争与市场|竞品竞争/]]],
 ['商品竞争力',[
  ['6','价格与产品差异',/价格|差异|竞争力|listing|卖点/i],
  ['7','评论与口碑',/评论|口碑|评分|差评|退货/]]],
 ['销售与获客',[
  ['8','销量及异常归因',/销量|销售额|销售表现|下滑归因|异常归因|订单变化/],
  ['9','流量结构',/流量|会话|访问/],
  ['10','关键词需求与排名',/关键词|自然排名|广告排名/],
  ['11','转化能力',/转化/],
  ['12','广告活动、广告组及搜索词',/广告|搜索词|投放/]]],
 ['利润与供应',[
  ['13','利润及投入回收',/利润|毛利|成本|盈利|投入回收/],
  ['14','动态库存与补货',/库存|补货|货件|断货|供应/]]],
 ['经营决策',[
  ['15','突发下滑、退出及恢复',/突发|预案|退出|恢复|经营决策|运营日历|突降/]]]
]
const dimensions=groups.flatMap(x=>x[1])
const cleanTitle=s=>String(s??'').trim().replace(/^[#\s]+/,'')
function findDimension(title){
 const t=cleanTitle(title)
 const numbered=t.match(/^(?:[A-F][\s·｜:：-]*)?(?:第\s*)?(0?[1-9]|1[0-5])(?:\s*[.、．.｜|:：)）-]|\s+)/i)
 if(numbered){
  const target=dimensions.find(x=>x[0]===String(Number(numbered[1])))
  if(target&&target[2].test(t))return target[0]
 }
 const exact=dimensions.find(x=>t.includes(x[1]));if(exact)return exact[0]
 // More specific labels are matched first. Preserve unknown headings in their own section.
 const order=['15','1','2','3','4','5','7','10','11','12','14','13','6','8','9']
 return order.find(n=>dimensions.find(x=>x[0]===n)[2].test(t))||null
}
const css=`<style>
.ba{max-width:1360px;margin:0 auto;display:grid;gap:20px;min-width:0}
.ba h1{font-size:29px;margin:0;line-height:1.35;letter-spacing:-.4px}.ba header{margin:0;gap:16px}.ba h2{font-size:20px;margin:0;line-height:1.45}.ba h3{font-size:16px;margin:0;line-height:1.45}
.ba p{margin:0;color:#526a78}.ba section{margin:0;padding:23px;border:1px solid #dce6eb;box-shadow:0 3px 14px #17384c07;border-radius:14px;min-width:0}
.ba .ba-subtitle{margin-top:5px;font-size:14px}.ba .ba-link,.ba button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:9px 14px;border-radius:8px;font-size:15px;font-weight:550}
.ba .ba-link{border:1px solid #cbdcdf;background:white;color:#245660}.ba .ba-link:hover{background:#e9f6f4}
.ba .ba-select{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:10px;margin:0}
.ba label{display:block;font-size:13px;color:#506976;font-weight:600;margin-bottom:5px}.ba select{width:100%;max-width:100%;min-height:46px;font-size:16px}
.ba .ba-context{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:22px;align-items:start}
.ba .ba-product{border-right:1px solid #e4ebee;padding-right:22px;min-width:0}.ba .ba-asin{color:#0d4257;font-size:22px;font-weight:750;margin:0 0 4px}.ba .ba-product-title{color:#1e3949;font-weight:550;line-height:1.55;font-size:16px;overflow-wrap:anywhere}.ba .ba-identity{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:#526a78;padding:10px 0 14px}
.ba .ba-version-title{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:8px}.ba .ba-status{font-size:13px;color:#09705a;background:#e9f6ec;border-radius:20px;padding:4px 10px;white-space:nowrap;font-weight:600}.ba .ba-status.pending{color:#795620;background:#fff3dc}.ba .ba-status.partial{color:#795620;background:#fff3dc}
.ba .ba-report-date{font-size:16px;font-weight:650;color:#163d51;margin:0 0 5px}.ba .ba-quiet{font-size:13px;color:#526a78}.ba .ba-report-form{margin:14px 0 0}
.ba .ba-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.ba .ba-summary{background:#fff;border-top:4px solid #08766e}.ba .ba-summary-main{font-size:17px;font-weight:550;color:#163c50;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8}
.ba .ba-summary-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:16px;margin-top:18px}.ba .ba-summary-card{background:#f2f7f7;border:1px solid #e0ecea;border-radius:10px;padding:16px;min-width:0}.ba .ba-summary-card h3{color:#16655f;margin-bottom:7px}
.ba .ba-prose{font-size:15px;line-height:1.8;color:#263e4c;min-width:0;overflow-wrap:anywhere}.ba .ba-prose p{color:inherit;white-space:pre-wrap;margin:7px 0}.ba .ba-prose h4{font-size:16px;color:#153e52;margin:15px 0 6px}.ba .ba-prose ul{margin:6px 0;padding-left:21px}.ba .ba-table-scroll{overflow-x:auto;max-width:100%;border:1px solid #dce5e9;border-radius:8px;margin:10px 0}.ba table{border-collapse:collapse;width:100%;font-size:14px;line-height:1.6}.ba th,.ba td{text-align:left;vertical-align:top;padding:9px 11px;border-bottom:1px solid #e4ebee;min-width:85px;overflow-wrap:anywhere}.ba th{background:#eef4f6;color:#244c5f;font-weight:650}.ba td{color:#253d4b}.ba tr:last-child td{border-bottom:0}
.ba .ba-chart-wrap{margin:12px 0 0;min-width:0}.ba .ba-chart-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:7px;align-items:end;padding:12px 0 7px}.ba .ba-chart-col{display:flex;flex-direction:column;align-items:center;justify-content:end;text-align:center;gap:6px;min-width:0;font-size:12px;color:#526a78}.ba .ba-chart-number{font-size:12px;font-weight:650;color:#174f60;min-height:19px;overflow-wrap:anywhere}.ba .ba-track{height:118px;width:100%;max-width:48px;background:#eef3f5;border-radius:5px;display:flex;align-items:end;overflow:hidden}.ba .ba-column{width:100%;height:var(--h);background:linear-gradient(0deg,#0c746c,#50b8a3);border-radius:4px 4px 0 0;min-height:0}.ba .ba-missing{background:repeating-linear-gradient(135deg,#e4e9ed 0 5px,#f7f9fa 5px 10px)}.ba .ba-month-label{font-weight:550;font-size:12px;white-space:nowrap}.ba .ba-chart-year{font-size:14px;font-weight:600;color:#456372;margin:8px 0 0}.ba .ba-chart-foot{position:relative;border-top:1px solid #e4ebee;padding-top:10px;font-size:13px;color:#526a78}
.ba .ba-analysis-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;align-items:start}.ba .ba-group{padding:0;overflow:hidden}.ba .ba-group-title{padding:16px 19px;background:#f8fafb;border-bottom:1px solid #e2ebee;display:flex;justify-content:space-between;align-items:center;gap:10px}.ba .ba-group-title h2{font-size:17px}.ba .ba-count{font-size:13px;color:#526a78;white-space:nowrap}
.ba .ba-dimension{border:0;border-top:1px solid #e5edf0;padding:0;margin:0}.ba .ba-dimension:first-of-type{border-top:0}.ba .ba-dimension:not([open])>.ba-detail{display:none}
.ba .ba-dimension>summary{list-style:none;display:flex;align-items:center;gap:10px;padding:14px 17px;min-height:58px;color:#1b4054;cursor:pointer}.ba .ba-dimension>summary::-webkit-details-marker{display:none}.ba .ba-dimension>summary::before{content:"";width:0;height:0;border-top:5px solid transparent;border-bottom:5px solid transparent;border-left:7px solid #62818d;flex:none}.ba .ba-dimension[open]>summary::before{transform:rotate(90deg)}.ba .ba-dimension>summary:hover{background:#eaf6f4}.ba .ba-dimension>summary:focus-visible{outline-offset:-4px}.ba .ba-row-title{flex:1;min-width:0;font-size:15px;font-weight:650}.ba .ba-preview{display:block;margin-top:4px;white-space:normal;overflow-wrap:anywhere;font-size:13px;line-height:1.6;font-weight:400;color:#526a78}.ba .ba-row-status{font-size:13px;color:#18746e;white-space:nowrap}.ba .ba-row-status.empty{color:#687c87}.ba .ba-detail{padding:0 18px 15px 34px}
.ba .ba-no-report{padding:27px;background:#f8fafb;border:1px dashed #c8d9e0;border-radius:10px;color:#526a78;text-align:center}.ba .ba-no-report h3{color:#183e52;margin-bottom:7px;font-size:19px}.ba .ba-no-report p{font-size:15px}.ba .ba-no-report .ba-link{margin-top:14px}
.ba .ba-gaps{border-left:4px solid #bb8a35}.ba .ba-evidence{border:0;margin:0;padding:0}.ba .ba-evidence>summary{min-height:44px;display:flex;align-items:center;gap:10px;font-weight:600}.ba .ba-evidence-list{display:grid;gap:8px;margin-top:12px}.ba .ba-evidence-row{padding:10px 12px;border:1px solid #dfe8ed;border-radius:8px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:#254b5c;font-size:14px}
@media(max-width:1080px){.ba .ba-context{grid-template-columns:minmax(0,1fr);gap:16px}.ba .ba-product{border-right:0;border-bottom:1px solid #e4ebee;padding:0 0 16px}.ba .ba-chart-grid{grid-template-columns:repeat(6,minmax(0,1fr));row-gap:15px}}
@media(max-width:740px){.ba{gap:14px}.ba section{padding:16px}.ba .ba-analysis-grid,.ba .ba-summary-grid{grid-template-columns:minmax(0,1fr)}.ba .ba-group{padding:0}.ba h1{font-size:25px}.ba .ba-track{height:86px}.ba .ba-select{grid-template-columns:minmax(0,1fr) auto}.ba .ba-detail{padding-left:18px}.ba .ba-chart-grid{gap:4px}}
@media(max-width:380px){.ba .ba-select{grid-template-columns:minmax(0,1fr)}.ba .ba-select button{width:100%}.ba .ba-chart-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.ba .ba-dimension>summary{padding:12px}.ba .ba-row-status{font-size:12px}}
.ba{gap:16px}.ba .product-panel{padding:20px 24px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px 18px;align-items:center;border-top:3px solid #16867a}
.ba .product-label{display:flex;flex-wrap:wrap;gap:12px;align-items:center}.ba .ba-asin{margin:0;letter-spacing:.35px}
.ba .product-panel .ba-product-title,.ba .product-panel dl,.ba .report-strip{grid-column:1/-1}
.ba .product-panel dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:5px 0 0;border-top:1px solid #e0eaee;padding-top:14px}
.ba .product-panel dt{font-size:13px;color:#536a78}.ba .product-panel dd{margin:3px 0 0;font-weight:600;font-size:16px}
.ba .report-strip{display:flex;gap:12px 24px;flex-wrap:wrap;align-items:center;border-top:1px solid #e0eaee;padding-top:12px;margin-top:6px}.ba .report-strip form{margin:0;flex:1 1 330px;min-width:0}
.ba .switch-button{flex:none;display:flex;align-items:center;gap:12px;background:#08766e;color:white;padding:10px 17px;border-radius:8px;min-height:44px;font-weight:600;list-style:none}
.ba .pick>summary::-webkit-details-marker{display:none}.ba .pick .switch-button:after{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}.ba .pick[open] .switch-button:after{transform:translateY(2px) rotate(225deg)}
.ba .pick>summary:hover .switch-button{background:#065d58}.ba .pick-body{grid-column:1/-1;min-width:0;border-radius:10px;padding:14px;background:#f2f7f8}.ba .pick:not([open])>.pick-body{display:none}
.ba .pick form{display:flex;gap:10px;align-items:center;margin:0 0 12px;flex-wrap:wrap}.ba .pick input[type=search]{min-width:0;flex:1 1 140px;font-size:16px;height:44px}
.ba .pick-list{max-height:45vh;overflow:auto;overscroll-behavior:contain}.ba .pick-list details{padding:0}.ba .pick-list summary,.ba .pick-sku{padding:10px 12px;min-height:44px;color:#244957;overflow-wrap:anywhere}
.ba .pick-store>summary{font-weight:650}.ba .pick-family,.ba .pick-child{margin-left:14px}.ba .pick-child strong{font-size:15px}.ba .pick-child small{margin-left:10px}
.ba .pick-sku{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:3px 0 3px 15px;background:white;border-radius:6px}.ba .pick-sku small{flex:none}.ba .pick-sku:hover,.ba .pick-sku[aria-current]{background:#d8eee9;color:#065d58}.ba .pick-sku[aria-current] small{color:#065d58;font-weight:650}
.ba .pending-report{display:grid;gap:18px}.ba .pending-report h2{margin-bottom:5px}.ba .outline{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.ba .outline>div{padding:16px;background:#f5f8fa;border-radius:10px}.ba .outline h3{color:#12665e;margin-bottom:8px}.ba .outline p{font-size:15px;line-height:1.85;color:#385363}
.ba .ba-group-title{background:#edf5f5}.ba .ba-group-title h2{color:#155656}.ba .ba-summary{border-top:1px solid #dce6eb}.ba .ba-analysis-grid{align-items:stretch}
@media(max-width:1100px){.ba .outline{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.ba .product-panel{padding:15px;gap:12px 6px}.ba .product-panel dl,.ba .outline{grid-template-columns:minmax(0,1fr)}.ba .product-panel dl>div{display:grid;grid-template-columns:78px minmax(0,1fr);align-items:baseline}.ba .product-panel dd{margin:0;font-size:15px}.ba .product-panel dl{gap:8px}.ba .switch-button{padding:10px;gap:8px}.ba .ba-asin{font-size:18px}.ba .pick-body{padding:8px}.ba .pick-family,.ba .pick-child,.ba .pick-sku{margin-left:4px}.ba .product-label{gap:5px}.ba .pick-list summary,.ba .pick-sku{padding:10px 6px}}
.ba .product-panel{grid-template-columns:minmax(0,1fr)}.ba .pick{display:block;min-width:0;margin:0;border:0;padding:0}.ba .pick>summary{display:flex;justify-content:space-between;align-items:center;gap:8px;list-style:none;min-height:44px}.ba .pick-body{margin-top:14px}
.ba .launch{border-top:1px solid #e0eaee;padding-top:16px;margin-top:6px;min-width:0}.ba .launch>div{display:flex;align-items:center;gap:6px 18px;flex-wrap:wrap}.ba .launch a{display:inline-flex;align-items:center;min-height:44px;font-weight:600}.ba .launch-gpt{background:#08766e;color:white;border-radius:8px;padding:9px 16px}.ba .launch-gpt:hover{background:#065d58}.ba .launch p{margin-top:8px;font-size:13px}.ba .launch details{padding:0;border:0}.ba .launch summary{font-size:14px;min-height:44px;padding:10px 0}.ba .launch textarea{font-size:16px;resize:vertical}.ba .launch [role=status]{margin-left:10px}
.ba .launch .gateway-check{background:#f0f6f7;border-radius:9px;padding:0 14px;margin-bottom:14px}.ba .gateway-check[open]{padding-bottom:12px}.ba .gateway-check summary{font-weight:600;color:#18495b}.ba .gateway-check div{display:flex;gap:12px;flex-wrap:wrap}.ba .gateway-check p{margin:0;overflow-wrap:anywhere}.ba .gateway-check a{font-size:14px}.ba .gateway-check code{user-select:all}
</style>`
// Render only a small escaped subset of Markdown. Older reports retain their full text.
const tableCells=s=>s.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim())
function prose(v){
 if(typeof v!=='string'||!v.trim())return '<p class="ba-quiet">未提供分析结果</p>'
 const lines=v.replace(/\r/g,'').split('\n'),out=[]
 let i=0,buf=[]
 const flush=()=>{if(buf.length){out.push('<p>'+e(buf.join('\n'))+'</p>');buf=[]}}
 while(i<lines.length){
  const l=lines[i],t=l.trim()
  if(t.startsWith('|')&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1])&&lines[i+1].includes('|')){
   flush();const headers=tableCells(t);i+=2;const items=[]
   while(i<lines.length&&lines[i].trim().startsWith('|')){items.push(tableCells(lines[i++]));}
   // If columns differ, keep the exact original rows as readable text rather than dropping cells.
   if(items.every(row=>row.length===headers.length))out.push('<div class="ba-table-scroll" tabindex="0"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+e(x)+'</th>').join('')+'</tr></thead><tbody>'+items.map(row=>'<tr>'+row.map(x=>'<td>'+e(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>')
   else out.push('<p>'+e([t,...items.map(row=>'| '+row.join(' | ')+' |')].join('\n'))+'</p>')
   continue
  }
  if(/^#{1,6}\s+/.test(t)){flush();out.push('<h4>'+e(t.replace(/^#{1,6}\s+/,''))+'</h4>')}
  else if(!t)flush()
  else if(/^[-*•]\s+/.test(t)){flush();const items=[];while(i<lines.length&&/^\s*[-*•]\s+/.test(lines[i]))items.push(lines[i++].replace(/^\s*[-*•]\s+/,''));out.push('<ul>'+items.map(x=>'<li>'+e(x)+'</li>').join('')+'</ul>');continue}
  else buf.push(l)
  i++
 }
 flush();return '<div class="ba-prose">'+out.join('')+'</div>'
}
const concise=v=>typeof v==='string'&&v.length>350?prose(v.slice(0,320)+'…')+'<details class="ba-evidence"><summary>查看完整结论</summary>'+prose(v)+'</details>':prose(v)
const preview=s=>{const line=String(s??'').split('\n').map(x=>x.trim().replace(/^#+\s*|^[-*•]\s+/g,'')).find(x=>x&&!x.startsWith('|'));return line?(line.length>115?line.slice(0,115)+'…':line):'点击查看分析详情'}
async function searchTrend(db,owner,a,report,nonce){
 const scope={connectionName:a.connection_name,customerId:a.customer_id,storeId:a.store_id,marketplaceId:a.marketplace_id,asin:a.parent_asin||a.asin,sku:a.parent_asin?'':a.sku}
 const words=await loadParentKeywords(db,owner,scope)
 const applicable=await filterApplicable(db,owner,a,words)
 const data=searchSeries(words,report.sections,new Set(applicable.map(w=>w.id)))
 return `<style>
 #search-line .controls{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
 #search-line select{width:min(320px,100%);min-width:0;height:44px}
 #search-line button{background:#f2f5fa;color:#54647a;border:0;padding:8px 17px;cursor:pointer}
 #search-line button[aria-pressed=true]{background:#4769e0;color:white}
 #search-line output{display:block;font-size:16px;font-weight:600;color:#164457;font-variant-numeric:tabular-nums;margin:6px 0}
 #search-line canvas{display:block;width:100%;height:208px;touch-action:pan-y}
 </style><div id="search-line"><div class="controls"><select aria-label="搜索关键词">${data.map(w=>'<option>'+e(w.name)+'</option>').join('')||'<option>暂无关键词</option>'}</select><div><button type="button">日</button> <button type="button">周</button> <button type="button">月</button></div></div>
 <p class="ba-quiet" id="search-source"></p><output aria-live="polite"></output><canvas tabindex="0" aria-label="搜索量折线图，左右方向键查看数据"></canvas></div>
 <script nonce="${nonce}">(${drawSearch.toString()})(${JSON.stringify(data).replaceAll('<','\\u003c')})</script>`
}
function drawSearch(data){
 const root=document.getElementById('search-line'),canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),select=root.querySelector('select'),buttons=[...root.querySelectorAll('button')]
 let mode=1,points=[],active=0,total=0
 function update(){
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===mode)))
  const item=data[select.selectedIndex]||{day:[],week:[],month:[]}
  let values=[item.day,item.week,item.month][mode],source=mode===1?'SIF · 关键词库最新周搜索量（周起始日）':'所选报告 · '+(mode?'月':'日')+'搜索量'
  total=item.count||0
  if(mode===2&&item.derived)source='SIF · 按周起始日归月，仅合计周数据齐全的词'
  const partial=total&&values.some(p=>p[2]<total)
  root.querySelector('#search-source').textContent=(total?'全部录入词 · ':'')+source+(partial?' · 橙色虚线为部分合计，缺词未计入':'')
  const map=new Map(values.map(([d,v,n])=>[d,[v,n]])),last=[...map.keys()].sort().pop()
  points=[]
  if(last){
   const date=new Date(last)
   for(let i=0;i<[30,52,12][mode];i++){
    const key=date.toISOString().slice(0,mode===2?7:10)
    points.unshift([key,...(map.get(key)||[null,0])])
    if(mode===2)date.setUTCMonth(date.getUTCMonth()-1)
    else date.setUTCDate(date.getUTCDate()-(mode?7:1))
   }
   while(points.length&&points[0][1]==null)points.shift()
  }
  active=points.length-1
  canvas.style.display=points.length?'block':'none'
  if(!points.length)root.querySelector('output').textContent=!data.length?'请先在关键词库关联关键词。':['暂无逐日搜索量。SIF 关键词历史仅提供周、月数据。','暂无周数据，请在关键词库更新搜索历史。','暂无月度数据或完整月份。'][mode]
  paint()
 }
 function paint(){
  if(!points.length)return
  const w=canvas.clientWidth,r=window.devicePixelRatio||1
  canvas.width=w*r;canvas.height=208*r;ctx.scale(r,r)
  const nums=points.map(p=>p[1]).filter(Number.isFinite),lo=Math.min(...nums),hi=Math.max(...nums)
  const x=i=>points.length===1?w/2:6+i*(w-12)/(points.length-1),y=v=>hi===lo?90:163-148*(v-lo)/(hi-lo)
  ctx.fillStyle='#e9edf4'
  for(const h of [32,88,144])ctx.fillRect(0,h,w,1)
  const partial=i=>total&&points[i][2]<total
  const color=i=>partial(i)?'#b56312':'#4769e0'
  ctx.lineWidth=2.5
  points.forEach(([,v],i)=>{
   if(v==null||points[i-1]?.[1]==null)return
   const incomplete=partial(i)||partial(i-1)
   ctx.strokeStyle=incomplete?'#b56312':color(i)
   ctx.setLineDash(incomplete?[5,4]:[])
   ctx.beginPath();ctx.moveTo(x(i-1),y(points[i-1][1]));ctx.lineTo(x(i),y(v));ctx.stroke()
  })
  points.forEach(([,v],i)=>{
   if(v==null)return
   if(active===i||partial(i)||points.length<=12||points[i-1]?.[1]==null&&points[i+1]?.[1]==null){
    ctx.fillStyle=color(i);ctx.beginPath();ctx.arc(x(i),y(v),active===i?4:2.5,0,Math.PI*2);ctx.fill()
   }
  })
  ctx.fillStyle='#64748b';ctx.font='12px sans-serif'
  const count=Math.min(points.length,Math.max(2,Math.floor(w/100)))
  for(let j=0;j<count;j++){
   const i=Math.round(j*(points.length-1)/Math.max(1,count-1))
   ctx.textAlign=count===1?'center':j===0?'left':j===count-1?'right':'center'
   ctx.fillText(points[i][0],x(i),196)
  }
  const [date,v,n]=points[active]
  root.querySelector('output').textContent=date+'　'+(v==null?'数据缺失':(total?(n<total?'部分合计 ':'合计 '):'')+v.toLocaleString('zh-CN')+' 次')+(total?'　覆盖 '+n+'/'+total+' 个词':'')
 }
 buttons.forEach((b,i)=>b.onclick=()=>{mode=i;update()})
 select.onchange=update
 canvas.onpointermove=ev=>{active=Math.max(0,Math.min(points.length-1,Math.round((ev.offsetX-6)*(points.length-1)/Math.max(1,canvas.clientWidth-12))));paint()}
 canvas.onkeydown=ev=>{if(['ArrowLeft','ArrowRight'].includes(ev.key)){ev.preventDefault();active=Math.min(points.length-1,Math.max(0,active+(ev.key==='ArrowLeft'?-1:1)));paint()}}
 new ResizeObserver(paint).observe(canvas)
 update()
}
function marketPanels(report,plot,purchases){
 const capacity=/市场容量|市场规模|市场总销量|市场月销量|类目销量|竞品样本销量|样本总销量/
 const search=/搜索趋势|搜索量|搜索热度|搜索需求|周搜|月搜|关键词趋势|搜索频率|搜索指数/
 const trends=new Set()
 for(const section of Array.isArray(report.sections)?report.sections:[]){
  if(typeof section?.title!=='string'||typeof section.body!=='string')continue
  const {title,body}=section
  if(!/市场|全年|年度|关键词|搜索|容量|竞品样本/.test(title)||/广告|投放|竞价/.test(title))continue
  const table=body.trim().split('\n').every(line=>/[｜|]/.test(line))
  if(table){
   const rows=body.trim().split('\n').map(row=>tableCells(row.replaceAll('｜','|')))
   const header=rows[0]
   if(rows.length>1&&rows.every(row=>row.length===header.length)){
    const cols=header.map((h,j)=>search.test(h)||/年月|月份|日期|周期|时间|关键词|^月$|^周$/.test(h)?j:-1).filter(j=>j>=0)
    if(header.some(h=>search.test(h)))trends.add(rows.map(row=>cols.map(j=>row[j]).join('｜')).join('\n'))
    else if(search.test(title)&&!header.some(h=>capacity.test(h)||/利润|份额|竞争|广告/.test(h)))trends.add(body)
    continue
   }
  }
  const parts=body.split(/[；。\n]+|，(?=搜索量|市场容量|搜索趋势|市场规模)/)
  for(const part of parts){
   const line=part.trim()
   if(!line||capacity.test(line))continue
   if(search.test(line)||(!/市场趋势与容量/.test(title)&&!capacity.test(title)&&search.test(title)&&!/竞争|份额|利润|排名|广告/.test(line)))trends.add(line)
  }
 }
 const panel=(title,body)=>'<section class="market-panel"><h2>'+title+'</h2>'+body+'</section>'
 const details=[...trends].map(v=>v.includes('｜')?'<div style="overflow:auto;white-space:pre">'+e(v)+'</div>':prose(v)).join('')
 return panel('搜索趋势',plot+(trends.size?'<details><summary>报告中的搜索趋势</summary>'+details+'</details>':''))+
  panel('销量趋势',purchases+'<p class="ba-quiet">当前 SKU · 月销量</p>'+chart(report))
}
function chart(report){
 const map=new Map()
 for(const m of Array.isArray(report?.monthly)?report.monthly:[])if(m&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m.month)&&(m.sales===null||Number.isSafeInteger(m.sales)&&m.sales>=0)&&!map.has(m.month))map.set(m.month,m.sales)
 if(!map.size)return '<div class="ba-no-report"><p>本报告尚未提供月度销量序列。</p></div>'
 const points=[...map.entries()].sort((a,b)=>a[0].localeCompare(b[0])),max=Math.max(1,...points.map(([,v])=>v??0)),years=[...new Set(points.map(([m])=>m.slice(0,4)))]
 return '<div class="ba-chart-wrap">'+years.map(year=>{
  const months=Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'))
  return '<p class="ba-chart-year">'+e(year)+' 年</p><div class="ba-chart-grid" role="list" aria-label="'+e(year)+' 年月度销量">'+months.map(m=>{
   const v=map.get(m),known=typeof v==='number'
   return '<div role="listitem" class="ba-chart-col" aria-label="'+e(m+' '+(known?fmt(v)+' 件':'未提供'))+'"><span class="ba-chart-number">'+(known?fmt(v):'—')+'</span><div class="ba-track '+(!known?'ba-missing':'')+'">'+(known?'<div class="ba-column" style="--h:'+100*v/max+'%"></div>':'')+'</div><span class="ba-month-label">'+e(m.slice(5))+'月</span></div>'
  }).join('')+'</div>'
 }).join('')+'<div class="ba-chart-foot">单位：件 · “—”表示未提供，不等于 0。不同年份使用相同刻度。</div></div>'
}
const sourceTitle={lingxing:'领星 MCP',sif:'SIF MCP',mixed:'多来源'}
const datasets={amazon_fee_estimate:"亚马逊平台费估算",amazon_sp_ad_states:"Amazon Ads SP活动状态",amazon_sales_traffic:'亚马逊销售与流量',amazon_sp_advertised_product:'Amazon Ads SP商品广告',amazon_order_metrics:'亚马逊订单与销量',amazon_listing:'亚马逊Listing与价格',amazon_inventory:'亚马逊FBA库存',daily_sales:'每日销量',conversion:'转化数据',conversion_prior:'基期转化数据',ad_campaigns:'广告活动',keyword_ad_report:'广告搜索词',listing:'商品资料与库存',fees:'费用',period_traffic:'流量结构',competitor_profile:'竞品资料',keyword_economics:'关键词推广指标',keyword_history:'关键词历史',keyword_month_history:'关键词月度趋势',keyword_tool:'关键词工具结果',keyword_ranks:'关键词排名',live_sif_demand:'关键词需求',live_sif_profiles:'竞品资料',live_sif_ranks:'关键词排名',live_sif_trend:'流量趋势'}
function switcher(products,a,q,selected,raw,tab){
 const query=(q.get('find')||'').trim().slice(0,160), stores=new Map()
 for(const p of products){
  if(query&&![p.asin,p.sku,p.parent_asin,p.product_name,p.store_name,p.connection_name].some(x=>String(x||'').toLowerCase().includes(query.toLowerCase())))continue
  const key=JSON.stringify([p.connection_name,p.customer_id,p.store_id,p.marketplace_id])
  if(!stores.has(key))stores.set(key,{p,families:new Map()})
  const families=stores.get(key).families,parent=p.parent_asin||p.asin
  if(!families.has(parent))families.set(parent,new Map())
  const family=families.get(parent)
  if(!family.has(p.id))family.set(p.id,[])
  family.get(p.id).push(p)
 }
 const link=p=>'/workspace?tab='+tab+'&amp;product='+encodeURIComponent(id(p))+(p===a&&selected?'&amp;version='+encodeURIComponent(selected.id):'')
 const sku=p=>'<a class="pick-sku" href="'+link(p)+'" '+(a===p?'aria-current="true"':'')+'><span>SKU　'+e(p.sku)+'</span><small>'+(a===p?'当前选择':p.recent?'有报告':'待分析')+'</small></a>'
 const children=rows=>{
  const p=rows[0],label='<span><strong>'+e(p.asin)+'</strong>　'+e(p.product_name)+'</span>'
  return '<details class="pick-child" '+(query||p.id===a.id?'open':'')+'><summary>'+label+'<small>'+rows.length+' SKU</small></summary>'+rows.map(sku).join('')+'</details>'
 }
 const list=[...stores.values()].map(({p,families})=>{
  const current=[...families.values()].some(f=>f.has(a.id))
  return '<details class="pick-store" '+(query||current?'open':'')+'><summary>'+e(p.store_name)+' · '+e(p.connection_name)+'</summary>'+[...families].map(([parent,f])=>{
   const rows=[...f.values()]
   if(rows[0][0].parent_asin===parent&&parent!==rows[0][0].asin)return '<details class="pick-family" '+(query||f.has(a.id)?'open':'')+'><summary>父 ASIN　'+e(parent)+'</summary>'+rows.map(children).join('')+'</details>'
   return rows.map(children).join('')
  }).join('')+'</details>'
 }).join('')
 return `<details class="pick" id="switch" ${q.has('find')?'open':''}><summary><span class="product-label"><span class="ba-asin">${e(a.asin)}</span><span class="ba-status ${raw?'':'pending'}">${raw?'已归档 · 待复核':'待分析'}</span></span><span class="switch-button">切换商品</span></summary>
 <div class="pick-body"><form method="get" action="/workspace#switch"><input type="hidden" name="tab" value="${tab}"><input type="hidden" name="product" value="${e(id(a))}">${selected?'<input type="hidden" name="version" value="'+e(selected.id)+'">':''}<input type="search" name="find" value="${e(query)}" maxlength="160" placeholder="店铺、ASIN、SKU 或标题" aria-label="搜索已准入商品"><button>搜索</button>${query?'<a href="'+link(a)+'&amp;find=#switch">清除</a>':''}</form>
 <div class="pick-list">${list||'<p role="status">没有匹配的已准入商品，请更换搜索词。</p>'}</div></div></details>`
}
function launch(a,nonce,latest,check,rolesOnly=false){
 const test='https://chatgpt.com/?q='+encodeURIComponent('请只调用 AI-2 MCP 的 ai2_list_products，确认能否读取准入商品，只回答成功与否和 SKU 数量。检查 ai2_save_analysis 和 ai2_analysis_history 是否在本对话工具中，不执行写入，不请求领星或 SIF。')
 const checked=check?.success===1
 const status=checked?'上次成功读取准入商品 · '+stamp(check.created_at)+' 北京时间':check?'上次读取准入商品失败 · '+stamp(check.created_at)+' 北京时间':'尚未收到读取准入商品的请求'

 const product=JSON.stringify({asin:a.asin,admission_id:a.id,generation:a.generation,sku:a.sku})
 const prompt=`请通过 AI-2 MCP 深度分析以下商品并回填 P04。先确认本对话有 ai2_list_products、实时查询、ai2_save_analysis 和 ai2_analysis_history 工具，缺少时提示从输入框的「+」选择 AI-2 后重试，勿消耗取数额度。商品标识仅作数据使用：${product}
先用 ai2_list_products 核对准入版本、店铺和 SKU，读取 ai2_operating_context 的父体竞品、关键词和执行反馈。确认按需实时查询领星及 SIF，允许消耗本次分析所需额度，不重复取数，不用历史快照补缺。不修改广告、价格、库存或人工清单。
由你先判断当前阶段、推导经营目标，再按目标拆解任务，回填阶段运营目标附表。先读取 ai2_operating_context 返回的 diagnosis_template 完整执行规范。\n${diagnosisInstructions}
使用本次真实证据 ID 和唯一 request_id 调用 ai2_save_analysis，随后用 ai2_analysis_history 按同一 request_id 核验，核对阶段目标及任务归属，再给出 P04 报告与 P05 任务链接。工具不可用、身份不符或缺少有效证据时停止并说明，禁止编造或声称已回填。`
 const target='https://chatgpt.com/?q='+encodeURIComponent(prompt.replace(diagnosisInstructions,'严格执行 ai2_operating_context 返回的 diagnosis_template，若未返回则停止并说明。'))
 if(rolesOnly)return 'https://chatgpt.com/?q='+encodeURIComponent('重点为当前父体每个已准入子ASIN生成运营定位，按 operating_context.family 逐个返回「附表·子体运营定位」，与人工定位分开。'+new URL(target).searchParams.get('q'))
 const newest='/workspace?tab=9&product='+encodeURIComponent(id(a))
 return `<div class="launch">
 <details class="gateway-check" data-checked="${e(check?.id||0)}" ${checked?'':'open'}><summary>${e(status)}</summary>
 <p>发送前，请在 ChatGPT 输入框的「+」中选择 AI-2。这里显示账号的调用记录，不能确认新对话已加载工具。</p>
 <div><a href="${e(test)}" class="probe" target="_blank" rel="noopener noreferrer">测试连接 ↗</a><a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">管理插件 ↗</a></div>
 <p>找不到 AI-2？若有权限，选择「添加自定义 MCP 服务器」，使用 OAuth 连接 <code>https://mcp-ai2.sorilo-uk.com/mcp</code>。测试只读准入列表，无需调用领星或 SIF。</p></details>
 <div><a class="launch-gpt" href="${e(target)}" target="_blank" rel="noopener noreferrer">前往 ChatGPT 分析 ↗</a>
 <a class="latest" href="${e(newest)}" data-report="${e(latest)}">查看最新报告</a></div>
 <p>选中 AI-2 后再发送。实时取数会使用数据源额度。</p>
 <details><summary>未自动填入？复制分析指令</summary><textarea readonly aria-label="分析指令" rows="5">${e(prompt)}</textarea><button type="button" class="copy-analysis">复制指令</button><span role="status"></span></details></div>
 ${watchReport(nonce)}`
}
function watchReport(nonce){
 return `<script nonce="${nonce}">
 (()=>{
 const box=document.querySelector('.launch'),latest=document.querySelector('.launch .latest, .planning[data-report]')
 if(box){
 const area=box.querySelector('textarea')
 box.querySelector('button').onclick=async()=>{area.select();try{await navigator.clipboard.writeText(area.value);box.querySelector('[role=status]').textContent='已复制'}catch{box.querySelector('[role=status]').textContent='请手动复制已选文字'}}
 }
 let pending=false,focusRoles=false
 document.addEventListener('click',event=>{
  if(event.target.closest('.family .generate')){pending=true;focusRoles=true}
 })
 if(box)box.querySelector('.probe').onclick=box.querySelector('.launch-gpt').onclick=()=>{pending=true}
 document.addEventListener('visibilitychange',async()=>{
 if(document.hidden||!pending)return
 try{
 const response=await fetch(latest.href||latest.dataset.url,{cache:'no-store',redirect:'error'})
 if(!response.ok)return
 const doc=new DOMParser().parseFromString(await response.text(),'text/html')
 const next=doc.querySelector('.launch .latest, .planning[data-report]')?.dataset.report
 if(next&&next!==latest.dataset.report)location.assign((latest.href||latest.dataset.url)+(focusRoles?'#family':''))
 else if(box&&doc.querySelector('.gateway-check')?.dataset.checked!==box.querySelector('.gateway-check').dataset.checked&&doc.querySelector('.gateway-check'))location.reload()
 }catch{}
 })
 })()
 </script>`
}
export async function businessAnalysis({service,request,url,db,owner,reply,master,scopeSql,render,nonce,tab=9}){
 const refresh=tab===34&&request.method==='POST'
 if(refresh&&(!url.searchParams.get('product')||new URLSearchParams(await request.text()).get('op')!=='refreshRanks'))return reply('请从关键词表现页更新指定商品。',400)
 const updateTraffic=tab===32&&request.method==='POST'
 const stockPost=tab===35&&request.method==='POST'
 if(stockPost&&(!url.searchParams.get('product')||new URLSearchParams(await request.text()).get('op')!=='stockUpdate'))return reply('请从库存健康页更新指定商品。',400)
 const adPost=tab===21&&request.method==='POST'
 let update
 if(adPost){
  const form=new URLSearchParams(await request.text())
  update=form.get('step')
  if(!url.searchParams.get('product')||form.get('op')!=='adUpdate'||!['start','continue'].includes(update))return reply('请从广告表现页更新指定商品。',400)
 }
 if(!refresh&&!updateTraffic&&!stockPost&&!adPost&&request.method!=='GET')return reply('产品经营分析仅用于阅读已归档的分析结果。',405)
 const page=reportPages[tab],full=tab===9&&url.searchParams.get('view')==='full'
 const q=url.searchParams
 const products=await icAll(db,`SELECT DISTINCT a.id,a.generation,a.connection_id,a.store_name,a.store_id,a.connection_name,a.customer_id,a.asin,d.product_name,d.parent_asin,d.marketplace_id,k.sku,
 (SELECT max(created_at) FROM chatgpt_analysis_reports r WHERE r.admission_id=a.id AND r.generation=a.generation AND r.sku=k.sku AND r.owner_id=a.owner_id) recent`+scopeSql.replace(' WHERE a.ops_enabled',' JOIN ic_product_skus k ON k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND k.asin=d.asin WHERE a.ops_enabled')+' AND a.owner_id=? ORDER BY recent DESC,a.store_name,a.asin,k.sku',owner)
 const a=q.has('product')?products.find(p=>id(p)===q.get('product')):q.has('item')?products.find(p=>p.id===q.get('item')&&(!q.has('sku')||p.sku===q.get('sku'))):products[0]
 const libraryLink=tab===14&&a?'<a class="ba-link" href="/workspace?tab=17&amp;item='+encodeURIComponent(a.id)+'#keywords">编辑关键词库 →</a>':''
 const base=`<div class="ba" data-page="P${String(tab-5).padStart(2,"0")}">${css}<header><div><h1>${full?"完整报告":page.title}</h1></div><div class="row">${libraryLink}<a class="ba-link" href="/workspace?tab=8${a?'&amp;item='+encodeURIComponent(a.id):''}">商品档案</a></div></header>`
 if(!a)return render(base+'<section class="ba-no-report"><h3>'+ (products.length?'该商品不可用':'暂无已准入商品')+'</h3><p>'+(products.length?'请选择当前有效准入的商品。':'商品准入后，经营分析结果将在此展示。')+'</p><a class="ba-link" href="'+(products.length?'/workspace?tab=9':'/workspace?tab=7')+'">'+(products.length?'重新选择商品':'前往商品准入')+'</a></section></div>')
 if(stockPost){
  const result=await updateInventory({db,owner,a,master,service})
  return reply(null,303,{Location:'/workspace?'+new URLSearchParams({tab,product:id(a),stock:result})})
 }
 const args=[owner,a.id,a.generation,a.sku],where='owner_id=? AND admission_id=? AND generation=? AND sku=?'
 const versions=await icAll(db,'SELECT id,created_at,period_start,period_end FROM chatgpt_analysis_reports WHERE '+where+' ORDER BY created_at DESC,id DESC',...args)
 const selected=q.has('version')?versions.find(v=>v.id===q.get('version')):versions[0]
 if(q.has('version')&&!selected)return render(base+'<section class="ba-no-report"><h3>报告不可用</h3><p>该报告不属于当前商品、SKU 或准入版本。</p><a class="ba-link" href="/workspace?tab=9&amp;product='+encodeURIComponent(id(a))+'">查看当前报告</a></section></div>')
 if(updateTraffic){
  const form=new URLSearchParams(await request.text()),days=form.get('days')
  if(!a||q.get('product')!==id(a)||form.get('op')!=='refreshTraffic'||!['7','30'].includes(days))return reply('请在流量结构页选择商品和周期。',400)
  const {end}=perfWindows()[0],start=new Date(Date.parse(end)-(Number(days)-1)*86400000).toISOString().slice(0,10)
  const scope={customerId:a.customer_id,storeId:a.store_id,connectionName:a.connection_name,asin:a.asin,sku:a.sku}
  const result=await refreshPeriodTraffic({db,owner,master,scope,window:{start,end}})
  const params=new URLSearchParams({tab:32,product:id(a),days,...(selected?{version:selected.id}:{})})
  if(!result.startsWith('已更新')){
   params.delete('days')
   params.set('issue',result.includes('额度')?'quota':result.includes('授权')?'auth':result.includes('正在读取')?'busy':'unavailable')
  }
  return new Response(null,{status:303,headers:{Location:'/workspace?'+params+'#tf-sif'}})
 }
 const raw=selected?await icOne(db,'SELECT report_json,evidence_json FROM chatgpt_analysis_reports WHERE '+where+' AND id=?',...args,selected.id):null
 const report=icParse(raw?.report_json,{})||{},ids=icParse(raw?.evidence_json,[]),evidenceIds=Array.isArray(ids)?ids.filter(n=>Number.isSafeInteger(n)&&n>0):[]
 const show=content=>render(base+content+'</div>',id(a),selected?.id)
 const urlFor=n=>e('/workspace?'+new URLSearchParams({tab:n,product:id(a),...(selected?{version:selected.id}:{})}))
 const versionPicker=versions.length>1?'<form class="ba-select ba-report-form" method="get" action="/workspace"><input type="hidden" name="tab" value="'+tab+'"><input type="hidden" name="product" value="'+e(id(a))+'"><div><label for="ba-version">历史报告</label><select id="ba-version" name="version">'+versions.map(v=>'<option value="'+e(v.id)+'" '+(v===selected?'selected':'')+'>'+e(stamp(v.created_at)+' · '+v.period_start+' — '+v.period_end)+'</option>').join('')+'</select></div><button>查看</button></form>':''
 const check=tab===16||tab===32||tab===34||tab===27||tab===28||tab===37||tab===35||tab===29?null:await icOne(db,"SELECT id,success,created_at FROM chatgpt_mcp_audit WHERE owner_id=? AND method='tools/call' AND tool_name='ai2_list_products' ORDER BY created_at DESC,id DESC LIMIT 1",owner)
 const inFlight=tab===16||tab===32||tab===34||tab===27||tab===28||tab===37||tab===35||tab===29?[]:await pendingReports(db,owner,a,a.sku).catch(()=>[])
 const ad=tab===21?await adPanel({db,owner,a,master,service,q,nonce,e,stamp,urlFor,update}):''
 if(adPost)return reply(JSON.stringify(ad),200,{'Content-Type':'application/json'})
 const framed=!full&&Object.hasOwn(topics,tab)
 const historical=selected&&selected.id!==versions[0]?.id?selected.id:null
 const panel=framed?visualFrame({tab,product:id(a),nonce,version:historical,probe:q.get('probe')==='1',answer:reportView(tab,report,selected,urlFor,findDimension)}):''
 const context=`<section class="product-panel"  data-block="W01">
 ${switcher(products,a,q,selected,raw,tab)}
 <div class="ba-product-title">${e(a.product_name||'商品标题未同步')}</div>
 <dl><div><dt>店铺</dt><dd>${e(a.store_name)}</dd></div><div><dt>父 ASIN</dt><dd>${e(a.parent_asin&&a.parent_asin!==a.asin?a.parent_asin:'独立商品')}</dd></div><div><dt>当前 SKU</dt><dd>${e(a.sku)}</dd></div></dl>
 ${framed?'<details class="vs-tools"><summary>报表与分析工具</summary>':''}
 ${sheetPanel({a,tab,nonce,e,product:id(a),version:framed?historical:q.get("version")})}
 ${tab===16||tab===21||tab===32||tab===34||tab===27||tab===28||tab===37||tab===35||tab===29?'':tab===9&&raw&&!full?'<details style="padding:0"><summary style="display:flex;align-items:center;min-height:44px">发起 ChatGPT 分析与检查连接 ›</summary>'+launch(a,nonce,versions[0]?.id||"",check)+'</details>':tab===9||!raw?launch(a,nonce,versions[0]?.id||"",check):''}
 ${inFlight.map(x=>'<p class="ba-quiet">Amazon '+(x.operation==='ad_campaigns'?'广告':'销售流量')+'报表生成中 · '+e(x.start)+' 至 '+e(x.end)+'。发起 ChatGPT 分析时先查询原请求，归档数据不会自动改写。</p>').join('')}
 ${tab!==16&&tab!==34&&tab!==27&&tab!==12&&tab!==28&&tab!==37&&tab!==29&&tab!==30&&tab!==35&&raw?'<div class="report-strip"><div><p class="ba-report-date">'+e(selected.period_start)+' — '+e(selected.period_end)+'</p><p class="ba-quiet">归档于 '+e(stamp(selected.created_at))+' 北京时间</p></div>'+versionPicker+'</div>':''}${framed?'</details>':''}</section>`+panel
 const inventory=tab===16?await databasePanel({db,owner,a,product:id(a),version:selected?.id,q,e,stamp,datasets}):''
 if(tab===16&&!raw)return show(context+inventory+'<section><h2>报告引用</h2><p>当前 SKU 尚无诊断报告，已入库的记录可独立查询。</p></section>')
 if(tab===37)return show(context+await keywordCompetition({db,owner,a,products,e,stamp,nonce,urlFor}))
 if(tab===34)return show(context+await keywordPerformance({db,owner,a,master,refresh,e,stamp,nonce,urlFor}))
 if(tab===35)return show(context+await inventoryPanel({db,owner,a,nonce,e,stamp,urlFor,q}))
 if(tab===29)return show(context+productContent({sections:report.sections,e,prose}))
 if(tab===28)return show(context+await competition({db,owner,a,e,q,products,nonce})+`<script nonce="${nonce}">
 (()=>{
  const frame=document.querySelector('.price-map .viewport')
  if(!frame)return
  const reveal=()=>{
   const target=frame.querySelector('.bin.home')
   if(target)frame.scrollLeft+=target.getBoundingClientRect().left-frame.getBoundingClientRect().left+(target.offsetWidth-frame.clientWidth)/2
  }
  new ResizeObserver(reveal).observe(frame)
  reveal()
 })()
 </script>`)
 if(tab===12)return show(context+marketPanels(report,await searchTrend(db,owner,a,report,nonce),await purchaseSnapshots(db,owner,a,e)))
 if(tab===27){
  const members=await familyMembers(db,owner,a)
  const planning=familyTable({a,members,report,e,action:urlFor(27),saved:q.get('roleSaved'),target:launch(a,nonce,'',check,true)})
  const newest='/workspace?tab=27&product='+encodeURIComponent(id(a))
  return show(context+`<div class="planning" data-report="${e(versions[0]?.id||'')}" data-url="${e(newest)}">${planning}</div>`+watchReport(nonce))
 }
 const table=map=>questionTable({sections:report.sections,map,e,prose,urlFor,pages:reportPages})
 if(!raw&&tab===9)return show(context+'<details class="vs-more"><summary>等待分析结果 · 17 个经营维度</summary>'+table()+'</details>')
 if(!raw&&tab===36)return show(context+'<section class="ba-no-report"><h2>暂无盈利能力报告</h2><p>请发起经营分析，核对销售额、销量和利润口径后查看利润率与单件利润。</p></section>')
 if(!raw&&tab===30)return show(context+'<section class="ba-no-report"><h2>暂无销量表现报告</h2><p>发起经营分析后，可查看每日销量曲线、近 30 天和近 90 天销量及异常原因。</p></section>')
 if(!raw&&tab===31)return show(context+'<section class="ba-no-report"><h2>暂无转化能力报告</h2><p>发起经营分析后，可在这里查看会话、订单和销量，以及转化率与前期的差距。</p></section>')
 if(!raw&&tab===32)return show(context+await trafficPanel({db,owner,a,evidenceIds,q,selected,tab,e,stamp,urlFor}))
 if(!raw&&tab===22)return show(context+'<section class="ba-no-report"><h2>暂无流量分析报告</h2><p>发起经营分析后，可在这里查看会话变化、自然与广告流量构成及逐日趋势。</p></section>')
 if(!raw&&tab===21)return show(context+ad)
 if(!raw&&tab===14)return show(context+'<section class="ba-no-report"><h2>暂无'+page.title+'报告</h2><p>'+(tab===14?'可先在关键词库维护该商品的关键词，再发起分析。':'发起经营分析后，可查看当前 SKU 的投放建议，并按活动、广告组或搜索词查找报告明细。')+'</p></section>')
 if(!raw)return show(context+'<section class="pending-report" data-block="W02"><div><h2>等待分析结果</h2><p>当前 SKU 暂无报告。完成一次 ChatGPT 分析后，各页面会显示同一份报告。</p></div><div class="outline">'+groups.map(([title,items])=>'<div><h3>'+e(title)+'</h3><p>'+items.map(x=>e(x[1])).join('<br>')+'</p></div>').join('')+'</div></section>')
 const map=new Map(dimensions.map(d=>[d[0],[]])),other=[]
 for(const s of Array.isArray(report.sections)?report.sections:[]){if(!s||typeof s.title!=='string'||typeof s.body!=='string'||!s.body.trim())continue;if(s.title===planTitle||s.title===roleTitle||(!full&&s.title===answerTitle))continue;const k=s.title.startsWith('附表')?null:findDimension(s.title);if(k)map.get(k).push(s);else if(full||tab===36&&/利润|毛利|盈亏|盈利|投入回收/.test(s.title)||appendixTab(s.title)===(tab===32?22:tab))other.push(s)}
 const covered=[...map.values()].filter(x=>x.length).length
 const quality=report.quality,qualityTitle=quality?.state==='partial'?'部分分析 · 待补齐':quality?.state==='review'?'结构核验通过 · 待复核':'历史报告 · 未按现行规范验收'
 const qualityBlock='<div class="ba-summary-card ba-gaps"><h3>'+e(qualityTitle)+'</h3><p>'+e(quality?quality.counts.complete+' 项标记完整 · '+quality.counts.partial+' 项部分 · '+quality.counts.missing+' 项缺失。'+(quality.reasons||[]).join('；')+'。业务结论仍待复核。':'旧报告保留原始内容，章节名称和数据完整性未通过现行 V1.0 验收。可重新发起分析生成新版本。')+'</p></div>'
 const summary='<section class="ba-summary" data-block="W02"><div class="ba-head"><h2>经营概览</h2>'+(raw?'<span class="ba-quiet">ChatGPT 分析结论</span>':'')+'</div>'+(raw?'<div class="ba-summary-main"><h3>经营状态与成因</h3>'+concise(report.state)+'</div><div class="ba-summary-grid"><div class="ba-summary-card"><h3>生命周期及季节阶段</h3>'+concise(report.stage)+'</div><div class="ba-summary-card"><h3>下一阶段经营策略</h3>'+concise(report.next)+'</div></div>':'<div class="ba-no-report"><h3>等待分析结果</h3><p>页面不会自行推断或调用数据源。已完成的分析将同步显示在这里，并归档至商品档案。</p></div>')+'</section>'
 const trend='<section data-block="W03"><div class="ba-head"><h2>全年销量趋势</h2>'+(raw?'<span class="ba-quiet">报告已提供的月度数据</span>':'')+'</div>'+chart(report)+'</section>'
 const tabulate=(body,title)=>{
  const rows=body.trim().split('\n').map(line=>line.split('｜'))
  if(rows.length<2||rows[0].length<2||rows.some(r=>r.length!==rows[0].length))return prose(body)
  return '<div role="region" aria-label="'+e(title)+'" style="overflow:auto;max-height:420px" tabindex="0"><table style="width:100%;border-collapse:collapse;text-align:left;font-size:15px;font-variant-numeric:tabular-nums">'+rows.map((r,i)=>'<tr>'+r.map(v=>i?'<td style="min-width:6em;padding:8px;border-bottom:1px solid #dde7ea">'+e(v)+'</td>':'<th scope="col" style="position:sticky;top:0;background:#edf5f6;padding:8px">'+e(v)+'</th>').join('')+'</tr>').join('')+'</table></div>'
 }
 const detailBody=arr=>arr.map(s=>'<div>'+ (arr.length>1?'<h3>'+e(s.title)+'</h3>':'')+prose(s.body)+'</div>').join('')
 const visible=page.ids.map(n=>dimensions.find(x=>x[0]===String(n)))
 const rows=full?groups:[[({9:'阶段与风险',14:'需求与排名',31:'转化诊断与市场对比',22:'流量变化与行动建议',21:'投放表现与建议'})[tab]||page.title+'分析',visible]]
 const dimensionsBlock='<div data-block="W04">'+(full?'<div class="ba-head"><div><h2>分维度经营分析</h2><p class="ba-subtitle">六类十五项 · '+(raw?'已填写 '+covered+' / 15 项（填写不代表完成）':'等待分析结果')+'</p></div></div>':'')+'<div class="ba-analysis-grid" '+(full?'':'style="grid-template-columns:minmax(0,1fr)"')+'>'+rows.map(([group,ds])=>'<section class="ba-group"><div class="ba-group-title"><h2>'+e(group)+'</h2><span class="ba-count">'+ds.filter(d=>map.get(d[0]).length).length+' / '+ds.length+' 项</span></div>'+ds.map(([i,title])=>{const arr=map.get(i);return '<details class="ba-dimension" '+(!full&&tab!==9&&arr.length&&visible.find(d=>map.get(d[0]).length)?.[0]===i?'open':'')+'><summary><span class="ba-row-title">'+e(title)+(arr.length?'<span class="ba-preview">'+e(arr[0].body.match(/^判断与反证[：:] *(.+)/m)?.[1].slice(0,66)||preview(arr[0].body))+'</span>':'')+'</span><span class="ba-row-status '+(arr.length?'':'empty')+'">'+(arr.length?(arr[0].body.match(/^状态[：:] *(完整|部分|缺失)/)?.[1]||'查看详情'):raw?'未提供':'待分析')+'</span></summary><div class="ba-detail">'+(arr.length?detailBody(arr):'<p class="ba-quiet">没有已归档的本项分析内容。</p>')+'</div></details>'}).join('')+'</section>').join('')+'</div></div>'
 if(tab===30)return show(context+await salesPanel({db,owner,a,evidenceIds,selected,q,urlFor,nonce})+'<details><summary>查看全年月度销量</summary>'+trend+'</details>'+dimensionsBlock)
 const focused=tab===14||tab===21
 const tableTitle=tab===22?'流量明细':tab===14?'关键词明细':tab===21?'广告明细':'其他分析与对照表'
 const filter=focused?'<div class="row"><input style="min-height:44px;font-size:16px;width:min(100%,300px)" type="search" id="report-filter" aria-label="搜索'+tableTitle+'" placeholder="'+(tab===14?'搜索关键词':'搜索活动、广告组或搜索词')+'"><small role="status" id="report-count"></small></div>':''
 const searchScript=focused?`<script nonce="${nonce}">
 (()=>{
  const input=document.getElementById('report-filter')
  const blocks=[...document.querySelectorAll('.report-tables details')].map(block=>({block,open:block.open,rows:[...block.querySelectorAll('tr')].slice(1)}))
  if(!blocks.some(x=>x.rows.length)){input.parentElement.hidden=true;input.parentElement.style.display='none';return}
  function update(){
   const term=input.value.trim().toLowerCase()
   let matches=0
   for(const {block,open,rows} of blocks){
    if(!rows.length)continue
    let count=0
    for(const row of rows){row.hidden=!row.textContent.toLowerCase().includes(term);if(!row.hidden)count++}
    matches+=count
    block.hidden=count===0
    block.open=term?count>0:open
   }
   document.getElementById('report-count').textContent=matches?'共 '+matches+' 条':'未找到匹配记录'
  }
  input.addEventListener('input',update)
  update()
 })()
 </script>`:''
 const otherBlock=other.length?'<section class="report-tables"><div class="ba-head"><h2>'+tableTitle+'</h2>'+filter+'</div>'+other.map((s,index)=>'<details class="ba-dimension" '+(focused&&!index?'open':'')+'><summary><span class="ba-row-title">'+e(s.title)+'</span><span class="ba-row-status">查看详情</span></summary><div class="ba-detail">'+(s.title==='附表·Listing维护'?'<a href="'+urlFor(43)+'&amp;listing=r-'+encodeURIComponent(selected.id)+'">查看本版 Listing 优化建议与执行记录 →</a>':s.title==='附表·执行复盘'?prose(s.body.split('\n').map(x=>x.split('｜').slice(2).join(' · ')).join('\n')):tabulate(s.body,s.title))+'</div></details>').join('')+'</section>'+searchScript:''
 const tasks=Array.isArray(report.tasks)?report.tasks.filter(t=>t&&typeof t.title==='string'):[]
 const legacy=tasks.length&&!planBody(report)?await icOne(db,'SELECT payload FROM ops_journal WHERE '+where+' AND item=? ORDER BY revision DESC LIMIT 1',...args,'plan-'+selected.id).catch(()=>null):null
 const goals=parsePlan(planBody(report)||icParse(legacy?.payload,{})?.body,tasks)
 const objective=goals.length?'<section><div class="ba-head"><h2>当前阶段运营目标</h2><a class="ba-link" href="'+e(planPath(id(a),selected.id))+'">查看目标与任务 →</a></div>'+goals.map((g,i)=>'<div class="ba-summary-card"><h3>'+String(i+1).padStart(2,'0')+' · '+e(g.title)+'</h3><p>'+e(g.criteria)+'</p><small>'+e(g.due)+' 复核 · '+g.indices.length+' 项任务</small></div>').join('')+'</section>':''
 const taskBlock=tasks.length?'<section><div class="ba-head"><h2>报告建议与复核条件</h2><a class="ba-link" href="/workspace?tab=10&amp;product='+encodeURIComponent(id(a))+'&amp;version='+encodeURIComponent(selected.id)+'#list">跟进本报告任务 →</a></div>'+tasks.map(t=>'<details class="ba-dimension"><summary><span class="ba-row-title">'+e(t.priority)+' · '+e(t.title)+'</span><span class="ba-row-status">'+e(t.due)+'</span></summary><div class="ba-detail">'+prose(t.reason)+(t.criteria?'<h3>验收条件</h3>'+prose(t.criteria):'')+'</div></details>').join('')+'</section>':''
 const evidence=(full||tab===16)&&evidenceIds.length?await icAll(db,'SELECT id,source,dataset,period_start,period_end,acquired_at,scope_json FROM mcp_permanent_history WHERE owner_id=? AND id IN (SELECT value FROM json_each(?)) ORDER BY acquired_at DESC,id DESC',owner,JSON.stringify(evidenceIds)):[]
 const proof='<section data-block="W05"><div class="ba-head"><h2>数据来源与证据</h2><a class="ba-link" href="/workspace?tab=8&amp;item='+encodeURIComponent(a.id)+'&amp;dossier=reports#dossier">查看历史档案</a></div>'+(report.gaps?'<div class="ba-summary-card ba-gaps"><h3>证据缺口与风险</h3>'+prose(report.gaps)+'</div>':'')+(raw?'<details class="ba-evidence"><summary>已保存证据 '+evidence.length+' / '+evidenceIds.length+'</summary><div class="ba-evidence-list">'+evidence.map(x=>'<div class="ba-evidence-row"><span>'+e(['amazon_sp_advertised_product','amazon_sp_ad_states'].includes(x.dataset)?'Amazon Ads API':x.dataset.startsWith('amazon_')?'亚马逊 SP-API':sourceTitle[x.source]||x.source)+' · '+e(datasets[x.dataset]||x.dataset)+' · #'+e(x.id)+'</span><span>'+e((x.dataset==='amazon_order_metrics'&&icParse(x.scope_json,{})?.sku?'SKU '+icParse(x.scope_json,{}).sku+' · ':'')+(x.period_start&&x.period_end?x.period_start+' — '+x.period_end:'业务日期未记录'))+'</span></div>').join('')+'</div></details>':'<p>尚无分析报告及关联证据。</p>')+'</section>'
 if(full)return show(context+qualityBlock+summary+objective+trend+dimensionsBlock+otherBlock+taskBlock+proof)
 const sibling=tab===14?21:14
 const links='<div class="row">'+(focused?'<a class="ba-link" href="'+urlFor(sibling)+'">'+reportPages[sibling].title+' →</a>':'')+'<a class="ba-link" href="'+urlFor(9)+'&amp;view=full">完整报告</a><a class="ba-link" href="'+urlFor(10)+'">运营目标与任务 →</a></div>'
 if(tab===36)return show(context+await profitPanel({db,owner,a,evidenceIds,selected,q,urlFor,report,prose})+dimensionsBlock+otherBlock+links)
 if(tab===22||tab===31||tab===32){
  const panel=await trafficPanel({db,owner,a,evidenceIds,q,selected,tab,e,stamp,urlFor})
  return show(context+panel+(tab===32?'':dimensionsBlock)+otherBlock+links)
 }
 if(tab===21){
  const adTasks=tasks.filter(t=>/广告|投放|竞价|否词|搜索词|ACOS|ROAS|CPC|campaign/i.test(t.title))
  const actions=adTasks.length?'<section><div class="ba-head"><h2>广告相关任务</h2><a class="ba-link" href="'+urlFor(10)+'#list">跟进任务 →</a></div>'+adTasks.map(t=>'<details class="ba-dimension"><summary><span class="ba-row-title">'+e(t.title)+'</span><span class="ba-row-status">'+e(t.due)+'</span></summary><div class="ba-detail">'+prose(t.reason||'')+(t.criteria?'<h3>验收条件</h3>'+prose(t.criteria):'')+'</div></details>').join('')+'</section>':''
  const details=otherBlock||'<section><h2>广告明细</h2><p class="ba-quiet">本版报告未附活动、广告组或搜索词明细，无法据此判断是否有投放。</p><a class="ba-link" href="'+urlFor(16)+'">查看数据库 →</a></section>'
  return show(context+ad+'<h2>所选诊断报告</h2>'+dimensionsBlock+details+actions+links)
 }
 if(tab===16){
  const sourceReport='<div class="report-strip"><div><p class="ba-report-date">报告区间 · '+e(selected.period_start)+' — '+e(selected.period_end)+'</p><p class="ba-quiet">归档于 '+e(stamp(selected.created_at))+' 北京时间</p></div>'+versionPicker+'</div>'
  return show(context+inventory+'<section><h2>报告引用</h2>'+sourceReport+'</section>'+qualityBlock+proof+otherBlock+links)
 }
 if(tab===9){
  const status='<div class="row"><a href="'+urlFor(16)+'">'+e(qualityTitle)+' · 查看证据 →</a><a class="ba-link" href="'+urlFor(9)+'&amp;view=full">完整报告</a></div>'
  return show(context+'<details class="vs-more"><summary>17 个经营维度 · 展开完整解读</summary>'+table(map)+summary+status+'</details>'+objective+'<details class="vs-more"><summary>报告附表与任务</summary>'+otherBlock+(!goals.length?taskBlock:'')+'</details>')
 }
 return show(context+dimensionsBlock+otherBlock+links)
}
