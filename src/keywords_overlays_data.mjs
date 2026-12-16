import {
  keywordMetrics, keywordTarget, activePromoPlans, targetStatus, latestRankObservation, keywordDailySeries,
  keywordTargetIds, aggregateMetrics, overviewMetrics, productSalesSummary, inPeriod, parseJson,
  fmtNum, fmtPct, fmtCurrency, fmtRatio, campaignMetrics, groupMetrics, targetMetrics
} from "./keywords_core.mjs";
import { renderPromotionReport, renderItemReport, KW_AI_LABELS } from "./keywords_ai.mjs";
import {
  KW_CSS as _css, ASSET_VALUE_LABELS, PROMO_STATUS_LABELS, KEYWORD_SOURCE_LABELS, MATCH_LABELS, TARGET_KIND_LABELS,
  CAMPAIGN_TYPE_LABELS, CAMPAIGN_STATUS_LABELS, GRANULARITY_LABELS, PLACEMENT_LABELS, OPERATION_NATURE_LABELS,
  OPERATION_CHANGE_LABELS, OPERATION_ENTITY_LABELS, REPORT_TYPE_LABELS, CHANGE_LABELS, periodHidden, chartSvg,
  modelSelectOptions, escAttr, statusBadge, rankOut, adRankOut, metricCell, metricOrMissing, fmtInt, fmtRate, fmtCost
} from "./keywords_view.mjs";

const TABS_TREND = [
  ["natural","自然排名", {invert:true, format:v => `#${v}`}],
  ["ad","广告排名", {invert:true, format:v => `#${v}`}],
  ["cost","花费", {format:v => fmtCost(v)}],
  ["cpc","CPC", {format:v => fmtCost(v)}],
  ["ctr","CTR", {format:v => fmtRate(v)}],
  ["cvr","CVR", {format:v => fmtRate(v)}]
];
const EXTRA_CHARTS = [["impressions","展示量"],["clicks","点击量"],["orders","归因订单"],["sales","广告销售额"],["acos","ACOS"],["roas","ROAS"],["cpa","CPA"]];

export function options(rows, valueKey, labelFn, selected = "", placeholder = "请选择") {
  return `<option value="">${escAttr(placeholder)}</option>` + rows.map(row => `<option value="${escAttr(row[valueKey])}"${String(row[valueKey]) === String(selected) ? " selected" : ""}>${escAttr(labelFn(row))}</option>`).join("");
}
export function keywordLabel(data, id) { const kw = (data.keywords || []).find(k => k.id === id); return kw ? kw.keyword : id || "—"; }
export function campaignLabel(data, id) { const c = (data.campaigns || []).find(x => x.id === id); return c ? c.name : id || "—"; }
export function groupLabel(data, id) { const g = (data.adGroups || []).find(x => x.id === id); return g ? g.name : id || "—"; }
export function targetLabel(data, id) { const t = (data.targets || []).find(x => x.id === id); return t ? (t.keyword_text || t.expression || t.external_id) : id || "—"; }

export function metricSnapshotHtml(m, cur = "USD") {
  if (!m.hasData) return `<span class="m5-missing">无数据（未录入对应层级的报表行）</span>`;
  return `<div class="m5-kpi-line"><span>展示 <b>${m.impressions === null ? "缺失" : fmtInt(m.impressions)}</b></span><span>点击 <b>${m.clicks === null ? "缺失" : fmtInt(m.clicks)}</b></span><span>花费 <b>${m.cost === null ? "缺失" : fmtCost(m.cost, m.currency || cur)}</b></span><span>订单 <b>${m.orders === null ? "缺失" : fmtInt(m.orders)}</b></span><span>广告销售额 <b>${m.sales === null ? "缺失" : fmtCost(m.sales, m.currency || cur)}</b></span><span>CTR <b>${fmtRate(m.ctr)}</b></span><span>CPC <b>${fmtCost(m.cpc, m.currency || cur)}</b></span><span>CVR <b>${fmtRate(m.cvr)}</b></span><span>ACOS <b>${fmtRate(m.acos)}</b></span><span>ROAS <b>${fmtRatio(m.roas)}</b></span></div>${m.partial ? `<p class="m5-muted">部分指标分子/分母缺失，已按有效成对数据计算并标注 partial；缺失不当作 0。</p>` : ""}`;
}

export function renderSearchTermsTable(view, data, rows) {
  const e = view.esc;
  if (!rows.length) return `<p class="m5-empty">当前周期暂无搜索词报表数据。搜索词为独立报告粒度（不是关键词投放报表的简单拆分），未录入时不伪造；可在广告数据录入 W18 手动录入或等待 P12 接口。</p>`;
  return `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>搜索词</th><th>来源活动/组/投放</th><th>匹配</th><th>展示</th><th>点击</th><th>花费</th><th>订单</th><th>销售额</th><th>CTR</th><th>CPC</th><th>CVR</th><th>ACOS</th><th>归因/来源</th><th>操作</th></tr></thead><tbody>${rows.map(st => `<tr><td><strong>${e(st.search_term)}</strong>${st.keyword_id ? `<small>词库：${e(keywordLabel(data, st.keyword_id))}</small>` : `<small>未关联词库词</small>`}</td><td>${e(campaignLabel(data, st.campaign_id))}<small>${e(groupLabel(data, st.ad_group_id))} · ${e(targetLabel(data, st.target_id))}</small></td><td>${e(MATCH_LABELS[st.match_type] || st.match_type)}<small>${e(st.period_start)} ~ ${e(st.period_end)}</small></td><td>${fmtInt(st.impressions)}</td><td>${fmtInt(st.clicks)}</td><td>${fmtCost(st.cost, st.currency)}</td><td>${fmtInt(st.attributed_orders)}</td><td>${fmtCost(st.ad_sales, st.currency)}</td><td>${fmtRate(st.ctr)}</td><td>${fmtCost(st.cpc, st.currency)}</td><td>${fmtRate(st.cvr)}</td><td>${fmtRate(st.acos)}</td><td>${e(st.maturity)}/${e(st.attribution_window)}<small>${e(st.source)} ${e(st.source_ref || "")}</small></td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"search_term", id:st.id}, "#m5-drawer"))}">W19 详情</a></td></tr>`).join("")}</tbody></table></div>`;
}

export function renderMetricOverlay(view) {
  const e = view.esc, q = view.url.searchParams, kind = q.get("mkind") || "overview";
  const ov = overviewMetrics(view.data, view.period), ps = productSalesSummary(view.data, view.period);
  let title = "W02 指标口径明细", body = "";
  const common = `<div class="m5-ai-callout"><strong>周期：</strong>${e(view.period.start)} 至 ${e(view.period.end)}（UTC） · 范围版本 v${e(view.scopeVersion)}<br>口径原则：关键词监控/投放层只使用投放级（target）报表；产品整体花费/ACOS 只使用广告活动级（campaign）报表；二者不重复相加。缺失/未观测不当作 0。搜索词报表为独立粒度，不重复加总进关键词花费。</div>`;
  if (kind === "keyword") {
    body = `<section class="m5-box"><h3>关键词资产口径</h3><p>有效关键词 ${ov.activeKeywordCount} 个（未归档）。</p><p>已设自然排名目标 ${ov.targetSummary.withTarget} · 达标 ${ov.targetSummary.achieved} · 未达标 ${ov.targetSummary.notAchieved} · 缺失/不可判定 ${ov.targetSummary.missing} · 未设目标 ${ov.activeKeywordCount - ov.targetSummary.withTarget}；连续达标（稳定）${ov.targetSummary.stable}。稳定阈值尚未配置，仅作基础比较展示。</p><p class="m5-muted">数据来源：kw_keywords / kw_rank_observations（周期内最新观察） / 生效推广方案目标。</p></section>`;
  } else if (kind === "target") {
    body = `<section class="m5-box"><h3>排名目标达成口径</h3><p>以周期内最新一条排名观察与生效目标比较（生效推广方案目标优先于词库字段）。</p><ul class="m5-list"><li>已达成：最新自然排名 ≤ 目标 Top N</li><li>未达成：最新自然排名 > 目标 Top N，或最新状态为未上榜</li><li>缺失：无观察、未观测、数据缺失（不计为 0 或达标）</li><li>稳定：连续 ≥2 次有效观察达标（基础比较值；稳定阈值待 P10 规则配置）</li></ul><p>当前统计：目标数 ${ov.targetSummary.withTarget} · 达标 ${ov.targetSummary.achieved} · 未达标 ${ov.targetSummary.notAchieved} · 缺失 ${ov.targetSummary.missing} · 稳定 ${ov.targetSummary.stable}。</p></section>`;
  } else if (kind === "ad") {
    const statusText = ov.adLevel === "campaign" ? "已录入广告活动级报表，可计算产品整体广告花费/ACOS" : ov.adLevel === "lower_level_only" ? "仅有广告组/投放级报表，缺少活动级汇总；产品整体广告花费待获取，不以低层级加总冒充" : "尚无广告日/周期指标";
    body = `<section class="m5-box"><h3>广告花费/销售额口径（活动级）</h3><p>${e(statusText)}</p>${metricSnapshotHtml({hasData:ov.adLevel === "campaign", impressions:ov.campaignImpressions, clicks:ov.campaignClicks, cost:ov.campaignCost, orders:ov.campaignOrders, sales:ov.campaignSales, ctr:ov.ctr, cpc:ov.cpc, cvr:ov.cvr, acos:ov.acos, roas:ov.roas, partial:ov.adPartial})}<p class="m5-muted">数据来源：kw_ad_daily_metrics.granularity='campaign'，周期 ${e(view.period.start)} 至 ${e(view.period.end)}；来源与归因窗口保留在原始日/周期行。</p></section>`;
  } else if (kind === "profit") {
    body = `<section class="m5-box"><h3>TACOS / 广告销售占比口径</h3><p>商品总销售额：${ps.hasData ? `${fmtCost(ps.totalSales, ps.currency)}（${ps.rows} 天）` : `<span class="m5-missing">待获取（未录入商品总销售额）</span>`}</p><p>TACOS = 周期广告花费（活动级） ÷ 商品总销售额：<strong>${fmtRate(ov.tacos)}</strong>${!ps.hasData || ov.adLevel !== "campaign" ? "（至少缺广告花费或商品总销售额，未计算不冒充）" : ""}</p><p>广告销售占比 = 活动级广告销售额 ÷ 商品总销售额：<strong>${fmtRate(ov.adSalesShare)}</strong></p><p class="m5-muted">P06 价格与利润未接入，利润/TACOS 目标阈值不可用；缺失数据需补录商品总销售额与活动级广告报表。</p></section>`;
  } else {
    body = `<div class="m5-two-col"><section class="m5-box"><h3>资产与目标</h3><p>有效关键词 ${ov.activeKeywordCount} 个；已设目标 ${ov.targetSummary.withTarget}，其中达标 ${ov.targetSummary.achieved}、未达标 ${ov.targetSummary.notAchieved}、缺失 ${ov.targetSummary.missing}、稳定 ${ov.targetSummary.stable}。</p></section><section class="m5-box"><h3>广告与销售</h3><p>活动级广告花费：${ov.campaignCost === null ? `<span class="m5-missing">待获取</span>` : fmtCost(ov.campaignCost)}；广告销售额：${ov.campaignSales === null ? `<span class="m5-missing">待获取</span>` : fmtCost(ov.campaignSales)}；ACOS：${fmtRate(ov.acos)}；TACOS：${fmtRate(ov.tacos)}。</p><p class="m5-muted">P06 利润/P07 库存未接入；P10 规则未接入。</p></section></div>`;
  }
  return {title, body:`${common}${body}`, size:"m5-drawer"};
}

export function renderAddKeywordOverlay(view) {
  const e = view.esc, hidden = periodHidden(view.period);
  return {title:"W10 新增关键词（单个/批量）", size:"m5-drawer-wide", body:`<div class="m5-ai-callout"><strong>新增规则：</strong>按小写/空白与标点规范化去重；来源、原始上下文、目标与复核日期均留痕。关键词资产与广告后台实际投放分开记录，不虚构搜索量/排名。批量每行一个，单次最多 50 个。</div>
  <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="keyword_add">
    <label>关键词（每行一个，支持批量）<textarea name="keywords" rows="5" required placeholder="例如：wireless earbuds&#10;bluetooth headphones"></textarea></label>
    <div class="form-grid">
      <label>语言<input name="language" value="en" maxlength="20"></label>
      <label>标签（逗号分隔，最多 12 个）<input name="tags" placeholder="核心卖点,场景词"></label>
      <label>价值分类<select name="value">${Object.entries(ASSET_VALUE_LABELS).map(([k,v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select></label>
      <label>推广状态<select name="promo_status">${Object.entries(PROMO_STATUS_LABELS).filter(([k]) => k !== "paused").map(([k,v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select></label>
      <label>来源<select name="source">${Object.entries(KEYWORD_SOURCE_LABELS).map(([k,v]) => `<option value="${k}"${k === "manual" ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>来源说明/上下文<input name="source_note" maxlength="500" placeholder="例如：竞品标题中提取 / 人工经验"></label>
      <label>相关性（1–5，可选）<input type="number" name="relevance" min="1" max="5" step="1"></label>
      <label>自然排名目标 Top（可选）<input type="number" name="target_natural_rank" min="1" max="200" step="1"></label>
      <label>广告排名目标 Top（可选，需归因）<input type="number" name="target_ad_rank" min="1" max="200" step="1"></label>
      <label>目标周期（天，可选）<input type="number" name="target_period_days" min="1" max="365" step="1"></label>
      <label>花费预算上限（可选）<input type="number" name="cost_budget_limit" min="0" step="0.01"></label>
      <label>预算币种<input name="budget_currency" maxlength="3" value="USD"></label>
      <label>复核日期（可选）<input type="date" name="review_date"></label>
      <label>推广开始日期（可选）<input type="date" name="promo_start_date"></label>
      <label>推广结束日期（可选）<input type="date" name="promo_end_date"></label>
    </div>
    <label>新增原因/备注<input name="reason" maxlength="300" placeholder="例如：新品核心词建库"></label>
    <div class="m5-actions"><button class="primary" type="submit">保存关键词</button><a href="${e(view.closeHref)}">取消</a></div>
  </form>`};
}

export function renderKeywordOverlay(view, kwId) {
  const e = view.esc, {data, period} = view;
  const kw = (data.keywords || []).find(k => k.id === kwId);
  if (!kw) return {title:"W06 关键词详情", size:"m5-drawer-wide", body:`<div class="m5-empty">关键词不存在或不在当前授权范围。</div>`};
  const q = view.url.searchParams, ktab = q.get("ktab") || "overview";
  const tabs = [["overview","W06 概览与目标"],["trend","W07 六图趋势与日详情"],["placement","W08 广告位置"],["ops","W09 操作时间线"],["ai","AI 诊断"],["edit","W13 编辑"]];
  const tabsHtml = `<nav class="drawer-tabs" aria-label="关键词详情">${tabs.map(([k,v]) => `<a href="${e(view.href({m5_panel:"keyword", id:kw.id, ktab:k}, "#m5-drawer"))}"${ktab === k ? ' aria-current="page"' : ""}>${e(v)}</a>`).join("")}</nav>`;
  const activePlans = activePromoPlans(data), target = keywordTarget(kw, activePlans), ts = targetStatus(kw, data.rankObs, activePlans, period), m = keywordMetrics(data, kw.id, period);
  const targetIds = keywordTargetIds(data, kw.id);
  const linkedTargets = (data.targets || []).filter(t => t.keyword_id === kw.id || t.normalized_keyword === kw.normalized_key);
  const latest = latestRankObservation(data.rankObs, kw.id, period);
  const tags = parseJson(kw.tags_json, []);
  const header = `<div class="m5-ai-callout"><strong>${e(kw.keyword)}</strong> ${Number(kw.archived) === 1 ? statusBadge("已移除","err") : statusBadge(PROMO_STATUS_LABELS[kw.promo_status] || kw.promo_status, kw.promo_status === "key_promotion" ? "ok" : kw.promo_status === "paused" ? "warn" : "info")} ${statusBadge(ASSET_VALUE_LABELS[kw.value] || kw.value)}
    <div class="m5-tags">${tags.map(t => `<span class="m5-tag">${e(t)}</span>`).join("")}</div>
    <p class="field-note">周期 ${e(period.start)} 至 ${e(period.end)} · 目标来源：${e(target.source)} · 自然目标 ${target.natural ? `Top ${e(target.natural)}` : "未设"} · 广告目标 ${target.ad ? `Top ${e(target.ad)}` : "未设"} · 当前判定：${e(ts.reason)}</p></div>`;
  let body = header;
  if (ktab === "overview") {
    const bsr = (data.bsrObs || []).filter(b => b.observed_date >= period.start && b.observed_date <= period.end);
    const history = (data.histories || []).filter(h => h.keyword_id === kw.id).slice(0, 30);
    const linkedCampaigns = Array.from(new Set(linkedTargets.map(t => t.campaign_id))).filter(Boolean);
    body += `<div class="m5-metric-grid">
      <div class="m5-box"><span class="m5-metric-label">最新自然排名（周期内）</span><strong>${latest ? rankOut(latest) : `<span class="m5-missing">无观察</span>`}</strong><small>${latest ? `${e(latest.observed_date)} · ${e(latest.source)} · ${e(latest.observation_condition || "条件未记录")}` : "未观测/缺失不当作 0"}</small></div>
      <div class="m5-box"><span class="m5-metric-label">最新广告排名（周期内）</span><strong>${latest ? adRankOut(latest) : `<span class="m5-missing">无观察</span>`}</strong><small>${latest ? `口径独立于自然排名；归因：${e(latest.ad_attribution || "—")}` : "未归因/无观察不冒充词级"}</small></div>
      <div class="m5-box"><span class="m5-metric-label">关键词投放级指标（target）</span><strong>${m.hasData ? `ACOS ${fmtRate(m.acos)}` : `<span class="m5-missing">待获取</span>`}</strong><small>${m.hasData ? `花费 ${fmtCost(m.cost)} · 订单 ${fmtInt(m.orders)} · 仅 target 层级` : "无投放级报表，不以活动级拆分"}</small></div>
      <div class="m5-box"><span class="m5-metric-label">初始排名 / 初始记录</span><strong>${kw.initial_natural_rank ? `自然 Top ${e(kw.initial_natural_rank)}` : (kw.initial_ad_rank ? `广告 Top ${e(kw.initial_ad_rank)}` : "未记录")}</strong><small>来源：${e(KEYWORD_SOURCE_LABELS[kw.source] || kw.source)} · ${e(kw.source_note || "无来源说明")}</small></div>
    </div>
    ${metricSnapshotHtml(m)}
    <div class="m5-actions">${Number(kw.archived) !== 1 ? `<a class="button-link" href="${e(view.href({m5_panel:"keyword", id:kw.id, ktab:"edit"}, "#m5-drawer"))}">W13 编辑关键词</a><a class="button-link" href="${e(view.href({m5_panel:"plan", step:1, item:""}, "#m5-drawer"))}">新建推广计划 W22</a>` : ""}<a class="button-link" href="${e(view.href({m5_panel:"plan", step:1}, "#m5-drawer"))}">W22 新建推广计划</a><a class="button-link" href="${e(view.href({m5_panel:"keyword", id:kw.id, ktab:"trend"}, "#m5-drawer"))}">W07 趋势</a></div>
    <section class="m5-box"><h3>关键词资产属性</h3><dl class="kv">
      <dt>目标周期 / 预算上限</dt><dd>${kw.target_period_days ? `${e(kw.target_period_days)} 天` : "未设"} · ${kw.cost_budget_limit !== null && kw.cost_budget_limit !== undefined ? `${e(kw.budget_currency)} ${fmtNum(kw.cost_budget_limit)}` : "未设"} · 复核日期：${e(kw.review_date || "未设")}</dd>
      <dt>推广周期</dt><dd>${e(kw.promo_start_date || "未设")} 至 ${e(kw.promo_end_date || "未设")}</dd>
      <dt>相关性 / 来源</dt><dd>${kw.relevance ? `${e(kw.relevance)}/5` : "未设"} · ${e(KEYWORD_SOURCE_LABELS[kw.source] || kw.source)}：${e(kw.source_note || "—")}</dd>
      ${Number(kw.archived) === 1 ? `<dt>移除原因</dt><dd>${e(kw.removed_reason || "—")}（历史数据保留）</dd>` : ""}
    </dl></section>
    <section class="m5-box"><h3>关联广告结构与投放</h3>${linkedTargets.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>活动</th><th>广告组</th><th>投放</th><th>匹配方式</th><th>竞价</th><th>状态</th><th>操作</th></tr></thead><tbody>${linkedTargets.map(t => `<tr><td>${e(campaignLabel(data, t.campaign_id))}</td><td>${e(groupLabel(data, t.ad_group_id))}</td><td>${e(t.keyword_text || t.expression || t.external_id)}</td><td>${e(MATCH_LABELS[t.match_type] || t.match_type)}</td><td>${t.bid !== null && t.bid !== undefined ? fmtCost(t.bid, t.bid_currency) : "—"}</td><td>${e(CAMPAIGN_STATUS_LABELS[t.status] || t.status)}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"target", id:t.id}, "#m5-drawer"))}">W17 投放详情</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-muted">尚未关联广告投放对象。关键词库与广告结构分开管理，需在广告结构录入（W15–W17）并通过关键词 ID 或规范化文本关联；未关联时投放级指标显示待获取。</p>`}</section>
    <section class="m5-box"><h3>BSR 观察（不同口径，不混入自然/广告排名）</h3>${bsr.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期</th><th>BSR</th><th>类目</th><th>来源/条件</th><th>性质</th></tr></thead><tbody>${bsr.map(b => `<tr><td>${e(b.observed_date)}</td><td>#${fmtInt(b.bsr_rank)}</td><td>${e(b.category_name || b.category_id)}（${e(b.category_id)}）</td><td>${e(b.source)} ${e(b.source_ref || "")}</td><td>${e(b.nature)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-muted">当前周期无 BSR 观察。</p>`}</section>
    <section class="m5-box"><h3>关键词历史</h3>${history.length ? `<ul class="m5-timeline">${history.map(h => `<li><strong>${e(CHANGE_LABELS[h.action] || h.action)}</strong>${h.field ? ` · ${e(h.field)}` : ""}<small>${e(view.fmtTime(h.created_at))} · ${e(h.actor)} · ${e(h.old_value || "—")} → ${e(h.new_value || "—")}${h.reason ? " · " + e(h.reason) : ""}</small></li>`).join("")}</ul>` : `<p class="m5-muted">暂无历史记录。</p>`}</section>
    ${Number(kw.archived) !== 1 ? `<div class="m5-danger"><h3>W14 暂停 / 移除（保留历史与数据）</h3><p class="field-note">暂停：停止推广状态但保留词库与历史，可恢复；移除：从有效词库移除并保留全部历史观察、广告指标与任务记录（不物理删除）。影响范围：关联 ${linkedTargets.length} 个投放对象、${linkedCampaigns.length} 个广告活动；生效推广方案不会被自动删除，但需人工复核后续计划。</p>
      <form method="post" action="${e(view.formAction)}" class="m5-form">${periodHidden(period)}<input type="hidden" name="action" value="keyword_pause_remove"><input type="hidden" name="id" value="${e(kw.id)}"><input type="hidden" name="decision" value="pause"><label>暂停原因（必填）<input name="reason" maxlength="500" required placeholder="例如：观察后再评估，暂时停止推广"></label><button type="submit">暂停关键词</button></form>
      <form method="post" action="${e(view.formAction)}" class="m5-form">${periodHidden(period)}<input type="hidden" name="action" value="keyword_pause_remove"><input type="hidden" name="id" value="${e(kw.id)}"><input type="hidden" name="decision" value="remove"><label>移除原因（必填）<input name="reason" maxlength="500" required placeholder="例如：词不相关，从有效词库移除并保留历史"></label><button type="submit">移除关键词（保留历史）</button></form></div>` : `<p class="m5-alert">该关键词已移除，历史与指标保留，仅可查看。</p>`}`;
  } else if (ktab === "edit") {
    const dis = Number(kw.archived) === 1 ? " disabled" : "";
    body += `<div class="m5-ai-callout"><strong>W13 编辑关键词</strong><p>目标类字段（自然/广告排名目标、周期、预算上限、币种、复核日期）变更不会直接覆盖当前生效目标，而是生成候选版本并进入 W24 人工审核；属性类字段（标签、价值、相关性、来源等）可直接保存并留痕。</p></div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${periodHidden(period)}<input type="hidden" name="action" value="keyword_update"><input type="hidden" name="id" value="${e(kw.id)}">
      <div class="form-grid">
        <label>关键词文本<input name="keyword" maxlength="180" value="${e(kw.keyword)}"${dis}></label>
        <label>标签（逗号分隔）<input name="tags" maxlength="500" value="${e(tags.join(", "))}"${dis}></label>
        <label>价值分类<select name="value"${dis}>${Object.entries(ASSET_VALUE_LABELS).map(([k,v]) => `<option value="${k}"${kw.value === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
        <label>推广状态<select name="promo_status"${dis}>${Object.entries(PROMO_STATUS_LABELS).map(([k,v]) => `<option value="${k}"${kw.promo_status === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
        <label>来源<select name="source"${dis}>${Object.entries(KEYWORD_SOURCE_LABELS).map(([k,v]) => `<option value="${k}"${kw.source === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
        <label>来源说明<input name="source_note" maxlength="500" value="${e(kw.source_note || "")}"${dis}></label>
        <label>相关性（1–5）<input type="number" name="relevance" min="1" max="5" step="1" value="${e(kw.relevance ?? "")}"${dis}></label>
        <label>自然排名目标 Top（留空=清除）<input type="number" name="target_natural_rank" min="1" max="200" step="1" value="${e(kw.target_natural_rank ?? "")}"${dis}></label>
        <label>广告排名目标 Top（留空=清除）<input type="number" name="target_ad_rank" min="1" max="200" step="1" value="${e(kw.target_ad_rank ?? "")}"${dis}></label>
        <label>目标周期（天）<input type="number" name="target_period_days" min="1" max="365" step="1" value="${e(kw.target_period_days ?? "")}"${dis}></label>
        <label>花费预算上限<input type="number" name="cost_budget_limit" min="0" step="0.01" value="${e(kw.cost_budget_limit ?? "")}"${dis}></label>
        <label>预算币种<input name="budget_currency" maxlength="3" value="${e(kw.budget_currency || "USD")}"${dis}></label>
        <label>复核日期<input type="date" name="review_date" value="${e(kw.review_date || "")}"${dis}></label>
      </div>
      <label>修改原因<input name="reason" maxlength="400" placeholder="目标变更需说明原因；属性更新可选"></label>
      <div class="m5-actions"><button class="primary" type="submit"${dis}>保存修改</button><a href="${e(view.href({m5_panel:"keyword", id:kw.id, ktab:"overview"}, "#m5-drawer"))}">返回概览</a></div>
      ${Number(kw.archived) === 1 ? `<p class="m5-alert">已移除关键词不可编辑。</p>` : ""}
    </form>`;
  } else if (ktab === "trend") {
    const series = keywordDailySeries(data, kw, period);
    const extra = (q.get("extra") || "").split(",").filter(k => EXTRA_CHARTS.some(([key]) => key === k));
    const extraToggle = (key, label) => {
      const has = extra.includes(key);
      const next = has ? extra.filter(x => x !== key) : [...extra, key];
      return `<a class="m5-tag" href="${e(view.href({m5_panel:"keyword", id:kw.id, ktab:"trend", ...(q.get("day") ? {day:q.get("day")} : {}), ...(next.length ? {extra:next.join(",")} : {})}, "#m5-drawer"))}">${has ? "✓ " : "+ "}${e(label)}</a>`;
    };
    if (!series.length) {
      body += `<div class="m5-empty"><strong>当前周期暂无真实趋势数据</strong><p>自然/广告排名观察与投放级（target）广告指标均未录入；不生成占位曲线。补录观察或投放级指标后即可查看六张对齐日趋势小图（缺失处断点，不补 0）。</p></div>`;
    } else {
      const day = q.get("day") && series.some(r => r.date === q.get("day")) ? q.get("day") : series[series.length - 1].date;
      const valFor = key => row => {
        if (key === "natural") return row.naturalStatus === "ranked" ? row.naturalRank : null;
        if (key === "ad") return row.adStatus === "ranked" ? row.adRank : null;
        return row.metrics && row.metrics.hasData ? row.metrics[key] : null;
      };
      const chartCards = TABS_TREND.map(([key,label,opt]) => `<div class="m5-chart-card"><h4>${e(label)}${opt.invert ? "（越小越好，轴反向）" : ""}</h4>${chartSvg(series, valFor(key), opt)}</div>`).join("") +
        extra.map(key => { const label = EXTRA_CHARTS.find(([k]) => k === key)?.[1] || key; const opt = key === "acos" || key === "ctr" || key === "cvr" ? {format:v => fmtRate(v)} : key === "roas" ? {format:v => fmtRatio(v)} : key === "cpa" || key === "sales" ? {format:v => fmtCost(v)} : {}; return `<div class="m5-chart-card"><h4>${e(label)}（补充指标）</h4>${chartSvg(series, valFor(key), opt)}</div>`; }).join("");
      const selected = series.find(r => r.date === day);
      const dayRow = selected.rank;
      const dayOps = (data.operations || []).filter(op => String(op.observed_at || "").slice(0, 10) === day && (op.keyword_id === kw.id || targetIds.includes(op.target_id) || linkedTargets.some(t => t.campaign_id === op.campaign_id)));
      const dayTerms = selected.searchTerms || [];
      const dayPlacements = (data.placements || []).filter(p => p.granularity === "target" && targetIds.includes(p.target_id) && p.period_start <= day && p.period_end >= day);
      const dayOptions = series.map(r => `<option value="${r.date}"${r.date === day ? " selected" : ""}>${r.date}</option>`).join("");
      body += `<div class="m5-ai-callout"><strong>六张默认对齐日趋势小图：</strong>自然排名、广告排名、花费、CPC、CTR、CVR。排名轴反向（越靠上越好）；缺失/未观测处断点不补 0；悬停数据点可查看具体日期与数值；点击下方日期可查看当日详情。</div>
      <div class="m5-toolbar"><strong>可选补充指标：</strong>${EXTRA_CHARTS.map(([k,l]) => extraToggle(k,l)).join("")}</div>
      <div class="m5-chart-grid">${chartCards}</div>
      <section class="m5-box"><h3>对齐日明细（点击某天查看当日详情）</h3>
        <form method="get" action="/products/keywords-ads" class="m5-filter-form">${Object.entries({store:view.product?.storeId, asin:view.product?.asin, sku:view.product?.sku, m5_panel:"keyword", id:kw.id, ktab:"trend", ...(extra.length ? {extra:extra.join(",")} : {})}).filter(([,v]) => v !== undefined && v !== "").map(([k,v]) => `<input type="hidden" name="${e(k)}" value="${e(v)}">`).join("")}${period.mode === "custom" ? `<input type="hidden" name="period_mode" value="custom"><input type="hidden" name="ps" value="${e(period.start)}"><input type="hidden" name="pe" value="${e(period.end)}">` : `<input type="hidden" name="period_mode" value="month"><input type="hidden" name="month" value="${e(period.month)}">`}<label>查看某天<select name="day" onchange="this.form.submit()">${dayOptions}</select></label><button type="submit">查看当日</button></form>
        <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期</th><th>自然排名</th><th>广告排名（归因）</th><th>展示</th><th>点击</th><th>花费</th><th>CPC</th><th>CTR</th><th>订单</th><th>销售额</th><th>CVR</th><th>ACOS</th><th>ROAS</th></tr></thead><tbody>${series.map(r => `<tr${r.date === day ? ' style="background:#f3f8ff"' : ""}><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"keyword", id:kw.id, ktab:"trend", day:r.date, ...(extra.length ? {extra:extra.join(",")} : {})}, "#m5-drawer"))}">${e(r.date)}</a>${r.date === day ? ' <span class="status-tag small">选中</span>' : ""}</td><td>${r.naturalStatus === "ranked" ? `#${e(r.naturalRank)}` : e(KW_AI_LABELS.RANK_STATUS_LABELS?.[r.naturalStatus] || r.naturalStatus)}</td><td>${r.adStatus === "ranked" ? `#${e(r.adRank)}${r.rank?.campaign_id ? `<small>归因 ${e(campaignLabel(data, r.rank.campaign_id))}</small>` : `<small>未归因（不复制到全部活动）</small>`}` : e(r.adStatus)}</td><td>${r.metrics.hasData ? fmtInt(r.metrics.impressions) : `<span class="m5-missing">—</span>`}</td><td>${r.metrics.hasData ? fmtInt(r.metrics.clicks) : `<span class="m5-missing">—</span>`}</td><td>${r.metrics.hasData ? fmtCost(r.metrics.cost) : `<span class="m5-missing">—</span>`}</td><td>${r.metrics.hasData ? fmtCost(r.metrics.cpc) : "—"}</td><td>${fmtRate(r.metrics.ctr)}</td><td>${r.metrics.hasData ? fmtInt(r.metrics.orders) : "—"}</td><td>${r.metrics.hasData ? fmtCost(r.metrics.sales) : "—"}</td><td>${fmtRate(r.metrics.cvr)}</td><td>${fmtRate(r.metrics.acos)}</td><td>${fmtRatio(r.metrics.roas)}</td></tr>`).join("")}</tbody></table></div>
      </section>
      <section class="m5-box"><h3>${e(day)} 当日详情</h3>
        <div class="m5-two-col"><div><h4>排名观察</h4>${dayRow ? `<dl class="kv"><dt>自然</dt><dd>${rankOut(dayRow)}</dd><dt>广告</dt><dd>${adRankOut(dayRow)}</dd><dt>来源/性质</dt><dd>${e(dayRow.source || "—")} · ${e(dayRow.nature || "—")} · 采集 ${e(dayRow.collected_count || 1)} 次 · ${e(dayRow.aggregation_strategy || "单次观察")}</dd><dt>观察条件</dt><dd>${e(dayRow.observation_condition || "未记录")}${dayRow.source_ref ? " · 来源引用：" + e(dayRow.source_ref) : ""}</dd></dl>` : `<p class="m5-missing">当日无排名观察（未观测/缺失，不当作 0）</p>`}</div>
        <div><h4>当日投放级指标与归因</h4>${metricSnapshotHtml(selected.metrics)}</div></div>
        <h4>当日报表搜索词（独立报表粒度，不重复加总）</h4>${renderSearchTermsTable(view, data, dayTerms)}
        <h4>当日位置明细（仅投放级可归因到该词）</h4>${dayPlacements.length ? `<ul class="m5-list">${dayPlacements.map(p => `<li>${e(PLACEMENT_LABELS[p.placement] || p.placement)}（${e(GRANULARITY_LABELS[p.granularity])}）：点击 ${fmtInt(p.clicks)} · 花费 ${fmtCost(p.cost, p.currency)} · 订单 ${fmtInt(p.attributed_orders)} · 加价 ${p.bid_adjustment_pct ?? "—"}% · 来源 ${e(p.source)}</li>`).join("")}</ul>` : `<p class="m5-muted">当日无投放级位置报表行；活动级/广告组级位置数据见 W08，不拆分冒充词级。</p>`}
        <h4>当日操作记录（区分实际/计划/预测/未验证）</h4>${dayOps.length ? `<ul class="m5-timeline">${dayOps.map(op => `<li><strong>${e(OPERATION_CHANGE_LABELS[op.change_type] || op.change_type)}</strong> ${statusBadge(OPERATION_NATURE_LABELS[op.nature] || op.nature, op.nature === "actual" ? "ok" : op.nature === "unverified" ? "warn" : "info")}<small>${e(op.observed_at)} · ${e(OPERATION_ENTITY_LABELS[op.entity_type] || op.entity_type)} ${e(op.entity_label || "")} · ${e(op.old_value || "—")} → ${e(op.new_value || "—")} · ${e(op.reason || "")}</small></li>`).join("")}</ul>` : `<p class="m5-muted">当日无操作记录（操作时间线独立，不将计划/预测当作实际）。</p>`}
      </section>`;
    }
    body += `<section class="m5-box"><h3>补录观察 / W09 操作入口</h3>
      <form method="post" action="${e(view.formAction)}" class="m5-form">${periodHidden(period)}<input type="hidden" name="action" value="rank_add"><input type="hidden" name="keyword_id" value="${e(kw.id)}">
        <div class="form-grid"><label>观察日期（UTC）<input type="date" name="observed_date" required value="${e(new Date().toISOString().slice(0,10))}"></label>
        <label>自然排名状态<select name="natural_status"><option value="ranked">已上榜</option><option value="not_ranked">未上榜</option><option value="unobserved">未观测</option><option value="missing">缺失</option></select></label>
        <label>自然排名（已上榜时必填，其余留空）<input type="number" name="natural_rank" min="1" step="1"></label>
        <label>广告排名状态<select name="ad_status"><option value="unobserved">未观测</option><option value="ranked">已上榜</option><option value="not_ranked">未上榜</option><option value="missing">缺失</option></select></label>
        <label>广告排名（已上榜时必填）<input type="number" name="ad_rank" min="1" step="1"></label>
        <label>广告归因活动（广告已上榜可选）<select name="campaign_id">${options(data.campaigns || [], "id", c => c.name, "", "未归因（不归属到任何活动）")}</select></label>
        <label>来源<input name="source" maxlength="80" value="人工核实"></label><label>来源引用<input name="source_ref" maxlength="400" placeholder="工具/截图/文件"></label>
        <label>性质<select name="nature"><option value="actual">实际观察</option><option value="estimated">估算观察</option></select></label>
        <label>采集次数<input type="number" name="collected_count" min="1" value="1"></label>
        <label>汇总策略<input name="aggregation_strategy" value="单次观察" maxlength="200"></label>
        <label>观察条件<input name="observation_condition" maxlength="500" placeholder="例如：美国站无痕、邮编、设备、时间"></label>
        <label>备注<input name="note" maxlength="500"></label></div>
        <div class="m5-actions"><button class="primary" type="submit">记录排名观察</button><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"operation", keyword_id:kw.id}, "#m5-drawer"))}">记录实际操作 W09</a><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"bsr"}, "#m5-drawer"))}">录入 BSR 观察</a></div>
      </form></section>`;
  } else if (ktab === "placement") {
    const direct = (data.placements || []).filter(p => p.granularity === "target" && targetIds.includes(p.target_id) && p.period_end >= period.start && p.period_start <= period.end);
    const linkedCampaignIds = Array.from(new Set(linkedTargets.map(t => t.campaign_id)));
    const upper = (data.placements || []).filter(p => p.granularity !== "target" && linkedCampaignIds.includes(p.campaign_id) && p.period_end >= period.start && p.period_start <= period.end);
    const rowHtml = p => { const m = aggregateMetrics([{impressions:p.impressions, clicks:p.clicks, cost:p.cost, attributed_orders:p.attributed_orders, ad_sales:p.ad_sales}]); return `<tr><td>${e(GRANULARITY_LABELS[p.granularity] || p.granularity)}${p.granularity === "ad_group" ? `<small>${e(groupLabel(data, p.ad_group_id))}</small>` : p.granularity === "target" ? `<small>${e(targetLabel(data, p.target_id))}</small>` : ""}</td><td>${e(PLACEMENT_LABELS[p.placement] || p.placement)}</td><td>${e(p.period_start)} ~ ${e(p.period_end)}</td><td>${p.impressions === null ? "缺失" : fmtInt(p.impressions)}</td><td>${p.clicks === null ? "缺失" : fmtInt(p.clicks)}</td><td>${p.cost === null ? "缺失" : fmtCost(p.cost, p.currency)}</td><td>${p.attributed_orders === null ? "缺失" : fmtInt(p.attributed_orders)}</td><td>${p.ad_sales === null ? "缺失" : fmtCost(p.ad_sales, p.currency)}</td><td>${fmtRate(m.ctr)}</td><td>${fmtCost(m.cpc, p.currency)}</td><td>${fmtRate(m.cvr)}</td><td>${fmtRate(m.acos)}</td><td>${p.bid_adjustment_pct ?? "—"}</td><td>${e(p.source)}<small>${e(p.source_ref || "")}</small></td></tr>`; };
    body += `<div class="m5-ai-callout"><strong>W08 广告位置明细（按实际层级标注）</strong><p>位置报表可能存在于活动级、广告组级与投放级；不同层级不可跨层重复计算或把上层拆分冒充下层。当前词的直接投放级位置行 ${direct.length} 条；关联活动的上层位置行 ${upper.length} 条（仅按活动/组级展示，不拆分到词）。</p></div>
      <h3>投放级（可归因到当前关键词）</h3>${direct.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>层级/对象</th><th>位置</th><th>周期</th><th>展示</th><th>点击</th><th>花费</th><th>订单</th><th>销售额</th><th>CTR</th><th>CPC</th><th>CVR</th><th>ACOS</th><th>加价%</th><th>来源</th></tr></thead><tbody>${direct.map(rowHtml).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无该关键词投放级位置明细（待获取）。</p>`}
      <h3>关联活动/广告组级位置报表（不可拆分到单词）</h3>${upper.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>层级/对象</th><th>位置</th><th>周期</th><th>展示</th><th>点击</th><th>花费</th><th>订单</th><th>销售额</th><th>CTR</th><th>CPC</th><th>CVR</th><th>ACOS</th><th>加价%</th><th>来源</th></tr></thead><tbody>${upper.map(rowHtml).join("")}</tbody></table></div>` : `<p class="m5-muted">暂无关联活动的上层位置报表。</p>`}<div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"placement", campaign_id:linkedCampaignIds[0] || ""}, "#m5-drawer"))}">录入位置报表</a></div>`;
  } else if (ktab === "ops") {
    const ops = (data.operations || []).filter(op => op.keyword_id === kw.id || targetIds.includes(op.target_id));
    const sharedCampaignOps = (data.operations || []).filter(op => !op.keyword_id && !targetIds.includes(op.target_id) && linkedTargets.some(t => t.campaign_id === op.campaign_id));
    const opList = rows => rows.length ? `<ul class="m5-timeline">${rows.map(op => `<li><strong>${e(OPERATION_CHANGE_LABELS[op.change_type] || op.change_type)}</strong> ${statusBadge(OPERATION_NATURE_LABELS[op.nature] || op.nature, op.nature === "actual" ? "ok" : op.nature === "unverified" ? "warn" : "info")}<small>${e(op.observed_at)} · ${e(OPERATION_ENTITY_LABELS[op.entity_type] || op.entity_type)} ${e(op.entity_label || keywordLabel(data, op.keyword_id))} · ${e(op.old_value || "—")} → ${e(op.new_value || "—")}${op.effective_at ? " · 生效 " + e(op.effective_at) : ""}</small><small>原因：${e(op.reason || "—")} · 证据：${e(op.evidence || "—")} · 来源：${e(op.source)}${op.task_id ? ` · <a href="/workspace?task=${encodeURIComponent(op.task_id)}#w09-drawer">关联任务</a>` : ""}${op.plan_id ? ` · <a href="${e(view.href({m5_panel:"plan", pid:op.plan_id}, "#m5-drawer"))}">关联方案</a>` : ""}</small></li>`).join("")}</ul>` : `<p class="m5-muted">暂无记录。</p>`;
    body += `<div class="m5-ai-callout"><strong>W09 操作时间线</strong><p>严格区分实际 / 计划 / 预测 / 未验证；AI-2 不自动执行外部广告修改，实际变更须人工核实并留证。</p></div><h3>当前关键词/投放直接操作</h3>${opList(ops)}<details><summary>关联活动的共享层操作（${sharedCampaignOps.length} 条，仅活动级影响，不直接归因到单词）</summary>${opList(sharedCampaignOps)}</details><div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"operation", keyword_id:kw.id}, "#m5-drawer"))}">记录实际操作/计划/预测</a></div>`;
  } else if (ktab === "ai") {
    const reports = (data.reports || []).filter(r => r.report_type === "item_analysis" && (r.keyword_id === kw.id || (data.items || []).some(it => it.id === r.item_id && it.keyword_id === kw.id)));
    const latestProduct = (data.reports || []).find(r => r.report_type === "promotion_analysis");
    const items = (data.items || []).filter(it => it.keyword_id === kw.id);
    body += `<div class="m5-ai-callout"><strong>AI 说明：</strong>综合推广诊断（六视图）在 W03/W04 按产品周期生成；此处展示该关键词相关的 AI 事项诊断报告与待优化事项。模型调用失败不会生成占位报告；所有建议均需人工确认，不代表已执行。</div>
      ${latestProduct ? `<section class="m5-box"><h3>最新基础推广综合分析（产品级）</h3><p class="m5-muted">周期 ${e(latestProduct.period_start)} ~ ${e(latestProduct.period_end)} · ${e(latestProduct.provider || "")} ${e(latestProduct.model_id || "")} · ${e(view.fmtTime(latestProduct.created_at))}</p><p>${e(parseJson(latestProduct.report_json, {}).summary || "查看完整六视图报告")}</p><div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"analysis", aid:latestProduct.id, atab:"overview"}, "#m5-drawer"))}">打开 W03 六视图报告</a><a class="button-link" href="${e(view.href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}">W04 发起新分析</a></div></section>` : `<p class="m5-empty">尚未生成基础推广综合分析报告。<a href="${e(view.href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}">前往 W04 发起</a></p>`}
      <section class="m5-box"><h3>该关键词相关事项诊断报告（${reports.length}）</h3>${reports.length ? reports.map(r => `<div class="m5-box"><p class="m5-muted">${e(REPORT_TYPE_LABELS[r.report_type])} · ${e(view.fmtTime(r.created_at))} · ${e(r.provider)} ${e(r.model_id)}</p>${renderItemReport(parseJson(r.report_json, {}), e)}</div>`).join("") : `<p class="m5-muted">暂无该关键词的 AI 事项诊断报告；可在下方待优化事项 W20 中发起 AI 诊断。</p>`}</section>
      <section class="m5-box"><h3>该关键词相关待优化事项（${items.length}）</h3>${items.length ? `<ul class="m5-list">${items.map(it => `<li><a class="m5-plain-link" href="${e(view.href({m5_panel:"item", id:it.id}, "#m5-drawer"))}">${e(it.title)}</a> ${statusBadge(KW_AI_LABELS.ITEM_STATUS_LABELS?.[it.status] || it.status)} ${e(it.actual_value || "")}</li>`).join("")}</ul>` : `<p class="m5-muted">暂无事项。</p>`}</section>`;
  }
  return {title:`W06 关键词详情：${kw.keyword}`, body:`${tabsHtml}${body}`, size:"m5-drawer-xwide"};
}