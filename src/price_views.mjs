import {profileCostValue,profileCostSourceSummary} from "./profile_costs.mjs";
import {fmtNum, fmtCurrency, fmtPct, fmtRatio, parseJson, isDateStr, daysInclusive} from "./keywords_core.mjs";
import {modelSelectOptions, periodHidden, statusBadge} from "./keywords_view.mjs";
import {renderPriceOverlay} from "./price_overlays.mjs";
import {
  PRICE_TYPE_LABELS, PRICE_TYPES, REPORT_TYPE_LABELS, PLAN_STATUS_LABELS, ALERT_STATUS_LABELS, ALERT_TYPE_LABELS, CALC_TYPE_LABELS,
  normalizePpPeriod, ppPeriodParams, loadPpData, ownPriceInfo, competitorPricing, activeCostVersion, latestPriceRecord,
  enrichDailyRows, aggregateProfit, adMetricsFrom, safeDiv, round2
} from "./price_core.mjs";

const e = v => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const money = (v, cur = "USD") => v === null || v === undefined || !Number.isFinite(Number(v)) ? "—" : fmtCurrency(v, cur);
const pct = v => v === null || v === undefined || !Number.isFinite(Number(v)) ? "—" : fmtPct(v);
const num = (v, d = 2) => v === null || v === undefined || !Number.isFinite(Number(v)) ? "—" : fmtNum(v, d);
const missing = (text = "待获取") => `<span class="m5-missing">${e(text)}</span>`;
const badge = (text, tone = "") => statusBadge(text, tone);

export const PP_CSS = `
.p6-chart-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(235px,1fr));gap:10px;margin:10px 0}.p6-chart-card{border:1px solid #dfe7f2;border-radius:9px;padding:8px 10px;background:#fff}.p6-chart-card h4{margin:0 0 2px;font-size:13px}.p6-chart-card small{color:#6b7d94;font-size:11px}.p6-chart-svg{width:100%;height:72px;display:block;margin-top:4px;overflow:visible}.p6-chart-svg .line{fill:none;stroke:#315fa8;stroke-width:2}.p6-chart-svg .grid{stroke:#e8edf4;stroke-width:1}.p6-chart-svg .dot{fill:#315fa8}.p6-chart-axis{font-size:10px;color:#7a8aa0;display:flex;justify-content:space-between}
.p6-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}.p6-metric-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:10px;margin:12px 0}.p6-metric{display:block;padding:13px 14px;border:1px solid #dfe7f2;border-radius:10px;background:#fbfdff;text-decoration:none;color:#1c293d}.p6-metric:hover{border-color:#8fa8d8;background:#f5f9ff}.p6-metric-label{display:block;font-size:12px;color:#5b6d84;margin-bottom:6px}.p6-metric strong{display:block;font-size:20px;line-height:1.35;overflow-wrap:anywhere}.p6-metric strong small{font-size:12px;font-weight:400;color:#5b6d84}.p6-metric small{display:block;font-size:12px;color:#6b7d94;margin-top:5px;line-height:1.5;overflow-wrap:anywhere}
.p6-steps{display:flex;gap:6px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid #e3eaf3;margin-bottom:10px;position:sticky;top:0;background:#fff;z-index:4}.p6-step{font-size:12px;text-decoration:none;padding:5px 9px;border:1px solid #d7e1ef;border-radius:999px;color:#40536e;background:#fff}.p6-step[aria-current="page"]{background:#284e89;color:#fff;border-color:#284e89}.p6-step.done{background:#e8f6ee;border-color:#9fd0b1;color:#17633d}
.p6-wizard{display:flex;flex-direction:column;gap:10px}.p6-wizard-footer{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;border-top:1px solid #e3eaf3;padding-top:10px;margin-top:10px}.p6-callout{border:1px solid #dce6f4;background:#f7faff;border-radius:8px;padding:9px 12px;font-size:13px;margin:8px 0}.p6-callout.warn{border-color:#e3c279;background:#fffaf0}.p6-kv{display:grid;grid-template-columns:150px minmax(0,1fr);gap:4px 10px;font-size:13px;margin:6px 0}.p6-kv dt{color:#5b6d84}.p6-kv dd{margin:0;overflow-wrap:anywhere}.p6-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:10px}.p6-section-title{font-size:16px;margin:0 0 6px}.p6-day-link{color:#2458c6;text-decoration:none}.p6-day-link:hover{text-decoration:underline}.p6-bar{height:7px;border-radius:4px;background:#e8eef7;overflow:hidden;margin-top:4px}.p6-bar>span{display:block;height:100%;background:#3d6fb8}.p6-alert-card{border:1px solid #dfe7f2;border-radius:9px;padding:10px 12px;margin:8px 0;background:#fbfdff}.p6-alert-card.high{border-color:#e0aaa5;background:#fff8f7}.p6-alert-card.medium{border-color:#e3c279;background:#fffbf2}.p6-review-row{border-top:1px dashed #dfe7f2;padding:8px 0}.p6-tag{display:inline-block;font-size:11px;padding:1px 6px;border-radius:4px;background:#eef3fa;color:#33527c;margin-right:4px}.p6-mini{font-size:12px;color:#6b7d94}.p6-chart-wrap{overflow-x:auto}@media(max-width:760px){.p6-kv{grid-template-columns:1fr}.p6-grid2{grid-template-columns:1fr}}
`;

function savedText(code, q) {
  const map = {
    price_saved:"价格记录已保存，旧版本保留在历史中。", price_archived:"价格记录已归档（历史保留）。", daily_saved:"经营日报已保存。", cost_activated:"新成本版本已保存并生效，旧版本归档保留。", cost_draft_saved:"成本版本已保存为草稿（未生效）。", activity_eligible:"活动资格检查通过（基于当前已录入规则与成本）。", activity_ineligible:"活动资格检查未通过，请查看检查项。", activity_needs_review:"活动已保存，部分规则/成本/库存缺失需人工核实。", ref_plan_saved:"参考价维护计划已保存并同步参考价记录。", simulation_saved:"测算已保存（测算本身不生效，不写外部价格）。", alerts_scanned:`预警扫描完成：新增 ${q.get("count") || "0"} 条/更新。`, alert_observing:"预警已标记为继续观察。", alert_recalculated:"已按最新数据重新测算。", alert_task_created:"已创建 09 专项人工任务。", alert_task_exists:"该预警已关联专项任务。", alert_plan_created:"已生成价格计划草稿，请继续第 2 步。", alert_plan_exists:"该预警已关联价格计划。", alert_resolved:"已记录处理结果并关闭预警。", analysis_done:"AI 综合判断已完成并保存报告。", analysis_done_task:"AI 分析已完成并创建 09 人工任务。", analysis_task_created:"已从报告创建 09 人工任务。", analysis_task_exists:"该报告已关联 09 任务。", plan_created:"计划草稿已创建，请继续第 2 步。", plan_fetched:"数据与知识快照已获取（含缺口说明）。", plan_analyzed:"AI 多情景推演已完成，请选择情景。", plan_selected:"候选情景已选定，生成影响分析。", plan_items_built:"具体方案项与审核清单已生成。", plan_items_exist:"方案项已存在。", plan_submitted:"方案已提交审核，未批准前不替换生效方案。", plan_rejected:"方案已驳回，原生效方案保留。", plan_approved:"方案审核通过并内部生效；已同步内部计划价与人工任务，外部写入仍需独立授权。", plan_version_created:"已创建新候选版本，原版本保留。", review_added:"效果复核记录已保存（待知识审核）。"
  };
  return map[code] || code || "";
}

function dateList(start, end) {
  const out = [];
  if (!isDateStr(start) || !isDateStr(end)) return out;
  const n = Math.min(120, daysInclusive(start, end));
  const [y, m, d] = start.split("-").map(Number);
  for (let i = 0; i < n; i++) out.push(new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
  return out;
}
export function p6ChartSvg(days, valueFor, { invert = false, format = v => num(v, 2), emptyText = "无数据" } = {}) {
  const points = days.map(date => ({date, value:valueFor(date)}));
  const valid = points.filter(p => p.value !== null && p.value !== undefined && Number.isFinite(Number(p.value)));
  if (!valid.length) return `<span class="m5-missing">${e(emptyText)}</span>`;
  const W = 220, H = 72, padX = 8, padY = 10;
  const vals = valid.map(p => Number(p.value));
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const x = i => padX + (points.length <= 1 ? (W - padX * 2) / 2 : i * (W - padX * 2) / (points.length - 1));
  const y = v => padY + ((invert ? (max - v) : (v - min)) / span) * (H - padY * 2);
  const mapped = points.map((p, i) => ({...p, x:x(i), y:p.value === null || p.value === undefined || !Number.isFinite(Number(p.value)) ? null : y(Number(p.value))}));
  let segs = [], cur = [];
  for (const p of mapped) { if (p.y === null) { if (cur.length > 1) segs.push(cur); cur = []; } else cur.push(p); }
  if (cur.length > 1) segs.push(cur);
  const lines = segs.map(seg => `<polyline class="line" points="${seg.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}"></polyline>`).join("");
  const dots = mapped.map(p => p.y === null ? "" : `<circle class="dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.4"><title>${e(p.date)}：${e(format(p.value))}</title></circle>`).join("");
  const axis = `<div class="p6-chart-axis"><span>${e(points[0]?.date || "")}</span><span>${e(format(valid[0].value))} ~ ${e(format(valid[valid.length - 1].value))}</span><span>${e(points[points.length - 1]?.date || "")}</span></div>`;
  return `<svg class="p6-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="日趋势"><line class="grid" x1="${padX}" y1="${padY}" x2="${W - padX}" y2="${padY}"></line><line class="grid" x1="${padX}" y1="${H / 2}" x2="${W - padX}" y2="${H / 2}"></line><line class="grid" x1="${padX}" y1="${H - padY}" x2="${W - padX}" y2="${H - padY}"></line>${lines}${dots}${valid.length === 1 ? `<text x="${padX}" y="${H - 2}" font-size="9" fill="#6b7d94">仅 1 个有效点，不连线</text>` : ""}</svg>${axis}`;
}

export async function renderPricePage({url, product, scope, esc, productHref, formatUtcTime, db, owner, modelRows}) {
  const q = url.searchParams;
  const period = normalizePpPeriod(q);
  const data = await loadPpData(db, owner, scope, period);
  const costVersion = activeCostVersion(data.costVersions, period.end);
  const rows = enrichDailyRows(data, period, costVersion);
  const metrics = aggregateProfit(rows);
  const own = ownPriceInfo(data, period);
  const caliber = q.get("p6_caliber") || own.caliber || "sale";
  const comp = competitorPricing(data, period, caliber);
  const ad = adMetricsFrom(metrics.A, metrics);
  const tab = q.get("ptab") || "overview";
  const panel = q.get("p6_panel") || "";
  const formAction = productHref(product, "/products/price-profit");
  const baseQuery = {store:product.storeId, asin:product.asin, sku:product.sku, ...ppPeriodParams(period)};
  const href = (extra = {}, hash = "") => productHref(product, "/products/price-profit", {...ppPeriodParams(period), ...extra}) + hash;
  const closeHref = href({ptab:tab}, "#p6-root");
  const fmtTime = typeof formatUtcTime === "function" ? formatUtcTime : v => String(v || "");
  const err = q.get("error") || "", saved = q.get("saved") || "";
  const navTab = (key, label) => `<a href="${e(href({ptab:key}))}"${tab === key ? ' aria-current="page"' : ""}>${e(label)}</a>`;
  const periodForm = `<form method="get" action="/products/price-profit" class="m5-period-form">
    <input type="hidden" name="store" value="${e(product.storeId)}"><input type="hidden" name="asin" value="${e(product.asin)}"><input type="hidden" name="sku" value="${e(product.sku)}"><input type="hidden" name="ptab" value="${e(tab)}">
    <label>周期模式<select name="period_mode"><option value="month"${period.mode === "month" ? " selected" : ""}>按月（UTC）</option><option value="custom"${period.mode === "custom" ? " selected" : ""}>自定义日期</option></select></label>
    <label>月份<input type="month" name="month" value="${e(period.mode === "month" ? period.month : period.start.slice(0, 7))}"></label>
    <label>开始日期<input type="date" name="ps" value="${e(period.mode === "custom" ? period.start : "")}"></label>
    <label>结束日期<input type="date" name="pe" value="${e(period.mode === "custom" ? period.end : "")}"></label>
    <label>价格口径<input name="p6_caliber" value="${e(caliber)}" size="8" placeholder="sale"></label>
    <button type="submit">应用周期</button>
    <span class="m5-muted">W01：${e(period.start)} 至 ${e(period.end)}（UTC） · 对比期 ${e(period.previousStart)}~${e(period.previousEnd)} · 美国站</span>
  </form>`;

  const priceRecordsByType = {};
  for (const r of data.records.filter(r => r.status !== "archived")) (priceRecordsByType[r.price_type] ||= []).push(r);
  const activeRef = (data.refPlans || []).find(p => p.status === "active") || null;
  const activePlan = (data.plans || []).find(p => p.status === "approved") || null;

  const metricCards = `<section class="p6-metric-grid" aria-label="01 价格与利润概况（W02）">
    <a class="p6-metric" href="${e(href({p6_panel:"metric", mkind:"price"}, "#p6-drawer"))}"><span class="p6-metric-label">自身实际售价 / 竞品偏差</span><strong>${own.price == null ? missing("待录入") : money(own.price)}</strong><small>${own.price != null && comp.average != null ? `竞品均价 ${money(comp.average)} · 偏差 ${pct((own.price - comp.average) / comp.average)}` : "竞品有效样本不足，偏差不可计算"}<br>${e(own.source)}</small></a>
    <a class="p6-metric" href="${e(href({p6_panel:"competitors"}, "#p6-drawer"))}"><span class="p6-metric-label">竞品均价 / 区间 / 覆盖（W05/W06）</span><strong>${comp.average == null ? missing("无有效竞品价") : money(comp.average)}</strong><small>区间 ${comp.min == null ? "—" : money(comp.min) + " ~ " + money(comp.max)} · 覆盖 ${comp.valid.length}/${comp.activeCount}${comp.coverage != null ? `（${pct(comp.coverage)}）` : ""}<br>口径：${e(caliber)}（自身不计入均价）</small></a>
    <a class="p6-metric" href="${e(href({ptab:"ads"}, "#p6-root"))}"><span class="p6-metric-label">广告 CPA / 综合订单广告成本 / 单件广告成本</span><strong>${metrics.cpa == null ? missing("分母缺失/为 0") : money(metrics.cpa)}</strong><small>综合订单 ${metrics.blendedAdCost == null ? "—" : money(metrics.blendedAdCost)} · 单件 ${metrics.unitAdCost == null ? "—" : money(metrics.unitAdCost)} · CPC ${metrics.cpc == null ? "—" : money(metrics.cpc)}</small></a>
    <a class="p6-metric" href="${e(href({ptab:"profit"}, "#p6-root"))}"><span class="p6-metric-label">贡献利润（单件 / 周期）</span><strong>${metrics.contribution == null ? missing("成本/收入缺失") : money(metrics.contribution)}</strong><small>单件 ${metrics.unitContribution == null ? "—" : money(metrics.unitContribution)} · 贡献率 ${pct(metrics.contributionRate)}<br>R ${money(metrics.R)} − C ${money(metrics.C)} − A ${money(metrics.A)}；ERP 独立口径 ${metrics.erpProfit == null ? "未录入" : money(metrics.erpProfit)}</small></a>
    <a class="p6-metric" href="${e(href({ptab:"reference"}, "#p6-root"))}"><span class="p6-metric-label">参考价 / 计划价 / 活动价</span><strong>${priceRecordsByType.reference?.[0] ? money(priceRecordsByType.reference[0].amount) : missing("参考价缺失")}</strong><small>计划价 ${priceRecordsByType.planned?.[0] ? money(priceRecordsByType.planned[0].amount) : (activePlan?.selected_scenario_json ? "已生效计划见 09" : "—")} · 活动申报 ${priceRecordsByType.promo_submitted?.[0] ? money(priceRecordsByType.promo_submitted[0].amount) : "—"} · 活动实际 ${priceRecordsByType.promo_actual?.[0] ? money(priceRecordsByType.promo_actual[0].amount) : "—"}<br>参考计划：${activeRef ? e(activeRef.name) : "未建立"}</small></a>
  </section>`;

  const reports = (data.reports || []).filter(r => r.report_type === "price_profit_analysis");
  const latestReport = reports[0] || null;
  const latestOut = latestReport ? parseJson(latestReport.report_json, {}) : null;
  const aiBlock = `<section class="m5-card" id="p6-ai"><div class="m5-hero-head"><div><h2>02 AI 价格竞争力与利润判断（W03 / W04）</h2><p class="m5-muted">宽抽屉七视图：综合判断、价格竞争、利润分析、广告收益、活动影响、优化建议、数据及知识。仅基于真实/已录入数据与已验证模型；失败写审计且不生成占位报告；事实/假设/预测分开。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({p6_panel:"analysis", atab:"config"}, "#p6-drawer"))}">W04 发起/重新分析</a>${latestReport ? `<a class="button-link" href="${e(href({p6_panel:"analysis", aid:latestReport.id, atab:"overview"}, "#p6-drawer"))}">W03 展开七视图报告</a>` : ""}<a class="button-link" href="${e(href({p6_panel:"analysis", atab:"history"}, "#p6-drawer"))}">调用与报告历史</a></div></div>
    ${latestReport ? `<p><strong>最新结论：</strong>${e((latestOut?.summary || "查看完整七视图").slice(0, 420))}</p><p class="m5-muted">周期 ${e(latestReport.period_start)}~${e(latestReport.period_end)} · ${e(latestReport.provider)} ${e(latestReport.model_id)} · ${e(fmtTime(latestReport.created_at))} · 报告 ${e(latestReport.id)}</p>` : `<p class="m5-empty">尚无成功的价格利润综合判断报告。若缺少真实数据或模型，系统不会以固定规则冒充 AI 报告。</p>`}
    <p class="m5-muted">模型状态：${(modelRows || []).length ? `已验证 ${e(modelRows.length)} 个模型（仅文本调用）` : "尚未配置已验证模型"} · P10 知识库未接入 · 外部改价/广告写入未授权。</p></section>`;

  const latestAlerts = (data.alerts || []).slice(0, 8);
  const overviewAlertHtml = latestAlerts.length ? `<ul class="m5-list">${latestAlerts.map(a => `<li><a class="m5-plain-link" href="${e(href({ptab:"alerts", p6_panel:"alert", aid:a.id}, "#p6-drawer"))}">${e(a.title)}</a> ${badge(ALERT_STATUS_LABELS[a.status] || a.status, a.status === "resolved" ? "ok" : a.status === "observing" ? "info" : "warn")}<small>${e(ALERT_TYPE_LABELS[a.alert_type] || a.alert_type)} · ${e(a.severity)} · ${e(a.observed_at || "")}</small></li>`).join("")}</ul><p><a class="button-link" href="${e(href({ptab:"alerts"}))}">W23 查看全部预警</a></p>` : `<p class="m5-empty">尚无预警。可点击“扫描价格与利润异常”基于当前真实数据校验。</p>`;

  let main = "";
  if (tab === "overview") {
    const typeSummary = PRICE_TYPES.map(t => {
      const rec = (data.records || []).filter(r => r.price_type === t && r.status !== "archived").sort((a,b)=>String(b.effective_date).localeCompare(String(a.effective_date)))[0];
      return `<tr><td>${e(PRICE_TYPE_LABELS[t])}</td><td>${rec ? money(rec.amount, rec.currency) : missing("未维护")}</td><td>${rec ? e(rec.effective_date) : "—"}</td><td>${rec ? e(rec.source || "—") : "—"}</td><td>${rec ? e(rec.evidence || rec.note || "—") : "—"}</td></tr>`;
    }).join("");
    main = `${aiBlock}
      <section class="m5-card"><div class="m5-hero-head"><div><h2>01 价格与利润概况</h2><p class="m5-muted">美国站 · ${e(product.asin)} / ${e(product.sku)} · 自身实际售价与同口径竞品比较；竞品均价不含自身；缺失显示待获取，不按 0 处理。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({ptab:"competition"}))}">价格竞争分析 W07/W08</a><button class="primary" type="button" onclick="document.getElementById('p6-scan-form').submit()">扫描价格与利润异常</button><form id="p6-scan-form" method="post" action="${e(formAction)}">${periodHidden(period)}<input type="hidden" name="action" value="alert_scan"></form></div></div>
        <div class="p6-grid2"><section class="m5-box"><h3>价格竞争概况</h3><div class="p6-kv"><dt>自身实际价</dt><dd>${own.price == null ? missing("待录入") : money(own.price)} · ${e(own.source)}</dd><dt>竞品均价/区间</dt><dd>${comp.average == null ? missing("有效样本不足") : `${money(comp.average)}（${money(comp.min)} ~ ${money(comp.max)}）`} · 有效 ${comp.valid.length}/${comp.activeCount}</dd><dt>偏差</dt><dd>${own.price != null && comp.average != null ? pct((own.price - comp.average) / comp.average) : missing("不可计算")}</dd><dt>覆盖/口径</dt><dd>${comp.coverage == null ? "—" : pct(comp.coverage)} · ${e(caliber)}</dd></div><div class="p6-toolbar"><a class="button-link" href="${e(href({p6_panel:"competitors"}, "#p6-drawer"))}">W05 竞品筛选</a><a class="button-link" href="${e(href({ptab:"competition"}))}">W07 自身与竞品对比</a></div></section>
        <section class="m5-box"><h3>利润与广告概况</h3><div class="p6-kv"><dt>净收入 R</dt><dd>${money(metrics.R)}</dd><dt>非广告成本 C</dt><dd>${money(metrics.C)}</dd><dt>广告费 A</dt><dd>${money(metrics.A)} · CPA ${ad.cpa == null ? "—" : money(ad.cpa)}</dd><dt>广告后贡献</dt><dd>${money(metrics.contribution)} · 单件 ${money(metrics.unitContribution)} · 贡献率 ${pct(metrics.contributionRate)}</dd><dt>ERP 独立口径</dt><dd>${metrics.erpProfit == null ? missing("未录入 ERP 利润") : money(metrics.erpProfit)}（与内部贡献分开展示，不混算）</dd></div><div class="p6-toolbar"><a class="button-link" href="${e(href({ptab:"profit"}))}">利润分析 W14</a><a class="button-link" href="${e(href({p6_panel:"daily"}, "#p6-drawer"))}">录入经营日报</a></div></section></div>
        <h3 class="p6-section-title">价格类型与来源覆盖</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>价格类型</th><th>当前有效值</th><th>生效日期</th><th>来源</th><th>证据/备注</th></tr></thead><tbody>${typeSummary}</tbody></table></div>
        <p class="m5-muted">价格类型分别管理，不互相覆盖；自身实际售价不计入竞品均价。参考价、活动申报价与实际活动价分别维护。</p></section>
      <section class="m5-card"><div class="m5-hero-head"><div><h2>最新预警（W22 / W23）</h2><p class="m5-muted">右侧处理抽屉可继续观察、重新测算、创建专项任务、生成调整方案、记录结果。</p></div><a class="button-link" href="${e(href({ptab:"alerts"}))}">查看全部预警</a></div>${overviewAlertHtml}</section>`;
  } else if (tab === "competition") {
    const categories = {direct:"直接竞品", target:"目标竞品", potential:"潜在竞品"};
    const compRows = comp.valid.map(v => {
      const diff = own.price != null ? v.price - own.price : null, dev = own.price ? diff / own.price : null;
      return `<tr><td><a class="p6-day-link" href="${e(href({p6_panel:"competitor", id:v.competitor.id}, "#p6-drawer"))}">${e(v.competitor.asin)} · ${e(v.competitor.brand || v.competitor.title || "未命名竞品")}</a><small>${e(categories[v.competitor.category] || v.competitor.category)} · ${e(v.competitor.watch_level)} · 监测中</small></td><td>${money(v.price)}<small>观察 ${e(String(v.observation.observed_at).slice(0,10))} · ${e(v.observation.nature === "actual" ? "实际" : "估算")} · 来源 ${e(v.observation.source)}</small></td><td>${diff == null ? "—" : money(diff)}<small>${dev == null ? "—" : pct(dev)}</small></td><td><a class="button-link" href="${e(href({p6_panel:"competitor", id:v.competitor.id}, "#p6-drawer"))}">W06 详情</a></td></tr>`;
    }).join("");
    const selfDiff = own.price != null && comp.average != null ? own.price - comp.average : null;
    const days = dateList(period.start, period.end);
    const dayMap = new Map(rows.map(r => [r.stat_date, r]));
    const series = (name, field, fn, opts = {}) => `<div class="p6-chart-card"><h4>${e(name)}</h4><small>${e(opts.note || "")}</small>${p6ChartSvg(days, d => { const r = dayMap.get(d); return r ? fn(r) : null; }, opts)}</div>`;
    const charts = `<div class="p6-chart-grid">
      ${series("实际售价", "sale_price", r => r.stat_date ? r.sale_price : null, {format:v => money(v)})}
      ${series("销量 / 订单", "units", r => r._calc.units != null ? r._calc.units : r.orders, {format:v => num(v, 0)})}
      ${series("订单转化率", "conversion", r => safeDiv(r.orders, r.sessions), {format:v => pct(v)})}
      ${series("广告花费", "ad_spend", r => r._calc.A, {format:v => money(v)})}
      ${series("CPC", "cpc", r => safeDiv(r._calc.A, r.ad_clicks), {format:v => money(v)})}
      ${series("CTR", "ctr", r => safeDiv(r.ad_clicks, r.ad_impressions), {format:v => pct(v)})}
      ${series("CVR", "cvr", r => safeDiv(r._calc.adOrders, r.ad_clicks), {format:v => pct(v)})}
      ${series("CPA", "cpa", r => safeDiv(r._calc.A, r._calc.adOrders), {format:v => money(v)})}
      ${series("自然排名", "rank_organic", r => r.rank_organic, {invert:true, format:v => v == null ? "—" : "#" + v, note:"数值越小越好"})}
      ${series("广告排名", "rank_ad", r => r.rank_ad, {invert:true, format:v => v == null ? "—" : "#" + v})}
      ${series("BSR", "bsr", r => r.bsr, {invert:true, format:v => v == null ? "—" : "#" + v})}
      ${series("贡献利润", "contribution", r => r._calc.contribution, {format:v => money(v)})}
      ${series("库存", "inventory", r => r.inventory, {format:v => num(v, 0)})}
    </div>`;
    const dailyRows = rows.slice().reverse().map(r => `<tr><td><a class="p6-day-link" href="${e(href({p6_panel:"day", date:r.stat_date, day:r.stat_date}, "#p6-drawer"))}">${e(r.stat_date)}</a></td><td>${money(r._calc.salePrice)}</td><td>${num(r._calc.units,0)}</td><td>${num(r.orders,0)}</td><td>${pct(safeDiv(r.orders, r.sessions))}</td><td>${money(r._calc.A)}</td><td>${money(r._calc.R)}</td><td>${money(r._calc.C)}</td><td>${money(r._calc.contribution)}</td><td>${e(r.operation_note || "—")}</td></tr>`).join("");
    const dailyTable = rows.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期</th><th>售价</th><th>销量</th><th>订单</th><th>转化</th><th>广告费</th><th>净收入</th><th>非广告成本</th><th>贡献</th><th>操作节点</th></tr></thead><tbody>${dailyRows}</tbody></table></div>` : `<p class="m5-empty">所选周期无经营日报。请通过“录入经营日报”补充，或查看竞品价格对比。</p>`;
    const priceRecs = data.records.filter(r => r.price_type === "actual" && Number.isFinite(Number(r.amount))).sort((a,b)=>String(a.effective_date).localeCompare(String(b.effective_date)));
    let prePost = `<p class="m5-empty">暂无两次实际售价记录，无法进行调价前后效果对比。</p>`;
    if (priceRecs.length >= 2) {
      const latest = priceRecs[priceRecs.length - 1], prev = priceRecs[priceRecs.length - 2];
      const before = rows.filter(r => r.stat_date < latest.effective_date).slice(-7), after = rows.filter(r => r.stat_date >= latest.effective_date).slice(0, 7);
      const bm = aggregateProfit(before), am = aggregateProfit(after);
      prePost = `<div class="p6-callout">观察窗口仅作描述：按最近一次售价变更 ${e(prev.amount)}（${e(prev.effective_date)}）→ ${e(latest.amount)}（${e(latest.effective_date)}），各取前后最多 7 个有数据日；不代表因果。</div>
        <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>维度</th><th>调价前（${before.length}天）</th><th>调价后（${after.length}天）</th><th>变化</th></tr></thead><tbody><tr><td>平均售价</td><td>${before.length ? money(before.reduce((a,r)=>a+Number(r._calc.salePrice||0),0)/before.length) : "—"}</td><td>${after.length ? money(after.reduce((a,r)=>a+Number(r._calc.salePrice||0),0)/after.length) : "—"}</td><td>${latest.amount - prev.amount >= 0 ? "＋" : ""}${money(latest.amount - prev.amount)}</td></tr><tr><td>销量 / 订单</td><td>${num(bm.units,0)} / ${num(bm.orders,0)}</td><td>${num(am.units,0)} / ${num(am.orders,0)}</td><td>${num(am.units - bm.units,0)}</td></tr><tr><td>转化率</td><td>${pct(bm.conversion)}</td><td>${pct(am.conversion)}</td><td>${pct(safeDiv(am.conversion - bm.conversion, bm.conversion))}</td></tr><tr><td>贡献利润</td><td>${money(bm.contribution)}</td><td>${money(am.contribution)}</td><td>${money(am.contribution - bm.contribution)}</td></tr></tbody></table></div>`;
    }
    main = `<section class="m5-card"><div class="m5-hero-head"><div><h2>W07 自身与竞品价格竞争对比</h2><p class="m5-muted">竞品均价 = 有效同口径竞品售价合计 ÷ 有效样本数；自身不计入均价；样本缺失/口径不一致不纳入。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({p6_panel:"competitors"}, "#p6-drawer"))}">W05 竞品筛选</a><a class="button-link" href="${e(href({ptab:"reference"}))}">参考价与活动</a></div></div>
      <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>对象</th><th>价格</th><th>较自身偏差</th><th>详情</th></tr></thead><tbody><tr style="background:#f3f8ff"><td><strong>自身 ${e(product.asin)}</strong><small>实际售价 · ${e(own.source)}</small></td><td>${own.price == null ? missing("待录入") : money(own.price)}</td><td>较竞品均价 ${selfDiff == null ? missing("不可计算") : money(selfDiff)}${own.price != null && comp.average != null ? `（${pct((own.price - comp.average)/comp.average)}）` : ""}</td><td><a class="button-link" href="${e(href({p6_panel:"price_types"}, "#p6-drawer"))}">维护价格</a></td></tr>${compRows || `<tr><td colspan="4" class="m5-muted">所选周期暂无有效竞品价格样本。请在 P04 录入竞品价格观察。</td></tr>`}</tbody></table></div>
      <p class="m5-muted">有效样本 ${comp.valid.length} / 活跃竞品 ${comp.activeCount} · 排除样本：${comp.excluded.length ? comp.excluded.map(x => `${e(x.competitor.asin)}（${e(x.reason)}）`).join("；") : "无"}</p>
      ${comp.excluded.length ? `<details class="m5-box"><summary>被排除样本明细</summary><ul class="m5-list">${comp.excluded.map(x => `<li>${e(x.competitor.asin)}：${e(x.reason)}${x.observation ? ` · 观察价 ${money(x.observation.value)} · 口径 ${e(x.observation.price_type || "未标注")}` : ""}</li>`).join("")}</ul></details>` : ""}</section>
      <section class="m5-card"><h2>W08 每日经营效果趋势（多图对齐 · 缺失断线）</h2><p class="m5-muted">同一日期轴对齐：售价、销量/订单、转化、广告花费/CPC/CTR/CVR/CPA、自然/广告排名、BSR、贡献、库存、操作节点；缺失日期不补 0，折线断开。</p><div class="p6-chart-wrap">${charts}</div>
        <h3 class="p6-section-title">操作节点</h3>${rows.filter(r => r.operation_note).length ? `<ul class="m5-list">${rows.filter(r=>r.operation_note).map(r=>`<li><strong>${e(r.stat_date)}</strong>：${e(r.operation_note)}</li>`).join("")}</ul>` : `<p class="m5-muted">周期内暂无操作节点记录（可在经营日报中填写 operation_note）。</p>`}</section>
      <section class="m5-card"><h2>W09 指定日期经营详情</h2><p class="m5-muted">点击日期打开当日详情抽屉。</p>${dailyTable}</section>
      <section class="m5-card"><h2>W10 调价前后效果</h2>${prePost}</section>`;
  } else if (tab === "reference") {
    const rtab = q.get("rtab") || "evidence";
    const rnav = `<nav class="m5-tabs">${[["evidence","价格依据"],["eligibility","活动资格"],["maintenance","维护计划"],["impact","影响分析"]].map(([k,l])=>`<a href="${e(href({ptab:"reference", rtab:k}))}"${rtab===k?' aria-current="page"':''}>${l}</a>`).join("")}</nav>`;
    let inner = "";
    if (rtab === "eligibility") {
      inner = `<div class="p6-toolbar"><a class="button-link" href="${e(href({p6_panel:"activity"}, "#p6-drawer"))}">W12 新建/检查活动资格</a></div>
        ${(data.activities || []).length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>活动</th><th>周期</th><th>申报/实际价</th><th>资格结论</th><th>检查项</th><th>操作</th></tr></thead><tbody>${data.activities.map(a => { const checks = parseJson(a.checks_json, []); return `<tr><td><strong>${e(a.name)}</strong><small>${e(a.activity_type)} · ${e(a.source || "")}</small></td><td>${e(a.start_date || "—")}~${e(a.end_date || "—")}</td><td>${money(a.submitted_price)} / ${money(a.actual_price)}<small>折扣 ${a.discount_pct == null ? "—" : a.discount_pct + "%"} · 规则 ${money(a.rule_min_price)}~${money(a.rule_max_price)}</small></td><td>${badge(a.eligibility_status === "eligible" ? "资格通过" : a.eligibility_status === "ineligible" ? "不通过" : "待核实", a.eligibility_status === "eligible" ? "ok" : a.eligibility_status === "ineligible" ? "err" : "warn")}</td><td>${checks.map(c => `<span class="p6-tag">${c.ok ? "✓" : "✗"} ${e(c.label)}：${e(c.detail)}</span>`).join("") || "—"}</td><td><a class="p6-day-link" href="${e(href({p6_panel:"activity", id:a.id}, "#p6-drawer"))}">W12 查看/更新</a></td></tr>`; }).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无活动资格记录。资格检查不预设统一天数/折扣比例，规则由用户按活动填写。</p>`}`;
    } else if (rtab === "maintenance") {
      const p03 = data.p03Plans || [];
      inner = `<div class="p6-toolbar"><a class="button-link" href="${e(href({p6_panel:"ref_plan"}, "#p6-drawer"))}">W13 新建参考价维护计划</a></div>
        <div class="p6-grid2"><section class="m5-box"><h3>参考价维护计划</h3>${(data.refPlans || []).length ? `<ul class="m5-list">${data.refPlans.map(p => `<li><strong>${e(p.name)}</strong> ${badge(PLAN_STATUS_LABELS[p.status] || p.status, p.status === "active" ? "ok" : "warn")}<small>参考价 ${money(p.reference_amount)} · 维护区间 ${money(p.min_price)} ~ ${money(p.max_price)} · 复核 ${e(p.review_date || "未设")} · 关联 P03 ${e(p.p03_plan_id || "未关联")}</small><small>${e(p.reason || "")}</small></li>`).join("")}</ul>` : `<p class="m5-muted">暂无参考价维护计划。</p>`}</section>
        <section class="m5-box"><h3>复用 P03 运营计划（只读入口）</h3>${p03.length ? `<ul class="m5-list">${p03.slice(0,10).map(p => `<li>${e(p.name)} ${badge(PLAN_STATUS_LABELS[p.status] || p.status, p.status === "active" ? "ok" : "warn")}<small>v${e(p.version)} · ${e(p.start_day || "")}~${e(p.end_day || "")}</small></li>`).join("")}</ul>` : `<p class="m5-muted">P03 暂无运营计划；仍然可以维护本页参考价计划并留下未关联说明。</p>`}<p class="m5-muted">参考价维护复用 P03 计划周期与审批语义，不在此重复建设年度计划体系；关联字段保存 p03_plan_id。</p></section></div>`;
    } else if (rtab === "impact") {
      const ref = activeRef?.reference_amount ?? priceRecordsByType.reference?.[0]?.amount ?? null;
      const cv = costVersion;
      const c = cv ? Number(cv.cogs_unit || 0) + Number(cv.fulfillment_fee || 0) + Number(cv.other_unit_cost || 0) : null;
      const f = cv ? Number(cv.referral_fee_rate || 0) : null;
      const a = metrics.unitAdCost;
      const uRef = ref != null && c != null && f != null && a != null ? ref * (1 - f) - c - a : null;
      inner = `<div class="p6-callout warn">确定性测算（基于当前成本版本 ${cv ? "v" + e(cv.version) : "缺失"}、单件广告成本 ${a == null ? "缺失" : money(a)}）：参考价 ${ref == null ? "缺失" : money(ref)} 对应单件贡献 ${uRef == null ? missing("不可算") : money(uRef)}；周期贡献 = 单件贡献 × 实际销量 − 固定成本。活动价低于盈亏平衡价时会在资格检查与预警中提示；P10 规则未接入，活动资格仍需人工核实。</div>
        <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>类型</th><th>价格</th><th>较参考价差</th><th>单件贡献</th><th>影响说明</th></tr></thead><tbody>${["actual","planned","reference","promo_submitted","promo_actual"].map(t => { const r = (data.records || []).filter(x=>x.price_type===t && x.status!=="archived").sort((a,b)=>String(b.effective_date).localeCompare(String(a.effective_date)))[0]; if(!r) return ""; const u = c!=null&&f!=null&&a!=null ? Number(r.amount)*(1-f)-c-a : null; return `<tr><td>${e(PRICE_TYPE_LABELS[t])}</td><td>${money(r.amount)}</td><td>${ref != null ? money(Number(r.amount) - ref) : "—"}</td><td>${u == null ? missing("缺成本/广告") : money(u)}</td><td>${t === "promo_actual" || t === "promo_submitted" ? "需复核活动资格与参考价下限" : "内部价格类型独立保留"}</td></tr>`; }).join("")}</tbody></table></div>`;
    } else {
      inner = `<div class="p6-toolbar"><a class="button-link" href="${e(href({p6_panel:"price_types"}, "#p6-drawer"))}">W11 价格类型管理/新增</a></div>
        <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>价格类型</th><th>金额</th><th>生效日期</th><th>状态/版本</th><th>来源/证据</th><th>备注</th></tr></thead><tbody>${data.records.length ? data.records.map(r=>`<tr><td>${e(PRICE_TYPE_LABELS[r.price_type] || r.price_type)}</td><td>${money(r.amount, r.currency)}</td><td>${e(r.effective_date)}</td><td>${badge(r.status === "active" ? "有效" : "历史", r.status === "active" ? "ok" : "info")}</td><td>${e(r.source || "—")}<small>${e(r.evidence || "")}</small></td><td>${e(r.note || "")}</td></tr>`).join("") : `<tr><td colspan="6" class="m5-muted">暂无价格记录。</td></tr>`}</tbody></table></div>`;
    }
    main = `<section class="m5-card"><div class="m5-hero-head"><div><h2>04 参考价与活动（W11）</h2><p class="m5-muted">价格类型分别管理；活动资格按用户输入的规则、成本、库存逐项检查，不预设天数/折扣比例；参考价维护复用 P03 计划。</p></div></div>${rnav}${inner}</section>`;
  } else if (tab === "profit") {
    const ftab = q.get("ftab") || "income";
    const fnav = `<nav class="m5-tabs">${[["income","收入/成本/贡献"],["cost","成本版本"],["caliber","利润口径"],["history","历史变更"]].map(([k,l])=>`<a href="${e(href({ptab:"profit", ftab:k}))}"${ftab===k?' aria-current="page"':''}>${l}</a>`).join("")}</nav>`;
    let inner = "";
    if (ftab === "cost") {
      inner = `<div class="p6-toolbar"><a class="button-link" href="${e(href({p6_panel:"cost"}, "#p6-drawer"))}">W15 成本修订</a></div>
        <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>版本</th><th>生效日</th><th>状态</th><th>采购/件</th><th>履约/件</th><th>平台费率</th><th>其他/件</th><th>固定成本</th><th>修订原因/构成</th></tr></thead><tbody>${data.costVersions.length ? data.costVersions.map(v=>`<tr><td><strong>v${e(v.version)}</strong></td><td>${e(v.effective_date)}</td><td>${badge(v.status === "active" ? "生效中" : v.status === "draft" ? "草稿" : "历史", v.status === "active" ? "ok" : v.status === "draft" ? "warn" : "info")}</td><td>${money(profileCostValue(v,"cogs_unit"))}</td><td>${money(profileCostValue(v,"fulfillment_fee"))}</td><td>${pct(profileCostValue(v,"referral_fee_rate"))}</td><td>${money(profileCostValue(v,"other_unit_cost"))}</td><td>${money(profileCostValue(v,"fixed_cost"))}</td><td>${e(v.reason)}<small>${e(profileCostSourceSummary(v))}</small></td></tr>`).join("") : `<tr><td colspan="9" class="m5-muted">暂无成本版本。</td></tr>`}</tbody></table></div><p class="m5-muted">版本只增不改；新版本生效后旧版本归档保留，历史价格/利润记录不重算过去。</p>`;
    } else if (ftab === "caliber") {
      inner = `<div class="p6-grid2"><section class="m5-box"><h3>内部贡献口径（不重复扣减）</h3><ul class="m5-list"><li>净收入 R = 售价×销量 − 优惠 − 退款；优惠与退款不重复扣。</li><li>非广告成本 C = 采购成本 + 履约费 + 平台佣金 + 其他单件成本 + 额外周期成本。</li><li>广告费 A = 广告花费；单独扣一次，不混入 C。</li><li>广告前贡献 = R − C；广告后贡献 = R − C − A。</li><li>贡献率 = (R − C − A) ÷ R（R 缺失或 0 不可算）。</li><li>单件贡献 = 贡献 ÷ 实际销量（销量缺失或 0 不可算）；每单贡献 = 贡献 ÷ 订单。</li></ul></section><section class="m5-box"><h3>ERP 独立口径</h3><p>ERP 利润来自独立字段（手动录入），字段范围尚待领星接口验证，不与内部贡献相加或混用。当前周期 ERP 利润：${metrics.erpProfit == null ? missing("未录入") : money(metrics.erpProfit)}；内部广告后贡献：${money(metrics.contribution)}。</p><p class="m5-muted">领星订单利润接口字段（gross_profit、purchase_costs、logistics_costs、fulfillment_fee、selling_fee、spend 等）尚未完成含义与完整性验证，本页不宣称已接入自动利润接口。</p></section></div>`;
    } else if (ftab === "history") {
      inner = `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>时间</th><th>对象</th><th>动作</th><th>旧值 → 新值</th><th>原因</th><th>操作人</th></tr></thead><tbody>${(data.history || []).length ? data.history.map(h=>`<tr><td>${e(fmtTime(h.created_at))}</td><td>${e(PRICE_TYPE_LABELS[h.price_type] || h.price_type)}</td><td>${e(h.action)}</td><td>${e(h.old_value)} → ${e(h.new_value)}</td><td>${e(h.reason)}</td><td>${e(h.actor)}</td></tr>`).join("") : `<tr><td colspan="6" class="m5-muted">暂无价格历史变更。</td></tr>`}</tbody></table></div>`;
    } else {
      inner = `<div class="p6-toolbar"><a class="button-link" href="${e(href({p6_panel:"daily"}, "#p6-drawer"))}">录入/更新经营日报</a><a class="button-link" href="${e(href({p6_panel:"cost"}, "#p6-drawer"))}">W15 成本修订</a></div>
        <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>指标</th><th>本周期（已录入 ${e(metrics.rowsCount)} 天）</th><th>公式/口径</th><th>数据缺口</th></tr></thead><tbody>
        <tr><td>净收入 R</td><td><strong>${money(metrics.R)}</strong></td><td>售价×销量 − 优惠 − 退款</td><td>${metrics.partialR ? badge("部分缺失/部分日缺失","warn") : "—"}</td></tr>
        <tr><td>非广告成本 C</td><td>${money(metrics.C)}</td><td>采购 + 履约 + 佣金 + 其他 + 额外</td><td>${metrics.partialC ? badge("部分缺失","warn") : (costVersion ? "成本版本 v" + costVersion.version : "未设成本版本")}</td></tr>
        <tr><td>广告费 A</td><td>${money(metrics.A)}</td><td>广告花费（只扣一次）</td><td>${metrics.partialA ? badge("部分缺失","warn") : "—"}</td></tr>
        <tr><td>广告前贡献</td><td>${money(metrics.preAd)}</td><td>R − C</td><td>—</td></tr>
        <tr><td>广告后贡献</td><td><strong>${money(metrics.contribution)}</strong></td><td>R − C − A</td><td>—</td></tr>
        <tr><td>贡献率</td><td>${pct(metrics.contributionRate)}</td><td>(R − C − A) ÷ R</td><td>R 缺失/0 时为不可算</td></tr>
        <tr><td>单件贡献 / 每单贡献</td><td>${money(metrics.unitContribution)} / ${money(metrics.orderContribution)}</td><td>贡献 ÷ 实际销量 / 贡献 ÷ 订单</td><td>${metrics.units ? "" : "销量缺失/0"}</td></tr>
        <tr><td>ERP 利润（独立口径）</td><td>${metrics.erpProfit == null ? missing("未录入") : money(metrics.erpProfit)}</td><td>独立字段，不并入内部贡献</td><td>接口未接入验证</td></tr></tbody></table></div>
        <h3 class="p6-section-title">每日明细</h3>${rows.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期</th><th>售价</th><th>销量/订单</th><th>转化</th><th>R</th><th>C</th><th>A</th><th>贡献</th><th>单件贡献</th><th>操作/备注</th></tr></thead><tbody>${rows.map(r=>`<tr><td><a class="p6-day-link" href="${e(href({p6_panel:"day", date:r.stat_date, day:r.stat_date}, "#p6-drawer"))}">${e(r.stat_date)}</a></td><td>${money(r._calc.salePrice)}</td><td>${num(r._calc.units,0)} / ${num(r.orders,0)}</td><td>${pct(safeDiv(r.orders, r.sessions))}</td><td>${money(r._calc.R)}</td><td>${money(r._calc.C)}</td><td>${money(r._calc.A)}</td><td>${money(r._calc.contribution)}</td><td>${money(r._calc.unitContribution)}</td><td>${e(r.operation_note || "—")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无经营日报数据。</p>`}`;
    }
    main = `<section class="m5-card"><div class="m5-hero-head"><div><h2>05 利润分析（W14）</h2><p class="m5-muted">收入、成本、广告费、贡献利润、利润率与 ERP 独立口径；单件/每单/周期均按同一口径。</p></div></div>${fnav}${inner}</section>`;
  } else if (tab === "ads") {
    const mShort = metrics;
    const formulaRows = [
      ["CPA", "A ÷ 广告归因订单", ad.cpa], ["综合订单广告成本", "A ÷ 产品总订单", ad.blendedAdCost], ["单件广告成本", "A ÷ 实际销量", ad.unitAdCost],
      ["CPC", "A ÷ 点击", ad.cpc], ["CTR", "点击 ÷ 曝光", ad.ctr], ["CVR", "归因订单 ÷ 点击", ad.cvr],
      ["预计 CPA", "CPC ÷ CVR", ad.estCpa], ["预计点击", "A ÷ CPC", ad.estClicks], ["预计归因订单", "A × CVR ÷ CPC", ad.estAdOrders]
    ].map(([label, formula, val]) => `<tr><td>${e(label)}</td><td>${e(formula)}</td><td><strong>${label.includes("订单") && label === "预计归因订单" ? num(val,1) : label === "预计点击" ? num(val,1) : label === "CTR" || label === "CVR" ? pct(val) : money(val)}</strong></td></tr>`).join("");
    const p05Placements = (data.p05Placements || []).filter(p => p.period_end >= period.start && p.period_start <= period.end);
    const p05Ranks = (data.p05Ranks || []).filter(r => r.observed_date >= period.start && r.observed_date <= period.end).slice(0, 30);
    const placementTable = p05Placements.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>层级</th><th>位置</th><th>周期</th><th>曝光/点击</th><th>花费</th><th>订单/销售额</th><th>加价%</th><th>来源</th></tr></thead><tbody>${p05Placements.map(p=>`<tr><td>${e(p.granularity)}</td><td>${e(p.placement)}</td><td>${e(p.period_start)}~${e(p.period_end)}</td><td>${num(p.impressions,0)} / ${num(p.clicks,0)}</td><td>${money(p.cost, p.currency)}</td><td>${num(p.attributed_orders,0)} / ${money(p.ad_sales, p.currency)}</td><td>${p.bid_adjustment_pct == null ? "—" : p.bid_adjustment_pct + "%"}</td><td>${e(p.source)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">P05 当前周期无位置报表行；无可验证归属时不造位置级利润。</p>`;
    const rankTable = p05Ranks.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期</th><th>关键词</th><th>自然排名</th><th>广告排名</th><th>来源/条件</th></tr></thead><tbody>${p05Ranks.map(r=>`<tr><td>${e(r.observed_date)}</td><td>${e((data.p05Campaigns.find(c=>c.id===r.campaign_id)||{}).name || r.campaign_id || "—")}</td><td>${r.natural_status==="ranked" ? "#" + r.natural_rank : (r.natural_status || "缺失")}</td><td>${r.ad_status==="ranked" ? "#" + r.ad_rank : (r.ad_status || "缺失")}</td><td>${e(r.source || "")}<small>${e(r.observation_condition || "")}</small></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">P05 当前周期无关键词排名观察。</p>`;
    let marginalHtml = "";
    if (q.get("marginal") === "1") {
      const b = q.get("b") !== null ? Number(q.get("b")) : null;
      const cpc = q.get("cpc") !== null ? Number(q.get("cpc")) : null;
      const cvr = q.get("cvr_pct") !== null ? Number(q.get("cvr_pct")) / 100 : null;
      const spend = q.get("spend") !== null ? Number(q.get("spend")) : null;
      const baseSpend = q.get("base_spend") !== null ? Number(q.get("base_spend")) : 0;
      const baseUnits = q.get("base_units") !== null ? Number(q.get("base_units")) : 25;
      const baseContribution = q.get("base_contribution") !== null ? Number(q.get("base_contribution")) : 275;
      const stepsRaw = q.get("steps") || "50,25,275\n100,35,355\n150,40,370";
      const steps = stepsRaw.split(/\n+/).map(line => line.split(/[,，]/).map(Number)).filter(a => a.length >= 3 && a.every(Number.isFinite)).map(a => ({spend:a[0], units:a[1], contribution:a[2]}));
      const {calcAdMarginal} = await import("./price_core.mjs");
      const res = calcAdMarginal({unitContributionBeforeAd:b, cpc, cvr, spend, baseSpend, baseUnits, baseContribution, steps});
      marginalHtml = `<div class="m5-box"><h3>W18 测算结果（假设情景，非实际基线）</h3><div class="p6-kv"><dt>预计 CPA（CPC÷CVR）</dt><dd>${money(res.cpa)}</dd><dt>预计归因订单（花费÷CPA）</dt><dd>${num(res.adOrders,2)}</dd><dt>每广告订单贡献（b−CPA）</dt><dd>${money(res.contributionPerAdOrder)}</dd><dt>平衡 CPC（b×CVR）</dt><dd>${money(res.breakevenCpc)}</dd></div>
          <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>阶段</th><th>累计花费</th><th>总销量</th><th>周期贡献</th><th>追加利润（较前一阶段）</th><th>追加单位利润</th></tr></thead><tbody>${res.steps.map(s=>`<tr><td>${s.index}</td><td>${money(s.spend)}</td><td>${num(s.units,0)}</td><td>${money(s.contribution)}</td><td>${money(s.incrementalProfit)}</td><td>${money(s.incrementalUnitProfit)}</td></tr>`).join("")}</tbody></table></div><p class="m5-muted">追加投入与销量并非线性关系；示例输入仅用于说明计算，不代表真实经营。所有结果需与 P05 广告归因、P07 库存约束核实。</p></div>`;
    }
    const bDefault = own.price != null && costVersion ? round2(Number(own.price) * (1 - Number(costVersion.referral_fee_rate || 0)) - Number(costVersion.cogs_unit || 0) - Number(costVersion.fulfillment_fee || 0) - Number(costVersion.other_unit_cost || 0)) : 13;
    const cpcDefault = ad.cpc != null ? round2(ad.cpc) : 1.2, cvrDefault = metrics.cvr != null ? round2(metrics.cvr * 100) : 12, spendDefault = metrics.A != null ? round2(metrics.A) : 100;
    main = `<section class="m5-card"><div class="m5-hero-head"><div><h2>06 广告投入与收益（W16 / W17 / W18）</h2><p class="m5-muted">广告费来自经营日报 ad_spend；CPA、综合订单广告成本、单件广告成本、CPC、CTR、CVR 与预计值均按真实分子分母计算，分母缺失/为 0 显示不可算。</p></div></div>
      <h3 class="p6-section-title">W16 广告收益详情</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>指标</th><th>公式</th><th>本周期</th></tr></thead><tbody>${formulaRows}</tbody></table></div>
      <div class="p6-callout">基础值：曝光 ${num(metrics.adImpressions,0)} · 点击 ${num(metrics.adClicks,0)} · 广告归因订单 ${num(metrics.adOrders,0)} · 产品总订单 ${num(metrics.orders,0)} · 实际销量 ${num(metrics.units,0)} · 广告花费 ${money(metrics.A)} · 广告销售额 ${money(metrics.adSales)}。${metrics.partialA ? "广告费用存在缺失日，结果仅为已知数据汇总（部分）。" : ""}</div></section>
      <section class="m5-card"><h2>W17 广告位置及排名收益（复用 P05）</h2><p class="m5-muted">位置报表按实际粒度展示，不拆成单词；词级广告成本与产品级利润分开，不造位置级利润；排名价值不能全部归因广告。</p><h3 class="p6-section-title">位置报表</h3>${placementTable}<h3 class="p6-section-title">排名观察与操作</h3>${rankTable}<p><a class="button-link" href="${e(productHref(product, "/products/keywords-ads", ppPeriodParams(period)))}">前往 P05 关键词与广告</a></p></section>
      <section class="m5-card"><h2>W18 广告边际收益测算</h2><p class="m5-muted">示例/假设情景：b=广告前单件贡献（P(1−f)−c），CPA=CPC÷CVR；平衡 CPC = b×CVR。追加投入与销量不假设线性。可调参数后重新计算（GET 不落库）。</p>
        <form method="get" action="/products/price-profit" class="m5-filter-form"><input type="hidden" name="store" value="${e(product.storeId)}"><input type="hidden" name="asin" value="${e(product.asin)}"><input type="hidden" name="sku" value="${e(product.sku)}"><input type="hidden" name="ptab" value="ads"><input type="hidden" name="marginal" value="1">
        <label>b 广告前单件贡献<input name="b" value="${q.get("b") ?? bDefault}" size="7"></label><label>CPC<input name="cpc" value="${q.get("cpc") ?? cpcDefault}" size="7"></label><label>CVR(%)<input name="cvr_pct" value="${q.get("cvr_pct") ?? cvrDefault}" size="7"></label><label>预计花费<input name="spend" value="${q.get("spend") ?? spendDefault}" size="7"></label><label>阶段（每行 花费,总销量,周期贡献；假设）<textarea name="steps" rows="2" cols="28">${e(q.get("steps") || "50,25,275\n100,35,355\n150,40,370")}</textarea></label><button type="submit">计算边际收益</button></form>${marginalHtml}</section>`;
  } else if (tab === "calc") {
    const sims = data.simulations || [];
    const forwardSims = sims.filter(s => s.calc_type === "forward").slice(0, 6);
    const reverseSims = sims.filter(s => s.calc_type === "reverse").slice(0, 6);
    const scenSims = sims.filter(s => s.calc_type === "scenario").slice(0, 12);
    const simSummary = (s) => { const out = parseJson(s.outputs_json, {}); if (s.calc_type === "reverse") return `需销量 ${out.requiredUnits ?? "不可行"} · 较原销量 ${out.increasePct == null ? "百分比不可算" : pct(out.increasePct)} · 平衡价 ${money(out.breakevenPrice)} · 目标利润率价 ${money(out.targetPrice)} · 可承担单件广告 ${money(out.maxUnitAdCost)}`; return `单件贡献 ${money(out.unitContribution)} · 周期贡献 ${money(out.cycleContribution)} · 固定费周期贡献 ${money(out.fixedModelCycleContribution)} · 平衡价 ${money(out.breakevenPrice)} · 目标利润率价 ${money(out.targetPrice)} · 可承担单件广告 ${money(out.maxUnitAdCost)}`; };
    const simTable = (list) => list.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>名称</th><th>输入摘要</th><th>结果（确定性计算）</th><th>操作</th></tr></thead><tbody>${list.map(s=>{const inp=parseJson(s.inputs_json,{});return `<tr><td>${e(s.name)}<small>${e(fmtTime(s.created_at))}</small></td><td>价 ${money(inp.price)} · 费率 ${pct(inp.feeRate)} · 单件成本 ${money(inp.unitCost)} · 销量 ${inp.units ?? "—"}${inp.adBudget != null ? " · 广告预算 " + money(inp.adBudget) : ""}</td><td>${e(simSummary(s))}</td><td><a class="p6-day-link" href="${e(href({ptab:"calc", p6_panel:"calc_result", sid:s.id}, "#p6-drawer"))}">查看</a></td></tr>`;}).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无保存的${e(list === forwardSims ? "正向" : list === reverseSims ? "反向" : "情景")}测算。</p>`;
    const defaultCost = costVersion ? round2(Number(costVersion.cogs_unit||0)+Number(costVersion.fulfillment_fee||0)+Number(costVersion.other_unit_cost||0)) : 16.74;
    const feePct = costVersion ? round2(Number(costVersion.referral_fee_rate || 0.15) * 100) : 15;
    main = `<section class="m5-card"><h2>07 定价测算（W19 / W20 / W21）</h2><p class="m5-muted">测算本身不生效、不写外部价格。两种互斥广告模型：单件分摊 a 或周期总花费 A，避免双扣。成本版本：${costVersion ? "v" + e(costVersion.version) + "（" + e(costVersion.effective_date) + "）" : "未配置"}。金额内部保留精度、显示按 2 位舍入；价格下限按币种最小单位向上取整在计划约束中校验。</p>
      <div class="p6-grid2"><section class="m5-box"><h3>W19 正向核算</h3><form method="post" action="${e(formAction)}" class="m5-form">${periodHidden(period)}<input type="hidden" name="action" value="simulation_forward"><div class="m5-form-grid"><label>测算名称<input name="name" maxlength="160" value="正向核算"></label><label>拟定售价 P<input name="price" value="${own.price ?? 34.99}"></label><label>平台费率 f (%)<input name="fee_pct" value="${feePct}"></label><label>单件非广告成本 c<input name="unit_cost" value="${defaultCost}"></label><label>预计销量 Q（周期）<input name="units" value="${metrics.units ?? 20}"></label><label>单件广告分摊 a（可选）<input name="unit_ad_cost" value="${metrics.unitAdCost != null ? round2(metrics.unitAdCost) : 1.2}"></label><label>或周期广告总花费 A<input name="ad_budget" value="${metrics.A != null ? round2(metrics.A) : 100}"></label><label>额外周期固定成本 F<input name="fixed_cost" value="0"></label><label>目标利润率 m (%)<input name="target_margin_pct" value="20"></label></div><button class="primary" type="submit">保存正向测算</button></form><p class="m5-muted">u=P(1−f)−c−a；周期贡献=Q×u−F；固定花费模式：b=P(1−f)−c，周期贡献=Q×b−A−F；平衡价=(c+a+F/Q)/(1−f)；目标利润价=(c+a+F/Q)/(1−f−m)；目标利润率下可承担单件广告=P(1−f−m)−c−F/Q。</p>${simTable(forwardSims)}</section>
      <section class="m5-box"><h3>W20 反向推演</h3><form method="post" action="${e(formAction)}" class="m5-form">${periodHidden(period)}<input type="hidden" name="action" value="simulation_reverse"><div class="m5-form-grid"><label>测算名称<input name="name" maxlength="160" value="反向推演"></label><label>目标周期利润 T<input name="target_profit" value="150"></label><label>拟定售价 P<input name="price" value="${own.price ?? 29.99}"></label><label>原销量（周期）<input name="base_units" value="${metrics.units ?? 20}"></label><label>平台费率 f (%)<input name="fee_pct" value="${feePct}"></label><label>单件非广告成本 c<input name="unit_cost" value="${defaultCost}"></label><label>CPC<input name="cpc" value="${ad.cpc != null ? round2(ad.cpc) : 1.2}"></label><label>CVR (%)<input name="cvr_pct" value="${metrics.cvr != null ? round2(metrics.cvr*100) : 20}"></label><label>广告订单占比 (%)<input name="ad_share_pct" value="50"></label><label>固定成本 F<input name="fixed_cost" value="0"></label><label>目标利润率 m (%)<input name="target_margin_pct" value="20"></label><label>固定广告预算 A（可选）<input name="ad_budget" value=""></label></div><button class="primary" type="submit">保存反向推演</button></form><p class="m5-muted">Q_required=ceil((T+F)/u) 或固定预算 ceil((T+A+F)/b)；原销量 0 时百分比不可算；u≤0 且目标为正时提示不可行；平衡价与目标利润率价计入 F/Q；价格按分向上取整。反向销量不是降价保证增长的预测。</p>${simTable(reverseSims)}</section></div></section>
      <section class="m5-card"><h2>W21 多情景比较</h2><p class="m5-muted">同口径比较不同价格/销量/广告假设；情景假设与真实基线分开，不混作实际经营。</p>
        <form method="post" action="${e(formAction)}" class="m5-form">${periodHidden(period)}<input type="hidden" name="action" value="simulation_scenario"><div class="m5-form-grid"><label>情景名称<input name="name" placeholder="例如：适度降价" required></label><label>售价 P<input name="price" value="${own.price ?? 32.99}" required></label><label>周期销量 Q<input name="units" value="${metrics.units ?? 27}" required></label><label>平台费率 f (%)<input name="fee_pct" value="${feePct}"></label><label>单件非广告成本 c<input name="unit_cost" value="${defaultCost}" required></label><label>单件广告分摊 a<input name="unit_ad_cost" value="1.2"></label><label>固定成本 F<input name="fixed_cost" value="0"></label></div><button class="primary" type="submit">加入情景比较</button></form>${simTable(scenSims)}</section>`;
  } else if (tab === "alerts") {
    const fType = q.get("at") || "", fStatus = q.get("as") || "", fSeverity = q.get("asev") || "", fKw = (q.get("akw") || "").toLowerCase();
    let list = data.alerts || [];
    if (fType) list = list.filter(a => a.alert_type === fType);
    if (fStatus) list = list.filter(a => a.status === fStatus);
    if (fSeverity) list = list.filter(a => a.severity === fSeverity);
    if (fKw) list = list.filter(a => `${a.title} ${a.summary} ${a.metric} ${a.rule_basis}`.toLowerCase().includes(fKw));
    main = `<section class="m5-card"><div class="m5-hero-head"><div><h2>08 价格与利润预警（W23 全部预警）</h2><p class="m5-muted">复用 09 同一任务 ID 与权限；事件去重合并；处理完成与实际风险消除分开。阈值按基础校验提示，P10 规则阈值未配置。</p></div><form method="post" action="${e(formAction)}">${periodHidden(period)}<input type="hidden" name="action" value="alert_scan"><button class="primary" type="submit">扫描当前周期异常</button></form></div>
      <form method="get" action="/products/price-profit" class="m5-filter-form"><input type="hidden" name="store" value="${e(product.storeId)}"><input type="hidden" name="asin" value="${e(product.asin)}"><input type="hidden" name="sku" value="${e(product.sku)}"><input type="hidden" name="ptab" value="alerts">
        <label>类型<select name="at"><option value="">全部</option>${Object.entries(ALERT_TYPE_LABELS).map(([k,v])=>`<option value="${k}"${fType===k?" selected":""}>${e(v)}</option>`).join("")}</select></label>
        <label>严重度<select name="asev"><option value="">全部</option>${["high","medium","low","pending"].map(s=>`<option value="${s}"${fSeverity===s?" selected":""}>${s}</option>`).join("")}</select></label>
        <label>状态<select name="as"><option value="">全部</option>${Object.entries(ALERT_STATUS_LABELS).map(([k,v])=>`<option value="${k}"${fStatus===k?" selected":""}>${e(v)}</option>`).join("")}</select></label>
        <label>关键词<input name="akw" value="${e(q.get("akw") || "")}" placeholder="标题/规则/指标"></label><button type="submit">筛选</button></form>
      ${list.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>预警</th><th>类型</th><th>严重度/状态</th><th>指标/原值→新值</th><th>触发规则/时间</th><th>处理</th></tr></thead><tbody>${list.map(a=>`<tr><td><a class="p6-day-link" href="${e(href({ptab:"alerts", p6_panel:"alert", aid:a.id}, "#p6-drawer"))}"><strong>${e(a.title)}</strong></a><small>${e(a.summary)}</small></td><td>${e(ALERT_TYPE_LABELS[a.alert_type]||a.alert_type)}${a.fact_status !== "fact" ? `<small>${e(a.fact_status)}</small>` : ""}</td><td>${badge(a.severity, a.severity === "high" ? "err" : a.severity === "medium" ? "warn" : "info")} ${badge(ALERT_STATUS_LABELS[a.status]||a.status, a.status==="resolved"?"ok":a.status==="observing"?"info":"warn")}</td><td>${e(a.metric || "—")}<small>${a.old_value != null ? e(a.old_value) : "—"} → ${a.new_value != null ? e(a.new_value) : "—"}</small></td><td>${e(a.rule_basis)}<small>${e(a.observed_at || "")}${a.task_id ? ` · 任务 ${e(a.task_id)}` : ""}${a.plan_id ? ` · 计划 ${e(a.plan_id)}` : ""}</small></td><td><a class="p6-day-link" href="${e(href({ptab:"alerts", p6_panel:"alert", aid:a.id}, "#p6-drawer"))}">W22 详情</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">当前筛选无预警。${data.alerts.length ? "" : "请先录入价格/经营数据并点击扫描。"}</p>`}</section>`;
  } else if (tab === "plans") {
    const plans = data.plans || [];
    main = `<section class="m5-card"><div class="m5-hero-head"><div><h2>09 新建价格计划（W24 / W25 / W26 / W27）</h2><p class="m5-muted">六步向导：目标约束 → 数据与知识 → 正向/反向推演 → 价格及广告影响分析 → 多方案比较 → 方案审核与执行复核。未批准不替换生效方案；旧版本与历史保留；外部执行需独立权限。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({ptab:"plans", p6_panel:"plan", step:"1"}, "#p6-drawer"))}">W24 新建价格计划</a></div></div>
      <div class="p6-callout">外部执行权限：<strong>未授予</strong>（仅生成待执行人工任务与内部计划同步，不自动改价/改活动/改广告）。审批复用 P03 版本语义：仅一个当前生效版本，历史版本归档。</div>
      ${plans.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>计划</th><th>版本/类型</th><th>状态/步骤</th><th>周期</th><th>候选价/广告预算</th><th>任务/审核</th><th>操作</th></tr></thead><tbody>${plans.map(p=>{const sel=parseJson(p.selected_scenario_json,{});const links=(data.taskLinks||[]).filter(l=>l.plan_id===p.id&&l.status==="active").length;return `<tr><td><strong>${e(p.name)}</strong><small>实际产品 ${e(product.asin)} / ${e(product.sku)} · 基础价 ${money(p.base_price)}</small></td><td>v${e(p.version)}<small>${e(p.plan_type)}</small></td><td>${badge(PLAN_STATUS_LABELS[p.status]||p.status, p.status==="approved"?"ok":p.status==="pending_review"?"warn":p.status==="rejected"?"err":"info")}<small>第 ${e(p.current_step)} / 6 步</small></td><td>${e(p.start_date)}~${e(p.end_date)}<small>${e(p.cycle_days)} 天</small></td><td>${sel.effective_price != null ? money(sel.effective_price) : money(p.target_price)}<small>广告预算 ${money(sel.effective_ad_budget ?? p.ad_budget)}</small></td><td>${links} 个任务链接<small>${(data.planReviews||[]).filter(r=>r.plan_id===p.id).slice(0,1).map(r=>e(r.decision+"："+(r.opinion||""))).join("") || "暂无审核"}</small></td><td><a class="p6-day-link" href="${e(href({ptab:"plans", p6_panel:"plan", pid:p.id, step:String(p.status==="approved"||p.status==="pending_review"?"6":p.current_step||2)}, "#p6-drawer"))}">打开向导</a></td></tr>`;}).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无价格计划。点击 W24 新建，从目标与约束开始六步推演与审核。</p>`}</section>`;
  }

  const sections = `<div class="m5-page" id="p6-root"><section class="m5-card m5-hero"><div class="m5-hero-head"><div><h1>P06 价格与利润</h1><p class="m5-sub">美国站 ATVPDKIKX0DER · ${e(product.asin)} / ${e(product.sku)} · 负责人授权范围内按产品隔离</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({ptab:"competition"}))}">W07/W08 竞争趋势</a><a class="button-link" href="${e(href({p6_panel:"daily"}, "#p6-drawer"))}">录入经营日报</a><a class="button-link" href="${e(href({ptab:"plans", p6_panel:"plan", step:"1"}, "#p6-drawer"))}">W24 新建价格计划</a></div></div>${periodForm}</section>
    ${err ? `<p class="m5-alert error" role="alert">${e(err)}</p>` : ""}${saved ? `<p class="m5-alert ok">${e(savedText(saved, q))}</p>` : ""}
    ${metricCards}
    <nav class="m5-tabs" aria-label="P06 功能工作区">${navTab("overview","01/02 概况与 AI 判断")}${navTab("competition","03 价格竞争分析")}${navTab("reference","04 参考价与活动")}${navTab("profit","05 利润分析")}${navTab("ads","06 广告投入与收益")}${navTab("calc","07 定价测算")}${navTab("alerts","08 价格与利润预警")}${navTab("plans","09 新建价格计划")}</nav>
    ${main}</div>`;

  let overlays = "";
  if (panel) {
    overlays = renderPriceOverlay({url, product, scope, period, data, rows, metrics, own, comp, ad, costVersion, modelRows, esc, formatUtcTime, fmtTime, href, closeHref, formAction, saved, error:err, savedText: val => savedText(val, q)});
  }
  return {sections, overlays};
}
