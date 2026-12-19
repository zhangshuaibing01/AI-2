import {dataTime,timeRange,monthRange,observedDates,timeStamp,fetchSpan} from "./p02_data_time.mjs";
import {loadKeywordAnalysis,keywordReference,keywordAnalysisCard} from "./p02_keyword_analysis.mjs";
import {loadAdCampaigns,adCampaignSection} from "./p02_ad_campaigns.mjs";
import {loadPeriodTraffic} from "./p02_period_traffic.mjs";
import {loadReviewReputation,reviewPeriodSummary} from "./p02_review_reputation.mjs";
import {loadP02EvidenceBasis,diagnosisWindows,dailyDates,loadP02DailySales,loadP02Conversion} from "./p02_diagnosis.mjs";
import {parentMarketScope} from "./p04_competitors.mjs";
import {parentKeywordScope,loadParentKeywords} from "./p05_parent_keywords.mjs";
import {computeMarketModel,normalizePeriod} from "./market.mjs";
import {annualWindow,loadAnnualMarket,loadSalesBenchmark} from "./p02_market_annual.mjs";
import {loadKeywordRanks} from "./p02_keyword_ranks.mjs";
import {fmtPct,selfArgs} from "./keywords_core.mjs";
import {loadPriceCompetitiveness} from "./p02_price_competitiveness.mjs";
import {loadInventoryHealth} from "./p02_inventory_health.mjs";
import {identityListingMetrics} from "./profile_mcp.mjs";

const E=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const arr=v=>Array.isArray(v)?v:[];
const fmt=v=>typeof v==="number"&&Number.isFinite(v)?v.toLocaleString("zh-CN",{maximumFractionDigits:2}):"";
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const card=(title,value,note,href,label="查看详情",visual="",update="",time="")=>'<article class="eo-tile"><div class="eo-tile-head"><h4>'+E(title)+'</h4>'+(href?'<a href="'+E(href)+'">'+E(label)+' ↗</a>':'')+'</div>'+time+'<div class="eo-value'+(!value?' missing':'')+'">'+E(value||"待获取")+'</div>'+visual+'<p>'+E(note)+'</p>'+update+'</article>';
export function trafficStructureCard({observation,legacyObservation,update="",notice="",refresh,window,days,fetchedAt}={}){
 const d=observation||{},total=Number.isFinite(d.total)&&d.total>=0?d.total:null;
 const percent=v=>Number.isFinite(v)&&v>=0&&v<=1?(v>0&&v<0.001?(v*100<0.00005?"<0.0001%":(v*100).toFixed(4)+"%"):(v*100).toFixed(1)+"%"):"—";
 const colors={overview:["#249673","#3979b8","#8193aa"],ad:["#e69830","#ed7550","#dcbc32","#a277c1","#527cae","#8c9aa8"],recommend:["#5b9f68","#307da7","#d5a93d","#aa76b6","#d87584","#7a94a9"]};
 const visual=(title,caption,rows,kind,parentScore)=>{
  const entries=arr(rows).filter(n=>n?.name).sort((a,b)=>(b.score??-1)-(a.score??-1)).map((r,i)=>({...r,color:kind==="overview"&&/自然/.test(r.name)?"#249673":kind==="overview"&&/广告/.test(r.name)?"#3979b8":colors[kind][i%colors[kind].length]}));
  const valid=entries.filter(r=>Number.isFinite(r.ratio)&&r.ratio>=0&&r.ratio<=1);
  const sum=valid.reduce((x,r)=>x+r.ratio,0),segments=[];let at=0;
  // Render source ratios directly, leaving any unallocated share grey. Never
  // invent ratios from scores or normalize a partial response to 100%.
  if(sum>0&&sum<=1.005){for(const r of valid){const end=Math.min(100,at+r.ratio*100);segments.push(r.color+" "+at.toFixed(4)+"% "+end.toFixed(4)+"%");at=end}if(at<100)segments.push("#e9eef2 "+at.toFixed(4)+"% 100%")}
  const donut=segments.length?'<div class="eo-flow-donut" role="img" aria-label="'+E(title+"："+valid.map(r=>r.name+" "+percent(r.ratio)).join("，"))+'" style="background:conic-gradient('+segments.join(",")+')"><span>'+E(Number.isFinite(parentScore)?fmt(parentScore):kind==="overview"?"自然 / 广告":kind==="ad"?"广告渠道":"推荐来源")+(Number.isFinite(parentScore)?'<small>流量分</small>':"")+'</span></div>' :entries.length?'<div class="eo-flow-nochart">占比'+(sum>1.005?"合计待核对":"待获取")+'</div>':"";
  const legend=entries.length?'<div class="eo-flow-legend"><div class="eo-flow-legend-head"><span>来源</span><span>流量分</span><span>占比</span></div>'+entries.map(r=>'<div class="eo-flow-line"><span class="eo-flow-name"'+(r.wholeName&&r.wholeName!==r.name&&r.wholeName!=="-"?' title="'+E(r.wholeName)+'"':'')+'><i style="background:'+r.color+'"></i>'+E(r.name)+'</span><strong>'+E(Number.isFinite(r.score)&&r.score>=0?fmt(r.score):"—")+'</strong><b>'+E(percent(r.ratio))+'</b></div>').join("")+'</div>':'<p class="eo-flow-empty">SIF 未返回此组渠道数据</p>';
  return '<section class="eo-flow-section"><h5>'+E(title)+'</h5><p>'+E(caption)+'</p>'+donut+legend+(segments.length&&sum<0.995?'<small class="eo-flow-gap">灰色：未覆盖比例</small>':"")+'</section>';
 };
 const has=total!==null||[d.overview,d.ad,d.recommend].some(x=>arr(x).length)||d.mode==="dated";
 const organic=arr(d.overview).find(n=>/自然/.test(n.name)||/^(?:nf|natural|organic)$/i.test(n.key)),ad=arr(d.overview).find(n=>/广告/.test(n.name)||/^(?:ad|ads)$/i.test(n.key));
 const recAd=arr(d.ad).find(n=>/^(recommend|recsp)$/i.test(n.key)||/SP.*推荐/.test(n.name));
 const recRows=arr(d.recommend),recSum=recRows.reduce((sum,row)=>sum+(row.score??0),0);
 const recMatched=recRows.length>0&&recRows.every(row=>Number.isFinite(row.score))&&Number.isFinite(recAd?.score)&&Math.abs(recSum-recAd.score)<=Math.max(0.05,recAd.score*0.0001);
 const label=Number.isFinite(organic?.ratio)&&Number.isFinite(ad?.ratio)&&organic.ratio+ad.ratio>0?(ad.ratio>organic.ratio?"广告流量主导":ad.ratio<organic.ratio?"自然流量主导":"自然与广告均衡"):"";
 const date=Number.isFinite(d.checkedAt)?new Date(d.checkedAt*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"";
 const status=refresh?.state==="failed"?"最近更新失败，保留有效历史 · "+(refresh.note||"请重试"):refresh?.state==="partial"?refresh.note:"";
 const historical=legacyObservation?.values?.totalScore?.["近30天"];
 const relative=d.mode==="relative"||!d.mode&&[7,30].includes(days);
 const period=relative?(d.period||"近"+days+"天")+"（SIF 原生周期，起止日期未返回）":timeRange(d.window||window)+" · 美西自然日";
 const timing=dataTime(period,[["最近有效获取（北京时间）",timeStamp(fetchedAt||d.checkedAt)],...(relative&&window?[["所选管理区间",timeRange(window)]]:[])]);

 const content=has?'<div class="eo-flow-top"><div><p>总流量得分</p><strong class="eo-flow-score">'+E(total!==null?fmt(total):"—")+'</strong></div>'+(label?'<span class="eo-flow-tag">'+E(label)+'</span>':"")+'</div><p class="eo-flow-time">'+E(d.period||"周期待获取")+' · SIF 单 ASIN '+(d.mode==="dated"?"逐日流量分合计":"原生周期流量得分")+(date?' · 更新于 '+E(date):"")+'</p><div class="eo-flow-groups">'+visual("自然 / 广告流量","占总流量得分",d.overview,"overview",total)+visual("广告渠道构成","占广告流量得分",d.ad,"ad",ad?.score)+visual("推荐来源分解",recMatched?"占SP(推荐)流量得分":"占推荐来源得分",d.recommend,"recommend",recMatched?recAd.score:null)+'</div><p class="eo-flow-foot">'+E(d.note||"各组占比按 SIF 返回的上层比例展示；流量分不是实际访问人数或点击数。")+(d.mode==="dated"?" · 总流量分覆盖 "+E(d.valid+"/"+d.totalDays)+" 天。":"")+' 流量分不是实际访问人数或点击数。</p>':'<div class="eo-value missing">流量结构待获取</div><p>点击手动更新，从 SIF 获取总流量分及各渠道得分、占比。</p>'+(Number.isFinite(historical?.mean)?'<p class="eo-flow-foot">历史趋势参考：近30天日均总流量分 '+E(fmt(historical.mean))+'（非本卡片期间总分）</p>':"");
 return '<article class="eo-tile eo-flow-card" id="eo-traffic"><div class="eo-tile-head"><h4>流量结构</h4></div>'+timing+(notice?'<p class="eo-refresh-notice" role="status">'+E(notice)+'</p>':"")+content+(status?'<p class="eo-refresh-notice" role="status">'+E(status)+'</p>':"")+update+'</article>';
}
const group=(name,body,kind="")=>'<section class="eo-group '+E(kind)+'"><h3>'+E(name)+'</h3><div class="eo-grid">'+body+'</div></section>';
const verifiedValue=(p,key)=>p?.values?.[key]?.verified&&Number.isFinite(p.values[key].value)?p.values[key]:null;
const SERIES_DAYS=[7,14,30,90,180];
const seriesDays=value=>SERIES_DAYS.includes(Number(value))?Number(value):30;
const selectedPerf=(d,days)=>arr(d?.perfs).find(p=>p.window?.label==="近"+days+"天");
const validRange=(window,days)=>window&&/^\d{4}-\d{2}-\d{2}$/.test(window.start||"")&&/^\d{4}-\d{2}-\d{2}$/.test(window.end||"")&&(Date.parse(window.end)-Date.parse(window.start))/86400000===days-1;
export function seriesPeriod(_parent,requested,now=new Date()){
 const days=seriesDays(requested),window=diagnosisWindows(now).find(w=>w.label==="近"+days+"天");
 return {days,window,comparable:true,status:"最近完整自然日"};
}
const stamp=at=>at?new Date(at*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"尚未取得";
const previousRange=(range,days)=>({start:new Date(Date.parse(range.start)-days*86400000).toISOString().slice(0,10),end:new Date(Date.parse(range.start)-86400000).toISOString().slice(0,10)});
export function periodOperatingPerf(data,conversion,range,previous=false){
 const exact=p=>p?.window?.start===range.start&&p?.window?.end===range.end;
 const archived=arr(data?.perfs).find(exact),at=previous?conversion?.priorAt:conversion?.currentAt;
 const scope=previous?conversion?.priorWindow:conversion?.window,current=previous?conversion?.previous:conversion?.current;
 // Exact-date snapshot wins; no filling newly missing fields with old values.
 if(at&&scope?.start===range.start&&scope?.end===range.end&&current?.operating&&at>=(data?.checkedAt||0))return {window:range,values:current.operating,source:"query_product_performance_asin_lists",checkedAt:at};
 return archived?{...archived,checkedAt:data?.checkedAt||0}:null;
}
export function selectedSalesTrend(data,conversion,range,days){
 const prior=previousRange(range,days),cur=periodOperatingPerf(data,conversion,range),prev=periodOperatingPerf(data,conversion,prior,true);
 const point=p=>{const v=verifiedValue(p,"units");return v&&v.unit==="件"&&Number.isSafeInteger(v.value)&&v.value>=0?{window:p.window,value:v.value,field:v.field,currency:v.currency,source:p.source,at:p.checkedAt}:null};
 const current=point(cur),previous=point(prev),paired=current&&previous&&current.field&&current.field===previous.field&&current.currency===previous.currency&&current.source===previous.source;
 const delta=paired&&previous.value>0?(current.value/previous.value-1)*100:null;
 const state=!paired?["趋势待判定","neutral"]:previous.value===0?current.value===0?["连续周期无销量","down"]:["从零恢复出单","up"]:delta>=15?["明显增长","up"]:delta<=-15?["明显下滑","down"]:["销量相对平稳","neutral"];
 return {current,prior:paired?previous:null,delta,label:state[0],tone:state[1],days};
}
// No parent totals are substituted for a selected child. The share denominator
// can use the shared monitored competitor cohort, not the parent ASIN's own sales.
export function childSampleShare({market,product,perf,period,hasParent}){
 const units=verifiedValue(perf,"units");
 const verified=units&&units.unit==="件"&&Number.isInteger(units.value)&&units.value>=0&&perf.window?.start===period.start&&perf.window?.end===period.end;
 const observations=arr(market.observations).filter(o=>o.subject_type==="competitor"||!hasParent&&!verified&&o.subject_type==="self");
 const competitors=arr(market.competitors).filter(c=>c.asin!==product.asin&&(!hasParent||c.asin!==product.parentAsin));
 if(verified)observations.push({subject_type:"self",subject_asin:product.asin,metric:"sales",value:units.value,nature:"actual",source:"领星已核实 ASIN 销量",unit:"件",period_start:period.start,period_end:period.end});
 const model=computeMarketModel({competitors,observations,period});
 if(model.ownShare.status==="ok"&&(model.demand.missing_count||model.demand.duplicates.length||model.demand.overlaps.length))return {status:"missing",share_pct:null,note:"竞品当期可比销量覆盖不足（"+model.demand.valid_count+"/"+model.demand.active_count+"），暂不计算份额"};
 return {...model.ownShare,note:model.ownShare.status==="ok"?(hasParent?"当前子ASIN · 共享竞品监控样本份额，非全市场":"当前ASIN · 监控竞品样本份额，非全市场"):model.ownShare.note};
}
// Sales performance answers change and direction, independently of the
// totals selector. All actual comparisons use aligned, verified ASIN windows.
export function salesPerformance(data){
 const perf=label=>arr(data?.perfs).find(p=>p.window?.label===label);
 const point=(label,days)=>{const p=perf(label),v=verifiedValue(p,"units");return v&&v.unit==="件"&&Number.isSafeInteger(v.value)&&v.value>=0&&validRange(p.window,days)?{window:p.window,value:v.value,field:v.field,currency:v.currency,source:p.source}:null};
 const same=(a,b)=>a&&b&&a.field&&a.field===b.field&&a.currency===b.currency&&a.source===b.source;
 const adjacent=(a,b)=>a&&b&&Date.parse(b.window.start)-Date.parse(a.window.end)===86400000;
 const current=point("近30天",30),prior=point("前30天",30),long=point("近90天",90);
 const pair=same(current,prior)&&adjacent(prior,current);
 let far=point("第61至90天",30);
 if(!(same(far,prior)&&adjacent(far,prior)&&pair))far=null;
 // A verified 90-day aggregate ending on the exact same day permits a
 // non-negative disjoint 30-day residual. It is explicitly marked derived.
 if(!far&&pair&&same(long,current)&&long.window.end===current.window.end&&long.value>=current.value+prior.value){
  const end=new Date(Date.parse(prior.window.start)-86400000).toISOString().slice(0,10);
  far={window:{start:long.window.start,end},value:long.value-current.value-prior.value,derived:true};
 }
 const change=(a,b)=>a&&b&&a.value>0?(b.value/a.value-1)*100:null;
 const delta=pair?change(prior,current):null,earlier=far&&pair?change(far,prior):null;
 const seven=point("近7天",7),fourteen=point("近14天",14);
 let weekly=null;
 if(same(seven,fourteen)&&seven.window.end===fourteen.window.end&&fourteen.value>=seven.value){
  const previous=fourteen.value-seven.value;
  weekly={current:seven.value,previous,delta:previous>0?(seven.value/previous-1)*100:null,window:seven.window};
 }
 let label="趋势待判定",tone="neutral";
 if(pair){
  if(prior.value===0){label=current.value===0?"连续30天无销量":"从零恢复出单";tone=current.value===0?"down":"up"}
  else if(delta>=15){label=earlier!==null&&earlier>=15?"连续增长":"明显增长";tone="up"}
  else if(delta<=-15){label=earlier!==null&&earlier<=-15?"连续下滑":"明显下滑";tone="down"}
  else label="销量相对平稳";
 }
 return {label,tone,current,prior:pair?prior:null,far,delta,earlier,weekly};
}
const signed=v=>v===null||!Number.isFinite(v)?"—":(v>0?"+":"")+fmt(v)+"%";
export function dailySalesChart({points=[],valid=0,total=points.length,days=total,window,active=false,updatedAt=0}={}){
 const rows=arr(points),values=rows.filter(x=>Number.isSafeInteger(x.units)&&x.units>=0);
 const w=440,h=132,left=37,right=20,top=10,bottom=24,iw=w-left-right,ih=h-top-bottom;
 const max=Math.max(1,...values.map(p=>p.units)),step=Math.max(1,Math.ceil(max/3)),axisMax=step*3;
 const px=i=>left+iw*i/Math.max(1,rows.length-1),py=v=>top+ih*(1-v/axisMax);
 const grids=Array.from({length:4},(_,i)=>'<line x1="'+left+'" y1="'+py(step*i)+'" x2="'+(w-right)+'" y2="'+py(step*i)+'" class="eo-daily-grid"/><text x="'+(left-6)+'" y="'+(py(step*i)+4)+'" text-anchor="end">'+E(fmt(step*i))+'</text>').join("");
 const tickCount=Math.min(days<=7?7:days<=14?7:6,rows.length);
 const ticks=tickCount<2?[0]:[...new Set(Array.from({length:tickCount},(_,i)=>Math.round(i*(rows.length-1)/(tickCount-1))))];
 const axis=ticks.map(i=>rows[i]?'<text x="'+px(i).toFixed(2)+'" y="'+(h-6)+'" text-anchor="middle">'+E(rows[i].date.slice(5))+'</text>':"").join("");
 let paths=[],seg=[];
 for(let i=0;i<rows.length;i++){const r=rows[i];if(Number.isSafeInteger(r.units)&&r.units>=0)seg.push(px(i).toFixed(2)+","+py(r.units).toFixed(2));else{if(seg.length>1)paths.push(seg);seg=[]}}
 if(seg.length>1)paths.push(seg);
 const lines=paths.map(p=>'<polyline class="eo-daily-line" points="'+p.join(" ")+'"/>').join("");
 const dots=rows.map((r,i)=>Number.isSafeInteger(r.units)&&r.units>=0?'<circle class="eo-daily-dot" cx="'+px(i).toFixed(2)+'" cy="'+py(r.units).toFixed(2)+'" r="'+(days>30?1.65:3)+'"><title>'+E(r.date+" · "+fmt(r.units)+" 件")+'</title></circle>':"").join("");
 const summary="近"+days+"天逐日销量 · "+valid+"/"+total+" 天";
 const empty=values.length?"":'<div class="eo-daily-empty">'+(active?"正在读取逐日销量":"尚未取得逐日销量")+'<br><small>'+(active?"数据取得后自动显示":"选择天数或点击更新曲线读取")+'</small></div>';
 const dailyTime=dataTime(timeRange(window)+" · 美西时间",[["逐日销量最近有效获取（北京时间）",timeStamp(updatedAt)]]);
 return '<div class="eo-daily-block"><div class="eo-daily-head"><strong>'+E("近"+days+"天销量趋势")+'</strong><span>已获取 '+E(valid+"/"+total+" 天")+'</span></div><div class="eo-daily-plot"><svg viewBox="0 0 '+w+' '+h+'" class="eo-daily-svg" role="img" aria-label="'+E(summary+"，横轴为日期，缺失不连线")+'">'+grids+axis+lines+dots+'</svg>'+empty+'</div><p class="eo-daily-foot">'+E(valid===total&&total>0?"逐日合计 "+fmt(values.reduce((n,p)=>n+p.units,0))+" 件":"缺失日期留空，不按零销量计")+'</p><details class="eo-sales-basis"><summary>逐日销量明细</summary>'+dailyTime+(values.length?'<div class="eo-daily-list">'+rows.map(r=>'<span>'+E(r.date)+'</span><strong>'+E(r.units===null||r.units===undefined?"待获取":fmt(r.units)+" 件")+'</strong>').join("")+'</div>':'')+'</details></div>';
}
function salesPerformanceCard({trend,update,dailyUpdate,daily,dailyStatusUrl,notice}){
 const {current,prior,delta,days}=trend,points=[{label:"前"+days+"天",p:prior},{label:"近"+days+"天",p:current}];
 const chart=dailySalesChart(daily);
 const verifiedSum=daily.valid===daily.total&&daily.total>0?daily.points.reduce((n,p)=>n+p.units,0):null;
 const mismatch=verifiedSum!==null&&current&&verifiedSum!==current.value;
 const salesTime=dataTime(timeRange(daily.window)+" · 美西时间",[["本期汇总获取（北京时间）",timeStamp(current?.at)],["环比前期",daily.window?.start?timeRange(previousRange(daily.window,days)):"待获取"],["前期汇总获取（北京时间）",timeStamp(prior?.at)]]);
 const periodUnits=(label,item)=>'<div><span>'+label+'</span><strong>'+E(item?fmt(item.value)+" 件":"待获取")+'</strong></div>';
 const overview='<div class="eo-sales-summary"><div class="eo-sales-head"><strong class="eo-sales-state '+E(trend.tone)+'">'+E(trend.label)+'</strong><span class="eo-sales-change '+E(trend.tone)+'">'+E(delta!==null?signed(delta):"")+'</span></div><div class="eo-unit-pair">'+periodUnits("近"+days+"天",current)+periodUnits("上期"+days+"天",prior)+'</div><p>领星实际销量 · 等长周期环比</p></div>';
 return '<article class="eo-tile" id="eo-sales-performance" data-daily-active="'+(daily?.active?"1":"0")+'" data-daily-status-url="'+E(dailyStatusUrl)+'"><div class="eo-tile-head"><h4>销量表现</h4></div>'+salesTime+'<div class="eo-sales-visual">'+overview+'<div class="eo-chart-area"><p class="eo-refresh-notice" role="status" data-daily-notice '+(!notice?'hidden':'')+'>'+E(notice)+'</p>'+chart+(mismatch?'<p class="eo-refresh-notice">完整逐日合计与区间汇总不一致，需重新核对；不使用曲线合计覆盖领星汇总。</p>':"")+'</div></div><div class="eo-mini-actions"><details class="eo-sales-basis"><summary>查看趋势依据</summary>'+points.filter(x=>x.p).map(x=>'<p>'+E(x.label+'：'+x.p.window.start+' 至 '+x.p.window.end+' · '+fmt(x.p.value)+' 件 · '+stamp(x.p.at))+'</p>').join("")+'<p>相邻等长周期变化≥15%为明显增长、≤−15%为明显下滑，其余相对平稳；缺少同口径前期时不判断趋势。</p></details>'+dailyUpdate+update+'</div></article>';
}
// Keep all market-share operations inside the current overview and retain
// the selected ASIN and management period on return.
export function marketShareCard({benchmark,href,notice,window}){
 const b=benchmark?.share||{},valid=Number.isFinite(b.share)&&b.share>=0&&b.share<=100;
 const pct=v=>Number.isFinite(v)?fmt(v)+"%":"—";
 const hasChange=valid&&Number.isFinite(b.change);
 const tone=hasChange?(b.change>0?"up":b.change<0?"down":"steady"):"unknown";
 const change=hasChange?(b.change>0?"↑ "+fmt(b.change)+" 个百分点":b.change<0?"↓ "+fmt(-b.change)+" 个百分点":"份额持平"):"环比待获取";
 const position=valid?b.label||"占有水平待判定":"待判定";
 const badgeTone=valid?({"样本头部":"head","样本中游":"middle","样本尾部":"tail"}[position]||"unknown"):"unknown";
 const rank=valid&&Number.isInteger(b.rank)&&Number.isInteger(b.valid)?"第 "+b.rank+" / "+(b.valid+1)+" 位":"—";
 const judgment=valid?"当前处于监控"+position+"，"+(hasChange?b.change>0?"市场占有率较上月提升。":b.change<0?"市场占有率较上月下降。":"市场占有率较上月持平。":"上月份额待补齐，暂不判断环比。"):(b.note||benchmark?.note||"市场份额数据待获取");
 const form='<div class="eo-update"><form method="post" data-market-loading action="'+E(href("/products/overview"))+'"><input type="hidden" name="action" value="update_child_market_share"><button type="submit">更新市场份额</button></form><small>SIF · 按需更新自身及直接竞品，预计最多41点/次</small></div>';
 const history=valid?'<div class="eo-share-months">'+arr(b.points).map(p=>'<div><span>'+E(p.month)+'</span><strong>'+E(pct(p.share))+'</strong></div>').join("")+'</div>':"";
 const bar=valid?'<div class="eo-share-bar" role="img" aria-label="'+E("自身 "+pct(b.share)+"，其他有效竞品 "+pct(100-b.share))+'"><span style="width:'+b.share.toFixed(5)+'%"></span></div><div class="eo-share-legend"><span>自身 '+E(pct(b.share))+'</span><span>其他竞品 '+E(pct(100-b.share))+'</span></div>':"";
 const compared=Number.isFinite(benchmark?.median)&&benchmark.median>=0&&Number.isFinite(b.own)&&b.own>=0&&benchmark?.month===b.month;
 const relative=compared&&[benchmark.relative,benchmark.growth,benchmark.peerGrowth].every(Number.isFinite);
 const comparison=compared?'<div class="eo-share-comparison"><h5>竞品销量对比</h5><div class="eo-share-metrics"><div><span>自身月销量预估</span><strong>'+E(fmt(b.own))+' 件</strong></div><div><span>直接竞品销量中位</span><strong>'+E(fmt(benchmark.median))+' 件</strong></div></div>'+(relative?'<p>月销量变化：自身 <strong>'+E(signed(benchmark.growth))+'</strong> · 固定竞品 '+E(signed(benchmark.peerGrowth))+'（'+E(benchmark.fixedCount)+'个）</p><p>'+E(benchmark.relative>0?"快于样本 "+fmt(benchmark.relative)+" 个百分点":benchmark.relative<0?"慢于样本 "+fmt(-benchmark.relative)+" 个百分点":"与样本增速相同")+'</p>':'<p>同月、同来源的SIF销量预估；相对增速待补齐。</p>')+'</div>':"";
 const timing=dataTime(monthRange(b.month||benchmark?.month)+" · SIF 自然月预估",[["自身有效获取（北京时间）",timeStamp(benchmark?.ownFetchedAt)],["竞品采集时间（北京时间）",fetchSpan(benchmark?.peerFetchedTimes||[])]]);
 const breakdown='<div class="eo-share-metrics"><div><span>当前样本排名</span><strong>'+E(rank)+'</strong>'+(valid&&b.ties?'<small>（并列）</small>':"")+'</div><div><span>头部产品份额</span><strong>'+E(valid?pct(b.leaderShare):"—")+'</strong></div></div>';
 return '<article class="eo-tile eo-share-card" id="eo-market-share"><div class="eo-tile-head"><h4>市场份额</h4><span class="eo-share-badge '+badgeTone+'">'+E(position)+'</span></div>'+timing+(notice?'<p class="eo-refresh-notice" role="status">'+E(notice)+'</p>':"")+'<span class="eo-share-month">监控样本份额</span><div class="eo-share-main"><strong class="eo-share-value'+(!valid?' missing':'')+'">'+E(valid?pct(b.share):"待获取")+'</strong><span class="eo-share-direction '+tone+'">'+E(change)+'</span></div>'+bar+breakdown+'<div class="eo-mini-context"><span>有效直接竞品 '+E((b.valid||0)+"/"+(b.total||0))+'</span>'+(window?'<span>暂无同口径竞品日销量，仅供自然月参考</span>':'')+'</div>'+(valid?'':'<p class="eo-share-judgment">'+E(judgment)+'</p>')+'<div class="eo-mini-actions"><details class="eo-sales-basis"><summary>竞品销量对比 · 查看详情</summary>'+(window?'<p>所选 '+E(window.start+' 至 '+window.end)+' 暂无同口径竞品日销量，份额按 SIF 自然月展示。</p>':'')+comparison+'<p class="eo-share-judgment">'+E(judgment)+'</p>' +(valid?'<p>'+(compared?'':'自身预估 '+E(fmt(b.own))+' 件 · ')+'有效样本合计 '+E(fmt(b.sampleUnits))+' 件（含自身）</p><p>上月份额 '+E(pct(b.previous))+' · 近12个月（固定 '+b.valid+' 个直接竞品）</p>'+history:'')+'<p>月销量预估：自身 ÷（自身＋有效直接竞品），仅为监控样本份额，非 Amazon 全市场份额。至少5个竞品且覆盖80%；按（低于自身的竞品数量＋并列数量×0.5）/有效竞品数判断：前25%为头部，后25%为尾部，其余中游。使用 SIF 预估，不与领星实际销量混排。历史仅在固定样本齐全且分母大于0时计算，不补零。排除自身父子体、重复及父子重叠样本。</p></details>'+form+'</div></article>';
}
// Display each manually entered keyword, not unrelated ASIN signal rows.
function keywordRankCard({data,href,notice}){
 const d=data||{},rows=arr(d.rows);
 const rankCell=(value,date,observed,raw,old)=>'<td><strong class="'+(value==null?'eo-rank-empty':'')+'">'+E(value==null?(observed?"未观测":raw?"格式待核对":d.attemptedAt?"未取得":"待更新"):typeof value==="number"?"#"+value:value)+'</strong>'+(old?'<small class="eo-rank-old">上次数据</small>':"")+(value!=null||date?'<small>'+E(date||"抓取日未返回")+'</small>':"")+(raw?'<small class="eo-rank-raw">SIF 原值：'+E(raw)+'</small>':"")+'</td>';
 const table=rows.length?'<div class="eo-rank-scroll" tabindex="0" aria-label="已录入关键词排名列表，可滚动查看全部"><table class="eo-rank-table"><thead><tr><th scope="col">关键词</th><th scope="col">自然排名</th><th scope="col">广告排名<br><small>SP常规</small></th></tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+E(r.keyword)+(r.stale?'<small class="eo-rank-old">上次数据</small>':"")+'</th>'+rankCell(r.natural,r.naturalDate,r.naturalObserved,r.naturalRaw,r.naturalOld)+rankCell(r.sp,r.spDate,r.spObserved,r.spRaw,r.spOld)+'</tr>').join("")+'</tbody></table></div>':'<p>'+E(d.note||"尚未录入关键词，请先在关键词库维护。")+'</p>';
 const update=rows.length?'<div class="eo-update"><form method="post" data-market-loading action="'+E(href("/products/overview"))+'"><input type="hidden" name="action" value="update_child_keyword_ranks"><button type="submit">更新关键词排名</button></form><small>SIF · 最多3页/约9点</small></div>':'<div class="eo-update"><a href="'+E(href(d.sourceScope==="当前ASIN词库"?"/products/keywords-ads":"/products/keyword-library"))+'">录入关键词</a></div>';
 const timing=dataTime("近7天最后一次抓取（SIF 相对周期）",[["实际已返回的排名观测日期",observedDates(rows.flatMap(r=>[r.naturalDate,r.spDate]))],["最近有效获取（北京时间）",timeStamp(d.fetchedAt)]]);
 const count='<div class="eo-rank-count"><div><small>自然位已观测</small><strong>'+E(d.natural||0)+' / '+rows.length+'</strong></div><div><small>SP广告位已观测</small><strong>'+E(d.sp||0)+' / '+rows.length+'</strong></div></div>';
 return '<article class="eo-tile" id="eo-keyword-ranks"><div class="eo-tile-head"><h4>关键词排名</h4><a href="'+E(href(d.sourceScope==="当前ASIN词库"?"/products/keywords-ads":"/products/keyword-library"))+'">关键词库 ↗</a></div>'+timing+(notice?'<p class="eo-refresh-notice" role="status">'+E(notice)+'</p>':"")+'<p>SIF · 当前ASIN最新排名快照（近7天最后一次抓取，独立口径） · '+E(d.sourceScope||"词库")+'</p>'+(rows.length?count:"")+table+(rows.length?'<p>本次已匹配 '+E(d.matched||0)+'/'+rows.length+' 个词；匹配关键词不代表取得排名；未观测/未取得不等于无排名或未投广告。'+(d.fetchedAt?' 上次有效获取：'+E(new Date(d.fetchedAt*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false})):"")+'</p>':"")+update+'</article>';
}
const money=v=>v&&v.currency?fmt(v.value)+" "+v.currency:"";
const profitLabel=v=>v?.field==="net_profit"?"净利润":v?.field==="gross_profit"?"毛利润":"已映射利润口径";
const scopeWhere="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
function marketConversionComparison(m,c,window){
 if(!m||!Number.isFinite(m.rate))return '<section class="eo-cvr-market"><h5>市场转化率对比</h5><p>'+E(m?.note||(m?.total?"已录入 "+m.total+" 个关键词，尚无同一统计周且可核实的市场点击转化率及点击量。":"尚无可比较的市场关键词数据。"))+'</p>'+(m?.keywordHref?'<a href="'+E(m.keywordHref)+'">前往关键词库更新市场数据 ↗</a>':'')+'</section>';
 const date=m.window.start+" 至 "+m.window.end,own=m.sameWeek||{},covered=m.adequate&&m.recent,hasWeek=covered&&(Number.isFinite(own.cvr)||Number.isFinite(own.adCvr));
 const useSelected=!hasWeek&&covered&&m.within,compare=hasWeek?own:useSelected?c:{},scale=Math.max(m.rate,Number.isFinite(compare.cvr)?compare.cvr:0,Number.isFinite(compare.adCvr)?compare.adCvr:0,.01);
 const delta=v=>{if(!Number.isFinite(v))return "待获取";const d=(v-m.rate)*100;return (d>0?"+":d<0?"−":"")+Math.abs(d).toFixed(2)+" 个百分点"};
 const row=(label,v,kind)=>'<div class="eo-cvr-compare-row"><div class="eo-cvr-compare-label"><span>'+E(label)+'</span><strong>'+E(Number.isFinite(v)?fmtPct(v):"待获取")+'</strong>'+(kind!=="market"&&Number.isFinite(v)?'<small>'+E(delta(v))+'</small>':'')+'</div><div class="eo-cvr-compare-track" aria-hidden="true">'+(Number.isFinite(v)?'<span class="'+kind+'" style="width:'+Math.min(100,Math.max(0,v/scale*100)).toFixed(2)+'%"></span>':'')+'</div></div>';
 const caption=hasWeek?"同一统计周数值对照 · 领星 vs SIF":useSelected?"所选周期与市场周数值对照（非同周）":"市场参考样本";
 return '<section class="eo-cvr-market"><div class="eo-cvr-market-head"><h5>市场转化率对比</h5><span>'+E(m.valid+"/"+m.total+" 个词")+'</span></div><p>'+E(date+" · SIF "+(m.sourceScope||"词库"))+'</p><div class="eo-cvr-market-number"><div><span>市场关键词点击转化率</span><strong>'+E(fmtPct(m.rate))+'</strong></div><small>'+E(fmt(m.clicks)+" 次样本点击（估算）")+'</small></div><div class="eo-cvr-compare"><p>'+E(caption)+'</p>'+row("市场关键词点击转化率",m.rate,"market")+(hasWeek||useSelected?row("自身商品整体转化率",compare.cvr,"own")+row("自身广告转化率",compare.adCvr,"ad"):'')+'</div><p class="eo-cvr-market-note">'+E(!m.adequate?"样本覆盖不足（至少3词且80%覆盖才展示差值）。":!m.recent?"市场数据已滞后所选区间35天以上，暂不计算差值。":hasWeek?"已对齐统计周。市场点击、商品会话和广告点击的定义及归因不同，差值仅供运营参考。":useSelected?"当前先对照所选周期；点击更新转化能力可补齐同周自身数据。不同统计口径，差值仅供运营参考。":"市场周不在所选周期内，暂不计算跨期差值；更新转化能力可补齐同周自身数据。")+'</p><details class="eo-sales-basis"><summary>市场基准依据与词明细</summary><p>市场样本 = Σ（同周关键词点击转化率 × 估算点击量）÷ Σ（同周估算点击量）。仅使用当前词库未归档词、SIF market_assess_keyword_promotion 中同一周的 click_cvr 和 clicks_week，不补零，不把关键词市场点击转化率当成竞品商品整体或广告转化率。关键词样本可能重叠，非整个类目的真实转化率。</p><div class="eo-cvr-words"><table><thead><tr><th>关键词</th><th>点击量</th><th>市场CVR</th></tr></thead><tbody>'+arr(m.rows).map(r=>'<tr><td>'+E(r.keyword)+'</td><td>'+E(fmt(r.clicks))+'</td><td>'+E(fmtPct(r.rate))+'</td></tr>').join("")+'</tbody></table></div></details>'+(m.keywordHref?'<a href="'+E(m.keywordHref)+'">前往关键词库更新市场数据 ↗</a>':'')+'</section>';
}
export function conversionCard({data={},sku="",window=data.window,marketYear}={}){
 const c=data.current||{},p=data.previous||{},pct=v=>Number.isFinite(v)?fmtPct(v):"待获取",n=v=>Number.isFinite(v)?fmt(v):"—";
 const pp=(v,old)=>{if(!Number.isFinite(v)||!Number.isFinite(old))return '<small>环比待获取</small>';const d=(v-old)*100;return '<small class="'+(d>0?"eo-cvr-up":d<0?"eo-cvr-down":"")+'">'+E((d>0?"+":"")+d.toFixed(2)+" 个百分点 · 对前期")+'</small>'};
 const metric=(name,v,old,desc)=>'<div class="eo-cvr-metric"><span>'+E(name)+'</span><strong class="'+(!Number.isFinite(v)?"missing":"")+'">'+E(pct(v))+'</strong>'+pp(v,old)+'<small>'+E(desc)+'</small></div>';
 const form=data.admissionId&&window?'<div class="eo-update"><form method="post" action="/products/conversion-refresh" data-eo-refresh-form>'+Object.entries({admission:data.admissionId,sku,start:window.start,end:window.end,market_year:marketYear||""}).map(([k,v])=>'<input type="hidden" name="'+E(k)+'" value="'+E(v)+'">').join("")+'<button type="submit">更新转化能力</button></form><small>领星 · 当前 ASIN</small></div>':"";
 return '<article class="eo-tile" id="eo-conversion"><div class="eo-tile-head"><h4>转化能力</h4></div>'+dataTime(timeRange(window)+" · 美西时间",[["本期有效获取（北京时间）",timeStamp(data.currentAt)],["环比前期",timeRange(data.priorWindow)],["前期有效获取（北京时间）",timeStamp(data.priorAt)]])+'<p data-conversion-note role="status" class="eo-refresh-notice" '+(!data.note?'hidden':'')+'>'+E(data.note||"")+'</p><div class="eo-cvr-grid">'+metric("商品整体转化率",c.cvr,p.cvr,"订单量 / 全端会话数")+metric("广告转化率",c.adCvr,p.adCvr,"广告订单量 / 广告点击量")+'</div>'+marketConversionComparison(data.market,c,window)+'<div class="eo-cvr-counts">'+[["全端会话数",c.sessions],["商品订单量",c.orders],["广告点击量",c.clicks],["广告订单量",c.adOrders]].map(([label,v])=>'<div><span>'+E(label)+'</span><strong>'+E(n(v))+'</strong></div>').join("")+'</div><p>销量转化率 '+E(pct(c.unitCvr))+' · 广告 CTR '+E(pct(c.ctr))+'</p><details class="eo-sales-basis"><summary>查看转化依据</summary><p>商品整体转化率 = 商品订单量 ÷ 全端会话数；销量转化率 = 销量件数 ÷ 全端会话数；广告转化率 = 广告订单量 ÷ 广告点击量。缺失或分母为0时不计算。广告归因与整体订单口径不同，不反推自然转化率。</p>'+(data.priorWindow?'<p>前期 '+E(data.priorWindow.start+" 至 "+data.priorWindow.end)+'：商品 '+E(pct(p.cvr))+' · 广告 '+E(pct(p.adCvr))+'</p>':"")+(data.currentAt?'<p>本期有效获取：'+E(new Date(data.currentAt*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}))+'</p>':"")+'</details>'+form+'</article>';
}
// Same snapshot as conversion: current and adjacent prior periods, exact ASIN/store.
// Currency-denominated ratios require the explicitly returned USD currency.
export function advertisingMetrics(data={}){
 const a=data.advertising||{},valid=n=>Number.isFinite(n)&&n>=0;
 const n=v=>valid(v)?v:null,ratio=(x,y)=>valid(x)&&valid(y)&&y>0?x/y:null;
 const currency=a.currency==="USD"?"USD":null;
 const spend=n(a.spend),sales=n(a.sales),totalSales=n(a.totalSales),clicks=n(data.clicks),orders=n(data.adOrders),impressions=n(data.impressions);
 return {currency,spend,sales,totalSales,clicks,orders,impressions,
  acos:currency?ratio(spend,sales):null,roas:currency?ratio(sales,spend):null,tacos:currency?ratio(spend,totalSales):null,
  cpc:currency?ratio(spend,clicks):null,cpa:currency?ratio(spend,orders):null,
  ctr:ratio(clicks,impressions),cvr:ratio(orders,clicks)};
}
export function advertisingPerformanceCard({data={},sku="",window=data.window,marketYear,adData={}}={}){
 const c=advertisingMetrics(data.current),p=advertisingMetrics(data.previous),valid=Number.isFinite;
 const number=v=>valid(v)?fmt(v):"—",pct=v=>valid(v)?fmtPct(v):"—";
 const money=v=>valid(v)?fmt(v)+(c.currency?" "+c.currency:"（币种待核实）"):"—";
 const mult=v=>valid(v)?fmt(v)+"×":"—",delta=(v,old)=>valid(v)&&valid(old)?(v-old)*100:null;
 const pp=(v,old)=>{const d=delta(v,old);return d===null?"前期待获取":(d>0?"+":"")+d.toFixed(2)+" 个百分点"};
 const relative=(v,old)=>valid(v)&&valid(old)&&old>0?(v>=old?"+":"")+((v-old)/old*100).toFixed(1)+"%":valid(v)&&valid(old)?v===old?"持平":"前期为0":"前期待获取";
 const trend=delta(c.acos,p.acos),cvrTrend=delta(c.cvr,p.cvr);
 let judgement="广告效果待获取",tone="";
 if(valid(c.spend)&&c.spend===0&&valid(c.clicks)&&c.clicks===0){judgement="本期无广告点击及花费"}
 else if(valid(c.spend)&&c.spend>0&&c.sales===0){judgement="有广告花费，广告销售额为 0";tone="down"}
 else if(trend!==null){judgement=trend<=-0.01?"广告投入产出效率提升":trend>=0.01?"广告投入产出效率下降":"广告投入产出效率基本持平";tone=trend<=-0.01?"up":trend>=0.01?"down":""}
 else if(cvrTrend!==null){judgement=cvrTrend<=-0.01?"广告转化率下降":cvrTrend>=0.01?"广告转化率提升":"广告转化率基本持平";tone=cvrTrend>=0.01?"up":cvrTrend<=-0.01?"down":""}
 else if(valid(c.acos)||valid(c.cvr)||valid(c.clicks)){judgement="已取得广告数据 · 待前期对比"}
 const hasCounts=[c.clicks,c.orders,c.impressions].some(valid),hasMoney=[c.spend,c.sales].some(valid);
 const metric=(label,value,sub="",subTone="")=>'<div class="eo-cvr-metric"><span>'+E(label)+'</span><strong class="'+(value==="—"?"missing":"")+'">'+E(value)+'</strong>'+(sub?'<small class="'+E(subTone)+'">'+E(sub)+'</small>':"")+'</div>';
 const dataNote=!hasCounts&&!hasMoney?"尚未获取领星广告数据，点击手动更新。":!hasMoney?"已取得广告曝光、点击或订单；广告金额未返回，ACOS、ROAS 等暂不计算。":!c.currency?"广告金额币种尚未核实，暂不计算金额相关指标。":"领星产品表现汇总（包含可能的广告费用分摊），近期归因数据可能回补。";
 const form=data.admissionId&&window?'<div class="eo-update"><form method="post" action="/products/conversion-refresh" data-eo-refresh-form>'+Object.entries({admission:data.admissionId,sku,start:window.start,end:window.end,market_year:marketYear||"",panel:"advertising"}).map(([k,v])=>'<input type="hidden" name="'+E(k)+'" value="'+E(v)+'">').join("")+'<button type="submit">更新广告汇总指标</button></form><small>领星 MCP · 当前 ASIN</small></div>':"";
 const count=(label,value,change)=>'<div><span>'+E(label)+'</span><strong>'+E(value)+'</strong><small>'+E(change)+'</small></div>';
 return '<article class="eo-tile eo-ad-card" id="eo-ad-performance" data-ad-period-active="'+(adData.active?1:0)+'"><div class="eo-tile-head"><h4>广告表现</h4></div>'+dataTime(timeRange(window)+" · 美西时间",[["广告活动获取（北京时间）",timeStamp(adData.fetchedAt)],["商品广告汇总获取（北京时间）",timeStamp(data.currentAt)],["环比前期",timeRange(data.priorWindow)],["前期汇总获取（北京时间）",timeStamp(data.priorAt)]])+adCampaignSection({adData:{admissionId:data.admissionId,...adData},reference:c,sku,window,marketYear})+'<details class="eo-sales-basis"><summary>商品广告汇总指标</summary><p data-conversion-note role="status" class="eo-refresh-notice" '+(!data.note?'hidden':'')+'>'+E(data.note||"")+'</p><div class="eo-ad-judgement '+tone+'">'+E(judgement)+'</div><div class="eo-cvr-grid eo-ad-primary">'+metric("ACOS",pct(c.acos),pp(c.acos,p.acos),trend===null?"":trend<-.01?"eo-cvr-up":trend>.01?"eo-cvr-down":"")+metric("ROAS",mult(c.roas),relative(c.roas,p.roas))+'</div><div class="eo-cvr-grid eo-ad-secondary">'+metric("TACOS",pct(c.tacos),pp(c.tacos,p.tacos))+metric("广告 CVR",pct(c.cvr),pp(c.cvr,p.cvr))+metric("CTR",pct(c.ctr),pp(c.ctr,p.ctr))+metric("CPC",money(c.cpc),relative(c.cpc,p.cpc))+metric("CPA（CPO）",money(c.cpa),relative(c.cpa,p.cpa))+'</div><div class="eo-cvr-counts eo-ad-counts">'+count("广告花费",money(c.spend),relative(c.currency?c.spend:null,p.currency?p.spend:null))+count("广告销售额",money(c.sales),relative(c.currency?c.sales:null,p.currency?p.sales:null))+count("曝光量",number(c.impressions),relative(c.impressions,p.impressions))+count("点击量",number(c.clicks),relative(c.clicks,p.clicks))+count("广告订单量",number(c.orders),relative(c.orders,p.orders))+'</div><p>'+E(dataNote)+'</p><details class="eo-sales-basis"><summary>查看广告判断依据</summary><p>ACOS = 广告花费 ÷ 广告销售额；ROAS = 广告销售额 ÷ 广告花费；TACOS = 广告花费 ÷ 商品销售额；CTR = 点击 ÷ 曝光；CVR = 广告订单 ÷ 点击；CPC = 广告花费 ÷ 点击；CPA（CPO）= 广告花费 ÷ 广告订单。缺失数据或分母为零不计算。</p><p>与相邻等长前期比较；ACOS 未取得时参考广告 CVR。效率变化不代表盈利，不自动判断增减预算。</p>'+(data.priorWindow?'<p>前期：'+E(data.priorWindow.start+" 至 "+data.priorWindow.end)+' · ACOS '+E(pct(p.acos))+' · ROAS '+E(mult(p.roas))+'</p>':"")+(data.currentAt?'<p>本期获取：'+E(new Date(data.currentAt*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}))+'</p>':"")+'</details>'+form+'</details></article>';
}
export function reviewReputationCard({data={},href,notice="",window}={}){
 const c=data.comparison||{},r=data.review||{},s=(window?reviewPeriodSummary(r.summary,window):r.summary)||{},score=c.score||{},valid=Number.isFinite;
 const format=(v,star=false)=>valid(v)?star?v.toFixed(2).replace(/0$/,""):fmt(v):"—";
 const rank=m=>m.rank==null?"排名待获取":(m.ties?"并列 ":"")+"第 "+m.rank+" / "+(m.valid+1)+" 位";
 const tone=label=>label==="样本领先"?"good":label==="样本落后"?"bad":"neutral";
 const metric=(name,m={},star=false)=>'<div class="eo-review-metric"><span>'+E(name)+'</span><strong>'+E(format(m.value,star))+'</strong><small>竞品中位 '+E(format(m.median,star))+'</small><b class="'+tone(m.label)+'">'+E(m.label||"待比较")+' · '+E(rank(m))+'</b></div>';
 const rows=arr(c.peers).sort((a,b)=>(b.fresh&&valid(b.score)?b.score:-1)-(a.fresh&&valid(a.score)?a.score:-1));
 const table=rows.length?'<details class="eo-sales-basis"><summary>竞品评分与评论得分明细</summary><div class="eo-review-table"><table><thead><tr><th>ASIN</th><th>评分</th><th>评论数</th><th>得分</th></tr></thead><tbody>'+rows.map(p=>'<tr><td>'+E(p.asin)+(p.fresh?"":'<small>待更新</small>')+'</td><td>'+E(format(p.rating,true))+'</td><td>'+E(format(p.reviews))+'</td><td>'+E(format(p.score))+'</td></tr>').join("")+'</tbody></table></div><p>分位判断：前25%为领先、后25%为落后，其余为中游；并列按中位分位。至少5个有效竞品且覆盖80%才判断水平。仅限竞品库直接竞品样本；已知同父体只取一个代表，关系未知可能共享评论。评分×评论数为自定义口碑积累分，不是亚马逊官方指标。</p></details>':"";
 const usable=!!r.fetchedAt&&s.window;
 const themes=arr(s.themes),max=Math.max(1,...themes.map(t=>t.count||0));
 const low=usable?'<div class="eo-review-low-head"><div><span>1–3 星评论</span><strong>'+E(s.low??"—")+'<small> / '+E(s.sampled??"—")+' 条有效样本</small></strong></div>'+(s.complete?'<span class="eo-review-status">统计期已覆盖</span>':'<span class="eo-review-status warning">部分样本</span>')+'</div><p>'+E(s.window.start+" 至 "+s.window.end+" · 领星商品 Review 明细")+'</p>'+(themes.length?'<div class="eo-review-themes">'+themes.map(t=>'<div><span>'+E(t.label)+'</span><strong>'+E(t.count)+' 条</strong><i style="--review-bar:'+Math.min(100,t.count/max*100).toFixed(1)+'%"></i></div>').join("")+'</div>':s.low===0?'<p class="eo-review-text">本次有效样本未发现1–3星评论；不代表历史全部评论无差评。</p>':'<p class="eo-review-text">尚无可以明确归类的低星原文问题。</p>')+'<p class="eo-review-foot">按低星原文中的明确问题词组归类，一条评论可含多项问题。'+E((s.withText??0)+" 条有文字，"+(s.unclassified??0)+" 条未归类。"+(s.complete?"": " 来源返回 "+(s.total??"—")+" 条，未全部核实。"))+'</p>':'<p class="eo-review-text">尚未获取该 ASIN 的商品 Review 明细（或所选周期缺少逐日汇总）。点击更新后，从近365天真实1–3星评论按所选日期归纳；不以评分推测差评原因。</p>';
 const timing=dataTime("评分与评论数：当前快照",[["自身采集（北京时间）",timeStamp(c.ownAt)],["有效竞品采集（北京时间）",fetchSpan(rows.filter(x=>x.fresh&&(Number.isFinite(x.rating)||Number.isFinite(x.reviews))).map(x=>x.at))],["差评统计区间",timeRange(window||s.window)+" · 美西时间"],["差评有效获取（北京时间）",usable?timeStamp(r.fetchedAt):"所选区间待获取"]]);
 const status=notice||r.note;
 const form='<div class="eo-update"><form method="post" data-eo-refresh-form action="'+E(href("/products/overview"))+'"><input type="hidden" name="action" value="update_child_reviews"><input type="hidden" name="update_anchor" value="eo-review"><button type="submit">'+(r.active?"刷新评论进度":"更新评论与口碑")+'</button></form><small>领星当前 ASIN + SIF 竞品基本信息（单次最多40个）</small></div>';
 return '<article class="eo-tile eo-review-card" id="eo-review"><div class="eo-tile-head"><h4>评论与口碑</h4><a href="'+E(href("/products/competitors"))+'">竞品库 ↗</a></div>'+timing+(status?'<p class="eo-refresh-notice" role="status">'+E(status)+'</p>':"")+'<div class="eo-review-head"><strong class="'+tone(score.label)+'">'+E(score.label==="样本领先"?"评论综合得分领先":score.label==="样本落后"?"评论综合得分落后":score.label==="样本中游"?"评论综合得分中游":"评论综合水平待判定")+'</strong><small>'+E((score.valid||0)+"/"+(score.total||0)+" 有效直接竞品 · 领星 / SIF")+'</small></div><div class="eo-review-metrics">'+metric("评分 / 5",c.rating,true)+metric("评论数",c.reviews)+metric("评分 × 评论数",score)+'</div><p class="eo-review-foot">'+E(c.ownAt?"当前评分快照（不随天数） "+stamp(c.ownAt)+(c.ownFresh?"":" · 待更新"):"自身评分快照待获取")+' · 竞品最近30天有效快照'+(c.collapsed?' · '+E(c.collapsed)+' 个已知同父体重复样本合并':'')+'</p>'+table+'<section class="eo-review-issues"><h5>主要差评点</h5>'+low+'</section>'+form+'</article>';
}
const overviewCSS=`<style>
.eo-data-time{display:grid;gap:4px;background:#edf3f7;border:1px solid #e0e8ef;border-radius:6px;padding:7px 9px;margin:8px 0 9px;font-size:11px;line-height:1.4;min-width:0;color:#526d83}
.eo-data-time>div{display:flex;flex-wrap:wrap;gap:3px 8px;align-items:baseline}
.eo-data-time span{color:#718496;font-weight:400}.eo-data-time strong{color:#334e67;font-weight:600;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}

.eo-review-card{background:#fff;align-self:start}.eo-review-head{display:flex;flex-direction:column;gap:4px;margin:12px 0 9px}.eo-review-head>strong{font-size:17px;color:#345775}.eo-review-head small{font-size:11px;color:#718498}.eo-review-head .good,.eo-review-metric .good{color:#16744d}.eo-review-head .bad,.eo-review-metric .bad{color:#a05335}.eo-review-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:7px}.eo-review-metric{display:flex;flex-direction:column;gap:5px;min-width:0;padding:8px;background:#f4f7fa;border:1px solid #e1e7ee;border-radius:7px}.eo-review-metric>span,.eo-review-metric>small{font-size:10px;color:#63778b;overflow-wrap:anywhere}.eo-review-metric>strong{font-size:18px;color:#294f6d;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.eo-review-metric>b{font-size:10px;color:#597186;font-weight:600;overflow-wrap:anywhere}.eo-review-card .eo-review-foot{font-size:11px;color:#748597;margin:6px 0}.eo-review-card .eo-sales-basis{margin:9px 0}.eo-review-table{max-height:240px;overflow:auto;margin:8px 0}.eo-review-table table{width:100%;font-size:11px;border-collapse:collapse}.eo-review-table td,.eo-review-table th{padding:5px 3px;border-bottom:1px solid #e3eaf0;text-align:right;white-space:nowrap}.eo-review-table td:first-child,.eo-review-table th:first-child{text-align:left}.eo-review-table th{position:sticky;top:0;background:#eff4f8}.eo-review-table td small{display:block;color:#9b6e2e}.eo-review-issues{border-top:1px solid #dce5ee;padding-top:12px;margin-top:10px}.eo-review-issues h5{font-size:13px;margin:0 0 7px;color:#344f66}.eo-review-low-head{display:flex;align-items:center;justify-content:space-between;gap:7px;margin:7px 0}.eo-review-low-head>div{display:flex;gap:4px;flex-direction:column}.eo-review-low-head span{font-size:11px;color:#687e91}.eo-review-low-head strong{font-size:22px;color:#84613b}.eo-review-low-head strong small{font-size:11px;font-weight:500;color:#718498}.eo-review-status{padding:3px 6px;border-radius:5px;background:#e8f4ed;color:#327149!important;white-space:nowrap}.eo-review-status.warning{background:#fbf3e6;color:#9a6d28!important}.eo-review-themes{display:grid;gap:9px;margin:12px 0}.eo-review-themes>div{display:grid;grid-template-columns:1fr auto;gap:5px;align-items:center;font-size:12px;color:#526c80}.eo-review-themes strong{color:#435f74;font-variant-numeric:tabular-nums;font-size:12px}.eo-review-themes i{grid-column:1/-1;height:6px;border-radius:5px;background:linear-gradient(to right,#b5744b var(--review-bar),#e5ebf0 var(--review-bar))}.eo-review-text{background:#f5f8fb;border-radius:6px;padding:9px!important}.eo-review-card .eo-refresh-notice{margin-top:8px!important}
@container(max-width:420px){.eo-review-metrics{grid-template-columns:1fr}.eo-review-metric{display:grid;grid-template-columns:1fr 1fr}.eo-review-metric>strong{text-align:right}}

.eo-ad-card{background:#fff;align-self:start}.eo-ad-judgement{font-size:15px;font-weight:700;color:#33536d;margin-top:13px;line-height:1.4}.eo-ad-judgement.up{color:#16744d}.eo-ad-judgement.down{color:#a14435}.eo-ad-card .eo-ad-primary{margin:8px 0}.eo-ad-primary .eo-cvr-metric{background:#f3f7fb}.eo-ad-secondary{margin:0 0 12px!important;gap:6px!important}.eo-ad-secondary .eo-cvr-metric{padding:8px!important;gap:3px!important}.eo-ad-secondary .eo-cvr-metric strong{font-size:16px}.eo-ad-secondary .eo-cvr-metric strong.missing{font-size:14px}.eo-ad-counts small{font-size:10px;color:#708396}.eo-ad-counts strong{overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.eo-ad-card .eo-refresh-notice{margin-top:6px!important}.eo-ad-card .eo-sales-basis{margin:8px 0}.eo-ad-card .eo-cvr-metric strong{font-variant-numeric:tabular-nums}

.eo-cvr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}.eo-cvr-metric{display:flex;flex-direction:column;gap:5px;padding:10px;background:white;border:1px solid #e1e8f0;border-radius:7px;min-width:0}.eo-cvr-metric span,.eo-cvr-metric small,.eo-cvr-counts span{font-size:11px;color:#63778a}.eo-cvr-metric strong{font-size:22px;color:#254f7b;overflow-wrap:anywhere}.eo-cvr-metric strong.missing{font-size:15px;color:#8899aa}.eo-cvr-metric .eo-cvr-up{color:#16744d}.eo-cvr-metric .eo-cvr-down{color:#a14435}.eo-cvr-counts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px}.eo-cvr-counts>div{display:flex;flex-direction:column;gap:3px;border-top:1px solid #e1e8f0;padding-top:7px}.eo-cvr-counts strong{font-size:15px;color:#304e68}.eo-refresh-notice[hidden]{display:none}
.eo-cvr-market{border:1px solid #dce5ed;background:#fff;border-radius:8px;padding:12px;margin:0 0 12px;min-width:0}.eo-cvr-market-head{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px}.eo-cvr-market h5{font-size:13px;margin:0;color:#2d4d69}.eo-cvr-market-head>span{font-size:11px;background:#edf5fc;color:#345b7c;border-radius:5px;padding:3px 6px}.eo-cvr-market-number{display:flex;align-items:flex-end;justify-content:space-between;gap:5px;flex-wrap:wrap;margin:10px 0}.eo-cvr-market-number>div{display:flex;flex-direction:column;gap:2px}.eo-cvr-market-number span,.eo-cvr-market-number small{font-size:11px;color:#63778a}.eo-cvr-market-number strong{font-size:24px;color:#345578;line-height:1.2}.eo-cvr-compare{background:#f5f8fb;border-radius:6px;padding:9px;display:grid;gap:8px}.eo-cvr-compare-row{display:grid;gap:4px}.eo-cvr-compare-label{display:flex;align-items:baseline;flex-wrap:wrap;gap:5px;color:#405d76;font-size:11px}.eo-cvr-compare-label strong{font-size:14px;font-variant-numeric:tabular-nums}.eo-cvr-compare-label small{margin-left:auto;font-size:10px;color:#415d78}.eo-cvr-compare-track{height:7px;border-radius:5px;background:#e5ebf0;overflow:hidden}.eo-cvr-compare-track span{display:block;height:100%;border-radius:5px}.eo-cvr-compare-track .market{background:#91a2b3}.eo-cvr-compare-track .own{background:#2776a0}.eo-cvr-compare-track .ad{background:#4b9688}.eo-cvr-market .eo-cvr-market-note{margin-top:7px;font-size:11px}.eo-cvr-market>a{display:inline-block;margin-top:6px;white-space:normal}.eo-cvr-words{max-height:230px;overflow:auto;margin-top:8px}.eo-cvr-words table{width:100%;border-collapse:collapse;font-size:11px;text-align:left}.eo-cvr-words td,.eo-cvr-words th{background:#fff;border-bottom:1px solid #e5ebf0;padding:4px 3px;overflow-wrap:anywhere}.eo-cvr-words th{position:sticky;top:0;background:#f5f8fb}.eo-cvr-words td:not(:first-child),.eo-cvr-words th:not(:first-child){text-align:right;white-space:nowrap}


.eo-page{display:grid;gap:18px;color:#22364b;min-width:0;container-type:inline-size}
.eo-panel{background:#fff;border:1px solid #dfe6ee;border-radius:13px;padding:20px;min-width:0;box-shadow:0 2px 8px #1f365107}
.eo-panel-head{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:17px;padding-bottom:14px;border-bottom:1px solid #e8edf3}
.eo-panel-head>div:first-child{min-width:0}.eo-panel-head h2{font-size:19px;line-height:1.35;margin:0;color:#203a56;font-weight:700;letter-spacing:-.2px}.eo-panel-head p{font-size:12px;color:#697c90;margin:5px 0 0;overflow-wrap:anywhere}.eo-parent-panel .eo-panel-head h2{color:#285986}.eo-child-panel .eo-panel-head h2{color:#203a56}
.eo-group+.eo-group{margin-top:19px}.eo-group h3{font-size:14px;font-weight:650;color:#405970;margin:0 0 10px}
.eo-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.eo-market .eo-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.eo-tile{background:#f9fbfd;border:1px solid #e1e8f0;border-radius:9px;padding:14px 15px;min-width:0;display:flex;flex-direction:column;min-height:105px}
.eo-tile-head{display:flex;justify-content:space-between;align-items:baseline;gap:5px;flex-wrap:wrap}.eo-tile h4{font-size:13px;color:#405c75;margin:0;font-weight:650}.eo-tile a,.eo-structure a{font-size:12px;color:#2d659e;font-weight:600;text-decoration:none;white-space:nowrap}
.eo-value{color:#254f7b;font-weight:700;font-size:22px;line-height:1.35;margin:12px 0 5px;overflow-wrap:anywhere}.eo-traffic-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:14px 0 8px}.eo-traffic-metric{display:flex;flex-direction:column;gap:4px;padding:9px;border-radius:7px;background:#fff;border:1px solid #e1e8f0;min-width:0}.eo-traffic-metric span,.eo-traffic-metric small{font-size:11px;color:#6b7f92}.eo-traffic-metric strong{font-size:19px;line-height:1.2;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.eo-traffic-metric b{font-size:13px;color:inherit}.eo-traffic-metric.organic{color:#278469}.eo-traffic-metric.ad{color:#3274ac}.eo-traffic-bar{height:12px;display:flex;border-radius:6px;overflow:hidden;margin:3px 0 10px;background:#e6edf2}.eo-traffic-bar span:first-child{background:#278469}.eo-traffic-bar span:last-child{background:#3274ac}.eo-value.missing{font-size:16px;color:#8899aa;font-weight:550}.eo-tile p{margin:0;color:#63778a;font-size:12px;line-height:1.65;overflow-wrap:anywhere}

.eo-flow-card{background:#fff;border-color:#e0e7ee}
.eo-flow-top{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:12px 0 4px;flex-wrap:wrap}
.eo-flow-score{font-size:30px;line-height:1.25;color:#233c55;font-weight:750;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.eo-flow-tag{padding:4px 10px;border-radius:16px;background:#eef5fa;color:#2c668f;font-size:12px;font-weight:600}
.eo-flow-card .eo-flow-time{font-size:11px;margin:2px 0 10px;color:#6a7d8d}
.eo-flow-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:8px}
.eo-flow-section{min-width:0;display:flex;flex-direction:column;border:1px solid #e2e8ee;border-radius:9px;padding:10px;background:#f8fafc}
.eo-flow-section h5{font-size:13px;color:#29465e;margin:0;font-weight:700}.eo-flow-section>p{font-size:11px;color:#758492}
.eo-flow-donut{position:relative;display:grid;place-items:center;align-self:center;width:116px;height:116px;flex-shrink:0;border-radius:100%;margin:12px 0 13px}
.eo-flow-donut>span{display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:3px;width:80px;height:80px;border-radius:100%;background:#fff;padding:5px;font-size:11px;font-weight:700;color:#344f64;box-sizing:border-box;font-variant-numeric:tabular-nums}
.eo-flow-donut>span small{font-size:10px;font-weight:500;color:#7d8996}
.eo-flow-nochart{display:grid;place-items:center;min-height:82px;color:#8493a1;font-size:12px}
.eo-flow-legend{display:grid;gap:0;min-width:0}.eo-flow-line,.eo-flow-legend-head{display:grid;grid-template-columns:minmax(0,1fr) 69px 49px;align-items:start;gap:4px;padding:7px 0;border-bottom:1px solid #e4e9ef;font-size:11px;line-height:1.45}
.eo-flow-legend-head>span:nth-child(n+2){text-align:right}.eo-flow-legend-head{font-size:10px;color:#81909b;border-bottom-color:#d9e2e9;padding-top:0}.eo-flow-line:last-child{border:0}
.eo-flow-name{display:flex;align-items:baseline;gap:5px;min-width:0;overflow-wrap:anywhere;color:#485d70}.eo-flow-name i{width:7px;height:7px;flex:0 0 7px;border-radius:2px}
.eo-flow-line strong,.eo-flow-line b{font-weight:650;color:#344e64;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.eo-flow-line b{color:#586e81}
@container(max-width:660px){.eo-flow-groups{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-flow-section:last-child{grid-column:1/-1}}
@container(max-width:400px){.eo-flow-groups{grid-template-columns:1fr}.eo-flow-section:last-child{grid-column:auto}}
.eo-flow-section .eo-flow-empty{padding:13px 0;color:#8797a6}.eo-flow-gap{font-size:10px;color:#81909b;margin-top:5px}.eo-flow-card .eo-flow-foot{font-size:11px;color:#7a8998;margin-top:10px}

.eo-market-head{display:flex;justify-content:space-between;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:10px}.eo-market-head h3{margin:0}.eo-year-nav{display:flex;gap:5px;flex-wrap:wrap;font-size:12px}.eo-year-nav a{color:#526d88;text-decoration:none;border:1px solid #dae4ef;background:#fff;padding:4px 9px;border-radius:5px}.eo-year-nav a[aria-current]{background:#e7f0fa;border-color:#abc4df;color:#235783;font-weight:650}.eo-market-tile{background:#fff;min-height:270px}.eo-market-tile .eo-tile-head{align-items:center}.eo-market-tile .eo-value{margin:10px 0 4px}.eo-market-tile .eo-tile-head h4{font-size:14px;color:#233e59}.eo-market-sub{color:#63788d;font-size:12px;line-height:1.45;margin:2px 0 9px}.eo-market-chart{width:100%;height:auto;display:block;margin:6px auto 10px}.eo-market-chart text{font-size:10px;font-family:system-ui,sans-serif;fill:#6b7e91}.eo-market-chart .gridline{stroke:#e2e9f0;stroke-dasharray:3 3;stroke-width:1}.eo-market-chart .trend-line{stroke:#2b659b;stroke-width:2.4;fill:none;stroke-linejoin:round;stroke-linecap:round}.eo-market-chart .trend-dot{fill:#2b659b;stroke:#fff;stroke-width:1.5}.eo-months{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin:9px 0 10px}.eo-month{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:0;min-height:43px;border-radius:5px;border:1px solid #e4eaf1;background:#f7faff;padding:5px 2px;gap:3px}.eo-month span{font-size:11px;color:#60758b}.eo-month strong{font-size:12px;font-variant-numeric:tabular-nums;color:#294e73;overflow-wrap:anywhere;max-width:100%;text-align:center}.eo-month.none strong{color:#94a2b1;font-weight:500}.eo-market-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:auto;padding-top:9px}.eo-market-actions form{margin:0!important;display:inline-flex}.eo-market-actions button{background:#fff!important;border:1px solid #bbcfdf!important;color:#285d93!important;padding:6px 9px!important;border-radius:6px!important;font-size:12px!important;font-weight:600;white-space:nowrap}.eo-market-actions button:disabled{opacity:.6}.eo-market-actions small{font-size:11px;color:#718398}.eo-market-result{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}.eo-market-result>div{background:#f5f8fc;padding:8px 10px;border-radius:6px;min-width:0}.eo-market-result span{font-size:11px;color:#63788d;display:block}.eo-market-result strong{display:block;font-size:17px;color:#315674;margin-top:4px;overflow-wrap:anywhere}.eo-market-label.high{color:#a14435}.eo-market-label.medium{color:#997121}.eo-market-label.low{color:#23724e}.eo-market-notice{background:#eff6fc;color:#345b7c;font-size:12px;padding:9px 12px;border-radius:7px;margin-bottom:10px}.eo-card-empty{margin:4px 0 8px;font-size:12px;color:#75879a}.eo-market-foot{font-size:11px!important;line-height:1.45!important;margin-top:5px!important}.eo-market-rule{margin:8px 0 0!important;border:0!important;padding:0!important;background:transparent!important;color:#526d88;font-size:11px!important}.eo-market-rule summary{cursor:pointer;color:#2d659e;font-size:12px}.eo-market-rule p{margin-top:5px!important}.eo-market .eo-tile{min-width:0}
@container(max-width:1000px){.eo-market .eo-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-market .eo-market-tile:last-child{grid-column:1/-1}.eo-market .eo-market-result{grid-template-columns:repeat(4,minmax(0,1fr))}}@container(max-width:540px){.eo-market .eo-grid{grid-template-columns:1fr}.eo-market .eo-market-tile:last-child{grid-column:auto}.eo-market .eo-market-result{grid-template-columns:repeat(2,minmax(0,1fr))}}
.eo-capacity-scroll{overflow-x:auto;margin:12px 0 6px;padding-top:14px}.eo-capacity-chart{display:grid;grid-template-columns:35px minmax(0,1fr);gap:3px;min-width:360px;align-items:start}.eo-capacity-axis{height:112px;display:flex;flex-direction:column;justify-content:space-between;text-align:right;color:#778a9a;font-size:10px;line-height:1;font-variant-numeric:tabular-nums}.eo-capacity-body{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;position:relative;background:repeating-linear-gradient(to top,#e0e8ef 0px,#e0e8ef 1px,transparent 1px,transparent 55.5px);background-size:100% 112px;background-repeat:no-repeat}.eo-capacity-month{display:flex;flex-direction:column;align-items:center;min-width:0;gap:5px}.eo-capacity-track{height:112px;width:100%;position:relative;display:flex;align-items:end;justify-content:center}.eo-capacity-bar{height:var(--bar-height);width:65%;min-width:7px;max-width:23px;background:#2986a9;border-radius:2px 2px 0 0;position:relative}.eo-capacity-bar:hover{background:#1f688a}.eo-capacity-bar.zero{height:2px;background:#2986a9}.eo-capacity-bar span{position:absolute;bottom:calc(100% + 3px);left:50%;transform:translateX(-50%);font-size:9px;white-space:nowrap;color:#345a72;font-weight:600;font-variant-numeric:tabular-nums}.eo-capacity-missing{font-size:11px;color:#94a2b1;position:absolute;bottom:3px}.eo-capacity-month-label{font-size:10px;color:#667b90;white-space:nowrap}.eo-update{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:10px}.eo-update form{margin:0!important;display:inline-flex}.eo-update button,.eo-update a{border:1px solid #cad9e7!important;background:#fff!important;color:#2c628f!important;border-radius:6px!important;padding:4px 9px!important;font:600 11px/1.5 system-ui,sans-serif!important;text-decoration:none;white-space:nowrap}.eo-update button:disabled{color:#8a98a6!important;border-color:#e1e7ed!important;background:#f5f7f9!important;cursor:not-allowed}.eo-update small{color:#74879a;font-size:11px;line-height:1.4}.eo-refresh-notice{font-size:12px;background:#eff6fc;color:#345b7c;padding:9px 12px;border-radius:7px;margin:0!important}.eo-structure{margin-top:16px;background:#f1f6fc;border:1px solid #dce7f3;border-radius:9px;padding:14px 16px}.eo-structure-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}.eo-structure h3{font-size:14px;color:#244a70;margin:0}.eo-structure p{margin:7px 0 0;color:#526b82;font-size:13px;line-height:1.65;overflow-wrap:anywhere}.eo-structure details{border:0!important;background:transparent!important;padding:0!important;margin:7px 0 0!important}.eo-structure summary{font-size:12px;color:#2d659e;cursor:pointer}.eo-roles{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.eo-roles span{background:#fff;border:1px solid #dce7f3;border-radius:5px;padding:4px 8px;font-size:12px;color:#405b76}
.eo-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}.eo-series{margin-top:18px}.eo-series-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}.eo-series-head h3{margin:0!important}.eo-series-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.eo-series-tools .eo-update{padding:0;margin:0}.eo-series-scope{color:#62778b;font-size:11px}.eo-series-period{display:flex;flex-direction:column;gap:3px}.eo-series-range{font-size:12px;color:#60758b;line-height:1.5;font-variant-numeric:tabular-nums}.eo-series-range strong{font-weight:600;color:#375876}.eo-series-choices{display:flex;flex-wrap:wrap;gap:4px;align-items:center}.eo-series-choices a{font-size:12px;color:#4d6b87;text-decoration:none;border:1px solid #dce6f0;background:#fff;border-radius:5px;padding:5px 9px;white-space:nowrap}.eo-series-choices a[aria-current]{background:#e7f0fa;border-color:#a8c0da;color:#245783;font-weight:650}.eo-series .eo-tile{min-height:85px;background:#fff;padding:11px 12px}.eo-series .eo-value{font-size:19px;margin:8px 0 4px}.eo-series .eo-value.missing{font-size:15px}
.eo-sales-head{display:flex;align-items:baseline;justify-content:space-between;gap:6px;margin:11px 0 4px;flex-wrap:wrap}.eo-sales-state{font-size:19px;line-height:1.3;color:#254f7b}.eo-sales-change{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums;color:#657b90}.eo-sales-state.up,.eo-sales-change.up{color:#16724a}.eo-sales-state.down,.eo-sales-change.down{color:#ab4141}.eo-sales-chart{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0 7px}.eo-sales-col{min-width:0;text-align:center}.eo-sales-bartrack{height:57px;background:repeating-linear-gradient(to top,#e2eaf2 0,#e2eaf2 1px,transparent 1px,transparent 28px);position:relative;display:flex;justify-content:center;align-items:end;padding-top:16px;box-sizing:content-box}.eo-sales-bar{width:45%;background:#428bb5;border-radius:3px 3px 0 0;max-width:26px;position:relative;max-height:57px}.eo-sales-bar.zero{height:2px!important}.eo-sales-bartrack strong{position:absolute;top:0;left:0;right:0;font-size:11px;color:#315c80}.eo-sales-no{font-size:13px;color:#9aa9b6}.eo-sales-col small,.eo-sales-market>small{color:#74879a;font-size:11px;white-space:nowrap}.eo-sales-basis{padding:3px 0!important;border:none!important;background:transparent!important;margin:4px 0!important}.eo-sales-basis summary{font-size:11px;color:#2d659e;cursor:pointer}.eo-sales-market{border-top:1px solid #dce7ef;padding-top:9px;margin-top:9px}.eo-sales-bench-title{display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap;margin:5px 0 3px;font-size:12px;color:#45657f}.eo-sales-bench-title strong{font-size:14px;color:#254f7b}.eo-sales-market p{font-size:11px}.eo-sales-market+.eo-update{margin-top:4px}.eo-sales-market+.eo-update+.eo-update{margin-top:0;padding-top:5px}
.eo-rank-count{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:7px 0 12px}
.eo-rank-count>div{display:flex;flex-direction:column;gap:5px;padding:9px;background:#fff;border:1px solid #e2e8ef;border-radius:7px}
.eo-rank-count small{color:#6e8093;font-size:11px}.eo-rank-count strong{color:#254f7b;font-size:18px;font-variant-numeric:tabular-nums}
.eo-rank-scroll{overflow:auto;max-height:360px;border:1px solid #e1e8ef;border-radius:7px;background:#fff}
.eo-rank-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px;text-align:left}
.eo-rank-table thead th{position:sticky;top:0;z-index:1;background:#eff4f8;color:#405c75;padding:8px 6px;font-weight:650}
.eo-rank-table thead th:first-child{width:49%}.eo-rank-table th,.eo-rank-table td{border-bottom:1px solid #ebeff3;padding:7px 6px;vertical-align:top;overflow-wrap:anywhere}
.eo-rank-table tbody th{font-weight:500;color:#2b4358}.eo-rank-table td strong{font-variant-numeric:tabular-nums;color:#254f7b;font-weight:650}.eo-rank-table td .eo-rank-empty{color:#8491a1;font-weight:500}
.eo-rank-table small{display:block;font-size:10px;color:#7d8996;line-height:1.45;margin-top:3px}.eo-rank-table .eo-rank-old,.eo-rank-table .eo-rank-raw{color:#986b23}
.eo-own .eo-grid{grid-template-columns:repeat(6,minmax(0,1fr));align-items:stretch}
.eo-own .eo-grid>.eo-tile{grid-column:span 2}
.eo-own #eo-sales-performance,.eo-own #eo-market-share{grid-column:span 3}
.eo-own #eo-traffic,.eo-own #eo-keyword-analysis{grid-column:1/-1}
.eo-own #eo-sales-performance .eo-daily-plot{max-width:100%}
.eo-share-comparison{border-top:1px solid #e1e7ee;padding-top:10px;margin-top:10px}
.eo-share-comparison h5{font-size:12px;font-weight:650;color:#435e76;margin:0 0 8px}
@container(max-width:780px){.eo-own .eo-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-own .eo-grid>.eo-tile{grid-column:span 1}.eo-own #eo-sales-performance,.eo-own #eo-market-share,.eo-own #eo-traffic,.eo-own #eo-keyword-analysis{grid-column:1/-1}}
@container(max-width:420px){.eo-own .eo-grid{grid-template-columns:1fr}}
.eo-share-card{background:#fff;border-color:#e4e5e7;border-radius:15px;padding:17px 16px;color:#202124;min-height:0;gap:0}
.eo-share-card .eo-tile-head{align-items:center;gap:8px;margin-bottom:11px}
.eo-share-card .eo-tile-head h4{font-size:16px;line-height:1.35;color:#17191c;font-weight:700}
.eo-share-badge{display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;line-height:1.45;padding:3px 8px;border-radius:999px;white-space:nowrap;color:#677481;background:#edf1f4}
.eo-share-badge.head{color:#18754c;background:#e5f6eb}.eo-share-badge.middle{color:#325f88;background:#eaf2f9}.eo-share-badge.tail{color:#a33e39;background:#fceceb}
.eo-share-card .eo-share-month{color:#686e75;font-size:12px;margin:0 0 11px;line-height:1.45}
.eo-share-main{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px 12px;margin:0 0 11px}
.eo-share-value{font-size:26px;line-height:1.2;letter-spacing:-.5px;color:#181a1d;font-weight:750;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.eo-share-value.missing{font-size:20px;color:#85919c;font-weight:600}
.eo-share-direction{font-size:13px;line-height:1.45;color:#747b82;font-weight:600;font-variant-numeric:tabular-nums;text-align:right;overflow-wrap:anywhere}
.eo-share-direction.up{color:#18764e}.eo-share-direction.down{color:#b0433e}.eo-share-direction.unknown{font-size:12px;color:#7d8790;font-weight:500}
.eo-share-bar{display:block;position:relative;width:100%;height:12px;background:#d8e1e8;border-radius:999px;overflow:hidden}
.eo-share-bar>span{display:block;height:100%;background:#2783a5}
.eo-share-legend{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:5px 12px;font-size:12px;color:#696e73;line-height:1.5;margin:10px 0 0;font-variant-numeric:tabular-nums}
.eo-share-legend>span:last-child{margin-left:auto;text-align:right}
.eo-share-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;border-top:1px solid #e4e6e8;margin-top:17px;padding-top:16px}
.eo-share-metrics>div{min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 5px}
.eo-share-metrics>div>span{width:100%;font-size:12px;line-height:1.45;color:#686e75}
.eo-share-metrics strong{font-size:18px;line-height:1.4;letter-spacing:-.2px;color:#181a1d;font-weight:700;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.eo-share-metrics small{color:#727980;font-size:11px;line-height:1.3}
.eo-share-card .eo-share-judgment{color:#61676d;font-size:12px;line-height:1.6;margin:12px 0 0}
.eo-share-card .eo-share-coverage{color:#808991;font-size:11px;margin:3px 0 0}
.eo-share-card .eo-sales-basis{margin-top:8px!important}.eo-share-card .eo-update{padding-top:9px}
.eo-share-card .eo-refresh-notice{margin-bottom:12px!important}
.eo-share-months{display:grid;grid-template-columns:repeat(auto-fit,minmax(67px,1fr));gap:5px;margin:8px 0}
.eo-share-months>div{display:flex;flex-direction:column;gap:3px;background:#f5f8fa;border-radius:5px;padding:6px;min-width:0;font-size:11px;color:#6d7780}
.eo-share-months strong{color:#243b4c;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.eo-daily-block{margin-top:12px}.eo-daily-head{display:flex;align-items:baseline;justify-content:space-between;gap:6px;margin-bottom:3px}.eo-daily-head strong{font-size:14px;color:#254f7b}.eo-daily-head span{font-size:11px;color:#71869b;font-variant-numeric:tabular-nums}.eo-daily-plot{position:relative;margin:4px 0 1px}.eo-daily-svg{display:block;width:100%;height:auto;overflow:visible}.eo-daily-svg text{font-size:11px;fill:#6d8295;font-variant-numeric:tabular-nums}.eo-daily-grid{stroke:#dfe8ef;stroke-width:1}.eo-daily-line{stroke:#2686a9;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;fill:none}.eo-daily-dot{fill:#2686a9;stroke:#fff;stroke-width:.65}.eo-daily-dot:hover{r:4.5;fill:#174c73}.eo-daily-empty{position:absolute;inset:10px 5px 28px 38px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-size:12px;color:#74889b;background:#f9fbfdbb;pointer-events:none}.eo-daily-empty small{font-size:11px;color:#8193a4}.eo-daily-foot{font-size:11px!important}.eo-daily-list{display:grid;grid-template-columns:1fr auto;gap:4px 12px;max-height:190px;overflow:auto;font-size:11px;color:#60758b;padding:5px}.eo-daily-list strong{font-weight:600}.eo-series-choices form{display:inline-flex;margin:0!important}.eo-series-choices button{font:inherit;font-size:12px!important;color:#4d6b87!important;background:#fff!important;border:1px solid #dce6f0!important;border-radius:5px!important;padding:5px 9px!important;white-space:nowrap}.eo-series-choices button[aria-current="page"]{background:#e7f0fa!important;border-color:#a8c0da!important;color:#245783!important;font-weight:650}.eo-series-choices button:disabled{opacity:.7}
.eo-analysis-action{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0!important}.eo-analysis-action button{background:#285d93!important;color:white!important;border:1px solid #285d93!important;border-radius:7px!important;padding:9px 13px!important;font-size:13px!important;font-weight:650;white-space:nowrap}.eo-analysis-action.parent-action button{background:#fff!important;color:#285d93!important;border-color:#bdd1e4!important}.eo-analysis-action button:disabled{opacity:.68;cursor:not-allowed}.eo-analysis-status{font-size:12px;color:#62788c;white-space:nowrap}.eo-analysis-status.success{color:#16724a}.eo-analysis-status.partial{color:#926213}.eo-analysis-status.error{color:#a63744}.eo-analysis-status.running{color:#285d93}.eo-refresh{color:#2b6399;font-size:12px;white-space:nowrap}.eo-page a:focus-visible,.eo-analysis-action button:focus-visible{outline:2px solid #447db7;outline-offset:2px}.eo-empty{color:#62788c;font-size:13px;line-height:1.6;padding:20px}
@container(max-width:1100px){.eo-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.eo-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}@container(max-width:780px){.eo-grid,.eo-market .eo-grid,.eo-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-panel{padding:15px}.eo-tile{min-height:100px;padding:12px}}@container(max-width:420px){.eo-grid,.eo-market .eo-grid,.eo-kpis{grid-template-columns:1fr}.eo-panel-head h2{font-size:17px}}
 .eo-inventory-card .eo-inventory-state{font-size:23px;font-weight:720;line-height:1.3;margin:10px 0 4px;color:#345775}
.eo-inventory-state.good{color:#16734a}.eo-inventory-state.warning{color:#9a5e13}.eo-inventory-state.danger{color:#b72b32}.eo-inventory-state.missing{color:#81939f}
.eo-inventory-card .eo-inventory-action{color:#374f62;line-height:1.55;font-size:13px}
.eo-inventory-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px;margin:12px 0 6px}
.eo-inventory-metrics>div{display:flex;flex-direction:column;gap:5px;border-top:1px solid #e1e7eb;padding:9px 0;min-width:0}.eo-inventory-metrics span{font-size:11px;color:#64788a}.eo-inventory-metrics strong{font-size:15px;color:#244663;font-weight:650;overflow-wrap:anywhere}
 .eo-price-card .eo-price-callout{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin:10px 0 8px;flex-wrap:wrap}
.eo-price-state{font-size:22px;line-height:1.35;font-weight:720;color:#344e66}.eo-price-state.good,.eo-price-main .good{color:#16734a}.eo-price-state.warning,.eo-price-main .warning{color:#9a5e13}.eo-price-state.missing{color:#81939f}.eo-price-badge{display:inline-block;background:#e7eff4;color:#456175;padding:4px 8px;border-radius:12px;font-size:11px;white-space:nowrap}.eo-price-badge.good{background:#e7f4ea;color:#21754e}.eo-price-badge.warning{background:#fff2df;color:#976019}.eo-price-callout p{margin:4px 0!important}
.eo-price-main{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin:4px 0 12px;flex-wrap:wrap}.eo-price-main>div{display:flex;flex-direction:column;gap:5px}.eo-price-main>div:last-child{text-align:right}.eo-price-main span,.eo-price-metrics span{font-size:11px;color:#64788a}.eo-price-main strong{font-size:23px;color:#244663;font-weight:700;font-variant-numeric:tabular-nums}
.eo-price-track{margin:15px 7px 10px}.eo-price-line{position:relative;height:10px;border-radius:9px;background:#dbe4e9;overflow:visible}.eo-price-middle{position:absolute;top:0;height:100%;background:#87b7c9;border-radius:4px;min-width:2px}.eo-price-median{position:absolute;width:2px;height:16px;background:#547485;top:-3px;transform:translateX(-50%)}.eo-price-own-dot{position:absolute;width:15px;height:15px;background:#14769a;border:2px solid white;border-radius:50%;top:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 1px #14769a}.eo-price-range,.eo-price-legend{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:11px;color:#657b8a;margin-top:7px;font-variant-numeric:tabular-nums}.eo-price-legend{justify-content:flex-start;gap:10px}.eo-price-legend i{display:inline-block;width:9px;height:9px;background:#14769a;border-radius:50%;vertical-align:middle}.eo-price-legend .eo-price-legend-middle{width:13px;background:#87b7c9;border-radius:2px}.eo-price-legend .eo-price-legend-median{width:2px;height:10px;background:#547485;border-radius:0}
.eo-price-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px;margin:8px 0}.eo-price-metrics>div{display:flex;flex-direction:column;gap:4px;border-top:1px solid #e1e7eb;padding:10px 0;min-width:0}.eo-price-metrics strong{font-size:15px;color:#244663;font-weight:650;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.eo-price-metrics small{font-size:11px;color:#738695}.eo-price-card .eo-price-judgment{color:#374f62;font-size:13px;line-height:1.55}.eo-price-card .eo-price-listing{font-size:11px;color:#748391}.eo-price-details{margin-top:7px;color:#55728b;font-size:12px}.eo-price-details summary{cursor:pointer;font-weight:600}.eo-price-table{overflow:auto;max-height:265px;margin:8px 0}.eo-price-table table{width:100%;border-collapse:collapse;font-size:11px;white-space:nowrap}.eo-price-table th,.eo-price-table td{padding:6px;border-bottom:1px solid #e1e7eb;text-align:left}.eo-price-table th{background:#f1f5f7;position:sticky;top:0}

/* P02 presentation only: a responsive analysis workspace with intrinsic-height
   cards, readable date metadata, and full-width complex reports. */
.eo-page{--eo-ink:#18324b;--eo-muted:#586d80;--eo-line:#dce5ec;--eo-accent:#146b86;--eo-blue:#245b88;--eo-surface:#fff;--eo-soft:#f5f8fa;gap:24px;line-height:1.55;font-variant-numeric:tabular-nums}
.eo-page>.eo-panel{border:0;background:transparent;box-shadow:none;padding:0!important;margin:0;min-width:0}
.eo-page .eo-panel-head{margin:0 0 16px;padding:17px 20px;border:1px solid var(--eo-line);border-left:4px solid var(--eo-accent);border-radius:12px;background:linear-gradient(110deg,#f0f7fa 0%,#fff 65%);box-shadow:0 2px 8px #18324b06}
.eo-page .eo-panel-head h2{font-size:21px;color:var(--eo-ink);font-weight:750;letter-spacing:.01em}
.eo-page .eo-panel-head p{font-size:12px;color:var(--eo-muted);margin-top:3px}
.eo-page .eo-group{background:transparent;border:0;box-shadow:none;padding:0!important;margin:0 0 18px;min-width:0}
.eo-page .eo-group+.eo-group{margin-top:24px}
.eo-page .eo-group h3{font-size:17px;color:var(--eo-ink);font-weight:700;margin:0 0 12px;line-height:1.4}
.eo-page .eo-market-head{margin:0 0 12px;padding:0 2px}
.eo-page .eo-market-head h3,.eo-page .eo-series-head h3{margin:0}
.eo-page .eo-grid{gap:16px;min-width:0}
.eo-page .eo-tile{background:var(--eo-surface);border:1px solid var(--eo-line);border-radius:12px;padding:18px;min-height:0;min-width:0;box-shadow:0 2px 6px #18324b05;align-self:start}
.eo-page .eo-tile-head{align-items:center;gap:8px 16px;padding-bottom:11px;margin:0;border-bottom:1px solid #edf1f4}
.eo-page .eo-tile-head h4{font-size:16px;line-height:1.35;letter-spacing:.01em;color:var(--eo-ink);font-weight:700}
.eo-page .eo-tile a,.eo-page .eo-structure a{font-size:12px;color:var(--eo-blue);font-weight:600;white-space:normal;overflow-wrap:anywhere}
.eo-page .eo-tile p{font-size:12px;line-height:1.65;color:var(--eo-muted)}
.eo-page .eo-tile .eo-value{font-size:26px;line-height:1.2;letter-spacing:-.025em;color:var(--eo-ink);margin:12px 0 6px;font-weight:720}
.eo-page .eo-tile .eo-value.missing{font-size:17px;color:#748698;font-weight:600;letter-spacing:0}
.eo-page .eo-data-time{display:grid;gap:3px;margin:10px 0 12px;background:#f5f8fa;border:0;border-left:2px solid #b9d2dd;border-radius:0 6px 6px 0;padding:8px 10px;font-size:11px;line-height:1.55;color:var(--eo-muted)}
.eo-page .eo-data-time>div{display:flex;flex-wrap:wrap;align-items:baseline;gap:1px 8px;min-width:0}
.eo-page .eo-data-time span{color:#617689;font-weight:400}
.eo-page .eo-data-time strong{color:#354f65;font-weight:600;overflow-wrap:anywhere;min-width:0}
.eo-page .eo-market .eo-grid{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
.eo-page .eo-market .eo-market-tile:last-child{grid-column:1/-1}
.eo-page .eo-market .eo-market-result{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.eo-page .eo-market-tile{min-height:0}
.eo-page .eo-market-chart{max-height:210px;object-fit:contain}
.eo-page .eo-market-sub{color:var(--eo-muted);font-size:12px}
.eo-page .eo-market-tile .eo-market-sub+svg,.eo-page .eo-capacity-scroll{margin-top:12px}
.eo-page .eo-capacity-chart{min-width:360px}
.eo-page .eo-capacity-bar{background:#237f9b;max-width:26px;border-radius:3px 3px 0 0}
.eo-page .eo-market-result>div,.eo-page .eo-rank-count>div,.eo-page .eo-cvr-metric,.eo-page .eo-review-metric{background:#f5f8fa;border:1px solid #e6edf2;border-radius:9px;padding:12px}
.eo-page .eo-market-result strong,.eo-page .eo-rank-count strong,.eo-page .eo-cvr-metric strong,.eo-page .eo-review-metric>strong{color:var(--eo-ink)}
.eo-page .eo-structure{margin:0;padding:17px 18px;background:white;border:1px solid var(--eo-line);border-radius:12px;box-shadow:0 2px 6px #18324b05}
.eo-page .eo-structure h3{font-size:16px;color:var(--eo-ink)}
.eo-page .eo-roles{gap:8px}
.eo-page .eo-roles span{background:#f4f8fa;border:1px solid #e3ebf1;border-radius:6px;font-size:12px;padding:5px 9px}
.eo-page .eo-series.eo-group{padding:18px!important;background:#fff;border:1px solid var(--eo-line);border-radius:12px;margin:16px 0 22px;box-shadow:0 2px 6px #18324b05}
.eo-page .eo-series-head{gap:12px;margin:0 0 14px}
.eo-page .eo-series-period{gap:4px}
.eo-page .eo-series-range strong{color:var(--eo-ink);font-size:13px}
.eo-page .eo-series-scope{font-size:12px;line-height:1.55;color:var(--eo-muted)}
.eo-page .eo-series-tools{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;width:100%;padding-top:4px}
.eo-page .eo-series-choices,.eo-page .eo-year-nav{gap:3px;padding:3px;border-radius:8px;background:#eff4f7;border:1px solid #e0e8ed;align-items:center;width:max-content;max-width:100%}
.eo-page .eo-series-choices button,.eo-page .eo-year-nav a{border:1px solid transparent!important;border-radius:6px!important;background:transparent!important;padding:6px 10px!important;font-size:12px!important;min-height:30px;font-weight:600;color:#526d80!important;line-height:1.4;box-shadow:none}
.eo-page .eo-series-choices button[aria-current="page"],.eo-page .eo-year-nav a[aria-current]{background:white!important;color:#175a82!important;border-color:#cddde7!important;box-shadow:0 1px 4px #18324b12;font-weight:700}
.eo-page .eo-kpis{gap:12px;grid-template-columns:repeat(4,minmax(0,1fr));align-items:stretch}
.eo-page .eo-kpis>.eo-tile{background:linear-gradient(160deg,#f7fafc,#fff 70%);padding:14px;align-self:stretch;box-shadow:none;border-radius:9px;min-width:0}
.eo-page .eo-kpis .eo-tile-head{border:0;padding-bottom:0;order:0}
.eo-page .eo-kpis .eo-tile-head h4{font-size:13px;color:#526a80}
.eo-page .eo-kpis .eo-value{order:1;font-size:25px;line-height:1.25;margin:8px 0;font-variant-numeric:tabular-nums}
.eo-page .eo-kpis .eo-data-time{order:2;background:transparent;border:0;border-top:1px solid #e4ebf0;border-radius:0;padding:9px 0 0;margin:2px 0 5px}
.eo-page .eo-kpis .eo-tile>p{order:3;font-size:11px;line-height:1.5}
.eo-page .eo-own>.eo-grid{grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:16px}
.eo-page .eo-own>.eo-grid>.eo-tile{grid-column:auto;align-self:start;min-height:0}
.eo-page .eo-own #eo-sales-performance,.eo-page .eo-own #eo-market-share{grid-column:auto}
.eo-page .eo-own #eo-traffic,.eo-page .eo-own #eo-ad-performance,.eo-page .eo-own #eo-keyword-analysis{grid-column:1/-1}
.eo-page .eo-own #eo-sales-performance .eo-daily-plot{max-width:680px;width:100%;margin-inline:auto}
.eo-page .eo-daily-svg{width:100%;height:auto}
.eo-page .eo-daily-head strong,.eo-page .eo-flow-section h5,.eo-page .eo-cvr-market h5{font-size:14px;color:var(--eo-ink)}
.eo-page .eo-sales-head{margin-top:16px;padding-top:14px;border-top:1px solid #e7edf1}
.eo-page .eo-share-card .eo-tile-head h4{font-size:16px;color:var(--eo-ink)}
.eo-page .eo-share-value,.eo-page .eo-flow-score{font-size:32px;font-weight:740;color:var(--eo-ink);letter-spacing:-.035em}
.eo-page .eo-share-bar{background:#e1e9ee;height:10px}
.eo-page .eo-share-bar>span{background:#197b94}
.eo-page .eo-flow-groups{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.eo-page .eo-flow-section{background:#f7fafb;border:1px solid #e3ebf0;border-radius:10px;padding:14px;margin:0}
.eo-page .eo-flow-section:last-child{grid-column:auto}
.eo-page .eo-flow-donut{width:128px;height:128px;margin:14px auto}
.eo-page .eo-flow-donut>span{width:88px;height:88px}
.eo-page .eo-flow-line,.eo-page .eo-flow-legend-head{grid-template-columns:minmax(0,1fr) minmax(46px,auto) minmax(38px,auto);font-size:11px;gap:6px}
.eo-page .eo-rank-scroll{max-height:440px;border-color:#dde6ed;border-radius:8px}
.eo-page .eo-rank-table{font-size:12px}
.eo-page .eo-rank-table thead th,.eo-page .eo-rank-table td,.eo-page .eo-rank-table tbody th{padding:9px 10px}
.eo-page .eo-rank-table thead th{background:#eef4f7;line-height:1.4;color:#425d73}
.eo-page .eo-rank-table tbody tr:nth-child(even){background:#f8fafb}
.eo-page .eo-rank-table tbody tr:hover{background:#eef5f8}
.eo-page .eo-cvr-market{padding:14px;border-radius:10px}
.eo-page .eo-ad-diagnostics{border:0!important;background:transparent!important;box-shadow:none;padding:0!important;margin:0!important;min-width:0}
.eo-page .eo-ad-diagnostics>.eo-cvr-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.eo-page .eo-ad-campaign-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px;margin:14px 0;align-items:start;min-width:0}
.eo-page .eo-ad-campaign-grid>.eo-ad-campaign-item{background:#f8fafc;border:1px solid #dfe8ee;border-radius:9px;padding:14px;min-width:0;overflow-wrap:anywhere}
.eo-page .eo-ad-campaign-item>div:first-child{font-size:13px;line-height:1.55;color:var(--eo-ink);margin-bottom:6px}
.eo-page .eo-ad-campaign-item>strong{font-size:12px;display:inline-block;margin-bottom:4px}
.eo-page .eo-ad-campaign-item>small{display:block;color:var(--eo-muted);font-size:11px;line-height:1.6;margin-top:6px}
.eo-page .eo-ad-campaign-item details,.eo-page .eo-ad-campaign-grid>details{border:1px solid #e1e9ee;border-radius:8px;background:#fff;padding:9px 11px!important;margin:8px 0 0!important;font-size:12px;min-width:0}
.eo-page .eo-ad-campaign-grid>details{grid-column:1/-1;margin:0!important}
.eo-page .eo-ad-campaign-grid>details>summary{color:var(--eo-blue);font-weight:600}
.eo-page .eo-keyword-analysis-scroll,.eo-page .eo-review-table,.eo-page .eo-price-table{max-width:100%;overflow:auto}
.eo-page .eo-review-metrics{gap:8px}
.eo-page .eo-review-metric{padding:10px}
.eo-page .eo-inventory-metrics,.eo-page .eo-price-metrics{gap:0 15px}
.eo-page .eo-inventory-metrics strong,.eo-page .eo-price-metrics strong,.eo-page .eo-share-metrics strong{font-size:18px;color:var(--eo-ink)}
.eo-page .eo-review-issues{background:#f7f9fb;border:1px solid #e4ebf0;padding:12px;border-radius:9px;margin:10px 0 0}
.eo-page .eo-tile .eo-update,.eo-page .eo-structure .eo-update,.eo-page .eo-market-actions{border-top:1px solid #e8edf1;padding-top:12px;margin-top:14px;gap:8px 12px;align-items:center}
.eo-page .eo-series-tools .eo-update{border:0;padding:0;margin:0}
.eo-page .eo-update button,.eo-page .eo-update a,.eo-page .eo-market-actions button{display:inline-flex;align-items:center;justify-content:center;min-height:32px;background:#f0f6fa!important;border:1px solid #c5dbe9!important;color:#215e85!important;border-radius:7px!important;padding:6px 12px!important;font:600 12px/1.45 system-ui,sans-serif!important;white-space:normal;text-align:center;cursor:pointer}
.eo-page .eo-update button:disabled,.eo-page .eo-market-actions button:disabled{background:#f2f4f6!important;border-color:#dce3e8!important;color:#8995a0!important;cursor:not-allowed;opacity:1}
.eo-page .eo-update button:not(:disabled):hover,.eo-page .eo-update a:hover,.eo-page .eo-market-actions button:not(:disabled):hover{background:#e1eef5!important;border-color:#9abed4!important}
.eo-page .eo-update small,.eo-page .eo-market-actions small{color:#637789;font-size:11px}
.eo-page .eo-refresh-notice{background:#edf5fa;border:1px solid #dbeaf4;border-radius:8px;padding:9px 12px;color:#365d7a;margin:8px 0!important;font-size:12px;line-height:1.55}
.eo-page .eo-refresh-notice[hidden]{display:none}
.eo-page .eo-sales-basis summary,.eo-page .eo-market-rule summary,.eo-page .eo-price-details summary,.eo-page .eo-structure summary{font-size:12px;color:var(--eo-blue);font-weight:600;padding:4px 0;line-height:1.5}
.eo-page :is(a,button,summary):focus-visible{outline:2px solid #2b83ae;outline-offset:2px}
.eo-jump{position:sticky;top:8px;z-index:9;display:flex;align-items:center;gap:4px;padding:6px;background:#fff;border:1px solid #dce5ec;border-radius:10px;box-shadow:0 3px 14px #18324b0a;overflow-x:auto;scrollbar-width:thin;min-width:0}
.eo-jump a{flex:0 0 auto;color:#49677f;text-decoration:none;font-size:12px;font-weight:600;padding:7px 10px;border-radius:6px;white-space:nowrap}
.eo-jump a:hover,.eo-jump a:focus-visible{background:#edf5fa;color:#185b85}
.eo-page [id^="eo-"]{scroll-margin-top:64px}
@container(min-width:1460px){.eo-page .eo-market .eo-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.eo-page .eo-market .eo-market-tile:last-child{grid-column:auto}.eo-page .eo-market .eo-market-result{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-page .eo-ad-campaign-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container(min-width:1100px){.eo-page .eo-series-tools{width:auto;margin-left:auto}.eo-page .eo-kpis .eo-value{font-size:26px}}
@container(max-width:1020px){.eo-page .eo-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-page .eo-own #eo-keyword-ranks,.eo-page .eo-own #eo-conversion{grid-column:1/-1}}
@container(max-width:820px){.eo-page .eo-market .eo-grid{grid-template-columns:minmax(0,1fr)}.eo-page .eo-ad-diagnostics>.eo-cvr-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container(max-width:690px){.eo-page .eo-own>.eo-grid{grid-template-columns:minmax(0,1fr)}.eo-page .eo-own>.eo-grid>.eo-tile{grid-column:1/-1}.eo-page .eo-flow-groups{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-page .eo-flow-section:last-child{grid-column:1/-1}}
@container(max-width:570px){.eo-page{gap:18px}.eo-page .eo-panel-head{padding:13px 14px}.eo-page .eo-panel-head h2{font-size:19px}.eo-page .eo-grid,.eo-page .eo-own>.eo-grid{gap:12px}.eo-page .eo-tile,.eo-page .eo-series.eo-group{padding:13px!important}.eo-page .eo-market .eo-market-result,.eo-page .eo-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-page .eo-kpis>.eo-tile{padding:11px!important}.eo-page .eo-kpis .eo-value{font-size:21px}.eo-page .eo-flow-groups,.eo-page .eo-ad-campaign-grid{grid-template-columns:minmax(0,1fr)}.eo-page .eo-flow-section:last-child{grid-column:auto}.eo-page .eo-review-metrics{grid-template-columns:repeat(auto-fit,minmax(min(100%,120px),1fr))}.eo-page .eo-jump{position:static}.eo-page [id^="eo-"]{scroll-margin-top:12px}}
@container(max-width:350px){.eo-page .eo-kpis,.eo-page .eo-market .eo-market-result{grid-template-columns:minmax(0,1fr)}}
/* Disclosure headers summarize the existing report without duplicating controls. */
.eo-page.eo-compact{gap:16px;--eo-line:#dde5eb}
.eo-compact .eo-panel-head{padding:2px 0;margin:3px 0 14px;background:none;border:0;box-shadow:none}
.eo-compact .eo-panel-head>div:first-child{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 16px}
.eo-compact .eo-panel-head h2{font-size:19px;letter-spacing:0}
.eo-compact .eo-panel-head p{margin:0}
.eo-compact .eo-market-head{margin-bottom:9px}
.eo-compact .eo-market .eo-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.eo-compact .eo-market .eo-market-tile:last-child{grid-column:auto}
.eo-compact .eo-market .eo-grid>.eo-expanded,.eo-compact .eo-market .eo-grid>.eo-expanded:last-child{grid-column:1/-1}
.eo-compact .eo-market.eo-group{margin-bottom:10px}
.eo-compact .eo-market .eo-market-result{grid-template-columns:repeat(4,minmax(0,1fr))}
.eo-compact .eo-own>.eo-grid{gap:10px 16px}
.eo-compact .eo-own>.eo-grid>.eo-fold{grid-column:1/-1}
.eo-compact .eo-own>.eo-grid>.eo-fold,.eo-compact .eo-market .eo-fold,.eo-compact .eo-structure.eo-fold{padding:0!important;min-width:0;background:#fff;box-shadow:0 1px 3px #14355404;border-radius:11px}
.eo-compact .eo-fold:has(>.eo-fold-toggle:hover){border-color:#a6c4d6}
.eo-compact .eo-fold>.eo-fold-toggle{width:100%;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.45fr) auto;align-items:center;gap:14px;text-align:left;cursor:pointer;border:0!important;box-shadow:none!important;background:transparent!important;padding:14px 18px!important;border-radius:10px;color:#18324b!important;font:inherit;white-space:normal}
.eo-compact .eo-fold>.eo-fold-toggle:hover{background:#f6fafc!important}
.eo-compact .eo-fold-info{display:grid;gap:4px;line-height:1.45;min-width:0}
.eo-compact .eo-fold-name{font-size:15px;font-weight:680}
.eo-compact .eo-fold-info small{font-size:11px;color:#596f83;font-weight:400;overflow-wrap:anywhere}
.eo-compact .eo-fold-metrics,.eo-compact .eo-fold-item{display:flex;align-items:baseline;flex-wrap:wrap;justify-content:flex-end;gap:4px 14px;font-size:12px;color:#61778a;font-weight:400}
.eo-compact .eo-fold-item{gap:5px}
.eo-compact .eo-fold-metrics b{font-size:15px;font-weight:680;color:#174b68;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.eo-compact .eo-fold-metrics b.attention{color:#a15617}
.eo-compact .eo-fold-action{font-size:12px;font-weight:550;display:flex;align-items:center;gap:8px;color:#356782;white-space:nowrap;padding-left:14px;border-left:1px solid #dce6ed}
.eo-compact .eo-fold-action:after{content:"";width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}
.eo-compact .eo-expanded>.eo-fold-toggle .eo-fold-action:after{transform:translateY(2px) rotate(225deg)}
.eo-compact .eo-fold-body{min-width:0;padding:0 18px 16px;border-top:1px solid #e6edf2}
.eo-compact .eo-fold-body[hidden]{display:none!important}
.eo-compact .eo-fold-body>:is(.eo-tile-head,.eo-structure-head){justify-content:flex-end;border:none;padding:0;margin:10px 0 0}
.eo-compact .eo-fold-body>:is(.eo-tile-head,.eo-structure-head)>:is(h3,h4){position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
.eo-compact .eo-market .eo-fold:not(.eo-expanded)>.eo-fold-toggle{grid-template-columns:1fr auto;gap:8px;padding:14px!important;align-items:start}
.eo-compact .eo-market .eo-fold:not(.eo-expanded) .eo-fold-info{display:contents}
.eo-compact .eo-market .eo-fold:not(.eo-expanded) .eo-fold-info small{grid-column:1/-1;grid-row:3}
.eo-compact .eo-market .eo-fold:not(.eo-expanded) .eo-fold-metrics{grid-column:1/-1;grid-row:2;justify-content:flex-start}
.eo-compact .eo-market .eo-fold:not(.eo-expanded) .eo-fold-metrics b{font-size:21px}
.eo-compact .eo-market .eo-fold:not(.eo-expanded) .eo-fold-action{border:0;padding:0;align-self:center}
.eo-compact .eo-data-time[data-compact]{display:flex;flex-wrap:wrap;gap:4px 10px;background:transparent;padding:0;border:0;align-items:baseline}
.eo-compact .eo-data-time[data-compact]>div:first-child>span{display:none}
.eo-compact .eo-data-time[data-compact]>div:first-child strong{color:#546e83;font-weight:500}
.eo-compact .eo-time-more{border:none!important;background:none!important;margin:0!important;padding:0!important;font-size:11px}
.eo-compact .eo-time-more summary{color:#34678b;cursor:pointer}
.eo-compact .eo-time-more[open]{width:100%}
.eo-compact .eo-time-more div{display:flex;flex-wrap:wrap;gap:2px 6px;margin:3px 0}
.eo-compact .eo-kpis .eo-tile>p{margin-top:3px}
.eo-compact .eo-kpis .eo-tile .eo-data-time{margin:0;padding:0;border:none}
.eo-compact .eo-kpis .eo-tile{box-shadow:none;background:transparent;border:0;border-radius:0;padding:4px 14px!important;border-left:1px solid #e3ebf0}
.eo-compact .eo-kpis .eo-tile:first-child{border:0;padding-left:0!important}
.eo-compact .eo-kpis{gap:12px 0;border-top:1px solid #e6edf1;padding-top:14px}
.eo-compact .eo-series.eo-group{margin:12px 0 16px}
.eo-compact .eo-group+.eo-own{margin-top:16px}
.eo-compact .eo-series-tools{padding-top:0}
.eo-compact .eo-series-choices button[aria-current="page"]{background:#215b84!important;color:white!important;border-color:#215b84!important}
.eo-compact .eo-jump{gap:2px;padding:4px 6px;top:6px}
.eo-compact .eo-jump a{padding:7px 9px}
.eo-compact .eo-jump a:hover{background:#eaf3f9}
@container(max-width:1020px){.eo-compact .eo-kpis .eo-tile:nth-child(3){border:0;padding-left:0!important}}
@container(max-width:700px){.eo-compact .eo-market .eo-grid{grid-template-columns:minmax(0,1fr)}.eo-compact .eo-market .eo-market-result{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-compact .eo-fold>.eo-fold-toggle{grid-template-columns:minmax(0,1fr) auto;gap:7px;padding:12px 14px!important}.eo-compact .eo-fold-metrics{grid-row:2;grid-column:1/-1;justify-content:flex-start}.eo-compact .eo-fold-body{padding:0 12px 12px}.eo-compact .eo-fold-action{grid-column:2;grid-row:1}.eo-compact .eo-kpis .eo-tile{padding:4px 8px!important}}
@container(max-width:350px){.eo-compact .eo-kpis .eo-tile{border:none;padding:4px 0!important}}
@container(min-width:760px){
 .eo-compact .eo-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}
 .eo-compact .eo-kpis .eo-tile:nth-child(3){border-left:1px solid #e3ebf0;padding-left:14px!important}
 .eo-compact .eo-kpis .eo-tile .eo-value:not(.missing){font-size:clamp(18px,2.35cqi,26px)}
 .eo-compact .eo-kpis .eo-data-time[data-compact]{align-content:start}
}
.eo-compact .eo-market .eo-grid>.eo-fold:not(.eo-expanded){align-self:stretch}
.eo-compact .eo-fold-body>.eo-tile-head:has(a){padding-top:2px}
.eo-compact .eo-structure .eo-fold-body .eo-update{margin-top:12px}
.eo-compact .eo-time-more[open] p{margin-top:5px}
/* Operating snapshot: keep both report periods and data coverage visible. */
.eo-page .eo-own>.eo-grid>:is(#eo-sales-performance,#eo-market-share){padding:14px 16px!important;gap:0;align-self:stretch;container-type:inline-size}
.eo-page :is(#eo-sales-performance,#eo-market-share)>.eo-tile-head{border:0;margin:0;padding:0}
.eo-page :is(#eo-sales-performance,#eo-market-share)>.eo-data-time{margin:4px 0 10px;font-size:12px;line-height:1.5}
.eo-sales-visual{display:grid;gap:8px;align-items:center;min-width:0}
.eo-chart-area,.eo-sales-summary{min-width:0}
#eo-sales-performance .eo-sales-head{justify-content:flex-start;gap:6px 12px;padding:0;border:0;margin:0}
#eo-sales-performance .eo-sales-change{font-size:20px;letter-spacing:-.02em}
#eo-sales-performance .eo-sales-state{font-size:16px}
.eo-unit-pair{display:flex;gap:6px 20px;flex-wrap:wrap;margin:5px 0 0}
.eo-unit-pair>div{display:flex;gap:6px;align-items:baseline;font-size:12px;color:#536c81}
.eo-unit-pair strong{color:#163953;font-size:15px}
.eo-sales-summary>p{margin-top:4px!important}
#eo-sales-performance .eo-daily-block{margin:0}
#eo-sales-performance .eo-daily-head{margin:0;align-items:center}
#eo-sales-performance .eo-daily-head strong,#eo-sales-performance .eo-daily-head span{font-size:12px;color:#526b7d}
.eo-page .eo-own #eo-sales-performance .eo-daily-plot{max-width:490px;margin:2px auto!important}
#eo-sales-performance .eo-daily-svg text{font-size:12px}
#eo-sales-performance .eo-daily-foot{display:inline-block;margin-right:14px;color:#597084;font-size:12px!important}
#eo-sales-performance .eo-daily-block>.eo-sales-basis:not([open]){display:inline-block}
#eo-sales-performance .eo-sales-basis,#eo-market-share .eo-sales-basis{margin:0!important;padding:0!important}
#eo-market-share .eo-share-month{font-size:12px;margin:0 0 3px;color:#587084}
#eo-market-share .eo-share-main{justify-content:flex-start;gap:12px;margin:0 0 8px}
#eo-market-share .eo-share-value{font-size:26px;letter-spacing:-.02em}
#eo-market-share .eo-share-bar{height:7px}
#eo-market-share .eo-share-legend{margin-top:5px}
#eo-market-share>.eo-share-metrics{margin:10px 0 6px;border:0;border-radius:8px;background:#f4f8fb;padding:10px 12px;gap:8px}
#eo-market-share>.eo-share-metrics strong{font-size:16px}
.eo-mini-context{display:flex;justify-content:space-between;gap:2px 10px;flex-wrap:wrap;color:#526c80;font-size:12px;margin:3px 0 9px}
.eo-mini-actions{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;border-top:1px solid #e7edf2;padding-top:9px;margin-top:auto}
.eo-mini-actions>details{margin-right:auto!important;min-width:0}
.eo-mini-actions>details[open]{flex-basis:100%}
.eo-page .eo-own .eo-mini-actions>.eo-update{margin:0;padding:0;border:0;gap:5px;align-items:center}
.eo-page .eo-own .eo-mini-actions>.eo-update:first-of-type{margin-left:auto}
.eo-page .eo-own .eo-mini-actions>.eo-update button{padding:4px 9px!important;min-height:29px}
.eo-page .eo-own .eo-mini-actions>.eo-update small{font-size:11px}
#eo-sales-performance .eo-mini-actions>.eo-update small{display:none}
#eo-market-share .eo-mini-actions>.eo-update small{max-width:26em}
#eo-market-share .eo-mini-actions>.eo-update{flex-wrap:wrap}
@container(min-width:610px){
 #eo-sales-performance .eo-sales-visual{grid-template-columns:minmax(158px,1fr) minmax(0,2.45fr);gap:18px;margin:2px 0 9px}
 #eo-sales-performance .eo-sales-summary{border-right:1px solid #e6edf3;padding-right:14px}
 #eo-sales-performance .eo-sales-head{flex-direction:column;align-items:flex-start;gap:2px}
 #eo-sales-performance .eo-sales-change{font-size:25px}
 #eo-sales-performance .eo-unit-pair{flex-direction:column;gap:3px;margin:9px 0 6px}
 #eo-sales-performance .eo-unit-pair>div{justify-content:space-between;max-width:180px}
 #eo-sales-performance .eo-mini-actions>.eo-update small{display:inline}
}
@container(max-width:609px){
 #eo-sales-performance .eo-sales-summary{margin-bottom:2px}
 #eo-sales-performance .eo-sales-visual{margin-bottom:6px}
 #eo-market-share .eo-mini-actions>.eo-update small{max-width:100%}
}
.eo-page .eo-own>.eo-grid:has(>:is(#eo-sales-performance,#eo-market-share) details[open])>:is(#eo-sales-performance,#eo-market-share){align-self:start}
.eo-page .eo-own #eo-sales-performance .eo-mini-actions .eo-update button,.eo-page .eo-own #eo-market-share .eo-mini-actions .eo-update button{min-height:30px}
</style>`;
export function renderP02SelectedAnalysisAction(basis,returnTo,mode="product",manualLabel=""){
 const data=mode==="parent"?basis?.parent:basis?.product;
 if(!basis?.admissionId||!data?.members?.length)return "";
 const run=data.run,active=!!run?.active,subject=mode==="parent"?"父ASIN":basis.parentAsin?"此子ASIN":"此ASIN";
 const label=active?run.label:manualLabel||(run?"重新分析"+subject:"分析"+subject);
 return '<form class="eo-analysis-action'+(mode==="parent"?' parent-action':'')+'" method="post" action="/products/diagnosis"><input type="hidden" name="admission" value="'+E(basis.admissionId)+'"><input type="hidden" name="mode" value="'+E(mode)+'"><input type="hidden" name="next" value="'+E(returnTo)+'">'+(run&&!active?'<span class="eo-analysis-status '+E(run.tone)+'">'+E(run.label)+'</span>':'')+'<button type="submit"'+(active?' disabled aria-disabled="true"':'')+'>'+E(label)+'</button>'+(active?'<a class="eo-refresh" href="'+E(returnTo)+'">刷新进度</a>':'')+'</form>';
}
export async function loadP02OverviewBasis(db,owner,scope,product){
 if(!product||!scope)return null;
 try{return await loadP02EvidenceBasis(db,owner,{...scope,parentAsin:product.parentAsin})}catch{return {unavailable:true}}
}
const dateNote=data=>data?.at?'经营证据更新于 '+new Date(data.at*1000).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"}):"经营证据待获取";
const panelHead=(title,detail,action="")=>'<header class="eo-panel-head"><div><h2>'+E(title)+'</h2><p>'+E(detail)+'</p></div>'+action+'</header>';
async function marketEvidence(db,owner,scope,product,year){
 const parentScope=parentMarketScope(scope,product),kScope=parentKeywordScope(scope,product);
 const args=selfArgs(owner,parentScope);
 const window=annualWindow(year),month=window.last,period=normalizePeriod(new URLSearchParams({month}));
 const historyStart=String(Number(window.current)-1)+"-01-01";
 const [keywordRows,competitorRows,observationRows]=await Promise.all([
  kScope?loadParentKeywords(db,owner,kScope).catch(()=>null):Promise.resolve([]),
  all(db,"SELECT * FROM market_competitors WHERE "+scopeWhere+" AND monitor_status='active'",...args).catch(()=>null),
  all(db,"SELECT * FROM market_metric_observations WHERE "+scopeWhere+" AND (period_end>=? OR observed_at>=?)",...args,historyStart,historyStart).catch(()=>null)
 ]);
 const keywords=keywordRows||[],competitors=competitorRows||[],observations=observationRows||[];
 const model=computeMarketModel({competitors,observations,period});
 const annual=await loadAnnualMarket({db,owner,scope,product,keywords,competitors,observations,window});
 return {annual,model,month,competitors,observations,kScope:!!kScope,keywordRead:keywordRows!==null,competitorRead:competitorRows!==null,observationRead:observationRows!==null};
}
const monthLabel=month=>Number(month.slice(5))+"月";
const compact=v=>v===null?"—":v>=1000000?fmt(v/10000)+"万":fmt(v);
function trendChart(series){
 const points=series.points,available=points.some(p=>p.value!==null),max=Math.max(1,...points.map(p=>p.value??0)),w=420,h=150,l=47,r=10,t=12,b=24,iw=w-l-r,ih=h-t-b;
 const x=i=>l+iw*i/11,y=v=>t+ih*(1-v/max);
 const lines=[0,.5,1].map(n=>'<line class="gridline" x1="'+l+'" x2="'+(w-r)+'" y1="'+(t+ih*n)+'" y2="'+(t+ih*n)+'"/><text x="'+(l-5)+'" y="'+(t+ih*n+3)+'" text-anchor="end">'+E(available?compact(Math.round(max*(1-n))):"")+'</text>').join("");
 let segments=[],seg=[];
 for(let i=0;i<points.length;i++){const p=points[i];if(p.value===null){if(seg.length)segments.push(seg);seg=[]}else seg.push([x(i),y(p.value)])}
 if(seg.length)segments.push(seg);
 // Do not connect individually covered monthly totals with changing denominators.
 const plot=series.consistent?segments.filter(s=>s.length>1).map(s=>'<polyline class="trend-line" points="'+s.map(p=>p.map(v=>v.toFixed(1)).join(",")).join(" ")+'"/>').join(""):"";
 const dots=points.map((p,i)=>p.value===null?"":'<circle class="trend-dot" cx="'+x(i).toFixed(1)+'" cy="'+y(p.value).toFixed(1)+'" r="3.3"><title>'+E(p.month+" · "+fmt(p.value)+" 次 · "+p.count+" 个关键词")+'</title></circle>').join("");
 const axis=points.map((p,i)=>'<text x="'+x(i).toFixed(1)+'" y="'+(h-5)+'" text-anchor="middle">'+E(monthLabel(p.month))+'</text>').join("");
 return '<svg class="eo-market-chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="全年月度搜索量趋势；未获取的月份留空">'+lines+plot+dots+axis+'</svg>';
}
// The 12 months stay on a regular zero-based axis. Missing/future months never
// get a colored bar (including when there is no usable data at all).
export function capacityChart(series){
 const points=series.points,values=points.filter(p=>Number.isFinite(p.value)&&p.value>=0),max=Math.max(1,...values.map(p=>p.value));
 const labels=v=>v>=10000?fmt(v/10000)+"万":v>=1000?fmt(v/1000)+"k":fmt(v);
 const columns=points.map(p=>{
  const valid=Number.isFinite(p.value)&&p.value>=0,description=p.month+" · "+(valid?fmt(p.value)+" 件 · "+p.count+"/"+series.totalCount+" 个竞品":p.future?"本月未结束":"缺少数据");
  const height=valid?Math.max(0,Math.min(100,p.value/max*100)):0;
  return '<div class="eo-capacity-month'+(valid?'':' missing')+'" title="'+E(description)+'" aria-label="'+E(description)+'"><div class="eo-capacity-track">'+(valid?'<div class="eo-capacity-bar'+(p.value===0?' zero':'')+'" style="--bar-height:'+height.toFixed(3)+'%"><span>'+E(labels(p.value))+'</span></div>':'<span class="eo-capacity-missing">—</span>')+'</div><span class="eo-capacity-month-label">'+E(monthLabel(p.month))+'</span></div>';
 }).join("");
 return '<div class="eo-capacity-scroll"><div class="eo-capacity-chart" role="img" aria-label="逐月销量预估柱状图，单位件，缺失月份留空"><div class="eo-capacity-axis"><span>'+E(values.length?labels(max):"")+'</span><span>'+E(values.length?labels(max/2):"")+'</span><span>0</span></div><div class="eo-capacity-body">'+columns+'</div></div></div>';
}
function coverageText(s){return s.consistent?s.complete+"/"+s.totalCount+" 个固定样本覆盖已结束月份":"各月样本覆盖不同，缺失不补零";}
function refreshForm(href,kind,year,count){
 const label=kind==="keywords"?"更新月度趋势":kind==="sales"?"更新月度销量":"更新竞争数据";
 const cost=kind==="keywords"?"每10词约1点":kind==="sales"?"每ASIN约1点，单次最多40个":"SIF 竞品资料及月销量";
 return '<div class="eo-market-actions"><form method="post" action="'+E(href("/products/overview",{market_year:year}))+'"><input type="hidden" name="action" value="annual_market_'+kind+'"><button type="submit"'+(count?"":" disabled")+'>'+label+'</button></form><small>'+cost+'</small></div>';
}
function marketAnnualCards(market,href,notice){
 const a=market.annual,w=a.window,year=w.choice;
 const nav='<nav class="eo-year-nav" aria-label="统计年度">'+w.options.map(v=>'<a '+(v===year?'aria-current="page" ':'')+'href="'+E(href("/products/overview",{market_year:v}))+'#eo-market">'+E(v==="rolling"?"近12个月":v+"年")+'</a>').join("")+'</nav>';
 const range=w.months[0]+" 至 "+w.months.at(-1);
 const trend=a.trend,hasTrend=trend.points.some(p=>p.value!==null),last=trend.points.filter(p=>p.value!==null).at(-1);
 const trendScope=a.core?"核心关键词":"词库样本（尚未指定核心词）";
 const annualTiming=(series)=>{const valid=series.points.filter(p=>p.value!==null).map(p=>p.month);return dataTime(monthRange(w.months[0],w.months.at(-1))+" · 月度统计",[["有效数据覆盖",valid.length?valid[0]+" 至 "+valid.at(-1)+"（"+valid.length+"/12月，缺失留空）":"尚未取得"],["月度资料记录更新（北京时间）",fetchSpan(series.fetchedTimes||[])]]);};
 const trendNote=!market.keywordRead?"关键词读取失败，请重试":!a.keywordCount?"请先在关键词库录入核心关键词":!hasTrend?"尚未取得月度搜索量，更新后将显示全年曲线":coverageText(trend);
 const trendCard='<article class="eo-tile eo-market-tile"><div class="eo-tile-head"><h4>市场趋势</h4><a href="'+E(href("/products/keyword-library"))+'">关键词库 ↗</a></div>'+annualTiming(trend)+'<div class="eo-market-sub">'+E("月度搜索量 · "+trendScope)+'</div>'+(last?'<div class="eo-value">'+fmt(last.value)+' <small style="font-size:12px;font-weight:500">次</small></div><p>'+E(last.month+" 最近已取得月度搜索量")+'</p>':'<div class="eo-value missing">月度搜索量待获取</div>')+trendChart(trend)+'<p>'+E(trendNote)+'</p>'+refreshForm(href,"keywords",year,a.keywordCount)+'</article>';
 const s=a.capacity;
 const months=capacityChart(s);
 const yearLabel=s.total===null?"全年预估待补齐":fmt(s.total)+" 件";
 const sampleNote=s.total!==null?(s.complete===s.totalCount?"完整监控样本":"固定子样本")+" · "+coverageText(s):s.points.some(p=>p.value!==null)?"全年尚不可合计 · "+coverageText(s):"尚未取得同口径月销量；请更新";
 const capacityCard='<article class="eo-tile eo-market-tile"><div class="eo-tile-head"><h4>市场容量</h4><a href="'+E(href("/products/market"))+'">市场需求 ↗</a></div>'+annualTiming(s)+'<div class="eo-market-sub">全年总量预估（件）</div><div class="eo-value'+(s.total===null?' missing':'')+'">'+E(yearLabel)+'</div><p>'+E(sampleNote)+'</p><div class="eo-market-sub" style="margin:12px 0 0">逐月销量预估（件）</div>'+months+'<p class="eo-market-foot">'+E(a.source+" · 仅监控竞品样本 · 更新失败保留有效历史"+(a.overlaps?" · 已排除 "+a.overlaps+" 个父子重叠样本":""))+'</p>'+refreshForm(href,"sales",year,a.salesCount)+'</article>';
 const c=a.competition,tone=!c.adequate?" missing":c.label==="竞争压力高"?" high":c.label==="竞争压力中等"?" medium":" low";
 const metric=(label,value)=>'<div><span>'+E(label)+'</span><strong>'+E(value)+'</strong></div>';
 const competitionCard='<article class="eo-tile eo-market-tile"><div class="eo-tile-head"><h4>市场竞争</h4><a href="'+E(href("/products/competitors"))+'">竞品库 ↗</a></div>'+dataTime(monthRange(c.month)+" · 最新完整月销量",[["销量历史获取（北京时间）",fetchSpan(c.salesFetchedTimes||[])],["评论及价格资料采集（北京时间）",fetchSpan(c.profileFetchedTimes||[]) ]])+'<div class="eo-market-sub">监控竞品</div><div class="eo-value eo-market-label'+tone+'">'+E(c.label)+'</div><p>'+E(c.adequate?c.structure+" · 基于销量集中度、评论门槛和价格竞争规则试判":"销量覆盖及可比指标不足，暂不强行判断竞争强度")+'</p><div class="eo-market-result">'+metric("Top3 销量集中度",c.top3===null?"—":fmt(c.top3*100)+"%")+metric("评论数中位数",c.reviewMedian===null?"—":fmt(c.reviewMedian)+" 条")+metric("有效销量样本",c.valid+"/"+c.total)+metric("价格集中度 P75/P25",c.compressed===null?"—":fmt(c.compressed)+"×")+'</div><p class="eo-market-foot">高集中度表示头部进入门槛，价格集中反映价格带竞争。至少5个正销量样本、80%销量覆盖及3项指标后才试判；不等同全类目竞争。</p><details class="eo-market-rule"><summary>判断标准</summary><p>试行三个等级，每项计0/1/2分：Top3集中度 40%/60%，评论数中位数 100/500，价格 P75/P25 比值 1.7/1.3（越低竞争越集中），正销量竞品数 10/20。可用指标平均分≥1.4为高，≥0.7为中等，其余相对低。证据不足时不评分。</p></details>'+refreshForm(href,"competition",year,a.active)+'</article>';
 return '<section class="eo-group eo-market" id="eo-market"><div class="eo-market-head"><h3>市场环境</h3>'+nav+'</div>'+(notice?'<p class="eo-market-notice" role="status">'+E(notice)+'</p>':'')+'<div class="eo-grid">'+trendCard+capacityCard+competitionCard+'</div></section>';
}
async function differentiationCard(db,owner,scope,product,competitors,href){
 const ids=[...new Set([product.asin,...arr(competitors).filter(c=>c.monitor_status==="active"&&c.category==="direct").map(c=>c.asin)].filter(x=>/^[A-Z0-9]{10}$/.test(x||"")))].slice(0,50);
 const url="/products/listing?"+new URLSearchParams({asins:ids.join("\n"),market:"US"});
 let rows=[];try{rows=await all(db,`SELECT i.asin,r.id,r.finished_at FROM apify_listing_items i JOIN apify_listing_runs r ON r.id=i.run_id AND r.owner_id=i.owner_id WHERE i.owner_id=? AND r.market='US' AND i.status='returned' AND r.status IN ('completed','partial') AND i.asin IN (${ids.map(()=>"?").join(",")}) ORDER BY r.finished_at DESC`,owner,...ids)}catch{}
 const latest=new Map();for(const r of rows)if(!latest.has(r.asin))latest.set(r.asin,r);
 const own=latest.get(product.asin),peer=ids.slice(1).filter(x=>latest.has(x)).length,total=ids.length-1;
 const timing=dataTime("当前 Listing 快照 · 非历史区间",[["自身采集（北京时间）",timeStamp(own?.finished_at)],["竞品采集（北京时间）",fetchSpan(ids.slice(1).map(id=>latest.get(id)?.finished_at))]]);
 const note="当前 Listing 快照（独立于销量时间范围） · 自身 "+(own?"已采集 "+stamp(own.finished_at):"待采集")+" · 竞品 "+peer+"/"+total+" 已采集。差异化结论在 Listing 专项页查看，不以缺失内容推断。";
 return card("产品差异化",own&&peer?"对比资料已取得":"资料待补齐",note,own?"/products/listing?batch="+encodeURIComponent(own.id):url,"Listing 专项","","<div class=\"eo-update\"><a href=\""+E(url)+"\">前往更新 Listing</a><small>已预填自身和直接竞品；在专项页确认采集</small></div>",timing);
}

export function priceCompetitionCard({data:d,listingPrice,href,notice=""}){
 const amount=v=>Number.isFinite(v)?"$"+v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";
 const shownGap=Number.isFinite(d.gap)?Number(d.gap.toFixed(2)):null;
 const gap=shownGap===null?"—":(shownGap>0?"+":"")+shownGap.toFixed(Math.abs(shownGap)<1?2:1)+"%";
 const hasRange=d.valid>0&&Number.isFinite(d.min)&&Number.isFinite(d.max);
 const range=hasRange?(d.min===d.max?amount(d.min):amount(d.min)+" – "+amount(d.max)):"—";
 const metric=(label,value,sub="")=>'<div><span>'+E(label)+'</span><strong>'+E(value)+'</strong>'+(sub?'<small>'+E(sub)+'</small>':'')+'</div>';
 const known=Number.isFinite(d.own);
 const timing=dataTime("当前站点报价快照 · 48小时内有效报价",[["自身采集（北京时间）",known?timeStamp(d.ownAt):"当前有效报价待获取"],["竞品采集（北京时间）",fetchSpan((d.rows||[]).map(r=>r.at))]]);
 let visual="";
 if(hasRange){
  const low=Math.min(d.min,known?d.own:d.min),high=Math.max(d.max,known?d.own:d.max),pos=n=>high===low?50:Math.max(0,Math.min(100,(n-low)/(high-low)*100));
  const left=pos(d.p25),width=Math.max(0,pos(d.p75)-left);
  visual='<div class="eo-price-track" role="img" aria-label="'+E("竞品价格分布：最低"+amount(d.min)+"，中位"+amount(d.median)+"，最高"+amount(d.max)+(known?"，自身"+amount(d.own):""))+'"><div class="eo-price-line"><span class="eo-price-middle" style="left:'+left.toFixed(2)+'%;width:'+width.toFixed(2)+'%"></span><span class="eo-price-median" style="left:'+pos(d.median).toFixed(2)+'%" title="竞品中位价"></span>'+(known?'<span class="eo-price-own-dot" style="left:'+pos(d.own).toFixed(2)+'%" title="'+E("自身 "+amount(d.own))+'"></span>':'')+'</div><div class="eo-price-range"><span>'+E(amount(low))+'</span><span>'+E(amount(high))+'</span></div><div class="eo-price-legend"><span><i class="eo-price-legend-own"></i> 自身报价</span><span><i class="eo-price-legend-middle"></i> 竞品中间50%</span><span><i class="eo-price-legend-median"></i> 中位价</span></div></div>';
 }
 const stamp=at=>at?new Date(at*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"—";
 const rows=(d.rows||[]).map(r=>'<tr><td>'+E(r.asin)+'</td><td>'+E(amount(r.price))+'</td><td>'+E(stamp(r.at))+'</td></tr>').join("");
 const details='<details class="eo-price-details"><summary>查看价格对比依据'+(d.valid?"及竞品明细":"")+'</summary><p>按有效直接竞品逐ASIN价格从低到高排名，并列同价。使用 SIF 美国站同一 price 字段（USD），不混用划线价、优惠券或不同类型的设置价；48小时内有效快照，覆盖不足不作竞争力判断。中位价差 ±10% 为试行判断线，价格优势不等同整体竞争力或利润。</p>'+(rows?'<div class="eo-price-table"><table><thead><tr><th>竞品 ASIN</th><th>报价 USD</th><th>获取时间（北京时间）</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'')+'</details>';
 const listing=listingPrice?.value!=null?'<p class="eo-price-listing">领星店铺设置价：'+E(listingPrice.value+" "+listingPrice.unit)+'（单独展示，不混入排名）</p>':"";
 const pending=Number(d.pending)||0;
 const update='<div class="eo-update"><form method="post" data-eo-refresh-form action="'+E(href("/products/overview"))+'"><input type="hidden" name="action" value="update_child_price_competitiveness"><input type="hidden" name="update_anchor" value="eo-price-competitiveness"><button type="submit">更新价格对比</button></form><small>SIF · 自身及待更新竞品，预计最多 '+(2*(1+Math.min(19,d.total||0)))+' 点/次；逐批更新自身和最旧竞品，未更新项保留获取日期</small></div>';
 return '<article class="eo-tile eo-price-card" id="eo-price-competitiveness"><div class="eo-tile-head"><h4>价格竞争力</h4><a href="'+E(href("/products/competitors"))+'">竞品库 ↗</a></div>'+timing+(notice?'<p class="eo-refresh-notice" role="status">'+E(notice)+'</p>':'')+'<div class="eo-price-callout"><div><div class="eo-price-state '+E(d.tone)+'">'+E(d.label)+'</div><p>'+E(d.source||"SIF 美国站 · 当前单ASIN价格快照（独立于所选周期）")+'</p></div><span class="eo-price-badge '+E(d.tone)+'">'+E(d.position)+'</span></div><div class="eo-price-main"><div><span>自身 SIF 站点报价</span><strong>'+E(amount(d.own))+'</strong></div><div><span>相对竞品中位价</span><strong class="'+(d.tone==="good"?"good":d.tone==="warning"?"warning":"")+'">'+E(gap)+'</strong></div></div>'+visual+'<div class="eo-price-metrics">'+metric("竞品中位价",amount(d.median))+metric("自身价格排名",d.rank===null?"—":"第 "+d.rank+" / "+(d.valid+1)+" 位",d.rank===null?"":d.ties?"低价起排 · 并列":"由低到高")+metric("竞品报价区间",range)+metric("有效竞品",d.valid+" / "+d.total,"48小时内报价")+'</div><p class="eo-price-judgment">'+E(d.note)+'</p>'+listing+(known?'<p class="eo-price-listing">自身报价更新于 '+E(stamp(d.ownAt))+'（北京时间） · 站点报价可能与店铺设置价不同</p>':'')+details+update+'</article>';
}
export function inventoryHealthCard({health:h,href,notice=""}){
 const n=(v,u)=>Number.isFinite(v)?fmt(v)+" "+u:"待获取";
 const metric=(label,value)=>'<div><span>'+E(label)+'</span><strong>'+E(value)+'</strong></div>';
 const inbound=h.nextArrival?fmt(h.confirmedQty)+" 件 · "+h.nextArrival:Number.isFinite(h.inbound)?fmt(h.inbound)+" 件 · 到货待核实":"待核实";
 const form='<div class="eo-update"><form method="post" data-eo-refresh-form action="'+E(href("/products/overview"))+'"><input type="hidden" name="action" value="update_child_inventory"><input type="hidden" name="update_anchor" value="eo-inventory"><button type="submit">更新库存健康</button></form><small>领星 · 同 SKU 库存与销量</small></div>';
 const timing=dataTime("当前 SKU 库存快照",[["库存采集（北京时间）",timeStamp(h.stockAt)],["补货预测近7天销量",timeRange(h.sales7Window)],["补货预测近30天销量",timeRange(h.sales30Window)]]);
 const basis=h.configured?"按已配置补货周期判断":"参考覆盖天数 · 补货周期或供应资料未核实";
 const detail='未计新增到货的预计耗尽日期：'+(h.depletion||"待计算")+'。近7天销量：'+n(h.sales7,"件")+'；近30天销量：'+n(h.sales30,"件")+'；取可取得的较高日均销量，避免近期起量低估风险。'+(h.configured?'已配置常规补货周期 '+h.lead+' 个自然日；安全库存 '+n(h.safety,"件")+'。':'未配置时暂用 ≤7天断货风险、≤30天需核对补货、30–90天覆盖正常、≥90天冗余风险参考线；不是正式采购建议。')+' 仅计入有预计可售日期、已发运/运输/接收的去重未来供应；未核实入库不得充当可售库存。';
 return '<article class="eo-tile eo-inventory-card" id="eo-inventory"><div class="eo-tile-head"><h4>库存健康</h4><a href="'+E(href("/products/inventory"))+'">查看详情 ↗</a></div>'+timing+(notice?'<p class="eo-refresh-notice" role="status">'+E(notice)+'</p>':'')+'<p>'+E(basis)+'</p><div class="eo-inventory-state '+E(h.tone)+'">'+E(h.label)+'</div><p class="eo-inventory-action">'+E(h.action)+'</p><div class="eo-inventory-metrics">'+metric("预计可售天数",n(h.cover,"天"))+metric("预测日均销量",n(h.avg,"件/天"))+metric("当前可售库存",n(h.stock,"件"))+metric("在途 / 最早预计可售",inbound)+'</div>'+(h.stockAt?'<p>当前SKU库存快照：'+E(stamp(h.stockAt))+'（北京时间）；补货预测使用最新7/30天SKU销量，不混用历史区间库存。</p>':'')+(h.depletion?'<p>若无新增到货，预计 '+E(h.depletion)+' 耗尽（按美西日期）。</p>':'')+'<details class="eo-market-rule"><summary>查看判断依据</summary><p>'+E(detail)+'</p></details>'+form+'</article>';
}
function manualUpdate(href,action,anchor,caption="",busy=false,refresh=null){
 const form=(a,label,disabled=false)=>'<form method="post" data-eo-refresh-form action="'+E(href("/products/overview"))+'"><input type="hidden" name="action" value="'+E(a)+'"><input type="hidden" name="update_anchor" value="'+E(anchor)+'"><button type="submit"'+(disabled?' disabled':'')+'>'+E(label)+'</button></form>';
 if(refresh?.active){
  return '<div class="eo-update">'+form(action,"更新中",true)+form(action.replace("update_child_","refresh_child_"),"刷新进度")+'<small data-eo-refresh-id="'+E(refresh.id)+'" role="status">'+E(refresh.running?"正在读取":"排队中")+'</small></div>';
 }
 return '<div class="eo-update">'+form(action,busy?"其他任务进行中":"手动更新",busy)+(busy?'<a href="'+E(href("/products/overview")+"#"+anchor)+'">查看进度</a>':caption?'<small>'+E(caption)+'</small>':"")+'</div>';
}
const refreshStatus=(data)=>{
 const list=Object.entries(data?.refreshes||{});
 return list.length?'<p class="eo-refresh-notice" role="status">'+E(list.map(([key,r])=>(key==="traffic"?"流量":"经营数据")+"："+(r.active?(r.running?"读取中":"等待执行")+" · "+r.note:r.note||r.state)).join(" · "))+'</p>':"";
};
export async function renderP02EvidenceOverview({db,owner,scope,product,productHref,basis:providedBasis,marketYear,marketNotice,updateNotice,updateTarget,seriesDays:requestedSeriesDays,listingSnapshot,listingCheckedAt,benchmarkNow=new Date()}){
 if(!product)return overviewCSS+'<div class="eo-panel eo-empty">请从产品目录选择产品，查看经营分析。</div>';
 const href=(path,extra={})=>productHref(product,path,path==="/products/overview"?{...(marketYear?{market_year:marketYear}:{}),...(requestedSeriesDays?{series_days:seriesDays(requestedSeriesDays)}:{}),...extra}:extra);
 const basis=providedBasis===undefined?await loadP02OverviewBasis(db,owner,scope,product):providedBasis;
 if(basis?.unavailable)return overviewCSS+'<div class="eo-panel eo-empty">经营分析数据读取异常，请刷新重试。此状态不代表产品未准入。</div>';
 if(!basis)return overviewCSS+'<div class="eo-panel eo-empty">当前商品的准入、店铺授权或 SKU 归属尚未匹配。请检查软件对接中心的接入状态及商品同步。</div>';
 const hasParent=!!basis.parentAsin,parentSelected=basis.parentSelected,parent=basis.parentAsin;
 const returnTo=href("/products/overview");
 const market=await marketEvidence(db,owner,scope,product,marketYear);
 const marketCards=marketAnnualCards(market,href,marketNotice);
 const notice=updateNotice?'<p class="eo-refresh-notice" role="status">'+E(updateNotice)+'</p>':"";
 const busy=data=>!!(data?.run?.active||Object.values(data?.refreshes||{}).some(r=>r.active));
 const productUpdate=(kind="performance",anchor="eo-child")=>manualUpdate(href,"update_child_"+kind,anchor,"领星 · 所选周期与等长前期");
 const childCard=(title,value,note,link,update,label="查看详情")=>card(title,value,note,link,label,"",update);

 let parentPanel="";
 if(hasParent){
  const members=arr(basis.parent?.members),report=basis.parent?.report,roles=arr(report?.roles);
  const roleCounts=new Map();
  for(const m of members){const r=roles.find(x=>x.asin===m.asin),role=r?.role&&r.role!=="待判定"?r.role:r?.candidate?"候选 · "+r.candidate:"待判定";roleCounts.set(role,(roleCounts.get(role)||0)+1)}
  const reportWindows=arr(basis.parent?.reportWindows),structureTimes=reportWindows.flatMap(w=>[w.start,w.end]);
  const structure='<section class="eo-structure"><div class="eo-structure-head"><h3>父子体结构</h3><a href="'+E(href("/products/diagnostic-summary",{diagnosis_scope:"parent"}))+'">结构详情</a></div>'+dataTime("父体结构归档快照（不随子ASIN天数切换）",[["已核实经营证据覆盖范围",structureTimes.length?observedDates(structureTimes)+"（各统计区间不一定连续）":"区间待核实"],["结构结论归档（北京时间）",timeStamp(basis.parent?.reportAt)]])+'<p>'+members.length+' 个已准入子体'+(report?.structure?' · '+(roleCounts.get("待判定")||0)+' 个定位待判定':' · 结构分析待完成')+'</p>'+(roleCounts.size?'<div class="eo-roles">'+[...roleCounts].map(([key,count])=>'<span>'+E(key)+' · '+count+' 个</span>').join("")+'</div>':'')+(report?.structure?'<details><summary>查看结构结论</summary><p>'+E(report.structure)+'</p></details>':'')+'<div class="eo-update">'+renderP02SelectedAnalysisAction(basis,returnTo,"parent","手动更新结构")+'</div></section>';
  parentPanel='<section class="eo-panel eo-parent-panel">'+panelHead("父级分析","父 ASIN "+parent+" · "+dateNote(basis.parent))+marketCards+structure+refreshStatus(basis.parent)+'</section>';
 }
 if(parentSelected)return overviewCSS+'<div class="eo-page">'+(!updateTarget?notice:"")+parentPanel+'</div>';
 const data=arr(basis.product?.rows).find(d=>d.asin===product.asin),selection=seriesPeriod(basis.product,requestedSeriesDays,benchmarkNow),range=selection.window;
 const conversion=await loadP02Conversion(db,owner,scope,range).catch(()=>({window:range,note:"转化数据读取异常，请刷新页面重试。"}));
 const perf=periodOperatingPerf(data,conversion,range);
 const units=verifiedValue(perf,"units"),revenue=verifiedValue(perf,"revenue"),spend=verifiedValue(perf,"ad_spend"),profit=verifiedValue(perf,"profit");
 const note="当前 ASIN · 所选周期 · 已核实口径"+(perf?.checkedAt?" · "+stamp(perf.checkedAt):"");
 const missing="当前 ASIN 该周期数据待获取";
 const choices='<nav class="eo-series-choices" aria-label="当前ASIN经营汇总时间范围">'+SERIES_DAYS.map(days=>'<form method="post" data-daily-loading action="'+E(href("/products/overview",{series_days:days}))+'"><input type="hidden" name="action" value="select_child_daily_period"><button type="submit" '+(days===selection.days?'aria-current="page" ':'')+'>近'+days+'天</button></form>').join("")+'</nav>';
 const rangeLine=range.start+" 至 "+range.end;
 const kpiTime=value=>dataTime(rangeLine+" · 美西时间",[["有效获取（北京时间）",value?timeStamp(perf?.checkedAt):"所选区间待获取"]]);
 const summary='<section class="eo-series eo-group" id="eo-series">'+(updateTarget==="series"?notice:"")+(conversion.note?'<p class="eo-refresh-notice">'+E(conversion.note)+'</p>':'')+'<div class="eo-series-head"><div class="eo-series-period"><h3>'+(hasParent?"子ASIN经营汇总":"ASIN经营汇总")+'</h3><div class="eo-series-range"><strong>'+E(rangeLine)+'</strong> · '+selection.days+' 天 · 美西时间 · '+E(selection.status)+'</div><small class="eo-series-scope">当前 ASIN '+E(product.asin)+' · 该店铺 ASIN 口径，不含其他子体。切换周期读取对应经营数据；价格、评分、关键词排名和库存为当前快照，市场份额仅自然月。 </small></div><div class="eo-series-tools">'+choices+productUpdate("performance","eo-series")+'</div></div><div class="eo-kpis">'+card("销量",units?fmt(units.value)+" 件":"",units?note:missing,null,"","","",kpiTime(units))+card("销售额",money(revenue),revenue&&revenue.currency?note:missing,null,"","","",kpiTime(revenue?.currency))+card("广告花费",money(spend),spend&&spend.currency?note:missing,null,"","","",kpiTime(spend?.currency))+card("利润",money(profit),profit&&profit.currency?note+" · "+profitLabel(profit):"当前 ASIN 利润口径待核实",null,"","","",kpiTime(profit?.currency))+'</div></section>';
 const periodTraffic=await loadPeriodTraffic(db,owner,scope,range).catch(()=>({note:"所选周期流量资料读取异常"}));
 const listing=Object.fromEntries(identityListingMetrics({live:product.listingFacts,checkedAt:listingCheckedAt,snapshot:listingSnapshot}).map(m=>[m.key,m]));
 const priceCompetition=await loadPriceCompetitiveness({db,owner,scope,product,member:basis.product?.members?.[0],competitors:market.competitors,now:benchmarkNow});
 const reputation=await loadReviewReputation({db,owner,scope,product,member:basis.product?.members?.[0],competitors:market.competitors,live:product.listingFacts,checkedAt:listingCheckedAt,snapshot:listingSnapshot,now:benchmarkNow}).catch(()=>({review:{note:"评论与口碑资料读取异常，请重试。"}}));
 const inventoryHealth=await loadInventoryHealth({db,owner,scope,live:product.listingFacts,checkedAt:listingCheckedAt,snapshot:listingSnapshot,now:benchmarkNow});
 const keywordRanks=await loadKeywordRanks({db,owner,scope,product,member:basis.product?.members?.[0]}).catch(()=>({note:"关键词排名资料读取异常，请重试"}));
 const role=basis.role?.role!=="待判定"?basis.role?.role:null;
 const benchmark=await loadSalesBenchmark({db,owner,scope,product,member:basis.product?.members?.[0],competitors:market.competitors,now:benchmarkNow}).catch(()=>({note:"市场对比数据读取异常，请重试"}));
 const daily=await loadP02DailySales(db,owner,scope,range).catch(()=>({points:dailyDates(range).map(date=>({date,units:null})),valid:0,total:selection.days}));
 
 const adCampaigns=await loadAdCampaigns(db,owner,scope,range).catch(()=>({note:"广告活动诊断读取异常，请重试。"}));
 const keywordAnalysis=await loadKeywordAnalysis(db,owner,scope,range,adCampaigns).catch(()=>({admissionId:conversion.admissionId,note:"关键词分析读取异常，可重试。"}));
 const dailyStatusUrl=daily.admissionId?"/products/daily-sales-status?"+new URLSearchParams({admission:daily.admissionId,sku:scope.sku||"",start:range.start,end:range.end}):"";
 const dailyUpdate='<div class="eo-update"><form method="post" data-daily-loading action="'+E(href("/products/overview",{series_days:selection.days}))+'"><input type="hidden" name="action" value="update_child_daily_sales"><button type="submit" '+(daily.active?'disabled aria-disabled="true"':'')+'>'+(daily.active?"读取中…":"更新曲线")+'</button></form><small>领星 · 逐日销量</small></div>';
 const own=group("产品自身经营",
  salesPerformanceCard({trend:selectedSalesTrend(data,conversion,range,selection.days),update:productUpdate("performance","eo-sales-performance"),dailyUpdate,daily:{...daily,days:selection.days,window:range},dailyStatusUrl,notice:daily.note||(updateTarget==="daily"&&!/正在读取|正在从领星读取/.test(updateNotice||"")?updateNotice:"")})+
  marketShareCard({benchmark,href,window:range,notice:updateTarget==="share"||updateTarget==="sales"?updateNotice:""})+
  trafficStructureCard({observation:periodTraffic.observation,window:range,days:selection.days,fetchedAt:periodTraffic.fetchedAt,update:manualUpdate(href,"update_child_traffic","eo-traffic","SIF · 所选"+selection.days+"天"+([7,30].includes(selection.days)?"原生概览":"逐日分合计"),periodTraffic.active),notice:updateTarget==="traffic"?updateNotice:periodTraffic.note})+
  keywordRankCard({data:keywordRanks,href,notice:updateTarget==="ranks"?updateNotice:""})+
  conversionCard({data:conversion,sku:scope.sku,window:range,marketYear})+
  advertisingPerformanceCard({data:conversion,sku:scope.sku,window:range,marketYear,adData:adCampaigns})+
  keywordAnalysisCard({data:keywordAnalysis,reference:keywordReference(conversion),sku:scope.sku,asin:product.asin,window:range,marketYear})+
  inventoryHealthCard({health:inventoryHealth,href,notice:updateTarget==="inventory"?updateNotice:""})+
  await differentiationCard(db,owner,scope,product,market.competitors,href)+
  priceCompetitionCard({data:priceCompetition,listingPrice:listing.price,href,notice:updateTarget==="price"?updateNotice:""})+
  reviewReputationCard({data:reputation,href,window:range,notice:updateTarget==="reviews"?updateNotice:""}), "eo-own");
 const overviewJump='<nav class="eo-jump" aria-label="经营分析板块导航">'+(hasParent?'<a href="#eo-market">父级市场</a>':'')+'<a href="#eo-series">经营汇总</a><a href="#eo-sales-performance">销量与份额</a><a href="#eo-traffic">流量与排名</a><a href="#eo-conversion">转化与广告</a><a href="#eo-keyword-analysis">关键词分析</a><a href="#eo-inventory">库存与口碑</a></nav>';
 return overviewCSS+'<div class="eo-page">'+(!updateTarget?notice:"")+overviewJump+parentPanel+'<section class="eo-panel eo-child-panel" id="eo-child">'+panelHead(hasParent?"当前子ASIN分析":"当前ASIN分析","ASIN "+product.asin+" · "+dateNote(basis.product)+(role?" · 定位："+role:""))+(updateTarget==="child"?notice:"")+refreshStatus(basis.product)+(!hasParent?marketCards:"")+summary+own+'</section></div>';
}

// Progressive enhancement. Leave the server-rendered report fully readable without JS.
export function initEvidenceFolds(root){
 const page=root.querySelector(".eo-page");
 if(!page)return;
 const child=page.querySelector(".eo-child-panel");
 const text=(node,s)=>node.querySelector(s)?.textContent.trim()||"";
 const el=(tag,cls,label)=>{const node=document.createElement(tag);node.className=cls;if(label)node.textContent=label;return node};
 const previews={
  "eo-traffic":[["流量分",".eo-flow-score"],["",".eo-flow-tag"]],
  "eo-keyword-ranks":[["自然位",".eo-rank-count>div:first-child strong"],["SP 广告位",".eo-rank-count>div:last-child strong"]],
  "eo-conversion":[["商品",".eo-cvr-grid .eo-cvr-metric:first-child strong"],["广告",".eo-cvr-grid .eo-cvr-metric:nth-child(2) strong"]],
  "eo-ad-performance":[["",".eo-ad-diagnostics .eo-ad-judgement"],["降竞价候选",".eo-ad-diagnostics .eo-cvr-metric:nth-child(2) strong"],["加预算候选",".eo-ad-diagnostics .eo-cvr-metric:nth-child(3) strong"]],
  "eo-keyword-analysis":[["",".eo-ad-judgement"],["暂停 / 删除候选",".eo-cvr-metric:first-child strong"],["降低竞价候选",".eo-cvr-metric:nth-child(2) strong"],["否词候选",".eo-cvr-metric:nth-child(3) strong"]],
  "eo-inventory":[["",".eo-inventory-state"],["预计可售",".eo-inventory-metrics strong"]],
  "eo-price-competitiveness":[["",".eo-price-main strong"],["",".eo-price-state"]],
  "eo-review":[["综合得分",".eo-review-metric:nth-child(3) strong"],["",".eo-review-head strong"]]
 };
 const state=new Map();
 function prepare(card){
  if(card.querySelector(":scope > .eo-fold-toggle"))return;
  const heading=card.querySelector("h4,h3"),title=heading?.textContent;
  if(!title)return;
  const key=card.id||title,button=el("button","eo-fold-toggle"),name=el("span","eo-fold-name",title);
  button.type="button";
  const info=el("span","eo-fold-info"),period=text(card,".eo-data-time>div:first-child strong");
  const metrics=el("span","eo-fold-metrics");
  const fields=previews[key]||(card.matches(".eo-structure")?[["",":scope > p"]]:[["",".eo-value"]]);
  for(const [label,selector] of fields){
   const val=text(card,selector);
   if(!val)continue;
   const item=el("span","eo-fold-item");
   if(label)item.append(el("span","",label));
   const value=el("b","",val.replace(/^广告活动诊断 · /,""));
   if(card.querySelector(selector)?.matches(".warning,.danger,.bad"))value.classList.add("attention");
   item.append(value);metrics.append(item);
  }
  if(!metrics.children.length)metrics.append(el("b","","待获取"));
  info.append(name,el("small","",period));
  const action=el("span","eo-fold-action");
  button.append(info,metrics,action);
  const body=el("div","eo-fold-body");
  body.id="eo-content-"+(card.id||Array.from(page.querySelectorAll(".eo-tile,.eo-structure")).indexOf(card));
  button.setAttribute("aria-controls",body.id);
  body.append(...Array.from(card.childNodes));
  card.append(button,body);
  card.classList.add("eo-fold");
  const set=open=>{
   state.set(key,open);button.setAttribute("aria-expanded",String(open));
   action.textContent=open?"收起":"展开";body.hidden=!open;
   card.classList.toggle("eo-expanded",open);
   button.setAttribute("aria-label",(open?"收起":"展开")+title);
  };
  button.addEventListener("click",()=>set(body.hidden));
  set(state.get(key)??(!child||!!card.id&&location.hash==="#"+card.id));
 }
 function compactTime(block){
  if(block.dataset.compact||block.children.length<2)return;
  block.dataset.compact="1";
  const more=el("details","eo-time-more"),summary=el("summary","","时间明细");
  more.append(summary,...Array.from(block.children).slice(1));block.append(more);
  const note=block.closest(".eo-kpis .eo-tile")?.querySelector(":scope > p");
  if(note&&note.textContent.includes("已核实口径"))more.append(note);
 }
 function enhance(){
  page.querySelectorAll(".eo-market-tile,.eo-structure,.eo-own>.eo-grid>.eo-tile:not(#eo-sales-performance):not(#eo-market-share)").forEach(prepare);
  page.querySelectorAll(".eo-kpis .eo-data-time,#eo-sales-performance > .eo-data-time,#eo-market-share > .eo-data-time").forEach(compactTime);
 }
 enhance();
 page.classList.add("eo-compact");
 function reveal(hash){
  const card=document.getElementById(hash.slice(1));
  if(!card||!page.contains(card))return;
  const button=card.querySelector(':scope > .eo-fold-toggle[aria-expanded="false"]');
  if(button)button.click();
  card.scrollIntoView({block:"start"});
 }
 window.addEventListener("hashchange",()=>reveal(location.hash));
 page.querySelector(".eo-jump")?.addEventListener("click",event=>{
  const a=event.target.closest("a");if(a&&a.hash===location.hash)reveal(a.hash);
 });
 if(location.hash.startsWith("#eo-"))reveal(location.hash);
 const grid=page.querySelector(".eo-own>.eo-grid");
 if(grid)new MutationObserver(records=>{
  if(records.some(r=>Array.from(r.addedNodes).some(n=>n.nodeType===1&&n.matches(".eo-tile,.eo-daily-block"))))enhance();
 }).observe(grid,{childList:true,subtree:true});
}
