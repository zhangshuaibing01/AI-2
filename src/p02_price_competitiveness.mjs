import {parentMarketScope,loadCompetitorSnapshots,normalizeSifProfiles} from "./p04_competitors.mjs";
import {directSalesCohort,recentMonth} from "./p02_market_annual.mjs";
import {selfArgs} from "./keywords_core.mjs";
import {icConnectionCreds,icMcpOpen,recordRun} from "./integration_core.mjs";
import {sifTransportConfig} from "./sif_mcp.mjs";

const US="ATVPDKIKX0DER",TOOL="market_get_asin_profile",PRICE_MAX_AGE=48*3600,POINTS=2,MAX_ASINS=20;
const where="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
const all=async(db,q,...a)=>(await db.prepare(q).bind(...a).all()).results||[];
const parse=s=>{try{return JSON.parse(s||"{}")||{}}catch{return {}}};
const positive=x=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const cents=x=>Math.round(x*100);
const fresh=(at,now)=>Number(at)>0&&Number(at)<=now+300&&now-Number(at)<=PRICE_MAX_AGE;
const quantile=(vs,q)=>{const x=(vs.length-1)*q,i=Math.floor(x);return vs[i]+(vs[Math.min(i+1,vs.length-1)]-vs[i])*(x-i)};
const authorizedMember=(m,s)=>m?.id&&Number.isInteger(m.generation)&&m.asin===s.asin&&m.store_id===s.storeId&&m.customer_id===s.customerId&&m.connection_name===s.connectionName;
async function checkMember(db,owner,scope,member){
 if(!authorizedMember(member,scope))return false;
 const r=await all(db,"SELECT a.id FROM ic_product_admissions a JOIN ic_connections c ON c.id=a.connection_id AND c.owner_id=a.owner_id JOIN ic_stores s ON s.owner_id=a.owner_id AND s.connection_id=a.connection_id AND s.customer_id=a.customer_id AND s.store_key=a.store_id WHERE a.owner_id=? AND a.id=? AND a.generation=? AND a.asin=? AND a.customer_id=? AND a.store_id=? AND a.connection_name=? AND a.connection_id=? AND a.ops_enabled=1 AND a.external_accessible=1 AND a.identity_verified=1 AND a.status NOT IN ('disabled','blocked','auth_invalid') AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status<>'error' AND s.auth_status='valid' AND s.mapping_status<>'conflict' AND s.marketplace_id=?",owner,member.id,member.generation,scope.asin,scope.customerId,scope.storeId,scope.connectionName,member.connection_id,scope.marketplaceId);
 return r.length===1;
}
export function pricePosition({own=null,ownAt=0,records=[],total=records.length,now=new Date()}={}){
 const time=Math.floor(now.getTime()/1000);
 const valid=records.filter(r=>positive(r.price)&&fresh(r.at,time)).sort((a,b)=>a.price-b.price||String(a.asin).localeCompare(String(b.asin)));
 const ownPrice=positive(own)&&fresh(ownAt,time)?own:null;
 const result={own:ownPrice,ownAt,valid:valid.length,total,rows:valid,missing:Math.max(0,total-valid.length),rank:null,ties:0,median:null,min:null,max:null,p25:null,p75:null,gap:null,position:"待判断",label:"待判断",tone:"missing",note:"",pending:0,source:"SIF 美国站 · 单ASIN价格快照"};
 if(valid.length){
  const values=valid.map(r=>r.price);result.min=values[0];result.max=values.at(-1);result.median=quantile(values,.5);result.p25=quantile(values,.25);result.p75=quantile(values,.75);
 }
 if(!total){result.note="请先在竞品库录入直接竞品 ASIN。";return result;}
 if(ownPrice===null){result.note="自身 SIF 同口径报价尚未获取或已超过48小时，请更新价格对比。";return result;}
 if(!valid.length){result.note="尚无48小时内的有效竞品报价，请更新价格对比。";return result;}
 result.rank=1+valid.filter(r=>cents(r.price)<cents(ownPrice)).length;
 result.ties=valid.filter(r=>cents(r.price)===cents(ownPrice)).length;
 result.gap=(ownPrice/result.median-1)*100;
 result.position=ownPrice<result.min?"低于样本最低价":ownPrice>result.max?"高于样本最高价":ownPrice<result.p25?"偏低价格带":ownPrice>result.p75?"偏高价格带":"主流价格带";
 if(valid.length<5||valid.length/total<.8){result.note="有效样本不足（至少5个且覆盖80%），价格位置仅供参考，暂不判断竞争力。";return result;}
 if(result.gap<=-10){result.label="价格有优势";result.tone="good";result.note="自身同口径报价低于直接竞品中位价，具备相对价格优势；仍需核对利润、品质及配置。";}
 else if(result.gap>=10){result.label="价格偏高";result.tone="warning";result.note="自身报价高于直接竞品中位价，价格竞争压力偏大；核实配置、评价及转化是否支持溢价，不建议仅凭价格降价。";}
 else {result.label="价格接近主流";result.tone="neutral";result.note="自身报价与直接竞品中位价接近，未见明显价格劣势或优势；结合转化、评价与产品差异判断。";}
 return result;
}
async function readInputs({db,owner,scope,product,member,competitors,now}){
 if(scope.marketplaceId!==US||!authorizedMember(member,scope))return {records:[],own:null,ownAt:0,total:0,denied:true};
 const parent=parentMarketScope(scope,product);
 const rows=competitors??await all(db,"SELECT * FROM market_competitors WHERE "+where+" AND monitor_status='active'",...selfArgs(owner,parent));
 const cohort=await directSalesCohort({db,owner,scope,product,member,competitors:rows,month:recentMonth(now)});
 const ids=cohort.map(r=>r.id);
 const [snapshots,quotes,ownRows]=await Promise.all([
  loadCompetitorSnapshots(db,owner,parent),
  all(db,"SELECT * FROM p02_price_quotes WHERE owner_id=? AND subject_type='competitor' AND generation=0 AND subject_id IN (SELECT value FROM json_each(?))",owner,JSON.stringify(ids)),
  all(db,"SELECT * FROM p02_price_quotes WHERE owner_id=? AND subject_type='self' AND subject_id=? AND generation=? AND asin=?",owner,member.id,member.generation,scope.asin)
 ]);
 const sm=new Map(snapshots.map(x=>[x.competitor_id,x])),qm=new Map(quotes.map(x=>[x.subject_id,x]));
 const records=cohort.map(c=>{
  const s=sm.get(c.id),p=parse(s?.profile_json),q=qm.get(c.id);
  const a=positive(p.price)?{price:p.price,at:Number(s?.fetched_at)||0}:null;
  const b=q?.asin===c.asin&&positive(q.price)?{price:q.price,at:Number(q.fetched_at)||0}:null;
  const newest=a&&b?(a.at>=b.at?a:b):a||b;
  // Reject explicitly conflicting identities and preserve fresh data on a failed new pull.
  return {id:c.id,asin:c.asin,name:c.internal_name||c.asin,price:newest?.price??null,at:newest?.at||0,attempted:Math.max(Number(q?.attempted_at)||0,Number(s?.attempted_at)||0)};
 });
 const own=ownRows[0];
 return {records,own:own?.price??null,ownAt:Number(own?.fetched_at)||0,ownAttempt:Number(own?.attempted_at)||0,total:cohort.length};
}
export async function loadPriceCompetitiveness({db,owner,scope,product,member,competitors,now=new Date()}){
 try{
  const input=await readInputs({db,owner,scope,product,member,competitors,now});
  const result=pricePosition({...input,now});
  result.pending=input.records.filter(r=>!positive(r.price)||!fresh(r.at,now.getTime()/1000)).length;
  if(input.denied)result.note="当前子ASIN或站点身份待核实。";
  return result;
 }catch{return {...pricePosition({now}),note:"价格数据读取异常，请刷新后重试。"};}
}
async function storeQuote(db,owner,subject,price,at){
 await db.prepare(`INSERT INTO p02_price_quotes(owner_id,subject_type,subject_id,generation,asin,price,fetched_at,attempted_at,status) VALUES(?,?,?,?,?,?,?,?,?)
 ON CONFLICT(owner_id,subject_type,subject_id,generation) DO UPDATE SET price=COALESCE(excluded.price,p02_price_quotes.price),fetched_at=CASE WHEN excluded.price IS NULL THEN p02_price_quotes.fetched_at ELSE excluded.fetched_at END,attempted_at=excluded.attempted_at,status=excluded.status WHERE p02_price_quotes.asin=excluded.asin AND p02_price_quotes.attempted_at<=excluded.attempted_at`).bind(owner,subject.type,subject.id,subject.generation,subject.asin,price,price===null?0:at,at,price===null?"error":"success").run();
}
export async function refreshPriceCompetitiveness({db,owner,scope,product,member,master,open=icMcpOpen,credentials=icConnectionCreds,now=new Date(),force=false}){
 if(scope.marketplaceId!==US||!await checkMember(db,owner,scope,member))return "当前子ASIN身份或授权待核实，未读取 SIF。";
 const input=await readInputs({db,owner,scope,product,member,now});
 if(!input.total)return "暂无符合条件的直接竞品，请先在竞品库录入。";
 const at=Math.floor(now.getTime()/1000);
 if(input.ownAttempt&&at-input.ownAttempt<60)return "刚刚已尝试更新价格对比，请1分钟后重试。";
 const candidates=input.records.filter(r=>(force||!positive(r.price)||!fresh(r.at,at))&&(!r.attempted||at-r.attempted>=60)).sort((a,b)=>a.at-b.at||a.asin.localeCompare(b.asin));
 const connections=await all(db,`SELECT c.* FROM ic_connections c WHERE c.owner_id=? AND c.source_type='sif_mcp' AND c.config_status='enabled' AND c.auth_status='valid' AND c.conn_status='connected'
 AND (COALESCE(c.customer_bind,'')='' OR c.customer_bind=?)
 AND NOT EXISTS(SELECT 1 FROM ic_customer_connections b WHERE b.owner_id=c.owner_id AND b.connection_id=c.id AND (b.customer_id<>? OR b.binding_status NOT IN ('verified','active')))
 AND EXISTS(SELECT 1 FROM ic_interface_tools t WHERE t.owner_id=c.owner_id AND t.connection_id=c.id AND t.tool_id=? AND t.tool_type<>'write' AND t.status IN ('discovered','verified')) LIMIT 2`,owner,scope.customerId,scope.customerId,TOOL);
 if(connections.length!==1)return "SIF 价格工具未唯一授权，请检查软件对接中心。";
 const c=connections[0];let client,quota;
 try{
  const creds=sifTransportConfig(await credentials(db,owner,master,c));client=await open(creds.address,creds.key,16000,creds.header_name,"2025-06-18",true);
  const response=await client.call("query_quota",{}),q=response?.data?.data??response?.data??response;
  quota=Number(q?.remainingTotal);
  if(q?.remainingTotal==null||!Number.isFinite(quota)||quota<POINTS)return "SIF 可用额度不足或未核实，未查询价格。";
 }catch{return "SIF 连接或额度查询失败。";}
 // One paid call, at most 20 ASINs. Reuse fresh peer snapshots, oldest/missing first.
 const peerCount=Math.min(MAX_ASINS-1,candidates.length,Math.floor(quota/POINTS)-1);
 const subjects=[{type:"self",id:member.id,generation:member.generation,asin:scope.asin},...candidates.slice(0,peerCount).map(r=>({type:"competitor",id:r.id,generation:0,asin:r.asin}))];
 const claim=await db.prepare(`INSERT INTO p02_price_quotes(owner_id,subject_type,subject_id,generation,asin,attempted_at,status) VALUES(?,'self',?,?,?,?, 'pending')
 ON CONFLICT(owner_id,subject_type,subject_id,generation) DO UPDATE SET attempted_at=excluded.attempted_at,status='pending' WHERE p02_price_quotes.asin=excluded.asin AND p02_price_quotes.attempted_at<=excluded.attempted_at-60`).bind(owner,member.id,member.generation,scope.asin,at).run();
 if(!claim.meta?.changes)return "其他请求正在更新当前ASIN报价，请稍候。";
 const start=Date.now();let profiles=new Map();
 try{profiles=normalizeSifProfiles(await client.call(TOOL,{asins:subjects.map(s=>s.asin),country:"US",returnFields:["country","list[].asin","list[].price"]}),subjects.map(s=>s.asin));}catch{}
 if(!await checkMember(db,owner,scope,member))return "读取期间授权已变化，结果未保存。";
 const live=await readInputs({db,owner,scope,product,member,now}),active=new Set(live.records.map(r=>r.id+"|"+r.asin));
 let updated=0,selfOk=false,peerOk=0;
 for(const s of subjects){
  if(s.type==="competitor"&&!active.has(s.id+"|"+s.asin))continue;
  const p=profiles.get(s.asin)?.price,price=positive(p)?p:null;
  await storeQuote(db,owner,s,price,at);
  if(price!==null){updated++;if(s.type==="self")selfOk=true;else peerOk++;}
 }
 await recordRun(db,owner,{connectionId:c.id,toolId:TOOL,customerId:scope.customerId,storeId:scope.storeId,featureKey:"p02.price_competitiveness",status:updated===subjects.length?"success":updated?"partial":"error",durationMs:Date.now()-start,requestSummary:{asins:subjects.map(s=>s.asin)},responseSummary:{updated},validObjects:updated,expectedObjects:subjects.length,fieldsComplete:updated===subjects.length?1:0}).catch(()=>{});
 const left=candidates.length-peerOk;
 return "自身："+(selfOk?"已更新":"未取得，保留上次有效报价")+"；竞品："+(peerCount?peerOk+"/"+peerCount+" 个已更新":"已复用有效报价")+(left>0?"；仍有 "+left+" 个竞品待补齐，可再次更新。":"。");
}
