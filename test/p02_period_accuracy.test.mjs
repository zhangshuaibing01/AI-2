import test from "node:test";
import assert from "node:assert/strict";
import {seriesPeriod,periodOperatingPerf,selectedSalesTrend,marketShareCard,trafficStructureCard} from "../src/p02_evidence_overview.mjs";
import {extractP02Conversion,periodOperatingValues,sifTrafficOverviewSummary,dailyDates} from "../src/p02_diagnosis.mjs";
import {datedTraffic,periodTrafficTool} from "../src/p02_period_traffic.mjs";
import {summarizeReviews,reviewPeriodSummary} from "../src/p02_review_reputation.mjs";
const now=new Date("2026-12-19T12:00:00Z"),asin="B000000001";
const current=seriesPeriod(null,7,now).window;
const prior={start:"2026-12-05",end:"2026-12-11"};
test("All five period selectors move with the latest closed Pacific date, never archived end",()=>{
 const stale={rows:[{perfs:[{window:{label:"近7天",start:"2026-11-01",end:"2026-11-07"}}]}]};
 for(const days of [7,14,30,90,180]){
  const w=seriesPeriod(stale,days,now).window;
  assert.equal(w.end,"2026-12-18");assert.equal(dailyDates(w).length,days);
 }
 assert.equal(seriesPeriod(stale,7,new Date("2026-12-20T12:00:00Z")).window.end,"2026-12-19");
});
test("Selected period uses exact verified current/prior snapshot, never reuses a different date or old missing field",()=>{
 const old={checkedAt:10,perfs:[{window:current,source:"query_product_performance_asin_lists",values:{units:{verified:true,value:100,field:"volume",unit:"件",currency:"USD"},profit:{verified:true,value:9}}}]};
 const metric=value=>({units:{verified:true,value,field:"volume",unit:"件",currency:"USD"}});
 const conv={window:current,priorWindow:prior,currentAt:20,priorAt:20,current:{operating:metric(35)},previous:{operating:metric(70)}};
 const x=periodOperatingPerf(old,conv,current);assert.equal(x.values.units.value,35);assert.equal(x.values.profit,undefined);
 const t=selectedSalesTrend(old,conv,current,7);assert.equal(t.delta,-50);assert.equal(t.label,"明显下滑");
 const fourteen=seriesPeriod(null,14,now).window;assert.equal(periodOperatingPerf(old,conv,fourteen),null);assert.equal(selectedSalesTrend(old,conv,fourteen,14).delta,null);
});
test("Operating fields preserve verified true zero and require exact currency and identity; no invented profit",()=>{
 const row={asin,sid:"7",currency:"USD",volume:0,amount:"0.00",spend:"15.5",gross_profit:-10,sessions_total:0,clicks:0};
 const payload={data:{list:[row]}},c=extractP02Conversion(payload,"7",asin,current);
 const out=periodOperatingValues(payload,"7",asin,current,c,[],true);
 assert.equal(out.units.value,0);assert.equal(out.revenue.value,0);assert.equal(out.ad_spend.value,15.5);assert.equal(out.profit,undefined);
 const verified=[{metric_id:"profit.gross_profit",field_path:"gross_profit",grain:"store/asin/period",currency:"USD"}];
 assert.equal(periodOperatingValues(payload,"7",asin,current,c,verified,true).profit.value,-10);
 assert.deepEqual(periodOperatingValues(payload,"8",asin,current,c,[],true),{});
});
test("SIF only supports native 7/30 overview; longer period exact dated series refuses partial totals and cross-period values",()=>{
 assert.equal(periodTrafficTool(7),"ops_get_listing_traffic_overview");assert.equal(periodTrafficTool(14),"ops_get_asin_traffic_trend");
 const base={asin,timePieceType:"latelyDay",timePieceValue:"7",total:{score:12}};
 assert.equal(sifTrafficOverviewSummary(base,asin,1,7).period,"近7天");assert.equal(sifTrafficOverviewSummary(base,asin,1,30),null);
 const window=seriesPeriod(null,14,now).window,dates=dailyDates(window);
 const payload={asin,dates,totalScore:dates.map(()=>10),nfScore:dates.map(()=>4),adScore:dates.map(()=>6)};
 let x=datedTraffic(payload,asin,window);assert.equal(x.total,140);assert.equal(x.valid,14);assert.equal(x.overview[0].ratio,.4);
 x=datedTraffic({...payload,latest_point_complete:false,latest_point_date:dates.at(-1)},asin,window);
 assert.equal(x.total,null);assert.equal(x.valid,13);
 assert.equal(datedTraffic({...payload,asin:"B000000002"},asin,window),null);
 const html=marketShareCard({benchmark:{},href:p=>p,window});assert.match(html,/暂无同口径竞品日销量/);
 assert.match(trafficStructureCard({observation:x}),/总流量分覆盖 13\/14 天/);
});
test("Review aggregates derive only selected dated period from true returned comments; old undated totals not reused",()=>{
 const summary=summarizeReviews({window:{start:"2026-01-01",end:"2026-12-18"},complete:true,total:3,rawCount:3,rows:[
 {id:"1",date:"2026-12-18",rating:1,text:"Broken"},
 {id:"2",date:"2026-12-02",rating:2,text:"Not worth"},
 {id:"3",date:"2026-12-03",rating:5,text:"Good"}]});
 const x=reviewPeriodSummary(summary,current);assert.equal(x.low,1);assert.equal(x.sampled,1);assert.equal(x.complete,true);assert.equal(x.themes[0].label,"做工、损坏或耐用性");
 assert.equal(reviewPeriodSummary({window:summary.window,total:3,low:2},current),null);
 assert.equal(reviewPeriodSummary({...summary,undated:1},current).complete,false);
});
