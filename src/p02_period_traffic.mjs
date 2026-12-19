import {icAll as all,icOne as one,icRun as run,icParse as parse,icMcpOpen,icConnectionCreds,recordRun} from "./integration_core.mjs";
import {dailyDates,selectedAdmission,sifTrafficOverviewSummary} from "./p02_diagnosis.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";
const OVERVIEW="ops_get_listing_traffic_overview",TREND="ops_get_asin_traffic_trend";
const keySql="owner_id=? AND admission_id=? AND generation=? AND start_date=? AND end_date=?";
export const periodTrafficTool=days=>[7,30].includes(days)?OVERVIEW:TREND;
const points=raw=>{const x=typeof raw==="object"&&raw!==null?raw.score:raw;return typeof x==="number"&&Number.isFinite(x)&&x>=0?x:null};
// A sum of exact dated daily scores is not the SIF overview exposure score.
// No normalization of missing channels and no extrapolation from partial days.
export function datedTraffic(payload,asin,window){
 const d=payload?.data?.data??payload?.data??payload,dates=dailyDates(window);
 if(!d||d.asin!==asin||d.country&&d.country!=="US"||d.listingSearch===true||d.isListingSearch===true||!Array.isArray(d.dates)||!dates.length||new Set(d.dates).size!==d.dates.length||d.dates.some(v=>!dates.includes(v)))return null;
 const lookup=new Map(d.dates.map((v,i)=>[v,i])),incomplete=d.latest_point_complete===false?d.latest_point_date||d.dates.at(-1):"";
 const keys=["totalScore","nfScore","adScore","spScore","recSpScore","sbScore","sbvScore"];
 const series=Object.fromEntries(keys.map(key=>[key,dates.map(date=>date===incomplete||!Array.isArray(d[key])||d[key].length!==d.dates.length?null:points(d[key][lookup.get(date)]))]));
 const sum=k=>series[k].every(n=>n!==null)?series[k].reduce((a,b)=>a+b,0):null;
 const total=sum("totalScore"),organic=sum("nfScore"),ad=sum("adScore");
 const valid=series.totalScore.filter(x=>x!==null).length,ratio=(x,base)=>x!==null&&base!==null&&base>0&&x<=base?x/base:null;
 const row=(key,name,score,base)=>score===null?null:{key,name,score,ratio:ratio(score,base)};
 const same=(a,b,c)=>[a,b,c].every(Number.isFinite)&&Math.abs(a+b-c)<=Math.max(.01,c*.005);
 const comparable=same(organic,ad,total);
 const channels=[["spScore","SP(常规)"],["recSpScore","SP(推荐)"],["sbScore","SB(常规)"],["sbvScore","SB(视频)"]];
 const coverage=channels.map(([k])=>sum(k)),channelsAligned=coverage.every(Number.isFinite)&&Number.isFinite(ad)&&Math.abs(coverage.reduce((a,b)=>a+b,0)-ad)<=Math.max(.01,ad*.005);
 if(!valid&&keys.every(k=>series[k].every(v=>v===null)))return null;
 return {source:TREND,asin,period:window.start+" 至 "+window.end,mode:"dated",window,total,valid,totalDays:dates.length,overview:[row("nf","自然流量",organic,comparable?total:null),row("ad","广告流量",ad,comparable?total:null)].filter(Boolean),ad:channels.map(([k,n],i)=>row(k,n,coverage[i],channelsAligned?ad:null)).filter(Boolean),recommend:[],note:"逐日流量分合计；仅完整覆盖的渠道计算，非SIF概览得分。推荐来源细分仅支持近7/30天概览。"};
}
export async function loadPeriodTraffic(db,owner,scope,window){
 const a=await selectedAdmission(db,owner,scope);if(!a)return {};
 const r=await one(db,"SELECT *,unixepoch() AS now FROM p02_period_traffic WHERE "+keySql,owner,a.id,a.generation,window.start,window.end);
 return {observation:r?.fetched_at?parse(r.snapshot_json,{}):null,fetchedAt:r?.fetched_at||0,active:r?.lease_until>r?.now,note:r?.lease_until>r?.now?"正在读取所选周期流量…":r?.note||""};
}
export async function refreshPeriodTraffic({db,owner,scope,window,master,open=icMcpOpen,force=true,now=new Date()}){
 const days=dailyDates(window).length;if(![7,14,30,90,180].includes(days))return "周期无效。";
 const a=await selectedAdmission(db,owner,scope);if(!a)return "当前商品准入待核实。";
 const tool=periodTrafficTool(days),key=[owner,a.id,a.generation,window.start,window.end],old=await loadPeriodTraffic(db,owner,scope,window);
 if(!force&&old.fetchedAt&&now.getTime()/1000-old.fetchedAt<21600)return "所选周期流量已获取。";
 const candidates=await all(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
 AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
 AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
 AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified','active')) LIMIT 2`,owner,a.customer_id,a.customer_id,tool);
 if(candidates.length!==1)return "SIF流量接口未唯一授权或尚未发现。";
 const token=crypto.randomUUID(),claim=await run(db,"INSERT INTO p02_period_traffic(owner_id,admission_id,generation,start_date,end_date,lease_token,lease_until,attempted_at) VALUES(?,?,?,?,?,?,unixepoch()+60,unixepoch()) ON CONFLICT(owner_id,admission_id,generation,start_date,end_date) DO UPDATE SET lease_token=excluded.lease_token,lease_until=excluded.lease_until,attempted_at=excluded.attempted_at WHERE p02_period_traffic.lease_until<=unixepoch()",...key,token);
 if(!claim.meta?.changes)return "本周期流量正在读取。";
 const conn=candidates[0],started=Date.now(),where=" WHERE "+keySql+" AND lease_token=?";let note="",result=null;
 try{
  const cred=sifTransportConfig(await icConnectionCreds(db,owner,master,conn)),client=await open(cred.address,cred.key,16000,cred.header_name,"2025-06-18",true);
  const quotaRaw=await client.call("query_quota",{}),quota=quotaRaw?.data?.data??quotaRaw?.data??quotaRaw;
  if(quota?.remainingTotal==null||!Number.isFinite(Number(quota.remainingTotal))||Number(quota.remainingTotal)<3){note="SIF 可用额度不足或未核实，未查询流量。";return note;}
  if(tool===OVERVIEW){
   const raw=await client.call(tool,{asin:a.asin,country:"US",isListingSearch:false,timePieceType:"latelyDay",timePieceValue:String(days),returnFields:["total","overview","ad","recommend"]});
   result=sifTrafficOverviewSummary(raw,a.asin,Math.floor(now.getTime()/1000),days);
   if(result)result={...result,mode:"relative",note:"SIF 原生近"+days+"天概览；截止日以SIF数据为准，不宣称与领星自然日完全一致。"};
  }else{
   const payload=await client.call(tool,{asin:a.asin,country:"US",listingSearch:false,granularity:"day",beginDate:window.start,endDate:window.end,returnFields:["asin","dates","totalScore","nfScore","adScore","spScore","recSpScore","sbScore","sbvScore","latest_point_date","latest_point_complete"]});
   result=datedTraffic(payload,a.asin,window);
   if(result)result.checkedAt=Math.floor(now.getTime()/1000);
  }
  const cur=await selectedAdmission(db,owner,scope);
  if(cur?.id!==a.id||cur.generation!==a.generation)result=null;
  if(result){const saved=await run(db,"UPDATE p02_period_traffic SET snapshot_json=?,fetched_at=unixepoch()"+where+" AND lease_until>unixepoch() AND EXISTS(SELECT 1 FROM ic_product_admissions a WHERE a.owner_id=p02_period_traffic.owner_id AND a.id=p02_period_traffic.admission_id AND a.generation=p02_period_traffic.generation AND a.ops_enabled=1 AND a.external_accessible=1)",JSON.stringify(result),...key,token);if(!saved.meta?.changes)result=null}
  note=result?(result.mode==="dated"?"已读取所选周期 "+result.valid+"/"+days+" 天有效总流量分；缺失不补零。":"已更新 SIF 原生近"+days+"天流量构成。"):"SIF 未返回匹配当前ASIN与周期的流量数据，已保留本周期有效历史。";
 }catch{note="SIF 流量读取失败，已保留本周期有效历史，请重试。"}
 finally{await recordRun(db,owner,{connectionId:conn.id,toolId:tool,customerId:a.customer_id,storeId:a.store_id,featureKey:"p02.period_traffic",status:result?"success":"error",durationMs:Date.now()-started,requestSummary:{asin:a.asin,window,days},responseSummary:{mode:result?.mode,validDays:result?.valid,note},errorMessage:result?"":note}).catch(()=>{});await run(db,"UPDATE p02_period_traffic SET note=?,lease_token='',lease_until=0"+where,note,...key,token).catch(()=>{});}
 return note;
}
