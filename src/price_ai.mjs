function text(value, max = 1600) { return String(value ?? "").trim().slice(0, max); }
function list(value, max = 24, itemMax = 600) {
  if (Array.isArray(value)) return value.map(item => typeof item === "string" ? text(item, itemMax) : text(JSON.stringify(item), itemMax)).filter(Boolean).slice(0, max);
  if (typeof value === "string" && value.trim()) return value.split(/\n+/).map(item => text(item.replace(/^[-*•\d.、)\s]+/, ""), itemMax)).filter(Boolean).slice(0, max);
  return [];
}
function isObj(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
function unique(items) { return Array.from(new Set(items.filter(Boolean))); }
function num(v) { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; }
function normalizeForecast(raw) {
  if (typeof raw === "string") return {metric:text(raw, 160), horizon:"待核实", scenario:"待核实", direction:"不确定", range_text:"待验证", rationale:text(raw, 600), confidence:"低"};
  if (!isObj(raw)) return null;
  const dir = ["上升","下降","震荡","不确定"].includes(text(raw.direction, 20)) ? text(raw.direction, 20) : "不确定";
  return {metric:text(raw.metric, 160), horizon:text(raw.horizon, 80), scenario:text(raw.scenario, 400), direction:dir, range_text:text(raw.range_text || raw.range, 300) || "待验证", rationale:text(raw.rationale, 800), confidence:text(raw.confidence, 40) || "低", verify_conditions:list(raw.verify_conditions, 12, 300)};
}
function normalizeForecasts(v) { return (Array.isArray(v) ? v : v ? [v] : []).map(normalizeForecast).filter(Boolean).slice(0, 12); }
function normalizeRec(raw) {
  if (typeof raw === "string") return {action_type:"verify", title:text(raw, 260), description:"", priority:"medium", expected_impact:"待验证", risk:"", review_condition:""};
  if (!isObj(raw)) return null;
  const at = ["verify","observe","adjust_price","adjust_ad","task","promo","cost","pause"].includes(text(raw.action_type, 30)) ? text(raw.action_type, 30) : "verify";
  return {action_type:at, title:text(raw.title || raw.action, 260) || "待人工核实建议", description:text(raw.description || raw.detail, 1200), priority:["high","medium","low"].includes(text(raw.priority, 20)) ? text(raw.priority, 20) : "medium", expected_impact:text(raw.expected_impact, 500) || "待验证", risk:text(raw.risk, 500), review_condition:text(raw.review_condition, 500)};
}

export function normalizePriceReport(raw) {
  const s = isObj(raw) ? raw : {};
  const ov = isObj(s.overview) ? s.overview : {}, pc = isObj(s.price_competition) ? s.price_competition : {};
  const pa = isObj(s.profit_analysis) ? s.profit_analysis : {}, ar = isObj(s.ad_return) ? s.ad_return : {};
  const pi = isObj(s.promo_impact) ? s.promo_impact : {}, dk = isObj(s.data_knowledge) ? s.data_knowledge : {};
  const gaps = unique([...list(s.data_gaps), ...list(dk.gaps), ...list(pc.gaps), ...list(pa.gaps), ...list(ar.gaps), ...list(pi.gaps)]);
  return {
    summary:text(s.summary, 2200),
    overview:{conclusion:text(ov.conclusion || s.conclusion, 1500), price_position:text(ov.price_position, 900), profit_health:text(ov.profit_health, 900), ad_efficiency:text(ov.ad_efficiency, 700), limits:text(ov.limits, 800), evidence:list(ov.evidence, 16)},
    price_competition:{conclusion:text(pc.conclusion, 1400), average_price_note:text(pc.average_price_note || pc.average, 700), deviation_note:text(pc.deviation_note || pc.deviation, 800), pattern:text(pc.pattern, 700), coverage:text(pc.coverage, 500), evidence:list(pc.evidence, 16), gaps:list(pc.gaps, 16)},
    profit_analysis:{conclusion:text(pa.conclusion, 1400), net_revenue_note:text(pa.net_revenue_note || pa.revenue, 800), cost_structure:text(pa.cost_structure, 1000), contribution_note:text(pa.contribution_note || pa.contribution, 900), erp_caliber_note:text(pa.erp_caliber_note, 700), evidence:list(pa.evidence, 16), gaps:list(pa.gaps, 16)},
    ad_return:{conclusion:text(ar.conclusion, 1400), cpa_note:text(ar.cpa_note, 800), efficiency_note:text(ar.efficiency_note || ar.efficiency, 900), marginal_note:text(ar.marginal_note, 800), evidence:list(ar.evidence, 16), gaps:list(ar.gaps, 16)},
    promo_impact:{conclusion:text(pi.conclusion, 1400), activity_checks:text(pi.activity_checks || pi.checks, 900), impact_note:text(pi.impact_note || pi.impact, 900), evidence:list(pi.evidence, 16), gaps:list(pi.gaps, 16)},
    recommendations:(Array.isArray(s.recommendations) ? s.recommendations : []).map(normalizeRec).filter(Boolean).slice(0, 16),
    data_knowledge:{sources:list(dk.sources, 24), observed_conditions:list(dk.observed_conditions, 16), assumptions:list(dk.assumptions, 16), model_note:text(dk.model_note, 800), knowledge_rules:list(dk.knowledge_rules, 16), gaps},
    forecasts:normalizeForecasts(s.forecasts), data_gaps:gaps
  };
}
export function isValidPriceReport(raw) {
  if (!isObj(raw)) return false;
  return Boolean(text(raw.summary) || isObj(raw.overview) || isObj(raw.price_competition) || isObj(raw.profit_analysis) || Array.isArray(raw.recommendations) || isObj(raw.data_knowledge));
}
export function buildPriceAnalysisPrompt(context) {
  return `P06_AI_ANALYSIS 你是 Amazon 美国站价格与利润分析助手。只能依据下方 JSON 中的真实系统数据与已录入数据进行分析，不得编造市场规模、搜索量、成本或竞品数据。区分事实（系统数值）、假设（用户录入或推算前提）、预测（模型情景）与候选建议。不得声称已自动改价或改广告。P10 知识库当前未接入，须明确说明规则阈值缺失。

请严格输出单个 JSON 对象，包含以下字段：
{
 "summary":"综合结论",
 "overview":{"conclusion":"综合判断","price_position":"价格位置","profit_health":"利润健康","ad_efficiency":"广告效率","limits":"限制与口径","evidence":["引用真实数值"]},
 "price_competition":{"conclusion":"","average_price_note":"","deviation_note":"","pattern":"","coverage":"","evidence":[],"gaps":[]},
 "profit_analysis":{"conclusion":"","net_revenue_note":"净收入口径","cost_structure":"成本结构","contribution_note":"贡献利润/贡献率","erp_caliber_note":"ERP 独立口径说明","evidence":[],"gaps":[]},
 "ad_return":{"conclusion":"","cpa_note":"CPA 与综合广告成本","efficiency_note":"CPC/CTR/CVR 效率","marginal_note":"边际收益与平衡 CPC","evidence":[],"gaps":[]},
 "promo_impact":{"conclusion":"","activity_checks":"参考价/活动资格与冲突","impact_note":"活动价格对收入/贡献影响","evidence":[],"gaps":[]},
 "recommendations":[{"action_type":"verify|observe|adjust_price|adjust_ad|task|promo|cost|pause","title":"","description":"","priority":"high|medium|low","expected_impact":"","risk":"","review_condition":""}],
 "data_knowledge":{"sources":[""],"observed_conditions":[""],"assumptions":[""],"model_note":"","knowledge_rules":[],"gaps":[]},
 "forecasts":[{"metric":"","horizon":"","scenario":"","direction":"上升|下降|震荡|不确定","range_text":"待验证","rationale":"","confidence":"低|中|高","verify_conditions":[]}],
 "data_gaps":[""]
}

系统数据快照：
${JSON.stringify(context).slice(0, 42000)}`;
}

export function normalizePlanScenarios(raw) {
  const s = isObj(raw) ? raw : {};
  const seen = new Set();
  const scenarios = [];
  for (const [i, item] of (Array.isArray(s.scenarios) ? s.scenarios : []).entries()) {
    if (!isObj(item)) continue;
    let key = text(item.key, 40).replace(/[^a-zA-Z0-9_-]/g, "_");
    if (!key || seen.has(key)) key = `scenario_${i + 1}`;
    while (seen.has(key)) key += "_x";
    seen.add(key);
    scenarios.push({
      key, name:text(item.name, 160) || `候选方案 ${i + 1}`, description:text(item.description, 1200),
      price:num(item.price), units:num(item.units ?? item.target_units), cycle_days:num(item.cycle_days) && num(item.cycle_days) > 0 ? Math.round(num(item.cycle_days)) : null,
      ad_budget:num(item.ad_budget), unit_ad_cost:num(item.unit_ad_cost), target_margin:num(item.target_margin),
      expected_sales_profit:text(item.expected_sales_profit, 700), impact_note:text(item.impact_note, 900),
      constraints_check:text(item.constraints_check, 700), risks:list(item.risks, 12), assumptions:list(item.assumptions, 12),
      tasks:(Array.isArray(item.tasks) ? item.tasks : []).map(t => typeof t === "string" ? {title:text(t, 240), description:"", priority:"medium"} : isObj(t) ? {title:text(t.title, 240), description:text(t.description, 700), priority:["high","medium","low"].includes(text(t.priority, 20)) ? text(t.priority, 20) : "medium"} : null).filter(Boolean).slice(0, 12),
      review_conditions:list(item.review_conditions || item.review, 12),
      forecast:normalizeForecast(item.forecast || {})
    });
    if (scenarios.length >= 6) break;
  }
  const recommended = text(s.recommended_key, 40);
  return {
    summary:text(s.summary, 1800), data_assessment:text(s.data_assessment, 1300), scenarios,
    recommended_key:scenarios.some(x => x.key === recommended) ? recommended : "",
    conflicts:list(s.conflicts, 16), data_gaps:list(s.data_gaps, 20), forecasts:normalizeForecasts(s.forecasts)
  };
}
export function isValidPlanScenarios(raw, norm) { return isObj(raw) && Array.isArray(raw.scenarios) && norm.scenarios.length > 0; }
export function buildPlanPrompt(context) {
  return `P06_AI_PLAN 你是 Amazon 美国站价格与利润计划推演助手。根据下方真实数据、约束与正向/反向测算，生成 2~4 个价格候选情景（保守/目标/进取等），不得编造数据；所有预测必须标注为预测并给验证条件；候选仅用于人工审核，不得声称已改价或已改广告。明确 P10 知识库未接入、外部写权限未授予。

严格输出 JSON：
{
 "summary":"","data_assessment":"",
 "scenarios":[{"key":"conservative","name":"","description":"","price":34.99,"units":100,"cycle_days":14,"ad_budget":100,"unit_ad_cost":1.2,"target_margin":0.2,"expected_sales_profit":"预测，不承诺","impact_note":"","constraints_check":"","risks":[],"assumptions":[],"tasks":[{"title":"","description":"","priority":"high|medium|low"}],"review_conditions":[],"forecast":{"metric":"","horizon":"","scenario":"","direction":"上升|下降|震荡|不确定","range_text":"待验证","rationale":"","confidence":"低|中|高","verify_conditions":[]}}],
 "recommended_key":"","conflicts":[],"data_gaps":[],"forecasts":[]
}

计划上下文：
${JSON.stringify(context).slice(0, 40000)}`;
}
