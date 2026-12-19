import test from "node:test";
import assert from "node:assert/strict";
import {adReportParams,verifiedProfile,membership,recommendAd,adCampaignSection} from "../src/p02_ad_campaigns.mjs";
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
