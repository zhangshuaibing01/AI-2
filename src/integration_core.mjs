import {catalogFacts} from './catalog_facts.mjs';
const encode = new TextEncoder();
export const icUid = (prefix = "p12") => prefix + "_" + crypto.randomUUID();
export const icNow = () => Math.floor(Date.now() / 1000);
export const icJson = value => JSON.stringify(value ?? null);
export function icParse(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return fallback; }
}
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
export const SPRITE_ENDPOINT="https://mcp.sellersprite.com/v2/mcp";
export async function icMcpOpen(address, key, timeoutMs = 18000, headerName = "X-Mcp-Key", requestedVersion = "2025-03-26", perRequestTimeout = false) {
  const headers = {"Accept":"application/json, text/event-stream","Content-Type":"application/json",[address===SPRITE_ENDPOINT && headerName==="secret-key" ? headerName : normalizeMcpHeaderName(headerName)]:key};
  const sharedSignal = perRequestTimeout ? null : AbortSignal.timeout(timeoutMs);
  async function send(message) {
    const signal = sharedSignal ?? AbortSignal.timeout(timeoutMs);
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
    const callId=id++;
    const result = await icReadRpc(await send({id:callId, method:"tools/call", params:{name, arguments:args}}), callId);
    if (result.isError) throw Error("tool");
    if(address===SPRITE_ENDPOINT && name==="quota_remaining"){
      const parts=(result.content||[]).filter(x=>x?.type==="text").map(x=>x.text)
      for(const part of [result.structuredContent,...parts]){
        let p=part
        if(typeof p==="string"){try{p=JSON.parse(p)}catch{continue}}
        if(p?.success===false||p?.error)throw Error("auth")
        const n=p?.remainingUnits??p?.data?.remainingUnits??p?.result?.remainingUnits
        if(Number.isSafeInteger(n)&&n>=0)return {remainingUnits:n}
      }
      throw Error("quota")
    }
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
export async function icActiveCredential(db, owner, connectionId) {
  return await icOne(db, "SELECT * FROM ic_credential_versions WHERE owner_id=? AND connection_id=? AND status='active' ORDER BY version DESC,created_at DESC LIMIT 1", owner, connectionId);
}
export async function icConnectionCreds(db, owner, master, connection) {
  if (!master) throw Error("config");
  const cred = await icActiveCredential(db, owner, connection.id);
  if (!cred) throw Error("config");
  return await decryptConfig(master, [owner, connection.id], cred.encrypted_config);
}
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
  const runId = icUid("run");
  let fetched = 0, total = 0, pages = 0, partial = false, errorNote = "";
  let storeRows = [], listingRows = [];
  const warnings = [];
  try {
    if (connection.source_type !== "lingxing_mcp") throw Error("仅领星 MCP 支持商品发现同步");
    if (connection.config_status !== "enabled") throw Error("连接未启用，无法获取商品");
    if (!creds?.address || !creds?.key) throw Error("连接凭证不可用");
    const scope = icParse(connection.scope_json, {}) || {};
    const principalUid = String(scope.principal_uid || connection.customer_bind || "");
    const principalName = String(scope.principal_name || "");
    const mid = String(scope.mid || "1");
    const marketplaceId = String(scope.marketplace_id || "ATVPDKIKX0DER");
    const siteCode = String(scope.site_code || "US");
    const customerId = connection.customer_bind || principalUid;
    if(!principalUid)throw Error("missing authorization scope");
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
      return tokens.includes(principalUid) || (principalName && names.includes(principalName));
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
          queue("UPDATE ic_product_skus SET fnsku=?, title=?, listing_id=?, status_text=?, source_json=json_patch(CASE WHEN json_valid(source_json) THEN source_json ELSE '{}' END,?), last_sync_at=unixepoch() WHERE id=? AND owner_id=?",
            fnsku, String(row?.local_name || row?.item_name || row?.product_name || "").trim(), String(row?.id ?? row?.id_hash ?? ""), String(row?.status_text || row?.status || ""), icJson({parent_asin:row?.parent_asin || "", marketplace_id:row?.marketplace_id || marketplaceId, price:listingNumber(row.listing_price), available:listingNumber(row.afn_fulfillable_quantity),...catalogFacts(row)}), existingSku.id, owner);
        } else {
          queue("INSERT INTO ic_product_skus(id,owner_id,discovery_product_id,asin,sku,fnsku,title,listing_id,status_text,source_json,last_sync_at) VALUES(?,?,?,?,?,?,?,?,?,?,unixepoch())",
            icUid("sku"), owner, disc.id, group.asin, sku, fnsku, String(row?.local_name || row?.item_name || row?.product_name || "").trim(), String(row?.id ?? row?.id_hash ?? ""), String(row?.status_text || row?.status || ""), icJson({parent_asin:row?.parent_asin || "", marketplace_id:row?.marketplace_id || marketplaceId, price:listingNumber(row.listing_price), available:listingNumber(row.afn_fulfillable_quantity),...catalogFacts(row)}));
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
    const summary={partial};
    await icRun(db, "UPDATE ic_connections SET conn_status='connected', auth_status='valid', last_verified_at=unixepoch(), last_error=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", warnings.join("；"), connection.id, owner);
    return {ok:true, syncId, summary, fetched, total, pages, partial:partial || summary.partial, warnings};
  } catch (error) {
    errorNote = error?.message || "sync_failed";
    await icRun(db, "UPDATE ic_connections SET conn_status=?, last_error=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", ["auth","timeout","network","protocol"].includes(errorNote) ? "error" : "connected", errorNote.slice(0,300), connection.id, owner);
    return {ok:false, syncId, error:errorNote, summary:null};
  }
}
const ADMITTABLE_TYPES = new Set(["child","standalone"]);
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
  const generation=Number(admission.generation||1)+(admission.status==="disabled"?1:0)
  await icRun(db,"UPDATE ic_product_admissions SET ops_enabled=1,external_accessible=1,status='initializing',generation=?,identity_verified=1,reason='人工准入',enabled_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND owner_id=? AND ops_enabled=0",generation,admission.id,owner)
  return {ok:true}
}
export async function disableAdmission(db, owner, admissionId, {actor = "管理员", reason = "人工关闭产品准入"} = {}) {
  const admission = await icOne(db, "SELECT * FROM ic_product_admissions WHERE id=? AND owner_id=?", admissionId, owner);
  if (!admission) return {ok:false, error:"产品准入记录不存在。"};
  if (!admission.ops_enabled) return {ok:true, already:true, admission, message:"产品已处于关闭状态。"};
  const generation = Number(admission.generation) || 1;
  await icRun(db, "UPDATE ic_product_admissions SET ops_enabled=0, automation_enabled=0, status='disabled', diagnosis_status='disabled', reason=?, disabled_at=unixepoch(), updated_at=unixepoch() WHERE id=? AND owner_id=?", reason.slice(0,300), admission.id, owner);
  return {ok:true}
}
export async function recordRun(db, owner, {connectionId="", capabilityId="", toolId="", customerId="", storeId="", featureKey="", taskId="", status="success", httpStatus=0, durationMs=0, retryCount=0, attemptNo=1, errorType="", errorMessage="", requestSummary={}, responseSummary={}, validObjects=0, expectedObjects=0, fieldsComplete=1, timely=1, independentVerified=0, independentCorrect=0, version="1"}) {
  const id = icUid("run");
  const now = icNow();
  await icRun(db, "INSERT INTO ic_runs(id,owner_id,connection_id,capability_id,tool_id,customer_id,store_id,feature_key,task_id,status,http_status,duration_ms,retry_count,attempt_no,error_type,error_message,request_summary_json,response_summary_json,valid_objects,expected_objects,fields_complete,timely,independent_verified,independent_correct,version,created_at,finished_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id, owner, connectionId, capabilityId, toolId, customerId, storeId, featureKey, taskId, status, httpStatus, Math.max(0, Math.round(durationMs)), retryCount, attemptNo, errorType.slice(0,120), errorMessage.slice(0,500), icJson(requestSummary), icJson(responseSummary), validObjects, expectedObjects, fieldsComplete ? 1 : 0, timely ? 1 : 0, independentVerified ? 1 : 0, independentCorrect ? 1 : 0, version, now, now);
  await icRun(db, "INSERT INTO ic_run_attempts(id,owner_id,run_id,attempt_no,status,duration_ms,error_type,error_message,created_at) VALUES(?,?,?,?,?,?,?,?,?)", icUid("att"), owner, id, attemptNo, status, Math.max(0, Math.round(durationMs)), errorType, errorMessage.slice(0,500), now);
  return id;
}
