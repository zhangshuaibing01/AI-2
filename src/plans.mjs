import { loadP03Phase2Data, handleP03Phase2Action, renderP03Phase2 } from "./p03_phase2.mjs";

const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export const planDimensions = ["参考价维护","促销活动","日常售价","广告推广","小类目排名","关键词排名","销量目标","库存与货件","利润与复盘"];
export const p03GoalTypes = ["综合目标","促销活动","日常售价","销量目标","小类目BSR","关键词自然排名","关键词广告排名","广告效率","利润目标","库存目标"];
export const p03GoalPriorities = ["高","中","低"];
export const p03PlanTypes = ["单项计划","组合计划","年度计划","阶段计划"];
export const p03GoalStatusLabels = {draft:"草稿",candidate:"待审核",active:"已生效",archived:"历史版本",rejected:"已驳回"};
export const p03PlanStatusLabels = {draft:"草稿",candidate:"候选方案",pending_review:"待审核",active:"生效中",archived:"历史版本",rejected:"已驳回"};
const p03StageDirections = ["市场准备","新品测试","推广增长","稳定经营","利润优化","其他方向"];
const p03PlanStatusEditable = status => status === "draft" || status === "candidate";
const p03TaskPriorities = ["","普通","重要","紧急"];

function parameters(owner, scope) {
  if (!Number.isInteger(owner) || !scope || ![scope.connectionName, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku].every(value => typeof value === "string" && value.trim())) {
    throw new Error("商品身份不完整，无法保存计划。");
  }
  return [owner, scope.connectionName, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku];
}

// Caller must resolve this scope from the currently authorized product on every request.
export async function listPlanDrafts(db, owner, scope) {
  const rows = await db.prepare(`SELECT id,title,goal,start_day,end_day,assumptions,dimension,updated_at FROM plan_drafts
    WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?
    ORDER BY updated_at DESC,id LIMIT 50`).bind(...parameters(owner, scope)).all();
  return rows.results;
}

export async function savePlanDraft(db, owner, scope, form) {
  const identity = parameters(owner, scope);
  const dimension = form.dimension || "";
  if (dimension && !planDimensions.includes(dimension)) throw new Error("请选择有效的运营维度。");
  const id = String(form.id || "");
  const title = String(form.title || "").trim();
  const goal = String(form.goal || "").trim();
  const start = String(form.start_day || "");
  const end = String(form.end_day || "");
  const assumptions = String(form.assumptions || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
      !title || title.length > 120 || !goal || goal.length > 2000 ||
      !validDay(start) || !validDay(end) || start > end || assumptions.length > 2000) {
    throw new Error("请检查计划名称、目标、日期和假设。");
  }
  const result = await db.prepare(`INSERT INTO plan_drafts
    (id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,title,goal,start_day,end_day,assumptions,dimension)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,goal=excluded.goal,start_day=excluded.start_day,
      end_day=excluded.end_day,dimension=excluded.dimension,assumptions=excluded.assumptions,updated_at=unixepoch()
    WHERE owner_id=excluded.owner_id AND connection_name=excluded.connection_name AND customer_id=excluded.customer_id
      AND store_id=excluded.store_id AND marketplace_id=excluded.marketplace_id AND asin=excluded.asin AND sku=excluded.sku`)
    .bind(id, ...identity, title, goal, start, end, assumptions, dimension).run();
  if (!result.meta.changes) throw new Error("计划草稿不在当前授权范围。");
}

const dayMs = 86400000;
const iso = timestamp => new Date(timestamp).toISOString().slice(0,10);

function period(scale,focus) {
  const date = new Date(focus);
  const y = date.getUTCFullYear(), m = date.getUTCMonth();
  const day = Date.parse(focus);
  if (scale === "year") return [Date.UTC(y,0,1),Date.UTC(y+1,0,1)];
  if (scale === "month") return [Date.UTC(y,m,1),Date.UTC(y,m+1,1)];
  if (scale === "week") {
    const monday = day - ((date.getUTCDay()+6)%7)*dayMs;
    return [monday,monday+7*dayMs];
  }
  return [day,day+dayMs];
}

export function calendarPanel(url,drafts,selected,escapeText) {
  const params=url.searchParams;
  const scales={year:"年",month:"月",week:"周",day:"日"};
  const scale=Object.hasOwn(scales,params.get("scale"))?params.get("scale"):"year";
  const focus=validDay(params.get("day") || "") && /^[1-9]/.test(params.get("day")) ? params.get("day") : iso(Date.now());
  const [start,end]=period(scale,focus);
  const link=(values)=>{
    const q=new URLSearchParams(params);
    for(const [name,value] of Object.entries(values)) q.set(name,value);
    return escapeText("/products/plan?"+q.toString())+"#rhythm";
  };
  const units=Object.entries(scales).map(([key,label])=>`<a href="${link({scale:key,day:focus})}" ${scale===key?'aria-current="page"':""}>${label}</a>`).join("");
  const ticks=[];
  let count=scale==="year"?12:scale==="month"?Math.round((end-start)/dayMs):scale==="week"?7:8;
  for(let i=0;i<count;i++){
    const label=scale==="year"?(i+1)+"月":scale==="day"?String(i*3).padStart(2,"0")+":00":scale==="week"?iso(start+i*dayMs).slice(5):String(i+1);
    ticks.push(`<span>${label}</span>`);
  }
  const names=[...planDimensions];
  if(drafts.some(d=>!d.dimension)) names.push("未分类草稿");
  const lanes=names.map(name=>{
    const items=drafts.filter(d=>(d.dimension || "未分类草稿")===name && d.start_day<=iso(end-1) && d.end_day>=iso(start));
    const bars=items.map(d=>{
      const left=100*Math.max(0,Date.parse(d.start_day)-start)/(end-start);
      const right=100*Math.min(end-start,Date.parse(d.end_day)+dayMs-start)/(end-start);
      return `<div class="plan-track"><a class="plan-bar" style="margin-left:${left}%;width:${right-left}%" href="#draft-${escapeText(d.id)}" aria-label="${escapeText(d.title)} 草稿">${escapeText(d.title)}</a></div>`;
    }).join("");
    return `<div class="plan-row"><strong>${name}</strong><div>${bars}</div></div>`;
  }).join("");
  const hidden=Array.from(params).filter(([k])=>["store","asin","sku"].includes(k)).map(([k,v])=>`<input type="hidden" name="${k}" value="${escapeText(v)}">`).join("");
  return `<section id="rhythm"><div class="plan-head"><h2>运营节奏图</h2><nav aria-label="时间尺度">${units}</nav></div>
  <div class="plan-controls"><a href="${link({day:iso(start-dayMs)})}">上一周期</a><strong>${iso(start)} — ${iso(end-1)}</strong><a href="${link({day:iso(end)})}">下一周期</a><a href="${link({day:iso(Date.now())})}">今天</a>
  <form action="/products/plan#rhythm">${hidden}<input type="hidden" name="scale" value="${scale}"><input aria-label="跳转日期" type="date" name="day" value="${focus}" required><button>跳转</button></form></div>
  <p>${selected?"预览最近 50 份草稿的计划区间，点击时间条查看目标与假设。":"选择店铺和商品后，可在时间轴上查看和创建计划草稿。"}</p>
  <div class="plan-scroll"><div class="plan-grid" style="--ticks:${count}"><div class="plan-row"><strong>运营维度</strong><div class="plan-ticks">${ticks.join("")}</div></div>${lanes}</div></div></section>`;
}

// ---------------- P03 core lifecycle helpers ----------------

const enc = new TextEncoder();
const hexOf = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
async function shaHex(value) {
  return hexOf(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}
async function dbAll(db, sql, ...args) {
  const result = await db.prepare(sql).bind(...args).all();
  return result.results || [];
}
async function dbFirst(db, sql, ...args) {
  return await db.prepare(sql).bind(...args).first();
}
async function dbRun(db, sql, ...args) {
  return await db.prepare(sql).bind(...args).run();
}
const parseJson = (raw, fallback) => {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch { return fallback; }
};
const cleanLimit = (value, max, label) => {
  const text = String(value ?? "").trim();
  if (text.length > max) throw new Error(label + "不能超过 " + max + " 个字符。");
  return text;
};
const parseNumeric = (value, label, required = false) => {
  const text = String(value ?? "").trim();
  if (!text) {
    if (required) throw new Error("请填写" + label + "。");
    return "";
  }
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text)) throw new Error(label + "需为非负数字。");
  return text;
};
const parseLines = (value, maxLines, maxEach, label) => {
  const lines = String(value ?? "").split(/\r?\n/).map(item => item.trim()).filter(Boolean);
  if (lines.length > maxLines) throw new Error(label + "最多填写 " + maxLines + " 项。");
  if (lines.some(line => line.length > maxEach)) throw new Error(label + "单项不能超过 " + maxEach + " 个字符。");
  return lines;
};
const parseSecondaryLines = value => {
  const lines = String(value ?? "").split(/\r?\n/).map(item => item.trim()).filter(Boolean);
  if (lines.length > 12) throw new Error("辅助目标最多填写 12 项。");
  if (lines.some(line => line.length > 400)) throw new Error("单条辅助目标不能超过 400 个字符。");
  return lines.map(line => {
    const parts = line.replaceAll("｜", "|").split("|").map(part => part.trim());
    return {type:parts[0] || "辅助目标", target:parts[1] || "", unit:parts[2] || "", period:parts[3] || "", condition:parts.slice(4).join(" | ")};
  });
};
const secondaryToText = list => (Array.isArray(list) ? list : []).map(item => [item.type, item.target, item.unit, item.period, item.condition].filter((value, index) => index < 4 || value).join(" | ")).join("\n");
const linesToText = list => (Array.isArray(list) ? list : []).join("\n");
const scopeClause = "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?";

const decorateGoal = row => ({
  ...row,
  secondary: parseJson(row.secondary_json, []),
  constraints: parseJson(row.constraints_json, {}),
  conditions: parseJson(row.conditions_json, {fixed:[], optimizable:[], unknown:[]})
});
const decoratePlan = row => ({
  ...row,
  constraints: parseJson(row.constraints_json, {}),
  items: [],
  reviews: [],
  links: []
});

export async function loadP03Data(db, owner, scope) {
  const args = parameters(owner, scope);
  let goals = [], plans = [], items = [], reviews = [], links = [], events = [];
  try {
    goals = (await dbAll(db, "SELECT * FROM operation_goals WHERE " + scopeClause + " ORDER BY version DESC,created_at DESC,id DESC LIMIT 100", ...args)).map(decorateGoal);
    plans = (await dbAll(db, "SELECT * FROM operation_plans WHERE " + scopeClause + " ORDER BY version DESC,created_at DESC,id DESC LIMIT 100", ...args)).map(decoratePlan);
    items = await dbAll(db, `SELECT i.* FROM operation_plan_items i JOIN operation_plans p ON p.id=i.plan_id
      WHERE p.owner_id=? AND p.connection_name=? AND p.customer_id=? AND p.store_id=? AND p.marketplace_id=? AND p.asin=? AND p.sku=?
      ORDER BY i.plan_id,i.sort_order,i.start_day,i.id`, ...args);
    reviews = await dbAll(db, `SELECT r.* FROM operation_plan_reviews r JOIN operation_plans p ON p.id=r.plan_id
      WHERE p.owner_id=? AND p.connection_name=? AND p.customer_id=? AND p.store_id=? AND p.marketplace_id=? AND p.asin=? AND p.sku=?
      ORDER BY r.created_at DESC,r.id DESC LIMIT 300`, ...args);
    links = await dbAll(db, `SELECT l.*,t.title AS task_title,t.status AS task_status,t.planned_day AS task_planned_day,
        t.priority AS task_priority,t.executor AS task_executor,t.started_at AS task_started_at,t.completed_at AS task_completed_at,
        t.product_ref AS task_product_ref
      FROM operation_plan_task_links l JOIN operation_plans p ON p.id=l.plan_id
      LEFT JOIN tasks t ON t.id=l.task_id AND t.owner_id=p.owner_id
      WHERE p.owner_id=? AND p.connection_name=? AND p.customer_id=? AND p.store_id=? AND p.marketplace_id=? AND p.asin=? AND p.sku=?
      ORDER BY l.created_at DESC,l.task_id`, ...args);
    events = await dbAll(db, "SELECT * FROM operation_plan_events WHERE " + scopeClause + " ORDER BY created_at DESC,id DESC LIMIT 300", ...args);
  } catch {
    goals = []; plans = []; items = []; reviews = []; links = []; events = [];
  }
  const planMap = new Map(plans.map(plan => [plan.id, plan]));
  for (const item of items) {
    const plan = planMap.get(item.plan_id);
    if (plan) plan.items.push(item);
  }
  for (const review of reviews) {
    const plan = planMap.get(review.plan_id);
    if (plan) plan.reviews.push(review);
  }
  for (const link of links) {
    const plan = planMap.get(link.plan_id);
    if (plan) plan.links.push(link);
  }
  let phase2 = {facts:[], rules:[], analyses:[], aiRuns:[], itemContexts:[]};
  try { phase2 = await loadP03Phase2Data(db, owner, scope); } catch {}
  return {goals, plans, items, reviews, links, events, ...phase2};
}

async function getGoal(db, owner, scope, id) {
  if (!id) return null;
  return await dbFirst(db, "SELECT * FROM operation_goals WHERE id=? AND " + scopeClause, id, ...parameters(owner, scope));
}
async function getPlan(db, owner, scope, id) {
  if (!id) return null;
  return await dbFirst(db, "SELECT * FROM operation_plans WHERE id=? AND " + scopeClause, id, ...parameters(owner, scope));
}
async function listPlanItems(db, planId) {
  return await dbAll(db, "SELECT * FROM operation_plan_items WHERE plan_id=? ORDER BY sort_order,start_day,id", planId);
}
async function insertEvent(db, owner, scope, entityType, entityId, planId, eventType, note, actor = "管理员") {
  await dbRun(db, `INSERT INTO operation_plan_events(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,entity_type,entity_id,plan_id,event_type,note,actor)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    crypto.randomUUID(), ...parameters(owner, scope), entityType, entityId, planId || "", eventType, String(note || "").slice(0, 1000), actor);
}
async function insertReview(db, plan, action, actor, opinion) {
  await dbRun(db, `INSERT INTO operation_plan_reviews(id,plan_id,action,actor,opinion,plan_version,target_goal_id)
    VALUES(?,?,?,?,?,?,?)`, crypto.randomUUID(), plan.id, action, actor, String(opinion || "").slice(0, 1000), plan.version || 0, plan.target_goal_id || "");
}

const qmarks = count => Array.from({length: count}, () => "?").join(",");
const p03Fail = (message, params = {}, hash = "#w02-drawer") => {
  const error = new Error(message);
  error.p03 = true;
  error.params = {...params, p03_error:message};
  error.hash = hash;
  return error;
};

function parseGoalForm(form) {
  const get = name => String(form.get(name) ?? "").trim();
  const name = cleanLimit(get("name"), 120, "目标名称");
  if (!name) throw new Error("请填写目标名称（最多 120 字）。");
  const stage = get("stage");
  if (!p03StageDirections.includes(stage)) throw new Error("请选择有效的阶段方向。");
  const goalType = get("goal_type");
  if (!p03GoalTypes.includes(goalType)) throw new Error("请选择有效的目标类型。");
  const periodStart = get("period_start"), periodEnd = get("period_end");
  if (!validDay(periodStart) || !validDay(periodEnd) || periodStart > periodEnd) throw new Error("请填写有效的目标周期，开始日期不能晚于结束日期。");
  const keyDate = get("key_date");
  if (keyDate && !validDay(keyDate)) throw new Error("关键日期格式无效。");
  const priority = p03GoalPriorities.includes(get("priority")) ? get("priority") : "高";
  const targetPrice = parseNumeric(get("target_price"), "目标售价");
  const currency = cleanLimit(get("currency") || "USD", 10, "币种").toUpperCase() || "USD";
  const targetValue = cleanLimit(get("target_value"), 80, "目标值");
  const unit = cleanLimit(get("unit"), 40, "目标单位");
  const source = cleanLimit(get("source"), 200, "目标来源");
  const attainment = cleanLimit(get("attainment"), 1000, "达成条件");
  const basis = cleanLimit(get("basis"), 2000, "目标依据");
  const changeReason = cleanLimit(get("change_reason"), 500, "修订原因");
  const secondary = parseSecondaryLines(get("secondary_lines"));
  const constraints = {
    min_price: parseNumeric(get("min_price"), "最低允许售价"),
    max_ad_budget: parseNumeric(get("max_ad_budget"), "最高广告预算"),
    min_profit: parseNumeric(get("min_profit"), "最低利润"),
    safety_stock: parseNumeric(get("safety_stock"), "安全库存"),
    replenishment: cleanLimit(get("replenishment"), 200, "补货能力"),
    risk_limit: cleanLimit(get("risk_limit"), 300, "风险限制")
  };
  const naturalText = cleanLimit(get("natural_text"), 4000, "自然语言目标");
  const conditions = {
    fixed: parseLines(get("fixed_conditions"), 10, 200, "固定条件"),
    optimizable: parseLines(get("optimizable_conditions"), 10, 200, "可优化目标"),
    unknown: parseLines(get("unknown_conditions"), 10, 200, "待核实事项"),
    original_text: naturalText
  };
  return {name, stage, goalType, periodStart, periodEnd, keyDate, priority, targetPrice, currency, targetValue, unit, source, attainment, basis, changeReason, secondary, constraints, conditions};
}

async function saveGoalAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const get = name => String(params.get(name) ?? "").trim();
  const intent = get("intent") === "candidate" ? "candidate" : "draft";
  const parsed = parseGoalForm(params);
  const existingId = get("id");
  const wizardReturn = params.get("return_to") === "wizard";
  const backGoal = (id, tab) => wizardReturn
    ? {params:{wizard:1, wstep:1, aid:get("aid"), goal_id:id, saved:1}, hash:"#w06-wizard"}
    : {params:{goal_panel:1, gtab:tab, goal_id:id, saved:1}, hash:"#w01-drawer"};
  if (existingId) {
    const existing = await getGoal(db, owner, scope, existingId);
    if (!existing) throw p03Fail("目标版本不存在或不在当前授权范围。", {goal_panel:1, gtab:"main"}, "#w01-drawer");
    if (existing.status !== "draft") throw p03Fail("该目标版本已提交或生效，不可直接修改，请另存新版本。", {goal_panel:1, gtab:"history", goal_id:existing.id}, "#w01-drawer");
    await dbRun(db, `UPDATE operation_goals SET name=?,stage=?,goal_type=?,period_start=?,period_end=?,key_date=?,target_price=?,currency=?,target_value=?,unit=?,source=?,attainment=?,priority=?,secondary_json=?,constraints_json=?,conditions_json=?,basis=?,change_reason=?,status=?,submitted_at=CASE WHEN ?='candidate' THEN unixepoch() ELSE submitted_at END,updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='draft'`,
      parsed.name, parsed.stage, parsed.goalType, parsed.periodStart, parsed.periodEnd, parsed.keyDate, parsed.targetPrice, parsed.currency, parsed.targetValue, parsed.unit, parsed.source, parsed.attainment, parsed.priority,
      JSON.stringify(parsed.secondary), JSON.stringify(parsed.constraints), JSON.stringify(parsed.conditions), parsed.basis, parsed.changeReason, intent, intent, existing.id, owner);
    await insertEvent(db, owner, scope, "goal", existing.id, "", intent === "candidate" ? "goal_submitted" : "goal_draft_saved", parsed.changeReason || (intent === "candidate" ? "提交目标候选审核" : "保存目标草案"));
    return backGoal(existing.id, intent === "candidate" ? "history" : "main");
  }
  const maxVersion = Number((await dbFirst(db, "SELECT COALESCE(MAX(version),0) AS v FROM operation_goals WHERE " + scopeClause, ...parameters(owner, scope)))?.v || 0) + 1;
  const id = crypto.randomUUID();
  const submittedAt = intent === "candidate" ? Math.floor(Date.now() / 1000) : null;
  await dbRun(db, `INSERT INTO operation_goals(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version,name,stage,goal_type,period_start,period_end,key_date,target_price,currency,target_value,unit,source,attainment,priority,secondary_json,constraints_json,conditions_json,basis,status,based_on,change_reason,submitted_at,created_by)
    VALUES(${qmarks(30)},'管理员')`,
    id, ...parameters(owner, scope), maxVersion, parsed.name, parsed.stage, parsed.goalType, parsed.periodStart, parsed.periodEnd, parsed.keyDate, parsed.targetPrice, parsed.currency, parsed.targetValue, parsed.unit, parsed.source, parsed.attainment, parsed.priority,
    JSON.stringify(parsed.secondary), JSON.stringify(parsed.constraints), JSON.stringify(parsed.conditions), parsed.basis, intent, get("based_on"), parsed.changeReason, submittedAt);
  await insertEvent(db, owner, scope, "goal", id, "", intent === "candidate" ? "goal_submitted" : "goal_draft_saved", parsed.changeReason || (intent === "candidate" ? `提交目标 v${maxVersion} 候选审核` : `保存目标 v${maxVersion} 草案`));
  return backGoal(id, intent === "candidate" ? "history" : "main");
}

async function reviewGoalAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const id = String(params.get("id") || "").trim();
  const decision = String(params.get("decision") || "").trim();
  const opinion = cleanLimit(params.get("opinion"), 1000, "审核意见");
  const goal = await getGoal(db, owner, scope, id);
  if (!goal) throw p03Fail("目标版本不存在或不在当前授权范围。", {goal_panel:1, gtab:"history"}, "#w01-drawer");
  if (goal.status !== "candidate") throw p03Fail("仅待审核的目标候选可审核。", {goal_panel:1, gtab:"history"}, "#w01-drawer");
  const wizardReturn = params.get("return_to") === "wizard";
  const reviewBack = () => wizardReturn
    ? {params:{wizard:1, wstep:1, aid:params.get("aid") || "", saved:1}, hash:"#w06-wizard"}
    : {params:{goal_panel:1, gtab:"history", goal_id:goal.id, saved:1}, hash:"#w01-drawer"};
  if (decision === "reject") {
    await dbRun(db, "UPDATE operation_goals SET status='rejected',reviewed_by='管理员',reviewed_at=unixepoch(),review_opinion=?,updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='candidate'", opinion || "审核驳回", goal.id, owner);
    await insertEvent(db, owner, scope, "goal", goal.id, "", "goal_rejected", opinion || "管理员驳回目标候选");
    return reviewBack();
  }
  if (decision !== "approve") throw p03Fail("请选择有效的目标审核操作。", {goal_panel:1, gtab:"history", goal_id:goal.id}, "#w01-drawer");
  const activeGoal = await dbFirst(db, "SELECT * FROM operation_goals WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  if (activeGoal) await dbRun(db, "UPDATE operation_goals SET status='archived',archived_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='active'", activeGoal.id, owner);
  const changed = await dbRun(db, "UPDATE operation_goals SET status='active',activated_at=unixepoch(),reviewed_by='管理员',reviewed_at=unixepoch(),review_opinion=?,updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='candidate'", opinion || "审核通过", goal.id, owner);
  if (!changed.meta.changes) throw p03Fail("目标启用失败，请刷新后重试。", {goal_panel:1, gtab:"history", goal_id:goal.id}, "#w01-drawer");
  const parsed = decorateGoal(goal);
  const stageValues = [owner, scope.connectionName, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku];
  const maxStage = Number((await dbFirst(db, "SELECT COALESCE(MAX(version),0) AS v FROM product_stage_targets WHERE " + scopeClause, ...stageValues))?.v || 0) + 1;
  try {
    const activeStage = await dbFirst(db, "SELECT id FROM product_stage_targets WHERE " + scopeClause + " AND status='active'", ...stageValues);
    if (activeStage) await dbRun(db, "UPDATE product_stage_targets SET status='archived',archived_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='active'", activeStage.id, owner);
    const constraintText = Object.entries(parsed.constraints).filter(([, value]) => value !== "").map(([key, value]) => `${({min_price:"最低允许售价",max_ad_budget:"最高广告预算",min_profit:"最低利润",safety_stock:"安全库存",replenishment:"补货能力",risk_limit:"风险限制"})[key] || key}：${value}`).join("；");
    await dbRun(db, `INSERT INTO product_stage_targets(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version,stage,period_start,period_end,primary_goal,primary_actual,primary_target,primary_unit,secondary_goal,constraints,basis,entry_conditions,exit_conditions,status,created_by,activated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active','P03 运营目标同步',unixepoch())`,
      crypto.randomUUID(), ...stageValues, maxStage, parsed.stage, parsed.period_start, parsed.period_end, parsed.name, "", parsed.target_value, parsed.unit,
      parsed.secondary.map(item => `${item.type}：${item.target}${item.unit}`).join("；"), constraintText, parsed.basis, (parsed.conditions.fixed || []).join("；"), parsed.attainment);
  } catch {}
  const actionPlan = await dbFirst(db, "SELECT id,name,version,target_goal_id FROM operation_plans WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  if (actionPlan && actionPlan.target_goal_id !== goal.id) {
    await insertEvent(db, owner, scope, "goal", goal.id, actionPlan.id, "goal_activated_plan_stale", `${opinion ? `${opinion}；` : ""}目标 v${goal.version} 已生效并同步 P02 阶段目标 v${maxStage}；运行方案 ${actionPlan.name} v${actionPlan.version} 仍基于旧目标，可在 W05 动态重规划中评估调整，不自动改写方案。`);
  } else {
    await insertEvent(db, owner, scope, "goal", goal.id, "", "goal_activated", `${opinion ? `${opinion}；` : ""}管理员审核通过目标 v${goal.version}；已同步 P02 阶段目标 v${maxStage}`);
  }
  return reviewBack();
}

async function restoreGoalAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const id = String(params.get("id") || "").trim();
  const old = await getGoal(db, owner, scope, id);
  if (!old || !["archived","rejected"].includes(old.status)) throw p03Fail("仅历史或已驳回目标可恢复为新版本。", {goal_panel:1, gtab:"history"}, "#w01-drawer");
  const parsed = decorateGoal(old);
  const maxVersion = Number((await dbFirst(db, "SELECT COALESCE(MAX(version),0) AS v FROM operation_goals WHERE " + scopeClause, ...parameters(owner, scope)))?.v || 0) + 1;
  const newId = crypto.randomUUID();
  await dbRun(db, `INSERT INTO operation_goals(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version,name,stage,goal_type,period_start,period_end,key_date,target_price,currency,target_value,unit,source,attainment,priority,secondary_json,constraints_json,conditions_json,basis,status,based_on,change_reason,created_by)
    VALUES(${qmarks(26)},'draft',${qmarks(3)})`,
    newId, ...parameters(owner, scope), maxVersion, old.name, old.stage, old.goal_type, old.period_start, old.period_end, old.key_date, old.target_price, old.currency, old.target_value, old.unit,
    old.source, old.attainment, old.priority, old.secondary_json, old.constraints_json, old.conditions_json, old.basis,
    old.id, `恢复历史目标 v${old.version} 为新草稿`, "管理员");
  await insertEvent(db, owner, scope, "goal", newId, "", "goal_restored", `由 v${old.version} 恢复生成 v${maxVersion} 草稿，原版本历史保留`);
  return {params:{goal_panel:1, gtab:"main", goal_id:newId, saved:1}, hash:"#w01-drawer"};
}

function parsePlanItem(form, prefix = "") {
  const get = name => String(form.get(prefix + name) ?? "").trim();
  const dimension = get("dimension");
  if (!planDimensions.includes(dimension)) throw new Error("请选择有效的运营维度。");
  const title = cleanLimit(get("title"), 120, "事项名称");
  if (!title) throw new Error("请填写事项名称（最多 120 字）。");
  const detail = cleanLimit(get("detail"), 1000, "事项说明");
  const startDay = get("start_day"), endDay = get("end_day");
  if (!validDay(startDay) || !validDay(endDay) || startDay > endDay) throw new Error("请填写有效的计划起止日期，开始日期不能晚于结束日期。");
  const price = parseNumeric(get("price"), "计划售价");
  const currency = cleanLimit(get("currency") || "USD", 10, "币种").toUpperCase() || "USD";
  const budget = parseNumeric(get("budget"), "预算");
  const targetValue = cleanLimit(get("target_value"), 80, "目标数值");
  const unit = cleanLimit(get("unit"), 40, "单位");
  const quantity = parseNumeric(get("quantity"), "数量/件数");
  const prerequisites = cleanLimit(get("prerequisites"), 500, "前置条件");
  const assumptions = cleanLimit(get("assumptions"), 1000, "事项假设");
  const priority = [1,2,3].includes(Number(get("priority"))) ? Number(get("priority")) : 2;
  return {dimension, title, detail, startDay, endDay, price, currency, budget, targetValue, unit, quantity, prerequisites, assumptions, priority};
}
async function insertItem(db, planId, item, sortOrder) {
  const id = crypto.randomUUID();
  await dbRun(db, `INSERT INTO operation_plan_items(id,plan_id,dimension,title,detail,start_day,end_day,price,currency,budget,target_value,unit,quantity,prerequisites,assumptions,priority,sort_order)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, planId, item.dimension, item.title, item.detail, item.startDay, item.endDay, item.price, item.currency, item.budget, item.targetValue, item.unit, item.quantity, item.prerequisites, item.assumptions, item.priority, sortOrder);
  return id;
}

async function savePlanAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const get = name => String(params.get(name) ?? "").trim();
  const intent = get("intent") === "candidate" ? "candidate" : "draft";
  const name = cleanLimit(get("name"), 120, "方案名称");
  if (!name) throw new Error("请填写方案名称（最多 120 字）。");
  const planType = get("plan_type");
  if (!p03PlanTypes.includes(planType)) throw new Error("请选择有效的方案类型。");
  const summary = cleanLimit(get("summary"), 2000, "方案说明");
  const assumptions = cleanLimit(get("assumptions"), 2000, "方案假设与数据缺口");
  const risks = cleanLimit(get("risks"), 1500, "风险与取舍");
  const constraints = {
    min_price: parseNumeric(get("min_price"), "方案最低售价"),
    max_budget: parseNumeric(get("max_budget"), "方案最高预算"),
    min_profit: parseNumeric(get("min_profit"), "方案最低利润"),
    safety_stock: parseNumeric(get("safety_stock"), "方案安全库存")
  };
  const existingId = get("id");
  const existing = existingId ? await getPlan(db, owner, scope, existingId) : null;
  if (existingId && !existing) throw p03Fail("方案版本不存在或不在当前授权范围。", {plan_panel:1, ptab:"candidates"}, "#w02-drawer");
  if (existing && !p03PlanStatusEditable(existing.status)) throw p03Fail("仅草稿或候选方案可编辑，生效、待审核和历史版本保留只读。", {plan_panel:1, ptab:"detail", plan_id:existing.id}, "#w02-drawer");
  const activeGoal = await dbFirst(db, "SELECT * FROM operation_goals WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  const activePlan = await dbFirst(db, "SELECT * FROM operation_plans WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  const targetGoalId = get("target_goal_id") || existing?.target_goal_id || activeGoal?.id || "";
  const goal = await getGoal(db, owner, scope, targetGoalId);
  if (!goal) throw new Error("请先建立有效的运营目标，再创建关联方案。");
  const firstItem = get("item_title") ? parsePlanItem(params, "item_") : null;
  const back = id => ({params:{plan_panel:1, ptab:"detail", plan_id:id, saved:1}, hash:"#w02-drawer"});
  if (existing) {
    const currentCount = Number((await dbFirst(db, "SELECT COUNT(*) AS n FROM operation_plan_items WHERE plan_id=?", existing.id))?.n || 0);
    if (intent === "candidate" && currentCount === 0 && !firstItem) throw p03Fail("候选方案至少需要一条计划事项。", {plan_panel:1, ptab:"detail", plan_id:existing.id}, "#w02-drawer");
    await dbRun(db, `UPDATE operation_plans SET name=?,plan_type=?,summary=?,assumptions=?,risks=?,constraints_json=?,target_goal_id=?,status=?,updated_at=unixepoch() WHERE id=? AND owner_id=?`,
      name, planType, summary, assumptions, risks, JSON.stringify(constraints), targetGoalId, intent, existing.id, owner);
    if (firstItem) {
      const maxSort = Number((await dbFirst(db, "SELECT COALESCE(MAX(sort_order),0) AS n FROM operation_plan_items WHERE plan_id=?", existing.id))?.n || 0) + 1;
      await insertItem(db, existing.id, firstItem, maxSort);
    }
    await insertEvent(db, owner, scope, "plan", existing.id, existing.id, "plan_updated", `保存方案 ${name} v${existing.version} 为${p03PlanStatusLabels[intent]}`);
    return back(existing.id);
  }
  if (intent === "candidate" && !firstItem) throw p03Fail("候选方案至少需要一条计划事项。", {plan_panel:1, ptab:"candidates"}, "#w02-drawer");
  const maxVersion = Number((await dbFirst(db, "SELECT COALESCE(MAX(version),0) AS v FROM operation_plans WHERE " + scopeClause, ...parameters(owner, scope)))?.v || 0) + 1;
  const id = crypto.randomUUID();
  await dbRun(db, `INSERT INTO operation_plans(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version,name,plan_type,summary,assumptions,risks,constraints_json,target_goal_id,base_plan_id,status,source,created_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, ...parameters(owner, scope), maxVersion, name, planType, summary, assumptions, risks, JSON.stringify(constraints), targetGoalId, activePlan?.id || "", intent, "人工新建（基础版 W06）", "管理员");
  if (firstItem) await insertItem(db, id, firstItem, 1);
  await insertEvent(db, owner, scope, "plan", id, id, "plan_created", `新建方案 ${name} v${maxVersion}（${p03PlanStatusLabels[intent]}），关联目标 ${goal.name} v${goal.version}`);
  return back(id);
}

async function addPlanItemAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const planId = String(params.get("plan_id") || "").trim();
  const plan = await getPlan(db, owner, scope, planId);
  if (!plan) throw p03Fail("方案不存在或不在当前授权范围。", {plan_panel:1, ptab:"candidates"}, "#w02-drawer");
  if (!p03PlanStatusEditable(plan.status)) throw p03Fail("仅草稿或候选方案可添加计划事项。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  if (!plan.target_goal_id) throw p03Fail("方案未关联运营目标。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  const count = Number((await dbFirst(db, "SELECT COUNT(*) AS n FROM operation_plan_items WHERE plan_id=?", plan.id))?.n || 0);
  if (count >= 30) throw p03Fail("单份方案最多保留 30 条计划事项。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  const item = parsePlanItem(params);
  const maxSort = Number((await dbFirst(db, "SELECT COALESCE(MAX(sort_order),0) AS n FROM operation_plan_items WHERE plan_id=?", plan.id))?.n || 0) + 1;
  await insertItem(db, plan.id, item, maxSort);
  await dbRun(db, "UPDATE operation_plans SET updated_at=unixepoch() WHERE id=? AND owner_id=?", plan.id, owner);
  await insertEvent(db, owner, scope, "plan", plan.id, plan.id, "plan_item_added", `新增 ${item.dimension} 事项：${item.title}（${item.startDay} 至 ${item.endDay}）`);
  return {params:{plan_panel:1, ptab:"detail", plan_id:plan.id, saved:1}, hash:"#w02-drawer"};
}

async function deletePlanItemAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const planId = String(params.get("plan_id") || "").trim();
  const itemId = String(params.get("item_id") || "").trim();
  const plan = await getPlan(db, owner, scope, planId);
  if (!plan) throw p03Fail("方案不存在或不在当前授权范围。", {plan_panel:1, ptab:"candidates"}, "#w02-drawer");
  if (!p03PlanStatusEditable(plan.status)) throw p03Fail("仅草稿或候选方案可删除计划事项。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  const item = await dbFirst(db, "SELECT * FROM operation_plan_items WHERE id=? AND plan_id=?", itemId, plan.id);
  if (!item) throw p03Fail("计划事项不存在或不在当前方案中。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  await dbRun(db, "DELETE FROM operation_plan_items WHERE id=? AND plan_id=?", item.id, plan.id);
  await dbRun(db, "UPDATE operation_plans SET updated_at=unixepoch() WHERE id=? AND owner_id=?", plan.id, owner);
  await insertEvent(db, owner, scope, "plan", plan.id, plan.id, "plan_item_removed", `移除 ${item.dimension} 事项：${item.title}`);
  return {params:{plan_panel:1, ptab:"detail", plan_id:plan.id, saved:1}, hash:"#w02-drawer"};
}

async function submitPlanAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const planId = String(params.get("plan_id") || "").trim();
  const plan = await getPlan(db, owner, scope, planId);
  if (!plan) throw p03Fail("方案不存在或不在当前授权范围。", {plan_panel:1, ptab:"candidates"}, "#w02-drawer");
  if (!p03PlanStatusEditable(plan.status)) throw p03Fail("当前方案状态不可提交审核。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  const count = Number((await dbFirst(db, "SELECT COUNT(*) AS n FROM operation_plan_items WHERE plan_id=?", plan.id))?.n || 0);
  if (!count) throw p03Fail("方案至少需要一条计划事项后才能提交审核。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  const activeGoal = await dbFirst(db, "SELECT * FROM operation_goals WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  if (!activeGoal || activeGoal.id !== plan.target_goal_id) throw p03Fail("方案关联目标不是当前生效目标，请先生效目标或另存候选方案。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  const activePlan = await dbFirst(db, "SELECT id FROM operation_plans WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  if (plan.base_plan_id && activePlan && plan.base_plan_id !== activePlan.id) throw p03Fail("基础方案版本已变化，请重新另存候选方案后再提交审核。", {plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer");
  await dbRun(db, "UPDATE operation_plans SET status='pending_review',submitted_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND owner_id=?", plan.id, owner);
  await insertReview(db, plan, "submit", "管理员", "提交方案审核");
  await insertEvent(db, owner, scope, "plan", plan.id, plan.id, "plan_submitted", `方案 ${plan.name} v${plan.version} 提交审核，待人工确认后启用`);
  return {params:{plan_panel:1, ptab:"pending", plan_id:plan.id, saved:1}, hash:"#w02-drawer"};
}

async function planTaskId(owner, planId, itemId) {
  return "p03-" + (await shaHex(`${owner}:${planId}:${itemId}`)).slice(0, 32);
}

async function syncPlanTasks(ctx, plan, oldPlan) {
  const {db, owner, scope, product} = ctx;
  const items = await listPlanItems(db, plan.id);
  let createdCount = 0;
  for (const item of items) {
    const taskId = await planTaskId(owner, plan.id, item.id);
    const existingTask = await dbFirst(db, "SELECT id FROM tasks WHERE id=? AND owner_id=?", taskId, owner);
    if (!existingTask) {
      const instructions = [
        item.detail || item.title,
        `关联运营方案：${plan.name} v${plan.version}（方案ID ${plan.id}）`,
        `运营计划事项：${item.dimension} · ${item.title}`,
        `计划时间：${item.start_day} 至 ${item.end_day}`,
        item.target_value || item.unit ? `目标值：${item.target_value} ${item.unit}` : "",
        item.price ? `计划售价：${item.price} ${item.currency}` : "",
        item.budget ? `预算：${item.budget} ${item.currency}` : "",
        item.prerequisites ? `前置条件：${item.prerequisites}` : "",
        item.assumptions ? `假设与缺口：${item.assumptions}` : "",
        "执行提示：此任务由 P03 运营方案生效同步生成，仅创建内部人工任务，不代表外部系统已执行。"
      ].filter(Boolean).join("\n");
      await dbRun(db, `INSERT INTO tasks(id,owner_id,title,instructions,priority,planned_day,status,customer_id,customer_name,store_id,store_name,product_ref,executor,analysis_json)
        VALUES(?,?,?,?,?,?,'pending',?,?,?,?,?,'human','')`,
        taskId, owner, `[03 ${item.dimension}] ${item.title}`.slice(0, 200), instructions, item.priority, item.start_day,
        scope.customerId, ctx.customerName || "", scope.storeId, product?.storeName || "", `${scope.storeId}|${scope.asin}|${scope.sku}`);
      await dbRun(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)",
        crypto.randomUUID(), owner, taskId, "created", "P03 运营计划", `由方案 ${plan.name} v${plan.version} 生效创建；重复审批不会重复创建。`);
      createdCount++;
    }
    await dbRun(db, "INSERT OR IGNORE INTO operation_plan_task_links(plan_id,plan_item_id,task_id,link_status,relation) VALUES(?,?,?,'active','plan_execution')", plan.id, item.id, taskId);
  }
  if (oldPlan) {
    const oldLinks = await dbAll(db, `SELECT l.task_id,t.status AS task_status,t.title AS task_title FROM operation_plan_task_links l JOIN tasks t ON t.id=l.task_id AND t.owner_id=?
      WHERE l.plan_id=? AND l.link_status='active'`, owner, oldPlan.id);
    for (const link of oldLinks) {
      if (link.task_status !== "pending") continue;
      const note = `原方案 ${oldPlan.name} v${oldPlan.version} 已被 ${plan.name} v${plan.version} 替代；该待执行事项待 P09 重新核对（未自动改写任务状态与实际历史）`;
      const seen = await dbFirst(db, "SELECT id FROM task_events WHERE owner_id=? AND task_id=? AND event_type='plan_superseded' AND note LIKE ?", owner, link.task_id, `%${oldPlan.id}%${plan.id}%`);
      if (!seen) {
        await dbRun(db, "INSERT INTO task_events(id,owner_id,task_id,event_type,actor,note) VALUES(?,?,?,?,?,?)",
          crypto.randomUUID(), owner, link.task_id, "plan_superseded", "P03 运营计划", `${note}（原：${link.task_title || link.task_id}；旧方案ID ${oldPlan.id}；新方案ID ${plan.id}）`);
      }
    }
  }
  return {itemCount: items.length, createdCount};
}

async function reviewPlanAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const planId = String(params.get("plan_id") || "").trim();
  const decision = String(params.get("decision") || "").trim();
  const opinion = cleanLimit(params.get("opinion"), 1000, "审核意见");
  const plan = await getPlan(db, owner, scope, planId);
  if (!plan) throw p03Fail("方案不存在或不在当前授权范围。", {plan_panel:1, ptab:"pending"}, "#w02-drawer");
  if (plan.status !== "pending_review") throw p03Fail("仅待审核方案可审核，已生效或历史版本不会被重复处理。", {plan_panel:1, ptab:"pending", plan_id:plan.id}, "#w02-drawer");
  if (decision === "reject") {
    await dbRun(db, "UPDATE operation_plans SET status='rejected',reviewed_by='管理员',reviewed_at=unixepoch(),review_opinion=?,updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='pending_review'", opinion || "审核驳回", plan.id, owner);
    await insertReview(db, plan, "reject", "管理员", opinion || "审核驳回");
    await insertEvent(db, owner, scope, "plan", plan.id, plan.id, "plan_rejected", opinion || "管理员驳回方案候选");
    return {params:{plan_panel:1, ptab:"history", plan_id:plan.id, saved:1}, hash:"#w02-drawer"};
  }
  if (decision !== "approve") throw p03Fail("请选择有效的审核操作。", {plan_panel:1, ptab:"pending", plan_id:plan.id}, "#w02-drawer");
  const activeGoal = await dbFirst(db, "SELECT * FROM operation_goals WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  if (!activeGoal || activeGoal.id !== plan.target_goal_id) throw p03Fail("审核已过期：方案关联的目标版本不是当前生效目标，请重新生成候选方案后提交审核。", {plan_panel:1, ptab:"pending", plan_id:plan.id}, "#w02-drawer");
  const activePlan = await dbFirst(db, "SELECT * FROM operation_plans WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  if (plan.base_plan_id && activePlan && plan.base_plan_id !== activePlan.id) throw p03Fail("审核已过期：基础方案版本已被替换，请重新生成候选方案后提交审核。", {plan_panel:1, ptab:"pending", plan_id:plan.id}, "#w02-drawer");
  if (activePlan) {
    await dbRun(db, "UPDATE operation_plans SET status='archived',archived_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='active'", activePlan.id, owner);
    await insertEvent(db, owner, scope, "plan", activePlan.id, activePlan.id, "plan_archived", `方案 ${activePlan.name} v${activePlan.version} 被新审核版本 v${plan.version} 替代，历史记录保留`);
  }
  const changed = await dbRun(db, "UPDATE operation_plans SET status='active',activated_at=unixepoch(),reviewed_by='管理员',reviewed_at=unixepoch(),review_opinion=?,updated_at=unixepoch() WHERE id=? AND owner_id=? AND status='pending_review'", opinion || "审核通过", plan.id, owner);
  if (!changed.meta.changes) throw p03Fail("方案启用失败，请刷新后重试。", {plan_panel:1, ptab:"pending", plan_id:plan.id}, "#w02-drawer");
  await insertReview(db, plan, "approve", "管理员", opinion || "审核通过");
  const sync = await syncPlanTasks(ctx, plan, activePlan);
  await insertEvent(db, owner, scope, "plan", plan.id, plan.id, "plan_activated",
    `方案 ${plan.name} v${plan.version} 审核通过并生效；${sync.itemCount} 条计划事项映射为 ${sync.itemCount} 项内部人工任务（新增 ${sync.createdCount} 项，重复提交不重复创建）；旧运行方案${activePlan ? ` ${activePlan.name} v${activePlan.version} 已归档` : "无"}，未执行旧任务已标记待 P09 核对。`);
  return {params:{plan_panel:1, ptab:"running", plan_id:plan.id, saved:1}, hash:"#w02-drawer"};
}

async function restorePlanAction(ctx, params) {
  const {db, owner, scope} = ctx;
  const planId = String(params.get("plan_id") || "").trim();
  const old = await getPlan(db, owner, scope, planId);
  if (!old || !["archived","rejected"].includes(old.status)) throw p03Fail("仅历史或已驳回方案可恢复为新版本。", {plan_panel:1, ptab:"history", plan_id:planId}, "#w02-drawer");
  const activeGoal = await dbFirst(db, "SELECT * FROM operation_goals WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  const activePlan = await dbFirst(db, "SELECT * FROM operation_plans WHERE " + scopeClause + " AND status='active'", ...parameters(owner, scope));
  const maxVersion = Number((await dbFirst(db, "SELECT COALESCE(MAX(version),0) AS v FROM operation_plans WHERE " + scopeClause, ...parameters(owner, scope)))?.v || 0) + 1;
  const id = crypto.randomUUID();
  const targetGoalId = activeGoal?.id || old.target_goal_id;
  const name = cleanLimit(old.name + "（恢复候选）", 120, "方案名称");
  await dbRun(db, `INSERT INTO operation_plans(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,version,name,plan_type,summary,assumptions,risks,constraints_json,target_goal_id,base_plan_id,status,source,created_by)
    VALUES(${qmarks(17)},'candidate',?,'管理员')`,
    id, ...parameters(owner, scope), maxVersion, name, old.plan_type, old.summary, old.assumptions, old.risks, old.constraints_json, targetGoalId, activePlan?.id || "", `恢复自 v${old.version}`);
  const oldItems = await listPlanItems(db, old.id);
  let sort = 1;
  for (const item of oldItems) {
    await dbRun(db, `INSERT INTO operation_plan_items(id,plan_id,dimension,title,detail,start_day,end_day,price,currency,budget,target_value,unit,quantity,prerequisites,assumptions,priority,sort_order)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      crypto.randomUUID(), id, item.dimension, item.title, item.detail, item.start_day, item.end_day, item.price, item.currency, item.budget, item.target_value, item.unit, item.quantity, item.prerequisites, item.assumptions, item.priority, sort++);
  }
  await insertReview(db, {id, version:maxVersion, target_goal_id:targetGoalId}, "restore", "管理员", `由 v${old.version} 恢复生成新候选版本`);
  await insertEvent(db, owner, scope, "plan", id, id, "plan_restored", `由历史方案 v${old.version} 恢复生成 v${maxVersion} 候选；原生效指针与历史记录未改写`);
  return {params:{plan_panel:1, ptab:"detail", plan_id:id, saved:1}, hash:"#w02-drawer"};
}

const p03Phase2Helpers = {
  dbAll, dbFirst, dbRun, qmarks, parseJson, parseNumeric, parseLines, cleanLimit, validDay, parseGoalForm, parsePlanItem,
  insertItem, insertEvent, insertReview, getGoal, getPlan, listPlanItems, p03Fail, submitPlanAction, p03PlanStatusEditable,
  planDimensions, p03PlanTypes, goalFormFields, planDraftFormFields, planItemFields
};

export async function handleP03Action(ctx) {
  const action = String(ctx.form.get("action") || "");
  try {
    switch (action) {
      case "goal_save": return await saveGoalAction(ctx, ctx.form);
      case "goal_review": return await reviewGoalAction(ctx, ctx.form);
      case "goal_restore": return await restoreGoalAction(ctx, ctx.form);
      case "plan_save": return await savePlanAction(ctx, ctx.form);
      case "plan_item_add": return await addPlanItemAction(ctx, ctx.form);
      case "plan_item_delete": return await deletePlanItemAction(ctx, ctx.form);
      case "plan_submit": return await submitPlanAction(ctx, ctx.form);
      case "plan_review": return await reviewPlanAction(ctx, ctx.form);
      case "plan_restore": return await restorePlanAction(ctx, ctx.form);
      default: return await handleP03Phase2Action(ctx, action, p03Phase2Helpers);
    }
  } catch (error) {
    if (error && error.p03) return {params:error.params, hash:error.hash};
    return {params:{p03_error:error?.message || "操作失败，请检查输入后重试。"}, hash:"#w02-drawer"};
  }
}

// ---------------- P03 rendering ----------------

const statusClass = status => status === "active" ? "ok" : ["draft","candidate","pending_review"].includes(status) ? "warn" : "";
const goalStatusTag = (status, esc) => `<span class="status-tag ${statusClass(status)}">${esc(p03GoalStatusLabels[status] || status)}</span>`;
const planStatusTag = (status, esc) => `<span class="status-tag ${statusClass(status)}">${esc(p03PlanStatusLabels[status] || status)}</span>`;
const p03Date = value => value || "未填写";
const listLine = (items, esc, empty = "未填写") => (items && items.length ? `<ul class="p03-bullets">${items.map(item => `<li>${esc(item)}</li>`).join("")}</ul>` : `<span class="muted">${esc(empty)}</span>`);

function planDraftFormFields(esc, activeGoal, plan = null) {
  const constraints = plan?.constraints || {};
  const firstGoal = activeGoal;
  return `
    <input type="hidden" name="action" value="plan_save">
    ${plan ? `<input type="hidden" name="id" value="${esc(plan.id)}">` : ""}
    <input type="hidden" name="target_goal_id" value="${esc(plan?.target_goal_id || firstGoal?.id || "")}">
    <div class="form-grid">
      <label>方案名称<input name="name" required maxlength="120" value="${esc(plan?.name || "")}" placeholder="例如：黑五前利润优先组合方案"></label>
      <label>方案类型<select name="plan_type">${p03PlanTypes.map(value => `<option${plan?.plan_type === value ? " selected" : ""}>${esc(value)}</option>`).join("")}</select></label>
    </div>
    <p class="field-note">关联目标：${firstGoal ? `${esc(firstGoal.name)} v${firstGoal.version}（当前生效目标）` : "尚无生效目标，请先在 W01 制定并生效目标。"}</p>
    <label>方案说明<textarea name="summary" rows="2" maxlength="2000" placeholder="说明本方案如何支撑目标">${esc(plan?.summary || "")}</textarea></label>
    <label>假设与数据缺口<textarea name="assumptions" rows="2" maxlength="2000" placeholder="如实填写待核实条件；P04–P07 经营数据尚未接入">${esc(plan?.assumptions || "")}</textarea></label>
    <label>风险与取舍<textarea name="risks" rows="2" maxlength="1500">${esc(plan?.risks || "")}</textarea></label>
    <div class="form-grid">
      <label>最低售价约束（可选）<input name="min_price" inputmode="decimal" value="${esc(constraints.min_price || "")}"></label>
      <label>最高预算约束（可选）<input name="max_budget" inputmode="decimal" value="${esc(constraints.max_budget || "")}"></label>
      <label>最低利润约束（可选）<input name="min_profit" inputmode="decimal" value="${esc(constraints.min_profit || "")}"></label>
      <label>安全库存约束（可选）<input name="safety_stock" inputmode="decimal" value="${esc(constraints.safety_stock || "")}"></label>
    </div>`;
}

function planItemFields(esc, prefix = "", item = null) {
  return `
    <div class="form-grid">
      <label>运营维度<select name="${prefix}dimension">${planDimensions.map(value => `<option${item?.dimension === value ? " selected" : ""}>${esc(value)}</option>`).join("")}</select></label>
      <label>事项名称<input name="${prefix}title" maxlength="120" value="${esc(item?.title || "")}" placeholder="例如：活动前 14 天完成参考价维护"></label>
      <label>开始日期<input type="date" name="${prefix}start_day" value="${esc(item?.start_day || "")}"></label>
      <label>结束日期<input type="date" name="${prefix}end_day" value="${esc(item?.end_day || "")}"></label>
      <label>计划售价（可选）<input name="${prefix}price" inputmode="decimal" value="${esc(item?.price || "")}"></label>
      <label>币种<input name="${prefix}currency" maxlength="10" value="${esc(item?.currency || "USD")}"></label>
      <label>预算（可选）<input name="${prefix}budget" inputmode="decimal" value="${esc(item?.budget || "")}"></label>
      <label>数量 / 件数（可选）<input name="${prefix}quantity" inputmode="decimal" value="${esc(item?.quantity || "")}"></label>
      <label>目标数值（可选）<input name="${prefix}target_value" maxlength="80" value="${esc(item?.target_value || "")}"></label>
      <label>单位（可选）<input name="${prefix}unit" maxlength="40" value="${esc(item?.unit || "")}"></label>
      <label>优先级<select name="${prefix}priority">${[1,2,3].map(value => `<option value="${value}"${Number(item?.priority || 2) === value ? " selected" : ""}>${p03TaskPriorities[value]}</option>`).join("")}</select></label>
      <label>前置条件（可选）<input name="${prefix}prerequisites" maxlength="500" value="${esc(item?.prerequisites || "")}"></label>
    </div>
    <label>事项说明<input name="${prefix}detail" maxlength="1000" value="${esc(item?.detail || "")}"></label>
    <label>事项假设与缺口<input name="${prefix}assumptions" maxlength="1000" value="${esc(item?.assumptions || "")}"></label>`;
}

function goalFormFields(esc, goal = null, activeGoal = null) {
  const source = goal || activeGoal;
  const constraints = source?.constraints || {};
  const conditions = source?.conditions || {fixed:[], optimizable:[], unknown:[]};
  const value = key => goal ? goal[key] : "";
  return `
    <input type="hidden" name="action" value="goal_save">
    ${goal ? `<input type="hidden" name="id" value="${esc(goal.id)}">` : ""}
    ${goal?.based_on ? `<input type="hidden" name="based_on" value="${esc(goal.based_on)}">` : ""}
    <div class="form-grid">
      <label>目标名称<input name="name" required maxlength="120" value="${esc(value("name"))}" placeholder="例如：2027 黑五重点活动与售价目标"></label>
      <label>当前阶段<select name="stage">${p03StageDirections.map(item => `<option${value("stage") === item ? " selected" : ""}>${esc(item)}</option>`).join("")}</select></label>
      <label>目标类型<select name="goal_type">${p03GoalTypes.map(item => `<option${value("goal_type") === item ? " selected" : ""}>${esc(item)}</option>`).join("")}</select></label>
      <label>优先级<select name="priority">${p03GoalPriorities.map(item => `<option${(value("priority") || "高") === item ? " selected" : ""}>${esc(item)}</option>`).join("")}</select></label>
      <label>周期开始<input type="date" name="period_start" value="${esc(value("period_start"))}"></label>
      <label>周期结束<input type="date" name="period_end" value="${esc(value("period_end"))}"></label>
      <label>关键日期（可选）<input type="date" name="key_date" value="${esc(value("key_date"))}"></label>
      <label>目标售价（可选）<input name="target_price" inputmode="decimal" value="${esc(value("target_price"))}"></label>
      <label>币种<input name="currency" maxlength="10" value="${esc(value("currency") || "USD")}"></label>
      <label>目标值（可选）<input name="target_value" maxlength="80" value="${esc(value("target_value"))}"></label>
      <label>单位（可选）<input name="unit" maxlength="40" value="${esc(value("unit"))}"></label>
      <label>来源<input name="source" maxlength="200" value="${esc(value("source"))}" placeholder="人工输入 / 已验证资料 / 生效方案"></label>
    </div>
    <label>达成条件<textarea name="attainment" rows="2" maxlength="1000">${esc(value("attainment"))}</textarea></label>
    <label>依据与数据缺口<textarea name="basis" rows="2" maxlength="2000">${esc(value("basis"))}</textarea></label>
    <label>修订原因<textarea name="change_reason" rows="1" maxlength="500">${esc(value("change_reason"))}</textarea></label>
    <details class="p03-form-group"${goal ? " open" : ""}><summary>辅助目标</summary>
      <label>每行一条，格式：类型 | 目标值 | 单位 | 周期 | 条件<textarea name="secondary_lines" rows="3" maxlength="5000" placeholder="阶段销量 | 1500 | 件 | 2027-11-01 至 2027-12-31 | 活动需求假设">${esc(goal ? secondaryToText(goal.secondary) : "")}</textarea></label>
    </details>
    <details class="p03-form-group"${goal ? " open" : ""}><summary>经营约束</summary>
      <div class="form-grid">
        <label>最低允许售价<input name="min_price" inputmode="decimal" value="${esc(constraints.min_price || "")}"></label>
        <label>最高广告预算<input name="max_ad_budget" inputmode="decimal" value="${esc(constraints.max_ad_budget || "")}"></label>
        <label>最低利润<input name="min_profit" inputmode="decimal" value="${esc(constraints.min_profit || "")}"></label>
        <label>安全库存<input name="safety_stock" inputmode="decimal" value="${esc(constraints.safety_stock || "")}"></label>
        <label>补货能力<input name="replenishment" maxlength="200" value="${esc(constraints.replenishment || "")}"></label>
        <label>风险限制<input name="risk_limit" maxlength="300" value="${esc(constraints.risk_limit || "")}"></label>
      </div>
      <label>固定条件（每行一条）<textarea name="fixed_conditions" rows="2">${esc(linesToText(conditions.fixed))}</textarea></label>
      <label>可优化目标（每行一条）<textarea name="optimizable_conditions" rows="2">${esc(linesToText(conditions.optimizable))}</textarea></label>
      <label>待核实事项（每行一条）<textarea name="unknown_conditions" rows="2">${esc(linesToText(conditions.unknown))}</textarea></label>
    </details>`;
}

function renderGoalDrawer(ctx, data) {
  const {esc, url, product, activeGoal, planHref} = ctx;
  const tab = ["main","aux","constraints","history"].includes(url.searchParams.get("gtab") || "") ? url.searchParams.get("gtab") : "main";
  const goalId = url.searchParams.get("goal_id") || "";
  const selectedGoal = data.goals.find(item => item.id === goalId) || null;
  const editing = selectedGoal && selectedGoal.status === "draft" ? selectedGoal : null;
  const shown = editing || (selectedGoal && tab !== "main" ? selectedGoal : activeGoal);
  const tabs = [["main","主要目标"],["aux","辅助目标"],["constraints","经营约束"],["history","历史版本"]].map(([id,label]) => `<a href="${esc(planHref({goal_panel:1, gtab:id}, "#w01-drawer"))}"${tab === id ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  let body = "";
  if (tab === "main") {
    const formTarget = editing;
    if (selectedGoal && !editing) {
      body += `<div class="stage-card ${selectedGoal.status}"><strong>${esc(selectedGoal.name)} · v${selectedGoal.version}</strong> ${goalStatusTag(selectedGoal.status, esc)}<p class="field-note">该版本不可直接编辑；如需修订请在下方保存为新草稿，历史版本保持不变。</p></div>`;
    }
    body += `<form method="post" action="${esc(planHref({}, ""))}" class="p03-form">
      ${goalFormFields(esc, formTarget, formTarget ? null : activeGoal)}
      <div class="dialog-actions"><button type="submit" name="intent" value="draft">保存草稿</button><button type="submit" name="intent" value="candidate">保存为候选并提交审核</button><a href="${esc(planHref({goal_panel:1, gtab:"history"}, "#w01-drawer"))}">查看历史版本</a></div>
    </form>
    <p class="field-note">程序校验字段、周期、数值与目标版本；未生效候选不会覆盖当前生效目标。P03 第一次交付支持人工审核启用目标，AI 可行性分析与自动重规划在第二次接入。</p>`;
  } else if (tab === "aux") {
    const goal = shown;
    body += goal ? `<dl class="kv drawer-kv"><dt>目标版本</dt><dd>${esc(goal.name)} · v${goal.version} ${goalStatusTag(goal.status, esc)}</dd><dt>主要目标</dt><dd>${esc(goal.goal_type)} · ${esc(goal.target_value || "未填写")} ${esc(goal.unit || "")} ${goal.target_price ? `· 目标售价 ${esc(goal.target_price)} ${esc(goal.currency)}` : ""}</dd><dt>周期 / 关键日期</dt><dd>${esc(goal.period_start)} 至 ${esc(goal.period_end)}${goal.key_date ? `；关键日期 ${esc(goal.key_date)}` : ""}</dd></dl>
      ${goal.secondary.length ? `<div class="basis-card"><strong>辅助目标清单</strong><ul class="p03-bullets">${goal.secondary.map(item => `<li><strong>${esc(item.type)}</strong>：${esc(item.target)} ${esc(item.unit)}${item.period ? ` · ${esc(item.period)}` : ""}${item.condition ? ` · ${esc(item.condition)}` : ""}</li>`).join("")}</ul></div>` : "<p>尚未填写辅助目标。</p>"}
      <p><a href="${esc(planHref({goal_panel:1, gtab:"main", goal_id:goal.status === "draft" ? goal.id : ""}, "#w01-drawer"))}">${goal.status === "draft" ? "编辑此草稿" : "新建目标草案"}</a></p>` : "<p>尚无目标版本，请先在主要目标页签制定。</p>";
  } else if (tab === "constraints") {
    const goal = shown;
    if (!goal) body = "<p>尚无目标版本，请先在主要目标页签制定。</p>";
    else {
      const c = goal.constraints || {};
      const cond = goal.conditions || {fixed:[],optimizable:[],unknown:[]};
      const cText = [["最低允许售价", c.min_price],["最高广告预算", c.max_ad_budget],["最低利润", c.min_profit],["安全库存", c.safety_stock],["补货能力", c.replenishment],["风险限制", c.risk_limit]].filter(([,v]) => v !== undefined && v !== "");
      body = `<dl class="kv drawer-kv"><dt>目标版本</dt><dd>${esc(goal.name)} · v${goal.version} ${goalStatusTag(goal.status, esc)}</dd><dt>经营约束</dt><dd>${cText.length ? cText.map(([k,v]) => `${esc(k)}：${esc(v)}`).join("；") : "未填写"}</dd></dl>
        <div class="basis-card"><strong>固定条件</strong>${listLine(cond.fixed, esc)}</div>
        <div class="basis-card"><strong>可优化目标</strong>${listLine(cond.optimizable, esc)}</div>
        <div class="basis-card"><strong>待核实事项</strong>${listLine(cond.unknown, esc)}</div>`;
    }
  } else {
    const rows = data.goals.length ? data.goals.map(goal => `<div class="stage-card ${goal.status}">
      <strong>v${goal.version} · ${esc(goal.name)}</strong> ${goalStatusTag(goal.status, esc)}
      <p class="field-note">${esc(goal.stage)} · ${esc(goal.goal_type)} · ${esc(goal.period_start)} 至 ${esc(goal.period_end)}${goal.key_date ? ` · 关键 ${esc(goal.key_date)}` : ""}</p>
      <p>${esc(goal.target_value || "未填写目标值")} ${esc(goal.unit || "")} ${goal.target_price ? `· 售价 ${esc(goal.target_price)} ${esc(goal.currency)}` : ""} · 优先级 ${esc(goal.priority)}</p>
      <p class="field-note">来源：${esc(goal.source || "未填写")}；达成条件：${esc(goal.attainment || "未填写")}；依据：${esc(goal.basis || "未填写")}${goal.change_reason ? `；修订原因：${esc(goal.change_reason)}` : ""}${goal.review_opinion ? `；审核意见：${esc(goal.review_opinion)}` : ""}</p>
      <p class="overview-links"><a href="${esc(planHref({goal_panel:1, gtab:"main", goal_id:goal.status === "draft" ? goal.id : goal.id}, "#w01-drawer"))}">查看/编辑</a>${goal.status === "candidate" ? ` · <a href="${esc(planHref({goal_panel:1, gtab:"history", goal_id:goal.id}, "#w01-drawer"))}">审核操作</a>` : ""}</p>
      ${goal.status === "candidate" ? `<form method="post" action="${esc(planHref({}, ""))}" class="drawer-action"><input type="hidden" name="action" value="goal_review"><input type="hidden" name="id" value="${esc(goal.id)}"><label>审核意见（可选）<input name="opinion" maxlength="1000"></label><button name="decision" value="approve">审核通过并启用</button> <button name="decision" value="reject">驳回</button></form>` : ""}
      ${["archived","rejected"].includes(goal.status) ? `<form method="post" action="${esc(planHref({}, ""))}" class="drawer-action"><input type="hidden" name="action" value="goal_restore"><input type="hidden" name="id" value="${esc(goal.id)}"><button>恢复为新草稿版本</button></form>` : ""}
    </div>`).join("") : "<p>尚无目标版本。</p>";
    body = rows + `${data.events.filter(event => event.entity_type === "goal").length ? `<div class="basis-card"><strong>目标流转记录</strong><ul class="timeline">${data.events.filter(event => event.entity_type === "goal").slice(0, 12).map(event => `<li><strong>${esc(event.event_type)}</strong><small>${esc(ctx.formatUtcTime(event.created_at))} · ${esc(event.actor)} · ${esc(event.note)}</small></li>`).join("")}</ul></div>` : ""}<p class="field-note">版本号递增且唯一生效；生效后同步 P02 阶段目标，旧版本保留为历史并记录审核意见。</p>`;
  }
  return `<div class="drawer-overlay"><aside class="drawer-panel goal-drawer" id="w01-drawer" role="dialog" aria-label="W01 运营目标管理"><div class="drawer-head"><h2>W01 运营目标管理</h2><a class="drawer-close" href="${esc(planHref({}, "#top"))}" aria-label="关闭">×</a></div><div class="drawer-tabs">${tabs}</div><div class="drawer-body">${body}</div></aside></div>`;
}

function renderPlanItemRow(item, esc, ctx, plan, activeTasksByItem) {
  const linked = activeTasksByItem.get(item.id) || null;
  return `<tr>
    <td><strong>${esc(item.title)}</strong><small>${esc(item.dimension)} · ${esc(item.start_day)} 至 ${esc(item.end_day)} · 优先级 ${esc(p03TaskPriorities[item.priority] || "重要")}</small>${item.detail ? `<p>${esc(item.detail)}</p>` : ""}${item.prerequisites ? `<small>前置条件：${esc(item.prerequisites)}</small>` : ""}</td>
    <td>${item.price ? `${esc(item.price)} ${esc(item.currency)}` : item.budget ? `预算 ${esc(item.budget)} ${esc(item.currency)}` : item.target_value ? `${esc(item.target_value)} ${esc(item.unit || "")}` : "未填写"}</td>
    <td>${linked ? `<span class="status-tag ${linked.task_status === "done" ? "ok" : linked.task_status === "active" ? "warn" : ""}">${esc(ctx.taskStates[linked.task_status] || linked.task_status || "关联任务")}</span><small>${esc(linked.task_id)}</small>` : `<span class="muted">未生成任务（未生效或待同步）</span>`}</td>
  </tr>`;
}

function renderPlanDetailBody(ctx, plan, data, activeGoal) {
  const {esc, planHref, formatUtcTime, taskStates} = ctx;
  const linkedByItem = new Map();
  for (const link of plan.links.filter(item => item.link_status === "active")) linkedByItem.set(link.plan_item_id, link);
  const goal = data.goals.find(item => item.id === plan.target_goal_id);
  const editable = p03PlanStatusEditable(plan.status);
  const itemsHtml = plan.items.length ? `<div class="table-scroll"><table class="product-table p03-table"><thead><tr><th>事项</th><th>目标 / 售价 / 预算</th><th>关联任务</th></tr></thead><tbody>${plan.items.map(item => renderPlanItemRow(item, esc, ctx, plan, linkedByItem) + (editable ? `<tr class="p03-inline-row"><td colspan="3"><form method="post" action="${esc(planHref({}, ""))}" class="inline-form"><input type="hidden" name="action" value="plan_item_delete"><input type="hidden" name="plan_id" value="${esc(plan.id)}"><input type="hidden" name="item_id" value="${esc(item.id)}"><button class="link-button" type="submit">移除事项</button></form></td></tr>` : "")).join("")}</tbody></table></div>` : "<p>尚无计划事项。草稿可先保存方案，再添加具体事项；候选方案提交审核前至少需要一条事项。</p>";
  const reviews = plan.reviews.length ? `<ul class="timeline">${plan.reviews.map(review => `<li><strong>${esc(({submit:"提交审核",approve:"审核通过并生效",reject:"审核驳回",restore:"恢复生成候选"})[review.action] || review.action)} · v${review.plan_version}</strong><small>${esc(formatUtcTime(review.created_at))} · ${esc(review.actor)}${review.opinion ? ` · ${esc(review.opinion)}` : ""}</small></li>`).join("")}</ul>` : "<p class=\"muted\">尚无审核记录。</p>";
  return `
    <dl class="kv drawer-kv">
      <dt>方案版本 W03</dt><dd>${esc(plan.name)} · v${plan.version} ${planStatusTag(plan.status, esc)}</dd>
      <dt>方案 ID</dt><dd><code>${esc(plan.id)}</code></dd>
      <dt>方案类型 / 来源</dt><dd>${esc(plan.plan_type)} · ${esc(plan.source)}</dd>
      <dt>关联目标版本</dt><dd>${goal ? `${esc(goal.name)} · v${goal.version} ${goalStatusTag(goal.status, esc)}` : "未关联"}</dd>
      <dt>基础方案版本</dt><dd>${plan.base_plan_id ? esc(plan.base_plan_id) : "无（初版方案）"}</dd>
      <dt>时间</dt><dd>创建 ${esc(formatUtcTime(plan.created_at))}${plan.submitted_at ? `；提交 ${esc(formatUtcTime(plan.submitted_at))}` : ""}${plan.reviewed_at ? `；审核 ${esc(formatUtcTime(plan.reviewed_at))}` : ""}${plan.activated_at ? `；生效 ${esc(formatUtcTime(plan.activated_at))}` : ""}${plan.archived_at ? `；归档 ${esc(formatUtcTime(plan.archived_at))}` : ""}</dd>
      <dt>方案说明</dt><dd>${esc(plan.summary || "未填写")}</dd>
      <dt>假设与数据缺口</dt><dd>${esc(plan.assumptions || "未填写")}</dd>
      <dt>风险与取舍</dt><dd>${esc(plan.risks || "未填写")}</dd>
      <dt>审核意见</dt><dd>${esc(plan.review_opinion || "未填写")}</dd>
    </dl>
    <h3>九维度计划事项（${plan.items.length}）</h3>${itemsHtml}
    ${editable ? `<details class="p03-form-group" open><summary>添加计划事项</summary><form method="post" action="${esc(planHref({}, ""))}" class="p03-form">
      <input type="hidden" name="action" value="plan_item_add"><input type="hidden" name="plan_id" value="${esc(plan.id)}">
      ${planItemFields(esc)}
      <div class="dialog-actions"><button type="submit">添加事项</button></div>
    </form></details>
    <form method="post" action="${esc(planHref({}, ""))}" class="drawer-action"><input type="hidden" name="action" value="plan_submit"><input type="hidden" name="plan_id" value="${esc(plan.id)}"><div class="dialog-actions"><button type="submit"${plan.items.length ? "" : " disabled"}>提交审核 W11</button></div>${plan.items.length ? "" : '<p class="field-note">至少添加一条计划事项后才能提交审核。</p>'}</form>` : ""}
    <h3>审核与版本记录</h3>${reviews}
    <p class="field-note">${editable ? "当前方案为草稿或候选，尚未生效，不自动启用或创建任务；提交审核并经人工确认后才生效。" : plan.status === "active" ? "当前方案已生效并关联内部人工任务；生效版本只读，历史操作与实际记录保持不变。" : "当前方案非生效版本，仅作审核或历史记录；查看详情不改变生效指针。"}</p>`;
}

function renderCompareDrawer(ctx, data, planIds) {
  const {esc, planHref, formatUtcTime} = ctx;
  const [idA, idB] = planIds;
  const a = data.plans.find(plan => plan.id === idA), b = data.plans.find(plan => plan.id === idB);
  if (!a || !b) return `<div class="drawer-overlay"><aside class="drawer-panel compare-drawer" id="w04-compare" role="dialog"><div class="drawer-head"><h2>W04 方案差异比较</h2><a class="drawer-close" href="${esc(planHref({}, "#rhythm"))}">×</a></div><div class="drawer-body"><p class="alert error">对比方案不存在或不在当前产品授权范围。</p></div></aside></div>`;
  const keyOf = item => `${item.dimension}||${item.title}`;
  const mapA = new Map(a.items.map(item => [keyOf(item), item]));
  const mapB = new Map(b.items.map(item => [keyOf(item), item]));
  const keys = Array.from(new Set([...mapA.keys(), ...mapB.keys()]));
  const fieldLabels = [["start_day","开始日期"],["end_day","结束日期"],["price","计划售价"],["currency","币种"],["budget","预算"],["target_value","目标数值"],["unit","单位"],["quantity","数量"],["priority","优先级"],["prerequisites","前置条件"],["assumptions","假设"]];
  const rows = keys.map(key => {
    const ia = mapA.get(key), ib = mapB.get(key);
    const [dimension, title] = key.split("||");
    let kind = "保留", detail = "无字段差异";
    if (!ia) { kind = "新增"; detail = `新方案新增：${ib.start_day} 至 ${ib.end_day}`; }
    else if (!ib) { kind = "取消"; detail = `新方案不再包含：${ia.start_day} 至 ${ia.end_day}`; }
    else {
      const diffs = fieldLabels.filter(([field]) => String(ia[field] ?? "") !== String(ib[field] ?? "")).map(([field,label]) => `${label}：${ia[field] || "未填写"} → ${ib[field] || "未填写"}`);
      if (diffs.length) { kind = "修改"; detail = diffs.join("；"); }
    }
    return `<tr><td><strong>${esc(title)}</strong><small>${esc(dimension)}</small></td><td><span class="status-tag ${kind === "保留" ? "" : "warn"}">${esc(kind)}</span></td><td>${esc(detail)}</td></tr>`;
  }).join("");
  const changed = rows ? keys.filter(key => {
    const ia = mapA.get(key), ib = mapB.get(key);
    if (!ia || !ib) return true;
    return fieldLabels.some(([field]) => String(ia[field] ?? "") !== String(ib[field] ?? ""));
  }).length : 0;
  const meta = `<dl class="kv drawer-kv">
    <dt>基准方案 A</dt><dd>${esc(a.name)} · v${a.version} ${planStatusTag(a.status, esc)} · <a href="${esc(planHref({plan_panel:1, ptab:"detail", plan_id:a.id}, "#w02-drawer"))}">查看详情</a></dd>
    <dt>对比方案 B</dt><dd>${esc(b.name)} · v${b.version} ${planStatusTag(b.status, esc)} · <a href="${esc(planHref({plan_panel:1, ptab:"detail", plan_id:b.id}, "#w02-drawer"))}">查看详情</a></dd>
    <dt>关联目标</dt><dd>A 目标 ${esc((data.goals.find(g => g.id === a.target_goal_id)?.version) || "无")} / B 目标 ${esc((data.goals.find(g => g.id === b.target_goal_id)?.version) || "无")}</dd>
    <dt>差异事项</dt><dd>${changed} 项（共 ${keys.length} 项事项）</dd>
    <dt>假设与风险对比</dt><dd>B 假设：${esc(b.assumptions || "未填写")}；B 风险：${esc(b.risks || "未填写")}</dd>
  </dl>`;
  return `<div class="drawer-overlay"><aside class="drawer-panel compare-drawer" id="w04-compare" role="dialog" aria-label="W04 方案差异比较"><div class="drawer-head"><h2>W04 方案差异比较</h2><a class="drawer-close" href="${esc(planHref({}, "#rhythm"))}">×</a></div><div class="drawer-body">${meta}<div class="table-scroll"><table class="product-table p03-table"><thead><tr><th>计划事项</th><th>变化</th><th>原值 → 新值 / 差异说明</th></tr></thead><tbody>${rows || '<tr><td colspan="3">两份方案均暂无事项。</td></tr>'}</tbody></table></div>
    <p class="field-note">对比仅用于人工评估，不改变生效指针；当前未接入 P04–P07 真实经营数据与 AI 概率预测，因此只展示程序可确定的日期/价格/预算/约束差异。${esc(formatUtcTime(Math.floor(Date.now() / 1000)))} 生成。</p></div></aside></div>`;
}

function renderPlanDrawer(ctx, data, activeGoal, activePlan) {
  const {esc, url, planHref} = ctx;
  const tab = ["running","candidates","pending","history","detail"].includes(url.searchParams.get("ptab") || "") ? url.searchParams.get("ptab") : "running";
  const planId = url.searchParams.get("plan_id") || "";
  const selectedPlan = data.plans.find(item => item.id === planId) || null;
  const tabs = [["running","运行方案"],["candidates","备选方案"],["pending","待审核"],["history","历史版本"]].map(([id,label]) => `<a href="${esc(planHref({plan_panel:1, ptab:id}, "#w02-drawer"))}"${tab === id || (tab === "detail" && id === "candidates") ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  let body = "";
  const planCard = plan => `<div class="stage-card ${plan.status}">
    <strong>v${plan.version} · ${esc(plan.name)}</strong> ${planStatusTag(plan.status, esc)}
    <p class="field-note">${esc(plan.plan_type)} · 事项 ${plan.items.length} 项 · 关联目标 v${esc(data.goals.find(g => g.id === plan.target_goal_id)?.version ?? "—")} · ${esc(plan.source)}</p>
    <p>${esc(plan.summary || "未填写方案说明")}</p>
    <p class="field-note">假设与缺口：${esc(plan.assumptions || "未填写")}；风险：${esc(plan.risks || "未填写")}</p>
    <p class="overview-links"><a href="${esc(planHref({plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer"))}">版本详情 W03</a></p>
  </div>`;
  if (tab === "detail" && selectedPlan) {
    body = renderPlanDetailBody(ctx, selectedPlan, data, activeGoal);
  } else if (tab === "detail") {
    body = `<p>未找到方案。请从备选方案、待审核或历史版本中进入。</p>`;
  } else if (tab === "running") {
    if (!activePlan) body = `<p><span class="status-tag warn">尚无生效方案</span> 当前没有审核启用的运行方案；草稿与候选方案不会自动启用或创建任务。</p>`;
    else {
      const goal = data.goals.find(g => g.id === activePlan.target_goal_id);
      const activeTasks = activePlan.links.filter(link => link.link_status === "active" && link.task_id);
      const done = activeTasks.filter(link => link.task_status === "done").length;
      body += `${planCard(activePlan)}
        <dl class="kv drawer-kv"><dt>关联目标</dt><dd>${goal ? `${esc(goal.name)} v${goal.version} ${goalStatusTag(goal.status, esc)}` : "未关联"}</dd><dt>执行进度</dt><dd>${done} / ${activeTasks.length} 项关联任务已完成；${activeTasks.filter(link => link.task_status === "pending").length} 项待执行</dd><dt>生效时间</dt><dd>${esc(ctx.formatUtcTime(activePlan.activated_at))}</dd><dt>审核意见</dt><dd>${esc(activePlan.review_opinion || "未填写")}</dd></dl>
        ${activeGoal && activePlan.target_goal_id !== activeGoal.id ? `<p class="alert error">提示：当前生效目标 v${activeGoal.version} 与运行方案关联目标 v${goal?.version || "?"} 不一致，需要重新评估方案（本次不自动改写运行方案）。</p>` : ""}
        <p class="overview-links"><a href="${esc(planHref({plan_panel:1, ptab:"detail", plan_id:activePlan.id}, "#w02-drawer"))}">查看完整版本详情 W03</a> · <a href="${esc(planHref({plan_panel:1, ptab:"candidates"}, "#w02-drawer"))}">查看备选方案</a> · <a href="${esc(planHref({create:1}, "#new-plan"))}">新建计划 W06</a></p>`;
    }
  } else if (tab === "candidates") {
    const candidates = data.plans.filter(plan => p03PlanStatusEditable(plan.status));
    body = candidates.length ? candidates.map(plan => {
      const other = activePlan?.id || data.plans.find(item => item.id !== plan.id && item.status !== "archived")?.id || plan.id;
      const compareHref = other && other !== plan.id ? planHref({compare:`${other},${plan.id}`}, "#w04-compare") : "";
      return `${planCard(plan)}<p class="overview-links">
        <a href="${esc(planHref({plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer"))}">编辑 / 添加事项</a>
        · <form method="post" action="${esc(planHref({}, ""))}" class="inline-form"><input type="hidden" name="action" value="plan_submit"><input type="hidden" name="plan_id" value="${esc(plan.id)}"><button class="link-button" type="submit">提交审核 W11</button></form>
        ${compareHref ? ` · <a href="${esc(compareHref)}">方案对比 W04</a>` : ""}
      </p>`;
    }).join("") + `<p class="field-note">候选方案仅供对比与编辑，提交审核并人工确认前不会启用或创建任务。</p>` : "<p>暂无草稿或候选方案。<a href=\"" + esc(planHref({create:1}, "#new-plan")) + "\">新建计划 W06</a></p>";
  } else if (tab === "pending") {
    const pending = data.plans.filter(plan => plan.status === "pending_review");
    body = pending.length ? pending.map(plan => {
      const other = activePlan?.id || data.plans.find(item => item.id !== plan.id && item.status !== "archived")?.id || plan.id;
      const compareHref = other && other !== plan.id ? planHref({compare:`${other},${plan.id}`}, "#w04-compare") : "";
      return `${planCard(plan)}
        <p class="overview-links">${compareHref ? `<a href="${esc(compareHref)}">与当前/其他方案对比 W04</a> · ` : ""}<a href="${esc(planHref({plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer"))}">查看版本详情 W03</a></p>
        <form method="post" action="${esc(planHref({}, ""))}" class="drawer-action"><input type="hidden" name="action" value="plan_review"><input type="hidden" name="plan_id" value="${esc(plan.id)}"><label>审核意见（可选，记录到审核历史）<textarea name="opinion" rows="2" maxlength="1000"></textarea></label><div class="dialog-actions"><button type="submit" name="decision" value="approve">确认并启用方案</button><button type="submit" name="decision" value="reject">驳回</button></div></form>`;
    }).join("") + `<p class="field-note">审核前原生效方案仍然有效；批准后程序归档旧版本、启用新版本并同步未来任务，重复审批不会重复创建任务；不授权任何外部系统写入。</p>` : "<p>暂无待审核方案。</p>";
  } else if (tab === "history") {
    const historyRows = data.plans.filter(plan => ["archived","rejected"].includes(plan.status));
    body = historyRows.length ? historyRows.map(plan => `${planCard(plan)}
      <p class="field-note">审核意见：${esc(plan.review_opinion || "未填写")}；${plan.archived_at ? `归档时间 ${esc(ctx.formatUtcTime(plan.archived_at))}` : plan.reviewed_at ? `驳回时间 ${esc(ctx.formatUtcTime(plan.reviewed_at))}` : ""}</p>
      <form method="post" action="${esc(planHref({}, ""))}" class="drawer-action"><input type="hidden" name="action" value="plan_restore"><input type="hidden" name="plan_id" value="${esc(plan.id)}"><button type="submit">恢复为新候选版本</button></form>`).join("") + `<p class="field-note">恢复历史方案会生成新的候选版本并重新审核，不回写历史记录、不直接改变生效指针。</p>` : "<p>暂无历史或已驳回方案。</p>";
  }
  return `<div class="drawer-overlay"><aside class="drawer-panel plan-drawer" id="w02-drawer" role="dialog" aria-label="W02 运营方案管理"><div class="drawer-head"><h2>W02 运营方案管理${tab === "detail" ? " · W03 版本详情" : ""}</h2><a class="drawer-close" href="${esc(planHref({}, "#rhythm"))}" aria-label="关闭">×</a></div><div class="drawer-tabs">${tabs}</div><div class="drawer-body">${body}</div></aside></div>`;
}

function renderItemDrawer(ctx, plan, item, data, activeGoal) {
  const {esc, planHref, formatUtcTime, taskStates, executorLabels} = ctx;
  const goal = data.goals.find(g => g.id === plan.target_goal_id);
  const links = plan.links.filter(link => link.plan_item_id === item.id);
  const reviews = plan.reviews.filter(review => review.action === "approve");
  const tasks = links.length ? `<ul class="compact-list">${links.map(link => `<li><a href="/workspace?task=${encodeURIComponent(link.task_id)}#w09-drawer">${esc(link.task_title || "关联任务")}</a> · ${esc(taskStates[link.task_status] || "状态未知")} · ${esc(link.task_planned_day || item.start_day)} · ${esc(executorLabels[link.task_executor] || "人工")}</li>`).join("")}</ul>` : "<p class=\"muted\">尚无关联任务（计划未生效或尚未同步）。</p>";
  return `<div class="drawer-overlay"><aside class="drawer-panel item-drawer" id="w14-drawer" role="dialog" aria-label="W14 运营时间条详情"><div class="drawer-head"><h2>W14 运营时间条详情 · ${esc(item.dimension)}</h2><a class="drawer-close" href="${esc(planHref({}, "#rhythm"))}">×</a></div><div class="drawer-body">
    <dl class="kv drawer-kv">
      <dt>标题 / 对象</dt><dd>${esc(item.title)} · ${esc(ctx.productDisplayTitle(ctx.product))}（ASIN ${esc(ctx.product.asin)} / SKU ${esc(ctx.product.sku)}）</dd>
      <dt>所属方案 / 版本</dt><dd>${esc(plan.name)} · v${plan.version} ${planStatusTag(plan.status, esc)}</dd>
      <dt>关联目标</dt><dd>${goal ? `${esc(goal.name)} · v${goal.version} ${goalStatusTag(goal.status, esc)}` : "未关联"}</dd>
      <dt>计划起止</dt><dd>${esc(item.start_day)} 至 ${esc(item.end_day)}（UTC 业务日期）</dd>
      <dt>性质 / 状态</dt><dd>${plan.status === "active" ? "生效计划（实心条）" : plan.status === "pending_review" ? "待审核候选（仅对比模式预览）" : "草稿 / 候选（未生效）"} · ${esc(p03PlanStatusLabels[plan.status] || plan.status)}</dd>
      <dt>事项说明</dt><dd>${esc(item.detail || "未填写")}</dd>
      <dt>目标 / 价格 / 预算</dt><dd>${item.target_value ? `${esc(item.target_value)} ${esc(item.unit || "")}` : "未填写"}${item.price ? `；售价 ${esc(item.price)} ${esc(item.currency)}` : ""}${item.budget ? `；预算 ${esc(item.budget)} ${esc(item.currency)}` : ""}${item.quantity ? `；数量 ${esc(item.quantity)}` : ""}</dd>
      <dt>前置条件</dt><dd>${esc(item.prerequisites || "未填写")}</dd>
      <dt>假设与缺口</dt><dd>${esc(item.assumptions || plan.assumptions || "未填写")}</dd>
      <dt>来源 / 规则</dt><dd>${esc(plan.source)}；活动资格、平台规则与 P10 知识引用尚未接入，不作确定性资格结论。</dd>
      <dt>审核记录</dt><dd>${reviews.length ? reviews.map(r => `${esc(formatUtcTime(r.created_at))} ${esc(r.actor)}：${esc(r.opinion || "通过")}`).join("；") : "尚无生效审核记录"}</dd>
      <dt>实际操作 / 复核</dt><dd>关联任务见下；实际执行结果与复盘以统一任务日志为准，外部实际经营数据待 P04–P08 接入。</dd>
    </dl>
    <h3>关联任务</h3>${tasks}
    <p class="overview-links"><a href="${esc(planHref({plan_panel:1, ptab:"detail", plan_id:plan.id}, "#w02-drawer"))}">查看方案版本详情 W03</a> · <a href="${esc(planHref({plan_panel:1, ptab:"running"}, "#w02-drawer"))}">查看运行方案 W02</a></p>
  </div></aside></div>`;
}

function renderRhythm(ctx, {activeGoal, activePlan, previewPlan, data, auditMode}) {
  const {esc, url, product, planHref, productHref, taskStates, formatUtcTime, productDisplayTitle} = ctx;
  const scales = {year:"年",month:"月",week:"周",day:"日"};
  const scale = Object.hasOwn(scales, url.searchParams.get("scale") || "") ? url.searchParams.get("scale") : "year";
  const focus = validDay(url.searchParams.get("day") || "") ? url.searchParams.get("day") : iso(Date.now());
  const [start, end] = period(scale, focus);
  const dimParam = planDimensions.includes(url.searchParams.get("dim") || "") ? url.searchParams.get("dim") : "";
  const previewId = url.searchParams.get("preview") || "";
  const previewable = data.plans.filter(plan => !["active","archived"].includes(plan.status));
  const requestedPreview = previewable.find(plan => plan.id === previewId) || null;
  const effectivePreview = previewPlan || requestedPreview;
  const previewMissing = previewId && !requestedPreview;
  const link = (extra, hash = "#rhythm") => esc(planHref(extra, hash));
  const units = Object.entries(scales).map(([key,label]) => `<a href="${link({scale:key, day:focus, dim:dimParam, preview:previewId})}"${scale === key ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  const count = scale === "year" ? 12 : scale === "month" ? Math.round((end - start) / dayMs) : scale === "week" ? 7 : 8;
  const ticks = Array.from({length:count}, (_, i) => {
    const label = scale === "year" ? `${i + 1}月` : scale === "day" ? `${String(i * 3).padStart(2,"0")}:00` : scale === "week" ? iso(start + i * dayMs).slice(5) : String(i + 1);
    return `<span>${label}</span>`;
  }).join("");
  const hidden = product ? `<input type="hidden" name="store" value="${esc(product.storeId)}"><input type="hidden" name="asin" value="${esc(product.asin)}"><input type="hidden" name="sku" value="${esc(product.sku)}">` : "";
  const barPosition = (startDay, endDay) => {
    const s = Date.parse(startDay), e = Date.parse(endDay) + dayMs;
    const left = Math.max(0, Math.min(100, 100 * (s - start) / (end - start)));
    const right = Math.max(0, Math.min(100, 100 * (e - start) / (end - start)));
    return {left, width: Math.max(1.5, right - left)};
  };
  const lanes = planDimensions.filter(dim => !dimParam || dim === dimParam).map(dim => {
    const entries = [];
    if (activePlan) {
      for (const item of activePlan.items.filter(item => item.dimension === dim && item.start_day <= iso(end - 1) && item.end_day >= iso(start))) {
        entries.push({kind:"active", item, plan:activePlan, label:`生效 v${activePlan.version} · ${item.title}`});
      }
    }
    if (effectivePreview && effectivePreview.id !== activePlan?.id) {
      for (const item of effectivePreview.items.filter(item => item.dimension === dim && item.start_day <= iso(end - 1) && item.end_day >= iso(start))) {
        entries.push({kind:"candidate", item, plan:effectivePreview, label:`${p03PlanStatusLabels[effectivePreview.status] || "候选"} v${effectivePreview.version} · ${item.title}`});
      }
    }
    for (const draft of (ctx.planDrafts || []).filter(d => (d.dimension || "").trim() === dim && d.start_day <= iso(end - 1) && d.end_day >= iso(start))) {
      entries.push({kind:"draft", draft, label:`旧版草稿 · ${draft.title}`});
    }
    const actuals = [];
    if (activePlan) {
      for (const linkRow of activePlan.links.filter(linkRow => linkRow.link_status === "active" && linkRow.task_status === "done")) {
        const item = activePlan.items.find(item => item.id === linkRow.plan_item_id);
        if (item && item.dimension === dim) {
          const dayValue = iso((linkRow.task_completed_at || Date.parse(linkRow.task_planned_day || item.start_day)) * 1000);
          if (dayValue >= iso(start) && dayValue <= iso(end - 1)) actuals.push({linkRow, item, dayValue});
        }
      }
    }
    const height = Math.max(34, 14 + entries.length * 25 + (actuals.length ? 14 : 0));
    const bars = entries.map((entry, index) => {
      const top = 5 + index * 25;
      if (entry.kind === "draft") {
        const pos = barPosition(entry.draft.start_day, entry.draft.end_day);
        return `<a class="plan-bar" data-kind="draft" style="left:${pos.left}%;width:${pos.width}%;top:${top}px" href="#draft-${esc(entry.draft.id)}" title="${esc(entry.label)}">${esc(entry.draft.title)}</a>`;
      }
      const pos = barPosition(entry.item.start_day, entry.item.end_day);
      const href = planHref({item:entry.item.id, plan:entry.plan.id}, "#w14-drawer");
      return `<a class="plan-bar ${entry.kind}" style="left:${pos.left}%;width:${pos.width}%;top:${top}px" href="${esc(href)}" title="${esc(entry.label)}">${esc(entry.label)}</a>`;
    }).join("");
    const actualHtml = actuals.map(actual => {
      const pos = barPosition(actual.dayValue, actual.dayValue);
      return `<a class="plan-marker actual" style="left:${pos.left}%" href="${esc(planHref({item:actual.item.id, plan:activePlan.id}, "#w14-drawer"))}" title="实际完成：${esc(actual.linkRow.task_title || actual.item.title)} · ${esc(actual.dayValue)}">✓ 实际完成</a>`;
    }).join("");
    return `<div class="plan-row"><strong>${esc(dim)}</strong><div class="plan-lane" style="height:${height}px">${bars || `<span class="plan-empty">未安排</span>`}${actualHtml}</div></div>`;
  }).join("");
  const unclassified = !dimParam ? (ctx.planDrafts || []).filter(draft => !(draft.dimension || "").trim() && draft.start_day <= iso(end - 1) && draft.end_day >= iso(start)) : [];
  const unclassifiedLane = unclassified.length ? `<div class="plan-row"><strong>未分类草稿</strong><div class="plan-lane" style="height:${Math.max(34, 14 + unclassified.length * 25)}px">${unclassified.map((draft, index) => {
    const pos = barPosition(draft.start_day, draft.end_day);
    return `<a class="plan-bar" data-kind="draft" style="left:${pos.left}%;width:${pos.width}%;top:${5 + index * 25}px" href="#draft-${esc(draft.id)}" title="旧版草稿 · ${esc(draft.title)}">${esc(draft.title)}</a>`;
  }).join("")}</div></div>` : "";
  const goalLane = activeGoal && activeGoal.key_date && activeGoal.key_date >= iso(start) && activeGoal.key_date <= iso(end - 1)
    ? `<div class="plan-row"><strong>目标节点</strong><div class="plan-lane" style="height:34px"><a class="plan-marker goal" style="left:${Math.max(0,Math.min(98,100*(Date.parse(activeGoal.key_date)-start)/(end-start)))}%" href="${esc(planHref({goal_panel:1, gtab:"main"}, "#w01-drawer"))}" title="目标关键日期 ${esc(activeGoal.key_date)}">◆ 目标 ${esc(activeGoal.key_date)}</a></div></div>`
    : `<div class="plan-row"><strong>目标节点</strong><div class="plan-lane" style="height:34px"><span class="plan-empty">${activeGoal ? "当前周期未设置目标关键日期" : "尚无生效目标"}</span></div></div>`;
  const filterForm = `<form class="plan-filter-form" method="get" action="/products/plan#rhythm">${hidden}<input type="hidden" name="scale" value="${scale}"><input type="hidden" name="day" value="${focus}"><input type="hidden" name="preview" value="${previewId}"><label>运营维度筛选 W12<select name="dim"><option value="">全部九维度</option>${planDimensions.map(dim => `<option${dimParam === dim ? " selected" : ""}>${esc(dim)}</option>`).join("")}</select></label><button>筛选</button></form>`;
  const previewForm = `<form class="plan-filter-form" method="get" action="/products/plan#rhythm">${hidden}<input type="hidden" name="scale" value="${scale}"><input type="hidden" name="day" value="${focus}"><input type="hidden" name="dim" value="${dimParam}"><label>对比模式预览候选<select name="preview"><option value="">仅显示生效方案</option>${previewable.map(plan => `<option value="${esc(plan.id)}"${requestedPreview?.id === plan.id ? " selected" : ""}>${esc(plan.name)} · v${plan.version}（${esc(p03PlanStatusLabels[plan.status])}）</option>`).join("")}</select></label><button>预览</button></form>`;
  const dayItems = scale === "day" ? (() => {
    const day = focus;
    const rows = [];
    if (activeGoal && activeGoal.key_date === day) rows.push(`<li><span class="status-tag warn">目标</span> <strong>${esc(activeGoal.name)}</strong> 关键日期：${esc(activeGoal.key_date)}</li>`);
    if (activePlan) for (const item of activePlan.items.filter(item => item.start_day <= day && item.end_day >= day)) rows.push(`<li><span class="status-tag ok">生效计划</span> <a href="${esc(planHref({item:item.id, plan:activePlan.id}, "#w14-drawer"))}">${esc(item.title)}</a> · ${esc(item.dimension)} · ${esc(item.start_day)} 至 ${esc(item.end_day)}</li>`);
    if (effectivePreview && effectivePreview.id !== activePlan?.id) for (const item of effectivePreview.items.filter(item => item.start_day <= day && item.end_day >= day)) rows.push(`<li><span class="status-tag warn">对比候选</span> <a href="${esc(planHref({item:item.id, plan:effectivePreview.id}, "#w14-drawer"))}">${esc(item.title)}</a> · ${esc(effectivePreview.name)} v${effectivePreview.version}</li>`);
    for (const task of (ctx.related?.tasks || []).filter(task => task.planned_day === day || (task.completed_at && iso(task.completed_at * 1000) === day))) rows.push(`<li><span class="status-tag">${task.status === "done" ? "实际完成" : "任务"}</span> <a href="/workspace?task=${encodeURIComponent(task.id)}#w09-drawer">${esc(task.title || "未命名任务")}</a> · ${esc(taskStates[task.status] || task.status)}</li>`);
    return `<section class="p03-day-agenda card" id="w15-day-agenda"><h3>W15 指定日期运营事项 · ${esc(day)}</h3>${rows.length ? `<ul class="p03-bullets">${rows.join("")}</ul>` : "<p>该日期没有已记录的生效计划、任务或目标节点。</p>"}<p class="field-note">候选仅在对比模式单独展示；无确定日期事项不会伪装为定时任务。</p></section>`;
  })() : "";
  return `<section id="rhythm" class="p03-rhythm card">
    <div class="plan-head"><h2>运营节奏图</h2><nav aria-label="时间尺度">${units}</nav></div>
    <div class="plan-controls"><a href="${link({scale, day:iso(start - dayMs), dim:dimParam, preview:previewId})}">上一周期</a><strong>${iso(start)} — ${iso(end - 1)}</strong><a href="${link({scale, day:iso(end), dim:dimParam, preview:previewId})}">下一周期</a><a href="${link({scale, day:iso(Date.now()), dim:dimParam, preview:previewId})}">今天</a>
      <form action="/products/plan#rhythm">${hidden}<input type="hidden" name="scale" value="${scale}"><input type="hidden" name="dim" value="${dimParam}"><input type="hidden" name="preview" value="${previewId}"><label>日期跳转 W13 <input aria-label="跳转日期" type="date" name="day" value="${focus}" required></label><button>跳转</button></form>
    </div>
    <div class="p03-filter-row">${filterForm}${previewForm}</div>
    ${previewMissing ? `<p class="alert error">预览方案不在当前产品授权范围，已仅显示生效方案。</p>` : ""}
    ${effectivePreview ? `<p class="alert info">当前处于对比模式：虚线浅色条为候选/待审核方案 ${esc(effectivePreview.name)} v${effectivePreview.version}，仅供预览，不改变当前运行版本。</p>` : ""}
    <p>${product ? `主图显示当前生效方案 v${activePlan?.version || "—"}；${previewId ? "并预览对比候选" : "未开启候选对比"}。点击时间条查看详情 W14。` : "选择店铺和商品后，可查看该商品的年度/月/周/日运营节奏。"}</p>
    <p class="p03-legend"><span class="legend-swatch active"></span>实心条：生效计划 <span class="legend-swatch candidate"></span>虚线浅色条：对比候选（仅对比模式） <span class="legend-swatch draft"></span>点线灰条：旧版草稿（候选） <span class="legend-diamond">◆</span>目标日期 <span class="legend-check">✓</span>实际完成（任务日志） ｜ 预测与外部经营实际数据待 P04–P08 接入</p>
    <div class="plan-scroll"><div class="plan-grid" style="--ticks:${count}">
      <div class="plan-row"><strong>运营维度</strong><div class="plan-ticks">${ticks}</div></div>
      ${lanes}${unclassifiedLane}${goalLane}
    </div></div>
    <p class="field-note">计划、实际（内部任务完成日志）、目标、对比候选分开呈现；没有外部数据证据不绘制实际经营走势，不推断平台资格。</p>
    ${dayItems}
  </section>`;
}

export function renderP03Page(ctx) {
  const {esc, url, product, planHref, productHref, data, activeGoal, activePlan, activeTarget, latestReport, taskStates, executorLabels} = ctx;
  const selected = ctx.product;
  const p2 = renderP03Phase2({...ctx, phase2GoalFormFields: goalFormFields}, {activeGoal, activePlan, data});
  const pendingPlans = data.plans.filter(plan => plan.status === "pending_review");
  const candidatePlans = data.plans.filter(plan => p03PlanStatusEditable(plan.status));
  const pendingGoals = data.goals.filter(goal => goal.status === "candidate");
  const plannedMode = url.searchParams.get("preview") || "";
  const previewRequested = plannedMode ? data.plans.find(plan => plan.id === plannedMode) || null : null;
  const previewPlan = previewRequested && ["draft","candidate","pending_review"].includes(previewRequested.status) ? previewRequested : null;
  const pendingParam = url.searchParams.get("p03_error") || "";
  const saved = url.searchParams.get("saved") === "1";
  const alert = pendingParam ? `<p class="alert error" role="alert">${esc(pendingParam)}</p>` : saved ? `<p class="alert ok">操作已保存。</p>` : "";
  const goalCard = `<section><h2>当前主要目标</h2>${selected ? (activeGoal
    ? `<p><span class="status-tag ok">P03 已生效目标</span> <strong>${esc(activeGoal.name)}</strong> · v${activeGoal.version}</p>
       <p>当前阶段：${esc(activeGoal.stage)} · 主要目标：${esc(activeGoal.goal_type)}${activeGoal.target_value ? ` ${esc(activeGoal.target_value)} ${esc(activeGoal.unit || "")}` : ""}${activeGoal.target_price ? ` · 目标售价 ${esc(activeGoal.target_price)} ${esc(activeGoal.currency)}` : ""}</p>
       <p class="field-note">周期：${esc(activeGoal.period_start)} 至 ${esc(activeGoal.period_end)}${activeGoal.key_date ? ` · 关键日期 ${esc(activeGoal.key_date)}` : ""} · 优先级 ${esc(activeGoal.priority)}</p>`
    : `<p><span class="status-tag warn">待制定</span> 当前没有已生效的 P03 运营目标；未设置主目标与关键日期，不以示例补造。</p>`)
    + (activeTarget ? `<p class="field-note">P02 基础阶段目标：<span class="status-tag ok">已生效阶段目标</span> ${esc(activeTarget.stage)}（v${activeTarget.version}）· ${esc(activeTarget.primary_goal)}；偏差：${esc(ctx.parseDeviation(activeTarget.primary_actual, activeTarget.primary_target).text)}</p>` : "")
    + `<p class="field-note">${pendingGoals.length ? `待审核目标候选 ${pendingGoals.length} 个（不覆盖当前生效目标）。` : "无待审核目标候选。"}</p>
       <p class="overview-links"><a href="${esc(planHref({goal_panel:1, gtab:"main"}, "#w01-drawer"))}">管理目标 W01</a></p>`
    : "<p>请选择商品查看当前主要目标与辅助目标。</p>"}</section>`;
  const planCard = `<section><h2>当前运行方案</h2>${selected ? (activePlan
    ? `<p><span class="status-tag ok">生效中</span> <strong>${esc(activePlan.name)}</strong> · v${activePlan.version}</p>
       <p class="field-note">关联目标 v${esc(data.goals.find(g => g.id === activePlan.target_goal_id)?.version ?? "—")} · 计划事项 ${activePlan.items.length} 项 · 待审核方案 ${pendingPlans.length} 个</p>
       ${activeGoal && activePlan.target_goal_id !== activeGoal.id ? `<p class="alert error">运行方案基于旧目标版本，需重新评估调整（本次不自动改写）。</p>` : ""}`
    : `<p><span class="status-tag warn">尚无生效方案</span> 尚未建立并审核启用运行方案。</p><p class="field-note">草稿与候选方案 ${candidatePlans.length} 个；待审核 ${pendingPlans.length} 个。</p>`)
    + `<p class="field-note">计划草稿均为候选，不自动启用或创建任务。</p><p class="overview-links"><a href="${esc(planHref({plan_panel:1, ptab:"running"}, "#w02-drawer"))}">方案管理 W02</a></p>`
    : "<p>请选择商品查看当前生效方案。</p>"}</section>`;
  let aiCard;
  if (!selected) aiCard = "<p>请选择商品查看 AI 判断。</p>";
  else aiCard = p2.aiCard || "<p>尚无真实 AI 综合判断，不以固定规则冒充模型分析。</p>";
  const aiSummary = `<section><h2>AI 分析与判断</h2>${aiCard}</section>`;
  const formAction = selected ? productHref(selected, "/products/plan") : "/products/plan";
  const tasksLink = selected ? productHref(selected, "/products/tasks") : "/products/tasks";
  const createOpen = url.searchParams.get("create") === "1" ? " open" : "";
  const newPlanForm = !selected ? "<p>请选择商品后创建计划。</p>" : `<details class="create p03-new-plan" id="new-plan"${createOpen}><summary>新建计划 W06（基础版）</summary>
    <p class="field-note">统一六步流程已接入：目标输入 → 数据与知识 W07 → 逆向推演 W08 → 正向影响 W09 → 多方案比较 W10 → 方案审核 W11；缺接口与实际规则时如实标注待核实，不伪造结果。</p>
    <p class="overview-links"><a class="button-link" href="${esc(planHref({wizard:1, wstep:1}, "#w06-wizard"))}">打开六步统一新建计划 W06</a> <a href="${esc(planHref({analysis:1, atab:"summary"}, "#w05-analysis-drawer"))}">AI 计划分析 W05</a> <a href="${esc(planHref({w07:1}, "#p2-w07-drawer"))}">数据与知识 W07</a></p>
    <p class="field-note">下方保留基础版人工建计划入口（兼容）；新建计划草稿 W06（旧版兼容入口）保留在页面下方基础草稿区。</p>
    ${activeGoal ? `<form method="post" action="${esc(formAction)}">${planDraftFormFields(esc, activeGoal)}
      <details class="p03-form-group"><summary>首条计划事项（可选；候选方案至少需要一条）</summary>${planItemFields(esc, "item_")}</details>
      <div class="dialog-actions"><button type="submit" name="intent" value="draft">保存草稿</button><button type="submit" name="intent" value="candidate">保存为候选方案</button></div>
    </form>` : `<p class="alert error">尚无生效目标，请先到 <a href="${esc(planHref({goal_panel:1, gtab:"main"}, "#w01-drawer"))}">W01 运营目标管理</a> 制定并审核启用目标。</p>`}
  </details>`;
  const legacyEntries = (ctx.planDrafts || []).map(draft => `<div class="task" id="draft-${esc(draft.id)}"><div><strong>${esc(draft.title)}</strong><small>旧版基础草稿 · ${esc(draft.start_day)} 至 ${esc(draft.end_day)}</small><p>${esc(draft.goal)}</p><p>假设与数据缺口：${esc(draft.assumptions || "未填写")}</p></div></div>`).join("");
  const legacySection = `<details class="p03-legacy"${legacyEntries ? "" : ""}><summary>旧版基础草稿（兼容保留）</summary>
    <p class="field-note">旧版直接保存的计划草稿均为候选，不自动启用或创建任务；新的 P03 版本化流程请使用上方“新建计划 W06（基础版）”。</p>
    ${selected ? `<details id="legacy-new-plan"><summary>新建计划草稿 W06（旧版兼容）</summary><form method="post" action="${esc(formAction)}"><input type="hidden" name="id" value="${crypto.randomUUID()}"><label>计划名称<input name="title" required maxlength="120"></label><label>运营目标<textarea name="goal" required maxlength="2000"></textarea></label><label>运营维度<select name="dimension">${planDimensions.map(item => `<option>${esc(item)}</option>`).join("")}</select></label><label>开始日期<input type="date" name="start_day" required></label><label>结束日期<input type="date" name="end_day" required></label><label>假设与数据缺口<textarea name="assumptions" maxlength="2000"></textarea></label><button>保存草稿</button></form></details>` : ""}
    ${legacyEntries || "<p>暂无旧版基础草稿。</p>"}
  </details>`;
  const activeLinks = activePlan ? activePlan.links.filter(link => link.link_status === "active" && link.task_id) : [];
  const filter = ["pending","all","done"].includes(url.searchParams.get("task_filter") || "") ? url.searchParams.get("task_filter") : "pending";
  const scheduled = activeLinks.filter(link => filter === "all" ? true : filter === "done" ? link.task_status === "done" : link.task_status !== "done");
  const scheduleLinks = [["pending","待处理"],["all","全部"],["done","已完成"]].map(([id,label]) => `<a href="${esc(planHref({task_filter:id}, "#recent-schedule"))}"${filter === id ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  const scheduleHtml = `<section class="p03-side-card card" id="recent-schedule"><div class="section-head"><h2>近期执行安排</h2></div>
    <p class="p03-side-sub">生效方案 v${esc(activePlan?.version || "—")} · 按日期查看关联任务</p>
    <nav class="p03-mini-tabs">${scheduleLinks}</nav>
    ${!selected ? "<p>请选择商品查看近期执行安排。</p>" : !activePlan ? "<p class=\"muted\">尚无生效方案，不编造定时任务。</p>" : scheduled.length ? `<ul class="compact-list p03-schedule-list">${scheduled.map(link => `<li><a href="/workspace?task=${encodeURIComponent(link.task_id)}#w09-drawer">${esc(link.task_title || "未命名任务")}</a><small>${esc(link.task_planned_day || "未排期")}（UTC） · ${esc(taskStates[link.task_status] || link.task_status)} · ${esc(ctx.executorLabels[link.task_executor] || "人工")}</small></li>`).join("")}</ul>` : `<p class="muted">当前筛选下暂无关联任务。</p>`}
    <p class="field-note">复用 09 同一任务服务与任务 ID（W17），点击进入 P01 任务详情（W16）；无确定日期事项不伪装为定时任务。${activePlan ? `已完成 ${activeLinks.filter(l => l.task_status === "done").length} / ${activeLinks.length} 项。` : ""}</p>
    <p class="overview-links"><a href="${esc(tasksLink)}">查看全部关联任务 W11</a></p>
  </section>`;
  const rhythm = renderRhythm(ctx, {activeGoal, activePlan, previewPlan, data});
  const mainClass = "p03-main";
  const sections = `<h2 class="plan-title">运营节奏与计划</h2>${alert}
    <div class="plan-summary">${goalCard}${planCard}${aiSummary}</div>
    ${p2.inlineHtml || ""}
    <div class="p03-grid"><div class="${mainClass}">${rhythm}${newPlanForm}${legacySection}</div>${scheduleHtml}</div>`;
  const overlays = [];
  if (selected && url.searchParams.get("goal_panel") === "1") overlays.push(renderGoalDrawer(ctx, data));
  if (selected && url.searchParams.get("plan_panel") === "1") overlays.push(renderPlanDrawer(ctx, data, activeGoal, activePlan));
  if (selected && p2.overlays) overlays.push(p2.overlays);
  const compare = url.searchParams.get("compare") || "";
  if (selected && compare) overlays.push(renderCompareDrawer(ctx, data, compare.split(",").map(item => item.trim())));
  const itemId = url.searchParams.get("item") || "", itemPlanId = url.searchParams.get("plan") || "";
  if (selected && itemId && itemPlanId) {
    const plan = data.plans.find(p => p.id === itemPlanId);
    const item = plan?.items.find(i => i.id === itemId);
    if (plan && item) overlays.push(renderItemDrawer(ctx, plan, item, data, activeGoal));
  }
  return {sections, overlays: overlays.join("")};
}