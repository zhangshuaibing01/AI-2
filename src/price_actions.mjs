import {parseProfileCost} from "./profile_costs.mjs";
import {allRows, oneRow, runDb, parseJson, isDateStr, fmtNum, fmtCurrency, fmtPct} from "./keywords_core.mjs";
import {
  PP_SCOPE_SQL, ppScopeArgs, ppScopeCols, ppUid, ppToday, ppInsert, ppUpdate, ppRecordHistory, ppRecordAiRun, ppCreateTask,
  PRICE_TYPES, PRICE_TYPE_LABELS, normalizePpPeriod, ppPeriodParams, ppNumber, ppTrim, safeDiv, round2, round4,
  loadPpData, competitorPricing, ownPriceInfo, activeCostVersion, enrichDailyRows, aggregateProfit, adMetricsFrom,
  calcForward, calcReverse, calcAdMarginal
} from "./price_core.mjs";
import {buildPriceAnalysisPrompt, normalizePriceReport, isValidPriceReport, buildPlanPrompt, normalizePlanScenarios, isValidPlanScenarios} from "./price_ai.mjs";

const scoped = (id, extra = "") => `${PP_SCOPE_SQL}${extra}`;
async function scopedRow(db, table, owner, scope, id) {
  if (!id) return null;
  return await oneRow(db, `SELECT * FROM ${table} WHERE id=? AND ${PP_SCOPE_SQL}`, id, ...ppScopeArgs(owner, scope));
}
function modelIssue(modelRows, model) {
  if (!Array.isArray(modelRows) || !modelRows.length) return "尚未配置已验证 AI 模型，请先在「AI 与集成」完成模型连接与验证。";
  if (model && !modelRows.some(r => r.model === model)) return "所选模型不在当前已验证模型列表中。";
  return "";
}
function formNum(form, name, label, opts = {}) { return ppNumber(form, name, label, opts); }
function firstError(checks) { return checks.find(c => !c.ok)?.error || ""; }
function parsePctFraction(form, name, label, fallback = null) {
  const raw = form.get(name);
  if (raw === null || raw === undefined || String(raw).trim() === "") return {ok:true, value:fallback};
  const n = Number(raw);
  if (!Number.isFinite(n)) return {ok:false, error:`${label}必须为数字。`};
  return {ok:true, value:n / 100};
}
function dateOrEmpty(form, name, label) {
  const v = ppTrim(form, name, 10);
  if (!v) return {ok:true, value:""};
  return isDateStr(v) ? {ok:true, value:v} : {ok:false, error:`${label}日期格式无效。`};
}
function buildContextSummary({data, period, product, scope, own, comp, costVersion, rows, metrics}) {
  return {
    product:{asin:product?.asin || scope.asin, sku:product?.sku || scope.sku, storeId:product?.storeId || scope.storeId, title:product?.manualName || product?.localName || product?.title || product?.asin || "当前产品"},
    period:{start:period.start, end:period.end, label:period.label},
    ownPrice:own,
    competitors:{activeCount:comp.activeCount, validCount:comp.valid.length, average:comp.average, min:comp.min, max:comp.max, coverage:comp.coverage, caliber:comp.caliber, validSamples:comp.valid.slice(0, 20).map(v => ({asin:v.competitor.asin, brand:v.competitor.brand, price:v.price, observed_at:v.observation.observed_at, source:v.observation.source, nature:v.observation.nature})), excluded:comp.excluded.slice(0, 12).map(x => ({asin:x.competitor.asin, reason:x.reason}))},
    costVersion:costVersion ? {version:costVersion.version, effective_date:costVersion.effective_date, cogs_unit:costVersion.cogs_unit, fulfillment_fee:costVersion.fulfillment_fee, referral_fee_rate:costVersion.referral_fee_rate, other_unit_cost:costVersion.other_unit_cost, fixed_cost:costVersion.fixed_cost} : null,
    profit:{rows:metrics.rowsCount, units:metrics.units, orders:metrics.orders, sessions:metrics.sessions, conversion:metrics.conversion, R:metrics.R, C:metrics.C, A:metrics.A, preAd:metrics.preAd, contribution:metrics.contribution, contributionRate:metrics.contributionRate, unitContribution:metrics.unitContribution, orderContribution:metrics.orderContribution, erpProfit:metrics.erpProfit, cpa:metrics.cpa, blendedAdCost:metrics.blendedAdCost, unitAdCost:metrics.unitAdCost, cpc:metrics.cpc, ctr:metrics.ctr, cvr:metrics.cvr, partial:{R:metrics.partialR, C:metrics.partialC, A:metrics.partialA}},
    adMarginal:adMetricsFrom(metrics.A, metrics),
    dailySeries:rows.slice(-31).map(r => ({date:r.stat_date, price:r.sale_price, units:r.units, orders:r.orders, sessions:r.sessions, ad_spend:r.ad_spend, ad_clicks:r.ad_clicks, ad_orders:r.ad_orders, rank_organic:r.rank_organic, rank_ad:r.rank_ad, bsr:r.bsr, inventory:r.inventory, contribution:r._calc.contribution, operation:r.operation_note})),
    activities:(data.activities || []).slice(0, 12).map(a => ({name:a.name, type:a.activity_type, submitted_price:a.submitted_price, actual_price:a.actual_price, start:a.start_date, end:a.end_date, eligibility:a.eligibility_status, checks:parseJson(a.checks_json, [])})),
    referencePlans:(data.refPlans || []).slice(0, 8).map(p => ({name:p.name, reference_amount:p.reference_amount, min_price:p.min_price, max_price:p.max_price, review_date:p.review_date, status:p.status})),
    p05:{campaigns:(data.p05Campaigns || []).length, placements:(data.p05Placements || []).length, rankObservations:(data.p05Ranks || []).length},
    p10Knowledge:{connected:false, note:"P10 知识库尚未接入，阈值与规则未配置；仅基础校验。"},
    p07Inventory:{connected:false, note:"P07 库存接口未接入；库存仅基于本页经营日报录入。"}
  };
}

export async function scanAlerts(db, owner, scope, period) {
  const data = await loadPpData(db, owner, scope, period);
  const rows = enrichDailyRows(data, period);
  const costVersion = activeCostVersion(data.costVersions, period.end);
  const metrics = aggregateProfit(rows);
  const own = ownPriceInfo(data, period);
  const comp = competitorPricing(data, period, own.caliber || "sale");
  let created = 0, updated = 0;
  const upsert = async (input) => {
    const existing = await oneRow(db, `SELECT * FROM pp_alerts WHERE ${PP_SCOPE_SQL} AND dedupe_key=?`, ...ppScopeArgs(owner, scope), input.dedupe_key);
    if (existing) {
      if (existing.status === "resolved") return;
      await ppUpdate(db, "pp_alerts", existing.id, owner, {
        severity:input.severity || "medium", fact_status:input.fact_status || "fact", title:input.title, summary:input.summary || "",
        observed_at:input.observed_at || period.end, period_start:input.period_start || period.start, period_end:input.period_end || period.end,
        metric:input.metric || "", old_value:input.old_value ?? null, new_value:input.new_value ?? null, change_abs:input.change_abs ?? null, change_pct:input.change_pct ?? null,
        impact:input.impact || "", suggestion:input.suggestion || "", rule_basis:input.rule_basis || "P06 基础价格利润校验 v1（知识阈值未配置）",
        evidence_json:JSON.stringify(input.evidence || {}), updated_at:Math.floor(Date.now() / 1000)
      });
      updated++;
      return;
    }
    const id = ppUid();
    await ppInsert(db, "pp_alerts", {id, ...ppScopeCols(owner, scope), alert_type:input.alert_type, severity:input.severity || "medium", status:"new", fact_status:input.fact_status || "fact", title:input.title, summary:input.summary || "", observed_at:input.observed_at || period.end, period_start:input.period_start || period.start, period_end:input.period_end || period.end, metric:input.metric || "", old_value:input.old_value ?? null, new_value:input.new_value ?? null, change_abs:input.change_abs ?? null, change_pct:input.change_pct ?? null, impact:input.impact || "", suggestion:input.suggestion || "", rule_basis:input.rule_basis || "P06 基础价格利润校验 v1（知识阈值未配置）", evidence_json:JSON.stringify(input.evidence || {}), dedupe_key:input.dedupe_key, observe_until:input.observe_until || "", review_condition:input.review_condition || "", resolution:"", task_id:"", plan_id:input.plan_id || ""});
    await ppInsert(db, "pp_alert_events", {id:ppUid(), owner_id:owner, alert_id:id, event_type:"created", note:input.rule_basis || "系统校验生成", actor:"系统"});
    created++;
  };
  if (!own.price) await upsert({alert_type:"data_missing", severity:"medium", dedupe_key:"missing_actual_price", title:"缺少实际售价，无法判断价格竞争与盈亏平衡", summary:"所选周期没有可核实的实际售价记录，未用 0 或示例价填充。", metric:"actual_price", evidence:{period:period.start + "~" + period.end}, suggestion:"请补录实际售价及来源证据。"});
  if (!rows.length) await upsert({alert_type:"data_missing", severity:"high", dedupe_key:"missing_daily_data", title:"所选周期缺少经营日报数据，无法核算收入与贡献", summary:"未录入销售、广告与成本数据；价格与利润分析只能基于其他已核实记录。", metric:"daily_rows", evidence:{period:period.start + "~" + period.end}, suggestion:"补录实际经营日报（售价、销量、收入优惠退款、非广告成本、广告费）。"});
  if (metrics.contribution !== null && metrics.contribution < 0) await upsert({alert_type:"profit_loss", severity:"high", dedupe_key:"negative_contribution:" + period.start + ":" + period.end, title:"广告后贡献利润为负", summary:`当前周期净收入 ${metrics.R === null ? "缺失" : fmtCurrency(metrics.R)}，非广告成本 ${metrics.C === null ? "缺失" : fmtCurrency(metrics.C)}，广告费 ${metrics.A === null ? "缺失" : fmtCurrency(metrics.A)}，广告后贡献 ${fmtCurrency(metrics.contribution)}。`, metric:"contribution", new_value:metrics.contribution, impact:"持续亏损将侵蚀整体利润。", suggestion:"核实成本、售价、广告与活动重叠；生成价格或广告调整计划候选需人工审核。", fact_status:"fact", evidence:{R:metrics.R, C:metrics.C, A:metrics.A, contribution:metrics.contribution}});
  if (own.price && metrics.contributionRate !== null && metrics.contributionRate < 0) await upsert({alert_type:"profit_loss", severity:"high", dedupe_key:"negative_margin:" + period.start + ":" + period.end, title:"贡献率为负", summary:`贡献率 ${fmtPct(metrics.contributionRate)}，净收入为 ${fmtCurrency(metrics.R)}。`, metric:"contribution_rate", new_value:metrics.contributionRate, impact:"每单位销售未覆盖非广告成本或广告费。", suggestion:"核查售价、成本版本和广告投入。", evidence:{contributionRate:metrics.contributionRate}});
  if (own.price && costVersion) {
    const f = Number(costVersion.referral_fee_rate || 0), c = Number(costVersion.cogs_unit || 0) + Number(costVersion.fulfillment_fee || 0) + Number(costVersion.other_unit_cost || 0);
    const a = metrics.unitAdCost ?? 0, be = f < 1 ? (c + a) / (1 - f) : null;
    if (be !== null && own.price < be) await upsert({alert_type:"profit_loss", severity:"medium", dedupe_key:"below_breakeven:" + costVersion.version + ":" + be.toFixed(2), title:"实际售价低于盈亏平衡价", summary:`实际售价 ${fmtCurrency(own.price)} 低于按当前成本版本与单件广告成本测算的盈亏平衡价 ${fmtCurrency(be)}（含固定费前测算）。`, metric:"actual_price", old_value:be, new_value:own.price, change_abs:own.price - be, impact:"当前价格结构可能亏损（若销量假设成立）。", suggestion:"核实成本版本、广告分摊与售价记录；不可自动改价，需生成审核候选。", rule_basis:"售价低于模型盈亏平衡价（基础校验 v1）", evidence:{price:own.price, breakeven:be, costVersion:costVersion.version, unitAdCost:a}});
  }
  if (own.price && comp.average) {
    const pct = (own.price - comp.average) / comp.average;
    if (Math.abs(pct) >= 0.10) await upsert({alert_type:"price_deviation", severity:Math.abs(pct) >= 0.20 ? "high" : "medium", dedupe_key:"competitor_deviation:" + period.start + ":" + comp.valid.map(v => v.competitor.id).sort().join(","), title:`自身售价${pct > 0 ? "高于" : "低于"}同口径竞品均价 ${Math.abs(pct * 100).toFixed(1)}%`, summary:`自身 ${fmtCurrency(own.price)}；有效竞品样本 ${comp.valid.length}/${comp.activeCount}，均价 ${fmtCurrency(comp.average)}（${comp.min}~${comp.max}）。样本有限，不代表因果结论。`, metric:"price_deviation", old_value:comp.average, new_value:own.price, change_abs:own.price - comp.average, change_pct:pct, impact:pct > 0 ? "可能影响价格竞争力与转化。" : "可能影响利润空间与品牌价格锚点。", suggestion:"核实同口径样本、促销与产品差异后评估调价或维持。", rule_basis:"|自身价-竞品均价|/竞品均价 ≥ 10%（基础阈值，待 P10 配置）", evidence:{ownPrice:own.price, average:comp.average, coverage:comp.coverage, samples:comp.valid.map(v => ({asin:v.competitor.asin, price:v.price}))}});
  }
  if (own.price && rows.length) {
    const dailyPrices = rows.filter(r => r.sale_price !== null && r.sale_price !== undefined).map(r => Number(r.sale_price));
    if (dailyPrices.length) {
      const last = dailyPrices[dailyPrices.length - 1];
      const diff = Math.abs(last - own.price);
      if (diff > 0.01 && diff / Math.max(own.price, 0.01) > 0.01) await upsert({alert_type:"price_conflict", severity:"medium", dedupe_key:"price_conflict:" + own.price.toFixed(2) + ":" + last.toFixed(2), title:"实际售价记录与经营日报售价不一致", summary:`价格记录实际售价 ${fmtCurrency(own.price)}，日报最新售价 ${fmtCurrency(last)}，存在价格类型/时间口径冲突。`, metric:"actual_price", old_value:own.price, new_value:last, change_abs:last - own.price, change_pct:(last - own.price) / own.price, impact:"利润与价格竞争结论可能基于不同价格口径。", suggestion:"核实生效日期与实际成交价，统一价格类型口径。", rule_basis:"实际售价记录与最新日报售价差异 >1%（基础校验 v1）", evidence:{priceRecord:own.price, dailyLast:last, dailyLastDate:rows[rows.length - 1].stat_date}});
    }
  }
  const sortedCosts = [...(data.costVersions || [])].sort((a, b) => Number(b.version) - Number(a.version));
  if (sortedCosts.length >= 2) {
    const cur = sortedCosts[0], prev = sortedCosts[1];
    const curTotal = Number(cur.cogs_unit || 0) + Number(cur.fulfillment_fee || 0) + Number(cur.other_unit_cost || 0), prevTotal = Number(prev.cogs_unit || 0) + Number(prev.fulfillment_fee || 0) + Number(prev.other_unit_cost || 0);
    const pct = prevTotal ? (curTotal - prevTotal) / prevTotal : null;
    if (pct !== null && Math.abs(pct) >= 0.05) await upsert({alert_type:"cost_change", severity:"medium", dedupe_key:"cost_change:" + cur.version + ":" + prev.version, title:`单件非广告成本${pct > 0 ? "上升" : "下降"} ${Math.abs(pct * 100).toFixed(1)}%`, summary:`成本版本 v${prev.version} → v${cur.version}，单件固定成本口径合计 ${fmtCurrency(prevTotal)} → ${fmtCurrency(curTotal)}。`, metric:"unit_cost", old_value:prevTotal, new_value:curTotal, change_abs:curTotal - prevTotal, change_pct:pct, impact:"影响盈亏平衡价与目标利润价。", suggestion:"核实成本变化来源并更新定价测算与计划。", rule_basis:"相邻成本版本单件固定成本变化 ≥5%（基础校验 v1）", evidence:{prevVersion:prev.version, curVersion:cur.version, prevTotal, curTotal, reason:cur.reason}});
  }
  if (metrics.contribution !== null && metrics.R !== null && metrics.R > 0) {
    const b = own.price && costVersion ? own.price * (1 - Number(costVersion.referral_fee_rate || 0)) - Number(costVersion.cogs_unit || 0) - Number(costVersion.fulfillment_fee || 0) - Number(costVersion.other_unit_cost || 0) : null;
    if (metrics.cpa !== null && b !== null && metrics.cpa > b) await upsert({alert_type:"ad_cost", severity:"high", dedupe_key:"cpa_gt_unit_pre_ad:" + period.start + ":" + period.end, title:"广告 CPA 高于广告前单件贡献", summary:`CPA ${fmtCurrency(metrics.cpa)} > 广告前单件贡献 ${fmtCurrency(b)}。归因订单与费用需核实。`, metric:"cpa", old_value:b, new_value:metrics.cpa, change_abs:metrics.cpa - b, impact:"每广告订单直接贡献为负，追加预算需谨慎。", suggestion:"核实广告归因、搜索词与成本；评估降本或提高转化，不自动改广告。", rule_basis:"CPA > 广告前单件贡献（基础校验 v1）", evidence:{cpa:metrics.cpa, unitBeforeAd:b, adSpend:metrics.A, adOrders:metrics.adOrders}});
  }
  for (const act of (data.activities || [])) {
    if (act.eligibility_status === "ineligible") await upsert({alert_type:"promo_price", severity:"high", dedupe_key:"activity_ineligible:" + act.id, title:`活动资格/价格冲突：${act.name}`, summary:`资格检查未通过：${parseJson(act.checks_json, []).filter(c => !c.ok).map(c => c.label + "：" + c.detail).join("；") || "见活动详情"}`, metric:"promo_price", new_value:act.submitted_price, impact:"申报价或活动价可能与参考价/盈亏平衡冲突。", suggestion:"核实活动规则与价格维护，必要时重算资格。", rule_basis:"活动资格检查存在失败项（基础校验 v1）", evidence:{activity_id:act.id, checks:parseJson(act.checks_json, [])}});
    if ((act.start_date && act.end_date && act.start_date <= period.end && act.end_date >= period.start) && Number(act.min_inventory || 0) > 0) {
      const invRows = (data.daily || []).filter(r => r.inventory !== null && r.inventory !== undefined && r.stat_date <= period.end);
      const inv = invRows.length ? Number(invRows[invRows.length - 1].inventory) : null;
      if (inv !== null && inv < Number(act.min_inventory)) await upsert({alert_type:"inventory_conflict", severity:"high", dedupe_key:"inventory_activity:" + act.id, title:`库存低于活动最低要求：${act.name}`, summary:`最新库存 ${inv} < 活动最低库存 ${act.min_inventory}。`, metric:"inventory", old_value:act.min_inventory, new_value:inv, impact:"活动期间可能断货或无法履约。", suggestion:"核实库存/补货，评估是否延后或调整活动。", rule_basis:"活动期间库存 < 最低库存要求（基础校验 v1）", evidence:{activity_id:act.id, inventory:inv, min_inventory:act.min_inventory}});
    }
  }
  for (const plan of (data.plans || [])) {
    if (plan.status === "pending_review") await upsert({alert_type:"pending_review", severity:"medium", dedupe_key:"pending_plan:" + plan.id, title:`价格计划待审核：${plan.name}`, summary:`计划 v${plan.version} 等待人工审核，未批准不替换生效方案。`, metric:"plan_status", impact:"等待审核期间保持原有效价格/推广计划。", suggestion:"前往 W26 审核方案或驳回。", rule_basis:"价格计划状态为待审核", plan_id:plan.id, evidence:{plan_id:plan.id, version:plan.version}});
    if (plan.status === "approved" && plan.end_date && plan.end_date <= period.end) await upsert({alert_type:"effect_review", severity:"medium", dedupe_key:"effect_review:" + plan.id, title:`价格计划待效果复核：${plan.name}`, summary:`计划 v${plan.version} 周期于 ${plan.end_date} 结束，请复核价格、销量、CVR、CPA、排名、贡献与库存。`, metric:"plan_review", impact:"未复核无法判断调价是否达标。", suggestion:"前往 W27 录入相同口径实际效果并说明其他因素。", rule_basis:"已批准计划到达结束日期", plan_id:plan.id, evidence:{plan_id:plan.id, end_date:plan.end_date}});
  }
  return {created, updated, data};
}

export async function handleP06Action({db, owner, scope, product, customerName = "", form, callModel = null, modelRows = []}) {
  const period = normalizePpPeriod(form);
  const base = ppPeriodParams(period);
  const fail = (message, extra = {}) => ({params:{...base, ...extra, error:String(message || "操作失败").slice(0, 400)}});
  const ok = (extra = {}, hash = "") => ({params:{...base, ...extra}, hash});
  const action = ppTrim(form, "action", 80);
  if (!action) return fail("请求缺少操作类型。");

  if (action === "price_record_add" || action === "price_record_archive") {
    if (action === "price_record_archive") {
      const id = ppTrim(form, "id", 80);
      const rec = await scopedRow(db, "pp_price_records", owner, scope, id);
      if (!rec) return fail("价格记录不存在或不在当前授权范围。");
      await ppUpdate(db, "pp_price_records", id, owner, {status:"archived"});
      await ppRecordHistory(db, owner, scope, {priceType:rec.price_type, recordId:id, action:"archived", oldValue:rec.amount, newValue:"已归档", reason:ppTrim(form, "reason", 300) || "人工归档"});
      return ok({ptab:"reference", p6_panel:"price_types", saved:"price_archived"});
    }
    const priceType = ppTrim(form, "price_type", 40), caliber = (ppTrim(form, "caliber", 40) || "sale").toLowerCase();
    if (!PRICE_TYPES.includes(priceType)) return fail("价格类型无效。");
    const amount = formNum(form, "amount", "价格金额", {required:true, min:0});
    if (!amount.ok) return fail(amount.error);
    const eff = dateOrEmpty(form, "effective_date", "生效");
    if (!eff.ok) return fail(eff.error);
    const effectiveDate = eff.value || ppToday();
    const old = (await allRows(db, `SELECT * FROM pp_price_records WHERE ${PP_SCOPE_SQL} AND price_type=? AND status='active' ORDER BY effective_date DESC, created_at DESC`, ...ppScopeArgs(owner, scope), priceType))[0] || null;
    if (old) await ppUpdate(db, "pp_price_records", old.id, owner, {status:"archived", supersedes_id:""});
    const id = ppUid();
    await ppInsert(db, "pp_price_records", {id, ...ppScopeCols(owner, scope), price_type:priceType, caliber, amount:amount.value, currency:(ppTrim(form, "currency", 8) || "USD").toUpperCase().slice(0, 3), effective_date:effectiveDate, period_start:ppTrim(form, "period_start", 10) || period.start, period_end:ppTrim(form, "period_end", 10) || period.end, source:ppTrim(form, "source", 160) || "人工核实", evidence:ppTrim(form, "evidence", 500), note:ppTrim(form, "note", 500), status:"active", p03_plan_id:ppTrim(form, "p03_plan_id", 80), supersedes_id:old?.id || ""});
    await ppRecordHistory(db, owner, scope, {priceType, recordId:id, action:old ? "revised" : "created", oldValue:old ? old.amount : "—", newValue:amount.value, reason:ppTrim(form, "note", 300) || ppTrim(form, "source", 160) || "人工录入"});
    return ok({ptab:"reference", p6_panel:"price_types", saved:"price_saved"});
  }

  if (action === "daily_save") {
    const statDate = ppTrim(form, "stat_date", 10);
    if (!isDateStr(statDate)) return fail("经营日期格式无效。");
    const numeric = {sale_price:{label:"售价",min:0}, units:{label:"销量",min:0,integer:true}, orders:{label:"订单",min:0,integer:true}, sessions:{label:"会话",min:0,integer:true}, ad_impressions:{label:"广告曝光",min:0,integer:true}, ad_clicks:{label:"广告点击",min:0,integer:true}, ad_spend:{label:"广告花费",min:0}, ad_orders:{label:"广告归因订单",min:0,integer:true}, ad_sales:{label:"广告销售额",min:0}, refund_amount:{label:"退款",min:0}, promo_discount:{label:"优惠",min:0}, referral_fee:{label:"平台佣金",min:0}, fulfillment_fee:{label:"履约费",min:0}, cogs_unit:{label:"采购成本",min:0}, other_unit_cost:{label:"其他单件成本",min:0}, extra_cost:{label:"额外周期成本",min:0}, fixed_cost:{label:"固定成本",min:0}, erp_profit:{label:"ERP 利润"}, rank_organic:{label:"自然排名",min:1,integer:true}, rank_ad:{label:"广告排名",min:1,integer:true}, bsr:{label:"BSR",min:1,integer:true}, inventory:{label:"库存",min:0,integer:true}};
    const vals = {};
    for (const [key, opts] of Object.entries(numeric)) { const r = formNum(form, key, opts.label, opts); if (!r.ok) return fail(r.error); vals[key] = r.value; }
    vals.operation_note = ppTrim(form, "operation_note", 500); vals.source = ppTrim(form, "source", 160) || "人工核实"; vals.evidence = ppTrim(form, "evidence", 500);
    const existing = await oneRow(db, `SELECT * FROM pp_business_daily WHERE ${PP_SCOPE_SQL} AND stat_date=?`, ...ppScopeArgs(owner, scope), statDate);
    if (existing) await ppUpdate(db, "pp_business_daily", existing.id, owner, vals);
    else await ppInsert(db, "pp_business_daily", {id:ppUid(), ...ppScopeCols(owner, scope), stat_date:statDate, ...vals});
    return ok({saved:"daily_saved", day:statDate});
  }

  if (action === "cost_save") {
    const eff = dateOrEmpty(form, "effective_date", "生效");
    if (!eff.ok) return fail(eff.error);
    const effectiveDate = eff.value || ppToday();
    const checks = ["cogs_unit", "fulfillment_fee", "other_unit_cost", "fixed_cost"].map((key, i) => formNum(form, key, ["采购成本","履约费","其他单件成本","固定成本"][i], {min:0}));
    const fee = parsePctFraction(form, "referral_fee_pct", "平台费率(%)", 0);
    const err = firstError(checks) || (!fee.ok ? fee.error : "");
    if (err) return fail(err);
    const vals = {cogs_unit:checks[0].value ?? 0, fulfillment_fee:checks[1].value ?? 0, referral_fee_rate:fee.value, other_unit_cost:checks[2].value ?? 0, fixed_cost:checks[3].value ?? 0, effective_date:effectiveDate, components_json:ppTrim(form, "components", 2000), reason:ppTrim(form, "reason", 500)};
    if (form.get("cost_detail_v1") === "1") {
      if (product?.parentAsin && product.parentAsin === product.asin) return fail("请在具体子 ASIN/SKU 下维护成本。");
      const detail=parseProfileCost(form); if(!detail.ok)return fail(detail.error); Object.assign(vals,detail.values);
      if(form.get("activate")==="1" && effectiveDate>ppToday())return fail("未来日期请先保存草稿，避免提前归档当前生效成本版本。");
    }
    if (!vals.reason) return fail("请填写成本修订原因。");
    const versions = await allRows(db, `SELECT * FROM pp_cost_versions WHERE ${PP_SCOPE_SQL} ORDER BY version DESC`, ...ppScopeArgs(owner, scope));
    const version = (Number(versions[0]?.version) || 0) + 1;
    const activate = form.get("activate") === "1";
    const id = ppUid();
    const row={id, ...ppScopeCols(owner, scope), version, effective_date:effectiveDate, status:activate ? "active" : "draft", ...vals, created_by:"管理员"};
    // D1 batch is transactional: a failed version insert must not archive the active cost.
    if (activate && typeof db.batch === "function") {
      const keys=Object.keys(row);
      try { await db.batch([db.prepare(`UPDATE pp_cost_versions SET status='archived' WHERE ${PP_SCOPE_SQL} AND status='active'`).bind(...ppScopeArgs(owner,scope)),db.prepare(`INSERT INTO pp_cost_versions(${keys.join(',')}) VALUES(${keys.map(()=>'?').join(',')})`).bind(...keys.map(k=>row[k]))]); }
      catch {return fail("成本版本保存失败，原生效版本保留；请刷新后重试。");}
    } else {
      if (activate) for (const v of versions.filter(v => v.status === "active")) await ppUpdate(db, "pp_cost_versions", v.id, owner, {status:"archived"});
      await ppInsert(db,"pp_cost_versions",row);
    }
    return ok({ptab:"profit", p6_panel:"cost", saved:activate ? "cost_activated" : "cost_draft_saved"});
  }

  if (action === "activity_save") {
    const id = ppTrim(form, "id", 80);
    const existing = id ? await scopedRow(db, "pp_promo_activities", owner, scope, id) : null;
    if (id && !existing) return fail("活动不存在或不在当前授权范围。");
    const name = ppTrim(form, "name", 160);
    if (!name) return fail("请填写活动名称。");
    const numFields = [["submitted_price","申报/活动价",{min:0}],["actual_price","实际活动价",{min:0}],["rule_min_price","规则最低价",{min:0}],["rule_max_price","规则最高价",{min:0}],["max_discount_pct","最高折扣(%)",{min:0,max:100}],["discount_pct","折扣(%)",{min:0,max:100}],["min_inventory","最低库存",{min:0,integer:true}]];
    const parsed = {}; for (const [k,l,o] of numFields) { const r = formNum(form, k, l, o); if (!r.ok) return fail(r.error); parsed[k] = r.value; }
    const sd = dateOrEmpty(form, "start_date", "开始"), ed = dateOrEmpty(form, "end_date", "结束");
    if (!sd.ok || !ed.ok) return fail(sd.error || ed.error);
    if (sd.value && ed.value && sd.value > ed.value) return fail("活动开始日期不能晚于结束日期。");
    const data = await loadPpData(db, owner, scope, period);
    const own = ownPriceInfo(data, period);
    const cv = activeCostVersion(data.costVersions, period.end);
    const cost = cv ? Number(cv.cogs_unit || 0) + Number(cv.fulfillment_fee || 0) + Number(cv.other_unit_cost || 0) : null;
    const f = cv ? Number(cv.referral_fee_rate || 0) : null;
    const adUnit = ppNumber(form, "unit_ad_cost", "单件广告成本", {min:0});
    if (!adUnit.ok) return fail(adUnit.error);
    let a = adUnit.value;
    if (a === null) {
      const rows = enrichDailyRows(data, period); const m = aggregateProfit(rows); a = m.unitAdCost;
    }
    const checks = [];
    const sub = parsed.submitted_price ?? parsed.actual_price;
    if (sub === null || sub === undefined) checks.push({code:"price_present", label:"活动价格存在", ok:false, detail:"未填写申报价或实际活动价"});
    else checks.push({code:"price_present", label:"活动价格存在", ok:true, detail:`活动价 ${fmtCurrency(sub)}`});
    if (sub != null && parsed.rule_min_price != null) checks.push({code:"rule_min", label:"不低于规则最低价", ok:sub >= parsed.rule_min_price, detail:`活动价 ${fmtCurrency(sub)} / 规则最低价 ${fmtCurrency(parsed.rule_min_price)}`});
    if (sub != null && parsed.rule_max_price != null) checks.push({code:"rule_max", label:"不高于规则最高价", ok:sub <= parsed.rule_max_price, detail:`活动价 ${fmtCurrency(sub)} / 规则最高价 ${fmtCurrency(parsed.rule_max_price)}`});
    let discount = parsed.discount_pct;
    if (discount == null && own.price && sub != null && own.price > 0) discount = (own.price - sub) / own.price * 100;
    if (discount != null && parsed.max_discount_pct != null) checks.push({code:"discount", label:"折扣不超过上限", ok:discount <= parsed.max_discount_pct + 1e-9, detail:`折扣 ${Number(discount).toFixed(2)}% / 上限 ${parsed.max_discount_pct}%`});
    if (sub != null && cost != null && f != null && f < 1 && a != null) {
      const floor = (cost + a) / (1 - f);
      checks.push({code:"breakeven", label:"不低于盈亏平衡价", ok:sub >= floor, detail:`活动价 ${fmtCurrency(sub)} / 平衡价 ${fmtCurrency(floor)}（不含周期固定费）`});
    } else checks.push({code:"breakeven", label:"盈亏平衡校验", ok:true, detail:"成本版本、费率或广告分摊缺失，需人工核实（不伪造结论）", pending:true});
    if (parsed.min_inventory != null) {
      const invRows = (data.daily || []).filter(r => r.inventory !== null && r.inventory !== undefined && r.stat_date <= period.end);
      const inv = invRows.length ? Number(invRows[invRows.length - 1].inventory) : null;
      if (inv !== null) checks.push({code:"inventory", label:"库存满足活动最低要求", ok:inv >= parsed.min_inventory, detail:`库存 ${inv} / 最低要求 ${parsed.min_inventory}`});
      else checks.push({code:"inventory", label:"库存核验", ok:true, detail:"未录入库存，待人工核实", pending:true});
    }
    const hasFail = checks.some(c => !c.ok);
    const hasPending = checks.some(c => c.pending) || !checks.length;
    const status = hasFail ? "ineligible" : (sub == null || hasPending ? "needs_review" : "eligible");
    const row = {...ppScopeCols(owner, scope), name, activity_type:ppTrim(form, "activity_type", 60) || "coupon", submitted_price:parsed.submitted_price, actual_price:parsed.actual_price, discount_pct:parsed.discount_pct ?? (discount != null ? round2(discount) : null), start_date:sd.value, end_date:ed.value, rule_min_price:parsed.rule_min_price, rule_max_price:parsed.rule_max_price, max_discount_pct:parsed.max_discount_pct, min_inventory:parsed.min_inventory, eligibility_status:status, checks_json:JSON.stringify(checks), source:ppTrim(form, "source", 160) || "人工核实", note:ppTrim(form, "note", 500)};
    if (existing) await ppUpdate(db, "pp_promo_activities", existing.id, owner, row);
    else await ppInsert(db, "pp_promo_activities", {id:ppUid(), ...row});
    return ok({ptab:"reference", p6_panel:"activities", saved:status === "eligible" ? "activity_eligible" : status === "ineligible" ? "activity_ineligible" : "activity_needs_review"});
  }

  if (action === "ref_plan_save") {
    const name = ppTrim(form, "name", 160); if (!name) return fail("请填写参考价维护计划名称。");
    const ref = formNum(form, "reference_amount", "参考价", {min:0}), minP = formNum(form, "min_price", "最低维护价", {min:0}), maxP = formNum(form, "max_price", "最高维护价", {min:0});
    const err = firstError([ref, minP, maxP]); if (err) return fail(err);
    if (minP.value != null && maxP.value != null && minP.value > maxP.value) return fail("最低维护价不能高于最高维护价。");
    const rev = dateOrEmpty(form, "review_date", "复核"); if (!rev.ok) return fail(rev.error);
    const data = await loadPpData(db, owner, scope, period);
    for (const p of (data.refPlans || []).filter(p => p.status === "active")) await ppUpdate(db, "pp_ref_price_plans", p.id, owner, {status:"archived"});
    const id = ppUid();
    await ppInsert(db, "pp_ref_price_plans", {id, ...ppScopeCols(owner, scope), name, reference_amount:ref.value, min_price:minP.value, max_price:maxP.value, review_date:rev.value, p03_plan_id:ppTrim(form, "p03_plan_id", 80), status:"active", reason:ppTrim(form, "reason", 500)});
    if (ref.value != null) {
      for (const old of (data.records || []).filter(r => r.price_type === "reference" && r.status === "active")) await ppUpdate(db, "pp_price_records", old.id, owner, {status:"archived"});
      await ppInsert(db, "pp_price_records", {id:ppUid(), ...ppScopeCols(owner, scope), price_type:"reference", caliber:"sale", amount:ref.value, currency:"USD", effective_date:ppToday(), period_start:period.start, period_end:period.end, source:"参考价维护计划", evidence:name, note:ppTrim(form, "reason", 500), status:"active", p03_plan_id:ppTrim(form, "p03_plan_id", 80), supersedes_id:""});
      await ppRecordHistory(db, owner, scope, {priceType:"reference", action:"reference_plan", oldValue:"", newValue:ref.value, reason:name});
    }
    return ok({ptab:"reference", p6_panel:"ref_plans", saved:"ref_plan_saved"});
  }

  if (["simulation_forward", "simulation_reverse", "simulation_scenario"].includes(action)) {
    const name = ppTrim(form, "name", 160) || `测算 ${ppToday()}`;
    const type = action === "simulation_forward" ? "forward" : action === "simulation_reverse" ? "reverse" : "scenario";
    const priceR = formNum(form, "price", "售价", {min:0}), unitCostR = formNum(form, "unit_cost", "单件非广告成本", {min:0}), feeR = parsePctFraction(form, "fee_pct", "平台费率(%)", 15);
    const err = firstError([priceR, unitCostR]) || (!feeR.ok ? feeR.error : ""); if (err) return fail(err);
    let inputs, outputs;
    if (type === "reverse") {
      const vals = [formNum(form,"target_profit","目标利润"), formNum(form,"base_units","原销量",{min:0}), formNum(form,"fixed_cost","固定成本",{min:0}), formNum(form,"cpc","CPC",{min:0}), formNum(form,"cvr_pct","CVR(%)",{min:0,max:100}), formNum(form,"ad_share_pct","广告订单占比(%)",{min:0,max:100}), formNum(form,"ad_budget","固定广告预算",{min:0}), formNum(form,"unit_ad_cost","单件广告成本",{min:0}), formNum(form,"target_margin_pct","目标利润率(%)",{min:0,max:100})];
      const e2 = firstError(vals); if (e2) return fail(e2);
      inputs = {name, price:priceR.value, feeRate:feeR.value, unitCost:unitCostR.value, targetProfit:vals[0].value ?? 0, baseUnits:vals[1].value, fixedCost:vals[2].value ?? 0, cpc:vals[3].value, cvr:vals[4].value != null ? vals[4].value / 100 : null, adOrderShare:vals[5].value != null ? vals[5].value / 100 : 0.5, adBudget:vals[6].value, unitAdCost:vals[7].value, targetMargin:vals[8].value != null ? vals[8].value / 100 : null};
      outputs = calcReverse(inputs);
    } else {
      const vals = [formNum(form,"units","销量",{min:0}), formNum(form,"daily_units","日销量",{min:0}), formNum(form,"cycle_days","周期天数",{min:1,max:365,integer:true}), formNum(form,"ad_budget","广告总预算",{min:0}), formNum(form,"unit_ad_cost","单件广告成本",{min:0}), formNum(form,"fixed_cost","固定成本",{min:0}), formNum(form,"target_margin_pct","目标利润率(%)",{min:0,max:100})];
      const e2 = firstError(vals); if (e2) return fail(e2);
      const units = vals[0].value ?? (vals[1].value != null && vals[2].value != null ? vals[1].value * vals[2].value : null);
      inputs = {name, price:priceR.value, feeRate:feeR.value, unitCost:unitCostR.value, units, adBudget:vals[3].value, unitAdCost:vals[4].value, fixedCost:vals[5].value ?? 0, targetMargin:vals[6].value != null ? vals[6].value / 100 : null};
      outputs = calcForward(inputs);
    }
    const id = ppUid();
    await ppInsert(db, "pp_price_simulations", {id, ...ppScopeCols(owner, scope), name, calc_type:type, inputs_json:JSON.stringify(inputs), outputs_json:JSON.stringify(outputs)});
    return ok({ptab:"calc", p6_panel:"calc_result", sid:id, calc_view:type, saved:"simulation_saved"});
  }

  if (action === "alert_scan") {
    const result = await scanAlerts(db, owner, scope, period);
    return ok({ptab:"alerts", p6_panel:"alerts", saved:"alerts_scanned", count:String(result.created + result.updated)}, "#p6-alerts");
  }

  if (action.startsWith("alert_")) {
    const id = ppTrim(form, "id", 80);
    const alert = await scopedRow(db, "pp_alerts", owner, scope, id);
    if (!alert) return fail("预警不存在或不在当前授权范围。", {ptab:"alerts", p6_panel:"alert"});
    const event = async (type, note) => ppInsert(db, "pp_alert_events", {id:ppUid(), owner_id:owner, alert_id:id, event_type:type, note:String(note || "").slice(0, 500), actor:"管理员"});
    if (action === "alert_observe") {
      const until = dateOrEmpty(form, "observe_until", "观察截止"); if (!until.ok) return fail(until.error);
      const cond = ppTrim(form, "review_condition", 500); if (!cond) return fail("请填写复核条件。");
      await ppUpdate(db, "pp_alerts", id, owner, {status:"observing", observe_until:until.value, review_condition:cond, updated_at:Math.floor(Date.now()/1000)});
      await event("observe", `观察至 ${until.value || "待定"}；复核条件：${cond}`);
      return ok({ptab:"alerts", p6_panel:"alert", aid:id, saved:"alert_observing"});
    }
    if (action === "alert_recalc") {
      await scanAlerts(db, owner, scope, period);
      await ppUpdate(db, "pp_alerts", id, owner, {status:"in_progress", updated_at:Math.floor(Date.now()/1000)});
      await event("recalculated", "按当前周期与最新真实数据重新测算（确定性校验）");
      return ok({ptab:"alerts", p6_panel:"alert", aid:id, saved:"alert_recalculated"});
    }
    if (action === "alert_task") {
      if (alert.task_id) { await event("task_exists", "已存在专项任务 " + alert.task_id); return ok({ptab:"alerts", p6_panel:"alert", aid:id, saved:"alert_task_exists"}); }
      const created = await ppCreateTask(db, owner, scope, product, customerName, {title:`[P06] 处理价格利润预警：${alert.title}`, instructions:`预警类型：${alert.title}\n摘要：${alert.summary}\n建议：${alert.suggestion || "人工核实"}\n请基于真实数据核实并记录结果；AI-2 不自动改价或改广告。`, priority:alert.severity === "high" ? 1 : 2, plannedDay:ppToday(), analysis:{source:"P06", alert_id:id}});
      await ppUpdate(db, "pp_alerts", id, owner, {task_id:created.id, status:"in_progress", updated_at:Math.floor(Date.now()/1000)});
      await event("task_created", `创建专项任务 ${created.id}`);
      return ok({ptab:"alerts", p6_panel:"alert", aid:id, saved:"alert_task_created"});
    }
    if (action === "alert_plan") {
      if (alert.plan_id) return ok({ptab:"plans", p6_panel:"plan", pid:alert.plan_id, step:"2", saved:"alert_plan_exists"});
      const data = await loadPpData(db, owner, scope, period);
      const own = ownPriceInfo(data, period); const rows = enrichDailyRows(data, period); const metrics = aggregateProfit(rows); const cv = activeCostVersion(data.costVersions, period.end);
      const id2 = ppUid(); const existingLogical = data.plans || [];
      const start = ppToday(), end = (() => { const d = new Date(start + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 14); return d.toISOString().slice(0,10); })();
      const fields = {target_price:own.price, target_units:metrics.units, target_profit:null, target_margin:0.2, min_price:null, max_price:null, fee_rate:cv ? Number(cv.referral_fee_rate || 0.15) : 0.15, unit_cost:cv ? Number(cv.cogs_unit||0)+Number(cv.fulfillment_fee||0)+Number(cv.other_unit_cost||0) : null, unit_ad_cost:metrics.unitAdCost, ad_budget:metrics.A, fixed_cost:cv ? Number(cv.fixed_cost||0) : 0};
      await ppInsert(db, "pp_price_plans", {id:id2, ...ppScopeCols(owner, scope), logical_id:ppUid(), version:1, name:`预警处理方案：${alert.title}`.slice(0,180), plan_type:"optimization", status:"draft", current_step:2, objective:`处理预警 ${id}：${alert.summary}`.slice(0,1000), start_date:start, end_date:end, cycle_days:14, ...fields, constraints_json:JSON.stringify({promo_constraint:"",inventory_constraint:"",risk_note:"由预警生成候选，需核实"}), data_snapshot_json:"{}", base_price:own.price, base_units:metrics.units, base_contribution:metrics.contribution, scenarios_json:"[]", recommended_key:"", selected_key:"", selected_scenario_json:"{}", impact_json:"{}", alert_id:id, model_provider:"", model_id:"", prompt_question:""});
      await ppUpdate(db, "pp_alerts", id, owner, {plan_id:id2, status:"in_progress", updated_at:Math.floor(Date.now()/1000)});
      await event("plan_generated", `生成价格计划草稿 ${id2}`);
      return ok({ptab:"plans", p6_panel:"plan", pid:id2, step:"2", saved:"alert_plan_created"});
    }
    if (action === "alert_resolve") {
      const resolution = ppTrim(form, "resolution", 800); if (!resolution) return fail("请填写处理结果与依据。");
      await ppUpdate(db, "pp_alerts", id, owner, {status:"resolved", resolution, updated_at:Math.floor(Date.now()/1000)});
      await event("resolved", resolution);
      return ok({ptab:"alerts", p6_panel:"alert", aid:id, saved:"alert_resolved"});
    }
    return fail("不支持的预警操作。");
  }

  if (action === "analysis_run") {
    const panel = {ptab:"overview", p6_panel:"analysis", atab:"config"};
    const question = ppTrim(form, "question", 1000) || "请综合判断当前价格竞争力、利润、广告收益与活动影响。";
    const model = ppTrim(form, "model", 120);
    const issue = modelIssue(modelRows, model);
    if (issue) return fail(issue, panel);
    if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", panel);
    const data = await loadPpData(db, owner, scope, period);
    const rows = enrichDailyRows(data, period); const metrics = aggregateProfit(rows); const costVersion = activeCostVersion(data.costVersions, period.end);
    const own = ownPriceInfo(data, period); const comp = competitorPricing(data, period, own.caliber || "sale");
    const hasData = Boolean(own.price || rows.length || comp.valid.length || (data.activities || []).length || (data.refPlans || []).length);
    if (!hasData) return fail("当前缺少价格、竞品、经营日报或活动数据，无法发起 AI 综合分析；请先录入真实数据。", panel);
    const chosenModel = model || modelRows[0].model;
    const context = buildContextSummary({data, period, product, scope, own, comp, costVersion, rows, metrics});
    const prompt = buildPriceAnalysisPrompt({question, ...context});
    const started = Date.now(); let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:5400}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latencyMs = Date.now() - started, provider = result?.provider || "", modelId = result?.model || chosenModel;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await ppRecordAiRun(db, owner, scope, {reportType:"price_profit_analysis", provider, modelId, status:"error", error:message, promptSummary:`P06 综合分析 ${period.start}~${period.end}`, input:{question, period}, latencyMs});
      return fail(`模型调用失败：${message}`, panel);
    }
    if (!isValidPriceReport(result.data)) {
      const message = "模型返回内容缺少结构化价格与利润分析字段，未生成占位报告。";
      await ppRecordAiRun(db, owner, scope, {reportType:"price_profit_analysis", provider, modelId, status:"error", error:message, promptSummary:"P06 综合分析结构校验失败", input:{question}, output:result.data || {}, latencyMs});
      return fail(message, panel);
    }
    const normalized = normalizePriceReport(result.data);
    const reportId = ppUid(); let taskId = "";
    if (form.get("create_task") === "1") {
      const recs = (normalized.recommendations || []).map(r => `- ${r.title}：${r.description}`).join("\n") || "无结构化建议，请人工复核报告。";
      const created = await ppCreateTask(db, owner, scope, product, customerName, {title:`[P06] 复核价格利润 AI 建议：${product?.asin || scope.asin}`, instructions:`依据 P06 AI 综合分析报告（${period.start} 至 ${period.end}）人工复核：\n${normalized.summary || ""}\n\n建议（预测/候选，不自动执行）：\n${recs}\n\n请回到真实价格、成本、广告与活动数据核实；AI-2 不自动改价或改广告。`, priority:2, plannedDay:ppToday(), analysis:{source:"P06", report_id:reportId}});
      taskId = created.id;
    }
    await ppInsert(db, "pp_ai_reports", {id:reportId, ...ppScopeCols(owner, scope), report_type:"price_profit_analysis", plan_id:"", period_start:period.start, period_end:period.end, question, status:"success", provider, model_id:modelId, input_json:JSON.stringify({question, period}).slice(0, 60000), report_json:JSON.stringify(normalized).slice(0, 90000), data_basis_json:JSON.stringify(context.dataSources || [{source:"P06 价格与利润数据", note:"真实/已录入数据"}]), data_gaps_json:JSON.stringify(normalized.data_gaps || []), knowledge_json:JSON.stringify(normalized.data_knowledge || {}), error:"", task_id:taskId, created_by:"管理员"});
    await ppRecordAiRun(db, owner, scope, {reportType:"price_profit_analysis", reportId, provider, modelId, status:"success", promptSummary:`P06 价格利润综合分析 ${period.start}~${period.end}`, input:{question, period}, output:normalized, latencyMs});
    return ok({ptab:"overview", p6_panel:"analysis", aid:reportId, atab:"overview", saved:taskId ? "analysis_done_task" : "analysis_done"});
  }

  if (action === "analysis_task") {
    const aid = ppTrim(form, "id", 80);
    const report = await scopedRow(db, "pp_ai_reports", owner, scope, aid);
    if (!report) return fail("分析报告不存在或不在当前授权范围。", {p6_panel:"analysis", atab:"history"});
    if (report.task_id) return ok({p6_panel:"analysis", aid, atab:"overview", saved:"analysis_task_exists"});
    const out = parseJson(report.report_json, {});
    const recs = (out.recommendations || []).map(r => `- ${r.title || ""}：${r.description || ""}`).join("\n") || "请查看报告详情人工复核。";
    const created = await ppCreateTask(db, owner, scope, product, customerName, {title:`[P06] 复核价格利润 AI 建议：${product?.asin || scope.asin}`, instructions:`依据 P06 AI 报告（${report.period_start} 至 ${report.period_end}）：\n${out.summary || ""}\n\n建议：\n${recs}\n\n不得把 AI 预测当作事实或已执行操作。`, priority:2, plannedDay:ppToday(), analysis:{source:"P06", report_id:aid}});
    await ppUpdate(db, "pp_ai_reports", aid, owner, {task_id:created.id});
    return ok({p6_panel:"analysis", aid, atab:"overview", saved:"analysis_task_created"});
  }

  if (action === "review_add") {
    const planId = ppTrim(form, "plan_id", 80);
    const plan = await scopedRow(db, "pp_price_plans", owner, scope, planId);
    if (!plan) return fail("价格计划不存在或不在当前授权范围。");
    const title = ppTrim(form, "title", 200) || `效果复核：${plan.name}`;
    const vals = [formNum(form,"actual_price","实际均价",{min:0}), formNum(form,"actual_units","实际销量",{min:0}), formNum(form,"actual_contribution","实际贡献",{}), formNum(form,"actual_ad_spend","实际广告花费",{min:0}), formNum(form,"actual_ad_orders","实际广告订单",{min:0,integer:true}), formNum(form,"actual_cpa","实际 CPA",{min:0})];
    const err = firstError(vals); if (err) return fail(err);
    const ps = dateOrEmpty(form, "period_start", "复盘开始"), pe = dateOrEmpty(form, "period_end", "复盘结束"), rd = dateOrEmpty(form, "review_date", "复核");
    if (!ps.ok || !pe.ok || !rd.ok) return fail(ps.error || pe.error || rd.error);
    const conclusion = ppTrim(form, "conclusion", 1000); if (!conclusion) return fail("请填写复核结论和依据。");
    const id = ppUid();
    await ppInsert(db, "pp_execution_reviews", {id, ...ppScopeCols(owner, scope), plan_id:planId, title, review_date:rd.value || ppToday(), period_start:ps.value, period_end:pe.value, actual_price:vals[0].value, actual_units:vals[1].value, actual_contribution:vals[2].value, actual_ad_spend:vals[3].value, actual_ad_orders:vals[4].value, actual_cpa:vals[5].value, conclusion, confounds:ppTrim(form, "confounds", 700), next_action:ppTrim(form, "next_action", 700), knowledge_status:"pending_kb_review", created_by:"管理员"});
    return ok({ptab:"plans", p6_panel:"plan", pid:planId, step:"6", saved:"review_added"});
  }

  if (action === "plan_start") {
    const data = await loadPpData(db, owner, scope, period);
    const rows = enrichDailyRows(data, period), metrics = aggregateProfit(rows), own = ownPriceInfo(data, period), cv = activeCostVersion(data.costVersions, period.end);
    const basePlanId = ppTrim(form, "base_plan_id", 80);
    const basePlan = basePlanId ? await scopedRow(db, "pp_price_plans", owner, scope, basePlanId) : null;
    if (basePlanId && !basePlan) return fail("基础方案不存在或不在当前授权范围。");
    const name = ppTrim(form, "name", 180); if (!name) return fail("请填写计划名称。");
    const type = ppTrim(form, "plan_type", 40) || "optimization";
    if (!["new_price","optimization","maintenance"].includes(type)) return fail("计划类型无效。");
    const sd = dateOrEmpty(form, "start_date", "开始"), ed = dateOrEmpty(form, "end_date", "结束");
    if (!sd.ok || !ed.ok) return fail(sd.error || ed.error);
    const start = sd.value || ppToday(); const end = ed.value || (() => { const d = new Date(start + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 14); return d.toISOString().slice(0,10); })();
    if (end < start) return fail("计划结束日期不能早于开始日期。");
    const numeric = [["cycle_days","周期天数",{min:1,max:365,integer:true}],["target_price","目标售价",{min:0}],["target_units","目标销量",{min:0}],["target_profit","目标利润",{}],["min_price","最低允许价",{min:0}],["max_price","最高允许价",{min:0}],["unit_cost","单件非广告成本",{min:0}],["unit_ad_cost","单件广告成本",{min:0}],["ad_budget","广告预算",{min:0}],["fixed_cost","固定成本",{min:0}]];
    const vals = {}; for (const [k,l,o] of numeric) { const r = formNum(form, k, l, o); if (!r.ok) return fail(r.error); vals[k] = r.value; }
    const tm = parsePctFraction(form, "target_margin_pct", "目标利润率(%)", null), fee = parsePctFraction(form, "fee_pct", "平台费率(%)", cv ? Number(cv.referral_fee_rate || 0.15) : 0.15);
    if (!tm.ok) return fail(tm.error); if (!fee.ok) return fail(fee.error);
    if (vals.min_price != null && vals.max_price != null && vals.min_price > vals.max_price) return fail("最低允许价不能高于最高允许价。");
    const cycleDays = vals.cycle_days ?? Math.max(1, Math.round((Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000) + 1);
    const logicalId = basePlan ? basePlan.logical_id : ppUid();
    const sameLogic = await allRows(db, `SELECT version FROM pp_price_plans WHERE ${PP_SCOPE_SQL} AND logical_id=? ORDER BY version DESC`, ...ppScopeArgs(owner, scope), logicalId);
    const version = (Number(sameLogic[0]?.version) || 0) + 1;
    const id = ppUid();
    const unitCostDefault = vals.unit_cost ?? (cv ? Number(cv.cogs_unit || 0) + Number(cv.fulfillment_fee || 0) + Number(cv.other_unit_cost || 0) : null);
    await ppInsert(db, "pp_price_plans", {id, ...ppScopeCols(owner, scope), logical_id:logicalId, version, name, plan_type:type, status:"draft", current_step:2, objective:ppTrim(form, "objective", 1500), start_date:start, end_date:end, cycle_days:cycleDays, target_price:vals.target_price ?? basePlan?.target_price ?? own.price, target_units:vals.target_units ?? basePlan?.target_units, target_profit:vals.target_profit ?? basePlan?.target_profit, target_margin:tm.value ?? basePlan?.target_margin, min_price:vals.min_price ?? basePlan?.min_price, max_price:vals.max_price ?? basePlan?.max_price, fee_rate:fee.value, unit_cost:unitCostDefault, unit_ad_cost:vals.unit_ad_cost ?? metrics.unitAdCost ?? basePlan?.unit_ad_cost, ad_budget:vals.ad_budget ?? metrics.A ?? basePlan?.ad_budget, fixed_cost:vals.fixed_cost ?? (cv ? Number(cv.fixed_cost || 0) : 0), constraints_json:JSON.stringify({promo_constraint:ppTrim(form,"promo_constraint",500), inventory_constraint:ppTrim(form,"inventory_constraint",500), risk_note:ppTrim(form,"risk_note",500), priority:ppTrim(form,"priority",80)}), data_snapshot_json:"{}", base_price:own.price, base_units:metrics.units, base_contribution:metrics.contribution, scenarios_json:"[]", recommended_key:"", selected_key:"", selected_scenario_json:"{}", impact_json:"{}", alert_id:ppTrim(form,"alert_id",80), model_provider:"", model_id:"", prompt_question:ppTrim(form,"prompt_question",1500)});
    return ok({ptab:"plans", p6_panel:"plan", pid:id, step:"2", saved:"plan_created"});
  }

  if (["plan_fetch", "plan_analyze", "plan_select", "plan_build_items", "plan_submit", "plan_review", "plan_new_version", "external_execute"].includes(action)) {
    const id = ppTrim(form, "id", 80) || ppTrim(form, "plan_id", 80);
    const plan = await scopedRow(db, "pp_price_plans", owner, scope, id);
    if (!plan) return fail("价格计划不存在或不在当前授权范围。", {ptab:"plans", p6_panel:"plans"});
    const pPanel = {ptab:"plans", p6_panel:"plan", pid:id, step:String(plan.current_step || 1)};

    if (action === "external_execute") return fail("未授予外部改价/活动/广告写入权限，不能执行外部操作；系统已保留待执行任务与审计记录。", pPanel);

    if (action === "plan_fetch") {
      const data = await loadPpData(db, owner, scope, period);
      const rows = enrichDailyRows(data, period), metrics = aggregateProfit(rows), own = ownPriceInfo(data, period), comp = competitorPricing(data, period, own.caliber || "sale"), cv = activeCostVersion(data.costVersions, period.end);
      const snapshot = {fetched_at:new Date().toISOString(), period:{start:period.start,end:period.end}, product:{asin:product?.asin||scope.asin,sku:product?.sku||scope.sku,store_id:product?.storeId||scope.storeId}, own_price:own, competitors:{active:comp.activeCount,valid:comp.valid.length,average:comp.average,min:comp.min,max:comp.max,coverage:comp.coverage}, daily_rows:rows.length, profit:{R:metrics.R,C:metrics.C,A:metrics.A,contribution:metrics.contribution,contribution_rate:metrics.contributionRate,units:metrics.units,orders:metrics.orders,conversion:metrics.conversion,cpa:metrics.cpa}, cost_version:cv ? {id:cv.id,version:cv.version,effective_date:cv.effective_date,cogs_unit:cv.cogs_unit,fulfillment_fee:cv.fulfillment_fee,referral_fee_rate:cv.referral_fee_rate,other_unit_cost:cv.other_unit_cost,fixed_cost:cv.fixed_cost} : null, activities:(data.activities||[]).map(a=>({id:a.id,name:a.name,status:a.eligibility_status,submitted_price:a.submitted_price,actual_price:a.actual_price})), ref_plans:(data.refPlans||[]).map(p=>({id:p.id,name:p.name,reference_amount:p.reference_amount,min_price:p.min_price,max_price:p.max_price})), p03_active_plan:(data.p03Plans||[]).find(p=>p.status==="active")?.name||"", p05:{campaigns:(data.p05Campaigns||[]).length,placements:(data.p05Placements||[]).length,ranks:(data.p05Ranks||[]).length}, p10_connected:false, p07_connected:false, gaps:["P10 知识库未接入，规则阈值待配置","P07 库存接口未接入，库存基于本页日报录入","外部改价/活动/广告写入权限未授予"]};
      await ppUpdate(db, "pp_price_plans", id, owner, {data_snapshot_json:JSON.stringify(snapshot), current_step:Math.max(3, Number(plan.current_step)||1), updated_at:Math.floor(Date.now()/1000)});
      return ok({...pPanel, step:"3", saved:"plan_fetched"});
    }

    if (action === "plan_analyze") {
      const model = ppTrim(form, "model", 120);
      const issue = modelIssue(modelRows, model); if (issue) return fail(issue, {...pPanel, step:"3"});
      if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", {...pPanel, step:"3"});
      const snapshot = parseJson(plan.data_snapshot_json, {});
      if (!snapshot.fetched_at) return fail("请先在第 2 步获取数据与知识快照，再进行推演。", {...pPanel, step:"2"});
      const chosenModel = model || modelRows[0].model;
      const pInput = {price:plan.target_price, feeRate:plan.fee_rate, unitCost:plan.unit_cost, units:plan.target_units, adBudget:plan.ad_budget, unitAdCost:plan.unit_ad_cost, fixedCost:plan.fixed_cost, targetMargin:plan.target_margin};
      const forward = calcForward(pInput);
      const reverse = calcReverse({price:plan.target_price, feeRate:plan.fee_rate, unitCost:plan.unit_cost, targetProfit:plan.target_profit ?? 0, baseUnits:plan.base_units, fixedCost:plan.fixed_cost, cpc:null, cvr:null, unitAdCost:plan.unit_ad_cost, adBudget:plan.ad_budget, targetMargin:plan.target_margin});
      const context = {plan:{name:plan.name,plan_type:plan.plan_type,objective:plan.objective,start_date:plan.start_date,end_date:plan.end_date,cycle_days:plan.cycle_days,target_price:plan.target_price,target_units:plan.target_units,target_profit:plan.target_profit,target_margin:plan.target_margin,min_price:plan.min_price,max_price:plan.max_price,fee_rate:plan.fee_rate,unit_cost:plan.unit_cost,unit_ad_cost:plan.unit_ad_cost,ad_budget:plan.ad_budget,fixed_cost:plan.fixed_cost,constraints:parseJson(plan.constraints_json,{}),base_price:plan.base_price,base_units:plan.base_units,base_contribution:plan.base_contribution}, forward, reverse, snapshot, question:ppTrim(form,"question",1000)||plan.prompt_question||"请生成价格与广告组合候选情景"};
      const started = Date.now(); let result;
      try { result = await callModel({prompt:buildPlanPrompt(context), model:chosenModel, maxTokens:5000}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
      const latencyMs = Date.now() - started, provider = result?.provider || "", modelId = result?.model || chosenModel;
      if (!result || !result.ok) {
        const message = result?.error || "模型调用失败，请稍后重试。";
        await ppRecordAiRun(db, owner, scope, {reportType:"plan_scenarios", planId:id, provider, modelId, status:"error", error:message, promptSummary:`P06 价格计划推演 ${plan.name}`, input:context, latencyMs});
        return fail(`模型调用失败：${message}`, {...pPanel, step:"3"});
      }
      const norm = normalizePlanScenarios(result.data);
      if (!isValidPlanScenarios(result.data, norm)) {
        const message = "模型返回缺少结构化候选情景，未生成占位方案。";
        await ppRecordAiRun(db, owner, scope, {reportType:"plan_scenarios", planId:id, provider, modelId, status:"error", error:message, promptSummary:"P06 价格计划结构校验失败", input:context, output:result.data||{}, latencyMs});
        return fail(message, {...pPanel, step:"3"});
      }
      const enriched = norm.scenarios.map(s => {
        const price = s.price ?? plan.target_price, units = s.units ?? plan.target_units;
        const adBudget = s.ad_budget ?? plan.ad_budget;
        const unitAdCost = s.unit_ad_cost ?? (adBudget != null && units ? adBudget / units : plan.unit_ad_cost);
        const calc = calcForward({price, feeRate:plan.fee_rate, unitCost:plan.unit_cost, units, adBudget, unitAdCost, fixedCost:plan.fixed_cost, targetMargin:s.target_margin ?? plan.target_margin});
        return {...s, effective_price:price, effective_units:units, effective_ad_budget:adBudget, effective_unit_ad_cost:unitAdCost, computed:{unit_contribution:round4(calc.unitContribution), cycle_contribution:round2(calc.cycleContribution), fixed_model_cycle_contribution:round2(calc.fixedModelCycleContribution), unit_margin_rate:round4(calc.unitMarginRate), breakeven_price:round2(calc.breakevenPrice), target_price:round2(calc.targetPrice), max_unit_ad_cost:round2(calc.maxUnitAdCost), feasible:calc.feasible, notes:calc.notes}};
      });
      const scenarioData = {...norm, scenarios:enriched};
      const reportId = ppUid();
      await ppInsert(db, "pp_ai_reports", {id:reportId, ...ppScopeCols(owner, scope), report_type:"plan_scenarios", plan_id:id, period_start:period.start, period_end:period.end, question:context.question, status:"success", provider, model_id:modelId, input_json:JSON.stringify(context).slice(0,60000), report_json:JSON.stringify(scenarioData).slice(0,90000), data_basis_json:JSON.stringify([{source:"P06 计划数据快照", fetched_at:snapshot.fetched_at}]), data_gaps_json:JSON.stringify(scenarioData.data_gaps||[]), knowledge_json:JSON.stringify({p10_connected:false}), error:"", task_id:"", created_by:"管理员"});
      await ppUpdate(db, "pp_price_plans", id, owner, {scenarios_json:JSON.stringify(scenarioData.scenarios), recommended_key:scenarioData.recommended_key, selected_key:"", selected_scenario_json:"{}", model_provider:provider, model_id:modelId, prompt_question:context.question, current_step:4, status:"draft", updated_at:Math.floor(Date.now()/1000)});
      await ppRecordAiRun(db, owner, scope, {reportType:"plan_scenarios", reportId, planId:id, provider, modelId, status:"success", promptSummary:`P06 价格计划推演 ${plan.name}`, input:context, output:scenarioData, latencyMs});
      return ok({...pPanel, step:"4", saved:"plan_analyzed"});
    }

    if (action === "plan_select") {
      const key = ppTrim(form, "scenario_key", 80) || ppTrim(form, "selected_key", 80);
      const scenarios = parseJson(plan.scenarios_json, []);
      const selected = scenarios.find(s => s.key === key);
      if (!selected) return fail("所选情景不存在，请重新选择。", {...pPanel, step:"4"});
      const selectedPrice = selected.effective_price ?? selected.price ?? plan.target_price;
      if (plan.min_price != null && selectedPrice != null && selectedPrice < plan.min_price) return fail("所选价格低于最低允许价约束。", {...pPanel, step:"4"});
      if (plan.max_price != null && selectedPrice != null && selectedPrice > plan.max_price) return fail("所选价格高于最高允许价约束。", {...pPanel, step:"4"});
      const calc = calcForward({price:selectedPrice, feeRate:plan.fee_rate, unitCost:plan.unit_cost, units:selected.effective_units ?? selected.units ?? plan.target_units, adBudget:selected.effective_ad_budget ?? selected.ad_budget ?? plan.ad_budget, unitAdCost:selected.effective_unit_ad_cost ?? selected.unit_ad_cost ?? plan.unit_ad_cost, fixedCost:plan.fixed_cost, targetMargin:selected.target_margin ?? plan.target_margin});
      const impact = {
        selected_key:selected.key, selected_name:selected.name,
        baseline:{price:plan.base_price, units:plan.base_units, contribution:plan.base_contribution, margin_rate:plan.base_price && plan.base_contribution != null && plan.base_units ? round4(plan.base_contribution / (plan.base_price * plan.base_units)) : null},
        selected:{price:selectedPrice, units:selected.effective_units ?? selected.units, ad_budget:selected.effective_ad_budget ?? selected.ad_budget, unit_ad_cost:selected.effective_unit_ad_cost ?? selected.unit_ad_cost, unit_contribution:round4(calc.unitContribution), contribution:round2(calc.cycleContribution), margin_rate:round4(calc.unitMarginRate), breakeven_price:round2(calc.breakevenPrice), target_price:round2(calc.targetPrice), max_unit_ad_cost:round2(calc.maxUnitAdCost)},
        deltas:{price:plan.base_price != null && selectedPrice != null ? round2(selectedPrice - plan.base_price) : null, price_pct:plan.base_price ? round4((selectedPrice - plan.base_price) / plan.base_price) : null, contribution:plan.base_contribution != null && calc.cycleContribution != null ? round2(calc.cycleContribution - plan.base_contribution) : null, units:plan.base_units != null && (selected.effective_units ?? selected.units) != null ? Number(selected.effective_units ?? selected.units) - Number(plan.base_units) : null},
        certainty:{price_floor_check:plan.min_price == null || selectedPrice >= plan.min_price, margin_feasible:calc.feasible, cost_basis:plan.unit_cost, fee_rate:plan.fee_rate, formula:"u=P(1-f)-c-a；周期贡献=Q×u-F"},
        predictions:[...(selected.forecast ? [selected.forecast] : []), {metric:"销量/排名", horizon:`${plan.cycle_days}天`, scenario:selected.name, direction:"不确定", range_text:"待验证", rationale:selected.impact_note || "基于假设，不承诺销量或排名"}],
        affected:{p03_plan:parseJson(plan.data_snapshot_json, {}).p03_active_plan || "无", p05_campaigns:parseJson(plan.data_snapshot_json, {}).p05?.campaigns || 0, reference_price:plan.target_price, activity_eligibility:"需按最新活动规则复核"},
        gaps:["P10 知识库未接入，活动资格/排名预测待核实","P07 库存接口未接入，需人工确认库存与补货","外部改价/广告写入权限未授予"],
        assumptions:selected.assumptions || [], risks:selected.risks || []
      };
      await ppUpdate(db, "pp_price_plans", id, owner, {selected_key:selected.key, selected_scenario_json:JSON.stringify({...selected, calc}), impact_json:JSON.stringify(impact), current_step:5, updated_at:Math.floor(Date.now()/1000)});
      return ok({...pPanel, step:"5", saved:"plan_selected"});
    }

    if (action === "plan_build_items") {
      const selected = parseJson(plan.selected_scenario_json, {});
      if (!plan.selected_key || !selected.key) return fail("请先在第 4 步选择候选情景。", {...pPanel, step:"4"});
      const existingItems = (await allRows(db, `SELECT * FROM pp_price_plan_items WHERE ${PP_SCOPE_SQL} AND plan_id=? AND status!='superseded'`, ...ppScopeArgs(owner, scope), id));
      if (existingItems.length) return ok({...pPanel, step:"6", saved:"plan_items_exist"});
      const impact = parseJson(plan.impact_json, {});
      const sel = selected.calc || {}; const selPrice = selected.effective_price ?? selected.price ?? plan.target_price;
      const refRec = (await allRows(db, `SELECT * FROM pp_price_records WHERE ${PP_SCOPE_SQL} AND price_type='reference' AND status='active' ORDER BY effective_date DESC LIMIT 1`, ...ppScopeArgs(owner, scope)))[0] || null;
      const items = [
        {item_type:"price_change", object_type:"price", object_label:PRICE_TYPE_LABELS.actual, field:"actual_price", old_value:plan.base_price != null ? String(plan.base_price) : "", new_value:selPrice != null ? String(selPrice) : "", unit:"USD", conditions:"需独立外部改价权限与对象校验；当前仅同步内部计划。", expected_impact:impact.deltas?.contribution != null ? `周期贡献预测差 ${impact.deltas.contribution}` : "待复核", risk:"实际市场反应与竞品变化不确定", prerequisites:"核实最新售价、库存、活动资格；外部执行需单独授权", review_condition:`计划结束 ${plan.end_date} 前按相同口径复核`, priority:1},
        {item_type:"reference_price", object_type:"price", object_label:PRICE_TYPE_LABELS.reference, field:"reference_price", old_value:refRec?.amount != null ? String(refRec.amount) : (plan.target_price != null ? String(plan.target_price) : ""), new_value:selPrice != null ? String(selPrice) : "", unit:"USD", conditions:"参考价类型独立管理，不覆盖其他价格类型。", expected_impact:"用于活动资格与价格锚点核对", risk:"参考价变更影响未来活动资格", prerequisites:"人工核实平台参考价规则", review_condition:"活动申报前复核", priority:2},
        {item_type:"ad_budget", object_type:"ad", object_label:"广告预算", field:"ad_budget", old_value:plan.ad_budget != null ? String(round2(plan.ad_budget)) : "", new_value:selected.effective_ad_budget != null ? String(round2(selected.effective_ad_budget)) : "", unit:"USD", conditions:"广告投入仅同步内部计划；外部广告变更需独立授权。", expected_impact:sel.cycleContribution != null ? `固定费模型周期贡献 ${sel.fixedModelCycleContribution ?? "待验证"}` : "待验证", risk:"增加广告费与销量非线性", prerequisites:"核实 P05 广告归因与预算", review_condition:"第 7 天复核 CPC/CVR/CPA", priority:2},
        {item_type:"target_margin", object_type:"plan", object_label:"目标利润/贡献", field:"cycle_contribution", old_value:plan.base_contribution != null ? String(round2(plan.base_contribution)) : "", new_value:sel.cycleContribution != null ? String(sel.cycleContribution) : "", unit:"USD", conditions:`目标利润率 ${selected.target_margin ?? plan.target_margin ?? "—"}`, expected_impact:selected.expected_sales_profit || "预测，待验证", risk:selected.risks?.join("；") || "预测不确定性", prerequisites:"成本版本有效", review_condition:`${plan.end_date} 效果复核`, priority:2},
        {item_type:"external_permission", object_type:"permission", object_label:"外部执行授权边界", field:"external_write", old_value:"未授权", new_value:"需独立授权后执行", unit:"", conditions:"当前无外部改价/活动/广告写入权限。", expected_impact:"批准内部计划后生成待执行任务；不代表外部价格已改变", risk:"误认为已改价", prerequisites:"独立明确授权、接口能力与对象当前值校验", review_condition:"外部执行前后验证并留痕", priority:2},
        {item_type:"review", object_type:"plan", object_label:"效果复核", field:"review_date", old_value:"", new_value:plan.end_date, unit:"", conditions:"观察期结束且归因成熟", expected_impact:"对比价格/销量/CVR/CPA/排名/贡献/活动/库存", risk:"同期其他因素干扰", prerequisites:"录入实际经营日报与操作证据", review_condition:"W27 复核并说明其他因素", priority:2}
      ];
      for (const t of (selected.tasks || [])) items.push({item_type:"task", object_type:"task", object_label:t.title || "执行任务", field:"task", old_value:"", new_value:t.description || t.title || "", unit:"", conditions:"人工执行并留痕", expected_impact:"待验证", risk:selected.risks?.join("；") || "", prerequisites:"人工核实", review_condition:`${plan.end_date} 前验收`, priority:t.priority === "high" ? 1 : t.priority === "low" ? 3 : 2});
      let order = 1;
      for (const item of items) await ppInsert(db, "pp_price_plan_items", {id:ppUid(), ...ppScopeCols(owner, scope), plan_id:id, ...item, status:"pending", sort_order:order++});
      const impact2 = {...impact, items_summary:{count:items.length, price_change:{old:plan.base_price,new:selPrice}, ad_budget:{old:plan.ad_budget,new:selected.effective_ad_budget}}};
      await ppUpdate(db, "pp_price_plans", id, owner, {impact_json:JSON.stringify(impact2), current_step:6, updated_at:Math.floor(Date.now()/1000)});
      return ok({...pPanel, step:"6", saved:"plan_items_built"});
    }

    if (action === "plan_submit") {
      if (plan.status !== "draft") return fail("仅草稿方案可提交审核。", {...pPanel, step:"6"});
      const items = await allRows(db, `SELECT * FROM pp_price_plan_items WHERE ${PP_SCOPE_SQL} AND plan_id=? AND status='pending'`, ...ppScopeArgs(owner, scope), id);
      if (!items.length) return fail("请先生成具体方案项与审核清单。", {...pPanel, step:"5"});
      const opinion = ppTrim(form, "opinion", 800);
      await ppUpdate(db, "pp_price_plans", id, owner, {status:"pending_review", submitted_at:Math.floor(Date.now()/1000), current_step:6, updated_at:Math.floor(Date.now()/1000)});
      await ppInsert(db, "pp_price_plan_reviews", {id:ppUid(), owner_id:owner, plan_id:id, decision:"submitted", opinion:opinion || "提交人工审核", reviewer:"管理员"});
      const existing = await oneRow(db, `SELECT * FROM pp_alerts WHERE ${PP_SCOPE_SQL} AND dedupe_key=?`, ...ppScopeArgs(owner, scope), "pending_plan:" + id);
      if (!existing) {
        await ppInsert(db, "pp_alerts", {id:ppUid(), ...ppScopeCols(owner, scope), alert_type:"pending_review", severity:"medium", status:"new", fact_status:"fact", title:`价格计划待审核：${plan.name}`, summary:`计划 v${plan.version} 等待人工审核，未批准不替换生效方案。`, observed_at:ppToday(), period_start:plan.start_date, period_end:plan.end_date, metric:"plan_status", rule_basis:"价格计划提交审核", evidence_json:JSON.stringify({plan_id:id, version:plan.version}), dedupe_key:"pending_plan:" + id, plan_id:id});
      }
      return ok({...pPanel, step:"6", saved:"plan_submitted"});
    }

    if (action === "plan_review") {
      if (plan.status !== "pending_review") return fail("当前状态不可重复审核。", {...pPanel, step:"6"});
      const decision = ppTrim(form, "decision", 20), opinion = ppTrim(form, "opinion", 800);
      if (!["approve","reject"].includes(decision)) return fail("审核决定无效。", {...pPanel, step:"6"});
      if (decision === "reject" && !opinion) return fail("驳回时请填写审核意见。", {...pPanel, step:"6"});
      const now = Math.floor(Date.now()/1000);
      await ppInsert(db, "pp_price_plan_reviews", {id:ppUid(), owner_id:owner, plan_id:id, decision:decision === "approve" ? "approved" : "rejected", opinion:opinion || "审核通过", reviewer:"管理员"});
      if (decision === "reject") {
        await ppUpdate(db, "pp_price_plans", id, owner, {status:"rejected", reviewed_by:"管理员", reviewed_at:now, review_opinion:opinion, updated_at:now});
        await ppInsert(db, "pp_price_plan_reviews", {id:ppUid(), owner_id:owner, plan_id:id, decision:"note", opinion:"驳回后保持原有效方案；可修改后重新提交。", reviewer:"系统"});
        return ok({...pPanel, step:"6", saved:"plan_rejected"});
      }
      // preserve prior approved versions as history; never delete actual history/tasks
      const prior = await allRows(db, `SELECT * FROM pp_price_plans WHERE ${PP_SCOPE_SQL} AND logical_id=? AND id!=? AND status='approved'`, ...ppScopeArgs(owner, scope), plan.logical_id, id);
      for (const old of prior) await ppUpdate(db, "pp_price_plans", old.id, owner, {status:"archived", archived_at:now, updated_at:now});
      await ppUpdate(db, "pp_price_plans", id, owner, {status:"approved", activated_at:now, reviewed_by:"管理员", reviewed_at:now, review_opinion:opinion || "审核通过", current_step:6, updated_at:now});
      const items = await allRows(db, `SELECT * FROM pp_price_plan_items WHERE ${PP_SCOPE_SQL} AND plan_id=? ORDER BY sort_order`, ...ppScopeArgs(owner, scope), id);
      for (const item of items) await ppUpdate(db, "pp_price_plan_items", item.id, owner, {status:"approved"});
      const selected = parseJson(plan.selected_scenario_json, {});
      const selPrice = selected.effective_price ?? selected.price ?? plan.target_price;
      // sync internal planned price record idempotently (per plan id)
      if (selPrice != null) {
        const existingRecord = await oneRow(db, `SELECT * FROM pp_price_records WHERE ${PP_SCOPE_SQL} AND price_type='planned' AND note=?`, ...ppScopeArgs(owner, scope), `计划同步：${id}`);
        if (!existingRecord) {
          for (const old of (await allRows(db, `SELECT * FROM pp_price_records WHERE ${PP_SCOPE_SQL} AND price_type='planned' AND status='active'`, ...ppScopeArgs(owner, scope)))) await ppUpdate(db, "pp_price_records", old.id, owner, {status:"archived"});
          const rid = ppUid();
          await ppInsert(db, "pp_price_records", {id:rid, ...ppScopeCols(owner, scope), price_type:"planned", caliber:"sale", amount:Number(selPrice), currency:"USD", effective_date:plan.start_date, period_start:plan.start_date, period_end:plan.end_date, source:`P06 价格计划 v${plan.version}`, evidence:`plan:${id}`, note:`计划同步：${id}`, status:"active", p03_plan_id:"", supersedes_id:""});
          await ppRecordHistory(db, owner, scope, {priceType:"planned", recordId:rid, action:"plan_approved", oldValue:plan.base_price ?? "—", newValue:selPrice, reason:`价格计划 ${plan.name} 批准生效`});
        }
      }
      // idempotent 09 tasks + links
      const linkItems = items.filter(i => ["price_change","reference_price","ad_budget","target_margin","external_permission","task","review"].includes(i.item_type));
      let taskCount = 0;
      for (const item of linkItems) {
        const taskId = `ppp-${id.replace(/-/g,"").slice(0,10)}-${item.id.replace(/-/g,"").slice(0,10)}`;
        const relation = ["price_change","ad_budget","external_permission"].includes(item.item_type) ? "external_pending" : item.item_type === "review" ? "review" : "execute";
        const title = item.item_type === "external_permission" ? `[P06] 确认外部执行独立授权：${plan.name}` : item.item_type === "price_change" ? `[P06] 外部改价待执行：${plan.name}` : item.item_type === "ad_budget" ? `[P06] 推广预算调整待执行：${plan.name}` : item.item_type === "review" ? `[P06] 价格计划效果复核：${plan.name}` : `[P06] ${item.object_label || item.item_type}`;
        const instructions = `计划：${plan.name}（v${plan.version}，${plan.start_date} 至 ${plan.end_date}）\n事项：${item.object_label || item.field}\n原值：${item.old_value || "—"}\n新值：${item.new_value || "—"}\n条件：${item.conditions || "人工核实"}\n预期：${item.expected_impact || "待验证"}\n风险：${item.risk || "—"}\n\n${relation === "external_pending" ? "外部改价/活动/广告写入需真实工具能力及独立明确授权；当前仅生成待执行任务，系统未执行外部写入。" : "内部任务，请人工核实并记录实际执行证据。"}`;
        const created = await ppCreateTask(db, owner, scope, product, customerName, {id:taskId, title:title.slice(0,220), instructions, priority:item.priority || 2, plannedDay:item.item_type === "review" ? plan.end_date : plan.start_date, analysis:{source:"P06", plan_id:id, item_id:item.id, relation}});
        const existingLink = await oneRow(db, "SELECT * FROM pp_price_plan_task_links WHERE owner_id=? AND plan_id=? AND item_id=? AND task_id=?", owner, id, item.id, taskId);
        if (!existingLink) await ppInsert(db, "pp_price_plan_task_links", {id:ppUid(), owner_id:owner, plan_id:id, item_id:item.id, task_id:taskId, relation, status:"active"});
        else await runDb(db, "UPDATE pp_price_plan_task_links SET status='active', relation=? WHERE id=?", relation, existingLink.id);
        taskCount++;
      }
      const impact = parseJson(plan.impact_json, {});
      impact.internal_sync = {synced_at:new Date().toISOString(), planned_price:selPrice, promotion_plan:`由 P06 计划 v${plan.version} 同步内部推广预算约束 ${selected.effective_ad_budget ?? plan.ad_budget ?? "—"} USD；外部广告/活动写入待独立授权`, task_count:taskCount, external_executed:false};
      await ppUpdate(db, "pp_price_plans", id, owner, {impact_json:JSON.stringify(impact)});
      const pendingAlert = await oneRow(db, `SELECT * FROM pp_alerts WHERE ${PP_SCOPE_SQL} AND dedupe_key=?`, ...ppScopeArgs(owner, scope), "pending_plan:" + id);
      if (pendingAlert) { await ppUpdate(db, "pp_alerts", pendingAlert.id, owner, {status:"resolved", resolution:"计划已审核通过", updated_at:now}); await ppInsert(db, "pp_alert_events", {id:ppUid(), owner_id:owner, alert_id:pendingAlert.id, event_type:"resolved", note:"价格计划审核通过，保留历史版本", actor:"管理员"}); }
      return ok({...pPanel, step:"6", saved:"plan_approved"});
    }

    if (action === "plan_new_version") {
      const copies = await allRows(db, `SELECT * FROM pp_price_plans WHERE ${PP_SCOPE_SQL} AND logical_id=? ORDER BY version DESC`, ...ppScopeArgs(owner, scope), plan.logical_id);
      const id2 = ppUid(), version = (Number(copies[0]?.version) || 0) + 1;
      await ppInsert(db, "pp_price_plans", {id:id2, ...ppScopeCols(owner, scope), logical_id:plan.logical_id, version, name:`${plan.name} · 优化候选`.slice(0,180), plan_type:"optimization", status:"draft", current_step:2, objective:plan.objective, start_date:plan.start_date, end_date:plan.end_date, cycle_days:plan.cycle_days, target_price:plan.target_price, target_units:plan.target_units, target_profit:plan.target_profit, target_margin:plan.target_margin, min_price:plan.min_price, max_price:plan.max_price, fee_rate:plan.fee_rate, unit_cost:plan.unit_cost, unit_ad_cost:plan.unit_ad_cost, ad_budget:plan.ad_budget, fixed_cost:plan.fixed_cost, constraints_json:plan.constraints_json, data_snapshot_json:"{}", base_price:plan.base_price, base_units:plan.base_units, base_contribution:plan.base_contribution, scenarios_json:"[]", recommended_key:"", selected_key:"", selected_scenario_json:"{}", impact_json:"{}", alert_id:"", model_provider:"", model_id:"", prompt_question:plan.prompt_question});
      return ok({ptab:"plans", p6_panel:"plan", pid:id2, step:"2", saved:"plan_version_created"});
    }
  }

  return fail("不支持的 P06 操作类型。");
}
