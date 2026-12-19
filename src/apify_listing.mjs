// Stage 1: read-only, bounded real-source validation. No credential or product data persistence.
export const APIFY_ACTOR = "hyperbach~amazon-product-details-scraper";
export const APIFY_TEST_CHARGE_USD = 0.01;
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
export async function validateApifyListing({token,asin,market}, request=fetch) {
  token=String(token||"").trim();asin=String(asin||"").trim().toUpperCase();market=String(market||"").trim().toUpperCase();
  if(!/^apify_api_[A-Za-z0-9_-]{10,200}$/.test(token))throw Error("请填写有效的 Apify API token。");
  if(!/^[A-Z0-9]{10}$/.test(asin))throw Error("请输入 10 位有效 ASIN（不接受 URL 或多个 ASIN）。");
  if(!Object.hasOwn(APIFY_MARKETS,market))throw Error("请选择有效站点。");
  const headers={Authorization:"Bearer "+token, "Content-Type":"application/json","Accept":"application/json"};
  async function call(url, options) {
    let res;
    try {res=await request(url,{...options,headers,redirect:"error",signal:AbortSignal.timeout(70000)});} catch {throw Error("Apify 请求超时或网络异常；请先在 Apify 控制台核查运行记录，不要连续重试。");}
    if(!res.ok)throw Error(res.status===401||res.status===403?"Apify 凭证无效或权限不足。":res.status===402||res.status===429?"Apify 额度不足或请求受限。":"Apify 返回 HTTP "+res.status+"，未获得可验收的数据。");
    try{return await res.json();}catch{throw Error("Apify 返回非 JSON 数据。");}
  }
  // Verify account without starting an Actor. Do not retain or return any user account data.
  const account=await call("https://api.apify.com/v2/users/me",{method:"GET"});
  if(!account?.data?.id)throw Error("Apify 账号认证尚未验证。");
  const url=new URL("https://api.apify.com/v2/actors/"+APIFY_ACTOR+"/run-sync-get-dataset-items");
  url.searchParams.set("maxTotalChargeUsd",String(APIFY_TEST_CHARGE_USD));
  url.searchParams.set("timeout","60");
  url.searchParams.set("restartOnError","false");
  const rows=await call(url.toString(),{method:"POST",body:JSON.stringify({products:[asin],marketplace:APIFY_MARKETS[market],marketplaces:[],maxItems:1,maxVariantsPerProduct:0,includeSellerDetails:false})});
  return normalizeApifyListing(rows,asin,market);
}
export function renderApifyTestCard(result=null,error="") {
  const option=Object.entries(APIFY_MARKETS).map(([k,v])=>`<option value="${k}"${result?.market===k?" selected":""}>${k} · amazon.${v}</option>`).join("");
  const message=error?`<p class="m5-alert error" role="alert">${escape(error)}</p>`:"";
  const validation=result?`<section class="p12-window" style="margin-top:12px"><h3>商品详情验证 · ${escape(result.asin)} · ${escape(result.domain)}</h3><p>来源：${escape(result.source)} · 获取时间：${escape(result.scrapedAt||"上游未提供")}。返回字段不代表已经独立核对准确性；未返回不代表商品页面必然没有内容。</p><div class="p12-table-wrap"><table class="m5-table"><thead><tr><th>字段</th><th>真实返回状态</th><th>内容</th></tr></thead><tbody>${result.fields.map(f=>`<tr><td>${escape(f.label)}</td><td>${f.status==="returned"?"已返回":f.status==="unsupported"?"当前接口未确认支持":"未返回"}</td><td><details><summary>查看内容</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;max-height:300px;overflow:auto">${escape(f.value===null?"—":typeof f.value==="string"?f.value:JSON.stringify(f.value,null,2))}</pre></details></td></tr>`).join("")}</tbody></table></div></section>`:"";
  return `<section class="p12-connect-card"><h3>Apify · 竞品商品详情验证</h3><p class="p12-mini">仅单个 ASIN 只读验证。一次运行费用上限 $0.01；不自动重试、不批量采集。API token 只用于本次请求，不写入数据库、链接或日志。</p><p><a href="https://console.apify.com/settings/integrations" target="_blank" rel="noopener noreferrer">获取 Apify API token</a></p>${message}<form method="post" action="/integrations/connections" autocomplete="off" class="m5-form"><input type="hidden" name="action" value="apify_listing_test"><div class="p12-connect-fields"><label>API token<input name="apify_token" required type="password" maxlength="220" autocomplete="new-password"></label><label>站点<select name="market">${option}</select></label><label>竞品 ASIN<input name="asin" required maxlength="10" pattern="[A-Za-z0-9]{10}" value="${escape(result?.asin||"")}" autocomplete="off"></label></div><button type="submit" class="primary">验证并获取商品详情（单次限额 $0.01）</button></form>${validation}</section>`;
}
