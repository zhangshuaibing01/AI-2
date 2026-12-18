import {parentMarketScope} from "./p04_competitors.mjs";
import {allRows, oneRow, runDb, parseJson, fmtNum, fmtCurrency, fmtPct, fmtRatio, isDateStr, daysInclusive} from "./keywords_core.mjs";

export const PP_SCOPE_SQL = "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?";
export function ppScopeArgs(owner, scope) {
  return [owner, scope.connectionName || "", scope.customerId, scope.storeId, scope.marketplaceId || "ATVPDKIKX0DER", scope.asin, scope.sku];
}
export function ppScopeCols(owner, scope) {
  return {owner_id:owner, connection_name:scope.connectionName || "", customer_id:scope.customerId || "", store_id:scope.storeId || "", marketplace_id:scope.marketplaceId || "ATVPDKIKX0DER", asin:scope.asin || "", sku:scope.sku || ""};
}
export const ppUid = () => crypto.randomUUID();
export const ppToday = () => new Date().toISOString().slice(0, 10);
export function ppInsert(db, table, row) {
  const keys = Object.keys(row);
  return runDb(db, `INSERT INTO ${table}(${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`, ...keys.map(k => row[k]));
}
export function ppUpdate(db, table, id, owner, values) {
  const keys = Object.keys(values);
  return runDb(db, `UPDATE ${table} SET ${keys.map(k => k + "=?").join(",")} WHERE id=? AND owner_id=?`, ...keys.map(k => values[k]), id, owner);
}
export async function ppRecordHistory(db, owner, scope, {priceType, recordId, action, oldValue, newValue, reason, actor = "管理员"}) {
  await ppInsert(db, "pp_price_history", {id:ppUid(), ...ppScopeCols(owner, scope), price_type:priceType || "", record_id:recordId || "", action, old_value:String(oldValue ?? "").slice(0, 200), new_value:String(newValue ?? "").slice(0, 200), reason:String(reason || "").slice(0, 400), actor});
}
export async function ppRecordAiRun(db, owner, scope, run) {
  const id = ppUid();
  await ppInsert(db, "pp_ai_runs", {id, ...ppScopeCols(owner, scope), report_type:run.reportType, report_id:run.reportId || "", plan_id:run.planId || "", provider:String(run.provider || "").slice(0, 80), model_id:String(run.modelId || "").slice(0, 120), status:run.status || "success", error:String(run.error || "").slice(0, 800), prompt_summary:String(run.promptSummary || "").slice(0, 300), input_json:JSON.stringify(run.input || {}).slice(0, 30000), output_json:JSON.stringify(run.output || {}).slice(0, 50000), latency_ms:Number(run.latencyMs || 0)});
  return id;
}
export async function ppCreateTask(db, owner, scope, product, customerName, {id = "", title, instructions, priority = 2, plannedDay = "", analysis = null, relation = "execute"}) {
  const taskId = id || ppUid();
  const existing = await oneRow(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", taskId, owner);
  if (existing) return {id:taskId, existed:true};
  const day = isDateStr(plannedDay) ? plannedDay : ppToday();
  const p = Number(priority) >= 1 && Number(priority) <= 3 ? Number(priority) : 2;
  await runDb(db, "INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json) VALUES(?,?,?,?,?,?,'pending',?,?,?,?,?,?,?)",
    taskId, owner, String(title).slice(0, 240), String(instructions).slice(0, 4000), p, day,
    scope.customerId || "", String(customerName || "").slice(0, 120), String(product?.storeId || scope.storeId || ""), String(product?.storeName || "").slice(0, 160),
    [product?.storeId || scope.storeId || "", product?.asin || scope.asin || "", product?.sku || scope.sku || ""].join("|"), "human", JSON.stringify(analysis || {}));
  await runDb(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", ppUid(), owner, taskId, "created", "P06 价格与利润", "由 P06 创建的人工待办（不自动执行外部改价/改活动）");
  return {id:taskId, existed:false};
}

export const PRICE_TYPE_LABELS = {
  actual:"实际售价", planned:"计划价", daily:"日常价", reference:"参考价", historical_low:"历史最低价", promo_submitted:"活动申报价", promo_actual:"实际活动价", net_sale:"净成交价", buybox:"Buy Box 报价", breakeven:"盈亏平衡价", target_profit:"目标利润价"
};
export const PRICE_TYPES = Object.keys(PRICE_TYPE_LABELS);
export const REPORT_TYPE_LABELS = {price_profit_analysis:"价格与利润综合判断", plan_scenarios:"价格计划多情景推演"};
export const PLAN_STATUS_LABELS = {draft:"草稿", calculating:"推演中", pending_review:"待审核", approved:"已生效", rejected:"已驳回", archived:"历史版本"};
export const ALERT_STATUS_LABELS = {new:"待处理", pending_confirm:"待核实", in_progress:"处理中", observing:"继续观察", resolved:"已处理"};
export const ALERT_TYPE_LABELS = {
  price_deviation:"价格偏差/冲突", price_conflict:"价格类型冲突", promo_price:"参考价/活动冲突", competition_price:"竞争价格变化",
  price_effect:"价格效果", profit_loss:"亏损/利润风险", cost_change:"成本变化", ad_cost:"广告成本/边际", ad_rank:"广告排名",
  inventory_conflict:"库存与活动冲突", data_missing:"数据异常/缺失", pending_review:"待审核", effect_review:"待复核"
};
export const CALC_TYPE_LABELS = {forward:"正向单件/固定费测算", reverse:"反向销量/目标成本", scenario:"多情景比较"};

const pad2 = n => String(n).padStart(2, "0");
const dateStr = dt => `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
const addDays = (value, days) => { const [y, m, d] = value.split("-").map(Number); return dateStr(new Date(Date.UTC(y, m - 1, d + days))); };
export function normalizePpPeriod(searchParams, now = new Date()) {
  const nowMonth = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}`;
  if (searchParams.get("period_mode") === "custom") {
    const ps = searchParams.get("ps") || "", pe = searchParams.get("pe") || "";
    if (isDateStr(ps) && isDateStr(pe) && ps <= pe) {
      const len = daysInclusive(ps, pe), prevEnd = addDays(ps, -1), prevStart = addDays(prevEnd, -(len - 1));
      return {mode:"custom", start:ps, end:pe, previousStart:prevStart, previousEnd:prevEnd, month:"", label:`${ps} 至 ${pe}`, previousLabel:`${prevStart} 至 ${prevEnd}`};
    }
  }
  let month = searchParams.get("month") || nowMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) month = nowMonth;
  let [y, m] = month.split("-").map(Number);
  if (m < 1 || m > 12) { month = nowMonth; [y, m] = month.split("-").map(Number); }
  const start = `${month}-01`, end = dateStr(new Date(Date.UTC(y, m, 0)));
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const prevStart = `${prev.getUTCFullYear()}-${pad2(prev.getUTCMonth() + 1)}-01`;
  const prevEnd = dateStr(new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 0)));
  return {mode:"month", month, start, end, previousStart:prevStart, previousEnd:prevEnd, label:month, previousLabel:prevStart.slice(0, 7)};
}
export function ppPeriodParams(period) {
  return period.mode === "custom" ? {period_mode:"custom", ps:period.start, pe:period.end} : {period_mode:"month", month:period.month};
}
export function ppNumber(form, name, label, opts = {}) {
  const raw = String(form?.get?.(name) ?? "").trim();
  if (!raw) return opts.required ? {ok:false, error:`${label}不能为空。`} : {ok:true, value:null};
  const n = Number(raw);
  if (!Number.isFinite(n)) return {ok:false, error:`${label}必须为数字。`};
  if (opts.integer && !Number.isInteger(n)) return {ok:false, error:`${label}必须为整数。`};
  if (opts.min !== undefined && n < opts.min) return {ok:false, error:`${label}不能小于 ${opts.min}。`};
  if (opts.max !== undefined && n > opts.max) return {ok:false, error:`${label}不能大于 ${opts.max}。`};
  return {ok:true, value:n};
}
export function ppTrim(form, name, max = 500) { return String(form?.get?.(name) ?? "").trim().slice(0, max); }
export const safeDiv = (a, b) => (a === null || a === undefined || b === null || b === undefined || !Number.isFinite(Number(a)) || !Number.isFinite(Number(b)) || Number(b) === 0) ? null : Number(a) / Number(b);
export const round2 = v => v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100;
export const round4 = v => v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 10000) / 10000;
export function sumNum(rows, field) {
  const vals = rows.map(r => r[field]).filter(v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v))).map(Number);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
}
export function sumNumInfo(rows, field) {
  const known = rows.filter(r => r[field] !== null && r[field] !== undefined && r[field] !== "" && Number.isFinite(Number(r[field])));
  return {value:known.length ? known.reduce((a, r) => a + Number(r[field]), 0) : null, known:known.length, total:rows.length, partial:known.length > 0 && known.length < rows.length};
}

export async function loadPpData(db, owner, scope, period) {
  const args = ppScopeArgs(owner, scope);
  const parentScope=parentMarketScope(scope,{parentAsin:scope.parentAsin});
  const oldMarketScope=parentScope.sku!==scope.sku?await oneRow(db,"SELECT id FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND monitor_status!='removed' LIMIT 1",...args):null;
  const marketArgs=ppScopeArgs(owner,oldMarketScope?scope:parentScope);
  const sc = PP_SCOPE_SQL;
  const [
    records, history, daily, costVersions, activities, refPlans, simulations, plans, planItems, planReviews, taskLinks,
    reports, runs, alerts, alertEvents, reviews, competitors, marketObs, p05Campaigns, p05Daily, p05Placements, p05Ranks, p03Plans, p03Goals, tasks
  ] = await Promise.all([
    allRows(db, `SELECT * FROM pp_price_records WHERE ${sc} ORDER BY effective_date DESC, created_at DESC`, ...args),
    allRows(db, `SELECT * FROM pp_price_history WHERE ${sc} ORDER BY created_at DESC LIMIT 200`, ...args),
    allRows(db, `SELECT * FROM pp_business_daily WHERE ${sc} ORDER BY stat_date`, ...args),
    allRows(db, `SELECT * FROM pp_cost_versions WHERE ${sc} ORDER BY version DESC`, ...args),
    allRows(db, `SELECT * FROM pp_promo_activities WHERE ${sc} ORDER BY start_date DESC, created_at DESC`, ...args),
    allRows(db, `SELECT * FROM pp_ref_price_plans WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM pp_price_simulations WHERE ${sc} ORDER BY created_at DESC LIMIT 100`, ...args),
    allRows(db, `SELECT * FROM pp_price_plans WHERE ${sc} ORDER BY created_at DESC, version DESC`, ...args),
    allRows(db, `SELECT * FROM pp_price_plan_items WHERE ${sc} ORDER BY plan_id, sort_order, id`, ...args),
    allRows(db, `SELECT * FROM pp_price_plan_reviews WHERE owner_id=? ORDER BY created_at DESC`, owner),
    allRows(db, `SELECT * FROM pp_price_plan_task_links WHERE owner_id=? ORDER BY created_at DESC`, owner),
    allRows(db, `SELECT * FROM pp_ai_reports WHERE ${sc} ORDER BY created_at DESC LIMIT 60`, ...args),
    allRows(db, `SELECT * FROM pp_ai_runs WHERE ${sc} ORDER BY created_at DESC LIMIT 60`, ...args),
    allRows(db, `SELECT * FROM pp_alerts WHERE ${sc} ORDER BY created_at DESC, id DESC`, ...args),
    allRows(db, `SELECT * FROM pp_alert_events WHERE owner_id=? ORDER BY created_at DESC LIMIT 300`, owner),
    allRows(db, `SELECT * FROM pp_execution_reviews WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND monitor_status!='removed' ORDER BY watch_level DESC, created_at`, ...marketArgs),
    allRows(db, `SELECT * FROM market_metric_observations WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND metric='price' ORDER BY observed_at DESC, created_at DESC`, ...marketArgs),
    allRows(db, `SELECT * FROM kw_campaigns WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM kw_ad_daily_metrics WHERE ${sc} ORDER BY stat_date DESC`, ...args),
    allRows(db, `SELECT * FROM kw_ad_placements WHERE ${sc} ORDER BY period_end DESC`, ...args),
    allRows(db, `SELECT * FROM kw_rank_observations WHERE ${sc} ORDER BY observed_date DESC LIMIT 300`, ...args),
    allRows(db, `SELECT * FROM operation_plans WHERE ${sc} ORDER BY version DESC LIMIT 30`, ...args),
    allRows(db, `SELECT * FROM operation_goals WHERE ${sc} ORDER BY version DESC LIMIT 30`, ...args),
    allRows(db, `SELECT * FROM tasks WHERE owner_id=? ORDER BY created_at DESC LIMIT 120`, owner)
  ]);
  const planIds = new Set(plans.map(p => p.id));
  return {
    records, history, daily, costVersions, activities, refPlans, simulations, plans, planItems,
    planReviews: planReviews.filter(r => planIds.has(r.plan_id)), taskLinks: taskLinks.filter(r => planIds.has(r.plan_id)),
    reports, runs, alerts, alertEvents: alertEvents.filter(e => alerts.some(a => a.id === e.alert_id)), reviews,
    competitors, marketObs, p05Campaigns, p05Daily, p05Placements, p05Ranks, p03Plans, p03Goals,
    relatedTasks: tasks.filter(t => { const ref = String(t.product_ref || ""); return ref === [scope.storeId, scope.asin, scope.sku].join("|") || (!ref && t.customer_id === scope.customerId); })
  };
}

export function latestPriceRecord(records, type = "actual", onOrBefore = "") {
  return (records || []).find(r => r.price_type === type && r.status !== "archived" && (!onOrBefore || r.effective_date <= onOrBefore)) || null;
}
export function activeCostVersion(costVersions, onOrBefore = "") {
  const valid = (costVersions || []).filter(v => v.status === "active" && (!onOrBefore || v.effective_date <= onOrBefore));
  return valid.sort((a, b) => Number(b.version) - Number(a.version) || String(b.effective_date).localeCompare(String(a.effective_date)))[0] || null;
}
export function competitorPricing(data, period, caliber = "sale") {
  const active = (data.competitors || []).filter(c => c.monitor_status !== "removed");
  const activeIds = new Set(active.map(c => c.id));
  const inPeriod = (data.marketObs || []).filter(o => o.subject_type === "competitor" && o.metric === "price" && activeIds.has(o.competitor_id) && String(o.observed_at).slice(0, 10) >= period.start && String(o.observed_at).slice(0, 10) <= period.end);
  const latestByComp = new Map();
  for (const o of inPeriod) {
    const prev = latestByComp.get(o.competitor_id);
    if (!prev || String(o.observed_at).localeCompare(String(prev.observed_at)) > 0 || (String(o.observed_at) === String(prev.observed_at) && Number(o.created_at) > Number(prev.created_at))) latestByComp.set(o.competitor_id, o);
  }
  const valid = [], excluded = [];
  for (const c of active) {
    const obs = latestByComp.get(c.id);
    if (!obs) { excluded.push({competitor:c, reason:"所选周期无有效价格观察"}); continue; }
    const obsCaliber = String(obs.price_type || "").trim().toLowerCase();
    if (obsCaliber && obsCaliber !== String(caliber || "sale").toLowerCase()) { excluded.push({competitor:c, observation:obs, reason:`口径不同（${obsCaliber} ≠ ${caliber || "sale"}）`}); continue; }
    if (!Number.isFinite(Number(obs.value)) || Number(obs.value) <= 0) { excluded.push({competitor:c, observation:obs, reason:"价格无效"}); continue; }
    valid.push({competitor:c, observation:obs, price:Number(obs.value)});
  }
  const avg = valid.length ? valid.reduce((a, v) => a + v.price, 0) / valid.length : null;
  const prices = valid.map(v => v.price).sort((a, b) => a - b);
  return {activeCount:active.length, valid, excluded, average:avg, min:prices[0] ?? null, max:prices[prices.length - 1] ?? null, coverage:active.length ? valid.length / active.length : null, caliber:caliber || "sale"};
}
export function ownPriceInfo(data, period) {
  const rec = (data.records || []).find(r => r.price_type === "actual" && r.status !== "archived" && r.effective_date <= period.end);
  if (rec && Number.isFinite(Number(rec.amount))) return {price:Number(rec.amount), source:`价格记录：${rec.source || "人工核实"}（${rec.effective_date}）`, record:rec, caliber:rec.caliber || "sale", currency:rec.currency || "USD"};
  const daily = (data.daily || []).filter(r => r.stat_date >= period.start && r.stat_date <= period.end && r.sale_price !== null && r.sale_price !== undefined);
  if (daily.length) { const last = daily[daily.length - 1]; return {price:Number(last.sale_price), source:`经营日报：${last.stat_date}`, record:null, caliber:"sale", currency:"USD"}; }
  const selfObs = (data.marketObs || []).filter(o => o.subject_type === "self" && o.metric === "price" && String(o.observed_at).slice(0, 10) >= period.start && String(o.observed_at).slice(0, 10) <= period.end)
    .sort((a, b) => String(b.observed_at).localeCompare(String(a.observed_at)))[0];
  if (selfObs && Number.isFinite(Number(selfObs.value))) return {price:Number(selfObs.value), source:`P04 自身价格观察：${String(selfObs.observed_at).slice(0, 10)}`, record:null, caliber:selfObs.price_type || "sale", currency:selfObs.currency || "USD"};
  return {price:null, source:"缺失：尚未录入实际售价", record:null, caliber:"sale", currency:"USD"};
}

export function enrichDailyRows(data, period, costVersion = null) {
  const cv = costVersion || activeCostVersion(data.costVersions, period.end);
  return (data.daily || []).filter(r => r.stat_date >= period.start && r.stat_date <= period.end).map(row => {
    const units = row.units === null || row.units === undefined ? null : Number(row.units);
    const salePrice = row.sale_price === null || row.sale_price === undefined ? null : Number(row.sale_price);
    const gross = salePrice !== null && units !== null ? salePrice * units : null;
    const promoDiscount = row.promo_discount === null || row.promo_discount === undefined ? 0 : Number(row.promo_discount);
    const refund = row.refund_amount === null || row.refund_amount === undefined ? 0 : Number(row.refund_amount);
    const R = gross !== null ? gross - promoDiscount - refund : null;
    const cogsUnit = row.cogs_unit !== null && row.cogs_unit !== undefined ? Number(row.cogs_unit) : (cv ? Number(cv.cogs_unit) : null);
    const cogsTotal = cogsUnit !== null && units !== null ? cogsUnit * units : null;
    const referral = row.referral_fee !== null && row.referral_fee !== undefined ? Number(row.referral_fee) : (cv && salePrice !== null && units !== null ? salePrice * units * Number(cv.referral_fee_rate || 0) : null);
    const fulfillment = row.fulfillment_fee !== null && row.fulfillment_fee !== undefined ? Number(row.fulfillment_fee) : (cv && units !== null ? Number(cv.fulfillment_fee || 0) * units : null);
    const otherUnit = row.other_unit_cost !== null && row.other_unit_cost !== undefined ? Number(row.other_unit_cost) : (cv ? Number(cv.other_unit_cost || 0) : null);
    const otherTotal = otherUnit !== null && units !== null ? otherUnit * units : null;
    const extra = row.extra_cost === null || row.extra_cost === undefined ? 0 : Number(row.extra_cost);
    const C = cogsTotal !== null && referral !== null && fulfillment !== null && otherTotal !== null ? cogsTotal + referral + fulfillment + otherTotal + extra : null;
    const A = row.ad_spend === null || row.ad_spend === undefined ? null : Number(row.ad_spend);
    const preAd = R !== null && C !== null ? R - C : null;
    const contribution = preAd !== null && A !== null ? preAd - A : null;
    const unitContribution = contribution !== null && units !== null && units > 0 ? contribution / units : null;
    return {...row, _calc:{units, salePrice, gross, R, C, A, preAd, contribution, unitContribution, cogsTotal, referral, fulfillment, otherTotal, extra, adOrders:row.ad_orders ?? null, adClicks:row.ad_clicks ?? null, adImpressions:row.ad_impressions ?? null, adSales:row.ad_sales ?? null}};
  });
}
export function aggregateProfit(rows) {
  const calc = (rows || []).map(r => r._calc || {});
  const R = sumNumInfo(calc, "R"), C = sumNumInfo(calc, "C"), A = sumNumInfo(calc, "A");
  const preAd = sumNumInfo(calc, "preAd"), contribution = sumNumInfo(calc, "contribution");
  const units = sumNumInfo(calc, "units"), orders = sumNum((rows || []), "orders"), sessions = sumNum((rows || []), "sessions");
  const adOrders = sumNum(calc, "adOrders"), adClicks = sumNum(calc, "adClicks"), adImpressions = sumNum(calc, "adImpressions"), adSales = sumNum(calc, "adSales");
  const hasRows = rows.length > 0;
  const rate = contribution.value !== null && R.value !== null ? safeDiv(contribution.value, R.value) : null;
  const adCostTotal = A.value;
  return {
    hasRows, rowsCount:rows.length, R:R.value, C:C.value, A:adCostTotal, preAd:preAd.value, contribution:contribution.value,
    partialR:R.partial || (hasRows && R.value === null), partialC:C.partial || (hasRows && C.value === null), partialA:A.partial || (hasRows && A.value === null),
    contributionRate:rate, units:units.value, orders, sessions,
    conversion:safeDiv(orders, sessions), adOrders, adClicks, adImpressions, adSales,
    unitContribution:contribution.value !== null && units.value !== null && units.value > 0 ? contribution.value / units.value : null,
    orderContribution:contribution.value !== null && orders !== null && orders > 0 ? contribution.value / orders : null,
    cpa:safeDiv(adCostTotal, adOrders),
    blendedAdCost:safeDiv(adCostTotal, orders),
    unitAdCost:safeDiv(adCostTotal, units.value),
    cpc:safeDiv(adCostTotal, adClicks),
    ctr:safeDiv(adClicks, adImpressions),
    cvr:safeDiv(adOrders, adClicks),
    erpProfit:sumNum((rows || []), "erp_profit")
  };
}
export function adMetricsFrom(sub, metrics = {}) {
  const cpa = safeDiv(sub, metrics.adOrders);
  const cpc = safeDiv(sub, metrics.adClicks);
  const cvr = safeDiv(metrics.adOrders, metrics.adClicks);
  return {
    cpa, blendedAdCost:safeDiv(sub, metrics.orders), unitAdCost:safeDiv(sub, metrics.units),
    cpc, ctr:safeDiv(metrics.adClicks, metrics.adImpressions), cvr,
    estCpa:safeDiv(cpc, cvr), estClicks:safeDiv(sub, cpc), estAdOrders:cpc !== null && cvr !== null && sub !== null ? sub * cvr / cpc : null
  };
}

export function calcForward(input) {
  const P = input.price, f = input.feeRate ?? 0.15, c = input.unitCost, a = input.unitAdCost ?? (input.adBudget !== null && input.adBudget !== undefined && input.units ? input.adBudget / input.units : null);
  const Q = input.units, F = input.fixedCost || 0, A = input.adBudget, m = input.targetMargin;
  const notes = [];
  if (P === null || P === undefined || P <= 0) notes.push("售价缺失或非正数。");
  if (c === null || c === undefined) notes.push("单件非广告成本缺失。");
  if (f < 0 || f >= 1) notes.push("平台费率需在 0~1 之间。");
  const u = P != null && c != null && a != null && f != null ? P * (1 - f) - c - a : null;
  const b = P != null && c != null && f != null ? P * (1 - f) - c : null;
  const cycle = u !== null && Q != null && Q >= 0 ? Q * u - F : null;
  const cycleFixed = b !== null && Q != null && Q >= 0 && A != null ? Q * b - A - F : null;
  const fixedPerUnit = Q && Q > 0 ? F / Q : 0;
  const breakeven = P != null && c != null && a != null && f != null && f < 1 && (Q === null || Q > 0) ? (c + a + fixedPerUnit) / (1 - f) : null;
  const targetPrice = m != null && f != null && c != null && a != null && (1 - f - m) > 0 && (Q === null || Q > 0) ? (c + a + fixedPerUnit) / (1 - f - m) : null;
  if (m != null && f != null && (1 - f - m) <= 0) notes.push("目标利润率与平台费率之和≥100%，目标利润价不可行。");
  const maxAdUnit = P != null && c != null && m != null && f != null ? P * (1 - f - m) - c - (Q ? fixedPerUnit : 0) : null;
  const marginRate = P != null && P > 0 && u != null ? u / P : null;
  return {input, unitContribution:u, grossBeforeAd:b, cycleContribution:cycle, fixedModelCycleContribution:cycleFixed, breakevenPrice:breakeven, targetPrice, maxUnitAdCost:maxAdUnit, unitMarginRate:marginRate, fixedPerUnit, notes, feasible:u !== null && u > 0 && (cycle === null || cycle >= 0)};
}
export function calcReverse(input) {
  const T = input.targetProfit ?? 0, F = input.fixedCost || 0, P = input.price, f = input.feeRate ?? 0.15, c = input.unitCost;
  const cpc = input.cpc, cvr = input.cvr, share = input.adOrderShare ?? 0.5, A = input.adBudget;
  const profile = safeDiv(cpc, cvr);
  const a = input.unitAdCost ?? (profile !== null ? profile * share : null);
  const u = P != null && c != null && a != null && f != null ? P * (1 - f) - c - a : null;
  const b = P != null && c != null && f != null ? P * (1 - f) - c : null;
  const requiredUnits = u !== null && u > 0 ? Math.max(0, Math.ceil((T + F) / u)) : (T + F <= 0 ? 0 : null);
  const requiredUnitsFixed = input.adBudget != null ? (b !== null && b > 0 ? Math.max(0, Math.ceil((T + A + F) / b)) : (T + A + F <= 0 ? 0 : null)) : null;
  const baseUnits = input.baseUnits;
  const deltaUnits = requiredUnits !== null && baseUnits !== null ? requiredUnits - baseUnits : null;
  const increasePct = deltaUnits !== null && baseUnits > 0 ? deltaUnits / baseUnits : null;
  const Quse = requiredUnits ?? baseUnits;
  const fixedPerUnit = Quse && Quse > 0 ? F / Quse : 0;
  const breakeven = P != null && c != null && a != null && f != null && f < 1 ? (c + a + fixedPerUnit) / (1 - f) : null;
  const m = input.targetMargin;
  const targetPrice = m != null && P != null && f != null && c != null && a != null && (1 - f - m) > 0 ? (c + a + fixedPerUnit) / (1 - f - m) : null;
  const maxAdUnit = P != null && f != null && c != null && m != null ? P * (1 - f - m) - c - fixedPerUnit : null;
  const notes = [];
  if (P === null || P === undefined) notes.push("售价缺失。");
  if (c === null || c === undefined) notes.push("单件非广告成本缺失。");
  if (u !== null && u <= 0) notes.push("单件贡献≤0，反向目标销量不可行。");
  if (baseUnits === 0) notes.push("原销量为 0，百分比不可计算。");
  return {input, unitAdCost:a, profileCpa:profile, unitContribution:u, requiredUnits, requiredUnitsFixed, deltaUnits, increasePct, breakevenPrice:breakeven, targetPrice, maxUnitAdCost:maxAdUnit, feasible:u !== null && u > 0, notes};
}
export function calcAdMarginal(input) {
  const b = input.unitContributionBeforeAd, cpc = input.cpc, cvr = input.cvr, spend = input.spend;
  const cpa = safeDiv(cpc, cvr), adOrders = cpa ? spend / cpa : null;
  const perOrder = b != null && cpa != null ? b - cpa : null;
  const breakevenCpc = b != null && cvr != null ? b * cvr : null;
  const steps = Array.isArray(input.steps) ? input.steps : [];
  let prevUnits = input.baseUnits ?? null, prevContribution = input.baseContribution ?? null;
  const evaluated = steps.map((s, idx) => {
    const incProfit = s.contribution != null && prevContribution != null ? s.contribution - prevContribution : null;
    const incUnits = s.units != null && prevUnits != null ? s.units - prevUnits : null;
    const ratio = incProfit !== null && incUnits && incUnits > 0 ? incProfit / incUnits : null;
    const row = {...s, index:idx + 1, incrementalProfit:incProfit, incrementalUnits:incUnits, incrementalUnitProfit:ratio};
    if (s.contribution != null) prevContribution = s.contribution;
    if (s.units != null) prevUnits = s.units;
    return row;
  });
  return {cpa, adOrders, breakevenCpc, contributionPerAdOrder:perOrder, steps:evaluated};
}
