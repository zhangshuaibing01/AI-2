import {
  SCOPE_SQL, selfArgs, allRows, oneRow, runDb, trimField, parseJson, isDateStr, daysInclusive,
  parseNumberField, activePromoPlans, keywordTarget, targetStatus, overviewMetrics, keywordMetrics,
  buildAiContext, loadKwData, latestScopeVersion, bumpScopeVersion,
  addKeywordHistory, createP05Task, recordAiRun, saveAiReport, fmtNum, inPeriod, productLabel
} from "./keywords_core.mjs";
import {
  normalizePlanScenarios, isValidPlanScenarios, buildPlanPrompt, renderPlanAnalysis, KW_AI_LABELS
} from "./keywords_ai.mjs";

const PLAN_STEPS = [[1,"1 目标与条件"],[2,"2 数据与知识"],[3,"3 周期投入与情景 W23"],[4,"4 选定候选方案"],[5,"5 具体方案与审核 W24"],[6,"6 达标维持"]];
const STAGE_GOAL_TO_STATUS = stage => /维持|稳定/.test(stage) ? "rank_maintain" : /测试|验证/.test(stage) ? "testing" : /重点|增长|冲|提升/.test(stage) ? "key_promotion" : "";

export function buildPlanPreview(data, period, keywordIds = []) {
  const ids = new Set(keywordIds);
  const overview = overviewMetrics(data, period);
  const keywords = (data.keywords || []).filter(kw => !kw.archived && (ids.size === 0 || ids.has(kw.id)));
  const targetIds = new Set((data.targets || []).filter(t => ids.size === 0 || ids.has(t.keyword_id)).map(t => t.id));
  const rankCount = (data.rankObs || []).filter(row => (ids.size === 0 || ids.has(row.keyword_id)) && inPeriod(row.observed_date, period)).length;
  const targetMetricCount = (data.dailyMetrics || []).filter(row => row.granularity === "target" && inPeriod(row.stat_date, period) && (ids.size === 0 || targetIds.has(row.target_id))).length;
  const campaignMetricCount = (data.dailyMetrics || []).filter(row => row.granularity === "campaign" && inPeriod(row.stat_date, period)).length;
  const placementCount = (data.placements || []).filter(row => row.period_end >= period.start && row.period_start <= period.end).length;
  const termCount = (data.searchTerms || []).filter(row => row.period_start >= period.start && row.period_end <= period.end).length;
  const opCount = (data.operations || []).filter(row => row.observed_at >= period.start && row.observed_at <= period.end + "T23:59:59Z").length;
  const gaps = [];
  if (!keywords.length) gaps.push("所选关键词尚未加入词库或已归档");
  if (!rankCount) gaps.push("所选周期无关键词排名观察，目标基线待补");
  if (!targetMetricCount) gaps.push("所选周期无投放级（target）广告报表，关键词花费/转化不可计算（不以活动级拆分冒充）");
  if (!campaignMetricCount) gaps.push("所选周期无活动级广告报表，无法计算整体广告花费/ACOS");
  if (!placementCount) gaps.push("无广告位置报表，位置效率待核实");
  if (!termCount) gaps.push("无搜索词报表，搜索词增量机会待核实");
  if (!data.activeGoal) gaps.push("P03 无生效阶段目标（不伪造）");
  if (!data.activePlan) gaps.push("P03 无生效运营方案（不伪造）");
  if (!data.marketScope) gaps.push("P04 尚未建立市场范围");
  gaps.push("P06 价格与利润数据尚未接入，利润/边际阈值只能使用本次计划约束或已核实规则");
  gaps.push("P07 库存与货件数据尚未接入，库存约束仅使用本次填写内容");
  gaps.push("P10 知识库尚未接入，仅引用已核实人工规则；无已核实规则时不得编造");
  return {
    period:{start:period.start, end:period.end, label:period.label}, scope_version:latestScopeVersion(data),
    data_availability:{
      keywords:keywords.length, rank_observations:rankCount, target_level_daily_rows:targetMetricCount,
      campaign_level_daily_rows:campaignMetricCount, placements:placementCount, search_terms:termCount, operations:opCount,
      product_daily_rows:(data.productDaily || []).filter(row => inPeriod(row.stat_date, period)).length,
      verified_rules:(data.rules || []).length, p03_active_goal:Boolean(data.activeGoal), p03_active_plan:Boolean(data.activePlan), p04_market:Boolean(data.marketScope)
    },
    keywords:keywords.map(kw => {
      const m = keywordMetrics(data, kw.id, period);
      const t = keywordTarget(kw, activePromoPlans(data));
      return {keyword:kw.keyword, promo_status:kw.promo_status, value:kw.value, target_natural_rank:t.natural, target_ad_rank:t.ad, metrics:m.hasData ? {cost:m.cost, clicks:m.clicks, orders:m.orders, sales:m.sales, acos:m.acos, roas:m.roas, row_count:m.rowCount, partial:m.partial} : {status:"missing_target_level_data"}};
    }),
    target_summary:overview.targetSummary,
    p03_goal:data.activeGoal ? {stage:data.activeGoal.stage, goal_type:data.activeGoal.goal_type, target_value:data.activeGoal.target_value, unit:data.activeGoal.unit, period:data.activeGoal.period_start + " ~ " + data.activeGoal.period_end} : null,
    p03_plan:data.activePlan ? {name:data.activePlan.name, version:data.activePlan.version, summary:data.activePlan.summary} : null,
    p04_market:data.marketScope ? {name:data.marketScope.name, category:data.marketScope.category_name || "", keywords:data.marketScope.keywords || "", competitor_count:data.marketCompetitors.length} : null,
    knowledge:{status:"P10 知识库未接入", verified_rules:(data.rules || []).map(r => ({name:r.name, rule_type:r.rule_type, value:parseJson(r.value_json, r.value_json), source:r.source, version:r.version}))},
    external_interfaces:"广告/排名/利润/库存外部接口未接入；广告结构与报表为人工核实录入。",
    gaps
  };
}

async function parsePlanInput({db, owner, scope, form, period, data, currentPlan = null}) {
  const primaryId = trimField(form, "primary_keyword_id", 80);
  const extraIds = form.getAll("extra_keyword_ids").map(v => String(v || "").trim()).filter(Boolean);
  const legacyIds = form.getAll("keyword_ids").map(v => String(v || "").trim()).filter(Boolean);
  let selectedIds = Array.from(new Set([primaryId, ...extraIds, ...legacyIds].filter(Boolean)));
  if (!selectedIds.length) return {ok:false, error:"请至少选择一个关键词。"};
  const activeKeywords = (data.keywords || []).filter(kw => !kw.archived);
  const kwRows = selectedIds.map(id => activeKeywords.find(kw => kw.id === id)).filter(Boolean);
  if (kwRows.length !== selectedIds.length) return {ok:false, error:"所选关键词不存在、已归档或不在当前授权范围。"};
  let primary = kwRows.find(kw => kw.id === primaryId);
  if (!primary) primary = kwRows[0];
  selectedIds = [primary.id, ...kwRows.map(kw => kw.id).filter(id => id !== primary.id)];
  const name = trimField(form, "name", 160);
  if (!name) return {ok:false, error:"计划名称不能为空。"};
  const stageGoal = trimField(form, "stage_goal", 80);
  if (!stageGoal) return {ok:false, error:"请填写阶段目标（例如：测试 / 重点推广 / 排名维持）。"};
  const goalNatural = parseNumberField(form.get("goal_natural_rank"), "自然排名目标", {required:true, min:1, max:200, integer:true});
  if (!goalNatural.ok) return {ok:false, error:goalNatural.error};
  const goalAd = parseNumberField(form.get("goal_ad_rank"), "广告排名目标", {min:1, max:200, integer:true});
  if (!goalAd.ok) return {ok:false, error:goalAd.error};
  const startDate = trimField(form, "start_date", 10), endDate = trimField(form, "end_date", 10);
  if (!isDateStr(startDate) || !isDateStr(endDate)) return {ok:false, error:"计划开始与结束日期不能为空且格式有效。"};
  if (endDate < startDate) return {ok:false, error:"计划结束日期不能早于开始日期。"};
  const cycleDays = daysInclusive(startDate, endDate);
  if (cycleDays > 366) return {ok:false, error:"推广计划周期不能超过 366 天。"};
  const budget = parseNumberField(form.get("total_budget"), "总预算", {required:true, min:0});
  if (!budget.ok) return {ok:false, error:budget.error};
  const currency = (trimField(form, "budget_currency", 3) || "USD").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return {ok:false, error:"预算币种需为 3 位大写字母。"};
  const budgetLevel = ["campaign","shared"].includes(form.get("budget_level")) ? form.get("budget_level") : "campaign";
  const minProfit = parseNumberField(form.get("min_profit"), "最低利润约束");
  if (!minProfit.ok) return {ok:false, error:minProfit.error};
  const campaignId = trimField(form, "campaign_id", 80);
  let campaign = null;
  if (campaignId) {
    campaign = await oneRow(db, `SELECT * FROM kw_campaigns WHERE id=? AND ${SCOPE_SQL}`, campaignId, ...selfArgs(owner, scope));
    if (!campaign) return {ok:false, error:"关联广告活动不存在或不在当前授权范围。"};
  }
  const planType = ["new_promotion","optimization","maintenance"].includes(form.get("plan_type")) ? form.get("plan_type") : (currentPlan?.plan_type || "new_promotion");
  const inventoryConstraint = trimField(form, "inventory_constraint", 500);
  const promoConstraint = trimField(form, "promo_constraint", 500);
  const userNotes = trimField(form, "user_notes", 1500);
  const dailyBudgetRef = Math.round((budget.value / cycleDays) * 100) / 100;
  const constraints = {inventory_constraint:inventoryConstraint, promo_constraint:promoConstraint, min_profit:minProfit.value, campaign_id:campaignId, budget_level:budgetLevel, user_notes:userNotes, keyword_ids:selectedIds};
  return {
    ok:true,
    values:{
      name, primary_keyword_id:primary.id, keyword_ids_json:JSON.stringify(selectedIds), plan_type:planType, stage_goal:stageGoal,
      goal_natural_rank:goalNatural.value, goal_ad_rank:goalAd.value, start_date:startDate, end_date:endDate, cycle_days:cycleDays,
      total_budget:budget.value, budget_currency:currency, budget_level:budgetLevel, daily_budget_ref:dailyBudgetRef,
      min_profit:minProfit.value, constraints_json:JSON.stringify(constraints), user_notes:userNotes
    },
    keywordIds:selectedIds, primary, campaign
  };
}

export async function handlePlanAction({db, owner, scope, product, customerName = "", form, callModel = null, modelRows = [], period, fail, ok}) {
  const action = String(form.get("action") || "").trim();
  const load = async () => loadKwData(db, owner, scope, period);
  const scopedPlan = async id => id ? await oneRow(db, `SELECT * FROM kw_promo_plans WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null;
  const addPlanReview = async (plan, actionName, opinion = "") => {
    await runDb(db, `INSERT INTO kw_promo_plan_reviews(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,plan_id,action,actor,opinion,plan_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      crypto.randomUUID(), ...selfArgs(owner, scope), plan.id, actionName, "管理员", String(opinion || "").slice(0, 1000), Number(plan.version || 1));
  };
  const modelErrorMessage = (rows, model) => {
    if (!rows.length) return "尚未配置已验证 AI 模型，请先在「AI 与集成」完成模型连接与验证。";
    if (model && !rows.some(r => r.model === model)) return "所选模型不在当前已验证模型列表中。";
    return "";
  };

  if (action === "plan_start") {
    const data = await load();
    const parsed = await parsePlanInput({db, owner, scope, form, period, data});
    if (!parsed.ok) return fail(parsed.error, {m5_panel:"plan", step:1});
    const active = (data.plans || []).find(p => p.status === "active" && p.primary_keyword_id === parsed.values.primary_keyword_id);
    const logicalId = active ? active.logical_id : crypto.randomUUID();
    const maxVer = (data.plans || []).filter(p => p.logical_id === logicalId).reduce((m, p) => Math.max(m, Number(p.version || 0)), 0);
    const version = maxVer + 1;
    const id = crypto.randomUUID();
    const preview = buildPlanPreview(data, period, parsed.keywordIds);
    const draftJson = {...parsed.values, base_plan_id:active?.id || "", keyword_ids:parsed.keywordIds};
    await runDb(db, `INSERT INTO kw_promo_plans(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,logical_id,version,plan_type,name,primary_keyword_id,keyword_ids_json,status,current_step,goal_natural_rank,goal_ad_rank,stage_goal,start_date,end_date,cycle_days,total_budget,budget_currency,budget_level,daily_budget_ref,min_profit,constraints_json,user_notes,base_plan_id,draft_json,data_preview_json,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, ...selfArgs(owner, scope), logicalId, version, parsed.values.plan_type, parsed.values.name, parsed.values.primary_keyword_id, parsed.values.keyword_ids_json,
      "draft", 2, parsed.values.goal_natural_rank, parsed.values.goal_ad_rank, parsed.values.stage_goal, parsed.values.start_date, parsed.values.end_date, parsed.values.cycle_days,
      parsed.values.total_budget, parsed.values.budget_currency, parsed.values.budget_level, parsed.values.daily_budget_ref, parsed.values.min_profit,
      parsed.values.constraints_json, parsed.values.user_notes, active?.id || "", JSON.stringify(draftJson), JSON.stringify(preview), "管理员");
    await addPlanReview({id, version}, "created", active ? `基于生效方案 v${active.version} 创建候选版本` : "新建推广计划草稿");
    return ok({m5_panel:"plan", pid:id, step:2, saved:"plan_created"});
  }

  if (action === "plan_update_start") {
    const id = trimField(form, "id", 80);
    const plan = await scopedPlan(id);
    if (!plan) return fail("推广计划不存在或不在当前授权范围。", {m5_panel:"plan", step:1});
    if (plan.status !== "draft") return fail("仅草稿方案可修改上游条件。", {m5_panel:"plan", pid:id, step:Math.max(2, Number(plan.current_step || 2))});
    const data = await load();
    const parsed = await parsePlanInput({db, owner, scope, form, period, data, currentPlan:plan});
    if (!parsed.ok) return fail(parsed.error, {m5_panel:"plan", pid:id, step:1});
    const preview = buildPlanPreview(data, period, parsed.keywordIds);
    await runDb(db, `UPDATE kw_promo_plans SET name=?,plan_type=?,primary_keyword_id=?,keyword_ids_json=?,current_step=2,goal_natural_rank=?,goal_ad_rank=?,stage_goal=?,start_date=?,end_date=?,cycle_days=?,total_budget=?,budget_currency=?,budget_level=?,daily_budget_ref=?,min_profit=?,constraints_json=?,user_notes=?,draft_json=?,data_preview_json=?,analysis_json='{}',scenarios_json='[]',recommended_scenario_key='',selected_scenario_key='',constraints_check_json='{}',updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,
      parsed.values.name, parsed.values.plan_type, parsed.values.primary_keyword_id, parsed.values.keyword_ids_json, parsed.values.goal_natural_rank, parsed.values.goal_ad_rank,
      parsed.values.stage_goal, parsed.values.start_date, parsed.values.end_date, parsed.values.cycle_days, parsed.values.total_budget, parsed.values.budget_currency,
      parsed.values.budget_level, parsed.values.daily_budget_ref, parsed.values.min_profit, parsed.values.constraints_json, parsed.values.user_notes,
      JSON.stringify({...parsed.values, base_plan_id:plan.base_plan_id, keyword_ids:parsed.keywordIds}), JSON.stringify(preview), id, ...selfArgs(owner, scope));
    await runDb(db, `DELETE FROM kw_promo_plan_items WHERE plan_id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
    await addPlanReview(plan, "updated", "修改目标/约束，旧推演与候选方案已清空，需重新校验与生成。");
    return ok({m5_panel:"plan", pid:id, step:2, saved:"plan_updated"});
  }

  if (action === "plan_analyze") {
    const id = trimField(form, "id", 80);
    const plan = await scopedPlan(id);
    if (!plan) return fail("推广计划不存在或不在当前授权范围。", {m5_panel:"plan", step:1});
    if (plan.status !== "draft") return fail("仅草稿方案可执行 AI 推演。", {m5_panel:"plan", pid:id, step:3});
    const model = trimField(form, "model", 120);
    const modelErr = modelErrorMessage(modelRows, model);
    if (modelErr) return fail(modelErr, {m5_panel:"plan", pid:id, step:2});
    if (typeof callModel !== "function") return fail("模型调用不可用，请稍后重试。", {m5_panel:"plan", pid:id, step:2});
    const data = await load();
    const preview = buildPlanPreview(data, period, parseJson(plan.keyword_ids_json, []));
    const planPayload = {name:plan.name, version:plan.version, plan_type:plan.plan_type, stage_goal:plan.stage_goal, goal_natural_rank:plan.goal_natural_rank, goal_ad_rank:plan.goal_ad_rank, start_date:plan.start_date, end_date:plan.end_date, cycle_days:plan.cycle_days, total_budget:plan.total_budget, budget_currency:plan.budget_currency, budget_level:plan.budget_level, daily_budget_ref:plan.daily_budget_ref, min_profit:plan.min_profit, constraints:parseJson(plan.constraints_json, {}), user_notes:plan.user_notes, base_plan_id:plan.base_plan_id};
    const context = buildAiContext(data, product, period, {plan:planPayload, plan_preview:preview});
    const prompt = buildPlanPrompt(context, planPayload, preview);
    const started = Date.now();
    const result = await callModel({prompt, model:model || undefined, maxTokens:3600});
    const latencyMs = Date.now() - started;
    const provider = result?.provider || "";
    const modelId = result?.model || model || "";
    if (!result?.ok) {
      const err = result?.error || "模型调用失败或响应无效。";
      await recordAiRun(db, owner, scope, {reportType:"plan_scenarios", planId:id, provider, modelId, status:"error", error:err, promptSummary:"推广方案多情景推演", input:{plan:planPayload, preview}, output:result?.data || {}, latencyMs});
      return fail(err, {m5_panel:"plan", pid:id, step:2});
    }
    const normalized = normalizePlanScenarios(result.data);
    if (!isValidPlanScenarios(result.data, normalized)) {
      const err = "模型返回缺少结构化推广候选方案（scenarios 为空或无效），未生成占位方案。";
      await recordAiRun(db, owner, scope, {reportType:"plan_scenarios", planId:id, provider, modelId, status:"error", error:err, promptSummary:"推广方案多情景推演", input:{plan:planPayload, preview}, output:result.data || {}, latencyMs});
      return fail(err, {m5_panel:"plan", pid:id, step:2});
    }
    const reportId = crypto.randomUUID();
    await saveAiReport(db, owner, scope, {id:reportId, reportType:"plan_scenarios", planId:id, keywordId:plan.primary_keyword_id, periodStart:period.start, periodEnd:period.end, scopeVersion:latestScopeVersion(data), question:"推广计划多情景推演", status:"success", provider, modelId, input:{plan:planPayload, preview}, output:normalized, dataGaps:normalized.data_gaps, knowledge:{status:"P10 未接入", verified_rules:data.rules?.length || 0}});
    await recordAiRun(db, owner, scope, {reportType:"plan_scenarios", reportId, planId:id, provider, modelId, status:"success", promptSummary:"推广方案多情景推演", input:{plan:planPayload, preview}, output:normalized, latencyMs});
    const stored = {...normalized, report_id:reportId};
    await runDb(db, `UPDATE kw_promo_plans SET analysis_json=?,scenarios_json=?,recommended_scenario_key=?,selected_scenario_key='',current_step=3,model_provider=?,model_id=?,constraints_check_json='{}',draft_json=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,
      JSON.stringify(stored), JSON.stringify(normalized.scenarios), normalized.recommended_key || "", provider, modelId, JSON.stringify({...planPayload, constraints:parseJson(plan.constraints_json, {})}), id, ...selfArgs(owner, scope));
    await addPlanReview(plan, "analyzed", `AI 多情景推演生成 ${normalized.scenarios.length} 个候选情景`);
    return ok({m5_panel:"plan", pid:id, step:3, saved:"plan_analyzed"});
  }

  if (action === "plan_select") {
    const id = trimField(form, "id", 80);
    const plan = await scopedPlan(id);
    if (!plan) return fail("推广计划不存在。", {m5_panel:"plan", step:1});
    if (plan.status !== "draft") return fail("仅草稿方案可选择候选情景。", {m5_panel:"plan", pid:id, step:5});
    const key = trimField(form, "scenario_key", 60);
    const scenarios = parseJson(plan.scenarios_json, []);
    if (!scenarios.some(s => s.key === key)) return fail("请选择一个有效的候选情景。", {m5_panel:"plan", pid:id, step:3});
    await runDb(db, `UPDATE kw_promo_plans SET selected_scenario_key=?,current_step=4,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, key, id, ...selfArgs(owner, scope));
    await addPlanReview(plan, "scenario_selected", `选定候选情景：${key}`);
    return ok({m5_panel:"plan", pid:id, step:4, saved:"plan_selected"});
  }

  if (action === "plan_build_items") {
    const id = trimField(form, "id", 80);
    const plan = await scopedPlan(id);
    if (!plan) return fail("推广计划不存在。", {m5_panel:"plan", step:1});
    if (plan.status !== "draft") return fail("仅草稿方案可生成具体方案项。", {m5_panel:"plan", pid:id, step:5});
    const scenarios = parseJson(plan.scenarios_json, []);
    const scenario = scenarios.find(s => s.key === plan.selected_scenario_key);
    if (!scenario) return fail("请先选择候选情景。", {m5_panel:"plan", pid:id, step:3});
    const data = await load();
    const activePlans = activePromoPlans(data);
    const primary = (data.keywords || []).find(kw => kw.id === plan.primary_keyword_id);
    if (!primary) return fail("方案主关键词不存在或已归档。", {m5_panel:"plan", pid:id, step:1});
    const t = keywordTarget(primary, activePlans);
    const campaign = plan.constraints_json ? (await oneRow(db, `SELECT * FROM kw_campaigns WHERE id=? AND ${SCOPE_SQL}`, parseJson(plan.constraints_json, {}).campaign_id || "", ...selfArgs(owner, scope))) : null;
    const reviewDefault = scenario.review_conditions?.length ? scenario.review_conditions.join("；") : `按计划结束日 ${plan.end_date} 复核排名、目标达成、花费与归因结果`;
    const riskText = scenario.risks?.length ? scenario.risks.join("；") : "";
    const conditionText = `前提：${scenario.assumptions?.join("；") || "无额外假设"}；约束检查：${scenario.constraints_check || "待人工复核"}`;
    const textNum = v => v === null || v === undefined || v === "" ? "" : (Number.isInteger(Number(v)) ? String(Number(v)) : String(v));
    const items = [];
    const addItem = (item) => items.push({...item, sort_order:items.length + 1});
    addItem({item_type:"goal", title:`关键词目标：${primary.keyword} 自然排名 Top ${plan.goal_natural_rank}`, object_type:"keyword", object_id:primary.id, object_label:primary.keyword, keyword_id:primary.id, field:"target_natural_rank", old_value:textNum(t.natural), new_value:String(plan.goal_natural_rank), unit:"名次", conditions:conditionText, expected_impact:scenario.expected_rank || "待验证", risk:riskText, prerequisites:"目标修改为内部候选版本，审核通过后才生效；不自动修改广告后台。", review_condition:reviewDefault, priority:"high"});
    if (plan.goal_ad_rank) addItem({item_type:"goal", title:`关键词广告排名目标：${primary.keyword} 广告排名 Top ${plan.goal_ad_rank}（需广告归因）`, object_type:"keyword", object_id:primary.id, object_label:primary.keyword, keyword_id:primary.id, field:"target_ad_rank", old_value:textNum(t.ad), new_value:String(plan.goal_ad_rank), unit:"名次", conditions:"广告排名必须来自已录入且归因明确的观察；未归因广告排名不作关键词归属。", expected_impact:"待验证", risk:riskText, prerequisites:"不把活动级数据拆分为关键词级。", review_condition:reviewDefault, priority:"medium"});
    const oldBudget = campaign ? textNum(campaign.budget_amount) : "";
    addItem({item_type:"campaign_budget", title:campaign ? `广告活动预算：${campaign.name} → ${plan.budget_currency} ${fmtNum(plan.total_budget)}` : `推广预算（新建/待绑定活动草案）：${plan.budget_currency} ${fmtNum(plan.total_budget)}`, object_type:"campaign", object_id:campaign?.id || "", object_label:campaign ? campaign.name : "新建/待绑定推广活动（内部草案）", keyword_id:primary.id, campaign_id:campaign?.id || "", field:"budget_amount", old_value:oldBudget, new_value:`${plan.total_budget}`, unit:plan.budget_currency, conditions:`预算层级：${plan.budget_level === "shared" ? "共享预算（仅活动层显示，不拆分冒充单词预算）" : "活动预算"}；周期 ${plan.cycle_days} 天，参考日均 ${fmtNum(plan.daily_budget_ref)} ${plan.budget_currency}。${conditionText}`, expected_impact:scenario.expected_sales_profit || "待验证", risk:`预算/利润为目标约束；${riskText || "利润与库存外部数据未接入，待人工核实"}`, prerequisites:"内部预算方案，不代表外部广告后台已修改；盈利约束仅在已提供数据范围内验证。", review_condition:reviewDefault, priority:"high"});
    addItem({item_type:"keyword_bid", title:"出价策略候选", object_type:"keyword", object_id:primary.id, object_label:primary.keyword, keyword_id:primary.id, field:"bid_strategy", old_value:"", new_value:scenario.bid_strategy || "待核实（按真实目标与人工审核）", unit:"", conditions:conditionText, expected_impact:scenario.expected_rank || "待验证", risk:riskText, prerequisites:"未接入外部广告接口，出价须人工在后台核实后另行执行。", review_condition:reviewDefault, priority:"medium"});
    addItem({item_type:"placement_adjustment", title:"广告位置策略候选", object_type:"campaign", object_id:campaign?.id || "", object_label:campaign?.name || "待绑定广告活动", keyword_id:primary.id, campaign_id:campaign?.id || "", field:"placement_strategy", old_value:"", new_value:scenario.placement_strategy || "待核实（按真实位置报表层级审核）", unit:"", conditions:"位置调整仅按实际录入的 campaign / ad_group / target 层级方案；不将活动级位置数据拆分冒充词级。", expected_impact:scenario.expected_rank || "待验证", risk:riskText, review_condition:reviewDefault, priority:"medium"});
    addItem({item_type:"match_type", title:"匹配方式策略候选", object_type:"keyword", object_id:primary.id, object_label:primary.keyword, keyword_id:primary.id, field:"match_strategy", old_value:"", new_value:scenario.match_strategy || "待核实（保持或按人工审核调整）", unit:"", conditions:conditionText, expected_impact:"待验证", risk:riskText, review_condition:reviewDefault, priority:"medium"});
    for (const task of scenario.tasks || []) addItem({item_type:"task", title:task.title || "推广执行任务", object_type:"keyword", object_id:primary.id, object_label:primary.keyword, keyword_id:primary.id, field:"task", old_value:"", new_value:task.description || task.title, unit:"", conditions:conditionText, expected_impact:"待验证", risk:riskText, prerequisites:"内部人工任务，不代表外部广告已执行。", review_condition:reviewDefault, priority:task.priority || "medium"});
    const verify = scenario.forecast?.verify_conditions?.length ? scenario.forecast.verify_conditions : scenario.review_conditions || [];
    addItem({item_type:"monitor", title:"情景预测验证与复核条件", object_type:"keyword", object_id:primary.id, object_label:primary.keyword, keyword_id:primary.id, field:"monitor", old_value:"", new_value:verify.join("；") || "按计划周期复核目标与花费", unit:"", conditions:`预测区间/幅度：${scenario.forecast?.range_text || "待验证"}；预测方向：${scenario.forecast?.direction || "不确定"}。预测是情景推演，非事实。`, expected_impact:"验证情景假设是否成立", risk:"若验证条件不成立，应停止调整并重新分析。", review_condition:reviewDefault, priority:"medium"});
    await runDb(db, `DELETE FROM kw_promo_plan_items WHERE plan_id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
    for (const item of items) {
      await runDb(db, `INSERT INTO kw_promo_plan_items(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,plan_id,keyword_id,campaign_id,target_id,item_type,title,object_type,object_id,object_label,field,old_value,new_value,unit,conditions,expected_impact,risk,prerequisites,review_condition,priority,sort_order,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        crypto.randomUUID(), ...selfArgs(owner, scope), id, item.keyword_id || "", item.campaign_id || "", item.target_id || "", item.item_type, item.title, item.object_type || "", item.object_id || "", item.object_label || "", item.field || "", item.old_value ?? "", item.new_value ?? "", item.unit || "", item.conditions || "", item.expected_impact || "", item.risk || "", item.prerequisites || "", item.review_condition || "", item.priority || "medium", item.sort_order, "active");
    }
    const check = {scenario_key:scenario.key, scenario_name:scenario.name, constraints_check:scenario.constraints_check || "", risks:scenario.risks || [], assumptions:scenario.assumptions || [], review_conditions:scenario.review_conditions || []};
    await runDb(db, `UPDATE kw_promo_plans SET current_step=5,constraints_check_json=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, JSON.stringify(check), id, ...selfArgs(owner, scope));
    await addPlanReview(plan, "items_built", `按情景 ${scenario.key} 生成 ${items.length} 项具体方案项`);
    return ok({m5_panel:"plan", pid:id, step:5, saved:"plan_items_built"});
  }

  if (action === "plan_submit") {
    const id = trimField(form, "id", 80);
    const plan = await scopedPlan(id);
    if (!plan) return fail("推广计划不存在。", {m5_panel:"plan", step:1});
    if (plan.status !== "draft") return fail("仅草稿方案可提交审核。", {m5_panel:"plan", pid:id, step:5});
    const itemCount = (await oneRow(db, `SELECT count(*) AS n FROM kw_promo_plan_items WHERE plan_id=? AND ${SCOPE_SQL} AND status='active'`, id, ...selfArgs(owner, scope)))?.n || 0;
    if (!itemCount) return fail("请先生成具体方案项后再提交审核。", {m5_panel:"plan", pid:id, step:4});
    const opinion = trimField(form, "opinion", 500) || "提交人工审核";
    await runDb(db, `UPDATE kw_promo_plans SET status='pending_review',submitted_at=unixepoch(),current_step=5,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
    await addPlanReview(plan, "submit", opinion);
    const now = new Date().toISOString().slice(0, 10);
    const existing = await oneRow(db, "SELECT id FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, `pending_review:${id}`);
    if (!existing) {
      const itemId = crypto.randomUUID();
      await runDb(db, `INSERT INTO kw_optimization_items(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,campaign_id,item_type,status,priority,title,summary,object_label,actual_value,target_value,trigger_rule,observed_at,period_start,period_end,evidence_json,plan_id,dedupe_key,source,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        itemId, ...selfArgs(owner, scope), plan.primary_keyword_id, parseJson(plan.constraints_json, {}).campaign_id || "", "pending_review", "review_pending", "high", `待审核推广方案 v${plan.version}：${plan.name}`, `方案处于待审核状态，未生效、不自动执行；审核通过后生成内部人工任务。`, plan.name, `待审核（v${plan.version}）`, `目标 Top ${plan.goal_natural_rank}`, "推广计划提交审核触发待审核事项", now, plan.start_date, plan.end_date, JSON.stringify([{plan_id:id, version:plan.version, submitted_at:now}]), id, `pending_review:${id}`, "plan_submit", "管理员");
      await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, itemId, "created", `方案 v${plan.version} 提交审核生成`, "管理员");
    }
    return ok({m5_panel:"plan", pid:id, step:5, saved:"plan_submitted"});
  }

  if (action === "plan_review") {
    const id = trimField(form, "id", 80);
    const plan = await scopedPlan(id);
    if (!plan) return fail("推广计划不存在。", {m5_panel:"plan", step:1});
    const decision = form.get("decision") === "reject" ? "reject" : "approve";
    const opinion = trimField(form, "opinion", 1000);
    if (plan.status !== "pending_review") return fail("仅待审核方案可执行审核（当前状态不可重复审核）。", {m5_panel:"plan", pid:id, step:5});
    if (decision === "reject") {
      if (!opinion) return fail("驳回时请填写审核意见。", {m5_panel:"plan", pid:id, step:5});
      await runDb(db, `UPDATE kw_promo_plans SET status='rejected',reviewed_by='管理员',reviewed_at=unixepoch(),review_opinion=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, opinion, id, ...selfArgs(owner, scope));
      await addPlanReview(plan, "reject", opinion);
      const pendingItem = await oneRow(db, "SELECT * FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, `pending_review:${id}`);
      if (pendingItem) {
        await runDb(db, "UPDATE kw_optimization_items SET status='resolved',resolution=?,resolved_at=unixepoch(),updated_at=unixepoch() WHERE id=?", `方案已驳回：${opinion}`, pendingItem.id);
        await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, pendingItem.id, "resolved", `方案被驳回：${opinion}`, "管理员");
      }
      return ok({m5_panel:"plan", pid:id, step:5, saved:"plan_rejected"});
    }
    // approve: 1) validate base version and active state
    const activeSameKw = await oneRow(db, `SELECT * FROM kw_promo_plans WHERE ${SCOPE_SQL} AND status='active' AND primary_keyword_id=? ORDER BY activated_at DESC LIMIT 1`, ...selfArgs(owner, scope), plan.primary_keyword_id);
    if (plan.base_plan_id) {
      if (!activeSameKw || activeSameKw.id !== plan.base_plan_id) return fail("基础生效版本已变化或当前生效状态不一致，请重新基于最新生效版本生成方案。", {m5_panel:"plan", pid:id, step:5});
    } else if (activeSameKw) {
      return fail("该关键词已有生效中的推广方案，请基于最新生效方案创建新版本。", {m5_panel:"plan", pid:id, step:5});
    }
    const items = await allRows(db, `SELECT * FROM kw_promo_plan_items WHERE plan_id=? AND ${SCOPE_SQL} AND status='active' ORDER BY sort_order, id`, id, ...selfArgs(owner, scope));
    if (!items.length) return fail("方案没有有效方案项，无法生效。", {m5_panel:"plan", pid:id, step:5});
    // 2) create 09 tasks and links idempotently BEFORE status transition; retry safe.
    try {
      for (const item of items) {
        const taskId = `kwp-${plan.id.replace(/-/g, "").slice(0, 12)}-${item.id.replace(/-/g, "").slice(0, 12)}`;
        const instructions = [
          `P05 推广方案 v${plan.version}：${plan.name}`,
          `方案类型：${KW_AI_LABELS.PLAN_TYPE_LABELS[plan.plan_type] || plan.plan_type}；状态：内部审核通过，待人工执行。`,
          `对象：${item.object_label || item.title}；字段：${item.field || item.item_type}`,
          `原值：${item.old_value || "未记录"} → 方案值：${item.new_value || "待核实"} ${item.unit || ""}`.trim(),
          `条件与口径：${item.conditions || "无"}`,
          `预期影响（预测，非事实）：${item.expected_impact || "待验证"}`,
          `风险/前提：${item.risk || "无"}；${item.prerequisites || ""}`,
          `复核条件：${item.review_condition || "按计划周期复核"}`,
          `周期：${plan.start_date} 至 ${plan.end_date}。`,
          "重要：这是内部已批准推广计划与人工待办；AI-2 未接入外部广告修改授权，不会自动修改 Amazon 广告后台、预算或出价。请人工核实后在外部后台操作，并回到 P05 记录实际操作与效果（实际与计划分开）。"
        ].join("\n");
        await createP05Task(db, owner, scope, product, customerName, {
          id:taskId, title:`[P05] ${item.title}`, instructions,
          priority:item.priority === "high" ? 1 : item.priority === "low" ? 3 : 2, plannedDay:plan.start_date,
          analysis:{source:"P05", plan_id:plan.id, plan_version:plan.version, item_id:item.id, item_type:item.item_type, keyword_id:item.keyword_id || "", campaign_id:item.campaign_id || ""}
        });
        const existingLink = await oneRow(db, "SELECT * FROM kw_plan_task_links WHERE plan_id=? AND item_id=? AND task_id=?", plan.id, item.id, taskId);
        if (existingLink) await runDb(db, "UPDATE kw_plan_task_links SET status='active', relation='execute' WHERE plan_id=? AND item_id=? AND task_id=?", plan.id, item.id, taskId);
        else await runDb(db, "INSERT INTO kw_plan_task_links(owner_id,plan_id,item_id,task_id,relation,status) VALUES(?,?,?,?,?,?)", owner, plan.id, item.id, taskId, "execute", "active");
      }
    } catch (error) {
      return fail(`方案生效时创建任务失败，方案仍保持待审核，可直接重试（任务创建幂等）：${String(error.message || error).slice(0, 160)}`, {m5_panel:"plan", pid:id, step:5});
    }
    // 3) archive previous active version (linked/primary keyword), supersede its items and links, keep tasks history
    if (activeSameKw) {
      await runDb(db, `UPDATE kw_promo_plans SET status='archived',archived_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, activeSameKw.id, ...selfArgs(owner, scope));
      await runDb(db, `UPDATE kw_promo_plan_items SET status='superseded',updated_at=unixepoch() WHERE plan_id=? AND ${SCOPE_SQL}`, activeSameKw.id, ...selfArgs(owner, scope));
      await runDb(db, "UPDATE kw_plan_task_links SET status='superseded' WHERE plan_id=? AND status='active'", activeSameKw.id);
      await addPlanReview(activeSameKw, "archived", `由方案 v${plan.version} 生效替代；历史与已完成任务保留，未来任务链接标记 superseded。`);
    }
    await runDb(db, `UPDATE kw_promo_plans SET status='active',current_step=6,reviewed_by='管理员',reviewed_at=unixepoch(),review_opinion=?,activated_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, opinion || "审核通过", id, ...selfArgs(owner, scope));
    // 4) apply internal keyword target/status updates (not external ad changes)
    const primary = await oneRow(db, `SELECT * FROM kw_keywords WHERE id=? AND ${SCOPE_SQL}`, plan.primary_keyword_id, ...selfArgs(owner, scope));
    if (primary) {
      const oldNatural = primary.target_natural_rank ?? "", oldAd = primary.target_ad_rank ?? "";
      const newStatus = STAGE_GOAL_TO_STATUS(plan.stage_goal) || primary.promo_status;
      await runDb(db, `UPDATE kw_keywords SET target_natural_rank=?,target_ad_rank=COALESCE(?,target_ad_rank),promo_status=?,promo_start_date=?,promo_end_date=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,
        plan.goal_natural_rank, plan.goal_ad_rank, newStatus, plan.start_date, plan.end_date, primary.id, ...selfArgs(owner, scope));
      await addKeywordHistory(db, owner, scope, primary.id, "plan_activated", "target_and_status", `自然目标 ${oldNatural || "未设"} / 广告目标 ${oldAd || "未设"} / 状态 ${primary.promo_status}`, `自然目标 ${plan.goal_natural_rank} / 广告目标 ${plan.goal_ad_rank ?? "未设"} / 状态 ${newStatus}`, `推广方案 v${plan.version} 审核通过生效`);
    }
    await addPlanReview(plan, "approve", opinion || "审核通过并生效（内部计划）");
    // 5) update pending review item + generate effect review item
    const pendingItem = await oneRow(db, "SELECT * FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, `pending_review:${id}`);
    if (pendingItem) {
      await runDb(db, "UPDATE kw_optimization_items SET status='resolved',resolution=?,resolved_at=unixepoch(),updated_at=unixepoch() WHERE id=?", "方案审核通过并生效，已生成内部人工任务；不代表外部广告已修改。", pendingItem.id);
      await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, pendingItem.id, "resolved", "方案审核通过生成任务", "管理员");
    }
    const effectKey = `effect_review:${id}`;
    if (!(await oneRow(db, "SELECT id FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, effectKey))) {
      const effectItemId = crypto.randomUUID();
      await runDb(db, `INSERT INTO kw_optimization_items(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,campaign_id,item_type,status,priority,title,summary,object_label,actual_value,target_value,trigger_rule,observed_at,period_start,period_end,evidence_json,plan_id,review_condition,dedupe_key,source,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        effectItemId, ...selfArgs(owner, scope), plan.primary_keyword_id, parseJson(plan.constraints_json, {}).campaign_id || "", "effect_review", "open", "medium", `到期效果复核：${plan.name}（v${plan.version}）`, "计划周期结束后核验排名、目标达成、广告效率与其它解释；结果可形成知识经验候选，但 P10 未接入不会自动写入。", plan.name, "待复核", `计划目标 Top ${plan.goal_natural_rank}；周期 ${plan.start_date} 至 ${plan.end_date}`, "方案生效后按计划结束日生成到期复核事项", plan.end_date, plan.start_date, plan.end_date, JSON.stringify([{plan_id:id, activated_version:plan.version}]), id, `计划结束日 ${plan.end_date} 复核实际排名/花费/订单与归因成熟度`, effectKey, "plan_activation", "管理员");
      await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", crypto.randomUUID(), owner, effectItemId, "created", `方案 v${plan.version} 生效生成到期复核`, "管理员");
    }
    await bumpScopeVersion(db, owner, scope, "plan_activated", `推广方案 v${plan.version} 生效：${plan.name}`);
    return ok({m5_panel:"plan", pid:id, step:6, saved:"plan_approved"});
  }
  return fail("未知推广计划操作。", {m5_panel:"plan", step:1});
}

function modelOptions(modelRows, selected = "") {
  if (!modelRows.length) return `<option value="">尚未配置已验证模型</option>`;
  return modelRows.map(row => `<option value="${String(row.model || "").replace(/"/g, "&quot;")}"${row.model === selected ? " selected" : ""}>${String(row.provider || "")} · ${String(row.model || "")}</option>`).join("");
}
function inputValue(plan, key) { return plan?.[key] ?? ""; }

export function renderPlanOverlay({url, data, product, period, esc, fmtTime, href, closeHref, formAction = "/products/keywords-ads", modelRows = [], planId = "", error = "", savedText = ""}) {
  const e = esc;
  const q = name => url.searchParams.get(name) || "";
  const plan = planId ? (data.plans || []).find(p => p.id === planId) : null;
  const fromId = q("from");
  const fromPlan = fromId ? (data.plans || []).find(p => p.id === fromId) : null;
  const prefill = plan || fromPlan || null;
  let step = Number(q("step") || 0);
  if (![1,2,3,4,5,6].includes(step)) step = plan ? Math.min(6, Math.max(1, Number(plan.current_step || 1))) : 1;
  if (!plan && step !== 1) step = 1;
  const hidden = Object.entries((({period_mode, ps, pe, month}) => ({period_mode, ps, pe, month}))(period.mode === "custom" ? {period_mode:"custom", ps:period.start, pe:period.end} : {period_mode:"month", month:period.month})).filter(([,v]) => v !== undefined && v !== "").map(([k,v]) => `<input type="hidden" name="${k}" value="${e(v)}">`).join("");
  const title = step === 1 && !plan ? "W22 新建推广计划" : `W22 推广计划${plan ? `：${e(plan.name)} v${e(plan.version)}` : ""}`;
  const tabs = plan ? `<nav class="drawer-tabs" aria-label="推广计划步骤">${PLAN_STEPS.map(([n, label]) => `<a href="${e(href({m5_panel:"plan", pid:plan.id, step:n}, "#m5-drawer"))}"${step === n ? ' aria-current="page"' : ""}>${e(label)}</a>`).join("")}</nav>` : "";
  const summaryLine = plan ? `<div class="m5-plan-summary"><span><strong>状态：</strong><span class="status-tag ${plan.status === "active" ? "ok" : plan.status === "pending_review" ? "warn" : "small"}">${e(KW_AI_LABELS.PLAN_STATUS_LABELS[plan.status] || plan.status)}</span></span><span><strong>版本：</strong>v${e(plan.version)} · ${e(KW_AI_LABELS.PLAN_TYPE_LABELS[plan.plan_type] || plan.plan_type)}</span><span><strong>周期：</strong>${e(plan.start_date)} 至 ${e(plan.end_date)}（${e(plan.cycle_days)} 天）</span><span><strong>目标：</strong>自然 Top ${e(plan.goal_natural_rank)}${plan.goal_ad_rank ? ` / 广告 Top ${plan.goal_ad_rank}` : ""}</span><span><strong>预算：</strong>${e(plan.budget_currency)} ${e(fmtNum(plan.total_budget))}（${plan.budget_level === "shared" ? "共享预算" : "活动预算"}，参考日均 ${e(fmtNum(plan.daily_budget_ref))}）</span></div>` : "";
  const preview = parseJson(plan?.data_preview_json, null);
  const activeKeywords = (data.keywords || []).filter(kw => !kw.archived);
  const keywordChecks = (selectedIds = []) => activeKeywords.length ? activeKeywords.map(kw => `<label class="m5-check"><input type="checkbox" name="extra_keyword_ids" value="${e(kw.id)}"${selectedIds.includes(kw.id) ? " checked" : ""}> ${e(kw.keyword)}（${e(KW_AI_LABELS.VALUE_LABELS[kw.value] || kw.value)} / ${e(kw.promo_status)}）</label>`).join("") : `<p class="muted">当前词库为空，请先关闭窗口到 W10 添加关键词。</p>`;
  const primaryOptions = (selected) => `<option value="">请选择主关键词</option>${activeKeywords.map(kw => `<option value="${e(kw.id)}"${selected === kw.id ? " selected" : ""}>${e(kw.keyword)}</option>`).join("")}`;
  const campaigns = data.campaigns || [];
  let body = "";
  if (step === 1) {
    const editPlan = plan && plan.status === "draft";
    const itemId = q("item");
    const fromItem = itemId ? (data.items || []).find(it => it.id === itemId) : null;
    const selectedIds = prefill ? (parseJson(prefill.keyword_ids_json, []) || []) : (fromItem?.keyword_id ? [fromItem.keyword_id] : []);
    const constraints = prefill ? parseJson(prefill.constraints_json, {}) : {};
    const action = editPlan ? "plan_update_start" : "plan_start";
    const val = (key, fallback = "") => prefill?.[key] ?? fallback;
    body = `<form method="post" action="${e(formAction)}" class="m5-form">
      ${hidden}<input type="hidden" name="action" value="${action}">${editPlan ? `<input type="hidden" name="id" value="${e(plan.id)}">` : ""}
      <div class="m5-ai-callout"><strong>${fromPlan ? `基于生效方案 v${e(fromPlan.version)} 创建新候选版本` : editPlan ? "编辑草稿目标与条件（保存后需重新推演验证）" : fromItem ? `来自优化事项：“${e(fromItem.title)}”` : "新建推广计划（单词或组合）"}</strong>
      ${fromItem ? `<p>事项事实：${e(fromItem.actual_value || "—")} → 目标/比较：${e(fromItem.target_value || "—")}；候选方向：${e(parseJson(fromItem.candidate_direction_json, []).join("；") || "—")}</p>` : ""}
      <p class="field-note">当前内部推广方案与 P03 方案版本、09 人工任务、实际操作记录分开衔接；审核通过只生效内部方案与任务，不自动修改 Amazon 广告后台。外部执行需人工另行授权操作并回到 W09 记录实际变更。</p></div>
      <div class="form-grid">
        <label>计划名称（必填）<input name="name" maxlength="160" required value="${e(val("name", fromPlan ? `${fromPlan.name}（优化候选）` : fromItem ? `优化候选：${fromItem.title}` : ""))}" placeholder="例如：核心词测试推广 v1"></label>
        <label>方案类型<select name="plan_type">${Object.entries(KW_AI_LABELS.PLAN_TYPE_LABELS).map(([k,v]) => `<option value="${k}"${val("plan_type", fromPlan || fromItem ? "optimization" : "new_promotion") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
        <label>阶段目标（必填）<input name="stage_goal" maxlength="80" required value="${e(val("stage_goal", "测试推广"))}" placeholder="测试推广 / 重点推广 / 排名维持"></label>
        <label>主关键词（必填）<select name="primary_keyword_id" required>${primaryOptions(val("primary_keyword_id", fromPlan?.primary_keyword_id || fromItem?.keyword_id || ""))}</select></label>
        <label>自然排名目标 Top（必填正整数）<input type="number" name="goal_natural_rank" min="1" max="200" step="1" required value="${e(val("goal_natural_rank", fromPlan?.goal_natural_rank ?? 30))}"></label>
        <label>广告排名目标 Top（可选，需明确归因）<input type="number" name="goal_ad_rank" min="1" max="200" step="1" value="${e(val("goal_ad_rank", fromPlan?.goal_ad_rank ?? ""))}"></label>
        <label>开始日期（UTC）<input type="date" name="start_date" required value="${e(val("start_date", new Date().toISOString().slice(0,10)))}"></label>
        <label>结束日期（UTC）<input type="date" name="end_date" required value="${e(val("end_date", new Date(Date.now() + 14 * 86400000).toISOString().slice(0,10)))}"></label>
        <label>总预算（必填，非负）<input type="number" name="total_budget" min="0" step="0.01" required value="${e(val("total_budget", fromPlan?.total_budget ?? 210))}"></label>
        <label>预算币种<input name="budget_currency" maxlength="3" required value="${e(val("budget_currency", "USD"))}"></label>
        <label>预算层级<select name="budget_level"><option value="campaign"${val("budget_level", "campaign") === "campaign" ? " selected" : ""}>活动预算（单活动）</option><option value="shared"${val("budget_level", "") === "shared" ? " selected" : ""}>共享预算（不拆分冒充单词）</option></select></label>
        <label>最低利润约束（可选，数值，P06 未接入时仅作用户约束）<input type="number" name="min_profit" step="0.01" value="${e(val("min_profit", ""))}"></label>
        <label>绑定已有广告活动（可选）<select name="campaign_id"><option value="">新建/不绑定现有活动</option>${campaigns.map(c => `<option value="${e(c.id)}"${String(constraints.campaign_id || "") === c.id ? " selected" : ""}>${e(c.name)}（${e(c.external_id)}）</option>`).join("")}</select></label>
        <label>库存约束（P07 未接入，仅使用填写内容）<input name="inventory_constraint" maxlength="500" value="${e(constraints.inventory_constraint || "")}" placeholder="例如：可售天数不足时先小预算测试"></label>
        <label>促销/价格约束<input name="promo_constraint" maxlength="500" value="${e(constraints.promo_constraint || "")}" placeholder="例如：不参与降价促销，仅测试广告"></label>
      </div>
      <label>计划目标与策略前提（可选）<textarea name="user_notes" rows="2" maxlength="1500">${e(val("user_notes", ""))}</textarea></label>
      <fieldset class="m5-fieldset"><legend>组合关键词（主关键词已自动纳入，可勾选其他词）</legend><div class="m5-check-grid">${keywordChecks(selectedIds)}</div></fieldset>
      <div class="dialog-actions"><button class="primary" type="submit">${editPlan ? "保存修改并重新校验数据" : (fromPlan ? "创建新候选版本（W22 第 2 步）" : "保存草稿并校验数据（W22 第 2 步）")}</button><a href="${e(closeHref)}">取消</a></div>
    </form>`;
  } else if (!plan) {
    body = `<div class="empty-state"><strong>未找到推广计划</strong><p>请从第 1 步新建推广计划。</p><a class="button-link" href="${e(href({m5_panel:"plan", step:1}, "#m5-drawer"))}">新建推广计划 W22</a></div>`;
  } else if (step === 2) {
    const pv = preview || buildPlanPreview(data, period, parseJson(plan.keyword_ids_json, []));
    const avail = pv.data_availability || {};
    body = `${summaryLine}
      <div class="m5-ai-callout"><strong>第 2 步：数据与知识前置校验</strong><p>实际对象：${e(productLabel(product || data.product || {}))} · ASIN ${e(plan.asin)} / SKU ${e(plan.sku)}；周期 ${e(period.start)} 至 ${e(period.end)}（UTC）。系统仅提供已录入且可追溯的数据，缺失项列为缺口，不伪造。</p></div>
      <div class="m5-two-col">
        <section class="m5-box"><h3>真实数据可用性清单</h3><ul class="m5-list">
          <li>有效关键词：<strong>${e(avail.keywords)}</strong> 个</li>
          <li>所选周期关键词排名观察：<strong>${e(avail.rank_observations)}</strong> 条（自然/广告分别区分未上榜、未观测、缺失）</li>
          <li>投放级（target）广告报表行：<strong>${e(avail.target_level_daily_rows)}</strong>（关键词监控唯一汇总层级）</li>
          <li>活动级广告报表行：<strong>${e(avail.campaign_level_daily_rows)}</strong>（产品整体花费/ACOS 唯一汇总层级，与投放级不重复相加）</li>
          <li>广告位置报表：<strong>${e(avail.placements)}</strong> 条（只按录入粒度展示，不跨层拆分）</li>
          <li>搜索词报表：<strong>${e(avail.search_terms)}</strong> 条（不重复加总进关键词花费）</li>
          <li>实际操作记录：<strong>${e(avail.operations)}</strong> 条</li>
          <li>P03 生效阶段目标：${avail.p03_active_goal ? "有" : "无（不伪造）"}；P03 生效方案：${avail.p03_active_plan ? "有" : "无（不伪造）"}；P04 市场范围：${avail.p04_market ? "有" : "无"}</li>
          <li>P10 知识库未接入；已核实人工规则：<strong>${e(avail.verified_rules)}</strong> 条；P06 利润与 P07 库存未接入；外部广告/排名接口未接入。</li>
        </ul></section>
        <section class="m5-box"><h3>数据缺口与边界</h3>${(pv.gaps || []).length ? `<ul class="m5-list">${pv.gaps.map(g => `<li>${e(g)}</li>`).join("")}</ul>` : "<p>无额外缺口</p>"}<p class="field-note">即使存在缺口也可生成“待验证小步测试”候选，但模型不会虚构精确利润/销量或声称约束已验证。</p></section>
      </div>
      ${plan.status === "draft" ? `<form method="post" action="${e(formAction)}" class="m5-form m5-step-form">${hidden}<input type="hidden" name="action" value="plan_analyze"><input type="hidden" name="id" value="${e(plan.id)}">
        <h3>AI 多情景推演（W23）</h3>
        <p class="field-note">选择已验证模型，基于真实数据、约束与规则生成 2–3 个可比较候选情景；调用失败会记录审计且不会伪造候选。</p>
        <div class="form-grid"><label>已验证模型<select name="model" required>${modelOptions(modelRows)}</select></label></div>
        <div class="m5-actions"><button class="primary" type="submit">生成候选情景（进入第 3 步）</button><a href="${e(href({m5_panel:"plan", pid:plan.id, step:1}, "#m5-drawer"))}">返回修改目标/约束</a></div>
      </form>
      ${parseJson(plan.scenarios_json, []).length ? `<p class="field-note">已有候选推演，可直接 <a href="${e(href({m5_panel:"plan", pid:plan.id, step:3}, "#m5-drawer"))}">进入第 3 步查看候选方案</a>，或修改条件后重新推演。</p>` : ""}` : `<p><a class="button-link" href="${e(href({m5_panel:"plan", pid:plan.id, step:3}, "#m5-drawer"))}">进入第 3 步</a></p>`}`;
  } else if (step === 3) {
    const analysis = parseJson(plan.analysis_json, {});
    const scenarios = parseJson(plan.scenarios_json, []);
    const recommended = plan.recommended_scenario_key || analysis.recommended_key || "";
    body = `${summaryLine}
      ${scenarios.length ? `${renderPlanAnalysis(analysis, e)}
        <form method="post" action="${e(formAction)}" class="m5-form m5-step-form">${hidden}<input type="hidden" name="action" value="plan_select"><input type="hidden" name="id" value="${e(plan.id)}">
          <fieldset class="m5-fieldset"><legend>选择要进入具体方案的候选情景（人工确认）</legend>
            ${scenarios.map(s => `<label class="m5-check"><input type="radio" name="scenario_key" value="${e(s.key)}"${s.key === (plan.selected_scenario_key || recommended || scenarios[0].key) ? " checked" : ""}> <strong>${e(s.name)}</strong>${s.key === recommended ? ' <span class="status-tag ok small">AI 推荐</span>' : ""}<small>${e(s.description || "")}</small></label>`).join("")}
          </fieldset>
          <div class="m5-actions"><button class="primary" type="submit">选定候选方案并继续</button><a href="${e(href({m5_panel:"plan", pid:plan.id, step:2}, "#m5-drawer"))}">返回数据/重跑推演</a><a href="${e(href({m5_panel:"plan", pid:plan.id, step:1}, "#m5-drawer"))}">修改目标/约束（需重新推演）</a></div>
        </form>` : `<div class="empty-state"><p>尚无候选情景推演结果。</p><a class="button-link" href="${e(href({m5_panel:"plan", pid:plan.id, step:2}, "#m5-drawer"))}">前往第 2 步发起 AI 推演</a></div>`}`;
  } else if (step === 4) {
    const scenarios = parseJson(plan.scenarios_json, []);
    const selected = scenarios.find(s => s.key === plan.selected_scenario_key);
    body = `${summaryLine}
      ${selected ? `<section class="m5-box"><h3>已选候选情景：${e(selected.name)}</h3><p>${e(selected.description || "")}</p>
        <ul class="m5-list"><li>周期：${e(selected.cycle_days ?? plan.cycle_days)} 天；总预算：${e(selected.budget_total == null ? "待核实" : selected.budget_total + " " + selected.budget_currency)}；参考日均：${e(selected.daily_budget_ref == null ? "待核实" : selected.daily_budget_ref + " " + selected.budget_currency)}</li>
        <li>出价策略：${e(selected.bid_strategy || "待核实")}</li><li>位置策略：${e(selected.placement_strategy || "待核实")}</li><li>匹配策略：${e(selected.match_strategy || "待核实")}</li>
        <li>预期排名：${e(selected.expected_rank || "待验证")}；预期销售/利润：${e(selected.expected_sales_profit || "待验证（非承诺）")}</li><li>风险：${e(selected.risks?.join("；") || "无")}</li><li>假设：${e(selected.assumptions?.join("；") || "无")}</li></ul>
        <p class="field-note">下一步将把该情景转换为具体可审核方案项（目标、预算、出价、位置、匹配、任务与复核条件），并显示旧值 → 新值。</p>
        ${plan.status === "draft" ? `<form method="post" action="${e(formAction)}" class="m5-step-form">${hidden}<input type="hidden" name="action" value="plan_build_items"><input type="hidden" name="id" value="${e(plan.id)}"><div class="m5-actions"><button class="primary" type="submit">生成具体方案与审核清单（第 5 步）</button><a href="${e(href({m5_panel:"plan", pid:plan.id, step:3}, "#m5-drawer"))}">更换候选情景</a></div></form>` : ""}
      </section>` : `<div class="empty-state"><p>尚未选定候选情景。</p><a class="button-link" href="${e(href({m5_panel:"plan", pid:plan.id, step:3}, "#m5-drawer"))}">返回第 3 步选择</a></div>`}`;
  } else if (step === 5) {
    const items = (data.planItems || []).filter(item => item.plan_id === plan.id).sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
    const reviews = (data.planReviews || []).filter(r => r.plan_id === plan.id);
    const checks = parseJson(plan.constraints_check_json, {});
    const basePlan = plan.base_plan_id ? (data.plans || []).find(p => p.id === plan.base_plan_id) : null;
    body = `${summaryLine}
      <p class="field-note">基础生效版本：${basePlan ? `v${e(basePlan.version)} ${e(basePlan.name)}（${e(KW_AI_LABELS.PLAN_STATUS_LABELS[basePlan.status] || basePlan.status)}）` : "无（新建推广方案）"} · 审核前不会覆盖当前生效方案；提交与审核意见均留痕。</p>
      ${checks.scenario_key ? `<div class="m5-ai-callout"><strong>情景：</strong>${e(checks.scenario_name || checks.scenario_key)} · 约束检查：${e(checks.constraints_check || "待人工复核")}<br><strong>风险：</strong>${e((checks.risks || []).join("；") || "无")}<br><strong>假设：</strong>${e((checks.assumptions || []).join("；") || "无")}</div>` : ""}
      <h3>具体方案项（旧值 → 新值，共 ${items.length} 项）</h3>
      ${items.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>类型/对象</th><th>字段与旧→新</th><th>条件/依据</th><th>预期影响（预测）</th><th>风险/前提/复核</th></tr></thead><tbody>
        ${items.map(item => `<tr><td><strong>${e(item.title)}</strong><small>${e(item.item_type)} · ${e(item.object_type)} ${e(item.object_label)}</small></td>
          <td>${e(item.field)}<br><span class="m5-diff">${e(item.old_value || "未记录")} → ${e(item.new_value || "待核实")} ${e(item.unit || "")}</span></td>
          <td>${e(item.conditions || "—")}</td><td>${e(item.expected_impact || "待验证")}</td><td>${e(item.risk || "—")}<small>前提：${e(item.prerequisites || "—")}</small><small>复核：${e(item.review_condition || "—")}</small></td></tr>`).join("")}
      </tbody></table></div>` : `<p class="empty-state">尚未生成具体方案项。<a href="${e(href({m5_panel:"plan", pid:plan.id, step:4}, "#m5-drawer"))}">返回第 4 步生成</a></p>`}
      ${plan.status === "draft" ? `<form method="post" action="${e(formAction)}" class="m5-form m5-step-form">${hidden}<input type="hidden" name="action" value="plan_submit"><input type="hidden" name="id" value="${e(plan.id)}"><label>提交说明（可选）<textarea name="opinion" rows="2" maxlength="500"></textarea></label><div class="m5-actions"><button class="primary" type="submit">提交审核 W24</button><a href="${e(href({m5_panel:"plan", pid:plan.id, step:4}, "#m5-drawer"))}">返回候选情景</a></div></form>` : ""}
      ${plan.status === "pending_review" ? `<div class="m5-review-box"><h3>W24 方案审核</h3><p class="field-note">人工审核通过后：内部方案生效、新版本替换旧生效版本、为方案项生成 09 人工任务；未受影响任务保留，重复审核/重试幂等；外部广告不会自动修改。</p>
        <form method="post" action="${e(formAction)}" class="m5-form m5-step-form">${hidden}<input type="hidden" name="action" value="plan_review"><input type="hidden" name="id" value="${e(plan.id)}"><input type="hidden" name="decision" value="approve"><label>审核意见（可选）<textarea name="opinion" rows="2" maxlength="1000">审核通过，按内部计划生成人工任务；外部执行需另行核实操作。</textarea></label><button class="primary" type="submit">审核通过并生效（内部计划）</button></form>
        <form method="post" action="${e(formAction)}" class="m5-form m5-step-form">${hidden}<input type="hidden" name="action" value="plan_review"><input type="hidden" name="id" value="${e(plan.id)}"><input type="hidden" name="decision" value="reject"><label>驳回原因（驳回必填）<textarea name="opinion" rows="2" maxlength="1000" required></textarea></label><button type="submit">驳回方案</button></form>
      </div>` : ""}
      ${plan.status === "active" ? `<p class="alert ok">方案已审核通过并生效（内部计划 + 人工任务）。<a href="${e(href({m5_panel:"plan", pid:plan.id, step:6}, "#m5-drawer"))}">进入第 6 步达标维持</a></p>` : ""}
      ${plan.status === "rejected" ? `<p class="alert error">方案已驳回：${e(plan.review_opinion || "未填写意见")}。当前生效方案未被覆盖，可修改后重新创建候选。</p>` : ""}
      ${reviews.length ? `<h3>审核与操作记录</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>时间</th><th>动作</th><th>版本</th><th>说明</th></tr></thead><tbody>${reviews.map(r => `<tr><td>${e(fmtTime(r.created_at))}</td><td>${e(r.action)}</td><td>v${e(r.plan_version)}</td><td>${e(r.opinion || "—")}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  } else {
    const items = (data.planItems || []).filter(item => item.plan_id === plan.id && item.status === "active");
    const links = (data.planLinks || []).filter(l => l.plan_id === plan.id && l.status === "active");
    const reviews = (data.effectReviews || []).filter(r => r.plan_id === plan.id);
    const activePlans = activePromoPlans(data);
    const primary = (data.keywords || []).find(kw => kw.id === plan.primary_keyword_id);
    const ts = primary ? targetStatus(primary, data.rankObs, activePlans, period) : null;
    body = `${summaryLine}
      <div class="m5-ai-callout"><strong>第 6 步：达标维持</strong><p>当前目标达成：${ts ? (ts.status === "achieved" ? `已达标（${e(ts.reason)}）${ts.stable ? ` · 连续 ${ts.consecutive} 次观察达标（稳定，阈值仍待 P10 规则配置）` : " · 尚不稳定（稳定阈值待 P10 规则确认）"}` : e(ts.reason)) : "关键词不存在"}。</p>
        <p class="field-note">达标后先核实稳定性与利润/库存约束，再评估“维持现有推广”或“逐步降本（降预算/降出价/收窄匹配/减位置加价）”；不自动降低预算或出价。P06/P07/P10 未接入的约束保持待核实。</p></div>
      ${links.length ? `<h3>已生成内部人工任务（${links.length}）</h3><ul class="m5-list">${links.map(l => { const task = (data.relatedTasks || []).find(t => t.id === l.task_id); const item = items.find(i => i.id === l.item_id); return `<li><a href="/workspace?task=${encodeURIComponent(l.task_id)}#w09-drawer">${e(task?.title || item?.title || l.task_id)}</a> <small>状态 ${e(task?.status || "待确认")} · 计划 ${e(task?.planned_day || "")}</small></li>`; }).join("")}</ul>` : `<p class="muted">暂无生效任务链接。</p>`}
      <div class="m5-actions"><a class="button-link" href="${e(href({m5_panel:"plan", step:1, from:plan.id}, "#m5-drawer"))}">基于此方案创建优化/维持候选版本</a><a class="button-link" href="${e(href({m5_panel:"item_scan"}, ""))}">重新校验待优化事项</a></div>
      <h3>W25 效果复核记录（复用 09 任务与 08 记录结构；P08/P09 未接入部分仅内部留痕）</h3>
      <p class="field-note">记录实际结果、其它解释、归因成熟度与可审核知识经验候选（P10 未接入，不会自动写入知识库）。</p>
      <form method="post" action="${e(formAction)}" class="m5-form m5-step-form">${hidden}<input type="hidden" name="action" value="review_add"><input type="hidden" name="plan_id" value="${e(plan.id)}"><input type="hidden" name="keyword_id" value="${e(plan.primary_keyword_id)}">
        <div class="form-grid"><label>复核标题<input name="title" maxlength="240" required value="${e(`效果复核：${plan.name} v${plan.version}`)}"></label><label>复核日期<input type="date" name="review_date" required value="${e(new Date().toISOString().slice(0,10))}"></label><label>复核周期开始<input type="date" name="period_start" required value="${e(plan.start_date)}"></label><label>复核周期结束<input type="date" name="period_end" required value="${e(plan.end_date)}"></label><label>实际自然排名（可选）<input name="actual_natural_rank" maxlength="40" placeholder="例如 Top 12 / 未上榜 / 缺失"></label><label>实际广告花费（可选）<input name="actual_cost" type="number" step="0.01" min="0"></label><label>实际归因订单（可选）<input name="actual_orders" type="number" step="1" min="0"></label><label>实际广告销售额（可选）<input name="actual_sales" type="number" step="0.01" min="0"></label><label>归因成熟度<select name="attribution_maturity"><option value="成熟">成熟</option><option value="未成熟/待归因">未成熟/待归因</option><option value="部分成熟">部分成熟</option></select></label></div>
        <label>其他解释 / 混杂因素<input name="confounds" maxlength="800" placeholder="例如：同期价格/促销/库存变化、季节波动"></label>
        <label>复核结论（事实与判断分开）<textarea name="conclusion" rows="2" maxlength="1500" required></textarea></label>
        <label>下一轮候选方向<input name="next_candidate" maxlength="600" placeholder="例如：维持并观察 / 小幅降本测试"></label>
        <label>可审核知识经验候选（提交给 P10 审核，不代表已生效）<textarea name="knowledge_experience" rows="2" maxlength="1200" placeholder="例如：在满足…条件下，连续…次观察达标后评估…"></textarea></label>
        <button class="primary" type="submit">保存效果复核记录</button>
      </form>
      ${reviews.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期/周期</th><th>标题</th><th>实际结果</th><th>其他解释/归因</th><th>结论/下一步</th><th>知识候选</th></tr></thead><tbody>${reviews.map(r => { const after = parseJson(r.after_json, {}); return `<tr><td>${e(r.review_date)}<small>${e(r.period_start)} ~ ${e(r.period_end)}</small></td><td>${e(r.title)}</td><td>${Object.entries(after).filter(([,v]) => v !== "" && v !== null && v !== undefined).map(([k,v]) => `${e(k)}: ${e(v)}`).join("<br>") || "—"}</td><td>${e(r.confounds || "—")}<small>归因：${e(r.attribution_maturity || "待核实")}</small></td><td>${e(r.conclusion || "—")}<small>下一步：${e(r.next_candidate || "—")}</small></td><td>${e(parseJson(r.knowledge_candidate_json, {}).experience || "—")}<small>状态：${e(r.knowledge_status)}（P10 未接入）</small></td></tr>`; }).join("")}</tbody></table></div>` : `<p class="muted">暂无效果复核记录。</p>`}`;
  }
  return `<div class="drawer-overlay" id="m5-drawer"><div class="drawer-panel m5-drawer m5-drawer-xwide" role="dialog" aria-modal="true" aria-labelledby="m5-title"><div class="drawer-head"><h2 id="m5-title">${e(title)}</h2><a class="drawer-close" href="${e(closeHref)}" aria-label="关闭">×</a></div>${tabs}<div class="drawer-body">${error ? `<p class="alert error" role="alert">${e(error)}</p>` : ""}${savedText ? `<p class="alert ok">${e(savedText)}</p>` : ""}${body}</div></div></div>`;
}