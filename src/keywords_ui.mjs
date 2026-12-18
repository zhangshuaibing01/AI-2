import {
  normalizeKwPeriod, periodParams, loadKwData, latestScopeVersion, overviewMetrics, productSalesSummary,
  activePromoPlans, keywordTarget, targetStatus, latestRankObservation, keywordMetrics, keywordDailySeries,
  keywordTargetIds, aggregateMetrics, inPeriod, parseJson, fmtNum, fmtCurrency, fmtPct, fmtRatio
} from "./keywords_core.mjs";
import { KW_AI_LABELS } from "./keywords_ai.mjs";
import {
  ASSET_VALUE_LABELS, PROMO_STATUS_LABELS, KEYWORD_SOURCE_LABELS, MATCH_LABELS, TARGET_KIND_LABELS,
  CAMPAIGN_TYPE_LABELS, CAMPAIGN_STATUS_LABELS, GRANULARITY_LABELS, PLACEMENT_LABELS, OPERATION_NATURE_LABELS,
  OPERATION_CHANGE_LABELS, OPERATION_ENTITY_LABELS, REPORT_TYPE_LABELS, KW_CSS, statusBadge, rankOut, adRankOut,
  metricOrMissing, fmtRank, fmtInt, fmtCost, fmtRate, savedMessage, periodHidden
} from "./keywords_view.mjs";
import { renderSearchTermsTable } from "./keywords_overlays_data.mjs";
import { renderKeywordsOverlay } from "./keywords_overlays_ai.mjs";

function h(value) { return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }

export async function renderKeywordsPage({url, product, scope, esc, productHref, formatUtcTime, db, owner, modelRows}) {
  const e = typeof esc === "function" ? esc : h;
  const q = url.searchParams;
  const period = normalizeKwPeriod(q);
  const data = await loadKwData(db, owner, scope, period);
  const scopeVersion = latestScopeVersion(data);
  const ov = overviewMetrics(data, period);
  const ps = productSalesSummary(data, period);
  const activeKeywords = (data.keywords || []).filter(k => !k.archived);
  const activePlans = activePromoPlans(data);
  const fmtTime = typeof formatUtcTime === "function" ? formatUtcTime : v => String(v || "");
  const formAction = productHref(product, "/products/keywords-ads");
  const href = (extra = {}, hash = "") => productHref(product, "/products/keywords-ads", {...periodParams(period), ...extra}) + hash;
  const closeHref = href({}, "#m5-keywords");
  const error = q.get("error") || "";
  const saved = q.get("saved") || "";
  const savedText = saved ? savedMessage(saved, q) : "";
  const tab = q.get("tab") || "monitor";
  const view = {url, product, period, data, scopeVersion, esc:e, fmtTime, href, formAction, closeHref, modelRows:Array.isArray(modelRows) ? modelRows : [], savedText, error};

  const periodForm = `<form method="get" action="/products/keywords-ads" class="m5-period-form">
    <input type="hidden" name="store" value="${e(product.storeId || "")}"><input type="hidden" name="asin" value="${e(product.asin || "")}"><input type="hidden" name="sku" value="${e(product.sku || "")}"><input type="hidden" name="tab" value="${e(tab)}">
    <label>周期模式<select name="period_mode"><option value="month"${period.mode === "month" ? " selected" : ""}>按月（UTC）</option><option value="custom"${period.mode === "custom" ? " selected" : ""}>自定义日期</option></select></label>
    <label>月份<input type="month" name="month" value="${e(period.mode === "month" ? period.month : period.start.slice(0, 7))}"></label>
    <label>或开始日期<input type="date" name="ps" value="${e(period.mode === "custom" ? period.start : "")}"></label>
    <label>结束日期<input type="date" name="pe" value="${e(period.mode === "custom" ? period.end : "")}"></label>
    <button type="submit">应用周期</button>
    <span class="m5-muted">当前：${e(period.start)} 至 ${e(period.end)}（UTC） · 对比期 ${e(period.previousStart)} 至 ${e(period.previousEnd)} · 范围版本 v${e(scopeVersion)}</span>
  </form>`;

  const cardHref = (mkind, label, value, sub) => `<a class="m5-metric" href="${e(href({m5_panel:"metric", mkind}, "#m5-drawer"))}"><span class="m5-metric-label">${e(label)}</span><strong>${value}</strong><small>${sub}</small></a>`;
  const metricCards = `<section class="m5-metric-grid" aria-label="01 概况指标卡">
    ${cardHref("keyword", "有效关键词资产", `${ov.activeKeywordCount}<small> 个</small>`, `核心 ${activeKeywords.filter(k => k.value === "core").length} · 重点 ${activeKeywords.filter(k => k.value === "key").length} · 普通 ${activeKeywords.filter(k => k.value === "normal").length} · 待核实 ${activeKeywords.filter(k => k.value === "unverified").length}`)}
    ${cardHref("target", "自然排名目标达成", `${ov.targetSummary.achieved}<small> / ${ov.targetSummary.withTarget} 已设目标</small>`, `未达标 ${ov.targetSummary.notAchieved} · 缺失 ${ov.targetSummary.missing} · 稳定 ${ov.targetSummary.stable}；未设目标 ${Math.max(0, ov.activeKeywordCount - ov.targetSummary.withTarget)}`)}
    ${cardHref("ad", "活动级广告花费 / ACOS", ov.adLevel === "campaign" ? `${fmtCost(ov.campaignCost)}` : `<span class="m5-missing">${ov.adLevel === "lower_level_only" ? "缺活动级汇总（待获取）" : "待获取"}</span>`, ov.adLevel === "campaign" ? `广告销售额 ${fmtCost(ov.campaignSales)} · ACOS ${fmtRate(ov.acos)} · ROAS ${fmtRatio(ov.roas)} · 点击 ${fmtInt(ov.campaignClicks)}` : "仅按广告活动级报表计算；没有则不以低层加总冒充")}
    ${cardHref("profit", "TACOS / 广告销售占比", ov.tacos === null || ov.tacos === undefined ? `<span class="m5-missing">待获取</span>` : fmtRate(ov.tacos), ps.hasData ? `商品总销售额 ${fmtCost(ps.totalSales, ps.currency)} · 广告销售占比 ${fmtRate(ov.adSalesShare)}；TACOS = 活动级花费 ÷ 商品总销售额` : "未录入商品总销售额（TACOS 分母待获取）；P06 利润未接入")}
  </section>`;

  const promoReports = (data.reports || []).filter(r => r.report_type === "promotion_analysis");
  const latestReport = promoReports.find(r => r.period_start === period.start && r.period_end === period.end) || promoReports[0];
  const reportOut = latestReport ? parseJson(latestReport.report_json, {}) : null;
  const stale = latestReport && (latestReport.period_start !== period.start || latestReport.period_end !== period.end || Number(latestReport.scope_version || 0) !== Number(scopeVersion || 0));
  const aiBlock = `<section class="m5-card m5-ai-callout" id="m5-ai-block"><div class="m5-hero-head"><div><strong>02 AI 关键词与广告判断</strong><p class="m5-muted">基础推广综合分析（六视图）：推广总览目标、排名诊断、广告效率与成本约束、广告位置、优化建议、数据知识与预测。只基于真实已录入数据与已验证模型，缺口/失败不伪造报告。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}">W04 发起分析</a><a class="button-link" href="${e(href({m5_panel:"analysis", atab:"history"}, "#m5-drawer"))}">W05 报告历史与审计</a><a class="button-link" href="${e(href({m5_panel:"mining"}, "#m5-drawer"))}">W12 AI 关键词挖掘</a></div></div>
    ${latestReport ? `<p><strong>最新判断：</strong>${e(reportOut?.summary || "查看完整六视图报告")} ${stale ? statusBadge("周期/范围版本不一致，可能已过期", "warn") : statusBadge("当前周期", "ok")}</p><p class="m5-muted">周期 ${e(latestReport.period_start)} ~ ${e(latestReport.period_end)} · 范围版本 v${e(latestReport.scope_version)} · ${e(latestReport.provider)} ${e(latestReport.model_id)} · ${e(fmtTime(latestReport.created_at))}</p><div class="m5-actions"><a class="button-link" href="${e(href({m5_panel:"analysis", aid:latestReport.id, atab:"overview"}, "#m5-drawer"))}">W03 展开六视图报告</a><a class="button-link" href="${e(href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}">重新分析</a></div>` : `<p class="m5-empty">尚无成功的基础推广综合分析报告。请先选择已验证模型并确保当前周期有真实数据，再前往 W04 发起；缺失模型或数据不会生成占位报告。</p><div class="m5-actions"><a class="button-link" href="${e(href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}">W04 发起基础推广综合分析</a></div>`}
  </section>`;

  const tabLink = (key, label, extra = {}) => `<a href="${e(href({tab:key, ...extra}))}"${tab === key ? ' aria-current="page"' : ""}>${e(label)}</a>`;
  const tabs = `<nav class="m5-tabs" aria-label="03 统一管理工作区"><a href="${e(productHref(product,"/products/keyword-library"))}">父体关键词库</a>${tabLink("monitor", "推广监控 W05–W09")}${tabLink("library", "关键词库 W10–W14")}${tabLink("structure", "广告结构 W15–W17")}${tabLink("terms", "搜索词分析 W18–W19")}</nav>`;

  let mainContent = "";
  if (tab === "library") {
    const showArchived = q.get("archived") === "1";
    const kwq = (q.get("kwq") || "").toLowerCase();
    let rows = (data.keywords || []).filter(k => showArchived || !k.archived);
    if (q.get("value")) rows = rows.filter(k => k.value === q.get("value"));
    if (q.get("promo")) rows = rows.filter(k => k.promo_status === q.get("promo"));
    if (kwq) rows = rows.filter(k => `${k.keyword} ${parseJson(k.tags_json, []).join(" ")} ${k.source_note || ""}`.toLowerCase().includes(kwq));
    const filterForm = `<form method="get" action="/products/keywords-ads" class="m5-filter-form">
      <input type="hidden" name="store" value="${e(product.storeId || "")}"><input type="hidden" name="asin" value="${e(product.asin || "")}"><input type="hidden" name="sku" value="${e(product.sku || "")}"><input type="hidden" name="tab" value="library">${period.mode === "custom" ? `<input type="hidden" name="period_mode" value="custom"><input type="hidden" name="ps" value="${e(period.start)}"><input type="hidden" name="pe" value="${e(period.end)}">` : `<input type="hidden" name="period_mode" value="month"><input type="hidden" name="month" value="${e(period.month)}">`}
      <label>搜索<input name="kwq" value="${e(q.get("kwq") || "")}" placeholder="关键词/标签/来源说明"></label>
      <label>价值<select name="value"><option value="">全部</option>${Object.entries(ASSET_VALUE_LABELS).map(([k,v]) => `<option value="${k}"${q.get("value") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>推广状态<select name="promo"><option value="">全部</option>${Object.entries(PROMO_STATUS_LABELS).map(([k,v]) => `<option value="${k}"${q.get("promo") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>归档<select name="archived"><option value="0"${!showArchived ? " selected" : ""}>仅有效词库</option><option value="1"${showArchived ? " selected" : ""}>包含已移除（保留历史）</option></select></label>
      <button type="submit">筛选</button></form>`;
    const table = rows.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>关键词/标签</th><th>价值/推广状态</th><th>来源</th><th>目标（自然/广告）</th><th>最新排名（周期内）</th><th>目标判定</th><th>投放级指标（target）</th><th>操作</th></tr></thead><tbody>${rows.map(kw => {
      const target = keywordTarget(kw, activePlans), ts = targetStatus(kw, data.rankObs, activePlans, period), latest = latestRankObservation(data.rankObs, kw.id, period), m = keywordMetrics(data, kw.id, period);
      const tags = parseJson(kw.tags_json, []);
      return `<tr><td><a class="m5-plain-link" href="${e(href({m5_panel:"keyword", id:kw.id}, "#m5-drawer"))}"><strong>${e(kw.keyword)}</strong></a>${kw.archived ? ` ${statusBadge("已移除", "err")}` : ""}<small>${e(tags.join("、") || "无标签")}${kw.normalized_keyword && kw.normalized_keyword !== kw.keyword ? ` · 规范：${e(kw.normalized_keyword)}` : ""}</small></td>
        <td>${e(ASSET_VALUE_LABELS[kw.value] || kw.value)}<small>${e(PROMO_STATUS_LABELS[kw.promo_status] || kw.promo_status)}</small></td>
        <td>${e(KEYWORD_SOURCE_LABELS[kw.source] || kw.source)}<small>${e(kw.source_note || "")}</small></td>
        <td>${target.natural ? `Top ${e(target.natural)}` : "未设"} / ${target.ad ? `Top ${e(target.ad)}` : "未设"}<small>${e(target.source || "")}</small></td>
        <td>自然：${rankOut(latest)}<small>广告：${adRankOut(latest)}</small></td>
        <td>${statusBadge(ts.status === "achieved" ? "达标" : ts.status === "not_achieved" ? "未达标" : "缺失/不可判定", ts.status === "achieved" ? "ok" : ts.status === "not_achieved" ? "warn" : "")}<small>${e(ts.reason || "")}</small></td>
        <td>${m.hasData ? `花费 ${fmtCost(m.cost)}<small>点击 ${fmtInt(m.clicks)} · 订单 ${fmtInt(m.orders)} · ACOS ${fmtRate(m.acos)}</small>` : `<span class="m5-missing">待获取（无投放级报表）</span>`}</td>
        <td><a class="m5-plain-link" href="${e(href({m5_panel:"keyword", id:kw.id, ktab:"trend"}, "#m5-drawer"))}">W07 趋势</a> · <a class="m5-plain-link" href="${e(href({m5_panel:"keyword", id:kw.id, ktab:"edit"}, "#m5-drawer"))}">W13 编辑</a></td></tr>`;
    }).join("")}</tbody></table></div>` : `<p class="m5-empty">当前筛选无关键词。点击 W10 新增或 W12 AI 挖掘候选后人工加入。</p>`;
    mainContent = `<section class="m5-card"><div class="m5-hero-head"><div><h2>关键词库（W10–W14）</h2><p class="m5-muted">关键词资产与广告后台实际投放分开管理；批量去重规范化；目标变更生成候选版本不直接覆盖；暂停/移除保留历史。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({m5_panel:"add_kw"}, "#m5-drawer"))}">W10 新增关键词</a><a class="button-link" href="${e(href({m5_panel:"bulk"}, "#m5-drawer"))}">W11 批量管理</a><a class="button-link" href="${e(href({m5_panel:"mining"}, "#m5-drawer"))}">W12 AI 关键词挖掘</a><a class="button-link" href="${e(href({m5_panel:"plan", step:1}, "#m5-drawer"))}">W22 新建推广计划</a></div></div>${filterForm}${table}<p class="m5-muted">W14 暂停/移除在 W06 关键词详情页底部；W13 目标类字段编辑会生成待审核候选版本（W24）。</p></section>`;
  } else if (tab === "structure") {
    const sub = q.get("struct") || "campaigns";
    const subLink = (k, l) => `<a href="${e(href({tab:"structure", struct:k}))}"${sub === k ? ' aria-current="page"' : ""}>${e(l)}</a>`;
    let subContent = "";
    if (sub === "groups") {
      subContent = (data.adGroups || []).length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>广告组</th><th>所属活动</th><th>状态/默认竞价</th><th>关联商品</th><th>投放数</th><th>操作</th></tr></thead><tbody>${data.adGroups.map(g => `<tr><td>${e(g.name)}<small>${e(g.external_id)}</small></td><td><a class="m5-plain-link" href="${e(href({m5_panel:"campaign", id:g.campaign_id}, "#m5-drawer"))}">${e((data.campaigns.find(c => c.id === g.campaign_id) || {}).name || g.campaign_id)}</a></td><td>${e(CAMPAIGN_STATUS_LABELS[g.status] || g.status)}<small>${g.default_bid !== null && g.default_bid !== undefined ? fmtCost(g.default_bid, g.bid_currency) : "未记录"}</small></td><td>${(data.groupProducts || []).filter(p => p.ad_group_id === g.id).map(p => e(p.product_asin)).join("、") || "—"}</td><td>${(data.targets || []).filter(t => t.ad_group_id === g.id).length}</td><td><a class="m5-plain-link" href="${e(href({m5_panel:"ad_group", id:g.id}, "#m5-drawer"))}">W16 详情</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无广告组。请先在“广告数据录入”保存广告组。</p>`;
    } else if (sub === "targets") {
      subContent = (data.targets || []).length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>投放对象</th><th>类型/匹配</th><th>活动/组</th><th>关联关键词</th><th>竞价/状态</th><th>操作</th></tr></thead><tbody>${data.targets.map(t => `<tr><td>${e(t.keyword_text || t.expression || t.external_id)}<small>${e(t.external_id)}</small></td><td>${e(TARGET_KIND_LABELS[t.target_kind] || t.target_kind)} · ${e(MATCH_LABELS[t.match_type] || t.match_type)}</td><td>${e((data.campaigns.find(c => c.id === t.campaign_id) || {}).name || t.campaign_id)}<small>${e((data.adGroups.find(g => g.id === t.ad_group_id) || {}).name || t.ad_group_id)}</small></td><td>${t.keyword_id ? e((data.keywords.find(k => k.id === t.keyword_id) || {}).keyword || t.keyword_id) : statusBadge("未关联/未归因", "warn")}</td><td>${t.bid !== null && t.bid !== undefined ? fmtCost(t.bid, t.bid_currency) : "—"}<small>${e(CAMPAIGN_STATUS_LABELS[t.status] || t.status)}</small></td><td><a class="m5-plain-link" href="${e(href({m5_panel:"target", id:t.id}, "#m5-drawer"))}">W17 详情</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无投放对象。请先在“广告数据录入”保存广告组后新增投放。</p>`;
    } else if (sub === "placements") {
      const pls = (data.placements || []).filter(p => p.period_end >= period.start && p.period_start <= period.end);
      subContent = pls.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>层级/对象</th><th>位置</th><th>周期</th><th>展示</th><th>点击</th><th>花费</th><th>订单</th><th>销售额</th><th>加价%</th><th>来源</th></tr></thead><tbody>${pls.map(p => `<tr><td>${e(GRANULARITY_LABELS[p.granularity] || p.granularity)}</td><td>${e(PLACEMENT_LABELS[p.placement] || p.placement)}</td><td>${e(p.period_start)}~${e(p.period_end)}</td><td>${p.impressions ?? "缺失"}</td><td>${p.clicks ?? "缺失"}</td><td>${p.cost === null || p.cost === undefined ? "缺失" : fmtCost(p.cost, p.currency)}</td><td>${p.attributed_orders ?? "缺失"}</td><td>${p.ad_sales === null || p.ad_sales === undefined ? "缺失" : fmtCost(p.ad_sales, p.currency)}</td><td>${p.bid_adjustment_pct ?? "—"}</td><td>${e(p.source)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">当前周期无位置报表行（未录入不伪造；按实际层级保存，不跨层拆分）。</p>`;
    } else if (sub === "ops") {
      const ops = data.operations || [];
      subContent = ops.length ? `<ul class="m5-timeline">${ops.slice(0, 80).map(op => `<li><strong>${e(OPERATION_CHANGE_LABELS[op.change_type] || op.change_type)}</strong> ${statusBadge(OPERATION_NATURE_LABELS[op.nature] || op.nature, op.nature === "actual" ? "ok" : op.nature === "unverified" ? "warn" : "info")}<small>${e(op.observed_at)} · ${e(OPERATION_ENTITY_LABELS[op.entity_type] || op.entity_type)} ${e(op.entity_label || "")} · ${e(op.old_value || "—")} → ${e(op.new_value || "—")}</small><small>${e(op.reason || "")} · ${e(op.source)}${op.evidence ? " · 证据：" + e(op.evidence) : ""}</small></li>`).join("")}</ul>` : `<p class="m5-empty">暂无操作记录。可在“广告数据录入 → 操作记录”补录，严格区分实际/计划/预测/未验证。</p>`;
    } else if (sub === "data") {
      subContent = `<div class="m5-two-col"><section class="m5-box"><h3>已录入广告数据概览</h3><ul class="m5-list"><li>广告活动：${(data.campaigns || []).length} 个 · 广告组：${(data.adGroups || []).length} 个 · 投放对象：${(data.targets || []).length} 个</li><li>日/周期指标行：${(data.dailyMetrics || []).length} 条（campaign ${(data.dailyMetrics || []).filter(r => r.granularity === "campaign").length} / ad_group ${(data.dailyMetrics || []).filter(r => r.granularity === "ad_group").length} / target ${(data.dailyMetrics || []).filter(r => r.granularity === "target").length}）</li><li>位置报表：${(data.placements || []).length} 条 · 搜索词报表：${(data.searchTerms || []).length} 条 · 操作记录：${(data.operations || []).length} 条 · 商品总销售额：${(data.productDaily || []).length} 天 · BSR：${(data.bsrObs || []).length} 条</li></ul><p class="m5-muted">P12 外部广告/排名接口未接入：当前全部结构、报表、排名与操作均为人工核实录入，来源与归因窗口留痕；AI-2 不自动写入外部广告后台。</p></section><section class="m5-box"><h3>快速入口</h3><div class="m5-actions"><a class="button-link" href="${e(href({m5_panel:"ad_data"}, "#m5-drawer"))}">打开广告数据录入</a></div><p class="m5-muted">W15 广告活动、W16 广告组、W17 投放对象详情可直接点击下方表格行；共享预算不能拆成单词预算，投放/活动层级不混算。</p></section></div>`;
    } else {
      subContent = (data.campaigns || []).length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>广告活动</th><th>类型/状态</th><th>预算</th><th>广告组/投放数</th><th>活动级指标（campaign 层级）</th><th>操作</th></tr></thead><tbody>${data.campaigns.map(c => {
        const m = aggregateMetrics((data.dailyMetrics || []).filter(r => r.granularity === "campaign" && r.campaign_id === c.id && inPeriod(r.stat_date, period)));
        return `<tr><td><a class="m5-plain-link" href="${e(href({m5_panel:"campaign", id:c.id}, "#m5-drawer"))}"><strong>${e(c.name)}</strong></a><small>${e(c.external_id)}</small></td><td>${e(CAMPAIGN_TYPE_LABELS[c.campaign_type] || c.campaign_type)}<small>${e(CAMPAIGN_STATUS_LABELS[c.status] || c.status)}</small></td><td>${c.budget_amount !== null && c.budget_amount !== undefined ? `${e(c.budget_currency)} ${fmtNum(c.budget_amount)}` : "未记录"}<small>${c.budget_level === "shared" || c.budget_shared ? "共享预算（不拆分到单词）" : "活动预算"}</small></td><td>${(data.adGroups || []).filter(g => g.campaign_id === c.id).length} 个组 / ${(data.targets || []).filter(t => t.campaign_id === c.id).length} 个投放</td><td>${m.hasData ? `花费 ${fmtCost(m.cost, m.currency)} · ACOS ${fmtRate(m.acos)}<small>点击 ${fmtInt(m.clicks)} · 订单 ${fmtInt(m.orders)} · 销售额 ${fmtCost(m.sales, m.currency)}</small>` : `<span class="m5-missing">待获取（无活动级报表）</span>`}</td><td><a class="m5-plain-link" href="${e(href({m5_panel:"campaign", id:c.id}, "#m5-drawer"))}">W15 详情</a></td></tr>`;
      }).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无广告活动。请先在“广告数据录入”新增活动，再建广告组、投放与报表。</p>`;
    }
    mainContent = `<section class="m5-card"><div class="m5-hero-head"><div><h2>广告结构（W15–W17）</h2><p class="m5-muted">活动/广告组/投放对象严格层级归属；每日指标仅 campaign/ad_group/target 粒度，搜索词独立粒度，位置报表按实际粒度不跨层拆分；广告排名归因到活动，不复制到全部活动。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({m5_panel:"ad_data"}, "#m5-drawer"))}">广告数据录入</a></div></div>
      <nav class="m5-tabs">${subLink("campaigns", "活动 W15")}${subLink("groups", "广告组 W16")}${subLink("targets", "投放 W17")}${subLink("placements", "位置报表 W08")}${subLink("ops", "操作时间线 W09")}${subLink("data", "数据覆盖与接口缺口")}</nav>${subContent}</section>`;
  } else if (tab === "terms") {
    const kind = q.get("st_kind") || "all";
    const stq = (q.get("stq") || "").toLowerCase();
    let terms = (data.searchTerms || []).filter(st => st.period_end >= period.start && st.period_start <= period.end);
    if (stq) terms = terms.filter(st => st.search_term.toLowerCase().includes(stq));
    const classify = st => {
      if (st.clicks > 0 && st.attributed_orders > 0) return "high";
      if (st.clicks > 0 && st.attributed_orders === 0) return "low";
      return "other";
    };
    if (kind === "high") terms = terms.filter(st => classify(st) === "high");
    else if (kind === "low") terms = terms.filter(st => classify(st) === "low");
    else if (kind === "pending") terms = terms.filter(st => st.maturity !== "mature");
    else if (kind === "observing") terms = terms.filter(st => (data.items || []).some(it => it.search_term_id === st.id && it.status === "observing"));
    else if (kind === "negative") terms = terms.filter(st => (data.items || []).some(it => it.search_term_id === st.id && it.item_type === "low_effort_traffic" && it.status === "candidate_generated"));
    const termFilter = `<form method="get" action="/products/keywords-ads" class="m5-filter-form"><input type="hidden" name="store" value="${e(product.storeId || "")}"><input type="hidden" name="asin" value="${e(product.asin || "")}"><input type="hidden" name="sku" value="${e(product.sku || "")}"><input type="hidden" name="tab" value="terms">${period.mode === "custom" ? `<input type="hidden" name="period_mode" value="custom"><input type="hidden" name="ps" value="${e(period.start)}"><input type="hidden" name="pe" value="${e(period.end)}">` : `<input type="hidden" name="period_mode" value="month"><input type="hidden" name="month" value="${e(period.month)}">`}
      <label>筛选<select name="st_kind">${[["all","全部搜索词"],["high","高转化（点击>0且订单>0）"],["low","低效流量候选（有点击无订单）"],["pending","归因未成熟（不能直接判无效）"],["observing","继续观察中"],["negative","否定候选（待审核）"]].map(([k,v]) => `<option value="${k}"${kind === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label><label>搜索词<input name="stq" value="${e(q.get("stq") || "")}"></label><button type="submit">筛选</button></form>`;
    mainContent = `<section class="m5-card"><div class="m5-hero-head"><div><h2>搜索词分析（W18–W19）</h2><p class="m5-muted">搜索词是独立报告粒度（不重复加总进关键词投放花费）；低转化不等于无效，需核实样本与归因成熟度；动作只创建记录/事项或预填 W22，否定需人工审核不自动执行。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({m5_panel:"ad_data", dtab:"search_term"}, "#m5-drawer"))}">W18 录入搜索词报表</a></div></div>${termFilter}${renderSearchTermsTable(view, data, terms)}<p class="m5-muted">高转化/低效流量判定为基础数据事实筛选（有点击无订单等），不代表因果结论；低效流量事项需结合归因成熟度、样本量与人工核实。</p></section>`;
  } else {
    const kwq = (q.get("mkwq") || "").toLowerCase();
    const goal = q.get("goal") || "", coverage = q.get("coverage") || "";
    let monitorRows = activeKeywords.map(kw => ({kw, target:keywordTarget(kw, activePlans), ts:targetStatus(kw, data.rankObs, activePlans, period), latest:latestRankObservation(data.rankObs, kw.id, period), m:keywordMetrics(data, kw.id, period)}));
    if (kwq) monitorRows = monitorRows.filter(r => `${r.kw.keyword} ${parseJson(r.kw.tags_json, []).join(" ")}`.toLowerCase().includes(kwq));
    if (goal === "achieved") monitorRows = monitorRows.filter(r => r.ts.status === "achieved");
    else if (goal === "not_achieved") monitorRows = monitorRows.filter(r => r.ts.status === "not_achieved");
    else if (goal === "missing") monitorRows = monitorRows.filter(r => !r.ts.target.natural || r.ts.status === "missing");
    if (coverage === "with_rank") monitorRows = monitorRows.filter(r => r.latest);
    else if (coverage === "no_rank") monitorRows = monitorRows.filter(r => !r.latest);
    else if (coverage === "with_metrics") monitorRows = monitorRows.filter(r => r.m.hasData);
    else if (coverage === "no_metrics") monitorRows = monitorRows.filter(r => !r.m.hasData);
    const monitorFilter = `<form method="get" action="/products/keywords-ads" class="m5-filter-form"><input type="hidden" name="store" value="${e(product.storeId || "")}"><input type="hidden" name="asin" value="${e(product.asin || "")}"><input type="hidden" name="sku" value="${e(product.sku || "")}"><input type="hidden" name="tab" value="monitor">${period.mode === "custom" ? `<input type="hidden" name="period_mode" value="custom"><input type="hidden" name="ps" value="${e(period.start)}"><input type="hidden" name="pe" value="${e(period.end)}">` : `<input type="hidden" name="period_mode" value="month"><input type="hidden" name="month" value="${e(period.month)}">`}
      <label>关键词/标签<input name="mkwq" value="${e(q.get("mkwq") || "")}"></label>
      <label>目标达成<select name="goal"><option value="">全部</option><option value="achieved"${goal === "achieved" ? " selected" : ""}>已达标</option><option value="not_achieved"${goal === "not_achieved" ? " selected" : ""}>未达标</option><option value="missing"${goal === "missing" ? " selected" : ""}>缺失/未设目标</option></select></label>
      <label>数据覆盖<select name="coverage"><option value="">全部</option><option value="with_rank"${coverage === "with_rank" ? " selected" : ""}>有排名观察</option><option value="no_rank"${coverage === "no_rank" ? " selected" : ""}>无排名观察（缺失）</option><option value="with_metrics"${coverage === "with_metrics" ? " selected" : ""}>有投放级指标</option><option value="no_metrics"${coverage === "no_metrics" ? " selected" : ""}>无投放级指标</option></select></label>
      <button type="submit">筛选监控关键词</button></form>`;
    const monitorTable = monitorRows.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>关键词/状态</th><th>目标（自然/广告）</th><th>最新自然排名</th><th>最新广告排名（归因）</th><th>达成判定</th><th>花费/CPC</th><th>CTR/CVR</th><th>投放级订单/ACOS</th><th>操作</th></tr></thead><tbody>${monitorRows.map(r => `<tr>
      <td><a class="m5-plain-link" href="${e(href({m5_panel:"keyword", id:r.kw.id}, "#m5-drawer"))}"><strong>${e(r.kw.keyword)}</strong></a><small>${e(ASSET_VALUE_LABELS[r.kw.value] || r.kw.value)} · ${e(PROMO_STATUS_LABELS[r.kw.promo_status] || r.kw.promo_status)}</small></td>
      <td>${r.target.natural ? `Top ${e(r.target.natural)}` : "未设"} / ${r.target.ad ? `Top ${e(r.target.ad)}` : "未设"}<small>${e(r.target.source || "")}</small></td>
      <td>${rankOut(r.latest)}<small>${r.latest ? e(r.latest.observed_date) + " · " + e(r.latest.source) + " · " + e(r.latest.nature) : "未观测/缺失不当作 0"}</small></td>
      <td>${adRankOut(r.latest)}<small>${r.latest ? "归因：" + e(r.latest.ad_attribution || "—") : "归因活动独立，不复制到全部活动"}</small></td>
      <td>${statusBadge(r.ts.status === "achieved" ? "达标" : r.ts.status === "not_achieved" ? "未达标" : "缺失/不可判定", r.ts.status === "achieved" ? "ok" : r.ts.status === "not_achieved" ? "warn" : "")}<small>${e(r.ts.reason || "")}</small></td>
      <td>${r.m.hasData ? fmtCost(r.m.cost) : `<span class="m5-missing">待获取</span>`}<small>CPC ${r.m.hasData ? fmtCost(r.m.cpc) : "—"}</small></td>
      <td>${r.m.hasData ? fmtRate(r.m.ctr) : "—"}<small>CVR ${r.m.hasData ? fmtRate(r.m.cvr) : "—"}</small></td>
      <td>${r.m.hasData ? `订单 ${fmtInt(r.m.orders)}<small>ACOS ${fmtRate(r.m.acos)} · 销售额 ${fmtCost(r.m.sales)}</small>` : "—"}</td>
      <td><a class="m5-plain-link" href="${e(href({m5_panel:"keyword", id:r.kw.id, ktab:"trend"}, "#m5-drawer"))}">W07 六图趋势</a> · <a class="m5-plain-link" href="${e(href({m5_panel:"keyword", id:r.kw.id, ktab:"placement"}, "#m5-drawer"))}">W08 位置</a> · <a class="m5-plain-link" href="${e(href({m5_panel:"keyword", id:r.kw.id, ktab:"ops"}, "#m5-drawer"))}">W09 操作</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">${activeKeywords.length ? "当前筛选无监控关键词。可点击“补录排名/广告数据”或调整筛选。" : "词库尚无有效关键词。可先 W10 新增或 W12 AI 挖掘。"}</p>`;
    mainContent = `<section class="m5-card"><div class="m5-hero-head"><div><h2>推广监控（W05–W09）</h2><p class="m5-muted">周期筛选见顶部；关键词监控总览按当前周期最新观察与投放级（target）指标展示；点击关键词进入 W06 详情，W07 提供六张默认对齐日趋势小图（缺失断点、排名轴反向、点击某天看当日详情），W08 位置按实际层级，W09 操作时间线区分实际/计划/预测/未验证。</p></div><div class="m5-toolbar"><a class="button-link" href="${e(href({m5_panel:"ad_data"}, "#m5-drawer"))}">补录排名 / 广告数据</a></div></div>${monitorFilter}<p class="m5-muted">共 ${activeKeywords.length} 个有效关键词；当前筛选显示 ${monitorRows.length} 个。周期 ${e(period.start)} 至 ${e(period.end)}；对比期 ${e(period.previousStart)} 至 ${e(period.previousEnd)}。</p>${monitorTable}</section>`;
  }

  const activeItems = (data.items || []).filter(it => it.status !== "resolved");
  const statusLabels = {open:"待处理", observing:"观察中", in_progress:"处理中", candidate_generated:"候选已生成", review_pending:"待审核", resolved:"已记录完成"};
  const sideItems = activeItems.slice(0, 8).map(it => `<li><a href="${e(href({m5_panel:"item", id:it.id}, "#m5-drawer"))}">${e(it.title)}</a><small>${e((KW_AI_LABELS.ITEM_TYPE_LABELS || {})[it.item_type] || it.item_type)} · ${e(statusLabels[it.status] || it.status)} · ${it.priority === "high" ? "高优先级" : it.priority === "low" ? "低优先级" : "中优先级"} · 观察 ${e(it.observed_at)}</small></li>`).join("");
  const side = `<aside class="m5-side"><details class="m5-side-card" open><summary>待优化事项（未完成 ${activeItems.length}）</summary>
    <div class="m5-actions"><a class="button-link" href="${e(href({m5_panel:"items"}, "#m5-drawer"))}">W21 全部事项</a><form method="post" action="${e(formAction)}" class="m5-inline">${periodHidden(period)}<input type="hidden" name="action" value="item_scan"><button type="submit">立即校验生成</button></form></div>
    <p class="m5-muted">来源：真实数据确定性比较（排名偏离目标、有点击无订单、连续达标降本评估、高转化/低效搜索词、缺数据、待审核、到期复核等）；阈值未配置项已标注；同事件同任务去重；处理完成不等于风险解除。</p>
    ${sideItems ? `<ul class="m5-side-list">${sideItems}</ul>` : `<p class="m5-empty">暂无未完成事项。点击“立即校验生成”基于真实数据生成；P06/P07/P12 未接入项会标注数据缺口。</p>`}
    ${activeItems.length > 8 ? `<p class="m5-muted">仅显示前 8 条，其余请在 W21 查看。</p>` : ""}
    <div class="m5-actions"><a class="button-link" href="${e(href({m5_panel:"plans"}, "#m5-drawer"))}">方案版本列表</a><a class="button-link" href="${e(href({m5_panel:"plan", step:1}, "#m5-drawer"))}">新建推广计划 W22</a></div>
  </details></aside>`;

  const body = `<div class="m5-page" id="m5-keywords" data-p05-page="keywords-ads">
    <section class="m5-card m5-hero"><div class="m5-hero-head"><div><span class="m5-small">P05 · 关键词与广告</span><h1>关键词与广告</h1><p class="m5-sub">${e(product.manualName || product.localName || product.title || product.asin)} · 美国站（ATVPDKIKX0DER） · 店铺 ${e(product.storeName || product.storeId || "")} · ASIN ${e(product.asin || "")}${product.sku ? ` · SKU ${e(product.sku)}` : ""}</p></div><div class="m5-toolbar"><a class="m5-btn" href="${e(href({m5_panel:"plan", step:1}, "#m5-drawer"))}">新建推广计划 W22</a><a class="button-link" href="${e(href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}">AI 综合分析 W04</a></div></div>${periodForm}
      ${error ? `<p class="m5-alert error" role="alert">${e(error)}</p>` : ""}${savedText ? `<p class="m5-alert ok">${e(savedText)}</p>` : ""}
    </section>
    ${metricCards}
    ${aiBlock}
    <div class="m5-layout"><main class="m5-main"><div class="m5-card">${tabs}</div>${mainContent}</main>${side}</div>
  </div>`;
  const overlays = renderKeywordsOverlay(view);
  return {sections:body, overlays};
}

export { KW_CSS };