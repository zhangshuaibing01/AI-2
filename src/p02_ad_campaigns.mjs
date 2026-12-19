import {icAll as all,icOne as one,icRun as run,icParse as parse,icMcpOpen,icConnectionCreds} from "./integration_core.mjs";
import {selectedAdmission,dailyDates,perfWindows} from "./p02_diagnosis.mjs";
const ids={shops:"ad_auth_shops",campaign:"ad_campaign_report",group:"ad_campaign_group_report",product:"ad_campaign_product_report"};
const E=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const pick=(r,keys)=>keys.map(k=>r?.[k]).find(v=>v!==undefined&&v!==null&&v!=="");
const id=v=>typeof v==="string"&&v.trim()&&v.length<200?v.trim():Number.isSafeInteger(v)?String(v):null;
const nm=v=>typeof v==="string"?v.trim().slice(0,220):"";
const num=v=>v==null||v===""||typeof v==="boolean"||!Number.isFinite(Number(v))||Number(v)<0?null:Number(v);
const number=(r,keys)=>num(pick(r,keys));
const ratio=(x,y)=>x!==null&&y!==null&&y>0?x/y:null;
const dateShift=(d,n)=>new Date(Date.parse(d+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
const cid=r=>id(pick(r,["campaign_id","campaignId","campaignID","campaignid"]));
const gid=r=>id(pick(r,["ad_group_id","adGroupId","group_id","groupId","adgroup_id","adgroupId","adGroupID"]));
const pid=r=>id(pick(r,["profile_id","profileId","profileID","profileid"]));
const asin=r=>nm(pick(r,["asin","ASIN","advertised_asin","advertisedAsin","ad_asin","adAsin"])).toUpperCase();
const status=r=>nm(pick(r,["state","status","campaign_state","campaignState","ad_group_state","adGroupState","ad_group_status","campaign_status"])).toLowerCase();
const stateEnabled=s=>["enabled","active","enable"].includes(s);
const stateDisabled=s=>["paused","archived","disabled","pause","archive"].includes(s);
// Historical reports can include stopped campaigns/groups. Never erase them;
// only project the currently analyzable records for the diagnostic view.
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
 return {spend,sales,orders,clicks,acos:ratio(spend,sales),cvr:ratio(orders,clicks),cpa:ratio(spend,orders),cpc:ratio(spend,clicks)};
}
// Read only schema-declared fields. No guessing required arguments or unscoped shop reports.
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
 const lenKey=["length","page_size","pageSize","limit"].find(k=>props[k]),pageKey=["page","page_no","pageNum","page_number"].find(k=>props[k]);
 if(lenKey)args[lenKey]=Math.min(1000,Number(props[lenKey].maximum)||1000);
 if(pageKey)args[pageKey]=page;
 for(const k of schema?.required||[]){if(k in args)continue;const p=props[k];if(p?.default!==undefined&&["sort_field","sort_type","page","length","page_size","pageSize"].includes(k))args[k]=p.default;else return null}
 return args;
}
// Lingxing reports prepend an aggregate row without object IDs. Only remove
// exactly one such row when recordsFiltered explicitly counts the detail rows.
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
export function membership(groups,products,selected,complete){
 const any=products.filter(p=>asin(p)===selected),allKnown=complete&&products.length>0&&products.every(p=>!!asin(p)&&!!gid(p));
 return {exclusive:allKnown&&products.every(p=>asin(p)===selected),groups:groups.map(g=>{
  const members=products.filter(p=>gid(p)===g.id),belongs=members.some(p=>asin(p)===selected);
  return {...g,belongs,exclusive:allKnown&&members.length>0&&members.every(p=>asin(p)===selected),shared:members.some(p=>!!asin(p)&&asin(p)!==selected)};
 }).filter(g=>g.belongs),matched:any.length>0,verified:allKnown};
}
export function recommendAd(row,reference,{group=false}={}){
 const result=(code,label,reason)=>({code,label,reason});
 if(stateDisabled(row.state))return result("off","已暂停 / 归档","当前不在投放，不建议仅凭历史数据重启。");
 if(!stateEnabled(row.state))return result("unknown","状态待核实","未取得明确的当前投放状态。");
 if(!row.exclusive){
  if(Number.isFinite(row.acos)&&Number.isFinite(reference?.acos)&&reference.acos>0&&row.acos>reference.acos*1.3&&row.orders>=2)return result("shared","高 ACOS · 优先排查投放",`活动/广告组 ACOS ${(row.acos*100).toFixed(1)}%，高于自身参考值。若包含其他商品，先定位本 ASIN 的投放；归属未验证，不建议整组暂停或统一调价。`);
  if(row.overBudget&&Number.isFinite(row.acos)&&Number.isFinite(reference?.acos)&&row.acos<reference.acos*.8&&row.orders>=5)return result("shared","效率较好 · 核实预算及归属","报告显示预算受限；尚未核实全部商品归属及库存，不直接加预算。");
  return result("shared","核实商品归属 / 分析投放","可能包含其他商品或归属未完整验证，不建议整组暂停或统一调价。");
 }
 if(row.clicks===null||row.orders===null||row.spend===null)return result("unknown","数据待补齐","点击、订单或花费缺失，暂不判断。");
 const refCvr=reference?.cvr,refCpa=reference?.cpa,refAcos=reference?.acos;
 const minClicks=Number.isFinite(refCvr)&&refCvr>0?Math.max(30,Math.ceil(3/refCvr)):30;
 if(group&&row.orders===0&&row.clicks>=minClicks&&Number.isFinite(refCpa)&&refCpa>0&&row.spend>=2*refCpa)
  return result("pause","暂停广告组候选",`已有 ${row.clicks} 次点击，0 订单，花费 ${row.spend.toFixed(2)} USD，达到自身参考 CPA 的两倍。核实近期归因及投放价值后人工暂停。`);
 if(row.orders===0&&row.clicks>=minClicks)return result("investigate","排查无转化投放",`已有 ${row.clicks} 次点击且无订单；核对搜索词相关性、竞价和归因，尚不自动暂停。`);
 if(row.orders>=3&&Number.isFinite(row.acos)&&Number.isFinite(refAcos)&&refAcos>0&&row.acos>refAcos*1.3)
  return result("bid","降竞价候选",`ACOS ${(row.acos*100).toFixed(1)}%，高于商品参考值 ${(refAcos*100).toFixed(1)}% 的 1.3 倍。先检查组内高花费低转化投放，不统一调默认竞价。`);
 if(!group&&row.orders>=5&&Number.isFinite(row.acos)&&Number.isFinite(refAcos)&&refAcos>0&&row.acos<refAcos*.8&&row.overBudget)
  return result("budget","加预算候选（先核实库存）",`广告效率优于商品参考值，且报告显示预算受限。确认盈利目标、库存覆盖和归因后，小步增预算；未确认前暂缓扩量。`);
 if(row.orders>=5&&Number.isFinite(row.acos)&&Number.isFinite(refAcos)&&refAcos>0&&row.acos<refAcos*.8)
  return result("keep","维持 / 关注扩量",`ACOS ${(row.acos*100).toFixed(1)}%，低于商品参考值；尚无已验证预算触顶证据，不盲目增加预算。`);
 if(row.orders<3)return result("observe","继续观察","有效订单样本不足或尚未达到无转化排查条件。");
 return result("keep","维持并观察","未达到调整候选条件；结合目标 ACOS、库存及投放策略复核。");
}
export async function loadAdCampaigns(db,owner,scope,window){
 const a=await selectedAdmission(db,owner,scope);if(!a||!dailyDates(window).length)return {};
 const r=await one(db,"SELECT * FROM p02_ad_campaign_diagnostics WHERE owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=?",owner,a.id,a.generation,window.start,window.end);
 return {...parse(r?.snapshot_json,{}),admissionId:a.id,active:r?.lease_until>Date.now()/1000,note:r?.lease_until>Date.now()/1000?"正在读取广告活动与广告组…":r?.note||"",fetchedAt:r?.fetched_at||0};
}
export async function refreshAdCampaigns(db,owner,{admission,sku,start,end},master,{open=icMcpOpen,now=new Date(),detailLimit=6}={}){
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
  const query=async(kind,opts={})=>{
   if(!schemas[kind]||!await authorized())throw Error(kind+":scope");
   const args=adReportParams(schemas[kind],kind,{window,...opts});if(!args)throw Error(kind+":parameters");
   const v=await client.call("action",{toolId:ids[kind],params:args}),e=envelope(v);diagnostics[kind].response=shape(v);
   if(!e)throw Error(kind+":response");
   const limit=args.length??args.page_size??args.pageSize??args.limit;
   const rows=detailRows(e,kind);return {rows,complete:!e.hasMore&&(e.total!==null?rows.length===e.total:!limit||rows.length<limit)};
  };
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
  const selectedRows=candidates?rows.filter(x=>candidates.has(cid(x))):rows;
  const grouped=new Map();
  for(const x of selectedRows){const v=record(x,"campaign");if(!v)continue;const a=grouped.get(v.id);if(!a)grouped.set(v.id,[v]);else a.push(v)}
  // Duplicate campaign identities can occur in report segments; never aggregate or choose arbitrary metrics.
  const campaigns=[...grouped.values()].filter(v=>v.length===1||v.every(x=>JSON.stringify(x)===JSON.stringify(v[0]))).map(v=>v[0]).sort((x,y)=>(y.spend??-1)-(x.spend??-1));
  const skipped=selectedRows.length-campaigns.length;diagnostics.campaign.selected={reports:selectedRows.length,valid:campaigns.length,skipped,candidateCount:candidates?.size??null};
  if(!campaigns.length&&selectedRows.length)throw Error("广告活动身份或币种不能核实");
  // When ASIN-filtered group report is available, use it to restrict campaign list; still require product report to propose any changes.
  if(groupCandidates){for(const c of campaigns){c.groups=groupCandidates.rows.filter(x=>cid(x)===c.id).map(x=>record(x,"group")).filter(Boolean).map(x=>({...x,belongs:true,exclusive:false}));c.detailNote="按 ASIN 筛选的广告组，待广告商品报告核验归属。"}}

  const prior=await one(db,"SELECT snapshot_json,fetched_at FROM p02_ad_campaign_diagnostics WHERE owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=?",...key);
  const old=parse(prior?.snapshot_json,{}),resume=now.getTime()/1000-(prior?.fetched_at||0)<=600&&old.profile===profile&&old.campaigns?.some(c=>!c.detailComplete)&&old.campaigns?.every(c=>campaigns.some(v=>v.id===c.id));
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
     campaigns[i]={...c,groups,exclusive:prev.exclusive,detailComplete:true,detailAttempted:true,detailAt:prev.detailAt||0};continue;
    }
   }
   if(count++>=Math.max(0,Math.min(6,detailLimit))){if(prev?.detailAttempted)c.detailAttempted=true;continue}
   c.detailAttempted=true;
   c.detailAt=Math.floor(now.getTime()/1000);
   try{
    const [gr,pr]=await Promise.all([query("group",{profile,campaign:c.id}),query("product",{profile,campaign:c.id})]);
    const scoped=x=>(!pid(x)||pid(x)===profile)&&(!cid(x)||cid(x)===c.id);
    if(!gr.rows.every(scoped)||!pr.rows.every(scoped))throw Error("report_scope");
    const g=gr.rows.map(x=>record(x,"group")).filter(Boolean);if(g.length!==gr.rows.length||new Set(g.map(x=>x.id)).size!==g.length)throw Error("group_identity");
    const products=pr.rows.map(p=>!asin(p)&&ownSkus.has(p.sku)?{...p,asin:a.asin}:p);
    diagnostics.product.membership={count:products.length,withAsin:products.filter(x=>!!asin(x)).length,withGroup:products.filter(x=>!!gid(x)).length,matched:products.filter(x=>asin(x)===a.asin).length,keys:Object.keys(pr.rows[0]||{}).filter(k=>/asin|sku|ad_group|ad_id|state/i.test(k))};
    const m=membership(g,products,a.asin,pr.complete);
    c.groups=m.groups;c.exclusive=m.exclusive;c.detailComplete=gr.complete&&pr.complete&&m.verified&&m.matched;
    c.detailNote=c.detailComplete?"":"商品归属或广告组报告不完整，暂不做整组调整。";
   }catch(err){c.detailNote="广告组 / 商品报告未取得或参数未通过核验。";diagnostics.group.detailFailure=String(err?.message||"").slice(0,80)}
  }
  snapshot={profile,campaigns,complete:campaignResult.complete&&(!groupCandidates||groupCandidates.complete),window};
  const activeCampaigns=currentAdDiagnosticRows(campaigns);
  note=campaigns.length?currentAdCoverageNote(activeCampaigns)+(campaignResult.complete&&(!groupCandidates||groupCandidates.complete)&&skipped===0?"":" 活动清单可能不完整。"):"领星当前筛选范围未返回广告活动；不等于无广告投放。";
 }catch(err){const known=String(err?.message||"");note=["领星广告店铺或币种未核实","未能唯一匹配当前领星广告授权店铺","广告活动报告返回了非当前店铺或 ASIN 数据","广告活动身份或币种不能核实"].includes(known)?known+"。":"领星广告活动数据未通过接口或范围核验；保留上次有效资料，请重试。";diagnostics.error=/^(shops|campaign|group|product):(scope|parameters|response)$/.test(known)?known:"read_failed"}
 if(await authorized()){
  if(snapshot)await run(db,"UPDATE p02_ad_campaign_diagnostics SET snapshot_json=?,diagnostics_json=?,fetched_at=unixepoch(),note=?,lease_token='',lease_until=0"+where,JSON.stringify(snapshot),JSON.stringify(diagnostics),note,...key,token);
  else await run(db,"UPDATE p02_ad_campaign_diagnostics SET diagnostics_json=?,note=?,lease_token='',lease_until=0"+where,JSON.stringify(diagnostics),note,...key,token);
 }
 return result;
}
export function adCampaignSection({adData={},reference={},sku="",window,marketYear}){
 const historical=adData.campaigns||[],rows=currentAdDiagnosticRows(historical),form=adData.admissionId&&window?'<div class="eo-update"><form method="post" action="/products/ad-campaign-refresh" data-eo-refresh-form>'+Object.entries({admission:adData.admissionId,sku,start:window.start,end:window.end,market_year:marketYear||""}).map(([k,v])=>'<input type="hidden" name="'+E(k)+'" value="'+E(v)+'">').join("")+'<button type="submit">更新广告表现</button></form><small>领星 · 仅查询，不执行广告修改</small></div>':"";
 const show=v=>Number.isFinite(v)?v.toLocaleString("zh-CN",{maximumFractionDigits:2}):"—",pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+"%":"—";
 const advice=(r,g)=>!g&&r.allGroupsStopped?{code:"unknown",label:"无可分析广告组",reason:"该活动已取得的广告组均已暂停或归档，暂不提出竞价、预算或暂停建议。"}:recommendAd(r,reference,{group:g});
 const label=s=>stateEnabled(s)?"投放中":stateDisabled(s)?"已暂停 / 归档":"状态待核实";
 const stats=r=>'<p>花费 '+E(show(r.spend))+' USD · '+E(show(r.clicks))+' 点击 · '+E(show(r.orders))+' 单 · ACOS '+E(pct(r.acos))+'</p>';
 const rank={pause:0,bid:1,budget:2,investigate:3,shared:4,unknown:5,observe:6,keep:7,off:8};
 const allAdvice=rows.flatMap(c=>[[c,advice(c,false)],...(c.groups||[]).map(g=>[g,advice(g,true)])]);
 const counts=Object.fromEntries(Object.keys(rank).map(k=>[k,allAdvice.filter(([,a])=>a.code===k).length]));
 const badge=a=>'<strong style="color:'+({pause:"#a43737",bid:"#a36518",budget:"#147355",keep:"#147355"}[a.code]||"#365568")+'">'+E(a.label)+'</strong>';
 const groupHtml=g=>{const a=advice(g,true);return '<div style="border-top:1px solid #e0e6e9;padding:10px 0"><div><b>'+E(g.name)+'</b> · '+E(label(g.state))+'</div>'+badge(a)+stats(g)+(g.bid!==null&&g.bid!==undefined?'<p>当前组默认竞价 '+E(show(g.bid))+' USD</p>':'')+'<small>'+E(a.reason)+'</small></div>'};
 const sorted=[...rows].sort((x,y)=>Math.min(rank[advice(x,false).code],...(x.groups||[]).map(g=>rank[advice(g,true).code]))-Math.min(rank[advice(y,false).code],...(y.groups||[]).map(g=>rank[advice(g,true).code])));
 const renderCampaign=c=>{const a=advice(c,false),gs=[...(c.groups||[])].sort((x,y)=>rank[advice(x,true).code]-rank[advice(y,true).code]);return '<div class="eo-ad-campaign-item"><div><b>'+E(c.name)+'</b> · '+E(label(c.state))+'</div>'+badge(a)+stats(c)+(c.budget!=null?'<p>当前'+(c.budgetType==="daily"?"每日":c.budgetType==="lifetime"?"总":"")+'预算 '+E(show(c.budget))+' USD'+(c.overBudget?' · 报告显示预算受限':'')+'</p>':'')+'<small>'+E(a.reason)+'</small>'+(gs.length?'<details '+(gs.some(g=>["pause","bid"].includes(advice(g,true).code))?'open':'')+'><summary>查看 '+gs.length+' 个广告组及建议</summary>'+gs.map(groupHtml).join("")+'</details>':'<p>'+E(c.allGroupsStopped?"当前无未暂停、未归档广告组。":c.detailNote||"广告组归属待核验")+'</p>')+'</div>'};
 const list=sorted.slice(0,8).map(renderCampaign).join("")+(sorted.length>8?'<details><summary>其他投放活动（'+(sorted.length-8)+'）</summary><div class="eo-ad-campaign-grid">'+sorted.slice(8).map(renderCampaign).join("")+'</div></details>':"");
 // Older stored successful notices count all historical campaigns. Re-express
 // their coverage without rewriting or deleting the saved business reports.
 const storedNote=adData.note||"",notice=/^已获取 \d+ 个广告活动；\d+ 个未暂停活动中，\d+ 个广告组及商品归属已核验。/.test(storedNote)?currentAdCoverageNote(rows)+(storedNote.includes("活动清单可能不完整")?" 活动清单可能不完整。":""):storedNote;
 return '<section class="eo-ad-diagnostics"><div class="eo-ad-judgement">'+(rows.length?'广告活动诊断 · '+rows.length+' 个活动':historical.length?'当前无可分析广告活动':'广告活动诊断待更新')+'</div>'+(notice?'<p role="status" class="eo-refresh-notice">'+E(notice)+'</p>':'')+(rows.length?'<div class="eo-cvr-grid">'+[["暂停广告组候选",counts.pause],["降竞价候选",counts.bid],["加预算候选",counts.budget],["继续观察 / 维持",counts.observe+counts.keep]].map(([k,v])=>'<div class="eo-cvr-metric"><span>'+E(k)+'</span><strong>'+E(v)+'</strong></div>').join("")+'</div><p>自身参考 ACOS '+E(pct(reference.acos))+' · CPA '+E(show(reference.cpa))+' USD；相对效率参考，非盈利目标。</p><div class="eo-ad-campaign-grid">'+list+'</div><p>已暂停或归档的活动及广告组不参与诊断、建议统计和明细展示。活动报告仍为整个活动的历史统计口径；仅确认商品归属完整且单一 ASIN 才提出整组操作候选。近期广告归因可能回补，所有操作均需人工复核。</p>':historical.length?'<p>已取得的活动均已暂停或归档，不再参与广告诊断。历史统计数据保留；更新后重新判断投放状态。</p>':'<p>更新后显示所属广告活动、广告组、具体调整建议及判断依据；不会以商品汇总数值代替活动分析。</p>')+form+'</section>';
}
