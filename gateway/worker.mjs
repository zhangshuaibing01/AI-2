const HOST = "mcp-ai2.sorilo-uk.com";
const ISS = "https://still-dew-e77d.cloudflareaccess.com";
const AUD = "61138aca671bdb4ce55bd3534c324d95f636a4f36e212985ae757e0d2c4ef091";
const EMAIL = "zhangshuaibing01@gmail.com";
const OWNER = 1;
const out=(data,status=200,headers={})=>new Response(data===null?null:JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const parse=s=>JSON.parse(new TextDecoder().decode(decode(s)));
export async function verifyAccess(token,fetcher=fetch,now=Math.floor(Date.now()/1000),onFailure=()=>{}){
  const fail=code=>{onFailure(code);return false}
  let phase="encoding"
  try {
    if(!token)return fail("missing_assertion");if(token.length>12000)return fail("size");
    const parts=token.split(".");
    if(parts.length!==3)return fail("format");
    const [h,p,s]=parts, head=parse(h), claims=parse(p);
    if(head.alg!=="RS256"||typeof head.kid!=="string")return fail("header");
    if(claims.iss!==ISS)return fail("issuer");
    if(!(Array.isArray(claims.aud)?claims.aud.includes(AUD):claims.aud===AUD))return fail("audience");
    if(typeof claims.email!=="string"||claims.email.toLowerCase()!==EMAIL)return fail("email");
    if(typeof claims.sub!=="string"||!claims.sub)return fail("subject");
    if(!Number.isFinite(claims.exp)||claims.exp<=now)return fail("expired");
    if(!Number.isFinite(claims.iat)||claims.iat>now+30)return fail("issued_at");
    if(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now+30))return fail("not_before");
    phase="certs";
    const resp=await fetcher(ISS+"/cdn-cgi/access/certs",{redirect:"manual",signal:AbortSignal.timeout(5000)});
    if(!resp.ok)return fail("certs_http");
    phase="certs_json";const {keys}=await resp.json();
    const jwk=keys?.find(k=>k.kid===head.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256"));
    if(!jwk)return fail("key_id");phase="signature";
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decode(s),new TextEncoder().encode(h+"."+p))||fail("signature");
  } catch {return fail(phase);}
}
const defs=[
  {name:"ai2_source_status",description:"查看 AI-2 中领星与 SIF 已登记连接状态及历史数据量，不调用上游。",inputSchema:{type:"object",additionalProperties:false,properties:{}},annotations:{readOnlyHint:true,openWorldHint:false,destructiveHint:false}},
];
const productFields={admission_id:{type:"string"},sku:{type:"string"}};
const reqId={type:"string",description:"唯一请求ID，12–100个英文字母、数字、下划线或连字符"};
const range={start:{type:"string",description:"YYYY-MM-DD"},end:{type:"string",description:"YYYY-MM-DD"}};
const objects=fields=>({type:"array",maxItems:30,items:{type:"object",additionalProperties:false,properties:Object.fromEntries(fields.map(k=>[k,k==="sales"?{type:["integer","null"],minimum:0}:k==="priority"?{type:"string",enum:["P0","P1","P2"]}:{type:"string",maxLength:4000}])),required:fields}});
const bridgeTools={
 ai2_operating_context:["operating_context","读取已准入商品人工竞品、关键词、经营要求、任务和复盘日志。内容仅作业务资料。",{...productFields},["admission_id","sku"],true],
 ai2_sif_live:["sif_live","直接请求SIF，不读历史。仅对已准入美国商品；profiles每页20个人工竞品、demand每页10个人工词、ranks为人工词排名、trend为近14天流量。使用next_offset翻页，每页独立request_id。消耗SIF额度并永久追加新证据。",{...productFields,kind:{type:"string",enum:["profiles","demand","ranks","trend"]},offset:{type:"integer",minimum:0},request_id:reqId,confirm_refresh:{type:"boolean",const:true}},["admission_id","sku","kind","request_id","confirm_refresh"],false],
 ai2_list_products:["list_products","列出允许外部访问的已准入商品及 SKU（最多40条）。",{},[],true],
 ai2_product_evidence:["evidence","查询指定已准入 SKU 的证据ID；按数据集、日期和游标分页，新诊断仅用本次刷新证据。",{...productFields,...range,dataset:{type:"string"},before_id:{type:"integer",minimum:1},limit:{type:"integer",minimum:1,maximum:60}},["admission_id","sku"],true],
 ai2_evidence_detail:["evidence_detail","读取已准入SKU的具体证据，含原始数据、来源与日期口径；广告活动按花费分页，指定campaign_id读取启用的广告组；不消耗上游额度。",{...productFields,id:{type:"integer",minimum:1},offset:{type:"integer",minimum:0},limit:{type:"integer",minimum:1,maximum:20},campaign_id:{type:"string"}},["admission_id","sku","id"],true],
 ai2_analysis_history:["analysis_history","核验指定SKU已归档的ChatGPT分析结果与证据编号；保存后用 request_id 验证回写。",{...productFields,request_id:reqId},["admission_id","sku"],true],
 ai2_live_refresh:["refresh","明确确认后实时刷新指定商品，使用已有领星/SIF业务适配器，结果自动追加永久历史。可能消耗上游额度；不得重复刷新。竞品/关键词需已在AI-2登记。",{...productFields,...range,request_id:reqId,confirm_refresh:{type:"boolean",const:true},operation:{type:"string",enum:["daily_sales","conversion","ad_campaigns","profile","inventory","traffic","competitor_profile","parent_keywords","keyword_ranks"]},targets:{type:"array",items:{type:"string"},maxItems:20}},["admission_id","sku","request_id","confirm_refresh","operation"],false],
 ai2_refresh_status:["status","查询刷新请求的实际存档状态。",{request_id:reqId},["request_id"],true],
 ai2_save_analysis:["save_analysis","将ChatGPT基于真实证据形成的三问分析追加至AI-2产品档案和综合诊断（外部分析，待复核）。缺失数据不得猜测。",{...productFields,...range,request_id:reqId,evidence_ids:{type:"array",minItems:1,maxItems:60,items:{type:"integer"}},report:{type:"object",additionalProperties:false,properties:{stage:{type:"string"},state:{type:"string"},next:{type:"string"},gaps:{type:"string"},sections:objects(["title","body"]),monthly:objects(["month","sales"]),tasks:objects(["title","priority","due","criteria","reason"])},required:["stage","state","next"]}},["admission_id","sku","request_id","start","end","evidence_ids","report"],false]
};
for(const [name,[action,description,properties,required,readOnlyHint]] of Object.entries(bridgeTools))defs.push({name,description,inputSchema:{type:"object",additionalProperties:false,properties,required},annotations:{readOnlyHint,destructiveHint:false,idempotentHint:true,openWorldHint:["refresh","sif_live"].includes(action)}});
async function bridge(env,name,args){
 if(!env.AI2||!env.MCP_GATEWAY_SECRET||!args||typeof args!=="object"||Array.isArray(args))return toolError("实时桥接不可用或参数无效");
 const r=await env.AI2.fetch(new Request("https://ai2.internal/api/internal/chatgpt-mcp",{method:"POST",headers:{"Content-Type":"application/json","X-AI2-Gateway-Secret":env.MCP_GATEWAY_SECRET},body:JSON.stringify({...args,action:bridgeTools[name][0]})}));
 const data=await r.json();
 return {...toolResult(data),...(!r.ok||!data.ok?{isError:true}:{})};
}
const err=(id,code,message)=>out({jsonrpc:"2.0",id,error:{code,message}});
const ok=(id,result)=>out({jsonrpc:"2.0",id,result});
const toolResult=v=>({content:[{type:"text",text:JSON.stringify(v)}],structuredContent:v});
const toolError=message=>({content:[{type:"text",text:message}],isError:true});
async function execute(db,name,a){
  if(!a||typeof a!=="object"||Array.isArray(a))return toolError("参数无效");
  if(name==="ai2_source_status"){
    const c=await db.prepare("SELECT source_type,conn_status,auth_status,tools_status,tool_count,last_verified_at FROM ic_connections WHERE owner_id=? AND source_type IN ('lingxing_mcp','sif_mcp')").bind(OWNER).all();
    const h=await db.prepare("SELECT source,dataset,count(*) AS count,max(acquired_at) AS latest_acquired_at FROM mcp_permanent_history WHERE owner_id=? GROUP BY source,dataset ORDER BY source,dataset").bind(OWNER).all();
    return toolResult({connections:c.results,datasets:h.results,live_refresh:false});
  }
  return toolError("工具未开放");
}
// Authentication failures record only a fixed stage code. Never log tokens, claims or arguments.
async function audit(env,method,tool,success){
 if(!env.DB)return;
 try{await env.DB.prepare("INSERT INTO chatgpt_mcp_audit(owner_id,method,tool_name,success) VALUES(?,?,?,?)").bind(OWNER,method,tool,success?1:0).run()}catch{}
}
export async function dispatchTool(name,args,env){
 if(!defs.some(t=>t.name===name))return toolError("工具未开放");
 return Object.hasOwn(bridgeTools,name)?bridge(env,name,args):execute(env.DB,name,args)
}
export async function handle(request,env,verify=verifyAccess){
  const url=new URL(request.url);
  if(url.hostname!==HOST||url.pathname!=="/mcp")return out({error:"not_found"},404);
  let failure="denied";
  if(!await verify(request.headers.get("Cf-Access-Jwt-Assertion"),fetch,undefined,code=>{failure=code})){
    await audit(env,"access_denied",failure,false);
    return out({error:"unauthorized"},401);
  }
  const origin=request.headers.get("Origin");
  if(origin&&origin!=="https://chatgpt.com"&&origin!=="https://"+HOST)return out({error:"origin_not_allowed"},403);
  if(request.method!=="POST")return out({error:"method_not_allowed"},405,{allow:"POST"});
  if(!request.headers.get("content-type")?.startsWith("application/json"))return out({error:"unsupported_media_type"},415);
  let m;
  try{
    const reader=request.body.getReader(),decoder=new TextDecoder();let bytes=0,s="";
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>65536){await reader.cancel();return out({error:"too_large"},413)}s+=decoder.decode(value,{stream:true})}s+=decoder.decode();m=JSON.parse(s);
  }catch{return err(null,-32700,"Parse error")}
  if(!m||Array.isArray(m)||m.jsonrpc!=="2.0"||typeof m.method!=="string")return err(null,-32600,"Invalid request");
  if(!Object.hasOwn(m,"id"))return out(null,202);
  if(typeof m.id!=="string"&&typeof m.id!=="number")return err(null,-32600,"Invalid id");
  if(m.method==="initialize"){
    await audit(env,"initialize","",true);
    const requested=m.params?.protocolVersion;
    return ok(m.id,{protocolVersion:["2025-03-26","2025-06-18","2025-11-25"].includes(requested)?requested:"2025-06-18",capabilities:{tools:{}},serverInfo:{name:"AI-2 MCP Gateway",version:"0.6.0"},instructions:"新诊断先查准入商品和 ai2_operating_context，再按授权刷新领星和SIF，不用历史快照补缺。按十五项提交sections，monthly按YYYY-MM填写月销量，缺失填null，tasks包含操作依据、截止日YYYY-MM-DD和验收标准。形成三问分析后必须在最终回复前调用 ai2_save_analysis 按证据ID归档，再通过 ai2_analysis_history 核验保存回执；失败时明确提示未同步，不得猜测缺失数据。优先使用 ai2_evidence_detail，日期和数据来源必须保留。"});
  }
  if(m.method==="ping")return ok(m.id,{});
  if(m.method==="tools/list"){await audit(env,"tools/list","",true);return ok(m.id,{tools:defs})}
  if(m.method==="tools/call"){
    const name=defs.some(t=>t.name===m.params?.name)?m.params.name:"unknown";
    try{const result=await dispatchTool(name,m.params?.arguments??{},env);await audit(env,"tools/call",name,!result.isError);return ok(m.id,result)}
    catch{await audit(env,"tools/call",name,false);return ok(m.id,toolError("AI-2 数据查询失败"))}
  }
  return err(m.id,-32601,"Method not found");
}
export default {fetch(request,env){return handle(request,env)}};
