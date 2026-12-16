const DIRECTION_LABELS = ["上升", "下降", "震荡", "不确定"];
const VALUE_LABELS = {core:"核心词", key:"重点词", normal:"普通词", unverified:"待核实"};
const ITEM_TYPE_LABELS = {
  rank_deviation:"排名未达标", cost_anomaly:"花费/转化异常", conversion_issue:"转化问题", maintenance_saving:"达标降本评估",
  high_conversion_search_term:"高转化搜索词", low_effort_traffic:"低效流量/无单点击", profit_inventory_risk:"利润库存风险",
  pending_review:"待审核方案", effect_review:"到期效果复核", data_missing:"数据缺失", manual:"人工记录", ai_suggestion:"AI 建议"
};
const ITEM_STATUS_LABELS = {open:"待处理", observing:"继续观察", in_progress:"处理中", candidate_generated:"已生成候选", review_pending:"待审核", resolved:"已处理"};
const PLAN_STATUS_LABELS = {draft:"草稿", pending_review:"待审核", active:"已生效", rejected:"已驳回", archived:"历史版本"};
const PLAN_TYPE_LABELS = {new_promotion:"新推广方案", optimization:"优化方案", maintenance:"达标维持方案"};
const REPORT_TYPE_LABELS = {promotion_analysis:"推广综合分析与优化", keyword_mining:"AI 挖掘关键词", plan_scenarios:"推广方案多情景推演", item_analysis:"优化事项 AI 诊断"};

function text(value, max = 1600) {
  return String(value ?? "").trim().slice(0, max);
}
function list(value, max = 30, itemMax = 500) {
  if (Array.isArray(value)) return value.map(item => typeof item === "string" ? text(item, itemMax) : text(JSON.stringify(item), itemMax)).filter(Boolean).slice(0, max);
  if (typeof value === "string" && value.trim()) return value.split(/\n+/).map(item => text(item.replace(/^[-*•\d.、)\s]+/, ""), itemMax)).filter(Boolean).slice(0, max);
  return [];
}
function uniqueStrings(items) {
  return Array.from(new Set(items.filter(Boolean)));
}
function normalizeKeyword(value) {
  return String(value || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9\u4e00-\u9fff\s-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
}
function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function normalizeForecast(raw) {
  if (typeof raw === "string") {
    return {metric:text(raw, 160), horizon:"待核实", scenario:"待核实", direction:"不确定", range_text:"待验证", rationale:text(raw, 600), confidence:"低", alternatives:[], verify_conditions:[]};
  }
  if (!isObject(raw)) return null;
  const direction = DIRECTION_LABELS.includes(text(raw.direction, 20)) ? text(raw.direction, 20) : "不确定";
  return {
    metric:text(raw.metric, 160), horizon:text(raw.horizon, 80), scenario:text(raw.scenario, 400), direction,
    range_text:text(raw.range_text || raw.range, 300) || "待验证",
    rationale:text(raw.rationale, 800), confidence:text(raw.confidence, 40) || "低",
    alternatives:list(raw.alternatives, 12, 300), verify_conditions:list(raw.verify_conditions, 12, 300)
  };
}
export function normalizeForecasts(value) {
  if (!Array.isArray(value)) return value && typeof value === "object" ? [normalizeForecast(value)].filter(Boolean) : [];
  return value.map(normalizeForecast).filter(Boolean).slice(0, 12);
}
function normalizeRecommendation(raw) {
  if (typeof raw === "string") return {action_type:"verify", title:text(raw, 260), description:"", object:"", priority:"medium", expected_impact:"", risk:"", review_condition:""};
  if (!isObject(raw)) return null;
  const action = ["verify","observe","adjust","task","pause","add","negative"].includes(text(raw.action_type, 30)) ? text(raw.action_type, 30) : "verify";
  return {
    action_type:action, title:text(raw.title || raw.action || raw.recommendation, 260) || "待人工核实建议",
    description:text(raw.description || raw.detail, 1200), object:text(raw.object || raw.target, 200),
    priority:["high","medium","low"].includes(text(raw.priority, 20)) ? text(raw.priority, 20) : "medium",
    expected_impact:text(raw.expected_impact, 500) || "待验证",
    risk:text(raw.risk, 500), review_condition:text(raw.review_condition || raw.review, 500)
  };
}

export function normalizePromotionReport(raw) {
  const src = isObject(raw) ? raw : {};
  const ov = isObject(src.overview) ? src.overview : {};
  const rank = isObject(src.rank_diagnosis) ? src.rank_diagnosis : {};
  const eff = isObject(src.efficiency) ? src.efficiency : {};
  const place = isObject(src.placements) ? src.placements : {};
  const dk = isObject(src.data_knowledge) ? src.data_knowledge : {};
  const gaps = uniqueStrings([...list(src.data_gaps), ...list(dk.gaps), ...list(eff.gaps), ...list(place.gaps)]);
  return {
    summary:text(src.summary, 2000),
    overview:{conclusion:text(ov.conclusion || src.conclusion, 1400), stage_goal:text(ov.stage_goal, 500), achievement:text(ov.achievement, 600), limits:text(ov.limits, 800), evidence:list(ov.evidence, 16)},
    rank_diagnosis:{conclusion:text(rank.conclusion, 1200), initial_vs_target_vs_actual:text(rank.initial_vs_target_vs_actual || rank.progress, 800), stability:text(rank.stability, 700), coverage:text(rank.coverage, 600), factors:list(rank.factors, 16), evidence:list(rank.evidence, 16)},
    efficiency:{conclusion:text(eff.conclusion, 1200), cost_structure:text(eff.cost_structure, 900), attribution_maturity:text(eff.attribution_maturity, 600), marginal_assumption:text(eff.marginal_assumption || eff.marginal, 700), gaps:list(eff.gaps, 16), evidence:list(eff.evidence, 16)},
    placements:{conclusion:text(place.conclusion, 1200), granularity_note:text(place.granularity_note || place.note, 700), evidence:list(place.evidence, 16), gaps:list(place.gaps, 16)},
    recommendations:(Array.isArray(src.recommendations) ? src.recommendations : []).map(normalizeRecommendation).filter(Boolean).slice(0, 16),
    data_knowledge:{sources:list(dk.sources, 20), observed_conditions:list(dk.observed_conditions, 16), attribution_window:text(dk.attribution_window, 200), model_note:text(dk.model_note, 700), knowledge_rules:list(dk.knowledge_rules, 16), assumptions:list(dk.assumptions, 16), gaps},
    forecasts:normalizeForecasts(src.forecasts), data_gaps:gaps
  };
}
export function isValidPromotionReport(raw) {
  if (!isObject(raw)) return false;
  return Boolean(text(raw.summary) || isObject(raw.overview) || isObject(raw.rank_diagnosis) || isObject(raw.efficiency) || Array.isArray(raw.recommendations) || isObject(raw.data_knowledge));
}

export function normalizeMiningReport(raw) {
  const src = isObject(raw) ? raw : {};
  const seen = new Set();
  const candidates = [];
  for (const item of Array.isArray(src.candidates) ? src.candidates : []) {
    if (!isObject(item)) continue;
    const keyword = text(item.keyword, 180);
    const normalized = normalizeKeyword(keyword);
    if (!keyword || !normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    candidates.push({
      keyword, normalized_key:normalized,
      source_kind:item.source_kind === "supplied_pool" ? "supplied_pool" : "ai_generated",
      source_note:text(item.source_note, 260) || (item.source_kind === "supplied_pool" ? "用户提供候选池" : "AI 按条件生成，待核实"),
      tags:list(item.tags, 10, 60), intent:text(item.intent, 240), relevance:text(item.relevance, 80),
      search_volume_note:text(item.search_volume_note || item.search_volume, 300),
      trend_note:text(item.trend_note || item.trend, 300), competition_note:text(item.competition_note || item.competition, 300),
      conversion_note:text(item.conversion_note || item.conversion, 300),
      suggested_value:["core","key","normal","unverified"].includes(text(item.suggested_value, 20)) ? text(item.suggested_value, 20) : "unverified",
      reason:text(item.reason, 700), data_gap:text(item.data_gap, 500) || "搜索量、竞争度与转化数据待核实"
    });
    if (candidates.length >= 40) break;
  }
  return {
    summary:text(src.summary, 1600), directions:list(src.search_directions || src.directions, 20),
    candidates, data_gaps:list(src.data_gaps, 20)
  };
}
export function isValidMiningReport(raw) {
  return isObject(raw) && Array.isArray(raw.candidates);
}

export function normalizePlanScenarios(raw) {
  const src = isObject(raw) ? raw : {};
  const seen = new Set();
  const scenarios = [];
  for (const [index, item] of (Array.isArray(src.scenarios) ? src.scenarios : []).entries()) {
    if (!isObject(item)) continue;
    let key = text(item.key, 40).replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!key || seen.has(key)) key = `scenario_${index + 1}`;
    while (seen.has(key)) key += "_x";
    seen.add(key);
    const budget = Number(item.budget_total);
    const daily = Number(item.daily_budget_ref);
    const cycle = Number(item.cycle_days);
    scenarios.push({
      key, name:text(item.name, 160) || `候选方案 ${index + 1}`, description:text(item.description, 1200),
      cycle_days:Number.isFinite(cycle) && cycle > 0 ? Math.round(cycle) : null,
      budget_total:Number.isFinite(budget) && budget >= 0 ? budget : null,
      budget_currency:text(item.budget_currency, 10).toUpperCase() || "USD",
      daily_budget_ref:Number.isFinite(daily) && daily >= 0 ? daily : null,
      bid_strategy:text(item.bid_strategy, 700), placement_strategy:text(item.placement_strategy, 700),
      match_strategy:text(item.match_strategy, 500), expected_rank:text(item.expected_rank, 500),
      expected_sales_profit:text(item.expected_sales_profit, 700), inventory_fit:text(item.inventory_fit, 500),
      constraints_check:text(item.constraints_check || item.constraint, 600),
      risks:list(item.risks, 12), assumptions:list(item.assumptions, 12),
      tasks:(Array.isArray(item.tasks) ? item.tasks : []).map(task => typeof task === "string" ? {title:text(task, 240), description:"", priority:"medium"} : isObject(task) ? {title:text(task.title, 240), description:text(task.description, 700), priority:["high","medium","low"].includes(text(task.priority, 20)) ? text(task.priority, 20) : "medium"} : null).filter(Boolean).slice(0, 12),
      review_conditions:list(item.review_conditions || item.review, 12),
      forecast:normalizeForecast(item.forecast || {})
    });
    if (scenarios.length >= 6) break;
  }
  const recommendedKey = text(src.recommended_key, 40);
  return {
    summary:text(src.summary, 1600), data_assessment:text(src.data_assessment, 1200),
    scenarios, recommended_key:scenarios.some(item => item.key === recommendedKey) ? recommendedKey : (recommendedKey || ""),
    conflicts:list(src.conflicts, 16), data_gaps:list(src.data_gaps, 20), forecasts:normalizeForecasts(src.forecasts)
  };
}
export function isValidPlanScenarios(raw, normalized) {
  return isObject(raw) && Array.isArray(raw.scenarios) && normalized.scenarios.length > 0;
}

export function normalizeItemReport(raw) {
  const src = isObject(raw) ? raw : {};
  return {
    summary:text(src.summary, 1600), facts:list(src.facts, 16), hypotheses:list(src.hypotheses, 16), alternatives:list(src.alternatives, 16),
    risks:list(src.risks, 12), recommendations:(Array.isArray(src.recommendations) ? src.recommendations : []).map(normalizeRecommendation).filter(Boolean).slice(0, 10),
    candidate_directions:list(src.candidate_directions || src.directions, 12), data_gaps:list(src.data_gaps, 16), forecasts:normalizeForecasts(src.forecasts)
  };
}
export function isValidItemReport(raw) {
  return isObject(raw) && Boolean(text(raw.summary) || Array.isArray(raw.recommendations) || Array.isArray(raw.facts));
}

export function buildPromotionPrompt(context, question) {
  return `P05_AI_ANALYSIS\n你是亚马逊跨境电商运营分析助手，只能基于下方提供的事实数据分析关键词与广告推广表现。禁止编造任何数据、排名、广告花费、订单、知识规则或接口结果；未提供的数据必须列入 data_knowledge.gaps。请区分事实、待验证假设与情景预测。
分析边界：
1. 自然排名、广告排名、BSR 是不同口径，不得混用；未上榜/未观测/缺失不得当作 0 或已达标。
2. 广告花费、订单与销售额必须尊重提供的层级（campaign/ad_group/target/search_term/placement），不可将重叠层级重复相加；共享预算不可拆分冒充单词预算；搜索词花费不可重复加总进关键词花费。
3. 成本利润约束未知或缺失时不得给出精确利润承诺；归因未成熟数据需说明；预测只能作为情景推演并给出验证条件。
4. 只允许引用上下文中提供的已核实规则；若 knowledge.status 表示未接入知识库，请在 knowledge_rules/gaps 中明确待接入。
5. 所有建议均需人工确认，不直接执行外部广告修改。
输出必须是一个 JSON 对象（不要 Markdown 之外的文字），结构如下：
{
 "summary":"总体结论",
 "overview":{"conclusion":"","stage_goal":"","achievement":"","limits":"","evidence":[]},
 "rank_diagnosis":{"conclusion":"","initial_vs_target_vs_actual":"","stability":"","coverage":"","factors":[],"evidence":[]},
 "efficiency":{"conclusion":"","cost_structure":"","attribution_maturity":"","marginal_assumption":"","gaps":[],"evidence":[]},
 "placements":{"conclusion":"","granularity_note":"","evidence":[],"gaps":[]},
 "recommendations":[{"action_type":"verify|observe|adjust|task|pause|add|negative","title":"","description":"","object":"","priority":"high|medium|low","expected_impact":"","risk":"","review_condition":""}],
 "data_knowledge":{"sources":[],"observed_conditions":[],"attribution_window":"","model_note":"","knowledge_rules":[],"assumptions":[],"gaps":[]},
 "forecasts":[{"metric":"","horizon":"","scenario":"","direction":"上升|下降|震荡|不确定","range_text":"待验证","rationale":"","confidence":"高|中|低","alternatives":[],"verify_conditions":[]}],
 "data_gaps":[]
}
用户问题：${text(question, 800) || "请基于当前真实数据综合判断推广表现并提出优化建议。"}
真实数据与上下文：
${JSON.stringify(context, null, 2)}`;
}
export function buildMiningPrompt(context, criteria, pool) {
  return `P05_AI_MINING\n你是亚马逊关键词挖掘助手。根据当前产品的既有词库、商品信息、已提供的市场上下文与用户条件给出候选关键词。不得声称已实时访问 Amazon 或任何外部接口，不得编造搜索量、排名或转化数据；来源不明或无法核实的字段留空并在 data_gap 说明。若用户提供候选池，逐项保留来源 source_kind=supplied_pool；AI 自行扩展的标记 source_kind=ai_generated。去重并区分核心词、重点词、普通词与待核实。
只输出 JSON 对象：
{"summary":"","search_directions":[],"candidates":[{"keyword":"","source_kind":"ai_generated|supplied_pool","source_note":"","tags":[],"intent":"","relevance":"","search_volume_note":"","trend_note":"","competition_note":"","conversion_note":"","suggested_value":"core|key|normal|unverified","reason":"","data_gap":""}],"data_gaps":[]}
用户挖掘条件：${text(criteria, 1200) || "未填写，仅按当前词库与商品上下文扩展，不虚构外部数据。"}
用户提供候选池（逐项核实，可能为空）：
${text(pool, 3000) || "（未提供）"}
上下文：
${JSON.stringify(context, null, 2)}`;
}
export function buildPlanPrompt(context, plan, preview) {
  return `P05_AI_PLAN\n你是亚马逊推广计划推演助手。必须基于计划目标、真实推广数据、成本/库存/促销约束与已核实规则给出 2-3 个可比较候选情景，并明确推荐理由。禁止编造搜索量、销量预测精度、利润数值或外部接口数据；成本/利润数据缺失时利润判断只能标注待验证，不得输出虚构利润额；没有当前数据支撑时给“待验证小步测试”候选，不得虚构可行方案报告冲突已解决。所有改动仅为内部候选方案，需人工审核，不直接修改广告后台。预算为总预算时需给出周期参考日均，不将共享预算拆分冒充单词预算。
只输出 JSON 对象：
{"summary":"","data_assessment":"","scenarios":[{"key":"efficiency|balanced|growth","name":"","description":"","cycle_days":7,"budget_total":0,"budget_currency":"USD","daily_budget_ref":0,"bid_strategy":"","placement_strategy":"","match_strategy":"","expected_rank":"","expected_sales_profit":"","inventory_fit":"","constraints_check":"","risks":[],"assumptions":[],"tasks":[{"title":"","description":"","priority":"high|medium|low"}],"review_conditions":[],"forecast":{"metric":"","horizon":"","scenario":"","direction":"不确定","range_text":"待验证","rationale":"","confidence":"低","alternatives":[],"verify_conditions":[]}}],"recommended_key":"","conflicts":[],"data_gaps":[],"forecasts":[]}
计划条件：
${JSON.stringify({plan, preview}, null, 2)}
数据与约束上下文：
${JSON.stringify(context, null, 2)}`;
}
export function buildItemPrompt(context, item) {
  return `P05_AI_ITEM\n你是亚马逊推广优化事项诊断助手。针对单个待优化事项，基于真实事实解释可能原因、区分其他解释、列出风险与数据缺口，并给出候选动作与复核条件；不得编造数据，不得作出确定性因果结论，不得自动执行。只输出 JSON：
{"summary":"","facts":[],"hypotheses":[],"alternatives":[],"risks":[],"recommendations":[{"action_type":"verify|observe|adjust|task|pause|add|negative","title":"","description":"","object":"","priority":"high|medium|low","expected_impact":"","risk":"","review_condition":""}],"candidate_directions":[],"data_gaps":[],"forecasts":[]}
优化事项：
${JSON.stringify(item, null, 2)}
上下文：
${JSON.stringify(context, null, 2)}`;
}

function ul(items, empty = "无") {
  if (!items || !items.length) return `<p class="muted">${empty}</p>`;
  return `<ul class="m5-list">${items.map(item => `<li>${item}</li>`).join("")}</ul>`;
}
function e(esc, value) { return esc(value ?? ""); }
function renderForecasts(forecasts, esc) {
  if (!forecasts.length) return `<p class="muted">本次未生成可验证的情景预测。</p>`;
  return `<div class="m5-forecast-wrap">${forecasts.map(f => `<div class="m5-forecast-card">
    <p><strong>${e(esc, f.metric || "预测指标")}</strong> · ${e(esc, f.horizon || "周期待核实")} · 方向：${e(esc, f.direction)} · 置信：${e(esc, f.confidence)}</p>
    <p>情景：${e(esc, f.scenario || "待核实")}</p>
    <p>区间/幅度：${e(esc, f.range_text || "待验证")}</p>
    <p>依据：${e(esc, f.rationale || "待补充")}</p>
    ${f.alternatives?.length ? `<p>其他可能：${f.alternatives.map(x => e(esc, x)).join("；")}</p>` : ""}
    ${f.verify_conditions?.length ? `<p>验证条件：${f.verify_conditions.map(x => e(esc, x)).join("；")}</p>` : ""}
  </div>`).join("")}</div>`;
}
export function renderForecastsBlock(forecasts, esc) {
  return `<div class="m5-forecast"><h4>AI 情景预测（预测，非事实）</h4>${renderForecasts(normalizeForecasts(forecasts), esc)}</div>`;
}
export function renderPromotionReport(raw, esc) {
  const r = normalizePromotionReport(raw);
  return `<div class="m5-ai-report" data-ai-type="promotion_analysis">
    <div class="m5-ai-callout"><strong>结论摘要：</strong>${e(esc, r.summary || "模型未返回摘要")}</div>
    <section class="m5-ai-view"><h3>1. 推广总览与目标</h3>
      <p><strong>结论：</strong>${e(esc, r.overview.conclusion || "待补充")}</p>
      ${r.overview.stage_goal ? `<p>阶段目标：${e(esc, r.overview.stage_goal)}</p>` : ""}
      ${r.overview.achievement ? `<p>目标达成：${e(esc, r.overview.achievement)}</p>` : ""}
      ${r.overview.limits ? `<p>限制与边界：${e(esc, r.overview.limits)}</p>` : ""}
      <h4>事实与证据</h4>${ul(r.overview.evidence.map(x => e(esc, x)), "未列出证据")}
    </section>
    <section class="m5-ai-view"><h3>2. 自然/广告排名诊断</h3>
      <p><strong>排名诊断：</strong>${e(esc, r.rank_diagnosis.conclusion || "待补充")}</p>
      ${r.rank_diagnosis.initial_vs_target_vs_actual ? `<p>初始/目标/实际：${e(esc, r.rank_diagnosis.initial_vs_target_vs_actual)}</p>` : ""}
      ${r.rank_diagnosis.stability ? `<p>波动与稳定：${e(esc, r.rank_diagnosis.stability)}</p>` : ""}
      ${r.rank_diagnosis.coverage ? `<p>覆盖与样本：${e(esc, r.rank_diagnosis.coverage)}</p>` : ""}
      <h4>影响因素</h4>${ul(r.rank_diagnosis.factors.map(x => e(esc, x)), "无")}
      <h4>证据</h4>${ul(r.rank_diagnosis.evidence.map(x => e(esc, x)), "无")}
    </section>
    <section class="m5-ai-view"><h3>3. 广告效率与成本约束</h3>
      <p><strong>效率判断：</strong>${e(esc, r.efficiency.conclusion || "待补充")}</p>
      ${r.efficiency.cost_structure ? `<p>成本结构：${e(esc, r.efficiency.cost_structure)}</p>` : ""}
      ${r.efficiency.attribution_maturity ? `<p>归因成熟度：${e(esc, r.efficiency.attribution_maturity)}</p>` : ""}
      ${r.efficiency.marginal_assumption ? `<p>边际/延迟假设：${e(esc, r.efficiency.marginal_assumption)}</p>` : ""}
      <h4>数据缺口</h4>${ul(r.efficiency.gaps.map(x => e(esc, x)), "无")}
      <h4>证据</h4>${ul(r.efficiency.evidence.map(x => e(esc, x)), "无")}
    </section>
    <section class="m5-ai-view"><h3>4. 广告位置分析</h3>
      <p><strong>位置判断：</strong>${e(esc, r.placements.conclusion || "待补充")}</p>
      ${r.placements.granularity_note ? `<p>层级说明：${e(esc, r.placements.granularity_note)}</p>` : `<p class="field-note">广告位置按录入的 campaign / ad_group / target 层级展示，不将活动级位置报表拆分冒充词级。</p>`}
      <h4>证据</h4>${ul(r.placements.evidence.map(x => e(esc, x)), "无")}
      <h4>数据缺口</h4>${ul(r.placements.gaps.map(x => e(esc, x)), "无")}
    </section>
    <section class="m5-ai-view"><h3>5. 优化建议（需人工确认）</h3>
      ${r.recommendations.length ? r.recommendations.map(rec => `<div class="m5-ai-item"><p><strong>${e(esc, rec.title)}</strong> <span class="status-tag small">${e(esc, rec.action_type)}</span> <span class="status-tag small">${e(esc, rec.priority)}</span></p>${rec.description ? `<p>${e(esc, rec.description)}</p>` : ""}${rec.object ? `<p>对象：${e(esc, rec.object)}</p>` : ""}${rec.expected_impact ? `<p>预期影响：${e(esc, rec.expected_impact)}</p>` : ""}${rec.risk ? `<p>风险：${e(esc, rec.risk)}</p>` : ""}${rec.review_condition ? `<p>复核：${e(esc, rec.review_condition)}</p>` : ""}</div>`).join("") : `<p class="muted">模型未返回结构化建议。</p>`}
      <p class="field-note">以上建议不自动执行，不直接修改广告后台或 P03/P05 生效方案。</p>
    </section>
    <section class="m5-ai-view"><h3>6. 数据、归因与知识</h3>
      <p><strong>来源：</strong>${e(esc, r.data_knowledge.sources.join("；") || "未列出")}</p>
      <p><strong>观察条件：</strong>${e(esc, r.data_knowledge.observed_conditions.join("；") || "未列出")}</p>
      <p><strong>归因窗口：</strong>${e(esc, r.data_knowledge.attribution_window || "待核实")}</p>
      <p><strong>已核实规则：</strong>${e(esc, r.data_knowledge.knowledge_rules.join("；") || "未引用规则（P10 知识库未接入或未提供）")}</p>
      ${r.data_knowledge.model_note ? `<p>模型说明：${e(esc, r.data_knowledge.model_note)}</p>` : ""}
      <h4>假设</h4>${ul(r.data_knowledge.assumptions.map(x => e(esc, x)), "无")}
      <h4>数据缺口</h4>${ul((r.data_gaps.length ? r.data_gaps : r.data_knowledge.gaps).map(x => e(esc, x)), "无")}
    </section>
    ${renderForecastsBlock(r.forecasts, esc)}
  </div>`;
}
export function renderMiningSummary(raw, esc) {
  const m = normalizeMiningReport(raw);
  return `<div class="m5-ai-callout"><p><strong>挖掘摘要：</strong>${e(esc, m.summary || "模型未返回摘要")}</p><p><strong>挖掘方向：</strong>${e(esc, m.directions.join("；") || "未列出")}</p><p class="field-note">以下候选均为待核实，需人工确认后才可加入词库或测试计划；不伪造搜索量、竞争度或转化数据。</p></div>`;
}
export function renderPlanAnalysis(raw, esc) {
  const p = normalizePlanScenarios(raw);
  return `<div class="m5-ai-report">
    <div class="m5-ai-callout"><p><strong>推演摘要：</strong>${e(esc, p.summary || "模型未返回摘要")}</p><p><strong>数据评估：</strong>${e(esc, p.data_assessment || "待补充")}</p></div>
    <section class="m5-ai-view"><h3>候选情景对比（W23）</h3>
      ${p.scenarios.length ? `<div class="m5-table-wrap"><table class="m5-table m5-compare-table"><thead><tr><th>候选方案</th><th>周期/预算</th><th>预算与出价策略</th><th>位置/匹配策略</th><th>预期与约束</th><th>风险/假设</th><th>建议任务/复核</th></tr></thead><tbody>
      ${p.scenarios.map(s => `<tr><td><strong>${e(esc, s.name)}</strong>${s.key === p.recommended_key ? ` <span class="status-tag ok">AI 推荐</span>` : ""}<small>${e(esc, s.key)}</small><p>${e(esc, s.description)}</p></td>
        <td>${s.cycle_days ? s.cycle_days + " 天" : "待核实"}<small>总预算：${s.budget_total == null ? "待核实" : s.budget_total + " " + s.budget_currency}</small><small>参考日均：${s.daily_budget_ref == null ? "待核实" : s.daily_budget_ref + " " + s.budget_currency}</small></td>
        <td>${e(esc, s.bid_strategy || "待核实")}</td><td>${e(esc, s.placement_strategy || "待核实")}<small>匹配：${e(esc, s.match_strategy || "待核实")}</small></td>
        <td>${e(esc, s.expected_rank || "待验证")}<small>${e(esc, s.expected_sales_profit || "利润待验证")}</small><small>库存：${e(esc, s.inventory_fit || "待核实")}</small><small>约束：${e(esc, s.constraints_check || "待核实")}</small></td>
        <td>${s.risks.length ? s.risks.map(x => `<span class="m5-chip">${e(esc, x)}</span>`).join("") : "未列出"}<small>假设：${e(esc, s.assumptions.join("；") || "无")}</small></td>
        <td>${s.tasks.map(t => `<div class="m5-mini-task"><strong>${e(esc, t.title)}</strong><small>${e(esc, t.description)}</small></div>`).join("") || "无任务"}<small>复核：${e(esc, s.review_conditions.join("；") || "待核实")}</small></td></tr>`).join("")}
      </tbody></table></div>` : `<p class="muted">无候选方案。</p>`}
      ${p.conflicts.length ? `<h4>冲突/限制</h4>${ul(p.conflicts.map(x => e(esc, x)))}` : ""}
      ${p.data_gaps.length ? `<h4>数据缺口</h4>${ul(p.data_gaps.map(x => e(esc, x)))}` : ""}
    </section>
    ${p.forecasts.length ? renderForecastsBlock(p.forecasts, esc) : ""}
  </div>`;
}
export function renderItemReport(raw, esc) {
  const r = normalizeItemReport(raw);
  return `<div class="m5-ai-report" data-ai-type="item_analysis">
    <div class="m5-ai-callout"><strong>AI 诊断：</strong>${e(esc, r.summary || "模型未返回摘要")}</div>
    <section class="m5-ai-view"><h3>已知事实</h3>${ul(r.facts.map(x => e(esc, x)), "无")}</section>
    <section class="m5-ai-view"><h3>待验证假设</h3>${ul(r.hypotheses.map(x => e(esc, x)), "无")}</section>
    <section class="m5-ai-view"><h3>其他解释</h3>${ul(r.alternatives.map(x => e(esc, x)), "无")}</section>
    <section class="m5-ai-view"><h3>风险与数据缺口</h3>${ul([...r.risks, ...r.data_gaps].map(x => e(esc, x)), "无")}</section>
    <section class="m5-ai-view"><h3>候选动作（需人工确认）</h3>
      ${r.recommendations.length ? r.recommendations.map(rec => `<div class="m5-ai-item"><p><strong>${e(esc, rec.title)}</strong> <span class="status-tag small">${e(esc, rec.priority)}</span></p>${rec.description ? `<p>${e(esc, rec.description)}</p>` : ""}${rec.review_condition ? `<p>复核：${e(esc, rec.review_condition)}</p>` : ""}</div>`).join("") : `<p class="muted">无结构化建议，需人工判断。</p>`}
      ${r.candidate_directions.length ? `<p><strong>候选方向：</strong>${r.candidate_directions.map(x => e(esc, x)).join("；")}</p>` : ""}
    </section>
    ${r.forecasts.length ? renderForecastsBlock(r.forecasts, esc) : ""}
  </div>`;
}
export const KW_AI_LABELS = {VALUE_LABELS, ITEM_TYPE_LABELS, ITEM_STATUS_LABELS, PLAN_STATUS_LABELS, PLAN_TYPE_LABELS, REPORT_TYPE_LABELS};