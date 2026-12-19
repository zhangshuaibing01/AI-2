import test from "node:test";
import assert from "node:assert/strict";
import {validateApifyListing,normalizeApifyListing,renderApifyTestCard} from "../src/apify_listing.mjs";
const TOKEN="apify_api_fake_token_12345";
const product={status:"ok",asin:"B012345678",marketplace:"amazon.co.jp",title:"<script>example</script>",bullets:["first"],description:"Long description",specs:{size:"L"},parent_asin:"B012345679",variants:[{asin:"B012345678"}],category_path:["A","B"],category_nodes:["1","2"],aplus_text:"A+ original",aplus_images:["https://example.test/image.jpg"],top_reviews:[{title:"Review",text:"Body",author:"not needed"}]};
test("single ASIN reads account then fixed actor with strict cap and bearer",async()=>{
 const calls=[];
 const result=await validateApifyListing({token:TOKEN,asin:"b012345678",market:"JP"},async (url,opts)=>{
   calls.push([url,opts]);
   return Response.json(calls.length===1?{data:{id:"test-user",email:"do-not-expose"}}:[product]);
 });
 assert.equal(calls.length,2);
 assert.equal(calls[0][0],"https://api.apify.com/v2/users/me");
 assert.equal(calls[0][1].headers.Authorization,"Bearer "+TOKEN);
 const [url,opts]=calls[1]; const parsed=new URL(url);
 assert.equal(parsed.hostname,"api.apify.com");
 assert.equal(parsed.searchParams.get("maxTotalChargeUsd"),"0.01");
 assert.equal(parsed.searchParams.get("restartOnError"),"false");
 assert.equal(opts.redirect,"error");
 assert.deepEqual(JSON.parse(opts.body),{products:["B012345678"],marketplace:"co.jp",marketplaces:[],maxItems:1,maxVariantsPerProduct:0,includeSellerDetails:false});
 assert.equal(result.fields.find(f=>f.key==="aplus_text").status,"returned");
 assert.equal(result.fields.find(f=>f.key==="qa").status,"unsupported");
 assert.equal(result.fields.find(f=>f.key==="brand_story_text").status,"missing");
 assert.equal(JSON.stringify(result).includes("do-not-expose"),false);
 assert.equal(JSON.stringify(result).includes("not needed"),false);
 const html=renderApifyTestCard(result);
 assert.ok(html.includes("&lt;script&gt;example&lt;/script&gt;"));
 assert.equal(html.includes(TOKEN),false);
});
test("rejects wrong identity, failed rows, invalid input and invalid authentication",async()=>{
 assert.throws(()=>normalizeApifyListing([product],"B012345678","US"),/完全一致/);
 assert.throws(()=>normalizeApifyListing([{...product,status:"failed"}],"B012345678","JP"),/完全一致/);
 let called=0;
 await assert.rejects(validateApifyListing({token:TOKEN,asin:"https://bad.invalid",market:"JP"},()=>{called++;}),/10 位/);
 assert.equal(called,0);
 await assert.rejects(validateApifyListing({token:TOKEN,asin:"B012345678",market:"JP"},async()=>{called++;return Response.json({error:{message:TOKEN}},{status:401})}),/凭证无效/);
 assert.equal(called,1);
});
test("malformed actor replies and empty titles do not pass validation",()=>{
 assert.throws(()=>normalizeApifyListing({}, "B012345678","JP"),/格式错误/);
 assert.throws(()=>normalizeApifyListing([{...product,title:""}], "B012345678","JP"),/没有标题/);
});
