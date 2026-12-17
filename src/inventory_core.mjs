import {allRows, oneRow, runDb, parseJson, fmtNum, fmtCurrency, fmtPct, isDateStr, daysInclusive} from "./keywords_core.mjs";

export const IV_SCOPE_SQL = "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?";
export function ivScopeArgs(owner, scope) {
  return [owner, scope.connectionName || "", scope.customerId, scope.storeId, scope.marketplaceId || "ATVPDKIKX0DER", scope.asin, scope.sku];
}
export function ivScopeCols(owner, scope) {
  return {owner_id:owner, connection_name:scope.connectionName || "", customer_id:scope.customerId || "", store_id:scope.storeId || "", marketplace_id:scope.marketplaceId || "ATVPDKIKX0DER", asin:scope.asin || "", sku:scope.sku || ""};
}
export const ivUid = () => crypto.randomUUID();
export const ivToday = () => new Date().toISOString().slice(0, 10);
export function ivInsert(db, table, row) {
  const keys = Object.keys(row);
  return runDb(db, `INSERT INTO ${table}(${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`, ...keys.map(k => row[k]));
}
export function ivUpdate(db, table, id, owner, values) {
  const keys = Object.keys(values);
  return runDb(db, `UPDATE ${table} SET ${keys.map(k => k + "=?").join(",")} WHERE id=? AND owner_id=?`, ...keys.map(k => values[k]), id, owner);
}

const pad2 = n => String(n).padStart(2, "0");
const dateStr = dt => `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
export function ivAddDays(value, days) {
  if (!isDateStr(value)) return "";
  const [y, m, d] = value.split("-").map(Number);
  return dateStr(new Date(Date.UTC(y, m - 1, d + Number(days || 0))));
}
export function ivDiffDays(a, b) {
  if (!isDateStr(a) || !isDateStr(b)) return null;
  const [ay, am, ad] = a.split("-").map(Number), [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
}
export function ivDates(start, end) {
  const out = [];
  if (!isDateStr(start) || !isDateStr(end) || start > end) return out;
  for (let d = start; d <= end && out.length < 800; d = ivAddDays(d, 1)) out.push(d);
  return out;
}
export function ivWeekday(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function ivAddWorkdays(date, days) {
  let cur = date, left = Math.abs(Number(days || 0)), dir = Number(days || 0) >= 0 ? 1 : -1;
  while (left > 0) {
    cur = ivAddDays(cur, dir);
    const wd = ivWeekday(cur);
    if (wd !== 0 && wd !== 6) left--;
  }
  return cur;
}
export function ivBackWorkday(date) {
  let cur = date;
  while (isDateStr(cur) && (ivWeekday(cur) === 0 || ivWeekday(cur) === 6)) cur = ivAddDays(cur, -1);
  return cur;
}

export const IV_PERIOD_DAYS = [30, 45, 60, 90, 180, 365];
export function normalizeIvPeriod(searchParams, now = new Date()) {
  const today = dateStr(now);
  if (searchParams.get("period_mode") === "custom") {
    const ps = searchParams.get("ps") || "", pe = searchParams.get("pe") || "";
    if (isDateStr(ps) && isDateStr(pe) && ps <= pe) {
      const len = daysInclusive(ps, pe);
      return {mode:"custom", days:len, start:ps, end:pe, minStart:ps, maxEnd:pe, label:`${ps} 至 ${pe}（${len} 天，自定义）`};
    }
  }
  let days = Number(searchParams.get("days") || 45);
  if (!IV_PERIOD_DAYS.includes(days)) days = 45;
  const start = today, end = ivAddDays(start, days - 1);
  return {mode:"days", days, start, end, minStart:start, maxEnd:end, label:`${start} 至 ${end}（${days} 天）`};
}
export function ivPeriodParams(period) {
  return period.mode === "custom" ? {period_mode:"custom", ps:period.start, pe:period.end, days:period.days} : {period_mode:"days", days:period.days};
}
export function ivNumber(form, name, label, opts = {}) {
  const raw = String(form?.get?.(name) ?? "").trim();
  if (!raw) return opts.required ? {ok:false, error:`${label}不能为空。`} : {ok:true, value:null};
  const n = Number(raw);
  if (!Number.isFinite(n)) return {ok:false, error:`${label}必须为数字。`};
  if (opts.integer && !Number.isInteger(n)) return {ok:false, error:`${label}必须为整数。`};
  if (opts.min !== undefined && n < opts.min) return {ok:false, error:`${label}不能小于 ${opts.min}。`};
  if (opts.max !== undefined && n > opts.max) return {ok:false, error:`${label}不能大于 ${opts.max}。`};
  return {ok:true, value:n};
}
export function ivTrim(form, name, max = 500) { return String(form?.get?.(name) ?? "").trim().slice(0, max); }
export const ivRound2 = v => v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100;
export const ivRound4 = v => v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 10000) / 10000;
const num = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const sumKnown = (rows, field) => {
  const vals = rows.map(r => num(r[field])).filter(v => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
};

export const IV_ALERT_TYPE_LABELS = {
  stockout_risk:"安全库存/断货", replenishment_due:"补货启动", sales_deviation:"销量偏差", promo_expansion:"活动/广告扩量",
  shipment_delay:"货件延误/上架延迟", receipt_discrepancy:"货件接收差异", transfer_opportunity:"国内仓调拨",
  inventory_age:"积压库龄", logistics_cost:"物流仓储成本", data_quality:"数据质量/缺失", pending_review:"待审核复核",
  effect_review:"待效果复核"
};
export const IV_ALERT_STATUS_LABELS = {new:"待处理", pending_confirm:"待核实", in_progress:"处理中", observing:"观察", resolved:"已关闭", ignored:"忽略"};
export const IV_PLAN_STATUS_LABELS = {draft:"草稿", pending_review:"待审核", approved:"内部生效", rejected:"已驳回", archived:"历史版本"};
export const IV_EXEC_LABELS = {draft:"草稿", pending_purchase:"待采购", purchased:"实际采购", production:"生产", pending_shipment:"待发运", in_transit:"运输", receiving:"接收", completed:"完成", cancelled:"取消"};
export const IV_SHIPMENT_STATUS_LABELS = {planned:"计划", preparing:"备货中", shipped:"已发运", in_transit:"运输中", signed:"目的仓已签收", receiving:"Amazon接收中", partially_received:"部分接收", received:"已接收", sellable:"已转可售", delayed:"延误", exception:"异常", cancelled:"已取消"};
export const IV_SUPPLY_STATUS_LABELS = {planned:"计划", purchasing:"采购中", production:"生产中", ready:"已备货", shipped:"已发运", in_transit:"运输中", received:"已签收/待接收", receiving:"接收中", sellable:"已转可售", delayed:"延误", cancelled:"已取消"};
export const IV_SUPPLY_SOURCE_LABELS = {purchase:"采购/生产", production:"生产", shipment:"货件", adjustment:"人工调整", transfer:"调拨"};
export const IV_TRANSPORT_LABELS = {standard:"常规运输", express:"加急", split_batch:"分批（部分加急）", transfer:"国内仓调拨", air:"空运", sea:"海运"};
export const IV_PLAN_TYPE_LABELS = {regular:"常规补货", promo:"活动备货", urgent:"紧急补货", split:"分批补货", transfer:"调拨"};
export const IV_FORECAST_TYPE_LABELS = {base:"基础预测", plan:"计划预测", custom:"自定义预测"};
export const IV_AI_VIEWS = [
  ["summary", "综合判断"], ["demand", "需求预测"], ["supply", "供应风险"], ["replenishment", "补货建议"],
  ["cost", "成本比较"], ["impact", "运营影响"], ["data", "数据及知识"]
];
export const IV_AI_VIEW_KEYS = IV_AI_VIEWS.map(x => x[0]);

export async function loadIvData(db, owner, scope, period) {
  const args = ivScopeArgs(owner, scope);
  const sc = IV_SCOPE_SQL;
  const [
    snapshots, dailySales, demandVersions, demandRows, supplyBatches, params, plans, planBatches, planItems, planReviews,
    taskLinks, shipments, shipmentItems, shipmentEvents, ages, alerts, alertEvents, reports, runs, reviews, p03Targets
  ] = await Promise.all([
    allRows(db, `SELECT * FROM iv_stock_snapshots WHERE ${sc} ORDER BY snapshot_date DESC, snapshot_at DESC, created_at DESC, id DESC`, ...args),
    allRows(db, `SELECT * FROM iv_daily_sales WHERE ${sc} ORDER BY stat_date`, ...args),
    allRows(db, `SELECT * FROM iv_demand_versions WHERE ${sc} ORDER BY version DESC, created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_demand_rows WHERE owner_id=? AND version_id IN (SELECT id FROM iv_demand_versions WHERE ${sc}) ORDER BY forecast_date, scenario, created_at`, owner, ...args),
    allRows(db, `SELECT * FROM iv_supply_batches WHERE ${sc} ORDER BY expected_sellable_date, created_at`, ...args),
    allRows(db, `SELECT * FROM iv_inventory_params WHERE ${sc} ORDER BY version DESC, created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_replenishment_plans WHERE ${sc} ORDER BY created_at DESC, version DESC`, ...args),
    allRows(db, `SELECT * FROM iv_replenishment_batches WHERE ${sc} ORDER BY plan_id, batch_no, created_at`, ...args),
    allRows(db, `SELECT * FROM iv_replenishment_plan_items WHERE ${sc} ORDER BY plan_id, sort_order, created_at`, ...args),
    allRows(db, `SELECT * FROM iv_plan_reviews WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_plan_task_links WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_shipments WHERE ${sc} ORDER BY COALESCE(eta_end, planned_ship_date, '') , created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_shipment_items WHERE owner_id=? AND shipment_id IN (SELECT id FROM iv_shipments WHERE ${sc}) ORDER BY created_at`, owner, ...args),
    allRows(db, `SELECT * FROM iv_shipment_events WHERE owner_id=? AND shipment_id IN (SELECT id FROM iv_shipments WHERE ${sc}) ORDER BY event_date, created_at`, owner, ...args),
    allRows(db, `SELECT * FROM iv_inventory_age WHERE ${sc} ORDER BY age_days DESC, created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_alerts WHERE ${sc} ORDER BY CASE status WHEN 'resolved' THEN 2 WHEN 'ignored' THEN 3 ELSE 1 END, created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_alert_events WHERE owner_id=? AND alert_id IN (SELECT id FROM iv_alerts WHERE ${sc}) ORDER BY created_at DESC`, owner, ...args),
    allRows(db, `SELECT * FROM iv_ai_reports WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_ai_runs WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM iv_execution_reviews WHERE ${sc} ORDER BY created_at DESC`, ...args),
    allRows(db, `SELECT * FROM stage_targets WHERE owner_id=? AND customer_id=? AND store_id=? AND asin=? AND sku=? ORDER BY created_at DESC LIMIT 12`, owner, scope.customerId || "", scope.storeId || "", scope.asin || "", scope.sku || "").catch(() => [])
  ]);
  const itemByShip = new Map(), eventByShip = new Map();
  for (const it of shipmentItems) { if (!itemByShip.has(it.shipment_id)) itemByShip.set(it.shipment_id, []); itemByShip.get(it.shipment_id).push(it); }
  for (const ev of shipmentEvents) { if (!eventByShip.has(ev.shipment_id)) eventByShip.set(ev.shipment_id, []); eventByShip.get(ev.shipment_id).push(ev); }
  const enrichedShipments = shipments.map(s => shipmentRollup({...s, items:itemByShip.get(s.id) || [], events:eventByShip.get(s.id) || []}));
  const batchByPlan = new Map(), itemByPlan = new Map(), reviewByPlan = new Map(), linkByPlan = new Map(), execReviewByPlan = new Map();
  for (const b of planBatches) { if (!batchByPlan.has(b.plan_id)) batchByPlan.set(b.plan_id, []); batchByPlan.get(b.plan_id).push(b); }
  for (const it of planItems) { if (!itemByPlan.has(it.plan_id)) itemByPlan.set(it.plan_id, []); itemByPlan.get(it.plan_id).push(it); }
  for (const rv of planReviews) { if (!reviewByPlan.has(rv.plan_id)) reviewByPlan.set(rv.plan_id, []); reviewByPlan.get(rv.plan_id).push(rv); }
  for (const lk of taskLinks) { if (!linkByPlan.has(lk.plan_id)) linkByPlan.set(lk.plan_id, []); linkByPlan.get(lk.plan_id).push(lk); }
  for (const rv of reviews) { if (!execReviewByPlan.has(rv.plan_id)) execReviewByPlan.set(rv.plan_id, []); execReviewByPlan.get(rv.plan_id).push(rv); }
  const enrichedPlans = plans.map(p => ({...p, batches:batchByPlan.get(p.id) || [], items:itemByPlan.get(p.id) || [], reviews:reviewByPlan.get(p.id) || [], taskLinks:linkByPlan.get(p.id) || [], executionReviews:execReviewByPlan.get(p.id) || []}));
  const alertsByKey = new Map();
  for (const ev of alertEvents) { if (!alertsByKey.has(ev.alert_id)) alertsByKey.set(ev.alert_id, []); alertsByKey.get(ev.alert_id).push(ev); }
  const enrichedAlerts = alerts.map(a => ({...a, events:alertsByKey.get(a.id) || []}));
  return {
    snapshots, dailySales, demandVersions, demandRows, supplyBatches, params, plans:enrichedPlans,
    shipments:enrichedShipments, ages, alerts:enrichedAlerts, reports, runs, reviews, p03Targets
  };
}

export function latestStockSummary(data, period) {
  const rows = (data.snapshots || []).filter(r => !period || r.snapshot_date <= period.end);
  if (!rows.length) return {hasStock:false, fulfillable:null, reserved:null, unsellable:null, inbound:null, domestic:null, overseas:null, rows:[], warehouses:[], snapshotDate:"", snapshotAt:0, message:"缺少库存快照，不能把缺失当作 0。"};
  const seenWarehouse = new Set(), seenBatch = new Set(), picked = [], duplicates = [];
  for (const r of rows) {
    const wh = r.warehouse || "默认仓";
    if (r.batch_key && seenBatch.has(r.batch_key)) { duplicates.push({id:r.id, warehouse:wh, batch_key:r.batch_key, reason:"同批次重复"}); continue; }
    if (seenWarehouse.has(wh)) continue;
    seenWarehouse.add(wh);
    if (r.batch_key) seenBatch.add(r.batch_key);
    picked.push(r);
  }
  const warehouses = picked.map(r => ({
    id:r.id, warehouse:r.warehouse || "默认仓", snapshot_date:r.snapshot_date, snapshot_at:r.snapshot_at,
    fulfillable:num(r.fulfillable), reserved:num(r.reserved), unsellable:num(r.unsellable), inbound:num(r.inbound),
    domestic_available:num(r.domestic_available), overseas_available:num(r.overseas_available), source:r.source, evidence:r.evidence
  }));
  const f = warehouses.map(w => w.fulfillable).filter(v => v !== null);
  const fulfillable = f.length ? f.reduce((a, b) => a + b, 0) : null;
  return {
    hasStock:fulfillable !== null, fulfillable, reserved:sumKnown(warehouses, "reserved"), unsellable:sumKnown(warehouses, "unsellable"),
    inbound:sumKnown(warehouses, "inbound"), domestic:sumKnown(warehouses, "domestic_available"), overseas:sumKnown(warehouses, "overseas_available"),
    rows:picked, warehouses, duplicateRows:duplicates, snapshotDate:picked[0]?.snapshot_date || "", snapshotAt:Number(picked[0]?.snapshot_at || 0),
    message:fulfillable === null ? "最新快照缺少 FBA 可售数量。" : ""
  };
}

export function salesStats(dailySales, periodStart, nowDate = "") {
  const end = ivAddDays(periodStart, -1);
  const rows = (dailySales || []).filter(r => r.stat_date <= end);
  const make = n => {
    const start = ivAddDays(end, -(n - 1));
    const win = rows.filter(r => r.stat_date >= start && r.stat_date <= end);
    const totalUnits = win.reduce((a, r) => a + Number(r.units || 0), 0);
    const stockoutDays = win.filter(r => Number(r.stockout || 0) === 1).length;
    const knownDays = win.length;
    const effectiveDays = knownDays - stockoutDays;
    const avg = effectiveDays > 0 ? totalUnits / effectiveDays : null;
    const rawAvg = knownDays > 0 ? totalUnits / knownDays : null;
    return {
      days:n, start, end, totalUnits, knownDays, coverageDays:knownDays, missingDays:Math.max(0, n - knownDays),
      stockoutDays, effectiveDays, avg:ivRound4(avg), rawAvg:ivRound4(rawAvg), totalKnown:knownDays > 0,
      complete:knownDays === n, coverage:`${knownDays}/${n} 天`, stockoutSuppressed:stockoutDays > 0,
      zeroSales:knownDays > 0 && totalUnits === 0, hasSales:knownDays > 0
    };
  };
  return {asOfEnd:end, today:nowDate || ivToday(), windows:{7:make(7), 14:make(14), 30:make(30)}, selected:null};
}
export function pickSalesWindow(sales, days) {
  const n = [7, 14, 30].includes(Number(days)) ? Number(days) : 30;
  return sales.windows[n];
}
export function baseSellableDays(fulfillable, avg) {
  if (fulfillable === null || fulfillable === undefined) return {value:null, label:"缺失", reason:"缺少当前可售库存"};
  if (Number(fulfillable) <= 0) return {value:0, label:"当前已耗尽", reason:"当前 FBA 可售为 0"};
  if (avg === null || avg === undefined) return {value:null, label:"无法计算", reason:"缺少有效日均销量或全部为断货日，不称无限可售"};
  if (Number(avg) === 0) return {value:null, label:"零销量", reason:"有效日均销量为 0，不称无限可售"};
  const v = Number(fulfillable) / Number(avg);
  return {value:ivRound2(v), label:`${ivRound2(v)} 天`, reason:`${fulfillable} ÷ ${ivRound4(avg)}`};
}

export function activeParams(params, date = "") {
  const list = params || [];
  const active = list.filter(p => p.status === "active" && (!date || ((!p.effective_from || p.effective_from <= date) && (!p.effective_to || p.effective_to >= date))));
  return active[0] || list.find(p => p.status === "active") || null;
}
export function activeDemandVersion(versions, date = "") {
  const active = (versions || []).filter(v => v.status === "active");
  if (!active.length) return null;
  return active.find(v => (!v.period_start || v.period_start <= date) && (!v.period_end || v.period_end >= date)) || active[0];
}
export function effectiveSafety(params, avgDaily) {
  if (!params) return {known:false, qty:null, mode:"", note:"未配置安全库存参数，安全线缺失，不虚构为 0。"};
  const base = Number(params.safety_qty || 0) + Number(params.uncertainty_qty || 0);
  let qty = base;
  if (params.safety_mode === "days" || Number(params.safety_days || 0) > 0) {
    if (avgDaily === null || avgDaily === undefined) return {known:false, qty:null, mode:params.safety_mode, note:"按天数设置安全库存但缺少有效日均销量。"};
    qty += Number(params.safety_days || 0) * Number(avgDaily);
  }
  return {known:true, qty:ivRound2(qty), mode:params.safety_mode, note:`模式 ${params.safety_mode}；固定 ${params.safety_qty || 0} + 不确定 ${params.uncertainty_qty || 0}${Number(params.safety_days || 0) ? ` + ${params.safety_days} 天×日均 ${ivRound2(avgDaily)}` : ""}`};
}

export function futureSupplySummary(batches, start, end) {
  const items = [], unconfirmed = [], excluded = [];
  for (const b of batches || []) {
    const rem = num(b.remaining_qty);
    if (b.status === "cancelled") { excluded.push({id:b.id, batch_id:b.batch_id, reason:"已取消"}); continue; }
    if (Number(b.counted_in_snapshot || 0) === 1) { excluded.push({id:b.id, batch_id:b.batch_id, reason:"已计入当前库存快照，去重不计未来供应"}); continue; }
    if (rem === null || rem <= 0) { excluded.push({id:b.id, batch_id:b.batch_id, reason:"剩余可售供应为 0"}); continue; }
    if (!isDateStr(b.expected_sellable_date)) { unconfirmed.push({id:b.id, batch_id:b.batch_id, name:b.name, qty:rem, status:b.status, reason:"缺少已核实的预计可售日期，不进入已确认逐日供应"}); continue; }
    let d = b.expected_sellable_date;
    let pastUnconfirmed = false;
    if (d < start) { d = start; pastUnconfirmed = true; }
    if (d > end) { excluded.push({id:b.id, batch_id:b.batch_id, qty:rem, date:b.expected_sellable_date, reason:"预计可售日期超出当前预测期"}); continue; }
    items.push({
      id:b.id, batch_id:b.batch_id, name:b.name, qty:rem, date:d, originalDate:b.expected_sellable_date, pastUnconfirmed,
      status:b.status, sourceType:b.source_type, shipment_id:b.shipment_id, supplier:b.supplier, warehouse:b.warehouse,
      unit_cost:num(b.unit_cost), evidence:b.evidence, source:b.source, note:b.note
    });
  }
  items.sort((a, b) => a.date.localeCompare(b.date));
  return {items, total:items.reduce((a, b) => a + b.qty, 0), unconfirmed, excluded};
}

export function buildDemand(period, sales, data, forecastVersionId = "") {
  const versions = data.demandVersions || [];
  const version = (forecastVersionId && versions.find(v => v.id === forecastVersionId || v.version === Number(forecastVersionId)))
    || activeDemandVersion(versions, period.start) || null;
  const w = pickSalesWindow(sales, 30);
  const baseAvg = w.avg;
  const dates = ivDates(period.start, period.end);
  let planRows = [];
  if (version) {
    planRows = (data.demandRows || []).filter(r => r.version_id === version.id && (r.scenario || "base") === "base");
  }
  const rowMap = new Map(planRows.map(r => [r.forecast_date, r]));
  let daily = null, total = null, source = "", planCovered = 0, fallbackDays = 0, missingDays = 0;
  if (planRows.length) {
    daily = dates.map(d => {
      const row = rowMap.get(d);
      if (row) { planCovered++; return {date:d, qty:Number(row.qty), event:row.event_label || "", source:"plan_version"}; }
      if (baseAvg !== null) { fallbackDays++; return {date:d, qty:Number(baseAvg), event:"", source:"base_avg_fallback"}; }
      missingDays++; return {date:d, qty:0, event:"", source:"missing"};
    });
    total = daily.reduce((a, x) => a + x.qty, 0);
    source = fallbackDays || missingDays ? "计划预测（部分日期缺失，标注回退/缺失）" : "计划预测版本";
    if (missingDays) daily = daily.map(x => x.source === "missing" ? {...x, qty:null} : x);
  } else if (baseAvg !== null) {
    daily = dates.map(d => ({date:d, qty:Number(baseAvg), event:"", source:"base_avg"}));
    total = daily.reduce((a, x) => a + x.qty, 0);
    source = "基础预测（最近30个完整业务日有效日均）";
  }
  const numericTotal = daily && daily.every(x => x.qty !== null) ? total : null;
  const eventDays = daily ? daily.filter(x => x.event).map(x => ({date:x.date, event:x.event, qty:x.qty})) : [];
  return {
    version, versionId:version?.id || "", versionName:version ? `${version.name || "预测版本"} v${version.version}` : "基础预测（无计划版本）",
    type:version ? version.forecast_type : "base", daily, total:numericTotal, dayCount:dates.length,
    avgDaily:numericTotal !== null && dates.length ? ivRound4(numericTotal / dates.length) : null,
    baseAvg, source, planCovered, fallbackDays, missingDays, eventDays,
    assumptions:version ? parseJson(version.assumptions_json, {}) : {basis:"最近30个完整业务日有效日均", stockoutSuppressed:w.stockoutSuppressed},
    label:version ? `${version.name || "计划预测"} v${version.version}` : "基础预测"
  };
}

export function simulateInventory({period, initial, safety, supplyItems = [], demand, candidateBatches = []}) {
  const dates = ivDates(period.start, period.end);
  if (initial === null || initial === undefined) return {simulatable:false, reason:"缺少当前 FBA 可售库存", timeline:[], endBalance:null, minBalance:null, riskDates:{}};
  if (demand && Array.isArray(demand.daily) && demand.daily.some(d => d.qty === null)) return {simulatable:false, reason:"预测需求存在缺失日期", timeline:[], endBalance:null, minBalance:null, riskDates:{}};
  const demandDaily = Array.isArray(demand?.daily) ? demand.daily : dates.map(d => ({date:d, qty:Number(demand?.qty ?? demand ?? 0), event:""}));
  const mapSup = new Map();
  const add = (d, qty, meta) => {
    if (!isDateStr(d) || !(qty > 0)) return;
    if (d < period.start) return;
    if (d > period.end) return;
    if (!mapSup.has(d)) mapSup.set(d, []);
    mapSup.get(d).push({...meta, qty});
  };
  for (const s of supplyItems) add(s.date, Number(s.qty), {kind:"confirmed", id:s.id, label:s.batch_id || s.name || "供应批次", mode:"confirmed"});
  for (const c of candidateBatches) add(c.expected_sellable_date || c.date, Number(c.qty), {kind:"candidate", id:c.id || c.batch_no || "", label:c.name || c.label || "候选补货", mode:c.transport_mode || "candidate"});
  let prev = Number(initial);
  const timeline = [];
  let firstBelowSafety = null, firstDepletion = null, firstShortage = null, minBalance = {date:period.start, value:prev};
  if (safety !== null && safety !== undefined && prev < safety) firstBelowSafety = {date:period.start, balance:prev, initial:true, safety};
  if (prev <= 0) firstDepletion = {date:dates[0] || period.start, balance:prev, initial:true};
  if (prev < 0) firstShortage = {date:dates[0] || period.start, balance:prev, gap:-prev, initial:true};
  let totalSupply = 0, totalDemand = 0, candidateOnDay = 0;
  const dmap = new Map(demandDaily.map(d => [d.date, d]));
  for (const date of dates) {
    const sup = mapSup.get(date) || [];
    const supplyOnDay = sup.reduce((a, s) => a + s.qty, 0);
    const candidateQty = sup.filter(s => s.kind === "candidate").reduce((a, s) => a + s.qty, 0);
    const dRow = dmap.get(date) || {qty:0, event:"", source:""};
    const demandOnDay = Number(dRow.qty || 0);
    const opening = prev;
    const ending = opening + supplyOnDay - demandOnDay;
    totalSupply += supplyOnDay; totalDemand += demandOnDay; candidateOnDay += candidateQty;
    let below = false;
    if (safety !== null && safety !== undefined && ending < safety) { below = true; if (!firstBelowSafety) firstBelowSafety = {date, balance:ending, safety, dayIndex:timeline.length + 1}; }
    if (opening <= 0 && supplyOnDay <= 0) { if (!firstDepletion) firstDepletion = {date, balance:ending, dayIndex:timeline.length + 1}; }
    if (ending <= 0) { if (!firstDepletion) firstDepletion = {date, balance:ending, dayIndex:timeline.length + 1}; }
    if (ending < 0) { if (!firstShortage) firstShortage = {date, balance:ending, gap:-ending, dayIndex:timeline.length + 1}; }
    if (ending < minBalance.value) minBalance = {date, value:ending, dayIndex:timeline.length + 1};
    timeline.push({
      date, dayIndex:timeline.length + 1, opening, supply:supplyOnDay, supplyItems:sup, candidateQty, demand:demandOnDay,
      event:dRow.event || "", demandSource:dRow.source || "", ending, availableNonNegative:Math.max(0, ending),
      belowSafety:below, safety
    });
    prev = ending;
  }
  const ending = timeline.length ? timeline[timeline.length - 1].ending : Number(initial);
  const negativeDays = timeline.filter(x => x.ending < 0).length;
  return {
    simulatable:true, timeline, initial:Number(initial), endBalance:ivRound2(ending), totalSupply, totalDemand, candidateSupply:candidateOnDay,
    minBalance:{date:minBalance.date, value:ivRound2(minBalance.value)},
    riskDates:{belowSafety:firstBelowSafety, depletion:firstDepletion, shortage:firstShortage},
    firstBelowSafety, firstDepletion, firstShortage, negativeDays,
    maxDeficit:ivRound2(Math.max(0, -(minBalance.value))),
    exhaustedNow:Number(initial) <= 0,
    hasMidGap:Boolean(firstShortage), hasRisk:Boolean(firstShortage || firstBelowSafety),
    endingSufficient: safety !== null && ending >= safety
  };
}

export function calcReplenishment({stock, demand, safety, supplyFuture, params, period, targetSellableDate = "", baseSimulation = null}) {
  if (!stock?.hasStock) return {available:false, reason:"缺少 FBA 可售库存", rawQty:null, adjustedQty:null, constraints:[]};
  if (!demand || demand.total === null) return {available:false, reason:"缺少完整预测需求", rawQty:null, adjustedQty:null, constraints:[]};
  if (!safety?.known) return {available:false, reason:safety?.note || "缺少安全库存参数", rawQty:null, adjustedQty:null, constraints:[]};
  const I = Number(stock.fulfillable), D = Number(demand.total), S = Number(safety.qty), A = Number(supplyFuture.total || 0);
  const raw = Math.max(0, D + S - I - A);
  const rawQty = Math.ceil(raw);
  const casePack = Number(params?.case_pack || 0), moq = Number(params?.moq || 0);
  let adjusted = rawQty;
  const adjustments = [];
  if (adjusted > 0 && casePack > 1) {
    const aligned = Math.ceil(adjusted / casePack) * casePack;
    if (aligned !== adjusted) adjustments.push(`按 ${casePack} 件/箱向上取整：${adjusted} → ${aligned}`);
    adjusted = aligned;
  }
  if (adjusted > 0 && moq > adjusted) { adjustments.push(`满足最小起订量 MOQ ${moq}：${adjusted} → ${moq}`); adjusted = moq; }
  if (adjusted > 0 && casePack > 1 && adjusted % casePack !== 0) { const aligned = Math.ceil(adjusted / casePack) * casePack; adjustments.push(`MOQ 后再按 ${casePack} 件整箱对齐：${adjusted} → ${aligned}`); adjusted = aligned; }
  if (rawQty === 0) adjusted = 0;
  const unitCost = num(params?.unit_cost);
  const constraints = [];
  const addCheck = (key, label, ok, detail, hard = true) => constraints.push({key, label, ok, detail, hard});
  if (casePack > 1) addCheck("case_pack", "箱规", adjusted % casePack === 0, `候选 ${adjusted} 件可被 ${casePack} 件/箱整除`);
  if (moq > 0) addCheck("moq", "MOQ", adjusted === 0 || adjusted >= moq, `候选 ${adjusted} 件，MOQ ${moq} 件`);
  if (params?.warehouse_capacity !== null && params?.warehouse_capacity !== undefined) {
    const cap = Number(params.warehouse_capacity);
    addCheck("warehouse_capacity", "仓容/单批上限", adjusted <= cap, adjusted <= cap ? `候选 ${adjusted} 件 ≤ 仓容/单批上限 ${cap} 件` : `候选 ${adjusted} 件超过仓容/单批上限 ${cap} 件，冲突需人工调整`);
  }
  if (params?.budget_limit !== null && params?.budget_limit !== undefined) {
    const budget = Number(params.budget_limit);
    if (unitCost !== null) {
      const cost = adjusted * unitCost;
      addCheck("budget_limit", "资金/预算约束", cost <= budget, cost <= budget ? `预计采购资金 ${fmtCurrency(cost)} ≤ 预算 ${fmtCurrency(budget)}` : `预计采购资金 ${fmtCurrency(cost)} 超过预算 ${fmtCurrency(budget)}，冲突需人工调整`);
    } else addCheck("budget_limit", "资金/预算约束", false, "配置了预算上限但缺少单件成本，无法验证资金约束");
  }
  const target = isDateStr(targetSellableDate) ? targetSellableDate : period.end;
  let candidateSim = null;
  if (baseSimulation?.simulatable && adjusted > 0) {
    candidateSim = simulateInventory({period, initial:I, safety:S, supplyItems:supplyFuture.items, demand, candidateBatches:[{qty:adjusted, expected_sellable_date:target, name:"建议补货候选"}]});
    if (candidateSim.firstShortage && baseSimulation.firstShortage) {
      const before = candidateSim.firstShortage.date < target || (candidateSim.firstShortage.date === target);
      addCheck("mid_period_gap", "逐日到货校验", !before && candidateSim.endBalance >= S, before ? `候选于 ${target} 销售前才可售，但 ${candidateSim.firstShortage.date} 已出现缺口 ${candidateSim.firstShortage.gap} 件` : `候选按期到货后逐日无缺口，期末 ${candidateSim.endBalance} 件`);
    } else if (candidateSim.firstShortage) {
      addCheck("mid_period_gap", "逐日到货校验", false, `候选到货后仍在 ${candidateSim.firstShortage.date} 出现缺口`);
    } else {
      addCheck("mid_period_gap", "逐日到货校验", true, `目标日 ${target} 销售前可售，逐日最低 ${candidateSim.minBalance.value} 件，期末 ${candidateSim.endBalance} 件`);
    }
  }
  const hardConflict = constraints.some(c => c.hard && !c.ok);
  return {
    available:true, initial:I, totalDemand:D, safety:S, existingSupply:A, raw:ivRound2(raw), rawQty, adjustedQty:adjusted,
    moq, casePack, targetSellableDate:target, adjustments, constraints, hardConflict, candidateSim,
    formula:{text:"Q = max(0, D + S − I − A)，向上取整", D, S, I, A, raw:ivRound2(raw), rawQty, adjustedQty:adjusted,
      textWithValues:`max(0, ${D} + ${S} − ${I} − ${A}) = ${ivRound2(raw)} → 向上取整 ${rawQty}${adjusted !== rawQty ? ` → 约束调整 ${adjusted}` : ""}`}
  };
}

export function inverseTimeline({params, targetSellableDate, periodStart = ""}) {
  const p = params || {};
  const prod = Number(p.lead_production_days || 0), prep = Number(p.lead_prep_days || 0), transit = Number(p.lead_transit_days || 0), recv = Number(p.lead_receiving_days || 0), buffer = Number(p.buffer_days || 0);
  const total = prod + prep + transit + recv + buffer;
  const target = isDateStr(targetSellableDate) ? targetSellableDate : "";
  const workdays = Number(p.workdays_only || 0) === 1;
  const shift = (base, days) => workdays ? ivAddWorkdays(base, days) : ivAddDays(base, days);
  let purchase = target ? shift(target, -total) : "";
  if (target && workdays && purchase) purchase = ivBackWorkday(purchase);
  const prodComplete = purchase ? shift(purchase, buffer + prod) : "";
  const readyShip = prodComplete ? shift(prodComplete, prep) : "";
  const arrival = readyShip ? shift(readyShip, transit) : "";
  const sellable = arrival ? shift(arrival, recv) : "";
  const milestones = target ? [
    {key:"purchase", label:"采购确认", date:purchase, offset:0},
    {key:"production_complete", label:"生产完成", date:prodComplete, offset:buffer + prod},
    {key:"ship", label:"发运", date:readyShip, offset:buffer + prod + prep},
    {key:"arrival", label:"到达目的仓", date:arrival, offset:buffer + prod + prep + transit},
    {key:"sellable", label:"预计可售", date:sellable, offset:total}
  ] : [];
  return {
    configured:total > 0, targetSellableDate:target, totalLeadDays:total,
    parts:{production:prod, prep, transit, receiving:recv, buffer}, workdaysOnly:workdays,
    latestStartDate:purchase, milestones, serialFormula:`生产 ${prod} + 备货 ${prep} + 运输 ${transit} + 接收 ${recv}${buffer ? ` + 缓冲 ${buffer}` : ""} = ${total} 天`,
    note:"各阶段按串行相加；并行任务需在参数中合并为同一阶段，避免重复累加。",
    missed: Boolean(periodStart && purchase && purchase < periodStart),
    missedMessage: periodStart && purchase && purchase < periodStart ? `按目标日 ${target} 倒推最晚启动 ${purchase}，已早于当前周期开始 ${periodStart}，常规周期来不及，请比较替代方案。` : ""
  };
}

export function transportComparison({qty, params, targetSellableDate, inputs = {}, context = null, unitContribution = null}) {
  const Q = Number(qty || 0);
  const p = params || {};
  const standardDays = Number(inputs.standard_days ?? p.standard_transit_days ?? 0);
  const standardUnit = Number(inputs.standard_cost ?? p.standard_freight_unit ?? 0);
  const expressDays = Number(inputs.express_days ?? p.express_transit_days ?? 0);
  const expressUnit = Number(inputs.express_cost ?? p.express_freight_unit ?? 0);
  const splitQtyRaw = inputs.split_express_qty;
  const splitExpressQty = splitQtyRaw === undefined || splitQtyRaw === null || splitQtyRaw === "" ? Math.min(Q, Math.ceil(Q * 0.3)) : Math.max(0, Math.min(Q, Number(splitQtyRaw)));
  const splitStandardQty = Math.max(0, Q - splitExpressQty);
  const target = isDateStr(targetSellableDate) ? targetSellableDate : "";
  const shipBase = target && standardDays > 0 ? ivAddDays(target, -standardDays) : target;
  const mk = (key, label, batches) => {
    const totalFreight = batches.reduce((a, b) => a + b.freight, 0);
    const totalQty = batches.reduce((a, b) => a + b.qty, 0);
    const dates = batches.map(b => b.expected_sellable_date).filter(Boolean).sort();
    return {
      key, label, batches, totalQty, totalFreight:ivRound2(totalFreight), avgPerUnit:totalQty > 0 ? ivRound2(totalFreight / totalQty) : null,
      expectedFirstDate:dates[0] || "", expectedFinalDate:dates[dates.length - 1] || "",
      days:batches.length ? Math.max(...batches.map(b => b.days)) : 0
    };
  };
  const mkBatch = (mode, q, days, unit) => ({
    mode, qty:q, days:Number(days || 0), unit_freight:Number(unit || 0), freight:Number(q || 0) * Number(unit || 0),
    expected_sellable_date: shipBase && Number(days || 0) > 0 ? (target && Number(days) === standardDays ? target : ivAddDays(shipBase, Number(days || 0))) : (target || "")
  });
  const options = [];
  if (standardDays > 0 || standardUnit > 0) options.push(mk("standard", IV_TRANSPORT_LABELS.standard, [mkBatch("standard", Q, standardDays, standardUnit)]));
  if ((expressDays > 0 || expressUnit > 0) && expressDays > 0 && expressDays < standardDays) options.push(mk("express", IV_TRANSPORT_LABELS.express, [mkBatch("express", Q, expressDays, expressUnit)]));
  else if ((expressDays > 0 || expressUnit > 0) && !standardDays) options.push(mk("express", IV_TRANSPORT_LABELS.express, [mkBatch("express", Q, expressDays, expressUnit)]));
  if (standardDays > 0 && expressDays > 0 && splitExpressQty > 0 && splitStandardQty > 0) {
    const batches = [mkBatch("express", splitExpressQty, expressDays, expressUnit), mkBatch("standard", splitStandardQty, standardDays, standardUnit)];
    options.push(mk("split_batch", IV_TRANSPORT_LABELS.split_batch, batches));
  }
  if (inputs.transfer_days && inputs.transfer_cost) options.push(mk("transfer", IV_TRANSPORT_LABELS.transfer, [mkBatch("transfer", Number(inputs.transfer_qty || Q), inputs.transfer_days, inputs.transfer_cost)]));
  const std = options.find(o => o.key === "standard") || options[0] || null;
  const baselineSim = context?.baseSimulation || null;
  const safety = context?.safety ?? null;
  for (const opt of options) {
    opt.incrementalFreightVsStandard = std ? ivRound2(opt.totalFreight - std.totalFreight) : null;
    opt.incrementalFreightPerUnit = std && opt.totalQty ? ivRound2(opt.incrementalFreightVsStandard / opt.totalQty) : null;
    if (context?.period && context?.demand && baselineSim?.simulatable) {
      const sim = simulateInventory({period:context.period, initial:context.initialStock, safety:context.safetyKnown ? context.safety : null, supplyItems:context.supplyItems || [], demand:context.demand, candidateBatches:opt.batches.map(b => ({...b, name:opt.label}))});
      opt.simulation = {endBalance:sim.endBalance, minBalance:sim.minBalance, firstShortage:sim.firstShortage, firstBelowSafety:sim.firstBelowSafety, hasMidGap:sim.hasMidGap};
      opt.deficitReduction = ivRound2(Math.max(0, Number(baselineSim.maxDeficit || 0) - Number(sim.maxDeficit || 0)));
      opt.avoidedUnits = opt.deficitReduction;
    } else { opt.deficitReduction = null; opt.avoidedUnits = null; }
    const uc = num(unitContribution);
    opt.unitContribution = uc;
    opt.avoidedContribution = uc !== null && opt.avoidedUnits !== null ? ivRound2(opt.avoidedUnits * uc) : null;
    opt.netIncrementalBenefit = opt.avoidedContribution !== null && opt.incrementalFreightVsStandard !== null ? ivRound2(opt.avoidedContribution - opt.incrementalFreightVsStandard) : null;
    opt.rankNote = "不保证排名；需考虑可延期成交、其他费用与执行可行性。";
  }
  return {
    qty:Q, targetSellableDate:target, shipBaseDate:shipBase, options, standardKey:std?.key || "",
    assumptions:{standardDays, standardUnit, expressDays, expressUnit, splitExpressQty, splitStandardQty, unitContribution:num(unitContribution)},
    note:"运输比较使用独立运输段天数与运费，不与生产+备货+运输+接收总周期混用；收益需结合边际贡献与实际可行性人工判断。"
  };
}

export const IV_AGE_BUCKETS = [
  {key:"0-30", label:"0–30 天", min:0, max:30}, {key:"31-60", label:"31–60 天", min:31, max:60},
  {key:"61-90", label:"61–90 天", min:61, max:90}, {key:"91-180", label:"91–180 天", min:91, max:180},
  {key:"180+", label:"180+ 天", min:181, max:999999}
];
export function ageSummary(ages, avgDaily) {
  const rows = ages || [];
  if (!rows.length) return {hasData:false, totalQty:null, buckets:[], over90Qty:null, capitalTied:null, over90Capital:null, missingCostQty:null, digestDays:null, note:"尚未录入库龄与入库成本数据，不填 0 或以销售成本替代。"};
  const buckets = IV_AGE_BUCKETS.map(b => ({
    ...b, qty:0, capital:0, missingCostQty:0, rows:0, pct:0, unitsWithCost:0,
    unknownQty:0
  }));
  let totalQty = 0, capital = 0, missingCostQty = 0, over90Qty = 0, over90Capital = 0, missingCostCapital = false, costBasis = new Set(), assumed = false;
  for (const r of rows) {
    const age = Number(r.age_days || 0), qty = Number(r.qty || 0), cost = num(r.unit_cost);
    const b = buckets.find(x => age >= x.min && age <= x.max) || buckets[buckets.length - 1];
    totalQty += qty; b.qty += qty; b.rows++;
    if (r.cost_basis) costBasis.add(r.cost_basis);
    if (!["actual", "invoice", "purchase_actual"].includes(String(r.cost_basis || ""))) assumed = true;
    if (cost === null) { missingCostQty += qty; b.missingCostQty += qty; b.unknownQty += qty; missingCostCapital = true; }
    else {
      const cap = qty * cost;
      capital += cap; b.capital += cap; b.unitsWithCost += qty;
      if (age > 90) { over90Qty += qty; over90Capital += cap; }
    }
    b.pct = 0;
  }
  for (const b of buckets) b.pct = totalQty > 0 ? b.qty / totalQty : null;
  const digestDays = avgDaily && avgDaily > 0 && totalQty > 0 ? ivRound2(totalQty / avgDaily) : (totalQty === 0 ? 0 : null);
  return {
    hasData:true, totalQty, buckets, over90Qty, over90Capital:ivRound2(over90Capital), capitalTied:missingCostCapital ? null : ivRound2(capital),
    capitalKnown:ivRound2(capital), missingCostQty, missingCostCapital, costBasis:[...costBasis],
    assumedCost:assumed, digestDays, digestNote:avgDaily === null ? "缺少有效日均销量，不能计算消化周期" : (avgDaily === 0 ? "有效日均为 0，不称无限消化" : `有效库存 ${totalQty} ÷ 有效日均 ${ivRound4(avgDaily)}`),
    note:"资金占用是库存成本占用，不是当期经营费用；P06 已计销售成本不重复扣减。未知库龄/成本不填零。"
  };
}

export function shipmentRollup(s) {
  const items = s.items || [];
  const sum = f => items.reduce((a, i) => a + Number(i[f] || 0), 0);
  const baseQty = {
    planned_ship_qty:items.length ? sum("planned_qty") : Number(s.planned_ship_qty || 0),
    actual_ship_qty:items.length ? sum("shipped_qty") : Number(s.actual_ship_qty || 0),
    received_qty:items.length ? sum("received_qty") : Number(s.received_qty || 0),
    sellable_qty:items.length ? sum("sellable_qty") : Number(s.sellable_qty || 0),
    pending_sellable_qty:items.length ? sum("pending_sellable_qty") : Number(s.pending_sellable_qty || 0),
    unreceived_qty:items.length ? sum("unreceived_qty") : Number(s.unreceived_qty || 0),
    damage_qty:items.length ? sum("damage_qty") : Number(s.damage_qty || 0)
  };
  const futureSupply = Math.max(0, baseQty.pending_sellable_qty + baseQty.unreceived_qty);
  const discrepancy = baseQty.actual_ship_qty - (baseQty.received_qty + baseQty.unreceived_qty + baseQty.damage_qty);
  return {...s, totals:baseQty, futureSupplyFromShipment:futureSupply, discrepancyQty:Math.round(discrepancy * 100) / 100};
}

export function shipmentsSummary(shipments) {
  const rows = (shipments || []).map(s => shipmentRollup(s));
  const active = rows.filter(s => !["cancelled", "sellable", "received"].includes(s.status));
  const sums = f => rows.reduce((a, r) => a + Number(r.totals[f] || 0), 0);
  return {
    rows, count:rows.length, activeCount:active.length,
    actualShipQty:sums("actual_ship_qty"), signedQty:sums("signed_qty"), receivedQty:sums("received_qty"),
    sellableQty:sums("sellable_qty"), pendingSellableQty:sums("pending_sellable_qty"), unreceivedQty:sums("unreceived_qty"),
    damageQty:sums("damage_qty"),
    futureSellableSupply:rows.reduce((a, r) => a + (Number(r.totals.pending_sellable_qty || 0) + Number(r.totals.unreceived_qty || 0)), 0)
  };
}

export async function unitContributionFromP06(db, owner, scope) {
  const rows = await allRows(db, `SELECT * FROM pp_business_daily WHERE ${IV_SCOPE_SQL} AND units > 0 ORDER BY stat_date DESC LIMIT 30`, ...ivScopeArgs(owner, scope));
  if (!rows.length) return null;
  let units = 0, contribution = 0, valid = 0;
  for (const r of rows) {
    const u = Number(r.units || 0);
    if (!(u > 0) || num(r.sale_price) === null) continue;
    const revenue = Number(r.sale_price) * u - Number(r.promo_discount || 0) - Number(r.refund_amount || 0);
    const direct = Number(r.referral_fee || 0) + Number(r.fulfillment_fee || 0) + (Number(r.cogs_unit || 0) + Number(r.other_unit_cost || 0)) * u + Number(r.extra_cost || 0) + Number(r.fixed_cost || 0);
    const ad = Number(r.ad_spend || 0);
    contribution += revenue - direct - ad; units += u; valid++;
  }
  if (!valid || units <= 0) return null;
  return {value:ivRound2(contribution / units), source:`P06 最近 ${valid} 条含销量经营日报（广告后贡献 ÷ 销量）`, units};
}

export function buildInventoryModel(data, period, opts = {}) {
  const salesDays = [7, 14, 30].includes(Number(opts.salesDays)) ? Number(opts.salesDays) : 30;
  const stock = latestStockSummary(data, period);
  const sales = salesStats(data.dailySales, period.start);
  const selectedSales = pickSalesWindow(sales, salesDays);
  const params = activeParams(data.params, period.start);
  const safety = effectiveSafety(params, selectedSales.avg);
  const demand = buildDemand(period, sales, data, opts.forecastVersionId || "");
  const supplyFuture = futureSupplySummary(data.supplyBatches, period.start, period.end);
  const baseSimulation = simulateInventory({period, initial:stock.fulfillable, safety:safety.known ? safety.qty : null, supplyItems:supplyFuture.items, demand});
  const targetSellableDate = isDateStr(opts.targetSellableDate) ? opts.targetSellableDate : period.end;
  const replenishment = calcReplenishment({stock, demand, safety, supplyFuture, params, period, targetSellableDate, baseSimulation});
  const timeline = inverseTimeline({params, targetSellableDate, periodStart:period.start});
  const age = ageSummary(data.ages, selectedSales.avg);
  const shipments = shipmentsSummary(data.shipments);
  const baseDays = baseSellableDays(stock.fulfillable, selectedSales.avg);
  const unitContribution = num(params?.unit_contribution) ?? num(opts.unitContribution);
  const previewQty = replenishment.available ? (replenishment.adjustedQty || replenishment.rawQty || 0) : 0;
  const transport = Q => transportComparison({
    qty:Q, params, targetSellableDate,
    inputs:{standard_days:params?.standard_transit_days, standard_cost:params?.standard_freight_unit, express_days:params?.express_transit_days, express_cost:params?.express_freight_unit},
    unitContribution,
    context:{period, initialStock:stock.fulfillable, safety:safety.qty, safetyKnown:safety.known, supplyItems:supplyFuture.items, demand, baseSimulation}
  });
  const transportPreview = previewQty > 0 && params ? transport(previewQty) : {qty:0, options:[], note:"缺少候选补货数量或运输参数"};
  const latestReport = (data.reports || []).find(r => r.report_type === "inventory_analysis") || null;
  return {
    period, salesDays, stock, sales, selectedSales, params, safety, demand, supplyFuture, baseSimulation,
    targetSellableDate, replenishment, timeline, age, shipments, baseDays, unitContribution,
    transportPreview, latestReport, activeForecastVersionId:demand.versionId, data
  };
}

export async function ivRecordAiRun(db, owner, scope, run) {
  const id = ivUid();
  await ivInsert(db, "iv_ai_runs", {id, ...ivScopeCols(owner, scope), report_type:run.reportType || "", report_id:run.reportId || "", plan_id:run.planId || "",
    provider:String(run.provider || "").slice(0, 80), model_id:String(run.modelId || "").slice(0, 120), status:run.status || "success",
    error:String(run.error || "").slice(0, 800), prompt_summary:String(run.promptSummary || "").slice(0, 300),
    input_json:JSON.stringify(run.input || {}).slice(0, 30000), output_json:JSON.stringify(run.output || {}).slice(0, 50000), latency_ms:Number(run.latencyMs || 0)});
  return id;
}
export async function ivCreateTask(db, owner, scope, product, customerName, {id = "", title, instructions, priority = 2, plannedDay = "", analysis = null, relation = "execute"}) {
  const taskId = id || ivUid();
  const existing = await oneRow(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", taskId, owner);
  if (existing) return {id:taskId, existed:true};
  const day = isDateStr(plannedDay) ? plannedDay : ivToday();
  const p = Number(priority) >= 1 && Number(priority) <= 3 ? Number(priority) : 2;
  await runDb(db, "INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json) VALUES(?,?,?,?,?,?,'pending',?,?,?,?,?,?,?)",
    taskId, owner, String(title).slice(0, 240), String(instructions).slice(0, 4000), p, day,
    scope.customerId || "", String(customerName || "").slice(0, 120), String(product?.storeId || scope.storeId || ""), String(product?.storeName || "").slice(0, 160),
    [product?.storeId || scope.storeId || "", product?.asin || scope.asin || "", product?.sku || scope.sku || ""].join("|"), "human", JSON.stringify(analysis || {}));
  await runDb(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", ivUid(), owner, taskId, "created", "P07 库存与货件", "由 P07 创建的人工待办（不自动执行外部采购、货件或物流写入）");
  return {id:taskId, existed:false};
}

export {fmtNum, fmtCurrency, fmtPct, parseJson, isDateStr, daysInclusive, allRows, oneRow, runDb};