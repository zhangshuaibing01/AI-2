// P04 第二次交付：AI 市场分析/重分析、AI 发现竞品、关键词/Listing/评论/节奏深度分析与预测的提示词、结构校验与渲染。

export const MARKET_REPORT_TYPES = {
  market_analysis: "市场分析 W04",
  discovery: "AI 发现竞品 W07",
  competitor_keywords: "竞品关键词分析",
  competitor_listing: "Listing 与评论分析",
  competitor_rhythm: "运营节奏与预测",
  trend_node: "趋势节点分析",
  alert_analysis: "市场预警分析"
};

export const DISCOVERY_STATUS = {candidate:"待确认候选", verified:"已进一步核实", ignored:"已忽略", added:"已确认纳入监控"};

const cleanText = (value, max = 1200) => {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.trim().slice(0, max);
};
const stringList = (value, maxItems = 12, maxLen = 500) => {
  if (Array.isArray(value)) return value.map(item => cleanText(item, maxLen)).filter(Boolean).slice(0, maxItems);
  if (typeof value === "string" && value.trim()) return value.split(/[\n；;]+/).map(item => item.trim()).filter(Boolean).slice(0, maxItems);
  return [];
};
const clampNumberText = value => {
  if (value === null || value === undefined) return "";
  const text = cleanText(value, 80);
  return /^[-+]?\d+(?:\.\d+)?$/.test(text) ? text : "";
};
const reportSafeJson = (obj, max = 9000) => {
  let text = "{}";
  try { text = JSON.stringify(obj ?? {}); } catch { text = "{}"; }
  if (text.length <= max) return JSON.parse(text);
  return JSON.parse(JSON.stringify(obj, (key, value) => typeof value === "string" ? value.slice(0, 700) : value));
};

export function normalizeForecasts(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 8).map(item => {
    if (item && typeof item === "object") {
      return {
        metric: cleanText(item.metric || item.indicator, 120),
        horizon: cleanText(item.horizon || item.period, 120),
        scenario: cleanText(item.scenario || item.condition, 240),
        direction: cleanText(item.direction || item.trend, 120),
        range_text: cleanText(item.range_text || item.range || item.value, 200),
        rationale: cleanText(item.rationale || item.reason || item.basis, 600),
        confidence: cleanText(item.confidence, 80),
        alternatives: stringList(item.alternatives || item.alternative_explanations, 5, 300),
        verify_conditions: stringList(item.verify_conditions || item.review_conditions, 5, 300)
      };
    }
    const text = cleanText(item, 700);
    return text ? {metric:"", horizon:"", scenario:"", direction:"", range_text:"", rationale:text, confidence:"", alternatives:[], verify_conditions:[]} : null;
  }).filter(Boolean);
}

function normalizeRecommendation(item) {
  if (item && typeof item === "object") {
    const allowed = ["observe", "verify", "task", "price", "ad", "plan", "promotion", "inventory"];
    const type = allowed.includes(cleanText(item.action_type || item.type, 40)) ? cleanText(item.action_type || item.type, 40) : "verify";
    return {
      action_type: type,
      title: cleanText(item.title || item.strategy || item.name, 180) || "待人工评估建议",
      description: cleanText(item.description || item.detail || item.suggestion, 900),
      feasibility: cleanText(item.feasibility, 300),
      constraints: cleanText(item.constraints || item.conditions, 300),
      tradeoffs: cleanText(item.tradeoffs || item.risk, 300),
      expected_impact: cleanText(item.expected_impact || item.expected_effect, 300),
      review_method: cleanText(item.review_method || item.review, 300)
    };
  }
  const text = cleanText(item, 700);
  return text ? {action_type:"verify", title:text, description:"", feasibility:"", constraints:"", tradeoffs:"", expected_impact:"", review_method:""} : null;
}

export function normalizeRiskItem(item) {
  if (item && typeof item === "object") {
    return {
      type: cleanText(item.type || item.kind, 40) === "opportunity" ? "opportunity" : "risk",
      title: cleanText(item.title || item.issue, 180) || "待核实事项",
      fact: cleanText(item.fact || item.evidence, 500),
      hypothesis: cleanText(item.hypothesis || item.assumption, 500),
      alternatives: stringList(item.alternatives || item.alternative_explanations, 6, 300),
      impact: cleanText(item.impact, 400),
      priority: cleanText(item.priority || item.severity, 40),
      verify_conditions: stringList(item.verify_conditions || item.verification, 6, 300)
    };
  }
  const text = cleanText(item, 600);
  return text ? {type:"risk", title:text, fact:"", hypothesis:"", alternatives:[], impact:"", priority:"", verify_conditions:[]} : null;
}

export function normalizeMarketReport(input, ctx = {}) {
  const data = input && typeof input === "object" ? input : {};
  const mj = data.market_judgment && typeof data.market_judgment === "object" ? data.market_judgment : {};
  const comp = data.competition && typeof data.competition === "object" ? data.competition : {};
  const own = data.own_impact && typeof data.own_impact === "object" ? data.own_impact : {};
  const dk = data.data_knowledge && typeof data.data_knowledge === "object" ? data.data_knowledge : {};
  const competitorList = Array.isArray(comp.competitors) ? comp.competitors.slice(0, 12).map(c => c && typeof c === "object" ? {
    name: cleanText(c.name || c.label, 120),
    asin: cleanText(c.asin, 20),
    position: cleanText(c.position, 160),
    share: cleanText(c.share || c.share_pct, 60),
    price: cleanText(c.price, 80),
    sales: cleanText(c.sales, 80),
    bsr: cleanText(c.bsr, 80),
    difference: cleanText(c.difference || c.note, 500)
  } : {name:cleanText(c, 120), asin:"", position:"", share:"", price:"", sales:"", bsr:"", difference:""}) : [];
  return reportSafeJson({
    summary: cleanText(data.summary || data.conclusion, 1400),
    market_judgment: {
      conclusion: cleanText(mj.conclusion || data.market_conclusion, 1000),
      trend: cleanText(mj.trend, 800),
      seasonality: cleanText(mj.seasonality, 800),
      coverage: cleanText(mj.coverage || mj.sample_coverage, 600),
      uncertainty: cleanText(mj.uncertainty, 600),
      evidence: stringList(mj.evidence, 10, 400)
    },
    competition: {
      conclusion: cleanText(comp.conclusion || comp.judgment, 1000),
      structure: cleanText(comp.structure || comp.landscape, 900),
      competitors: competitorList,
      evidence: stringList(comp.evidence, 10, 400)
    },
    risks_opportunities: (Array.isArray(data.risks_opportunities) ? data.risks_opportunities : []).slice(0, 12).map(normalizeRiskItem).filter(Boolean),
    own_impact: {
      summary: cleanText(own.summary || own.conclusion, 1000),
      price: cleanText(own.price || own.price_impact, 700),
      traffic_ads: cleanText(own.traffic_ads || own.traffic || own.ads, 700),
      sales_rank: cleanText(own.sales_rank || own.sales || own.rank, 700),
      inventory: cleanText(own.inventory, 700),
      profit: cleanText(own.profit, 700),
      plan: cleanText(own.plan || own.current_plan, 700),
      evidence: stringList(own.evidence, 10, 400)
    },
    recommendations: (Array.isArray(data.recommendations) ? data.recommendations : []).slice(0, 12).map(normalizeRecommendation).filter(Boolean),
    data_knowledge: {
      sources: stringList(dk.sources || data.sources, 12, 400),
      gaps: stringList(dk.gaps || data.data_gaps, 16, 400),
      knowledge_note: cleanText(dk.knowledge_note || dk.knowledge, 800),
      model_note: cleanText(dk.model_note || dk.statistics, 700)
    },
    forecasts: normalizeForecasts(data.forecasts || data.predictions),
    meta: {
      period: ctx.period ? `${ctx.period.start} 至 ${ctx.period.end}` : "",
      scope_version: ctx.scopeVersion || 0,
      generated_from: "仅基于系统提供的事实、估算、人工观察与规则；缺失已列数据缺口"
    }
  });
}

export function normalizeDeepReport(input, reportType = "") {
  const data = input && typeof input === "object" ? input : {};
  return reportSafeJson({
    summary: cleanText(data.summary || data.conclusion, 1400),
    facts: stringList(data.facts || data.confirmed_facts, 12, 500),
    findings: stringList(data.findings || data.key_findings || data.keyword_findings || data.listing_differences, 14, 600),
    hypotheses: stringList(data.hypotheses || data.inferred_hypotheses || data.interpretations, 10, 600),
    alternatives: stringList(data.alternatives || data.alternative_explanations, 10, 500),
    impacts: stringList(data.impacts || data.impact, 10, 600),
    opportunities: stringList(data.opportunities, 10, 600),
    pain_points: stringList(data.pain_points || data.review_pain_points, 12, 600),
    review_themes: stringList(data.review_themes || data.themes, 12, 500),
    keyword_notes: stringList(data.keyword_notes || data.keyword_structure || data.keyword_findings, 12, 500),
    timeline_interpretation: stringList(data.timeline_interpretation || data.rhythm_analysis, 12, 600),
    listing_differences: stringList(data.listing_differences, 12, 600),
    recommendations: (Array.isArray(data.recommendations) ? data.recommendations : Array.isArray(data.suggestions) ? data.suggestions : []).slice(0, 12).map(normalizeRecommendation).filter(Boolean),
    data_gaps: stringList(data.data_gaps || data.gaps, 16, 400),
    evidence: stringList(data.evidence, 16, 400),
    forecasts: normalizeForecasts(data.forecasts || data.predictions),
    meta: {report_type: reportType}
  });
}

export function normalizeDiscovery(input) {
  const data = input && typeof input === "object" ? input : {};
  const raw = Array.isArray(data.candidates) ? data.candidates : [];
  const seen = new Set();
  const candidates = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const asin = cleanText(item.asin, 20).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (asin && seen.has(asin)) continue;
    if (asin) seen.add(asin);
    const cat = ["direct", "target", "potential"].includes(cleanText(item.recommended_category || item.category, 40)) ? cleanText(item.recommended_category || item.category, 40) : "target";
    candidates.push({
      asin: /^[A-Z0-9]{10}$/.test(asin) ? asin : "",
      title: cleanText(item.title || item.name, 240),
      brand: cleanText(item.brand, 100),
      image_url: cleanText(item.image_url || item.image, 500),
      category_name: cleanText(item.category_name || item.category, 120),
      category_id: cleanText(item.category_id, 80),
      price: clampNumberText(item.price),
      price_currency: cleanText(item.price_currency || item.currency || "USD", 3).toUpperCase(),
      rating: clampNumberText(item.rating),
      reviews: clampNumberText(item.reviews || item.reviews_count),
      bsr: clampNumberText(item.bsr),
      match_reason: cleanText(item.match_reason || item.reason, 600),
      recommended_category: cat,
      data_gap: cleanText(item.data_gap || item.gaps, 400),
      source: "AI 候选（外部身份与字段待核实）"
    });
  }
  return {
    summary: cleanText(data.summary, 1000),
    search_directions: stringList(data.search_directions || data.directions || data.queries, 12, 400),
    candidates
  };
}

const contextText = context => JSON.stringify(context ?? {}, null, 2).slice(0, 24000);

export function buildMarketPrompt({context, question = ""}) {
  return `P04_PHASE2_MARKET
你是亚马逊美国站市场与竞品分析助手。只能基于下方“系统提供数据”中已经录入且标明来源/性质的事实、估算、人工观察、预警、当前目标与规则做分析；不得编造未提供的销量、价格、广告、库存、利润、评论或平台规则。缺失信息必须写入 data_gaps。不得自动修改方案、调价、投放或执行外部操作。
输出且仅输出合法 JSON 对象，结构必须为：
{"summary":"一句话总判断","market_judgment":{"conclusion":"市场判断","trend":"需求/趋势判断","seasonality":"季节性判断","coverage":"样本覆盖与代表性","uncertainty":"估算/缺口/不确定性","evidence":["引用事实"]},"competition":{"conclusion":"竞争格局判断","structure":"结构判断","competitors":[{"name":"","asin":"","position":"","share":"","price":"","sales":"","bsr":"","difference":"与自身差异"}],"evidence":[]},"risks_opportunities":[{"type":"risk或opportunity","title":"","fact":"已知事实","hypothesis":"待验证假设","alternatives":["其他解释"],"impact":"影响","priority":"高/中/低/待确认","verify_conditions":["需要核实的数据"]}],"own_impact":{"summary":"","price":"售价影响","traffic_ads":"流量/广告影响","sales_rank":"销量/排名影响","inventory":"库存影响","profit":"利润影响（缺成本时说明待核实）","plan":"与当前目标/生效计划关系","evidence":[]},"recommendations":[{"action_type":"observe/verify/task/price/ad/plan","title":"","description":"","feasibility":"可行性","constraints":"约束","tradeoffs":"代价与风险","expected_impact":"预期影响（未评估须注明）","review_method":"复盘验证方法"}],"data_knowledge":{"sources":[],"gaps":[],"knowledge_note":"仅引用提供的规则或说明未接入","model_note":"统计口径/样本说明"},"forecasts":[{"metric":"","horizon":"","scenario":"情景条件","direction":"上升/下降/震荡/不确定","range_text":"不伪造精确数值时写待验证","rationale":"依据","confidence":"高/中/低/待确认","alternatives":["其他情景"],"verify_conditions":["验证条件"]}]}
用户问题：${cleanText(question, 800) || "请综合判断当前监控市场的趋势、竞争格局、风险机会及对自身的影响，并给出可执行但需人工确认的建议。"}
系统提供数据：
${contextText(context)}`;
}

export function buildDiscoveryPrompt({context, criteria = "", candidatePool = ""}) {
  return `P04_PHASE2_DISCOVERY
你是亚马逊美国站竞品发现助手。基于系统提供市场定义与用户补充条件，给出可人工核实的候选竞品、依据与数据缺口。不得声称已实时访问 Amazon 或已核实 ASIN；所有候选字段均为“AI 候选（外部身份与字段待核实）”，必须经人工进一步核实后才能纳入监控，未确认候选不进入市场需求样本。
如果用户提供权威候选池，只可从候选池选择/排序；否则只输出合理的搜索方向与待核实候选，禁止编造评分、评论、销量、排名等精确字段——未知字段留空字符串并在 data_gap 说明。
只输出合法 JSON：
{"summary":"","search_directions":["类目/关键词/价格带/属性检索方向"],"candidates":[{"asin":"10位ASIN或空字符串","title":"","brand":"","image_url":"","category_name":"","category_id":"","price":"仅填写用户提供或明确估算并写缺口","price_currency":"USD","rating":"","reviews":"","bsr":"","match_reason":"匹配理由","recommended_category":"direct/target/potential","data_gap":"待核实字段"}]}
市场定义与现有样本：
${contextText(context)}
用户补充条件：${cleanText(criteria, 1200) || "无"}
用户提供的已核实候选池（可为空）：
${cleanText(candidatePool, 4000) || "未提供；请仅提供检索方向与待核实候选，不要伪造具体数据。"}`;
}

export function buildKeywordPrompt({context}) {
  return `P04_PHASE2_KEYWORDS
你是亚马逊美国站竞品关键词分析助手。只依据系统提供的已核实/估算关键词观察数据（自然排名、广告排名、观察日、来源）分析；广告花费、预算、点击、转化、ACOS 等未提供时必须标为待核实，不得编造。区分事实、推测与其他解释。输出合法 JSON：
{"summary":"","facts":[],"findings":["关键词覆盖/排名差异"],"keyword_notes":[],"hypotheses":["可能原因"],"alternatives":["其他解释"],"impacts":["对自身影响"],"recommendations":["建议，可为字符串或对象"],"data_gaps":[],"evidence":[],"forecasts":[{"metric":"关键词排名/流量","horizon":"","scenario":"","direction":"","range_text":"","rationale":"","confidence":"","alternatives":[],"verify_conditions":[]}]}
系统提供数据：
${contextText(context)}`;
}

export function buildListingPrompt({context}) {
  return `P04_PHASE2_LISTING
你是亚马逊美国站 Listing 与评论分析助手。只依据系统提供的已授权 Listing 快照与真实评论摘录分析卖点、Listing 差异、评论痛点与机会；不得生成不存在的评论、评分、销量或历史。无法验证的归因写入 hypotheses/alternatives，不得当事实。输出合法 JSON：
{"summary":"","facts":[],"listing_differences":[],"review_themes":[],"pain_points":["评论痛点"],"opportunities":[],"hypotheses":[],"alternatives":[],"recommendations":["建议，可为字符串或对象"],"data_gaps":[],"evidence":[],"forecasts":[{"metric":"评分/口碑","horizon":"","scenario":"","direction":"","range_text":"","rationale":"","confidence":"","alternatives":[],"verify_conditions":[]}]}
系统提供数据：
${contextText(context)}`;
}

export function buildRhythmPrompt({context}) {
  return `P04_PHASE2_RHYTHM
你是亚马逊美国站竞品运营节奏分析与预测助手。只依据系统提供的真实观察事件、价格/销量/排名/评分变化与已知起止日期，分析可能节奏、策略、原因、其他解释与对自身影响。未知活动起止日期、内部广告投入、预算、库存等不得编造；任何预测必须标明情景、依据、置信度与验证条件，不得当作事实。输出合法 JSON：
{"summary":"","facts":[],"timeline_interpretation":[],"hypotheses":["节奏/策略假设"],"alternatives":["其他解释"],"impacts":["对自身影响"],"recommendations":["建议，可为字符串或对象"],"data_gaps":[],"evidence":[],"forecasts":[{"metric":"价格/销量/排名/活动节奏","horizon":"","scenario":"","direction":"","range_text":"","rationale":"","confidence":"","alternatives":[],"verify_conditions":[]}]}
系统提供数据：
${contextText(context)}`;
}

export function buildAlertPrompt({context}) {
  return `P04_PHASE2_ALERT
你是亚马逊美国站市场预警分析助手。只依据系统提供的预警事实、证据、周期与来源，解释可能影响、其他解释、建议核实项与处理建议；不得伪造外部数据或确定因果。输出合法 JSON：
{"summary":"","facts":[],"findings":["事实与影响"],"hypotheses":["可能原因"],"alternatives":["其他解释"],"impacts":["影响对象与范围"],"recommendations":["处理/核实建议，可为字符串或对象"],"data_gaps":[],"evidence":[],"forecasts":[{"metric":"","horizon":"","scenario":"","direction":"","range_text":"","rationale":"","confidence":"","alternatives":[],"verify_conditions":[]}]}
系统提供数据：
${contextText(context)}`;
}

export function buildTrendNodePrompt({context}) {
  return `P04_PHASE2_TREND
你是亚马逊美国站趋势节点分析助手。只依据系统提供的真实观察节点、同期其他指标、活动事实/迹象与关联预警，解释节点变化、可能原因、其他解释、对自身影响及后续需验证条件；预测必须与历史事实分层且标注情景与置信度。输出合法 JSON：
{"summary":"","facts":[],"findings":["节点变化与证据"],"hypotheses":["可能原因"],"alternatives":["其他解释"],"impacts":["对自身影响"],"recommendations":["建议，可为字符串或对象"],"data_gaps":[],"evidence":[],"forecasts":[{"metric":"","horizon":"","scenario":"","direction":"","range_text":"","rationale":"","confidence":"","alternatives":[],"verify_conditions":[]}]}
系统提供数据：
${contextText(context)}`;
}

const escHtml = (esc, value) => esc(cleanText(value, 2000));
const listOrNone = (esc, items, empty = "未提供", max = 20) => {
  const arr = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!arr.length) return `<p class="muted">${escHtml(esc, empty)}</p>`;
  return `<ul class="m4-ai-list">${arr.slice(0, max).map(item => `<li>${escHtml(esc, item)}</li>`).join("")}</ul>`;
};
const textOrNone = (esc, value, empty = "未提供") => cleanText(value) ? `<p>${escHtml(esc, value)}</p>` : `<p class="muted">${escHtml(esc, empty)}</p>`;

export function renderForecasts(forecasts, esc, title = "AI 预测（情景推演，非事实）") {
  const list = Array.isArray(forecasts) ? forecasts.filter(Boolean) : [];
  if (!list.length) return "";
  return `<div class="m4-ai-forecast"><h4>${escHtml(esc, title)}</h4><p class="field-note">预测与历史事实分层展示：以下为模型基于情景的分析，不是确定事实或精确销量/排名承诺；需按验证条件复核。</p>${list.map(f => `<div class="m4-forecast-card"><strong>${escHtml(esc, f.metric || "指标")} · ${escHtml(esc, f.horizon || "待定周期")} · ${escHtml(esc, f.scenario || "未设情景")}</strong><p>方向：${escHtml(esc, f.direction || "不确定")}${f.range_text ? ` · 区间/幅度：${escHtml(esc, f.range_text)}` : ""}${f.confidence ? ` · 置信度：${escHtml(esc, f.confidence)}` : ""}</p>${f.rationale ? `<p>依据：${escHtml(esc, f.rationale)}</p>` : ""}${f.alternatives?.length ? `<p>其他情景：${f.alternatives.map(x => escHtml(esc, x)).join("；")}</p>` : ""}${f.verify_conditions?.length ? `<p>验证条件：${f.verify_conditions.map(x => escHtml(esc, x)).join("；")}</p>` : ""}</div>`).join("")}</div>`;
}

export function renderMarketReport(report, esc) {
  const r = report && typeof report === "object" ? report : {};
  const mj = r.market_judgment || {}, comp = r.competition || {}, own = r.own_impact || {}, dk = r.data_knowledge || {};
  const risks = Array.isArray(r.risks_opportunities) ? r.risks_opportunities : [];
  const recs = Array.isArray(r.recommendations) ? r.recommendations : [];
  const compRows = Array.isArray(comp.competitors) ? comp.competitors.map(c => `<tr><td>${escHtml(esc, c.name || c.asin)}<small>${escHtml(esc, c.asin || "")}</small></td><td>${escHtml(esc, c.position || "—")}</td><td>${escHtml(esc, c.share || "—")}</td><td>${escHtml(esc, c.price || "—")}</td><td>${escHtml(esc, c.sales || "—")}</td><td>${escHtml(esc, c.bsr || "—")}</td><td>${escHtml(esc, c.difference || "—")}</td></tr>`).join("") : "";
  return `<div class="m4-ai-report">
    <section class="m4-ai-view"><h3>1. 市场判断</h3>${textOrNone(esc, r.summary, "模型未返回总判断")}
      <dl class="kv drawer-kv"><dt>结论</dt><dd>${textOrNone(esc, mj.conclusion, "未提供")}</dd><dt>趋势</dt><dd>${textOrNone(esc, mj.trend, "未提供")}</dd><dt>季节性</dt><dd>${textOrNone(esc, mj.seasonality, "未提供")}</dd><dt>样本覆盖 / 代表性</dt><dd>${textOrNone(esc, mj.coverage, "未提供")}</dd><dt>估算 / 不确定性</dt><dd>${textOrNone(esc, mj.uncertainty, "未提供")}</dd></dl>
      <h4>证据</h4>${listOrNone(esc, mj.evidence, "未引用证据")}
    </section>
    <section class="m4-ai-view"><h3>2. 竞争格局判断</h3>${textOrNone(esc, comp.conclusion, "未提供")}${comp.structure ? `<p>${escHtml(esc, comp.structure)}</p>` : ""}
      ${compRows ? `<div class="table-scroll"><table class="product-table"><thead><tr><th>竞品</th><th>定位</th><th>样本份额</th><th>售价</th><th>销量</th><th>BSR</th><th>与自身差异</th></tr></thead><tbody>${compRows}</tbody></table></div>` : `<p class="muted">未提供结构化竞品对比。</p>`}
      <h4>证据</h4>${listOrNone(esc, comp.evidence, "未引用证据")}
    </section>
    <section class="m4-ai-view"><h3>3. 风险与机会</h3>
      ${risks.length ? risks.map(item => `<div class="m4-ai-item"><strong><span class="status-tag ${item.type === "opportunity" ? "ok" : "warn"} small">${item.type === "opportunity" ? "机会" : "风险"}</span> ${escHtml(esc, item.title)}${item.priority ? ` · 优先级 ${escHtml(esc, item.priority)}` : ""}</strong><p>事实：${escHtml(esc, item.fact || "未提供")}</p><p>待验证假设：${escHtml(esc, item.hypothesis || "未提供")}</p>${item.alternatives?.length ? `<p>其他解释：${item.alternatives.map(x => escHtml(esc, x)).join("；")}</p>` : ""}<p>影响：${escHtml(esc, item.impact || "未提供")}</p>${item.verify_conditions?.length ? `<p>验证条件：${item.verify_conditions.map(x => escHtml(esc, x)).join("；")}</p>` : ""}</div>`).join("") : `<p class="muted">未返回风险或机会项。</p>`}
    </section>
    <section class="m4-ai-view"><h3>4. 对自身的影响</h3>${textOrNone(esc, own.summary, "未提供")}
      <dl class="kv drawer-kv"><dt>价格</dt><dd>${textOrNone(esc, own.price, "待核实")}</dd><dt>流量 / 广告</dt><dd>${textOrNone(esc, own.traffic_ads, "待核实")}</dd><dt>销量 / 排名</dt><dd>${textOrNone(esc, own.sales_rank, "待核实")}</dd><dt>库存</dt><dd>${textOrNone(esc, own.inventory, "待核实")}</dd><dt>利润</dt><dd>${textOrNone(esc, own.profit, "待核实")}</dd><dt>当前目标 / 生效方案</dt><dd>${textOrNone(esc, own.plan, "未提供")}</dd></dl>
      <h4>证据</h4>${listOrNone(esc, own.evidence, "未引用证据")}
    </section>
    <section class="m4-ai-view"><h3>5. 运营建议</h3>
      ${recs.length ? recs.map(rec => `<div class="m4-ai-item"><strong>${escHtml(esc, rec.title)} <span class="status-tag small">${escHtml(esc, rec.action_type)}</span></strong><p>${escHtml(esc, rec.description || "未提供说明")}</p><p class="field-note">可行性：${escHtml(esc, rec.feasibility || "待评估")} · 约束：${escHtml(esc, rec.constraints || "待核实")} · 代价/权衡：${escHtml(esc, rec.tradeoffs || "待评估")} · 预期影响：${escHtml(esc, rec.expected_impact || "待评估")} · 复盘：${escHtml(esc, rec.review_method || "待确认")}</p></div>`).join("") : `<p class="muted">未返回建议。</p>`}
      <p class="field-note">AI 建议不会自动执行；需人工确认后通过 09 任务或 P03 候选方案流程推进，不直接修改生效方案或外部平台。</p>
    </section>
    <section class="m4-ai-view"><h3>6. 数据与知识</h3>
      <dl class="kv drawer-kv"><dt>引用来源</dt><dd>${Array.isArray(dk.sources) && dk.sources.length ? dk.sources.map(x => escHtml(esc, x)).join("<br>") : "未引用来源"}</dd><dt>数据缺口</dt><dd>${Array.isArray(dk.gaps) && dk.gaps.length ? dk.gaps.map(x => escHtml(esc, x)).join("<br>") : "模型未列缺口（仍以系统数据可用性为准）"}</dd><dt>知识 / 规则</dt><dd>${escHtml(esc, dk.knowledge_note || "P10 知识库未接入；仅使用系统提供的已核实规则")}</dd><dt>统计 / 模型说明</dt><dd>${escHtml(esc, dk.model_note || "基于已录入观测与确定性统计")}</dd></dl>
    </section>
    ${renderForecasts(r.forecasts, esc)}
  </div>`;
}

export function renderDeepReport(report, esc, reportType = "") {
  const r = report && typeof report === "object" ? report : {};
  const hasAny = [r.summary, r.findings?.length, r.facts?.length, r.hypotheses?.length, r.recommendations?.length, r.forecasts?.length].some(Boolean);
  if (!hasAny) return `<p class="muted">报告缺少可展示结构。</p>`;
  const section = (title, value, empty) => `<div class="m4-ai-view"><h4>${escHtml(esc, title)}</h4>${listOrNone(esc, value, empty)}</div>`;
  return `<div class="m4-ai-report">
    <section class="m4-ai-view"><h3>综合判断</h3>${textOrNone(esc, r.summary, "模型未返回判断")}</section>
    ${r.facts?.length ? section("已知事实", r.facts, "") : ""}
    ${r.keyword_notes?.length ? section("关键词结构 / 排名观察", r.keyword_notes, "") : ""}
    ${r.listing_differences?.length ? section("Listing 差异", r.listing_differences, "") : ""}
    ${r.review_themes?.length ? section("评论主题", r.review_themes, "") : ""}
    ${r.pain_points?.length ? section("评论痛点", r.pain_points, "") : ""}
    ${r.opportunities?.length ? section("机会", r.opportunities, "") : ""}
    ${r.timeline_interpretation?.length ? section("运营节奏解释", r.timeline_interpretation, "") : ""}
    ${r.findings?.length ? section("分析发现", r.findings, "") : ""}
    ${r.hypotheses?.length ? section("待验证假设", r.hypotheses, "无假设") : ""}
    ${r.alternatives?.length ? section("其他解释", r.alternatives, "无其他解释") : ""}
    ${r.impacts?.length ? section("影响", r.impacts, "") : ""}
    ${r.recommendations?.length ? `<div class="m4-ai-view"><h4>建议（不自动执行）</h4>${r.recommendations.map(rec => `<div class="m4-ai-item"><strong>${escHtml(esc, rec.title)} <span class="status-tag small">${escHtml(esc, rec.action_type)}</span></strong><p>${escHtml(esc, rec.description || "未提供说明")}</p>${rec.constraints || rec.tradeoffs || rec.expected_impact || rec.review_method ? `<p class="field-note">约束：${escHtml(esc, rec.constraints || "待核实")} · 代价：${escHtml(esc, rec.tradeoffs || "待评估")} · 预期：${escHtml(esc, rec.expected_impact || "待评估")} · 复盘：${escHtml(esc, rec.review_method || "待确认")}</p>` : ""}</div>`).join("")}</div>` : ""}
    ${r.data_gaps?.length ? section("数据缺口", r.data_gaps, "") : ""}
    ${r.evidence?.length ? section("证据引用", r.evidence, "") : ""}
    ${renderForecasts(r.forecasts, esc)}
  </div>`;
}