// P12 Integration Center core services: encrypted connections, real MCP adapter,
// product admission lifecycle, catalog seed, routing metrics and resource math.
const encode = new TextEncoder();

export const IC_SOURCE_LABELS = {lingxing_mcp:"领星 MCP", sif_mcp:"SIF MCP", amazon_api:"Amazon API", other:"其他来源"};
export const IC_SUBTYPE_LABELS = {mcp:"MCP", sp_api:"SP-API", ads_api:"Ads API", generic:"通用适配"};
export const IC_STATUS_LABELS = {
  draft:"草稿", enabled:"已启用", paused:"已暂停", archived:"已归档", revoked:"已撤销",
  unconfigured:"未配置", pending:"待验证", connected:"已连接", error:"异常", rate_limited:"限流",
  valid:"有效", invalid:"失效", insufficient:"权限不足", discovered:"已发现", partial:"部分支持",
  unavailable:"不可用", review:"待复核", verified:"已验证", retired:"已停用",
  initializing:"初始化中", data_checking:"数据获取/验证中", ai_diagnosing:"AI 诊断中",
  completed:"初始诊断完成/持续运营中", failed:"失败", needs_config:"失败/待配置",
  disabled:"停用", blocked:"身份冲突待核实", auth_invalid:"授权失效",
  not_started:"未开始", queued:"已排队", ai_running:"AI 诊断中", passed:"通过", running:"运行中", blocked_test:"受阻"
};
export const IC_DIRECTION_LABELS = {read_external:"AI-2 读取外部数据", write_external:"AI-2 实际操作外部业务", external_to_ai2:"外部 AI/软件调用 AI-2 自身业务工具"};

export const icUid = (prefix = "p12") => prefix + "_" + crypto.randomUUID();
export const icToday = () => new Date().toISOString().slice(0, 10);
export const icNow = () => Math.floor(Date.now() / 1000);
export const icJson = value => JSON.stringify(value ?? null);
export function icParse(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return fallback; }
}
export function icText(value, max = 500) { return String(value ?? "").trim().slice(0, max); }
export function icBool(value) { return ["1","true","on","yes","enabled"].includes(String(value ?? "").toLowerCase()); }
export function icPct(num, den) { return den > 0 ? Math.round((num / den) * 1000) / 10 : null; }
export function icFmtPct(value) { return value === null || value === undefined ? "不可计算（分母为 0）" : value.toFixed(1) + "%"; }
export function icSafeJson(value) { return JSON.stringify(value ?? {}); }

export async function icAll(db, sql, ...args) {
  const result = await db.prepare(sql).bind(...args).all();
  return result?.results || [];
}
export async function icOne(db, sql, ...args) {
  return await db.prepare(sql).bind(...args).first();
}
export async function icRun(db, sql, ...args) {
  return await db.prepare(sql).bind(...args).run();
}
export async function icHash(value) {
  const bytes = await crypto.subtle.digest("SHA-256", encode.encode(String(value ?? "")));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

// ---- encryption (same WebCrypto AES-GCM envelope as P01/P11) ----
export async function encryptConfig(master, context, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aes = await crypto.subtle.importKey("raw", Uint8Array.from(atob(master), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt"]);
  const encrypted = await crypto.subtle.encrypt({name:"AES-GCM", iv, additionalData:encode.encode(JSON.stringify(context))}, aes, encode.encode(JSON.stringify(value)));
  const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  return b64(iv) + "." + b64(encrypted);
}
export async function decryptConfig(master, context, sealed) {
  const [ivPart, dataPart] = String(sealed || "").split(".");
  if (!ivPart || !dataPart) throw Error("config");
  const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", decode(master), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({name:"AES-GCM", iv:decode(ivPart), additionalData:encode.encode(JSON.stringify(context))}, key, decode(dataPart));
  return JSON.parse(new TextDecoder().decode(plain));
}
export function maskSecret(value) {
  const text = String(value || "");
  if (!text) return "未配置";
  if (text.length <= 8) return "••••" + text.slice(-2);
  return text.slice(0, 3) + "••••" + text.slice(-4);
}
export function isSafeHttpsUrl(raw, sourceType = "other") {
  let url;
  try { url = new URL(String(raw || "")); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)/.test(host)) return false;
  if (sourceType === "lingxing_mcp" && !/(^|\.)lingxing\.com$/.test(host)) return false;
  return true;
}

// ---- MCP protocol (Streamable HTTP + SSE) ----
export async function icReadRpc(response, id) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", bytes = 0;
  function pick(message) {
    if (message.id !== id) return;
    if (message.jsonrpc !== "2.0" || message.error || !message.result) throw Error("rpc");
    return message.result;
  }
  try {
    for (;;) {
      const {done, value} = await reader.read();
      bytes += value?.length || 0;
      if (bytes > 2097152) throw Error("size");
      buffer += decoder.decode(value, {stream: !done});
      if (response.headers.get("content-type")?.includes("text/event-stream")) {
        let boundary;
        while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
          const event = buffer.slice(0, boundary.index);
          buffer = buffer.slice(boundary.index + boundary[0].length);
          const data = event.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n");
          if (data) { const found = pick(JSON.parse(data)); if (found) return found; }
        }
      } else if (done) {
        const found = pick(JSON.parse(buffer));
        if (found) return found;
      }
      if (done) throw Error("response");
    }
  } finally { await reader.cancel(); }
}
export function normalizeMcpHeaderName(value = "X-Mcp-Key") {
  const name = String(value || "X-Mcp-Key").trim();
  if (!/^(?:X-[A-Za-z0-9-]{1,76}|Authorization|Api-Key)$/i.test(name) || /^(?:X-Forwarded-|X-Real-IP$|X-HTTP-Method|X-Original-|X-Host$)/i.test(name)) throw Error("请求头名称无效");
  return /^x-mcp-key$/i.test(name) ? "X-Mcp-Key" : name;
}
export async function icMcpOpen(address, key, timeoutMs = 18000, headerName = "X-Mcp-Key", requestedVersion = "2025-03-26") {
  const headers = {"Accept":"application/json, text/event-stream","Content-Type":"application/json",[normalizeMcpHeaderName(headerName)]:key};
  const signal = AbortSignal.timeout(timeoutMs);
  async function send(message) {
    let res;
    try {
      res = await fetch(address, {method:"POST", redirect:"manual", signal, headers, body:JSON.stringify({jsonrpc:"2.0", ...message})});
    } catch (error) {
      throw Error(error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network");
    }
    if (!res.ok) throw Error([401,403].includes(res.status) ? "auth" : "http");
    return res;
  }
  const first = await send({id:1, method:"initialize", params:{protocolVersion:requestedVersion, capabilities:{}, clientInfo:{name:"AI-2", version:"12.0"}}});
  const init = await icReadRpc(first, 1);
  if (!["2024-11-05","2025-03-26","2025-06-18","2025-11-25"].includes(init.protocolVersion) || !init.capabilities?.tools) throw Error("protocol");
  headers["MCP-Protocol-Version"] = init.protocolVersion;
  const session = first.headers.get("Mcp-Session-Id");
  if (session) headers["Mcp-Session-Id"] = session;
  const notified = await send({method:"notifications/initialized"});
  await notified.body?.cancel();
  let id = 2;
  async function call(name, args) {
    const result = await icReadRpc(await send({id:id++, method:"tools/call", params:{name, arguments:args}}), id - 1);
    if (result.isError) throw Error("tool");
    const text = (Array.isArray(result.content) ? result.content : []).filter(part => part?.type === "text" && typeof part.text === "string").map(part => part.text).join("");
    if (!text) throw Error("tool");
    let payload;
    try { payload = JSON.parse(text); } catch { throw Error("tool"); }
    if (payload && typeof payload === "object" && (payload.success === false || (payload.code !== undefined && payload.code !== 1 && payload.success !== true))) throw Error("tool");
    return payload;
  }
  async function listTools() {
    const all = [];
    let cursor;
    for (let n = 0; n < 64; n++) {
      const list = await icReadRpc(await send({id:id++, method:"tools/list", params:cursor ? {cursor} : {}}), id - 1);
      if (!Array.isArray(list.tools)) throw Error("protocol");
      for (const tool of list.tools) {
        if (typeof tool?.name !== "string" || !tool.name) throw Error("protocol");
        all.push(tool);
      }
      cursor = list.nextCursor;
      if (!cursor) return all;
    }
    throw Error("pages");
  }
  return {protocolVersion:init.protocolVersion, sessionId:session || "", call, listTools};
}
export async function discoverTools(address, key, headerName) {
  const mcp = await icMcpOpen(address, key, 18000, headerName);
  const tools = await mcp.listTools();
  return tools.length;
}
export async function callMcpTool(address, key, name, args, headerName) {
  const mcp = await icMcpOpen(address, key, 18000, headerName);
  return await mcp.call(name, args);
}

// ---- legacy P01 import + catalog initialization ----
export async function ensureIntegrationCatalog(db, owner) {
  const metrics = [
    ["product.identity","商品身份","Parent ASIN、ASIN、SKU、FNSKU、标题、类目与站点","raw","文本","店铺/站点/ASIN/SKU","02、03、04、05、06、07","商品是谁、属于哪个客户店铺","外部商品与Listing字段",["P01","P02","P03","P04","P05","P06","P07"]],
    ["price.listing","当前售价","授权店铺站点商品当前Listing售价（含币种）","raw","币种","店铺/站点/ASIN/SKU/日","02、03、04、06","当前售价及历史变化","listing_price/currency_symbol",["P02","P03","P04","P06"]],
    ["rating.stars","评分","Amazon商品当前星级评分","raw","星","店铺/站点/ASIN/观测时点","02、04","评分评价现状","stars",["P02","P04"]],
    ["review.count","评论数","Amazon商品评论总数","raw","条","店铺/站点/ASIN/观测时点","02、04","评价规模","reviews_num",["P02","P04"]],
    ["sales.units","实际销量","授权商品实际成交件数，按订单归属窗口去重","raw","件","店铺/站点/ASIN/SKU/日","02、03、04、05、06、08","实际卖了多少","订单/销量明细",["P02","P03","P04","P05","P06","P08","P11"]],
    ["sales.revenue","销售额","授权商品实际销售额（币种）","raw","币种","店铺/站点/ASIN/SKU/日","02、03、06","实际收入规模","amount",["P02","P03","P06"]],
    ["ad.spend","广告花费","广告归因周期内实际花费，按广告账户/店铺/对象及日期去重","raw","币种","店铺/广告活动/投放/日","02、03、05、06、08","广告投入多少","spend",["P02","P03","P05","P06","P08","P11"]],
    ["ad.impressions","广告曝光","广告实际曝光次数","raw","次","店铺/广告活动/投放/日","05","广告触达","impressions",["P05"]],
    ["ad.clicks","广告点击","广告实际点击次数","raw","次","店铺/广告活动/投放/日","05","广告互动","clicks",["P05"]],
    ["ad.attributed_orders","广告归因订单","广告归因订单数，遵守平台归因窗口","raw","单","店铺/广告活动/投放/日","05、09","广告带来多少订单","orders",["P05","P09"]],
    ["inventory.fba.sellable","FBA可售库存","FBA可售库存件数；不含在途、预留、不可售","raw","件","店铺/站点/ASIN/SKU/仓库/观测时点","02、03、07、09","现在可卖多少","afn_fulfillable_quantity",["P02","P03","P07","P09","P11"]],
    ["inventory.fba.inbound","FBA在途库存","FBA在途、发货与接收中库存件数","raw","件","店铺/站点/ASIN/SKU/仓库/观测时点","03、07","在途多少","afn_inbound_working_quantity/afn_inbound_shipped_quantity/afn_inbound_receiving_quantity",["P03","P07"]],
    ["profit.gross_profit","毛利/利润","收入扣除成本费用后的利润口径，避免重复扣减广告","raw","币种","店铺/站点/ASIN/SKU/日","02、03、06、08、09","实际利润多少","gross_profit/gross_margin",["P02","P03","P06","P08","P09","P11"]],
    ["rank.bsr.small_category","小类目BSR","商品在Amazon小类目的销售排名","raw","名","站点/类目/ASIN/观测时点","02、03、04、08","小类排名位置","small_rank（非category_rank）",["P02","P03","P04","08"]],
    ["rank.keyword.natural","逐词自然排名","指定站点/ASIN/关键词实际自然搜索排名","raw","名","站点/ASIN/关键词/观测条件/时点","03、05、08","关键词自然位","专项排名观察",["P03","P05","P08"]],
    ["rank.keyword.ad","逐词广告排名","指定站点/ASIN/关键词实际广告搜索排名及付费位置","raw","名","站点/ASIN/关键词/广告/观测条件/时点","03、05","关键词广告位","专项排名观察",["P03","P05"]],
    ["promo.eligibility","促销资格","活动真实资格、类型、有效期及状态","raw","资格/状态","店铺/站点/ASIN/活动/时点","03、06、09","能否参加活动、活动价多少","促销资格与活动接口",["P03","P06","P09"]],
    ["shipment.fba","FBA货件与接收","货件ID、状态、目的仓、追踪、实收/损耗与分批","raw","件/状态","店铺/站点/货件/批次/时点","07","货件到哪了、收了多少","get_fba_shipment_list/item_list",["P07"]],
    ["stock.age","库龄分布","FBA库存库龄区间与数量、仓储成本","raw","件/币种","店铺/站点/ASIN/SKU/库龄段","07","库存有多老","business_dashboard_stock_age",["P07"]],
    ["buybox.ownership","购物车归属","实际购物车卖家/价格/占比，不把价格或占比单独当归属","raw","卖家/占比/币种","店铺/站点/ASIN/观测时点","09","Buy Box属于谁","buybox相关字段",["P09"]],
    ["market.competitor.sales","竞品销量（实际/估算）","关联竞品实际或明确估算销量及历史，样本之和不等同全市场","derived","件","站点/ASIN/周期/数据性质","04","竞品卖得如何","竞品监控/专项市场来源",["P04"]],
    ["keyword.volume","关键词搜索量","站点/搜索词/周期搜索量及趋势","raw","次","站点/关键词/周期","05","词需求多大","关键词库/专项来源",["P05"]]
  ];
  const existingMetrics = await icOne(db, "SELECT count(*) AS n FROM ic_metrics WHERE owner_id=?", owner);
  if (!existingMetrics?.n) {
    for (const [id,name,definition,nature,unit,grain,target,question,formula,deps] of metrics) {
      await icRun(db, "INSERT INTO ic_metrics(id,owner_id,name,definition,nature,unit,grain,business_question,formula,dependencies_json,target_modules_json,version,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,1,'active') ON CONFLICT(owner_id,id) DO NOTHING",
        id, owner, name, definition, nature, unit, grain, question, formula, icJson([]), icJson(deps));
    }
  }
  const features = [
    ["P01","运营工作台","p01.scope","范围及连接","product.identity",true,"客户/店铺/站点/商品","实时","未连接时提示并阻断","01",1],
    ["P01","运营工作台","p01.inventory","今日重点与库存状态","inventory.fba.sellable",true,"店铺/ASIN/SKU","观测时点","缺失不显示0，标待接入","01",1],
    ["P02","产品运营中心","p02.profile","商品档案与身份","product.identity",true,"店铺/站点/ASIN/SKU","实时","标身份待核实","02",1],
    ["P02","产品运营中心","p02.status","商品状态及经营概况","price.listing",true,"店铺/ASIN/SKU/日","当前/历史","缺该项则标数据缺口","02",1],
    ["P02","产品运营中心","p02.reviews","评分与评论","rating.stars",false,"店铺/ASIN/时点","观测时点","标待接入","02",2],
    ["P02","产品运营中心","p02.sales","实际销量趋势","sales.units",true,"店铺/ASIN/SKU/日","完整业务日","部分周期可见","02",1],
    ["P02","产品运营中心","p02.ads","广告概况","ad.spend",false,"店铺/活动/日","日/归因窗口","标待接入","02",2],
    ["P02","产品运营中心","p02.profit","利润概况","profit.gross_profit",false,"店铺/ASIN/SKU/日","日","标口径待核实","02",2],
    ["P02","产品运营中心","p02.inventory","可售库存","inventory.fba.sellable",true,"店铺/ASIN/SKU/时点","观测时点","标待接入","02",1],
    ["P02","产品运营中心","p02.rank","小类BSR","rank.bsr.small_category",false,"站点/ASIN/时点","观测时点","标待接入","02",2],
    ["P03","运营节奏与计划","p03.price","日常售价与参考价","price.listing",true,"店铺/ASIN/SKU/日","历史窗口","缺历史时限制推演","03",1],
    ["P03","运营节奏与计划","p03.promo","促销活动","promo.eligibility",true,"店铺/ASIN/活动","活动窗口","标资格待核实","03",1],
    ["P03","运营节奏与计划","p03.ad","广告推广目标","ad.spend",true,"店铺/ASIN/活动/日","日/归因","缺广告数据仅做非广告部分","03",1],
    ["P03","运营节奏与计划","p03.bsr","小类排名目标","rank.bsr.small_category",false,"站点/ASIN/时点","观测","标不可计算","03",2],
    ["P03","运营节奏与计划","p03.kw","关键词排名目标","rank.keyword.natural",false,"站点/ASIN/词","观测","标待接入","03",2],
    ["P03","运营节奏与计划","p03.sales","销量目标","sales.units",true,"店铺/ASIN/SKU/日","完整业务日","部分完成","03",1],
    ["P03","运营节奏与计划","p03.stock","库存与货件约束","inventory.fba.sellable",true,"店铺/ASIN/SKU/时点","观测","标库存缺口","03",1],
    ["P03","运营节奏与计划","p03.profit","利润复盘","profit.gross_profit",true,"店铺/ASIN/SKU/日","日/订单","标口径待核实","03",1],
    ["P04","市场与竞品","p04.market_sales","竞品销量对比","market.competitor.sales",true,"站点/ASIN/周期","历史窗口","估算标记且不冒充全市场","04",1],
    ["P04","市场与竞品","p04.price","竞品价格/评价","price.listing",true,"站点/ASIN/时点","观测","标待接入","04",1],
    ["P04","市场与竞品","p04.rank","竞品排名","rank.bsr.small_category",false,"站点/ASIN/时点","观测","标待接入","04",2],
    ["P05","关键词与广告","p05.kw_volume","关键词搜索量","keyword.volume",true,"站点/关键词/周期","周期","标待接入","05",1],
    ["P05","关键词与广告","p05.natural_rank","逐词自然排名","rank.keyword.natural",true,"站点/ASIN/词","观测","标待接入","05",1],
    ["P05","关键词与广告","p05.ad_rank","逐词广告排名","rank.keyword.ad",false,"站点/ASIN/词/广告","观测","标待接入","05",2],
    ["P05","关键词与广告","p05.ad_spend","广告花费与点击","ad.spend",true,"店铺/活动/投放/日","日/归因","缺广告则仅排名","05",1],
    ["P05","关键词与广告","p05.ad_clicks","曝光与点击","ad.impressions",true,"店铺/活动/投放/日","日","标待接入","05",1],
    ["P05","关键词与广告","p05.ad_orders","广告归因订单","ad.attributed_orders",true,"店铺/活动/投放/日","归因窗口","标归因口径","05",1],
    ["P05","关键词与广告","p05.sales","广告销售与效率","sales.revenue",true,"店铺/活动/ASIN/日","日","缺收入标缺口","05",2],
    ["P06","价格与利润","p06.price","自身/竞品价格","price.listing",true,"店铺/站点/ASIN/SKU/时点","当前/历史","只能做缺数据提示","06",1],
    ["P06","价格与利润","p06.promo","参考价及活动","promo.eligibility",true,"店铺/ASIN/活动","活动窗口","标资格待核实","06",1],
    ["P06","价格与利润","p06.revenue","收入成本费用利润","profit.gross_profit",true,"店铺/ASIN/SKU/日","日/订单","缺成本标部分","06",1],
    ["P06","价格与利润","p06.units","有效销量","sales.units",true,"店铺/ASIN/SKU/日","日","缺销量不测算","06",1],
    ["P06","价格与利润","p06.ads","广告费扣减","ad.spend",true,"店铺/活动/ASIN/日","日/归因","避免重复扣减","06",1],
    ["P07","库存与货件","p07.sellable","当前可售及库存状态","inventory.fba.sellable",true,"店铺/ASIN/SKU/仓库/时点","观测","标待接入","07",1],
    ["P07","库存与货件","p07.inbound","在途与接收中","inventory.fba.inbound",true,"店铺/ASIN/SKU/仓库/时点","观测","标待接入","07",1],
    ["P07","库存与货件","p07.sales","7/14/30日销售与预测","sales.units",true,"店铺/ASIN/SKU/日","完整业务日","缺历史限制预测","07",1],
    ["P07","库存与货件","p07.shipment","货件、运输及接收","shipment.fba",true,"店铺/货件/批次/时点","货件周期","标待接入","07",1],
    ["P07","库存与货件","p07.age","库龄及仓储成本","stock.age",true,"店铺/ASIN/SKU/库龄段","观测","标待接入","07",1],
    ["P08","运营记录","p08.sales","效果复盘销量","sales.units",true,"店铺/ASIN/SKU/日","可比前后窗口","标不可比","08",1],
    ["P08","运营记录","p08.ads","效果复盘广告","ad.spend",true,"店铺/活动/日","可比前后窗口","标待接入","08",1],
    ["P08","运营记录","p08.profit","效果复盘利润","profit.gross_profit",true,"店铺/ASIN/SKU/日","可比前后窗口","标口径缺口","08",1],
    ["P09","任务与巡检","p09.price","划线/参考价巡检","price.listing",true,"店铺/ASIN/SKU/时点","巡检窗口","规则受阻不执行","09",1],
    ["P09","任务与巡检","p09.buybox","购物车巡检","buybox.ownership",true,"店铺/ASIN/时点","巡检窗口","标待接入","09",1],
    ["P09","任务与巡检","p09.ads","广告归因巡检","ad.attributed_orders",true,"店铺/活动/日","归因窗口","标待接入","09",1],
    ["P09","任务与巡检","p09.stock","供应与库存巡检","inventory.fba.sellable",true,"店铺/ASIN/SKU/时点","巡检窗口","标待接入","09",1],
    ["P10","运营知识库","p10.evidence","知识证据与规则测试","sales.units",true,"店铺/ASIN/SKU/日","回测窗口","标验证不足","10",2],
    ["P11","AI 智能中心","p11.context","业务分析与工具调用","product.identity",true,"授权客户/店铺/站点/商品","任务窗口","缺数据标限制","11",1],
    ["P11","AI 智能中心","p11.sales","AI分析销量上下文","sales.units",true,"店铺/ASIN/SKU/日","分析窗口","标缺口","11",1],
    ["P11","AI 智能中心","p11.inventory","AI分析库存上下文","inventory.fba.sellable",true,"店铺/ASIN/SKU/时点","分析窗口","标缺口","11",1],
    ["P11","AI 智能中心","p11.profit","AI分析利润上下文","profit.gross_profit",true,"店铺/ASIN/SKU/日","分析窗口","标缺口","11",2]
  ];
  const existingFeatures = await icOne(db, "SELECT count(*) AS n FROM ic_feature_requirements WHERE owner_id=?", owner);
  if (!existingFeatures?.n) {
    for (const [module,pageName,featureKey,featureName,metricId,required,grain,windowLabel,degradation,priorityNote,priority] of features) {
      const id = icUid("req");
      await icRun(db, "INSERT INTO ic_feature_requirements(id,owner_id,module,page_name,feature_key,feature_name,metric_id,required,target_grain,window_label,degradation,priority,status,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?, 'active',?) ON CONFLICT(owner_id,feature_key,metric_id) DO NOTHING",
        id, owner, module, pageName, featureKey, featureName, metricId, required ? 1 : 0, grain, windowLabel, degradation, Number(priority) || 1, priorityNote);
    }
  }
  const extTools = [
    ["get_internal_products","读取内部产品与档案","读取授权范围内已准入的内部产品基础身份及关联档案，不代理上游接口。","read",'{"type":"object","properties":{"customer_id":{"type":"string"},"store_id":{"type":"string"}}}'],
    ["get_active_plans","读取有效计划","读取授权范围内已生效的内部计划与目标。","read",'{"type":"object","properties":{"product_id":{"type":"string"}}}'],
    ["get_task_exceptions","读取任务与异常","读取统一任务队列中授权范围内的异常与待人工处理事项。","read",'{"type":"object","properties":{"status":{"type":"string"}}}'],
    ["get_verified_knowledge","读取正式有效知识","仅返回 P10 已审核正式有效知识及版本。","read",'{"type":"object","properties":{"query":{"type":"string"}}}'],
    ["calculate_metric","确定性内部计算","对明确输入的指标执行确定性计算，不调用外部接口。","read",'{"type":"object","properties":{"metric_id":{"type":"string"},"inputs":{"type":"object"}}}'],
    ["save_analysis_candidate","保存内部分析候选","只保存内部分析候选，不触发外部实际操作。","internal_write",'{"type":"object","properties":{"candidate":{"type":"object"}}}'],
    ["create_task_candidate","创建内部任务候选","创建待人工确认的内部任务候选。","internal_write",'{"type":"object","properties":{"title":{"type":"string"}}}'],
    ["get_review_status","查询实际审核状态","查询内部候选与任务的实际审核状态。","read",'{"type":"object","properties":{"candidate_id":{"type":"string"}}}']
  ];
  const existingTools = await icOne(db, "SELECT count(*) AS n FROM ic_external_tools WHERE owner_id=?", owner);
  if (!existingTools?.n) {
    for (const [key,name,description,writeKind,schema] of extTools) {
      await icRun(db, "INSERT INTO ic_external_tools(id,owner_id,tool_key,name,description,schema_json,write_kind,version,status,whitelist) VALUES(?,?,?,?,?,?,?, '1','active',1) ON CONFLICT(owner_id,tool_key) DO NOTHING",
        icUid("xt"), owner, key, name, description, schema, writeKind);
    }
  }
  // default read-only permission entry for the local AI-2 owner is NOT auto-enabled for external AI.
  const existingReuse = await icOne(db, "SELECT count(*) AS n FROM ic_reuse_policies WHERE owner_id=?", owner);
  if (!existingReuse?.n) {
    await icRun(db, "INSERT INTO ic_reuse_policies(id,owner_id,policy_key,enabled,ttl_seconds,match_scope,permission_recheck,version_invalidate,change_invalidate,note) VALUES(?,?, 'default',1,300,1,1,1,1,?) ON CONFLICT(owner_id,policy_key) DO NOTHING",
      icUid("reuse"), owner, "仅同一客户、权限、对象、来源、映射版本、窗口、粒度、单位与时效完全匹配时短期复用；关键变更与撤权立即失效。");
  }
}

async function upsertConnectionFromLegacy(db, owner, master, row) {
  if (!master) return;
  let creds = null;
  try { creds = await decryptConfig(master, [owner, row.name], row.encrypted_config); } catch {}
  const existing = await icOne(db, "SELECT id FROM ic_connections WHERE owner_id=? AND remark_name=? AND source_type='lingxing_mcp'", owner, row.name);
  if (existing) return;
  const appId = icUid("app");
  const connId = icUid("conn");
  const now = icNow();
  const address = creds?.address || "";
  await icRun(db, "INSERT INTO ic_apps(id,owner_id,name,software_type,purpose,protocol,adapter_status,config_status,note) VALUES(?,?,?,?,?,?,?,?,?)",
    appId, owner, "领星 MCP", "lingxing_mcp", "Amazon ERP 运营数据与身份来源", "MCP Streamable HTTP", "supported", "enabled", "由既有 P01 领星连接迁移");
  await icRun(db, "INSERT INTO ic_connections(id,owner_id,app_id,source_type,subtype,remark_name,address,auth_type,adapter_status,config_status,conn_status,auth_status,tools_status,capability_status,tool_count,scope_json,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    connId, owner, appId, "lingxing_mcp", "mcp", row.name, address, "x_mcp_key", "supported", "enabled", "connected", "valid", "discovered", "pending", Number(row.tool_count) || 0,
    icJson({principal_uid:"10875965", principal_name:"张帅兵", mid:"1", marketplace_id:"ATVPDKIKX0DER", site_code:"US"}), row.verified_at || now);
  let encrypted = row.encrypted_config;
  if (master && creds) encrypted = await encryptConfig(master, [owner, connId], creds);
  await icRun(db, "INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,impact_note,verified_at,activated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
    icUid("cred"), owner, connId, 1, encrypted, maskSecret(creds?.key || ""), "active", "既有 P01 连接迁移", row.verified_at || now, row.verified_at || now);
  await icRun(db, "INSERT INTO ic_customers(id,owner_id,name,note) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING", "10875965", owner, "张帅兵", "领星授权客户范围（既有 P01 连接）");
  await icRun(db, "INSERT INTO ic_customer_connections(owner_id,customer_id,connection_id,binding_status,verified_at) VALUES(?,?,?,?,?) ON CONFLICT(owner_id,customer_id,connection_id) DO NOTHING", owner, "10875965", connId, "verified", row.verified_at || now);
}
export async function migrateLegacyConnections(db, owner, master) {
  const legacy = await icAll(db, "SELECT * FROM mcp_connections WHERE owner_id=? ORDER BY verified_at DESC,name", owner);
  for (const row of legacy) await upsertConnectionFromLegacy(db, owner, master, row);
}

export async function icActiveCredential(db, owner, connectionId) {
  return await icOne(db, "SELECT * FROM ic_credential_versions WHERE owner_id=? AND connection_id=? AND status='active' ORDER BY version DESC,created_at DESC LIMIT 1", owner, connectionId);
}
export async function icConnectionCreds(db, owner, master, connection) {
  if (!master) throw Error("config");
  const cred = await icActiveCredential(db, owner, connection.id);
  if (!cred) throw Error("config");
  return await decryptConfig(master, [owner, connection.id], cred.encrypted_config);
}

// ---- stores / products / admission ----
export async function ensureStore(db, owner, {connectionId, customerId, storeKey, stableStoreKey, name, marketplaceId = "ATVPDKIKX0DER", siteCode = "US", country = "US", currency = "USD", timezone = "America/Los_Angeles", externalAccountId = "", authStatus = "valid", mappingStatus = "verified", extra = {}}) {
  let row = await icOne(db, "SELECT * FROM ic_stores WHERE owner_id=? AND connection_id=? AND store_key=?", owner, connectionId, String(storeKey));
  if (!row) {
    const id = icUid("store");
    await icRun(db, "INSERT INTO ic_stores(id,owner_id,customer_id,connection_id,store_key,stable_store_key,name,marketplace_id,site_code,country,currency,timezone,external_account_id,auth_status,mapping_status,extra_json,last_sync_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())",
      id, owner, customerId, connectionId, String(storeKey), stableStoreKey || String(storeKey), name, marketplaceId, siteCode, country, currency, timezone, externalAccountId, authStatus, mappingStatus, icJson(extra));
    row = await icOne(db, "SELECT * FROM ic_stores WHERE id=?", id);
  } else {
    await icRun(db, "UPDATE ic_stores SET customer_id=?, stable_store_key=?, name=?, marketplace_id=?, site_code=?, country=?, currency=?, timezone=?, external_account_id=?, auth_status=?, mapping_status=?, extra_json=?, last_sync_at=unixepoch(), updated_at=unixepoch() WHERE id=? AND owner_id=?",
      customerId, stableStoreKey || row.stable_store_key || String(storeKey), name || row.name, marketplaceId || row.marketplace_id, siteCode || row.site_code, country || row.country, currency || row.currency, timezone || row.timezone, externalAccountId || row.external_account_id, authStatus, mappingStatus, icJson(extra), row.id, owner);
    row = await icOne(db, "SELECT * FROM ic_stores WHERE id=?", row.id);
  }
  const stableStoreId = `${customerId}|${siteCode || "US"}|${stableStoreKey || storeKey}`;
  await icRun(db, "INSERT INTO ic_store_mappings(id,owner_id,stable_store_id,connection_id,store_id,evidence_json,status) VALUES(?,?,?,?,?,?,?) ON CONFLICT(owner_id,stable_store_id,connection_id,store_id) DO UPDATE SET evidence_json=excluded.evidence_json,status=excluded.status,updated_at=unixepoch()",
    icUid("sm"), owner, stableStoreId, connectionId, row.id, icJson({store_key:String(storeKey), seller_id:externalAccountId, name}), mappingStatus);
  return row;
}

export async function syncLingxingProducts(db, owner, connection, creds) {
  const syncId = icUid("sync");
  const started = Date.now();
  await icRun(db, "INSERT INTO ic_sync_runs(id,owner_id,connection_id,kind,status) VALUES(?,?,?, 'lingxing_products','running')", syncId, owner, connection.id);
  const runId = icUid("run");
  let fetched = 0, total = 0, pages = 0, partial = false, errorNote = "";
  let storeRows = [], listingRows = [];
  const warnings = [];
  try {
    if (connection.source_type !== "lingxing_mcp") throw Error("仅领星 MCP 支持商品发现同步");
    if (connection.config_status !== "enabled") throw Error("连接未启用，无法获取商品");
    if (!creds?.address || !creds?.key) throw Error("连接凭证不可用");
    const scope = icParse(connection.scope_json, {}) || {};
    const principalUid = String(scope.principal_uid || "10875965");
    const principalName = String(scope.principal_name || "张帅兵");
    const mid = String(scope.mid || "1");
    const marketplaceId = String(scope.marketplace_id || "ATVPDKIKX0DER");
    const siteCode = String(scope.site_code || "US");
    const customerId = connection.customer_bind || (principalUid === "10875965" ? "10875965" : principalUid);
    // 1) real shop list (best effort, fallback to listing-derived stores)
    try {
      const shopPayload = await callMcpTool(creds.address, creds.key, "action", {toolId:"get_my_sids", params:{}}, creds.header_name);
      const rawList = shopPayload?.data?.list || shopPayload?.data?.data?.list || shopPayload?.data || [];
      storeRows = (Array.isArray(rawList) ? rawList : []).filter(row => String(row?.country_code || "").toUpperCase() === siteCode || String(row?.country || "") === "美国").map(row => ({
        id:String(row.id ?? row.sid ?? ""), name:String(row.name || row.shop_name || ""), seller_id:String(row.seller_id || ""), country:String(row.country || ""), country_code:String(row.country_code || "")
      })).filter(row => row.id);
    } catch (error) {
      warnings.push("店铺列表接口未完成或不可用，已按商品数据中的真实店铺字段识别：" + (error?.message || "tool"));
      partial = true;
    }
    // 2) paginated listings, filtered to principal + US marketplace
    const seenPageRows = new Set();
    for (let offset = 0, pageNo = 0; offset < 20000 && pageNo < 100; pageNo++) {
      let payload;
      try {
        payload = await callMcpTool(creds.address, creds.key, "action", {toolId:"erp_listing", params:{offset, length:200, pvi_ids:"", principal_uids:principalUid, mids:mid}}, creds.header_name);
      } catch (error) {
        if (pageNo === 0) throw error;
        partial = true;
        warnings.push("分页中断：" + (error?.message || "tool"));
        break;
      }
      pages++;
      const page = payload?.data?.data || payload?.data || {};
      const list = Array.isArray(page.list) ? page.list : (Array.isArray(page.data) ? page.data : []);
      total = Number(page.total ?? payload?.data?.total ?? payload?.total ?? list.length) || list.length;
      if (!list.length) break;
      for (const row of list) {
        const dedupeKey = String(row?.id ?? `${row?.store_id}|${row?.asin}|${row?.msku || row?.seller_sku || row?.local_sku || ""}`);
        if (seenPageRows.has(dedupeKey)) continue;
        seenPageRows.add(dedupeKey);
        fetched++;
        listingRows.push(row);
      }
      offset += list.length;
      if (offset >= total || fetched >= total) break;
    }
    if (total > fetched) partial = true;
    const storeMap = new Map(storeRows.map(s => [s.id, s]));
    const allowedStoreKeys = new Set(storeMap.keys());
    const principalMatches = row => {
      const tokens = Array.isArray(row?.principal_uids) ? row.principal_uids.flatMap(String) : String(row?.principal_uids ?? "").split(/[,，\s]+/).map(x => x.trim()).filter(Boolean);
      const names = String(row?.principal_realname ?? "").split(/[,，]/).map(x => x.trim()).filter(Boolean);
      return tokens.includes(principalUid) || names.includes(principalName);
    };
    const marketMatches = row => (!row?.marketplace_id || String(row.marketplace_id) === marketplaceId) && (row?.mid == null || String(row.mid) === mid);
    const scopedRows = listingRows.filter(row => principalMatches(row) && marketMatches(row) && (!allowedStoreKeys.size || allowedStoreKeys.has(String(row?.store_id ?? row?.sid ?? ""))));
    // group by store + site + ASIN; multiple SKUs become one ASIN record
    const grouped = new Map();
    for (const row of scopedRows) {
      const storeKey = String(row?.store_id ?? row?.sid ?? "").trim();
      const asin = String(row?.asin || "").trim();
      if (!storeKey || !asin) continue;
      const groupKey = `${storeKey}|${marketplaceId}|${asin}`;
      let group = grouped.get(groupKey);
      if (!group) {
        group = {storeKey, asin, rows:[], parentAsins:new Set(), title:"", imageUrl:"", storeName:""};
        grouped.set(groupKey, group);
      }
      group.rows.push(row);
      const parent = String(row?.parent_asin || "").trim();
      if (parent) group.parentAsins.add(parent);
      if (!group.title) group.title = String(row?.local_name || row?.item_name || row?.product_name || row?.title || "").trim();
      if (!group.imageUrl) group.imageUrl = String(row?.small_image_url || row?.image_url || "").trim();
      if (!group.storeName) group.storeName = String(row?.seller_name || row?.shop || storeMap.get(storeKey)?.name || `店铺 ${storeKey}`).trim();
    }
    // ensure store rows for stores actually present in listings that get_my_sids did not return
    for (const group of grouped.values()) {
      if (!storeMap.has(group.storeKey)) {
        const sidRow = await ensureStore(db, owner, {connectionId:connection.id, customerId, storeKey:group.storeKey, stableStoreKey:group.storeKey, name:group.storeName, marketplaceId, siteCode, country:siteCode, currency:"USD", timezone:"America/Los_Angeles", authStatus:"valid", mappingStatus:"verified", extra:{source:"listing-derived"}});
        storeMap.set(group.storeKey, {id:group.storeKey, name:group.storeName, row:sidRow});
      }
    }
    for (const store of storeRows) {
      await ensureStore(db, owner, {connectionId:connection.id, customerId, storeKey:store.id, stableStoreKey:store.seller_id || store.id, name:store.name || `店铺 ${store.id}`, marketplaceId, siteCode, country:store.country || siteCode, currency:"USD", timezone:"America/Los_Angeles", externalAccountId:store.seller_id, authStatus:"valid", mappingStatus:"verified", extra:{source:"get_my_sids", country_code:store.country_code}});
    }
    // Fetch indices once, then submit each group of writes in bounded D1 batches.
    const identityByKey = new Map((await icAll(db,"SELECT id,stable_key,display_name FROM ic_product_identities WHERE owner_id=? AND customer_id=?",owner,customerId)).map(i=>[i.stable_key,i]));
    const discoveryByKey = new Map((await icAll(db,"SELECT id,store_key,marketplace_id,asin FROM ic_discovered_products WHERE owner_id=? AND connection_id=?",owner,connection.id)).map(d=>[[d.store_key,d.marketplace_id,d.asin].join("|"),d]));
    const admissionByIdentity = new Map((await icAll(db,"SELECT * FROM ic_product_admissions WHERE owner_id=? AND customer_id=?",owner,customerId)).map(a=>[a.product_identity_id,a]));
    const skuByProduct = new Map();
    for (const row of await icAll(db,"SELECT s.id,s.sku,s.discovery_product_id FROM ic_product_skus s JOIN ic_discovered_products d ON d.id=s.discovery_product_id WHERE s.owner_id=? AND d.connection_id=?",owner,connection.id)) {
      if (!skuByProduct.has(row.discovery_product_id)) skuByProduct.set(row.discovery_product_id,new Map());
      skuByProduct.get(row.discovery_product_id).set(row.sku,row);
    }
    const writes = [];
    const queue = (sql,...args) => writes.push(db.prepare(sql).bind(...args));
    const listingNumber = v => v != null && String(v).trim() && Number.isFinite(Number(v)) ? Number(v) : null;
    const now = icNow();
    for (const group of grouped.values()) {
      const store = storeMap.get(group.storeKey);
      const storeRow = store?.row || store;
      const storeId = group.storeKey;
      const storeName = storeRow?.name || group.storeName;
      const parentList = Array.from(group.parentAsins);
      let identityType = "unknown", mappingStatus = "unknown", identityVerified = 0, conflictReason = "", parentAsin = parentList[0] || "";
      if (parentList.length > 1) {
        identityType = "conflict"; mappingStatus = "conflict"; conflictReason = "同一店铺/站点 ASIN 的 Parent ASIN 不一致：" + parentList.join(" / ");
      } else if (!parentAsin) {
        conflictReason = "来源未提供 Parent ASIN，无法确认父子关系，不自动判为独立商品";
      } else if (parentAsin === group.asin) {
        identityType = "standalone"; mappingStatus = "verified"; identityVerified = 1;
      } else {
        identityType = "child"; mappingStatus = "verified"; identityVerified = 1;
      }
      const stableKey = `${customerId}|${siteCode}|${group.storeKey}|${marketplaceId}|${group.asin}`;
      let identity = identityByKey.get(stableKey);
      if (!identity) {
        const id = icUid("prod");
        queue("INSERT INTO ic_product_identities(id,owner_id,customer_id,connection_id,connection_name,stable_key,store_key,marketplace_id,asin,parent_asin,display_name,identity_type,identity_verified,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())",
          id, owner, customerId, connection.id, connection.remark_name, stableKey, group.storeKey, marketplaceId, group.asin, parentAsin, group.title, identityType, identityVerified);
        identity = {id};
      } else {
        queue("UPDATE ic_product_identities SET connection_id=?, connection_name=?, parent_asin=?, display_name=?, identity_type=?, identity_verified=?, updated_at=unixepoch() WHERE id=? AND owner_id=?",
          connection.id, connection.remark_name, parentAsin, group.title || identity.display_name, identityType, identityVerified, identity.id, owner);
      }
      let disc = discoveryByKey.get([group.storeKey,marketplaceId,group.asin].join("|"));
      if (!disc) {
        const id = icUid("disc");
        queue("INSERT INTO ic_discovered_products(id,owner_id,connection_id,product_identity_id,customer_id,store_id,store_key,store_name,marketplace_id,site_code,asin,parent_asin,product_name,identity_type,mapping_status,identity_verified,conflict_reason,sync_id,last_sync_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch(),unixepoch())",
          id, owner, connection.id, identity.id, customerId, storeId, group.storeKey, storeName, marketplaceId, siteCode, group.asin, parentAsin, group.title, identityType, mappingStatus, identityVerified, conflictReason, syncId);
        disc = {id};
      } else {
        queue("UPDATE ic_discovered_products SET product_identity_id=?, customer_id=?, store_id=?, store_name=?, parent_asin=?, product_name=?, identity_type=?, mapping_status=?, identity_verified=?, conflict_reason=?, sync_id=?, last_sync_at=unixepoch(), updated_at=unixepoch() WHERE id=? AND owner_id=?",
          identity.id, customerId, storeId, storeName, parentAsin, group.title, identityType, mappingStatus, identityVerified, conflictReason, syncId, disc.id, owner);
      }
      // SKU rows (deduped)
      const skuSeen = new Set();
      for (const row of group.rows) {
        const sku = String(row?.msku || row?.seller_sku || row?.local_sku || row?.sku || "").trim();
        const fnsku = String(row?.fnsku || "").trim();
        if (skuSeen.has(sku)) continue;
        skuSeen.add(sku);
        const existingSku = skuByProduct.get(disc.id)?.get(sku);
        if (existingSku) {
          queue("UPDATE ic_product_skus SET fnsku=?, title=?, listing_id=?, status_text=?, source_json=?, last_sync_at=unixepoch() WHERE id=? AND owner_id=?",
            fnsku, String(row?.local_name || row?.item_name || row?.product_name || "").trim(), String(row?.id ?? row?.id_hash ?? ""), String(row?.status_text || row?.status || ""), icJson({parent_asin:row?.parent_asin || "", marketplace_id:row?.marketplace_id || marketplaceId, price:listingNumber(row.listing_price), available:listingNumber(row.afn_fulfillable_quantity)}), existingSku.id, owner);
        } else {
          queue("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku,fnsku,title,listing_id,status_text,source_json,last_sync_at) VALUES(?,?,?,?,?,?,?,?,?,?,unixepoch())",
            icUid("sku"), owner, disc.id, group.asin, sku, fnsku, String(row?.local_name || row?.item_name || row?.product_name || "").trim(), String(row?.id ?? row?.id_hash ?? ""), String(row?.status_text || row?.status || ""), icJson({parent_asin:row?.parent_asin || "", marketplace_id:row?.marketplace_id || marketplaceId, price:listingNumber(row.listing_price), available:listingNumber(row.afn_fulfillable_quantity)}));
        }
      }
      if (!partial) {
        const keep = Array.from(skuSeen);
        const existingSkus = skuByProduct.get(disc.id)?.values() || [];
        for (const skuRow of existingSkus) if (!keep.includes(skuRow.sku)) queue("DELETE FROM ic_product_skus WHERE id=? AND owner_id=?", skuRow.id, owner);
      }
      queue("INSERT INTO ic_product_sources(id,owner_id,product_identity_id,connection_id,discovery_product_id,source_type,external_store_id,asin,sku,fnsku,status,last_sync_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(owner_id,connection_id,discovery_product_id) DO UPDATE SET product_identity_id=excluded.product_identity_id,external_store_id=excluded.external_store_id,asin=excluded.asin,sku=excluded.sku,fnsku=excluded.fnsku,status=excluded.status,last_sync_at=excluded.last_sync_at",
        icUid("src"), owner, identity.id, connection.id, disc.id, "lingxing_mcp", group.storeKey, group.asin, group.rows.map(r => String(r?.msku || r?.seller_sku || r?.local_sku || r?.sku || "").trim()).filter(Boolean)[0] || "", group.rows.map(r => String(r?.fnsku || "").trim()).filter(Boolean)[0] || "", "active");
      // admission row default closed / preserve existing
      let admission = admissionByIdentity.get(identity.id);
      if (!admission) {
        queue("INSERT INTO ic_product_admissions(id,owner_id,product_identity_id,discovery_product_id,connection_id,connection_name,customer_id,store_id,store_name,asin,status,ops_enabled,automation_enabled,identity_verified,external_accessible,diagnosis_status,generation,reason,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())",
          icUid("adm"), owner, identity.id, disc.id, connection.id, connection.remark_name, customerId, storeId, storeName, group.asin, identityType === "conflict" ? "blocked" : "pending", 0, 0, identityVerified, 1, "not_started", 1,
          identityType === "conflict" ? conflictReason : identityType === "unknown" ? conflictReason : "新发现商品默认关闭，待人工开启准入；开启前不进入 P02，不触发历史经营查询或 AI 诊断");
      } else {
        let newStatus = admission.status;
        let reason = admission.reason;
        if (identityType === "conflict") { newStatus = "blocked"; reason = conflictReason; }
        else if (identityType === "unknown" && admission.ops_enabled) { newStatus = "blocked"; reason = conflictReason; }
        else if (newStatus === "blocked" && identityVerified) { newStatus = admission.ops_enabled ? "initializing" : "pending"; reason = admission.ops_enabled ? "身份复核通过，等待诊断" : "身份已核实，待人工开启"; }
        queue("UPDATE ic_product_admissions SET discovery_product_id=?, connection_id=?, connection_name=?, customer_id=?, store_id=?, store_name=?, asin=?, identity_verified=?, status=?, reason=?, updated_at=unixepoch() WHERE id=? AND owner_id=?",
          disc.id, connection.id, connection.remark_name, customerId, storeId, storeName, group.asin, identityVerified, newStatus, reason, admission.id, owner);
      }
      if (writes.length >= 60) await db.batch(writes.splice(0));
    }
    if (writes.length) await db.batch(writes);
    const summary = await buildAdmissionSummary(db, owner, connection.id, customerId);
    summary.warnings = warnings;
    summary.partial = partial || summary.partial;
    summary.fetched = fetched; summary.total = total; summary.pages = pages;
    summary.lastSyncAt = Math.floor(Date.now() / 1000);
    summary.lastSyncStatus = partial || summary.partial ? "partial" : "success";
    await icRun(db, "UPDATE ic_sync_runs SET status=?, total=?, fetched=?, pages=?, partial=?, error_note=?, summary_json=?, finished_at=unixepoch() WHERE id=? AND owner_id=?",
      partial || summary.partial ? "partial" : "success", total, fetched, pages, partial || summary.partial ? 1 : 0, warnings.join("；"), icJson(summary), syncId, owner);
    await icRun(db, "UPDATE ic_connections SET conn_status='connected', auth_status='valid', last_verified_at=unixepoch(), last_error=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", warnings.join("；"), connection.id, owner);
    await recordRun(db, owner, {connectionId:connection.id, toolId:"erp_listing", customerId, featureKey:"p12.product_sync", status:partial?"partial":"success", durationMs:Date.now()-started, requestSummary:{offset:0,length:200,principal_uid:principalUid,mid}, responseSummary:{fetched,total,pages,stores:summary.authorizedStores,products:summary.discoveredOperable,partial:summary.partial}, validObjects:summary.discoveredOperable, expectedObjects:summary.discoveredOperable + summary.pendingVerify, errorType:partial?"partial":"", errorMessage:warnings.join("；")});
    return {ok:true, syncId, summary, fetched, total, pages, partial:partial || summary.partial, warnings};
  } catch (error) {
    errorNote = error?.message || "sync_failed";
    await icRun(db, "UPDATE ic_sync_runs SET status='failed', total=?, fetched=?, pages=?, partial=1, error_note=?, summary_json=?, finished_at=unixepoch() WHERE id=? AND owner_id=?", total, fetched, pages, errorNote.slice(0,500), icJson({error:errorNote}), syncId, owner);
    await icRun(db, "UPDATE ic_connections SET conn_status=?, last_error=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", ["auth","timeout","network","protocol"].includes(errorNote) ? "error" : "connected", errorNote.slice(0,300), connection.id, owner);
    await recordRun(db, owner, {connectionId:connection.id, toolId:"erp_listing", featureKey:"p12.product_sync", status:"error", durationMs:Date.now()-started, errorType:error?.message || "sync_failed", errorMessage:errorNote, requestSummary:{offset:0,length:200}, responseSummary:{fetched,total,pages}});
    await openError(db, owner, {connectionId:connection.id, errorType:error?.message || "sync_failed", message:errorNote, scope:{feature:"product_sync", connection_id:connection.id}, affectedTasks:"商品发现同步"});
    return {ok:false, syncId, error:errorNote, summary:null};
  }
}

function parentGroupCount(products) {
  const groups = new Set();
  for (const p of products) if (p.identity_type === "child" && p.parent_asin) groups.add(p.parent_asin);
  return groups.size;
}
export async function buildAdmissionSummary(db, owner, connectionId = "", customerId = "") {
  const params = [owner];
  let where = "WHERE owner_id=?";
  if (connectionId) { where += " AND connection_id=?"; params.push(connectionId); }
  if (customerId) { where += " AND customer_id=?"; params.push(customerId); }
  const products = await icAll(db, `SELECT * FROM ic_discovered_products ${where} ORDER BY store_key,parent_asin,asin`, ...params);
  const stores = await icAll(db, `SELECT * FROM ic_stores WHERE owner_id=? ${connectionId ? "AND connection_id=?" : ""} ${customerId ? "AND customer_id=?" : ""} ORDER BY store_key`, ...(connectionId ? (customerId ? [owner, connectionId, customerId] : [owner, connectionId]) : (customerId ? [owner, customerId] : [owner])));
  const admissions = await icAll(db, `SELECT * FROM ic_product_admissions WHERE owner_id=? ${connectionId ? "AND connection_id=?" : ""} ${customerId ? "AND customer_id=?" : ""}`, ...(connectionId ? (customerId ? [owner, connectionId, customerId] : [owner, connectionId]) : (customerId ? [owner, customerId] : [owner])));
  const admByPI = new Map(admissions.map(a => [a.product_identity_id, a]));
  const childAsins = new Set(), standaloneAsins = new Set(), parentGroups = new Set(), skuSet = new Set(), storeKeys = new Set();
  let operable = 0, admitted = 0, pendingVerify = 0, totalSkuRows = 0, unknownCount = 0, conflictCount = 0;
  const byDiscovery = new Map();
  for (const row of await icAll(db,"SELECT discovery_product_id,sku FROM ic_product_skus WHERE owner_id=?",owner)) {
    if (!byDiscovery.has(row.discovery_product_id)) byDiscovery.set(row.discovery_product_id,[]);
    byDiscovery.get(row.discovery_product_id).push(row);
  }
  const countedIdentities = new Set();
  for (const p of products) {
    storeKeys.add(p.store_key);
    const skus = byDiscovery.get(p.id) || [];
    for (const s of skus) if(s.sku) skuSet.add(`${p.store_key}|${p.asin}|${s.sku}`);
    if (countedIdentities.has(p.product_identity_id)) continue;
    countedIdentities.add(p.product_identity_id);
    totalSkuRows += skus.length;
    if (p.identity_type === "child") { childAsins.add(`${p.store_key}|${p.asin}`); if (p.parent_asin) parentGroups.add(p.parent_asin); }
    if (p.identity_type === "standalone") standaloneAsins.add(`${p.store_key}|${p.asin}`);
    if (p.identity_type === "unknown") unknownCount++;
    if (p.identity_type === "conflict") conflictCount++;
    if (p.identity_type === "unknown" || p.identity_type === "conflict" || p.mapping_status === "conflict" || !p.identity_verified) pendingVerify++;
    if (p.identity_verified && (p.identity_type === "child" || p.identity_type === "standalone")) {
      operable++;
      const admit = admByPI.get(p.product_identity_id);
      if (admit?.ops_enabled) admitted++;
    }
  }
  const lastSync = await icOne(db, "SELECT * FROM ic_sync_runs WHERE owner_id=? AND connection_id=? AND kind='lingxing_products' ORDER BY started_at DESC,id DESC LIMIT 1", owner, connectionId || "");
  const unadmitted = Math.max(0, operable - admitted);
  const authorizedStores = new Set(stores.map(s => `${s.connection_id}|${s.store_key}`)).size || storeKeys.size;
  return {
    authorizedStores, parentAsinCount: parentGroups.size, childAsinCount: childAsins.size,
    standaloneAsinCount: standaloneAsins.size, skuCount: skuSet.size, skuRows: totalSkuRows,
    discoveredOperable: operable, admittedCount: admitted, unadmittedCount: unadmitted, pendingVerify, unknownCount, conflictCount,
    pendingVerifyIncomplete: pendingVerify, partial: Number(lastSync?.partial || 0) === 1,
    lastSyncAt: lastSync?.finished_at || lastSync?.started_at || null, lastSyncStatus: lastSync?.status || "未同步"
  };
}


export const archiveMcpKey = id => "m:"+id;
export const archiveShopKey = id => "s:"+id;
export const archiveParentKey = (id, market, asin) => "p:"+id+"|"+market+"|"+asin;
export const archiveAsinKey = id => "a:"+id;

// Immutable, owner-scoped allocation; each statement serializes sibling sequence allocation.
export async function ensureArchiveNumbers(db, owner) {
  const allocate=async(level, candidates)=>{
    const width=level===1?6:3;
    await icRun(db,`WITH candidates AS (${candidates}),
      missing AS (SELECT DISTINCT x.node_key,x.parent_key,COALESCE(p.archive_no,'') AS parent_no
        FROM candidates x LEFT JOIN ic_archive_numbers p ON p.owner_id=?1 AND p.node_key=x.parent_key
        WHERE NOT EXISTS (SELECT 1 FROM ic_archive_numbers n WHERE n.owner_id=?1 AND n.node_key=x.node_key)
        AND (x.parent_key='' OR p.node_key IS NOT NULL)),
      ranked AS (SELECT m.*,COALESCE((SELECT MAX(n.seq) FROM ic_archive_numbers n WHERE n.owner_id=?1 AND n.parent_key=m.parent_key),0)+ROW_NUMBER() OVER(PARTITION BY m.parent_key ORDER BY m.node_key) AS next_seq FROM missing m)
      INSERT INTO ic_archive_numbers(owner_id,node_key,parent_key,level,seq,archive_no)
      SELECT ?1,node_key,parent_key,${level},next_seq,CASE WHEN parent_no='' THEN printf('%06d',next_seq) ELSE parent_no||'-'||printf('%0${width}d',next_seq) END FROM ranked
      WHERE next_seq<=999999
      ON CONFLICT(owner_id,node_key) DO NOTHING`,owner);
  };
  await allocate(1,"SELECT 'm:'||id node_key,'' parent_key FROM ic_connections WHERE owner_id=?1 AND source_type='lingxing_mcp'");
  await allocate(2,"SELECT 's:'||s.id node_key,'m:'||s.connection_id parent_key FROM ic_stores s JOIN ic_connections c ON c.owner_id=s.owner_id AND c.id=s.connection_id WHERE s.owner_id=?1 AND c.source_type='lingxing_mcp'");
  const base=" FROM ic_discovered_products d JOIN ic_stores s ON s.owner_id=d.owner_id AND s.connection_id=d.connection_id AND s.store_key=d.store_key WHERE d.owner_id=?1 AND d.identity_verified=1";
  await allocate(3,"SELECT 'p:'||s.id||'|'||d.marketplace_id||'|'||d.parent_asin node_key,'s:'||s.id parent_key"+base+" AND d.identity_type='child' AND d.parent_asin<>'' UNION SELECT 'a:'||d.id node_key,'s:'||s.id parent_key"+base+" AND d.identity_type='standalone'");
  await allocate(4,"SELECT 'a:'||d.id node_key,'p:'||s.id||'|'||d.marketplace_id||'|'||d.parent_asin parent_key"+base+" AND d.identity_type='child' AND d.parent_asin<>''");
  return await icAll(db,"SELECT node_key,parent_key,archive_no FROM ic_archive_numbers WHERE owner_id=?",owner);
}

const ADMITTABLE_TYPES = new Set(["child","standalone"]);
export function listingAssessment(row) {
  const {price,available} = icParse(row.source_json,{}) || {};
  const stock = available == null ? "FBA 可售量缺失" : available <= 0 ? "FBA 无可售库存，请核查补货" : `FBA 可售 ${available} 件`;
  return [row.status_text, price == null ? "售价缺失" : `售价 USD ${price}`, stock].filter(Boolean).join(" · ");
}

export async function enableAdmission(db, owner, admissionId, {actor = "管理员"} = {}) {
  const admission = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=? AND owner_id=?", admissionId, owner);
  if (!admission) return {ok:false, error:"产品准入记录不存在或不在当前授权范围。"};
  const identity = await icOne(db, "SELECT * FROM ic_product_identities WHERE id=? AND owner_id=?", admission.product_identity_id, owner);
  if (!identity) return {ok:false, error:"产品身份不存在。"};
  const connection = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=?", admission.connection_id, owner);
  if (!connection || connection.config_status !== "enabled" || connection.conn_status === "error" || connection.auth_status !== "valid") return {ok:false, error:"连接未启用、已暂停或授权失效，不能开启产品准入。"};
  const store = await icOne(db, "SELECT * FROM ic_stores WHERE owner_id=? AND connection_id=? AND store_key=?", owner, admission.connection_id, admission.store_id);
  if (!store || store.auth_status !== "valid" || store.mapping_status === "conflict") return {ok:false, error:"店铺授权失效或身份冲突，不能开启产品准入。"};
  if (!ADMITTABLE_TYPES.has(identity.identity_type) || !identity.identity_verified) return {ok:false, error: identity.identity_type === "unknown" ? "商品身份未核实（缺失 Parent ASIN），已禁用开启并提示原因。" : identity.identity_type === "conflict" ? "商品身份冲突待核实，不能开启产品准入。" : "当前对象不是可经营商品身份，不能开启产品准入。"};
  if (admission.ops_enabled) {
    return {ok:true, already:true, admission, taskId:admission.diagnosis_task_id, message:"产品已准入，本次未重复建档或重复创建诊断任务。"};
  }
  const discoveries = await icAll(db, "SELECT id FROM ic_discovered_products WHERE owner_id=? AND product_identity_id=?", owner, admission.product_identity_id);
  const discoveredIds = Array.from(new Set([admission.discovery_product_id, ...discoveries.map(d => d.id)].filter(Boolean)));
  let skus = [];
  for (const did of discoveredIds) {
    const rows = await icAll(db, "SELECT * FROM ic_product_skus WHERE owner_id=? AND discovery_product_id=? ORDER BY sku", owner, did);
    for (const row of rows) if (!skus.some(s => s.sku === row.sku)) skus.push(row);
  }
  skus = skus.sort((a,b) => String(a.sku).localeCompare(String(b.sku)));
  const profiles = [];
  const skuList = skus.length ? skus : [{sku:""}];
  for (const s of skuList) {
    const profileKey = `${admission.store_id}|${admission.asin}|${s.sku || ""}`;
    const existingProfile = await icOne(db, "SELECT * FROM product_profiles WHERE owner_id=? AND customer_id=? AND product_key=?", owner, admission.customer_id, profileKey);
    if (!existingProfile) {
      await icRun(db, "INSERT INTO product_profiles(owner_id,customer_id,product_key,manual_name,tags,owner_name,positioning,updated_at) VALUES(?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(owner_id,customer_id,product_key) DO NOTHING",
        owner, admission.customer_id, profileKey, "", "[]", "", "");
      await icRun(db, "INSERT INTO product_profile_history(id,owner_id,customer_id,product_key,field,old_value,new_value,reason,source,actor) VALUES(?,?,?,?,?,?,?,?,?,?)",
        icUid("hist"), owner, admission.customer_id, profileKey, "profile_initialized", "", "P12 产品准入初始化；保留人工档案字段，不覆盖已有内容", "P12 产品准入 W11", "P12 产品准入", actor);
    }
    await icRun(db, "INSERT INTO product_profile_history(id,owner_id,customer_id,product_key,field,old_value,new_value,reason,source,actor) VALUES(?,?,?,?,?,?,?,?,?,?)",
      icUid("hist"), owner, admission.customer_id, profileKey, "listing_snapshot", "", listingAssessment(s), "接入时商品快照 · " + (s.last_sync_at ? new Date(s.last_sync_at*1000).toISOString() : "时间未知"), "P12", actor);
    profiles.push(profileKey);
  }
  const generation = Number(admission.generation) || 1;
  const taskId = `p12diag-${admission.id}-${generation}`;
  const existingTask = await icOne(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", taskId, owner);
  if (!existingTask) {
    const day = icToday();
    const productTitle = identity.display_name || admission.asin;
    await icRun(db, "INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json) VALUES(?,?,?,?,2,?,'pending',?,?,?,?,?,'ai',?)",
      taskId, owner, `P02 初始诊断 · ${productTitle}`.slice(0,180),
      `由 P12 产品准入触发：客户 ${admission.customer_id}，店铺 ${admission.store_name || admission.store_id}，ASIN ${admission.asin}，SKU ${skus.map(s => s.sku).filter(Boolean).join("、") || "待映射"}。仅在授权范围内使用已验证数据能力；数据或 AI 模型未配置时标记待配置/部分诊断，不伪造结论，不授予外部写入权限。`,
      day, admission.customer_id, "张帅兵", admission.store_id, admission.store_name || "", profiles[0] || "", icJson({source:"P12", admission_id:admission.id, product_identity_id:identity.id, generation, diagnosis_stage:"queued"}));
    await icRun(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", icUid("ev"), owner, taskId, "created", "P12 准入", "产品准入成功，创建初始诊断任务（幂等键 " + admission.id + ":" + generation + "）");
  }
  const now = icNow();
  await icRun(db, "UPDATE ic_product_admissions SET ops_enabled=1, status='initializing', diagnosis_status='queued', diagnosis_task_id=?, profile_key=?, generation=?, identity_verified=?, reason=?, enabled_at=unixepoch(), updated_at=unixepoch() WHERE id=? AND owner_id=?",
    taskId, profiles[0] || "", generation, identity.identity_verified, "准入成功：已建立/复用专属档案并排队 P02 初始诊断；自动化授权另行管理，外部写入未授权。", admission.id, owner);
  const idem = `${admission.id}:enable:${generation}`;
  const existingEvent = await icOne(db, "SELECT id FROM ic_admission_events WHERE owner_id=? AND idempotency_key=?", owner, idem);
  if (!existingEvent) {
    await icRun(db, "INSERT INTO ic_admission_events(id,owner_id,admission_id,product_identity_id,connection_id,event_type,from_status,to_status,reason,actor,task_id,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
      icUid("aenv"), owner, admission.id, identity.id, admission.connection_id, "enable", admission.status, "initializing", "正式开启产品准入", actor, taskId, idem);
  }
  const updated = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=?", admission.id);
  return {ok:true, already:false, admission:updated, taskId, profiles};
}
export async function disableAdmission(db, owner, admissionId, {actor = "管理员", reason = "人工关闭产品准入"} = {}) {
  const admission = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=? AND owner_id=?", admissionId, owner);
  if (!admission) return {ok:false, error:"产品准入记录不存在。"};
  if (!admission.ops_enabled) return {ok:true, already:true, admission, message:"产品已处于关闭状态。"};
  const generation = Number(admission.generation) || 1;
  await icRun(db, "UPDATE ic_product_admissions SET ops_enabled=0, automation_enabled=0, status='disabled', diagnosis_status='disabled', reason=?, disabled_at=unixepoch(), updated_at=unixepoch() WHERE id=? AND owner_id=?", reason.slice(0,300), admission.id, owner);
  // A family membership change invalidates previous whole-family conclusions.
  const family=await icOne(db,"SELECT parent_asin,identity_type FROM ic_discovered_products WHERE owner_id=? AND id=?",owner,admission.discovery_product_id);
  if(family?.identity_type==="child"&&family.parent_asin)await icRun(db,"UPDATE ic_product_admissions SET status='initializing',diagnosis_status='queued',reason='父体接入范围已变化，等待重新诊断',updated_at=unixepoch() WHERE owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND ops_enabled=1 AND id IN (SELECT a.id FROM ic_product_admissions a JOIN ic_discovered_products d ON d.id=a.discovery_product_id AND d.owner_id=a.owner_id WHERE d.parent_asin=? AND d.identity_type='child')",owner,admission.connection_id,admission.customer_id,admission.store_id,family.parent_asin);

  await icRun(db, "INSERT INTO ic_admission_events(id,owner_id,admission_id,product_identity_id,connection_id,event_type,from_status,to_status,reason,actor,task_id,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    icUid("aenv"), owner, admission.id, admission.product_identity_id, admission.connection_id, "disable", admission.status, "disabled", reason, actor, admission.diagnosis_task_id, `${admission.id}:disable:${generation}`);
  if (admission.diagnosis_task_id) {
    const task = await icOne(db, "SELECT * FROM tasks WHERE id=? AND owner_id=?", admission.diagnosis_task_id, owner);
    if (task) await icRun(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", icUid("ev"), owner, task.id, "note", actor, "产品准入已关闭：" + reason.slice(0,200) + "；停止未来自动处理，保留档案、历史计划、任务与报告。");
  }
  const updated = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=?", admission.id);
  return {ok:true, already:false, admission:updated};
}
export async function reopenAdmission(db, owner, admissionId, {actor = "管理员"} = {}) {
  const admission = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=? AND owner_id=?", admissionId, owner);
  if (!admission) return {ok:false, error:"产品准入记录不存在。"};
  if (admission.ops_enabled) return {ok:true, already:true, admission, taskId:admission.diagnosis_task_id};
  const identity = await icOne(db, "SELECT * FROM ic_product_identities WHERE id=? AND owner_id=?", admission.product_identity_id, owner);
  const connection = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=?", admission.connection_id, owner);
  if (!connection || connection.config_status !== "enabled" || connection.auth_status !== "valid") return {ok:false, error:"连接或授权未恢复，不能重新开启。"};
  if (!identity || !ADMITTABLE_TYPES.has(identity.identity_type) || !identity.identity_verified) return {ok:false, error:"产品身份或权限复核未通过，不能重新开启。"};
  const store = await icOne(db,"SELECT * FROM ic_stores WHERE owner_id=? AND connection_id=? AND store_key=?",owner,admission.connection_id,admission.store_id);
  if (!store || store.auth_status !== "valid" || store.mapping_status === "conflict" || connection.conn_status === "error") return {ok:false,error:"请先复核店铺授权。"};
  const nextGen = (Number(admission.generation) || 1) + 1;
  await icRun(db, "UPDATE ic_product_admissions SET generation=?, status='initializing', diagnosis_status='queued', reason=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", nextGen, "重新开启：复用历史产品档案并启动更新诊断", admission.id, owner);
  await icRun(db, "INSERT INTO ic_admission_events(id,owner_id,admission_id,product_identity_id,connection_id,event_type,from_status,to_status,reason,actor,task_id,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    icUid("aenv"), owner, admission.id, admission.product_identity_id, admission.connection_id, "reopen", admission.status, "initializing", "重新开启准入并重新验证", actor, "", `${admission.id}:reopen:${nextGen}`);
  const previous = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=?", admission.id);
  // create new diagnosis task while reusing same profile rows
  const result = await enableAdmissionFromDisabled(db, owner, previous, actor);
  const updated = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=?", admission.id);
  return {ok:true, already:false, admission:updated, taskId:updated.diagnosis_task_id, profiles:result.profiles};
}
async function enableAdmissionFromDisabled(db, owner, admission, actor) {
  const discoveries = await icAll(db, "SELECT id FROM ic_discovered_products WHERE owner_id=? AND product_identity_id=?", owner, admission.product_identity_id);
  const discoveredIds = Array.from(new Set([admission.discovery_product_id, ...discoveries.map(d => d.id)].filter(Boolean)));
  const skuSet = new Map();
  for (const did of discoveredIds) for (const row of await icAll(db, "SELECT * FROM ic_product_skus WHERE owner_id=? AND discovery_product_id=?", owner, did)) if (!skuSet.has(row.sku)) skuSet.set(row.sku, row);
  const skus = Array.from(skuSet.values()).sort((a,b) => String(a.sku).localeCompare(String(b.sku)));
  const profiles = [];
  for (const s of (skus.length ? skus : [{sku:""}])) {
    const key = `${admission.store_id}|${admission.asin}|${s.sku || ""}`;
    await icRun(db, "INSERT INTO product_profiles(owner_id,customer_id,product_key,manual_name,tags,owner_name,positioning,updated_at) VALUES(?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(owner_id,customer_id,product_key) DO NOTHING", owner, admission.customer_id, key, "", "[]", "", "");
    await icRun(db, "INSERT INTO product_profile_history(id,owner_id,customer_id,product_key,field,old_value,new_value,reason,source,actor) VALUES(?,?,?,?,?,?,?,?,?,?)",
      icUid("hist"), owner, admission.customer_id, key, "listing_snapshot", "", listingAssessment(s), "接入时商品快照 · " + (s.last_sync_at ? new Date(s.last_sync_at*1000).toISOString() : "时间未知"), "P12", actor);
    profiles.push(key);
  }
  const generation = Number(admission.generation) || 1;
  const taskId = `p12diag-${admission.id}-${generation}`;
  const existingTask = await icOne(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", taskId, owner);
  if (!existingTask) {
    const identity = await icOne(db, "SELECT * FROM ic_product_identities WHERE id=? AND owner_id=?", admission.product_identity_id, owner);
    await icRun(db, "INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json) VALUES(?,?,?,?,2,?,'pending',?,?,?,?,?,'ai',?)",
      taskId, owner, `P02 更新诊断 · ${identity?.display_name || admission.asin}`.slice(0,180), "重新开启准入后的更新诊断；复用既有档案与历史，不重复建档；仅在授权范围执行。", icToday(), admission.customer_id, "张帅兵", admission.store_id, admission.store_name || "", profiles[0] || "", icJson({source:"P12", admission_id:admission.id, generation, diagnosis_stage:"queued"}));
    await icRun(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", icUid("ev"), owner, taskId, "created", actor, "重新开启产品准入，创建更新诊断任务");
  }
  await icRun(db, "UPDATE ic_product_admissions SET ops_enabled=1, status='initializing', diagnosis_status='queued', diagnosis_task_id=?, profile_key=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", taskId, profiles[0] || "", admission.id, owner);
  return {profiles, taskId};
}
export async function retryAdmissionDiagnosis(db, owner, admissionId, {actor = "管理员"} = {}) {
  const admission = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=? AND owner_id=?", admissionId, owner);
  if (!admission) return {ok:false, error:"产品准入记录不存在。"};
  if (!admission.ops_enabled) return {ok:false, error:"产品已关闭准入，不能执行自动诊断；请先重新开启。"};
  if (!["failed","needs_config","partial","blocked"].includes(admission.status)) return {ok:false, error:"当前状态无需重试诊断。"};
  const nextGen = (Number(admission.generation) || 1) + 1;
  await icRun(db, "UPDATE ic_product_admissions SET generation=?, status='initializing', diagnosis_status='queued', reason=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", nextGen, "已重试初始诊断，复用同一产品档案", admission.id, owner);
  const prev = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=?", admission.id);
  const res = await enableAdmissionFromDisabled(db, owner, prev, actor);
  await icRun(db, "INSERT INTO ic_admission_events(id,owner_id,admission_id,product_identity_id,connection_id,event_type,from_status,to_status,reason,actor,task_id,idempotency_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    icUid("aenv"), owner, admission.id, admission.product_identity_id, admission.connection_id, "diagnosis_retry", admission.status, "initializing", "重试初始诊断", actor, res.taskId, `${admission.id}:diagretry:${nextGen}`);
  return {ok:true, admission:await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=?", admission.id), taskId:res.taskId};
}
export async function batchAdmissions(db, owner, {ids = [], parentAsin = "", storeKey = "", enable = true, actor = "管理员"} = {}) {
  let targets = [];
  if (ids.length) {
    for (const id of ids) {
      const a = await icOne(db, "SELECT * FROM ic_product_admissions WHERE owner_id=? AND id=?", owner, id);
      if (a) targets.push(a);
    }
  } else if (parentAsin && storeKey) {
    targets = await icAll(db, "SELECT a.* FROM ic_product_admissions a JOIN ic_discovered_products d ON d.id=a.discovery_product_id AND d.owner_id=a.owner_id WHERE a.owner_id=? AND d.store_key=? AND d.parent_asin=? ORDER BY a.asin", owner, storeKey, parentAsin);
  }
  if (!targets.length) return {ok:false, error:"未找到符合条件的父体系列子体或所选产品。"};
  const results = [];
  let success = 0, failed = 0;
  for (const admission of targets) {
    const r = enable ? (admission.ops_enabled ? {ok:true, already:true, taskId:admission.diagnosis_task_id} : (admission.status==="disabled" ? await reopenAdmission(db, owner, admission.id, {actor}) : await enableAdmission(db, owner, admission.id, {actor}))) : await disableAdmission(db, owner, admission.id, {actor, reason:"父体批量关闭"});
    if (r.ok) success++; else failed++;
    results.push({id:admission.id, asin:admission.asin, store_id:admission.store_id, ok:r.ok, already:r.already || false, error:r.error || "", taskId:r.taskId || ""});
  }
  const scope = parentAsin && storeKey ? await buildParentGroupSummary(db, owner, storeKey, parentAsin) : null;
  return {ok: success > 0, partial: failed > 0 && success > 0, success, failed, results, scope};
}
export async function buildParentGroupSummary(db, owner, storeKey, parentAsin) {
  const rows = await icAll(db, "SELECT d.*, a.id AS admission_id, a.ops_enabled, a.status AS admission_status, a.diagnosis_status, a.diagnosis_task_id FROM ic_discovered_products d LEFT JOIN ic_product_admissions a ON a.product_identity_id=d.product_identity_id AND a.owner_id=d.owner_id WHERE d.owner_id=? AND d.store_key=? AND d.parent_asin=? ORDER BY d.asin", owner, storeKey, parentAsin);
  const skuRows = await icAll(db, "SELECT s.* FROM ic_product_skus s JOIN ic_discovered_products d ON d.id=s.discovery_product_id AND d.owner_id=s.owner_id WHERE d.owner_id=? AND d.store_key=? AND d.parent_asin=?", owner, storeKey, parentAsin);
  return {parentAsin, storeKey, total:rows.length, enabled:rows.filter(r => r.ops_enabled).length, disabled:rows.filter(r => !r.ops_enabled).length, skuCount:skuRows.length, partialEnabled: rows.some(r => r.ops_enabled) && rows.some(r => !r.ops_enabled), rows};
}
export async function diagnosisProgress(db, owner, admissionId, {modelRows = [], actor = "管理员"} = {}) {
  const admission = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=? AND owner_id=?", admissionId, owner);
  if (!admission) return {ok:false, error:"产品准入记录不存在。"};
  if (!admission.ops_enabled) return {ok:false, error:"产品已关闭准入，自动处理被服务端拦截。"};
  // Status inspection is read-only; only the scheduled diagnosis engine changes its lifecycle.
  return {ok:true,status:admission.status,diagnosis:admission.diagnosis_status,reason:admission.reason||"等待 P02 后台自动处理",updated:admission};
}
export async function filterAdmittedScope(db, owner, customerId, products) {
  try {
    const count = await icOne(db, "SELECT count(*) AS n FROM ic_product_admissions WHERE owner_id=? AND customer_id=?", owner, customerId);
    if (!count?.n) return [];
    const rows = await icAll(db, "SELECT i.store_key,i.asin FROM ic_product_admissions a JOIN ic_product_identities i ON i.id=a.product_identity_id AND i.owner_id=a.owner_id WHERE a.owner_id=? AND a.customer_id=? AND a.ops_enabled=1 AND a.status NOT IN ('disabled','blocked','auth_invalid')", owner, customerId);
    const allowed = new Set(rows.map(r => `${r.store_key}|${r.asin}`));
    return (products || []).filter(p => allowed.has(`${p.storeId}|${p.asin}`));
  } catch { return []; }
}

// ---- tools discovery ----
const KNOWN_TOOL_CAPABILITIES = {
  erp_listing: [["product.identity","商品身份","listing fields","文本","store/asin/sku"],["price.listing","listing_price","listing_price","币种","store/asin/sku"],["rating.stars","评分","stars","星","store/asin"],["review.count","评论数","reviews_num","条","store/asin"],["inventory.fba.sellable","FBA可售库存","afn_fulfillable_quantity","件","store/asin/sku"],["inventory.fba.inbound","FBA在途库存","afn_inbound_working_quantity/afn_inbound_shipped_quantity/afn_inbound_receiving_quantity","件","store/asin/sku"],["rank.bsr.small_category","小类BSR","small_rank","名","store/asin"]],
  get_fba_stock_list: [["inventory.fba.sellable","FBA仓库库存","afn_fulfillable_quantity","件","store/asin/sku"]],
  ad_campaign_report: [["ad.spend","广告花费","spend","币种","store/campaign/day"],["ad.impressions","广告曝光","impressions","次","store/campaign/day"],["ad.clicks","广告点击","clicks","次","store/campaign/day"],["ad.attributed_orders","广告归因订单","orders","单","store/campaign/day"]],
  query_product_performance_asin_lists: [["sales.units","商品表现销量","volume/units","件","store/asin/day"],["sales.revenue","商品表现销售额","amount","币种","store/asin/day"],["ad.spend","商品表现广告花费","spend","币种","store/asin/day"]],
  business_dashboard_stock_age: [["stock.age","库龄分布","age bins","件","store/asin/sku"]],
  get_fba_shipment_list: [["shipment.fba","FBA货件","shipment items","件","store/shipment"]]
};
export async function syncConnectionTools(db, owner, connection, creds, prefetched = null) {
  const started = Date.now();
  const runId = icUid("run");
  let mcp, defs = [], business = [], partial = false, errorNote = "";
  try {
    mcp = prefetched?.mcp || await icMcpOpen(creds.address, creds.key, 18000, creds.header_name, connection.source_type === "sif_mcp" ? "2025-06-18" : "2025-03-26");
    defs = prefetched?.defs || await mcp.listTools();
    if (connection.source_type === "lingxing_mcp") {
      let offset = 0, total = 0;
      for (let p = 0; p < 40; p++) {
        let payload;
        try { payload = await mcp.call("help", {offset, limit:50}); }
        catch (error) { partial = true; errorNote = "业务工具 help 分页不可用：" + (error?.message || "tool"); break; }
        const data = payload?.data || {};
        const tools = Array.isArray(data.tools) ? data.tools : [];
        total = Number(data.total ?? tools.length) || tools.length;
        business.push(...tools);
        offset += tools.length;
        if (!tools.length || offset >= total) break;
      }
    }
    const allDefs = new Map();
    for (const tool of defs) {
      allDefs.set(tool.name, {tool_id:tool.name, name:tool.name, description:tool.description || "", tool_type: connection.source_type === "sif_mcp" ? (tool.annotations?.readOnlyHint === true ? "read" : tool.annotations?.readOnlyHint === false ? "write" : "unknown") : (["help","search","action","approval_status"].includes(tool.name) ? "read" : (tool.annotations?.readOnlyHint === false ? "write" : "read")), schema_json: tool.inputSchema || {}, raw:tool});
    }
    for (const tool of business) {
      const id = String(tool?.toolId || "").trim();
      if (!id) continue;
      allDefs.set(id, {tool_id:id, name:tool.displayName || id, description:tool.description || "", tool_type:["read","write"].includes(tool.toolType) ? tool.toolType : "unknown", schema_json:{discovered_from:"help", callChain:tool.callChain || []}});
    }
    // fetch full schema for known candidate tools
    for (const id of connection.source_type === "lingxing_mcp" ? Object.keys(KNOWN_TOOL_CAPABILITIES) : []) {
      if (!allDefs.has(id)) continue;
      try {
        const detail = await mcp.call("search", {toolId:id});
        if (detail?.data?.inputSchema) allDefs.get(id).schema_json = {inputSchema:detail.data.inputSchema, description:detail.data.description || "", toolType:detail.data.toolType || allDefs.get(id).tool_type};
        if (detail?.data?.toolType) allDefs.get(id).tool_type = detail.data.toolType;
      } catch { /* keep candidate definition; partial not fatal for each schema */ }
    }
    let changes = 0;
    for (const tool of allDefs.values()) {
      const schemaText = JSON.stringify(tool.schema_json || {});
      const hash = await icHash(schemaText);
      const existing = await icOne(db, "SELECT * FROM ic_interface_tools WHERE owner_id=? AND connection_id=? AND tool_id=?", owner, connection.id, tool.tool_id);
      if (!existing) {
        await icRun(db, "INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,name,description,tool_type,schema_json,status,schema_hash,version,evidence_json,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?, '1',?,unixepoch())",
          icUid("tool"), owner, connection.id, tool.tool_id, tool.name.slice(0,200), tool.description.slice(0,1000), tool.tool_type, schemaText, tool.tool_type === "read" ? "discovered" : "discovered", hash, icJson({source:connection.source_type === "lingxing_mcp" && tool.tool_id !== "help" && tool.tool_id !== "search" && tool.tool_id !== "action" && tool.tool_id !== "approval_status" ? "help/search" : "tools/list", protocol_version:mcp.protocolVersion}));
      } else if (existing.schema_hash !== hash) {
        changes++;
        await icRun(db, "INSERT INTO ic_tool_changes(id,owner_id,connection_id,tool_id,old_hash,new_hash,change_type,diff_json,impact_json,status) VALUES(?,?,?,?,?,?,?,?,?, 'pending_review')",
          icUid("tchg"), owner, connection.id, tool.tool_id, existing.schema_hash, hash, "schema_changed", icJson({before:icParse(existing.schema_json, {}), after:tool.schema_json}), icJson({affected_capabilities: await icAll(db, "SELECT id,metric_id FROM ic_capabilities WHERE owner_id=? AND connection_id=? AND tool_id=?", owner, connection.id, tool.tool_id), action:"相关映射待复核，必要时暂停"}));
        await icRun(db, "UPDATE ic_interface_tools SET name=?, description=?, tool_type=?, schema_json=?, schema_hash=?, status='review', version=CAST(CAST(version AS INTEGER)+1 AS TEXT), updated_at=unixepoch() WHERE id=? AND owner_id=?", tool.name.slice(0,200), tool.description.slice(0,1000), tool.tool_type, schemaText, hash, existing.id, owner);
      } else {
        await icRun(db, "UPDATE ic_interface_tools SET name=?, description=?, tool_type=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", tool.name.slice(0,200), tool.description.slice(0,1000), tool.tool_type, existing.id, owner);
      }
    }
    // candidate capability registration from actual discovered tools (pending, not verified)
    let capCount = 0;
    for (const [toolId, defsList] of connection.source_type === "lingxing_mcp" ? Object.entries(KNOWN_TOOL_CAPABILITIES) : []) {
      if (!allDefs.has(toolId)) continue;
      const toolRow = await icOne(db, "SELECT * FROM ic_interface_tools WHERE owner_id=? AND connection_id=? AND tool_id=?", owner, connection.id, toolId);
      for (const [metricId, name, fieldPath, unit, grain] of defsList) {
        const metric = await icOne(db, "SELECT id FROM ic_metrics WHERE owner_id=? AND id=?", owner, metricId);
        if (!metric) continue;
        const existing = await icOne(db, "SELECT id FROM ic_capabilities WHERE owner_id=? AND connection_id=? AND tool_id=? AND metric_id=?", owner, connection.id, toolId, metricId);
        if (!existing) {
          await icRun(db, "INSERT INTO ic_capabilities(id,owner_id,connection_id,tool_id,metric_id,name,request_params_json,field_path,data_type,grain,unit,data_nature,status,role,version,evidence_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?, 'pending','primary',1,?)",
            icUid("cap"), owner, connection.id, toolId, metricId, name, icJson({toolId, candidate:true}), fieldPath, "number/text", grain, unit, "raw", icJson({tool_found:true, schema_hash:toolRow?.schema_hash || "", verified:false}));
          capCount++;
        }
      }
    }
    // SIF tools omitted from a complete refreshed catalog are unavailable, not silently retained as callable.
    if (connection.source_type === "sif_mcp") {
      const old = await icAll(db, "SELECT id,tool_id,status FROM ic_interface_tools WHERE owner_id=? AND connection_id=?", owner, connection.id);
      for (const row of old) {
        if (!allDefs.has(row.tool_id)) {
          if (row.status !== "unavailable") changes++;
          await icRun(db, "UPDATE ic_interface_tools SET status='unavailable',updated_at=unixepoch() WHERE id=? AND owner_id=?", row.id, owner);
          await icRun(db, "UPDATE ic_capabilities SET status='review',updated_at=unixepoch() WHERE owner_id=? AND connection_id=? AND tool_id=?", owner, connection.id, row.tool_id);
        } else if (row.status === "unavailable") {
          await icRun(db, "UPDATE ic_interface_tools SET status='review',updated_at=unixepoch() WHERE id=? AND owner_id=?", row.id, owner);
        }
      }
    }
    const toolCount = allDefs.size;
    await icRun(db, "UPDATE ic_connections SET tools_status=?, tool_count=?, capability_status=CASE WHEN capability_status='pending' THEN 'pending' ELSE capability_status END, conn_status='connected', auth_status='valid', last_verified_at=unixepoch(), last_error=?, updated_at=unixepoch() WHERE id=? AND owner_id=?",
      partial ? "partial" : "discovered", toolCount, errorNote, connection.id, owner);
    await icRun(db, "INSERT INTO ic_sync_runs(id,owner_id,connection_id,kind,status,total,fetched,pages,partial,error_note,summary_json,finished_at) VALUES(?,?,?, 'tools',?,?,?,?,?,?,?,unixepoch())",
      icUid("sync"), owner, connection.id, partial ? "partial" : "success", toolCount, toolCount, 1, partial ? 1 : 0, errorNote, icJson({metaTools:defs.length, businessTools:business.length, stored:toolCount, changes, candidateCapabilities:capCount}));
    await recordRun(db, owner, {connectionId:connection.id, toolId:"tools/list", featureKey:"p12.tool_discovery", status:partial?"partial":"success", durationMs:Date.now()-started, requestSummary:{method:connection.source_type === "sif_mcp" ? "initialize/tools/list" : "initialize/tools/list/help"}, responseSummary:{metaTools:defs.length,businessTools:business.length,stored:toolCount,changes,candidateCapabilities:capCount}, validObjects:toolCount, expectedObjects:toolCount});
    return {ok:true, toolCount, metaTools:defs.length, businessTools:business.length, changes, candidateCapabilities:capCount, partial, error:errorNote};
  } catch (error) {
    errorNote = connection.source_type === "sif_mcp" ? (["auth","timeout","network","protocol","http","rpc","pages","size","response"].includes(error?.message) ? error.message : "tool_discovery_failed") : (error?.message || "tool_discovery_failed");
    if (connection.source_type === "sif_mcp" && errorNote === "auth") await icRun(db, "UPDATE ic_connections SET auth_status='invalid' WHERE id=? AND owner_id=?", connection.id, owner);
    await icRun(db, "UPDATE ic_connections SET tools_status='unavailable', conn_status=?, last_error=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", ["auth","timeout","network","protocol"].includes(errorNote) ? "error" : "connected", errorNote.slice(0,300), connection.id, owner);
    await recordRun(db, owner, {connectionId:connection.id, toolId:"tools/list", featureKey:"p12.tool_discovery", status:"error", durationMs:Date.now()-started, errorType:errorNote, errorMessage:errorNote, requestSummary:{method:"initialize/tools/list"}});
    return {ok:false, error:errorNote};
  }
}

// ---- runs / errors / quality / resources ----
export async function recordRun(db, owner, {connectionId="", capabilityId="", toolId="", customerId="", storeId="", featureKey="", taskId="", status="success", httpStatus=0, durationMs=0, retryCount=0, attemptNo=1, errorType="", errorMessage="", requestSummary={}, responseSummary={}, validObjects=0, expectedObjects=0, fieldsComplete=1, timely=1, independentVerified=0, independentCorrect=0, version="1"}) {
  const id = icUid("run");
  const now = icNow();
  await icRun(db, "INSERT INTO ic_runs(id,owner_id,connection_id,capability_id,tool_id,customer_id,store_id,feature_key,task_id,status,http_status,duration_ms,retry_count,attempt_no,error_type,error_message,request_summary_json,response_summary_json,valid_objects,expected_objects,fields_complete,timely,independent_verified,independent_correct,version,created_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id, owner, connectionId, capabilityId, toolId, customerId, storeId, featureKey, taskId, status, httpStatus, Math.max(0, Math.round(durationMs)), retryCount, attemptNo, errorType.slice(0,120), errorMessage.slice(0,500), icJson(requestSummary), icJson(responseSummary), validObjects, expectedObjects, fieldsComplete ? 1 : 0, timely ? 1 : 0, independentVerified ? 1 : 0, independentCorrect ? 1 : 0, version, now, now);
  await icRun(db, "INSERT INTO ic_run_attempts(id,owner_id,run_id,attempt_no,status,duration_ms,error_type,error_message,created_at) VALUES(?,?,?,?,?,?,?,?,?)", icUid("att"), owner, id, attemptNo, status, Math.max(0, Math.round(durationMs)), errorType, errorMessage.slice(0,500), now);
  return id;
}
export async function openError(db, owner, {runId="", connectionId="", errorType="unknown", message="", scope={}, affectedTasks=""}) {
  const existing = await icOne(db, "SELECT * FROM ic_errors WHERE owner_id=? AND connection_id=? AND error_type=? AND status IN ('open','recovering') ORDER BY created_at DESC LIMIT 1", owner, connectionId, errorType);
  if (existing) return existing;
  const id = icUid("err");
  await icRun(db, "INSERT INTO ic_errors(id,owner_id,run_id,connection_id,error_type,message,scope_json,affected_tasks,status) VALUES(?,?,?,?,?,?,?,?, 'open')", id, owner, runId, connectionId, errorType.slice(0,80), message.slice(0,500), icJson(scope), affectedTasks.slice(0,300));
  return await icOne(db, "SELECT * FROM ic_errors WHERE id=?", id);
}
export async function computeQualityMetrics(db, owner, connectionId = "") {
  const runs = await icAll(db, `SELECT * FROM ic_runs WHERE owner_id=? ${connectionId ? "AND connection_id=?" : ""} ORDER BY created_at DESC,id DESC LIMIT 2000`, ...(connectionId ? [owner, connectionId] : [owner]));
  const total = runs.length;
  const success = runs.filter(r => r.status === "success").length;
  const finalValid = runs.filter(r => ["success","partial"].includes(r.status) && Number(r.valid_objects) > 0).length;
  const expectedUnique = runs.reduce((sum, r) => sum + (Number(r.expected_objects) || 0), 0);
  const validUnique = runs.reduce((sum, r) => sum + Math.min(Number(r.valid_objects) || 0, Number(r.expected_objects) || 0), 0);
  const verifiedRuns = runs.filter(r => Number(r.independent_verified) === 1);
  const independentCorrect = verifiedRuns.filter(r => Number(r.independent_correct) === 1).length;
  const fieldsRuns = runs.filter(r => Number(r.expected_objects) > 0);
  const fieldsComplete = fieldsRuns.filter(r => Number(r.fields_complete) === 1).length;
  const timely = fieldsRuns.filter(r => Number(r.timely) === 1).length;
  const retries = runs.reduce((sum, r) => sum + (Number(r.retry_count) || 0), 0);
  const rateLimited = runs.filter(r => r.status === "rate_limited").length;
  const errors = runs.filter(r => ["error","blocked","rate_limited"].includes(r.status)).length;
  const durations = runs.map(r => Number(r.duration_ms) || 0).sort((a,b) => a - b);
  const p95 = durations.length ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))] : null;
  const avg = durations.length ? Math.round(durations.reduce((a,b) => a + b, 0) / durations.length) : null;
  return {
    totalRequests: total, successRequests: success,
    requestSuccessRate: icPct(success, total),
    validObjects: validUnique, expectedObjects: expectedUnique,
    finalValidRate: icPct(validUnique, expectedUnique),
    fieldsCompleteRate: icPct(fieldsComplete, fieldsRuns.length),
    timelyRate: icPct(timely, fieldsRuns.length),
    independentCoverage: icPct(verifiedRuns.length, runs.length),
    independentAccuracy: icPct(independentCorrect, verifiedRuns.length),
    independentSample: verifiedRuns.length, independentCorrect,
    retryCount: retries, rateLimitedCount: rateLimited, errorCount: errors,
    avgLatencyMs: avg, p95LatencyMs: p95,
    denominators: {requests:total, expectedObjects:expectedUnique, fieldRuns:fieldsRuns.length, independentSample:verifiedRuns.length}
  };
}
export function computeResourceScenario(params = {}) {
  const N = Math.max(1, Math.round(Number(params.N ?? 100)));
  const K = Math.max(1, Math.round(Number(params.K ?? 6)));
  const G = Math.max(1, Math.round(Number(params.G ?? 5)));
  const B = Math.max(1, Math.round(Number(params.B ?? 20)));
  const C = Math.max(1, Math.round(Number(params.C ?? 4)));
  const shared = Math.ceil(N / B) * G * C;
  const independent = K * shared;
  const saved = independent - shared;
  const savedPct = independent > 0 ? Math.round((saved / independent) * 1000) / 10 : 0;
  return {N,K,G,B,C, sharedRequestsPerDay:shared, independentRequestsPerDay:independent, savedRequestsPerDay:saved, savedPct, formula:"R = ceil(N / B) × G × C；独立 = K × R", limitations:"假设每组每批一请求、完全匹配需求、无分页重试；实际批量与节省待真实接口验证，不是生产承诺。"};
}
export function computeCostSummary(costs = []) {
  const known = costs.filter(c => !Number(c.unknown_flag));
  const total = known.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  return {records:costs.length, knownTotal:Math.round(total * 100) / 100, unknownCount:costs.filter(c => Number(c.unknown_flag)).length, currency:"USD"};
}
export function testLayerStatus(test) {
  const layers = icParse(test?.layers_json, []) || [];
  const by = {};
  for (const layer of layers) by[layer.layer] = layer.status || "pending";
  return by;
}
