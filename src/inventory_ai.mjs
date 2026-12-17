import {IV_AI_VIEW_KEYS, IV_TRANSPORT_LABELS, ivRound2, isDateStr} from "./inventory_core.mjs";

function text(value, max = 1600) { return String(value ?? "").trim().slice(0, max); }
function list(value, max = 24, itemMax = 700) {
  if (Array.isArray(value)) return value.map(item => typeof item === "string" ? text(item, itemMax) : text(JSON.stringify(item), itemMax)).filter(Boolean).slice(0, max);
  if (typeof value === "string" && value.trim()) return value.split(/\n+/).map(item => text(item.replace(/^[-*•\d.、)\s]+/, ""), itemMax)).filter(Boolean).slice(0, max);
  return [];
}
function isObj(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
function unique(items) { return Array.from(new Set(items.filter(Boolean))); }
function num(v) { if (v === null || v === undefined || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; }

export const IV_AI_REQUIRED_VIEWS = ["overview", "demand", "supply", "replenishment", "cost", "impact", "data"];

export function buildInventoryAnalysisPrompt(context) {
  return `P07_AI_ANALYSIS 你是 Amazon 美国站库存与供应链分析助手。只能依据下方 JSON 中的真实系统快照、已录入数据和 P02–P06 已授权数据做分析，不得编造库存、销量、货件、成本、报价或平台规则。严格区分：实际（库存快照/已签收/已接收）、计划（补货计划/预测版本）、预测（逐日模拟/基础或计划需求）、候选（建议补货/运输方案）。所有计算以程序逐日模拟和去重口径为准，你负责解释风险、优先级、替代方案与不确定性，不替代程序计算。不得声称已执行外部采购、Amazon 货件、物流下单、改价或改广告；P10 知识库未接入，须说明规则与阈值缺口。

请严格输出单个 JSON 对象，必须包含七个视图（缺一不可）：
{
 "summary":"综合结论摘要",
 "overview":{"conclusion":"综合判断","stage":"阶段与对象","coverage":"预测版本与覆盖","supply_demand":"供需与安全库存","main_risks":["主要风险"],"evidence":["引用真实数值与日期"]},
 "demand":{"conclusion":"需求判断","base_vs_plan":"基础/计划预测差异","daily_note":"逐日及阶段需求","actual_sales":"实际销量与覆盖","stockout_impact":"缺货抑制与影响","assumptions":["假设"],"evidence":[""]},
 "supply":{"conclusion":"供应风险","risk_dates":"低于安全/耗尽/缺口日期","batches":"批次、剩余量、预计可售日期","delays":"延误与接收风险","gaps":["缺口与不确定性"],"evidence":[""]},
 "replenishment":{"conclusion":"补货建议","quantity_note":"建议数量与公式","coverage":"覆盖期","target_date":"目标可售日","latest_start":"最晚启动与节点","batches":"分批候选","constraints":"MOQ/箱规/仓容/资金/逐日校验","alternatives":["替代方案"],"evidence":[""]},
 "cost":{"conclusion":"成本比较","purchase":"采购/生产成本","freight":"运输报价比较","warehouse":"仓储与库龄","capital":"资金占用(非经营费用)","avoidable_loss":"可避免缺货损失(若有边际贡献依据)","incremental_cost":"增量费用","contribution":"增量贡献或待核实","limits":"口径限制","evidence":[""]},
 "impact":{"conclusion":"运营影响","operations":"活动/广告/价格/排名/销量/利润影响","affected_plans":["受影响计划"],"alternatives":"替代方案","review":"复核条件","evidence":[""]},
 "data":{"sources":["真实来源"],"timestamps":["快照与数据时间"],"versions":["预测/成本/参数版本"],"batches":["批次与货件去重说明"],"rules":["使用规则"],"model":"模型与口径","knowledge_ids":["P10 知识ID(未接入则为空)"],"gaps":["数据与知识缺口"],"history_note":"历史保留说明"},
 "recommendations":[{"action_type":"verify|observe|replenish|transfer|expedite|split|reduce|task|review|cost","title":"","description":"","priority":"high|medium|low","expected_impact":"","risk":"","review_condition":""}],
 "risks":[{"risk":"","date":"","severity":"high|medium|low","evidence":""}],
 "data_gaps":[""]
}

系统数据快照：
${JSON.stringify(context).slice(0, 52000)}`;
}

function normalizeView(v, fields) {
  const o = isObj(v) ? v : {};
  const out = {conclusion:text(o.conclusion, 2200)};
  for (const f of fields) {
    if (Array.isArray(o[f]) || typeof o[f] === "string" || o[f] === undefined || o[f] === null) out[f] = list(o[f], 16);
    else if (typeof o[f] === "object") out[f] = list(o[f], 16);
    else out[f] = text(o[f], 1200);
  }
  return out;
}

export function normalizeInventoryReport(raw) {
  const s = isObj(raw) ? raw : {};
  const views = isObj(s.views) ? s.views : s;
  return {
    summary:text(s.summary, 2600),
    views:{
      summary:{conclusion:text(s.summary, 2200)},
      overview:normalizeView(views.overview, ["stage", "coverage", "supply_demand", "main_risks", "evidence"]),
      demand:normalizeView(views.demand, ["base_vs_plan", "daily_note", "actual_sales", "stockout_impact", "assumptions", "evidence"]),
      supply:normalizeView(views.supply, ["risk_dates", "batches", "delays", "gaps", "evidence"]),
      replenishment:normalizeView(views.replenishment, ["quantity_note", "coverage", "target_date", "latest_start", "batches", "constraints", "alternatives", "evidence"]),
      cost:normalizeView(views.cost, ["purchase", "freight", "warehouse", "capital", "avoidable_loss", "incremental_cost", "contribution", "limits", "evidence"]),
      impact:normalizeView(views.impact, ["operations", "affected_plans", "alternatives", "review", "evidence"]),
      data:normalizeView(views.data, ["sources", "timestamps", "versions", "batches", "rules", "model", "knowledge_ids", "gaps", "history_note"])
    },
    recommendations:(Array.isArray(s.recommendations) ? s.recommendations : []).map(r => {
      if (typeof r === "string") return {action_type:"verify", title:text(r, 260), description:"", priority:"medium", expected_impact:"待验证", risk:"", review_condition:""};
      if (!isObj(r)) return null;
      const at = ["verify","observe","replenish","transfer","expedite","split","reduce","task","review","cost"].includes(text(r.action_type, 30)) ? text(r.action_type, 30) : "verify";
      return {action_type:at, title:text(r.title || r.action, 260) || "待人工核实建议", description:text(r.description || r.detail, 1200), priority:["high","medium","low"].includes(text(r.priority, 20)) ? text(r.priority, 20) : "medium", expected_impact:text(r.expected_impact, 500) || "待验证", risk:text(r.risk, 500), review_condition:text(r.review_condition, 500)};
    }).filter(Boolean).slice(0, 16),
    risks:(Array.isArray(s.risks) ? s.risks : []).map(r => typeof r === "string" ? {risk:text(r, 400), date:"", severity:"medium", evidence:""} : isObj(r) ? {risk:text(r.risk || r.title, 400), date:isDateStr(r.date) ? r.date : "", severity:["high","medium","low"].includes(text(r.severity, 20)) ? text(r.severity, 20) : "medium", evidence:text(r.evidence, 500)} : null).filter(x => x && x.risk).slice(0, 16),
    data_gaps:unique([...list(s.data_gaps), ...list(views.data?.gaps)])
  };
}

export function isValidInventoryReport(raw) {
  if (!isObj(raw)) return false;
  const views = isObj(raw.views) ? raw.views : raw;
  if (!text(raw.summary) && !text(views.overview?.conclusion)) return false;
  return IV_AI_REQUIRED_VIEWS.every(k => isObj(views[k]));
}

export function buildPlanPrompt(context) {
  return `P07_AI_PLAN 你是 Amazon 美国站补货与运输方案推演助手。只能依据下方 JSON 的真实库存、基础/计划需求、现有供应、安全库存、供应周期、约束与运输报价，给出 2–4 个可比较的候选方案。禁止编造报价或承诺外部执行。必须保留程序计算的基准（原始建议量、约束、逐日风险），不得把候选写成已批准或已下单。运输方式可用 standard（常规）、express（加急）、split_batch（分批）、transfer（调拨）；候选到货日期必须在预测期内且符合真实周期。说明每个方案的数量、分批、预计可售日、运费/单价、风险、假设、约束校验和适用条件。P10 知识库未接入，需标明。

请严格输出单个 JSON 对象：
{
 "scenarios":[
  {"key":"regular|express|split|custom_key","name":"","description":"","transport_mode":"standard|express|split_batch|transfer","qty":310,"unit_freight":2,"expected_sellable_date":"YYYY-MM-DD","batches":[{"qty":100,"transport_mode":"express","unit_freight":6,"expected_sellable_date":"YYYY-MM-DD"}],"rationale":"","constraints_check":"","risks":[""],"assumptions":[""],"tasks":[{"title":"","description":"","priority":"high|medium|low"}],"review_conditions":[""]}
 ],
 "recommended_key":"",
 "reasoning":""
}
至少提供 2 个方案；单一批次可省略 batches，由 qty/unit_freight/expected_sellable_date 表示。

系统数据与计算结果：
${JSON.stringify(context).slice(0, 48000)}`;
}

export function normalizePlanScenarios(raw) {
  const s = isObj(raw) ? raw : {};
  const seen = new Set();
  const scenarios = [];
  for (const [i, item] of (Array.isArray(s.scenarios) ? s.scenarios : []).entries()) {
    if (!isObj(item)) continue;
    let key = text(item.key, 40).replace(/[^a-zA-Z0-9_-]/g, "_") || `scenario_${i + 1}`;
    while (seen.has(key)) key += "_x"; seen.add(key);
    const qty = num(item.qty);
    let batches = Array.isArray(item.batches) ? item.batches.map((b, bi) => {
      if (!isObj(b)) return null;
      const q = num(b.qty); if (!(q > 0)) return null;
      const mode = ["standard","express","split_batch","transfer"].includes(text(b.transport_mode || item.transport_mode, 30)) ? text(b.transport_mode || item.transport_mode, 30) : "standard";
      return {batch_no:bi + 1, qty:q, transport_mode:mode, mode_label:IV_TRANSPORT_LABELS[mode] || mode, unit_freight:num(b.unit_freight ?? item.unit_freight) ?? 0, expected_sellable_date:isDateStr(b.expected_sellable_date) ? b.expected_sellable_date : (isDateStr(item.expected_sellable_date) ? item.expected_sellable_date : "")};
    }).filter(Boolean) : [];
    if (!batches.length && qty > 0) {
      const mode = ["standard","express","split_batch","transfer"].includes(text(item.transport_mode, 30)) ? text(item.transport_mode, 30) : "standard";
      batches = [{batch_no:1, qty, transport_mode:mode, mode_label:IV_TRANSPORT_LABELS[mode] || mode, unit_freight:num(item.unit_freight) ?? 0, expected_sellable_date:isDateStr(item.expected_sellable_date) ? item.expected_sellable_date : ""}];
    }
    const totalQty = ivRound2(batches.reduce((a, b) => a + b.qty, 0));
    const freight = ivRound2(batches.reduce((a, b) => a + b.qty * Number(b.unit_freight || 0), 0));
    scenarios.push({
      key, name:text(item.name, 180) || `候选方案 ${i + 1}`, description:text(item.description || item.rationale, 1500),
      transport_mode:text(item.transport_mode, 30) || batches[0]?.transport_mode || "standard",
      qty:totalQty, unit_freight:totalQty > 0 ? ivRound2(freight / totalQty) : null, total_freight:freight,
      expected_sellable_date:isDateStr(item.expected_sellable_date) ? item.expected_sellable_date : (batches.map(b => b.expected_sellable_date).filter(Boolean).sort().pop() || ""),
      batches, rationale:text(item.rationale, 1400), constraints_check:text(item.constraints_check, 900),
      risks:list(item.risks, 12), assumptions:list(item.assumptions, 12),
      tasks:(Array.isArray(item.tasks) ? item.tasks : []).map(t => typeof t === "string" ? {title:text(t, 240), description:"", priority:"medium"} : isObj(t) ? {title:text(t.title, 240), description:text(t.description, 700), priority:["high","medium","low"].includes(text(t.priority, 20)) ? text(t.priority, 20) : "medium"} : null).filter(Boolean).slice(0, 10),
      review_conditions:list(item.review_conditions || item.review, 10)
    });
    if (scenarios.length >= 5) break;
  }
  const recommended = text(s.recommended_key, 60);
  return {scenarios, recommended_key:scenarios.some(x => x.key === recommended) ? recommended : (scenarios[0]?.key || ""), reasoning:text(s.reasoning, 2000)};
}
export function isValidPlanScenarios(raw) {
  if (!isObj(raw) || !Array.isArray(raw.scenarios) || raw.scenarios.length < 2) return false;
  return raw.scenarios.every(s => isObj(s) && text(s.name) && (num(s.qty) > 0 || (Array.isArray(s.batches) && s.batches.some(b => num(b?.qty) > 0))));
}