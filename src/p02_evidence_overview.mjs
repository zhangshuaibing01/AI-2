import {loadP02EvidenceBasis} from "./p02_diagnosis.mjs";
import {parentMarketScope} from "./p04_competitors.mjs";
import {parentKeywordScope,loadParentKeywords,summarizeKeywordTrends} from "./p05_parent_keywords.mjs";
import {computeMarketModel,normalizePeriod} from "./market.mjs";
import {aggregateMetrics,fmtPct,selfArgs,SCOPE_SQL} from "./keywords_core.mjs";

const E=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const arr=v=>Array.isArray(v)?v:[];
const fmt=v=>typeof v==="number"&&Number.isFinite(v)?v.toLocaleString("zh-CN",{maximumFractionDigits:2}):"";
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const card=(title,value,note,href,label="查看详情",visual="")=>'<article class="eo-tile"><div class="eo-tile-head"><h4>'+E(title)+'</h4>'+(href?'<a href="'+E(href)+'">'+E(label)+' ↗</a>':'')+'</div><div class="eo-value'+(!value?' missing':'')+'">'+E(value||"待获取")+'</div>'+visual+'<p>'+E(note)+'</p></article>';
const group=(name,body,kind="")=>'<section class="eo-group '+E(kind)+'"><h3>'+E(name)+'</h3><div class="eo-grid">'+body+'</div></section>';
const lastCompletedMonth=()=>{
 const date=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const [year,month]=date.split("-").map(Number);
 return new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7);
};
const verifiedValue=(p,key)=>p?.values?.[key]?.verified&&Number.isFinite(p.values[key].value)?p.values[key]:null;
const thirty=d=>arr(d?.perfs).find(p=>p.window?.label==="近30天");
const comparableAggregate=(rows,members,key)=>{
 if(rows.length!==members.length||!rows.length)return null;
 const ps=rows.map(thirty),vs=ps.map(p=>verifiedValue(p,key)),f=vs[0];
 if(!f||vs.some(v=>!v||v.field!==f.field||v.unit!==f.unit||v.currency!==f.currency)||ps.some(p=>p.window?.start!==ps[0].window.start||p.window?.end!==ps[0].window.end))return null;
 if(["profit","ad_spend","revenue"].includes(key)&&!f.currency)return null;
 return {...f,value:vs.reduce((s,v)=>s+v.value,0),period:ps[0].window};
};
const money=v=>v&&v.currency?fmt(v.value)+" "+v.currency:"";
const profitLabel=v=>v?.field==="net_profit"?"净利润":v?.field==="gross_profit"?"毛利润":"已映射利润口径";
const periodText=p=>p?.window?.start&&p?.window?.end?p.window.start+" 至 "+p.window.end:"未取得近30天经营区间";
const scopeWhere="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
const overviewCSS=`<style>
.eo-page{display:grid;gap:18px;color:#22364b;min-width:0;container-type:inline-size}
.eo-panel{background:#fff;border:1px solid #dfe6ee;border-radius:13px;padding:20px;min-width:0;box-shadow:0 2px 8px #1f365107}
.eo-panel-head{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:17px;padding-bottom:14px;border-bottom:1px solid #e8edf3}
.eo-panel-head>div:first-child{min-width:0}.eo-panel-head h2{font-size:19px;line-height:1.35;margin:0;color:#203a56;font-weight:700;letter-spacing:-.2px}.eo-panel-head p{font-size:12px;color:#697c90;margin:5px 0 0;overflow-wrap:anywhere}.eo-parent-panel .eo-panel-head h2{color:#285986}.eo-child-panel .eo-panel-head h2{color:#203a56}
.eo-group+.eo-group{margin-top:19px}.eo-group h3{font-size:14px;font-weight:650;color:#405970;margin:0 0 10px}
.eo-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.eo-market .eo-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.eo-tile{background:#f9fbfd;border:1px solid #e1e8f0;border-radius:9px;padding:14px 15px;min-width:0;display:flex;flex-direction:column;min-height:105px}
.eo-tile-head{display:flex;justify-content:space-between;align-items:baseline;gap:5px;flex-wrap:wrap}.eo-tile h4{font-size:13px;color:#405c75;margin:0;font-weight:650}.eo-tile a,.eo-structure a{font-size:12px;color:#2d659e;font-weight:600;text-decoration:none;white-space:nowrap}
.eo-value{color:#254f7b;font-weight:700;font-size:22px;line-height:1.35;margin:12px 0 5px;overflow-wrap:anywhere}.eo-value.missing{font-size:16px;color:#8899aa;font-weight:550}.eo-tile p{margin:0;color:#63778a;font-size:12px;line-height:1.65;overflow-wrap:anywhere}
.eo-spark{height:30px;display:flex;gap:1px;align-items:flex-end;margin:1px 0 7px}.eo-spark i{flex:1;min-width:0;background:#6799ca;border-radius:1px 1px 0 0}
.eo-structure{margin-top:16px;background:#f1f6fc;border:1px solid #dce7f3;border-radius:9px;padding:14px 16px}.eo-structure-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}.eo-structure h3{font-size:14px;color:#244a70;margin:0}.eo-structure p{margin:7px 0 0;color:#526b82;font-size:13px;line-height:1.65;overflow-wrap:anywhere}.eo-structure details{border:0!important;background:transparent!important;padding:0!important;margin:7px 0 0!important}.eo-structure summary{font-size:12px;color:#2d659e;cursor:pointer}.eo-roles{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.eo-roles span{background:#fff;border:1px solid #dce7f3;border-radius:5px;padding:4px 8px;font-size:12px;color:#405b76}
.eo-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}.eo-series{margin-top:18px}.eo-series .eo-tile{min-height:85px;background:#fff;padding:11px 12px}.eo-series .eo-value{font-size:19px;margin:8px 0 4px}.eo-series .eo-value.missing{font-size:15px}
.eo-analysis-action{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0!important}.eo-analysis-action button{background:#285d93!important;color:white!important;border:1px solid #285d93!important;border-radius:7px!important;padding:9px 13px!important;font-size:13px!important;font-weight:650;white-space:nowrap}.eo-analysis-action.parent-action button{background:#fff!important;color:#285d93!important;border-color:#bdd1e4!important}.eo-analysis-action button:disabled{opacity:.68;cursor:not-allowed}.eo-analysis-status{font-size:12px;color:#62788c;white-space:nowrap}.eo-analysis-status.success{color:#16724a}.eo-analysis-status.partial{color:#926213}.eo-analysis-status.error{color:#a63744}.eo-analysis-status.running{color:#285d93}.eo-refresh{color:#2b6399;font-size:12px;white-space:nowrap}.eo-page a:focus-visible,.eo-analysis-action button:focus-visible{outline:2px solid #447db7;outline-offset:2px}.eo-empty{color:#62788c;font-size:13px;line-height:1.6;padding:20px}
@container(max-width:1100px){.eo-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.eo-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}@container(max-width:780px){.eo-grid,.eo-market .eo-grid,.eo-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.eo-panel{padding:15px}.eo-tile{min-height:100px;padding:12px}}@container(max-width:420px){.eo-grid,.eo-market .eo-grid,.eo-kpis{grid-template-columns:1fr}.eo-panel-head h2{font-size:17px}}
</style>`;
export function renderP02SelectedAnalysisAction(basis,returnTo,mode="product"){
 const data=mode==="parent"?basis?.parent:basis?.product;
 if(!basis?.admissionId||!data?.members?.length)return "";
 const run=data.run,active=!!run?.active,subject=mode==="parent"?"父ASIN":basis.parentAsin?"此子ASIN":"此ASIN";
 const label=active?run.label:run?"重新分析"+subject:"分析"+subject;
 return '<form class="eo-analysis-action'+(mode==="parent"?' parent-action':'')+'" method="post" action="/products/diagnosis"><input type="hidden" name="admission" value="'+E(basis.admissionId)+'"><input type="hidden" name="mode" value="'+E(mode)+'"><input type="hidden" name="next" value="'+E(returnTo)+'">'+(run&&!active?'<span class="eo-analysis-status '+E(run.tone)+'">'+E(run.label)+'</span>':'')+'<button type="submit"'+(active?' disabled aria-disabled="true"':'')+'>'+E(label)+'</button>'+(active?'<a class="eo-refresh" href="'+E(returnTo)+'">刷新进度</a>':'')+'</form>';
}
export async function loadP02OverviewBasis(db,owner,scope,product){
 if(!product||!scope)return null;
 try{return await loadP02EvidenceBasis(db,owner,{...scope,parentAsin:product.parentAsin})}catch{return null}
}
const dateNote=data=>data?.at?'经营证据更新于 '+new Date(data.at*1000).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"}):"经营证据待获取";
const panelHead=(title,detail,action="")=>'<header class="eo-panel-head"><div><h2>'+E(title)+'</h2><p>'+E(detail)+'</p></div>'+action+'</header>';
async function marketEvidence(db,owner,scope,product){
 const parentScope=parentMarketScope(scope,product),kScope=parentKeywordScope(scope,product);
 const args=selfArgs(owner,parentScope);
 const month=lastCompletedMonth(),period=normalizePeriod(new URLSearchParams({month}));
 const [keywordRows,competitorRows,observationRows]=await Promise.all([
  loadParentKeywords(db,owner,kScope).catch(()=>null),
  all(db,"SELECT * FROM market_competitors WHERE "+scopeWhere+" AND monitor_status='active'",...args).catch(()=>null),
  all(db,"SELECT * FROM market_metric_observations WHERE "+scopeWhere+" AND (period_end>=? OR observed_at>=?)",...args,period.yoyStart,period.yoyStart).catch(()=>null)
 ]);
 const keywords=keywordRows||[],competitors=competitorRows||[],observations=observationRows||[];
 const core=keywords.filter(k=>k.value==="core"),annual=summarizeKeywordTrends(core,52);
 const model=computeMarketModel({competitors,observations,period});
 return {keywords,core,annual,model,month,kScope:!!kScope,keywordRead:keywordRows!==null,competitorRead:competitorRows!==null,observationRead:observationRows!==null};
}
async function childMetrics(db,owner,scope){
 const args=selfArgs(owner,scope);
 const month=lastCompletedMonth(),period=normalizePeriod(new URLSearchParams({month}));
 const [ranks,ads]=await Promise.all([
  all(db,"SELECT keyword_id,natural_status,natural_rank,ad_status,ad_rank,observed_date FROM kw_rank_observations WHERE "+SCOPE_SQL+" ORDER BY observed_date DESC,created_at DESC LIMIT 1000",...args).catch(()=>[]),
  all(db,"SELECT * FROM kw_ad_daily_metrics WHERE "+SCOPE_SQL+" AND granularity='campaign' AND stat_date>=? AND stat_date<=? AND nature='actual' AND maturity IN ('mature','revised') ORDER BY created_at DESC,id DESC LIMIT 2500",...args,period.start,period.end).catch(()=>[])
 ]);
 // Do not add revised duplicates or mix attribution windows/currencies.
 const map=new Map();for(const r of ads){const key=r.campaign_id+"|"+r.stat_date; if(!map.has(key))map.set(key,r)}
 const unique=[...map.values()],same=unique.length>0&&new Set(unique.map(r=>r.currency+"|"+r.attribution_window)).size===1;
 const aggregate=same?aggregateMetrics(unique):null;
 const lastRank=new Map();for(const r of ranks)if(!lastRank.has(r.keyword_id))lastRank.set(r.keyword_id,r);
 return {ranked:[...lastRank.values()].filter(r=>r.natural_status==="ranked"||r.ad_status==="ranked").length,rankDate:ranks[0]?.observed_date||"",ad:aggregate,month};
}
export async function renderP02EvidenceOverview({db,owner,scope,product,productHref,basis:providedBasis}){
 if(!product)return overviewCSS+'<div class="eo-panel eo-empty">请从产品目录选择产品，查看经营分析。</div>';
 const href=(path,extra={})=>productHref(product,path,extra);
 const basis=providedBasis===undefined?await loadP02OverviewBasis(db,owner,scope,product):providedBasis;
 if(!basis)return overviewCSS+'<div class="eo-panel eo-empty">当前对象未准入，或产品身份待核实。暂无可安全展示的经营数据。</div>';
 const hasParent=!!basis.parentAsin,parentSelected=basis.parentSelected,parent=basis.parentAsin;
 const returnTo=href("/products/overview");
 const market=await marketEvidence(db,owner,scope,product);
 const demand=market.model.demand,competitorCount=market.model.active.length;
 const points=market.annual.points,max=Math.max(1,...points.map(p=>p.volume));
 const spark=points.length===52?'<div class="eo-spark" role="img" aria-label="52周核心关键词搜索量趋势">'+points.map(p=>'<i style="height:'+Math.max(1,Math.round(p.volume/max*100))+'%" title="'+E(p.date+"： "+fmt(p.volume))+'"></i>').join("")+'</div>':"";
 const marketCards=group("市场环境",card("市场趋势",market.annual.included?market.annual.included+" 个核心词":market.core.length?market.core.length+" 个核心词":market.keywords.length?market.keywords.length+" 个关键词":"",market.annual.included?"已取得完整52周同词样本 · 最近 "+market.annual.latest:!market.keywordRead?"关键词数据读取失败，待重试":market.kScope?"全年趋势待补齐；仅使用已设为核心的关键词":"父体关键词库未建立有效范围",href("/products/keyword-library"),"关键词库",spark)+card("市场容量",demand.status==="ok"?fmt(demand.total)+" "+demand.groups[0].unit:"",!market.observationRead||!market.competitorRead?"竞品销量数据读取失败，待核实":market.month+" · "+demand.valid_count+"/"+competitorCount+" 个竞品取得同口径销量"+(demand.status==="ok"?" · "+(demand.groups[0].nature==="estimated"?"估算":"实际")+"监控样本":" · 待补齐或核实"),href("/products/market"))+card("市场竞争",competitorCount?competitorCount+" 个竞品":"",!market.competitorRead?"竞品数据读取失败，待重试":competitorCount?"监控样本 · 父子重叠 "+market.model.overlaps.length+" 组":"尚未录入竞品",href("/products/competitors"),"竞品库"),"eo-market");
 let parentPanel="";
 if(hasParent){
  const members=arr(basis.parent?.members),rows=arr(basis.parent?.rows),report=basis.parent?.report,roles=arr(report?.roles);
  const agSales=comparableAggregate(rows,members,"units"),agRevenue=comparableAggregate(rows,members,"revenue"),agProfit=comparableAggregate(rows,members,"profit"),agSpend=comparableAggregate(rows,members,"ad_spend");
  const aggNote=agSales?.period?agSales.period.start+" 至 "+agSales.period.end:"缺少全部已准入子体的同口径数据";
  const summary='<section class="eo-series eo-group"><h3>系列经营汇总</h3><div class="eo-kpis">'+card("销量",agSales?fmt(agSales.value)+" 件":"",aggNote)+card("销售额",money(agRevenue),agRevenue?"已准入子体同区间汇总":aggNote)+card("广告花费",money(agSpend),agSpend?"已准入子体同区间汇总":aggNote)+card("利润",money(agProfit),agProfit?"已准入子体同区间 · "+profitLabel(agProfit):"利润口径或子体数据待核实")+card("市场份额",market.model.ownShare.status==="ok"&&Number.isFinite(market.model.ownShare.share_pct)?fmt(market.model.ownShare.share_pct)+"%":"",market.model.ownShare.note,href("/products/market"))+'</div></section>';
  const roleCounts=new Map();
  for(const m of members){const r=roles.find(x=>x.asin===m.asin),role=r?.role&&r.role!=="待判定"?r.role:r?.candidate?"候选 · "+r.candidate:"待判定";roleCounts.set(role,(roleCounts.get(role)||0)+1)}
  const structure='<section class="eo-structure"><div class="eo-structure-head"><h3>父子体结构</h3><a href="'+E(href("/products/diagnostic-summary",{diagnosis_scope:"parent"}))+'">结构详情</a></div><p>'+members.length+' 个已准入子体'+(report?.structure?' · '+(roleCounts.get("待判定")||0)+' 个定位待判定':' · 结构分析待完成')+'</p>'+(roleCounts.size?'<div class="eo-roles">'+[...roleCounts].map(([key,count])=>'<span>'+E(key)+' · '+count+' 个</span>').join("")+'</div>':'')+(report?.structure?'<details><summary>查看结构结论</summary><p>'+E(report.structure)+'</p></details>':'')+'</section>';
  parentPanel='<section class="eo-panel eo-parent-panel">'+panelHead("父级分析","父 ASIN "+parent+" · "+dateNote(basis.parent),renderP02SelectedAnalysisAction(basis,returnTo,"parent"))+marketCards+structure+summary+'</section>';
 }
 if(parentSelected)return overviewCSS+'<div class="eo-page">'+parentPanel+'</div>';
 const data=basis.product?.rows?.[0],perf=thirty(data),units=verifiedValue(perf,"units"),profit=verifiedValue(perf,"profit");
 const sii=arr(data?.evidence).find(e=>e.id===product.asin+":SIF"),sif=sii?.values||{},score=sif.nfScore?.["近30天"],adScore=sif.adScore?.["近30天"],star=sif.star?.["近30天"];
 const stock=arr(arr(data?.evidence).find(e=>e.id===product.asin+":LISTING")?.items).find(x=>x.sku===product.sku);
 const ads=await childMetrics(db,owner,scope);
 const ad=ads.ad,role=basis.role?.role!=="待判定"?basis.role?.role:null;
 const comp=group("产品竞争力",card("产品差异化","","自身及竞品 Listing 专项分析待接入",null)+card("市场份额",!hasParent&&market.model.ownShare.status==="ok"&&Number.isFinite(market.model.ownShare.share_pct)?fmt(market.model.ownShare.share_pct)+"%":"",hasParent?"需该子体与对应竞品的同口径销量，不直接继承父体份额":market.model.ownShare.note,href("/products/market"))+card("价格竞争力",Number.isFinite(stock?.price)?fmt(stock.price):"","自身 Listing 快照价格 · 竞品对比尚需同币种及同价格类型",href("/products/price-profit"))+card("评论与口碑","",Number.isFinite(star?.mean)?"领星评论明细待获取；SIF评分参考 "+fmt(star.mean)+" / 5":"领星评论数据待获取",null));
 const own=group("产品自身经营",card("销量表现",units?fmt(units.value)+" 件":"",units?periodText(perf)+" · 领星已验证口径":"尚无已验证的近30天销量",href("/products/diagnostic-summary"),"分析依据")+card("关键词排名",ads.ranked?ads.ranked+" 个词有排名":"",ads.rankDate?"当前子ASIN已记录排名 · 最近 "+ads.rankDate:"等待该子ASIN排名数据，不使用父体关键词排名代替",href("/products/keywords-ads"))+card("流量结构",Number.isFinite(score?.mean)?fmt(score.mean):"",Number.isFinite(score?.mean)?"SIF近30天自然流量分数"+(Number.isFinite(adScore?.mean)?" · 广告分数 "+fmt(adScore.mean):"")+"（非会话数）":"SIF 该ASIN流量观察待取得",href("/products/keywords-ads"))+card("转化能力",ad?.cvr!=null?fmtPct(ad.cvr):"",ads.month+" · 广告转化率，非全站转化率"+(ad?.ctr!=null?" · CTR "+fmtPct(ad.ctr):""),href("/products/keywords-ads"))+card("广告表现",ad?.acos!=null?fmtPct(ad.acos):"",ad?ads.month+" · ACOS"+(ad?.cost!=null?" · 花费 "+fmt(ad.cost)+" "+ad.currency:"")+(ad?.cpc!=null?" · CPC "+fmt(ad.cpc):"")+(ad?.cpa!=null?" · CPA "+fmt(ad.cpa):"")+" · 同口径成熟实际广告数据":ads.month+" · 该子体广告数据待获取",href("/products/keywords-ads"))+card("盈利能力",money(profit),profit?periodText(perf)+" · "+profitLabel(profit):"利润口径待验证，不估算为净利润",href("/products/price-profit"))+card("库存健康",Number.isFinite(stock?.available)?fmt(stock.available)+" 件":"",Number.isFinite(stock?.available)?"P12 实际 Listing 可售库存快照，库龄与周转另行分析":"库存数据待获取",href("/products/inventory")));
 return overviewCSS+'<div class="eo-page">'+parentPanel+'<section class="eo-panel eo-child-panel">'+panelHead(hasParent?"当前子ASIN分析":"当前ASIN分析","ASIN "+product.asin+" · "+dateNote(basis.product)+(role?" · 定位："+role:""))+(!hasParent?marketCards:"")+comp+own+'</section></div>';
}
