import {allRows, oneRow, runDb, parseJson, isDateStr, fmtNum, fmtCurrency, fmtPct} from "./keywords_core.mjs";
import {
  IV_SCOPE_SQL, ivScopeArgs, ivScopeCols, ivUid, ivToday, ivInsert, ivUpdate, ivRecordAiRun, ivCreateTask,
  normalizeIvPeriod, ivPeriodParams, ivNumber, ivTrim, ivAddDays, ivDates, ivRound2, ivRound4,
  loadIvData, buildInventoryModel, latestStockSummary, salesStats, pickSalesWindow, baseSellableDays,
  activeParams, effectiveSafety, futureSupplySummary, buildDemand, simulateInventory, calcReplenishment,
  inverseTimeline, transportComparison, ageSummary, shipmentsSummary, shipmentRollup, unitContributionFromP06,
  IV_ALERT_TYPE_LABELS, IV_ALERT_STATUS_LABELS, IV_PLAN_STATUS_LABELS, IV_EXEC_LABELS, IV_SHIPMENT_STATUS_LABELS,
  IV_SUPPLY_STATUS_LABELS, IV_SUPPLY_SOURCE_LABELS, IV_TRANSPORT_LABELS, IV_PLAN_TYPE_LABELS, IV_FORECAST_TYPE_LABELS
} from "./inventory_core.mjs";
import {buildInventoryAnalysisPrompt, normalizeInventoryReport, isValidInventoryReport, buildPlanPrompt, normalizePlanScenarios, isValidPlanScenarios} from "./inventory_ai.mjs";

const scoped = (id, extra = "") => `${IV_SCOPE_SQL}${extra}`;
async function scopedRow(db, table, owner, scope, id) {
  if (!id) return null;
  return await oneRow(db, `SELECT * FROM ${table} WHERE id=? AND ${IV_SCOPE_SQL}`, id, ...ivScopeArgs(owner, scope));
}
function modelIssue(modelRows, model) {
  if (!Array.isArray(modelRows) || !modelRows.length) return "尚未配置已验证 AI 模型，请先在「AI 与集成」完成模型连接与验证。";
  if (model && !modelRows.some(r => r.model === model)) return "所选模型不在当前已验证模型列表中。";
  return "";
}
function firstError(checks) { return checks.find(c => !c.ok)?.error || ""; }
function dateOrEmpty(form, name, label) {
  const v = ivTrim(form, name, 10);
  if (!v) return {ok:true, value:""};
  return isDateStr(v) ? {ok:true, value:v} : {ok:false, error:`${label}日期格式无效。`};
}
const checked = (form, name) => ["1","true","on","yes"].includes(String(form?.get?.(name) ?? "").toLowerCase());

export async function scanAlerts(db, owner, scope, period) {
  const data = await loadIvData(db, owner, scope, period);
  const model = buildInventoryModel(data, period);
  const today = ivToday();
  let created = 0, updated = 0;
  const upsert = async input => {
    const existing = await oneRow(db, `SELECT * FROM iv_alerts WHERE ${IV_SCOPE_SQL} AND dedupe_key=?`, ...ivScopeArgs(owner, scope), input.dedupe_key);
    if (existing) {
      if (existing.status === "resolved" || existing.status === "ignored") return;
      if (existing.status === "observing" && existing.observe_until && existing.observe_until >= period.start) return;
      await ivUpdate(db, "iv_alerts", existing.id, owner, {
        severity:input.severity || "medium", fact_status:input.fact_status || "fact", title:input.title, summary:input.summary || "",
        observed_at:input.observed_at || today, period_start:input.period_start || period.start, period_end:input.period_end || period.end,
        metric:input.metric || "", old_value:input.old_value ?? null, new_value:input.new_value ?? null, change_abs:input.change_abs ?? null, change_pct:input.change_pct ?? null,
        impact:input.impact || "", suggestion:input.suggestion || "", rule_basis:input.rule_basis || "P07 库存与货件基础校验 v1（知识阈值未配置）",
        risk_date:input.risk_date || "", evidence_json:JSON.stringify(input.evidence || {}), forecast_version_id:input.forecast_version_id || model.activeForecastVersionId || "",
        dedupe_key:input.dedupe_key, updated_at:Math.floor(Date.now() / 1000), ...(existing.status === "observing" ? {status:"new"} : {})
      });
      await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:existing.id, event_type:"updated", note:"重算后事实更新", actor:"系统"});
      updated++; return;
    }
    const id = ivUid();
    await ivInsert(db, "iv_alerts", {
      id, ...ivScopeCols(owner, scope), alert_type:input.alert_type, severity:input.severity || "medium", status:"new", fact_status:input.fact_status || "fact",
      title:input.title, summary:input.summary || "", observed_at:input.observed_at || today, period_start:input.period_start || period.start, period_end:input.period_end || period.end,
      metric:input.metric || "", old_value:input.old_value ?? null, new_value:input.new_value ?? null, change_abs:input.change_abs ?? null, change_pct:input.change_pct ?? null,
      impact:input.impact || "", suggestion:input.suggestion || "", rule_basis:input.rule_basis || "P07 库存与货件基础校验 v1（知识阈值未配置）",
      risk_date:input.risk_date || "", evidence_json:JSON.stringify(input.evidence || {}), dedupe_key:input.dedupe_key,
      observe_until:input.observe_until || "", review_condition:input.review_condition || "", resolution:"", task_id:"", plan_id:input.plan_id || "",
      forecast_version_id:input.forecast_version_id || model.activeForecastVersionId || ""
    });
    await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:id, event_type:"created", note:input.rule_basis || "系统校验生成", actor:"系统"});
    created++;
  };
  const wSel = model.selectedSales;
  if (!model.stock.hasStock) await upsert({alert_type:"data_quality", severity:"high", dedupe_key:"missing_stock_snapshot", title:"缺少 FBA 可售库存快照，无法做逐日库存判断", summary:model.stock.message, metric:"fulfillable_stock", suggestion:"请接入/录入包含 FBA 可售、预留、不可售、在途字段的真实库存快照，缺失不按 0 处理。", evidence:{period:period.start + "~" + period.end}});
  if (model.stock.hasStock && !wSel.hasSales) await upsert({alert_type:"data_quality", severity:"medium", dedupe_key:"missing_daily_sales:" + wSel.end, title:"缺少最近完整业务日销量，无法计算基础可售天数", summary:`截至 ${wSel.end} 的近 ${wSel.days} 日窗口无销量记录（覆盖 ${wSel.coverage}），不推断为无限可售。`, metric:"sales_coverage", suggestion:"补录完整业务日销量、缺货标记、来源与时区说明。", evidence:{window_start:wSel.start, window_end:wSel.end}});
  if (model.stock.hasStock && model.stock.fulfillable !== null && model.stock.fulfillable <= 0) await upsert({alert_type:"stockout_risk", severity:"high", dedupe_key:"stock_exhausted_now:" + model.stock.snapshotDate, title:"当前 FBA 可售库存已耗尽", summary:`最新快照 ${model.stock.snapshotDate} 的 FBA 可售为 0；零库存显示当前耗尽，不代表可无限等待。`, metric:"fulfillable_stock", new_value:0, risk_date:period.start, impact:"当前无法形成 FBA 新销售。", suggestion:"核实在途/接收/可调库存并启动补货候选，所有外部采购/货件需独立授权。", evidence:{snapshot:model.stock.snapshotDate, rows:model.stock.warehouses}});
  const sim = model.baseSimulation;
  if (sim.simulatable && sim.firstShortage) {
    const fs = sim.firstShortage, dep = sim.firstDepletion, bs = sim.firstBelowSafety;
    await upsert({alert_type:"stockout_risk", severity:"high", dedupe_key:`stockout_forecast:${fs.date}:${fs.gap}`, title:`预计 ${fs.date} 出现需求缺口（${fs.gap} 件）`, summary:`逐日模拟：当前可售 ${model.stock.fulfillable}，安全库存 ${model.safety.known ? model.safety.qty : "缺失"}，现有有效供应 ${model.supplyFuture.total}，期内需求 ${model.demand.total ?? "缺失"}；${bs ? `首次低于安全库存 ${bs.date}` : "未低于安全"}，${dep ? `首次耗尽 ${dep.date}` : "未耗尽"}，首次缺口 ${fs.date} 余额 ${fs.balance}（累计净缺口 ${fs.gap} 件，非实际负库存），期末 ${sim.endBalance}。`, metric:"ending_balance", new_value:fs.balance, risk_date:fs.date, impact:"期中已发生缺口，即使期末总量充足也需检查中途断货风险。", suggestion:"运行补货计算与候选运输比较，确认最晚启动并人工审核。", evidence:{riskDates:sim.riskDates, endBalance:sim.endBalance, minBalance:sim.minBalance, maxDeficit:sim.maxDeficit, replenishmentQty:model.replenishment.available ? model.replenishment.rawQty : null}});
  } else if (sim.simulatable && sim.firstBelowSafety) {
    const bs = sim.firstBelowSafety;
    await upsert({alert_type:"stockout_risk", severity:"medium", dedupe_key:`below_safety:${bs.date}:${bs.balance}`, title:`预计 ${bs.date} 低于安全库存（${bs.balance} 件）`, summary:`当前可售 ${model.stock.fulfillable}，安全库存 ${model.safety.qty}；期内最低 ${sim.minBalance.value}，期末 ${sim.endBalance}。尚未出现负余额缺口，但已低于安全线。`, metric:"safety_gap", new_value:bs.balance, risk_date:bs.date, impact:"缓冲不足，供应波动时可能断货。", suggestion:"核实安全库存参数并对比补货候选。", evidence:{riskDates:sim.riskDates, minBalance:sim.minBalance}});
  }
  if (model.stock.hasStock && !model.safety.known && model.demand?.total !== null) await upsert({alert_type:"data_quality", severity:"medium", dedupe_key:"missing_safety_params", title:"缺少有效安全库存参数，补货量暂不可计算", summary:model.safety.note || "请先配置安全库存参数。", metric:"safety_qty", suggestion:"在 W06 参数抽屉保存并生效安全库存、供应周期、MOQ/箱规与其他约束。", evidence:{period:period.start + "~" + period.end}});
  if (model.supplyFuture.unconfirmed.length) {
    const qty = model.supplyFuture.unconfirmed.reduce((a, b) => a + Number(b.qty || 0), 0);
    await upsert({alert_type:"data_quality", severity:"high", dedupe_key:"supply_unconfirmed:" + model.supplyFuture.unconfirmed.map(x => x.id).sort().join(","), title:`${model.supplyFuture.unconfirmed.length} 个供应批次缺少已核实预计可售日期（共 ${qty} 件）`, summary:"未确认预计可售日期的批次不进入逐日已确认供应，避免把签收、到港或计划采购误当作可售。", metric:"unconfirmed_supply", new_value:qty, impact:"供应曲线可能低估或推迟可售。", suggestion:"核实批次签收、接收与可售日期，或标记取消/已计入快照去重。", evidence:{batches:model.supplyFuture.unconfirmed}});
  }
  if (model.sales.windows[7].avg !== null && model.sales.windows[30].avg !== null && model.sales.windows[30].avg > 0) {
    const a7 = model.sales.windows[7].avg, a30 = model.sales.windows[30].avg, pct = (a7 - a30) / a30;
    if (Math.abs(pct) >= 0.3) await upsert({alert_type:"sales_deviation", severity:Math.abs(pct) >= 0.5 ? "high" : "medium", dedupe_key:`sales_deviation:${model.sales.windows[7].end}:${pct.toFixed(2)}`, title:`近7日有效日均${pct > 0 ? "高于" : "低于"}近30日 ${Math.abs(pct * 100).toFixed(1)}%`, summary:`7日日均 ${a7}（覆盖 ${model.sales.windows[7].coverage}，断货 ${model.sales.windows[7].stockoutDays} 天）；30日日均 ${a30}（覆盖 ${model.sales.windows[30].coverage}，断货 ${model.sales.windows[30].stockoutDays} 天）。`, metric:"avg_sales", old_value:a30, new_value:a7, change_pct:pct, impact:"需求偏差可能影响安全库存与补货启动。", suggestion:"核实活动、广告、价格、排名与断货影响，比较基础/计划预测版本。", evidence:{w7:model.sales.windows[7], w30:model.sales.windows[30]}});
  }
  if (wSel.stockoutSuppressed) await upsert({alert_type:"sales_deviation", severity:"low", dedupe_key:"stockout_suppressed:" + wSel.end, title:"销量窗口含缺货日，已标注断货抑制", summary:`近 ${wSel.days} 个完整业务日覆盖 ${wSel.coverage}，缺货日 ${wSel.stockoutDays} 天；有效日均按非缺货日 ${wSel.effectiveDays} 天计算为 ${wSel.avg}，需结合断货影响判断。`, metric:"stockout_suppressed", suggestion:"核实缺货区间与损失销量；不得把断货日简单当作真实零需求。", evidence:{window:wSel}});
  if (model.demand?.eventDays?.length && sim.simulatable) {
    const bad = (sim.timeline || []).filter(t => t.event && t.belowSafety);
    if (bad.length) await upsert({alert_type:"promo_expansion", severity:"high", dedupe_key:"promo_stock_risk:" + bad.map(x => x.date).join(","), title:`活动/扩量窗口存在 ${bad.length} 天低于安全库存或缺口`, summary:`事件窗口低于安全线日期：${bad.slice(0, 8).map(x => `${x.date}(${x.event}, 余额 ${x.ending})`).join("；")}${bad.length > 8 ? " 等" : ""}。`, metric:"event_day_balance", risk_date:bad[0].date, impact:"活动、广告扩量或价格计划期间可能断货。", suggestion:"核验活动/广告节奏，优先比较提前发运、分批或调整活动/广告候选，联动 P03–P06 复核。", evidence:{badDays:bad.slice(0, 15).map(x => ({date:x.date, event:x.event, ending:x.ending}))}});
  }
  if (model.timeline.configured && model.timeline.latestStartDate) {
    const q = model.replenishment.adjustedQty || model.replenishment.rawQty || 0;
    if (q > 0 && model.timeline.missed) await upsert({alert_type:"replenishment_due", severity:"high", dedupe_key:`replenishment_missed:${model.timeline.targetSellableDate}:${model.timeline.latestStartDate}`, title:`补货最晚启动日 ${model.timeline.latestStartDate} 已早于周期，常规周期来不及`, summary:`目标可售日 ${model.timeline.targetSellableDate}，总周期 ${model.timeline.totalLeadDays} 天（${model.timeline.serialFormula}），最晚采购确认 ${model.timeline.latestStartDate}，当前周期开始 ${period.start}；候选数量 ${q} 件。`, metric:"latest_start", risk_date:model.timeline.latestStartDate, impact:"按现有串行周期无法在目标日形成可售库存。", suggestion:"比较加急、分批或调拨方案，必要时调整目标日/活动/推广；须人工审核与独立授权。", evidence:{timeline:model.timeline, replenishment:model.replenishment.formula}});
    else if (q > 0 && model.timeline.latestStartDate <= ivAddDays(period.start, 3)) await upsert({alert_type:"replenishment_due", severity:"medium", dedupe_key:`replenishment_soon:${model.timeline.targetSellableDate}:${model.timeline.latestStartDate}`, title:`补货启动窗口临近：最晚 ${model.timeline.latestStartDate} 采购确认`, summary:`目标可售日 ${model.timeline.targetSellableDate}，总周期 ${model.timeline.totalLeadDays} 天，建议候选 ${q} 件。`, metric:"latest_start", risk_date:model.timeline.latestStartDate, suggestion:"核实约束并完成 W24 六步方案与人工复核。", evidence:{timeline:model.timeline}});
  }
  if (model.replenishment.available && model.replenishment.hardConflict) {
    const bad = model.replenishment.constraints.filter(c => !c.ok && c.hard);
    await upsert({alert_type:"data_quality", severity:"high", dedupe_key:"plan_constraints_conflict:" + bad.map(x => x.key).join(","), title:"补货候选存在未解决的约束冲突", summary:bad.map(x => x.detail).join("；"), metric:"constraints", impact:"不能强行批准，需调整数量/预算/交期或获得新的约束参数。", suggestion:"在 W24/W26 调整候选或补充真实约束后重新审核。", evidence:{constraints:model.replenishment.constraints, formula:model.replenishment.formula}});
  }
  if (model.age.hasData) {
    if (model.age.over90Qty > 0) await upsert({alert_type:"inventory_age", severity:model.age.over90Qty / Math.max(model.age.totalQty || 1, 1) > 0.1 ? "medium" : "low", dedupe_key:`age_over90:${model.age.over90Qty}:${model.age.over90Capital ?? "unknown"}`, title:`超过90天库龄 ${model.age.over90Qty} 件`, summary:`总库龄数量 ${model.age.totalQty}，超过90天 ${model.age.over90Qty} 件；按已知成本占用资金 ${model.age.over90Capital === null ? "缺失" : fmtCurrency(model.age.over90Capital)}（资金占用非当期经营费用，P06 已计成本不重复扣减）。`, metric:"over90_qty", new_value:model.age.over90Qty, impact:"存在积压与资金占用，需评估消化/促销/移除候选。", suggestion:"核对实际库龄与成本；比较消化周期和活动/广告消化能力，不直接计入经营费用。", evidence:{age:model.age}});
    if (model.age.digestDays !== null && model.age.digestDays > 180) await upsert({alert_type:"inventory_age", severity:"medium", dedupe_key:`slow_digest:${model.age.digestDays}`, title:`按有效日均消化库存约需 ${model.age.digestDays} 天`, summary:`有效库存 ${model.age.totalQty} ÷ 有效日均 ${model.selectedSales.avg} = ${model.age.digestDays} 天；${model.age.digestNote}。`, metric:"digest_days", new_value:model.age.digestDays, impact:"高库龄资金占用时间长。", suggestion:"核实需求与库龄，评估减少/延期未执行供应或制定消化候选。", evidence:{digestDays:model.age.digestDays, totalQty:model.age.totalQty, avg:model.selectedSales.avg}});
  }
  for (const s of model.shipments.rows) {
    const rt = s.totals;
    if (s.status === "delayed" || (s.expected_sellable_date && s.planned_sellable_date && s.expected_sellable_date > s.planned_sellable_date)) await upsert({alert_type:"shipment_delay", severity:"high", dedupe_key:`shipment_delay:${s.id}:${s.expected_sellable_date}`, title:`货件延误/上架延迟：${s.shipment_id}`, summary:`计划可售 ${s.planned_sellable_date || "未填"}，预计可售 ${s.expected_sellable_date || "未填"}，状态 ${IV_SHIPMENT_STATUS_LABELS[s.status] || s.status}${s.anomaly ? `；异常：${s.anomaly}` : ""}。`, metric:"expected_sellable_date", new_value:s.expected_sellable_date, risk_date:s.expected_sellable_date, impact:"未来可售供应可能推迟，逐日风险日期需重算。", suggestion:"核实物流节点、目的仓签收与 Amazon 接收进度；更新供应批次预计可售日并重算，不自动写物流。", evidence:{shipment_id:s.shipment_id, eta_start:s.eta_start, eta_end:s.eta_end, planned_sellable_date:s.planned_sellable_date, expected_sellable_date:s.expected_sellable_date, anomaly:s.anomaly}});
    if (Number(s.signed_qty || 0) > 0 && rt.pending_sellable_qty > 0) await upsert({alert_type:"shipment_delay", severity:"medium", dedupe_key:`signed_not_sellable:${s.id}:${rt.pending_sellable_qty}`, title:`货件已签收但仍有 ${rt.pending_sellable_qty} 件待转可售：${s.shipment_id}`, summary:`目的仓签收 ${s.signed_qty} 件，已接收 ${rt.received_qty}，已转可售 ${rt.sellable_qty}，待可售 ${rt.pending_sellable_qty}，未接收 ${rt.unreceived_qty}。签收≠可售，接收≠可售。`, metric:"pending_sellable", new_value:rt.pending_sellable_qty, impact:"签收数量不能直接进入当前可售或未来供应。", suggestion:"核实 Amazon 接收与上架差异，按已核实的可售日期更新剩余供应。", evidence:{totals:rt}});
    if (rt.unreceived_qty > 0 || rt.damage_qty > 0 || Math.abs(s.discrepancyQty || 0) > 0.001 || s.status === "partially_received") {
      await upsert({alert_type:"receipt_discrepancy", severity:(rt.damage_qty > 0 || Math.abs(s.discrepancyQty || 0) > 0.001) ? "high" : "medium", dedupe_key:`receipt:${s.id}:${rt.actual_ship_qty}:${rt.received_qty}:${rt.pending_sellable_qty}:${rt.unreceived_qty}:${rt.damage_qty}`, title:`货件接收/差异待跟进：${s.shipment_id}`, summary:`发运 ${rt.actual_ship_qty}，签收 ${s.signed_qty}，接收 ${rt.received_qty}，已转可售 ${rt.sellable_qty}，待可售 ${rt.pending_sellable_qty}，未接收 ${rt.unreceived_qty}，损耗/差异 ${rt.damage_qty}；未接收差异 ${s.discrepancyQty ?? 0}。`, metric:"received_qty", new_value:rt.received_qty, impact:"部分接收/损耗/分批上架会影响可售数量与日期；关闭但有差异仍需跟进。", suggestion:"复核货件明细、签收/接收凭证与费用；已计入当前快照的已售数量不重复计未来供应。", evidence:{totals:rt, discrepancyQty:s.discrepancyQty, status:s.status, items:(s.items || []).map(i => ({id:i.id, received:i.received_qty, sellable:i.sellable_qty, pending:i.pending_sellable_qty, unreceived:i.unreceived_qty, damage:i.damage_qty, counted_in_snapshot:i.counted_in_snapshot}))}});
    }
  }
  for (const p of (data.plans || [])) {
    if (p.status === "pending_review") await upsert({alert_type:"pending_review", severity:"medium", dedupe_key:"pending_plan:" + p.id, title:`补货计划待人工审核：${p.name}`, summary:`计划 v${p.version}（${IV_PLAN_TYPE_LABELS[p.plan_type] || p.plan_type}）等待审核；批准前原有效方案保持不变，内部批准不等于外部采购/货件/物流下单。`, metric:"plan_status", suggestion:"前往 W26 审核数量、时间、约束、风险和影响。", rule_basis:"补货计划状态为待审核", plan_id:p.id, evidence:{plan_id:p.id, version:p.version}});
    if (p.status === "approved" && p.period_end && p.period_end <= period.end && !(p.executionReviews || []).length) await upsert({alert_type:"effect_review", severity:"medium", dedupe_key:"plan_effect_review:" + p.id, title:`补货计划待效果复核：${p.name}`, summary:`计划 v${p.version} 覆盖期至 ${p.period_end}，尚未录入 W27 执行与效果复核。`, metric:"plan_review", suggestion:"录入实际采购/可售日期、数量、运费、断货天数、销量与利润，说明偏差与其他因素；知识候选标记 pending_kb_review。", rule_basis:"内部生效补货计划到期且未复核", plan_id:p.id, evidence:{plan_id:p.id, period_end:p.period_end}});
  }
  return {created, updated, model};
}

async function createPlanAlertIfMissing(db, owner, scope, plan) {
  const existing = await oneRow(db, `SELECT * FROM iv_alerts WHERE ${IV_SCOPE_SQL} AND dedupe_key=?`, ...ivScopeArgs(owner, scope), "pending_plan:" + plan.id);
  if (existing) return;
  await ivInsert(db, "iv_alerts", {id:ivUid(), ...ivScopeCols(owner, scope), alert_type:"pending_review", severity:"medium", status:"new", fact_status:"fact", title:`补货计划待人工审核：${plan.name}`, summary:`计划 v${plan.version} 等待人工审核；内部批准不等于外部采购/货件/物流下单。`, observed_at:ivToday(), period_start:plan.period_start, period_end:plan.period_end, metric:"plan_status", rule_basis:"补货计划提交审核", evidence_json:JSON.stringify({plan_id:plan.id, version:plan.version}), dedupe_key:"pending_plan:" + plan.id, plan_id:plan.id});
}

function planPeriod(plan) {
  return normalizeIvPeriod(new URLSearchParams({period_mode:"custom", ps:plan.period_start, pe:plan.period_end}));
}

function compactContext(model, product, scope, question = "") {
  const sim = model.baseSimulation;
  return {
    question,
    product:{asin:product?.asin || scope.asin, sku:product?.sku || scope.sku, storeId:product?.storeId || scope.storeId, title:product?.manualName || product?.localName || product?.title || scope.asin || "当前产品"},
    period:{start:model.period.start, end:model.period.end, days:model.period.days, label:model.period.label},
    dataBoundaries:{stockSource:"FBA 可售快照（仅 fulfillable 计入当前可售）", externalWriteAuthorized:false, p10KnowledgeConnected:false, note:"P07 真实库存/货件接口尚未接入；所有数据来自已录入或已授权记录，候选不等于已执行。"},
    stock:{hasStock:model.stock.hasStock, fulfillable:model.stock.fulfillable, reserved:model.stock.reserved, unsellable:model.stock.unsellable, inbound:model.stock.inbound, domestic:model.stock.domestic, overseas:model.stock.overseas, snapshotDate:model.stock.snapshotDate, warehouses:model.stock.warehouses, duplicates:model.stock.duplicateRows, message:model.stock.message},
    sales:{selectedDays:model.salesDays, selected:model.selectedSales, windows:model.sales.windows, baseSellableDays:model.baseDays, note:"基础可售天数仅在可售与有效日均已知时计算；零库存为当前耗尽；零销量/缺失不称无限可售。"},
    baseSellableDays:model.baseDays,
    params:model.params ? {version:model.params.version, safety_mode:model.params.safety_mode, safety_qty:model.params.safety_qty, safety_days:model.params.safety_days, uncertainty_qty:model.params.uncertainty_qty, lead_production_days:model.params.lead_production_days, lead_prep_days:model.params.lead_prep_days, lead_transit_days:model.params.lead_transit_days, lead_receiving_days:model.params.lead_receiving_days, buffer_days:model.params.buffer_days, workdays_only:model.params.workdays_only, moq:model.params.moq, case_pack:model.params.case_pack, warehouse_capacity:model.params.warehouse_capacity, budget_limit:model.params.budget_limit, unit_cost:model.params.unit_cost, unit_contribution:model.unitContribution, standard_transit_days:model.params.standard_transit_days, standard_freight_unit:model.params.standard_freight_unit, express_transit_days:model.params.express_transit_days, express_freight_unit:model.params.express_freight_unit, supplier:model.params.supplier, route:model.params.route} : null,
    safety:model.safety,
    demand:{versionId:model.demand.versionId, versionName:model.demand.versionName, type:model.demand.type, source:model.demand.source, total:model.demand.total, avgDaily:model.demand.avgDaily, baseAvg:model.demand.baseAvg, dayCount:model.demand.dayCount, planCovered:model.demand.planCovered, fallbackDays:model.demand.fallbackDays, missingDays:model.demand.missingDays, eventDays:model.demand.eventDays, assumptions:model.demand.assumptions, daily:model.demand.daily},
    supply:{confirmedTotal:model.supplyFuture.total, items:model.supplyFuture.items, unconfirmed:model.supplyFuture.unconfirmed, excluded:model.supplyFuture.excluded, note:"只有已核实预计可售日期且未计入当前快照/未取消的剩余量进入未来已确认供应；签收≠可售。"},
    baseSimulation:{simulatable:sim.simulatable, initial:sim.initial, endBalance:sim.endBalance, minBalance:sim.minBalance, maxDeficit:sim.maxDeficit, riskDates:sim.riskDates, totalDemand:sim.totalDemand, totalSupply:sim.totalSupply, negativeDays:sim.negativeDays, exhaustedNow:sim.exhaustedNow, timeline:(sim.timeline || []).map(t => ({date:t.date, dayIndex:t.dayIndex, opening:t.opening, supply:t.supply, demand:t.demand, ending:t.ending, belowSafety:t.belowSafety, event:t.event}))},
    replenishment:model.replenishment.available ? {formula:model.replenishment.formula, initial:model.replenishment.initial, totalDemand:model.replenishment.totalDemand, safety:model.replenishment.safety, existingSupply:model.replenishment.existingSupply, rawQty:model.replenishment.rawQty, adjustedQty:model.replenishment.adjustedQty, adjustments:model.replenishment.adjustments, constraints:model.replenishment.constraints, hardConflict:model.replenishment.hardConflict, targetSellableDate:model.replenishment.targetSellableDate, candidateValidation:model.replenishment.candidateSim ? {endBalance:model.replenishment.candidateSim.endBalance, minBalance:model.replenishment.candidateSim.minBalance, riskDates:model.replenishment.candidateSim.riskDates} : null} : {available:false, reason:model.replenishment.reason},
    timeline:model.timeline,
    age:model.age,
    shipments:{count:model.shipments.count, actualShipQty:model.shipments.actualShipQty, signedQty:model.shipments.signedQty, receivedQty:model.shipments.receivedQty, sellableQty:model.shipments.sellableQty, pendingSellableQty:model.shipments.pendingSellableQty, unreceivedQty:model.shipments.unreceivedQty, damageQty:model.shipments.damageQty, futureSellableSupply:model.shipments.futureSellableSupply, rows:model.shipments.rows.map(s => ({id:s.id, shipment_id:s.shipment_id, name:s.name, status:s.status, carrier:s.carrier, method:s.method, tracking_no:s.tracking_no, eta_start:s.eta_start, eta_end:s.eta_end, planned_sellable_date:s.planned_sellable_date, expected_sellable_date:s.expected_sellable_date, actual_sellable_date:s.actual_sellable_date, anomaly:s.anomaly, totals:s.totals, discrepancyQty:s.discrepancyQty, items:s.items.map(i => ({fnsku:i.fnsku, planned_qty:i.planned_qty, shipped_qty:i.shipped_qty, received_qty:i.received_qty, sellable_qty:i.sellable_qty, pending_sellable_qty:i.pending_sellable_qty, unreceived_qty:i.unreceived_qty, damage_qty:i.damage_qty, counted_in_snapshot:i.counted_in_snapshot, expected_sellable_date:i.expected_sellable_date}))}))},
    transportPreview:{qty:model.transportPreview.qty, options:model.transportPreview.options, note:model.transportPreview.note, assumptions:model.transportPreview.assumptions},
    unitContribution:model.unitContribution,
    p03Targets:(model.data.p03Targets || []).slice(0, 6),
    dataSources:{stock:"iv_stock_snapshots 最新快照（同仓去重/同批次去重）", sales:"iv_daily_sales 完整业务日销量", demand:"iv_demand_versions/rows 计划预测 + 最近30完整业务日基础预测", supply:"iv_supply_batches 剩余量、预计可售日、快照去重", params:"iv_inventory_params 生效版本", shipments:"iv_shipments/items/events 真实录入与接收记录", age:"iv_inventory_age 库龄与入库成本", p06:"P06 价格与利润经营日报", p10:"P10 知识库尚未接入"}
  };
}

function planSnapshotFromModel(m) {
  const sim = m.baseSimulation;
  return {
    captured_at:new Date().toISOString(), period:{start:m.period.start, end:m.period.end, days:m.period.days, label:m.period.label},
    forecast_version_id:m.activeForecastVersionId, forecast_name:m.demand.versionName, forecast_source:m.demand.source,
    stock:{hasStock:m.stock.hasStock, fulfillable:m.stock.fulfillable, snapshotDate:m.stock.snapshotDate, reserved:m.stock.reserved, unsellable:m.stock.unsellable, inbound:m.stock.inbound, domestic:m.stock.domestic, overseas:m.stock.overseas, warehouses:m.stock.warehouses},
    sales:{selectedDays:m.salesDays, selected:m.selectedSales, windows:m.sales.windows, baseDays:m.baseDays},
    demand:{versionId:m.demand.versionId, versionName:m.demand.versionName, type:m.demand.type, source:m.demand.source, total:m.demand.total, avgDaily:m.demand.avgDaily, baseAvg:m.demand.baseAvg, dayCount:m.demand.dayCount, planCovered:m.demand.planCovered, fallbackDays:m.demand.fallbackDays, missingDays:m.demand.missingDays, eventDays:m.demand.eventDays, assumptions:m.demand.assumptions, daily:m.demand.daily},
    safety:m.safety, params:m.params ? {id:m.params.id, version:m.params.version, safety_mode:m.params.safety_mode, safety_qty:m.params.safety_qty, safety_days:m.params.safety_days, uncertainty_qty:m.params.uncertainty_qty, lead_production_days:m.params.lead_production_days, lead_prep_days:m.params.lead_prep_days, lead_transit_days:m.params.lead_transit_days, lead_receiving_days:m.params.lead_receiving_days, buffer_days:m.params.buffer_days, workdays_only:m.params.workdays_only, moq:m.params.moq, case_pack:m.params.case_pack, warehouse_capacity:m.params.warehouse_capacity, budget_limit:m.params.budget_limit, unit_cost:m.params.unit_cost, unit_contribution:m.unitContribution, standard_transit_days:m.params.standard_transit_days, standard_freight_unit:m.params.standard_freight_unit, express_transit_days:m.params.express_transit_days, express_freight_unit:m.params.express_freight_unit, supplier:m.params.supplier, route:m.params.route} : null,
    supply:{confirmedTotal:m.supplyFuture.total, items:m.supplyFuture.items, unconfirmed:m.supplyFuture.unconfirmed, excluded:m.supplyFuture.excluded},
    baseSimulation:{simulatable:sim.simulatable, initial:sim.initial, endBalance:sim.endBalance, minBalance:sim.minBalance, maxDeficit:sim.maxDeficit, riskDates:sim.riskDates, negativeDays:sim.negativeDays},
    replenishment:m.replenishment.available ? {formula:m.replenishment.formula, rawQty:m.replenishment.rawQty, adjustedQty:m.replenishment.adjustedQty, adjustments:m.replenishment.adjustments, constraints:m.replenishment.constraints, hardConflict:m.replenishment.hardConflict, targetSellableDate:m.replenishment.targetSellableDate} : {available:false, reason:m.replenishment.reason},
    timeline:m.timeline, unitContribution:m.unitContribution, p10:{connected:false, note:"P10 知识库未接入"}
  };
}

function validateScenarioAgainstModel(scenario, m) {
  const batches = (scenario.batches || []).map(b => ({...b, qty:Number(b.qty || 0), unit_freight:Number(b.unit_freight || 0), expected_sellable_date:b.expected_sellable_date || scenario.expected_sellable_date || ""})).filter(b => b.qty > 0);
  const qty = batches.reduce((a, b) => a + b.qty, 0);
  const totalFreight = ivRound2(batches.reduce((a, b) => a + b.qty * b.unit_freight, 0));
  const avgPerUnit = qty > 0 ? ivRound2(totalFreight / qty) : null;
  const period = m.period;
  const datesOk = batches.length > 0 && batches.every(b => isDateStr(b.expected_sellable_date));
  const sim = m.stock.hasStock && m.demand?.daily && datesOk ? simulateInventory({period, initial:m.stock.fulfillable, safety:m.safety.known ? m.safety.qty : null, supplyItems:m.supplyFuture.items, demand:m.demand, candidateBatches:batches}) : null;
  const constraints = [];
  const add = (key, label, ok, detail, hard = true) => constraints.push({key, label, ok, detail, hard});
  add("batches", "批次与日期", datesOk, datesOk ? `${batches.length} 个批次均有预计可售日期` : "候选缺少有效批次或预计可售日期");
  if (m.params?.warehouse_capacity !== null && m.params?.warehouse_capacity !== undefined) add("warehouse_capacity", "仓容/单批上限", qty <= Number(m.params.warehouse_capacity), qty <= Number(m.params.warehouse_capacity) ? `${qty} 件 ≤ 上限 ${m.params.warehouse_capacity}` : `${qty} 件超过仓容/单批上限 ${m.params.warehouse_capacity}`);
  if (m.params?.budget_limit !== null && m.params?.budget_limit !== undefined) {
    if (m.params.unit_cost !== null && m.params.unit_cost !== undefined) {
      const cost = qty * Number(m.params.unit_cost);
      add("budget_limit", "资金/预算约束", cost <= Number(m.params.budget_limit), cost <= Number(m.params.budget_limit) ? `采购资金 ${fmtCurrency(cost)} ≤ 预算 ${fmtCurrency(m.params.budget_limit)}` : `采购资金 ${fmtCurrency(cost)} 超过预算 ${fmtCurrency(m.params.budget_limit)}`);
    } else add("budget_limit", "资金/预算约束", false, "缺少单件成本，无法验证资金约束");
  }
  if (Number(m.params?.moq || 0) > 0) add("moq", "MOQ", qty >= Number(m.params.moq), `${qty} 件 / MOQ ${m.params.moq}`, false);
  const baseMax = Number(m.baseSimulation?.maxDeficit || 0);
  const avoidedUnits = sim ? ivRound2(Math.max(0, baseMax - Number(sim.maxDeficit || 0))) : null;
  const simStd = m.params && Number(m.params.standard_freight_unit || 0) > 0 && Number(m.params.standard_transit_days || 0) > 0 ? ivRound2(qty * Number(m.params.standard_freight_unit)) : null;
  const incrementalFreight = simStd !== null ? ivRound2(totalFreight - simStd) : null;
  const uc = m.unitContribution;
  const avoidedContribution = uc !== null && avoidedUnits !== null ? ivRound2(avoidedUnits * uc) : null;
  const netBenefit = avoidedContribution !== null && incrementalFreight !== null ? ivRound2(avoidedContribution - incrementalFreight) : null;
  const hardConflict = constraints.some(c => c.hard && !c.ok);
  return {
    ...scenario, qty, total_freight:totalFreight, avgPer_unit:avgPerUnit, batches,
    validation:{
      valid:Boolean(sim), endBalance:sim?.endBalance ?? null, minBalance:sim?.minBalance ?? null, riskDates:sim?.riskDates || {},
      meetsSafety:sim && m.safety.known ? sim.endBalance >= m.safety.qty : null, midGap:sim ? sim.hasMidGap : null,
      avoidedUnits, incrementalFreightVsStandard:incrementalFreight, unitContribution:uc,
      avoidedContribution, netIncrementalBenefit:netBenefit, constraints, hardConflict,
      standardFreightBaseline:simStd, note:"候选运费与交期为 AI/人工录入情景；程序按逐日模拟重算，不保证盈利排名。"
    }
  };
}

function candidateSupplyTotals(m, scenario, targetDate) {
  const batches = scenario?.batches?.length ? scenario.batches : (scenario ? [{qty:scenario.qty, transport_mode:scenario.transport_mode, unit_freight:scenario.unit_freight, expected_sellable_date:scenario.expected_sellable_date || targetDate}] : []);
  return batches.map(b => ({qty:Number(b.qty || 0), unit_freight:Number(b.unit_freight || 0), transport_mode:b.transport_mode || "standard", expected_sellable_date:b.expected_sellable_date || targetDate, expected_ship_date:isDateStr(b.expected_sellable_date) ? ivAddDays(b.expected_sellable_date, -Number(m.params?.lead_transit_days || 0)) : "", expected_arrival_date:isDateStr(b.expected_sellable_date) ? ivAddDays(b.expected_sellable_date, -Number(m.params?.lead_receiving_days || 0)) : ""}));
}

export async function handleP07Action({db, owner, scope, product, customerName = "", form, callModel = null, modelRows = []}) {
  const period = normalizeIvPeriod(form);
  const base = ivPeriodParams(period);
  const fail = (message, extra = {}) => ({params:{...base, ...extra, error:String(message || "操作失败").slice(0, 500)}});
  const ok = (extra = {}, hash = "") => ({params:{...base, ...extra}, hash});
  const action = ivTrim(form, "action", 80);
  if (!action) return fail("请求缺少操作类型。");

  // ---------- inventory / sales / params / demand / supply / age ----------
  if (action === "sales_save") {
    const statDate = ivTrim(form, "stat_date", 10);
    if (!isDateStr(statDate)) return fail("销量日期格式无效。");
    const units = ivNumber(form, "units", "销量", {required:true, min:0, integer:true});
    if (!units.ok) return fail(units.error);
    const vals = {units:units.value, stockout:checked(form, "stockout") ? 1 : 0, source:ivTrim(form, "source", 160) || "人工核实", evidence:ivTrim(form, "evidence", 500), note:ivTrim(form, "note", 500)};
    const existing = await oneRow(db, `SELECT * FROM iv_daily_sales WHERE ${IV_SCOPE_SQL} AND stat_date=?`, ...ivScopeArgs(owner, scope), statDate);
    if (existing) await ivUpdate(db, "iv_daily_sales", existing.id, owner, vals);
    else await ivInsert(db, "iv_daily_sales", {id:ivUid(), ...ivScopeCols(owner, scope), stat_date:statDate, ...vals});
    return ok({ptab:"forecast", saved:"sales_saved", day:statDate});
  }

  if (action === "stock_save") {
    const sd = dateOrEmpty(form, "snapshot_date", "快照");
    if (!sd.ok) return fail(sd.error);
    const snapDate = sd.value || ivToday();
    const f = ivNumber(form, "fulfillable", "FBA 可售", {required:true, min:0});
    if (!f.ok) return fail(f.error);
    const optional = {};
    for (const [k, label] of [["reserved","预留"],["unsellable","不可售"],["inbound","在途/入库"],["domestic_available","国内仓可用"],["overseas_available","海外仓可用"]]) {
      const r = ivNumber(form, k, label, {min:0}); if (!r.ok) return fail(r.error); optional[k] = r.value;
    }
    const id = ivUid(), now = Math.floor(Date.now() / 1000);
    await ivInsert(db, "iv_stock_snapshots", {id, ...ivScopeCols(owner, scope), parent_asin:ivTrim(form, "parent_asin", 40), fnsku:ivTrim(form, "fnsku", 40), warehouse:ivTrim(form, "warehouse", 120) || "FBA美国仓", snapshot_date:snapDate, snapshot_at:Number(ivTrim(form, "snapshot_at", 20)) || now, fulfillable:f.value, ...optional, batch_key:ivTrim(form, "batch_key", 120), source:ivTrim(form, "source", 160) || "人工核实", evidence:ivTrim(form, "evidence", 500), note:ivTrim(form, "note", 500)});
    return ok({ptab:"overview", saved:"stock_saved", p7_panel:"metric", metric:"stock"});
  }

  if (action === "params_save") {
    const mode = ivTrim(form, "safety_mode", 20) || "fixed";
    if (!["fixed","days","uncertainty"].includes(mode)) return fail("安全库存模式无效。");
    const nums = {};
    const defs = [
      ["safety_qty","安全库存固定值",0],["safety_days","安全库存天数",0],["uncertainty_qty","不确定缓冲",0],
      ["lead_production_days","生产天数",0],["lead_prep_days","备货天数",0],["lead_transit_days","运输天数",0],["lead_receiving_days","接收天数",0],["buffer_days","缓冲天数",0],
      ["moq","MOQ最小起订量",0],["case_pack","箱规",0],["warehouse_capacity","仓容/单批上限",null],["budget_limit","资金/预算上限",null],
      ["unit_cost","单件采购/入库成本",null],["unit_contribution","单件边际贡献",null],
      ["standard_transit_days","常规运输天数",0],["standard_freight_unit","常规运费/件",0],["express_transit_days","加急运输天数",0],["express_freight_unit","加急运费/件",0]
    ];
    for (const [key, label] of defs) {
      const r = ivNumber(form, key, label, {min:0}); if (!r.ok) return fail(r.error); nums[key] = r.value;
    }
    for (const k of ["lead_production_days","lead_prep_days","lead_transit_days","lead_receiving_days","buffer_days","case_pack","standard_transit_days","express_transit_days"]) if (nums[k] !== null && !Number.isInteger(nums[k])) return fail("天数与箱规必须为整数。");
    const ef = dateOrEmpty(form, "effective_from", "生效开始"), et = dateOrEmpty(form, "effective_to", "生效结束");
    if (!ef.ok) return fail(ef.error); if (!et.ok) return fail(et.error);
    const rows = await allRows(db, `SELECT * FROM iv_inventory_params WHERE ${IV_SCOPE_SQL} ORDER BY version DESC`, ...ivScopeArgs(owner, scope));
    const version = (Number(rows[0]?.version) || 0) + 1;
    const activate = checked(form, "activate");
    const id = ivUid();
    const vals = {};
    for (const [key] of defs) vals[key] = nums[key] ?? (["warehouse_capacity","budget_limit","unit_cost","unit_contribution"].includes(key) ? null : 0);
    vals.workdays_only = checked(form, "workdays_only") ? 1 : 0;
    if (activate) { for (const old of rows.filter(r => r.status === "active")) await ivUpdate(db, "iv_inventory_params", old.id, owner, {status:"archived"}); }
    await ivInsert(db, "iv_inventory_params", {id, ...ivScopeCols(owner, scope), version, status:activate ? "active" : "draft", safety_mode:mode, ...vals, supplier:ivTrim(form, "supplier", 160), route:ivTrim(form, "route", 160), effective_from:ef.value, effective_to:et.value, source:ivTrim(form, "source", 160) || "人工核实", note:ivTrim(form, "note", 500)});
    return ok({ptab:"forecast", p7_panel:"params", saved:activate ? "params_saved_active" : "params_saved_draft"});
  }
  if (action === "params_activate") {
    const id = ivTrim(form, "id", 80);
    const rec = await scopedRow(db, "iv_inventory_params", owner, scope, id);
    if (!rec) return fail("参数版本不存在或不在当前授权范围。");
    const rows = await allRows(db, `SELECT * FROM iv_inventory_params WHERE ${IV_SCOPE_SQL} AND status='active'`, ...ivScopeArgs(owner, scope));
    for (const old of rows) await ivUpdate(db, "iv_inventory_params", old.id, owner, {status:"archived"});
    await ivUpdate(db, "iv_inventory_params", id, owner, {status:"active"});
    return ok({ptab:"forecast", p7_panel:"params", saved:"params_activated"});
  }

  if (action === "forecast_save") {
    const name = ivTrim(form, "name", 180) || "预测版本";
    const ftype = ivTrim(form, "forecast_type", 20) || "plan";
    if (!["base","plan","custom"].includes(ftype)) return fail("预测类型无效。");
    const psR = dateOrEmpty(form, "forecast_start", "预测开始"), peR = dateOrEmpty(form, "forecast_end", "预测结束");
    if (!psR.ok) return fail(psR.error); if (!peR.ok) return fail(peR.error);
    const ps = psR.value || period.start, pe = peR.value || period.end;
    if (ps > pe) return fail("预测开始日期不能晚于结束日期。");
    const rowsText = ivTrim(form, "rows_text", 20000);
    const parsedRows = [];
    if (rowsText) {
      const lines = rowsText.split(/[\n\r]+/).map(l => l.trim()).filter(Boolean);
      const seen = new Set();
      for (const line of lines) {
        const parts = line.split(/[,，\t]/).map(x => x.trim());
        const d = parts[0];
        if (!isDateStr(d)) return fail(`预测行日期格式无效：${d || "空"}`);
        if (d < ps || d > pe) return fail(`预测行 ${d} 超出预测期 ${ps}~${pe}。`);
        const q = Number(parts[1]);
        if (!Number.isFinite(q) || q < 0) return fail(`预测行 ${d} 的数量无效。`);
        if (seen.has(d)) return fail(`预测日期重复：${d}`);
        seen.add(d);
        parsedRows.push({forecast_date:d, qty:q, event_label:(parts[2] || "").slice(0, 120), note:(parts[3] || "").slice(0, 300)});
      }
    } else {
      const avgR = ivNumber(form, "avg_daily", "日均需求", {min:0});
      if (!avgR.ok) return fail(avgR.error);
      if (avgR.value === null) return fail("请填写逐日预测 rows_text（日期,数量[,事件]）或日均需求 avg_daily。");
      for (const d of ivDates(ps, pe)) parsedRows.push({forecast_date:d, qty:avgR.value, event_label:"", note:"按日均生成"});
    }
    if (!parsedRows.length) return fail("预测至少需要一条逐日需求行。");
    const versions = await allRows(db, `SELECT * FROM iv_demand_versions WHERE ${IV_SCOPE_SQL} ORDER BY version DESC`, ...ivScopeArgs(owner, scope));
    const version = (Number(versions[0]?.version) || 0) + 1;
    const activate = checked(form, "activate");
    if (activate) for (const old of versions.filter(v => v.status === "active")) await ivUpdate(db, "iv_demand_versions", old.id, owner, {status:"archived", updated_at:Math.floor(Date.now()/1000)});
    const id = ivUid();
    await ivInsert(db, "iv_demand_versions", {id, ...ivScopeCols(owner, scope), version, name, forecast_type:ftype, period_start:ps, period_end:pe, method:ivTrim(form, "method", 200) || (rowsText ? "人工逐日/导入" : "日均生成"), assumptions_json:ivTrim(form, "assumptions", 2000) || "{}", source_json:JSON.stringify({source:ivTrim(form, "source", 160) || "人工核实", evidence:ivTrim(form, "evidence", 500), rows:parsedRows.length}), status:activate ? "active" : "draft", updated_at:Math.floor(Date.now()/1000)});
    for (const r of parsedRows) await ivInsert(db, "iv_demand_rows", {id:ivUid(), owner_id:owner, version_id:id, forecast_date:r.forecast_date, qty:r.qty, scenario:"base", event_label:r.event_label || "", source:ivTrim(form, "source", 160) || "人工核实", note:r.note || ""});
    return ok({ptab:"forecast", p7_panel:"forecast_list", saved:activate ? "forecast_saved_active" : "forecast_saved_draft"});
  }
  if (action === "forecast_activate") {
    const id = ivTrim(form, "id", 80);
    const rec = await scopedRow(db, "iv_demand_versions", owner, scope, id);
    if (!rec) return fail("预测版本不存在或不在当前授权范围。");
    const rows = await allRows(db, `SELECT * FROM iv_demand_versions WHERE ${IV_SCOPE_SQL} AND status='active'`, ...ivScopeArgs(owner, scope));
    for (const old of rows) await ivUpdate(db, "iv_demand_versions", old.id, owner, {status:"archived", updated_at:Math.floor(Date.now()/1000)});
    await ivUpdate(db, "iv_demand_versions", id, owner, {status:"active", updated_at:Math.floor(Date.now()/1000)});
    return ok({ptab:"forecast", p7_panel:"forecast_list", saved:"forecast_activated"});
  }

  if (action === "supply_save") {
    const qR = ivNumber(form, "quantity", "供应数量", {required:true, min:0});
    if (!qR.ok) return fail(qR.error);
    if (!(qR.value > 0)) return fail("供应数量必须大于 0。");
    const remR = ivNumber(form, "remaining_qty", "剩余可售量", {min:0});
    if (!remR.ok) return fail(remR.error);
    const remaining = remR.value === null ? qR.value : remR.value;
    if (remaining > qR.value + 0.001) return fail("剩余可售量不能大于供应数量。");
    const d = dateOrEmpty(form, "expected_sellable_date", "预计可售"); if (!d.ok) return fail(d.error);
    const dp = dateOrEmpty(form, "planned_sellable_date", "计划可售"); if (!dp.ok) return fail(dp.error);
    const etaS = dateOrEmpty(form, "eta_start", "预计到达开始"); if (!etaS.ok) return fail(etaS.error);
    const etaE = dateOrEmpty(form, "eta_end", "预计到达结束"); if (!etaE.ok) return fail(etaE.error);
    const costR = ivNumber(form, "unit_cost", "单件成本", {min:0}); if (!costR.ok) return fail(costR.error);
    const sourceType = ivTrim(form, "source_type", 30) || "purchase";
    if (!["purchase","production","shipment","adjustment","transfer"].includes(sourceType)) return fail("供应来源类型无效。");
    const status = ivTrim(form, "status", 30) || "planned";
    if (!IV_SUPPLY_STATUS_LABELS[status]) return fail("供应批次状态无效。");
    const now = Math.floor(Date.now()/1000);
    const id = ivUid(), batchId = ivTrim(form, "batch_id", 80) || `SUP-${id.slice(0,8).toUpperCase()}`;
    await ivInsert(db, "iv_supply_batches", {id, ...ivScopeCols(owner, scope), batch_id:batchId, name:ivTrim(form, "name", 180) || "供应批次", source_type:sourceType, status, quantity:qR.value, remaining_qty:remaining, received_qty:Number(form.get("received_qty") || 0) || 0, sellable_qty:Number(form.get("sellable_qty") || 0) || 0, expected_sellable_date:d.value, planned_sellable_date:dp.value, eta_start:etaS.value, eta_end:etaE.value, actual_sellable_date:dateOrEmpty(form, "actual_sellable_date", "实际可售").value || "", shipment_id:ivTrim(form, "shipment_id", 100), supplier:ivTrim(form, "supplier", 160), warehouse:ivTrim(form, "warehouse", 120), unit_cost:costR.value, counted_in_snapshot:checked(form, "counted_in_snapshot") ? 1 : 0, evidence:ivTrim(form, "evidence", 500), source:ivTrim(form, "source", 160) || "人工核实", note:ivTrim(form, "note", 500), updated_at:now});
    return ok({ptab:"forecast", p7_panel:"supply_node", saved:"supply_saved"});
  }
  if (action === "supply_update") {
    const id = ivTrim(form, "id", 80);
    const rec = await scopedRow(db, "iv_supply_batches", owner, scope, id);
    if (!rec) return fail("供应批次不存在或不在当前授权范围。");
    const vals = {updated_at:Math.floor(Date.now()/1000)};
    const remR = ivNumber(form, "remaining_qty", "剩余可售量", {min:0}); if (!remR.ok) return fail(remR.error);
    if (remR.value !== null) vals.remaining_qty = remR.value;
    if (form.get("status") !== null) { const st = ivTrim(form, "status", 30); if (!IV_SUPPLY_STATUS_LABELS[st]) return fail("供应批次状态无效。"); vals.status = st; }
    if (form.get("expected_sellable_date") !== null) { const d = dateOrEmpty(form, "expected_sellable_date", "预计可售"); if (!d.ok) return fail(d.error); vals.expected_sellable_date = d.value; }
    if (form.get("counted_in_snapshot") !== null) vals.counted_in_snapshot = checked(form, "counted_in_snapshot") ? 1 : 0;
    if (form.get("note") !== null) vals.note = ivTrim(form, "note", 500);
    await ivUpdate(db, "iv_supply_batches", id, owner, vals);
    return ok({ptab:"forecast", p7_panel:"supply_node", saved:"supply_updated"});
  }

  if (action === "age_save") {
    const ageR = ivNumber(form, "age_days", "库龄天数", {required:true, min:0, integer:true}); if (!ageR.ok) return fail(ageR.error);
    const qtyR = ivNumber(form, "qty", "库龄数量", {required:true, min:0}); if (!qtyR.ok) return fail(qtyR.error);
    const costR = ivNumber(form, "unit_cost", "单件入库成本", {min:0}); if (!costR.ok) return fail(costR.error);
    const sfA = ivNumber(form, "storage_fee_actual", "实际仓储费", {min:0}); if (!sfA.ok) return fail(sfA.error);
    const sfP = ivNumber(form, "storage_fee_planned", "计划仓储费", {min:0}); if (!sfP.ok) return fail(sfP.error);
    const rd = dateOrEmpty(form, "receipt_date", "入库"); if (!rd.ok) return fail(rd.error);
    const basis = ivTrim(form, "cost_basis", 30) || "inbound";
    if (!["actual","invoice","purchase_actual","inbound","assumed","standard"].includes(basis)) return fail("成本依据无效。");
    const id = ivTrim(form, "id", 80) || ivUid();
    const vals = {...ivScopeCols(owner, scope), warehouse:ivTrim(form, "warehouse", 120) || "FBA美国仓", batch_id:ivTrim(form, "batch_id", 100), receipt_date:rd.value, age_days:ageR.value, qty:qtyR.value, unit_cost:costR.value, cost_basis:basis, storage_fee_actual:sfA.value, storage_fee_planned:sfP.value, source:ivTrim(form, "source", 160) || "人工核实", evidence:ivTrim(form, "evidence", 500), note:ivTrim(form, "note", 500)};
    const existing = await scopedRow(db, "iv_inventory_age", owner, scope, id);
    if (existing) await ivUpdate(db, "iv_inventory_age", id, owner, vals);
    else await ivInsert(db, "iv_inventory_age", {id, ...vals});
    return ok({ptab:"age", saved:"age_saved"});
  }

  // ---------- alerts ----------
  if (action === "alert_scan") {
    const res = await scanAlerts(db, owner, scope, period);
    return ok({ptab:"alerts", saved:"alerts_scanned", created:res.created, updated:res.updated});
  }
  if (action === "alert_observe") {
    const id = ivTrim(form, "id", 80);
    const alert = await scopedRow(db, "iv_alerts", owner, scope, id);
    if (!alert) return fail("预警不存在或不在当前授权范围。");
    if (alert.status === "resolved" || alert.status === "ignored") return fail("已关闭预警不可转为观察，请重新扫描生成新预警。");
    const until = dateOrEmpty(form, "observe_until", "观察截止"); if (!until.ok) return fail(until.error);
    if (!until.value) return fail("观察截止日期不能为空。");
    const cond = ivTrim(form, "review_condition", 400);
    if (!cond) return fail("请填写复核条件。");
    await ivUpdate(db, "iv_alerts", id, owner, {status:"observing", observe_until:until.value, review_condition:cond, updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:id, event_type:"observing", note:`观察至 ${until.value}；复核条件：${cond}`, actor:"管理员"});
    return ok({ptab:"alerts", p7_panel:"alert", aid:id, saved:"alert_observing"});
  }
  if (action === "alert_recalc") {
    const id = ivTrim(form, "id", 80);
    const alert = await scopedRow(db, "iv_alerts", owner, scope, id);
    if (!alert) return fail("预警不存在或不在当前授权范围。");
    const p = normalizeIvPeriod(new URLSearchParams({period_mode:"custom", ps:alert.period_start || period.start, pe:alert.period_end || period.end}));
    const data = await loadIvData(db, owner, scope, p);
    const m = buildInventoryModel(data, p);
    let summary = alert.summary;
    if (alert.alert_type === "stockout_risk") summary = m.baseSimulation.simulatable ? `重算：当前可售 ${m.stock.fulfillable}，安全库存 ${m.safety.known ? m.safety.qty : "缺失"}，期末 ${m.baseSimulation.endBalance}，最低 ${m.baseSimulation.minBalance.value}（${m.baseSimulation.minBalance.date}）${m.baseSimulation.firstShortage ? `，首次缺口 ${m.baseSimulation.firstShortage.date}（${m.baseSimulation.firstShortage.gap} 件）` : "，未出现负余额缺口"}。` : `重算失败/不可模拟：${m.baseSimulation.reason || "缺少库存或需求"}。`;
    const evidence = {...parseJson(alert.evidence_json, {}), recalculated_at:new Date().toISOString(), current:{period:p.start + "~" + p.end, stock:m.stock.fulfillable, safety:m.safety.qty, demand:m.demand.total, supply:m.supplyFuture.total, endBalance:m.baseSimulation.endBalance, riskDates:m.baseSimulation.riskDates, replenishmentQty:m.replenishment.available ? m.replenishment.adjustedQty : null}};
    await ivUpdate(db, "iv_alerts", id, owner, {summary, evidence_json:JSON.stringify(evidence), observed_at:ivToday(), status:alert.status === "new" ? "in_progress" : alert.status, updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:id, event_type:"recalculated", note:summary, actor:"管理员"});
    return ok({ptab:"alerts", p7_panel:"alert", aid:id, saved:"alert_recalculated"});
  }
  if (action === "alert_task") {
    const id = ivTrim(form, "id", 80);
    const alert = await scopedRow(db, "iv_alerts", owner, scope, id);
    if (!alert) return fail("预警不存在或不在当前授权范围。");
    if (alert.task_id) return ok({ptab:"alerts", p7_panel:"alert", aid:id, saved:"alert_task_exists"});
    const created = await ivCreateTask(db, owner, scope, product, customerName, {id:`iv-alert-${id.replace(/-/g, "").slice(0, 12)}`, title:`[P07] 处理库存预警：${alert.title}`.slice(0, 220), instructions:`预警类型：${IV_ALERT_TYPE_LABELS[alert.alert_type] || alert.alert_type}\n事实：${alert.summary}\n影响：${alert.impact}\n建议：${alert.suggestion}\n\n请人工核实并在预警中记录证据；处理完成不等于风险消除，关闭时需填写处理说明。不得自动写外部采购/货件/物流。`, priority:alert.severity === "high" ? 1 : 2, plannedDay:alert.risk_date || ivToday(), analysis:{source:"P07", alert_id:id}});
    await ivUpdate(db, "iv_alerts", id, owner, {task_id:created.id, status:alert.status === "new" ? "in_progress" : alert.status, updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:id, event_type:"task_linked", note:`关联 09 任务 ${created.id}`, actor:"管理员"});
    return ok({ptab:"alerts", p7_panel:"alert", aid:id, saved:"alert_task_linked"});
  }
  if (action === "alert_plan") {
    const id = ivTrim(form, "id", 80);
    const alert = await scopedRow(db, "iv_alerts", owner, scope, id);
    if (!alert) return fail("预警不存在或不在当前授权范围。");
    return ok({ptab:"plans", p7_panel:"plan_new", step:"1", alert_id:id, pref_name:`${ivTrim(form, "name", 100) || "预警补货候选"}`, target:alert.risk_date || ""});
  }
  if (action === "alert_resolve") {
    const id = ivTrim(form, "id", 80);
    const alert = await scopedRow(db, "iv_alerts", owner, scope, id);
    if (!alert) return fail("预警不存在或不在当前授权范围。");
    const resolution = ivTrim(form, "resolution", 800);
    if (!resolution) return fail("关闭预警请填写处理说明与证据。");
    await ivUpdate(db, "iv_alerts", id, owner, {status:"resolved", resolution, updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:id, event_type:"closed", note:`处理说明：${resolution}（处理完成不等于风险消除，后续扫描将依据新事实重新判断）`, actor:"管理员"});
    return ok({ptab:"alerts", p7_panel:"alert", aid:id, saved:"alert_resolved"});
  }

  // ---------- AI analysis ----------
  if (action === "analysis_run") {
    const model = ivTrim(form, "model", 160), question = ivTrim(form, "question", 1000);
    const issue = modelIssue(modelRows, model);
    if (issue) return fail(issue, {p7_panel:"analysis_config"});
    if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", {p7_panel:"analysis_config"});
    const data = await loadIvData(db, owner, scope, period);
    const m = buildInventoryModel(data, period);
    if (!m.stock.hasStock && !data.salesRows?.length && !(data.supplyBatches || []).length && !(data.shipments || []).length) return fail("当前缺少库存、销量、供应或货件数据，无法发起 AI 库存分析；请先录入真实数据。", {p7_panel:"analysis_config"});
    const chosenModel = model || modelRows[0].model;
    const context = compactContext(m, product, scope, question);
    const prompt = buildInventoryAnalysisPrompt({question, ...context});
    const started = Date.now(); let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:6400}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latencyMs = Date.now() - started, provider = result?.provider || "", modelId = result?.model || chosenModel;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await ivRecordAiRun(db, owner, scope, {reportType:"inventory_analysis", provider, modelId, status:"error", error:message, promptSummary:`P07 库存分析 ${period.start}~${period.end}`, input:{question, period}, latencyMs});
      return fail(`模型调用失败：${message}`, {p7_panel:"analysis_config"});
    }
    if (!isValidInventoryReport(result.data)) {
      const message = "模型返回内容缺少七视图结构化库存分析字段，未生成占位报告。";
      await ivRecordAiRun(db, owner, scope, {reportType:"inventory_analysis", provider, modelId, status:"error", error:message, promptSummary:"P07 综合分析结构校验失败", input:{question}, output:result.data || {}, latencyMs});
      return fail(message, {p7_panel:"analysis_config"});
    }
    const normalized = normalizeInventoryReport(result.data);
    const reportId = ivUid(); let taskId = "";
    if (checked(form, "create_task")) {
      const recs = (normalized.recommendations || []).map(r => `- ${r.title}：${r.description}`).join("\n") || "无结构化建议，请人工复核报告。";
      const created = await ivCreateTask(db, owner, scope, product, customerName, {title:`[P07] 复核库存与供应链 AI 建议：${product?.asin || scope.asin}`, instructions:`依据 P07 AI 综合分析报告（${period.start} 至 ${period.end}，预测版本 ${m.demand.versionName}）：\n${normalized.summary}\n\n建议（预测/候选，不自动执行）：\n${recs}\n\n请回到实际库存、销量、供应、货件与成本数据核实；AI-2 不自动采购、不创建 Amazon 货件、不下单物流。`, priority:2, plannedDay:ivToday(), analysis:{source:"P07", report_id:reportId}});
      taskId = created.id;
    }
    await ivInsert(db, "iv_ai_reports", {id:reportId, ...ivScopeCols(owner, scope), report_type:"inventory_analysis", forecast_version_id:m.activeForecastVersionId, period_start:period.start, period_end:period.end, provider, model_id:modelId, summary:normalized.summary, report_json:JSON.stringify(normalized).slice(0,90000), task_id:taskId});
    await ivRecordAiRun(db, owner, scope, {reportType:"inventory_analysis", reportId, provider, modelId, status:"success", promptSummary:`P07 库存综合分析 ${period.start}~${period.end}`, input:{question, period, context:context.dataSources}, output:normalized, latencyMs});
    return ok({ptab:"overview", p7_panel:"analysis", aid:reportId, atab:"summary", saved:taskId ? "analysis_done_task" : "analysis_done"});
  }
  if (action === "analysis_task") {
    const aid = ivTrim(form, "id", 80);
    const report = await scopedRow(db, "iv_ai_reports", owner, scope, aid);
    if (!report) return fail("分析报告不存在或不在当前授权范围。", {p7_panel:"analysis", atab:"data"});
    if (report.task_id) return ok({p7_panel:"analysis", aid, atab:"summary", saved:"analysis_task_exists"});
    const out = parseJson(report.report_json, {});
    const recs = (out.recommendations || []).map(r => `- ${r.title}：${r.description}`).join("\n") || "请查看报告详情人工复核。";
    const created = await ivCreateTask(db, owner, scope, product, customerName, {title:`[P07] 复核库存 AI 建议：${product?.asin || scope.asin}`, instructions:`依据 P07 AI 报告（${report.period_start} 至 ${report.period_end}）：\n${out.summary || ""}\n\n建议：\n${recs}\n\nAI 预测/候选不等于事实或已执行操作。`, priority:2, plannedDay:ivToday(), analysis:{source:"P07", report_id:aid}});
    await ivUpdate(db, "iv_ai_reports", aid, owner, {task_id:created.id});
    return ok({p7_panel:"analysis", aid, atab:"summary", saved:"analysis_task_linked"});
  }
  if (action === "transport_compare") {
    const data = await loadIvData(db, owner, scope, period);
    const m = buildInventoryModel(data, period);
    const qR = ivNumber(form, "qty", "比较数量", {min:0}); if (!qR.ok) return fail(qR.error);
    const qty = qR.value ?? (m.replenishment.available ? (m.replenishment.adjustedQty || m.replenishment.rawQty) : 0);
    if (!(qty > 0)) return fail("缺少可比较的补货数量，请先计算建议补货量或输入数量。");
    const td = dateOrEmpty(form, "target_sellable_date", "目标可售日"); if (!td.ok) return fail(td.error);
    const target = td.value || m.targetSellableDate;
    return ok({ptab:"forecast", p7_panel:"transport", tc_qty:qty, tc_target:target,
      tc_std_days:ivTrim(form, "standard_days", 10) || String(m.params?.standard_transit_days ?? ""),
      tc_std_cost:ivTrim(form, "standard_cost", 20) || String(m.params?.standard_freight_unit ?? ""),
      tc_exp_days:ivTrim(form, "express_days", 10) || String(m.params?.express_transit_days ?? ""),
      tc_exp_cost:ivTrim(form, "express_cost", 20) || String(m.params?.express_freight_unit ?? ""),
      tc_split_qty:ivTrim(form, "split_express_qty", 20), tc_uc:ivTrim(form, "unit_contribution", 20), saved:"transport_compared"});
  }

  // ---------- shipments ----------
  if (action === "shipment_save") {
    const id = ivTrim(form, "id", 80);
    const existing = id ? await scopedRow(db, "iv_shipments", owner, scope, id) : null;
    if (id && !existing) return fail("货件不存在或不在当前授权范围。");
    const shipmentId = ivTrim(form, "shipment_id", 100) || existing?.shipment_id || "";
    if (!shipmentId) return fail("货件编号不能为空。");
    const status = ivTrim(form, "status", 40) || existing?.status || "planned";
    if (!IV_SHIPMENT_STATUS_LABELS[status]) return fail("货件状态无效。");
    const dates = {};
    for (const [k, label] of [["planned_ship_date","计划发运"],["actual_ship_date","实际发运"],["eta_start","预计到达开始"],["eta_end","预计到达结束"],["planned_sellable_date","计划可售"],["expected_sellable_date","预计可售"],["actual_sellable_date","实际可售"]]) {
      const r = dateOrEmpty(form, k, label); if (!r.ok) return fail(r.error); dates[k] = r.value;
    }
    const qtyFields = {};
    for (const [k, label] of [["planned_ship_qty","计划发运数量"],["actual_ship_qty","实际发运数量"],["signed_qty","目的仓签收数量"]]) {
      const r = ivNumber(form, k, label, {min:0}); if (!r.ok) return fail(r.error); qtyFields[k] = r.value ?? existing?.[k] ?? 0;
    }
    const now = Math.floor(Date.now()/1000);
    const common = {shipment_id:shipmentId, name:ivTrim(form, "name", 180) || existing?.name || "货件", destination_warehouse:ivTrim(form, "destination_warehouse", 160) || existing?.destination_warehouse || "", status, carrier:ivTrim(form, "carrier", 120) || existing?.carrier || "", method:ivTrim(form, "method", 120) || existing?.method || "", tracking_no:ivTrim(form, "tracking_no", 160) || existing?.tracking_no || "", ...qtyFields, ...dates, anomaly:ivTrim(form, "anomaly", 500), source:ivTrim(form, "source", 160) || "人工核实", evidence:ivTrim(form, "evidence", 500), linked_plan_id:ivTrim(form, "linked_plan_id", 80) || existing?.linked_plan_id || "", shipment_batch_key:ivTrim(form, "shipment_batch_key", 120), note:ivTrim(form, "note", 500), updated_at:now};
    if (existing) {
      await ivUpdate(db, "iv_shipments", id, owner, common);
      await ivInsert(db, "iv_shipment_events", {id:ivUid(), owner_id:owner, shipment_id:id, event_date:ivToday(), event_type:"updated", title:"更新货件基本信息", detail:`状态 ${status}；预计可售 ${dates.expected_sellable_date || "未填"}`, source:"P07"});
      return ok({ptab:"shipments", p7_panel:"shipment", sid:id, stab:"basic", saved:"shipment_updated"});
    }
    const newId = ivUid();
    await ivInsert(db, "iv_shipments", {id:newId, ...ivScopeCols(owner, scope), ...common, actual_ship_qty:qtyFields.actual_ship_qty, planned_ship_qty:qtyFields.planned_ship_qty, signed_qty:qtyFields.signed_qty, fees_json:"{}"});
    await ivInsert(db, "iv_shipment_events", {id:ivUid(), owner_id:owner, shipment_id:newId, event_date:ivToday(), event_type:"created", title:"创建货件记录", detail:`货件 ${shipmentId}，状态 ${status}`, source:"P07"});
    return ok({ptab:"shipments", p7_panel:"shipment", sid:newId, stab:"basic", saved:"shipment_saved"});
  }
  if (action === "shipment_item_save") {
    const sid = ivTrim(form, "sid", 80);
    const s = await scopedRow(db, "iv_shipments", owner, scope, sid);
    if (!s) return fail("货件不存在或不在当前授权范围。");
    const q = {};
    for (const [k, label] of [["boxes","箱数"],["planned_qty","计划数量"],["shipped_qty","发运数量"],["received_qty","接收数量"],["sellable_qty","已转可售数量"],["pending_sellable_qty","待可售数量"],["unreceived_qty","未接收数量"],["damage_qty","损耗/差异数量"]]) {
      const r = ivNumber(form, k, label, {min:0}); if (!r.ok) return fail(r.error); q[k] = r.value ?? 0;
    }
    for (const k of Object.keys(q)) if (k !== "boxes" && !Number.isInteger(q[k]) && Math.abs(q[k] - Math.round(q[k])) > 0.0001) return fail("数量必须为有效数字。");
    if (q.sellable_qty + q.pending_sellable_qty > q.received_qty + 0.001) return fail("已转可售 + 待可售不能超过已接收数量。");
    if (q.received_qty + q.unreceived_qty + q.damage_qty > q.shipped_qty + 0.001) return fail("已接收 + 未接收 + 损耗差异不能超过发运数量；部分接收差异请先核实明细。");
    const exp = dateOrEmpty(form, "expected_sellable_date", "预计可售"); if (!exp.ok) return fail(exp.error);
    const itemId = ivTrim(form, "item_id", 80) || ivUid();
    const now = Math.floor(Date.now()/1000);
    const vals = {...ivScopeCols(owner, scope), asin:ivTrim(form, "asin", 40) || scope.asin, sku:ivTrim(form, "sku", 80) || scope.sku, fnsku:ivTrim(form, "fnsku", 80), boxes:Math.round(q.boxes), planned_qty:q.planned_qty, shipped_qty:q.shipped_qty, received_qty:q.received_qty, sellable_qty:q.sellable_qty, pending_sellable_qty:q.pending_sellable_qty, unreceived_qty:q.unreceived_qty, damage_qty:q.damage_qty, counted_in_snapshot:checked(form, "counted_in_snapshot") ? 1 : 0, expected_sellable_date:exp.value, note:ivTrim(form, "note", 500)};
    const existing = ivTrim(form, "item_id", 80) ? await scopedRow(db, "iv_shipment_items", owner, scope, itemId) : null;
    if (existing) { if (existing.shipment_id !== sid) return fail("货件明细不属于当前货件。"); await ivUpdate(db, "iv_shipment_items", itemId, owner, vals); }
    else await ivInsert(db, "iv_shipment_items", {id:itemId, ...vals, shipment_id:sid});
    await syncShipmentTotals(db, owner, sid);
    await ivInsert(db, "iv_shipment_events", {id:ivUid(), owner_id:owner, shipment_id:sid, event_date:ivToday(), event_type:"item_saved", title:"更新货件明细与接收数量", detail:`发运 ${q.shipped_qty}，接收 ${q.received_qty}，可售 ${q.sellable_qty}，待可售 ${q.pending_sellable_qty}，未接收 ${q.unreceived_qty}，损耗 ${q.damage_qty}；已计入快照 ${checked(form,"counted_in_snapshot") ? "是（不重复计未来供应）" : "否"}`, source:"P07"});
    await ivUpdate(db, "iv_shipments", sid, owner, {updated_at:now});
    return ok({ptab:"shipments", p7_panel:"shipment", sid, stab:"items", saved:"shipment_item_saved"});
  }
  if (action === "shipment_event_add") {
    const sid = ivTrim(form, "sid", 80);
    const s = await scopedRow(db, "iv_shipments", owner, scope, sid);
    if (!s) return fail("货件不存在或不在当前授权范围。");
    const d = dateOrEmpty(form, "event_date", "节点日期"); if (!d.ok) return fail(d.error);
    const title = ivTrim(form, "title", 180); if (!title) return fail("节点标题不能为空。");
    const eventDate = d.value || ivToday();
    await ivInsert(db, "iv_shipment_events", {id:ivUid(), owner_id:owner, shipment_id:sid, event_date:eventDate, event_type:ivTrim(form, "event_type", 40) || "note", title, detail:ivTrim(form, "detail", 1000), source:ivTrim(form, "source", 160) || "人工核实"});
    return ok({ptab:"shipments", p7_panel:"shipment", sid, stab:"tracking", saved:"shipment_event_saved"});
  }
  if (action === "shipment_status") {
    const sid = ivTrim(form, "sid", 80);
    const s = await scopedRow(db, "iv_shipments", owner, scope, sid);
    if (!s) return fail("货件不存在或不在当前授权范围。");
    const st = ivTrim(form, "status", 40); if (!IV_SHIPMENT_STATUS_LABELS[st]) return fail("货件状态无效。");
    const anomaly = form.get("anomaly") !== null ? ivTrim(form, "anomaly", 500) : s.anomaly;
    await ivUpdate(db, "iv_shipments", sid, owner, {status:st, anomaly, updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_shipment_events", {id:ivUid(), owner_id:owner, shipment_id:sid, event_date:ivToday(), event_type:"status", title:`状态更新为 ${IV_SHIPMENT_STATUS_LABELS[st]}`, detail:anomaly || "人工更新", source:"P07"});
    return ok({ptab:"shipments", p7_panel:"shipment", sid, stab:"basic", saved:"shipment_status_saved"});
  }
  if (action === "shipment_fee_save") {
    const sid = ivTrim(form, "sid", 80);
    const s = await scopedRow(db, "iv_shipments", owner, scope, sid);
    if (!s) return fail("货件不存在或不在当前授权范围。");
    const fees = {};
    for (const [k, label] of [["freight_cost","物流运费"],["storage_cost","仓储费"],["other_cost","其他费用"]]) {
      const r = ivNumber(form, k, label, {min:0}); if (!r.ok) return fail(r.error); fees[k] = r.value ?? 0;
    }
    fees.currency = (ivTrim(form, "currency", 8) || "USD").toUpperCase().slice(0, 3);
    fees.note = ivTrim(form, "fee_note", 500);
    fees.source = ivTrim(form, "fee_source", 160) || "人工核实";
    fees.updated_at = new Date().toISOString();
    await ivUpdate(db, "iv_shipments", sid, owner, {fees_json:JSON.stringify(fees), updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_shipment_events", {id:ivUid(), owner_id:owner, shipment_id:sid, event_date:ivToday(), event_type:"fee", title:"更新费用复核", detail:`运费 ${fees.freight_cost}，仓储 ${fees.storage_cost}，其他 ${fees.other_cost} ${fees.currency}`, source:"P07"});
    return ok({ptab:"shipments", p7_panel:"shipment", sid, stab:"fees", saved:"shipment_fee_saved"});
  }
  if (action === "shipment_refresh") {
    const sid = ivTrim(form, "sid", 80);
    const s = await scopedRow(db, "iv_shipments", owner, scope, sid);
    if (!s) return fail("货件不存在或不在当前授权范围。");
    return ok({ptab:"shipments", p7_panel:"shipment", sid, stab:"tracking", saved:"shipment_refresh_local", notice:"已按当前授权数据只读刷新；真实领星/Amazon 货件接口尚未接入，未执行任何外部写入。"});
  }

  // ---------- replenishment plan W24-W27 ----------
  if (action === "plan_start") {
    const pid = ivTrim(form, "pid", 80);
    let existing = pid ? await scopedRow(db, "iv_replenishment_plans", owner, scope, pid) : null;
    if (pid && !existing) return fail("补货计划不存在或不在当前授权范围。");
    if (existing && existing.status !== "draft") return fail("仅草稿可编辑；已审核/生效方案请另建版本。", {ptab:"plans", p7_panel:"plan", pid});
    const name = ivTrim(form, "name", 180) || existing?.name || "补货计划";
    const planType = ivTrim(form, "plan_type", 30) || existing?.plan_type || "regular";
    if (!IV_PLAN_TYPE_LABELS[planType]) return fail("计划类型无效。");
    const psR = dateOrEmpty(form, "plan_start", "计划周期开始"), peR = dateOrEmpty(form, "plan_end", "计划周期结束"), tdR = dateOrEmpty(form, "target_sellable_date", "目标可售日");
    if (!psR.ok) return fail(psR.error); if (!peR.ok) return fail(peR.error); if (!tdR.ok) return fail(tdR.error);
    const ps = psR.value || existing?.period_start || period.start, pe = peR.value || existing?.period_end || period.end;
    if (ps > pe) return fail("计划周期开始不能晚于结束。");
    const target = tdR.value || existing?.target_sellable_date || pe;
    if (target < ps) return fail("目标可售日不能早于计划周期开始。");
    const fvid = ivTrim(form, "forecast_version_id", 80) || existing?.forecast_version_id || "";
    const now = Math.floor(Date.now()/1000);
    if (existing) {
      await ivUpdate(db, "iv_replenishment_plans", existing.id, owner, {name, plan_type:planType, period_start:ps, period_end:pe, coverage_days:Math.max(1, ivDates(ps, pe).length), target_sellable_date:target, forecast_version_id:fvid, note:ivTrim(form, "note", 800), alert_id:existing.alert_id || ivTrim(form, "alert_id", 80), updated_at:now});
      return ok({ptab:"plans", p7_panel:"plan", pid:existing.id, step:"2", saved:"plan_step1_saved"});
    }
    const rows = await allRows(db, `SELECT * FROM iv_replenishment_plans WHERE ${IV_SCOPE_SQL} ORDER BY version DESC`, ...ivScopeArgs(owner, scope));
    const version = (Number(rows[0]?.version) || 0) + 1;
    const id = ivUid();
    await ivInsert(db, "iv_replenishment_plans", {id, ...ivScopeCols(owner, scope), version, name, plan_type:planType, status:"draft", execution_status:"draft", forecast_version_id:fvid, coverage_days:Math.max(1, ivDates(ps, pe).length), period_start:ps, period_end:pe, target_sellable_date:target, note:ivTrim(form, "note", 800), alert_id:ivTrim(form, "alert_id", 80), updated_at:now});
    return ok({ptab:"plans", p7_panel:"plan", pid:id, step:"2", saved:"plan_created"});
  }
  const loadPlanRow = async () => {
    const pid = ivTrim(form, "pid", 80);
    const plan = await scopedRow(db, "iv_replenishment_plans", owner, scope, pid);
    return {pid, plan};
  };

  if (action === "plan_fetch") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "draft") return fail("仅草稿可刷新数据。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const p = planPeriod(plan);
    const data = await loadIvData(db, owner, scope, p);
    const m = buildInventoryModel(data, p, {forecastVersionId:plan.forecast_version_id, targetSellableDate:plan.target_sellable_date});
    if (!m.stock.hasStock) return fail("缺少 FBA 可售库存快照，无法计算补货计划。", {ptab:"plans", p7_panel:"plan", pid, step:"2"});
    if (m.demand.total === null) return fail("缺少完整预测需求（计划预测或有效日均销量），请先维护销量/预测版本。", {ptab:"plans", p7_panel:"plan", pid, step:"2"});
    if (!m.safety.known) return fail(m.safety.note || "缺少安全库存参数，请先在参数抽屉保存并生效。", {ptab:"plans", p7_panel:"plan", pid, step:"2"});
    const snap = planSnapshotFromModel(m);
    const r = m.replenishment;
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {
      forecast_version_id:m.activeForecastVersionId, safety_qty:m.safety.qty, initial_stock:m.stock.fulfillable, total_demand:m.demand.total, existing_supply:m.supplyFuture.total,
      raw_qty:r.available ? r.rawQty : null, qty:r.available ? r.adjustedQty : null, moq:r.available ? r.moq : (m.params?.moq ?? 0), case_pack:r.available ? r.casePack : (m.params?.case_pack ?? 0), adjusted_qty:r.available ? r.adjustedQty : null,
      constraints_json:JSON.stringify(r.available ? {constraints:r.constraints, hardConflict:r.hardConflict, adjustments:r.adjustments} : {available:false, reason:r.reason}), formula_json:JSON.stringify(r.available ? r.formula : {reason:r.reason}),
      data_json:JSON.stringify(snap).slice(0, 90000), timeline_json:JSON.stringify(m.timeline), updated_at:Math.floor(Date.now()/1000)
    });
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"3", saved:"plan_data_fetched"});
  }
  if (action === "plan_analyze") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "draft") return fail("仅草稿可执行方案推演。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const snap = parseJson(plan.data_json, {});
    if (!snap || !snap.period) return fail("请先执行步骤 2 读取库存、销量、供应与约束数据。", {ptab:"plans", p7_panel:"plan", pid, step:"2"});
    const model = ivTrim(form, "model", 160), question = ivTrim(form, "question", 1000);
    const issue = modelIssue(modelRows, model);
    if (issue) return fail(issue, {ptab:"plans", p7_panel:"plan", pid, step:"3"});
    if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", {ptab:"plans", p7_panel:"plan", pid, step:"3"});
    const p = planPeriod(plan);
    const data = await loadIvData(db, owner, scope, p);
    const m = buildInventoryModel(data, p, {forecastVersionId:plan.forecast_version_id, targetSellableDate:plan.target_sellable_date});
    const chosenModel = model || modelRows[0].model;
    const context = {plan:{id:pid, name:plan.name, version:plan.version, type:plan.plan_type, period:snap.period, target_sellable_date:plan.target_sellable_date}, question, snapshot:snap, constraints:{constraints:parseJson(plan.constraints_json, {}).constraints || [], hardConflict:Boolean(parseJson(plan.constraints_json, {}).hardConflict)}, transportPreview:{options:m.transportPreview.options.map(o => ({key:o.key, label:o.label, totalFreight:o.totalFreight, avgPerUnit:o.avgPerUnit, expectedFirstDate:o.expectedFirstDate, expectedFinalDate:o.expectedFinalDate, days:o.days, batches:o.batches})), note:m.transportPreview.note}, p10:{connected:false, note:"P10 知识库未接入"}};
    const prompt = buildPlanPrompt(context);
    const started = Date.now(); let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:5600}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latencyMs = Date.now() - started, provider = result?.provider || "", modelId = result?.model || chosenModel;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await ivRecordAiRun(db, owner, scope, {reportType:"plan_scenarios", planId:pid, provider, modelId, status:"error", error:message, promptSummary:`P07 补货方案 ${plan.name}`, input:{question, plan_id:pid}, latencyMs});
      return fail(`模型调用失败：${message}`, {ptab:"plans", p7_panel:"plan", pid, step:"3"});
    }
    if (!isValidPlanScenarios(result.data)) {
      const message = "模型返回缺少 2–4 个有效补货候选方案（含数量、批次与可售日期），未生成占位情景。";
      await ivRecordAiRun(db, owner, scope, {reportType:"plan_scenarios", planId:pid, provider, modelId, status:"error", error:message, promptSummary:"P07 方案结构校验失败", input:{question, plan_id:pid}, output:result.data || {}, latencyMs});
      return fail(message, {ptab:"plans", p7_panel:"plan", pid, step:"3"});
    }
    const normalized = normalizePlanScenarios(result.data);
    const scenarios = normalized.scenarios.map(s => validateScenarioAgainstModel(s, m));
    const validKeys = new Set(scenarios.map(s => s.key));
    const recommended = validKeys.has(normalized.recommended_key) ? normalized.recommended_key : scenarios[0]?.key || "";
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {scenarios_json:JSON.stringify(scenarios).slice(0,90000), recommended_key:recommended, updated_at:Math.floor(Date.now()/1000)});
    await ivRecordAiRun(db, owner, scope, {reportType:"plan_scenarios", planId:pid, provider, modelId, status:"success", promptSummary:`P07 补货方案情景 ${plan.name}`, input:{question, plan_id:pid, formula:snap.replenishment?.formula}, output:{recommended_key:recommended, reasoning:normalized.reasoning, scenarios}, latencyMs});
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"4", saved:"plan_scenarios_generated"});
  }
  if (action === "plan_select") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "draft") return fail("仅草稿可选择候选方案。", {ptab:"plans", p7_panel:"plan", pid, step:"4"});
    const scenarios = parseJson(plan.scenarios_json, []);
    if (!scenarios.length) return fail("请先生成候选方案情景。", {ptab:"plans", p7_panel:"plan", pid, step:"3"});
    const key = ivTrim(form, "key", 80);
    const selected = scenarios.find(s => s.key === key);
    if (!selected) return fail("候选方案不存在，请重新选择。", {ptab:"plans", p7_panel:"plan", pid, step:"4"});
    const p = planPeriod(plan);
    const data = await loadIvData(db, owner, scope, p);
    const m = buildInventoryModel(data, p, {forecastVersionId:plan.forecast_version_id, targetSellableDate:plan.target_sellable_date});
    const batches = selected.batches?.length ? selected.batches : candidateSupplyTotals(m, selected, plan.target_sellable_date);
    const candidateSim = m.stock.hasStock && m.demand.daily ? simulateInventory({period:p, initial:m.stock.fulfillable, safety:m.safety.known ? m.safety.qty : null, supplyItems:m.supplyFuture.items, demand:m.demand, candidateBatches:batches}) : null;
    const baseSim = m.baseSimulation;
    const avoidedUnits = candidateSim ? ivRound2(Math.max(0, Number(baseSim.maxDeficit || 0) - Number(candidateSim.maxDeficit || 0))) : null;
    const uc = m.unitContribution;
    const avoidedContribution = uc !== null && avoidedUnits !== null ? ivRound2(avoidedUnits * uc) : null;
    const simStd = m.params && Number(m.params.standard_freight_unit || 0) > 0 && Number(m.params.standard_transit_days || 0) > 0 ? ivRound2(Number(selected.qty || 0) * Number(m.params.standard_freight_unit)) : null;
    const incrementalFreight = simStd !== null ? ivRound2(Number(selected.total_freight || 0) - simStd) : null;
    const netBenefit = avoidedContribution !== null && incrementalFreight !== null ? ivRound2(avoidedContribution - incrementalFreight) : null;
    const otherPlans = (data.plans || []).filter(x => x.id !== pid && x.status !== "rejected").slice(0, 6).map(x => ({id:x.id, name:x.name, status:x.status, qty:x.qty, target_sellable_date:x.target_sellable_date}));
    const impact = {
      baseline:{sim:baseSim.simulatable ? {endBalance:baseSim.endBalance, minBalance:baseSim.minBalance, riskDates:baseSim.riskDates, maxDeficit:baseSim.maxDeficit} : {simulatable:false, reason:baseSim.reason}},
      candidate:{sim:candidateSim?.simulatable ? {endBalance:candidateSim.endBalance, minBalance:candidateSim.minBalance, riskDates:candidateSim.riskDates, maxDeficit:candidateSim.maxDeficit, midGap:candidateSim.hasMidGap} : {simulatable:false}, qty:selected.qty, total_freight:selected.total_freight, avg_per_unit:selected.avgPer_unit},
      avoidedUnits, unitContribution:uc, unitContributionSource:uc !== null ? (m.params?.unit_contribution !== null && m.params?.unit_contribution !== undefined ? "P07 参数有效版本" : "P06 最近经营日报") : "缺少边际贡献依据", avoidedContribution, incrementalFreightVsStandard:incrementalFreight, netIncrementalBenefit:netBenefit,
      affected:{eventDays:m.demand.eventDays, otherPlans, p03Targets:(data.p03Targets || []).slice(0,4).map(t => ({stage:t.stage, name:t.name, primary_goal:t.primary_goal, period_start:t.period_start, period_end:t.period_end}))},
      external_write:false, external_authorization_required:["实际采购下单","生产/备货执行","Amazon 货件创建/修改","物流下单/订舱","外部库存或货件写入"],
      internal_sync:{planned_plan_only:true, will_create_tasks_after_approval:true, external_executed:false, note:"内部批准仅生效内部计划与待办，不等于实际采购/Amazon货件/物流下单。"},
      review:{review_date:plan.period_end, knowledge_status:"pending_kb_review", note:"计划结束或执行完成后在 W27 录入实际结果并复盘，知识候选待人工审核。"},
      assumptions:{unitContribution:uc, standardFreightBaseline:simStd, note:"预测与候选基于当前已录入数据与参数；不保证排名或盈利，需人工复核。"},
      generated_at:new Date().toISOString()
    };
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {selected_scenario_json:JSON.stringify({...selected, validation:{...selected.validation, candidateSim:candidateSim ? {endBalance:candidateSim.endBalance, minBalance:candidateSim.minBalance, riskDates:candidateSim.riskDates, hasMidGap:candidateSim.hasMidGap, maxDeficit:candidateSim.maxDeficit} : null}}), impact_json:JSON.stringify(impact).slice(0,90000), updated_at:Math.floor(Date.now()/1000)});
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"5", saved:"plan_scenario_selected"});
  }
  if (action === "plan_build_items") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "draft") return fail("仅草稿可生成执行清单。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const selected = parseJson(plan.selected_scenario_json, {});
    if (!selected.key) return fail("请先在步骤 4 选择候选方案。", {ptab:"plans", p7_panel:"plan", pid, step:"4"});
    const p = planPeriod(plan);
    const timeline = parseJson(plan.timeline_json, {});
    const constraints = parseJson(plan.constraints_json, {});
    const formula = parseJson(plan.formula_json, {});
    const data = await loadIvData(db, owner, scope, p);
    const m = buildInventoryModel(data, p, {forecastVersionId:plan.forecast_version_id, targetSellableDate:plan.target_sellable_date});
    const batches = candidateSupplyTotals(m, selected, plan.target_sellable_date).map((b, i) => ({...b, batch_no:i + 1, constraints_json:JSON.stringify(selected.validation?.constraints || [])}));
    await runDb(db, "DELETE FROM iv_replenishment_batches WHERE plan_id=? AND owner_id=?", pid, owner);
    for (const b of batches) {
      await ivInsert(db, "iv_replenishment_batches", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, batch_no:b.batch_no, transport_mode:b.transport_mode, qty:b.qty, unit_freight:b.unit_freight, freight_total:ivRound2(b.qty * b.unit_freight), expected_sellable_date:b.expected_sellable_date, expected_ship_date:b.expected_ship_date, expected_arrival_date:b.expected_arrival_date, production_start_date:timeline.latestStartDate || "", purchase_confirm_date:timeline.latestStartDate || "", status:"planned", constraints_json:b.constraints_json, note:""});
    }
    await runDb(db, "DELETE FROM iv_replenishment_plan_items WHERE plan_id=? AND owner_id=?", pid, owner);
    const items = [
      {item_type:"hypothesis", title:"数据快照与预测版本", detail:`预测版本 ${plan.forecast_version_id || "基础预测"}；周期 ${plan.period_start}~${plan.period_end}；逐日模拟基准期末 ${m.baseSimulation.endBalance ?? "缺失"}，首次缺口 ${m.baseSimulation.firstShortage?.date || "无"}`, old_value:"", new_value:String(m.demand.versionName || "基础预测"), sort_order:1},
      {item_type:"quantity", title:"补货数量公式", detail:formula.textWithValues || "缺少数量公式", old_value:String(plan.raw_qty ?? ""), new_value:String(selected.qty ?? plan.qty ?? ""), sort_order:2},
      {item_type:"timeline", title:"供应周期与最晚启动", detail:`${timeline.serialFormula || "周期缺失"}；最晚采购确认 ${timeline.latestStartDate || "缺失"}；目标可售日 ${timeline.targetSellableDate || plan.target_sellable_date}${timeline.missed ? "；常规周期已来不及" : ""}`, old_value:"", new_value:timeline.latestStartDate || "", sort_order:3},
      ...batches.map((b, i) => ({item_type:"batch", title:`补货批次 ${i + 1}：${IV_TRANSPORT_LABELS[b.transport_mode] || b.transport_mode} ${b.qty} 件`, detail:`预计可售日 ${b.expected_sellable_date || "缺失"}；单件运费 ${b.unit_freight}；运费小计 ${ivRound2(b.qty * b.unit_freight)}；预计发运 ${b.expected_ship_date || "待定"}`, old_value:"", new_value:`${b.qty} 件 @ ${b.expected_sellable_date || "日期缺失"}`, sort_order:4 + i})),
      {item_type:"constraints", title:"约束与逐日候选校验", detail:(selected.validation?.constraints || []).map(c => `${c.ok ? "通过" : "冲突"}：${c.detail}`).join("；") || "未提供约束校验；请在步骤 3 重新推演", old_value:constraints.hardConflict ? "存在冲突" : "", new_value:selected.validation?.hardConflict ? "存在冲突，禁止直接批准" : "无硬冲突（仍需人工复核）", sort_order:20},
      {item_type:"external_permission", title:"外部执行需独立授权", detail:"内部批准仅生效内部计划与 09 待办；实际采购下单、生产备货、Amazon 货件创建/修改、物流订舱/下单均需独立明确授权，AI-2 当前不执行外部写入。", old_value:"未授权", new_value:"需独立授权", sort_order:21},
      {item_type:"review", title:"W27 执行与效果复核", detail:`计划期末 ${plan.period_end} 复核实际采购/可售日期、数量、运费、断货天数、销量与利润；结论写入复盘并标记 pending_kb_review。`, old_value:"", new_value:plan.period_end, sort_order:22},
      ...((selected.tasks || []).map((t, i) => ({item_type:"task", title:t.title || `人工任务 ${i + 1}`, detail:t.description || "", old_value:"", new_value:"待人工执行", sort_order:30 + i})))
    ];
    for (const it of items) await ivInsert(db, "iv_replenishment_plan_items", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, ...it, status:"pending"});
    const impact = parseJson(plan.impact_json, {});
    impact.items_summary = {count:items.length, batches:batches.map(b => ({batch_no:b.batch_no, mode:b.transport_mode, qty:b.qty, expected_sellable_date:b.expected_sellable_date, freight:ivRound2(b.qty * b.unit_freight)}))};
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {impact_json:JSON.stringify(impact).slice(0,90000), qty:selected.qty ?? plan.qty, adjusted_qty:selected.qty ?? plan.adjusted_qty, moq:m.params?.moq ?? plan.moq, case_pack:m.params?.case_pack ?? plan.case_pack, timeline_json:JSON.stringify(timeline), updated_at:Math.floor(Date.now()/1000)});
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"6", saved:"plan_items_built"});
  }
  if (action === "plan_submit") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "draft") return fail("仅草稿方案可提交审核。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const items = await allRows(db, `SELECT * FROM iv_replenishment_plan_items WHERE ${IV_SCOPE_SQL} AND plan_id=?`, ...ivScopeArgs(owner, scope), pid);
    if (!items.length) return fail("请先在步骤 5 生成执行事项与审核清单。", {ptab:"plans", p7_panel:"plan", pid, step:"5"});
    const opinion = ivTrim(form, "opinion", 800);
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {status:"pending_review", updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_plan_reviews", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, decision:"submitted", opinion:opinion || "提交人工审核", reviewer:"管理员"});
    await createPlanAlertIfMissing(db, owner, scope, plan);
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"6", saved:"plan_submitted"});
  }
  if (action === "plan_review") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "pending_review") return fail("当前状态不可重复审核。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const decision = ivTrim(form, "decision", 20), opinion = ivTrim(form, "opinion", 1000);
    if (!["approve","reject"].includes(decision)) return fail("审核决定无效。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    if (decision === "reject" && !opinion) return fail("驳回必须填写审核意见。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const now = Math.floor(Date.now()/1000);
    if (decision === "reject") {
      await ivUpdate(db, "iv_replenishment_plans", pid, owner, {status:"rejected", updated_at:now});
      await ivInsert(db, "iv_plan_reviews", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, decision:"rejected", opinion, reviewer:"管理员"});
      const al = await oneRow(db, `SELECT * FROM iv_alerts WHERE ${IV_SCOPE_SQL} AND dedupe_key=?`, ...ivScopeArgs(owner, scope), "pending_plan:" + pid);
      if (al) { await ivUpdate(db, "iv_alerts", al.id, owner, {status:"resolved", resolution:"计划已驳回，原有效方案保持不变", updated_at:now}); await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:al.id, event_type:"closed", note:"补货计划驳回，原方案继续有效", actor:"管理员"}); }
      return ok({ptab:"plans", p7_panel:"plan", pid, step:"6", saved:"plan_rejected"});
    }
    const constraints = parseJson(plan.constraints_json, {}), selected = parseJson(plan.selected_scenario_json, {});
    const scenarioConflict = Boolean(selected.validation?.hardConflict);
    if (constraints.hardConflict || scenarioConflict) {
      const bad = [...(constraints.constraints || []), ...(selected.validation?.constraints || [])].filter(c => !c.ok && c.hard).map(c => c.detail);
      return fail(`存在未解决的硬约束冲突，不能强行批准：${[...new Set(bad)].join("；") || "仓容/资金/批次日期冲突"}`, {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    }
    const items = await allRows(db, `SELECT * FROM iv_replenishment_plan_items WHERE ${IV_SCOPE_SQL} AND plan_id=? ORDER BY sort_order`, ...ivScopeArgs(owner, scope), pid);
    if (!items.length) return fail("缺少执行事项与审核清单。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const prior = await allRows(db, `SELECT * FROM iv_replenishment_plans WHERE ${IV_SCOPE_SQL} AND id!=? AND status='approved'`, ...ivScopeArgs(owner, scope), pid);
    for (const old of prior) await ivUpdate(db, "iv_replenishment_plans", old.id, owner, {status:"archived", archived_at:now, updated_at:now});
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {status:"approved", execution_status:"pending_purchase", approved_at:now, updated_at:now});
    await ivInsert(db, "iv_plan_reviews", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, decision:"approved", opinion:opinion || "审核通过（内部生效）", reviewer:"管理员"});
    for (const it of items) await ivUpdate(db, "iv_replenishment_plan_items", it.id, owner, {status:"approved"});
    let taskCount = 0;
    const taskSpecs = [];
    const batches = await allRows(db, `SELECT * FROM iv_replenishment_batches WHERE ${IV_SCOPE_SQL} AND plan_id=? ORDER BY batch_no`, ...ivScopeArgs(owner, scope), pid);
    const pidShort = pid.replace(/-/g, "").slice(0, 10);
    for (const b of (batches.length ? batches : candidateSupplyTotals(parseJson(plan.data_json, {}), selected, plan.target_sellable_date).map((x, i) => ({...x, batch_no:i + 1})))) {
      taskSpecs.push({suffix:`batch-${b.batch_no}`, relation:"pending_external", priority:1, day:b.purchase_confirm_date || plan.period_start, title:`[P07] 采购/备货执行待人工确认（非外部写入）：${plan.name} 批次 ${b.batch_no}`, detail:`数量 ${b.qty} 件；运输方式 ${IV_TRANSPORT_LABELS[b.transport_mode] || b.transport_mode}；目标可售日 ${b.expected_sellable_date}；最晚采购确认 ${b.purchase_confirm_date || "待定"}。\n请人工确认供应商、合同、资金与实际排产；AI-2 未执行采购下单、生产或物流操作。`});
    }
    taskSpecs.push({suffix:"external-permission", relation:"external_pending", priority:1, day:plan.period_start, title:`[P07] 确认外部采购/货件/物流独立授权：${plan.name}`, detail:"内部批准已生效；实际采购下单、Amazon 货件创建/修改、物流订舱/下单需独立、明确的接口授权、能力校验与执行前后核对。当前 AI-2 不执行外部写入，仅保留待执行任务。"});
    taskSpecs.push({suffix:"review", relation:"review", priority:2, day:plan.period_end, title:`[P07] 补货计划执行与效果复核：${plan.name}`, detail:`计划期末 ${plan.period_end} 复核实际采购/可售日期、数量、运费、断货天数、销量、利润与偏差，并写入 W27 复盘；知识候选标记 pending_kb_review。`});
    for (const t of taskSpecs) {
      const taskId = `ivp-${pidShort}-${t.suffix}`;
      const created = await ivCreateTask(db, owner, scope, product, customerName, {id:taskId, title:t.title.slice(0, 220), instructions:t.detail, priority:t.priority, plannedDay:t.day, analysis:{source:"P07", plan_id:pid, relation:t.relation}});
      const existingLink = await oneRow(db, "SELECT * FROM iv_plan_task_links WHERE owner_id=? AND plan_id=? AND task_id=?", owner, pid, taskId);
      if (!existingLink) await ivInsert(db, "iv_plan_task_links", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, task_id:taskId, status:"active"});
      else await ivUpdate(db, "iv_plan_task_links", existingLink.id, owner, {status:"active"});
      taskCount++;
    }
    const impact = parseJson(plan.impact_json, {});
    impact.internal_sync = {synced_at:new Date().toISOString(), internal_plan_effective:true, execution_status:"pending_purchase", task_count:taskCount, external_executed:false, note:"仅内部计划与09待办生效；实际采购/Amazon货件/物流未执行，需独立授权。"};
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {impact_json:JSON.stringify(impact).slice(0,90000)});
    const al = await oneRow(db, `SELECT * FROM iv_alerts WHERE ${IV_SCOPE_SQL} AND dedupe_key=?`, ...ivScopeArgs(owner, scope), "pending_plan:" + pid);
    if (al) { await ivUpdate(db, "iv_alerts", al.id, owner, {status:"resolved", resolution:"内部计划已审核生效；原历史版本保留，外部执行仍需独立授权", updated_at:now}); await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:al.id, event_type:"closed", note:"计划审核通过（内部生效）", actor:"管理员"}); }
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"6", saved:"plan_approved"});
  }
  if (action === "plan_new_version") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    const rows = await allRows(db, `SELECT * FROM iv_replenishment_plans WHERE ${IV_SCOPE_SQL} ORDER BY version DESC`, ...ivScopeArgs(owner, scope));
    const version = (Number(rows[0]?.version) || 0) + 1;
    const id = ivUid();
    await ivInsert(db, "iv_replenishment_plans", {id, ...ivScopeCols(owner, scope), version, name:`${plan.name} · 优化候选`.slice(0,180), plan_type:plan.plan_type, status:"draft", execution_status:"draft", forecast_version_id:plan.forecast_version_id, coverage_days:plan.coverage_days, period_start:plan.period_start, period_end:plan.period_end, target_sellable_date:plan.target_sellable_date, safety_qty:plan.safety_qty, initial_stock:plan.initial_stock, total_demand:plan.total_demand, existing_supply:plan.existing_supply, raw_qty:plan.raw_qty, qty:plan.qty, moq:plan.moq, case_pack:plan.case_pack, adjusted_qty:plan.adjusted_qty, constraints_json:plan.constraints_json, formula_json:plan.formula_json, data_json:plan.data_json, timeline_json:plan.timeline_json, base_plan_id:plan.id, alert_id:plan.alert_id, note:plan.note, updated_at:Math.floor(Date.now()/1000)});
    return ok({ptab:"plans", p7_panel:"plan", pid:id, step:"3", saved:"plan_version_created"});
  }
  if (action === "plan_execution_update") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "approved") return fail("仅内部生效计划可更新执行状态。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const st = ivTrim(form, "execution_status", 30);
    if (!IV_EXEC_LABELS[st]) return fail("执行状态无效。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {execution_status:st, updated_at:Math.floor(Date.now()/1000)});
    await ivInsert(db, "iv_plan_reviews", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, decision:"execution_update", opinion:`执行状态更新为：${IV_EXEC_LABELS[st]}（内部记录，不代表系统执行外部操作）`, reviewer:"管理员"});
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"6", saved:"plan_execution_updated"});
  }
  if (action === "plan_cancel") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (["archived","rejected"].includes(plan.status)) return fail("该计划已结束或归档。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const opinion = ivTrim(form, "opinion", 800);
    if (!opinion) return fail("取消/归档计划必须填写原因。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const now = Math.floor(Date.now()/1000);
    await ivUpdate(db, "iv_replenishment_plans", pid, owner, {status:"archived", execution_status:"cancelled", archived_at:now, updated_at:now});
    await ivInsert(db, "iv_plan_reviews", {id:ivUid(), ...ivScopeCols(owner, scope), plan_id:pid, decision:"cancelled", opinion, reviewer:"管理员"});
    const al = await oneRow(db, `SELECT * FROM iv_alerts WHERE ${IV_SCOPE_SQL} AND dedupe_key=?`, ...ivScopeArgs(owner, scope), "pending_plan:" + pid);
    if (al && al.status !== "resolved") { await ivUpdate(db, "iv_alerts", al.id, owner, {status:"resolved", resolution:`计划取消：${opinion}`, updated_at:now}); await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:al.id, event_type:"closed", note:"补货计划取消归档", actor:"管理员"}); }
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"6", saved:"plan_cancelled"});
  }
  if (action === "plan_external_execute") {
    return fail("外部采购/Amazon货件/物流写入未获独立授权，AI-2 不执行任何外部操作。", {ptab:"plans", p7_panel:"plan"});
  }
  if (action === "review_add") {
    const {pid, plan} = await loadPlanRow();
    if (!plan) return fail("补货计划不存在或不在当前授权范围。", {ptab:"plans"});
    if (plan.status !== "approved") return fail("仅内部生效计划可录入 W27 执行与效果复核。", {ptab:"plans", p7_panel:"plan", pid, step:"6"});
    const title = ivTrim(form, "title", 200) || `执行与效果复核：${plan.name}`;
    const dates = {};
    for (const [k, label] of [["review_date","复核日期"],["period_start","复核开始"],["period_end","复核结束"],["actual_purchase_date","实际采购日期"],["actual_sellable_date","实际可售日期"]]) {
      const r = dateOrEmpty(form, k, label); if (!r.ok) return fail(r.error); dates[k] = r.value;
    }
    if (!dates.review_date) dates.review_date = ivToday();
    if (!dates.period_start) dates.period_start = plan.period_start;
    if (!dates.period_end) dates.period_end = plan.period_end;
    const nums = {};
    for (const [k, label] of [["actual_qty","实际补货数量"],["actual_freight","实际运费"],["actual_stockout_days","实际断货天数"],["actual_sales","实际销量"],["actual_profit","实际利润"]]) {
      const r = ivNumber(form, k, label); if (!r.ok) return fail(r.error); nums[k] = r.value;
    }
    const conclusion = ivTrim(form, "conclusion", 1200), lessons = ivTrim(form, "lessons", 1200);
    if (!conclusion) return fail("请填写执行与效果复核结论。");
    if (!lessons) return fail("请填写经验与改进建议（将与 pending_kb_review 标记一起保存）。");
    const timeline = parseJson(plan.timeline_json, {});
    const impact = parseJson(plan.impact_json, {});
    const variance = {
      qty_vs_plan: nums.actual_qty !== null && plan.qty !== null ? ivRound2(nums.actual_qty - plan.qty) : null,
      purchase_date_latest: timeline.latestStartDate || "", actual_purchase_date:dates.actual_purchase_date || "",
      purchase_delay_days:dates.actual_purchase_date && timeline.latestStartDate ? Math.max(0, ivDiffDaysCompat(dates.actual_purchase_date, timeline.latestStartDate)) : null,
      sellable_date_target:plan.target_sellable_date || "", actual_sellable_date:dates.actual_sellable_date || "",
      sellable_delay_days:dates.actual_sellable_date && plan.target_sellable_date ? Math.max(0, ivDiffDaysCompat(dates.actual_sellable_date, plan.target_sellable_date)) : null,
      freight_planned:impact.candidate?.total_freight ?? null, actual_freight:nums.actual_freight,
      planned_avoided_shortage:impact.avoidedUnits ?? null, actual_stockout_days:nums.actual_stockout_days,
      note:"偏差为程序按已填数值计算；其他因素需在结论中说明。"
    };
    const id = ivUid();
    await ivInsert(db, "iv_execution_reviews", {id, ...ivScopeCols(owner, scope), plan_id:pid, title, review_date:dates.review_date, period_start:dates.period_start, period_end:dates.period_end, actual_purchase_date:dates.actual_purchase_date, actual_sellable_date:dates.actual_sellable_date, actual_qty:nums.actual_qty, actual_freight:nums.actual_freight, actual_stockout_days:nums.actual_stockout_days, actual_sales:nums.actual_sales, actual_profit:nums.actual_profit, variance_json:JSON.stringify(variance), conclusion, lessons, knowledge_status:"pending_kb_review"});
    if (checked(form, "complete_plan")) await ivUpdate(db, "iv_replenishment_plans", pid, owner, {execution_status:"completed", updated_at:Math.floor(Date.now()/1000)});
    const al = await oneRow(db, `SELECT * FROM iv_alerts WHERE ${IV_SCOPE_SQL} AND dedupe_key=?`, ...ivScopeArgs(owner, scope), "plan_effect_review:" + pid);
    if (al) { await ivUpdate(db, "iv_alerts", al.id, owner, {status:"resolved", resolution:"已录入 W27 执行与效果复核；知识候选 pending_kb_review", updated_at:Math.floor(Date.now()/1000)}); await ivInsert(db, "iv_alert_events", {id:ivUid(), owner_id:owner, alert_id:al.id, event_type:"closed", note:"复盘已录入", actor:"管理员"}); }
    return ok({ptab:"plans", p7_panel:"plan", pid, step:"6", saved:"review_saved"});
  }

  return fail("不支持的 P07 操作类型。");
}

function ivDiffDaysCompat(a, b) {
  if (!isDateStr(a) || !isDateStr(b)) return null;
  const [ay, am, ad] = a.split("-").map(Number), [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
}

async function syncShipmentTotals(db, owner, sid) {
  const items = await allRows(db, "SELECT * FROM iv_shipment_items WHERE shipment_id=? AND owner_id=?", sid, owner);
  if (!items.length) return;
  const sum = f => items.reduce((a, i) => a + Number(i[f] || 0), 0);
  await runDb(db, "UPDATE iv_shipments SET planned_ship_qty=?, actual_ship_qty=?, received_qty=?, sellable_qty=?, pending_sellable_qty=?, unreceived_qty=?, damage_qty=?, updated_at=? WHERE id=? AND owner_id=?",
    sum("planned_qty"), sum("shipped_qty"), sum("received_qty"), sum("sellable_qty"), sum("pending_sellable_qty"), sum("unreceived_qty"), sum("damage_qty"), Math.floor(Date.now() / 1000), sid, owner);
}