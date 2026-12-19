import test from "node:test";
import assert from "node:assert/strict";
import {ownReviewFacts,compareReputation,reviewWindow,reviewRequest,extractReviewPage,summarizeReviews} from "../src/p02_review_reputation.mjs";
import {reviewReputationCard} from "../src/p02_evidence_overview.mjs";
const now=new Date("2026-12-19T08:00:00Z"),at=now.getTime()/1000,scope={marketplaceId:"ATVPDKIKX0DER",asin:"B000000001",storeId:"7"};
const window=reviewWindow(now);
test("Rating, reviews and score compare separately; known family duplicates, own ASIN, stale or missing evidence do not distort ranking",()=>{
 const own=ownReviewFacts({live:{rating:4.5,reviews:174},checkedAt:at,now});
 assert.deepEqual(own,{rating:4.5,reviews:174,at,fresh:true});
 const comps=Array.from({length:6},(_,i)=>({id:"p"+i,asin:"B11111111"+i,parent_asin:i===5?"B222222222":"",category:"direct",monitor_status:"active"}));
 comps.push({id:"sibling",asin:"B333333333",parent_asin:"B222222222",category:"direct",monitor_status:"active"},{id:"self",asin:scope.asin,category:"direct",monitor_status:"active"});
 const snapshots=comps.map((c,i)=>({competitor_id:c.id,fetched_at:at-i,profile_json:JSON.stringify({rating:4.3,reviews:i===0?50:1000})}));
 const d=compareReputation({own,competitors:comps,snapshots,ownAsins:[scope.asin],now});
 assert.equal(d.score.value,783);assert.equal(d.rating.rank,1);assert.equal(d.reviews.rank,6);assert.equal(d.score.rank,6);assert.equal(d.score.label,"样本落后");assert.equal(d.total,6);assert.equal(d.collapsed,1);
 const stale=compareReputation({own,competitors:comps,snapshots:snapshots.map(s=>({...s,fetched_at:at-31*86400})),ownAsins:[scope.asin],now});
 assert.equal(stale.score.rank,null);assert.equal(stale.score.valid,0);
 const mixed=ownReviewFacts({live:{rating:4.9},checkedAt:at,snapshot:{listing:{reviews:999},listing_at:at-10},now});assert.equal(mixed.reviews,null);
 const html=reviewReputationCard({data:{comparison:d},href:p=>p});
 assert.match(html,/id="eo-review"/);assert.match(html,/评论综合得分落后/);assert.match(html,/783/);assert.match(html,/更新评论与口碑/);assert.match(html,/尚未获取该 ASIN 的商品 Review/);
});
const schema={toolType:"read",inputSchema:{type:"object",properties:{sids:{type:"string"},mids:{type:"string"},search_field:{type:"string",enum:["asin","msku"]},search_value:{type:"string"},start_date:{type:"string"},end_date:{type:"string"},offset:{type:"integer"},length:{type:"integer",maximum:50}},required:["sids","mids","search_field","search_value","start_date","end_date","offset","length"]}};
test("Review request verifies read-only scope, exact date and paging; fail closed on unknown required parameters",()=>{
 const r=reviewRequest({data:schema},scope,window,50);assert.deepEqual(r,{args:{sids:"7",search_field:"asin",search_value:scope.asin,mids:"1",start_date:window.start,end_date:window.end,length:50,offset:50},length:50});
 assert.equal(reviewRequest({...schema,toolType:"write"},scope,window),null);
 assert.equal(reviewRequest({...schema,inputSchema:{...schema.inputSchema,required:[...schema.inputSchema.required,"unknown"]}},scope,window),null);
 assert.equal(reviewRequest(schema,{...scope,storeId:"7,8"},window),null);
});
test("Review summaries use verified product reviews and concrete low-star text, never customer feedback or fabricated issues",()=>{
 const row={asin:scope.asin,mid:"1",review_date:window.end};
 const p=extractReviewPage({data:{total:7,list:[
  {...row,review_id:"a",star:1,review_title:"Counter stopped working",review_content:"The light won't work"},
  {...row,review_id:"b",star:2,review_content:"Missing parts. Not worth the price."},
  {...row,review_id:"c",star:3,review_content:"Not what I hoped"},
  {...row,review_id:"d",star:5,review_content:"No problems"},
  {...row,review_id:"b",star:2,review_content:"Missing parts. Not worth the price."},
  {...row,asin:"B000000002",star:1,review_content:"Broken"},
  {...row,mid:"2",star:1,review_content:"Broke"}
 ]}},scope,window);
 const s=summarizeReviews({...p,window,complete:true});assert.equal(s.sampled,4);assert.equal(s.low,3);assert.equal(s.unclassified,1);assert.equal(s.complete,false);assert.equal(s.unmatched,2);
 assert.ok(s.themes.some(t=>t.label==="计数、显示或功能异常"&&t.count===1));assert.ok(s.themes.some(t=>t.label==="配件缺失、数量或规格不符"&&t.count===1));
 assert.doesNotMatch(JSON.stringify(s),/Not worth|review_id|No problems/);
 const zero=extractReviewPage({list:[],total:0},scope,window);assert.equal(summarizeReviews({...zero,window,complete:true}).complete,true);
 const html=reviewReputationCard({data:{review:{fetchedAt:at,summary:s}},href:p=>p});assert.match(html,/主要差评点/);assert.match(html,/部分样本/);assert.match(html,/计数、显示或功能异常/);
});

test("Lingxing live review detail aliases last_star, last_title and last_content",()=>{
 const page=extractReviewPage({data:{total:2,list:[
  {asin:scope.asin,mid:1,review_date:window.end,review_id:"x",last_star:"2",last_title:"Counter stopped working",last_content:"Missing parts"},
  {asin:scope.asin,mid:"1",review_date:window.end,review_id:"y",last_star:5,last_title:"Great",last_content:"No problems"}
 ]}},scope,window);
 const summary=summarizeReviews({...page,window,complete:true});
 assert.equal(summary.low,1);assert.equal(summary.withText,1);assert.equal(summary.complete,true);assert.equal(summary.themes.length,2);
});
