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
const group=(name,body)=>'<section class="eo-group"><h3>'+E(name)+'</h3><div class="eo-grid">'+body+'</div></section>';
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
.eo-page{display:grid;gap:17px;min-width:0;color:#21364d}.eo-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:linear-gradient(108deg,#eaf2fc 0%,#fff 73%);border:1px solid #d9e5f0;border-radius:12px;padding:17px 20px}.eo-head h2{font-size:22px;color:#193957;margin:0;line-height:1.4}.eo-head p{font-size:12px;color:#586e85;margin:5px 0 0;overflow-wrap:anywhere}.eo-nav{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.eo-nav a{display:inline-block;white-space:nowrap;padding:8px 13px;border:1px solid #d0deec;border-radius:7px;color:#315f8c;text-decoration:none;background:white;font-size:13px;font-weight:600}.eo-nav a[aria-current]{background:#e5efff;border-color:#92b0d2;color:#224e85}.eo-nav a.eo-primary{background:#285d93;color:#fff;border-color:#285d93}.eo-group h3,.eo-structure h3{font-size:16px;color:#263e59;margin:0 0 10px;letter-spacing:.01em}.eo-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px}.eo-tile{background:#fff;border:1px solid #dce5ef;border-radius:11px;padding:14px 15px;min-width:0;display:flex;flex-direction:column;box-shadow:0 2px 7px #20395306}.eo-tile-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap}.eo-tile h4{font-size:13px;color:#466179;margin:0;font-weight:650}.eo-tile a,.eo-structure a{font-size:12px;color:#2d659e;font-weight:600;text-decoration:none;white-space:nowrap}.eo-value{color:#254f7b;font-weight:700;font-size:22px;line-height:1.4;margin:13px 0 5px;overflow-wrap:anywhere}.eo-value.missing{font-size:17px;color:#8495a8;font-weight:600}.eo-spark{height:32px;display:flex;gap:1px;align-items:flex-end;margin:1px 0 7px}.eo-spark i{flex:1;min-width:0;background:#6799ca;border-radius:1px 1px 0 0}.eo-tile p{margin:0;color:#6b7c8e;font-size:12px;line-height:1.65;overflow-wrap:anywhere}.eo-reference{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;border:1px solid #dce6f2;background:#f7faff;border-radius:9px;padding:10px 13px;font-size:12px;color:#526b86}.eo-reference a{font-size:12px;font-weight:600;color:#245d9c}.eo-structure{background:#fff;border:1px solid #dce5ef;border-radius:11px;padding:15px;min-width:0}.eo-structure table{width:100%;font-size:13px;border-collapse:collapse}.eo-structure th{color:#577089;background:#f4f7fb;text-align:left;font-size:12px}.eo-structure th,.eo-structure td{padding:10px 9px;border-bottom:1px solid #e7edf4;overflow-wrap:anywhere}.eo-structure .eo-table-scroll{overflow-x:auto}.eo-structure table{min-width:480px}.eo-structure p{margin:4px 0 12px;font-size:12px;color:#60768b;line-height:1.5}.eo-maintenance{border:1px solid #dce5ef;background:#fff;border-radius:10px;padding:0!important;margin:16px 0 0!important}.eo-maintenance>summary{padding:12px 16px;color:#405d7c;font-size:13px;font-weight:650;cursor:pointer}.eo-maintenance>div{padding:0 12px 12px}.eo-page a:focus-visible{outline:2px solid #447db7;outline-offset:2px}@media(max-width:760px){.eo-head{padding:14px}.eo-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr))}.eo-tile{padding:12px}.eo-value{font-size:19px}.eo-head h2{font-size:20px}.eo-tile-head a{font-size:11px}}
</style>`;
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
export async function renderP02EvidenceOverview({db,owner,scope,product,products=[],productHref,analysisScope}){
 if(!product)return overviewCSS+'<section class="eo-page"><div class="eo-head"><div><h2>产品经营分析</h2><p>请从产品目录选择产品，查看父级市场环境或当前子 ASIN 的经营依据。</p></div></div></section>';
 const href=(path,extra={})=>productHref(product,path,extra),q={...scope,connectionName:scope.connectionName,customerId:scope.customerId,storeId:scope.storeId,asin:scope.asin,sku:scope.sku,parentAsin:product.parentAsin,analysisScope};
 let basis;
 try{basis=await loadP02EvidenceBasis(db,owner,q)}catch{}
 const mode=basis?.mode||(product.parentAsin===product.asin||analysisScope==="parent"?"parent":"product");
 const hasParent=basis?!!basis.parentAsin&&!basis.parentSelected:!!product.parentAsin&&product.parentAsin!==product.asin;
 const parentMode=mode==="parent",parent=product.parentAsin||"";
 const nav=(hasParent?'<a '+(parentMode?'aria-current="page"':'')+' href="'+E(href("/products/overview",{analysis_scope:"parent"}))+'">父级分析</a><a '+(!parentMode?'aria-current="page"':'')+' href="'+E(href("/products/overview",{analysis_scope:"product"}))+'">当前子ASIN</a>':"")+'<a class="eo-primary" href="'+E(href("/products/diagnostic-summary",parentMode?{diagnosis_scope:"parent"}:{}))+'">产品综合诊断</a>';
 const header='<div class="eo-head"><div><h2>产品经营分析</h2><p>'+E(parentMode?'父 ASIN '+(parent||product.asin):'ASIN '+product.asin)+(basis?.active.at?' · 经营证据更新于 '+E(new Date(basis.active.at*1000).toLocaleDateString("zh-CN",{timeZone:"Asia/Shanghai"})):"")+'</p></div><nav class="eo-nav" aria-label="分析对象">'+nav+'</nav></div>';
 if(!basis)return overviewCSS+'<div class="eo-page">'+header+'<div class="eo-reference">当前对象未准入，或产品身份待核实。暂无可安全展示的经营数据。</div></div>';
 const market=await marketEvidence(db,owner,scope,product);
 const demand=market.model.demand,competitorCount=market.model.active.length;
 const points=market.annual.points,max=Math.max(1,...points.map(p=>p.volume));
 const spark=points.length===52?'<div class="eo-spark" role="img" aria-label="52周核心关键词搜索量趋势">'+points.map(p=>'<i style="height:'+Math.max(1,Math.round(p.volume/max*100))+'%" title="'+E(p.date+"： "+fmt(p.volume))+'"></i>').join("")+'</div>':"";
 const marketCards=group("市场环境",card("市场趋势",market.annual.included?market.annual.included+" 个核心词":market.core.length?market.core.length+" 个核心词":market.keywords.length?market.keywords.length+" 个关键词":"",market.annual.included?"已取得完整52周同词样本 · 最近 "+market.annual.latest:!market.keywordRead?"关键词数据读取失败，待重试":market.kScope?"全年趋势待补齐；仅使用已设为核心的关键词":"父体关键词库未建立有效范围",href("/products/keyword-library"),"关键词库",spark)+card("市场容量",demand.status==="ok"?fmt(demand.total)+" "+demand.groups[0].unit:"",!market.observationRead||!market.competitorRead?"竞品销量数据读取失败，待核实":market.month+" · "+demand.valid_count+"/"+competitorCount+" 个竞品取得同口径销量"+(demand.status==="ok"?" · "+(demand.groups[0].nature==="estimated"?"估算":"实际")+"监控样本":" · 待补齐或核实"),href("/products/market"))+card("市场竞争",competitorCount?competitorCount+" 个竞品":"",!market.competitorRead?"竞品数据读取失败，待重试":competitorCount?"监控样本 · 父子重叠 "+market.model.overlaps.length+" 组":"尚未录入竞品",href("/products/competitors"),"竞品库"));
 if(parentMode){
  const members=basis.active.members,rows=basis.active.rows,roles=arr(basis.active.report?.roles);
  const agSales=comparableAggregate(rows,members,"units"),agRevenue=comparableAggregate(rows,members,"revenue"),agProfit=comparableAggregate(rows,members,"profit"),agSpend=comparableAggregate(rows,members,"ad_spend");
  const aggNote=agSales?.period?agSales.period.start+" 至 "+agSales.period.end:"当前授权子体须全部具备同口径已验证数据";
  const summary=group("系列经营汇总",card("销量",agSales?fmt(agSales.value)+" 件":"",aggNote)+card("销售额",money(agRevenue),agRevenue?"已准入子体同区间汇总":aggNote)+card("广告花费",money(agSpend),agSpend?"已准入子体同区间汇总":aggNote)+card("利润",money(agProfit),agProfit?"已准入子体同区间 · "+profitLabel(agProfit):"利润口径或子体数据待核实")+card("市场份额",market.model.ownShare.status==="ok"&&Number.isFinite(market.model.ownShare.share_pct)?fmt(market.model.ownShare.share_pct)+"%":"",market.model.ownShare.note,href("/products/market")));
  const structure='<section class="eo-structure"><h3>父子体结构</h3><p>'+members.length+' 个已准入子体 · 运营定位、销量与利润均不复用其他子体的数据。</p><div class="eo-table-scroll"><table><thead><tr><th>子ASIN / 产品</th><th>运营定位</th><th>近30天销量</th><th>近30天利润</th></tr></thead><tbody>'+members.map(m=>{
   const row=rows.find(d=>d.asin===m.asin),p=thirty(row),units=verifiedValue(p,"units"),profit=verifiedValue(p,"profit"),r=roles.find(x=>x.asin===m.asin),candidate=r?.candidate,role=r?.role&&r.role!=="待判定"?r.role:candidate?"候选 · "+candidate:"待判定";
   const sku=m.profile_key?.split("|").slice(2).join("|")||"",child=products.find(x=>x.storeId===m.store_id&&x.asin===m.asin&&x.sku===sku);
   return '<tr><td>'+(child?'<a href="'+E(productHref(child,"/products/overview",{analysis_scope:"product"}))+'">'+E(m.product_name||m.asin)+'</a>':E(m.product_name||m.asin))+'<div>'+E(m.asin)+'</div></td><td>'+E(role)+'</td><td>'+E(units?fmt(units.value)+" 件":"待获取")+'</td><td>'+E(money(profit)||"待获取")+'</td></tr>';
  }).join("")+'</tbody></table></div></section>';
  return overviewCSS+'<div class="eo-page">'+header+marketCards+structure+summary+'</div>';
 }
 const data=basis.active.rows[0],perf=thirty(data),units=verifiedValue(perf,"units"),profit=verifiedValue(perf,"profit");
 const sii=arr(data?.evidence).find(e=>e.id===product.asin+":SIF"),sif=sii?.values||{},score=sif.nfScore?.["近30天"],adScore=sif.adScore?.["近30天"],star=sif.star?.["近30天"];
 const stock=arr(arr(data?.evidence).find(e=>e.id===product.asin+":LISTING")?.items).find(x=>x.sku===product.sku);
 const ads=await childMetrics(db,owner,scope);
 const ad=ads.ad,role=basis.role?.role!=="待判定"?basis.role?.role:null;
 const shared=hasParent?'<div class="eo-reference"><span>共享父体市场环境：'+E(parent)+' · '+(market.keywordRead?market.keywords.length+' 个关键词':'关键词待核实')+' · '+(market.competitorRead?competitorCount+' 个竞品':'竞品待核实')+(role?' · 定位：'+E(role):'')+'</span><a href="'+E(href("/products/overview",{analysis_scope:"parent"}))+'">查看父级分析 ↗</a></div>':marketCards;
 const comp=group("产品竞争力",card("产品差异化","","自身及竞品 Listing 专项分析待接入",null)+card("市场份额",!hasParent&&market.model.ownShare.status==="ok"&&Number.isFinite(market.model.ownShare.share_pct)?fmt(market.model.ownShare.share_pct)+"%":"",hasParent?"需该子体与对应竞品的同口径销量，不直接继承父体份额":market.model.ownShare.note,href("/products/market"))+card("价格竞争力",Number.isFinite(stock?.price)?fmt(stock.price):"","自身 Listing 快照价格 · 竞品对比尚需同币种及同价格类型",href("/products/price-profit"))+card("评论与口碑","",Number.isFinite(star?.mean)?"领星评论明细待获取；SIF评分参考 "+fmt(star.mean)+" / 5":"领星评论数据待获取",null));
 const own=group("产品自身经营",card("销量表现",units?fmt(units.value)+" 件":"",units?periodText(perf)+" · 领星已验证口径":"尚无已验证的近30天销量",href("/products/diagnostic-summary"),"分析依据")+card("关键词排名",ads.ranked?ads.ranked+" 个词有排名":"",ads.rankDate?"当前子ASIN已记录排名 · 最近 "+ads.rankDate:"等待该子ASIN排名数据，不使用父体关键词排名代替",href("/products/keywords-ads"))+card("流量结构",Number.isFinite(score?.mean)?fmt(score.mean):"",Number.isFinite(score?.mean)?"SIF近30天自然流量分数"+(Number.isFinite(adScore?.mean)?" · 广告分数 "+fmt(adScore.mean):"")+"（非会话数）":"SIF 该ASIN流量观察待取得",href("/products/keywords-ads"))+card("转化能力",ad?.cvr!=null?fmtPct(ad.cvr):"",ads.month+" · 广告转化率，非全站转化率"+(ad?.ctr!=null?" · CTR "+fmtPct(ad.ctr):""),href("/products/keywords-ads"))+card("广告表现",ad?.acos!=null?fmtPct(ad.acos):"",ad?ads.month+" · ACOS"+(ad?.cost!=null?" · 花费 "+fmt(ad.cost)+" "+ad.currency:"")+(ad?.cpc!=null?" · CPC "+fmt(ad.cpc):"")+(ad?.cpa!=null?" · CPA "+fmt(ad.cpa):"")+" · 同口径成熟实际广告数据":ads.month+" · 该子体广告数据待获取",href("/products/keywords-ads"))+card("盈利能力",money(profit),profit?periodText(perf)+" · "+profitLabel(profit):"利润口径待验证，不估算为净利润",href("/products/price-profit"))+card("库存健康",Number.isFinite(stock?.available)?fmt(stock.available)+" 件":"",Number.isFinite(stock?.available)?"P12 实际 Listing 可售库存快照，库龄与周转另行分析":"库存数据待获取",href("/products/inventory")));
 return overviewCSS+'<div class="eo-page">'+header+shared+comp+own+'</div>';
}
