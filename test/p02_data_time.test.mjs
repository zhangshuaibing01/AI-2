import test from "node:test";
import assert from "node:assert/strict";
import {timeRange,monthRange,observedDates,timeStamp,fetchSpan,dataTime} from "../src/p02_data_time.mjs";
import {trafficStructureCard,reviewReputationCard,dailySalesChart} from "../src/p02_evidence_overview.mjs";
test("date metadata distinguishes exact ranges, leap-year months, actual observations and unknown acquisition",()=>{
 assert.equal(timeRange({start:"2026-12-12",end:"2026-12-18"}),"2026-12-12 至 2026-12-18");
 assert.equal(timeRange({start:"2026-02-30",end:"2026-03-01"}),"起止日期待获取");
 assert.equal(monthRange("2024-02"),"2024-02-01 至 2024-02-29");
 assert.equal(observedDates(["2026-12-17","2026-12-12","bad"]),"2026-12-12 至 2026-12-17");
 assert.equal(fetchSpan([0,null,undefined]),"尚未取得");
 assert.match(timeStamp(1797671770),/2026\/12\/19/);
 assert.match(dataTime("<bad>",[["source","<bad>"]]),/&lt;bad&gt;/);
});
test("relative SIF window cannot masquerade as requested exact calendar range; missing review date never implies a fetched report",()=>{
 const window={start:"2026-12-12",end:"2026-12-18"};
 const traffic=trafficStructureCard({days:7,window,observation:{mode:"relative",period:"近7天",total:12,checkedAt:1797671770}});
 assert.match(traffic,/数据时间区间<\/span><strong>近7天（SIF 原生周期，起止日期未返回）/);
 assert.match(traffic,/所选管理区间<\/span><strong>2026-12-12 至 2026-12-18/);
 const review=reviewReputationCard({window,data:{review:{fetchedAt:1797671770,summary:{window:{start:"2025-12-19",end:"2026-12-18"},sampled:15}}},href:p=>p});
 assert.match(review,/差评统计区间<\/span><strong>2026-12-12 至 2026-12-18/);
 assert.match(review,/差评有效获取（北京时间）<\/span><strong>所选区间待获取/);
 const daily=dailySalesChart({window,updatedAt:1797671770});
 assert.match(daily,/逐日销量最近有效获取（北京时间）<\/span><strong>2026\/12\/19/);
});
