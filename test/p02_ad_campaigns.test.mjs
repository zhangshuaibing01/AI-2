import test from "node:test";
import assert from "node:assert/strict";
import {adReportParams,verifiedProfile,membership,recommendAd,adCampaignSection,currentAdDiagnosticRows} from "../src/p02_ad_campaigns.mjs";
const window={start:"2026-11-18",end:"2026-12-17"};
test("report requests require exact profile, date, ASIN and campaign constraints",()=>{
 const p={properties:{profile_ids:{type:"array"},report_date:{type:"string"},asin:{type:"string"},page:{type:"integer"},length:{type:"integer",maximum:100},sort_field:{enum:["spends"]},sort_type:{enum:["desc"]}},required:["profile_ids","report_date","asin","page","length","sort_field","sort_type"]};
 assert.deepEqual(adReportParams(p,"campaign",{profile:"12",productAsin:"B012345678",window}),{profile_ids:["12"],report_date:"2026-11-18 - 2026-12-17",asin:"B012345678",sort_field:"spends",sort_type:"desc",page:1,length:100});
 assert.equal(adReportParams(p,"group",{profile:"12",campaign:"8",window}),null);
 assert.equal(adReportParams(p,"campaign",{profile:"12",window}),null);
});
test("profile mapping rejects ambiguity and mismatched store",()=>{
 const store={store_key:"6366",name:"店铺-US",external_account_id:"seller"};
 assert.equal(verifiedProfile([{sid:"6366",profile_id:"123",country_code:"US"}],store),"123");
 assert.equal(verifiedProfile([{sid:"6367",profile_id:"123",country_code:"US",name:"店铺-US"}],store),null);
 assert.equal(verifiedProfile([{sid:"6366",profile_id:"123",country_code:"US"},{sid:"6366",profile_id:"456",country_code:"US"}],store),null);
 assert.equal(verifiedProfile([{sid:"6366",profile_id:"123",country_code:"JP"}],store),null);
});
test("membership never suggests whole group changes for shared or incomplete products",()=>{
 const group={id:"g1",name:"测试广告组",state:"enabled",clicks:80,orders:0,spend:80,sales:0,acos:null};
 const product={ad_group_id:"g1",asin:"B012345678"};
 const ref={cvr:.1,cpa:15,acos:.3};
 const own=membership([group],[product],"B012345678",true);
 assert.equal(own.exclusive,true);
 assert.equal(recommendAd(own.groups[0],ref,{group:true}).code,"pause");
 const shared=membership([group],[product,{...product,asin:"B087654321"}],"B012345678",true);
 assert.equal(recommendAd(shared.groups[0],ref,{group:true}).code,"shared");
 assert.equal(recommendAd(membership([group],[product],"B012345678",false).groups[0],ref,{group:true}).code,"shared");
 assert.equal(recommendAd({...group,exclusive:true,clicks:null},ref,{group:true}).code,"unknown");
});
test("recommend bid and budget only with reference, evidence, status and scope",()=>{
 const ref={cvr:.1,cpa:15,acos:.3};
 const row={name:"测试活动",state:"enabled",exclusive:true,spend:100,orders:6,clicks:50,acos:.5};
 assert.equal(recommendAd(row,ref).code,"bid");
 assert.equal(recommendAd({...row,acos:.15},ref).code,"keep");
 assert.equal(recommendAd({...row,acos:.15,overBudget:true},ref).code,"budget");
 assert.equal(recommendAd({...row,acos:.15,overBudget:true,exclusive:false},ref).code,"shared");
 assert.equal(recommendAd({...row,state:"paused"},ref).code,"off");
 assert.match(adCampaignSection({adData:{admissionId:"a",campaigns:[{...row,groups:[]}]},reference:ref,window}),/测试活动.*降竞价候选/);
});
test("Lingxing explicit total row is excluded but unrelated or ambiguous rows are not silently discarded",async()=>{
 const {detailRows}=await import("../src/p02_ad_campaigns.mjs");
 assert.deepEqual(detailRows({total:1,rows:[{spends:60},{campaign_id:"c1",spends:60}]},"campaign"),[{campaign_id:"c1",spends:60}]);
 assert.equal(detailRows({total:1,rows:[{campaign_id:"c1",spends:60},{campaign_id:"c2",spends:90}]},"campaign").length,2);
 assert.deepEqual(detailRows({total:1,rows:[{spends:60},{ad_group_id:"g1",campaign_id:"c1"}]},"group"),[{ad_group_id:"g1",campaign_id:"c1"}]);
 const schema={properties:{profile_ids:{type:"array"},report_date:{type:"string"},campaign_id:{type:"array"},asin:{type:"array"},with_ring:{type:"integer",default:0}},required:["report_date","profile_ids","with_ring"]};
 assert.deepEqual(adReportParams(schema,"group",{profile:"12",productAsin:"B012345678",window}),{profile_ids:["12"],report_date:"2026-11-18 - 2026-12-17",asin:["B012345678"],with_ring:0});
});

test("paused and archived campaigns and nested groups are excluded from all current diagnostic lists and counts, without mutating historical data",()=>{
 const ref={cvr:.1,cpa:15,acos:.3};
 const sample={exclusive:true,spend:60,orders:0,clicks:80,acos:null};
 const row={id:"c1",name:"正常投放活动",state:"enabled",exclusive:true,spend:4,orders:1,clicks:10,acos:.2,detailComplete:true,groups:[
  {...sample,id:"g1",name:"正常投放组",state:"enabled"},
  {...sample,id:"g2",name:"停止投放组A",state:"paused"},
  {...sample,id:"g3",name:"停止投放组B",state:"archived"},
  {...sample,id:"g4",name:"状态不明组",state:""}
 ]};
 const stopped=[{...row,id:"c2",name:"已停活动A",state:"paused",groups:[{...sample,id:"g5",name:"停用活动内原活跃组",state:"enabled"}]},{...row,id:"c3",name:"已停活动B",state:"archived"}];
 const historical=[row,...stopped],original=structuredClone(historical),projected=currentAdDiagnosticRows(historical);
 assert.deepEqual(projected.map(c=>c.id),["c1"]);
 assert.deepEqual(projected[0].groups.map(g=>g.id),["g1","g4"]);
 assert.deepEqual(historical,original);
 const html=adCampaignSection({adData:{admissionId:"a",campaigns:historical,note:"已获取 3 个广告活动；1 个未暂停活动中，1 个广告组及商品归属已核验。"},reference:ref,window});
 assert.match(html,/广告活动诊断 · 1 个活动/);
 assert.match(html,/纳入广告分析 1 个未暂停、未归档活动/);
 assert.match(html,/查看 2 个广告组及建议/);
 assert.match(html,/暂停广告组候选<\/span><strong>1<\/strong>/);
 assert.match(html,/正常投放组/);
 assert.match(html,/状态不明组.*状态待核实/);
 assert.doesNotMatch(html,/已停活动A|已停活动B|停止投放组A|停止投放组B|停用活动内原活跃组|已暂停 \/ 归档活动（|已获取 3 个广告活动/);
 assert.deepEqual(historical,original);
 const allStopped=adCampaignSection({adData:{admissionId:"a",campaigns:stopped},reference:ref,window});
 assert.match(allStopped,/当前无可分析广告活动/);
 assert.match(allStopped,/更新广告表现/);
 assert.doesNotMatch(allStopped,/eo-ad-campaign-item|暂停广告组候选<\/span>/);
});
test("an enabled campaign with only stopped groups is not an adjustment candidate",()=>{
 const group={id:"g2",name:"关闭的组",state:"disabled",exclusive:true,spend:100,orders:0,clicks:100,acos:null};
 const campaign={id:"c1",name:"无在投组活动",state:"enabled",exclusive:true,spend:100,orders:6,clicks:30,acos:.8,groups:[group]};
 const html=adCampaignSection({adData:{campaigns:[campaign]},reference:{acos:.3,cpa:10,cvr:.1},window});
 assert.match(html,/无可分析广告组/);
 assert.match(html,/降竞价候选<\/span><strong>0<\/strong>/);
 assert.doesNotMatch(html,/关闭的组|查看 1 个广告组及建议/);
});
