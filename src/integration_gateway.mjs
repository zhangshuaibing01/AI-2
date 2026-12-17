import {icAll, icOne, icRun, icUid, icHash, icParse, icToday} from "./integration_core.mjs";

const activeGatewayCalls = new Map();

const jsonReply = (status, payload) => new Response(JSON.stringify(payload), {
  status,
  headers: {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"}
});

async function audit(db, owner, token, {tool = "", result, detail = ""}) {
  await icRun(db,
    "INSERT INTO ic_permission_audits(id,owner_id,permission_id,subject,action,object,result,detail) VALUES(?,?,?,?,?,?,?,?)",
    icUid("aud"), owner, token?.permission_id || "", token?.external_ai_name || "外部AI网关", "gateway_call",
    String(tool || "unknown").slice(0, 120), result, String(detail).slice(0, 500));
}

function scopeFilter(permission, args, customerField, storeField) {
  if (args.customer_id && permission.customer_id && String(args.customer_id) !== String(permission.customer_id)) return "客户范围超出授权";
  if (args.store_id && permission.store_id && permission.store_id !== "all" && String(args.store_id) !== String(permission.store_id)) return "店铺范围超出授权";
  if (permission.store_id && permission.store_id !== "all" && String(args.store_id || permission.store_id) !== String(permission.store_id)) return "店铺范围超出授权";
  return "";
}

async function callInternalTool(db, owner, permission, token, tool, args) {
  if (tool === "get_internal_products") {
    const params = [owner];
    let sql = `SELECT d.id,d.customer_id,d.store_key,d.store_name,d.asin,d.parent_asin,d.product_name
      FROM ic_discovered_products d JOIN ic_product_admissions a
        ON a.product_identity_id=d.product_identity_id AND a.owner_id=d.owner_id
      WHERE d.owner_id=? AND a.ops_enabled=1 AND a.identity_verified=1
        AND a.status NOT IN ('disabled','blocked','auth_invalid')`;
    if (permission.customer_id) { sql += " AND d.customer_id=?"; params.push(permission.customer_id); }
    if (permission.store_id && permission.store_id !== "all") { sql += " AND d.store_key=?"; params.push(permission.store_id); }
    sql += " ORDER BY d.asin,d.store_key LIMIT 200";
    const rows = await icAll(db, sql, ...params);
    return {products: rows};
  }
  if (tool === "get_active_plans") {
    const params = [owner];
    let sql = "SELECT id,customer_id,store_id,asin,sku,version,name,plan_type,summary,status,activated_at FROM operation_plans WHERE owner_id=? AND status='active'";
    if (permission.customer_id) { sql += " AND customer_id=?"; params.push(permission.customer_id); }
    if (permission.store_id && permission.store_id !== "all") { sql += " AND store_id=?"; params.push(permission.store_id); }
    sql += " ORDER BY updated_at DESC,id LIMIT 100";
    return {plans: await icAll(db, sql, ...params)};
  }
  if (tool === "get_task_exceptions") {
    const params = [owner];
    let sql = "SELECT id,title,status,priority,planned_day,customer_id,store_id,product_ref,executor FROM tasks WHERE owner_id=? AND (status IN ('pending','active') OR executor='human')";
    if (permission.customer_id) { sql += " AND customer_id=?"; params.push(permission.customer_id); }
    if (permission.store_id && permission.store_id !== "all") { sql += " AND store_id=?"; params.push(permission.store_id); }
    sql += " ORDER BY created_at DESC,id LIMIT 100";
    return {tasks: await icAll(db, sql, ...params)};
  }
  if (tool === "get_verified_knowledge") {
    return {knowledge: [], note: "P10 运营知识库尚未接入；仅在未来审核正式有效知识范围内返回。"};
  }
  if (tool === "calculate_metric") {
    const inputs = args.inputs && typeof args.inputs === "object" ? args.inputs : {};
    const nums = Object.entries(inputs).map(([k, v]) => [k, Number(v)]).filter(([, v]) => Number.isFinite(v));
    if (!nums.length) return {metric_id: String(args.metric_id || ""), expression: "无有效数值输入", value: null, note: "仅做确定性数值计算，不调用外部接口"};
    if ("a" in inputs && "b" in inputs) {
      const a = Number(inputs.a), b = Number(inputs.b);
      const op = String(args.operation || "add").toLowerCase();
      let value, expression;
      if (!Number.isFinite(a) || !Number.isFinite(b)) return {metric_id: String(args.metric_id || ""), expression: "输入不是有限数值", value: null};
      if (op === "sub" || op === "subtract") { value = a - b; expression = "a - b"; }
      else if (op === "mul" || op === "multiply") { value = a * b; expression = "a * b"; }
      else if (op === "div" || op === "divide") { value = b === 0 ? null : Math.round((a / b) * 1e6) / 1e6; expression = "a / b"; }
      else { value = a + b; expression = "a + b"; }
      return {tool: "calculate_metric", metric_id: String(args.metric_id || ""), expression, value, inputs: {a, b}};
    }
    const value = Math.round(nums.reduce((sum, [, v]) => sum + v, 0) * 1e6) / 1e6;
    return {tool: "calculate_metric", metric_id: String(args.metric_id || ""), expression: nums.map(([k]) => k).join(" + "), value, inputs: Object.fromEntries(nums)};
  }
  if (tool === "save_analysis_candidate") {
    const id = icUid("cand");
    const payload = args.candidate && typeof args.candidate === "object" ? args.candidate : (args.candidate ?? args);
    await icRun(db, "INSERT INTO ic_gateway_candidates(id,owner_id,kind,subject,customer_id,payload_json,status) VALUES(?,?, 'analysis',?,?,?,'pending_review')",
      id, owner, token.external_ai_name, permission.customer_id || "", JSON.stringify(payload).slice(0, 12000));
    return {candidate_id: id, status: "pending_review", note: "仅保存为 AI-2 内部分析候选，不触发任何外部操作；待人工审核。"};
  }
  if (tool === "create_task_candidate") {
    const title = String(args.title || args.candidate?.title || "").trim().slice(0, 180);
    if (!title) throw Object.assign(Error("缺少候选任务标题"), {status: 400});
    const id = icUid("cand");
    await icRun(db, "INSERT INTO ic_gateway_candidates(id,owner_id,kind,subject,customer_id,payload_json,status) VALUES(?,?, 'task',?,?,?,'pending_review')",
      id, owner, token.external_ai_name, permission.customer_id || "", JSON.stringify({title, detail: args.detail || "", candidate: args.candidate || {}}).slice(0, 12000));
    return {candidate_id: id, status: "pending_review", note: "仅创建内部任务候选，不执行外部动作，不自动写入正式待办。"};
  }
  if (tool === "get_review_status") {
    const id = String(args.candidate_id || "");
    const row = id ? await icOne(db, "SELECT id,kind,status,subject,created_at FROM ic_gateway_candidates WHERE owner_id=? AND id=?", owner, id) : null;
    if (!row) return {candidate_id: id, status: "not_found"};
    return {candidate_id: row.id, kind: row.kind, status: row.status, subject: row.subject, created_at: row.created_at};
  }
  if (tool === "p12_health_check") {
    return {service: "AI-2", status: "ok", note: "内部健康检查，不访问上游"};
  }
  throw Object.assign(Error("工具未实现或属于上游代理，AI-2 对外网关不转发上游请求"), {status: 403});
}

export async function handleExternalGateway(request, db) {
  if (request.method !== "POST") return jsonReply(405, {ok: false, error: "仅支持 POST JSON 调用"});
  const auth = request.headers.get("Authorization") || "";
  const match = auth.match(/^Bearer\s+(\S+)$/i);
  if (!match) return jsonReply(401, {ok: false, error: "缺少有效的独立外部 AI 令牌"});
  let body;
  try { body = await request.json(); } catch { return jsonReply(400, {ok: false, error: "请求体必须是 JSON"}); }
  const tokenHash = await icHash(match[1]);
  const token = await icOne(db, "SELECT * FROM ic_external_tokens WHERE token_hash=?", tokenHash);
  if (!token) return jsonReply(401, {ok: false, error: "令牌无效"});
  if (token.status !== "active") {
    if (token.owner_id) await audit(db, token.owner_id, token, {tool: body.tool, result: "denied", detail: "令牌已撤销/暂停，立即拒绝"});
    return jsonReply(401, {ok: false, error: "令牌已撤销或不可用"});
  }
  if (token.expires_at && String(token.expires_at) < icToday()) {
    await icRun(db, "UPDATE ic_external_tokens SET status='expired' WHERE id=? AND owner_id=?", token.id, token.owner_id);
    await audit(db, token.owner_id, token, {tool: body.tool, result: "denied", detail: "令牌已过期"});
    return jsonReply(401, {ok: false, error: "令牌已过期"});
  }
  const permission = await icOne(db, "SELECT * FROM ic_permissions WHERE owner_id=? AND id=? AND direction='external_to_ai2'", token.owner_id, token.permission_id);
  if (!permission || permission.status !== "active") {
    await audit(db, token.owner_id, token, {tool: body.tool, result: "denied", detail: "外部AI权限未生效或已撤销"});
    return jsonReply(401, {ok: false, error: "授权未生效、已暂停或已撤销"});
  }
  if (permission.expires_at && String(permission.expires_at) < icToday()) {
    await audit(db, token.owner_id, token, {tool: body.tool, result: "denied", detail: "权限已过有效期"});
    return jsonReply(401, {ok: false, error: "授权已过期"});
  }
  const tool = typeof body.tool === "string" ? body.tool.trim() : (typeof body.name === "string" ? body.name.trim() : "");
  const args = body.arguments && typeof body.arguments === "object" ? body.arguments : (body.params && typeof body.params === "object" ? body.params : {});
  if (!tool) return jsonReply(400, {ok: false, error: "缺少 tool 名称"});
  const allowed = (icParse(permission.tools_json, []) || []).map(String);
  const toolRow = await icOne(db, "SELECT * FROM ic_external_tools WHERE owner_id=? AND tool_key=? AND status='active' AND whitelist=1", token.owner_id, tool);
  if (!allowed.includes(tool) || !toolRow) {
    await audit(db, token.owner_id, token, {tool, result: "denied", detail: "工具不在独立白名单或未配置为对外内部工具"});
    return jsonReply(403, {ok: false, error: "工具未在白名单，或不是 AI-2 对外白名单内部工具；不代理上游接口"});
  }
  if (/(lingxing|erp_|amazon|sp_api|ads_api|upstream|proxy)/i.test(tool)) {
    await audit(db, token.owner_id, token, {tool, result: "denied", detail: "拒绝上游代理工具标识"});
    return jsonReply(403, {ok: false, error: "对外网关只提供 AI-2 自身业务工具，不代理上游"});
  }
  const scopeError = scopeFilter(permission, args, "customer_id", "store_id");
  if (scopeError) {
    await audit(db, token.owner_id, token, {tool, result: "denied", detail: scopeError});
    return jsonReply(403, {ok: false, error: scopeError});
  }
  if (Number(permission.rate_limit) > 0) {
    const recent = await icOne(db, "SELECT count(*) AS n FROM ic_permission_audits WHERE owner_id=? AND subject=? AND action='gateway_call' AND result='success' AND created_at>unixepoch()-60",
      token.owner_id, token.external_ai_name);
    if (Number(recent?.n || 0) >= Number(permission.rate_limit)) {
      await audit(db, token.owner_id, token, {tool, result: "denied", detail: "超过每分钟调用上限"});
      return jsonReply(429, {ok: false, error: "调用频率超过授权上限"});
    }
  }
  const concurrencyLimit = Number(permission.concurrency_limit || token.concurrency_limit || 0);
  const activeNow = Number(activeGatewayCalls.get(token.id) || 0);
  if (concurrencyLimit > 0 && activeNow >= concurrencyLimit) {
    await audit(db, token.owner_id, token, {tool, result: "denied", detail: "超过并发上限，立即拒绝"});
    return jsonReply(429, {ok: false, error: "并发调用超过授权上限"});
  }
  activeGatewayCalls.set(token.id, activeNow + 1);
  try {
    const result = await callInternalTool(db, token.owner_id, permission, token, tool, args);
    await icRun(db, "UPDATE ic_external_tokens SET rate_limit=rate_limit WHERE id=? AND owner_id=?", token.id, token.owner_id);
    await audit(db, token.owner_id, token, {tool, result: "success", detail: `客户范围 ${permission.customer_id || "全部"}；内部工具执行成功，无外部写`});
    return jsonReply(200, {ok: true, tool, result, external_write: false});
  } catch (error) {
    const status = error?.status || 500;
    await audit(db, token.owner_id, token, {tool, result: status === 400 ? "error" : "denied", detail: error?.message || "内部工具执行失败"});
    return jsonReply(status, {ok: false, error: error?.message || "内部工具执行失败"});
  } finally {
    const next = Number(activeGatewayCalls.get(token.id) || 1) - 1;
    if (next <= 0) activeGatewayCalls.delete(token.id); else activeGatewayCalls.set(token.id, next);
  }
}