// P04 市场与竞品：市场范围版本、竞品关联与人工观测、确定性需求/价格带/同口径比较、基础趋势、市场预警、AI 市场分析/发现竞品/深度分析与预测。
import {loadCompetitorSnapshots, parseCompetitorAsins, refreshCompetitors, renderCompetitorWorkspace, competitorRelationship, competitorPaging} from "./p04_competitors.mjs";
import {MARKET_REPORT_TYPES, DISCOVERY_STATUS, normalizeMarketReport, normalizeDeepReport, normalizeDiscovery, buildMarketPrompt, buildDiscoveryPrompt, buildKeywordPrompt, buildListingPrompt, buildRhythmPrompt, buildAlertPrompt, buildTrendNodePrompt, renderMarketReport, renderDeepReport, renderForecasts} from "./market_ai.mjs";

export const MARKET_CATEGORIES = {direct:"直接竞品", target:"目标竞品", potential:"潜在竞品"};
export const WATCH_LEVELS = {normal:"普通监控", focus:"重点关注"};
export const MONITOR_STATUS = {active:"监控中", paused:"已暂停", removed:"已取消关联"};
export const METRICS = {price:"售价", sales:"销量", bsr:"小类目 BSR", rating:"评分", reviews:"评论数"};
export const PRICE_TYPES = {buy_box:"Buy Box 售价", list:"标价/List Price", deal:"活动价/Deal", reference:"参考价"};
export const NATURES = {actual:"实际值", estimated:"估算值"};
export const EVENT_TYPES = {
  price_observation:"价格观察",
  promo_confirmed:"确认活动",
  promo_signal:"促销迹象（未确认）",
  bsr_observation:"排名观察",
  listing_change:"Listing 变化观察",
  other:"其他观察"
};
export const ALERT_TYPES = {
  price_change:"竞品涨跌价",
  sales_change:"竞品销量变化",
  bsr_change:"小类目排名变化",
  rating_change:"评分变化",
  reviews_change:"评论数变化",
  market_demand_change:"市场需求变化",
  promo_confirmed:"确认促销活动",
  promo_signal:"促销迹象",
  data_quality:"数据质量异常"
};
export const ALERT_STATUS = {new:"新发现", pending_confirm:"待确认", in_progress:"处理中", resolved:"已处理", observing:"继续观察"};
export const ALERT_SEVERITY = {pending:"待确认（阈值未配置）", high:"高", medium:"中", low:"低"};
export const FACT_STATUS = {fact:"事实", estimate:"估算", suspected:"推测/待确认", prediction:"预测"};

const PHASE1_DEFERRED = "P04 第二次交付已接入 AI 市场分析（W04/W05）与 AI 发现竞品（W07）、关键词/Listing/评论深度分析与运营节奏预测；模型仅基于已录入的真实数据、事实/估算标注与规则分析，缺失数据列入缺口，不伪造事实或外部执行。";

export function marketIsValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const pad2 = n => String(n).padStart(2, "0");
const dateStr = dt => `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
const addDays = (value, days) => {
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dateStr(dt);
};
const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const shiftYear = (value, delta) => {
  const [y, m, d] = value.split("-").map(Number);
  const targetYear = y + delta;
  const last = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
  return `${targetYear}-${pad2(m)}-${pad2(Math.min(d, last))}`;
};

export function normalizePeriod(searchParams, now = new Date()) {
  const mode = searchParams.get("period_mode") === "custom" ? "custom" : "month";
  const nowMonth = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}`;
  if (mode === "custom") {
    const ps = searchParams.get("ps") || "";
    const pe = searchParams.get("pe") || "";
    if (marketIsValidDate(ps) && marketIsValidDate(pe) && ps <= pe) {
      const length = daysBetween(ps, pe) + 1;
      const prevEnd = addDays(ps, -1);
      const prevStart = addDays(prevEnd, -(length - 1));
      return {mode, start: ps, end: pe, previousStart: prevStart, previousEnd: prevEnd, yoyStart: shiftYear(ps, -1), yoyEnd: shiftYear(pe, -1), month: "", label: `${ps} 至 ${pe}`, previousLabel: `${prevStart} 至 ${prevEnd}`};
    }
  }
  let month = searchParams.get("month") || nowMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) month = nowMonth;
  const [y, m] = month.split("-").map(Number);
  if (m < 1 || m > 12) month = nowMonth;
  const [yy, mm] = month.split("-").map(Number);
  const start = `${month}-01`;
  const end = dateStr(new Date(Date.UTC(yy, mm, 0)));
  const prev = new Date(Date.UTC(yy, mm - 2, 1));
  const prevStart = `${prev.getUTCFullYear()}-${pad2(prev.getUTCMonth() + 1)}-01`;
  const prevEnd = dateStr(new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 0)));
  const yoyStart = `${yy - 1}-${pad2(mm)}-01`;
  const yoyEnd = dateStr(new Date(Date.UTC(yy - 1, mm, 0)));
  return {mode: "month", month, start, end, previousStart: prevStart, previousEnd: prevEnd, yoyStart, yoyEnd, label: month, previousLabel: prevStart.slice(0, 7)};
}

export function periodParams(period) {
  return period.mode === "custom" ? {period_mode:"custom", ps:period.start, pe:period.end} : {period_mode:"month", month:period.month};
}

export function normalizeAsin(value) {
  return String(value || "").trim().toUpperCase();
}

export function formatNumber(value) {
  if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
  const n = Number(value);
  if (Number.isInteger(n)) return String(n);
  return n.toLocaleString("en-US", {maximumFractionDigits:2});
}

export function formatMetric(metric, obs) {
  if (!obs) return "待获取";
  const n = formatNumber(obs.value);
  if (metric === "price") return `${obs.currency || "USD"} ${n}（${PRICE_TYPES[obs.price_type] || obs.price_type || "未标价格类型"}）`;
  if (metric === "sales") return `${n} 件`;
  if (metric === "bsr") return `#${n}`;
  if (metric === "rating") return `${n} 星`;
  if (metric === "reviews") return `${n} 条`;
  return n;
}

function metricBoundsError(metric, value) {
  if (metric === "price" && !(value > 0)) return "售价必须大于 0。";
  if (metric === "sales" && !(value >= 0)) return "销量必须大于或等于 0。";
  if (metric === "bsr" && (!Number.isInteger(value) || value < 1)) return "小类目 BSR 必须为正整数。";
  if (metric === "rating" && !(value >= 0 && value <= 5)) return "评分必须在 0 至 5 之间。";
  if (metric === "reviews" && (!Number.isInteger(value) || value < 0)) return "评论数必须为非负整数。";
  return "";
}

function salesObservationsFor(observations, {competitorId, asin, self}, period) {
  return (observations || []).filter(o => o.metric === "sales" && o.period_start === period.start && o.period_end === period.end && (
    self ? o.subject_type === "self" : (o.subject_type === "competitor" && ((competitorId && o.competitor_id === competitorId) || (!o.competitor_id && normalizeAsin(o.subject_asin) === normalizeAsin(asin))))
  ));
}

function resolveSalesObservation(observations, subject, period) {
  const rows = salesObservationsFor(observations, subject, period);
  if (!rows.length) return {ok:false, reason:"无当期销量观察"};
  const unique = new Map();
  for (const row of rows) {
    const value = Number(row.value);
    if (!Number.isFinite(value) || value < 0) return {ok:false, reason:"销量数值无效"};
    if ((row.unit || "件") !== "件") return {ok:false, reason:"销量单位不是件，未纳入需求"};
    const key = `${value}|${row.nature}|${row.unit || "件"}|${row.source}`;
    if (!unique.has(key)) unique.set(key, row);
  }
  if (unique.size > 1) return {ok:false, reason:"同周期存在重复或不一致销量观测", conflict:true, rows};
  return {ok:true, obs:[...unique.values()][0]};
}

function comparableGrowth(currentSum, previousSum) {
  if (!Number.isFinite(previousSum)) return {status:"unavailable", growth_pct:null, note:"上期无可比固定样本"};
  if (previousSum <= 0) return {status:"zero_base", growth_pct:null, note:"上期合计为 0，不计算误导性增长率"};
  return {status:"ok", growth_pct:(currentSum - previousSum) / previousSum * 100};
}

function compareFixedSample({groupMembers, observations, period}) {
  if (!period) return {status:"unavailable", fixed_count:0, current_sum:null, previous_sum:null, growth_pct:null, note:"未选择上期"};
  let current = 0, previous = 0, count = 0;
  const dropped = [];
  for (const member of groupMembers) {
    const prev = resolveSalesObservation(observations, {competitorId:member.competitor_id, asin:member.asin, self:false}, period);
    if (!prev.ok) { dropped.push({asin:member.asin, reason:prev.reason}); continue; }
    if (prev.obs.nature !== member.nature || prev.obs.source !== member.source || (prev.obs.unit || "件") !== member.unit) {
      dropped.push({asin:member.asin, reason:"上期销量口径/来源/实际估算性质不一致"});
      continue;
    }
    current += Number(member.value);
    previous += Number(prev.obs.value);
    count++;
  }
  if (!count) return {status:"unavailable", fixed_count:0, current_sum:null, previous_sum:null, growth_pct:null, note:"上期无同口径固定样本", dropped};
  return {fixed_count:count, current_sum:current, previous_sum:previous, dropped, ...comparableGrowth(current, previous)};
}

function computeDemand({active, overlaps, duplicates, observations, period}) {
  const overlapIds = new Set();
  for (const pair of overlaps) { overlapIds.add(pair.parent_id); overlapIds.add(pair.child_id); }
  const members = [], gaps = [], conflicts = [];
  for (const comp of active) {
    if (overlapIds.has(comp.id)) continue;
    const resolved = resolveSalesObservation(observations, {competitorId:comp.id, asin:comp.asin, self:false}, period);
    if (!resolved.ok) {
      gaps.push({competitor_id:comp.id, asin:comp.asin, label:comp.internal_name || comp.asin, reason:resolved.reason, type:resolved.conflict ? "duplicate_conflict" : "missing_sales"});
      if (resolved.conflict) conflicts.push({competitor_id:comp.id, asin:comp.asin, label:comp.internal_name || comp.asin, rows:resolved.rows});
      continue;
    }
    const obs = resolved.obs;
    members.push({competitor_id:comp.id, asin:comp.asin, label:comp.internal_name || comp.asin, value:Number(obs.value), nature:obs.nature, source:obs.source, unit:obs.unit || "件", observed_at:obs.observed_at, uncertainty:obs.uncertainty || "", observation_id:obs.id});
  }
  for (const pair of overlaps) {
    const label = `${pair.parent_asin} / ${pair.child_asin}`;
    gaps.push({competitor_id:"", asin:pair.child_asin, label, reason:`父子样本重叠待核实（${pair.parent_asin} 与 ${pair.child_asin}），未纳入需求合计`, type:"overlap"});
  }
  const groupMap = new Map();
  for (const member of members) {
    const key = `${member.nature}|${member.source}|${member.unit}`;
    if (!groupMap.has(key)) groupMap.set(key, {nature:member.nature, source:member.source, unit:member.unit, total:0, sample_count:0, members:[]});
    const group = groupMap.get(key);
    group.total += member.value;
    group.sample_count++;
    group.members.push(member);
  }
  const groups = [...groupMap.values()].map(group => ({
    ...group,
    comparison:{
      previous:compareFixedSample({groupMembers:group.members, observations, period:{start:period.previousStart, end:period.previousEnd}}),
      yoy:compareFixedSample({groupMembers:group.members, observations, period:{start:period.yoyStart, end:period.yoyEnd}})
    }
  }));
  const activeCount = active.length;
  const validCount = members.length;
  const base = {
    status: groups.length === 0 ? "missing" : groups.length === 1 ? "ok" : "mixed",
    total: groups.length === 1 ? groups[0].total : null,
    groups,
    active_count: activeCount,
    valid_count: validCount,
    missing_count: ActiveCountMissing(activeCount, validCount),
    coverage_pct: activeCount ? validCount / activeCount * 100 : null,
    gaps,
    duplicates,
    overlaps,
    conflicts,
    note: groups.length === 0 ? "全部有效关联竞品均无当期销量，显示待获取，不按 0 计算。" : groups.length > 1 ? "实际/估算、来源或单位不一致的销量分组展示，不混算合计。" : ""
  };
  if (groups.length === 1) base.comparison = groups[0].comparison;
  return base;
}
function ActiveCountMissing(activeCount, validCount) { return Math.max(0, activeCount - validCount); }

function latestObservation(observations, {self, competitorId, asin, metric, period}) {
  const rows = (observations || []).filter(o => {
    if (o.metric !== metric) return false;
    if (self) { if (o.subject_type !== "self") return false; }
    else if (!(o.subject_type === "competitor" && ((competitorId && o.competitor_id === competitorId) || (!o.competitor_id && normalizeAsin(o.subject_asin) === normalizeAsin(asin))))) return false;
    if (metric === "sales") return o.period_start === period.start && o.period_end === period.end;
    const day = String(o.observed_at || "").slice(0, 10);
    return day >= period.start && day <= period.end;
  });
  rows.sort((a, b) => String(b.observed_at || "").localeCompare(String(a.observed_at || "")) || Number(b.created_at || 0) - Number(a.created_at || 0) || String(b.id).localeCompare(String(a.id)));
  if (!rows.length) return null;
  if (metric === "sales") {
    const unique = new Map();
    for (const row of rows) unique.set(`${row.value}|${row.nature}|${row.unit}|${row.source}`, row);
    if (unique.size > 1) return {...rows[0], conflict:true};
    return [...unique.values()][0];
  }
  return rows[0];
}

function computePriceBand({active, overlaps, observations, period}) {
  const overlapIds = new Set();
  for (const pair of overlaps) { overlapIds.add(pair.parent_id); overlapIds.add(pair.child_id); }
  const latestByKey = new Map();
  for (const comp of active) {
    if (overlapIds.has(comp.id)) continue;
    const priceRows = (observations || []).filter(o => o.metric === "price" && o.subject_type === "competitor" && ((o.competitor_id && o.competitor_id === comp.id) || (!o.competitor_id && normalizeAsin(o.subject_asin) === normalizeAsin(comp.asin))) && String(o.observed_at || "").slice(0, 10) >= period.start && String(o.observed_at || "").slice(0, 10) <= period.end);
    priceRows.sort((a, b) => String(b.observed_at || "").localeCompare(String(a.observed_at || "")) || Number(b.created_at || 0) - Number(a.created_at || 0) || String(b.id).localeCompare(String(a.id)));
    for (const row of priceRows) {
      const key = `${comp.id}|${row.currency || "USD"}|${row.price_type || "unspecified"}`;
      if (!latestByKey.has(key)) latestByKey.set(key, {competitor_id:comp.id, asin:comp.asin, label:comp.internal_name || comp.asin, value:Number(row.value), currency:row.currency || "USD", price_type:row.price_type || "unspecified", observed_at:row.observed_at, nature:row.nature, source:row.source, observation_id:row.id});
    }
  }
  const groups = new Map();
  for (const item of latestByKey.values()) {
    const key = `${item.currency}|${item.price_type}`;
    if (!groups.has(key)) groups.set(key, {currency:item.currency, price_type:item.price_type, items:[]});
    groups.get(key).items.push(item);
  }
  return [...groups.values()].map(group => {
    const items = group.items.sort((a, b) => a.value - b.value);
    const min = items[0].value, max = items[items.length - 1].value;
    const span = max - min;
    const distribution = {low:0, mid:0, high:0};
    for (const item of items) {
      if (span === 0) distribution.low++;
      else if (item.value <= min + span / 3) distribution.low++;
      else if (item.value <= min + span * 2 / 3) distribution.mid++;
      else distribution.high++;
    }
    return {...group, count:items.length, min, max, items, distribution};
  });
}

export function computeMarketModel({competitors, observations, period}) {
  const seen = new Map(), active = [], duplicates = [];
  for (const comp of competitors || []) {
    if (comp.monitor_status !== "active") continue;
    const asin = normalizeAsin(comp.asin);
    if (seen.has(asin)) {
      const existing = duplicates.find(d => d.asin === asin);
      if (existing) existing.ids.push(comp.id);
      else duplicates.push({asin, ids:[seen.get(asin).id, comp.id]});
      continue;
    }
    seen.set(asin, comp);
    active.push(comp);
  }
  const overlaps = [];
  for (const comp of active) {
    const parentAsin = normalizeAsin(comp.parent_asin);
    if (parentAsin && parentAsin !== normalizeAsin(comp.asin) && seen.has(parentAsin)) {
      const parent = seen.get(parentAsin);
      overlaps.push({parent_id:parent.id, parent_asin:parent.asin, child_id:comp.id, child_asin:comp.asin});
    }
  }
  const paused = (competitors || []).filter(c => c.monitor_status === "paused");
  const demand = computeDemand({active, overlaps, duplicates, observations, period});
  const ownSalesResolved = resolveSalesObservation(observations, {self:true}, period);
  let ownShare = {status:"missing", share_pct:null, note:"缺少自身当期实际销量，未计算样本份额"};
  if (ownSalesResolved.ok) {
    const own = ownSalesResolved.obs;
    if (demand.status === "ok" && demand.groups.length === 1) {
      const group = demand.groups[0];
      if (own.nature !== group.nature) ownShare = {status:"incompatible", share_pct:null, own_value:Number(own.value), own_obs:own, note:"自身销量与竞品样本的实际/估算性质不一致，未混合计算份额"};
      else if ((own.unit || "件") !== group.unit) ownShare = {status:"incompatible", share_pct:null, own_value:Number(own.value), own_obs:own, note:"自身销量单位与样本不一致，未计算份额"};
      else {
        const denom = Number(own.value) + group.total;
        ownShare = {status:"ok", share_pct:denom > 0 ? Number(own.value) / denom * 100 : null, own_value:Number(own.value), own_obs:own, note:"自身在监控样本中的销量份额，仅代表当前监控样本，不代表 Amazon 全类目市场份额。"};
      }
    } else if (demand.status === "mixed") ownShare = {status:"incompatible", share_pct:null, own_value:Number(own.value), own_obs:own, note:"竞品样本存在多个不可混算口径，未计算份额"};
  }
  const priceBand = computePriceBand({active, overlaps, observations, period});
  const ownBsr = latestObservation(observations, {self:true, metric:"bsr", period});
  const ownMetrics = {
    price:latestObservation(observations, {self:true, metric:"price", period}),
    sales:ownSalesResolved.ok ? ownSalesResolved.obs : null,
    bsr:ownBsr,
    rating:latestObservation(observations, {self:true, metric:"rating", period}),
    reviews:latestObservation(observations, {self:true, metric:"reviews", period})
  };
  return {
    period,
    active, paused, duplicates, overlaps,
    demand, ownSales:ownSalesResolved, ownShare, priceBand, ownBsr, ownMetrics,
    monitored:{active_count:active.length, paused_count:paused.length, valid_sales_count:demand.valid_count, missing_sales_count:demand.missing_count, duplicate_count:duplicates.length, overlap_count:overlaps.length, coverage_pct:demand.coverage_pct}
  };
}

export function computeComparableRows({competitors, observations, events, period, selectedIds}) {
  const active = (competitors || []).filter(c => c.monitor_status !== "removed");
  const ids = Array.isArray(selectedIds) ? selectedIds.filter(Boolean) : [];
  const chosen = ids.length ? active.filter(c => ids.includes(c.id)) : active;
  const rows = [];
  const buildRow = (subject) => {
    const metrics = {};
    for (const metric of ["price", "sales", "bsr", "rating", "reviews"]) metrics[metric] = latestObservation(observations, {self:subject.self, competitorId:subject.id, asin:subject.asin, metric, period});
    const eventRows = (events || []).filter(e => (subject.self ? e.subject_type === "self" : (e.competitor_id === subject.id || normalizeAsin(e.subject_asin) === normalizeAsin(subject.asin))) && String(e.observed_at || "").slice(0, 10) >= period.start && String(e.observed_at || "").slice(0, 10) <= period.end).sort((a, b) => String(b.observed_at).localeCompare(String(a.observed_at)));
    return {self:Boolean(subject.self), id:subject.id || "", asin:subject.asin, label:subject.label, category:subject.category || "", watch_level:subject.watch_level || "", metrics, latest_event:eventRows[0] || null};
  };
  rows.push(buildRow({self:true, asin:"", label:"自身（基准）"}));
  for (const comp of chosen) rows.push(buildRow({self:false, id:comp.id, asin:comp.asin, label:comp.internal_name || comp.asin, category:comp.category, watch_level:comp.watch_level}));
  const warnings = [];
  const priceRows = rows.map(r => r.metrics.price).filter(Boolean);
  if (new Set(priceRows.map(o => o.currency || "USD")).size > 1) warnings.push("售价币种不一致：已按原币种展示，不做直接高低排序。");
  if (new Set(priceRows.map(o => o.price_type || "未标")).size > 1) warnings.push("售价价格类型不一致（如 Buy Box 与标价/活动价）：分组口径不可直接比较。");
  const salesRows = rows.map(r => r.metrics.sales).filter(Boolean);
  if (new Set(salesRows.map(o => o.nature)).size > 1) warnings.push("销量包含实际值与估算值：已分别标注性质，不混算合计或排序。");
  if (new Set(salesRows.map(o => o.unit || "件")).size > 1) warnings.push("销量单位不一致：不做直接排序。");
  const bsrRows = rows.map(r => r.metrics.bsr).filter(Boolean);
  if (new Set(bsrRows.map(o => o.category_id || "未标")).size > 1) warnings.push("BSR 类目 ID 不一致：不可直接比较排名。");
  if (rows.some(r => !r.metrics.sales || !r.metrics.price)) warnings.push("部分对象缺少同周期售价或销量：缺失不按 0 计算，未给出误导性排序。");
  return {rows, warnings};
}

export function buildAlertCandidates({competitors, observations, events, period, model}) {
  const active = (competitors || []).filter(c => c.monitor_status === "active");
  const candidates = [];
  const push = item => { if (item && item.dedupe_key) candidates.push(item); };
  const sortedObs = list => [...(list || [])].sort((a, b) => String(a.observed_at || a.period_end || "").localeCompare(String(b.observed_at || b.period_end || "")) || Number(a.created_at || 0) - Number(b.created_at || 0) || String(a.id).localeCompare(String(b.id)));
  const changePct = (oldValue, newValue) => oldValue !== 0 ? (newValue - oldValue) / oldValue * 100 : null;
  for (const comp of active) {
    const label = comp.internal_name || comp.asin;
    const compObs = (observations || []).filter(o => o.subject_type === "competitor" && ((o.competitor_id && o.competitor_id === comp.id) || (!o.competitor_id && normalizeAsin(o.subject_asin) === normalizeAsin(comp.asin))));
    // 价格变化：同币种、同价格类型，最近两次不同值
    const priceGroups = new Map();
    for (const o of compObs.filter(o => o.metric === "price")) {
      const key = `${o.currency || "USD"}|${o.price_type || "unspecified"}`;
      if (!priceGroups.has(key)) priceGroups.set(key, []);
      priceGroups.get(key).push(o);
    }
    for (const [key, list] of priceGroups) {
      const sorted = sortedObs(list);
      if (sorted.length < 2) continue;
      const prev = sorted[sorted.length - 2], last = sorted[sorted.length - 1];
      if (Number(prev.value) === Number(last.value)) continue;
      const pct = changePct(Number(prev.value), Number(last.value));
      const oldV = Number(prev.value), newV = Number(last.value);
      push({
        competitor_id:comp.id, subject_type:"competitor", subject_asin:comp.asin, subject_label:label,
        alert_type:"price_change", severity:"pending", status:"new", fact_status:last.nature === "actual" ? "fact" : "estimate",
        title:`${label} 价格由 ${oldV} 变为 ${newV} ${last.currency || "USD"}${pct === null ? "" : `（${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%）`}`,
        summary:`${PRICE_TYPES[last.price_type] || "价格"}：${formatMetric("price", prev)} → ${formatMetric("price", last)}；观察日期 ${String(prev.observed_at).slice(0,10)} → ${String(last.observed_at).slice(0,10)}。`,
        observed_at:last.observed_at, period_start:period.start, period_end:period.end, metric:"price", unit:last.currency || "USD",
        old_value:oldV, new_value:newV, change_abs:newV - oldV, change_pct:pct,
        impact:"可能影响自身价格竞争力、转化与利润；价格类型或活动资格未核实前不作因果判断。",
        suggestion:"核实价格类型、持续时间、活动资格及自身利润，不直接跟价；必要时进入 P03 评估调整。",
        rule_basis:"基础变化识别：同一竞品同币种同价格类型最近两次不同观察；未配置知识阈值，优先级待确认。",
        evidence_json:JSON.stringify({competitor_asin:comp.asin, previous:{id:prev.id, value:oldV, observed_at:prev.observed_at, nature:prev.nature, source:prev.source}, current:{id:last.id, value:newV, observed_at:last.observed_at, nature:last.nature, source:last.source}, price_type:last.price_type || "", currency:last.currency || "USD"}),
        dedupe_key:`price_change|${comp.asin}|${key}|${prev.id}|${last.id}`
      });
    }
    // 销量、BSR、评分、评论变化：最近两次观察/周期
    for (const metric of ["sales", "bsr", "rating", "reviews"]) {
      let list = compObs.filter(o => o.metric === metric);
      if (metric === "bsr") {
        const groups = new Map();
        for (const o of list) { const k = o.category_id || "unspecified"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); }
        for (const [cat, rows] of groups) buildMetricChange(rows, metric, cat);
      } else buildMetricChange(list, metric, "");
    }
    function buildMetricChange(list, metric, cat) {
      const sorted = metric === "sales"
        ? [...list].sort((a, b) => String(a.period_end || a.observed_at).localeCompare(String(b.period_end || b.observed_at)) || Number(a.created_at || 0) - Number(b.created_at || 0) || String(a.id).localeCompare(String(b.id)))
        : sortedObs(list);
      if (sorted.length < 2) return;
      const prev = sorted[sorted.length - 2], last = sorted[sorted.length - 1];
      if (Number(prev.value) === Number(last.value)) return;
      const oldV = Number(prev.value), newV = Number(last.value);
      const pct = changePct(oldV, newV);
      let title, summary, impact, suggestion;
      if (metric === "sales") {
        title = `${label} 销量 ${oldV} → ${newV} 件${pct === null ? "" : `（${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%）`}`;
        summary = `销量 ${formatMetric("sales", prev)} → ${formatMetric("sales", last)}；周期 ${prev.period_start}~${prev.period_end} → ${last.period_start}~${last.period_end}；性质 ${NATURES[prev.nature] || prev.nature} → ${NATURES[last.nature] || last.nature}。`;
        impact = "可能改变竞争压力或市场机会；实际/估算口径与来源需一起判断。";
        suggestion = "核实销量来源、估算误差与样本覆盖，结合自身流量、转化及库存评估影响。";
      } else if (metric === "bsr") {
        const diff = oldV - newV;
        title = `${label} 小类目 BSR ${oldV} → ${newV}（${diff > 0 ? `名次改善 ${Math.abs(diff)} 位` : diff < 0 ? `名次下降 ${Math.abs(diff)} 位` : "持平"}）`;
        summary = `同一小类目 ${cat || "未填类目 ID"}：BSR #${oldV} → #${newV}；类目一致性仍需核实。`;
        impact = "排名变化可能反映销量或竞争变化；不能据此单独确认原因。";
        suggestion = "核对类目 ID、销量、价格与活动观察，结合自身排名变化判断是否调整计划。";
      } else if (metric === "rating") {
        title = `${label} 评分 ${oldV} → ${newV}`;
        summary = `评分 ${oldV} 星 → ${newV} 星；观察日期 ${String(prev.observed_at).slice(0,10)} → ${String(last.observed_at).slice(0,10)}。`;
        impact = "可能影响转化与竞争力，需结合评论内容核实（评论内容接口未接入时标待核实）。";
        suggestion = "核实评分来源及评论变化，评估是否形成质量风险或机会。";
      } else {
        title = `${label} 评论数 ${oldV} → ${newV} 条（${newV - oldV >= 0 ? "+" : ""}${newV - oldV}）`;
        summary = `评论数 ${oldV} 条 → ${newV} 条；观察日期 ${String(prev.observed_at).slice(0,10)} → ${String(last.observed_at).slice(0,10)}。`;
        impact = "可能反映销售积累或评价节奏变化，需结合真实评论内容与销量核实。";
        suggestion = "核实评论来源、评分变化及真实评论内容，判断竞争影响。";
      }
      push({
        competitor_id:comp.id, subject_type:"competitor", subject_asin:comp.asin, subject_label:label,
        alert_type:`${metric}_change`, severity:"pending", status:"new", fact_status:last.nature === "actual" ? "fact" : "estimate",
        title, summary, observed_at:last.observed_at || last.period_end, period_start:period.start, period_end:period.end, metric, unit:last.unit || (metric === "sales" ? "件" : metric === "bsr" ? "名" : metric === "rating" ? "星" : "条"),
        old_value:oldV, new_value:newV, change_abs:newV - oldV, change_pct:pct, impact, suggestion,
        rule_basis:"基础变化识别：同一竞品同口径最近两次不同观察；未配置知识阈值，优先级待确认。",
        evidence_json:JSON.stringify({competitor_asin:comp.asin, category_id:cat || undefined, previous:{id:prev.id, value:oldV, observed_at:prev.observed_at || prev.period_end, period_start:prev.period_start, period_end:prev.period_end, nature:prev.nature, source:prev.source}, current:{id:last.id, value:newV, observed_at:last.observed_at || last.period_end, period_start:last.period_start, period_end:last.period_end, nature:last.nature, source:last.source}}),
        dedupe_key:`${metric}_change|${comp.asin}|${cat}|${prev.id}|${last.id}`
      });
    }
    // 人工观察事件 -> 促销确认/迹象
    for (const ev of (events || []).filter(e => e.competitor_id === comp.id && ["promo_confirmed", "promo_signal"].includes(e.event_type))) {
      const confirmed = ev.event_type === "promo_confirmed";
      push({
        competitor_id:comp.id, subject_type:"competitor", subject_asin:comp.asin, subject_label:label,
        alert_type:ev.event_type, severity:"pending", status:"new", fact_status:confirmed ? "fact" : "suspected",
        title:`${label} ${confirmed ? "确认活动" : "促销迹象"}：${String(ev.fact_text).slice(0, 60)}`,
        summary:`人工观察于 ${ev.observed_at}：${ev.fact_text}${ev.known_start || ev.known_end ? `；已知活动日期 ${ev.known_start || "未知"} 至 ${ev.known_end || "未知"}（仅记录已知日期）` : "；活动起止未知"}`,
        observed_at:ev.observed_at, period_start:period.start, period_end:period.end, metric:"promo", unit:"",
        impact:confirmed ? "已确认活动可能影响短期价格与销量，需结合自身活动与利润评估。" : "仅为促销迹象/推测，需核实是否官方活动及持续期。",
        suggestion:confirmed ? "核实活动资格、价格与持续期，评估自身推广/活动与计划调整。" : "继续观察或核实证据，不将迹象当作已确认活动。",
        rule_basis:"人工观察事件；区分确认活动与促销迹象；未配置知识阈值，优先级待确认。",
        evidence_json:JSON.stringify({event_id:ev.id, event_type:ev.event_type, observed_at:ev.observed_at, source:ev.source, source_ref:ev.source_ref, known_start:ev.known_start, known_end:ev.known_end}),
        dedupe_key:`event|${ev.event_type}|${ev.id}`
      });
    }
  }
  // 数据质量异常：缺失销量、重复/冲突、父子重叠
  if (model) {
    for (const gap of model.demand.gaps.filter(g => g.type === "missing_sales")) {
      push({
        competitor_id:gap.competitor_id, subject_type:"competitor", subject_asin:gap.asin, subject_label:gap.label,
        alert_type:"data_quality", severity:"pending", status:"new", fact_status:"fact",
        title:`${gap.label} 缺少当期销量数据`,
        summary:`统计周期 ${period.start} 至 ${period.end} 无有效销量观察；${gap.reason}。缺失不按 0 计算。`,
        observed_at:period.end, period_start:period.start, period_end:period.end, metric:"sales", unit:"件",
        old_value:null, new_value:null, change_abs:null, change_pct:null,
        impact:"市场需求覆盖不足，需求合计仅代表有效样本，不能当作完整监控市场。",
        suggestion:"补充核实销量观测数据，或确认该竞品是否仍应纳入监控样本。",
        rule_basis:"确定性数据质量校验：有效关联竞品在统计周期缺少销量。",
        evidence_json:JSON.stringify({reason:gap.reason, period_start:period.start, period_end:period.end}),
        dedupe_key:`data_quality|missing_sales|${period.start}|${period.end}|${gap.asin}`
      });
    }
    for (const conflict of model.demand.conflicts || []) {
      push({
        competitor_id:conflict.competitor_id, subject_type:"competitor", subject_asin:conflict.asin, subject_label:conflict.label,
        alert_type:"data_quality", severity:"pending", status:"new", fact_status:"fact",
        title:`${conflict.label} 同周期销量观测重复或不一致`,
        summary:`统计周期 ${period.start} 至 ${period.end} 存在多条不一致销量观测，已排除出需求合计待核实。`,
        observed_at:period.end, period_start:period.start, period_end:period.end, metric:"sales", unit:"件",
        impact:"若不核实会造成重复计数或错误需求规模。",
        suggestion:"核实来源、周期与口径，保留一条有效观测或记录差异原因。",
        rule_basis:"确定性去重校验：同站点 ASIN 同周期多条不一致销量未合并。",
        evidence_json:JSON.stringify({observation_ids:(conflict.rows || []).map(r => r.id)}),
        dedupe_key:`data_quality|duplicate_sales|${period.start}|${period.end}|${conflict.asin}`
      });
    }
    for (const dup of model.duplicates || []) {
      push({
        competitor_id:"", subject_type:"market", subject_asin:dup.asin, subject_label:dup.asin,
        alert_type:"data_quality", severity:"pending", status:"new", fact_status:"fact",
        title:`竞品样本存在重复 ASIN ${dup.asin}`,
        summary:`站点+ASIN 重复，已按 ASIN 去重计数；重复记录 ID：${dup.ids.join("、")}。`,
        observed_at:period.end, period_start:period.start, period_end:period.end, metric:"", unit:"",
        impact:"重复样本会高估市场需求，已去重但需核实关联记录。",
        suggestion:"核实并取消重复关联，只保留一条有效监控关系。",
        rule_basis:"确定性去重校验：同站点 ASIN 只计一次。",
        evidence_json:JSON.stringify({duplicate_ids:dup.ids, asin:dup.asin}),
        dedupe_key:`data_quality|duplicate_asin|${period.start}|${period.end}|${dup.asin}`
      });
    }
    for (const pair of model.overlaps || []) {
      push({
        competitor_id:pair.child_id, subject_type:"market", subject_asin:pair.child_asin, subject_label:`${pair.parent_asin} / ${pair.child_asin}`,
        alert_type:"data_quality", severity:"pending", status:"new", fact_status:"fact",
        title:`父子样本重叠待核实：${pair.parent_asin} / ${pair.child_asin}`,
        summary:"同一父子关系中父体与子体同时关联，销量可能重叠；无可验证非重叠销量，两者均未纳入需求合计。",
        observed_at:period.end, period_start:period.start, period_end:period.end, metric:"sales", unit:"件",
        impact:"父子销量重叠会重复计算需求。",
        suggestion:"核实真实父子关系与可验证非重叠销量，必要时取消其中一个关联或补充非重叠说明。",
        rule_basis:"确定性样本校验：父子重叠且无非重叠销量凭证时标待核实。",
        evidence_json:JSON.stringify(pair),
        dedupe_key:`data_quality|parent_child_overlap|${period.start}|${period.end}|${pair.parent_asin}|${pair.child_asin}`
      });
    }
    const demand = model.demand;
    if (demand.status === "ok" && demand.groups.length === 1) {
      const group = demand.groups[0];
      const comp = group.comparison?.previous;
      if (comp && comp.status === "ok" && comp.fixed_count > 0 && Number(comp.current_sum) !== Number(comp.previous_sum)) {
        const pct = comp.growth_pct;
        push({
          competitor_id:"", subject_type:"market", subject_asin:"", subject_label:"监控样本市场",
          alert_type:"market_demand_change", severity:"pending", status:"new", fact_status:group.nature === "actual" ? "fact" : "estimate",
          title:`固定样本市场需求 ${comp.previous_sum} → ${comp.current_sum} ${group.unit}${pct === null ? "" : `（${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%）`}`,
          summary:`固定样本 ${comp.fixed_count}/${demand.active_count} 个有效竞品，同口径（${NATURES[group.nature] || group.nature}，来源：${group.source}）上期 ${comp.previous_sum} → 本期 ${comp.current_sum} ${group.unit}；当前覆盖 ${demand.valid_count}/${demand.active_count}。样本变化与同样本趋势分开记录。`,
          observed_at:period.end, period_start:period.start, period_end:period.end, metric:"sales", unit:group.unit,
          old_value:Number(comp.previous_sum), new_value:Number(comp.current_sum), change_abs:Number(comp.current_sum) - Number(comp.previous_sum), change_pct:pct,
          impact:"监控样本需求变化可能带来推广机会或竞争压力；不等于 Amazon 全类目市场变化。",
          suggestion:"核实季节性、估算误差与样本覆盖，结合自身流量、转化、库存及利润评估是否调整计划。",
          rule_basis:"确定性固定样本对比：仅纳入两期同口径均有效的固定竞品；未配置知识阈值，优先级待确认。",
          evidence_json:JSON.stringify({group:{nature:group.nature, source:group.source, unit:group.unit}, fixed_count:comp.fixed_count, current_sum:comp.current_sum, previous_sum:comp.previous_sum, fixed_members:group.members.map(m => m.asin), dropped:comp.dropped || [], period:{start:period.start, end:period.end, previous_start:period.previousStart, previous_end:period.previousEnd}}),
          dedupe_key:`market_demand_change|${period.start}|${period.end}|${period.previousStart}|${period.previousEnd}|${group.nature}|${group.source}|${comp.fixed_count}|${comp.previous_sum}|${comp.current_sum}`
        });
      }
    }
  }
  return candidates;
}

const SCOPE_COLUMNS = ["owner_id","connection_name","customer_id","store_id","marketplace_id","asin","sku"];
function scopeArgs(owner, scope) {
  return [owner, scope.connectionName || "", scope.customerId, scope.storeId, scope.marketplaceId || "ATVPDKIKX0DER", scope.asin, scope.sku];
}
function selfArgs(owner, scope) {
  return [owner, scope.connectionName || "", scope.customerId, scope.storeId, scope.marketplaceId || "ATVPDKIKX0DER", scope.asin, scope.sku];
}
async function allRows(db, sql, ...args) {
  return (await db.prepare(sql).bind(...args).all()).results || [];
}
async function oneRow(db, sql, ...args) {
  return await db.prepare(sql).bind(...args).first() || null;
}
async function runDb(db, sql, ...args) {
  return await db.prepare(sql).bind(...args).run();
}
function productLabel(product) {
  return product?.manualName || product?.title || product?.localName || product?.asin || "当前产品";
}
function trimField(form, name, max) {
  return String(form.get(name) || "").trim().slice(0, max);
}
function parseOptionalNumber(value, label) {
  const text = String(value || "").trim();
  if (!text) return {ok:true, value:null};
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return {ok:false, error:`${label}必须为非负数字。`};
  return {ok:true, value:n};
}
function formPeriod(searchParamsLike) {
  const params = new URLSearchParams();
  for (const key of ["period_mode", "month", "ps", "pe"]) {
    const value = searchParamsLike.get ? searchParamsLike.get(key) : searchParamsLike[key];
    if (value !== undefined && value !== null && value !== "") params.set(key, value);
  }
  return normalizePeriod(params);
}
function periodQueryFromForm(form) {
  const out = {};
  for (const key of ["period_mode", "month", "ps", "pe"]) {
    const value = form.get(key);
    if (value) out[key] = value;
  }
  return out;
}

export async function loadMarketData(db, owner, scope, period) {
  const scopeWhere = "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?";
  const ownerScopeWhere = "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
  const [scopes, competitors, observations, events, alerts, competitorHistory, alertEvents, linkedTasks, reportTasks, aiReports, discoveryCandidates, keywordObservations, listingSnapshots, reviewRecords, aiRuns, modelRows, activeGoals, activePlans, verifiedRules] = await Promise.all([
    allRows(db, `SELECT * FROM market_scopes WHERE ${scopeWhere} ORDER BY version DESC`, ...scopeArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_competitors WHERE ${ownerScopeWhere} ORDER BY CASE monitor_status WHEN 'removed' THEN 2 WHEN 'paused' THEN 1 ELSE 0 END, created_at, id`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_metric_observations WHERE ${ownerScopeWhere} ORDER BY observed_at DESC, created_at DESC, id DESC`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_observations WHERE ${ownerScopeWhere} ORDER BY observed_at DESC, created_at DESC, id DESC`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_alerts WHERE ${ownerScopeWhere} ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'pending_confirm' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'observing' THEN 3 ELSE 4 END, observed_at DESC, created_at DESC, id DESC`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_competitor_history WHERE owner_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? ORDER BY created_at DESC, id DESC LIMIT 200`, owner, scope.customerId, scope.storeId, scope.marketplaceId || "ATVPDKIKX0DER", scope.asin, scope.sku),
    allRows(db, `SELECT e.* FROM market_alert_events e JOIN market_alerts a ON a.id=e.alert_id WHERE a.owner_id=? AND a.connection_name=? AND a.customer_id=? AND a.store_id=? AND a.marketplace_id=? AND a.self_asin=? AND a.self_sku=? ORDER BY e.created_at DESC, e.id DESC`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT t.id,t.title,t.status,t.priority,t.planned_day,t.executor,t.product_ref FROM tasks t WHERE t.owner_id=? AND t.id IN (SELECT task_id FROM market_alerts WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND task_id!='')`, owner, ...selfArgs(owner, scope)),
    allRows(db, `SELECT t.id,t.title,t.status,t.priority,t.planned_day,t.executor,t.product_ref FROM tasks t WHERE t.owner_id=? AND t.id IN (SELECT task_id FROM market_ai_reports WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND task_id!='')`, owner, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_ai_reports WHERE ${ownerScopeWhere} ORDER BY created_at DESC, id DESC LIMIT 120`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_discovery_candidates WHERE ${ownerScopeWhere} ORDER BY created_at DESC, id DESC LIMIT 200`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_keyword_observations WHERE ${ownerScopeWhere} ORDER BY observed_at DESC, created_at DESC, id DESC`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_listing_snapshots WHERE ${ownerScopeWhere} ORDER BY observed_at DESC, created_at DESC, id DESC`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_review_records WHERE ${ownerScopeWhere} ORDER BY review_date DESC, created_at DESC, id DESC`, ...selfArgs(owner, scope)),
    allRows(db, `SELECT * FROM market_ai_runs WHERE ${ownerScopeWhere} ORDER BY created_at DESC, id DESC LIMIT 120`, ...selfArgs(owner, scope)),
    allRows(db, "SELECT model,provider,verified_at FROM model_connections WHERE owner_id=? ORDER BY verified_at DESC", owner),
    allRows(db, "SELECT * FROM operation_goals WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=? AND status='active' ORDER BY version DESC LIMIT 1", ...scopeArgs(owner, scope)),
    allRows(db, "SELECT * FROM operation_plans WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=? AND status='active' ORDER BY version DESC LIMIT 1", ...scopeArgs(owner, scope)),
    allRows(db, "SELECT id,name,rule_type,value_json,source,version,condition,effective_from,effective_to,status FROM operation_rules WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=? AND status='verified' ORDER BY created_at DESC LIMIT 30", ...scopeArgs(owner, scope))
  ]);
  const model = computeMarketModel({competitors, observations, period});
  const allTasks = [...linkedTasks, ...reportTasks].filter((t, i, arr) => arr.findIndex(x => x.id === t.id) === i);
  const taskMap = Object.fromEntries(allTasks.map(t => [t.id, t]));
  return {scopes, competitors, observations, events, alerts, competitorHistory, alertEvents, taskMap, model, period, aiReports, discoveryCandidates, keywordObservations, listingSnapshots, reviewRecords, aiRuns, modelRows, activeGoals, activePlans, verifiedRules};
}

async function latestScope(db, owner, scope) {
  return await oneRow(db, "SELECT * FROM market_scopes WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=? ORDER BY version DESC LIMIT 1", ...scopeArgs(owner, scope));
}

async function appendScopeVersion(db, owner, scope, product, changeType, changeSummary, changeReason, definition = null, mutation = null) {
  const latest = await latestScope(db, owner, scope);
  const version = (latest?.version || 0) + 1;
  const snapshotRows = await allRows(db, "SELECT id,asin,parent_asin,internal_name,category,watch_level,monitor_status,title,brand,category_name,category_id FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND monitor_status!='removed' ORDER BY created_at, id", ...selfArgs(owner, scope));
  const snapshot = snapshotRows.filter(row=>!mutation?.exclude.has(row.id)).map(row => ({id:row.id, asin:row.asin, parent_asin:row.parent_asin, name:row.internal_name || row.asin, category:row.category, watch_level:row.watch_level, monitor_status:row.monitor_status}));
  const base = definition || latest || {
    name:productLabel(product), category_name:"", category_id:"", keywords:"", product_type:"",
    price_min:null, price_max:null, price_currency:"USD", audience:"", comp_scope:"", default_period_mode:"month",
    stat_caliber_json:JSON.stringify({formula:"市场需求 D = 当前产品有效关联且监控中的竞品销量之和（不含自身）", notes:["不含自身","缺失不补零","同站点+ASIN去重","父子重叠无凭证待核实","实际/估算与来源分组不混算","环比/同比优先固定可比样本"]})
  };
  const id = crypto.randomUUID();
  const versionStatement=db.prepare(`INSERT INTO market_scopes(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version,name,category_name,category_id,keywords,product_type,price_min,price_max,price_currency,audience,comp_scope,default_period_mode,stat_caliber_json,sample_snapshot_json,change_type,change_summary,change_reason,created_by,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())`).bind(
    id, ...scopeArgs(owner, scope), version, base.name, base.category_name || "", base.category_id || "", base.keywords || "", base.product_type || "",
    base.price_min === "" ? null : base.price_min, base.price_max === "" ? null : base.price_max, base.price_currency || "USD", base.audience || "", base.comp_scope || "",
    base.default_period_mode || "month", base.stat_caliber_json || "", JSON.stringify(snapshot), changeType, changeSummary.slice(0, 300), changeReason.slice(0, 300), "管理员");
  if(mutation)await db.batch([...mutation.statements,versionStatement]);else await versionStatement.run();
  return {id, version, snapshot};
}

async function ensureScope(db, owner, scope, product) {
  const latest = await latestScope(db, owner, scope);
  if (latest) return latest;
  await appendScopeVersion(db, owner, scope, product, "init", "初始化市场范围", "首次建立市场范围");
  return await latestScope(db, owner, scope);
}

async function insertCompetitorHistory(db, owner, scope, competitorId, action, field, oldValue, newValue, reason) {
  await runDb(db, `INSERT INTO market_competitor_history(id,owner_id,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,action,field,old_value,new_value,reason,actor,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())`, crypto.randomUUID(), owner, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku, competitorId, action, field, String(oldValue || "").slice(0, 500), String(newValue || "").slice(0, 500), String(reason || "").slice(0, 300), "管理员");
}

async function insertAlertEvent(db, owner, alertId, action, note) {
  await runDb(db, "INSERT INTO market_alert_events(id,owner_id,alert_id,action,note,actor,created_at) VALUES(?,?,?,?,?,?,unixepoch())", crypto.randomUUID(), owner, alertId, action, String(note || "").slice(0, 1000), "管理员");
}

async function syncMarketAlerts(db, owner, scope, period) {
  const data = await loadMarketData(db, owner, scope, period);
  const candidates = buildAlertCandidates({competitors:data.competitors, observations:data.observations, events:data.events, period, model:data.model});
  let created = 0;
  for (const item of candidates) {
    const evidence = item.evidence_json || "{}";
    const result = await runDb(db, `INSERT OR IGNORE INTO market_alerts(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,subject_type,subject_asin,subject_label,alert_type,severity,status,fact_status,title,summary,observed_at,period_start,period_end,metric,unit,old_value,new_value,change_abs,change_pct,impact,suggestion,rule_basis,evidence_json,dedupe_key,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch(),unixepoch())`,
      crypto.randomUUID(), owner, ...scopeArgs(owner, scope).slice(1), item.competitor_id || "", item.subject_type, item.subject_asin || "", item.subject_label || "", item.alert_type, item.severity || "pending", item.status || "new", item.fact_status || "fact",
      item.title, item.summary || "", item.observed_at || "", item.period_start || "", item.period_end || "", item.metric || "", item.unit || "",
      item.old_value ?? null, item.new_value ?? null, item.change_abs ?? null, item.change_pct ?? null, item.impact || "", item.suggestion || "", item.rule_basis || "", evidence, item.dedupe_key);
    if (result.meta?.changes) created++;
  }
  return created;
}

function aiPlain(value) {
  try { return JSON.parse(JSON.stringify(value ?? {})); } catch { return {}; }
}
function marketModelContext(model, period) {
  const demand = model.demand || {};
  const groupSummary = (demand.groups || []).map(g => ({total:g.total, unit:g.unit, nature:g.nature, source:g.source, count:g.members?.length || 0, comparison_previous:g.comparison?.previous, comparison_yoy:g.comparison?.yoy}));
  return aiPlain({
    period:{start:period.start, end:period.end, previous_start:period.previousStart, previous_end:period.previousEnd, yoy_start:period.yoyStart, yoy_end:period.yoyEnd},
    demand:{status:demand.status, total:demand.total ?? null, valid_count:demand.valid_count, active_count:demand.active_count, missing_count:demand.missing_count, coverage_pct:demand.coverage_pct ?? null, groups:groupSummary, gaps:demand.gaps || [], note:demand.note || ""},
    own_share:model.ownShare || {},
    price_band:model.priceBand || [],
    own_metrics:Object.fromEntries(Object.entries(model.ownMetrics || {}).map(([k,v]) => [k, v ? {value:v.value, unit:v.unit, nature:v.nature, source:v.source, observed_at:v.observed_at, currency:v.currency, price_type:v.price_type, category_id:v.category_id} : null])),
    monitored:model.monitored || {}
  });
}
function buildMarketAiContext({data, product, scope, period, extra = {}}) {
  const {model, competitors, observations, events, alerts, activeGoals, activePlans, verifiedRules, aiReports, scopes, keywordObservations, listingSnapshots, reviewRecords, discoveryCandidates} = data;
  const activeCompetitors = competitors.filter(c => c.monitor_status !== "removed");
  const activeIds = new Set(activeCompetitors.map(c => c.id));
  const scopeRow = scopes[0] || null;
  const prior = (aiReports || []).filter(r => r.status === "success").slice(0, 4).map(r => ({report_type:r.report_type, created_at:r.created_at, model:r.model_id, summary:r.report_json?.summary || "", data_gaps:r.data_gaps_json || []}));
  return aiPlain({
    product:{name:productLabel(product), asin:product?.asin || scope.asin, sku:product?.sku || scope.sku, store:product?.storeName || "", customer:product?.customerName || ""},
    site:"美国站（ATVPDKIKX0DER）",
    scope:scopeRow ? {version:scopeRow.version, name:scopeRow.name, category_name:scopeRow.category_name, category_id:scopeRow.category_id, keywords:scopeRow.keywords, product_type:scopeRow.product_type, price_min:scopeRow.price_min, price_max:scopeRow.price_max, price_currency:scopeRow.price_currency, audience:scopeRow.audience, comp_scope:scopeRow.comp_scope} : null,
    market_model:marketModelContext(model, period),
    competitors:activeCompetitors.map(c => ({id:c.id, asin:c.asin, parent_asin:c.parent_asin, name:c.internal_name || c.asin, category:c.category, watch_level:c.watch_level, monitor_status:c.monitor_status, brand:c.brand, title:c.title, category_name:c.category_name, category_id:c.category_id, identity_verified:!!c.identity_verified})),
    observations:(observations || []).filter(o => o.subject_type === "self" || activeIds.has(o.competitor_id) || !o.competitor_id).slice(0, 160).map(o => ({subject:o.subject_type === "self" ? "self" : (o.subject_label || o.subject_asin), asin:o.subject_asin, metric:o.metric, value:o.value, unit:o.unit, currency:o.currency, price_type:o.price_type, category_id:o.category_id, period_start:o.period_start, period_end:o.period_end, observed_at:o.observed_at, nature:o.nature, source:o.source, source_ref:o.source_ref, uncertainty:o.uncertainty, note:o.note})),
    events:(events || []).filter(e => activeIds.has(e.competitor_id) || e.subject_type === "self").slice(0, 120).map(e => ({competitor_id:e.competitor_id, asin:e.subject_asin, subject:e.subject_label, observed_at:e.observed_at, event_type:e.event_type, fact:e.fact_text, source:e.source, source_ref:e.source_ref, known_start:e.known_start, known_end:e.known_end, note:e.note, verify_note:e.verify_note})),
    alerts:(alerts || []).filter(a => !a.competitor_id || activeIds.has(a.competitor_id)).slice(0, 80).map(a => ({id:a.id, alert_type:a.alert_type, severity:a.severity, status:a.status, fact_status:a.fact_status, title:a.title, summary:a.summary, observed_at:a.observed_at, period_start:a.period_start, period_end:a.period_end, metric:a.metric, old_value:a.old_value, new_value:a.new_value, change_pct:a.change_pct, unit:a.unit, rule_basis:a.rule_basis, impact:a.impact, suggestion:a.suggestion, evidence:a.evidence_json})),
    operation_goal:activeGoals?.[0] ? aiPlain({id:activeGoals[0].id, version:activeGoals[0].version, name:activeGoals[0].name, stage:activeGoals[0].stage, goal_type:activeGoals[0].goal_type, target_price:activeGoals[0].target_price, target_value:activeGoals[0].target_value, unit:activeGoals[0].unit, period_start:activeGoals[0].period_start, period_end:activeGoals[0].period_end, attainment:activeGoals[0].attainment, priority:activeGoals[0].priority, constraints:activeGoals[0].constraints_json, conditions:activeGoals[0].conditions_json}) : null,
    active_plan:activePlans?.[0] ? aiPlain({id:activePlans[0].id, version:activePlans[0].version, name:activePlans[0].name, plan_type:activePlans[0].plan_type, summary:activePlans[0].summary, assumptions:activePlans[0].assumptions, risks:activePlans[0].risks, constraints:activePlans[0].constraints_json}) : null,
    verified_rules:(verifiedRules || []).map(r => ({id:r.id, name:r.name, rule_type:r.rule_type, value:r.value_json, source:r.source, version:r.version, condition:r.condition, effective_from:r.effective_from, effective_to:r.effective_to})),
    knowledge_status:"P10 知识库未接入；仅可使用上方已核实人工规则，禁止编造知识 ID 或版本。",
    prior_reports:prior,
    keyword_observations:(keywordObservations || []).slice(0, 120).map(k => ({competitor_id:k.competitor_id, keyword:k.keyword, natural_rank:k.natural_rank, ad_rank:k.ad_rank, observed_at:k.observed_at, nature:k.nature, source:k.source, source_ref:k.source_ref, note:k.note})),
    listing_snapshots:(listingSnapshots || []).slice(0, 30).map(l => ({competitor_id:l.competitor_id, title:l.title, bullets:JSON.parse(l.bullets_json || "[]"), specs:l.specs, observed_at:l.observed_at, source:l.source, source_ref:l.source_ref, note:l.note})),
    review_records:(reviewRecords || []).slice(0, 120).map(r => ({competitor_id:r.competitor_id, review_ref:r.review_ref, rating:r.rating, title:r.review_title, body:r.review_body, review_date:r.review_date, verified_purchase:!!r.verified_purchase, source:r.source, source_ref:r.source_ref})),
    discovery_candidates_count:(discoveryCandidates || []).length,
    external_data_status:"外部竞品销量/价格/BSR/关键词/Listing/评论接口均未验证接入；当前仅为已录入的人工核实/估算数据，缺失不补零。",
    ...extra
  });
}
function activeModelRows(data, passedRows = []) {
  if (Array.isArray(passedRows) && passedRows.length) return passedRows;
  return Array.isArray(data?.modelRows) ? data.modelRows : [];
}
function modelNameError(rows, model) {
  if (!rows.length) return "尚未配置已验证 AI 模型，请先在「AI 与集成」完成模型连接与验证。";
  if (model && !rows.some(r => r.model === model)) return "所选模型不在当前已验证模型列表中。";
  return "";
}

export async function handleP04Action({db, owner, scope, product, customerName = "", form, ownAsins = [], callModel = null, modelRows = [], master = null}) {
  const action = String(form.get("action") || "").trim();
  const period = formPeriod(form);
  const baseParams = () => {
    const params=periodParams(period);
    if(form.has("mc_page")||form.has("mc_size")){
      const p=competitorPaging(form.get("mc_page"),form.get("mc_size"));
      params.mc_page=p.page;params.mc_size=p.size;
    }
    return params;
  };
  const fail = (message, extra = {}) => ({params:{...baseParams(), ...extra, error:String(message).slice(0, 240)}});
  const ok = (extra = {}, hash = "") => ({params:{...baseParams(), ...extra}, hash});
  const scopedCompetitor = async id => {
    if (!id) return null;
    return await oneRow(db, "SELECT * FROM market_competitors WHERE id=? AND owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?", id, ...selfArgs(owner, scope));
  };
  if (!action) return fail("缺少操作类型。");

  if (action === "competitor_quick_add") {
    let asins;
    try { asins=parseCompetitorAsins(form.get("asins")); } catch(error) { return fail(error.message); }
    const ownSet=new Set([product?.asin,product?.parentAsin,scope.asin,...ownAsins].filter(Boolean).map(normalizeAsin));
    if(asins.some(asin=>ownSet.has(asin))) return fail("输入中包含自身产品或父子 ASIN，请删除后重试。");
    const existing=await allRows(db,"SELECT asin FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND monitor_status!='removed'",...selfArgs(owner,scope));
    const seen=new Set(existing.map(c=>c.asin));let added=0;
    for(const asin of asins){
      if(seen.has(asin))continue;
      const result=await handleP04Action({db,owner,scope,product,customerName,ownAsins,form:new URLSearchParams({...baseParams(),action:"competitor_add",asin,internal_name:asin,category:"direct",watch_level:"normal"})});
      if(result.params?.error)return fail(`已添加 ${added} 个；${result.params.error}`);
      added++;
    }
    return ok({mc_notice:`已添加 ${added} 个竞品，跳过 ${asins.length-added} 个已存在 ASIN。点击一键更新获取 SIF 商品数据。`},"#mc-workspace");
  }
  if(action==="competitor_refresh"||action==="competitor_refresh_selected"){
    const id=trimField(form,"id",80);
    let ids=id?[id]:null, skipped=0;
    if(action==="competitor_refresh_selected"){
      const raw=form.getAll("ids");
      if(raw.length===0||raw.length>100||raw.some(v=>!v||v.length>80||v.trim()!==v))return fail("请选择 1–100 个有效的监控中竞品。");
      ids=[...new Set(raw)];
      const allowed=await allRows(db,"SELECT id,monitor_status FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND monitor_status!='removed'",...selfArgs(owner,scope));
      const valid=new Map(allowed.map(c=>[c.id,c.monitor_status]));
      if(ids.some(v=>!valid.has(v)))return fail("所选竞品不存在或不在当前父 ASIN 授权范围，请刷新列表。");
      const activeIds=ids.filter(v=>valid.get(v)==="active");
      skipped=ids.length-activeIds.length;ids=activeIds;
      if(!ids.length)return fail("所选竞品均已暂停，无法更新。");
    }else if(id&&!(await scopedCompetitor(id)))return fail("竞品不存在或不在当前父 ASIN 授权范围。");
    const result=await refreshCompetitors({db,owner,scope,master,ids,ownAsins});
    if(result.relationshipChanges?.length){
      for(const r of result.relationshipChanges)await insertCompetitorHistory(db,owner,scope,r.id,"edit","parent_asin","",r.parentAsin,"SIF 明确父 ASIN 证据");
      await appendScopeVersion(db,owner,scope,product,"competitor_updated","SIF 核实竞品父子关系："+result.relationshipChanges.map(r=>r.asin+" → "+r.parentAsin).join("；"),"明确父 ASIN 更新，重新校验父子重叠");
      await syncMarketAlerts(db,owner,scope,period);
    }
    const message=result.message+(skipped?`；跳过 ${skipped} 个已暂停竞品。`:"");
    return result.updated||result.relationshipChanges?.length?ok({mc_notice:message},"#mc-workspace"):fail(message);
  }

  if (["competitor_delete_single","competitor_delete_selected","competitor_delete_all"].includes(action)) {
    if(form.get("confirm_delete")!=="yes")return fail("请先确认删除操作。");
    const condition="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?";
    const scopeValues=selfArgs(owner,scope);
    const current=await allRows(db,"SELECT id,asin,internal_name FROM market_competitors WHERE "+condition+" AND monitor_status!='removed' ORDER BY id",...scopeValues);
    let targets=current;
    if(action==="competitor_delete_all"){
      const expected=form.get("expected_count");
      if(!/^\d+$/.test(expected||"")||Number(expected)!==current.length)return fail("竞品列表已变化，请刷新并重新确认全部删除。");
    }else{
      const raw=action==="competitor_delete_single"?[form.get("id")]:form.getAll("ids");
      if(!raw.length||raw.length>100||raw.some(v=>typeof v!=="string"||!v||v.length>80||v.trim()!==v))return fail("请选择有效的竞品（单次最多 100 个）。");
      const ids=new Set(raw);
      targets=current.filter(c=>ids.has(c.id));
      if(targets.length!==ids.size)return fail("所选竞品不存在、已删除或不在当前父 ASIN 授权范围，请刷新列表。");
    }
    if(!targets.length)return fail("当前档案没有可删除竞品。");
    const ids=targets.map(c=>c.id),json=JSON.stringify(ids);
    const reason=action==="competitor_delete_all"?"竞品页删除全部":action==="competitor_delete_selected"?"竞品页删除所选":"竞品页单条删除";
    const targetWhere=condition+" AND id IN (SELECT value FROM json_each(?)) AND monitor_status!='removed'";
    // D1 batch: remove the relationship, retain the historical evidence and write the scope version atomically.
    const statements=[
      db.prepare(`INSERT INTO market_competitor_history(id,owner_id,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,action,field,old_value,new_value,reason,actor,created_at)
        SELECT lower(hex(randomblob(16))),owner_id,customer_id,store_id,marketplace_id,self_asin,self_sku,id,'cancel','relation','ASIN '||asin||' / '||COALESCE(NULLIF(internal_name,''),asin),'已取消关联',?,'管理员',unixepoch()
        FROM market_competitors WHERE ${targetWhere}`).bind(reason,...scopeValues,json),
      db.prepare("UPDATE market_competitors SET monitor_status='removed',removed_at=unixepoch(),removed_reason=?,removed_by='管理员',updated_at=unixepoch() WHERE "+targetWhere).bind(reason,...scopeValues,json),
      db.prepare("UPDATE market_alerts SET status='resolved',resolution=?,resolved_at=unixepoch(),updated_at=unixepoch() WHERE "+condition+" AND competitor_id IN (SELECT value FROM json_each(?)) AND status!='resolved'").bind("竞品关联已取消："+reason,...scopeValues,json)
    ];
    await appendScopeVersion(db,owner,scope,product,"competitor_removed",`${reason}（${ids.length} 个）：${targets.map(c=>c.asin).join("、")}`,reason,null,{exclude:new Set(ids),statements});
    return ok({mc_notice:`已删除 ${ids.length} 个竞品，历史记录保留。`},"#mc-workspace");
  }

  if (action === "scope_save") {
    const latest = await latestScope(db, owner, scope);
    const name = trimField(form, "name", 120);
    const categoryName = trimField(form, "category_name", 120);
    const categoryId = trimField(form, "category_id", 80);
    const keywords = trimField(form, "keywords", 300);
    const productType = trimField(form, "product_type", 120);
    const audience = trimField(form, "audience", 300);
    const compScope = trimField(form, "comp_scope", 500);
    const reason = trimField(form, "change_reason", 300);
    const currency = trimField(form, "price_currency", 3).toUpperCase() || "USD";
    const minRes = parseOptionalNumber(form.get("price_min"), "参考价下限");
    const maxRes = parseOptionalNumber(form.get("price_max"), "参考价上限");
    if (!name) return fail("市场名称不能为空。", {m4_panel:"scope", stab:"definition"});
    if (!/^[A-Z]{3}$/.test(currency)) return fail("参考价币种需为 3 位大写字母。", {m4_panel:"scope", stab:"definition"});
    if (!minRes.ok || !maxRes.ok) return fail((!minRes.ok ? minRes.error : maxRes.error), {m4_panel:"scope", stab:"definition"});
    if (minRes.value !== null && maxRes.value !== null && minRes.value > maxRes.value) return fail("参考价下限不能大于上限。", {m4_panel:"scope", stab:"definition"});
    const definition = {
      name, category_name:categoryName, category_id:categoryId, keywords, product_type:productType,
      price_min:minRes.value, price_max:maxRes.value, price_currency:currency, audience, comp_scope:compScope,
      default_period_mode:"month",
      stat_caliber_json:JSON.stringify({formula:"市场需求 D = 当前产品有效关联且监控中的竞品销量之和（不含自身）", notes:["不含自身","缺失不补零","同站点+ASIN去重","父子重叠无凭证待核实","实际/估算与来源分组不混算","环比/同比优先固定可比样本"]})
    };
    const changed = !latest || ["name","category_name","category_id","keywords","product_type","price_min","price_max","price_currency","audience","comp_scope"].some(key => String(latest[key] ?? "") !== String(definition[key] ?? ""));
    if (!changed) return ok({m4_panel:"scope", stab:"history", saved:"scope_unchanged"});
    const changes = latest ? ["name","category_name","category_id","keywords","product_type","price_min","price_max","price_currency","audience","comp_scope"].filter(key => String(latest[key] ?? "") !== String(definition[key] ?? "")).map(key => `${key}: ${latest[key] ?? "空"} → ${definition[key] ?? "空"}`).join("；") : "初始化市场定义";
    const result = await appendScopeVersion(db, owner, scope, product, latest ? "scope_edit" : "init", changes, reason || (latest ? "管理员更新市场定义" : "初始化市场范围"), definition);
    return ok({m4_panel:"scope", stab:"history", saved:"scope_saved", scv:result.version});
  }

  if (action === "competitor_add") {
    const asin = normalizeAsin(form.get("asin"));
    const internalName = trimField(form, "internal_name", 120);
    const parentAsin = normalizeAsin(form.get("parent_asin"));
    const category = String(form.get("category") || "direct");
    const watchLevel = String(form.get("watch_level") || "normal");
    const addedReason = trimField(form, "added_reason", 300);
    const notes = trimField(form, "notes", 500);
    const title = trimField(form, "title", 240);
    const brand = trimField(form, "brand", 100);
    const categoryName = trimField(form, "category_name", 120);
    const categoryId = trimField(form, "category_id", 80);
    if (!/^[A-Z0-9]{10}$/.test(asin)) return fail("竞品 ASIN 必须为 10 位字母或数字。", {m4_panel:"add"});
    if (!internalName) return fail("请填写内部名称。", {m4_panel:"add"});
    const ownSet = new Set([product?.asin, product?.parentAsin, ...(ownAsins || [])].filter(Boolean).map(normalizeAsin));
    if (ownSet.has(asin)) return fail("该 ASIN 属于当前授权自身产品（或自身父子关系），不能添加为竞品。", {m4_panel:"add"});
    if (parentAsin && !/^[A-Z0-9]{10}$/.test(parentAsin)) return fail("父 ASIN 若填写必须为 10 位字母或数字。", {m4_panel:"add"});
    if (!Object.hasOwn(MARKET_CATEGORIES, category)) return fail("竞品分类无效。", {m4_panel:"add"});
    if (!Object.hasOwn(WATCH_LEVELS, watchLevel)) return fail("关注等级无效。", {m4_panel:"add"});
    const duplicate = await oneRow(db, "SELECT id FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND asin=? AND monitor_status!='removed'", ...selfArgs(owner, scope), asin);
    if (duplicate) return fail("该 ASIN 已存在于当前产品的竞品关联中，不能重复添加。", {m4_panel:"add"});
    await ensureScope(db, owner, scope, product);
    const id = crypto.randomUUID();
    await runDb(db, `INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,parent_asin,brand,category_name,category_id,title,image_url,internal_name,category,watch_level,monitor_status,identity_verified,added_reason,notes,source,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active',0,?,?,'manual','管理员',unixepoch(),unixepoch())`,
      id, ...selfArgs(owner, scope), asin, parentAsin, brand, categoryName, categoryId, title, "", internalName, category, watchLevel, addedReason, notes);
    await insertCompetitorHistory(db, owner, scope, id, "add", "relation", "", `ASIN ${asin} / ${internalName}`, addedReason || "添加竞品关联");
    await appendScopeVersion(db, owner, scope, product, "competitor_added", `新增竞品 ${asin}（${internalName}）`, addedReason || "添加竞品关联");
    await syncMarketAlerts(db, owner, scope, period);
    return ok({m4_panel:"competitor", id, ctab:"profile", saved:"competitor_added"}, "#m4-drawer");
  }

  if (action === "competitor_edit") {
    const id = trimField(form, "id", 80);
    const comp = await scopedCompetitor(id);
    if (!comp || comp.monitor_status === "removed") return fail("竞品已删除、不存在或不在当前产品授权范围；重新添加请使用竞品输入框。", {m4_panel:"competitor", id});
    const internalName = trimField(form, "internal_name", 120);
    const category = String(form.get("category") || comp.category);
    const watchLevel = String(form.get("watch_level") || comp.watch_level);
    const monitorStatus = String(form.get("monitor_status") || comp.monitor_status);
    const notes = trimField(form, "notes", 500);
    const reason = trimField(form, "change_reason", 300);
    const parentAsin=form.has("parent_asin")?normalizeAsin(form.get("parent_asin")):comp.parent_asin;
    if(parentAsin!==comp.parent_asin&&parentAsin&&!/^[A-Z0-9]{10}$/.test(parentAsin))return fail("父 ASIN 必须为 10 位字母或数字。",{m4_panel:"competitor",id,ctab:"profile"});
    if(parentAsin!==comp.parent_asin&&parentAsin&&new Set([scope.asin,product?.asin,product?.parentAsin,...ownAsins].filter(Boolean).map(normalizeAsin)).has(parentAsin))return fail("竞品不能归入自身产品的父子关系。",{m4_panel:"competitor",id,ctab:"profile"});
    if(parentAsin!==comp.parent_asin&&parentAsin&&parentAsin!==comp.asin){
      const family=await allRows(db,"SELECT asin,parent_asin FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND monitor_status!='removed'",...selfArgs(owner,scope));
      if(family.some(r=>r.asin===parentAsin&&r.parent_asin&&r.parent_asin!==r.asin)||family.some(r=>r.asin!==comp.asin&&r.parent_asin===comp.asin))return fail("当前父子档案存在冲突，请先核实关联。",{m4_panel:"competitor",id,ctab:"profile"});
    }
    if (!internalName) return fail("内部名称不能为空。", {m4_panel:"competitor", id, ctab:"profile"});
    if (!Object.hasOwn(MARKET_CATEGORIES, category) || !Object.hasOwn(WATCH_LEVELS, watchLevel)) return fail("分类或关注等级无效。", {m4_panel:"competitor", id, ctab:"profile"});
    if (!["active", "paused"].includes(monitorStatus)) return fail("实际监控状态只能设为监控中或已暂停；取消关联请使用取消关联操作。", {m4_panel:"competitor", id, ctab:"profile"});
    const changes = [];
    if (internalName !== comp.internal_name) changes.push(`内部名称：${comp.internal_name} → ${internalName}`);
    if (category !== comp.category) changes.push(`分类：${MARKET_CATEGORIES[comp.category]} → ${MARKET_CATEGORIES[category]}`);
    if (watchLevel !== comp.watch_level) changes.push(`关注等级：${WATCH_LEVELS[comp.watch_level]} → ${WATCH_LEVELS[watchLevel]}`);
    if (monitorStatus !== comp.monitor_status) changes.push(`监控状态：${MONITOR_STATUS[comp.monitor_status]} → ${MONITOR_STATUS[monitorStatus]}`);
    if (notes !== comp.notes) changes.push("备注已更新");
    if(parentAsin!==comp.parent_asin)changes.push(`父 ASIN：${comp.parent_asin||"待核实"} → ${parentAsin||"待核实"}`);
    if (!changes.length) return ok({m4_panel:"competitor", id, ctab:"profile", saved:"no_change"}, "#m4-drawer");
    await runDb(db, "UPDATE market_competitors SET internal_name=?, category=?, watch_level=?, monitor_status=?, notes=?, parent_asin=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", internalName, category, watchLevel, monitorStatus, notes, parentAsin, comp.id, owner);
    await insertCompetitorHistory(db, owner, scope, comp.id, "edit", "attributes", changes.join("；"), changes.join("；"), reason || "编辑竞品属性");
    if (monitorStatus !== comp.monitor_status || parentAsin!==comp.parent_asin) {
      const ver = await appendScopeVersion(db, owner, scope, product, "competitor_updated", `${comp.internal_name || comp.asin}：${changes.join("；")}`, reason || "编辑竞品监控状态或父子关系");
      if (monitorStatus !== comp.monitor_status && monitorStatus === "paused") {
        await runDb(db, "UPDATE market_alerts SET status='resolved', resolution=?, resolved_at=unixepoch(), updated_at=unixepoch() WHERE owner_id=? AND competitor_id=? AND status NOT IN ('resolved')", `竞品已暂停监控（范围版本 v${ver.version}）`, owner, comp.id);
      }
    }
    await syncMarketAlerts(db, owner, scope, period);
    return ok({m4_panel:"competitor", id, ctab:"profile", saved:"competitor_edited"}, "#m4-drawer");
  }

  if (action === "competitor_cancel") {
    const id = trimField(form, "id", 80);
    const comp = await scopedCompetitor(id);
    if (!comp) return fail("竞品不存在或不在当前产品授权范围。", {m4_panel:"competitor", id});
    const reason = trimField(form, "reason", 300);
    if (!reason) return fail("请填写取消关联原因。", {m4_panel:"competitor", id, ctab:"profile"});
    if (comp.monitor_status === "removed") return ok({m4_panel:"scope", stab:"sample", saved:"already_cancelled"});
    await runDb(db, "UPDATE market_competitors SET monitor_status='removed', removed_at=unixepoch(), removed_reason=?, removed_by='管理员', updated_at=unixepoch() WHERE id=? AND owner_id=?", reason, comp.id, owner);
    await insertCompetitorHistory(db, owner, scope, comp.id, "cancel", "relation", `ASIN ${comp.asin} / ${comp.internal_name || comp.asin}`, "已取消关联", reason);
    const ver = await appendScopeVersion(db, owner, scope, product, "competitor_removed", `取消竞品关联 ${comp.asin}（${comp.internal_name || comp.asin}）`, reason);
    await runDb(db, "UPDATE market_alerts SET status='resolved', resolution=?, resolved_at=unixepoch(), updated_at=unixepoch() WHERE owner_id=? AND competitor_id=? AND status!='resolved'", `竞品关联已取消（范围版本 v${ver.version}）`, owner, comp.id);
    return ok({m4_panel:"scope", stab:"sample", saved:"competitor_cancelled", scv:ver.version});
  }

  if (action === "metric_add") {
    const subjectRaw = trimField(form, "subject", 100);
    const metric = String(form.get("metric") || "");
    if (!Object.hasOwn(METRICS, metric)) return fail("指标类型无效。", {m4_panel:"data"});
    let comp = null;
    let subjectType = "self";
    let subjectAsin = scope.asin || product?.asin || "";
    let subjectLabel = `自身（${productLabel(product)}）`;
    if (subjectRaw && subjectRaw !== "self") {
      comp = await scopedCompetitor(subjectRaw);
      if (!comp || comp.monitor_status === "removed") return fail("实际观察对象不存在或已取消关联。", {m4_panel:"data"});
      subjectType = "competitor";
      subjectAsin = comp.asin;
      subjectLabel = comp.internal_name || comp.asin;
    }
    const rawValue = String(form.get("value") || "").trim();
    const value = Number(rawValue);
    if (!rawValue || !Number.isFinite(value)) return fail("请填写有效数值。", {m4_panel:"data", object:subjectRaw});
    const boundError = metricBoundsError(metric, value);
    if (boundError) return fail(boundError, {m4_panel:"data", object:subjectRaw});
    const periodStart = String(form.get("period_start") || period.start).trim();
    const periodEnd = String(form.get("period_end") || period.end).trim();
    const observedAt = String(form.get("observed_at") || (metric === "sales" ? periodEnd : "")).trim();
    if (!marketIsValidDate(periodStart) || !marketIsValidDate(periodEnd) || periodStart > periodEnd) return fail("统计周期起止日期无效。", {m4_panel:"data", object:subjectRaw});
    if (!marketIsValidDate(observedAt)) return fail("观察日期必须为 YYYY-MM-DD。", {m4_panel:"data", object:subjectRaw});
    const nature = String(form.get("nature") || "actual");
    if (!Object.hasOwn(NATURES, nature)) return fail("数据性质必须为实际值或估算值。", {m4_panel:"data", object:subjectRaw});
    const source = trimField(form, "source", 120);
    if (!source) return fail("请填写数据来源（例如人工核实/第三方来源）。", {m4_panel:"data", object:subjectRaw});
    const sourceRef = trimField(form, "source_ref", 500);
    const uncertainty = trimField(form, "uncertainty", 240);
    const note = trimField(form, "note", 500);
    let priceType = "", currency = "USD", categoryId = "", categoryName = "", unit = "件";
    if (metric === "price") {
      priceType = String(form.get("price_type") || "");
      if (!Object.hasOwn(PRICE_TYPES, priceType)) return fail("售价观察必须选择价格类型。", {m4_panel:"data", object:subjectRaw});
      currency = trimField(form, "currency", 3).toUpperCase() || "USD";
      if (!/^[A-Z]{3}$/.test(currency)) return fail("币种需为 3 位大写字母。", {m4_panel:"data", object:subjectRaw});
      unit = currency;
    } else if (metric === "bsr") {
      categoryId = trimField(form, "category_id", 80);
      categoryName = trimField(form, "category_name", 120);
      if (!categoryId) return fail("小类目 BSR 必须填写类目 ID，不能用大类或关键词排名替代。", {m4_panel:"data", object:subjectRaw});
      unit = "名";
    } else if (metric === "rating") unit = "星";
    else if (metric === "reviews") unit = "条";
    else unit = "件";
    const id = crypto.randomUUID();
    await runDb(db, `INSERT INTO market_metric_observations(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,subject_type,subject_asin,subject_label,metric,value,price_type,category_id,category_name,currency,unit,period_start,period_end,observed_at,nature,source,source_ref,uncertainty,note,batch_id,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'batch','管理员',unixepoch())`,
      id, ...scopeArgs(owner, scope), comp?.id || "", subjectType, subjectAsin, subjectLabel, metric, value, priceType, categoryId, categoryName, currency, unit, periodStart, periodEnd, observedAt, nature, source, sourceRef, uncertainty, note);
    await syncMarketAlerts(db, owner, scope, period);
    if (comp) return ok({m4_panel:"competitor", id:comp.id, ctab:"performance", saved:"metric_added"}, "#m4-drawer");
    return ok({saved:"metric_added"}, "#m4-overview");
  }

  if (action === "observation_add") {
    const id = trimField(form, "competitor_id", 80);
    const comp = await scopedCompetitor(id);
    if (!comp || comp.monitor_status === "removed") return fail("观察对象不存在或已取消关联。", {m4_panel:"observe", id});
    const observedAt = trimField(form, "observed_at", 10);
    const eventType = String(form.get("event_type") || "");
    const factText = trimField(form, "fact_text", 1000);
    const source = trimField(form, "source", 120);
    const sourceRef = trimField(form, "source_ref", 500);
    const knownStart = trimField(form, "known_start", 10);
    const knownEnd = trimField(form, "known_end", 10);
    const note = trimField(form, "note", 500);
    const verifyNote = trimField(form, "verify_note", 500);
    if (!marketIsValidDate(observedAt)) return fail("观察日期必须为 YYYY-MM-DD。", {m4_panel:"observe", id});
    if (!Object.hasOwn(EVENT_TYPES, eventType)) return fail("观察事件类型无效。", {m4_panel:"observe", id});
    if (!factText) return fail("请填写观察事实。", {m4_panel:"observe", id});
    if (!source) return fail("请填写来源。", {m4_panel:"observe", id});
    if (knownStart && !marketIsValidDate(knownStart)) return fail("已知开始日期格式无效。", {m4_panel:"observe", id});
    if (knownEnd && !marketIsValidDate(knownEnd)) return fail("已知结束日期格式无效。", {m4_panel:"observe", id});
    if (knownStart && knownEnd && knownStart > knownEnd) return fail("已知开始日期不能晚于结束日期。", {m4_panel:"observe", id});
    await runDb(db, `INSERT INTO market_observations(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,subject_type,subject_asin,subject_label,observed_at,event_type,fact_text,source,source_ref,known_start,known_end,note,verify_note,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())`,
      crypto.randomUUID(), ...scopeArgs(owner, scope), comp.id, "competitor", comp.asin, comp.internal_name || comp.asin, observedAt, eventType, factText, source, sourceRef, knownStart, knownEnd, note, verifyNote, "管理员");
    await syncMarketAlerts(db, owner, scope, period);
    return ok({m4_panel:"competitor", id:comp.id, ctab:"alerts", saved:"observation_added"}, "#m4-drawer");
  }

  if (action === "market_scan") {
    const created = await syncMarketAlerts(db, owner, scope, period);
    return ok({saved:created ? "scan_created" : "scan_no_new", created}, "#market-alerts");
  }

  if (["alert_observe", "alert_start", "alert_resolve", "alert_task"].includes(action)) {
    const id = trimField(form, "id", 80);
    const alert = await oneRow(db, "SELECT * FROM market_alerts WHERE id=? AND owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?", id, ...selfArgs(owner, scope));
    if (!alert) return fail("市场预警不存在或不在当前产品授权范围。", {m4_panel:"alerts"});
    if (action === "alert_observe") {
      const until = trimField(form, "observe_until", 10);
      const condition = trimField(form, "review_condition", 500);
      if (!marketIsValidDate(until)) return fail("请填写有效的继续观察期限日期。", {m4_panel:"alert", aid:id});
      await runDb(db, "UPDATE market_alerts SET status='observing', observe_until=?, review_condition=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", until, condition, alert.id, owner);
      await insertAlertEvent(db, owner, alert.id, "observe", `继续观察至 ${until}${condition ? `；复核条件：${condition}` : ""}`);
      return ok({m4_panel:"alert", aid:alert.id, saved:"alert_observing"}, "#m4-drawer");
    }
    if (action === "alert_start") {
      const note = trimField(form, "note", 500);
      await runDb(db, "UPDATE market_alerts SET status='in_progress', updated_at=unixepoch() WHERE id=? AND owner_id=?", alert.id, owner);
      await insertAlertEvent(db, owner, alert.id, "start", note || "开始处理");
      return ok({m4_panel:"alert", aid:alert.id, saved:"alert_in_progress"}, "#m4-drawer");
    }
    if (action === "alert_resolve") {
      const resolution = trimField(form, "resolution", 1000);
      if (!resolution) return fail("请填写处理结果说明。", {m4_panel:"alert", aid:id});
      await runDb(db, "UPDATE market_alerts SET status='resolved', resolution=?, resolved_at=unixepoch(), updated_at=unixepoch() WHERE id=? AND owner_id=?", resolution, alert.id, owner);
      await insertAlertEvent(db, owner, alert.id, "resolve", resolution);
      return ok({m4_panel:"alert", aid:alert.id, saved:"alert_resolved"}, "#m4-drawer");
    }
    if (action === "alert_task") {
      if (alert.task_id) {
        const existing = await oneRow(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", alert.task_id, owner);
        if (existing) return ok({m4_panel:"alert", aid:alert.id, saved:"task_exists"}, "#m4-drawer");
      }
      const taskId = crypto.randomUUID();
      const plannedDay = marketIsValidDate(alert.observe_until) && alert.observe_until >= new Date().toISOString().slice(0, 10) ? alert.observe_until : new Date().toISOString().slice(0, 10);
      const title = `[04 市场预警] ${alert.title}`.slice(0, 200);
      const instructions = [
        `来源：P04 市场预警（${alert.id}）；对象：${alert.subject_label || alert.subject_asin || "监控样本市场"}；站点：美国站（ATVPDKIKX0DER）。`,
        `类型：${ALERT_TYPES[alert.alert_type] || alert.alert_type}；优先级：${ALERT_SEVERITY[alert.severity] || alert.severity}；状态：${ALERT_STATUS[alert.status] || alert.status}。`,
        `真实观察时间：${alert.observed_at || "未记录"}；统计周期：${alert.period_start || "未记录"} 至 ${alert.period_end || "未记录"}。`,
        `变化：${alert.summary || alert.title}`,
        `数据性质：${FACT_STATUS[alert.fact_status] || alert.fact_status}；触发规则：${alert.rule_basis || "未记录"}。`,
        `可能影响：${alert.impact || "待核实"}。`,
        `处理建议：${alert.suggestion || "人工核实并记录处理结果"}。`,
        "执行提示：此任务来自 P04 市场预警，仅为内部人工处理任务，不代表已执行外部调价、活动或平台操作。"
      ].join("\n").slice(0, 2000);
      await runDb(db, `INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json)
        VALUES(?,?,?,?,2,?,'pending',?,?,?,?,?,'human','')`,
        taskId, owner, title, instructions, plannedDay, scope.customerId, customerName || "", scope.storeId, product?.storeName || "", `${scope.storeId}|${product?.asin || scope.asin}|${product?.sku || scope.sku}`);
      await runDb(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, taskId, "created", "P04 市场预警", `由市场预警「${alert.title}」转为人工任务。`);
      await runDb(db, "UPDATE market_alerts SET task_id=?, status=CASE WHEN status='resolved' THEN status ELSE 'in_progress' END, updated_at=unixepoch() WHERE id=? AND owner_id=?", taskId, alert.id, owner);
      await insertAlertEvent(db, owner, alert.id, "task", `创建关联人工任务 ${taskId}`);
      return ok({m4_panel:"alert", aid:alert.id, saved:"task_created"}, "#m4-drawer");
    }
  }
  const recordAiRun = async ({reportType, reportId = "", provider = "", modelId = "", status, error = "", promptSummary = "", input = {}, output = {}, latency = 0}) => {
    await runDb(db, `INSERT INTO market_ai_runs(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,report_type,report_id,provider,model_id,status,error,prompt_summary,input_json,output_json,latency_ms,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch())`,
      crypto.randomUUID(), ...selfArgs(owner, scope), reportType, reportId, String(provider || "").slice(0, 80), String(modelId || "").slice(0, 120), status,
      String(error || "").slice(0, 800), String(promptSummary || "").slice(0, 300), JSON.stringify(input ?? {}).slice(0, 12000), JSON.stringify(output ?? {}).slice(0, 16000), Math.max(0, Math.round(latency)));
  };
  const insertReport = async ({reportType, reportJson, evidence = [], gaps = [], knowledge = [], competitorId = "", alertId = "", nodeObsId = "", scopeId = "", scopeVersion = 0, question = "", provider = "", modelId = "", input = {}, periodStart = period.start, periodEnd = period.end}) => {
    const id = crypto.randomUUID();
    await runDb(db, `INSERT INTO market_ai_reports(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,report_type,competitor_id,alert_id,node_obs_id,scope_id,scope_version,period_start,period_end,question,status,provider,model_id,model_parameter_json,input_json,report_json,evidence_json,data_gaps_json,knowledge_json,error,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'success',?,?,?,?,?,?,?,?,'','管理员',unixepoch())`,
      id, ...selfArgs(owner, scope), reportType, competitorId, alertId, nodeObsId, scopeId, scopeVersion, periodStart, periodEnd, question,
      provider, modelId, JSON.stringify({max_output_tokens:5000}), JSON.stringify(input ?? {}).slice(0, 16000), JSON.stringify(reportJson ?? {}).slice(0, 24000),
      JSON.stringify(evidence ?? []).slice(0, 8000), JSON.stringify(gaps ?? []).slice(0, 4000), JSON.stringify(knowledge ?? []).slice(0, 4000));
    return id;
  };
  const createTaskForReport = async report => {
    const body = (() => { try { return JSON.parse(report.report_json || "{}"); } catch { return {}; } })();
    const label = MARKET_REPORT_TYPES[report.report_type] || report.report_type || "AI 分析";
    const recs = Array.isArray(body.recommendations) ? body.recommendations.slice(0, 6).map(item => `- ${item.title || item}${item.description ? "：" + item.description : ""}`).join("\n") : "";
    const instructions = [
      `来源：P04 ${label}（报告 ${report.id}）；对象：${productLabel(product)}；美国站 ASIN ${scope.asin} / SKU ${scope.sku}。`,
      `统计周期：${report.period_start || "未记录"} 至 ${report.period_end || "未记录"}；市场范围版本 v${report.scope_version || 0}；模型：${report.provider || "未记录"} / ${report.model_id || "未记录"}。`,
      `报告摘要：${body.summary || "见 P04 报告详情"}`,
      recs ? `建议（需人工确认，不自动执行）：\n${recs}` : "建议：人工复核报告与数据缺口，确认是否进一步验证或调整。",
      "执行提示：此任务为 P04 AI 分析联动的人工任务，仅用于内部核实与处理；不代表已执行外部调价、广告、活动或修改生效方案。"
    ].filter(Boolean).join("\n").slice(0, 2000);
    const taskId = crypto.randomUUID();
    const title = `[04 ${label}] ${body.summary || `${productLabel(product)} ${scope.asin}`}`.slice(0, 200);
    await runDb(db, `INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json)
      VALUES(?,?,?,?,2,?,'pending',?,?,?,?,?,'human','')`,
      taskId, owner, title, instructions, new Date().toISOString().slice(0, 10), scope.customerId, customerName || "", scope.storeId, product?.storeName || "", `${scope.storeId}|${product?.asin || scope.asin}|${product?.sku || scope.sku}`);
    await runDb(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, taskId, "created", "P04 AI 分析", `由 P04 ${label}报告 ${report.id} 创建人工处理任务。`);
    return taskId;
  };
  const scopedReport = async id => oneRow(db, `SELECT * FROM market_ai_reports WHERE id=? AND owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?`, id, ...selfArgs(owner, scope));
  const currentData = async () => loadMarketData(db, owner, scope, period);

  if (action === "analysis_run") {
    const model = trimField(form, "model", 120);
    const question = trimField(form, "question", 800);
    const data = await currentData();
    const rows = activeModelRows(data, modelRows);
    const scopeRow = data.scopes[0];
    if (!scopeRow) return fail("请先建立市场范围 W01，再发起 AI 市场分析。", {m4_panel:"analysis", atab:"config"});
    const activeCompetitors = data.competitors.filter(c => c.monitor_status !== "removed");
    const activeIds = new Set(activeCompetitors.map(c => c.id));
    const hasData = activeCompetitors.length && (data.observations.some(o => o.subject_type === "self" || activeIds.has(o.competitor_id) || !o.competitor_id) || data.events.some(e => activeIds.has(e.competitor_id) || e.subject_type === "self") || data.alerts.length);
    if (!hasData) return fail("当前产品尚无已录入的竞品与观测数据，无法生成有依据的 AI 市场分析；请先完成 W06 添加竞品及 W03 观测数据录入。", {m4_panel:"analysis", atab:"config"});
    const modelError = modelNameError(rows, model);
    if (modelError) return fail(modelError, {m4_panel:"analysis", atab:"config"});
    const chosenModel = model || rows[0].model;
    const context = buildMarketAiContext({data, product, scope, period, extra:{user_question:question}});
    const prompt = buildMarketPrompt({context, question});
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:5000}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latency = Date.now() - started;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun({reportType:"market_analysis", provider:result?.provider || "", modelId:result?.model || chosenModel, status:"error", error:message, promptSummary:`P04 市场分析：${scope.asin} ${period.start}~${period.end}`, input:{question, scope_version:scopeRow.version, period_start:period.start, period_end:period.end}, latency});
      return fail(`模型调用失败：${message}`, {m4_panel:"analysis", atab:"config"});
    }
    const normalized = normalizeMarketReport(result.data, {period, scopeVersion:scopeRow.version});
    const hasMeaning = normalized.summary || normalized.market_judgment.conclusion || normalized.recommendations.length || normalized.risks_opportunities.length;
    if (!hasMeaning) {
      const message = "AI 返回内容缺少结构化市场分析字段，请重试。";
      await recordAiRun({reportType:"market_analysis", provider:result.provider || "", modelId:result.model || chosenModel, status:"error", error:message, promptSummary:`P04 市场分析结构校验失败`, input:{question}, output:aiPlain(result.data), latency});
      return fail(message, {m4_panel:"analysis", atab:"config"});
    }
    const evidence = [...(normalized.market_judgment.evidence || []), ...(normalized.competition.evidence || []), ...(normalized.own_impact.evidence || [])];
    const reportId = await insertReport({reportType:"market_analysis", reportJson:normalized, evidence, gaps:normalized.data_knowledge.gaps, knowledge:normalized.data_knowledge.knowledge_note ? [normalized.data_knowledge.knowledge_note] : [], scopeId:scopeRow.id, scopeVersion:scopeRow.version, question, provider:result.provider || "", modelId:result.model || chosenModel, input:{question, scope_version:scopeRow.version, period_start:period.start, period_end:period.end}});
    let taskId = "";
    if (form.get("create_task") === "1") {
      const reportRow = await scopedReport(reportId);
      taskId = await createTaskForReport(reportRow);
      await runDb(db, "UPDATE market_ai_reports SET task_id=? WHERE id=? AND owner_id=?", taskId, reportId, owner);
    }
    await recordAiRun({reportType:"market_analysis", reportId, provider:result.provider || "", modelId:result.model || chosenModel, status:"success", promptSummary:`P04 市场分析：${scope.asin} ${period.start}~${period.end}`, input:{question, scope_version:scopeRow.version, period_start:period.start, period_end:period.end}, output:normalized, latency});
    return ok({m4_panel:"analysis", aid:reportId, atab:"summary", saved:taskId ? "analysis_done_task" : "analysis_done"}, "#m4-drawer");
  }

  if (action === "analysis_task") {
    const id = trimField(form, "aid", 80) || trimField(form, "id", 80);
    const report = await scopedReport(id);
    if (!report) return fail("AI 报告不存在或不在当前产品授权范围。", {m4_panel:"analysis"});
    if (report.task_id) {
      const existing = await oneRow(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", report.task_id, owner);
      if (existing) return ok({m4_panel:"analysis", aid:report.id, atab:"summary", saved:"task_exists"}, "#m4-drawer");
    }
    const taskId = await createTaskForReport(report);
    await runDb(db, "UPDATE market_ai_reports SET task_id=? WHERE id=? AND owner_id=?", taskId, report.id, owner);
    const extra = {saved:"task_created"};
    if (report.report_type === "alert_analysis" && report.alert_id) return ok({...extra, m4_panel:"alert", aid:report.alert_id}, "#m4-drawer");
    if (["competitor_keywords", "competitor_listing", "competitor_rhythm"].includes(report.report_type) && report.competitor_id) {
      const ctab = report.report_type === "competitor_keywords" ? "keywords" : report.report_type === "competitor_listing" ? "listing" : "rhythm";
      return ok({...extra, m4_panel:"competitor", id:report.competitor_id, ctab}, "#m4-drawer");
    }
    if (report.report_type === "trend_node") return ok({...extra, m4_panel:"trend_node", node_obs:report.node_obs_id || ""}, "#m4-drawer");
    return ok({...extra, m4_panel:"analysis", aid:report.id, atab:"summary"}, "#m4-drawer");
  }

  if (action === "discovery_run") {
    const model = trimField(form, "model", 120);
    const criteria = trimField(form, "criteria", 1200);
    const candidatePool = trimField(form, "candidate_pool", 4000);
    const data = await currentData();
    const rows = activeModelRows(data, modelRows);
    const scopeRow = data.scopes[0];
    if (!scopeRow) return fail("请先设置市场范围 W01（类目、关键词、价格带等），再发起 AI 发现竞品 W07。", {m4_panel:"discovery"});
    const modelError = modelNameError(rows, model);
    if (modelError) return fail(modelError, {m4_panel:"discovery"});
    if (!criteria && !scopeRow.keywords && !scopeRow.category_name) return fail("请先填写市场范围关键词/类目，或在 W07 补充发现条件。", {m4_panel:"discovery"});
    const chosenModel = model || rows[0].model;
    const context = buildMarketAiContext({data, product, scope, period, extra:{discovery_criteria:criteria}});
    const prompt = buildDiscoveryPrompt({context, criteria, candidatePool});
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:4500}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latency = Date.now() - started;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun({reportType:"discovery", provider:result?.provider || "", modelId:result?.model || chosenModel, status:"error", error:message, promptSummary:`P04 AI 发现竞品：${scope.asin}`, input:{criteria, candidate_pool_length:candidatePool.length}, latency});
      return fail(`模型调用失败：${message}`, {m4_panel:"discovery"});
    }
    const normalized = normalizeDiscovery(result.data);
    if (!normalized.summary && !normalized.search_directions.length && !normalized.candidates.length) {
      const message = "AI 返回内容缺少发现方向或候选，请重试。";
      await recordAiRun({reportType:"discovery", provider:result.provider || "", modelId:result.model || chosenModel, status:"error", error:message, promptSummary:"P04 AI 发现竞品结构校验失败", input:{criteria}, output:aiPlain(result.data), latency});
      return fail(message, {m4_panel:"discovery"});
    }
    const gaps = normalized.candidates.map(c => c.data_gap).filter(Boolean);
    const reportId = await insertReport({reportType:"discovery", reportJson:{summary:normalized.summary, search_directions:normalized.search_directions, candidate_count:normalized.candidates.length}, evidence:["AI 候选均需人工核实；未确认候选不进入市场需求样本"], gaps, knowledge:[], scopeId:scopeRow.id, scopeVersion:scopeRow.version, question:criteria, provider:result.provider || "", modelId:result.model || chosenModel, input:{criteria, candidate_pool_length:candidatePool.length}});
    for (const c of normalized.candidates) {
      await runDb(db, `INSERT INTO market_discovery_candidates(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,report_id,asin,title,brand,image_url,category_name,category_id,price,price_currency,rating,reviews,bsr,match_reason,recommended_category,data_gap,source,candidate_status,note,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'candidate','',unixepoch(),unixepoch())`,
        crypto.randomUUID(), ...selfArgs(owner, scope), reportId, c.asin, c.title, c.brand, c.image_url, c.category_name, c.category_id, c.price, c.price_currency || "USD", c.rating, c.reviews, c.bsr, c.match_reason, c.recommended_category, c.data_gap, c.source);
    }
    await recordAiRun({reportType:"discovery", reportId, provider:result.provider || "", modelId:result.model || chosenModel, status:"success", promptSummary:`P04 AI 发现竞品：${scope.asin}`, input:{criteria, candidate_pool_length:candidatePool.length}, output:normalized, latency});
    return ok({m4_panel:"discovery", did:reportId, saved:"discovery_done"}, "#m4-drawer");
  }

  if (action === "discovery_batch") {
    const decision = String(form.get("decision") || "");
    const ids = (form.getAll("ids") || []).map(x => String(x)).filter(Boolean).slice(0, 50);
    if (!["add", "ignore", "verify"].includes(decision)) return fail("请选择候选处理方式：确认纳入、忽略或进一步核实。", {m4_panel:"discovery"});
    if (!ids.length) return fail("请先勾选要处理的候选竞品。", {m4_panel:"discovery"});
    const data = await currentData();
    const ownSet = new Set([product?.asin, product?.parentAsin, ...(ownAsins || [])].filter(Boolean).map(normalizeAsin));
    let done = 0, skipped = 0, firstReportId = "";
    const problems = [];
    for (const cid of ids) {
      const cand = await oneRow(db, "SELECT * FROM market_discovery_candidates WHERE id=? AND owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?", cid, ...selfArgs(owner, scope));
      if (!cand) { skipped++; continue; }
      if (!firstReportId) firstReportId = cand.report_id;
      if (cand.candidate_status === "added") { skipped++; problems.push(`${cand.asin || "候选"}: 已纳入`); continue; }
      const note = trimField(form, "note", 500);
      if (decision === "ignore") {
        await runDb(db, "UPDATE market_discovery_candidates SET candidate_status='ignored', note=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", note || cand.note, cand.id, owner);
        done++; continue;
      }
      const inputAsinRaw = trimField(form, `cand_asin_${cand.id}`, 20);
      const inputTitleRaw = trimField(form, `cand_title_${cand.id}`, 240);
      let asin = cand.asin;
      if (inputAsinRaw) {
        const parsed = normalizeAsin(inputAsinRaw);
        if (!/^[A-Z0-9]{10}$/.test(parsed)) { skipped++; problems.push(`${cand.asin || "候选"}: ASIN 必须为 10 位字母或数字`); continue; }
        asin = parsed;
      }
      if (!/^[A-Z0-9]{10}$/.test(asin)) { skipped++; problems.push(`${cand.title || "候选"}: 缺少有效 10 位 ASIN，无法${decision === "verify" ? "核实" : "纳入"}`); continue; }
      if (ownSet.has(asin)) { skipped++; problems.push(`${asin}: 属于自身产品，不能作为竞品`); continue; }
      if (decision === "verify") {
        await runDb(db, "UPDATE market_discovery_candidates SET asin=?, title=CASE WHEN ?!='' THEN ? ELSE title END, candidate_status='verified', note=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", asin, inputTitleRaw, inputTitleRaw, note || "已进一步核实 ASIN/标题，待确认纳入", cand.id, owner);
        done++; continue;
      }
      const duplicate = await oneRow(db, "SELECT id,internal_name FROM market_competitors WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=? AND asin=? AND monitor_status!='removed'", ...selfArgs(owner, scope), asin);
      if (duplicate) { skipped++; problems.push(`${asin}: 已存在有效竞品关联`); continue; }
      await ensureScope(db, owner, scope, product);
      const compId = crypto.randomUUID();
      const name = (cand.title || inputTitleRaw || `候选 ${asin}`).slice(0, 120);
      const extraNotes = [`来源：AI 发现候选（人工确认纳入，外部身份与字段仍需核实）`, cand.match_reason ? `AI 匹配理由：${cand.match_reason}` : "", cand.data_gap ? `数据缺口：${cand.data_gap}` : "", cand.price || cand.rating || cand.reviews || cand.bsr ? `AI候选字段（未核实）价格 ${cand.price || "—"} ${cand.price_currency || "USD"} / 评分 ${cand.rating || "—"} / 评论 ${cand.reviews || "—"} / BSR ${cand.bsr || "—"}` : ""].filter(Boolean).join("；").slice(0, 500);
      await runDb(db, `INSERT INTO market_competitors(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,asin,parent_asin,brand,category_name,category_id,title,image_url,internal_name,category,watch_level,monitor_status,identity_verified,added_reason,notes,source,created_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active',0,?,?,'ai_discovery','管理员',unixepoch(),unixepoch())`,
        compId, ...selfArgs(owner, scope), asin, "", cand.brand, cand.category_name, cand.category_id, inputTitleRaw || cand.title, cand.image_url, name, cand.recommended_category || "target", "normal", `AI 发现候选经人工确认纳入：${cand.match_reason || "无理由"}`, extraNotes);
      await insertCompetitorHistory(db, owner, scope, compId, "add", "relation", "", `ASIN ${asin} / ${name}（AI 发现候选）`, "人工确认 AI 候选纳入监控");
      await appendScopeVersion(db, owner, scope, product, "competitor_added", `AI 发现候选纳入 ${asin}（${name}）`, "人工确认 AI 候选纳入监控");
      await runDb(db, "UPDATE market_discovery_candidates SET competitor_id=?, candidate_status='added', note=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", compId, note || "已确认纳入竞品监控（外部字段待核实）", cand.id, owner);
      done++;
    }
    if (done) await syncMarketAlerts(db, owner, scope, period);
    const saved = decision === "add" ? "discovery_added" : decision === "ignore" ? "discovery_ignored" : "discovery_verified";
    const extraParams = {m4_panel:"discovery", saved, ...(firstReportId ? {did:firstReportId} : {})};
    if (problems.length) extraParams.error = `${skipped} 个候选未处理：${problems.slice(0, 4).join("；")}`.slice(0, 240);
    return {params:{...baseParams(), ...extraParams}, hash:"#m4-drawer"};
  }

  if (action === "keyword_add") {
    const competitorId = trimField(form, "competitor_id", 80);
    const comp = await scopedCompetitor(competitorId);
    if (!comp || comp.monitor_status === "removed") return fail("竞品不存在或已取消关联。", {m4_panel:"competitor", id:competitorId, ctab:"keywords"});
    const keyword = trimField(form, "keyword", 160);
    const observedAt = trimField(form, "observed_at", 10);
    const nature = String(form.get("nature") || "actual");
    const source = trimField(form, "source", 120);
    if (!keyword) return fail("请填写关键词。", {m4_panel:"competitor", id:comp.id, ctab:"keywords"});
    if (!marketIsValidDate(observedAt)) return fail("观察日期必须为 YYYY-MM-DD。", {m4_panel:"competitor", id:comp.id, ctab:"keywords"});
    if (!Object.hasOwn(NATURES, nature)) return fail("数据性质必须为实际值或估算值。", {m4_panel:"competitor", id:comp.id, ctab:"keywords"});
    if (!source) return fail("请填写关键词来源（不能伪造排名数据）。", {m4_panel:"competitor", id:comp.id, ctab:"keywords"});
    const nrRaw = String(form.get("natural_rank") || "").trim();
    const arRaw = String(form.get("ad_rank") || "").trim();
    if (nrRaw && (!/^\d+$/.test(nrRaw) || Number(nrRaw) < 1 || Number(nrRaw) > 9999)) return fail("自然排名必须为正整数（或留空表示未观察）。", {m4_panel:"competitor", id:comp.id, ctab:"keywords"});
    if (arRaw && (!/^\d+$/.test(arRaw) || Number(arRaw) < 1 || Number(arRaw) > 9999)) return fail("广告排名必须为正整数（或留空表示未观察）。", {m4_panel:"competitor", id:comp.id, ctab:"keywords"});
    if (!nrRaw && !arRaw) return fail("自然排名与广告排名至少填写一项；未知请留空，不要填 0 假装无排名。", {m4_panel:"competitor", id:comp.id, ctab:"keywords"});
    await runDb(db, `INSERT INTO market_keyword_observations(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,keyword,natural_rank,ad_rank,observed_at,nature,source,source_ref,note,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'管理员',unixepoch())`,
      crypto.randomUUID(), ...selfArgs(owner, scope), comp.id, keyword, nrRaw ? Number(nrRaw) : null, arRaw ? Number(arRaw) : null, observedAt, nature, source, trimField(form, "source_ref", 500), trimField(form, "note", 500));
    return ok({m4_panel:"competitor", id:comp.id, ctab:"keywords", saved:"keyword_added"}, "#m4-drawer");
  }

  if (action === "listing_add") {
    const competitorId = trimField(form, "competitor_id", 80);
    const comp = await scopedCompetitor(competitorId);
    if (!comp || comp.monitor_status === "removed") return fail("竞品不存在或已取消关联。", {m4_panel:"competitor", id:competitorId, ctab:"listing"});
    const title = trimField(form, "listing_title", 300);
    const observedAt = trimField(form, "observed_at", 10);
    const source = trimField(form, "source", 120);
    if (!title) return fail("请填写 Listing 标题快照。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    if (!marketIsValidDate(observedAt)) return fail("观察日期必须为 YYYY-MM-DD。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    if (!source) return fail("请填写 Listing 来源。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    const bullets = String(form.get("bullets") || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 10).map(s => s.slice(0, 500));
    const imageUrl = trimField(form, "image_url", 500);
    if (imageUrl && !/^https?:\/\//i.test(imageUrl)) return fail("主图链接需为 http(s) 地址或留空。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    await runDb(db, `INSERT INTO market_listing_snapshots(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,title,bullets_json,specs,image_url,observed_at,source,source_ref,note,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'管理员',unixepoch())`,
      crypto.randomUUID(), ...selfArgs(owner, scope), comp.id, title, JSON.stringify(bullets), trimField(form, "specs", 2000), imageUrl, observedAt, source, trimField(form, "source_ref", 500), trimField(form, "note", 500));
    return ok({m4_panel:"competitor", id:comp.id, ctab:"listing", saved:"listing_added"}, "#m4-drawer");
  }

  if (action === "review_add") {
    const competitorId = trimField(form, "competitor_id", 80);
    const comp = await scopedCompetitor(competitorId);
    if (!comp || comp.monitor_status === "removed") return fail("竞品不存在或已取消关联。", {m4_panel:"competitor", id:competitorId, ctab:"listing"});
    const ratingRaw = String(form.get("rating") || "").trim();
    if (!/^[1-5]$/.test(ratingRaw)) return fail("评论评分必须为 1 至 5 星整数。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    const bodyText = trimField(form, "review_body", 2000);
    const source = trimField(form, "source", 120);
    const reviewDate = trimField(form, "review_date", 10);
    if (!bodyText) return fail("请填写真实评论正文摘录。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    if (!source) return fail("请填写评论来源。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    if (reviewDate && !marketIsValidDate(reviewDate)) return fail("评论日期格式必须为 YYYY-MM-DD。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    if (form.get("rights_confirmed") !== "1") return fail("请确认评论来自可核实的真实来源且已获授权/允许记录，不录入虚构评论。", {m4_panel:"competitor", id:comp.id, ctab:"listing"});
    await runDb(db, `INSERT INTO market_review_records(id,owner_id,connection_name,customer_id,store_id,marketplace_id,self_asin,self_sku,competitor_id,review_ref,rating,review_title,review_body,review_date,verified_purchase,source,source_ref,authorization_note,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, '管理员', unixepoch())`,
      crypto.randomUUID(), ...selfArgs(owner, scope), comp.id, trimField(form, "review_ref", 120), Number(ratingRaw), trimField(form, "review_title", 200), bodyText, reviewDate, form.get("verified_purchase") === "1" ? 1 : 0, source, trimField(form, "source_ref", 500), trimField(form, "authorization_note", 300) || "已确认可核实真实来源");
    return ok({m4_panel:"competitor", id:comp.id, ctab:"listing", saved:"review_added"}, "#m4-drawer");
  }

  if (action === "deep_analyze") {
    const analysisType = String(form.get("analysis_type") || "");
    const competitorId = trimField(form, "competitor_id", 80);
    const model = trimField(form, "model", 120);
    if (!["competitor_keywords", "competitor_listing", "competitor_rhythm"].includes(analysisType)) return fail("竞品深度分析类型无效。", {m4_panel:"competitor", id:competitorId});
    const comp = await scopedCompetitor(competitorId);
    if (!comp || comp.monitor_status === "removed") return fail("竞品不存在或已取消关联。", {m4_panel:"competitor", id:competitorId});
    const ctab = analysisType === "competitor_keywords" ? "keywords" : analysisType === "competitor_listing" ? "listing" : "rhythm";
    const data = await currentData();
    const rows = activeModelRows(data, modelRows);
    const compKey = data.keywordObservations.filter(k => k.competitor_id === comp.id);
    const compListings = data.listingSnapshots.filter(l => l.competitor_id === comp.id);
    const compReviews = data.reviewRecords.filter(r => r.competitor_id === comp.id);
    const compObservations = data.observations.filter(o => o.competitor_id === comp.id);
    const compEvents = data.events.filter(e => e.competitor_id === comp.id);
    if (analysisType === "competitor_keywords" && !compKey.length) return fail("尚无该竞品的真实关键词观察记录，无法做关键词深度分析；请先录入已核实关键词排名。", {m4_panel:"competitor", id:comp.id, ctab});
    if (analysisType === "competitor_listing" && !compListings.length && !compReviews.length) return fail("尚无该竞品的 Listing 快照或真实评论记录，无法做 Listing/评论深度分析；请先人工核实录入。", {m4_panel:"competitor", id:comp.id, ctab});
    if (analysisType === "competitor_rhythm" && !compObservations.length && !compEvents.length) return fail("尚无该竞品的观测或人工观察记录，无法做运营节奏分析与预测；请先录入真实观察。", {m4_panel:"competitor", id:comp.id, ctab});
    const modelError = modelNameError(rows, model);
    if (modelError) return fail(modelError, {m4_panel:"competitor", id:comp.id, ctab});
    const chosenModel = model || rows[0].model;
    const compAlerts = data.alerts.filter(a => a.competitor_id === comp.id);
    const context = buildMarketAiContext({data, product, scope, period, extra:{
      competitor:{id:comp.id, asin:comp.asin, parent_asin:comp.parent_asin, name:comp.internal_name || comp.asin, brand:comp.brand, title:comp.title, category:comp.category, watch_level:comp.watch_level, monitor_status:comp.monitor_status, category_name:comp.category_name, category_id:comp.category_id, identity_verified:!!comp.identity_verified},
      competitor_metrics:compObservations.map(o => ({metric:o.metric, value:o.value, unit:o.unit, currency:o.currency, price_type:o.price_type, category_id:o.category_id, period_start:o.period_start, period_end:o.period_end, observed_at:o.observed_at, nature:o.nature, source:o.source, source_ref:o.source_ref, uncertainty:o.uncertainty, note:o.note})),
      competitor_events:compEvents.map(e => ({observed_at:e.observed_at, event_type:e.event_type, fact:e.fact_text, source:e.source, source_ref:e.source_ref, known_start:e.known_start, known_end:e.known_end, note:e.note, verify_note:e.verify_note})),
      competitor_alerts:compAlerts.map(a => ({id:a.id, alert_type:a.alert_type, status:a.status, fact_status:a.fact_status, title:a.title, summary:a.summary, observed_at:a.observed_at, period_start:a.period_start, period_end:a.period_end})),
      competitor_keywords:compKey.map(k => ({keyword:k.keyword, natural_rank:k.natural_rank, ad_rank:k.ad_rank, observed_at:k.observed_at, nature:k.nature, source:k.source, source_ref:k.source_ref, note:k.note})),
      competitor_listing_snapshots:compListings.map(l => ({title:l.title, bullets:JSON.parse(l.bullets_json || "[]"), specs:l.specs, image_url:l.image_url, observed_at:l.observed_at, source:l.source, source_ref:l.source_ref, note:l.note})),
      competitor_reviews:compReviews.map(r => ({review_ref:r.review_ref, rating:r.rating, title:r.review_title, body:r.review_body, review_date:r.review_date, verified_purchase:!!r.verified_purchase, source:r.source, source_ref:r.source_ref})),
      advertising_spend_and_conversion:"未提供，必须列为数据缺口，不得编造"
    }});
    const prompt = analysisType === "competitor_keywords" ? buildKeywordPrompt({context}) : analysisType === "competitor_listing" ? buildListingPrompt({context}) : buildRhythmPrompt({context});
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:4800}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latency = Date.now() - started;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun({reportType:analysisType, provider:result?.provider || "", modelId:result?.model || chosenModel, status:"error", error:message, promptSummary:`P04 ${MARKET_REPORT_TYPES[analysisType]}：${comp.internal_name || comp.asin}`, input:{competitor_id:comp.id, period_start:period.start, period_end:period.end}, latency});
      return fail(`模型调用失败：${message}`, {m4_panel:"competitor", id:comp.id, ctab});
    }
    const normalized = normalizeDeepReport(result.data, analysisType);
    if (!normalized.summary && !normalized.findings.length && !normalized.hypotheses.length && !normalized.recommendations.length && !normalized.forecasts.length && !normalized.listing_differences.length && !normalized.keyword_notes.length && !normalized.timeline_interpretation.length) {
      const message = "AI 返回内容缺少结构化深度分析字段，请重试。";
      await recordAiRun({reportType:analysisType, provider:result.provider || "", modelId:result.model || chosenModel, status:"error", error:message, promptSummary:`P04 ${MARKET_REPORT_TYPES[analysisType]}结构校验失败`, input:{competitor_id:comp.id}, output:aiPlain(result.data), latency});
      return fail(message, {m4_panel:"competitor", id:comp.id, ctab});
    }
    const reportId = await insertReport({reportType:analysisType, reportJson:normalized, evidence:normalized.evidence, gaps:normalized.data_gaps, knowledge:[], competitorId:comp.id, scopeId:data.scopes[0]?.id || "", scopeVersion:data.scopes[0]?.version || 0, provider:result.provider || "", modelId:result.model || chosenModel, input:{competitor_id:comp.id, competitor_asin:comp.asin, keyword_count:compKey.length, listing_count:compListings.length, review_count:compReviews.length, observation_count:compObservations.length, event_count:compEvents.length}});
    await recordAiRun({reportType:analysisType, reportId, provider:result.provider || "", modelId:result.model || chosenModel, status:"success", promptSummary:`P04 ${MARKET_REPORT_TYPES[analysisType]}：${comp.internal_name || comp.asin}`, input:{competitor_id:comp.id}, output:normalized, latency});
    return ok({m4_panel:"competitor", id:comp.id, ctab, aid:reportId, saved:"deep_analysis_done"}, "#m4-drawer");
  }

  if (action === "alert_analyze") {
    const alertId = trimField(form, "id", 80) || trimField(form, "alert_id", 80);
    const model = trimField(form, "model", 120);
    const alert = await oneRow(db, "SELECT * FROM market_alerts WHERE id=? AND owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND self_asin=? AND self_sku=?", alertId, ...selfArgs(owner, scope));
    if (!alert) return fail("市场预警不存在或不在当前产品授权范围。", {m4_panel:"alert", aid:alertId});
    const data = await currentData();
    const rows = activeModelRows(data, modelRows);
    const modelError = modelNameError(rows, model);
    if (modelError) return fail(modelError, {m4_panel:"alert", aid:alert.id});
    const chosenModel = model || rows[0].model;
    const comp = alert.competitor_id ? data.competitors.find(c => c.id === alert.competitor_id) || null : null;
    let evidenceParsed = {};
    try { evidenceParsed = JSON.parse(alert.evidence_json || "{}"); } catch { evidenceParsed = {}; }
    const context = buildMarketAiContext({data, product, scope, period, extra:{
      alert:{id:alert.id, alert_type:alert.alert_type, severity:alert.severity, status:alert.status, fact_status:alert.fact_status, title:alert.title, summary:alert.summary, observed_at:alert.observed_at, period_start:alert.period_start, period_end:alert.period_end, metric:alert.metric, old_value:alert.old_value, new_value:alert.new_value, change_abs:alert.change_abs, change_pct:alert.change_pct, unit:alert.unit, rule_basis:alert.rule_basis, impact:alert.impact, suggestion:alert.suggestion, evidence:evidenceParsed, subject:alert.subject_label || alert.subject_asin},
      alert_competitor:comp ? {asin:comp.asin, name:comp.internal_name || comp.asin, brand:comp.brand, title:comp.title} : null
    }});
    const prompt = buildAlertPrompt({context});
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:4200}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latency = Date.now() - started;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun({reportType:"alert_analysis", provider:result?.provider || "", modelId:result?.model || chosenModel, status:"error", error:message, promptSummary:`P04 预警分析：${alert.title}`, input:{alert_id:alert.id}, latency});
      return fail(`模型调用失败：${message}`, {m4_panel:"alert", aid:alert.id});
    }
    const normalized = normalizeDeepReport(result.data, "alert_analysis");
    if (!normalized.summary && !normalized.facts.length && !normalized.findings.length && !normalized.recommendations.length && !normalized.impacts.length) {
      const message = "AI 返回内容缺少结构化预警分析字段，请重试。";
      await recordAiRun({reportType:"alert_analysis", provider:result.provider || "", modelId:result.model || chosenModel, status:"error", error:message, promptSummary:"P04 预警分析结构校验失败", input:{alert_id:alert.id}, output:aiPlain(result.data), latency});
      return fail(message, {m4_panel:"alert", aid:alert.id});
    }
    const reportId = await insertReport({reportType:"alert_analysis", reportJson:normalized, evidence:normalized.evidence, gaps:normalized.data_gaps, knowledge:[], alertId:alert.id, competitorId:alert.competitor_id || "", scopeId:data.scopes[0]?.id || "", scopeVersion:data.scopes[0]?.version || 0, provider:result.provider || "", modelId:result.model || chosenModel, input:{alert_id:alert.id, alert_type:alert.alert_type, evidence:evidenceParsed}});
    await recordAiRun({reportType:"alert_analysis", reportId, provider:result.provider || "", modelId:result.model || chosenModel, status:"success", promptSummary:`P04 预警分析：${alert.title}`, input:{alert_id:alert.id}, output:normalized, latency});
    return ok({m4_panel:"alert", aid:alert.id, raid:reportId, saved:"alert_analysis_done"}, "#m4-drawer");
  }

  if (action === "trend_node_analyze") {
    const model = trimField(form, "model", 120);
    const obsId = trimField(form, "node_obs", 80);
    const data = await currentData();
    const rows = activeModelRows(data, modelRows);
    const modelError = modelNameError(rows, model);
    if (modelError) return fail(modelError, {m4_panel:"trend_node", ...(obsId ? {node_obs:obsId} : {})});
    let nodeObs = null;
    if (obsId) nodeObs = data.observations.find(o => o.id === obsId) || null;
    if (obsId && !nodeObs) return fail("趋势节点不存在或不在当前产品授权范围。", {m4_panel:"trend_node"});
    const hasTrendData = data.observations.length || data.events.length;
    if (!hasTrendData) return fail("尚无真实观察节点数据，无法进行趋势节点 AI 分析；请先录入观测数据。", {m4_panel:"trend_node"});
    const chosenModel = model || rows[0].model;
    const nodeSeries = nodeObs ? data.observations.filter(o => o.metric === nodeObs.metric && o.subject_type === nodeObs.subject_type && (nodeObs.subject_type === "self" || o.competitor_id === nodeObs.competitor_id)).slice().sort((a,b) => String(a.observed_at).localeCompare(String(b.observed_at))) : [];
    const nearbyEvents = nodeObs ? data.events.filter(e => (nodeObs.subject_type === "self" ? e.subject_type === "self" : e.competitor_id === nodeObs.competitor_id) && String(e.observed_at || "").slice(0,10) >= addDays(String(nodeObs.observed_at).slice(0,10), -7) && String(e.observed_at || "").slice(0,10) <= addDays(String(nodeObs.observed_at).slice(0,10), 7)) : [];
    const relatedAlerts = nodeObs ? data.alerts.filter(a => a.subject_asin === nodeObs.subject_asin && (a.period_start === nodeObs.period_start || a.observed_at === nodeObs.observed_at)) : [];
    const context = buildMarketAiContext({data, product, scope, period, extra:{
      trend_node:nodeObs ? {
        observation_id:nodeObs.id, metric:nodeObs.metric, subject_type:nodeObs.subject_type, subject_asin:nodeObs.subject_asin, subject_label:nodeObs.subject_label, value:nodeObs.value, unit:nodeObs.unit, currency:nodeObs.currency, price_type:nodeObs.price_type, category_id:nodeObs.category_id, period_start:nodeObs.period_start, period_end:nodeObs.period_end, observed_at:nodeObs.observed_at, nature:nodeObs.nature, source:nodeObs.source, source_ref:nodeObs.source_ref, uncertainty:nodeObs.uncertainty, note:nodeObs.note,
        series:nodeSeries.map(o => ({observed_at:o.observed_at, period_start:o.period_start, period_end:o.period_end, value:o.value, unit:o.unit, nature:o.nature, source:o.source, note:o.note})),
        nearby_events:nearbyEvents.map(e => ({observed_at:e.observed_at, event_type:e.event_type, fact:e.fact_text, known_start:e.known_start, known_end:e.known_end, source:e.source, verify_note:e.verify_note})),
        related_alerts:relatedAlerts.map(a => ({id:a.id, title:a.title, alert_type:a.alert_type, summary:a.summary, status:a.status}))
      } : {mode:"market_demand_period", period_start:period.start, period_end:period.end}
    }});
    const prompt = buildTrendNodePrompt({context});
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:4200}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latency = Date.now() - started;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun({reportType:"trend_node", provider:result?.provider || "", modelId:result?.model || chosenModel, status:"error", error:message, promptSummary:`P04 趋势节点分析：${obsId || period.start}`, input:{node_obs_id:obsId, period_start:period.start, period_end:period.end}, latency});
      return fail(`模型调用失败：${message}`, {m4_panel:"trend_node", ...(obsId ? {node_obs:obsId} : {})});
    }
    const normalized = normalizeDeepReport(result.data, "trend_node");
    if (!normalized.summary && !normalized.findings.length && !normalized.hypotheses.length && !normalized.recommendations.length && !normalized.forecasts.length) {
      const message = "AI 返回内容缺少结构化趋势分析字段，请重试。";
      await recordAiRun({reportType:"trend_node", provider:result.provider || "", modelId:result.model || chosenModel, status:"error", error:message, promptSummary:"P04 趋势节点分析结构校验失败", input:{node_obs_id:obsId}, output:aiPlain(result.data), latency});
      return fail(message, {m4_panel:"trend_node", ...(obsId ? {node_obs:obsId} : {})});
    }
    const reportId = await insertReport({reportType:"trend_node", reportJson:normalized, evidence:normalized.evidence, gaps:normalized.data_gaps, knowledge:[], nodeObsId:obsId, competitorId:nodeObs?.competitor_id || "", scopeId:data.scopes[0]?.id || "", scopeVersion:data.scopes[0]?.version || 0, provider:result.provider || "", modelId:result.model || chosenModel, input:{node_obs_id:obsId, metric:nodeObs?.metric || "", subject_asin:nodeObs?.subject_asin || "", period_start:nodeObs?.period_start || period.start, period_end:nodeObs?.period_end || period.end, nearby_events:nearbyEvents.length, related_alerts:relatedAlerts.length}});
    await recordAiRun({reportType:"trend_node", reportId, provider:result.provider || "", modelId:result.model || chosenModel, status:"success", promptSummary:`P04 趋势节点分析：${nodeObs ? nodeObs.metric + " " + nodeObs.subject_asin : period.start + "~" + period.end}`, input:{node_obs_id:obsId}, output:normalized, latency});
    return ok({m4_panel:"trend_node", ...(obsId ? {node_obs:obsId} : {}), aid:reportId, saved:"trend_analysis_done"}, "#m4-drawer");
  }

  if (action === "report_task") {
    const id = trimField(form, "id", 80) || trimField(form, "aid", 80);
    const report = await scopedReport(id);
    if (!report) return fail("AI 报告不存在或不在当前产品授权范围。");
    if (report.task_id) {
      const existing = await oneRow(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", report.task_id, owner);
      if (existing) return ok({saved:"task_exists", m4_panel:"analysis", aid:report.id}, "#m4-drawer");
    }
    const taskId = await createTaskForReport(report);
    await runDb(db, "UPDATE market_ai_reports SET task_id=? WHERE id=? AND owner_id=?", taskId, report.id, owner);
    if (report.report_type === "alert_analysis" && report.alert_id) return ok({m4_panel:"alert", aid:report.alert_id, saved:"task_created"}, "#m4-drawer");
    if (["competitor_keywords", "competitor_listing", "competitor_rhythm"].includes(report.report_type) && report.competitor_id) {
      const ctab = report.report_type === "competitor_keywords" ? "keywords" : report.report_type === "competitor_listing" ? "listing" : "rhythm";
      return ok({m4_panel:"competitor", id:report.competitor_id, ctab, saved:"task_created"}, "#m4-drawer");
    }
    if (report.report_type === "trend_node") return ok({m4_panel:"trend_node", ...(report.node_obs_id ? {node_obs:report.node_obs_id} : {}), aid:report.id, saved:"task_created"}, "#m4-drawer");
    return ok({m4_panel:"analysis", aid:report.id, atab:"summary", saved:"task_created"}, "#m4-drawer");
  }

  return fail("未知操作。");
}

export async function renderMarketPage({url, product, scope, esc, productHref, formatUtcTime, db, owner, modelRows = []}) {
  const competitorPage = url.pathname === "/products/competitors";
  const basePath = competitorPage ? "/products/competitors" : "/products/market";
  const period = normalizePeriod(url.searchParams);
  const data = await loadMarketData(db, owner, scope, period);
  const snapshots = await loadCompetitorSnapshots(db,owner,scope);
  const {model, competitors, observations, events, alerts} = data;
  const aiReports = data.aiReports || [];
  const successReports = aiReports.filter(r => r.status === "success");
  const discoveryCandidates = data.discoveryCandidates || [];
  const keywordObservations = data.keywordObservations || [];
  const listingSnapshots = data.listingSnapshots || [];
  const reviewRecords = data.reviewRecords || [];
  const aiRuns = data.aiRuns || [];
  const availableModels = activeModelRows(data, modelRows);
  const activeCompetitors = competitors.filter(c => c.monitor_status !== "removed");
  const activeMap = Object.fromEntries(activeCompetitors.map(c => [c.id, c]));
  const currentScope = data.scopes[0] || null;
  const error = url.searchParams.get("error") || "";
  const saved = url.searchParams.get("saved") || "";
  const savedText = {
    scope_saved:"市场范围已保存为新版本。", scope_unchanged:"市场定义未变化，未生成重复版本。",
    competitor_added:"竞品关联已建立，并记录市场范围版本。", competitor_edited:"竞品属性已保存。",
    competitor_cancelled:"竞品关联已取消，历史观察与数据保留。", metric_added:"观测数据已保存并触发基础预警校验。",
    observation_added:"人工观察已保存。", scan_created:"巡检完成，发现并记录新的市场变化/数据异常。",
    scan_no_new:"巡检完成；没有新的未记录变化（已有预警保持去重）。", alert_observing:"已设为继续观察并记录复核条件。",
    alert_in_progress:"已开始处理并记录历史。", alert_resolved:"已标记处理并记录结果说明（不代表风险已实际解决）。",
    task_created:"已创建统一人工任务并关联报告。", task_exists:"该对象已有关联任务，未重复创建。",
    analysis_done:"AI 市场分析已完成并保存结构化报告（六视图与预测已分层）。", analysis_done_task:"AI 市场分析已完成，并已创建 09 人工分析任务。",
    discovery_done:"AI 发现竞品已完成：候选已保存，未确认候选不进入市场需求样本。", discovery_added:"所选候选已由人工确认纳入竞品监控并生成范围版本。",
    discovery_ignored:"所选候选已标记忽略，不影响当前样本。", discovery_verified:"所选候选已更新核实信息；仍为未纳入状态，需人工确认后才进入样本。",
    keyword_added:"关键词观察记录已保存。", listing_added:"Listing 快照已保存。", review_added:"真实评论摘录已保存。",
    deep_analysis_done:"竞品深度分析已完成并保存报告（事实与假设/预测分层）。", alert_analysis_done:"预警 AI 分析已完成并保存。",
    trend_analysis_done:"趋势节点 AI 分析已完成并保存（历史事实与预测分层）。"
  }[saved] || "";
  const modelOptions = selected => availableModels.length
    ? availableModels.map(row => `<option value="${esc(row.model)}"${row.model === selected ? " selected" : ""}>${esc(row.provider || "模型")} · ${esc(row.model)}</option>`).join("")
    : `<option value="">尚未配置已验证模型</option>`;
  const modelFormNote = availableModels.length ? "" : `<p class="alert error">尚未配置已验证 AI 模型。请先前往 <a href="/ai">AI 与集成</a> 完成模型连接与验证；当前不会伪造分析结果。</p>`;
  const reportStale = report => {
    if (!report) return "";
    const reasons = [];
    if (Number(report.scope_version || 0) !== Number(currentScope?.version || 0)) reasons.push(`市场范围版本已变化（报告 v${report.scope_version || 0} → 当前 v${currentScope?.version || 0}）`);
    if (report.report_type === "market_analysis" && (report.period_start !== period.start || report.period_end !== period.end)) reasons.push(`统计周期已变化（报告 ${report.period_start}~${report.period_end} → 当前 ${period.start}~${period.end}）`);
    return reasons.length ? reasons.join("；") + "，请重新分析。" : "";
  };
  const staleTag = report => { const reason = reportStale(report); return reason ? `<span class="status-tag warn small">报告已过期：${esc(reason)}</span>` : `<span class="status-tag ok small">与当前范围/周期一致</span>`; };
  const reportMeta = report => `<div class="m4-report-meta"><p class="field-note">模型：${esc(report.provider || "未记录")} / ${esc(report.model_id || "未记录")} · 生成时间 ${esc(String(formatUtcTime(report.created_at) || ""))} · 报告周期 ${esc(report.period_start || "未记录")} 至 ${esc(report.period_end || "未记录")} · 范围 v${esc(report.scope_version || 0)} · ${staleTag(report)}</p>
    ${report.question ? `<p class="field-note">用户问题：${esc(report.question)}</p>` : ""}
    <div class="m4-actions">${report.task_id ? `<span class="status-tag ok">已关联任务</span><a href="/workspace?task=${encodeURIComponent(report.task_id)}#w09-drawer">查看统一任务</a>` : `<form class="inline-form" method="post" action="${esc(productHref(product, basePath))}">${periodHidden()}<input type="hidden" name="action" value="report_task"><input type="hidden" name="id" value="${esc(report.id)}"><button type="submit">创建 09 人工处理任务</button></form>`}${report.report_type === "market_analysis" ? `<a class="button-link" href="${esc(productHref(product, "/products/plan", {...queryBase, analysis:1, atab:"suggestions"}) + "#w05-analysis-drawer")}">生成计划调整建议 W18（进入 P03）</a>` : ""}</div></div>`;
  const reportJsonOf = report => { try { return JSON.parse(report.report_json || "{}"); } catch { return {}; } };
  const latestMarketReport = successReports.find(r => r.report_type === "market_analysis") || null;
  const displayMarketReport = url.searchParams.get("aid") ? successReports.find(r => r.id === url.searchParams.get("aid") && r.report_type === "market_analysis") || latestMarketReport : latestMarketReport;
  const latestDiscoveryReport = successReports.find(r => r.report_type === "discovery") || null;
  const displayDiscoveryReport = url.searchParams.get("did") ? successReports.find(r => r.id === url.searchParams.get("did") && r.report_type === "discovery") || latestDiscoveryReport : latestDiscoveryReport;
  const categoryFilter = url.searchParams.get("mcat") || "";
  const watchFilter = url.searchParams.get("mwatch") || "";
  const mcPaging=competitorPaging(url.searchParams.get("mc_page"),url.searchParams.get("mc_size"),activeCompetitors.length);
  const mcParams=competitorPage?{mc_page:mcPaging.page,mc_size:mcPaging.size}:{};
  const href = (extra = {}, hash = "") => {
    const merged = {...periodParams(period), ...mcParams, ...extra};
    return productHref(product, basePath, merged) + hash;
  };
  const competitorHref = (extra = {}, hash = "") => productHref(product, "/products/competitors", {...periodParams(period), ...extra}) + hash;
  const closeHref = href({});
  const queryBase = {...periodParams(period),...mcParams};
  const filterRows = model.demand ? activeCompetitors : activeCompetitors;
  const displayedCompetitors = filterRows.filter(c => (!categoryFilter || c.category === categoryFilter) && (!watchFilter || c.watch_level === watchFilter));
  const fmtTime = ts => ts ? formatUtcTime(ts) : "未记录";
  const metricCell = (metric, obs, opts = {}) => {
    if (!obs) return `<span class="m4-missing">待获取</span>${opts.period ? `<small>${esc(opts.period)}</small>` : ""}`;
    if (obs.conflict) return `<span class="status-tag warn">重复/冲突待核实</span>`;
    const source = obs.source || "未记录";
    return `${esc(formatMetric(metric, obs))}<small>${esc(NATURES[obs.nature] || obs.nature)} · ${esc(source)} · ${esc(String(obs.observed_at || obs.period_end || "").slice(0, 10))}${obs.uncertainty ? " · " + esc(obs.uncertainty) : ""}</small>`;
  };
  const latestEventFor = subject => {
    const list = events.filter(e => subject.self ? e.subject_type === "self" : e.competitor_id === subject.id);
    return list[0] || null;
  };
  const trendBase = (extra = {}) => { const params = new URLSearchParams({...queryBase, ...extra}); return params; };

  // ---------- main sections ----------
  const periodForm = `<form class="m4-period-form" method="get" action="${basePath}">
    <input type="hidden" name="store" value="${esc(product.storeId)}"><input type="hidden" name="asin" value="${esc(product.asin)}"><input type="hidden" name="sku" value="${esc(product.sku)}">
    <input type="hidden" name="period_mode" value="${period.mode}">
    <label>统计周期（UTC）<select name="period_mode" disabled><option>${period.mode === "month" ? "自然月" : "自定义周期"}</option></select></label>
    ${period.mode === "month" ? `<label>月份<input type="month" name="month" value="${esc(period.month)}"></label>` : `<label>开始<input type="date" name="ps" value="${esc(period.start)}"></label><label>结束<input type="date" name="pe" value="${esc(period.end)}"></label><input type="hidden" name="month" value="${esc(period.month || "")}">`}
    <button type="submit">应用周期</button>
    <a href="${esc(productHref(product, basePath, {period_mode:"custom", ps:period.start, pe:period.end}))}">改为自定义</a>
    ${period.mode === "custom" ? `<a href="${esc(productHref(product, basePath, {period_mode:"month", month:new Date().toISOString().slice(0,7)}))}">改为自然月</a>` : ""}
  </form>`;
  const scopeChip = currentScope ? `范围 v${currentScope.version} · ${esc(currentScope.name)}` : "尚未建立市场范围";
  const demand = model.demand;
  const demandHeadline = demand.status === "ok" ? `${esc(formatNumber(demand.total))} ${esc(demand.groups[0].unit)}` : demand.status === "mixed" ? `分口径（${demand.groups.length} 组）` : `<span class="m4-missing">待获取</span>`;
  const growthHtml = (comparison, label) => {
    if (!comparison) return "";
    if (comparison.status === "ok") return `${label} ${comparison.growth_pct >= 0 ? "+" : ""}${comparison.growth_pct.toFixed(1)}%（固定样本 ${comparison.fixed_count} 个，${comparison.previous_sum}→${comparison.current_sum}）`;
    if (comparison.status === "zero_base") return `${label} 上期为 0，不计算增长率`;
    return `${label} ${comparison.note || "不可比"}`;
  };
  const demandSub = demand.status === "ok"
    ? `${growthHtml(demand.groups[0].comparison.previous, "环比")}${demand.groups[0].comparison.yoy?.status === "ok" ? ` · ${growthHtml(demand.groups[0].comparison.yoy, "同比")}` : ""}`
    : demand.status === "mixed" ? `实际/来源/单位分组展示，不混算合计：${demand.groups.map(g => `${NATURES[g.nature] || g.nature}/${g.source} ${formatNumber(g.total)} ${g.unit}`).join("；")}` : "全部样本缺失或无效，等待获取";
  const priceSummary = model.priceBand.length
    ? model.priceBand.map(g => `${g.currency} ${formatNumber(g.min)}${g.min === g.max ? "" : `–${formatNumber(g.max)}`}（${g.count}/${model.monitored.active_count}，${PRICE_TYPES[g.price_type] || "未标价格类型"}）`).join("；")
    : "待获取";
  const ownBsrHead = model.ownBsr ? `#${esc(formatNumber(model.ownBsr.value))}` : `<span class="m4-missing">待获取</span>`;
  const ownBsrSub = model.ownBsr ? `类目 ${esc(model.ownBsr.category_id || "未填")}${model.ownBsr.category_name ? " · " + esc(model.ownBsr.category_name) : ""} · ${esc(String(model.ownBsr.observed_at).slice(0,10))} · ${esc(model.ownBsr.source)}` : "需录入自身小类目 BSR（含类目 ID）";
  const shareLine = model.ownShare.status === "ok" && model.ownShare.share_pct !== null ? `自身样本份额 ${model.ownShare.share_pct.toFixed(2)}%（${model.ownShare.own_value}/${model.ownShare.own_value + (demand.total ?? 0)}）` : model.ownShare.note;
  const metricCard = (kind, title, valueHtml, subHtml) => `<a class="m4-metric card" href="${esc(href({m4_panel:"metric", metric:kind}, "#m4-drawer"))}">
    <span class="m4-metric-label">${esc(title)}</span><strong>${valueHtml}</strong><small>${subHtml}</small><span class="m4-metric-more">查看明细 W03 →</span></a>`;

  const overviewSection = `<div class="m4-page">
    <section class="m4-hero card">
      <div class="m4-hero-head">
        <div><p class="eyebrow">P04 市场与竞品 · 第二次交付（AI 市场分析/发现竞品/深度分析与预测）</p><h2>当前市场概况</h2><p class="field-note">统计周期 ${esc(period.start)} 至 ${esc(period.end)}（UTC）· 上期 ${esc(period.previousLabel)} · ${esc(scopeChip)} · 查询时间 ${esc(fmtTime(Math.floor(Date.now()/1000)))}</p></div>
        <div class="m4-actions"><a class="button-link" href="${esc(href({m4_panel:"scope", stab:"definition"}, "#m4-drawer"))}">设置市场范围 W01</a><a class="button-link" href="${esc(href({m4_panel:"data"}, "#m4-drawer"))}">录入观测数据</a><a class="button-link" href="${esc(competitorHref())}">管理竞品</a><a class="button-link" href="${esc(href({m4_panel:"analysis"}, "#m4-drawer"))}">AI 市场分析 W04</a><a class="button-link" href="${esc(competitorHref({m4_panel:"discovery"}, "#m4-drawer"))}">AI 发现竞品 W07</a></div>
      </div>
      <div class="m4-period-row">${periodForm}</div>
      ${error ? `<p class="alert error" role="alert">${esc(error)}</p>` : ""}
      ${savedText ? `<p class="alert ok">${esc(savedText)}</p>` : ""}
      <div class="m4-metric-grid" id="m4-overview">
        ${metricCard("demand", "市场需求（有效竞品销量合计，不含自身）", demandHeadline, `${esc(demandSub)} · 有效样本 ${demand.valid_count}/${demand.active_count}（覆盖 ${demand.coverage_pct === null ? "—" : demand.coverage_pct.toFixed(0) + "%"}）`)}
        ${metricCard("count", "监控竞品数量", `${model.monitored.active_count}<small>个监控中 · ${model.monitored.paused_count} 个暂停</small>`, `有效销量样本 ${demand.valid_count} · 缺失 ${demand.missing_count} · 重复 ${model.monitored.duplicate_count} · 父子重叠 ${model.monitored.overlap_count}`)}
        ${metricCard("price", "样本价格带", esc(priceSummary), `基于同币种、同价格类型的当期有效价格观察；覆盖 ${model.priceBand.reduce((n,g) => n + g.count, 0)} 条竞品价格`)}
        ${metricCard("bsr", "自身小类目 BSR", ownBsrHead, ownBsrSub)}
      </div>
      <p class="field-note">${esc(shareLine)} · 市场需求严格等于有效关联监控竞品销量之和，不含自身，不使用关键词搜索量×转化率；缺失销量不补零。</p>
      ${demand.gaps.length ? `<details class="m4-gaps"><summary>数据缺口 ${demand.gaps.length} 项（点击查看原因）</summary><ul>${demand.gaps.map(g => `<li>${esc(g.label)}：${esc(g.reason)}</li>`).join("")}</ul></details>` : ""}
    </section>

    <section class="m4-section card" id="market-ai">
      <div class="section-head"><h2>02 AI 市场分析与判断（W04/W05）</h2><div class="m4-actions"><a href="${esc(href({m4_panel:"analysis"}, "#m4-drawer"))}">查看六视图 W04</a><a href="${esc(href({m4_panel:"analysis", atab:"config"}, "#m4-drawer"))}">发起/重新分析 W05</a><a href="${esc(competitorHref({m4_panel:"discovery"}, "#m4-drawer"))}">AI 发现竞品 W07</a></div></div>
      ${latestMarketReport ? `<p class="field-note">${staleTag(latestMarketReport)} 模型 ${esc(latestMarketReport.provider || "未记录")} / ${esc(latestMarketReport.model_id || "未记录")} · 生成于 ${esc(fmtTime(latestMarketReport.created_at))}</p><p><strong>${esc(reportJsonOf(latestMarketReport).summary || reportJsonOf(latestMarketReport).market_judgment?.conclusion || "已生成结构化报告")}</strong></p><div class="m4-actions"><a class="button-link" href="${esc(href({m4_panel:"analysis", aid:latestMarketReport.id, atab:"summary"}, "#m4-drawer"))}">打开六视图报告 W04</a>${latestMarketReport.task_id ? `<a href="/workspace?task=${encodeURIComponent(latestMarketReport.task_id)}#w09-drawer">查看关联任务</a>` : ""}</div>` : `<p class="empty-state">尚未生成 AI 市场分析。完成市场范围、竞品与观测数据录入后，通过 W05 选择已验证模型发起分析；缺失数据会列入缺口，不会伪造。</p><div class="m4-actions"><a class="button-link" href="${esc(href({m4_panel:"analysis", atab:"config"}, "#m4-drawer"))}">前往 W05 发起市场分析</a><a class="button-link" href="${esc(competitorHref({m4_panel:"discovery"}, "#m4-drawer"))}">前往 W07 AI 发现竞品</a></div>`}
      <p class="field-note">${esc(PHASE1_DEFERRED)}</p>
    </section>

    `;
  const competitorSection = `<div class="m4-page">
    <section class="m4-section card" id="market-competitors">
      <div class="section-head"><h2>竞品分类与周期观测（W08）</h2><a href="${esc(href({m4_panel:"compare"}, "#m4-drawer"))}">自身与竞品对比 W10</a></div>
      <form class="m4-filter-form" method="get" action="${basePath}">
        <input type="hidden" name="store" value="${esc(product.storeId)}"><input type="hidden" name="asin" value="${esc(product.asin)}"><input type="hidden" name="sku" value="${esc(product.sku)}">
        ${Object.entries(queryBase).map(([k,v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("")}
        <label>分类<select name="mcat"><option value="">全部分类</option>${Object.entries(MARKET_CATEGORIES).map(([k,v]) => `<option value="${k}"${categoryFilter===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
        <label>关注等级<select name="mwatch"><option value="">全部等级</option>${Object.entries(WATCH_LEVELS).map(([k,v]) => `<option value="${k}"${watchFilter===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
        <button type="submit">应用筛选</button><a href="${esc(productHref(product, basePath, queryBase))}">清除筛选</a>
      </form>
      <p class="field-note">筛选仅影响当前表格展示，不改变市场需求有效样本；取消关联才变更样本并生成范围版本。</p>
      <div class="table-scroll"><table class="product-table m4-table">
        <thead><tr><th>商品 / 自身基准</th><th>售价</th><th>周期销量（实际/估算）</th><th>小类目 BSR</th><th>评分</th><th>评论数</th><th>最新动态</th><th>操作</th></tr></thead>
        <tbody>
          <tr class="m4-self-row">
            <td><strong>自身（固定基准）</strong><small>${esc(productLabel(product))} · ASIN ${esc(product.asin)} / SKU ${esc(product.sku)} · 不计入市场需求</small><a href="${esc(href({m4_panel:"data", object:"self"}, "#m4-drawer"))}">录入自身数据</a></td>
            <td>${metricCell("price", model.ownMetrics.price)}</td><td>${metricCell("sales", model.ownMetrics.sales)}</td><td>${metricCell("bsr", model.ownMetrics.bsr)}</td><td>${metricCell("rating", model.ownMetrics.rating)}</td><td>${metricCell("reviews", model.ownMetrics.reviews)}</td>
            <td>${latestEventFor({self:true}) ? esc(EVENT_TYPES[latestEventFor({self:true}).event_type] || "观察") + `<small>${esc(String(latestEventFor({self:true}).observed_at).slice(0,10))} · ${esc(latestEventFor({self:true}).fact_text.slice(0,60))}</small>` : `<span class="m4-missing">暂无观察</span>`}</td>
            <td><a href="${esc(href({m4_panel:"data", object:"self"}, "#m4-drawer"))}">录入数据</a></td>
          </tr>
          ${displayedCompetitors.map(comp => {
            const price = latestObservation(observations, {competitorId:comp.id, asin:comp.asin, metric:"price", period});
            const sales = latestObservation(observations, {competitorId:comp.id, asin:comp.asin, metric:"sales", period});
            const bsr = latestObservation(observations, {competitorId:comp.id, asin:comp.asin, metric:"bsr", period});
            const rating = latestObservation(observations, {competitorId:comp.id, asin:comp.asin, metric:"rating", period});
            const reviews = latestObservation(observations, {competitorId:comp.id, asin:comp.asin, metric:"reviews", period});
            const latestEvent = latestEventFor({self:false, id:comp.id});
            const compAlerts = alerts.filter(a => a.competitor_id === comp.id && a.status !== "resolved");
            return `<tr>
              <td><strong>${esc(comp.internal_name || comp.asin)}</strong><small>ASIN ${esc(comp.asin)}${comp.parent_asin ? " · Parent " + esc(comp.parent_asin) : ""} · ${esc(MARKET_CATEGORIES[comp.category])} · ${esc(WATCH_LEVELS[comp.watch_level])}</small><span class="m4-tags"><span class="status-tag ${comp.monitor_status==='active'?'ok':'warn'} small">${esc(MONITOR_STATUS[comp.monitor_status])}</span>${comp.identity_verified ? '<span class="status-tag ok small">身份已验证</span>' : '<span class="status-tag small">外部身份待核实</span>'}${compAlerts.length ? `<span class="status-tag warn small">预警 ${compAlerts.length}</span>` : ""}</span></td>
              <td>${metricCell("price", price)}</td><td>${metricCell("sales", sales)}</td><td>${metricCell("bsr", bsr)}</td><td>${metricCell("rating", rating)}</td><td>${metricCell("reviews", reviews)}</td>
              <td>${latestEvent ? esc(EVENT_TYPES[latestEvent.event_type] || "观察") + `<small>${esc(String(latestEvent.observed_at).slice(0,10))} · ${esc(latestEvent.fact_text.slice(0,60))}</small>` : `<span class="m4-missing">暂无人工观察</span>`}</td>
              <td class="m4-row-actions"><a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:"profile"}, "#m4-drawer"))}">详情 W09</a><a href="${esc(href({m4_panel:"data", object:comp.id}, "#m4-drawer"))}">录数据</a><a href="${esc(href({m4_panel:"observe", id:comp.id}, "#m4-drawer"))}">记观察 W12</a></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table></div>
      ${!displayedCompetitors.length ? `<p class="empty-state">${activeCompetitors.length ? "当前筛选条件下没有竞品；筛选不改变市场需求样本。" : "尚未建立有效竞品关联。请先设置市场范围并添加竞品样本（W06），缺失数据不会以 0 填充。"}</p>` : ""}
    </section></div>`;

  // Trends W14/W15
  const trendMetric = Object.hasOwn(METRICS, url.searchParams.get("trend_metric") || "") ? url.searchParams.get("trend_metric") : "sales";
  const trendSubject = url.searchParams.get("trend_subject") || "all";
  const trendFrom = url.searchParams.get("trend_from") || addDays(period.start, -150);
  const trendTo = url.searchParams.get("trend_to") || period.end;
  const trendPoints = [];
  if (trendMetric === "sales") {
    const periodKeys = new Map();
    for (const o of observations.filter(o => o.metric === "sales")) {
      const pStart = o.period_start, pEnd = o.period_end;
      if (marketIsValidDate(pStart) && marketIsValidDate(pEnd) && pEnd >= trendFrom && pStart <= trendTo && pEnd <= period.end) periodKeys.set(`${pStart}|${pEnd}`, {start:pStart, end:pEnd});
    }
    if (!periodKeys.size) periodKeys.set(`${period.start}|${period.end}`, {start:period.start, end:period.end});
    const demandPeriods = [...periodKeys.values()].sort((a, b) => a.end.localeCompare(b.end));
    for (const p of demandPeriods) {
      const pPeriod = normalizePeriod(new URLSearchParams({period_mode:"custom", ps:p.start, pe:p.end}));
      const pModel = computeMarketModel({competitors, observations, period:pPeriod});
      const d = pModel.demand;
      trendPoints.push({date:p.end, periodStart:p.start, periodEnd:p.end, subject:"market", label:"监控样本市场需求", metric:"sales", value:d.status === "ok" ? d.total : null, text:d.status === "ok" ? `${formatNumber(d.total)} ${d.groups[0].unit}` : d.status === "mixed" ? "分口径不混算" : "待获取", source:d.status === "ok" ? `${NATURES[d.groups[0].nature]}/${d.groups[0].source}` : "无有效销量", coverage:`${d.valid_count}/${d.active_count}`, nature:d.status === "ok" ? d.groups[0].nature : "", note:d.note});
    }
  } else {
    const metricObs = observations.filter(o => o.metric === trendMetric && String(o.observed_at || "").slice(0,10) >= trendFrom && String(o.observed_at || "").slice(0,10) <= trendTo);
    for (const obs of metricObs) {
      let label = "", subjectKey = "", subjectType = "";
      if (obs.subject_type === "self") { if (trendSubject !== "all" && trendSubject !== "self") continue; label = "自身"; subjectKey = "self"; subjectType = "self"; }
      else {
        const comp = activeMap[obs.competitor_id] || competitors.find(c => c.asin === obs.subject_asin && c.monitor_status !== "removed");
        if (!comp) continue;
        if (trendSubject !== "all" && trendSubject !== comp.id) continue;
        label = comp.internal_name || comp.asin; subjectKey = comp.id; subjectType = "competitor";
      }
      trendPoints.push({date:String(obs.observed_at).slice(0,10), subject:subjectKey, subjectType, subjectAsin:obs.subject_asin, label, metric:trendMetric, value:Number(obs.value), text:formatMetric(trendMetric, obs), source:`${obs.source} · ${NATURES[obs.nature] || obs.nature}`, coverage:"1 个观察点", nature:obs.nature, note:obs.note, observationId:obs.id, priceType:obs.price_type, categoryId:obs.category_id});
    }
    trendPoints.sort((a, b) => a.date.localeCompare(b.date));
  }
  const trendPointRows = trendPoints.slice().reverse().slice(0, 30).map(p => `<tr>
    <td>${esc(p.date)}${p.periodStart ? `<small>周期 ${esc(p.periodStart)}~${esc(p.periodEnd)}</small>` : ""}</td><td>${esc(p.label)}</td><td><strong>${esc(p.text)}</strong><small>${esc(p.source)}${p.note ? " · " + esc(p.note) : ""}</small></td><td>${esc(p.coverage || "—")}${p.nature ? `<small>${esc(NATURES[p.nature] || p.nature)}</small>` : ""}</td>
    <td><a href="${esc(href(p.observationId ? {m4_panel:"trend_node", node_obs:p.observationId} : {m4_panel:"trend_node", metric:"sales", ps:p.periodStart, pe:p.periodEnd}, "#m4-drawer"))}">节点详情 W15</a></td></tr>`).join("");
  const trendSection = `<section class="m4-section card" id="market-trends">
    <div class="section-head"><h2>04 市场需求与竞品趋势（W14 真实历史节点 + 预测分层）</h2><div class="m4-actions"><a class="button-link" href="${esc(href({m4_panel:"trend_node", metric:"sales", ps:period.start, pe:period.end}, "#m4-drawer"))}">AI 趋势分析 W15</a></div></div>
    <form class="m4-filter-form" method="get" action="${basePath}">
      <input type="hidden" name="store" value="${esc(product.storeId)}"><input type="hidden" name="asin" value="${esc(product.asin)}"><input type="hidden" name="sku" value="${esc(product.sku)}">
      ${Object.entries(queryBase).map(([k,v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("")}
      <label>指标<select name="trend_metric">${[["sales","市场需求 / 销量"],["price","售价"],["bsr","小类目 BSR"],["rating","评分"],["reviews","评论数"]].map(([k,v]) => `<option value="${k}"${trendMetric===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
      <label>对象<select name="trend_subject"><option value="all"${trendSubject==="all"?" selected":""}>全部（自身+竞品）</option><option value="self"${trendSubject==="self"?" selected":""}>自身</option>${activeCompetitors.map(c => `<option value="${esc(c.id)}"${trendSubject===c.id?" selected":""}>${esc(c.internal_name || c.asin)}</option>`).join("")}</select></label>
      <label>开始<input type="date" name="trend_from" value="${esc(trendFrom)}"></label><label>结束<input type="date" name="trend_to" value="${esc(trendTo)}"></label>
      <button type="submit">应用趋势筛选</button>
    </form>
    <p class="field-note">只展示真实录入的观察节点与周期，不补造连续曲线；AI 运营节奏解释与未来预测在下方及竞品详情中分层展示，预测非事实；活动观察与推测分开列示。</p>
    <div class="table-scroll"><table class="product-table"><thead><tr><th>真实观察日期 / 周期</th><th>对象</th><th>指标值 / 来源</th><th>覆盖 / 性质</th><th>详情</th></tr></thead><tbody>${trendPointRows || `<tr><td colspan="5">暂无所选范围的历史观察，待获取；不补造趋势线。</td></tr>`}</tbody></table></div>
    ${(() => {
      const trendReports = successReports.filter(r => r.report_type === "trend_node" || r.report_type === "competitor_rhythm").slice(0, 3);
      if (!trendReports.length) return `<details class="m4-gaps"><summary>AI 趋势解读与预测（暂无）</summary><p class="field-note">在 W15 节点详情或竞品详情“运营节奏”中基于真实观察生成，不补造趋势线。</p></details>`;
      return `<details class="m4-gaps" open><summary>AI 趋势解读与预测（${trendReports.length} 条，历史事实与预测分层）</summary>${trendReports.map(report => { const rj = reportJsonOf(report); return `<div class="m4-ai-item"><strong>${esc(MARKET_REPORT_TYPES[report.report_type] || report.report_type)}</strong> <small>${esc(fmtTime(report.created_at))} · ${esc(report.model_id || "")}</small><p>${esc(rj.summary || "")}</p>${renderForecasts(rj.forecasts || [], esc)}</div>`; }).join("")}</details>`;
    })()}
  </section>`;

  // Market alerts summary
  const openAlerts = alerts.filter(a => a.status !== "resolved");
  const alertRowHtml = (a, compact = false) => `<tr>
    <td><span class="status-tag ${a.severity==='high'?'warn':''} small">${esc(ALERT_SEVERITY[a.severity] || a.severity)}</span><small>${esc(ALERT_STATUS[a.status] || a.status)}</small></td>
    <td><a href="${esc(href({m4_panel:"alert", aid:a.id}, "#m4-drawer"))}"><strong>${esc(a.title)}</strong></a><small>${esc(ALERT_TYPES[a.alert_type] || a.alert_type)} · ${esc(FACT_STATUS[a.fact_status] || a.fact_status)} · ${esc(a.subject_label || a.subject_asin || "监控样本")}</small></td>
    <td>${esc(String(a.observed_at || "").slice(0,10))}<small>周期 ${esc(a.period_start)} 至 ${esc(a.period_end)}</small></td>
    ${compact ? "" : `<td>${esc(a.summary || "")}</td>`}
    <td>${a.task_id ? `<a href="/workspace?task=${encodeURIComponent(a.task_id)}#w09-drawer">关联任务</a>` : `<a href="${esc(href({m4_panel:"alert", aid:a.id}, "#m4-drawer"))}">处理 W16</a>`}</td>
  </tr>`;
  const alertSection = `<section class="m4-section card" id="market-alerts">
    <div class="section-head"><h2>05 市场预警与动态</h2><div class="m4-actions"><form class="inline-form" method="post" action="${esc(productHref(product, basePath))}">${periodHidden()}<input type="hidden" name="action" value="market_scan"><button type="submit">立即巡检（按需）</button></form><a href="${esc(href({m4_panel:"alerts"}, "#m4-drawer"))}">全部市场预警 W17</a></div></div>
    <p class="field-note">基础预警依据真实观察变化与确定性数据质量校验生成；未接入 P10 规则阈值，因此优先级统一标“待确认”，不伪造自动巡检/通知。重复巡检按事件去重；标记已处理不等于风险解决，需记录复核。</p>
    ${openAlerts.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>优先级 / 状态</th><th>事件 / 对象</th><th>真实观察时间</th><th>摘要</th><th>处理</th></tr></thead><tbody>${openAlerts.slice(0, 8).map(a => alertRowHtml(a, false)).join("")}</tbody></table></div>` : `<p class="empty-state">当前没有未处理市场预警。录入竞品观测数据后点击“立即巡检”，或等待 P09 自动巡检接入。</p>`}
    <p class="overview-links"><a href="${esc(href({m4_panel:"data"}, "#m4-drawer"))}">录入观测数据</a> · <a href="${esc(productHref(product, "/products/plan", {...queryBase, analysis:1, atab:"suggestions"}) + "#w05-analysis-drawer")}">运营计划调整 W18（复用 P03 候选重规划入口）</a></p>
  </section>
  <p class="field-note m4-foot">P04 第二次已接入：AI 市场分析六视图（W04/W05）、AI 发现竞品（W07）、竞品关键词/Listing/评论深度分析与运营节奏/趋势预测；AI 仅基于已录入且有来源的数据分析，缺失或外部未接入项明确列为缺口，不伪造事实。任何建议均需人工确认，不自动修改生效方案或执行外部平台调价/活动。</p>
  </div>`;

  function periodHidden() {
    return Object.entries(queryBase).map(([k,v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  }

  const quickWorkspace=competitorPage ? renderCompetitorWorkspace({competitors,snapshots,scope,product,esc,href,periodHidden,page:mcPaging.page,pageSize:mcPaging.size,error,saved:savedText,notice:url.searchParams.get("mc_notice")||""}) : "";
  const sections = competitorPage
    ? `${quickWorkspace}<div class="m4-actions" style="margin:12px 0"><a class="button-link" href="${esc(href({m4_panel:"add"}, "#m4-drawer"))}">高级添加 W06</a><a class="button-link" href="${esc(href({m4_panel:"discovery"}, "#m4-drawer"))}">AI 发现竞品 W07</a><a class="button-link" href="${esc(href({m4_panel:"compare"}, "#m4-drawer"))}">自身与竞品对比 W10</a></div><details class="mc-more"${categoryFilter || watchFilter ? " open" : ""}><summary>竞品分类、等级与周期观测</summary>${competitorSection}</details>`
    : `${overviewSection}${trendSection}${alertSection}`;

  // ---------- overlays ----------
  const panel = url.searchParams.get("m4_panel") || "";
  const panelError = error ? `<p class="alert error" role="alert">${esc(error)}</p>` : "";
  const panelSaved = savedText ? `<p class="alert ok">${esc(savedText)}</p>` : "";
  const hiddenPeriod = periodHidden();
  const drawerOpen = (title, body, tabs = "", cls = "") => `<div class="drawer-overlay" id="m4-drawer"><div class="drawer-panel m4-drawer ${cls}" role="dialog" aria-modal="true" aria-labelledby="m4-title"><div class="drawer-head"><h2 id="m4-title">${esc(title)}</h2><a class="drawer-close" href="${esc(closeHref)}" aria-label="关闭">×</a></div>${tabs}<div class="drawer-body">${panelError}${panelSaved}${body}</div></div></div>`;
  const dialog = (title, body) => `<div class="drawer-overlay dialog-overlay" id="m4-drawer"><div class="dialog-panel m4-dialog" role="dialog" aria-modal="true" aria-labelledby="m4-title"><div class="dialog-head"><h2 id="m4-title">${esc(title)}</h2><a class="drawer-close" href="${esc(closeHref)}" aria-label="关闭">×</a></div>${body}</div></div>`;
  let overlays = "";

  if (panel === "scope") {
    const stab = ["definition", "sample", "caliber", "history"].includes(url.searchParams.get("stab") || "") ? url.searchParams.get("stab") : "definition";
    const tabs = `<nav class="drawer-tabs" aria-label="市场范围视图">${[["definition","1 市场定义"],["sample","2 竞品样本"],["caliber","3 统计口径"],["history","4 历史版本"]].map(([k,v]) => `<a href="${esc(href({m4_panel:"scope", stab:k}, "#m4-drawer"))}"${stab===k?' aria-current="page"':""}>${esc(v)}</a>`).join("")}</nav>`;
    let body = "";
    if (stab === "definition") {
      const s = currentScope || {name:productLabel(product), category_name:"", category_id:"", keywords:"", product_type:"", price_min:null, price_max:null, price_currency:"USD", audience:"", comp_scope:"", default_period_mode:"month"};
      body = `<form class="p03-form" method="post" action="${esc(productHref(product, basePath))}">
        ${hiddenPeriod}<input type="hidden" name="action" value="scope_save">
        <label>内部市场名称（必填，最多 120 字）<input name="name" maxlength="120" required value="${esc(s.name || "")}"></label>
        <div class="p2-two-col">
          <label>站点<input value="${esc("美国站（" + (scope.marketplaceId || "ATVPDKIKX0DER") + "）")}" readonly></label>
          <label>小类目名称<input name="category_name" maxlength="120" value="${esc(s.category_name || "")}" placeholder="例如：厨房收纳"></label>
          <label>小类目 ID<input name="category_id" maxlength="80" value="${esc(s.category_id || "")}"></label>
          <label>核心关键词（辅助定义市场与发现竞品，不用于需求计算）<input name="keywords" maxlength="300" value="${esc(s.keywords || "")}"></label>
          <label>产品类型<input name="product_type" maxlength="120" value="${esc(s.product_type || "")}"></label>
          <label>参考价币种<input name="price_currency" maxlength="3" value="${esc(s.price_currency || "USD")}"></label>
          <label>参考价下限<input name="price_min" inputmode="decimal" value="${s.price_min ?? ""}"></label>
          <label>参考价上限<input name="price_max" inputmode="decimal" value="${s.price_max ?? ""}"></label>
        </div>
        <label>目标用户 / 竞争范围说明<textarea name="audience" rows="2" maxlength="300">${esc(s.audience || "")}</textarea></label>
        <label>补充竞争范围说明<textarea name="comp_scope" rows="2" maxlength="500">${esc(s.comp_scope || "")}</textarea></label>
        <label>变更原因（用于范围历史版本）<input name="change_reason" maxlength="300" placeholder="例如：按小类目与价格带重新界定竞争市场"></label>
        <p class="field-note">保存会生成新的市场范围版本并记录变更历史；若定义未变化不重复生成版本。站点固定为当前产品美国站。</p>
        <button type="submit">保存市场范围</button>
      </form>`;
    } else if (stab === "sample") {
      const snap = currentScope ? JSON.parse(currentScope.sample_snapshot_json || "[]") : [];
      const removed = competitors.filter(c => c.monitor_status === "removed");
      body = `<p class="field-note">当前范围版本 ${currentScope ? "v" + currentScope.version : "未建立"}；有效样本仅包含“监控中”的关联竞品，暂停/取消不计入需求。竞品增删通过统一竞品关联管理，历史观察与版本保留。</p>
        <h3>当前有效关联样本（监控中 ${model.active.length} 个 · 暂停 ${model.paused.length} 个）</h3>
        ${activeCompetitors.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>竞品</th><th>分类 / 等级</th><th>监控状态</th><th>销量来源覆盖</th><th>操作</th></tr></thead><tbody>${activeCompetitors.map(c => {
          const salesObs = observations.filter(o => o.metric === "sales" && o.subject_type === "competitor" && o.competitor_id === c.id && o.period_start === period.start && o.period_end === period.end);
          const sources = [...new Set(salesObs.map(o => `${o.source}·${NATURES[o.nature] || o.nature}`))];
          return `<tr><td><strong>${esc(c.internal_name || c.asin)}</strong><small>ASIN ${esc(c.asin)}${c.parent_asin ? " · Parent " + esc(c.parent_asin) : ""}</small></td><td>${esc(MARKET_CATEGORIES[c.category])}<small>${esc(WATCH_LEVELS[c.watch_level])}</small></td><td><span class="status-tag ${c.monitor_status==='active'?'ok':'warn'}">${esc(MONITOR_STATUS[c.monitor_status])}</span></td><td>${salesObs.length ? esc(sources.join("；")) : `<span class="m4-missing">当期无销量观测</span>`}</td><td><a href="${esc(href({m4_panel:"competitor", id:c.id, ctab:"profile"}, "#m4-drawer"))}">详情 W09</a></td></tr>`;
        }).join("")}</tbody></table></div>` : `<p>暂无竞品关联。请在主页面点击“添加竞品 W06”。</p>`}
        ${removed.length ? `<h3>已取消关联（历史保留）</h3><ul class="p2-list">${removed.map(c => `<li>${esc(c.internal_name || c.asin)}（ASIN ${esc(c.asin)}）· 取消于 ${esc(fmtTime(c.removed_at))} · 原因：${esc(c.removed_reason || "未记录")}</li>`).join("")}</ul>` : ""}
        <p class="field-note">当前版本样本快照：${snap.length ? esc(snap.map(i => `${i.asin}(${i.monitor_status === "active" ? "监控中" : "暂停"})`).join("、")) : "空"}。快照版本数 ${data.scopes.length}。</p>`;
    } else if (stab === "caliber") {
      body = `<dl class="kv drawer-kv">
        <dt>已确认公式（只读）</dt><dd><strong>市场需求 D = 当前产品有效关联且监控中的竞品销量之和，不含自身。</strong>不使用关键词搜索量×搜索转化率。</dd>
        <dt>样本范围</dt><dd>同站点 + ASIN 去重；仅监控中的有效关联竞品；父子重叠且无可验证非重叠销量时标待核实且不纳入合计。</dd>
        <dt>缺失口径</dt><dd>缺失销量不补零；真实 0 可计入；部分缺失显示有效样本合计与覆盖数量/比例；全部缺失显示待获取。</dd>
        <dt>性质与来源</dt><dd>实际/估算以及不同来源、单位分组展示，不混算合计；每条观测标注来源、观察日期与不确定性。</dd>
        <dt>环比 / 同比</dt><dd>优先固定可比样本：只纳入当前与对比期均存在且口径/来源/性质一致的竞品；上期缺失、为零或不一致时不输出误导增长率。</dd>
        <dt>份额</dt><dd>自身销量份额 = 自身销量 /（自身销量 + 有效竞品样本合计），仅在自身与样本口径一致时计算；仅代表监控样本，不代表 Amazon 全类目市场份额。</dd>
        <dt>价格带</dt><dd>仅采用同币种、同价格类型且有效的当期价格观察，标记观察时间与来源。</dd>
        <dt>BSR</dt><dd>必须为真实小类目排名并记录类目 ID、站点、对象与时间，不以大类或关键词排名替代。</dd>
        <dt>当前口径配置</dt><dd>${currentScope ? esc(currentScope.stat_caliber_json || "") : "尚未建立范围版本"}</dd>
      </dl><p class="field-note">以上口径已锁定，不可在页面随意更改；范围版本变化单独记录并与同样本趋势分开显示。</p>`;
    } else {
      body = `<p class="field-note">每次市场定义修改、竞品新增/取消/暂停或恢复都会生成新版本并保留历史；历史版本快照包含当时样本成员。当前版本 ${currentScope ? "v" + currentScope.version : "无"}。</p>
        ${data.scopes.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>版本</th><th>变更类型 / 时间</th><th>变更摘要 / 原因</th><th>样本快照</th></tr></thead><tbody>${data.scopes.map(v => {
          const snap = JSON.parse(v.sample_snapshot_json || "[]");
          return `<tr><td><strong>v${v.version}</strong>${v.version === currentScope?.version ? `<small><span class="status-tag ok small">当前生效范围</span></small>` : ""}</td><td>${esc(v.change_type)}<small>${esc(fmtTime(v.created_at))} · ${esc(v.created_by || "管理员")}</small></td><td>${esc(v.change_summary || "—")}<small>原因：${esc(v.change_reason || "未记录")}</small></td><td>${snap.length ? snap.map(i => `${esc(i.asin)}${i.monitor_status === "active" ? "" : "（暂停）"}`).join("、") : "空样本"}<small>${snap.length} 条</small></td></tr>`;
        }).join("")}</tbody></table></div>` : `<p>尚未建立市场范围版本。保存市场定义或添加首个竞品后自动生成。</p>`}`;
    }
    overlays += drawerOpen("W01 市场范围设置", body, tabs);
  }

  if (panel === "metric") {
    const kind = url.searchParams.get("metric") || "demand";
    let body = "";
    if (kind === "count") {
      body = `<dl class="kv drawer-kv"><dt>统计周期</dt><dd>${esc(period.start)} 至 ${esc(period.end)}（UTC）</dd><dt>监控数量</dt><dd>监控中 ${model.monitored.active_count} 个 · 暂停 ${model.monitored.paused_count} 个 · 有效销量样本 ${model.monitored.valid_sales_count} 个（覆盖 ${model.monitored.coverage_pct === null ? "—" : model.monitored.coverage_pct.toFixed(1) + "%"}）</dd><dt>缺失 / 重复 / 重叠</dt><dd>缺失销量 ${model.monitored.missing_sales_count} 个 · 重复 ASIN ${model.monitored.duplicate_count} 个 · 父子重叠 ${model.monitored.overlap_count} 对</dd></dl>
        <h3>有效关联明细</h3><div class="table-scroll"><table class="product-table"><thead><tr><th>竞品</th><th>关联状态</th><th>分类 / 等级</th><th>当期销量</th><th>缺口原因</th></tr></thead><tbody>${competitors.filter(c => c.monitor_status !== "removed").map(c => {
          const gap = demand.gaps.find(g => g.competitor_id === c.id || g.asin === c.asin);
          const latest = latestObservation(observations, {competitorId:c.id, asin:c.asin, metric:"sales", period});
          return `<tr><td>${esc(c.internal_name || c.asin)}<small>ASIN ${esc(c.asin)}</small></td><td>${esc(MONITOR_STATUS[c.monitor_status])}</td><td>${esc(MARKET_CATEGORIES[c.category])}<small>${esc(WATCH_LEVELS[c.watch_level])}</small></td><td>${latest ? metricCell("sales", latest) : `<span class="m4-missing">待获取</span>`}</td><td>${gap ? esc(gap.reason) : c.monitor_status === "paused" ? "已暂停监控，不计入有效样本" : "—"}</td></tr>`;
        }).join("")}</tbody></table></div>
        ${model.duplicates.length ? `<p class="alert error">发现重复 ASIN：${esc(model.duplicates.map(d => d.asin + "（" + d.ids.join("/") + "）").join("；"))}，已按站点+ASIN 去重计数。</p>` : ""}
        ${model.overlaps.length ? `<p class="alert error">发现父子重叠：${esc(model.overlaps.map(o => `${o.parent_asin}/${o.child_asin}`).join("；"))}，无凭证时未纳入需求合计。</p>` : ""}`;
    } else if (kind === "price") {
      body = `<p class="field-note">统计周期 ${esc(period.start)} 至 ${esc(period.end)}（UTC）。仅展示同币种、同价格类型的有效当期观察；不同组不混算。</p>
        ${model.priceBand.length ? model.priceBand.map(g => `<section class="basis-card"><strong>${esc(g.currency)} · ${esc(PRICE_TYPES[g.price_type] || "未标价格类型")}（${g.count} 个竞品）</strong>
          <p>最低 ${esc(formatNumber(g.min))} · 最高 ${esc(formatNumber(g.max))} · 分布：低价段 ${g.distribution.low} / 中价段 ${g.distribution.mid} / 高价段 ${g.distribution.high}</p>
          <div class="table-scroll"><table class="product-table"><thead><tr><th>竞品</th><th>价格</th><th>性质 / 来源</th><th>观察时间</th><th>操作</th></tr></thead><tbody>${g.items.map(i => `<tr><td>${esc(i.label)}<small>ASIN ${esc(i.asin)}</small></td><td>${esc(i.currency)} ${esc(formatNumber(i.value))}</td><td>${esc(NATURES[i.nature] || i.nature)} · ${esc(i.source)}</td><td>${esc(String(i.observed_at).slice(0,10))}</td><td><a href="${esc(href({m4_panel:"competitor", id:i.competitor_id, ctab:"performance"}, "#m4-drawer"))}">竞品详情</a></td></tr>`).join("")}</tbody></table></div></section>`).join("") : `<p class="empty-state">当前周期尚无有效价格观察，待获取；不补造价格带。</p>`}`;
    } else if (kind === "bsr") {
      const ownBsrHistory = observations.filter(o => o.metric === "bsr" && o.subject_type === "self").slice(0, 12);
      const compBsr = competitors.filter(c => c.monitor_status === "active").map(c => ({comp:c, obs:latestObservation(observations, {competitorId:c.id, asin:c.asin, metric:"bsr", period})})).filter(i => i.obs);
      body = `<dl class="kv drawer-kv"><dt>当前自身 BSR</dt><dd>${model.ownBsr ? `<strong>#${esc(formatNumber(model.ownBsr.value))}</strong>` : `<span class="m4-missing">待获取</span>`}</dd>
        <dt>类目 ID / 名称</dt><dd>${model.ownBsr ? esc(model.ownBsr.category_id || "未填") + " · " + esc(model.ownBsr.category_name || "未填") : "需录入小类目 BSR 时填写"}</dd>
        <dt>观察时间 / 来源</dt><dd>${model.ownBsr ? esc(String(model.ownBsr.observed_at).slice(0,10)) + " · " + esc(model.ownBsr.source) + " · " + esc(NATURES[model.ownBsr.nature] || model.ownBsr.nature) : "未记录"}</dd>
        <dt>口径</dt><dd>仅真实小类目 BSR，记录类目 ID 与站点；不以大类/关键词排名替代；无历史不补造。</dd></dl>
        <h3>自身 BSR 历史节点</h3>${ownBsrHistory.length ? `<ul class="p2-list">${ownBsrHistory.map(o => `<li>${esc(String(o.observed_at).slice(0,10))} · #${esc(formatNumber(o.value))} · 类目 ${esc(o.category_id || "未填")} · ${esc(o.source)}（${esc(NATURES[o.nature] || o.nature)}）</li>`).join("")}</ul>` : `<p>暂无自身 BSR 历史观察，待获取。</p>`}
        <h3>竞品当期小类目 BSR</h3>${compBsr.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>竞品</th><th>BSR</th><th>类目 ID</th><th>观察时间 / 来源</th></tr></thead><tbody>${compBsr.map(({comp, obs}) => `<tr><td>${esc(comp.internal_name || comp.asin)}</td><td>#${esc(formatNumber(obs.value))}</td><td>${esc(obs.category_id || "未填")}</td><td>${esc(String(obs.observed_at).slice(0,10))} · ${esc(obs.source)} · ${esc(NATURES[obs.nature] || obs.nature)}</td></tr>`).join("")}</tbody></table></div>` : `<p>暂无竞品当期 BSR 观察。</p>`}`;
    } else {
      const groupsHtml = demand.groups.map(g => `<section class="basis-card"><strong>${esc(NATURES[g.nature] || g.nature)} · 来源 ${esc(g.source)} · 单位 ${esc(g.unit)}：合计 ${esc(formatNumber(g.total))} ${esc(g.unit)}（${g.sample_count} 个有效样本）</strong>
        <p class="field-note">${esc(growthHtml(g.comparison.previous, "环比"))}</p><p class="field-note">${esc(growthHtml(g.comparison.yoy, "同比"))}</p>
        <div class="table-scroll"><table class="product-table"><thead><tr><th>样本竞品</th><th>销量</th><th>性质 / 来源</th><th>观察时间 / 不确定性</th></tr></thead><tbody>${g.members.map(m => `<tr><td>${esc(m.label)}<small>ASIN ${esc(m.asin)}</small></td><td>${esc(formatNumber(m.value))} ${esc(m.unit)}</td><td>${esc(NATURES[m.nature] || m.nature)} · ${esc(m.source)}</td><td>${esc(String(m.observed_at).slice(0,10))}${m.uncertainty ? `<small>${esc(m.uncertainty)}</small>` : ""}</td></tr>`).join("")}</tbody></table></div></section>`).join("");
      body = `<dl class="kv drawer-kv"><dt>已确认公式</dt><dd><strong>市场需求 D = 有效关联且监控中的竞品销量之和，不含自身；不使用关键词搜索量×搜索转化率。</strong></dd>
        <dt>范围版本 / 周期</dt><dd>${currentScope ? "v" + currentScope.version + " · " + esc(currentScope.name) : "尚未建立范围版本"} · ${esc(period.start)} 至 ${esc(period.end)}（UTC）</dd>
        <dt>当前结果</dt><dd>${demand.status === "ok" ? `<strong>${esc(formatNumber(demand.total))} ${esc(demand.groups[0].unit)}</strong>（有效样本 ${demand.valid_count}/${demand.active_count}，覆盖 ${demand.coverage_pct === null ? "—" : demand.coverage_pct.toFixed(1) + "%"}）` : demand.status === "mixed" ? "存在多个不可混算口径，分组展示，不输出混合合计。" : `<span class="m4-missing">待获取</span>（全部有效样本均无有效当期销量）`}</dd>
        <dt>自身样本份额</dt><dd>${model.ownShare.status === "ok" && model.ownShare.share_pct !== null ? `${model.ownShare.share_pct.toFixed(2)}%（自身 ${formatNumber(model.ownShare.own_value)} /（自身 + 竞品样本合计））` : esc(model.ownShare.note)}</dd>
        <dt>统计边界</dt><dd>缺失不补零；真实 0 可计入；实际/估算与来源分组不混算；环比/同比优先固定可比样本，范围变化与同样本趋势分开显示。</dd></dl>
        <h3>样本销量明细与口径分组</h3>${groupsHtml || `<p class="empty-state">待获取：全部有效关联竞品均无当期有效销量观察。</p>`}
        ${demand.gaps.length ? `<h3>未纳入样本 / 缺口（${demand.gaps.length}）</h3><ul class="p2-list">${demand.gaps.map(g => `<li><strong>${esc(g.label)}</strong>：${esc(g.reason)}</li>`).join("")}</ul>` : ""}
        ${demand.duplicates.length ? `<p class="alert error">重复 ASIN：${esc(demand.duplicates.map(d => d.asin + "（" + d.ids.join("/") + "）").join("；"))}</p>` : ""}
        <p class="field-note">样本份额仅代表当前监控样本，不等于 Amazon 全类目市场份额。</p>`;
    }
    overlays += drawerOpen(`W03 市场指标明细 · ${kind === "demand" ? "市场需求" : kind === "count" ? "监控数量" : kind === "price" ? "样本价格带" : "自身小类目 BSR"}`, body, "", "m4-drawer-wide");
  }

  if (panel === "add") {
    overlays += dialog("W06 添加竞品关联", `<form method="post" action="${esc(productHref(product, basePath))}">
      ${hiddenPeriod}<input type="hidden" name="action" value="competitor_add">
      <p class="field-note">当前站点：美国站（${esc(scope.marketplaceId || "ATVPDKIKX0DER")}）。外部身份/站点接口尚未验证接入，保存将建立内部关联并标“外部身份待核实”，不伪造商品或销量。</p>
      <div class="form-grid">
        <label>竞品 ASIN（10 位字母/数字，必填）<input name="asin" maxlength="10" required placeholder="例如 B0XXXXXXXX"></label>
        <label>内部名称（必填）<input name="internal_name" maxlength="120" required placeholder="例如 竞品A-低价款"></label>
        <label>真实父 ASIN（可选，仅使用已核实关系）<input name="parent_asin" maxlength="10"></label>
        <label>分类<select name="category">${Object.entries(MARKET_CATEGORIES).map(([k,v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
        <label>关注等级<select name="watch_level">${Object.entries(WATCH_LEVELS).map(([k,v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
        <label>内部记录标题（可选）<input name="title" maxlength="240"></label>
        <label>品牌（可选，人工核实）<input name="brand" maxlength="100"></label>
        <label>商品类目名称（可选）<input name="category_name" maxlength="120"></label>
        <label>小类目 ID（可选）<input name="category_id" maxlength="80"></label>
      </div>
      <label>添加原因<input name="added_reason" maxlength="300" placeholder="例如：同用途、同价格带直接竞品"></label>
      <label>备注<textarea name="notes" rows="2" maxlength="500"></textarea></label>
      <div class="dialog-actions"><button type="submit">确认建立竞品关联</button><a href="${esc(closeHref)}">取消</a></div>
    </form>`);
  }

  if (panel === "data") {
    const objectDefault = url.searchParams.get("object") || "self";
    const subjectOptions = `<option value="self"${objectDefault==="self"?" selected":""}>自身（当前产品，不计入市场需求）</option>${activeCompetitors.map(c => `<option value="${esc(c.id)}"${objectDefault===c.id?" selected":""}>${esc(c.internal_name || c.asin)}（ASIN ${esc(c.asin)} · ${esc(MONITOR_STATUS[c.monitor_status])}）</option>`).join("")}`;
    overlays += dialog("录入市场观测数据（人工核实）", `<form method="post" action="${esc(productHref(product, basePath))}">
      ${hiddenPeriod}<input type="hidden" name="action" value="metric_add">
      <p class="field-note">外部竞品销量/价格/BSR 接口尚未验证接入；当前通过人工核实录入并明确标注来源、性质与观察时间。系统按输入如实计算，不补造缺失数据。</p>
      <label>实际观察对象<select name="subject">${subjectOptions}</select></label>
      <div class="form-grid">
        <label>指标<select name="metric"><option value="sales">销量（件，按周期合计）</option><option value="price">售价（同币种同价格类型）</option><option value="bsr">小类目 BSR（真实类目）</option><option value="rating">评分（0–5）</option><option value="reviews">评论数（条）</option></select></label>
        <label>数值（必填）<input name="value" inputmode="decimal" required placeholder="例如 3200 / 27.99 / 21"></label>
        <label>数据性质<select name="nature"><option value="actual">实际值</option><option value="estimated">估算值</option></select></label>
        <label>来源（必填，例如 人工核实/第三方报告）<input name="source" maxlength="120" required value="人工核实"></label>
        <label>价格类型（售价必填）<select name="price_type"><option value="">仅售价选择</option>${Object.entries(PRICE_TYPES).map(([k,v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
        <label>币种（售价，3 位大写）<input name="currency" maxlength="3" value="USD"></label>
        <label>小类目 ID（BSR 必填）<input name="category_id" maxlength="80"></label>
        <label>小类目名称（BSR 可选）<input name="category_name" maxlength="120"></label>
        <label>统计周期开始<input type="date" name="period_start" value="${esc(period.start)}" required></label>
        <label>统计周期结束<input type="date" name="period_end" value="${esc(period.end)}" required></label>
        <label>观察日期（点指标/销量观察时间）<input type="date" name="observed_at" value="${esc(period.mode === "month" ? (period.end > new Date().toISOString().slice(0,10) ? new Date().toISOString().slice(0,10) : period.end) : period.end)}"></label>
        <label>不确定性说明（可选）<input name="uncertainty" maxlength="240" placeholder="例如：第三方估算误差约 ±15%"></label>
      </div>
      <label>来源引用 / 证据路径（可选）<input name="source_ref" maxlength="500" placeholder="报告文件、截图名或链接"></label>
      <label>口径与备注（可选）<input name="note" maxlength="500"></label>
      <div class="dialog-actions"><button type="submit">保存观测数据</button><a href="${esc(closeHref)}">取消</a></div>
    </form>`);
  }

  if (panel === "observe") {
    const comp = activeMap[url.searchParams.get("id") || ""] || competitors.find(c => c.id === url.searchParams.get("id") && c.monitor_status !== "removed");
    if (!comp) overlays += drawerOpen("W12 新增人工观察", `<p>竞品不存在、已取消关联或不在当前授权范围。</p>`);
    else overlays += dialog(`W12 新增人工观察 · ${comp.internal_name || comp.asin}`, `<form method="post" action="${esc(productHref(product, basePath))}">
      ${hiddenPeriod}<input type="hidden" name="action" value="observation_add"><input type="hidden" name="competitor_id" value="${esc(comp.id)}">
      <p class="field-note">实际对象：${esc(comp.internal_name || comp.asin)}（ASIN ${esc(comp.asin)}）。人工观察与推测分开：确认活动才选择“确认活动”；未知活动起止日期请留空，不推断完整持续期。</p>
      <div class="form-grid">
        <label>观察日期<input type="date" name="observed_at" required value="${esc(new Date().toISOString().slice(0,10))}"></label>
        <label>事件类型<select name="event_type">${Object.entries(EVENT_TYPES).map(([k,v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
        <label>来源 / 证据来源（必填）<input name="source" maxlength="120" required value="人工核实"></label>
        <label>证据链接或来源引用<input name="source_ref" maxlength="500" placeholder="截图名、链接或核实记录"></label>
        <label>已知实际开始日期（未知留空）<input type="date" name="known_start"></label>
        <label>已知实际结束日期（未知留空）<input type="date" name="known_end"></label>
      </div>
      <label>观察事实（必填，最多 1000 字）<textarea name="fact_text" rows="3" maxlength="1000" required placeholder="例如：页面显示 $27.99，带 Deal 标签（活动结束时间未知）"></textarea></label>
      <label>备注<input name="note" maxlength="500"></label>
      <label>待核实事项<input name="verify_note" maxlength="500" placeholder="例如：待核实是否官方活动及资格"></label>
      <div class="dialog-actions"><button type="submit">保存人工观察</button><a href="${esc(closeHref)}">取消</a></div>
    </form>`);
  }

  if (panel === "analysis") {
    const atab = ["summary", "history", "config"].includes(url.searchParams.get("atab") || "") ? url.searchParams.get("atab") : "summary";
    const tabs = `<nav class="drawer-tabs" aria-label="AI 市场分析视图">${[["summary","1 六视图 W04"],["history","2 报告历史"],["config","3 发起/重新分析 W05"]].map(([k,v]) => `<a href="${esc(href({m4_panel:"analysis", atab:k, ...(displayMarketReport && k !== "config" ? {aid:displayMarketReport.id} : {})}, "#m4-drawer"))}"${atab===k?' aria-current="page"':""}>${esc(v)}</a>`).join("")}</nav>`;
    let body = "";
    if (atab === "summary") {
      if (!displayMarketReport) {
        body = `<div class="empty-state"><strong>尚无 AI 市场分析报告</strong><p>请在“发起/重新分析 W05”选择已验证模型并发起分析；系统只向模型提供已录入的市场范围、竞品、观测、预警、目标/方案与已核实规则，缺失项会列入数据缺口，不伪造结论。</p><a class="button-link" href="${esc(href({m4_panel:"analysis", atab:"config"}, "#m4-drawer"))}">前往 W05 发起分析</a></div>`;
      } else {
        const rj = reportJsonOf(displayMarketReport);
        body = `${reportMeta(displayMarketReport)}${renderMarketReport(rj, esc)}`;
      }
    } else if (atab === "history") {
      const marketReports = aiReports.filter(r => r.report_type === "market_analysis");
      const marketRuns = aiRuns.filter(r => r.report_type === "market_analysis");
      body = `<p class="field-note">保留每次成功报告与失败调用记录；模型调用失败不会生成占位报告。范围版本或统计周期变化后旧报告标记为已过期，可重新分析保留历史。</p>
        <h3>市场分析报告（${marketReports.length}）</h3>
        ${marketReports.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>生成时间 / 模型</th><th>周期 / 范围版本</th><th>状态</th><th>摘要</th><th>操作</th></tr></thead><tbody>${marketReports.map(r => { const rj = reportJsonOf(r); return `<tr><td>${esc(fmtTime(r.created_at))}<small>${esc(r.provider || "")} / ${esc(r.model_id || "")}</small></td><td>${esc(r.period_start)}~${esc(r.period_end)}<small>范围 v${esc(r.scope_version || 0)}</small></td><td>${r.status === "success" ? staleTag(r) : `<span class="status-tag warn small">失败</span>`}</td><td>${esc(rj.summary || r.error || "—")}</td><td><a href="${esc(href({m4_panel:"analysis", aid:r.id, atab:"summary"}, "#m4-drawer"))}">查看六视图 W04</a></td></tr>`; }).join("")}</tbody></table></div>` : `<p class="muted">暂无市场分析报告。</p>`}
        <h3>模型调用审计（最近 ${marketRuns.length} 次）</h3>
        ${marketRuns.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>时间 / 模型</th><th>状态</th><th>说明</th><th>耗时</th></tr></thead><tbody>${marketRuns.slice(0, 20).map(run => `<tr><td>${esc(fmtTime(run.created_at))}<small>${esc(run.provider || "")} / ${esc(run.model_id || "")}</small></td><td><span class="status-tag ${run.status === "success" ? "ok" : "warn"} small">${run.status === "success" ? "成功" : "失败"}</span></td><td>${esc(run.error || run.prompt_summary || "—")}</td><td>${esc(run.latency_ms || 0)} ms</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">暂无市场分析调用记录。</p>`}`;
    } else {
      const activeIds = new Set(activeCompetitors.map(c => c.id));
      const hasData = activeCompetitors.length && (observations.some(o => o.subject_type === "self" || activeIds.has(o.competitor_id) || !o.competitor_id) || events.some(e => activeIds.has(e.competitor_id) || e.subject_type === "self") || alerts.length);
      body = `<form class="p03-form" method="post" action="${esc(productHref(product, basePath))}">
        ${hiddenPeriod}<input type="hidden" name="action" value="analysis_run">
        ${modelFormNote}
        <div class="m4-ai-callout"><strong>本次分析将使用以下真实数据：</strong><ul>
          <li>市场范围：${currentScope ? `v${currentScope.version} ${esc(currentScope.name)}（类目 ${esc(currentScope.category_name || "未填")}，关键词 ${esc(currentScope.keywords || "未填")}，参考价 ${esc(currentScope.price_currency || "USD")} ${esc(currentScope.price_min ?? "—")}–${esc(currentScope.price_max ?? "—")}）` : "尚未建立 W01 市场范围"}</li>
          <li>竞品样本：${activeCompetitors.length ? `${activeCompetitors.length} 个（${activeCompetitors.map(c => esc(c.internal_name || c.asin)).join("、")}）` : "暂无有效竞品"}</li>
          <li>观测数据：${observations.length} 条数值观测（${observations.filter(o => o.nature === "estimated").length} 条估算）· ${events.length} 条人工观察 · ${alerts.length} 条市场预警</li>
          <li>目标与方案：${data.activeGoals?.[0] ? `生效目标 v${data.activeGoals[0].version} ${esc(data.activeGoals[0].name)}` : "无生效目标"} · ${data.activePlans?.[0] ? `生效方案 v${data.activePlans[0].version} ${esc(data.activePlans[0].name)}` : "无生效方案"}</li>
          <li>已核实人工规则：${data.verifiedRules?.length || 0} 条；P10 知识库未接入，不会引用或编造知识 ID。</li>
          <li>外部接口状态：${esc("销量/价格/BSR/关键词/Listing/评论外部接口均未验证接入，仅使用已录入且有来源的数据。")}</li>
        </ul></div>
        ${!hasData ? `<p class="alert error">当前尚无有效的竞品观测/事件数据，无法发起有依据的市场分析；请先完成 W06 与 W03 数据录入。</p>` : ""}
        <div class="form-grid">
          <label>已验证模型<select name="model"${availableModels.length ? "" : " disabled"}>${modelOptions("")}</select></label>
          <label>关联 09 人工分析任务<select name="create_task"><option value="0">仅生成报告</option><option value="1" selected>同时创建 09 人工分析任务</option></select></label>
        </div>
        <label>本次分析重点 / 问题（可选，最多 800 字）<textarea name="question" rows="3" maxlength="800" placeholder="例如：重点判断竞品降价是否带来销量转移、对自身价格与库存的影响，以及需要核实的条件"></textarea></label>
        <p class="field-note">模型调用将记录到市场 AI 调用审计；若失败会记录错误且不生成占位结论。分析输出六视图（市场判断、竞争格局、风险机会、对自身影响、运营建议、数据与知识）与情景预测；建议不会自动执行。</p>
        <button type="submit"${availableModels.length ? "" : " disabled"}>${latestMarketReport ? "重新分析并生成新报告 W05" : "确认发起 AI 市场分析 W05"}</button>
        ${availableModels.length ? "" : `<a href="/ai">前往 AI 与集成配置模型</a>`}
      </form>`;
    }
    overlays += drawerOpen("AI 市场分析与判断 W04/W05", body, tabs, "m4-drawer-wide");
  }

  if (panel === "discovery") {
    const discoveryReports = aiReports.filter(r => r.report_type === "discovery");
    const selectedReport = displayDiscoveryReport;
    const batchCandidates = selectedReport ? discoveryCandidates.filter(c => c.report_id === selectedReport.id) : [];
    const directions = selectedReport ? reportJsonOf(selectedReport).search_directions || [] : [];
    const historyLinks = discoveryReports.length ? `<p class="field-note">历史批次：${discoveryReports.slice(0, 8).map(r => `<a href="${esc(href({m4_panel:"discovery", did:r.id}, "#m4-drawer"))}">${esc(fmtTime(r.created_at))}（${esc(r.model_id || "模型")}）</a>`).join(" · ")}</p>` : "";
    const candidateRows = batchCandidates.map(c => {
      const statusText = DISCOVERY_STATUS[c.candidate_status] || c.candidate_status;
      const disabled = c.candidate_status === "added" || c.candidate_status === "ignored";
      return `<tr>
        <td><input type="checkbox" name="ids" value="${esc(c.id)}"${disabled ? " disabled" : ""} aria-label="选择候选 ${esc(c.asin || c.title || c.id)}"></td>
        <td>${c.asin ? `<input name="cand_asin_${esc(c.id)}" value="${esc(c.asin)}" maxlength="10" size="12" aria-label="候选 ASIN">` : `<input name="cand_asin_${esc(c.id)}" value="" maxlength="10" size="12" placeholder="待核实10位ASIN" aria-label="候选 ASIN">`}${c.title ? `<small>${esc(c.title)}</small>` : `<input name="cand_title_${esc(c.id)}" value="" maxlength="240" placeholder="可补充核实标题" aria-label="候选标题">`}</td>
        <td>${esc(c.brand || "—")}<small>${esc(c.category_name || "类目待核实")}${c.category_id ? " · " + esc(c.category_id) : ""}</small></td>
        <td>${esc(c.price || "—")} ${esc(c.price_currency || "USD")}<small>评分 ${esc(c.rating || "—")} · 评论 ${esc(c.reviews || "—")} · BSR ${esc(c.bsr || "—")}</small></td>
        <td>${esc(MARKET_CATEGORIES[c.recommended_category] || c.recommended_category)}<small>${esc(c.match_reason || "未提供理由")}</small></td>
        <td>${esc(c.data_gap || "未列缺口")}<small>${esc(c.source || "AI 候选（外部身份与字段待核实）")}</small></td>
        <td><span class="status-tag ${c.candidate_status === "added" ? "ok" : c.candidate_status === "ignored" ? "" : "warn"} small">${esc(statusText)}</span>${c.note ? `<small>${esc(c.note)}</small>` : ""}${c.competitor_id ? `<small>已关联竞品 ${esc(c.competitor_id.slice(0, 8))}</small>` : ""}</td>
      </tr>`;
    }).join("");
    const candidateForm = selectedReport ? `<h3>候选竞品（本批 ${batchCandidates.length} 个）</h3>
      <p class="field-note">AI 候选均为“外部身份与字段待核实”。勾选后可：① 进一步核实（可修正 ASIN/标题，仅标记已核实，不进入样本）；② 确认纳入（写入竞品关联并生成范围版本，外部字段仍需核实）；③ 忽略（不进入样本）。未确认候选不改变市场需求样本，不会伪造字段。</p>
      ${batchCandidates.length ? `<form method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="discovery_batch">
        <div class="table-scroll"><table class="product-table"><thead><tr><th>选择</th><th>ASIN / 标题</th><th>品牌 / 类目</th><th>候选字段（未核实）</th><th>推荐分类 / 匹配理由</th><th>数据缺口 / 来源</th><th>状态</th></tr></thead><tbody>${candidateRows}</tbody></table></div>
        <div class="form-grid"><label>处理方式<select name="decision"><option value="verify">进一步核实（仍不纳入样本）</option><option value="add">确认纳入竞品监控</option><option value="ignore">忽略候选</option></select></label><label>核实 / 处理备注（可选）<input name="note" maxlength="500" placeholder="例如：已核对 Amazon 美国站页面，标题/品牌已核实"></label></div>
        <button type="submit">对所选候选执行</button>
      </form>` : `<p class="empty-state">本批次模型未返回候选；请参考上方搜索方向，通过 W06 人工添加竞品，或补充条件重新发起 W07。</p>`}` : "";
    const body = `<form class="p03-form" method="post" action="${esc(productHref(product, basePath))}">
        ${hiddenPeriod}<input type="hidden" name="action" value="discovery_run">
        ${modelFormNote}
        <p class="field-note">W07 依据市场范围（类目、关键词、价格带、产品属性）与补充条件生成候选竞品与检索方向；模型不会声称已实时访问 Amazon，候选字段默认未核实。可粘贴已核实的候选池供模型筛选排序，未确认候选不进入市场需求样本。</p>
        ${currentScope ? `<p class="field-note">当前市场范围：v${currentScope.version} ${esc(currentScope.name)} · 类目 ${esc(currentScope.category_name || "未填")} · 关键词 ${esc(currentScope.keywords || "未填")} · 参考价 ${esc(currentScope.price_currency || "USD")} ${esc(currentScope.price_min ?? "—")}–${esc(currentScope.price_max ?? "—")}</p>` : `<p class="alert error">尚未建立市场范围 W01；请先设置类目、关键词与价格带。</p>`}
        <label>补充发现条件（可选，最多 1200 字）<textarea name="criteria" rows="2" maxlength="1200" placeholder="例如：寻找同用途、厨房收纳类、$15–$35、带透明盖、至少 500 条评论的美国站直接竞品"></textarea></label>
        <label>已核实候选池（可选，每行一个；格式：ASIN | 标题 | 品牌 | 类目 | 价格 | 评分 | 评论数 | BSR）<textarea name="candidate_pool" rows="3" maxlength="4000" placeholder="若提供候选池，模型只从候选池筛选排序；未核实字段请留空，不伪造。"></textarea></label>
        <div class="form-grid"><label>已验证模型<select name="model"${availableModels.length ? "" : " disabled"}>${modelOptions("")}</select></label></div>
        <button type="submit"${availableModels.length && currentScope ? "" : " disabled"}>${latestDiscoveryReport ? "重新发起 AI 发现竞品 W07" : "发起 AI 发现竞品 W07"}</button>
        ${availableModels.length ? "" : `<a href="/ai">前往 AI 与集成配置模型</a>`}
      </form>
      ${selectedReport ? `<div class="m4-ai-item"><strong>最近批次结果 · ${esc(fmtTime(selectedReport.created_at))} · ${esc(selectedReport.provider || "")} / ${esc(selectedReport.model_id || "")}</strong>${reportStale(selectedReport) ? `<p class="alert info">${esc(reportStale(selectedReport))}</p>` : ""}<p>${esc(reportJsonOf(selectedReport).summary || "模型未返回摘要")}</p>${directions.length ? `<p>检索方向：${directions.map(d => esc(d)).join("；")}</p>` : ""}<p class="field-note">输入条件：${esc(selectedReport.question || "未填")}</p>${selectedReport.task_id ? `<a href="/workspace?task=${encodeURIComponent(selectedReport.task_id)}#w09-drawer">查看关联任务</a>` : `<form class="inline-form" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="report_task"><input type="hidden" name="id" value="${esc(selectedReport.id)}"><button type="submit">创建候选核实任务（09）</button></form>`}</div>` : ""}
      ${candidateForm}${historyLinks}`;
    overlays += drawerOpen("AI 发现竞品 W07", body, "", "m4-drawer-xwide");
  }

  if (panel === "competitor") {
    const comp = competitors.find(c => c.id === url.searchParams.get("id"));
    if (!comp) overlays += drawerOpen("W09 竞品详情", `<p>竞品不存在或不在当前产品授权范围。</p>`);
    else {
      const ctab = ["profile", "performance", "rhythm", "keywords", "listing", "alerts"].includes(url.searchParams.get("ctab") || "") ? url.searchParams.get("ctab") : "profile";
      const tabs = `<nav class="drawer-tabs" aria-label="竞品详情视图">${[["profile","1 基本档案"],["performance","2 经营表现"],["rhythm","3 运营节奏"],["keywords","4 关键词"],["listing","5 Listing及评价"],["alerts","6 观察与预警"]].map(([k,v]) => `<a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:k}, "#m4-drawer"))}"${ctab===k?' aria-current="page"':""}>${esc(v)}</a>`).join("")}</nav>`;
      const compObs = observations.filter(o => o.subject_type === "competitor" && (o.competitor_id === comp.id || (!o.competitor_id && o.asin === comp.asin)));
      const compEvents = events.filter(e => e.competitor_id === comp.id);
      const compAlerts = alerts.filter(a => a.competitor_id === comp.id);
      const compHistory = data.competitorHistory.filter(h => h.competitor_id === comp.id);
      const compReports = successReports.filter(r => r.competitor_id === comp.id);
      const compKeywords = keywordObservations.filter(k => k.competitor_id === comp.id);
      const compListings = listingSnapshots.filter(l => l.competitor_id === comp.id);
      const compReviews = reviewRecords.filter(r => r.competitor_id === comp.id);
      const compDeepReports = type => compReports.filter(r => r.report_type === type);
      const selectedDeepType = ctab === "keywords" ? "competitor_keywords" : ctab === "listing" ? "competitor_listing" : ctab === "rhythm" ? "competitor_rhythm" : "";
      const selectedDeepReport = selectedDeepType ? (successReports.find(r => r.id === url.searchParams.get("aid") && r.report_type === selectedDeepType && r.competitor_id === comp.id) || compDeepReports(selectedDeepType)[0] || null) : null;
      const deepForm = (type, label) => `<form class="drawer-action" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="deep_analyze"><input type="hidden" name="analysis_type" value="${esc(type)}"><input type="hidden" name="competitor_id" value="${esc(comp.id)}">
        ${modelFormNote}<label>已验证模型<select name="model"${availableModels.length ? "" : " disabled"}>${modelOptions("")}</select></label><button type="submit"${availableModels.length ? "" : " disabled"}>${esc(label)}</button>${availableModels.length ? "" : `<a href="/ai">前往配置模型</a>`}</form>`;
      const deepReportBlock = report => report ? `<div class="m4-ai-item">${reportMeta(report)}${renderDeepReport(reportJsonOf(report), esc, report.report_type)}</div>` : `<p class="muted">暂无该类型 AI 报告。</p>`;
      let body = "";
      if (ctab === "profile") {
        body = `<dl class="kv drawer-kv">
          <dt>站点 / ASIN</dt><dd>美国站（${esc(comp.marketplace_id || "ATVPDKIKX0DER")}）· 竞品 ASIN ${esc(comp.asin)} · 父 ASIN ${esc(comp.parent_asin || "待核实")}</dd>
          <dt>外部身份</dt><dd>${comp.identity_verified ? "已验证" : "外部身份/站点接口尚未验证接入，当前为人工录入标识，待核实"}</dd>
          <dt>父子关系</dt><dd>${esc(competitorRelationship(comp,activeCompetitors,(()=>{try{return JSON.parse(snapshots.find(s=>s.competitor_id===comp.id)?.profile_json||"{}")}catch{return {}}})()).type)}</dd>
          <dt>商品信息（SIF 或人工录入）</dt><dd>标题：${esc(comp.title || "未录入")} · 品牌：${esc(comp.brand || "未录入")} · 类目：${esc(comp.category_name || "未录入")}${comp.category_id ? "（" + esc(comp.category_id) + "）" : ""}</dd>
          <dt>内部关联</dt><dd>${esc(MARKET_CATEGORIES[comp.category])} · ${esc(WATCH_LEVELS[comp.watch_level])} · ${esc(MONITOR_STATUS[comp.monitor_status])} · 添加于 ${esc(fmtTime(comp.created_at))}${comp.removed_at ? " · 取消于 " + esc(fmtTime(comp.removed_at)) : ""}</dd>
          <dt>添加原因 / 备注</dt><dd>${esc(comp.added_reason || "未填写")}${comp.notes ? " · " + esc(comp.notes) : ""}${comp.removed_reason ? " · 取消原因：" + esc(comp.removed_reason) : ""}</dd></dl>
          ${comp.monitor_status === "removed" ? `<p class="alert info">已取消关联，历史和事实保留，不再计入市场需求。</p>` : `<h3>W11 编辑竞品内部属性</h3><form class="p03-form" method="post" action="${esc(productHref(product, basePath))}">
            ${hiddenPeriod}<input type="hidden" name="action" value="competitor_edit"><input type="hidden" name="id" value="${esc(comp.id)}">
            <label>内部名称<input name="internal_name" maxlength="120" value="${esc(comp.internal_name || "")}" required></label>
            <label>竞品真实父 ASIN（人工核实）<input name="parent_asin" maxlength="10" value="${esc(comp.parent_asin||"")}" placeholder="子体填写所属父 ASIN；父体填写本 ASIN"></label>
            <p class="field-note">已核实父体填本 ASIN，子体填真实父 ASIN，未核实留空。不用变体数量猜测关系；修改父 ASIN 会校验市场需求父子重叠。</p>
            <div class="form-grid"><label>分类<select name="category">${Object.entries(MARKET_CATEGORIES).map(([k,v]) => `<option value="${k}"${comp.category===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
            <label>关注等级<select name="watch_level">${Object.entries(WATCH_LEVELS).map(([k,v]) => `<option value="${k}"${comp.watch_level===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
            <label>实际监控状态<select name="monitor_status"><option value="active"${comp.monitor_status==="active"?" selected":""}>监控中（纳入有效样本）</option><option value="paused"${comp.monitor_status==="paused"?" selected":""}>已暂停（保留关联但不计入样本）</option></select></label>
            <label>修改原因<input name="change_reason" maxlength="300" placeholder="记录修改原因"></label></div>
            <label>备注<textarea name="notes" rows="2" maxlength="500">${esc(comp.notes || "")}</textarea></label>
            <p class="field-note">仅保存本系统核实的竞品档案，不修改亚马逊商品；监控状态或父 ASIN 变更生成市场范围新版本并同步预警。</p>
            <button type="submit">保存竞品属性</button>
          </form>
          <h3>W13 取消竞品关联</h3><div class="drawer-action"><p><strong>影响提示：</strong>取消后该竞品不再进入市场需求样本并生成新的范围版本，后续巡检不再针对该竞品；历史观察、预警、任务与本产品关联记录保留，不影响该竞品在其他产品的关联，也不删除事实。</p>
          <form method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="competitor_cancel"><input type="hidden" name="id" value="${esc(comp.id)}"><label>取消原因（必填）<textarea name="reason" rows="2" maxlength="300" required></textarea></label><button type="submit">确认取消关联</button></form></div>`}
          <h3>关联变更记录</h3>${compHistory.length ? `<ul class="timeline">${compHistory.map(h => `<li><strong>${esc(h.action)} · ${esc(h.field || "relation")}</strong><small>${esc(fmtTime(h.created_at))} · ${esc(h.actor || "管理员")} · ${esc(h.new_value || h.old_value || "")}${h.reason ? " · 原因：" + esc(h.reason) : ""}</small></li>`).join("")}</ul>` : `<p class="muted">暂无变更记录。</p>`}`;
      } else if (ctab === "performance") {
        const latestRows = ["price", "sales", "bsr", "rating", "reviews"].map(metric => {
          const obs = latestObservation(observations, {competitorId:comp.id, asin:comp.asin, metric, period});
          return `<tr><td>${esc(METRICS[metric])}</td><td>${metricCell(metric, obs)}</td><td>${obs && obs.period_start ? `${esc(obs.period_start)} 至 ${esc(obs.period_end)}` : "当期"}</td><td>${obs?.price_type ? esc(PRICE_TYPES[obs.price_type] || obs.price_type) : obs?.category_id ? "类目 " + esc(obs.category_id) : "—"}</td></tr>`;
        }).join("");
        body = `<div class="m4-actions"><a class="button-link" href="${esc(href({m4_panel:"data", object:comp.id}, "#m4-drawer"))}">录入观测数据</a><a class="button-link" href="${esc(href({m4_panel:"observe", id:comp.id}, "#m4-drawer"))}">记录人工观察 W12</a></div>
          <p class="field-note">统计周期 ${esc(period.start)} 至 ${esc(period.end)}（UTC）。外部数据源未验证接入，以下仅展示已录入观测并标明性质、来源与时间；缺失不按 0。</p>
          <div class="table-scroll"><table class="product-table"><thead><tr><th>指标</th><th>当期最新值 / 来源</th><th>周期</th><th>价格类型 / 类目</th></tr></thead><tbody>${latestRows}</tbody></table></div>
          <h3>历史观测记录（${compObs.length}）</h3>${compObs.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>指标</th><th>数值</th><th>性质 / 来源</th><th>周期 / 观察日</th><th>口径 / 备注</th></tr></thead><tbody>${compObs.map(o => `<tr><td>${esc(METRICS[o.metric])}</td><td>${esc(formatMetric(o.metric, o))}</td><td>${esc(NATURES[o.nature] || o.nature)} · ${esc(o.source)}${o.source_ref ? `<small>${esc(o.source_ref)}</small>` : ""}</td><td>${esc(o.period_start)}~${esc(o.period_end)}<small>观察 ${esc(String(o.observed_at).slice(0,10))}</small></td><td>${o.price_type ? esc(PRICE_TYPES[o.price_type] || o.price_type) + " · " : ""}${o.category_id ? "类目 " + esc(o.category_id) + " · " : ""}${esc(o.uncertainty || o.note || "—")}</td></tr>`).join("")}</tbody></table></div>` : `<p>暂无观测数据。</p>`}`;
      } else if (ctab === "rhythm") {
        const timelineRows = [
          ...compEvents.map(e => ({date:String(e.observed_at).slice(0,10), kind:"人工观察", title:`${EVENT_TYPES[e.event_type] || "观察"}：${e.fact_text}`, detail:`${e.source}${e.source_ref ? " · " + e.source_ref : ""}${e.known_start || e.known_end ? ` · 已知日期 ${e.known_start || "未知"}~${e.known_end || "未知"}` : " · 活动起止未知"}${e.verify_note ? " · 待核实：" + e.verify_note : ""}`, tag:e.event_type === "promo_confirmed" ? "ok" : e.event_type === "promo_signal" ? "warn" : ""})),
          ...compObs.map(o => ({date:String(o.observed_at).slice(0,10), kind:"数值观测", title:`${METRICS[o.metric]} ${formatMetric(o.metric, o)}`, detail:`${NATURES[o.nature] || o.nature} · ${o.source} · 周期 ${o.period_start}~${o.period_end}${o.price_type ? " · " + (PRICE_TYPES[o.price_type] || o.price_type) : ""}${o.category_id ? " · 类目 " + o.category_id : ""}`, tag:o.nature === "estimated" ? "warn" : ""}))
        ].sort((a, b) => b.date.localeCompare(a.date));
        body = `<p class="field-note">按真实观察日期展示价格、促销观察、排名、销量等节点；确认活动与未知/推测分开。AI 运营节奏分析仅基于以下事实与已录入数据，假设/其他解释/预测分层展示；内部广告投入与预算未知，不编造。</p>
          ${timelineRows.length ? `<ul class="timeline">${timelineRows.map(r => `<li><span class="status-tag ${r.tag} small">${esc(r.kind)}</span> <strong>${esc(r.date)} · ${esc(r.title)}</strong><small>${esc(r.detail)}</small></li>`).join("")}</ul>` : `<p>暂无运营节奏观察记录。</p>`}
          <h3>AI 运营节奏分析与预测</h3>${deepForm("competitor_rhythm", "生成/重新分析运营节奏与预测")}
          ${deepReportBlock(selectedDeepReport)}
          ${compDeepReports("competitor_rhythm").length > 1 ? `<p class="field-note">历史报告：${compDeepReports("competitor_rhythm").slice(0, 8).map(r => `<a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:"rhythm", aid:r.id}, "#m4-drawer"))}">${esc(fmtTime(r.created_at))}</a>`).join(" · ")}</p>` : ""}`;
      } else if (ctab === "keywords") {
        body = `<p class="field-note">P05 关键词/广告/SIF 外部接口尚未验证接入；可录入已核实的自然排名与广告排名（未知排名留空，不填 0 假装无排名）。竞品内部广告投入、预算、ACOS 等未知，必须列为缺口，不伪造数据或结论。</p>
          <details class="m4-gaps" open><summary>录入已核实关键词排名（${compKeywords.length} 条）</summary><form class="p03-form" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="keyword_add"><input type="hidden" name="competitor_id" value="${esc(comp.id)}">
            <div class="form-grid"><label>关键词（必填）<input name="keyword" maxlength="160" required placeholder="例如：kitchen organizer"></label><label>观察日期<input type="date" name="observed_at" required value="${esc(new Date().toISOString().slice(0,10))}"></label><label>自然排名（正整数，可留空）<input name="natural_rank" inputmode="numeric" placeholder="未观察留空"></label><label>广告排名（正整数，可留空）<input name="ad_rank" inputmode="numeric" placeholder="未观察留空"></label><label>数据性质<select name="nature"><option value="actual">实际值</option><option value="estimated">估算值</option></select></label><label>来源（必填）<input name="source" maxlength="120" required value="人工核实"></label><label>来源引用<input name="source_ref" maxlength="500" placeholder="截图/报告/工具导出"></label><label>备注<input name="note" maxlength="500"></label></div>
            <button type="submit">保存关键词观察</button></form></details>
          ${compKeywords.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>关键词</th><th>自然排名</th><th>广告排名</th><th>观察日 / 性质</th><th>来源 / 备注</th></tr></thead><tbody>${compKeywords.slice(0, 60).map(k => `<tr><td><strong>${esc(k.keyword)}</strong></td><td>${k.natural_rank ? "#" + esc(k.natural_rank) : `<span class="m4-missing">未观察</span>`}</td><td>${k.ad_rank ? "#" + esc(k.ad_rank) : `<span class="m4-missing">未观察</span>`}</td><td>${esc(k.observed_at)}<small>${esc(NATURES[k.nature] || k.nature)}</small></td><td>${esc(k.source)}${k.source_ref ? `<small>${esc(k.source_ref)}</small>` : ""}${k.note ? `<small>${esc(k.note)}</small>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty-state">暂无该竞品关键词观察记录。未接入外部接口前不生成关键词假数据。</p>`}
          <h3>AI 关键词深度分析</h3>${deepForm("competitor_keywords", "生成/重新分析关键词深度分析")}
          ${deepReportBlock(selectedDeepReport)}
          ${compDeepReports("competitor_keywords").length > 1 ? `<p class="field-note">历史报告：${compDeepReports("competitor_keywords").slice(0, 8).map(r => `<a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:"keywords", aid:r.id}, "#m4-drawer"))}">${esc(fmtTime(r.created_at))}</a>`).join(" · ")}</p>` : ""}`;
      } else if (ctab === "listing") {
        body = `<dl class="kv drawer-kv"><dt>基础标识（人工录入）</dt><dd>标题：${esc(comp.title || "未录入")} · 品牌：${esc(comp.brand || "未录入")} · 类目：${esc(comp.category_name || "未录入")}${comp.category_id ? "（" + esc(comp.category_id) + "）" : ""}</dd></dl>
          <p class="field-note">Amazon/第三方 Listing 与评论内容接口尚未验证接入；可人工录入已核实授权/允许记录的 Listing 快照与真实评论摘录，缺少真实数据时 AI 深度分析会被阻止，不生成虚构评论或痛点。人工 Listing 变化观察记录：${compEvents.filter(e => e.event_type === "listing_change").length} 条。</p>
          <details class="m4-gaps"><summary>录入 Listing 快照（${compListings.length} 条）</summary><form class="p03-form" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="listing_add"><input type="hidden" name="competitor_id" value="${esc(comp.id)}">
            <div class="form-grid"><label>Listing 标题（必填）<input name="listing_title" maxlength="300" required value="${esc(comp.title || "")}"></label><label>观察日期<input type="date" name="observed_at" required value="${esc(new Date().toISOString().slice(0,10))}"></label><label>来源（必填）<input name="source" maxlength="120" required value="人工核实"></label><label>来源引用<input name="source_ref" maxlength="500"></label><label>主图链接（可选）<input name="image_url" maxlength="500" placeholder="https://..."></label></div>
            <label>五点描述（每行一条，最多 10 条）<textarea name="bullets" rows="3" maxlength="3000"></textarea></label>
            <label>规格 / 属性 / 变体（可选，最多 2000 字）<textarea name="specs" rows="2" maxlength="2000"></textarea></label>
            <label>备注<input name="note" maxlength="500"></label>
            <button type="submit">保存 Listing 快照</button></form></details>
          <details class="m4-gaps"><summary>录入真实评论摘录（${compReviews.length} 条，需授权/允许记录确认）</summary><form class="p03-form" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="review_add"><input type="hidden" name="competitor_id" value="${esc(comp.id)}">
            <div class="form-grid"><label>评论标识 / 引用 ID（可选）<input name="review_ref" maxlength="120"></label><label>评分（1–5，必填）<select name="rating" required><option value="5">5 星</option><option value="4">4 星</option><option value="3">3 星</option><option value="2">2 星</option><option value="1">1 星</option></select></label><label>评论标题（可选）<input name="review_title" maxlength="200"></label><label>评论日期（可选）<input type="date" name="review_date"></label><label>来源（必填）<input name="source" maxlength="120" required value="人工核实"></label><label>来源引用<input name="source_ref" maxlength="500"></label><label>授权 / 允许记录说明<input name="authorization_note" maxlength="300" placeholder="例如：公开页面人工摘录，已确认允许内部记录"></label></div>
            <label>评论正文摘录（必填，最多 2000 字）<textarea name="review_body" rows="3" maxlength="2000" required></textarea></label>
            <label class="m4-check"><input type="checkbox" name="verified_purchase" value="1"> 已验证购买（Verified Purchase）</label>
            <label class="m4-check"><input type="checkbox" name="rights_confirmed" value="1" required> 我确认该评论来自可核实的真实来源且已获授权/允许记录，不录入虚构评论</label>
            <button type="submit">保存真实评论摘录</button></form></details>
          ${compListings.length ? `<h3>Listing 快照记录（${compListings.length}）</h3><div class="table-scroll"><table class="product-table"><thead><tr><th>观察日 / 来源</th><th>标题 / 五点 / 规格</th><th>主图</th></tr></thead><tbody>${compListings.slice(0, 20).map(l => { let bullets = []; try { bullets = JSON.parse(l.bullets_json || "[]"); } catch {} return `<tr><td>${esc(l.observed_at)}<small>${esc(l.source)}${l.source_ref ? " · " + esc(l.source_ref) : ""}</small></td><td><strong>${esc(l.title)}</strong>${bullets.length ? `<ul class="m4-ai-list">${bullets.map(b => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}${l.specs ? `<small>${esc(l.specs)}</small>` : ""}${l.note ? `<small>${esc(l.note)}</small>` : ""}</td><td>${l.image_url ? `<a href="${esc(l.image_url)}" target="_blank" rel="noopener">查看主图</a>` : "未录入"}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="muted">暂无 Listing 快照。</p>`}
          ${compReviews.length ? `<h3>真实评论摘录（${compReviews.length}）</h3><div class="table-scroll"><table class="product-table"><thead><tr><th>评分 / 日期</th><th>标题 / 正文</th><th>来源 / 授权</th></tr></thead><tbody>${compReviews.slice(0, 60).map(r => `<tr><td><strong>${esc(r.rating)} 星</strong><small>${esc(r.review_date || "日期未记录")}${r.verified_purchase ? " · 已验证购买" : ""}</small></td><td><strong>${esc(r.review_title || "无标题")}</strong><small>${esc(r.review_body)}</small></td><td>${esc(r.source)}${r.source_ref ? `<small>${esc(r.source_ref)}</small>` : ""}<small>${esc(r.authorization_note || "")}</small></td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">暂无真实评论摘录。</p>`}
          <h3>AI Listing 与评论深度分析</h3>${deepForm("competitor_listing", "生成/重新分析 Listing 与评论深度分析")}
          ${deepReportBlock(selectedDeepReport)}
          ${compDeepReports("competitor_listing").length > 1 ? `<p class="field-note">历史报告：${compDeepReports("competitor_listing").slice(0, 8).map(r => `<a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:"listing", aid:r.id}, "#m4-drawer"))}">${esc(fmtTime(r.created_at))}</a>`).join(" · ")}</p>` : ""}`;
      } else {
        const targetAlerts = compAlerts.filter(a => a.status !== "resolved");
        const ctabForType = type => type === "competitor_keywords" ? "keywords" : type === "competitor_listing" ? "listing" : "rhythm";
        body = `<div class="m4-actions"><a class="button-link" href="${esc(href({m4_panel:"observe", id:comp.id}, "#m4-drawer"))}">新增人工观察 W12</a></div>
          <h3>当前预警（${targetAlerts.length}）</h3>${targetAlerts.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>优先级 / 状态</th><th>预警</th><th>观察时间</th><th>操作</th></tr></thead><tbody>${targetAlerts.map(a => `<tr><td>${esc(ALERT_STATUS[a.status] || a.status)}</td><td>${esc(a.title)}<small>${esc(ALERT_TYPES[a.alert_type] || a.alert_type)}</small></td><td>${esc(String(a.observed_at).slice(0,10))}</td><td><a href="${esc(href({m4_panel:"alert", aid:a.id}, "#m4-drawer"))}">处理 W16</a></td></tr>`).join("")}</tbody></table></div>` : `<p>当前无未处理预警。</p>`}
          <h3>人工观察记录（${compEvents.length}）</h3>${compEvents.length ? `<ul class="timeline">${compEvents.map(e => `<li><strong>${esc(String(e.observed_at).slice(0,10))} · ${esc(EVENT_TYPES[e.event_type] || e.event_type)}</strong><small>${esc(e.fact_text)} · 来源 ${esc(e.source)}${e.source_ref ? " · " + esc(e.source_ref) : ""}${e.known_start || e.known_end ? " · 已知日期 " + esc(e.known_start || "未知") + "~" + esc(e.known_end || "未知") : " · 活动起止未知"}${e.verify_note ? " · 待核实：" + esc(e.verify_note) : ""}</small></li>`).join("")}</ul>` : `<p>暂无人工观察记录。</p>`}
          <h3>AI 报告（${compReports.length}）</h3>${compReports.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>类型 / 时间</th><th>模型</th><th>摘要</th><th>查看</th></tr></thead><tbody>${compReports.map(r => `<tr><td>${esc(MARKET_REPORT_TYPES[r.report_type] || r.report_type)}<small>${esc(fmtTime(r.created_at))}</small></td><td>${esc(r.model_id || "—")}</td><td>${esc(reportJsonOf(r).summary || "—")}</td><td><a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:ctabForType(r.report_type), aid:r.id}, "#m4-drawer"))}">查看报告</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">尚无该竞品 AI 报告。可在“关键词”“Listing及评价”“运营节奏”中发起深度分析。</p>`}`;
      }
      overlays += drawerOpen(`W09 竞品详情 · ${comp.internal_name || comp.asin}`, body, tabs, "m4-drawer-wide");
    }
  }

  if (panel === "compare") {
    const rawIds = url.searchParams.get("ids") || "";
    const selectedIds = rawIds ? rawIds.split(",").map(s => s.trim()).filter(Boolean) : activeCompetitors.map(c => c.id);
    const selected = new Set(selectedIds);
    const compare = computeComparableRows({competitors, observations, events, period, selectedIds:[...selected]});
    const selector = `<form class="m4-compare-picker" method="get" action="${basePath}">
      <input type="hidden" name="store" value="${esc(product.storeId)}"><input type="hidden" name="asin" value="${esc(product.asin)}"><input type="hidden" name="sku" value="${esc(product.sku)}">${hiddenPeriod}<input type="hidden" name="m4_panel" value="compare">
      <p class="field-note">勾选多个竞品与自身同周期对比（自身固定为基准）：</p>
      <div class="m4-check-grid">${activeCompetitors.map(c => `<label class="m4-check"><input type="checkbox" name="ids" value="${esc(c.id)}"${selected.has(c.id)?" checked":""}> ${esc(c.internal_name || c.asin)}（${esc(c.asin)}）</label>`).join("") || "<span>暂无可选竞品</span>"}</div>
      <button type="submit">更新对比对象</button>
    </form>`;
    const warnings = compare.warnings.length ? `<div class="alert error"><strong>口径提示（不提供误导性排序）：</strong><ul>${compare.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : "";
    const rowsHtml = compare.rows.map(r => `<tr class="${r.self ? "m4-self-row" : ""}">
      <td><strong>${esc(r.label)}</strong><small>${r.self ? `自身 ASIN ${esc(product.asin)}` : `ASIN ${esc(r.asin)} · ${esc(MARKET_CATEGORIES[r.category] || "")}${r.watch_level ? " · " + esc(WATCH_LEVELS[r.watch_level]) : ""}`}</small>${r.self ? "" : `<a href="${esc(href({m4_panel:"competitor", id:r.id, ctab:"profile"}, "#m4-drawer"))}">详情</a>`}</td>
      <td>${metricCell("price", r.metrics.price)}</td><td>${metricCell("sales", r.metrics.sales)}</td><td>${metricCell("bsr", r.metrics.bsr)}</td><td>${metricCell("rating", r.metrics.rating)}</td><td>${metricCell("reviews", r.metrics.reviews)}</td>
      <td>${r.latest_event ? `${esc(EVENT_TYPES[r.latest_event.event_type] || "观察")}<small>${esc(r.latest_event.fact_text.slice(0,80))}</small>` : "当期无活动观察"}</td></tr>`).join("");
    overlays += drawerOpen("W10 自身与竞品对比", `${selector}${warnings}
      <p class="field-note">统计周期 ${esc(period.start)} 至 ${esc(period.end)}（UTC）。仅对比同周期、同口径数据；不同币种、类目、粒度、实际/估算性质已标记，不做误导性排序。示例逻辑不用于历史趋势。</p>
      <div class="table-scroll"><table class="product-table m4-compare-table"><thead><tr><th>对象</th><th>售价</th><th>销量</th><th>小类目 BSR</th><th>评分</th><th>评论数</th><th>活动观察</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`, "", "m4-drawer-xwide");
  }

  if (panel === "alerts") {
    const fStatus = url.searchParams.get("astatus") || "";
    const fType = url.searchParams.get("atype") || "";
    const fSev = url.searchParams.get("aseverity") || "";
    const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
    const filtered = alerts.filter(a => (!fStatus || a.status === fStatus) && (!fType || a.alert_type === fType) && (!fSev || a.severity === fSev) && (!q || [a.title, a.summary, a.subject_label, a.subject_asin].filter(Boolean).join(" ").toLowerCase().includes(q)));
    const filterForm = `<form class="m4-filter-form" method="get" action="${basePath}">
      <input type="hidden" name="store" value="${esc(product.storeId)}"><input type="hidden" name="asin" value="${esc(product.asin)}"><input type="hidden" name="sku" value="${esc(product.sku)}">${hiddenPeriod}<input type="hidden" name="m4_panel" value="alerts">
      <label>对象 / 类型<select name="atype"><option value="">全部类型</option>${Object.entries(ALERT_TYPES).map(([k,v]) => `<option value="${k}"${fType===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
      <label>等级<select name="aseverity"><option value="">全部等级</option>${Object.entries(ALERT_SEVERITY).map(([k,v]) => `<option value="${k}"${fSev===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
      <label>状态<select name="astatus"><option value="">全部状态</option>${Object.entries(ALERT_STATUS).map(([k,v]) => `<option value="${k}"${fStatus===k?" selected":""}>${esc(v)}</option>`).join("")}</select></label>
      <label>搜索<input type="search" name="q" maxlength="100" value="${esc(q)}" placeholder="标题/对象/摘要"></label>
      <button type="submit">筛选</button><a href="${esc(href({m4_panel:"alerts"}, "#m4-drawer"))}">清除</a>
    </form>`;
    overlays += drawerOpen("W17 全部市场预警", `${filterForm}
      <p class="field-note">共 ${alerts.length} 条事件，当前筛选 ${filtered.length} 条；复用 09 同一任务 ID 与权限，不新建独立任务体系；未接入规则阈值时优先级标“待确认”。</p>
      ${filtered.length ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>优先级 / 状态</th><th>事件 / 对象</th><th>观察时间 / 周期</th><th>摘要</th><th>任务 / 处理</th></tr></thead><tbody>${filtered.map(a => alertRowHtml(a, false)).join("")}</tbody></table></div>` : `<p>没有符合筛选条件的市场预警。</p>`}`, "", "m4-drawer-xwide");
  }

  if (panel === "alert") {
    const aid = url.searchParams.get("aid") || "";
    const alert = alerts.find(a => a.id === aid);
    if (!alert) overlays += drawerOpen("W16 市场预警详情", `<p>预警不存在或不在当前产品授权范围。</p>`, "", "m4-drawer-wide");
    else {
      const eventsForAlert = data.alertEvents.filter(e => e.alert_id === alert.id);
      const task = alert.task_id ? data.taskMap[alert.task_id] : null;
      const evidence = JSON.parse(alert.evidence_json || "{}");
      const evidenceText = JSON.stringify(evidence, null, 2);
      const subjectLink = alert.competitor_id && activeMap[alert.competitor_id]
        ? `<a href="${esc(href({m4_panel:"competitor", id:alert.competitor_id, ctab:"alerts"}, "#m4-drawer"))}">${esc(alert.subject_label || alert.subject_asin)}（竞品详情 W09）</a>`
        : esc(alert.subject_label || alert.subject_asin || "监控样本市场");
      const observeNote = (alert.observe_until || alert.review_condition) ? `继续观察至 ${esc(alert.observe_until || "未设")} · 复核条件：${esc(alert.review_condition || "未填写")}` : "";
      const statusText = alert.status === "resolved"
        ? `${esc(alert.resolution || "已标记处理")} · 标记时间 ${esc(fmtTime(alert.resolved_at))}（标记已处理不代表实际风险已解决，复核独立记录）`
        : [observeNote, alert.resolution ? `处理说明：${esc(alert.resolution)}` : ""].filter(Boolean).join("；") || "尚未记录";
      const alertReports = successReports.filter(r => r.report_type === "alert_analysis" && r.alert_id === alert.id);
      const selectedAlertReport = successReports.find(r => r.id === (url.searchParams.get("raid") || "") && r.report_type === "alert_analysis" && r.alert_id === alert.id) || alertReports[0] || null;
      const alertReportBody = selectedAlertReport ? reportJsonOf(selectedAlertReport) : null;
      const alertForecastText = alertReportBody?.forecasts?.length ? "见下方 AI 分析中的情景预测（非事实，需验证）" : "尚未生成 AI 预测；不伪造预测";
      const body = `<dl class="kv drawer-kv">
        <dt>标题 / 对象</dt><dd><strong>${esc(alert.title)}</strong><br>${subjectLink} · 美国站（${esc(scope.marketplaceId || "ATVPDKIKX0DER")}）</dd>
        <dt>类型 / 优先级 / 状态</dt><dd>${esc(ALERT_TYPES[alert.alert_type] || alert.alert_type)} · ${esc(ALERT_SEVERITY[alert.severity] || alert.severity)} · ${esc(ALERT_STATUS[alert.status] || alert.status)}</dd>
        <dt>真实观察时间 / 周期</dt><dd>${esc(String(alert.observed_at || "").slice(0,10))} · ${esc(alert.period_start)} 至 ${esc(alert.period_end)}（UTC）</dd>
        <dt>触发规则 / 阈值</dt><dd>${esc(alert.rule_basis || "基础变化识别")}；P10 有效知识规则与 P09 巡检阈值尚未接入，不固定虚构阈值或冷却策略。</dd>
        <dt>原值 → 实际值 / 幅度</dt><dd>${alert.old_value === null && alert.new_value === null ? "数据质量事件 / 无数值变化" : `${alert.old_value ?? "—"} → ${alert.new_value ?? "—"} ${esc(alert.unit || "")}${alert.change_pct !== null && alert.change_pct !== undefined ? `（${Number(alert.change_pct) >= 0 ? "+" : ""}${Number(alert.change_pct).toFixed(2)}%）` : "（无可用幅度）"}`}</dd>
        <dt>数据来源与质量</dt><dd>${esc(FACT_STATUS[alert.fact_status] || alert.fact_status)} · ${esc(alert.summary || "")}</dd>
        <dt>事实 / 推测 / 预测</dt><dd>${esc(FACT_STATUS[alert.fact_status] || alert.fact_status)}；未核实处不当作确定事实；${esc(alertForecastText)}。</dd>
        <dt>可能影响</dt><dd>${esc(alert.impact || "待结合自身经营数据评估。")}</dd>
        <dt>AI 分析 / 知识规则引用</dt><dd>${selectedAlertReport ? `已生成 AI 预警分析：${esc(alertReportBody?.summary || "见下方")}` : "尚未生成 AI 预警分析；点击下方“生成 AI 预警分析”。"}；P10 知识库尚未接入，无知识规则引用，不伪造知识 ID 或版本。</dd>
        <dt>处理建议</dt><dd>${esc(alert.suggestion || "人工核实并记录处理结果。")}</dd>
        <dt>关联任务</dt><dd>${task ? `<a href="/workspace?task=${encodeURIComponent(task.id)}#w09-drawer">${esc(task.title)}（${esc(task.status)} · 计划 ${esc(task.planned_day || "未排期")}）</a>` : alert.task_id ? `任务 ${esc(alert.task_id)}（待核实是否仍在权限范围）` : "尚未创建关联任务"}</dd>
        <dt>继续观察 / 处理结果</dt><dd>${statusText}</dd>
        <dt>证据引用</dt><dd><pre class="m4-evidence">${esc(evidenceText.slice(0, 3000))}</pre></dd></dl>
        <h3>AI 预警分析（W16）</h3>
        <form class="drawer-action" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="alert_analyze"><input type="hidden" name="id" value="${esc(alert.id)}">
          ${modelFormNote}<label>已验证模型<select name="model"${availableModels.length ? "" : " disabled"}>${modelOptions("")}</select></label><button type="submit"${availableModels.length ? "" : " disabled"}>${selectedAlertReport ? "重新生成 AI 预警分析" : "生成 AI 预警分析"}</button>${availableModels.length ? "" : `<a href="/ai">前往配置模型</a>`}
        </form>
        ${selectedAlertReport ? `<div class="m4-ai-item">${reportMeta(selectedAlertReport)}${renderDeepReport(alertReportBody || {}, esc, "alert_analysis")}</div>${alertReports.length > 1 ? `<p class="field-note">历史报告：${alertReports.slice(0, 8).map(r => `<a href="${esc(href({m4_panel:"alert", aid:alert.id, raid:r.id}, "#m4-drawer"))}">${esc(fmtTime(r.created_at))}</a>`).join(" · ")}</p>` : ""}` : `<p class="muted">尚无预警 AI 分析。将在模型调用审计中记录真实调用；缺少数据时要求模型列为缺口，预测只作为情景推演。</p>`}
        <h3>处理操作</h3>
        <div class="p2-two-col">
          <form class="drawer-action" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="alert_observe"><input type="hidden" name="id" value="${esc(alert.id)}"><label>继续观察期限（必填）<input type="date" name="observe_until" required value="${esc(alert.observe_until || addDays(new Date().toISOString().slice(0,10), 7))}"></label><label>复核条件<input name="review_condition" maxlength="500" value="${esc(alert.review_condition || "")}" placeholder="例如：核实是否持续 7 天及价格类型"></label><button type="submit">设为继续观察</button></form>
          <form class="drawer-action" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="alert_start"><input type="hidden" name="id" value="${esc(alert.id)}"><label>开始处理说明（可选）<textarea name="note" rows="2" maxlength="500"></textarea></label><button type="submit">开始处理</button></form>
        </div>
        <form class="drawer-action" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="alert_resolve"><input type="hidden" name="id" value="${esc(alert.id)}"><label>处理结果 / 复核记录（必填，标记已处理不等于风险解决）<textarea name="resolution" rows="2" maxlength="1000" required></textarea></label><button type="submit">记录处理结果并标记已处理</button></form>
        <div class="m4-actions">
          ${task ? `<span class="status-tag ok">已关联任务</span><a href="/workspace?task=${encodeURIComponent(task.id)}#w09-drawer">查看统一任务</a>` : `<form class="inline-form" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}<input type="hidden" name="action" value="alert_task"><input type="hidden" name="id" value="${esc(alert.id)}"><button type="submit">创建处理任务（复用 09）</button></form>`}
          <a class="button-link" href="${esc(productHref(product, "/products/plan", {...queryBase, analysis:1, atab:"suggestions"}) + "#w05-analysis-drawer")}">生成计划调整建议 W18（进入 P03）</a>
        </div>
        <h3>处理历史</h3>${eventsForAlert.length ? `<ul class="timeline">${eventsForAlert.map(e => `<li><strong>${esc(e.action)}</strong><small>${esc(fmtTime(e.created_at))} · ${esc(e.actor)} · ${esc(e.note || "无备注")}</small></li>`).join("")}</ul>` : `<p class="muted">暂无处理历史。</p>`}`;
      overlays += drawerOpen("W16 市场预警详情", body, "", "m4-drawer-wide");
    }
  }

  if (panel === "trend_node") {
    const obsId = url.searchParams.get("node_obs") || "";
    const psParam = url.searchParams.get("ps") || period.start, peParam = url.searchParams.get("pe") || period.end;
    const trendReports = successReports.filter(r => r.report_type === "trend_node");
    const selectedTrendReport = trendReports.find(r => r.id === (url.searchParams.get("aid") || "")) || trendReports.find(r => obsId ? r.node_obs_id === obsId : (!r.node_obs_id && r.period_start === psParam && r.period_end === peParam)) || null;
    const trendAnalyzeForm = `<h3>AI 趋势节点分析与预测（W15）</h3><form class="drawer-action" method="post" action="${esc(productHref(product, basePath))}">${hiddenPeriod}${!obsId ? `<input type="hidden" name="ps" value="${esc(psParam)}"><input type="hidden" name="pe" value="${esc(peParam)}">` : ""}<input type="hidden" name="action" value="trend_node_analyze">${obsId ? `<input type="hidden" name="node_obs" value="${esc(obsId)}">` : ""}
      ${modelFormNote}<label>已验证模型<select name="model"${availableModels.length ? "" : " disabled"}>${modelOptions("")}</select></label><button type="submit"${availableModels.length ? "" : " disabled"}>${selectedTrendReport ? "重新分析该趋势节点" : "AI 分析该趋势节点"}</button>${availableModels.length ? "" : `<a href="/ai">前往配置模型</a>`}</form>
      ${selectedTrendReport ? `<div class="m4-ai-item">${reportMeta(selectedTrendReport)}${renderDeepReport(reportJsonOf(selectedTrendReport), esc, "trend_node")}</div>${trendReports.length > 1 ? `<p class="field-note">历史趋势报告：${trendReports.slice(0, 8).map(r => `<a href="${esc(href({m4_panel:"trend_node", ...(obsId ? {node_obs:obsId} : {ps:r.period_start, pe:r.period_end}), aid:r.id}, "#m4-drawer"))}">${esc(fmtTime(r.created_at))}</a>`).join(" · ")}</p>` : ""}` : `<p class="muted">尚无该节点 AI 分析。仅基于真实观察节点、同期指标与活动事实/迹象生成；预测与历史事实分层，不补造趋势线。</p>`}`;
    let body = "", title = "W15 趋势节点详情";
    if (obsId) {
      const obs = observations.find(o => o.id === obsId);
      if (!obs) body = `<p>趋势节点不存在或不在当前产品授权范围。</p>`;
      else {
        const isSelf = obs.subject_type === "self";
        const comp = isSelf ? null : competitors.find(c => c.id === obs.competitor_id || c.asin === obs.subject_asin);
        const sameSeries = observations.filter(o => o.metric === obs.metric && o.subject_type === obs.subject_type && (isSelf || o.competitor_id === obs.competitor_id)).slice().sort((a, b) => String(a.observed_at).localeCompare(String(b.observed_at)) || Number(a.created_at || 0) - Number(b.created_at || 0));
        const idx = sameSeries.findIndex(o => o.id === obs.id);
        const prev = idx > 0 ? sameSeries[idx - 1] : null;
        const change = prev ? (Number(obs.value) - Number(prev.value)) : null;
        const pct = prev && Number(prev.value) !== 0 ? change / Number(prev.value) * 100 : null;
        const otherMetrics = observations.filter(o => o.subject_type === obs.subject_type && (isSelf ? true : o.competitor_id === obs.competitor_id) && o.metric !== obs.metric && String(o.observed_at || "").slice(0,10) >= addDays(String(obs.observed_at).slice(0,10), -7) && String(obs.observed_at || "").slice(0,10) <= addDays(String(obs.observed_at).slice(0,10), 7));
        const nearbyEvents = events.filter(e => (isSelf ? e.subject_type === "self" : e.competitor_id === obs.competitor_id) && String(e.observed_at || "").slice(0,10) >= addDays(String(obs.observed_at).slice(0,10), -7) && String(e.observed_at || "").slice(0,10) <= addDays(String(obs.observed_at).slice(0,10), 7));
        const relatedAlerts = alerts.filter(a => a.subject_asin === obs.subject_asin && (a.period_start === obs.period_start || a.observed_at === obs.observed_at));
        body = `<dl class="kv drawer-kv">
          <dt>真实观察日期</dt><dd>${esc(String(obs.observed_at).slice(0,10))} · 统计周期 ${esc(obs.period_start)} 至 ${esc(obs.period_end)}</dd>
          <dt>商品 / 对象</dt><dd>${isSelf ? "自身（当前产品）" : comp ? `<a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:"performance"}, "#m4-drawer"))}">${esc(comp.internal_name || comp.asin)}</a> · ASIN ${esc(comp.asin)}` : esc(obs.subject_label || obs.subject_asin)}</dd>
          <dt>指标 / 原值 → 当前值</dt><dd>${esc(METRICS[obs.metric] || obs.metric)}：${prev ? esc(formatMetric(obs.metric, prev)) + " → " : "无前一节点 · "}<strong>${esc(formatMetric(obs.metric, obs))}</strong>${prev ? `（变化 ${change >= 0 ? "+" : ""}${esc(formatNumber(change))}${pct === null ? "" : " / " + (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%"}）` : ""}</dd>
          <dt>价格类型 / 类目</dt><dd>${obs.price_type ? esc(PRICE_TYPES[obs.price_type] || obs.price_type) : "—"} · ${obs.category_id ? `类目 ${esc(obs.category_id)} ${esc(obs.category_name || "")}` : "—"}</dd>
          <dt>来源 / 质量</dt><dd>${esc(obs.source)} · ${esc(NATURES[obs.nature] || obs.nature)}${obs.source_ref ? " · " + esc(obs.source_ref) : ""}${obs.uncertainty ? " · " + esc(obs.uncertainty) : ""}</dd>
          <dt>同期其他指标（±7 天）</dt><dd>${otherMetrics.length ? otherMetrics.map(o => `${esc(METRICS[o.metric])} ${esc(formatMetric(o.metric, o))}（${esc(String(o.observed_at).slice(0,10))}，${esc(o.source)}）`).join("<br>") : "同期无其他已录入指标"}</dd>
          <dt>活动事实 / 迹象</dt><dd>${nearbyEvents.length ? nearbyEvents.map(e => `${esc(String(e.observed_at).slice(0,10))} · ${esc(EVENT_TYPES[e.event_type] || e.event_type)}：${esc(e.fact_text)}${e.event_type === "promo_signal" ? "（推测/待核实）" : ""}${e.known_start || e.known_end ? ` · 已知日期 ${esc(e.known_start || "未知")}~${esc(e.known_end || "未知")}` : ""}`).join("<br>") : "同期无人工观察；不把降价自动推断为官方活动"}</dd>
          <dt>关联观察 / 预警 / AI 分析</dt><dd>${relatedAlerts.length ? relatedAlerts.map(a => `<a href="${esc(href({m4_panel:"alert", aid:a.id}, "#m4-drawer"))}">${esc(a.title)}</a>`).join("<br>") : "暂无关联预警"}；AI 趋势分析与预测见下方（历史事实与预测分层）。${comp ? `<br><a href="${esc(href({m4_panel:"competitor", id:comp.id, ctab:"rhythm"}, "#m4-drawer"))}">打开竞品详情 W09</a>` : ""}</dd></dl>${trendAnalyzeForm}`;
      }
    } else {
      const ps = psParam, pe = peParam;
      const nodePeriod = normalizePeriod(new URLSearchParams({period_mode:"custom", ps, pe}));
      const nodeModel = computeMarketModel({competitors, observations, period:nodePeriod});
      const d = nodeModel.demand;
      title = "W15 趋势节点详情 · 监控样本市场需求";
      body = `<dl class="kv drawer-kv">
        <dt>周期</dt><dd>${esc(ps)} 至 ${esc(pe)}（UTC）</dd>
        <dt>真实观察节点</dt><dd>${d.status === "ok" ? `<strong>${esc(formatNumber(d.total))} ${esc(d.groups[0].unit)}</strong>（${esc(NATURES[d.groups[0].nature] || d.groups[0].nature)} · 来源 ${esc(d.groups[0].source)}；覆盖 ${d.valid_count}/${d.active_count}）` : d.status === "mixed" ? "分口径不混算" : `<span class="m4-missing">待获取</span>`}</dd>
        <dt>固定样本对比</dt><dd>${d.status === "ok" ? esc(growthHtml(d.groups[0].comparison.previous, "环比")) + "；" + esc(growthHtml(d.groups[0].comparison.yoy, "同比")) : "无可比口径"}</dd>
        <dt>样本成员</dt><dd>${d.status === "ok" ? d.groups[0].members.map(m => `${esc(m.label)} ${esc(formatNumber(m.value))} ${esc(m.unit)}`).join("；") : "无有效销量样本"}</dd>
        <dt>缺口 / 口径</dt><dd>${d.gaps.length ? d.gaps.map(g => esc(g.label + "：" + g.reason)).join("<br>") : "无缺口"}；样本变化与同样本趋势分开记录，范围版本 ${currentScope ? "v" + currentScope.version : "未建立"}。</dd>
        <dt>关联预警</dt><dd>${alerts.filter(a => a.alert_type === "market_demand_change" && a.period_start === ps && a.period_end === pe).map(a => `<a href="${esc(href({m4_panel:"alert", aid:a.id}, "#m4-drawer"))}">${esc(a.title)}</a>`).join("<br>") || "暂无对应预警"}；预测与 AI 分析见下方（情景推演，非事实）。</dd></dl>${trendAnalyzeForm}`;
    }
    overlays += drawerOpen(title, body, "", "m4-drawer-wide");
  }

  return {sections, overlays};
}