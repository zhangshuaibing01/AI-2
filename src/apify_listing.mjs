// Apify read-only source, explicit batched listing collection.
export const APIFY_ACTOR = "hyperbach~amazon-product-details-scraper";
export const APIFY_MARKETS = {US:"com",UK:"co.uk",JP:"co.jp",DE:"de",FR:"fr",IT:"it",ES:"es",CA:"ca",AU:"com.au",IN:"in",MX:"com.mx",BR:"com.br",NL:"nl",SE:"se",PL:"pl",SG:"sg",AE:"ae",SA:"sa",TR:"com.tr",EG:"eg",BE:"com.be"};
const escape = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const available = v => v!==null && v!==undefined && (typeof v==="string"?!!v.trim():Array.isArray(v)?v.length>0:typeof v==="object"?Object.keys(v).length>0:true);
const reviews = rows => Array.isArray(rows)?rows.map(r=>({rating:r?.rating??null,title:r?.title??null,text:r?.text??null,date:r?.date_text??null,variant:r?.variant??null})).filter(r=>available(r.text)||available(r.title)):null;
export function normalizeApifyListing(rows, asin, market) {
  const domain="amazon."+APIFY_MARKETS[market];
  if(!Array.isArray(rows)) throw Error("数据响应格式错误，未获得商品详情。");
  const row=rows.find(r=>r?.status==="ok" && r?.asin===asin && r?.marketplace===domain);
  if(!row) {
    const status=rows.find(r=>r?.asin===asin)?.status;
    throw Error(status==="not_found"?"该站点未找到此 ASIN。":"未获得与请求站点和 ASIN 完全一致的有效详情；可能采集失败或商品变体发生跳转。");
  }
  const fields=[
    ["title","标题",row.title],
    ["bullets","五点卖点",row.bullets],
    ["description","长描述",row.description],
    ["specs","属性与规格",row.specs],
    ["parent_asin","父 ASIN",row.parent_asin],
    ["variants","子体及变体",row.variants],
    ["category_path","类目路径",row.category_path],
    ["category_nodes","类目节点 ID",row.category_nodes],
    ["aplus_text","A+ 文本",row.aplus_text],
    ["aplus_images","A+ 图片网址",row.aplus_images],
    ["brand_story_text","品牌故事",row.brand_story_text],
    ["images","商品图片网址",row.images],
    ["videos","商品视频",row.videos],
    ["top_reviews","页面公开评论样本",reviews(row.top_reviews)],
    ["qa","QA 问答",null]
  ].map(([key,label,value])=>({key,label,value:value??null,status:key==="qa"?"unsupported":available(value)?"returned":"missing"}));
  if(!available(row.title))throw Error("返回商品没有标题，不能认定为有效详情。");
  return {asin,market,domain,source:"Apify / Hyperbach",scrapedAt:typeof row.scraped_at==="string"?row.scraped_at:null,fields};
}

export const APIFY_BATCH_MAX=50;
export const APIFY_ROW_CAP_USD=0.01;
export const APIFY_LISTING_PATH="/products/listing";
export const APIFY_ACTIVE=["starting","running"];
export function parseApifyAsins(value) {
  const input=String(value||"").trim();
  if(input.length>3000)throw Error("输入内容过长，请分批采集。");
  const values=[...new Set(input.toUpperCase().split(/[\s,，;；、]+/).filter(Boolean))];
  if(!values.length)throw Error("请输入至少一个竞品 ASIN。");
  if(values.length>APIFY_BATCH_MAX)throw Error("每批最多 "+APIFY_BATCH_MAX+" 个不同 ASIN，请分批输入。");
  const bad=values.filter(a=>!(/^[A-Z0-9]{10}$/).test(a));
  if(bad.length)throw Error("ASIN 格式不正确："+bad.slice(0,3).join("、")+"；请填写 10 位 ASIN，不要填写网址。");
  return values;
}
function checkedToken(token) {
  token=String(token||"").trim();
  if(!/^apify_api_[A-Za-z0-9_-]{10,200}$/.test(token))throw Error("请填写有效的 Apify API token。");
  return token;
}
export async function apifyRequest(token,path,options={},request=fetch) {
  const url=new URL("https://api.apify.com/v2/"+path);
  if(url.origin!=="https://api.apify.com"||!url.pathname.startsWith("/v2/"))throw Error("数据源地址无效。");
  const headers={Authorization:"Bearer "+checkedToken(token),"Content-Type":"application/json","Accept":"application/json"};
  let res;
  try {res=await request(url.toString(),{...options,headers,redirect:"error",signal:AbortSignal.timeout(25000)});}
  catch {throw Error("Apify 网络异常或超时，请检查 Apify 控制台运行记录，不要连续重试。");}
  if(!res.ok)throw Error(res.status===401||res.status===403?"Apify 凭证无效或权限不足。":res.status===402||res.status===429?"Apify 额度不足或请求受限。":"Apify 返回 HTTP "+res.status+"，请检查控制台。");
  try {
    const length=Number(res.headers.get("content-length")||0);
    if(length>12000000)throw Error("size");
    const text=await res.text();
    if(text.length>12000000)throw Error("size");
    return JSON.parse(text);
  }catch{throw Error("Apify 返回的数据格式不正确或数据过大。");}
}
const idPattern=/^[A-Za-z0-9_-]{1,100}$/;
export async function verifyApifyToken(token,request=fetch) {
  const response=await apifyRequest(token,"users/me",{method:"GET"},request);
  if(!idPattern.test(String(response?.data?.id||"")))throw Error("Apify 账号认证尚未验证。");
  return String(response.data.id);
}
export async function startApifyRun(token,market,asins,request=fetch) {
  if(!Object.hasOwn(APIFY_MARKETS,market))throw Error("请选择正确的亚马逊站点。");
  asins=parseApifyAsins(asins.join(" "));
  const q=new URLSearchParams({maxTotalChargeUsd:(asins.length*APIFY_ROW_CAP_USD).toFixed(2),timeout:"300",restartOnError:"false",waitForFinish:"0"});
  const body={products:asins,marketplace:APIFY_MARKETS[market],marketplaces:[],maxItems:asins.length,maxVariantsPerProduct:0,includeSellerDetails:false};
  const response=await apifyRequest(token,"actors/"+APIFY_ACTOR+"/runs?"+q,{method:"POST",body:JSON.stringify(body)},request);
  if(!idPattern.test(String(response?.data?.id||"")))throw Error("Apify 未返回有效运行 ID，请先核查控制台。");
  return response.data;
}
export async function getApifyRun(token,id,request=fetch) {
  if(!idPattern.test(id))throw Error("运行 ID 无效。");
  const response=await apifyRequest(token,"actor-runs/"+encodeURIComponent(id),{method:"GET"},request);
  if(response?.data?.id!==id)throw Error("运行身份不一致，未采纳结果。");
  return response.data;
}
export async function getApifyItems(token,id,limit,request=fetch) {
  if(!idPattern.test(id)||!Number.isInteger(limit)||limit<1||limit>APIFY_BATCH_MAX)throw Error("数据集参数无效。");
  const rows=await apifyRequest(token,"datasets/"+encodeURIComponent(id)+"/items?format=json&limit="+limit,{method:"GET"},request);
  if(!Array.isArray(rows))throw Error("数据集格式不正确。");
  return rows;
}

export function renderApifyConfigCard(config=null,error="") {
  const connected=!!config?.verified_at;
  const hint=connected?"已验证并加密保存 · "+escape(config.masked_hint||"••••"):"未连接";
  return `<section class="p12-connect-card"><h3 id="apify-connection">Apify · 竞品商品详情</h3><p class="p12-mini"><strong>${hint}</strong></p><p class="p12-mini">这里只负责连接与凭证验证，不采集 ASIN、不启动付费运行。Token 由服务器加密保存，不在页面回显。</p><p><a href="https://console.apify.com/settings/integrations" target="_blank" rel="noopener noreferrer">获取 Apify API token</a> · <a href="${APIFY_LISTING_PATH}">打开 Listing 优化页面</a></p>${error?`<p class="m5-alert error" role="alert">${escape(error)}</p>`:""}<form method="post" action="/integrations/connections" autocomplete="off" class="m5-form"><input type="hidden" name="action" value="apify_save_config"><div class="p12-connect-fields"><label>API token<input name="apify_token" required type="password" maxlength="220" autocomplete="new-password" placeholder="${connected?"输入新 Token 以替换":"粘贴 Apify Token"}"></label></div><button type="submit" class="primary">${connected?"验证并替换凭证":"验证并保存凭证"}</button></form></section>`;
}
