import {
  keywordMetrics, keywordTarget, activePromoPlans, targetStatus, overviewMetrics, productSalesSummary, parseJson,
  fmtNum, fmtPct, fmtCurrency, fmtRatio
} from "./keywords_core.mjs";
import { renderPromotionReport, renderItemReport } from "./keywords_ai.mjs";
import {
  REPORT_TYPE_LABELS, periodHidden, statusBadge, modelSelectOptions,
  fmtInt, fmtRate, fmtCost
} from "./keywords_view.mjs";
import {
  renderMetricOverlay, renderAddKeywordOverlay, renderKeywordOverlay, options
} from "./keywords_overlays_data.mjs";
import {
  renderBulkOverlay as renderBulk, renderAdDataOverlay, renderCampaignOverlay, renderAdGroupOverlay, renderTargetOverlay,
  renderSearchTermOverlay
} from "./keywords_overlays_data2.mjs";
import { renderPlanOverlay } from "./keywords_plan.mjs";
import { KW_AI_LABELS } from "./keywords_ai.mjs";

export function renderMiningOverlay(view) {
  const e = view.esc, q = view.url.searchParams, {data, period} = view, hidden = periodHidden(period);
  const mid = q.get("mid") || "";
  const reports = (data.reports || []).filter(r => r.report_type === "keyword_mining");
  const selected = mid ? reports.find(r => r.id === mid) : null;
  if (selected) {
    const out = parseJson(selected.report_json, {});
    const candidates = (data.candidates || []).filter(c => c.report_id === selected.id);
    const statusLabel = {candidate:"待人工审核", added:"已加入词库", ignored:"已忽略", verifying:"继续核实"};
    return {title:"W12 AI 关键词挖掘候选", size:"m5-drawer-xwide", body:`<div class="m5-ai-callout"><strong>AI 候选不是真实搜索数据：</strong>AI 仅基于已提供词库/上下文与条件给出方向；未提供搜索量/排名/转化数据不编造，source_note 与 data_gap 已保留。所有候选需人工勾选后才能加入词库、忽略或继续核实。</div>
      <section class="m5-box"><h3>报告摘要</h3><p>${e(out.summary || "—")}</p><p class="m5-muted">模型：${e(selected.provider)} ${e(selected.model_id)} · ${e(view.fmtTime(selected.created_at))} · 报告 ${e(selected.id)}</p>${(out.search_directions || []).length ? `<p><strong>方向：</strong>${e(out.search_directions.join("；"))}</p>` : ""}${(out.data_gaps || []).length ? `<p class="m5-muted"><strong>数据缺口：</strong>${e(out.data_gaps.join("；"))}</p>` : ""}</section>
      <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="mining_batch"><input type="hidden" name="mid" value="${e(selected.id)}">
        <div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>选择</th><th>候选关键词</th><th>来源类型/说明（非真实搜索数据）</th><th>建议分类/标签</th><th>意图/相关性</th><th>理由/数据缺口</th><th>状态</th></tr></thead><tbody>${candidates.map(c => `<tr><td><input type="checkbox" name="ids" value="${e(c.id)}"${c.candidate_status === "candidate" || c.candidate_status === "verifying" ? "" : " disabled"}></td><td><strong>${e(c.keyword)}</strong>${c.keyword_id ? `<small><a class="m5-plain-link" href="${e(view.href({m5_panel:"keyword", id:c.keyword_id}, "#m5-drawer"))}">查看词库关键词</a></small>` : ""}</td><td>${c.source_kind === "supplied_pool" ? "用户提供候选池" : "AI 扩展（非真实搜索数据）"}<small>${e(c.source_note || "无来源说明")}</small></td><td>${e(KW_AI_LABELS.VALUE_LABELS[c.suggested_value] || c.suggested_value)}<small>${e(parseJson(c.tags_json, []).join("、") || "无标签")}</small></td><td>${e(c.intent || "未说明")}<small>相关性：${e(c.relevance || "未说明")}</small></td><td>${e(c.reason || "—")}<small>搜索量备注：${e(c.search_volume_note || "未提供（不编造）")} · 趋势：${e(c.trend_note || "—")} · 竞争：${e(c.competition_note || "—")} · 转化：${e(c.conversion_note || "—")}</small><small>数据缺口：${e(c.data_gap || "—")}</small></td><td>${statusBadge(statusLabel[c.candidate_status] || c.candidate_status, c.candidate_status === "added" ? "ok" : c.candidate_status === "ignored" ? "err" : "warn")}</td></tr>`).join("") || `<tr><td colspan="7" class="m5-muted">无候选</td></tr>`}</tbody></table></div>
        <div class="form-grid"><label>批量处理动作<select name="decision" required><option value="add">加入关键词库</option><option value="verify">继续核实</option><option value="ignore">忽略</option></select></label><label>加入词库时初始推广状态<select name="add_status"><option value="not_promoted">未推广</option><option value="testing">测试中</option></select></label><label>处理备注<input name="note" maxlength="400" placeholder="人工审核意见/核实计划"></label></div>
        <div class="m5-actions"><button class="primary" type="submit">对勾选候选执行</button><a class="button-link" href="${e(view.href({m5_panel:"mining"}, "#m5-drawer"))}">重新挖掘</a></div>
      </form>`};
  }
  return {title:"W12 AI 关键词挖掘", size:"m5-drawer-wide", body:`<div class="m5-ai-callout"><strong>AI 关键词挖掘：</strong>基于真实词库上下文、用户条件与可选候选池给出候选方向；候选先保存，人工勾选后才加入词库/忽略/继续核实；AI 生成内容不会说成真实搜索数据，不编造搜索量。</div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="mining_run">
      <label>挖掘条件/方向（可选，例如核心卖点、使用场景、人群、排除词）<textarea name="criteria" rows="3" maxlength="1200" placeholder="例如：无线耳机核心词、运动防水场景、排除配件词"></textarea></label>
      <label>用户提供候选池（可选，每行一个；保留来源标记 supplied_pool）<textarea name="candidate_pool" rows="4" maxlength="4000" placeholder="例如：&#10;wireless earbuds for running&#10;bluetooth sports headphones"></textarea></label>
      <div class="form-grid"><label>已验证模型<select name="model" required>${modelSelectOptions(view.modelRows)}</select></label></div>
      <div class="m5-actions"><button class="primary" type="submit">发起 AI 挖掘（结果先保存为候选）</button><a href="${e(view.closeHref)}">取消</a></div>
    </form>
    <section class="m5-box"><h3>历史挖掘报告</h3>${reports.length ? `<ul class="m5-list">${reports.map(r => `<li><a class="m5-plain-link" href="${e(view.href({m5_panel:"mining", mid:r.id}, "#m5-drawer"))}">${e(parseJson(r.report_json, {}).summary || "AI 关键词挖掘")}</a><small>${e(view.fmtTime(r.created_at))} · ${e(r.provider)} ${e(r.model_id)} · 候选 ${(data.candidates || []).filter(c => c.report_id === r.id).length} 个 · 周期 ${e(r.period_start)}~${e(r.period_end)}</small></li>`).join("")}</ul>` : `<p class="m5-muted">暂无挖掘报告。</p>`}</section>`};
}

export function renderAnalysisOverlay(view) {
  const e = view.esc, q = view.url.searchParams, {data, period} = view, hidden = periodHidden(period);
  const atab = q.get("atab") || "overview";
  const reports = (data.reports || []).filter(r => r.report_type === "promotion_analysis");
  const aid = q.get("aid") || "";
  const selected = aid ? reports.find(r => r.id === aid) : reports[0];
  const nav = `<nav class="drawer-tabs"><a href="${e(view.href({m5_panel:"analysis", atab:"overview", ...(selected ? {aid:selected.id} : {})}, "#m5-drawer"))}"${atab === "overview" ? ' aria-current="page"' : ""}>W03 六视图报告</a><a href="${e(view.href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}"${atab === "config" ? ' aria-current="page"' : ""}>W04 发起/重新分析</a><a href="${e(view.href({m5_panel:"analysis", atab:"history"}, "#m5-drawer"))}"${atab === "history" ? ' aria-current="page"' : ""}>报告历史与调用审计</a></nav>`;
  if (atab === "config") {
    const ov = overviewMetrics(data, period);
    const activeKw = (data.keywords || []).filter(k => Number(k.archived) !== 1).length;
    const body = `<div class="m5-ai-callout"><strong>基础推广综合分析（六视图）</strong><p>覆盖：推广总览目标、排名诊断、广告效率与成本约束、广告位置、优化建议、数据知识与预测。只基于已录入真实数据；缺模型/真实数据时提示待配置/待获取，不生成占位报告；调用失败记录审计但不保存伪报告。</p></div>
      <div class="m5-two-col"><section class="m5-box"><h3>当前数据可用性</h3><ul class="m5-list"><li>有效关键词：${activeKw} 个；已设自然目标 ${ov.targetSummary.withTarget} 个</li><li>周期内排名观察：${(data.rankObs || []).filter(o => o.observed_date >= period.start && o.observed_date <= period.end).length} 条</li><li>投放级（target）报表行：${(data.dailyMetrics || []).filter(r => r.granularity === "target" && r.stat_date >= period.start && r.stat_date <= period.end).length} 条</li><li>活动级（campaign）报表行：${(data.dailyMetrics || []).filter(r => r.granularity === "campaign" && r.stat_date >= period.start && r.stat_date <= period.end).length} 条</li><li>位置报表：${(data.placements || []).filter(p => p.period_end >= period.start && p.period_start <= period.end).length} 条；搜索词报表：${(data.searchTerms || []).filter(s => s.period_end >= period.start && s.period_start <= period.end).length} 条；操作记录：${(data.operations || []).filter(o => o.observed_at >= period.start && o.observed_at <= period.end + "T23:59:59Z").length} 条</li><li>P03 阶段目标：${data.activeGoal ? "有" : "无（不伪造）"}；P03 生效方案：${data.activePlan ? "有" : "无"}；P04 市场范围：${data.marketScope ? "有" : "无"}；P10 已核实规则：${(data.rules || []).length} 条</li><li>外部接口：P12 广告/排名接口未接入；P06 利润、P07 库存、P10 知识库未接入（缺口会写入报告 data_knowledge.gaps）。</li></ul></section>
      <section class="m5-box"><h3>W04 发起综合分析</h3><form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="analysis_run"><label>已验证模型（不保存/不显示 API Key）<select name="model" required>${modelSelectOptions(view.modelRows)}</select></label><label>分析问题/关注点（可选）<textarea name="question" rows="3" maxlength="1000" placeholder="例如：本周期排名与广告效率的主要矛盾？哪些需要人工核实？"></textarea></label><label class="m5-check"><input type="checkbox" name="create_task" value="1"> 完成后同时创建 09 人工处理任务</label><div class="m5-actions"><button class="primary" type="submit">发起分析并生成六视图报告</button><a href="${e(view.href({m5_panel:"analysis", atab:"history"}, "#m5-drawer"))}">查看报告历史</a></div></form></section></div>`;
    return {title:"W04 发起 AI 基础推广综合分析", size:"m5-drawer-xwide", body:`${nav}${body}`};
  }
  if (atab === "history") {
    const runs = data.runs || [];
    const body = `<div class="m5-ai-callout"><strong>报告历史与模型调用审计：</strong>失败调用记录在调用审计中但不生成占位报告；报告基于周期/范围版本，数据变更后可能过期。</div>
      <h3>综合分析报告（${reports.length}）</h3>${reports.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>时间</th><th>周期</th><th>模型</th><th>范围版本</th><th>摘要</th><th>操作</th></tr></thead><tbody>${reports.map(r => `<tr><td>${e(view.fmtTime(r.created_at))}</td><td>${e(r.period_start)} ~ ${e(r.period_end)}</td><td>${e(r.provider)} ${e(r.model_id)}</td><td>v${e(r.scope_version)}</td><td>${e(parseJson(r.report_json, {}).summary || "—")}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"analysis", aid:r.id, atab:"overview"}, "#m5-drawer"))}">W03 查看</a>${r.task_id ? ` · <a class="m5-plain-link" href="/workspace?task=${encodeURIComponent(r.task_id)}#w09-drawer">09 任务</a>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无成功报告。</p>`}
      <h3>模型调用审计（${runs.length}）</h3>${runs.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>时间</th><th>类型</th><th>模型</th><th>状态</th><th>耗时</th><th>摘要/错误</th><th>报告</th></tr></thead><tbody>${runs.map(r => `<tr><td>${e(view.fmtTime(r.created_at))}</td><td>${e(REPORT_TYPE_LABELS[r.report_type] || r.report_type)}</td><td>${e(r.provider)} ${e(r.model_id)}</td><td>${statusBadge(r.status === "success" ? "成功" : "失败/无效", r.status === "success" ? "ok" : "err")}</td><td>${e(r.latency_ms)} ms</td><td>${e(r.prompt_summary || r.error || "—")}${r.error ? `<small>${e(r.error)}</small>` : ""}</td><td>${r.report_id ? `<a class="m5-plain-link" href="${e(view.href({m5_panel:"analysis", aid:r.report_id, atab:"overview"}, "#m5-drawer"))}">打开报告</a>` : "无（失败不生成占位）"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-muted">暂无模型调用记录。</p>`}`;
    return {title:"W05 AI 报告历史与模型审计", size:"m5-drawer-xwide", body:`${nav}${body}`};
  }
  if (!selected) {
    const body = `<div class="m5-empty"><strong>尚无可查看的综合分析报告</strong><p>需要已验证模型与所选周期真实推广数据；缺失时不会伪造报告。</p><div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"analysis", atab:"config"}, "#m5-drawer"))}">W04 发起综合分析</a><a class="button-link" href="${e(view.href({m5_panel:"analysis", atab:"history"}, "#m5-drawer"))}">查看审计</a></div></div>`;
    return {title:"W03 基础推广综合分析", size:"m5-drawer-xwide", body:`${nav}${body}`};
  }
  const stale = selected.period_start !== period.start || selected.period_end !== period.end || Number(selected.scope_version || 0) !== Number(view.scopeVersion || 0);
  const body = `<div class="m5-ai-callout"><strong>${e(selected.question || "基础推广综合分析")}</strong><p class="m5-muted">模型：${e(selected.provider)} ${e(selected.model_id)} · 周期 ${e(selected.period_start)} 至 ${e(selected.period_end)} · 范围版本 v${e(selected.scope_version)} · 生成于 ${e(view.fmtTime(selected.created_at))}</p>${stale ? `<p class="m5-alert">该报告基于的周期或范围版本与当前选择不一致（当前范围版本 v${e(view.scopeVersion)}），可能已过期，仅作历史参考；建议重新分析。</p>` : ""}
    ${selected.task_id ? `<p>已关联 09 任务：<a class="m5-plain-link" href="/workspace?task=${encodeURIComponent(selected.task_id)}#w09-drawer">查看统一任务</a></p>` : `<form method="post" action="${e(view.formAction)}" class="m5-inline">${hidden}<input type="hidden" name="action" value="analysis_task"><input type="hidden" name="id" value="${e(selected.id)}"><button type="submit">创建 09 人工处理任务</button></form>`}</div>
    ${renderPromotionReport(parseJson(selected.report_json, {}), e)}`;
  return {title:"W03 基础推广综合分析（六视图）", size:"m5-drawer-xwide", body:`${nav}${body}`};
}

export function renderItemsOverlay(view) {
  const e = view.esc, q = view.url.searchParams, {data, period} = view, hidden = periodHidden(period);
  const status = q.get("status") || "active", type = q.get("type") || "", priority = q.get("priority") || "", kwFilter = q.get("q") || "";
  const statusLabels = {open:"待处理", observing:"观察中", in_progress:"处理中", candidate_generated:"候选已生成", review_pending:"待审核", resolved:"已记录完成"};
  const all = data.items || [];
  let rows = all.filter(it => status === "all" ? true : status === "active" ? it.status !== "resolved" : it.status === status);
  if (type) rows = rows.filter(it => it.item_type === type);
  if (priority) rows = rows.filter(it => it.priority === priority);
  if (kwFilter) rows = rows.filter(it => `${it.title} ${it.object_label} ${it.summary} ${it.actual_value}`.toLowerCase().includes(kwFilter.toLowerCase()));
  const typeLabels = KW_AI_LABELS.ITEM_TYPE_LABELS || {};
  return {title:"W21 全部待优化事项", size:"m5-drawer-xwide", body:`<div class="m5-ai-callout"><strong>事项来源与去重：</strong>系统仅按真实数据做确定性基础比较（排名偏离、有点击无订单、连续达标降本评估、高转化/低效搜索词、缺数据、待审核、到期复核等），阈值未配置均标注；同事件同任务去重。处理完成不等于风险解除，需复核确认。</div>
    <form method="get" action="/products/keywords-ads" class="m5-filter-form">${Object.entries({store:view.product?.storeId, asin:view.product?.asin, sku:view.product?.sku, m5_panel:"items"}).filter(([,v]) => v !== undefined && v !== "").map(([k,v]) => `<input type="hidden" name="${e(k)}" value="${e(v)}">`).join("")}${period.mode === "custom" ? `<input type="hidden" name="period_mode" value="custom"><input type="hidden" name="ps" value="${e(period.start)}"><input type="hidden" name="pe" value="${e(period.end)}">` : `<input type="hidden" name="period_mode" value="month"><input type="hidden" name="month" value="${e(period.month)}">`}
      <label>状态<select name="status">${[["active","全部未完成"],["open","待处理"],["observing","观察中"],["in_progress","处理中"],["candidate_generated","候选已生成"],["review_pending","待审核"],["resolved","已记录完成"],["all","全部"]].map(([k,v]) => `<option value="${k}"${status === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>类型<select name="type"><option value="">全部</option>${Object.entries(typeLabels).map(([k,v]) => `<option value="${k}"${type === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>优先级<select name="priority"><option value="">全部</option><option value="high"${priority === "high" ? " selected" : ""}>高</option><option value="medium"${priority === "medium" ? " selected" : ""}>中</option><option value="low"${priority === "low" ? " selected" : ""}>低</option></select></label>
      <label>搜索<input name="q" value="${e(kwFilter)}" placeholder="标题/对象/摘要"></label><button type="submit">筛选</button></form>
    <div class="m5-actions"><form method="post" action="${e(view.formAction)}" class="m5-inline">${hidden}<input type="hidden" name="action" value="item_scan"><button type="submit">立即校验生成/更新事项</button></form></div>
    ${rows.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>类型/优先级</th><th>事项/对象</th><th>事实值 vs 比较目标</th><th>状态</th><th>来源/时间</th><th>关联</th></tr></thead><tbody>${rows.map(it => `<tr><td>${e(typeLabels[it.item_type] || it.item_type)}<small>${it.priority === "high" ? "高优先级" : it.priority === "low" ? "低优先级" : "中优先级"} · ${e(it.rule_version || "")}</small></td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"item", id:it.id}, "#m5-drawer"))}"><strong>${e(it.title)}</strong></a><small>${e(it.object_label || "")} · ${e(it.summary || "")}</small></td><td>${e(it.actual_value || "—")}<small>目标/比较：${e(it.target_value || "—")}</small></td><td>${statusBadge(statusLabels[it.status] || it.status, it.status === "resolved" ? "ok" : it.status === "review_pending" ? "warn" : "info")}${it.observe_until ? `<small>观察至 ${e(it.observe_until)}</small>` : ""}</td><td>${e(it.observed_at)}<small>${e(it.source)}</small></td><td>${it.task_id ? `<a class="m5-plain-link" href="/workspace?task=${encodeURIComponent(it.task_id)}#w09-drawer">09 任务</a>` : "未转任务"}${it.plan_id ? `<small><a class="m5-plain-link" href="${e(view.href({m5_panel:"plan", pid:it.plan_id}, "#m5-drawer"))}">方案</a></small>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">当前筛选无待优化事项。可点击“立即校验”基于真实数据生成，或手工新增。</p>`}
    <details class="m5-box"><summary>手工新增事项</summary><form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="item_add"><div class="form-grid"><label>标题（必填）<input name="title" maxlength="240" required></label><label>类型<select name="item_type">${["manual","ai_suggestion","profit_inventory_risk","conversion_issue"].map(k => `<option value="${k}">${e(typeLabels[k] || k)}</option>`).join("")}</select></label><label>优先级<select name="priority"><option value="medium">中</option><option value="high">高</option><option value="low">低</option></select></label><label>对象标签<input name="object_label" maxlength="240"></label><label>关联关键词<select name="keyword_id">${options((data.keywords || []).filter(k => !k.archived), "id", k => k.keyword, "", "不关联")}</select></label><label>关联广告活动<select name="campaign_id">${options(data.campaigns || [], "id", c => c.name, "", "不关联")}</select></label><label>实际值/事实<input name="actual_value" maxlength="600"></label><label>目标/比较<input name="target_value" maxlength="600"></label><label>观察日期<input type="date" name="observed_at" value="${e(new Date().toISOString().slice(0,10))}"></label><label>复核条件<input name="review_condition" maxlength="600"></label></div><label>摘要/证据说明<textarea name="summary" rows="2" maxlength="1200"></textarea></label><button class="primary" type="submit">新增事项</button></form></details>`};
}

export function renderItemOverlay(view, itemId) {
  const e = view.esc, q = view.url.searchParams, {data, period} = view, hidden = periodHidden(period);
  const item = (data.items || []).find(it => it.id === itemId);
  if (!item) return {title:"W20 优化事项详情", body:`<div class="m5-empty">事项不存在或不在当前授权范围。</div>`};
  const statusLabels = {open:"待处理", observing:"观察中", in_progress:"处理中", candidate_generated:"候选已生成", review_pending:"待审核", resolved:"已记录完成"};
  const typeLabels = KW_AI_LABELS.ITEM_TYPE_LABELS || {};
  const events = (data.itemEvents || []).filter(ev => ev.item_id === item.id);
  const reports = (data.reports || []).filter(r => r.item_id === item.id && r.report_type === "item_analysis");
  const report = item.ai_report_id ? (data.reports || []).find(r => r.id === item.ai_report_id) : reports[0];
  const evidence = parseJson(item.evidence_json, []);
  const directions = parseJson(item.candidate_direction_json, []);
  const alternatives = parseJson(item.alternatives_json, []);
  const task = item.task_id ? (data.relatedTasks || []).find(t => t.id === item.task_id) : null;
  const kw = item.keyword_id ? (data.keywords || []).find(k => k.id === item.keyword_id) : null;
  const st = item.search_term_id ? (data.searchTerms || []).find(s => s.id === item.search_term_id) : null;
  const campaign = item.campaign_id ? (data.campaigns || []).find(c => c.id === item.campaign_id) : null;
  const plan = item.plan_id ? (data.plans || []).find(p => p.id === item.plan_id) : null;
  return {title:`W20 优化事项详情：${item.title}`, size:"m5-drawer-xwide", body:`<div class="m5-ai-callout"><strong>${e(item.title)}</strong> ${statusBadge(statusLabels[item.status] || item.status, item.status === "resolved" ? "ok" : item.status === "review_pending" ? "warn" : "info")} ${statusBadge(`优先级 ${item.priority}`)}<p class="m5-muted">类型：${e(typeLabels[item.item_type] || item.item_type)} · 对象：${e(item.object_label || "—")} · 观察日 ${e(item.observed_at)} · 周期 ${e(item.period_start || "—")} ~ ${e(item.period_end || "—")}</p><p>${e(item.summary || "")}</p></div>
    <div class="m5-two-col"><section class="m5-box"><h3>事实与触发规则</h3><dl class="kv"><dt>事实状态</dt><dd>${e(item.fact_status)}</dd><dt>实际值/事实</dt><dd>${e(item.actual_value || "—")}</dd><dt>目标/比较</dt><dd>${e(item.target_value || "—")}</dd><dt>触发规则</dt><dd>${e(item.trigger_rule || "—")}<small>${e(item.rule_version || "")}（阈值未配置项已标注，不做虚构规则）</small></dd><dt>归因成熟度</dt><dd>${e(item.attribution_maturity || "未记录/待核实")}</dd><dt>复核条件/观察期限</dt><dd>${e(item.review_condition || "—")}${item.observe_until ? ` · 观察至 ${e(item.observe_until)}` : ""}</dd></dl></section>
    <section class="m5-box"><h3>证据（真实数据引用）</h3><pre class="m4-evidence">${e(evidence.length ? JSON.stringify(evidence, null, 2) : "[]")}</pre><p class="m5-muted">关联：${kw ? `<a class="m5-plain-link" href="${e(view.href({m5_panel:"keyword", id:kw.id}, "#m5-drawer"))}">关键词 ${e(kw.keyword)}</a>` : "无关键词"}${campaign ? ` · <a class="m5-plain-link" href="${e(view.href({m5_panel:"campaign", id:campaign.id}, "#m5-drawer"))}">活动 ${e(campaign.name)}</a>` : ""}${st ? ` · <a class="m5-plain-link" href="${e(view.href({m5_panel:"search_term", id:st.id}, "#m5-drawer"))}">搜索词 ${e(st.search_term)}</a>` : ""}${plan ? ` · <a class="m5-plain-link" href="${e(view.href({m5_panel:"plan", pid:plan.id}, "#m5-drawer"))}">方案 v${e(plan.version)} ${e(plan.name)}（${e(KW_AI_LABELS.PLAN_STATUS_LABELS[plan.status] || plan.status)}）</a>` : ""}</p></section></div>
    <section class="m5-box"><h3>AI 解释 / 其他解释 / 风险（区分事实与假设）</h3>
      ${report ? renderItemReport(parseJson(report.report_json, {}), e) : `<p class="m5-muted">尚未生成事项 AI 诊断；模型不可用/失败时不会伪造解释。</p>`}
      ${item.ai_explanation ? `<p><strong>已保存 AI 摘要：</strong>${e(item.ai_explanation)}</p>` : ""}
      ${alternatives.length ? `<p><strong>其他解释/替代方向：</strong>${e(alternatives.join("；"))}</p>` : ""}
      ${item.ai_risk ? `<p><strong>AI 风险提示：</strong>${e(item.ai_risk)}</p>` : ""}
      <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="item_analyze"><input type="hidden" name="id" value="${e(item.id)}"><div class="form-grid"><label>已验证模型<select name="model" required>${modelSelectOptions(view.modelRows)}</select></label></div><button class="primary" type="submit">${report ? "重新做事项 AI 诊断" : "发起事项 AI 诊断"}</button></form>
    </section>
    <section class="m5-box"><h3>候选方向（需人工审核，不自动执行）</h3>${directions.length ? `<ul class="m5-list">${directions.map(d => `<li>${e(d)}</li>`).join("")}</ul>` : `<p class="m5-muted">暂无候选方向。</p>`}
      <div class="m5-actions">
        <form method="post" action="${e(view.formAction)}" class="m5-inline">${hidden}<input type="hidden" name="action" value="item_task"><input type="hidden" name="id" value="${e(item.id)}"><button type="submit">${item.task_id ? "查看/已关联 09 任务" : "创建 09 人工处理任务"}</button></form>
        <form method="post" action="${e(view.formAction)}" class="m5-inline">${hidden}<input type="hidden" name="action" value="item_to_plan"><input type="hidden" name="id" value="${e(item.id)}"><button type="submit">生成优化候选（切 W22）</button></form>
        ${item.task_id ? `<a class="button-link" href="/workspace?task=${encodeURIComponent(item.task_id)}#w09-drawer">查看 09 任务${task ? `（${e(task.status)}）` : ""}</a>` : ""}
      </div></section>
    <section class="m5-box"><h3>事项处理与操作历史</h3>
      <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="item_update"><input type="hidden" name="id" value="${e(item.id)}">
        <div class="form-grid"><label>处理动作<select name="update_action"><option value="start">开始处理（处理中）</option><option value="observe">继续观察（设定期限/复核条件）</option><option value="candidate">标记候选方向已生成</option><option value="resolve">记录处理完成（填写结果）</option><option value="reopen">重新打开事项</option></select></label><label>继续观察截止日期<input type="date" name="observe_until" value="${e(item.observe_until || "")}"></label><label>复核条件<input name="review_condition" maxlength="600" value="${e(item.review_condition || "")}"></label><label>处理结果（记录完成时必填）<input name="resolution" maxlength="800" value="${e(item.resolution || "")}"></label></div>
        <label>处理备注/说明<input name="note" maxlength="1000" placeholder="说明本次处理或为何继续观察"></label><button class="primary" type="submit">保存处理记录</button>
      </form>
      <h4>处理历史（${events.length}）</h4>${events.length ? `<ul class="m5-timeline">${events.map(ev => `<li><strong>${e(ev.action)}</strong><small>${e(view.fmtTime(ev.created_at))} · ${e(ev.actor)} · ${e(ev.note || "—")}</small></li>`).join("")}</ul>` : `<p class="m5-muted">暂无历史。</p>`}
      <h4>效果复核记录</h4><form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="review_add"><input type="hidden" name="item_id" value="${e(item.id)}"><input type="hidden" name="keyword_id" value="${e(item.keyword_id || "")}">${item.plan_id ? `<input type="hidden" name="plan_id" value="${e(item.plan_id)}">` : ""}<div class="form-grid"><label>复核标题<input name="title" maxlength="240" required value="效果复核：${e(item.title)}"></label><label>复核日期<input type="date" name="review_date" required value="${e(new Date().toISOString().slice(0,10))}"></label><label>周期开始<input type="date" name="period_start" value="${e(item.period_start || period.start)}"></label><label>周期结束<input type="date" name="period_end" value="${e(item.period_end || period.end)}"></label><label>复核结论<textarea name="conclusion" rows="2" maxlength="1500" required></textarea></label><label>其他解释<input name="confounds" maxlength="800"></label></div><button type="submit">保存效果复核</button></form>
    </section>`};
}

export function renderPlansOverlay(view) {
  const e = view.esc, {data} = view;
  const plans = data.plans || [];
  return {title:"W22 推广计划版本列表", size:"m5-drawer-wide", body:`<div class="m5-ai-callout">每个方案按 logical_id + version 管理；仅一个 active 生效版本；审核通过生成 09 人工任务，外部广告不自动修改。待审核/草稿/已驳回均不覆盖当前生效方案。</div>
    ${plans.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>方案/版本</th><th>类型/状态</th><th>关键词/周期</th><th>预算/目标</th><th>基础版本</th><th>操作</th></tr></thead><tbody>${plans.map(pl => `<tr><td><strong>${e(pl.name)}</strong><small>v${e(pl.version)} · ${e(view.fmtTime(pl.created_at))}</small></td><td>${e(KW_AI_LABELS.PLAN_TYPE_LABELS[pl.plan_type] || pl.plan_type)}<small>${statusBadge(KW_AI_LABELS.PLAN_STATUS_LABELS[pl.status] || pl.status, pl.status === "active" ? "ok" : pl.status === "pending_review" ? "warn" : "")}</small></td><td>${e((data.keywords || []).find(k => k.id === pl.primary_keyword_id)?.keyword || "—")}<small>${e(pl.start_date)} ~ ${e(pl.end_date)}</small></td><td>${e(pl.budget_currency)} ${fmtNum(pl.total_budget)}<small>自然 Top ${e(pl.goal_natural_rank ?? "—")}${pl.goal_ad_rank ? ` / 广告 Top ${pl.goal_ad_rank}` : ""}</small></td><td>${pl.base_plan_id ? e((plans.find(x => x.id === pl.base_plan_id)?.version ? "v" + plans.find(x => x.id === pl.base_plan_id).version : "—")) : "无"}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"plan", pid:pl.id}, "#m5-drawer"))}">打开 W22</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">暂无推广计划。点击 W22 新建。</p>`}`};
}

export function renderKeywordsOverlay(view) {
  const e = view.esc;
  const panel = view.url.searchParams.get("m5_panel") || "";
  if (!panel) return "";
  if (panel === "plan") {
    return renderPlanOverlay({url:view.url, data:view.data, product:view.product, period:view.period, esc:view.esc, fmtTime:view.fmtTime, href:view.href, closeHref:view.closeHref, formAction:view.formAction, modelRows:view.modelRows, planId:view.url.searchParams.get("pid") || "", error:view.error || "", savedText:view.savedText || ""});
  }
  let res = null;
  if (panel === "metric") res = renderMetricOverlay(view);
  else if (panel === "add_kw") res = renderAddKeywordOverlay(view);
  else if (panel === "keyword") res = renderKeywordOverlay(view, view.url.searchParams.get("id") || "");
  else if (panel === "bulk") res = renderBulk(view);
  else if (panel === "mining") res = renderMiningOverlay(view);
  else if (panel === "analysis") res = renderAnalysisOverlay(view);
  else if (panel === "ad_data") res = renderAdDataOverlay(view);
  else if (panel === "campaign") res = renderCampaignOverlay(view, view.url.searchParams.get("id") || "");
  else if (panel === "ad_group") res = renderAdGroupOverlay(view, view.url.searchParams.get("id") || "");
  else if (panel === "target") res = renderTargetOverlay(view, view.url.searchParams.get("id") || "");
  else if (panel === "search_term") res = renderSearchTermOverlay(view, view.url.searchParams.get("id") || "");
  else if (panel === "items") res = renderItemsOverlay(view);
  else if (panel === "item") res = renderItemOverlay(view, view.url.searchParams.get("id") || "");
  else if (panel === "plans") res = renderPlansOverlay(view);
  if (!res) return "";
  return `<div class="drawer-overlay" id="m5-drawer"><div class="drawer-panel ${res.size || "m5-drawer"}" role="dialog" aria-modal="true" aria-labelledby="m5-title"><div class="drawer-head"><h2 id="m5-title">${e(res.title)}</h2><a class="drawer-close" href="${e(view.closeHref)}" aria-label="关闭">×</a></div><div class="drawer-body">${view.error ? `<p class="alert error" role="alert">${e(view.error)}</p>` : ""}${view.savedText ? `<p class="alert ok">${e(view.savedText)}</p>` : ""}${res.body}</div></div></div>`;
}