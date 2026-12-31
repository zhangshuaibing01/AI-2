import {icAll as all,icOne as one,icRun as run,icParse as parse,icMcpOpen,icConnectionCreds} from "./integration_core.mjs";
import {selectedAdmission,dailyDates,perfWindows} from "./p02_diagnosis.mjs";
const ids={shops:"ad_auth_shops",campaign:"ad_campaign_report",group:"ad_campaign_group_report",product:"ad_campaign_product_report"};
const pick=(r,keys)=>keys.map(k=>r?.[k]).find(v=>v!==undefined&&v!==null&&v!=="");
const id=v=>typeof v==="string"&&v.trim()&&v.length<200?v.trim():Number.isSafeInteger(v)?String(v):null;
const nm=v=>typeof v==="string"?v.trim().slice(0,220):"";
const num=v=>v==null||v===""||typeof v==="boolean"||!Number.isFinite(Number(v))||Number(v)<0?null:Number(v);
const number=(r,keys)=>num(pick(r,keys));
const ratio=(x,y)=>x!==null&&y!==null&&y>0?x/y:null;
const cid=r=>id(pick(r,["campaign_id","campaignId","campaignID","campaignid"]));
const gid=r=>id(pick(r,["ad_group_id","adGroupId","group_id","groupId","adgroup_id","adgroupId","adGroupID"]));
const pid=r=>id(pick(r,["profile_id","profileId","profileID","profileid"]));
const asin=r=>nm(pick(r,["asin","ASIN","advertised_asin","advertisedAsin","ad_asin","adAsin"])).toUpperCase();
const status=r=>nm(pick(r,["state","status","campaign_state","campaignState","ad_group_state","adGroupState","ad_group_status","campaign_status"])).toLowerCase();
const stateDisabled=s=>["paused","archived","disabled","pause","archive","暂停","已暂停","已归档","归档"].includes(String(s).trim().toLowerCase());
export function currentAdDiagnosticRows(campaigns=[]){
 return campaigns.filter(c=>!stateDisabled(c.state)).map(c=>{
  const groups=c.groups||[],included=groups.filter(g=>!stateDisabled(g.state));
  return {...c,groups:included,allGroupsStopped:groups.length>0&&included.length===0};
 });
}
function currentAdCoverageNote(rows){
 const covered=rows.filter(c=>c.detailComplete).length;
 return rows.length?`纳入广告分析 ${rows.length} 个未暂停、未归档活动；${covered} 个活动的广告组及商品归属已核验。`+(covered<rows.length?"可再次更新补齐未验证活动。":""):"当前所获广告活动均已暂停或归档，无需进行投放诊断。";
}
const exactCurrency=r=>{const v=pick(r,["currency_code","currencyCode","currency"]);return !v||["USD","$","US$"].includes(String(v).toUpperCase())};
function metrics(r) {
 const spend=number(r,["spends","spend","cost","ad_spend","adSpend"]),sales=number(r,["sales","ad_sales","adSales","attributed_sales","attributedSales","sales_amount"]),orders=number(r,["orders","ad_orders","adOrders","attributed_orders","attributedOrders","purchases"]),clicks=number(r,["clicks","ad_clicks","adClicks"]);
 return {impressions:number(r,["impressions","impression","views","shows"]),spend,sales,orders,clicks,acos:ratio(spend,sales),cvr:ratio(orders,clicks),cpa:ratio(spend,orders),cpc:ratio(spend,clicks)};
}
export function adReportParams(schema,kind,{profile,campaign,productAsin,window,page=1}={}){
 const props=schema?.properties||{},args={};
 const set=(keys,value,required=true)=>{const key=keys.find(k=>props[k]);if(!key)return !required; const p=props[key];let v=value;if(p.type==="array")v=Array.isArray(v)?v:[v];else if(Array.isArray(v))v=v.length===1?v[0]:undefined;if(p.type==="integer"||p.type==="number"){if(!Number.isSafeInteger(Number(v)))return false;v=Number(v)}else if(p.type==="string")v=String(v);if(v===undefined||(p.enum&&!p.enum.includes(v)))return false;args[key]=v;return true};
 if(kind!=="shops"){
  if(!profile||!window||!set(["profile_ids","profile_id","profileIds","profileId"],profile))return null;
  if(props.report_date){if(!set(["report_date"],window.start+" - "+window.end))return null}
  else if(!set(["start_date","startDate","date_start"],window.start)||!set(["end_date","endDate","date_end"],window.end))return null;
  if(kind==="campaign"&&(!productAsin||!set(["asin","asins","advertised_asin"],productAsin)))return null;
  if(kind==="group"&&productAsin){if(!set(["asin","asins","advertised_asin"],productAsin))return null}
  else if(kind!=="campaign"&&(!campaign||!set(["campaign_ids","campaign_id","campaignIds","campaignId"],campaign)))return null;
  if(kind==="product"&&props.profile_id){if(!set(["profile_id"],profile))return null}
  if(props.with_ring&&!set(["with_ring"],props.with_ring.type==="boolean"?false:0))return null;
  if(props.sort_field&&!set(["sort_field"],props.sort_field.enum?.includes("spends")?"spends":props.sort_field.enum?.includes("clicks")?"clicks":"spends"))return null;
  if(props.sort_type&&!set(["sort_type"],"desc"))return null;
 }
 const lenKey=["length","page_size","pageSize","limit"].find(k=>props[k]),pageKey=["page","page_no","pageNum","page_number","page_num","pageNo"].find(k=>props[k]);
 if(lenKey)args[lenKey]=Math.min(1000,Number(props[lenKey].maximum)||1000);
 if(pageKey)args[pageKey]=page;
 else if(props.offset&&lenKey)args.offset=(page-1)*args[lenKey];
 for(const k of schema?.required||[]){if(k in args)continue;const p=props[k];if(p?.default!==undefined&&["sort_field","sort_type","page","length","page_size","pageSize"].includes(k))args[k]=p.default;else return null}
 return args;
}
export async function readAdPages(schema,kind,opts,read){
 const rows=[],seen=new Set();
 let total=null;
 for(let page=1;page<=100;page++){
  const args=adReportParams(schema,kind,{...opts,page});
  if(!args)throw Error(kind+":parameters");
  const key=JSON.stringify(args);
  if(seen.has(key))break;
  seen.add(key);
  let e;
  try{e=await read(args)}catch(err){if(!rows.length)throw err;break}
  const part=detailRows(e,kind),limit=args.length??args.page_size??args.pageSize??args.limit;
  if(e.total!=null&&total===null)total=e.total;
  const sig=JSON.stringify(part);
  if(seen.has(sig))break;
  seen.add(sig);
  rows.push(...part);
  if(!e.hasMore&&(total!==null?rows.length===total:!limit||part.length<limit))return {rows,complete:true};
  if(!part.length||total!==null&&rows.length>total)break;
 }
 return {rows,complete:false};
}
export function detailRows(e,kind){
 if(kind==="shops")return e.rows;
 const identity=kind==="campaign"?cid:kind==="group"?gid:r=>id(pick(r,["ad_id","adId"]))||gid(r);
 if(Number.isFinite(e.total)&&e.rows.length===e.total+1){
  const details=e.rows.filter(identity),other=e.rows.filter(r=>!identity(r));
  if(details.length===e.total&&other.length===1&&!cid(other[0])&&!gid(other[0])&&!pid(other[0]))return details;
  // Some summary rows carry the profile ID, but never a campaign, group or ad ID.
  if(details.length===e.total&&other.length===1&&!cid(other[0])&&!gid(other[0]))return details;
 }
 return e.rows;
}
function envelope(value) {
 let v=value;
 for(let i=0;i<5;i++){
  if(Array.isArray(v))return {rows:v,total:null};
  if(!v||typeof v!=="object")break;
  for(const key of ["list","rows","records","items","data","result","shops","profiles"]){
   if(Array.isArray(v[key]))return {rows:v[key],total:number(v,["total","total_count","totalCount","recordsFiltered","recordsTotal","count"]),hasMore:v.has_more===true||v.hasMore===true};
  }
  v=v.data??v.result??v.payload;
 }
 return null;
}
const shape=v=>{const e=envelope(v);return {envelopeKeys:Object.keys(v||{}).slice(0,30),dataKeys:Object.keys(v?.data||{}).slice(0,30),rowKeys:e?.rows?.length?Object.keys(e.rows[0]||{}).slice(0,100):[],count:e?.rows?.length??null,total:e?.total??null}};
function usa(r){const site=String(pick(r,["country_code","countryCode","marketplace_id","marketplaceId","country","site_code","site","marketplace"])??"").toUpperCase();return ["US","USA","UNITED STATES","美国","ATVPDKIKX0DER","AMAZON.COM"].includes(site)}
export function verifiedProfile(rows,store){
 if(!Array.isArray(rows))return null;
 const same=r=>{if(!usa(r)||!pid(r))return false;
  const sid=id(pick(r,["sid","store_id","storeId","shop_id","shopId"])),seller=id(pick(r,["seller_id","sellerId","merchant_id","merchantId","external_account_id"]));
  if(sid&&sid!==String(store.store_key))return false;
  if(seller&&store.external_account_id&&seller!==String(store.external_account_id))return false;
  return sid===String(store.store_key)||!!(seller&&seller===String(store.external_account_id))||!!(store.profile_id&&pid(r)===String(store.profile_id))||!!(store.name&&[r.shop_name,r.shopName,r.seller_name,r.sellerName,r.seller_alias,r.store_name,r.storeName,r.name,r.account_name,r.accountName].some(n=>typeof n==="string"&&n.trim()===store.name.trim()));
 };
 const matches=[...new Set(rows.filter(same).map(pid))];return matches.length===1?matches[0]:null;
}
function record(r,kind){
 const i=kind==="group"?gid(r):cid(r);if(!i||!exactCurrency(r))return null;
 const name=nm(kind==="group"?pick(r,["ad_group_name","adGroupName","group_name","groupName","adgroup_name","name"]):pick(r,["campaign_name","campaignName","name"]));
 const budget=number(r,["budget","daily_budget","dailyBudget","campaign_budget","campaignBudget"]);
 const over=pick(r,["over_budget","is_over_budget","isOverBudget","overBudget","budget_exhausted","budgetExhausted"]);
 return {id:i,name:name||i,state:status(r),type:nm(pick(r,["ads_type","adsType","ad_type","adType","campaign_type","campaignType"])),...metrics(r),budget,budgetType:nm(pick(r,["budget_type","budgetType"])).toLowerCase(),overBudget:[true,1,"1","true"].includes(over)||(number(r,["avg_over_budget_time"])??0)>0,bid:number(r,["default_bid","defaultBid","bid","ad_group_bid"])};
}
export function skuCoverage(rows,selected,sku,complete){
 if(!complete||!rows.length||!sku||rows.some(p=>!asin(p)||typeof p.sku!=="string"||!p.sku.trim()||p.msku&&p.msku!==p.sku))return "unknown";
 const hits=rows.filter(p=>asin(p)===selected&&p.sku===sku).length;
 return !hits?"other":hits===rows.length?"exclusive":"shared";
}
export function membership(groups,products,selected,complete,sku){
 const any=products.filter(p=>asin(p)===selected),allKnown=complete&&products.length>0&&products.every(p=>!!asin(p)&&!!gid(p));
 return {exclusive:allKnown&&products.every(p=>asin(p)===selected),groups:groups.map(g=>{
  const members=products.filter(p=>gid(p)===g.id),belongs=members.some(p=>asin(p)===selected);
  return {...g,belongs,...(sku?{skuCoverage:skuCoverage(members,selected,sku,allKnown)}:{}),exclusive:allKnown&&members.length>0&&members.every(p=>asin(p)===selected),shared:members.some(p=>!!asin(p)&&asin(p)!==selected)};
 }).filter(g=>g.belongs),matched:any.length>0,verified:allKnown};
}
export async function refreshAdCampaigns(db,owner,{admission,sku,start,end},master,{open=icMcpOpen,now=new Date(),detailLimit=6,freshOnly=false}={}){
 const window={start,end},days=dailyDates(window).length;if(!days||end>perfWindows(now)[0].end||!admission||admission.length>160||typeof sku!=="string"||sku.length>300)return null;
 const r=await one(db,"SELECT * FROM ic_product_admissions WHERE owner_id=? AND id=?",owner,admission);if(!r)return null;
 const scope={customerId:r.customer_id,connectionName:r.connection_name,storeId:r.store_id,asin:r.asin,sku},a=await selectedAdmission(db,owner,scope);if(a?.id!==r.id||a.generation!==r.generation)return null;
 const result={scope,product:{storeId:a.store_id,asin:a.asin,sku},days};
 const conn=await one(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND source_type='lingxing_mcp' AND config_status='enabled' AND auth_status='valid' AND conn_status<>'error'",owner,a.connection_id);
 const store=await one(db,"SELECT * FROM ic_stores WHERE owner_id=? AND connection_id=? AND store_key=? AND customer_id=?",owner,a.connection_id,a.store_id,a.customer_id);
 const key=[owner,a.id,a.generation,start,end],token=crypto.randomUUID(),claim=await run(db,"INSERT INTO p02_ad_campaign_diagnostics(owner_id,admission_id,generation,start_date,end_date,lease_token,lease_until) VALUES(?,?,?,?,?,?,unixepoch()+120) ON CONFLICT(owner_id,admission_id,generation,start_date,end_date) DO UPDATE SET lease_token=excluded.lease_token,lease_until=excluded.lease_until WHERE p02_ad_campaign_diagnostics.lease_until<=unixepoch()",...key,token);
 if(!claim.meta?.changes)return result;
 const where=" WHERE owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=? AND lease_token=?";
 const diagnostics={},authorized=async()=>{const cur=await selectedAdmission(db,owner,scope);return cur?.id===a.id&&cur.generation===a.generation};
 let note="",snapshot=null;
 try{
  if(!conn||!store||store.currency!=="USD")throw Error("领星广告店铺或币种未核实");
  const cred=await icConnectionCreds(db,owner,master,conn),client=await open(cred.address,cred.key,10000,cred.header_name,undefined,true);
  const schemas={};
  for(const [kind,toolId] of Object.entries(ids)){try{
   const f=await client.call("search",{toolId}),d=f?.data?.data??f?.data??{},s=typeof d.inputSchema==="string"?parse(d.inputSchema,{}):d.inputSchema||{};
   diagnostics[kind]={type:d.toolType,properties:Object.fromEntries(Object.entries(s.properties||{}).map(([k,p])=>[k,{type:p.type,items:p.items?.type,enum:p.enum,maximum:p.maximum,default:p.default}])),required:s.required||[]};if(d.toolType==="read")schemas[kind]=s;
  }catch{diagnostics[kind]={error:"schema_unavailable"}}}
  const query=(kind,opts={})=>readAdPages(schemas[kind],kind,{window,...opts},async args=>{
   if(!schemas[kind]||!await authorized())throw Error(kind+":scope");
   
   const v=await client.call("action",{toolId:ids[kind],params:args}),e=envelope(v);diagnostics[kind].response=shape(v);
   if(!e)throw Error(kind+":response");
   return e;
  });
  const shops=await query("shops"),profile=verifiedProfile(shops.rows,store);
  if(!profile)throw Error("未能唯一匹配当前领星广告授权店铺");
  const campaignResult=await query("campaign",{profile,productAsin:a.asin});
  const identityDiagnostics=rr=>({rows:rr.length,validId:rr.filter(x=>cid(x)).length,validCurrency:rr.filter(exactCurrency).length,distinctId:new Set(rr.map(cid)).size,explicitAsin:rr.filter(x=>asin(x)===a.asin).length,creativeMatch:rr.filter(x=>Array.isArray(x.creative_asins)&&x.creative_asins.includes(a.asin)).length,currencyKinds:[...new Set(rr.map(x=>typeof pick(x,["currency_code","currencyCode","currency"])))],idKinds:[...new Set(rr.map(x=>typeof pick(x,["campaign_id","campaignId","campaignID"])))],nameKeys:Object.keys(rr[0]||{}).filter(k=>/name|asin|currency|campaign|budget/i.test(k))});
  diagnostics.campaign.identity=identityDiagnostics(campaignResult.rows);
  let groupCandidates=null;
  try{
   const g=await query("group",{profile,productAsin:a.asin});
   if(g.rows.every(x=>(!pid(x)||pid(x)===profile)&&(!asin(x)||asin(x)===a.asin)&&cid(x)&&gid(x))){
    groupCandidates=g;diagnostics.group.discovery={count:g.rows.length,campaigns:new Set(g.rows.map(cid)).size,complete:g.complete};
   }
  }catch{}
  const rows=campaignResult.rows.filter(v=>(!pid(v)||pid(v)===profile)&&(!asin(v)||asin(v)===a.asin));
  if(rows.length!==campaignResult.rows.length)throw Error("广告活动报告返回了非当前店铺或 ASIN 数据");
  const candidates=groupCandidates?.complete?new Set(groupCandidates.rows.map(cid)):null;
  const selectedRows=rows; // ASIN-filtered campaign list can include campaigns with no group rows.
  const grouped=new Map();
  for(const x of selectedRows){const v=record(x,"campaign");if(!v)continue;const a=grouped.get(v.id);if(!a)grouped.set(v.id,[v]);else a.push(v)}
  // Duplicate campaign identities can occur in report segments; never aggregate or choose arbitrary metrics.
  const campaigns=[...grouped.values()].filter(v=>v.length===1||v.every(x=>JSON.stringify(x)===JSON.stringify(v[0]))).map(v=>v[0]).sort((x,y)=>(y.spend??-1)-(x.spend??-1));
  const skipped=selectedRows.length-campaigns.length;diagnostics.campaign.selected={reports:selectedRows.length,valid:campaigns.length,skipped,candidateCount:candidates?.size??null};
  if(!campaigns.length&&selectedRows.length)throw Error("广告活动身份或币种不能核实");
  // When ASIN-filtered group report is available, use it to restrict campaign list; still require product report to propose any changes.
  if(groupCandidates){for(const c of campaigns){c.groups=groupCandidates.rows.filter(x=>cid(x)===c.id).map(x=>record(x,"group")).filter(Boolean).map(x=>({...x,belongs:true,exclusive:false}));c.detailNote="按 ASIN 筛选的广告组，待广告商品报告核验归属。"}}

  const prior=await one(db,"SELECT snapshot_json,fetched_at FROM p02_ad_campaign_diagnostics WHERE owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=?",...key);
  const old=parse(prior?.snapshot_json,{}),resume=!freshOnly&&now.getTime()/1000-(prior?.fetched_at||0)<=600&&old.sku===sku&&old.profile===profile&&old.campaigns?.some(c=>!c.detailComplete)&&old.campaigns?.every(c=>campaigns.some(v=>v.id===c.id));
  const oldById=new Map(resume?old.campaigns.map(c=>[c.id,c]):[]);
  const skus=await all(db,"SELECT sku FROM ic_product_skus WHERE owner_id=? AND discovery_product_id=? AND asin=?",owner,a.discovery_product_id,a.asin);
  const ownSkus=new Set(skus.map(x=>x.sku));
  let count=0;
  const queue=campaigns.map((_,i)=>i).sort((i,j)=>Number(!!oldById.get(campaigns[i].id)?.detailAttempted)-Number(!!oldById.get(campaigns[j].id)?.detailAttempted));
  for(const i of queue){
   const c=campaigns[i],prev=oldById.get(c.id);
   if(stateDisabled(c.state))continue;
   if(prev?.detailComplete){
    const discovered=new Map((c.groups||[]).map(g=>[g.id,g])),previous=new Map((prev.groups||[]).map(g=>[g.id,g]));
    const sameGroups=!groupCandidates||([...discovered.keys()].every(id=>previous.has(id))&&(!groupCandidates.complete||[...previous.keys()].every(id=>discovered.has(id))));
    if(sameGroups){
     const groups=(prev.groups||[]).map(g=>{const fresh=discovered.get(g.id);return fresh?.state?{...g,state:fresh.state}:g});
     campaigns[i]={...c,groups,skuCoverage:prev.skuCoverage,exclusive:prev.exclusive,detailComplete:true,detailAttempted:true,detailAt:prev.detailAt||0};continue;
    }
   }
   if(count++>=Math.max(0,Math.min(20,detailLimit))){if(prev?.detailAttempted)campaigns[i]={...c,groups:prev.groups||c.groups,detailAttempted:true,detailAt:prev.detailAt,detailNote:prev.detailNote,skuCoverage:prev.skuCoverage};continue}
   c.detailAttempted=true;
   c.detailAt=Math.floor(now.getTime()/1000);
   try{
    const [gr,pr]=await Promise.all([query("group",{profile,campaign:c.id}),query("product",{profile,campaign:c.id})]);
    const scoped=x=>(!pid(x)||pid(x)===profile)&&(!cid(x)||cid(x)===c.id);
    if(!gr.rows.every(scoped)||!pr.rows.every(scoped))throw Error("report_scope");
    const g=gr.rows.map(x=>record(x,"group")).filter(Boolean);if(g.length!==gr.rows.length||new Set(g.map(x=>x.id)).size!==g.length)throw Error("group_identity");
    const products=pr.rows.map(p=>!asin(p)&&ownSkus.has(p.sku)?{...p,asin:a.asin}:p);
    diagnostics.product.membership={count:products.length,withAsin:products.filter(x=>!!asin(x)).length,withGroup:products.filter(x=>!!gid(x)).length,matched:products.filter(x=>asin(x)===a.asin).length,keys:Object.keys(pr.rows[0]||{}).filter(k=>/asin|sku|ad_group|ad_id|state/i.test(k))};
    const m=membership(g,products,a.asin,pr.complete,sku);
    c.skuCoverage=skuCoverage(products,a.asin,sku,pr.complete);
    c.groups=m.groups;c.exclusive=m.exclusive;c.detailComplete=gr.complete&&pr.complete&&m.verified&&m.matched;
    c.detailNote=c.detailComplete?"":"商品归属或广告组报告不完整，暂不做整组调整。";
   }catch(err){c.detailNote="广告组 / 商品报告未取得或参数未通过核验。";diagnostics.group.detailFailure=String(err?.message||"").slice(0,80)}
  }
  snapshot={profile,sku,campaigns,complete:!skipped&&campaignResult.complete&&(!groupCandidates||groupCandidates.complete),window};
  const activeCampaigns=currentAdDiagnosticRows(campaigns);
  note=campaigns.length?currentAdCoverageNote(activeCampaigns)+(campaignResult.complete&&(!groupCandidates||groupCandidates.complete)&&skipped===0?"":" 活动清单可能不完整。"):"领星当前筛选范围未返回广告活动；不等于无广告投放。";
 }catch(err){const known=String(err?.message||"");note=["领星广告店铺或币种未核实","未能唯一匹配当前领星广告授权店铺","广告活动报告返回了非当前店铺或 ASIN 数据","广告活动身份或币种不能核实"].includes(known)?known+"。":"领星广告活动数据未通过接口或范围核验；保留上次有效资料，请重试。";diagnostics.error=/^(shops|campaign|group|product):(scope|parameters|response)$/.test(known)?known:"read_failed"}
 if(await authorized()){
  if(snapshot)result.remaining=currentAdDiagnosticRows(snapshot.campaigns).filter(c=>!c.detailAttempted).length;
  if(snapshot)await run(db,"UPDATE p02_ad_campaign_diagnostics SET snapshot_json=?,diagnostics_json=?,fetched_at=unixepoch(),note=?,lease_token='',lease_until=0"+where,JSON.stringify(snapshot),JSON.stringify(diagnostics),note,...key,token);
  else await run(db,"UPDATE p02_ad_campaign_diagnostics SET diagnostics_json=?,note=?,lease_token='',lease_until=0"+where,JSON.stringify(diagnostics),note,...key,token);
 }
 return {...result,ok:!!snapshot,note};
}
