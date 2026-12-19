import {
  icUid, icNow, icToday, icAll, icOne, icRun, icJson, icParse, icText, icBool, icHash, icPct,
  icMcpOpen, discoverTools, encryptConfig, decryptConfig, isSafeHttpsUrl, maskSecret, normalizeMcpHeaderName,
  ensureIntegrationCatalog, migrateLegacyConnections, ensureStore, syncLingxingProducts, syncConnectionTools,
  enableAdmission, disableAdmission, reopenAdmission, batchAdmissions, retryAdmissionDiagnosis,
  diagnosisProgress, recordRun, openError, computeQualityMetrics, computeResourceScenario, computeCostSummary,
  IC_SOURCE_LABELS, IC_SUBTYPE_LABELS
} from "./integration_core.mjs";
import {deleteApifyConfig} from "./apify_listing_workspace.mjs";
import {analyzeToolWithModel} from "./integration_ai.mjs";
import {normalizeSifConfig, sifTransportConfig, openSifCatalog, sifError} from "./sif_mcp.mjs";

const fv = (form, key, fallback = "") => {
  if (!form) return fallback;
  const value = typeof form.get === "function" ? form.get(key) : form[key];
  if (value === null || value === undefined) return fallback;
  return String(value);
};
const flist = (form, key) => {
  if (!form) return [];
  if (typeof form.getAll === "function") return form.getAll(key).map(String).filter(Boolean);
  const value = form[key];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return value ? [String(value)] : [];
};
function safeBack(form, fallback = "/integrations") {
  const back = fv(form, "return_to", "");
  if (back.startsWith("/integrations") && !back.startsWith("//")) return back;
  return fallback;
}
function withQuery(back, msg = "", err = "") {
  const url = new URL(back, "https://local.invalid");
  url.searchParams.delete("p12_msg");
  url.searchParams.delete("p12_err");
  if (msg) url.searchParams.set("p12_msg", String(msg).slice(0, 500));
  if (err) url.searchParams.set("p12_err", String(err).slice(0, 500));
  return url.pathname + (url.search ? url.search : "") + url.hash;
}
const okRedirect = (form, msg, fallback = "/integrations") => ({ok:true, redirect:withQuery(safeBack(form, fallback), msg)});
const errRedirect = (form, err, fallback = "/integrations") => ({ok:false, redirect:withQuery(safeBack(form, fallback), "", err), error:err});

async function audit(db, owner, {permissionId = "", subject = "管理员", action, object, result, detail = ""}) {
  await icRun(db, "INSERT INTO ic_permission_audits(id,owner_id,permission_id,subject,action,object,result,detail) VALUES(?,?,?,?,?,?,?,?)",
    icUid("aud"), owner, permissionId, subject, action, object, result, detail.slice(0, 500));
}

async function upsertLegacyMcp(db, owner, master, remarkName, creds, toolCount) {
  const legacySealed = await encryptConfig(master, [owner, remarkName], {address:creds.address, key:creds.key, header_name:creds.header_name || "X-Mcp-Key"});
  await icRun(db, "INSERT INTO mcp_connections(owner_id,name,encrypted_config,tool_count,verified_at) VALUES(?,?,?,?,unixepoch()) ON CONFLICT(owner_id,name) DO UPDATE SET encrypted_config=excluded.encrypted_config, tool_count=excluded.tool_count, verified_at=unixepoch()",
    owner, remarkName, legacySealed, toolCount);
}

async function ensureCustomerDefault(db, owner, connection) {
  const customerId = connection.customer_bind || (connection.source_type === "lingxing_mcp" ? "10875965" : "");
  if (!customerId) return;
  await icRun(db, "INSERT INTO ic_customers(id,owner_id,name,note) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING", customerId, owner, customerId === "10875965" ? "张帅兵" : customerId, "P12 授权客户");
  await icRun(db, "INSERT INTO ic_customer_connections(owner_id,customer_id,connection_id,binding_status,verified_at) VALUES(?,?,?,?,unixepoch()) ON CONFLICT(owner_id,customer_id,connection_id) DO UPDATE SET binding_status='verified',verified_at=unixepoch()", owner, customerId, connection.id, "verified");
}

async function createLingxingConnectionInternal(db, owner, master, {remarkName, address, key, headerName = "X-Mcp-Key", appId = "", purpose = "Amazon ERP 运营数据与身份来源", bindCustomer = "10875965"}) {
  if (!remarkName) return {ok:false, error:"请输入账号备注名称。"};
  if (!isSafeHttpsUrl(address, "lingxing_mcp")) return {ok:false, error:"请输入合法 HTTPS 领星 MCP 地址。"};
  if (!key) return {ok:false, error:"请输入 MCP Key。"};
  headerName = normalizeMcpHeaderName(headerName);
  let toolCount;
  try { toolCount = await discoverTools(address, key, headerName); }
  catch (error) {
    const msg = error?.message === "auth" ? "认证失败（401/403）" : error?.message === "timeout" ? "请求超时" : error?.message === "protocol" ? "协议握手校验失败" : "连接失败";
    return {ok:false, error:`连接验证失败：${msg}；原配置未被修改。`};
  }
  const existing = await icOne(db, "SELECT * FROM ic_connections WHERE owner_id=? AND remark_name=? AND source_type='lingxing_mcp'", owner, remarkName);
  if (existing) return {ok:false, error:existing.config_status==="archived"?"该备注用于已删除的历史领星连接，请使用新的备注重新接入。":"同备注连接已存在，请编辑或更换备注。"};
  let app = appId ? await icOne(db, "SELECT * FROM ic_apps WHERE id=? AND owner_id=?", appId, owner) : await icOne(db, "SELECT * FROM ic_apps WHERE owner_id=? AND software_type='lingxing_mcp' ORDER BY created_at,id LIMIT 1", owner);
  if (!app) {
    appId = icUid("app");
    await icRun(db, "INSERT INTO ic_apps(id,owner_id,name,software_type,purpose,protocol,adapter_status,config_status,note) VALUES(?,?,?,?,?,?,?,?,?)",
      appId, owner, "领星 MCP", "lingxing_mcp", purpose, "MCP Streamable HTTP", "supported", "enabled", "软件接入登记");
  } else appId = app.id;
  const connId = icUid("conn");
  const scope = icJson({principal_uid:"10875965", principal_name:"张帅兵", mid:"1", marketplace_id:"ATVPDKIKX0DER", site_code:"US"});
  await icRun(db, "INSERT INTO ic_connections(id,owner_id,app_id,source_type,subtype,remark_name,legal_owner,customer_bind,address,auth_type,adapter_status,config_status,conn_status,auth_status,tools_status,capability_status,tool_count,scope_json,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())",
    connId, owner, appId, "lingxing_mcp", "mcp", remarkName, "张帅兵", bindCustomer, address, "x_mcp_key", "supported", "enabled", "connected", "valid", "discovered", "pending", toolCount, scope);
  const sealed = await encryptConfig(master, [owner, connId], {address, key, header_name:headerName});
  await icRun(db, "INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,impact_note,verified_at,activated_at) VALUES(?,?,?,?,?,?,?,?,?,unixepoch())",
    icUid("cred"), owner, connId, 1, sealed, maskSecret(key), "active", "首次接入配置", icNow());
  await upsertLegacyMcp(db, owner, master, remarkName, {address, key, header_name:headerName}, toolCount);
  const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=?", connId);
  await ensureCustomerDefault(db, owner, conn);
  await recordRun(db, owner, {connectionId:connId, toolId:"initialize/tools/list", featureKey:"p12.connection_verify", status:"success", durationMs:0, requestSummary:{tool:"tools/list"}, responseSummary:{tool_count:toolCount}, validObjects:toolCount, expectedObjects:toolCount});
  const sync = await syncLingxingProducts(db, owner, conn, {address,key,header_name:headerName}).catch(()=>({ok:false}));
  const message = !sync.ok ? "店铺商品识别失败，请在店铺列表重试。" : sync.partial ? "识别不完整，请检查同步记录。" : `已识别 ${sync.summary.authorizedStores} 家店铺、${sync.summary.skuCount} 个 SKU。新商品默认关闭。`;
  return {ok:true, connection:conn, toolCount, message};
}

async function createSifConnection(db, owner, master, remark, form) {
  if (!master) return errRedirect(form, "加密主密钥不可用，未保存任何凭证。");
  let config;
  try { config = normalizeSifConfig(fv(form,"address"), fv(form,"key")); }
  catch (error) { return errRedirect(form, error.message); }
  if (await icOne(db, "SELECT id FROM ic_connections WHERE owner_id=? AND source_type='sif_mcp' AND remark_name=? AND config_status<>'archived'", owner, remark)) return errRedirect(form,"同备注 SIF 连接已存在，请更换备注或替换凭证。");
  let catalog;
  try { catalog = await openSifCatalog(config); }
  catch (error) { return errRedirect(form, "SIF 连接验证失败：" + sifError(error) + "；未保存凭证。"); }
  const app = await icOne(db, "SELECT id FROM ic_apps WHERE owner_id=? AND software_type='sif_mcp' ORDER BY created_at,id LIMIT 1", owner);
  const appId = app?.id || icUid("app"), connId = icUid("conn");
  const sealed = await encryptConfig(master,[owner,connId],config);
  const ops = [];
  if (!app) ops.push(db.prepare("INSERT INTO ic_apps(id,owner_id,name,software_type,purpose,protocol,adapter_status,config_status,note) VALUES(?,?,?,?,?,?,?,?,?)").bind(appId,owner,"SIF MCP","sif_mcp","专项市场/竞品/关键词数据候选来源","MCP Streamable HTTP","supported","enabled","按真实工具目录与能力映射验证"));
  ops.push(db.prepare("INSERT INTO ic_connections(id,owner_id,app_id,source_type,subtype,remark_name,address,auth_type,adapter_status,config_status,conn_status,auth_status,tools_status,capability_status,tool_count,last_verified_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())").bind(connId,owner,appId,"sif_mcp","mcp",remark,config.address,"sif_bearer","supported","enabled","connected","valid","pending","pending",catalog.defs.length));
  ops.push(db.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,impact_note,verified_at,activated_at) VALUES(?,?,?,?,?,?,?,?,unixepoch(),unixepoch())").bind(icUid("cred"),owner,connId,1,sealed,maskSecret(config.key),"active","SIF Bearer 接入"));
  await db.batch(ops);
  const conn = {id:connId,source_type:"sif_mcp"};
  const sync = await syncConnectionTools(db,owner,conn,sifTransportConfig(config),catalog);
  return okRedirect(form, sync.ok ? `SIF MCP 接入成功，已发现 ${sync.toolCount} 个工具；业务能力待独立验证。` : "SIF MCP 凭证已验证并加密保存，工具目录登记失败，请在数据能力与映射页刷新。", "/integrations/connections");
}

async function replaceSifCredential(db, owner, master, conn, form) {
  if (!master) return errRedirect(form,"加密主密钥不可用，原凭证保持不变。");
  let config;
  try { config=normalizeSifConfig(fv(form,"address") || conn.address,fv(form,"key")); }
  catch (error) { return errRedirect(form,error.message); }
  let catalog;
  try { catalog = await openSifCatalog(config); }
  catch (error) { return errRedirect(form,"SIF 新凭证验证失败：" + sifError(error) + "；原凭证不变。"); }
  const max=await icOne(db,"SELECT COALESCE(MAX(version),0) AS v FROM ic_credential_versions WHERE owner_id=? AND connection_id=?",owner,conn.id);
  const version=Number(max?.v||0)+1, sealed=await encryptConfig(master,[owner,conn.id],config);
  await db.batch([
    db.prepare("UPDATE ic_credential_versions SET status='superseded' WHERE owner_id=? AND connection_id=? AND status='active'").bind(owner,conn.id),
    db.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,impact_note,verified_at,activated_at) VALUES(?,?,?,?,?,?, 'active',?,unixepoch(),unixepoch())").bind(icUid("cred"),owner,conn.id,version,sealed,maskSecret(config.key),"SIF 凭证轮换"),
    db.prepare("UPDATE ic_connections SET address=?,auth_type='sif_bearer',conn_status='connected',auth_status='valid',tools_status='pending',tool_count=?,last_verified_at=unixepoch(),last_error='',updated_at=unixepoch() WHERE id=? AND owner_id=?").bind(config.address,catalog.defs.length,conn.id,owner)
  ]);
  const sync=await syncConnectionTools(db,owner,conn,sifTransportConfig(config),catalog);
  return okRedirect(form,`SIF 凭证已更新至 v${version}。`+(sync.ok?" 工具目录已刷新。":" 工具目录登记失败，可重试。"));
}

async function verifySifConnection(db, owner, master, conn, form) {
  let config, catalog;
  try { config=await icCredentialPlain(db,owner,master,conn); catalog=await openSifCatalog(config); }
  catch (error) {
    const msg=sifError(error);
    await icRun(db,"UPDATE ic_connections SET conn_status='error',auth_status=?,last_error=?,updated_at=unixepoch() WHERE id=? AND owner_id=?",error?.message==="auth"?"invalid":conn.auth_status,msg,conn.id,owner);
    await recordRun(db,owner,{connectionId:conn.id,toolId:"tools/list",featureKey:"p12.connection_verify",status:"error",errorType:"sif_verify_failed",errorMessage:msg});
    return errRedirect(form,"SIF 验证失败："+msg);
  }
  const sync=await syncConnectionTools(db,owner,conn,sifTransportConfig(config),catalog);
  return sync.ok ? okRedirect(form,`SIF 验证通过：发现 ${sync.toolCount} 个工具；能力仍需验证。`) : errRedirect(form,"SIF 已完成握手，但工具目录登记失败，请重试。");
}

export async function handleLegacyConnection(db, owner, master, form) {
  await ensureIntegrationCatalog(db, owner);
  const name = icText(fv(form, "name") || fv(form, "remark_name"), 80);
  const address = icText(fv(form, "address"), 500);
  const key = icText(fv(form, "key"), 500);
  const result = await createLingxingConnectionInternal(db, owner, master, {remarkName:name, address, key, headerName:fv(form,"header_name") || "X-Mcp-Key"});
  if (!result.ok) return {ok:false, error:result.error, status:400};
  return {ok:true, redirect:"/integrations/connections"};
}

export async function handleP12Action(db, owner, form, ctx = {}) {
  const master = ctx.master;
  const action = fv(form, "action");
  await ensureIntegrationCatalog(db, owner);
  if (master) await migrateLegacyConnections(db, owner, master);
  const guard = fn => fn().catch(error => errRedirect(form, "操作失败：" + (error?.message || "未知错误")));
  switch (action) {
    case "app_create": return guard(async () => {
      const name = icText(fv(form, "name"), 80);
      if (!name) return errRedirect(form, "请输入软件名称。");
      const type = fv(form, "software_type", "other");
      if (!["lingxing_mcp","sif_mcp","amazon_api","other"].includes(type)) return errRedirect(form, "软件类型无效。");
      const id = icUid("app");
      await icRun(db, "INSERT INTO ic_apps(id,owner_id,name,software_type,purpose,protocol,adapter_status,config_status,note) VALUES(?,?,?,?,?,?,?,?,?)",
        id, owner, name, type, icText(fv(form,"purpose"),200), icText(fv(form,"protocol"),120), ["lingxing_mcp","sif_mcp"].includes(type) ? "supported" : "pending", "draft", icText(fv(form,"note"),500));
      return okRedirect(form, "已登记软件；请继续配置连接账号和凭证。");
    });
    case "connection_create": return guard(async () => {
      const source = fv(form, "source_type", "lingxing_mcp");
      const remark = icText(fv(form, "remark_name") || fv(form, "name"), 80);
      if (!remark) return errRedirect(form, "请输入账号备注名称。");
      if (source === "lingxing_mcp") {
        const r = await createLingxingConnectionInternal(db, owner, master, {remarkName:remark, address:icText(fv(form,"address"),500), key:icText(fv(form,"key"),500), headerName:fv(form,"header_name") || "X-Mcp-Key", appId:fv(form,"app_id"), purpose:icText(fv(form,"purpose"),200) || "Amazon ERP 运营数据与身份来源", bindCustomer:fv(form,"customer_bind") || "10875965"});
        if (!r.ok) return errRedirect(form, r.error);
        return okRedirect(null, "连接已启用并保存加密凭证。" + r.message, "/integrations/stores");
      }
      if (source === "sif_mcp") return createSifConnection(db,owner,master,remark,form);
      if (source === "amazon_api") {
        const subtype=fv(form,"subtype","both");
        if (!["both","sp_api","ads_api"].includes(subtype)) return errRedirect(form,"Amazon API 类型无效。");
        const entries = subtype==="both" ? [
          ["sp_api",{client_id:icText(fv(form,"sp_client_id"),200),client_secret:icText(fv(form,"sp_client_secret"),500)}],
          ["ads_api",{client_id:icText(fv(form,"ads_client_id"),200),client_secret:icText(fv(form,"ads_client_secret"),500)}]
        ].filter(([,c])=>c.client_id||c.client_secret) : [[subtype,{client_id:icText(fv(form,"client_id"),200),client_secret:icText(fv(form,"client_secret"),500),refresh_token:icText(fv(form,"refresh_token"),1000),access_key:icText(fv(form,"access_key"),300),secret_key:icText(fv(form,"secret_key"),500),role_arn:icText(fv(form,"role_arn"),500),profile_id:icText(fv(form,"profile_id"),120)}]];
        if (!entries.length||entries.some(([,c])=>!c.client_id||!c.client_secret)) return errRedirect(form,"请至少完整填写一组 API 的 Client ID 和 Client Secret。");
        for(const [type] of entries) {
          if(await icOne(db,"SELECT id FROM ic_connections WHERE owner_id=? AND remark_name=? AND source_type='amazon_api' AND subtype=? AND config_status<>'archived'",owner,remark,type)) return errRedirect(form,"该店铺备注的 API 子连接已存在，请勿重复登记。");
        }
        const app=await icOne(db,"SELECT * FROM ic_apps WHERE owner_id=? AND software_type='amazon_api' ORDER BY created_at,id LIMIT 1",owner);
        const appId=app?.id||icUid("app"), ops=[];
        if(!app) ops.push(db.prepare("INSERT INTO ic_apps(id,owner_id,name,software_type,purpose,protocol,adapter_status,config_status,note) VALUES(?,?,?,?,?,?,?,?,?)").bind(appId,owner,"Amazon API","amazon_api","Amazon 商品/广告官方接口","SP-API / Ads API","pending","draft","分别认证与启停"));
        for(const [type,creds] of entries) {
          const connId=icUid("conn"), address=type==="sp_api"?"https://sellingpartnerapi-na.amazon.com":"https://advertising-api.amazon.com";
          const sealed=await encryptConfig(master,[owner,connId],creds);
          ops.push(db.prepare("INSERT INTO ic_connections(id,owner_id,app_id,source_type,subtype,remark_name,legal_owner,address,auth_type,adapter_status,config_status,conn_status,auth_status,tools_status,capability_status,tool_count,scope_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(connId,owner,appId,"amazon_api",type,remark,icText(fv(form,"legal_owner"),80),address,type==="sp_api"?"lwa_aws":"lwa_ads","pending","draft","pending","pending","pending","pending",0,icJson({site_code:"US",marketplace_id:"ATVPDKIKX0DER",scope:"待补充授权及真实验证"})));
          ops.push(db.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,impact_note) VALUES(?,?,?,?,?,?,?,?)").bind(icUid("cred"),owner,connId,1,sealed,maskSecret(creds.refresh_token||creds.client_secret),"active","Amazon API 配置（待补充授权及验证）"));
        }
        await db.batch(ops);
        return okRedirect(form,entries.length===2?"SP-API 和 Ads API 已独立保存，状态待授权验证。":entries[0][0]==="sp_api"?"SP-API 连接已独立保存，状态待验证；不代替 Ads API。":"Ads API 连接已独立保存，状态待验证；不代替 SP-API。");
      }
      if(source!=="other") return errRedirect(form,"数据来源无效。");
      const address=icText(fv(form,"address"),500),id=icText(fv(form,"client_id"),300),key=icText(fv(form,"key"),1000);
      if(address&&!isSafeHttpsUrl(address,"other")) return errRedirect(form,"请输入合法 HTTPS 地址。");
      if(!id||!key) return errRedirect(form,"请填写 ID 和 Key。");
      const connId=icUid("conn"),sealed=await encryptConfig(master,[owner,connId],{address,client_id:id,key});
      await db.batch([
        db.prepare("INSERT INTO ic_connections(id,owner_id,source_type,subtype,remark_name,address,auth_type,adapter_status,config_status,conn_status,auth_status,tools_status,capability_status,scope_json) VALUES(?,?,?,?,?,?,?,?, 'draft','pending','pending','pending','pending',?)").bind(connId,owner,source,"generic",remark,address,"generic","pending",icJson({purpose:"其他来源"})),
        db.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,impact_note) VALUES(?,?,?,?,?,?,?,?)").bind(icUid("cred"),owner,connId,1,sealed,maskSecret(key),"active","其他来源配置（待适配验证）")
      ]);
      return okRedirect(form,"已登记其他来源连接；不假定开放能力和字段可用，需单独验证。");
    });
    case "apify_delete": return guard(async () => {
      if(fv(form,"confirm_delete")!=="1")return errRedirect(null,"请确认删除软件连接。","/integrations/connections#w01");
      await deleteApifyConfig(db,owner);
      await audit(db,owner,{action:"connection_delete",object:"apify",result:"success",detail:"本地加密凭证已删除；Listing 历史保留"});
      return okRedirect(null,"Apify 连接及本地凭证已删除，历史采集记录保留。","/integrations/connections#w01");
    });
    case "connection_delete": return guard(async () => {
      const back="/integrations/connections#w01";
      if(fv(form,"confirm_delete")!=="1")return errRedirect(null,"请确认删除软件连接。",back);
      const conn=await icOne(db,"SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'",fv(form,"connection_id"),owner);
      if(!conn)return errRedirect(null,"连接不存在或已删除。",back);
      // Preserve archive IDs, identities, and history. Active products/stores and syncs must be closed first.
      const activeAdmission=await icOne(db,"SELECT id FROM ic_product_admissions WHERE owner_id=? AND connection_id=? AND (ops_enabled=1 OR automation_enabled=1) LIMIT 1",owner,conn.id);
      const activeStore=await icOne(db,"SELECT id FROM ic_stores WHERE owner_id=? AND connection_id=? AND (ops_enabled=1 OR automation_enabled=1) LIMIT 1",owner,conn.id);
      if(activeAdmission||activeStore)return errRedirect(null,"此连接仍有启用的产品或店铺，请先在客户与店铺页关闭运营及自动化准入。",back);
      const running=await icOne(db,"SELECT id FROM ic_sync_runs WHERE owner_id=? AND connection_id=? AND status='running' LIMIT 1",owner,conn.id);
      if(running)return errRedirect(null,"此连接仍有同步任务运行，请完成后再删除。",back);
      // D1 batch is atomic. Recheck dependencies in the archive write itself.
      const archived="EXISTS(SELECT 1 FROM ic_connections WHERE owner_id=? AND id=? AND config_status='archived')";
      const ops=[
        db.prepare("UPDATE ic_connections SET remark_name=CASE WHEN source_type='sif_mcp' THEN remark_name||' [已删除 '||id||']' ELSE remark_name END,config_status='archived',conn_status='unconfigured',auth_status='invalid',tools_status='unavailable',capability_status='unavailable',last_error='',updated_at=unixepoch() WHERE owner_id=? AND id=? AND config_status<>'archived' AND NOT EXISTS(SELECT 1 FROM ic_product_admissions WHERE owner_id=? AND connection_id=? AND (ops_enabled=1 OR automation_enabled=1)) AND NOT EXISTS(SELECT 1 FROM ic_stores WHERE owner_id=? AND connection_id=? AND (ops_enabled=1 OR automation_enabled=1)) AND NOT EXISTS(SELECT 1 FROM ic_sync_runs WHERE owner_id=? AND connection_id=? AND status='running')").bind(owner,conn.id,owner,conn.id,owner,conn.id,owner,conn.id),
        db.prepare("DELETE FROM ic_credential_versions WHERE owner_id=? AND connection_id=? AND "+archived).bind(owner,conn.id,owner,conn.id),
        db.prepare("UPDATE ic_customer_connections SET binding_status='paused' WHERE owner_id=? AND connection_id=? AND "+archived).bind(owner,conn.id,owner,conn.id),
        db.prepare("UPDATE ic_stores SET auth_status='invalid',ops_enabled=0,automation_enabled=0,updated_at=unixepoch() WHERE owner_id=? AND connection_id=? AND "+archived).bind(owner,conn.id,owner,conn.id),
        db.prepare("INSERT INTO ic_permission_audits(id,owner_id,subject,action,object,result,detail) SELECT ?,?,'管理员','connection_delete',?,'success','已删除本地凭证；档案及历史保留' WHERE "+archived).bind(icUid("aud"),owner,conn.id,owner,conn.id)
      ];
      if(conn.source_type==="lingxing_mcp")ops.push(db.prepare("DELETE FROM mcp_connections WHERE owner_id=? AND name=? AND "+archived).bind(owner,conn.remark_name,owner,conn.id));
      await db.batch(ops);
      if(!await icOne(db,"SELECT id FROM ic_connections WHERE owner_id=? AND id=? AND config_status='archived'",owner,conn.id))return errRedirect(null,"连接状态已变化，请先关闭相关任务或准入再删除。",back);
      return okRedirect(null,"软件连接及本地凭证已删除，档案和历史记录保留。",back);
    });
    case "connection_rename": return guard(async () => {
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'", fv(form,"connection_id"), owner);
      if (!conn) return errRedirect(form, "连接不存在。");
      const remark = icText(fv(form,"remark_name"),80);
      if (!remark) return errRedirect(form, "备注名称不能为空。");
      if (remark === conn.remark_name) return okRedirect(form, "备注名称未变化。");
      if (conn.source_type === "sif_mcp" && await icOne(db,"SELECT id FROM ic_connections WHERE owner_id=? AND source_type=\'sif_mcp\' AND remark_name=? AND config_status<>'archived' AND id<>?",owner,remark,conn.id)) return errRedirect(form,"新备注与已有 SIF 连接重复。");
      if (conn.source_type === "lingxing_mcp") {
        const conflict = await icOne(db, "SELECT id FROM ic_connections WHERE owner_id=? AND source_type='lingxing_mcp' AND remark_name=? AND id<>?", owner, remark, conn.id);
        const legacyConflict = await icOne(db, "SELECT name FROM mcp_connections WHERE owner_id=? AND name=?", owner, remark);
        if (conflict || legacyConflict) return errRedirect(form, "新备注与已有连接重复。");
        const creds = await icCredentialPlain(db, owner, master, conn);
        await icRun(db, "DELETE FROM mcp_connections WHERE owner_id=? AND name=?", owner, conn.remark_name);
        await upsertLegacyMcp(db, owner, master, remark, {address:conn.address || creds.address, key:creds.key, header_name:creds.header_name}, conn.tool_count || 0);
      }
      await icRun(db, "UPDATE ic_connections SET remark_name=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", remark, conn.id, owner);
      await icRun(db, "UPDATE ic_stores SET updated_at=unixepoch() WHERE connection_id=? AND owner_id=?", conn.id, owner);
      await icRun(db, "UPDATE ic_product_identities SET connection_name=?, updated_at=unixepoch() WHERE connection_id=? AND owner_id=?", remark, conn.id, owner);
      await icRun(db, "UPDATE ic_product_admissions SET connection_name=?, updated_at=unixepoch() WHERE connection_id=? AND owner_id=?", remark, conn.id, owner);
      return okRedirect(form, "备注名称已更新；连接ID、授权关系、历史数据与模型保持不变。");
    });
    case "credential_replace": return guard(async () => {
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'", fv(form,"connection_id"), owner);
      if (!conn) return errRedirect(form, "连接不存在。");
      if (conn.source_type === "sif_mcp") return replaceSifCredential(db,owner,master,conn,form);
      const address = icText(fv(form,"address"),500) || conn.address;
      const key = icText(fv(form,"key"),500);
      if (conn.source_type !== "lingxing_mcp") return errRedirect(form, "其他来源凭证轮换暂需先完成对应适配；原配置保持不变。");
      if (!key) return errRedirect(form, "请输入新凭证；原配置保持不变。");
      if (!isSafeHttpsUrl(address, "lingxing_mcp")) return errRedirect(form, "地址不安全；原配置保持不变。");
      const oldCreds = await icCredentialPlain(db, owner, master, conn);
      const headerName = normalizeMcpHeaderName(fv(form,"header_name") || oldCreds.header_name);
      let toolCount;
      try { toolCount = await discoverTools(address, key, headerName); } catch (error) {
        const max = await icOne(db, "SELECT COALESCE(MAX(version),0) AS v FROM ic_credential_versions WHERE owner_id=? AND connection_id=?", owner, conn.id);
        const sealedFail = await encryptConfig(master, [owner, conn.id], {address, key, header_name:headerName});
        await icRun(db, "INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,error_note) VALUES(?,?,?,?,?,?, 'failed',?)", icUid("cred"), owner, conn.id, Number(max?.v || 0) + 1, sealedFail, maskSecret(key), "新凭证验证失败：" + (error?.message || "connection"));
        return errRedirect(form, "新凭证验证失败，原凭证与连接不受影响。");
      }
      const max = await icOne(db, "SELECT COALESCE(MAX(version),0) AS v FROM ic_credential_versions WHERE owner_id=? AND connection_id=?", owner, conn.id);
      const version = Number(max?.v || 0) + 1;
      await icRun(db, "UPDATE ic_credential_versions SET status='superseded' WHERE owner_id=? AND connection_id=? AND status='active'", owner, conn.id);
      const sealed = await encryptConfig(master, [owner, conn.id], {address, key, header_name:headerName});
      await icRun(db, "INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status,impact_note,verified_at,activated_at) VALUES(?,?,?,?,?,?, 'active',?,unixepoch(),unixepoch())",
        icUid("cred"), owner, conn.id, version, sealed, maskSecret(key), "凭证轮换，不改变连接ID与历史");
      await icRun(db, "UPDATE ic_connections SET address=?, conn_status='connected', auth_status='valid', tools_status='discovered', tool_count=?, last_verified_at=unixepoch(), last_error='', updated_at=unixepoch() WHERE id=? AND owner_id=?", address, toolCount, conn.id, owner);
      await upsertLegacyMcp(db, owner, master, conn.remark_name, {address, key, header_name:headerName}, toolCount);
      return okRedirect(form, `凭证已替换为 v${version}，原配置已标记被替代。`);
    });
    case "connection_set_status": return guard(async () => {
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'", fv(form,"connection_id"), owner);
      if (!conn) return errRedirect(form, "连接不存在。");
      const target = fv(form,"status");
      if (!["enabled","paused","revoked"].includes(target)) return errRedirect(form, "状态值无效。");
      if (target === "enabled" && conn.source_type === "sif_mcp") {
        const result = await verifySifConnection(db,owner,master,conn,form);
        if (!result.ok) return result;
        conn.auth_status = "valid";
      }
      if (target === "enabled" && conn.source_type !== "lingxing_mcp" && conn.auth_status !== "valid") return errRedirect(form, "该来源待完成真实授权验证，不能启用。");
      if (target === "enabled" && conn.config_status === "revoked") {
        // restore requires authorization verification
        if (conn.auth_status !== "valid" && conn.source_type === "lingxing_mcp") return errRedirect(form, "凭证已失效，请先验证或替换凭证再恢复。");
      }
      const connStatus = target === "enabled" ? "connected" : conn.conn_status;
      const authStatus = target === "revoked" ? "pending" : conn.auth_status;
      await icRun(db, "UPDATE ic_connections SET config_status=?, conn_status=?, auth_status=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", target, connStatus, authStatus, conn.id, owner);
      await icRun(db, "UPDATE ic_apps SET config_status=?, updated_at=unixepoch() WHERE id=? AND owner_id=? AND id=(SELECT app_id FROM ic_connections WHERE id=?)", target === "enabled" ? "enabled" : target === "revoked" ? "archived" : "paused", conn.app_id, owner, conn.id);
      await recordRun(db, owner, {connectionId:conn.id, toolId:"connection_status", featureKey:"p12.connection_status", status:target === "enabled" ? "success" : "blocked", requestSummary:{from:conn.config_status,to:target}, responseSummary:{}, errorType:target === "enabled" ? "" : "paused_or_revoked", errorMessage:target === "paused" ? "连接已暂停" : target === "revoked" ? "连接已撤销授权" : ""});
      return okRedirect(form, target === "enabled" ? "连接已恢复启用，授权范围沿用复核结果。" : target === "paused" ? "连接已暂停，暂停期间不发起新调用，历史保留。" : "连接授权已撤销，历史保留；恢复需重新验证。");
    });
    case "connection_verify": return guard(async () => {
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'", fv(form,"connection_id"), owner);
      if (!conn) return errRedirect(form, "连接不存在。");
      if (conn.source_type === "sif_mcp") return verifySifConnection(db,owner,master,conn,form);
      if (conn.source_type !== "lingxing_mcp") return errRedirect(form, "当前适配器仅支持领星 MCP 在线验证；Amazon SP-API/Ads API 待真实授权适配。");
      const creds = await icCredentialPlain(db, owner, master, conn);
      const started = Date.now();
      try {
        const count = await discoverTools(conn.address || creds.address, creds.key, creds.header_name);
        await icRun(db, "UPDATE ic_connections SET tool_count=?, conn_status='connected', auth_status='valid', tools_status='discovered', last_verified_at=unixepoch(), last_error='', updated_at=unixepoch() WHERE id=? AND owner_id=?", count, conn.id, owner);
        await recordRun(db, owner, {connectionId:conn.id, toolId:"tools/list", featureKey:"p12.connection_verify", status:"success", durationMs:Date.now()-started, requestSummary:{method:"initialize+tools/list"}, responseSummary:{tool_count:count}, validObjects:count, expectedObjects:count});
        return okRedirect(form, `连接验证通过：发现 ${count} 个协议工具（业务能力仍需独立验证）。`);
      } catch (error) {
        await icRun(db, "UPDATE ic_connections SET conn_status='error', auth_status=?, last_error=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", ["auth","invalid"].includes(error?.message) ? "invalid" : conn.auth_status, String(error?.message || "verify_failed").slice(0,200), conn.id, owner);
        await recordRun(db, owner, {connectionId:conn.id, toolId:"tools/list", featureKey:"p12.connection_verify", status:"error", durationMs:Date.now()-started, errorType:error?.message || "verify_failed", errorMessage:error?.message || "连接验证失败", requestSummary:{method:"initialize+tools/list"}});
        return errRedirect(form, "连接验证失败：" + (error?.message || "unknown"));
      }
    });
    case "tools_refresh": return guard(async () => {
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'", fv(form,"connection_id"), owner);
      if (!conn) return errRedirect(form, "连接不存在。");
      if (conn.config_status !== "enabled") return errRedirect(form, "连接未启用，不能刷新工具目录。");
      if (conn.source_type === "sif_mcp") return verifySifConnection(db,owner,master,conn,form);
      if (conn.source_type !== "lingxing_mcp") return errRedirect(form, "当前仅领星 MCP 已实现真实工具目录发现；其他来源需独立适配。");
      const creds = await icCredentialPlain(db, owner, master, conn);
      const result = await syncConnectionTools(db, owner, conn, creds);
      if (!result.ok) return errRedirect(form, "工具发现失败：" + (result.error || "unknown"));
      return okRedirect(form, `工具目录已同步：协议工具 ${result.metaTools} 个，业务索引 ${result.businessTools} 个，已存 ${result.toolCount} 个，变化 ${result.changes} 个。` + (result.partial ? " 部分目录分页不可用，已标记部分支持。" : ""));
    });
    case "tool_analyze": return guard(async () => {
      const tool = await icOne(db, "SELECT * FROM ic_interface_tools WHERE id=? AND owner_id=?", fv(form,"tool_id"), owner);
      if (!tool) return errRedirect(form, "工具不存在。");
      if (!ctx.callModel) return errRedirect(form, "尚未配置可调用的 AI 模型。");
      const models = Array.isArray(ctx.modelRows) ? ctx.modelRows : [];
      const chosen = fv(form,"model_id") || models[0]?.value || models[0]?.id || models[0]?.model || "";
      if (!chosen) return errRedirect(form, "尚未配置已验证 AI 模型。");
      const result = await analyzeToolWithModel(db, owner, tool, {callModel:ctx.callModel, chosenModel:chosen});
      if (!result.ok) return errRedirect(form, "AI 接口分析失败：" + result.error);
      return okRedirect(form, "AI 接口分析已生成七视图报告并记录审计。");
    });
    case "tool_change_resolve": return guard(async () => {
      const change = await icOne(db, "SELECT * FROM ic_tool_changes WHERE id=? AND owner_id=?", fv(form,"change_id"), owner);
      if (!change) return errRedirect(form, "工具变更记录不存在。");
      const decision = fv(form,"decision", "confirmed");
      if (!["confirmed","paused"].includes(decision)) return errRedirect(form, "决策无效。");
      await icRun(db, "UPDATE ic_tool_changes SET status=?, resolved_at=unixepoch() WHERE id=? AND owner_id=?", decision, change.id, owner);
      await icRun(db, "UPDATE ic_interface_tools SET status=?, updated_at=unixepoch() WHERE owner_id=? AND connection_id=? AND tool_id=?", decision === "confirmed" ? "discovered" : "review", owner, change.connection_id, change.tool_id);
      if (decision === "paused") await icRun(db, "UPDATE ic_capabilities SET status='review', updated_at=unixepoch() WHERE owner_id=? AND connection_id=? AND tool_id=?", owner, change.connection_id, change.tool_id);
      return okRedirect(form, decision === "confirmed" ? "已确认工具变更；受影响映射仍建议复核后再启用。" : "已暂停受影响工具映射并标记待复核。");
    });
    case "sync_products": return guard(async () => {
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'", fv(form,"connection_id"), owner);
      if (!conn) return errRedirect(form, "连接不存在。");
      const creds = await icCredentialPlain(db, owner, master, conn);
      const result = await syncLingxingProducts(db, owner, conn, creds);
      if (!result.ok) return errRedirect(form, "商品同步失败：" + result.error);
      const s = result.summary;
      return okRedirect(form, `商品同步完成：授权店铺 ${s.authorizedStores}，父ASIN ${s.parentAsinCount}，子ASIN ${s.childAsinCount}，独立ASIN ${s.standaloneAsinCount}，SKU ${s.skuCount}，已发现可经营 ${s.discoveredOperable}，已接入 ${s.admittedCount}，未接入 ${s.unadmittedCount}，待核实 ${s.pendingVerify}。` + (result.partial ? " 本次存在部分/不完整标记。" : ""));
    });
    case "customer_create": return guard(async () => {
      const name = icText(fv(form,"name"),80), id = icText(fv(form,"customer_id"),80) || icUid("cust");
      if (!name) return errRedirect(form, "请输入客户名称。");
      const exists = await icOne(db, "SELECT id FROM ic_customers WHERE owner_id=? AND id=?", owner, id);
      if (exists) return errRedirect(form, "客户身份ID已存在。");
      await icRun(db, "INSERT INTO ic_customers(id,owner_id,name,note) VALUES(?,?,?,?)", id, owner, name, icText(fv(form,"note"),300));
      return okRedirect(form, "客户已创建。");
    });
    case "customer_bind": return guard(async () => {
      const customer = await icOne(db, "SELECT * FROM ic_customers WHERE owner_id=? AND id=?", owner, fv(form,"customer_id"));
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status<>'archived'", owner, fv(form,"connection_id"));
      if (!customer || !conn) return errRedirect(form, "客户或连接不存在。");
      await icRun(db, "INSERT INTO ic_customer_connections(owner_id,customer_id,connection_id,binding_status,verified_at) VALUES(?,?,?,?,unixepoch()) ON CONFLICT(owner_id,customer_id,connection_id) DO UPDATE SET binding_status='verified',verified_at=unixepoch()", owner, customer.id, conn.id, "verified");
      return okRedirect(form, "客户与连接已建立授权绑定。");
    });
    case "store_toggle": return guard(async () => {
      const store = await icOne(db, "SELECT * FROM ic_stores WHERE id=? AND owner_id=?", fv(form,"store_id"), owner);
      if (!store) return errRedirect(form, "店铺不存在。");
      const field = fv(form,"field") === "automation_enabled" ? "automation_enabled" : "ops_enabled";
      const value = icBool(fv(form,"value")) ? 1 : 0;
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE id=? AND owner_id=? AND config_status<>'archived'", store.connection_id, owner);
      if (value && (!conn || conn.config_status !== "enabled" || conn.auth_status !== "valid")) return errRedirect(form, "连接未启用或授权失效，不能启用店铺范围。");
      await icRun(db, `UPDATE ic_stores SET ${field}=?, updated_at=unixepoch() WHERE id=? AND owner_id=?`, value, store.id, owner);
      if (field === "ops_enabled" && !value) await icRun(db, "UPDATE ic_stores SET automation_enabled=0 WHERE id=? AND owner_id=?", store.id, owner);
      return okRedirect(form, field === "ops_enabled" ? (value ? "店铺已纳入经营范围（不自动授予外部写入）。" : "店铺已移出经营范围，如需同步 P02 请确认影响。") : (value ? "已标记自动化授权启用（仍需具体写操作独立授权）。" : "自动化授权已关闭。"));
    });
    case "admission_scope_batch": case "admission_enable": case "admission_disable": case "admission_reopen": case "admission_retry": case "admission_batch": case "diagnosis_progress": return guard(async () => {
      let result;
      if (action === "admission_scope_batch") {
        const connId=fv(form,"connection_id"),storeKey=fv(form,"store_key"),parentAsin=fv(form,"parent_asin"),enable=fv(form,"enable","1")!=="0";
        const conn=await icOne(db,"SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status<>'archived' AND source_type='lingxing_mcp'",owner,connId);
        if(!conn||conn.config_status!=="enabled"||conn.auth_status!=="valid") return {...errRedirect(form,"连接未启用或授权失效。"),bulk:{ok:false,success:0,failed:0,error:"连接未启用或授权失效。"}};
        const ids=[...new Set(fv(form,"ids").split(",").filter(Boolean))];
        const scope=await icAll(db,`SELECT DISTINCT a.id FROM ic_product_admissions a JOIN ic_discovered_products d ON d.owner_id=a.owner_id AND d.id=a.discovery_product_id JOIN ic_stores s ON s.owner_id=d.owner_id AND s.connection_id=d.connection_id AND s.store_key=d.store_key WHERE a.owner_id=? AND a.connection_id=? AND d.connection_id=? AND (?='' OR d.store_key=?) AND (?='' OR d.parent_asin=?) AND s.auth_status='valid' AND s.mapping_status<>'conflict' AND (a.ops_enabled=1 OR (d.identity_verified=1 AND d.identity_type IN ('child','standalone') AND a.status NOT IN ('blocked','auth_invalid')))`,owner,connId,connId,storeKey,storeKey,parentAsin,parentAsin);
        const permitted=new Set(scope.map(x=>x.id));
        if(!ids.length||ids.length>4||ids.some(id=>!permitted.has(id))) return {...errRedirect(form,"批次范围无效，请刷新重试。"),bulk:{ok:false,success:0,failed:ids.length,error:"批次范围无效，请刷新重试。"}};
        result=await batchAdmissions(db,owner,{ids,enable});
        const message=`批量${enable?"接入":"关闭"}：成功 ${result.success||0}，失败 ${result.failed||0}。`;
        return {...okRedirect(form,message),bulk:{ok:result.ok,success:result.success||0,failed:result.failed||0,results:result.results||[]}};
      }
      else if (action === "admission_enable") result = await enableAdmission(db, owner, fv(form,"admission_id"));
      else if (action === "admission_disable") result = await disableAdmission(db, owner, fv(form,"admission_id"), {reason:fv(form,"reason","人工关闭产品准入")});
      else if (action === "admission_reopen") result = await reopenAdmission(db, owner, fv(form,"admission_id"));
      else if (action === "admission_retry") result = await retryAdmissionDiagnosis(db, owner, fv(form,"admission_id"));
      else if (action === "diagnosis_progress") result = await diagnosisProgress(db, owner, fv(form,"admission_id"), {modelRows:ctx.modelRows || []});
      else {
        const ids = flist(form,"admission_ids").concat(fv(form,"ids") ? fv(form,"ids").split(",").filter(Boolean) : []);
        const enable = fv(form,"enable","1") !== "0";
        result = await batchAdmissions(db, owner, {ids, parentAsin:fv(form,"parent_asin"), storeKey:fv(form,"store_key"), enable});
        if (!result.ok && result.error) return errRedirect(form, result.error);
        return okRedirect(form, `批量${enable ? "开启" : "关闭"}完成：成功 ${result.success}，失败 ${result.failed}${result.partial ? "；系列仅部分启用，请逐项查看失败原因" : ""}。`);
      }
      if (!result.ok) return errRedirect(form, result.error || "操作失败");
      if (result.already) return okRedirect(form, result.message || "操作已完成，本次幂等未重复执行。");
      const messages = {
        admission_enable: `产品已准入：已建立/复用档案，请进入 P02 人工开启分析（未授予外部写权限）。`,
        admission_disable: "产品准入已关闭：停止未来自动处理，保留档案、任务、历史计划与报告。",
        admission_reopen: `产品已重新开启：复用历史档案，请在 P02 手动分析。`,
        admission_retry: `请进入 P02 手动重试分析。`,
        diagnosis_progress: `诊断状态：${result.diagnosis}；${result.reason}`
      };
      return okRedirect(form, messages[action]);
    });
    case "metric_create": return guard(async () => {
      const id = icText(fv(form,"metric_id"),100);
      if (!/^[a-z][a-z0-9._-]{2,80}$/.test(id)) return errRedirect(form, "指标ID需为小写字母开头的英文标识（如 sales.units）。");
      if (await icOne(db, "SELECT id FROM ic_metrics WHERE owner_id=? AND id=?", owner, id)) return errRedirect(form, "指标ID已存在。");
      const status = fv(form,"status","active") === "draft" ? "draft" : "active";
      await icRun(db, "INSERT INTO ic_metrics(id,owner_id,name,definition,nature,unit,grain,business_question,formula,dependencies_json,target_modules_json,version,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?)",
        id, owner, icText(fv(form,"name"),120), icText(fv(form,"definition"),500), fv(form,"nature","raw") === "derived" ? "derived" : "raw", icText(fv(form,"unit"),40), icText(fv(form,"grain"),120), icText(fv(form,"business_question"),300), icText(fv(form,"formula"),500), icJson(fv(form,"dependencies","").split(",").map(x => x.trim()).filter(Boolean)), icJson(fv(form,"target_modules","").split(",").map(x => x.trim()).filter(Boolean)), status);
      await icRun(db, "INSERT INTO ic_metric_versions(id,owner_id,metric_id,version,snapshot_json,changed_json,impact_json) VALUES(?,?,?,1,?,?,?)", icUid("mv"), owner, id, icJson({status}), icJson({created:true}), icJson({affected_pages:fv(form,"target_modules","")}));
      return okRedirect(form, "指标已创建，口径 v1 已归档。");
    });
    case "metric_revise": return guard(async () => {
      const m = await icOne(db, "SELECT * FROM ic_metrics WHERE owner_id=? AND id=?", owner, fv(form,"metric_id"));
      if (!m) return errRedirect(form, "指标不存在。");
      const nextVersion = Number(m.version) + 1;
      const next = {name:icText(fv(form,"name"),120) || m.name, definition:icText(fv(form,"definition"),500) || m.definition, unit:icText(fv(form,"unit"),40) || m.unit, grain:icText(fv(form,"grain"),120) || m.grain, formula:icText(fv(form,"formula"),500) || m.formula};
      const changed = {};
      for (const k of Object.keys(next)) if (next[k] !== m[k]) changed[k] = {from:m[k], to:next[k]};
      if (!Object.keys(changed).length) return errRedirect(form, "口径未发生变化。");
      await icRun(db, "UPDATE ic_metrics SET name=?, definition=?, unit=?, grain=?, formula=?, version=?, status='pending_review', updated_at=unixepoch() WHERE owner_id=? AND id=?", next.name, next.definition, next.unit, next.grain, next.formula, nextVersion, owner, m.id);
      const impacts = await icAll(db, "SELECT id,metric_id,status FROM ic_capabilities WHERE owner_id=? AND metric_id=?", owner, m.id);
      await icRun(db, "INSERT INTO ic_metric_versions(id,owner_id,metric_id,version,snapshot_json,changed_json,impact_json) VALUES(?,?,?,?,?,?,?)", icUid("mv"), owner, m.id, nextVersion, icJson(next), icJson(changed), icJson({affected_capabilities:impacts, note:"口径变更需复核映射，不静默改变历史页面结果"}));
      return okRedirect(form, `指标口径已生成 v${nextVersion} 待复核版本，受影响能力 ${impacts.length} 项；确认生效前保留历史口径。`);
    });
    case "metric_activate": return guard(async () => {
      const m = await icOne(db, "SELECT * FROM ic_metrics WHERE owner_id=? AND id=?", owner, fv(form,"metric_id"));
      if (!m) return errRedirect(form, "指标不存在。");
      await icRun(db, "UPDATE ic_metrics SET status='active', updated_at=unixepoch() WHERE owner_id=? AND id=?", owner, m.id);
      return okRedirect(form, `指标 ${m.id} v${m.version} 已确认生效。`);
    });
    case "capability_create": return guard(async () => {
      const metric = await icOne(db, "SELECT * FROM ic_metrics WHERE owner_id=? AND id=?", owner, fv(form,"metric_id"));
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status<>'archived'", owner, fv(form,"connection_id"));
      if (!metric || !conn) return errRedirect(form, "指标或连接不存在。");
      const id = icUid("cap");
      await icRun(db, "INSERT INTO ic_capabilities(id,owner_id,connection_id,tool_id,metric_id,name,request_params_json,field_path,data_type,identity_scope,grain,time_window,timezone,update_latency,unit,currency,tax_basis,aggregation,conversion_func,missing_semantics,data_nature,scope_json,status,role,version,evidence_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending',?,1,?)",
        id, owner, conn.id, icText(fv(form,"tool_id"),120), metric.id, icText(fv(form,"name"),120) || metric.name + " · " + conn.remark_name, icText(fv(form,"request_params_json"),2000) || "{}", icText(fv(form,"field_path"),200), icText(fv(form,"data_type"),40) || "number", icText(fv(form,"identity_scope"),80) || "store_site_asin", icText(fv(form,"grain"),120) || metric.grain, icText(fv(form,"time_window"),120), icText(fv(form,"timezone"),80) || "America/Los_Angeles", icText(fv(form,"update_latency"),80) || "待验证", icText(fv(form,"unit"),40) || metric.unit, icText(fv(form,"currency"),20), icText(fv(form,"tax_basis"),120), icText(fv(form,"aggregation"),120), icText(fv(form,"conversion_func"),120) || "identity", icText(fv(form,"missing_semantics"),120) || "缺失不填零", fv(form,"data_nature","actual"), icJson({scope:icText(fv(form,"scope"),200)}), fv(form,"role","primary"), icJson({created:true,verified:false}));
      await icRun(db, "INSERT INTO ic_capability_versions(id,owner_id,capability_id,version,snapshot_json,changed_json,impact_json) VALUES(?,?,?,1,?,?,?)", icUid("cv"), owner, id, icJson({metric_id:metric.id,connection_id:conn.id,field_path:fv(form,"field_path")}), icJson({created:true}), icJson({affected_features: await icAll(db, "SELECT feature_key,module FROM ic_feature_requirements WHERE owner_id=? AND metric_id=?", owner, metric.id)}));
      return okRedirect(form, "能力映射候选已创建，状态待验证；不作为已验证字段对外承诺。");
    });
    case "capability_update": return guard(async () => {
      const cap = await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, fv(form,"capability_id"));
      if (!cap) return errRedirect(form, "能力映射不存在。");
      const fields = ["field_path","grain","time_window","timezone","unit","aggregation","conversion_func","missing_semantics","request_params_json","scope_json","role"];
      const next = {};
      for (const field of fields) if (fv(form, field) !== "") next[field] = icText(fv(form, field), field === "request_params_json" ? 2000 : 500);
      const changed = {};
      for (const [k,val] of Object.entries(next)) if (String(cap[k] ?? "") !== val) changed[k] = {from:cap[k], to:val};
      if (!Object.keys(changed).length) return errRedirect(form, "映射未发生变化。");
      const nextVersion = Number(cap.version) + 1;
      const sets = Object.keys(next).map(k => `${k}=?`).join(",");
      await icRun(db, `UPDATE ic_capabilities SET ${sets}, version=?, status='pending', updated_at=unixepoch() WHERE owner_id=? AND id=?`, ...Object.values(next), nextVersion, owner, cap.id);
      const updated = await icOne(db, "SELECT * FROM ic_capabilities WHERE id=?", cap.id);
      await icRun(db, "INSERT INTO ic_capability_versions(id,owner_id,capability_id,version,snapshot_json,changed_json,impact_json) VALUES(?,?,?,?,?,?,?)", icUid("cv"), owner, cap.id, nextVersion, icJson(updated), icJson(changed), icJson({affected_features:await icAll(db, "SELECT feature_key,module FROM ic_feature_requirements WHERE owner_id=? AND metric_id=?", owner, cap.metric_id), affected_routes:await icAll(db, "SELECT id,metric_id FROM ic_source_routes WHERE owner_id=? AND (primary_capability_id=? OR backup_capability_id=? OR compare_capability_id=? OR supplement_capability_id=?)", owner, cap.id, cap.id, cap.id, cap.id), action:"新版本需重新验证，不静默覆盖历史结果"}));
      return okRedirect(form, `映射已生成 v${nextVersion} 新版本（待验证），旧版本与影响已归档。`);
    });
    case "capability_status": return guard(async () => {
      const cap = await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, fv(form,"capability_id"));
      if (!cap) return errRedirect(form, "能力映射不存在。");
      const status = fv(form,"status");
      if (!["pending","unavailable","review","retired"].includes(status)) return errRedirect(form, "不能绕过六层测试直接确认已验证。");
      await icRun(db, "UPDATE ic_capabilities SET status=?, updated_at=unixepoch() WHERE owner_id=? AND id=?", status, owner, cap.id);
      return okRedirect(form, "能力状态已更新。");
    });
    case "transform_test": return guard(async () => {
      const cap = await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, fv(form,"capability_id"));
      if (!cap) return errRedirect(form, "能力映射不存在。");
      const sample = icParse(fv(form,"sample_json","[]"), null);
      if (!Array.isArray(sample) || !sample.length) return errRedirect(form, "请提供非空样本数组 JSON 进行字段转换测试。");
      const field = icText(fv(form,"field_path"),200) || cap.field_path;
      const values = sample.map(row => field.split(".").reduce((obj,key) => (obj == null ? undefined : obj[key]), row)).filter(v => v !== undefined && v !== null && v !== "");
      const agg = (fv(form,"aggregation") || cap.aggregation || "").toLowerCase();
      let transformed;
      if (agg.includes("sum") || agg.includes("求和")) transformed = values.reduce((s,v) => s + (Number(v) || 0), 0);
      else if (agg.includes("avg") || agg.includes("平均")) transformed = values.length ? Math.round(values.reduce((s,v) => s + (Number(v) || 0), 0) / values.length * 100) / 100 : null;
      else if (agg.includes("count") || agg.includes("计数")) transformed = values.length;
      else transformed = values;
      const result = {field_path:field, aggregation:cap.aggregation, sample_rows:sample.length, non_empty_values:values.length, missing_values:sample.length - values.length, transformed, note:"转换测试样本不等于全量准确率验证；缺失不自动填零"};
      await icRun(db, "UPDATE ic_capabilities SET sample_json=?, evidence_json=?, updated_at=unixepoch() WHERE owner_id=? AND id=?", icJson(sample).slice(0,5000), icJson({...(icParse(cap.evidence_json, {}) || {}), transform_test:result}), owner, cap.id);
      return okRedirect(form, `字段转换测试完成：样本 ${sample.length}，非空 ${values.length}，缺失 ${sample.length - values.length}；未发现值不填零；不等于准确率通过。`);
    });
    case "route_save": return guard(async () => {
      const metric = await icOne(db, "SELECT * FROM ic_metrics WHERE owner_id=? AND id=?", owner, fv(form,"metric_id"));
      if (!metric) return errRedirect(form, "指标不存在。");
      const customerId = fv(form,"customer_id"), scopeKey = icText(fv(form,"scope_key"),100) || "default";
      const ids = ["primary_capability_id","backup_capability_id","compare_capability_id","supplement_capability_id"].map(k => fv(form,k));
      for (const id of ids.filter(Boolean)) {
        const cap = await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=? AND metric_id=?", owner, id, metric.id);
        if (!cap) return errRedirect(form, "所选能力不存在、不属于当前指标或不是当前所有者。");
      }
      const existing = await icOne(db, "SELECT * FROM ic_source_routes WHERE owner_id=? AND metric_id=? AND customer_id=? AND scope_key=?", owner, metric.id, customerId, scopeKey);
      if (existing) {
        await icRun(db, "UPDATE ic_source_routes SET primary_capability_id=?, backup_capability_id=?, compare_capability_id=?, supplement_capability_id=?, priority_strategy=?, failure_policy=?, status='active', updated_at=unixepoch() WHERE id=? AND owner_id=?", ids[0], ids[1], ids[2], ids[3], fv(form,"priority_strategy","primary_first"), fv(form,"failure_policy","仅切换兼容且已验证备用源"), existing.id, owner);
        await icRun(db, "INSERT INTO ic_route_events(id,owner_id,route_id,event_type,reason,evidence_json) VALUES(?,?,?,?,?,?)", icUid("revt"), owner, existing.id, "config", "人工更新主备路由", icJson({ids}));
      } else {
        const id = icUid("route");
        await icRun(db, "INSERT INTO ic_source_routes(id,owner_id,metric_id,customer_id,scope_key,primary_capability_id,backup_capability_id,compare_capability_id,supplement_capability_id,priority_strategy,failure_policy,status) VALUES(?,?,?,?,?,?,?,?,?,?,?, 'active')", id, owner, metric.id, customerId, scopeKey, ids[0], ids[1], ids[2], ids[3], fv(form,"priority_strategy","primary_first"), fv(form,"failure_policy","仅切换兼容且已验证备用源"));
        await icRun(db, "INSERT INTO ic_route_events(id,owner_id,route_id,event_type,reason,evidence_json) VALUES(?,?,?,?,?,?)", icUid("revt"), owner, id, "config", "创建主备路由", icJson({ids}));
      }
      return okRedirect(form, "主备与对比路由已保存；备用源需同指标兼容且已验证才会在主源失败时承接。");
    });
    case "route_simulate": return guard(async () => {
      const route = await icOne(db, "SELECT * FROM ic_source_routes WHERE owner_id=? AND id=?", owner, fv(form,"route_id"));
      if (!route) return errRedirect(form, "路由不存在。");
      const primary = route.primary_capability_id ? await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, route.primary_capability_id) : null;
      const backup = route.backup_capability_id ? await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, route.backup_capability_id) : null;
      const compare = route.compare_capability_id ? await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, route.compare_capability_id) : null;
      let eventType = "blocked", to = "", reason = "";
      if (backup && backup.metric_id === route.metric_id && backup.status === "verified") { eventType = "switch"; to = backup.id; reason = "主源不可用，备用源已验证且同指标兼容，允许切换并标注"; }
      else if (backup && backup.metric_id === route.metric_id) { eventType = "blocked"; reason = `备用源 ${backup.id} 尚未验证，禁止自动切换，保持缺口标记`; }
      else { eventType = "blocked"; reason = "无兼容且已验证的备用源，保持缺口标记，不拼接不同口径数据"; }
      let conflict = "";
      if (compare && compare.status === "verified" && compare.metric_id === route.metric_id) conflict = "对比源可用；若与主源差异超出业务阈值，必须暂停结论并保留双方证据";
      await icRun(db, "INSERT INTO ic_route_events(id,owner_id,route_id,event_type,from_capability_id,to_capability_id,reason,evidence_json) VALUES(?,?,?,?,?,?,?,?)", icUid("revt"), owner, route.id, eventType, route.primary_capability_id, to, reason, icJson({primary_status:primary?.status || "none", backup_status:backup?.status || "none", conflict}));
      return okRedirect(form, `路由演练：${eventType === "switch" ? "允许切换至备用源并保留主源失败证据" : "不切换/阻断"}。${reason}${conflict ? "；" + conflict : ""}`);
    });
    case "reuse_policy_save": return guard(async () => {
      const existing = await icOne(db, "SELECT * FROM ic_reuse_policies WHERE owner_id=? AND policy_key='default'", owner);
      const ttl = Math.max(0, Math.min(86400, Number(fv(form,"ttl_seconds", existing?.ttl_seconds || 300)) || 0));
      await icRun(db, "INSERT INTO ic_reuse_policies(id,owner_id,policy_key,enabled,ttl_seconds,match_scope,permission_recheck,version_invalidate,change_invalidate,note,updated_at) VALUES(?,?, 'default',?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(owner_id,policy_key) DO UPDATE SET enabled=excluded.enabled,ttl_seconds=excluded.ttl_seconds,match_scope=excluded.match_scope,permission_recheck=excluded.permission_recheck,version_invalidate=excluded.version_invalidate,change_invalidate=excluded.change_invalidate,note=excluded.note,updated_at=unixepoch()",
        icUid("reuse"), owner, icBool(fv(form,"enabled","1")) ? 1 : 0, ttl, icBool(fv(form,"match_scope","1")) ? 1 : 0, icBool(fv(form,"permission_recheck","1")) ? 1 : 0, icBool(fv(form,"version_invalidate","1")) ? 1 : 0, icBool(fv(form,"change_invalidate","1")) ? 1 : 0, icText(fv(form,"note"),300));
      return okRedirect(form, `共享调用策略已保存：TTL ${ttl} 秒，权限复核与版本/变更失效默认保持开启。`);
    });
    case "resource_scenario": return guard(async () => {
      const params = {N:Number(fv(form,"N",100)), K:Number(fv(form,"K",6)), G:Number(fv(form,"G",5)), B:Number(fv(form,"B",20)), C:Number(fv(form,"C",4))};
      if (Object.values(params).some(v => !Number.isFinite(v) || v <= 0)) return errRedirect(form, "测算参数必须为正数。");
      const result = computeResourceScenario(params);
      await icRun(db, "INSERT INTO ic_resource_scenarios(id,owner_id,name,params_json,result_json) VALUES(?,?,?,?,?)", icUid("sc"), owner, icText(fv(form,"name"),80) || "共享调用测算", icJson(params), icJson(result));
      return okRedirect(form, `共享调用测算：共享 ${result.sharedRequestsPerDay} 次/日，独立 ${result.independentRequestsPerDay} 次/日，节省 ${result.savedRequestsPerDay}（${result.savedPct}%）。仅为假设测算，实际批量与分页待真实验证。`);
    });
    case "gap_create": return guard(async () => {
      const id = icUid("gap");
      await icRun(db, "INSERT INTO ic_gaps(id,owner_id,feature_key,metric_id,gap_type,priority,impact,candidate,status) VALUES(?,?,?,?,?,?,?,?, 'open')", id, owner, icText(fv(form,"feature_key"),120), icText(fv(form,"metric_id"),120), fv(form,"gap_type","unverified"), Math.max(1, Math.min(3, Number(fv(form,"priority",1)) || 1)), icText(fv(form,"impact"),300), icText(fv(form,"candidate"),300));
      return okRedirect(form, "缺口已登记。");
    });
    case "gap_link_task": return guard(async () => {
      const gap = await icOne(db, "SELECT * FROM ic_gaps WHERE owner_id=? AND id=?", owner, fv(form,"gap_id"));
      if (!gap) return errRedirect(form, "缺口不存在。");
      const taskId = icText(fv(form,"task_id"),120) || `p12gap-${gap.id}`;
      const existing = await icOne(db, "SELECT id FROM tasks WHERE owner_id=? AND id=?", owner, taskId);
      if (!existing) {
        await icRun(db, "INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json) VALUES(?,?,?,?,2,?,'pending','','','all','','','human',?)",
          taskId, owner, `P12 数据缺口核实 · ${gap.metric_id || gap.feature_key}`.slice(0,180), `来自 P12 数据能力与映射：${gap.impact || "待核实数据缺口"}。候选：${gap.candidate || "待定"}。仅在授权范围做只读验证，不伪造通过。`, icToday(), icJson({source:"P12", gap_id:gap.id}));
      }
      await icRun(db, "UPDATE ic_gaps SET status='verifying', task_id=?, updated_at=unixepoch() WHERE owner_id=? AND id=?", taskId, owner, gap.id);
      return okRedirect(form, "已关联统一任务并进入核实中。");
    });
    case "permission_save": return guard(async () => {
      const direction = fv(form,"direction");
      if (!["read_external","write_external","external_to_ai2"].includes(direction)) return errRedirect(form, "权限方向无效。");
      if (direction === "write_external") return errRedirect(form, "外部写操作权限需由 P09 既有授权与独立确认流程管理，本页不直接授予。");
      const id = icUid("perm");
      await icRun(db, "INSERT INTO ic_permissions(id,owner_id,direction,subject,connection_id,customer_id,store_id,site_code,product_scope,data_types_json,tools_json,window_label,rate_limit,concurrency_limit,budget_limit,expires_at,status,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        id, owner, direction, icText(fv(form,"subject"),120) || (direction === "read_external" ? "AI-2" : "外部AI"), fv(form,"connection_id"), fv(form,"customer_id"), icText(fv(form,"store_id"),120), icText(fv(form,"site_code"),20), icText(fv(form,"product_scope"),200), icJson(fv(form,"data_types","").split(",").map(x => x.trim()).filter(Boolean)), icJson(fv(form,"tools","").split(",").map(x => x.trim()).filter(Boolean)), icText(fv(form,"window_label"),120), Number(fv(form,"rate_limit",0)) || 0, Number(fv(form,"concurrency_limit",0)) || 0, Number(fv(form,"budget_limit",0)) || 0, icText(fv(form,"expires_at"),40), fv(form,"status","active") === "paused" ? "paused" : "active", icText(fv(form,"note"),300));
      await audit(db, owner, {permissionId:id, subject:fv(form,"subject","AI-2"), action:"grant", object:`${direction} ${fv(form,"customer_id")}/${fv(form,"store_id")}/${fv(form,"product_scope")}`, result:"success", detail:`到期：${fv(form,"expires_at") || "未设置"}；额度：${fv(form,"rate_limit") || "未设置"}`});
      return okRedirect(form, direction === "read_external" ? "只读数据权限已保存。" : "外部 AI 调用 AI-2 的权限已保存；仅白名单工具可访问。");
    });
    case "permission_set_status": return guard(async () => {
      const perm = await icOne(db, "SELECT * FROM ic_permissions WHERE owner_id=? AND id=?", owner, fv(form,"permission_id"));
      if (!perm) return errRedirect(form, "权限不存在。");
      const status = fv(form,"status");
      if (!["active","paused","revoked"].includes(status)) return errRedirect(form, "状态无效。");
      await icRun(db, "UPDATE ic_permissions SET status=?, updated_at=unixepoch() WHERE owner_id=? AND id=?", status, owner, perm.id);
      if (status === "revoked") await icRun(db, "UPDATE ic_external_tokens SET status='revoked', revoked_at=unixepoch() WHERE owner_id=? AND permission_id=? AND status='active'", owner, perm.id);
      await audit(db, owner, {permissionId:perm.id, subject:perm.subject, action:status === "revoked" ? "revoke" : status === "paused" ? "pause" : "resume", object:`${perm.direction} ${perm.customer_id}/${perm.store_id}`, result:"success", detail:"历史记录保留"});
      return okRedirect(form, status === "revoked" ? "权限已撤销并立即失效，历史保留。" : status === "paused" ? "权限已暂停，不发起新调用。" : "权限已恢复。");
    });
    case "external_tool_save": return guard(async () => {
      const key = icText(fv(form,"tool_key"),80);
      if (!/^[a-z][a-z0-9_]{2,60}$/.test(key)) return errRedirect(form, "工具标识需为小写英文/下划线。");
      const schema = icParse(fv(form,"schema_json","{}"), null);
      if (!schema || typeof schema !== "object") return errRedirect(form, "Schema 必须是合法 JSON 对象。");
      if (await icOne(db, "SELECT id FROM ic_external_tools WHERE owner_id=? AND tool_key=?", owner, key)) return errRedirect(form, "工具标识已存在。");
      await icRun(db, "INSERT INTO ic_external_tools(id,owner_id,tool_key,name,description,schema_json,write_kind,version,status,whitelist) VALUES(?,?,?,?,?,?,?, '1','active',1)", icUid("xt"), owner, key, icText(fv(form,"name"),120) || key, icText(fv(form,"description"),500), icJson(schema), fv(form,"write_kind") === "internal_write" ? "internal_write" : "read");
      await audit(db, owner, {subject:"管理员", action:"external_tool_create", object:key, result:"success", detail:"仅 AI-2 内部白名单工具，不代理上游"});
      return okRedirect(form, "AI-2 对外工具配置已保存，白名单仅开放内部工具，不代理上游原始接口。");
    });
    case "external_token_create": return guard(async () => {
      const perm = await icOne(db, "SELECT * FROM ic_permissions WHERE owner_id=? AND id=? AND direction='external_to_ai2'", owner, fv(form,"permission_id"));
      if (!perm || perm.status !== "active") return errRedirect(form, "需要有效的“外部 AI 调用 AI-2”权限。");
      const externalName = icText(fv(form,"external_ai_name"),120);
      if (!externalName) return errRedirect(form, "请填写外部 AI 名称。");
      const raw = "ai2_" + icUid("t").replace(/[^a-zA-Z0-9]/g,"") + crypto.randomUUID().replace(/-/g,"");
      const prefix = raw.slice(0, 12);
      const hash = await icHash(raw);
      const id = icUid("tok");
      await icRun(db, "INSERT INTO ic_external_tokens(id,owner_id,token_prefix,token_hash,external_ai_name,permission_id,expires_at,rate_limit,concurrency_limit,status) VALUES(?,?,?,?,?,?,?,?,?, 'active')", id, owner, prefix, hash, externalName, perm.id, icText(fv(form,"expires_at"),40), Number(fv(form,"rate_limit",60)) || 60, Number(fv(form,"concurrency_limit",2)) || 2);
      await audit(db, owner, {permissionId:perm.id, subject:externalName, action:"token_create", object:prefix, result:"success", detail:"仅存哈希与脱敏前缀；完整令牌仅本次响应显示"});
      return {...okRedirect(form, `外部 AI 令牌已生成，前缀 ${prefix}；完整令牌仅本次显示一次，不落库、不写入URL或日志。`), oneTimeToken: raw, oneTimeMessage: `外部 AI 令牌已生成，前缀 ${prefix}；完整令牌仅本次显示一次，不落库、不写入URL或日志。`, tokenPrefix: prefix};
    });
    case "external_token_revoke": return guard(async () => {
      const token = await icOne(db, "SELECT * FROM ic_external_tokens WHERE owner_id=? AND id=?", owner, fv(form,"token_id"));
      if (!token) return errRedirect(form, "令牌不存在。");
      await icRun(db, "UPDATE ic_external_tokens SET status='revoked', revoked_at=unixepoch() WHERE owner_id=? AND id=?", owner, token.id);
      await audit(db, owner, {permissionId:token.permission_id, subject:token.external_ai_name, action:"token_revoke", object:token.token_prefix, result:"success", detail:"立即失效"});
      return okRedirect(form, "外部 AI 令牌已撤销并立即失效。");
    });
    case "write_cap_save": return guard(async () => {
      const conn = await icOne(db, "SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status<>'archived'", owner, fv(form,"connection_id"));
      if (!conn) return errRedirect(form, "连接不存在。");
      const id = icUid("wcap");
      await icRun(db, "INSERT INTO ic_write_capabilities(id,owner_id,connection_id,tool_id,name,params_json,objects,limits,tech_auth_status,readback_capability,verification_status,linked_p09_authorization) VALUES(?,?,?,?,?,?,?,?,?,?, 'blocked',?)",
        id, owner, conn.id, icText(fv(form,"tool_id"),120), icText(fv(form,"name"),120), icText(fv(form,"params_json"),1200) || "{}", icText(fv(form,"objects"),300), icText(fv(form,"limits"),300), fv(form,"tech_auth_status") === "verified" ? "verified" : "pending", icText(fv(form,"readback_capability"),160), icText(fv(form,"linked_p09_authorization"),160));
      await audit(db, owner, {subject:"管理员", action:"write_cap_save", object:`${conn.remark_name}/${fv(form,"tool_id")}`, result:"blocked", detail:"外部写能力登记但不执行、不授予授权"});
      return okRedirect(form, "写能力已登记为“受阻/未验证”：技术能调用≠业务已授权，自动外部写入仍未授权。");
    });
    case "test_create": return guard(async () => {
      const type = fv(form,"test_type");
      if (!["read","filter","fields","accuracy","write"].includes(type)) return errRedirect(form, "测试类型无效。");
      const layers = defaultLayers(type);
      const id = icUid("test");
      await icRun(db, "INSERT INTO ic_tests(id,owner_id,connection_id,capability_id,test_type,layers_json,target_scope_json,params_json,budget,status) VALUES(?,?,?,?,?,?,?,?,?, 'pending')",
        id, owner, fv(form,"connection_id"), fv(form,"capability_id"), type, icJson(layers), icText(fv(form,"target_scope_json"),1000) || "{}", icText(fv(form,"params_json"),2000) || "{}", Number(fv(form,"budget",0)) || 0);
      return okRedirect(form, "测试已创建为待运行。");
    });
    case "test_run": return guard(async () => {
      const test = await icOne(db, "SELECT * FROM ic_tests WHERE owner_id=? AND id=?", owner, fv(form,"test_id"));
      if (!test) return errRedirect(form, "测试不存在。");
      const result = await executeTest(db, owner, master, test, form, ctx);
      return result.ok ? okRedirect(form, result.message) : errRedirect(form, result.error);
    });
    case "run_retry": return guard(async () => {
      const run = await icOne(db, "SELECT * FROM ic_runs WHERE owner_id=? AND id=?", owner, fv(form,"run_id"));
      if (!run) return errRedirect(form, "运行记录不存在。");
      if (!["error","rate_limited","blocked"].includes(run.status)) return errRedirect(form, "仅失败/限流/受阻记录可安排重试；成功记录不重复调用。");
      await icRun(db, "UPDATE ic_runs SET retry_count=retry_count+1, attempt_no=attempt_no+1 WHERE owner_id=? AND id=?", owner, run.id);
      await icRun(db, "INSERT INTO ic_run_attempts(id,owner_id,run_id,attempt_no,status,error_type,error_message) VALUES(?,?,?,?, 'retry_requested',?,?)", icUid("att"), owner, run.id, run.attempt_no + 1, run.error_type, "按幂等策略登记重试；不发重复写操作");
      return okRedirect(form, "已登记重试尝试与次数；审计记录保留，不伪造成功。");
    });
    case "error_update": return guard(async () => {
      const error = await icOne(db, "SELECT * FROM ic_errors WHERE owner_id=? AND id=?", owner, fv(form,"error_id"));
      if (!error) return errRedirect(form, "异常不存在。");
      const status = fv(form,"status");
      if (!["open","recovering","recovered","ignored"].includes(status)) return errRedirect(form, "状态无效。");
      const recoveryAction = icText(fv(form,"recovery_action"),120), note = icText(fv(form,"recovery_note"),500);
      await icRun(db, "UPDATE ic_errors SET status=?, recovery_action=?, recovery_note=?, resolved_at=? WHERE owner_id=? AND id=?", status, recoveryAction, note, status === "recovered" ? icNow() : null, owner, error.id);
      if (status === "recovered" && error.connection_id) await icRun(db, "UPDATE ic_connections SET conn_status='connected', last_error='', updated_at=unixepoch() WHERE owner_id=? AND id=? AND config_status='enabled'", owner, error.connection_id);
      return okRedirect(form, "异常恢复状态已更新；范围与历史保留。");
    });
    case "rate_limit_save": return guard(async () => {
      const limitType = icText(fv(form,"limit_type"),30) || "rpm";
      const connId = fv(form,"connection_id"), toolId = icText(fv(form,"tool_id"),120);
      await icRun(db, "INSERT INTO ic_rate_limits(id,owner_id,connection_id,tool_id,limit_type,limit_value,used_value,concurrency_limit,queue_priority,customer_fairness,window_seconds,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(owner_id,connection_id,tool_id,limit_type) DO UPDATE SET limit_value=excluded.limit_value,concurrency_limit=excluded.concurrency_limit,queue_priority=excluded.queue_priority,customer_fairness=excluded.customer_fairness,window_seconds=excluded.window_seconds,updated_at=unixepoch()",
        icUid("rl"), owner, connId, toolId, limitType, Math.max(1, Number(fv(form,"limit_value",60)) || 60), Math.max(0, Number(fv(form,"used_value",0)) || 0), Math.max(1, Number(fv(form,"concurrency_limit",2)) || 2), icText(fv(form,"queue_priority"),120) || "风险优先/期限优先", icBool(fv(form,"customer_fairness","1")) ? 1 : 0, Math.max(1, Number(fv(form,"window_seconds",60)) || 60));
      return okRedirect(form, "限流、并发、队列优先级与公平策略已保存。");
    });
    case "cost_add": return guard(async () => {
      const units = Number(fv(form,"billable_units",0)) || 0, price = Number(fv(form,"unit_price",0)) || 0;
      const unknown = icBool(fv(form,"unknown_flag")) || fv(form,"amount") === "" && fv(form,"billing_type") !== "subscription";
      const amount = fv(form,"amount") !== "" ? Number(fv(form,"amount")) || 0 : Math.round(units * price * 10000) / 10000;
      await icRun(db, "INSERT INTO ic_costs(id,owner_id,connection_id,capability_id,run_id,billing_type,billable_units,unit_price,currency,amount,unknown_flag,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        icUid("cost"), owner, fv(form,"connection_id"), fv(form,"capability_id"), fv(form,"run_id"), fv(form,"billing_type","per_call"), units, price, icText(fv(form,"currency","USD"),8) || "USD", amount, unknown ? 1 : 0, icText(fv(form,"notes"),300));
      return okRedirect(form, "费用记录已保存；未知保持未知，不估算成看似精确金额。");
    });
    case "quality_snapshot": return guard(async () => {
      const connId = fv(form,"connection_id");
      const metrics = await computeQualityMetrics(db, owner, connId);
      await icRun(db, "INSERT INTO ic_quality_records(id,owner_id,connection_id,period_label,metrics_json) VALUES(?,?,?,?,?)", icUid("qr"), owner, connId, icText(fv(form,"period_label"),60) || icToday(), icJson(metrics));
      return okRedirect(form, "质量快照已生成；零分母指标显示不可计算。");
    });
    case "change_confirm": return guard(async () => {
      const id = fv(form,"change_id"), decision = fv(form,"decision","confirmed");
      const row = await icOne(db, "SELECT * FROM ic_change_confirmations WHERE owner_id=? AND id=?", owner, id);
      if (!row) return errRedirect(form, "待确认变更不存在。");
      await icRun(db, "UPDATE ic_change_confirmations SET status=?, confirmed_at=unixepoch() WHERE owner_id=? AND id=?", decision === "confirmed" ? "confirmed" : "cancelled", owner, id);
      return okRedirect(form, decision === "confirmed" ? "变更影响已确认，历史快照保留。" : "变更已取消。");
    });
    default:
      return errRedirect(form, "未知操作：" + action);
  }
}

async function icCredentialPlain(db, owner, master, conn) {
  if (!master) throw Error("加密主密钥不可用");
  const cred = await icOne(db, "SELECT * FROM ic_credential_versions WHERE owner_id=? AND connection_id=? AND status='active' ORDER BY version DESC,created_at DESC LIMIT 1", owner, conn.id);
  if (!cred) throw Error("未找到有效凭证版本");
  const data = await decryptConfig(master, [owner, conn.id], cred.encrypted_config);
  if (conn.source_type === "lingxing_mcp") return {address:conn.address || data.address || "", key:data.key || "", header_name:data.header_name || "X-Mcp-Key"};
  return data;
}

function defaultLayers(type) {
  const keys = ["contract","read","identity_filter","fields","accuracy","write"];
  return keys.map(layer => ({layer, status: layer === type || (type === "read" && layer === "contract") ? "pending" : "not_run"}));
}
function countObjects(payload) {
  function walk(value, depth = 0) {
    if (depth > 6 || value === null || typeof value !== "object") return 0;
    if (Array.isArray(value)) return value.length;
    for (const key of ["list","data","rows","items","result"]) {
      if (key in value) { const n = walk(value[key], depth + 1); if (n) return n; }
    }
    return 0;
  }
  return walk(payload);
}
async function executeTest(db, owner, master, test, form, ctx) {
  const started = Date.now();
  const testId = test.id;
  let status = "blocked", result = {}, errorNote = "", evidence = {}, independentSource = "", metrics = {};
  const testType = test.test_type;
  const conn = test.connection_id ? await icOne(db, "SELECT * FROM ic_connections WHERE owner_id=? AND id=? AND config_status<>'archived'", owner, test.connection_id) : null;
  if (testType === "write") {
    status = "blocked"; errorNote = "外部写操作未执行：必须取得对应账号/店铺/对象/时段/上限的独立 P09 授权与审批，并在受控范围验证；P12 不自动写外部业务。";
    result = {blocked:true, reason:errorNote};
    await audit(db, owner, {subject:"AI-2", action:"external_write_test", object:test.capability_id || test.connection_id, result:"blocked", detail:errorNote});
  } else if (testType === "read") {
    if (!conn || conn.source_type !== "lingxing_mcp") { status = "blocked"; errorNote = "当前仅领星 MCP 支持受控真实只读测试；其他来源需独立适配。"; }
    else if (conn.config_status !== "enabled" || conn.auth_status !== "valid") { status = "blocked"; errorNote = "连接未启用或授权失效，不能发起真实测试。"; }
    else {
      try {
        const creds = await icCredentialPlain(db, owner, master, conn);
        const cap = test.capability_id ? await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, test.capability_id) : null;
        const paramsIn = icParse(test.params_json, {}) || {};
        let toolId = icText(paramsIn.toolId || paramsIn.tool_id || cap?.tool_id || "", 120);
        let params = paramsIn.params || icParse(cap?.request_params_json, {}) || {};
        if (!toolId) { toolId = "get_my_sids"; params = {}; }
        if (!params || typeof params !== "object") params = {};
        const mcp = await icMcpOpen(creds.address, creds.key, 20000, creds.header_name);
        const payload = await mcp.call("action", {toolId, params});
        const count = countObjects(payload);
        status = "passed";
        metrics = {objects:count, durationMs:Date.now()-started};
        result = {toolId, objects:count, response_keys:Object.keys(payload?.data || payload || {}).slice(0,20), partial:false};
        await recordRun(db, owner, {connectionId:conn.id, capabilityId:cap?.id || "", toolId, featureKey:"p12.test_read", status:"success", durationMs:Date.now()-started, requestSummary:{toolId, params}, responseSummary:result, validObjects:count, expectedObjects:count});
      } catch (error) {
        status = "failed"; errorNote = "真实只读测试失败：" + (error?.message || "unknown");
        result = {error:errorNote};
        await recordRun(db, owner, {connectionId:conn.id, capabilityId:test.capability_id, toolId:test.capability_id || "read_test", featureKey:"p12.test_read", status:"error", durationMs:Date.now()-started, errorType:error?.message || "read_test_failed", errorMessage:errorNote});
        await openError(db, owner, {connectionId:conn.id, errorType:error?.message || "read_test_failed", message:errorNote, scope:{test_id:test.id}, affectedTasks:"P12 受控真实只读测试"});
      }
    }
  } else if (testType === "filter") {
    const observed = icParse(fv(form,"observed_json",""), null) || icParse(test.params_json, null)?.observed;
    const scope = icParse(test.target_scope_json, {}) || {};
    if (!observed) { status = "blocked"; errorNote = "需要实际返回样本（observed_json 数组）才能验证店铺/站点/ASIN/时间范围过滤；未提供不判通过。"; }
    else {
      const rows = Array.isArray(observed) ? observed : [observed];
      const checks = [];
      for (const key of ["store_id","marketplace_id","asin","site_code"]) if (scope[key]) checks.push({field:key, expected:String(scope[key]), matched:rows.every(r => String(r?.[key] ?? r?.[key.replace("store_id","storeId")] ?? "") === String(scope[key]))});
      if (!rows.length || !checks.length) { status = "failed"; errorNote = "样本为空或未设置目标范围，无法确认过滤生效。"; }
      else if (checks.some(c => !c.matched)) { status = "failed"; errorNote = "返回样本存在超出目标范围的记录，过滤未生效。"; }
      else { status = "passed"; }
      metrics = {sampleRows:rows.length, checks};
      result = {checks, sampleRows:rows.length};
    }
  } else if (testType === "fields") {
    const observed = icParse(fv(form,"observed_json",""), null) || icParse(test.params_json, null)?.observed;
    const expectedFields = fv(form,"expected_fields","").split(",").map(x => x.trim()).filter(Boolean);
    const missingSemantics = fv(form,"missing_semantics","");
    if (!observed || !expectedFields.length || !missingSemantics) { status = "blocked"; errorNote = "需要真实返回样本、期望字段清单与缺失语义才能验证字段完整性。"; }
    else {
      const rows = Array.isArray(observed) ? observed : [observed];
      const missing = [];
      for (const field of expectedFields) if (!rows.every(r => Object.prototype.hasOwnProperty.call(r, field))) missing.push(field);
      status = missing.length ? "partial" : "passed";
      if (missing.length) errorNote = "字段不完整/缺失：" + missing.join("、");
      metrics = {sampleRows:rows.length, expectedFields:expectedFields.length, missingFields:missing};
      result = {missingFields:missing, expectedFields, missingSemantics};
    }
  } else if (testType === "accuracy") {
    const expected = Number(fv(form,"expected_value",""));
    const actual = Number(fv(form,"actual_value",""));
    independentSource = icText(fv(form,"independent_source"),200);
    const tolerance = Number(fv(form,"tolerance","0.02")) || 0.02;
    if (!Number.isFinite(expected) || !Number.isFinite(actual) || !independentSource) { status = "blocked"; errorNote = "需要独立来源、期望值与实际值才能验证准确率；无独立依据不判通过。"; }
    else {
      const diff = Math.abs(expected - actual);
      const rel = Math.abs(expected) > 0 ? diff / Math.abs(expected) : (diff === 0 ? 0 : null);
      status = rel !== null && rel <= tolerance ? "passed" : "failed";
      metrics = {expected, actual, absoluteDiff:diff, relativeError:rel, tolerance};
      result = metrics;
      if (status === "failed") errorNote = "与独立来源差异超出容差 " + tolerance;
    }
  }
  const layers = (icParse(test.layers_json, []) || []).map(layer => {
    let layerStatus = layer.status || "not_run";
    if (testType === "read" && ["contract","read"].includes(layer.layer)) layerStatus = status === "passed" ? "passed" : status;
    else if (testType === "filter" && layer.layer === "identity_filter") layerStatus = status;
    else if (testType === "fields" && layer.layer === "fields") layerStatus = status;
    else if (testType === "accuracy" && layer.layer === "accuracy") layerStatus = status;
    else if (testType === "write" && layer.layer === "write") layerStatus = "blocked";
    return {...layer, status:layerStatus};
  });
  result.checkedAt = new Date().toISOString();
  await icRun(db, "UPDATE ic_tests SET status=?, layers_json=?, result_json=?, error_note=?, started_at=?, finished_at=unixepoch() WHERE owner_id=? AND id=?", status, icJson(layers), icJson(result), errorNote.slice(0,500), icNow() - 1, owner, testId);
  if (Object.keys(metrics).length || independentSource) {
    await icRun(db, "INSERT INTO ic_test_evidence(id,owner_id,test_id,summary,evidence_json,sample_json,independent_source,metrics_json) VALUES(?,?,?,?,?,?,?,?)", icUid("tev"), owner, testId, errorNote || `测试状态：${status}`, icJson(result), icJson(icParse(fv(form,"observed_json",""), null) || {}).slice(0,4000), independentSource, icJson(metrics));
  }
  if (!["write","read"].includes(testType)) { await recordRun(db, owner, {connectionId:test.connection_id, capabilityId:test.capability_id, toolId:`test.${testType}`, featureKey:"p12.test", status:status === "passed" ? "success" : status === "failed" ? "error" : "blocked", durationMs:Date.now()-started, requestSummary:{test_id:testId, test_type:testType}, responseSummary:result, validObjects:status === "passed" ? 1 : 0, expectedObjects:1, fieldsComplete: testType === "fields" ? (status === "passed" ? 1 : 0) : 1, timely:1, independentVerified: independentSource ? 1 : 0, independentCorrect: status === "passed" && independentSource ? 1 : 0}); }
  if (test.capability_id && testType !== "write") {
    const cap = await icOne(db, "SELECT * FROM ic_capabilities WHERE owner_id=? AND id=?", owner, test.capability_id);
    if (cap) {
      const ev = icParse(cap.evidence_json, {}) || {};
      const prev = icParse(ev.layers, {}) || {};
      prev[testType === "filter" ? "identity_filter" : testType] = status;
      ev.layers = prev;
      const allPassed = ["read","identity_filter","fields","accuracy"].every(k => prev[k] === "passed");
      const newStatus = allPassed ? "verified" : ((prev.read === "passed" || prev.identity_filter === "passed" || prev.fields === "passed" || prev.accuracy === "passed") ? "partial" : cap.status);
      await icRun(db, "UPDATE ic_capabilities SET evidence_json=?, status=CASE WHEN status IN ('retired') THEN status ELSE ? END, updated_at=unixepoch() WHERE owner_id=? AND id=?", icJson({...ev, layers:prev}), newStatus, owner, cap.id);
      if (allPassed && cap.status !== "verified") {
        await icRun(db, "UPDATE ic_connections SET capability_status='verified', updated_at=unixepoch() WHERE owner_id=? AND id=?", owner, cap.connection_id);
        await icRun(db, "INSERT INTO ic_capability_versions(id,owner_id,capability_id,version,snapshot_json,changed_json,impact_json) VALUES(?,?,?,?,?,?,?)", icUid("cv"), owner, cap.id, Number(cap.version) + 1, icJson({...cap, status:"verified", evidence_json:icJson({...ev, layers:prev})}), icJson({layers:prev}), icJson({note:"四层通过后能力已验证"}));
      }
      result.capability_status = newStatus;
    }
  }
  return {ok:true, status, message:`测试运行完成：${status}` + (errorNote ? "；" + errorNote : "")};
}