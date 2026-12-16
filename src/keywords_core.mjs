export const SCOPE_SQL = "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?";
export function scopeArgs(owner, scope) {
  return [owner, scope.connectionName || "", scope.customerId, scope.storeId, scope.marketplaceId || "ATVPDKIKX0DER", scope.asin, scope.sku];
}
export const selfArgs = scopeArgs;
export async function allRows(db, sql, ...args) {
  return (await db.prepare(sql).bind(...args).all()).results || [];
}
export async function oneRow(db, sql, ...args) {
  return (await db.prepare(sql).bind(...args).first()) || null;
}
export async function runDb(db, sql, ...args) {
  return await db.prepare(sql).bind(...args).run();
}
export function trimField(form, name, max = 500) {
  return String(form?.get?.(name) ?? "").trim().slice(0, max);
}
export function productLabel(product) {
  return product?.manualName || product?.localName || product?.title || product?.asin || "当前产品";
}
export function productRef(product) {
  return [product?.storeId || "", product?.asin || "", product?.sku || ""].join("|");
}
export function normalizeKeyword(value) {
  return String(value || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9\u4e00-\u9fff\s-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
}
export function parseTags(value, max = 12) {
  const raw = String(value || "").split(/[,，;；\n]+/).map(item => item.trim().slice(0, 40)).filter(Boolean);
  return Array.from(new Set(raw)).slice(0, max);
}
export function parseJson(value, fallback) {
  try { const parsed = JSON.parse(value || ""); return parsed ?? fallback; } catch { return fallback; }
}
export function isDateStr(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const dt = new Date(String(value) + "T00:00:00Z");
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === value;
}
const pad2 = n => String(n).padStart(2, "0");
const dateStr = dt => `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
const addDays = (value, days) => { const [y, m, d] = value.split("-").map(Number); return dateStr(new Date(Date.UTC(y, m - 1, d + days))); };
export function daysInclusive(start, end) {
  return Math.max(1, Math.round((Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000) + 1);
}
export function normalizeKwPeriod(searchParams, now = new Date()) {
  const nowMonth = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}`;
  if (searchParams.get("period_mode") === "custom") {
    const ps = searchParams.get("ps") || "", pe = searchParams.get("pe") || "";
    if (isDateStr(ps) && isDateStr(pe) && ps <= pe) {
      const len = daysInclusive(ps, pe);
      const prevEnd = addDays(ps, -1), prevStart = addDays(prevEnd, -(len - 1));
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
export function periodParams(period) {
  return period.mode === "custom" ? {period_mode:"custom", ps:period.start, pe:period.end} : {period_mode:"month", month:period.month};
}
export function parseNumberField(value, label, {required = false, min = null, max = null, integer = false} = {}) {
  const raw = String(value ?? "").trim();
  if (!raw) return required ? {ok:false, error:`${label}不能为空。`} : {ok:true, value:null};
  const n = Number(raw);
  if (!Number.isFinite(n)) return {ok:false, error:`${label}必须为数字。`};
  if (integer && !Number.isInteger(n)) return {ok:false, error:`${label}必须为整数。`};
  if (min !== null && n < min) return {ok:false, error:`${label}不能小于 ${min}。`};
  if (max !== null && n > max) return {ok:false, error:`${label}不能大于 ${max}。`};
  return {ok:true, value:n};
}
export function fmtNum(value, digits = 2) {
  if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  if (Number.isInteger(n)) return n.toLocaleString("en-US");
  return n.toLocaleString("en-US", {maximumFractionDigits:digits});
}
export function fmtCurrency(value, currency = "USD") {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return `${currency || "USD"} ${fmtNum(value, 2)}`;
}
export function fmtPct(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return `${(Number(value) * 100).toFixed(2)}%`;
}
export function fmtRatio(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return Number(value).toFixed(2);
}
function sumField(rows, field) {
  const vals = rows.map(row => row[field]).filter(v => v !== null && v !== undefined && v !== "");
  if (!vals.length) return null;
  return vals.reduce((acc, v) => acc + Number(v), 0);
}
function pairMetric(rows, numField, denField) {
  const valid = rows.filter(row => row[numField] !== null && row[numField] !== undefined && row[denField] !== null && row[denField] !== undefined);
  if (!valid.length) return {numerator:null, denominator:null, value:null, valid:0, partial:false, zeroDenom:false};
  const numerator = sumField(valid, numField), denominator = sumField(valid, denField);
  return {numerator, denominator, value:denominator > 0 ? numerator / denominator : null, valid:valid.length, partial:valid.length < rows.length, zeroDenom:denominator === 0};
}
export function aggregateMetrics(rows) {
  const safeRows = Array.isArray(rows) ? rows : [];
  if (!safeRows.length) {
    return {hasData:false, rowCount:0, partial:false, impressions:null, clicks:null, cost:null, orders:null, sales:null, ctr:null, cpc:null, cvr:null, cpa:null, acos:null, roas:null, pairs:{}, currency:"USD"};
  }
  const impressions = sumField(safeRows, "impressions"), clicks = sumField(safeRows, "clicks"), cost = sumField(safeRows, "cost");
  const orders = sumField(safeRows, "attributed_orders"), sales = sumField(safeRows, "ad_sales");
  const ctrP = pairMetric(safeRows, "clicks", "impressions");
  const cpcP = pairMetric(safeRows, "cost", "clicks");
  const cvrP = pairMetric(safeRows, "attributed_orders", "clicks");
  const cpaP = pairMetric(safeRows, "cost", "attributed_orders");
  const acosP = pairMetric(safeRows, "cost", "ad_sales");
  const roasP = pairMetric(safeRows, "ad_sales", "cost");
  const partial = ["impressions","clicks","cost","attributed_orders","ad_sales"].some(field => safeRows.some(row => row[field] === null || row[field] === undefined));
  return {
    hasData:true, rowCount:safeRows.length, partial, impressions, clicks, cost, orders, sales,
    ctr:ctrP.value, cpc:cpcP.value, cvr:cvrP.value, cpa:cpaP.value, acos:acosP.value, roas:roasP.value,
    pairs:{ctr:ctrP, cpc:cpcP, cvr:cvrP, cpa:cpaP, acos:acosP, roas:roasP},
    currency:safeRows.find(row => row.currency)?.currency || "USD"
  };
}
export function aggregateTermRows(rows) {
  const safe = Array.isArray(rows) ? rows : [];
  if (!safe.length) return {...aggregateMetrics([]), hasData:false};
  return aggregateMetrics(safe.map(row => ({
    impressions:row.impressions, clicks:row.clicks, cost:row.cost, attributed_orders:row.attributed_orders, ad_sales:row.ad_sales, currency:row.currency
  })));
}
export function inPeriod(date, period) {
  return Boolean(date) && date >= period.start && date <= period.end;
}
export function latestRankObservation(rankObs, keywordId, period = null) {
  const rows = (rankObs || []).filter(row => row.keyword_id === keywordId && (!period || inPeriod(row.observed_date, period)));
  rows.sort((a, b) => String(b.observed_date).localeCompare(String(a.observed_date)) || Number(b.created_at || 0) - Number(a.created_at || 0) || String(b.id).localeCompare(String(a.id)));
  return rows[0] || null;
}
export function observationByDate(rankObs, keywordId, period) {
  const byDate = new Map();
  const rows = (rankObs || []).filter(row => row.keyword_id === keywordId && inPeriod(row.observed_date, period));
  rows.sort((a, b) => String(a.observed_date).localeCompare(String(b.observed_date)) || Number(a.created_at || 0) - Number(b.created_at || 0) || String(a.id).localeCompare(String(b.id)));
  for (const row of rows) byDate.set(row.observed_date, row);
  return byDate;
}
export function activePromoPlans(data) {
  return (data.plans || []).filter(plan => plan.status === "active");
}
export function keywordTarget(kw, activePlans = []) {
  const plan = activePlans.find(p => p.primary_keyword_id === kw.id) || activePlans.find(p => parseJson(p.keyword_ids_json, []).includes(kw.id));
  return {
    natural:plan?.goal_natural_rank ?? kw.target_natural_rank ?? null,
    ad:plan?.goal_ad_rank ?? kw.target_ad_rank ?? null,
    source:plan ? `生效推广计划 v${plan.version}` : (kw.target_natural_rank || kw.target_ad_rank ? "关键词目标" : "未设目标"),
    plan
  };
}
export function targetStatus(kw, rankObs, activePlans, period) {
  const target = keywordTarget(kw, activePlans);
  const latest = latestRankObservation(rankObs, kw.id, period);
  let status = "missing", achieved = false, stable = false, consecutive = 0, reason = "所选周期无排名观察（缺失，不代表 0）";
  if (target.natural) {
    if (!latest) status = "missing";
    else if (latest.natural_status === "ranked" && latest.natural_rank) {
      achieved = Number(latest.natural_rank) <= Number(target.natural);
      status = achieved ? "achieved" : "not_achieved";
      reason = `最新自然排名 #${latest.natural_rank}，目标 Top ${target.natural}`;
    } else if (latest.natural_status === "not_ranked") {
      status = "not_achieved"; reason = "最新观察为未上榜，目标未达成"; achieved = false;
    } else {
      status = "missing"; reason = latest.natural_status === "missing" ? "最新观察标记数据缺失" : "最新观察未观测自然排名";
    }
    if (status !== "missing") {
      const sorted = (rankObs || []).filter(row => row.keyword_id === kw.id && row.observed_date <= period.end).sort((a, b) => String(b.observed_date).localeCompare(String(a.observed_date)) || Number(b.created_at || 0) - Number(a.created_at || 0));
      for (const row of sorted) {
        if (row.natural_status === "ranked" && row.natural_rank && Number(row.natural_rank) <= Number(target.natural)) consecutive += 1;
        else break;
      }
      stable = consecutive >= 2 && status === "achieved";
    }
  } else {
    reason = "未设置自然排名目标";
  }
  return {target, latest, status, achieved, stable, consecutive, reason, judgeable:Boolean(target.natural) && status !== "missing"};
}
export function keywordTargetIds(data, keywordId) {
  return (data.targets || []).filter(target => target.keyword_id === keywordId).map(target => target.id);
}
export function keywordMetrics(data, keywordId, period) {
  const targetIds = new Set(keywordTargetIds(data, keywordId));
  const rows = (data.dailyMetrics || []).filter(row => row.granularity === "target" && targetIds.has(row.target_id) && inPeriod(row.stat_date, period));
  return aggregateMetrics(rows);
}
export function keywordDailySeries(data, keyword, period) {
  const targetIds = new Set(keywordTargetIds(data, keyword.id));
  const rankByDate = observationByDate(data.rankObs, keyword.id, period);
  const metricsByDate = new Map();
  for (const row of (data.dailyMetrics || [])) {
    if (row.granularity !== "target" || !targetIds.has(row.target_id) || !inPeriod(row.stat_date, period)) continue;
    if (!metricsByDate.has(row.stat_date)) metricsByDate.set(row.stat_date, []);
    metricsByDate.get(row.stat_date).push(row);
  }
  const dates = Array.from(new Set([...rankByDate.keys(), ...metricsByDate.keys()])).sort();
  return dates.map(date => {
    const rank = rankByDate.get(date) || null;
    const metrics = aggregateMetrics(metricsByDate.get(date) || []);
    return {
      date, rank,
      naturalStatus:rank?.natural_status || "unobserved", naturalRank:rank?.natural_status === "ranked" ? rank.natural_rank : null,
      adStatus:rank?.ad_status || "unobserved", adRank:rank?.ad_status === "ranked" ? rank.ad_rank : null,
      metrics,
      searchTerms:(data.searchTerms || []).filter(st => targetIds.has(st.target_id) && inPeriod(date, {start:st.period_start, end:st.period_end}))
    };
  });
}
export function campaignMetrics(data, campaignId, period) {
  const rows = (data.dailyMetrics || []).filter(row => row.granularity === "campaign" && row.campaign_id === campaignId && inPeriod(row.stat_date, period));
  return aggregateMetrics(rows);
}
export function groupMetrics(data, groupId, period) {
  const rows = (data.dailyMetrics || []).filter(row => row.granularity === "ad_group" && row.ad_group_id === groupId && inPeriod(row.stat_date, period));
  return aggregateMetrics(rows);
}
export function targetMetrics(data, targetId, period) {
  const rows = (data.dailyMetrics || []).filter(row => row.granularity === "target" && row.target_id === targetId && inPeriod(row.stat_date, period));
  return aggregateMetrics(rows);
}
export function productSalesSummary(data, period) {
  const rows = (data.productDaily || []).filter(row => inPeriod(row.stat_date, period));
  if (!rows.length) return {hasData:false, totalSales:null, salesUnits:null, rowCount:0, estimatedCount:0, currency:"USD"};
  const totalSales = rows.reduce((acc, row) => acc + Number(row.total_sales || 0), 0);
  const units = rows.map(row => row.sales_units).filter(v => v !== null && v !== undefined);
  return {hasData:true, totalSales, salesUnits:units.length ? units.reduce((a, b) => a + Number(b), 0) : null, rowCount:rows.length, estimatedCount:rows.filter(row => row.nature === "estimated").length, currency:rows.find(row => row.currency)?.currency || "USD"};
}
export function overviewMetrics(data, period) {
  const activeKeywords = (data.keywords || []).filter(kw => !kw.archived);
  const activePlans = activePromoPlans(data);
  const targetStats = activeKeywords.map(kw => ({keyword:kw, ...targetStatus(kw, data.rankObs, activePlans, period)}));
  const targetOnly = targetStats.filter(item => item.target.natural);
  const targetSummary = {
    total:targetOnly.length, judged:targetOnly.filter(item => item.judgeable).length,
    achieved:targetOnly.filter(item => item.status === "achieved").length,
    notAchieved:targetOnly.filter(item => item.status === "not_achieved").length,
    missing:targetOnly.filter(item => item.status === "missing").length,
    stable:targetOnly.filter(item => item.stable).length
  };
  const campaignRows = (data.dailyMetrics || []).filter(row => row.granularity === "campaign" && inPeriod(row.stat_date, period));
  const targetRowsExist = (data.dailyMetrics || []).some(row => row.granularity === "target" && inPeriod(row.stat_date, period));
  const groupRowsExist = (data.dailyMetrics || []).some(row => row.granularity === "ad_group" && inPeriod(row.stat_date, period));
  const ad = aggregateMetrics(campaignRows);
  const adLevel = campaignRows.length ? "campaign" : (targetRowsExist || groupRowsExist ? "lower_level_only" : "none");
  const productSales = productSalesSummary(data, period);
  const tacos = ad.hasData && ad.cost !== null && productSales.hasData && productSales.totalSales > 0 ? ad.cost / productSales.totalSales : null;
  const salesShare = ad.hasData && ad.sales !== null && productSales.hasData && productSales.totalSales > 0 ? ad.sales / productSales.totalSales : null;
  return {
    activeKeywords, promoting:activeKeywords.filter(kw => ["testing","key_promotion","rank_maintain"].includes(kw.promo_status)),
    campaigns:(data.campaigns || []), activeCampaigns:(data.campaigns || []).filter(c => c.status === "enabled"),
    targetSummary, targetStats, ad, adLevel, productSales, tacos, salesShare,
    keywordMetrics:new Map(activeKeywords.map(kw => [kw.id, keywordMetrics(data, kw.id, period)]))
  };
}
export function periodSignature(data, period) {
  const activePlanIds = (data.plans || []).filter(p => p.status === "active").map(p => p.id).sort().join(",");
  return `${period.start}|${period.end}|${latestScopeVersion(data)}|${activePlanIds}`;
}
export function latestScopeVersion(data) {
  return (data.versions || []).reduce((max, row) => Math.max(max, Number(row.version || 0)), 0);
}
export async function scopeSnapshot(db, owner, scope) {
  const args = selfArgs(owner, scope);
  const counts = {};
  for (const [key, table] of [["keywords","kw_keywords"],["campaigns","kw_campaigns"],["adGroups","kw_ad_groups"],["targets","kw_ad_targets"],["searchTerms","kw_ad_search_terms"],["plans","kw_promo_plans"],["items","kw_optimization_items"]]) {
    const row = await oneRow(db, `SELECT count(*) AS n FROM ${table} WHERE ${SCOPE_SQL}`, ...args);
    counts[key] = Number(row?.n || 0);
  }
  return counts;
}
export async function bumpScopeVersion(db, owner, scope, changeType, summary) {
  const row = await oneRow(db, `SELECT COALESCE(MAX(version),0) AS v FROM kw_scope_versions WHERE ${SCOPE_SQL}`, ...selfArgs(owner, scope));
  const version = Number(row?.v || 0) + 1;
  const snapshot = await scopeSnapshot(db, owner, scope);
  await runDb(db, `INSERT INTO kw_scope_versions(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version,change_type,change_summary,snapshot_json,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    crypto.randomUUID(), ...selfArgs(owner, scope), version, changeType, String(summary || "").slice(0, 400), JSON.stringify(snapshot), "管理员");
  return version;
}
export async function addKeywordHistory(db, owner, scope, keywordId, action, field, oldValue, newValue, reason = "") {
  await runDb(db, `INSERT INTO kw_keyword_history(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,action,field,old_value,new_value,reason,actor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    crypto.randomUUID(), ...selfArgs(owner, scope), keywordId, action, field, String(oldValue ?? "").slice(0, 800), String(newValue ?? "").slice(0, 800), String(reason || "").slice(0, 500), "管理员");
}
export async function addItemEvent(db, owner, itemId, action, note = "") {
  await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, itemId, action, String(note || "").slice(0, 800), "管理员");
}
export async function createP05Task(db, owner, scope, product, customerName, {id = "", title, instructions, priority = 2, plannedDay = "", analysis = null, dedupe = false}) {
  const taskId = id || crypto.randomUUID();
  const existing = await oneRow(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", taskId, owner);
  if (existing) return {id:taskId, existed:true};
  const day = isDateStr(plannedDay) ? plannedDay : new Date().toISOString().slice(0, 10);
  const p = Number(priority) >= 1 && Number(priority) <= 3 ? Number(priority) : 2;
  await runDb(db, "INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json) VALUES(?,?,?,?,?,?,'pending',?,?,?,?,?,?,?)",
    taskId, owner, String(title).slice(0, 240), String(instructions).slice(0, 4000), p, day,
    scope.customerId || "", String(customerName || "").slice(0, 120), String(product?.storeId || scope.storeId || ""), String(product?.storeName || "").slice(0, 160),
    productRef(product), "human", JSON.stringify(analysis || {}));
  await runDb(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, taskId, "created", "P05 关键词与广告", "由 P05 创建的人工待办（不自动执行外部修改）");
  return {id:taskId, existed:false};
}
export async function recordAiRun(db, owner, scope, run) {
  const id = crypto.randomUUID();
  await runDb(db, `INSERT INTO kw_ai_runs(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,report_type,report_id,plan_id,provider,model_id,status,error,prompt_summary,input_json,output_json,latency_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, ...selfArgs(owner, scope), run.reportType, run.reportId || "", run.planId || "", String(run.provider || "").slice(0, 80), String(run.modelId || "").slice(0, 120),
    run.status || "success", String(run.error || "").slice(0, 800), String(run.promptSummary || "").slice(0, 300),
    JSON.stringify(run.input || {}).slice(0, 20000), JSON.stringify(run.output || {}).slice(0, 30000), Number(run.latencyMs || 0));
  return id;
}
export async function saveAiReport(db, owner, scope, report) {
  const id = report.id || crypto.randomUUID();
  await runDb(db, `INSERT INTO kw_ai_reports(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,report_type,keyword_id,campaign_id,search_term_id,item_id,plan_id,period_start,period_end,scope_version,question,status,provider,model_id,input_json,report_json,data_gaps_json,knowledge_json,error,task_id,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, ...selfArgs(owner, scope), report.reportType, report.keywordId || "", report.campaignId || "", report.searchTermId || "", report.itemId || "", report.planId || "",
    report.periodStart || "", report.periodEnd || "", Number(report.scopeVersion || 0), String(report.question || "").slice(0, 1000), report.status || "success",
    String(report.provider || "").slice(0, 80), String(report.modelId || "").slice(0, 120), JSON.stringify(report.input || {}).slice(0, 60000),
    JSON.stringify(report.output || {}).slice(0, 80000), JSON.stringify(report.dataGaps || []).slice(0, 10000), JSON.stringify(report.knowledge || {}).slice(0, 10000),
    String(report.error || "").slice(0, 800), report.taskId || "", "管理员");
  return id;
}
export async function loadKwData(db, owner, scope, period) {
  const args = selfArgs(owner, scope);
  const [
    versions, keywords, histories, rankObs, bsrObs, campaigns, adGroups, groupProducts, targets, dailyMetrics,
    placements, searchTerms, operations, productDaily, items, itemEvents, reports, runs, candidates,
    plans, planItems, planReviews, planLinks, effectReviews, activeGoal, activePlan, rules, marketScopes, marketCompetitors
  ] = await Promise.all([
    allRows(db, `SELECT * FROM kw_scope_versions WHERE ${SCOPE_SQL} ORDER BY version DESC`, ...args),
    allRows(db, `SELECT * FROM kw_keywords WHERE ${SCOPE_SQL} ORDER BY archived, created_at, id`, ...args),
    allRows(db, `SELECT * FROM kw_keyword_history WHERE ${SCOPE_SQL} ORDER BY created_at DESC, id DESC LIMIT 400`, ...args),
    allRows(db, `SELECT * FROM kw_rank_observations WHERE ${SCOPE_SQL} ORDER BY observed_date DESC, created_at DESC, id DESC LIMIT 900`, ...args),
    allRows(db, `SELECT * FROM kw_bsr_observations WHERE ${SCOPE_SQL} ORDER BY observed_date DESC, created_at DESC LIMIT 200`, ...args),
    allRows(db, `SELECT * FROM kw_campaigns WHERE ${SCOPE_SQL} ORDER BY created_at, id`, ...args),
    allRows(db, `SELECT * FROM kw_ad_groups WHERE ${SCOPE_SQL} ORDER BY created_at, id`, ...args),
    allRows(db, `SELECT * FROM kw_ad_group_products WHERE ${SCOPE_SQL} ORDER BY created_at, id`, ...args),
    allRows(db, `SELECT * FROM kw_ad_targets WHERE ${SCOPE_SQL} ORDER BY created_at, id`, ...args),
    allRows(db, `SELECT * FROM kw_ad_daily_metrics WHERE ${SCOPE_SQL} ORDER BY stat_date, id LIMIT 2500`, ...args),
    allRows(db, `SELECT * FROM kw_ad_placements WHERE ${SCOPE_SQL} ORDER BY period_start DESC, created_at DESC LIMIT 400`, ...args),
    allRows(db, `SELECT * FROM kw_ad_search_terms WHERE ${SCOPE_SQL} ORDER BY period_start DESC, created_at DESC LIMIT 600`, ...args),
    allRows(db, `SELECT * FROM kw_operations WHERE ${SCOPE_SQL} ORDER BY observed_at DESC, created_at DESC, id DESC LIMIT 500`, ...args),
    allRows(db, `SELECT * FROM kw_product_daily WHERE ${SCOPE_SQL} ORDER BY stat_date DESC LIMIT 400`, ...args),
    allRows(db, `SELECT * FROM kw_optimization_items WHERE ${SCOPE_SQL} ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'observing' THEN 2 WHEN 'candidate_generated' THEN 3 WHEN 'review_pending' THEN 4 ELSE 5 END, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, observed_at DESC, created_at DESC LIMIT 500`, ...args),
    allRows(db, `SELECT e.* FROM kw_item_events e JOIN kw_optimization_items i ON i.id=e.item_id WHERE i.${SCOPE_SQL.replace(/owner_id=\? AND connection_name=\? AND customer_id=\? AND store_id=\? AND marketplace_id=\? AND asin=\? AND sku=\?/, "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?")} ORDER BY e.created_at DESC LIMIT 800`, ...args),
    allRows(db, `SELECT * FROM kw_ai_reports WHERE ${SCOPE_SQL} ORDER BY created_at DESC, id DESC LIMIT 200`, ...args),
    allRows(db, `SELECT * FROM kw_ai_runs WHERE ${SCOPE_SQL} ORDER BY created_at DESC, id DESC LIMIT 200`, ...args),
    allRows(db, `SELECT * FROM kw_ai_candidates WHERE ${SCOPE_SQL} ORDER BY created_at DESC, id DESC LIMIT 400`, ...args),
    allRows(db, `SELECT * FROM kw_promo_plans WHERE ${SCOPE_SQL} ORDER BY created_at DESC, version DESC LIMIT 200`, ...args),
    allRows(db, `SELECT * FROM kw_promo_plan_items WHERE ${SCOPE_SQL} ORDER BY sort_order, created_at LIMIT 800`, ...args),
    allRows(db, `SELECT * FROM kw_promo_plan_reviews WHERE ${SCOPE_SQL} ORDER BY created_at DESC, id DESC LIMIT 300`, ...args),
    allRows(db, `SELECT l.* FROM kw_plan_task_links l WHERE l.owner_id=? AND l.plan_id IN (SELECT id FROM kw_promo_plans WHERE ${SCOPE_SQL}) ORDER BY l.created_at DESC`, owner, ...args),
    allRows(db, `SELECT * FROM kw_effect_reviews WHERE ${SCOPE_SQL} ORDER BY review_date DESC, created_at DESC LIMIT 200`, ...args),
    oneRow(db, `SELECT * FROM operation_goals WHERE ${SCOPE_SQL} AND status='active' ORDER BY version DESC LIMIT 1`, ...args),
    oneRow(db, `SELECT * FROM operation_plans WHERE ${SCOPE_SQL} AND status='active' ORDER BY version DESC LIMIT 1`, ...args),
    allRows(db, `SELECT id,name,rule_type,value_json,source,version,condition,effective_from,effective_to,status FROM operation_rules WHERE ${SCOPE_SQL} AND status='verified' ORDER BY created_at DESC LIMIT 30`, ...args),
    allRows(db, `SELECT * FROM market_scopes WHERE ${SCOPE_SQL} ORDER BY version DESC LIMIT 1`, ...args),
    allRows(db, `SELECT id,internal_name,asin,category,watch_level,monitor_status FROM market_competitors WHERE ${SCOPE_SQL.replace(/asin=\? AND sku=\?$/, "self_asin=? AND self_sku=?")} AND monitor_status!='removed' LIMIT 60`, ...args)
  ]);
  const taskIds = Array.from(new Set([...items.map(i => i.task_id), ...reports.map(r => r.task_id), ...effectReviews.map(r => r.task_id)].filter(Boolean)));
  let relatedTasks = [];
  if (taskIds.length) {
    const placeholders = taskIds.map(() => "?").join(",");
    relatedTasks = await allRows(db, `SELECT id,title,status,priority,planned_day,executor,product_ref FROM tasks WHERE owner_id=? AND id IN (${placeholders})`, owner, ...taskIds);
  }
  return {
    versions, keywords, histories, rankObs, bsrObs, campaigns, adGroups, groupProducts, targets, dailyMetrics,
    placements, searchTerms, operations, productDaily, items, itemEvents, reports, runs, candidates,
    plans, planItems, planReviews, planLinks, effectReviews, activeGoal, activePlan, rules,
    marketScope:marketScopes[0] || null, marketCompetitors, relatedTasks
  };
}
export function buildAiContext(data, product, period, extras = {}) {
  const activeKeywords = (data.keywords || []).filter(kw => !kw.archived);
  const plans = activePromoPlans(data);
  const kwMap = new Map((data.keywords || []).map(kw => [kw.id, kw]));
  const campaignMap = new Map((data.campaigns || []).map(c => [c.id, c]));
  const groupMap = new Map((data.adGroups || []).map(g => [g.id, g]));
  const ctx = {
    product:{name:productLabel(product), asin:product?.asin || "", sku:product?.sku || "", store:product?.storeName || "", marketplace:"US / ATVPDKIKX0DER", parentAsin:product?.parentAsin || ""},
    period:{start:period.start, end:period.end, label:period.label},
    scope_version:latestScopeVersion(data),
    keywords:activeKeywords.map(kw => {
      const t = keywordTarget(kw, plans);
      const m = keywordMetrics(data, kw.id, period);
      return {
        keyword:kw.keyword, tags:parseJson(kw.tags_json, []), relevance:kw.relevance, value:kw.value, promo_status:kw.promo_status,
        source:kw.source, source_note:kw.source_note, target_natural_rank:t.natural, target_ad_rank:t.ad, target_source:t.source,
        initial_natural_rank:kw.initial_natural_rank, initial_ad_rank:kw.initial_ad_rank,
        target_period_days:kw.target_period_days, cost_budget_limit:kw.cost_budget_limit, budget_currency:kw.budget_currency,
        review_date:kw.review_date, metrics:m.hasData ? {cost:m.cost, clicks:m.clicks, impressions:m.impressions, orders:m.orders, sales:m.sales, ad_sales:m.sales, ctr:m.ctr, cpc:m.cpc, cvr:m.cvr, acos:m.acos, roas:m.roas, row_count:m.rowCount, partial:m.partial} : {status:"missing_target_level_data"}
      };
    }),
    target_summary:overviewMetrics(data, period).targetSummary,
    rank_observations:(data.rankObs || []).filter(row => inPeriod(row.observed_date, period)).slice(0, 180).map(row => ({
      keyword:kwMap.get(row.keyword_id)?.keyword || "未知关键词", date:row.observed_date, time:row.observed_time || "",
      natural_status:row.natural_status, natural_rank:row.natural_status === "ranked" ? row.natural_rank : null,
      ad_status:row.ad_status, ad_rank:row.ad_status === "ranked" ? row.ad_rank : null,
      campaign:campaignMap.get(row.campaign_id)?.name || row.campaign_id || "", ad_attribution:row.ad_attribution,
      condition:row.observation_condition, source:row.source, source_ref:row.source_ref, nature:row.nature, collected_count:row.collected_count, aggregation_strategy:row.aggregation_strategy
    })),
    bsr_observations:(data.bsrObs || []).filter(row => inPeriod(row.observed_date, period)).slice(0, 40).map(row => ({date:row.observed_date, bsr:row.bsr_rank, category_id:row.category_id, category:row.category_name, source:row.source, nature:row.nature})),
    campaigns:(data.campaigns || []).map(c => {
      const m = campaignMetrics(data, c.id, period);
      return {name:c.name, external_id:c.external_id, type:c.campaign_type, status:c.status, budget_amount:c.budget_amount, budget_currency:c.budget_currency, budget_level:c.budget_level, budget_shared:Boolean(c.budget_shared), bidding_strategy:c.bidding_strategy, start_date:c.start_date, end_date:c.end_date, product_scope:c.product_scope, metrics:m.hasData ? {impressions:m.impressions, clicks:m.clicks, cost:m.cost, orders:m.orders, sales:m.sales, ctr:m.ctr, cpc:m.cpc, cvr:m.cvr, acos:m.acos, roas:m.roas, row_count:m.rowCount, partial:m.partial} : {status:"missing_campaign_level_data"}};
    }),
    ad_groups:(data.adGroups || []).map(g => ({
      name:g.name, campaign:campaignMap.get(g.campaign_id)?.name || g.campaign_id, external_id:g.external_id, status:g.status, default_bid:g.default_bid, bid_currency:g.bid_currency,
      metrics:(() => { const m = groupMetrics(data, g.id, period); return m.hasData ? {cost:m.cost, clicks:m.clicks, orders:m.orders, sales:m.sales, acos:m.acos} : {status:"missing_ad_group_level_data"}; })(),
      products:(data.groupProducts || []).filter(p => p.ad_group_id === g.id).map(p => ({asin:p.product_asin, sku:p.product_sku}))
    })),
    targets:(data.targets || []).map(t => {
      const m = targetMetrics(data, t.id, period);
      return {campaign:campaignMap.get(t.campaign_id)?.name || t.campaign_id, ad_group:groupMap.get(t.ad_group_id)?.name || t.ad_group_id, keyword:kwMap.get(t.keyword_id)?.keyword || t.keyword_text || "", target_kind:t.target_kind, match_type:t.match_type, bid:t.bid, status:t.status, metrics:m.hasData ? {impressions:m.impressions, clicks:m.clicks, cost:m.cost, orders:m.orders, sales:m.sales, ctr:m.ctr, cpc:m.cpc, cvr:m.cvr, acos:m.acos, roas:m.roas, row_count:m.rowCount, partial:m.partial} : {status:"missing_target_level_data"}};
    }),
    placements:(data.placements || []).filter(p => p.period_end >= period.start && p.period_start <= period.end).slice(0, 80).map(p => ({
      scope:"campaign/ad_group/target".split("/")[["campaign","ad_group","target"].indexOf(p.granularity)] + "_level", granularity:p.granularity, campaign:campaignMap.get(p.campaign_id)?.name || p.campaign_id,
      target:p.target_id || "", placement:p.placement, period_start:p.period_start, period_end:p.period_end, impressions:p.impressions, clicks:p.clicks, cost:p.cost, orders:p.attributed_orders, sales:p.ad_sales, bid_adjustment_pct:p.bid_adjustment_pct, source:p.source
    })),
    search_terms:(data.searchTerms || []).filter(st => st.period_start >= period.start && st.period_end <= period.end).slice(0, 100).map(st => ({
      search_term:st.search_term, match_type:st.match_type, campaign:campaignMap.get(st.campaign_id)?.name || st.campaign_id, target:st.target_id, keyword:kwMap.get(st.keyword_id)?.keyword || "", period_start:st.period_start, period_end:st.period_end, impressions:st.impressions, clicks:st.clicks, cost:st.cost, orders:st.attributed_orders, sales:st.ad_sales, maturity:st.maturity, source:st.source, nature:st.nature
    })),
    operations:(data.operations || []).filter(op => op.observed_at >= period.start && op.observed_at <= period.end + "T23:59:59Z").slice(0, 80).map(op => ({
      entity_type:op.entity_type, entity_label:op.entity_label || kwMap.get(op.keyword_id)?.keyword || "", change_type:op.change_type, nature:op.nature, old_value:op.old_value, new_value:op.new_value, effective_at:op.effective_at, observed_at:op.observed_at, reason:op.reason, evidence:op.evidence, source:op.source
    })),
    product_daily:productSalesSummary(data, period),
    p03_active_goal:data.activeGoal ? {stage:data.activeGoal.stage, goal_type:data.activeGoal.goal_type, period_start:data.activeGoal.period_start, period_end:data.activeGoal.period_end, target_value:data.activeGoal.target_value, actual_value:data.activeGoal.attainment, unit:data.activeGoal.unit, priority:data.activeGoal.priority, constraints:parseJson(data.activeGoal.constraints_json, {})} : null,
    p03_active_plan:data.activePlan ? {version:data.activePlan.version, name:data.activePlan.name, plan_type:data.activePlan.plan_type, summary:data.activePlan.summary, assumptions:data.activePlan.assumptions, risks:data.activePlan.risks, constraints:parseJson(data.activePlan.constraints_json, {})} : null,
    p04_market_context:data.marketScope ? {category:data.marketScope.category_name, category_id:data.marketScope.category_id, keywords:data.marketScope.keywords, price_min:data.marketScope.price_min, price_max:data.marketScope.price_max, price_currency:data.marketScope.price_currency, competitor_count:data.marketCompetitors.length, sample_note:"仅监控样本竞品，不代表全市场"} : {status:"P04 尚未建立市场范围"},
    knowledge:{status:"P10 知识库未接入", verified_rules:(data.rules || []).map(r => ({name:r.name, rule_type:r.rule_type, value:parseJson(r.value_json, r.value_json), source:r.source, version:r.version, condition:r.condition})), note:"仅可使用这里列出的已核实规则；未列出表示未配置或未接入。"},
    external_interfaces:{ad_api:"未接入外部广告管理/报告接口（P12），当前为人工核实录入的广告结构与报表数据", ranking_api:"未接入外部排名接口，当前为人工核实观察", profit_data:"P06 价格与利润尚未接入，成本/利润阈值仅可使用用户计划约束或已核实规则", inventory_data:"P07 库存与货件尚未接入，库存限制仅可使用用户计划约束", knowledge_base:"P10 知识库尚未接入"},
    ...extras
  };
  return ctx;
}