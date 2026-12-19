import {dataTime,timeRange,fetchSpan,timeStamp} from "./p02_data_time.mjs";
import {icAll as all,icOne as one,icRun as run,icParse as parse,icMcpOpen,icConnectionCreds} from "./integration_core.mjs";
import {selectedAdmission,dailyDates,perfWindows,loadP02Conversion,refreshP02Conversion} from "./p02_diagnosis.mjs";
import {loadAdCampaigns,refreshAdCampaigns} from "./p02_ad_campaigns.mjs";

const TOOLS={keyword:"ad_campaign_keyword_report",search:"ad_campaign_search_term_report"};
const E=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const pick=(r,keys)=>keys.map(k=>r?.[k]).find(v=>v!==undefined&&v!==null&&v!=="");
const sid=v=>typeof v==="string"&&v.trim()&&v.length<=200?v.trim():Number.isSafeInteger(v)?String(v):null;
const str=(v,max=300)=>typeof v==="string"?v.trim().slice(0,max):"";
const n=v=>v==null||v===""||typeof v==="boolean"||!Number.isFinite(Number(v))||Number(v)<0?null:Number(v);
const number=(r,keys)=>n(pick(r,keys)),ratio=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&y>0?x/y:null;
const cid=r=>sid(pick(r,["campaign_id","campaignId"])),gid=r=>sid(pick(r,["ad_group_id","adGroupId","group_id","groupId"])),pid=r=>sid(pick(r,["profile_id","profileId"]));
const kid=r=>sid(pick(r,["keyword_id","keywordId","target_id","targetId","keyword_id_str"]));
const enabled=s=>["enabled","active","enable"].includes(s);
const disabled=s=>["paused","archived","disabled","pause","archive"].includes(s);
const asinValue=r=>str(pick(r,["asin","advertised_asin","advertisedAsin"])).toUpperCase();
const currencyOk=r=>{const x=pick(r,["currency_code","currencyCode","currency"]);return !x||["USD","$","US$"].includes(String(x).toUpperCase())};
const isAsinTerm=v=>/^[Bb]0[A-Z0-9]{8}$/i.test(String(v||"").trim());
const affirmative=v=>[true,1,"1","true"].includes(v);
const fresh=(at,now)=>Number.isFinite(at)&&at>0&&now-at<=3600&&at<=now+60;
const signature=c=>JSON.stringify(c.groups.map(g=>g.id).sort());
const PAGE_CAP=3, BATCH=4;
export function eligibleKeywordCampaigns(adData,now=Math.floor(Date.now()/1000),{allowStale=false}={}){
 if(!sid(adData?.profile)||(!allowStale&&!fresh(adData.fetchedAt,now)))return [];
 return (adData.campaigns||[]).filter(c=>enabled(c.state)&&c.detailComplete===true&&(allowStale||fresh(c.detailAt||adData.fetchedAt,now)))
 .map(c=>({...c,groups:(c.groups||[]).filter(g=>g.belongs===true&&g.exclusive===true&&enabled(g.state)&&sid(g.id))})).filter(c=>c.groups.length>0&&sid(c.id));
}
// Live schema preflight: require exact shop profile, full interval and campaign identity.
// If only a campaign filter is available, accept only rows with verified exclusive group IDs.
export function keywordReportParams(schema,{profile,campaign,groups=[],window,page=1,kind="keyword"}={}){
 const props=schema?.properties||{},args={};
 function set(keys,value,required=true){
  const key=keys.find(k=>props[k]);if(!key)return !required;
  const p=props[key];let v=value;
  if(p.type==="array"){v=Array.isArray(v)?v:[v];if(p.items?.type==="integer"||p.items?.type==="number"){v=v.map(Number);if(v.some(x=>!Number.isSafeInteger(x)))return false}}
  else if(Array.isArray(v)){if(v.length!==1)return false;v=v[0]}
  if(p.type==="integer"||p.type==="number"){v=Number(v);if(!Number.isSafeInteger(v))return false}
  if(p.type==="string")v=String(v);
  if(v==null||(p.enum&&!p.enum.includes(v)))return false;args[key]=v;return true;
 }
 if(!profile||!campaign||!dailyDates(window).length||!set(["profile_ids","profile_id","profileIds","profileId"],profile)||!set(["campaign_ids","campaign_id","campaignIds","campaignId"],campaign))return null;
 if(props.profile_id&&!set(["profile_id"],profile))return null;
 if(props.report_date){if(!set(["report_date"],window.start+" - "+window.end))return null}
 else if(!set(["start_date","startDate"],window.start)||!set(["end_date","endDate"],window.end))return null;
 // Only constrain group when exact array or single group is supported; never join IDs for a string filter.
 const gKey=["ad_group_ids","ad_group_id","adGroupIds","adGroupId","group_id"].find(k=>props[k]);
 if(gKey&&groups.length&&(props[gKey].type==="array"||groups.length===1)&&!set([gKey],groups))return null;
 if(props.with_ring&&!set(["with_ring"],props.with_ring.type==="boolean"?false:0))return null;
 if(props.sort_field&&!set(["sort_field"],props.sort_field.enum?.includes("spends")?"spends":props.sort_field.enum?.includes("clicks")?"clicks":"spends"))return null;
 if(props.sort_type&&!set(["sort_type"],"desc"))return null;
 const len=["length","limit","page_size","pageSize"].find(k=>props[k]),p=["page","page_no","pageNum","page_number"].find(k=>props[k]);
 if(len)args[len]=Math.min(300,Number(props[len].maximum)||300);
 if(p)args[p]=page;
 // Aggregation must keep group + keyword identities. Required documented default only if explicitly supplied.
 for(const k of schema?.required||[]){if(k in args)continue;const field=props[k];if(field?.default!==undefined&&["sort_field","sort_type","page","length","page_size","with_ring","aggregate_type","aggregation_type","group_by","group_type","aggregation"].includes(k))args[k]=field.default;else return null}
 return args;
}
const term=(r,kind)=>str(pick(r,kind==="keyword"?["keyword_text","keywordText","keyword","keyword_name","keywordName","targeting_text","targetingText"]:["search_term","searchTerm","customer_search_term","customerSearchTerm","search_text","query","search_keyword","searchKeyword","customer_search_term_text"]));
function envelope(value){
 let v=value;for(let i=0;i<6;i++){if(Array.isArray(v))return {rows:v,total:null};if(!v||typeof v!=="object")return null;for(const k of ["list","rows","records","items","data","result"]){if(Array.isArray(v[k]))return {rows:v[k],total:number(v,["recordsFiltered","total","total_count","totalCount","recordsTotal"]),more:v.hasMore===true||v.has_more===true}}v=v.data??v.result??v.payload}
 return null;
}
export function extractKeywordRows(value,kind,{profile,campaign,groups,asin}){
 const e=envelope(value);if(!e)return null;
 let records=e.rows;
 if(Number.isFinite(e.total)&&records.length>0&&records.some(r=>!cid(r)&&!gid(r)&&!kid(r)&&!term(r,kind))) {
  const totalRows=records.filter(r=>!cid(r)&&!gid(r)&&!kid(r)&&!term(r,kind));
  // An explicit aggregate row has no object or term identity. It is not a keyword.
  if(totalRows.length===1)records=records.filter(r=>r!==totalRows[0]);
 }
 const groupMap=new Map(groups.map(g=>[g.id,g])),rows=[],badScope=records.some(r=>(pid(r)&&pid(r)!==profile)||(cid(r)&&cid(r)!==campaign)||!currencyOk(r));
 if(badScope)return {rows:[],total:e.total,received:records.length,invalid:true,more:e.more};
 for(const r of records){
  const group=groupMap.get(gid(r));if(!group||!term(r,kind))continue;
  if(asinValue(r)&&asinValue(r)!==asin)continue;
  const text=term(r,kind),keywordId=kid(r);
  if(kind==="keyword"&&!keywordId)continue;
  if(isAsinTerm(text)||affirmative(r.is_asin))continue;
  const spend=number(r,["spends","spend","cost","ad_spend"]),sales=number(r,["sales","ad_sales","adSales","attributed_sales"]),orders=number(r,["orders","ad_orders","purchases","attributed_orders"]),clicks=number(r,["clicks","ad_clicks"]),impressions=number(r,["impressions","ad_impressions"]);
  const matchType=str(pick(r,["match_type","matchType","keyword_match_type","target_match_type"])),keywordText=kind==="search"?term(r,"keyword"):"";
  const state=str(pick(r,kind==="keyword"?["keyword_state","keyword_status","state","status"]:["keyword_state","target_state","state","status"])).toLowerCase();
  const bid=number(r,["bid","keyword_bid","keywordBid","target_bid","targetBid","current_bid"]);
  const negative=!!(affirmative(r.is_negative)||affirmative(r.negative)||affirmative(r.st_negative)||affirmative(r.kw_negative)||/negative/i.test(matchType));
  rows.push({term:text,groupId:group.id,groupName:group.name,keywordId,keywordText,matchType,state,negative,bid,spend,sales,orders,clicks,impressions,acos:ratio(spend,sales),cvr:ratio(orders,clicks),cpc:ratio(spend,clicks),cpa:ratio(spend,orders),ctr:ratio(clicks,impressions)});
 }
 return {rows,total:e.total,received:records.length,more:e.more,invalid:false,shape:{keys:Object.keys(records.find(r=>gid(r))||{}).slice(0,170),total:e.total,records:records.length,matched:rows.length}};
}
export function keywordReference(data={}){
 const c=data.current||{},a=c.advertising||{};const spend=a.currency==="USD"?n(a.spend):null,sales=a.currency==="USD"?n(a.sales):null,orders=n(c.adOrders),clicks=n(c.clicks);
 return {acos:ratio(spend,sales),cpa:ratio(spend,orders),cvr:ratio(orders,clicks)};
}
export function recommendKeyword(row,ref,kind="keyword"){
 const out=(code,label,reason)=>({code,label,reason});
 if(row.negative)return out("off","已否定","已设置为否定词，不重复建议。");
 if(kind==="keyword"&&disabled(row.state))return out("off","已暂停 / 归档","不作为当前投放调整对象。");
 if(!Number.isFinite(row.clicks)||!Number.isFinite(row.orders)||!Number.isFinite(row.spend))return out("unknown","数据待补齐","缺少点击、订单或花费，不能判断。");
 const minClicks=Number.isFinite(ref?.cvr)&&ref.cvr>0?Math.max(30,Math.ceil(3/ref.cvr)):30;
 const waste=row.orders===0&&row.clicks>=minClicks&&Number.isFinite(ref?.cpa)&&ref.cpa>0&&row.spend>=2*ref.cpa;
 const cost=row.orders>=3&&Number.isFinite(row.acos)&&Number.isFinite(ref?.acos)&&ref.acos>0&&row.acos>ref.acos*1.3;
 if(kind==="search"){
  if(disabled(row.state)&&waste)return out("off","对应投放已暂停","无需针对已暂停的投放重复否词，重新启用前再核实。");
  if(waste&&!enabled(row.state))return out("investigate","无转化 · 核实投放状态","当前投放状态不明确，核实后再决定是否精准否词。");
  if(waste)return out("negative","精准否词候选",`${row.clicks} 点击、0订单、花费 $${row.spend.toFixed(2)}，超过自身参考CPA两倍；先查相关性和归因，确认后在所属广告组添加精准否定，不直接广泛否词。`);
  if(row.orders>=3&&Number.isFinite(row.acos)&&Number.isFinite(ref?.acos)&&ref.acos>0&&row.acos<ref.acos*.8)return out("harvest","提取为精准投放候选","搜索词有实际转化且相对效率较好；核实是否已有精准投放，不重复添加。");
  if(row.orders===0&&row.clicks>=minClicks)return out("investigate","排查无转化搜索词","点击样本较多且无订单，但未满足精准否定候选条件。");
  if(cost)return out("investigate","排查高成本搜索词","有转化但成本偏高，先检查对应投放词与出价，不能直接给买家搜索词调竞价。");
  return out("observe","维持 / 观察","未达到明确调整门槛；结合搜索意图和样本复核。");
 }
 if(!enabled(row.state)){
  if(waste||cost)return out("investigate","高成本 · 核实状态","投放状态未核实；先定位关键词的当前状态，不直接暂停或调价。");
  return out("unknown","状态待核实","未取得明确投放状态，不直接建议调整。");
 }
 if(waste)return out("pause","暂停 / 删除候选",`${row.clicks} 点击、0订单、花费 $${row.spend.toFixed(2)}，超过自身参考CPA两倍。优先暂停，复核归因及词价值后再决定是否删除/归档。`);
 if(cost)return out("down","降低竞价候选",`ACOS ${(row.acos*100).toFixed(1)}%，高于自身参考 ${(ref.acos*100).toFixed(1)}% 的1.3倍。`+(Number.isFinite(row.bid)&&row.bid>0?`当前竞价 $${row.bid.toFixed(2)}，可考虑小幅约10%试调，验证效果后再调整。`:"核实当前关键词出价，再做小步测试。"));
 if(row.orders>=5&&Number.isFinite(row.acos)&&Number.isFinite(ref?.acos)&&ref.acos>0&&row.acos<ref.acos*.8)return out("up","维持 / 提价测试候选","转化稳定且相对效率较好；先核实库存、盈利目标和流量受限，再考虑小幅提高竞价。");
 if(row.orders===0&&row.clicks>=minClicks)return out("investigate","排查无转化关键词","点击较多但未达到暂停候选的成本条件，先核对相关性与归因。");
 return out(row.orders>=3?"keep":"observe",row.orders>=3?"维持投放":"继续观察","当前未达到调整门槛；不因少量样本直接删词。");
}
const keyFields="owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=?";
export async function loadKeywordAnalysis(db,owner,scope,window,adData=null,now=Math.floor(Date.now()/1000)){
 const a=await selectedAdmission(db,owner,scope);if(!a||!dailyDates(window).length)return {};
 adData=adData||await loadAdCampaigns(db,owner,scope,window);
 const campaigns=eligibleKeywordCampaigns(adData,now),historical=eligibleKeywordCampaigns(adData,now,{allowStale:true}),map=new Map(historical.map(c=>[c.id,c])),currentScope=new Set(campaigns.map(c=>c.id)),key=[owner,a.id,a.generation,window.start,window.end];
 const session=await one(db,"SELECT * FROM p02_keyword_analysis_runs WHERE "+keyFields,...key);
 const reports=await all(db,"SELECT * FROM p02_keyword_analysis_reports WHERE "+keyFields,...key),entries={keyword:[],search:[]},coverage={keyword:0,search:0},partial={keyword:0,search:0};
 for(const r of reports){const c=map.get(r.campaign_id);if(!c||r.profile_id!==adData.profile||r.group_signature!==signature(c)||!TOOLS[r.report_type])continue;
  const latest=r.run_id===session?.run_id&&currentScope.has(r.campaign_id)&&fresh(r.fetched_at,now);
  for(const k of parse(r.data_json,[])){if(!c.groups.some(g=>g.id===k.groupId)||isAsinTerm(k.term))continue;entries[r.report_type].push({...k,campaignId:c.id,campaignName:c.name,fetchedAt:r.fetched_at,latest,complete:!!r.complete})}
  if(latest&&r.complete)coverage[r.report_type]++;else if(latest)partial[r.report_type]++;
 }
 const active=(adData.campaigns||[]).filter(c=>enabled(c.state));
 return {admissionId:a.id,window,entries,coverage,partial,eligible:campaigns.length,active:active.length,groupCount:campaigns.reduce((sum,c)=>sum+c.groups.length,0),verified:active.filter(c=>c.detailComplete).length,runId:session?.run_id||"",note:session?.lease_until>now?"正在获取关键词和搜索词…":historical.length&&!campaigns.length?"广告归属核验已过期，显示原周期上次有效资料；更新后重新判断。":session?.note||"",finished:!!session?.finished,updatedAt:session?.updated_at||0,sourceAt:adData.fetchedAt||0};
}
export async function refreshKeywordAnalysis(db,owner,{admission,sku,start,end,continuation=""},master,{open=icMcpOpen,now=new Date()}={}){
 const window={start,end},days=dailyDates(window).length,at=Math.floor(now.getTime()/1000);
 if(!days||end>perfWindows(now)[0].end||typeof admission!=="string"||!admission||admission.length>160||typeof sku!=="string"||sku.length>300)return null;
 const row=await one(db,"SELECT * FROM ic_product_admissions WHERE owner_id=? AND id=?",owner,admission);if(!row)return null;
 const scope={customerId:row.customer_id,connectionName:row.connection_name,storeId:row.store_id,asin:row.asin,sku},a=await selectedAdmission(db,owner,scope);if(a?.id!==row.id||a.generation!==row.generation)return null;
 const key=[owner,a.id,a.generation,start,end],result={scope,product:{storeId:a.store_id,asin:a.asin,sku},days,more:false,runId:""},prev=await one(db,"SELECT * FROM p02_keyword_analysis_runs WHERE "+keyFields,...key);
 if(continuation&&(!prev||prev.run_id!==continuation||prev.finished))return result;
 const newRun=!continuation,runId=newRun?crypto.randomUUID():continuation,lease=crypto.randomUUID(),attempted=new Set(newRun?[]:parse(prev.attempted_json,[]));
 let membershipAttempts=newRun?0:prev.membership_attempts,diagnostics=newRun?{}:parse(prev.diagnostics_json,{}),note="",more=false,lightweight=false;
 const claim=await run(db,`INSERT INTO p02_keyword_analysis_runs(owner_id,admission_id,generation,start_date,end_date,run_id,lease_token,lease_until) VALUES(?,?,?,?,?,?,?,unixepoch()+120) ON CONFLICT(owner_id,admission_id,generation,start_date,end_date) DO UPDATE SET run_id=excluded.run_id,attempted_json=?,membership_attempts=?,diagnostics_json=?,finished=0,lease_token=excluded.lease_token,lease_until=excluded.lease_until WHERE p02_keyword_analysis_runs.lease_until<=unixepoch()`,...key,runId,lease,JSON.stringify([...attempted]),membershipAttempts,JSON.stringify(diagnostics));
 if(!claim.meta?.changes)return result;
 const authorized=async()=>{const c=await selectedAdmission(db,owner,scope);return c?.id===a.id&&c.generation===a.generation};
 try{
  const conn=await one(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND source_type='lingxing_mcp' AND config_status='enabled' AND auth_status='valid' AND conn_status<>'error'",owner,a.connection_id);
  if(!conn)throw Error("领星 MCP 不可用");
  let ad=await loadAdCampaigns(db,owner,scope,window),available=eligibleKeywordCampaigns(ad,at),queue=available.filter(c=>Object.keys(TOOLS).some(k=>!attempted.has(c.id+":"+k)));
  const inScope=(ad.campaigns||[]).filter(c=>enabled(c.state)),missing=!fresh(ad.fetchedAt,at)||inScope.some(c=>!c.detailComplete||!fresh(c.detailAt||ad.fetchedAt,at));
  // A separate request phase avoids overloading a Worker with ad ownership and keyword-report calls.
  const own=await loadP02Conversion(db,owner,scope,window).catch(()=>({})),refs=keywordReference(own);
  if(!attempted.has("__reference__")&&(!Number.isFinite(refs.acos)||!Number.isFinite(refs.cpa))&&!own.active){
   lightweight=true;attempted.add("__reference__");
   await refreshP02Conversion(db,owner,{admission,sku,start,end,includeMarket:false},master,{open,now});
   more=true;note="已请求当前周期自身广告效率参考，继续核实关键词数据。";
  }else if(!queue.length&&missing&&membershipAttempts<6){
   lightweight=true;const before=available.length;
   await refreshAdCampaigns(db,owner,{admission,sku,start,end},master,{open,now,detailLimit:6});
   membershipAttempts++;
   ad=await loadAdCampaigns(db,owner,scope,window);available=eligibleKeywordCampaigns(ad,at);
   const next=available.filter(c=>Object.keys(TOOLS).some(k=>!attempted.has(c.id+":"+k)));
   more=next.length>0||membershipAttempts<6&&available.length>before;
   note=more?`正核实当前 ASIN 广告组归属 · 已确认 ${available.length} 个可分析活动，继续获取关键词。`:"尚未取得更多可独立归属于当前 ASIN 的投放组；可先更新广告表现后重试。";
  }else if(queue.length){
   const cred=await icConnectionCreds(db,owner,master,conn),client=await open(cred.address,cred.key,10000,cred.header_name,undefined,true),schemas={};
   for(const [k,toolId] of Object.entries(TOOLS)){try{const f=await client.call("search",{toolId}),d=f?.data?.data??f?.data??{},s=typeof d.inputSchema==="string"?parse(d.inputSchema,{}):d.inputSchema||{};
    diagnostics[k]={read:d.toolType==="read",required:s.required||[],properties:Object.fromEntries(Object.entries(s.properties||{}).map(([k,p])=>[k,{type:p.type,enum:p.enum,default:p.default,maximum:p.maximum,items:p.items?.type,description:(s.required||[]).includes(k)?str(p.description,180):undefined}]))};
    if(d.toolType==="read")schemas[k]=s;
   }catch{diagnostics[k]={error:"schema_unavailable"}}}
   let saved=0,calls=0;
   for(const c of queue.slice(0,BATCH)){
    for(const [k,toolId] of Object.entries(TOOLS)){
     const mark=c.id+":"+k;if(attempted.has(mark))continue;
     if(calls>=12)continue;
     attempted.add(mark);
     if(!schemas[k]||!await authorized())continue;
     let items=[],received=0,complete=false,valid=false;
     try{
      for(let page=1;page<=PAGE_CAP&&calls<12;page++){
       const args=keywordReportParams(schemas[k],{profile:ad.profile,campaign:c.id,groups:c.groups.map(g=>g.id),window,page,kind:k});if(!args){diagnostics[k].failure="parameters";break}
       const raw=await client.call("action",{toolId,params:args});calls++;
       const r=extractKeywordRows(raw,k,{profile:ad.profile,campaign:c.id,groups:c.groups,asin:a.asin});
       if(!r||r.invalid){diagnostics[k].failure="response_scope";break}
       diagnostics[k].response=r.shape;valid=true;items.push(...r.rows);received+=r.received;
       const limit=args.length??args.limit??args.pageSize??args.page_size;
       if(!r.more&&(r.total!==null?received>=r.total:!limit||r.received<limit)){complete=true;break}
       if(!r.received||!["page","page_no","pageNum","page_number"].some(p=>p in args))break;
      }
      if(!valid||!await authorized())continue;
      // Do not sum repeated or partitioned rows, or choose arbitrary conflicting data.
      const map=new Map();for(const r of items){const identity=k==="keyword"?r.groupId+"|"+r.keywordId:r.groupId+"|"+(r.keywordId||"")+"|"+r.keywordText+"|"+r.term+"|"+r.matchType;const same=map.get(identity);if(!same)map.set(identity,[r]);else same.push(r)}
      const normalized=[...map.values()].filter(r=>r.length===1||r.every(v=>JSON.stringify(v)===JSON.stringify(r[0]))).map(r=>r[0]);
      if(normalized.length<map.size)complete=false;
      if(normalized.length>800){normalized.length=800;complete=false}
      // Empty matched results with nonempty unmatched rows are not evidence of zero applicable keywords.
      if(received>0&&!normalized.length){diagnostics[k].failure="no_verified_rows";continue}
      await run(db,`INSERT INTO p02_keyword_analysis_reports(owner_id,admission_id,generation,start_date,end_date,campaign_id,report_type,data_json,profile_id,group_signature,run_id,fetched_at,complete)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,unixepoch(),? WHERE EXISTS(SELECT 1 FROM p02_keyword_analysis_runs WHERE ${keyFields} AND run_id=? AND lease_token=? AND lease_until>unixepoch())
      ON CONFLICT(owner_id,admission_id,generation,start_date,end_date,campaign_id,report_type) DO UPDATE SET data_json=excluded.data_json,profile_id=excluded.profile_id,group_signature=excluded.group_signature,run_id=excluded.run_id,fetched_at=excluded.fetched_at,complete=excluded.complete`,...key,c.id,k,JSON.stringify(normalized),ad.profile,signature(c),runId,complete?1:0,...key,runId,lease);
      saved++;
     }catch{diagnostics[k].failure="report_read"}
    }
   }
   const remaining=available.some(c=>Object.keys(TOOLS).some(k=>!attempted.has(c.id+":"+k)));
   more=(remaining||missing&&membershipAttempts<6)&&saved>0;
   note=saved?`已更新 ${saved} 份关键词/搜索词报告。`+(more?" 正在分批补齐其他活动。":" 未通过范围或字段校验的报告不生成建议。"):"领星报告未返回可核验的关键词或搜索词数据；请重试，未取得字段不补零。";
  }else note="当前期间未发现已核验且独占本 ASIN 的在投广告组；共享组和未核验组不生成关键词调整建议。";
 }catch(err){note=err?.message==="领星 MCP 不可用"?"当前没有有效领星 MCP 数据源。":"读取关键词报告失败，保留上次有效资料，可重试。";more=false}
 if(await authorized()){
  await run(db,"UPDATE p02_keyword_analysis_runs SET attempted_json=?,diagnostics_json=?,membership_attempts=?,note=?,updated_at=unixepoch(),finished=?,lease_token='',lease_until=0 WHERE "+keyFields+" AND lease_token=? AND run_id=?",JSON.stringify([...attempted]),JSON.stringify(diagnostics),membershipAttempts,note,more?0:1,...key,lease,runId);
 }
 return {...result,more,runId,lightweight,note};
}
export function keywordAnalysisCard({data={},reference={},sku="",asin="",window=data.window,marketYear=""}={}){
 const curr=data.entries||{},fmt=v=>Number.isFinite(v)?v.toLocaleString("zh-CN",{maximumFractionDigits:2}):"—",pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+"%":"—";
 const allRows=Object.keys(TOOLS).flatMap(k=>(curr[k]||[]).map(r=>({...r,kind:k,advice:r.latest?recommendKeyword(r,reference,k):{code:"unknown",label:"上次有效资料 · 待更新",reason:"本轮未核实，暂不作为当前操作依据。"}})));
 const priority={pause:0,negative:1,down:2,investigate:3,up:4,harvest:5,keep:6,observe:7,unknown:8,off:9};
 const rating=a=>({pause:"#a43737",negative:"#a43737",down:"#9a6017",investigate:"#9a6017",up:"#157353",harvest:"#157353",keep:"#157353"}[a.code]||"#455f6e");
 const tally=code=>allRows.filter(r=>r.latest&&r.advice.code===code).length;
 const form=data.admissionId&&window?'<div class="eo-update"><form method="post" action="/products/keyword-analysis-refresh" data-kw-analysis-form>'+Object.entries({admission:data.admissionId,sku,start:window.start,end:window.end,market_year:marketYear,...(!data.finished&&data.runId?{continuation:data.runId}:{})}).map(([k,v])=>'<input type="hidden" name="'+E(k)+'" value="'+E(v)+'">').join("")+'<button type="submit">更新关键词分析</button></form><small>领星 · 仅分析，不执行修改</small></div>':"";
 const rows=k=>allRows.filter(r=>r.kind===k).sort((a,b)=>Number(b.latest)-Number(a.latest)||priority[a.advice.code]-priority[b.advice.code]||(b.spend??-1)-(a.spend??-1));
 const table=(rs,k)=>'<div style="max-height:440px;overflow:auto;border:1px solid #e0e6e9;border-radius:6px"><table style="width:100%;border-collapse:collapse;font-size:12px"><thead style="position:sticky;top:0;background:#f1f5f7;z-index:1"><tr><th style="text-align:left;padding:8px">关键词 / 所属投放</th><th style="text-align:left;padding:8px">实际指标</th><th style="text-align:left;padding:8px">运营建议</th></tr></thead><tbody>'+rs.map(r=>'<tr style="border-top:1px solid #e0e6e9;vertical-align:top"><td style="padding:8px;overflow-wrap:anywhere"><b>'+E(r.term)+'</b><small style="display:block">'+E(r.matchType||"匹配方式待获取")+'</small><small style="display:block">'+E(r.campaignName)+'<br>'+E(r.groupName)+'</small>'+(k==="search"&&r.keywordText?'<small>对应投放词：'+E(r.keywordText)+'</small>':'')+(!r.latest?'<small>上次有效报告 · 本轮未更新</small>':!r.complete?'<small>报告部分读取</small>':'')+'</td><td style="padding:8px;white-space:nowrap">'+(k==="keyword"?'竞价 $'+E(fmt(r.bid))+'<br>':'')+'点击 '+E(fmt(r.clicks))+'<br>订单 '+E(fmt(r.orders))+'<br>花费 $'+E(fmt(r.spend))+'<br>ACOS '+E(pct(r.acos))+'<br>CVR '+E(pct(r.cvr))+'<br>CPC $'+E(fmt(r.cpc))+'</td><td style="padding:8px"><strong style="color:'+rating(r.advice)+'">'+E(r.advice.label)+'</strong><small style="display:block">'+E(r.advice.reason)+'</small></td></tr>').join("")+'</tbody></table></div>';
 const pages=(rs,k,max)=>table(rs.slice(0,max),k)+Array.from({length:Math.max(0,Math.ceil(rs.length/max)-1)},(_,i)=>'<details class="eo-sales-basis"><summary>第 '+(i+2)+' 页（'+(max*(i+1)+1)+'–'+Math.min(rs.length,max*(i+2))+'）</summary>'+table(rs.slice(max*(i+1),max*(i+2)),k)+'</details>').join("");
 const section=(kind,title)=>{const rs=rows(kind),needs=rs.filter(r=>["pause","negative","down","investigate","up","harvest"].includes(r.advice.code)),others=rs.filter(r=>!needs.includes(r));return '<div style="margin-top:12px"><div class="eo-tile-head"><h5>'+title+'</h5><small>'+rs.length+' 项</small></div><p>已完整读取 '+(data.coverage?.[kind]||0)+' / '+(data.eligible||0)+' 个可分析活动'+(data.partial?.[kind]?' · '+data.partial[kind]+' 份报告部分读取':'')+'</p>'+(needs.length?pages(needs,kind,120):'<p>'+E(rs.length?"暂未识别达到操作门槛的词。":"尚未取得可核验报告。")+'</p>')+(others.length?'<details class="eo-sales-basis"><summary>维持、观察及其他词（'+others.length+'）</summary>'+pages(others,kind,150)+'</details>':'')+'</div>'};
 return '<article class="eo-tile" id="eo-keyword-analysis"><div class="eo-tile-head"><h4>关键词分析</h4></div>'+dataTime(timeRange(window)+" · 美西时间",[["有效关键词及搜索词报告获取（北京时间）",fetchSpan(allRows.map(r=>r.fetchedAt))],["广告组归属报告获取（北京时间）",timeStamp(data.sourceAt)]])+'<p>'+E(asin?"当前 ASIN "+asin:"当前 ASIN")+(window?' · '+E(window.start+" 至 "+window.end):'')+' · 领星实际投放</p><p class="eo-refresh-notice" data-kw-note role="status" '+(!data.note?'hidden':'')+'>'+E(data.note||"")+'</p>'+(allRows.length?'<div class="eo-cvr-grid">'+[["暂停 / 删除候选",tally("pause")],["降低竞价候选",tally("down")],["精准否词候选",tally("negative")],["提价测试 / 精准投放",tally("up")+tally("harvest")]].map(([label,v])=>'<div class="eo-cvr-metric"><span>'+E(label)+'</span><strong>'+E(v)+'</strong></div>').join("")+'</div>':'<div class="eo-ad-judgement">关键词诊断待更新</div>')+'<p>可分析 '+(data.eligible||0)+' / '+(data.active||0)+' 个在投活动 · '+(data.groupCount||0)+' 个已核验独占广告组</p><p>自身参考 ACOS '+E(pct(reference.acos))+' · CPA $'+E(fmt(reference.cpa))+'；并非盈利目标。</p>'+section("keyword","广告投放关键词")+section("search","买家搜索词")+'<details class="eo-sales-basis"><summary>分析规则及范围</summary><p>只读取准确店铺、所选周期、当前 ASIN 已核验独占的在投广告组，不使用父体词库或其他子体数据，搜索词中的商品 ASIN 投放位置不作为关键词。点击至少30次（按自身转化率推高门槛）、无订单且花费达到参考 CPA 两倍才进入暂停/精准否定候选。至少3单且ACOS超过参考值1.3倍进入降价候选；至少5单且低于参考值0.8倍进入提价测试候选。近期广告归因可能回补；筛选词及广告组归属不足时不作全组判断。所有操作人工确认。缺失不补零。</p></details>'+form+'</article>';
}
