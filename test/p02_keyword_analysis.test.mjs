import test from "node:test";
import assert from "node:assert/strict";
import {eligibleKeywordCampaigns,keywordReportParams,extractKeywordRows,recommendKeyword,keywordReference,keywordAnalysisCard} from "../src/p02_keyword_analysis.mjs";
const w={start:"2026-11-19",end:"2026-12-18"},at=100000,ref={acos:.25,cpa:10,cvr:.1};
const group={id:"g",name:"18紫专属",belongs:true,exclusive:true,state:"enabled"};
const campaign={id:"c",name:"当前广告活动",state:"enabled",detailComplete:true,detailAt:at,groups:[group,{...group,id:"shared",exclusive:false}]};
test("only fresh exact-ASIN exclusive active groups can supply keyword evidence",()=>{
 assert.equal(eligibleKeywordCampaigns({profile:"1",fetchedAt:at,campaigns:[campaign]},at).length,1);
 assert.deepEqual(eligibleKeywordCampaigns({profile:"1",fetchedAt:at,campaigns:[campaign]},at)[0].groups.map(g=>g.id),["g"]);
 assert.equal(eligibleKeywordCampaigns({profile:"1",fetchedAt:at,campaigns:[{...campaign,detailComplete:false}]},at).length,0);
 assert.equal(eligibleKeywordCampaigns({profile:"1",fetchedAt:at-3700,campaigns:[campaign]},at).length,0);
});
test("report parameters require live schema constrained to current profile campaign and full period",()=>{
 const schema={properties:{profile_ids:{type:"array"},campaign_id:{type:"string"},ad_group_id:{type:"array"},report_date:{type:"string"},with_ring:{type:"integer"},length:{type:"integer",maximum:100},page:{type:"integer"},sort_field:{type:"string",enum:["spends"]},sort_type:{type:"string",enum:["desc"]}},required:["profile_ids","campaign_id","report_date","with_ring"]};
 assert.deepEqual(keywordReportParams(schema,{profile:"123",campaign:"c",groups:["g"],window:w}),{profile_ids:["123"],campaign_id:"c",report_date:"2026-11-19 - 2026-12-18",ad_group_id:["g"],with_ring:0,sort_field:"spends",sort_type:"desc",length:100,page:1});
 assert.equal(keywordReportParams(schema,{profile:"123",groups:["g"],window:w}),null);
 assert.equal(keywordReportParams({...schema,required:[...schema.required,"unknown"]},{profile:"123",campaign:"c",groups:["g"],window:w}),null);
});
test("keyword evidence rejects other profiles/campaigns and shared groups, excludes aggregate row",()=>{
 const r={profile_id:"123",campaign_id:"c",ad_group_id:"g",keyword_id:"k",keyword_text:"crochet hook",state:"enabled",spends:"25",sales:"0",orders:0,clicks:60,bid:.8,match_type:"broad"};
 const scope={profile:"123",campaign:"c",groups:[group],asin:"B012345678"};
 const x=extractKeywordRows({data:{recordsFiltered:2,data:[{clicks:70},{...r},{...r,ad_group_id:"shared",keyword_id:"k2"}]}},"keyword",scope);
 assert.equal(x.rows.length,1);assert.equal(x.rows[0].term,"crochet hook");assert.equal(x.rows[0].orders,0);assert.equal(x.rows[0].acos,null);
 assert.equal(recommendKeyword(x.rows[0],ref).code,"pause");
 assert.equal(extractKeywordRows({data:{recordsFiltered:1,data:[{...r,profile_id:"234"}]}},"keyword",scope).invalid,true);
 assert.equal(extractKeywordRows({data:{recordsFiltered:1,data:[{...r,asin:"B098765432"}]}},"keyword",scope).rows.length,0);
});
test("recommendations distinguish keyword pause, lower or raise bids, and precise negative search term",()=>{
 const base={state:"enabled",spend:30,clicks:50,orders:0,acos:null,bid:.75};
 assert.equal(recommendKeyword(base,ref).code,"pause");
 assert.equal(recommendKeyword(base,ref,"search").code,"negative");
 assert.equal(recommendKeyword({...base,state:"paused"},ref).code,"off");
 assert.equal(recommendKeyword({...base,state:""},ref).code,"investigate");
 assert.equal(recommendKeyword({...base,clicks:10},ref).code,"observe");
 assert.equal(recommendKeyword({...base,orders:4,acos:.4},ref).code,"down");
 assert.equal(recommendKeyword({...base,orders:6,acos:.15},ref).code,"up");
 assert.equal(recommendKeyword({...base,orders:6,acos:.15},ref,"search").code,"harvest");
 assert.equal(recommendKeyword({...base,orders:null},ref).code,"unknown");
 assert.equal(recommendKeyword(base,{}).code,"investigate");
 assert.equal(keywordReference({current:{advertising:{currency:"USD",spend:50,sales:200},adOrders:5,clicks:50}}).acos,.25);
});
test("card separates keyword and search reports, with old data labeled and no current recommendation",()=>{
 const row={term:"<unsafe>",keywordId:"1",campaignName:"c",groupName:"g",state:"enabled",orders:0,clicks:60,spend:30,latest:false};
 const html=keywordAnalysisCard({data:{admissionId:"a",window:w,entries:{keyword:[row],search:[{...row,latest:true}]}},reference:ref,asin:"B012345678"});
 assert.match(html,/广告投放关键词/);assert.match(html,/买家搜索词/);assert.match(html,/精准否词候选/);assert.match(html,/上次有效资料 · 待更新/);assert.match(html,/&lt;unsafe&gt;/);assert.doesNotMatch(html,/<unsafe>/);assert.match(html,/更新关键词分析/);
});
test("search-term report excludes advertised product ASIN positions and protects existing negative terms",()=>{
 const scope={profile:"123",campaign:"c",groups:[group],asin:"B012345678"};
 const base={profile_id:"123",campaign_id:"c",ad_group_id:"g",keyword_id:"k",query:"crochet needles",target_state:"enabled",spends:30,orders:0,clicks:60};
 const e=extractKeywordRows({data:{recordsFiltered:3,data:[{...base,query:"B012345678",is_asin:1},{...base,query:"another placement",is_asin:true},{...base,st_negative:1}]}},"search",scope);
 assert.equal(e.rows.length,1);assert.equal(recommendKeyword(e.rows[0],ref,"search").code,"off");
 assert.equal(recommendKeyword({...e.rows[0],negative:false,state:"paused"},ref,"search").code,"off");
});
