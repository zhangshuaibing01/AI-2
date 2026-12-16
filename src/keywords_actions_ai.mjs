import {
  SCOPE_SQL, selfArgs, allRows, oneRow, runDb, trimField, parseJson, normalizeKeyword, isDateStr,
  activePromoPlans, keywordTarget, targetStatus, keywordMetrics, campaignMetrics, productSalesSummary,
  latestScopeVersion, bumpScopeVersion, addKeywordHistory, addItemEvent, createP05Task, recordAiRun, saveAiReport,
  loadKwData, buildAiContext
} from "./keywords_core.mjs";
import {
  normalizePromotionReport, isValidPromotionReport, buildPromotionPrompt, normalizeMiningReport, isValidMiningReport,
  buildMiningPrompt, normalizeItemReport, isValidItemReport, buildItemPrompt, KW_AI_LABELS
} from "./keywords_ai.mjs";
import {
  uid, dbInsert, scopeCols, todayIso, raw, getChecked, parseOptionalDate, modelIssue, scopedKeyword,
  scopedCampaign, scopedItem, ALLOWED_ITEM_TYPES, ALLOWED_ITEM_PRIORITIES, ALLOWED_ASSET_VALUES
} from "./keywords_actions_shared.mjs";

async function upsertItem(db, owner, scope, input) {
  const existing = await oneRow(db, "SELECT * FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, input.dedupe_key);
  if (existing) {
    if (existing.status === "resolved") return "skipped";
    await runDb(db, `UPDATE kw_optimization_items SET actual_value=?,target_value=?,summary=?,trigger_rule=?,rule_version=?,observed_at=?,period_start=?,period_end=?,attribution_maturity=?,evidence_json=?,observe_until=COALESCE(NULLIF(?,''),observe_until),review_condition=COALESCE(NULLIF(?,''),review_condition),updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,
      input.actual_value || "", input.target_value || "", input.summary || "", input.trigger_rule || "", input.rule_version || "P05 基础校验 v1", input.observed_at || todayIso(), input.period_start || "", input.period_end || "", input.attribution_maturity || "", JSON.stringify(input.evidence || []), input.observe_until || "", input.review_condition || "", existing.id, ...selfArgs(owner, scope));
    return "updated";
  }
  const id = uid();
  await dbInsert(db, "kw_optimization_items", {
    id, ...scopeCols(owner, scope), keyword_id:input.keyword_id || "", campaign_id:input.campaign_id || "", target_id:input.target_id || "", search_term_id:input.search_term_id || "",
    item_type:input.item_type, status:input.status || "open", priority:input.priority || "medium", title:input.title, summary:input.summary || "", object_label:input.object_label || "",
    fact_status:input.fact_status || "fact", actual_value:input.actual_value || "", target_value:input.target_value || "", trigger_rule:input.trigger_rule || "", rule_version:input.rule_version || "P05 基础校验 v1",
    observed_at:input.observed_at || todayIso(), period_start:input.period_start || "", period_end:input.period_end || "", attribution_maturity:input.attribution_maturity || "",
    evidence_json:JSON.stringify(input.evidence || []), ai_explanation:input.ai_explanation || "", ai_risk:input.ai_risk || "", candidate_direction_json:JSON.stringify(input.candidate_directions || []),
    task_id:"", plan_id:input.plan_id || "", observe_until:input.observe_until || "", review_condition:input.review_condition || "", resolution:"", dedupe_key:input.dedupe_key,
    source:input.source || "auto_scan", created_by:"管理员"
  });
  await addItemEvent(db, owner, id, "created", input.trigger_rule || "系统校验生成");
  return "created";
}

export async function scanOptimizationItems(db, owner, scope, data, period) {
  let created = 0, updated = 0;
  const count = res => { if (res === "created") created++; else if (res === "updated") updated++; };
  const activePlans = activePromoPlans(data);
  const activeKeywords = (data.keywords || []).filter(kw => Number(kw.archived) !== 1);
  const today = todayIso();
  for (const kw of activeKeywords) {
    const ts = targetStatus(kw, data.rankObs, activePlans, period);
    const target = ts.target;
    if (target.natural) {
      if (ts.status === "not_achieved") {
        count(await upsertItem(db, owner, scope, {
          keyword_id:kw.id, item_type:"rank_deviation", priority:ts.latest?.natural_status === "not_ranked" ? "high" : "medium",
          title:`自然排名未达目标：${kw.keyword}`, summary:`最新观察：${ts.reason}（${ts.latest?.observed_date || "日期未知"}）。规则为真实数据基础比较，不代表因果结论。`,
          object_label:kw.keyword, actual_value:ts.reason, target_value:`自然排名 Top ${target.natural} (${target.source})`,
          trigger_rule:"自然排名最新有效观察 > 生效目标（基础目标比较 v1）",
          observed_at:ts.latest?.observed_date || today, period_start:period.start, period_end:period.end,
          evidence:[{keyword_id:kw.id, observed_date:ts.latest?.observed_date || "", natural_status:ts.latest?.natural_status || "", natural_rank:ts.latest?.natural_rank ?? null, source:ts.latest?.source || "", observation_condition:ts.latest?.observation_condition || ""}],
          candidate_directions:["核实排名目标是否合理与基线是否稳定", "生成推广计划/关键词优化候选（需审核）"],
          review_condition:`在周期 ${period.end} 前复核自然排名是否达到 Top ${target.natural}`,
          dedupe_key:`rank_deviation:${kw.id}:${target.natural}`, source:"auto_scan"
        }));
      } else if (ts.status === "missing") {
        count(await upsertItem(db, owner, scope, {
          keyword_id:kw.id, item_type:"data_missing", priority:"medium",
          title:`目标排名缺少可判定观察：${kw.keyword}`, summary:`已设自然目标 Top ${target.natural}，但${ts.reason}。未观测/未上榜/缺失不当作 0 或达标。`,
          object_label:kw.keyword, actual_value:ts.reason, target_value:`自然排名 Top ${target.natural}（${target.source}）`,
          trigger_rule:"有生效自然目标且所选周期缺少可判定排名观察（数据缺失 v1）",
          observed_at:ts.latest?.observed_date || today, period_start:period.start, period_end:period.end,
          evidence:[{keyword_id:kw.id, latest_observation:ts.latest ? {observed_date:ts.latest.observed_date, natural_status:ts.latest.natural_status, source:ts.latest.source} : null}],
          candidate_directions:["补充真实来源的自然排名观察", "核实目标是否仍需保留"],
          review_condition:"补充至少一次真实来源、注明条件与观察日期的排名观察后再复核",
          dedupe_key:`data_missing_rank:${kw.id}:${target.natural}`, source:"auto_scan"
        }));
      } else if (ts.status === "achieved" && ts.stable) {
        count(await upsertItem(db, owner, scope, {
          keyword_id:kw.id, item_type:"maintenance_saving", priority:"medium",
          title:`连续 ${ts.consecutive} 次观察达标，评估维持/降本：${kw.keyword}`, summary:`${ts.reason}，连续 ${ts.consecutive} 次有效观察达标。稳定阈值未配置（当前基础比较使用 ≥2 次，待 P10 规则确认）；请先核实利润/库存与稳定性，不自动降低预算或出价。`,
          object_label:kw.keyword, actual_value:`${ts.reason}；连续 ${ts.consecutive} 次达标`, target_value:"评估维持现有推广或逐步降本（候选，需审核）",
          trigger_rule:"连续 ≥2 次有效观察达标即稳定候选（稳定阈值待 P10 规则配置）",
          observed_at:ts.latest?.observed_date || today, period_start:period.start, period_end:period.end,
          evidence:[{keyword_id:kw.id, consecutive:ts.consecutive, latest:ts.latest ? {observed_date:ts.latest.observed_date, natural_rank:ts.latest.natural_rank, source:ts.latest.source} : null, stability_threshold_configured:false}],
          candidate_directions:["维持现有推广并继续观察", "核实利润/库存约束后评估小幅降本测试（不改外部广告）"],
          review_condition:"再观察 1 个周期或核实利润/库存约束后复核；降本方向须 W22/W24 人工审核",
          dedupe_key:`maintenance_saving:${kw.id}:${target.natural}`, source:"auto_scan"
        }));
      }
    }
    const m = keywordMetrics(data, kw.id, period);
    if (m.hasData && m.clicks > 0 && m.orders === 0) {
      const targetIds = new Set((data.targets || []).filter(t => t.keyword_id === kw.id).map(t => t.id));
      const rows = (data.dailyMetrics || []).filter(r => r.granularity === "target" && targetIds.has(r.target_id) && r.stat_date >= period.start && r.stat_date <= period.end);
      const pending = rows.filter(r => r.maturity === "pending").length, revised = rows.filter(r => r.maturity === "revised").length;
      const maturity = pending || revised ? `含 ${pending} 条 pending、${revised} 条 revised 行，归因未成熟/修订中需核实` : "报表行标记 mature（仍需核实样本量与归因窗口）";
      count(await upsertItem(db, owner, scope, {
        keyword_id:kw.id, item_type:"cost_anomaly", priority:m.clicks < 5 ? "low" : "medium",
        title:`有点击无归因订单：${kw.keyword}`, summary:`投放级（target）周期汇总：花费 ${m.cost ?? "—"}、点击 ${m.clicks}、归因订单 0。样本${m.clicks < 5 ? "较少，不直接判定无效" : "需核实搜索词与归因"}；低转化不等于无效。`,
        object_label:kw.keyword, actual_value:`花费 ${m.cost ?? "—"} / 点击 ${m.clicks} / 订单 0`, target_value:"核实样本、搜索词与归因成熟度，再决定观察或优化候选",
        trigger_rule:"投放级周期汇总：clicks>0 且 attributed_orders=0（成本/流量效率基础比较 v1，非失效判定）",
        observed_at:period.end, period_start:period.start, period_end:period.end, attribution_maturity:maturity,
        evidence:[{keyword_id:kw.id, target_ids:Array.from(targetIds), cost:m.cost, clicks:m.clicks, orders:m.orders, rows:pending + revised, maturity:maturity}],
        candidate_directions:["核实搜索词相关性与归因窗口，继续观察", "确认低效后生成降价/否定/暂停候选（需审核，不自动执行）"],
        review_condition:"复核归因成熟度与至少补充样本；再观察后如仍无转化再评估调整",
        dedupe_key:`cost_anomaly:${kw.id}:${period.start}:${period.end}`, source:"auto_scan"
      }));
    }
  }
  const terms = (data.searchTerms || []).filter(st => st.period_end >= period.start && st.period_start <= period.end);
  for (const st of terms) {
    if (st.attributed_orders > 0) {
      count(await upsertItem(db, owner, scope, {
        keyword_id:st.keyword_id || "", campaign_id:st.campaign_id, target_id:st.target_id, search_term_id:st.id, item_type:"high_conversion_search_term", priority:"medium",
        title:`高转化搜索词：${st.search_term}`, summary:`周期 ${st.period_start}~${st.period_end}：订单 ${st.attributed_orders}、销售额 ${st.ad_sales}、点击 ${st.clicks}、花费 ${st.cost}。高转化不等于可立即独立推广，需核实样本与归因。`,
        object_label:st.search_term, actual_value:`订单 ${st.attributed_orders} / 销售额 ${st.ad_sales} / 点击 ${st.clicks}`, target_value:"评估加入词库或独立推广候选（需审核）",
        trigger_rule:"搜索词周期汇总：归因订单 > 0（高转化搜索词基础比较 v1）",
        observed_at:today, period_start:st.period_start, period_end:st.period_end, attribution_maturity:`报表标注 ${st.maturity}，归因窗口 ${st.attribution_window}`,
        evidence:[{search_term_id:st.id, campaign_id:st.campaign_id, target_id:st.target_id, clicks:st.clicks, cost:st.cost, orders:st.attributed_orders, sales:st.ad_sales, maturity:st.maturity, source:st.source}],
        candidate_directions:["核实词义相关性与归因成熟度后加入关键词词库", "在 W18/W19 生成独立测试推广候选（W22 预填，需审核）"],
        review_condition:"核实归因成熟度与样本量；加入词库/独立推广前由人工审核",
        dedupe_key:`high_conversion_term:${st.id}`, source:"auto_scan"
      }));
    } else if (st.clicks > 0) {
      count(await upsertItem(db, owner, scope, {
        keyword_id:st.keyword_id || "", campaign_id:st.campaign_id, target_id:st.target_id, search_term_id:st.id, item_type:"low_effort_traffic", priority:st.clicks < 5 ? "low" : "medium",
        title:`低转化搜索词待核实：${st.search_term}`, summary:`周期 ${st.period_start}~${st.period_end}：点击 ${st.clicks}、花费 ${st.cost}、订单 0。低转化不等于无效，需核实样本量与归因成熟度（${st.maturity}/${st.attribution_window}）。`,
        object_label:st.search_term, actual_value:`点击 ${st.clicks} / 花费 ${st.cost} / 订单 0`, target_value:"核实相关性、样本量与归因后再考虑否定候选",
        trigger_rule:"搜索词周期汇总：clicks>0 且 attributed_orders=0（低效流量基础比较 v1，不自动否定）",
        observed_at:today, period_start:st.period_start, period_end:st.period_end, attribution_maturity:`报表标注 ${st.maturity}，归因窗口 ${st.attribution_window}`,
        evidence:[{search_term_id:st.id, campaign_id:st.campaign_id, target_id:st.target_id, clicks:st.clicks, cost:st.cost, orders:st.attributed_orders, sales:st.ad_sales, maturity:st.maturity, source:st.source}],
        candidate_directions:["继续观察（记录期限与复核条件）", "生成否定候选（需人工审核，不自动执行）"],
        review_condition:"核实归因成熟度与搜索词相关性；否定候选须人工审核确认",
        dedupe_key:`low_effort_term:${st.id}`, source:"auto_scan"
      }));
    }
  }
  for (const plan of data.plans || []) {
    if (plan.status === "pending_review") {
      count(await upsertItem(db, owner, scope, {
        keyword_id:plan.primary_keyword_id, campaign_id:parseJson(plan.constraints_json, {}).campaign_id || "", item_type:"pending_review", status:"review_pending", priority:"high",
        title:`待审核推广方案 v${plan.version}：${plan.name}`, summary:"推广方案处于待审核状态，未生效、不自动执行；审核通过后生成内部人工任务。",
        object_label:plan.name, actual_value:`待审核（v${plan.version}）`, target_value:`自然 Top ${plan.goal_natural_rank ?? "未设"}${plan.goal_ad_rank ? " / 广告 Top " + plan.goal_ad_rank : ""}`,
        trigger_rule:"推广方案提交审核触发待审核事项", observed_at:today, period_start:plan.start_date, period_end:plan.end_date,
        evidence:[{plan_id:plan.id, version:plan.version, status:plan.status}], plan_id:plan.id, candidate_directions:["前往 W24 审核方案（通过/驳回）"],
        review_condition:`审核方案 v${plan.version} 后再生效`, dedupe_key:`pending_review:${plan.id}`, source:"auto_scan"
      }));
    }
    if (plan.status === "active" && plan.end_date < today) {
      const existingReview = (data.effectReviews || []).some(r => r.plan_id === plan.id);
      if (!existingReview) {
        count(await upsertItem(db, owner, scope, {
          keyword_id:plan.primary_keyword_id, campaign_id:parseJson(plan.constraints_json, {}).campaign_id || "", item_type:"effect_review", priority:"medium",
          title:`到期效果复核：${plan.name}（v${plan.version}）`, summary:`生效推广方案已过计划结束日 ${plan.end_date}，尚未记录效果复核。请核实实际排名/花费/订单、归因成熟度与其它解释。`,
          object_label:plan.name, actual_value:"待复核（已过结束日）", target_value:`计划目标 Top ${plan.goal_natural_rank ?? "未设"}`,
          trigger_rule:"生效方案已过结束日且无效果复核记录（到期复核 v1）", observed_at:today, period_start:plan.start_date, period_end:plan.end_date,
          evidence:[{plan_id:plan.id, end_date:plan.end_date, activated_at:plan.activated_at}], plan_id:plan.id, candidate_directions:["记录 W25 效果复核", "基于复核结论创建优化/维持候选版本"],
          review_condition:`立即补录 ${plan.end_date} 后的效果复核`, dedupe_key:`effect_review:${plan.id}`, source:"auto_scan"
        }));
      }
    }
  }
  return {created, updated, total:created + updated};
}

export async function handleAiItemActions(ctx) {
  const {action, db, owner, scope, product, customerName = "", form, callModel = null, modelRows = [], fail, ok, period} = ctx;
  const currentData = async () => loadKwData(db, owner, scope, period);
  const aiContext = (data, extra = {}) => buildAiContext(data, product, period, extra);

  if (action === "analysis_run") {
    const panel = {m5_panel:"analysis", atab:"config"};
    const question = trimField(form, "question", 1000);
    const model = trimField(form, "model", 120);
    const issue = modelIssue(modelRows, model);
    if (issue) return fail(issue, panel);
    if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", panel);
    const data = await currentData();
    const activeIds = new Set((data.keywords || []).filter(kw => Number(kw.archived) !== 1).map(kw => kw.id));
    const targetIds = new Set((data.targets || []).filter(t => activeIds.has(t.keyword_id)).map(t => t.id));
    const hasData = (data.rankObs || []).some(o => activeIds.has(o.keyword_id) && o.observed_date >= period.start && o.observed_date <= period.end) ||
      (data.dailyMetrics || []).some(r => r.granularity === "target" && targetIds.has(r.target_id) && r.stat_date >= period.start && r.stat_date <= period.end) ||
      (data.dailyMetrics || []).some(r => r.granularity === "campaign" && r.stat_date >= period.start && r.stat_date <= period.end) ||
      (data.placements || []).some(r => r.period_end >= period.start && r.period_start <= period.end) ||
      (data.searchTerms || []).some(r => r.period_end >= period.start && r.period_start <= period.end) ||
      (data.operations || []).some(r => r.observed_at >= period.start && r.observed_at <= period.end + "T23:59:59Z");
    if (!activeIds.size || !hasData) return fail("当前缺少有效关键词与所选周期的真实推广数据，无法发起 AI 综合分析；请先添加关键词并录入排名/广告报表/搜索词/操作数据。缺失数据不会被伪造。", panel);
    const chosenModel = model || modelRows[0].model;
    const context = aiContext(data, {question, active_keyword_count:activeIds.size});
    const prompt = buildPromotionPrompt(context, question);
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:5200}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latencyMs = Date.now() - started;
    const provider = result?.provider || "", modelId = result?.model || chosenModel;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun(db, owner, scope, {reportType:"promotion_analysis", provider, modelId, status:"error", error:message, promptSummary:`P05 基础推广综合分析 ${period.start}~${period.end}`, input:{question, period}, latencyMs});
      return fail(`模型调用失败：${message}`, panel);
    }
    if (!isValidPromotionReport(result.data)) {
      const message = "模型返回内容缺少结构化推广分析字段，未生成占位报告。";
      await recordAiRun(db, owner, scope, {reportType:"promotion_analysis", provider, modelId, status:"error", error:message, promptSummary:"P05 综合分析结构校验失败", input:{question}, output:result.data || {}, latencyMs});
      return fail(message, panel);
    }
    const normalized = normalizePromotionReport(result.data);
    const reportId = uid();
    let taskId = "";
    const createTask = form.get("create_task") === "1";
    if (createTask) {
      const recs = (normalized.recommendations || []).map(r => `- ${r.title}：${r.description}`).join("\n") || "无结构化建议，请人工复核报告。";
      const created = await createP05Task(db, owner, scope, product, customerName, {title:`[P05] 复核推广 AI 分析建议：${product?.asin || scope.asin}`, instructions:`依据 P05 AI 基础推广综合分析报告（${period.start} 至 ${period.end}）人工复核：\n${normalized.summary || ""}\n\n建议（预测/候选，需人工核实，不代表已执行）：\n${recs}\n\n所有 AI 结论均需回到真实数据与外部广告后台核实；不会自动修改广告。`, priority:2, plannedDay:todayIso(), analysis:{source:"P05", report_id:reportId}});
      taskId = created.id;
    }
    await saveAiReport(db, owner, scope, {id:reportId, reportType:"promotion_analysis", periodStart:period.start, periodEnd:period.end, scopeVersion:latestScopeVersion(data), question, status:"success", provider, modelId, input:{question, period}, output:normalized, dataGaps:normalized.data_gaps, knowledge:normalized.data_knowledge, taskId});
    await recordAiRun(db, owner, scope, {reportType:"promotion_analysis", reportId, provider, modelId, status:"success", promptSummary:`P05 基础推广综合分析 ${period.start}~${period.end}`, input:{question, period}, output:normalized, latencyMs});
    return ok({m5_panel:"analysis", aid:reportId, atab:"overview", saved:createTask ? "analysis_done_task" : "analysis_done"});
  }

  if (action === "analysis_task") {
    const aid = trimField(form, "id", 80);
    const report = await oneRow(db, `SELECT * FROM kw_ai_reports WHERE id=? AND ${SCOPE_SQL}`, aid, ...selfArgs(owner, scope));
    if (!report) return fail("分析报告不存在或不在当前授权范围。", {m5_panel:"analysis", atab:"history"});
    if (report.task_id) return ok({m5_panel:"analysis", aid, atab:"overview", saved:"analysis_task_exists"});
    const out = parseJson(report.report_json, {});
    const recs = (out.recommendations || []).map(r => `- ${r.title || ""}：${r.description || ""}`).join("\n") || "请查看报告详情并人工复核。";
    const created = await createP05Task(db, owner, scope, product, customerName, {title:`[P05] 复核推广 AI 分析建议：${product?.asin || scope.asin}`, instructions:`依据 P05 AI 分析报告（${report.period_start} 至 ${report.period_end}）人工复核：\n${out.summary || ""}\n\n建议（预测/候选，需人工核实，不代表已执行）：\n${recs}\n\nAI 结论不等于事实或已执行操作；不会自动修改广告。`, priority:2, plannedDay:todayIso(), analysis:{source:"P05", report_id:aid}});
    await runDb(db, "UPDATE kw_ai_reports SET task_id=? WHERE id=? AND owner_id=?", created.id, aid, owner);
    return ok({m5_panel:"analysis", aid, atab:"overview", saved:"analysis_task_created"});
  }

  if (action === "mining_run") {
    const panel = {m5_panel:"mining"};
    const criteria = trimField(form, "criteria", 1200);
    const pool = trimField(form, "candidate_pool", 4000);
    const model = trimField(form, "model", 120);
    const issue = modelIssue(modelRows, model);
    if (issue) return fail(issue, panel);
    if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", panel);
    const data = await currentData();
    const activeCount = (data.keywords || []).filter(kw => Number(kw.archived) !== 1).length;
    if (!activeCount && !criteria && !pool) return fail("请先添加关键词、填写挖掘条件或提供候选池，再发起 AI 关键词挖掘。", panel);
    const chosenModel = model || modelRows[0].model;
    const context = aiContext(data, {mining_criteria:criteria, candidate_pool:pool});
    const prompt = buildMiningPrompt(context, criteria, pool);
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:4500}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latencyMs = Date.now() - started;
    const provider = result?.provider || "", modelId = result?.model || chosenModel;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun(db, owner, scope, {reportType:"keyword_mining", provider, modelId, status:"error", error:message, promptSummary:"P05 AI 关键词挖掘", input:{criteria, candidate_pool_length:pool.length}, latencyMs});
      return fail(`模型调用失败：${message}`, panel);
    }
    if (!isValidMiningReport(result.data)) {
      const message = "模型返回内容缺少候选关键词结构，未生成占位候选。";
      await recordAiRun(db, owner, scope, {reportType:"keyword_mining", provider, modelId, status:"error", error:message, promptSummary:"P05 AI 关键词挖掘结构校验失败", input:{criteria}, output:result.data || {}, latencyMs});
      return fail(message, panel);
    }
    const normalized = normalizeMiningReport(result.data);
    if (!normalized.candidates.length) {
      const message = "模型未返回任何候选关键词，未保存空报告；请补充挖掘条件后重试。";
      await recordAiRun(db, owner, scope, {reportType:"keyword_mining", provider, modelId, status:"error", error:message, promptSummary:"P05 AI 关键词挖掘候选为空", input:{criteria}, output:normalized, latencyMs});
      return fail(message, panel);
    }
    const reportId = uid();
    await saveAiReport(db, owner, scope, {id:reportId, reportType:"keyword_mining", periodStart:period.start, periodEnd:period.end, scopeVersion:latestScopeVersion(data), question:criteria || "AI 关键词挖掘", status:"success", provider, modelId, input:{criteria, candidate_pool_length:pool.length}, output:normalized, dataGaps:normalized.data_gaps, knowledge:{status:"P10 未接入；AI 候选不是真实搜索数据"}});
    for (const c of normalized.candidates) {
      await dbInsert(db, "kw_ai_candidates", {
        id:uid(), ...scopeCols(owner, scope), report_id:reportId, keyword:c.keyword, normalized_key:c.norm || normalizeKeyword(c.keyword),
        source_kind:c.source_kind || "ai_generated", source_note:c.source_note || "", tags_json:JSON.stringify(c.tags || []), intent:c.intent || "", relevance:c.relevance || "",
        search_volume_note:c.search_volume_note || "", trend_note:c.trend_note || "", competition_note:c.competition_note || "", conversion_note:c.conversion_note || "",
        suggested_value:ALLOWED_ASSET_VALUES.includes(c.suggested_value) ? c.suggested_value : "unverified", reason:c.reason || "", data_gap:c.data_gap || "", candidate_status:"candidate"
      });
    }
    await recordAiRun(db, owner, scope, {reportType:"keyword_mining", reportId, provider, modelId, status:"success", promptSummary:"P05 AI 关键词挖掘", input:{criteria, candidate_pool_length:pool.length}, output:normalized, latencyMs});
    return ok({m5_panel:"mining", mid:reportId, saved:"mining_done"});
  }

  if (action === "mining_batch") {
    const mid = trimField(form, "mid", 80);
    const report = await oneRow(db, `SELECT * FROM kw_ai_reports WHERE id=? AND ${SCOPE_SQL} AND report_type='keyword_mining'`, mid, ...selfArgs(owner, scope));
    if (!report) return fail("挖掘报告不存在或不在当前授权范围。", {m5_panel:"mining"});
    const decision = ["add","ignore","verify"].includes(form.get("decision")) ? form.get("decision") : "";
    if (!decision) return fail("请选择候选处理动作（加入词库 / 忽略 / 继续核实）。", {m5_panel:"mining", mid});
    const ids = getChecked(form, "ids");
    if (!ids.length) return fail("请至少勾选一个候选关键词。", {m5_panel:"mining", mid});
    let changed = 0, skipped = 0;
    const addStatus = ["not_promoted","testing"].includes(form.get("add_status")) ? form.get("add_status") : "not_promoted";
    for (const cid of ids.slice(0, 200)) {
      const cand = await oneRow(db, "SELECT * FROM kw_ai_candidates WHERE id=? AND owner_id=?", cid, owner);
      if (!cand || cand.report_id !== mid) continue;
      if (["added","ignored"].includes(cand.candidate_status)) { skipped++; continue; }
      if (decision === "ignore") {
        await runDb(db, "UPDATE kw_ai_candidates SET candidate_status='ignored',note=?,updated_at=unixepoch() WHERE id=? AND owner_id=?", raw(form.get("note"), 400) || "人工忽略", cid, owner);
        changed++; continue;
      }
      if (decision === "verify") {
        await runDb(db, "UPDATE kw_ai_candidates SET candidate_status='verifying',note=?,updated_at=unixepoch() WHERE id=? AND owner_id=?", raw(form.get("note"), 400) || "继续核实来源与相关性", cid, owner);
        changed++; continue;
      }
      const kwText = raw(cand.keyword, 180), norm = normalizeKeyword(kwText);
      if (!kwText || !norm) { skipped++; continue; }
      const existing = await oneRow(db, `SELECT id FROM kw_keywords WHERE ${SCOPE_SQL} AND normalized_key=? AND archived=0`, ...selfArgs(owner, scope), norm);
      if (existing) { skipped++; continue; }
      const kwId = uid();
      const tags = Array.isArray(parseJson(cand.tags_json, [])) ? parseJson(cand.tags_json, []) : [];
      await dbInsert(db, "kw_keywords", {
        id:kwId, ...scopeCols(owner, scope), keyword:kwText, normalized_key:norm, language:"en", tags_json:JSON.stringify(Array.from(new Set([...tags, "AI挖掘"]))),
        value:ALLOWED_ASSET_VALUES.includes(cand.suggested_value) ? cand.suggested_value : "unverified", promo_status:addStatus, source:"ai",
        source_note:`AI 挖掘候选采纳（报告 ${mid}；来源类型 ${cand.source_kind}；${cand.source_note || ""}）`.slice(0, 500), created_by:"管理员"
      });
      await addKeywordHistory(db, owner, scope, kwId, "search_term_add", "keyword", "", kwText, "W12 AI 候选人工勾选加入词库（来源非真实搜索数据）");
      await runDb(db, "UPDATE kw_ai_candidates SET candidate_status='added',keyword_id=?,note=?,updated_at=unixepoch() WHERE id=? AND owner_id=?", kwId, raw(form.get("note"), 400) || "人工审核后加入词库", cid, owner);
      changed++;
    }
    if (changed && decision === "add") await bumpScopeVersion(db, owner, scope, "keyword_mining_add", `AI 候选加入词库 ${changed} 个`);
    if (!changed && decision === "add") return fail("所选候选均已在词库中或无效，未新增关键词。", {m5_panel:"mining", mid});
    return ok({n:String(changed), m5_panel:"mining", mid, saved:decision === "add" ? "mining_added" : decision === "verify" ? "mining_verified" : "mining_ignored"});
  }

  if (action === "item_scan") {
    const data = await currentData();
    const res = await scanOptimizationItems(db, owner, scope, data, period);
    return ok({n:String(res.created), u:String(res.updated), saved:"items_scanned"});
  }

  if (action === "item_add") {
    const panel = {m5_panel:"items"};
    const title = trimField(form, "title", 240);
    if (!title) return fail("事项标题必填。", panel);
    const itemType = ALLOWED_ITEM_TYPES.includes(form.get("item_type")) ? form.get("item_type") : "manual";
    if (itemType === "pending_review") return fail("待审核事项只能由方案提交/目标候选生成。", panel);
    const priority = ALLOWED_ITEM_PRIORITIES.includes(form.get("priority")) ? form.get("priority") : "medium";
    const observed = parseOptionalDate(form.get("observed_at"), "观察");
    if (!observed.ok) return fail(observed.error, panel);
    const keywordId = trimField(form, "keyword_id", 80);
    if (keywordId && !(await scopedKeyword(db, owner, scope, keywordId))) return fail("关联关键词无效。", panel);
    const campaignId = trimField(form, "campaign_id", 80);
    if (campaignId && !(await scopedCampaign(db, owner, scope, campaignId))) return fail("关联广告活动无效。", panel);
    const id = uid();
    await dbInsert(db, "kw_optimization_items", {
      id, ...scopeCols(owner, scope), keyword_id:keywordId, campaign_id:campaignId, item_type:itemType, status:"open", priority, title,
      summary:raw(form.get("summary"), 1200), object_label:raw(form.get("object_label"), 240) || title,
      fact_status:raw(form.get("fact_status"), 60) || "fact", actual_value:raw(form.get("actual_value"), 600), target_value:raw(form.get("target_value"), 600),
      trigger_rule:"人工新增事项（manual）", rule_version:"P05 人工事项 v1", observed_at:observed.value || todayIso(), period_start:period.start, period_end:period.end,
      evidence_json:"[]", candidate_direction_json:"[]", review_condition:raw(form.get("review_condition"), 600), dedupe_key:`manual:${id}`, source:"manual", created_by:"管理员"
    });
    await addItemEvent(db, owner, id, "created", "人工新增待优化事项");
    return ok({m5_panel:"item", id, saved:"item_added"});
  }

  if (action === "item_update") {
    const id = trimField(form, "id", 80);
    const item = await scopedItem(db, owner, scope, id);
    if (!item) return fail("事项不存在或不在当前授权范围。", {m5_panel:"items"});
    const op = raw(form.get("update_action"), 30);
    const note = raw(form.get("note"), 1000);
    if (!["observe","start","resolve","reopen","candidate"].includes(op)) return fail("请选择有效处理动作。", {m5_panel:"item", id});
    if (op === "resolve" && !raw(form.get("resolution"), 800)) return fail("标记处理完成时请填写处理结果（处理完成不等于风险解除）。", {m5_panel:"item", id});
    if (op === "candidate" && !note) return fail("生成候选方向时请填写说明。", {m5_panel:"item", id});
    if (op === "observe") {
      const until = parseOptionalDate(form.get("observe_until"), "继续观察截止");
      if (!until.ok) return fail(until.error, {m5_panel:"item", id});
      const review = raw(form.get("review_condition"), 600) || item.review_condition || "";
      if (!until.value && !review) return fail("继续观察需填写观察期限或复核条件。", {m5_panel:"item", id});
      await runDb(db, `UPDATE kw_optimization_items SET status='observing',observe_until=?,review_condition=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, until.value, review, id, ...selfArgs(owner, scope));
      await addItemEvent(db, owner, id, "observe", note || `继续观察，期限 ${until.value || "按复核条件"}；${review}`);
    } else if (op === "start") {
      await runDb(db, `UPDATE kw_optimization_items SET status='in_progress',updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
      await addItemEvent(db, owner, id, "in_progress", note || "开始处理");
    } else if (op === "resolve") {
      const resolution = raw(form.get("resolution"), 800);
      await runDb(db, `UPDATE kw_optimization_items SET status='resolved',resolution=?,resolved_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, resolution, id, ...selfArgs(owner, scope));
      await addItemEvent(db, owner, id, "resolved", `处理完成：${resolution}${note ? "；" + note : ""}（处理完成不等于风险解除，后续由复核确认）`);
    } else if (op === "reopen") {
      await runDb(db, `UPDATE kw_optimization_items SET status='open',resolution='',resolved_at=NULL,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
      await addItemEvent(db, owner, id, "reopen", note || "重新打开事项");
    } else {
      await runDb(db, `UPDATE kw_optimization_items SET status='candidate_generated',updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
      await addItemEvent(db, owner, id, "candidate_generated", note || "生成优化候选方向（待人工审核）");
    }
    return ok({m5_panel:"item", id, saved:"item_updated"});
  }

  if (action === "item_task") {
    const id = trimField(form, "id", 80);
    const item = await scopedItem(db, owner, scope, id);
    if (!item) return fail("事项不存在。", {m5_panel:"items"});
    if (item.task_id) return ok({m5_panel:"item", id, saved:"item_task_exists"});
    const instructions = [
      `P05 待优化事项：[${item.item_type}] ${item.title}`,
      `对象：${item.object_label || item.title}；优先级：${item.priority}；状态：${item.status}`,
      `事实/实际值：${item.actual_value || "—"}；目标/比较：${item.target_value || "—"}`,
      `触发规则（${item.rule_version || "P05 v1"}）：${item.trigger_rule || "—"}`,
      `原摘要：${item.summary || "—"}`,
      `AI 解释（如已生成，非事实）：${item.ai_explanation || "无"}`,
      `风险/前提：${item.ai_risk || "低转化不等于无效；样本与归因需核实。"}`,
      `复核条件：${item.review_condition || "按事项周期复核"}`,
      "重要：这是 09 人工处理任务；不会自动修改 Amazon 广告或外部数据。处理后请回 P05 记录实际结果与复核。"
    ].join("\n");
    const created = await createP05Task(db, owner, scope, product, customerName, {title:`[P05] ${item.title}`, instructions, priority:item.priority === "high" ? 1 : item.priority === "low" ? 3 : 2, plannedDay:item.observe_until || todayIso(), analysis:{source:"P05", item_id:item.id, item_type:item.item_type}});
    await runDb(db, `UPDATE kw_optimization_items SET task_id=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, created.id, id, ...selfArgs(owner, scope));
    await addItemEvent(db, owner, id, "task_created", `生成 09 人工任务 ${created.id}`);
    return ok({m5_panel:"item", id, saved:"item_task_created"});
  }

  if (action === "item_to_plan") {
    const id = trimField(form, "id", 80);
    const item = await scopedItem(db, owner, scope, id);
    if (!item) return fail("事项不存在。", {m5_panel:"items"});
    const kw = item.keyword_id ? await scopedKeyword(db, owner, scope, item.keyword_id) : null;
    if (!kw || Number(kw.archived) === 1) return fail("该事项未关联有效关键词；请先在关键词库添加并关联关键词后再生成优化候选。", {m5_panel:"item", id});
    await runDb(db, `UPDATE kw_optimization_items SET status=CASE WHEN status='resolved' THEN status ELSE 'candidate_generated' END, updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
    await addItemEvent(db, owner, id, "candidate_plan", "跳转 W22 基于事项创建推广候选方案（内部候选，需审核）");
    return ok({m5_panel:"plan", step:1, item:id, saved:"plan_created_from_item"});
  }

  if (action === "item_analyze") {
    const id = trimField(form, "id", 80);
    const item = await scopedItem(db, owner, scope, id);
    const panel = {m5_panel:"item", id};
    if (!item) return fail("事项不存在。", {m5_panel:"items"});
    const model = trimField(form, "model", 120);
    const issue = modelIssue(modelRows, model);
    if (issue) return fail(issue, panel);
    if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", panel);
    const data = await currentData();
    const chosenModel = model || modelRows[0].model;
    const itemPayload = {id:item.id, item_type:item.item_type, title:item.title, summary:item.summary, object_label:item.object_label, actual_value:item.actual_value, target_value:item.target_value, trigger_rule:item.trigger_rule, rule_version:item.rule_version, observed_at:item.observed_at, period_start:item.period_start, period_end:item.period_end, attribution_maturity:item.attribution_maturity, fact_status:item.fact_status, evidence:parseJson(item.evidence_json, [])};
    const context = aiContext(data, {item:itemPayload});
    const prompt = buildItemPrompt(context, itemPayload);
    const started = Date.now();
    let result;
    try { result = await callModel({prompt, model:chosenModel, maxTokens:3600}); } catch (error) { result = {ok:false, error:error?.message || "模型调用异常。"}; }
    const latencyMs = Date.now() - started;
    const provider = result?.provider || "", modelId = result?.model || chosenModel;
    if (!result || !result.ok) {
      const message = result?.error || "模型调用失败，请稍后重试。";
      await recordAiRun(db, owner, scope, {reportType:"item_analysis", provider, modelId, status:"error", error:message, promptSummary:`P05 事项诊断：${item.title}`, input:{item_id:id}, latencyMs});
      return fail(`模型调用失败：${message}`, panel);
    }
    if (!isValidItemReport(result.data)) {
      const message = "模型返回内容缺少结构化事项诊断字段，未生成占位解释。";
      await recordAiRun(db, owner, scope, {reportType:"item_analysis", provider, modelId, status:"error", error:message, promptSummary:"P05 事项诊断结构校验失败", input:{item_id:id}, output:result.data || {}, latencyMs});
      return fail(message, panel);
    }
    const normalized = normalizeItemReport(result.data);
    const reportId = uid();
    await saveAiReport(db, owner, scope, {id:reportId, reportType:"item_analysis", itemId:id, keywordId:item.keyword_id || "", campaignId:item.campaign_id || "", searchTermId:item.search_term_id || "", periodStart:period.start, periodEnd:period.end, scopeVersion:latestScopeVersion(data), question:item.title, status:"success", provider, modelId, input:{item:itemPayload}, output:normalized, dataGaps:normalized.data_gaps, knowledge:{status:"P10 未接入"}});
    const directions = normalized.candidate_directions.length ? normalized.candidate_directions : parseJson(item.candidate_direction_json, []);
    await runDb(db, `UPDATE kw_optimization_items SET ai_report_id=?,ai_explanation=?,alternatives_json=?,ai_risk=?,candidate_direction_json=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,
      reportId, normalized.summary, JSON.stringify(normalized.alternatives), (normalized.risks || []).join("；").slice(0, 1000), JSON.stringify(directions), id, ...selfArgs(owner, scope));
    await addItemEvent(db, owner, id, "ai_analyzed", `AI 诊断完成（报告 ${reportId}）；AI 解释/风险/候选均需人工审核`);
    await recordAiRun(db, owner, scope, {reportType:"item_analysis", reportId, provider, modelId, status:"success", promptSummary:`P05 事项诊断：${item.title}`, input:{item_id:id}, output:normalized, latencyMs});
    return ok({...panel, saved:"item_analyzed"});
  }

  if (action === "review_add") {
    const planId = trimField(form, "plan_id", 80);
    const itemId = trimField(form, "item_id", 80);
    const keywordId = trimField(form, "keyword_id", 80);
    const plan = planId ? await oneRow(db, `SELECT * FROM kw_promo_plans WHERE id=? AND ${SCOPE_SQL}`, planId, ...selfArgs(owner, scope)) : null;
    if (planId && !plan) return fail("关联推广方案无效。", {m5_panel:"plan", pid:planId, step:6});
    const item = itemId ? await scopedItem(db, owner, scope, itemId) : null;
    if (itemId && !item) return fail("关联优化事项无效。", {m5_panel:"items"});
    const kw = keywordId ? await scopedKeyword(db, owner, scope, keywordId) : null;
    if (keywordId && !kw) return fail("关联关键词无效。", {m5_panel:"plan", pid:planId, step:6});
    const title = trimField(form, "title", 240);
    if (!title) return fail("复核标题必填。", {m5_panel:planId ? "plan" : itemId ? "item" : "keyword", pid:planId, id:itemId || keywordId, step:6});
    const reviewDate = trimField(form, "review_date", 10), ps = trimField(form, "period_start", 10), pe = trimField(form, "period_end", 10);
    if (!isDateStr(reviewDate)) return fail("复核日期必填且格式有效。", {m5_panel:planId ? "plan" : "item", pid:planId, id:itemId, step:6});
    if (ps && !isDateStr(ps) || pe && !isDateStr(pe) || (ps && pe && pe < ps)) return fail("复核周期日期无效（开始/结束需有效且结束不早于开始）。", {m5_panel:planId ? "plan" : "item", pid:planId, id:itemId, step:6});
    const conclusion = trimField(form, "conclusion", 1500);
    if (!conclusion) return fail("复核结论必填。", {m5_panel:planId ? "plan" : "item", pid:planId, id:itemId, step:6});
    const parseAfter = (name, label, integer = false) => ctx.parseNumberField(form.get(name), label, {min:0, integer});
    const ac = parseAfter("actual_cost", "实际广告花费"); if (!ac.ok) return fail(ac.error, {m5_panel:planId ? "plan" : "item", pid:planId, id:itemId, step:6});
    const ao = parseAfter("actual_orders", "实际归因订单", true); if (!ao.ok) return fail(ao.error, {m5_panel:planId ? "plan" : "item", pid:planId, id:itemId, step:6});
    const as = parseAfter("actual_sales", "实际广告销售额"); if (!as.ok) return fail(as.error, {m5_panel:planId ? "plan" : "item", pid:planId, id:itemId, step:6});
    const after = {actual_natural_rank:raw(form.get("actual_natural_rank"), 60), actual_cost:ac.value, actual_orders:ao.value, actual_sales:as.value};
    const before = plan ? {plan_name:plan.name, plan_version:plan.version, goal_natural_rank:plan.goal_natural_rank, goal_ad_rank:plan.goal_ad_rank, stage_goal:plan.stage_goal} : (kw ? {keyword:kw.keyword, target_natural_rank:kw.target_natural_rank, target_ad_rank:kw.target_ad_rank} : {});
    const knowledgeExp = raw(form.get("knowledge_experience"), 1200);
    const id = uid();
    let taskId = "";
    if (form.get("create_task") === "1") {
      const created = await createP05Task(db, owner, scope, product, customerName, {title:`[P05] 效果复核跟进：${title}`, instructions:`依据 W25 效果复核记录（${reviewDate}，周期 ${ps || "—"} 至 ${pe || "—"}）跟进：\n结论：${conclusion}\n下一步候选：${raw(form.get("next_candidate"), 600) || "—"}\n其他解释：${raw(form.get("confounds"), 800) || "—"}\n归因成熟度：${raw(form.get("attribution_maturity"), 60) || "待核实"}\n\nP10 未接入，知识经验仅为候选不自动写入。`, priority:2, plannedDay:todayIso(), analysis:{source:"P05", review_id:id, plan_id:planId || ""}});
      taskId = created.id;
    }
    await dbInsert(db, "kw_effect_reviews", {
      id, ...scopeCols(owner, scope), plan_id:planId || "", keyword_id:keywordId || plan?.primary_keyword_id || "", item_id:itemId || "", title, review_date:reviewDate,
      period_start:ps || plan?.start_date || "", period_end:pe || plan?.end_date || "", before_json:JSON.stringify(before), after_json:JSON.stringify(after),
      confounds:raw(form.get("confounds"), 800), attribution_maturity:raw(form.get("attribution_maturity"), 60) || "待核实", conclusion,
      next_candidate:raw(form.get("next_candidate"), 600), knowledge_candidate_json:JSON.stringify(knowledgeExp ? {experience:knowledgeExp, status:"pending_kb_review"} : {}),
      knowledge_status:knowledgeExp ? "pending_kb_review" : "none", source:"manual", task_id:taskId, created_by:"管理员"
    });
    if (itemId) await addItemEvent(db, owner, itemId, "review_recorded", `记录效果复核：${title}（${reviewDate}）`);
    if (planId) return ok({m5_panel:"plan", pid:planId, step:6, saved:"review_added"});
    if (itemId) return ok({m5_panel:"item", id:itemId, saved:"review_added"});
    return ok({m5_panel:"keyword", id:keywordId, ktab:"overview", saved:"review_added"});
  }

  return null;
}