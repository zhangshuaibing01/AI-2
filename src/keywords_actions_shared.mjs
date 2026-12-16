import { SCOPE_SQL, selfArgs, oneRow, allRows, runDb, trimField, normalizeKeyword, parseJson, parseTags, isDateStr, parseNumberField } from "./keywords_core.mjs";

export const uid = () => crypto.randomUUID();
export async function dbInsert(db, table, row) {
  const keys = Object.keys(row);
  await runDb(db, `INSERT INTO ${table}(${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`, ...keys.map(k => row[k]));
}
export function scopeCols(owner, scope) {
  return {owner_id:owner, connection_name:scope.connectionName || "", customer_id:scope.customerId || "", store_id:scope.storeId || "", marketplace_id:scope.marketplaceId || "ATVPDKIKX0DER", asin:scope.asin || "", sku:scope.sku || ""};
}
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const ALLOWED_ASSET_VALUES = ["core","key","normal","unverified"];
export const ALLOWED_PROMO_STATUSES = ["not_promoted","testing","key_promotion","rank_maintain","paused"];
export const ALLOWED_KEYWORD_SOURCES = ["self","competitor","market","search_term","manual","ai"];
export const ALLOWED_CAMPAIGN_TYPES = ["sponsored_products","sponsored_brands","sponsored_display","other"];
export const ALLOWED_STATUSES = ["enabled","paused","archived"];
export const ALLOWED_GRANULARITIES = ["campaign","ad_group","target"];
export const ALLOWED_TARGET_KINDS = ["keyword","product","category","auto"];
export const ALLOWED_MATCH_TYPES = ["exact","phrase","broad","asin","category","auto","other"];
export const ALLOWED_PLACEMENTS = ["top_search","rest_search","product_pages","other"];
export const ALLOWED_NATURES = ["actual","estimated"];
export const ALLOWED_OPERATION_ENTITY = ["campaign","ad_group","target","keyword","placement","listing","promotion","price","other"];
export const ALLOWED_OPERATION_CHANGE = ["bid","budget","placement_adjustment","match","negative","pause","resume","price","promo","listing","status","other"];
export const ALLOWED_OPERATION_NATURE = ["actual","plan","prediction","unverified"];
export const ALLOWED_ITEM_TYPES = ["rank_deviation","cost_anomaly","conversion_issue","maintenance_saving","high_conversion_search_term","low_effort_traffic","profit_inventory_risk","pending_review","effect_review","data_missing","manual","ai_suggestion"];
export const ALLOWED_ITEM_PRIORITIES = ["high","medium","low"];
export const ALLOWED_ITEM_STATUSES = ["open","observing","in_progress","candidate_generated","review_pending","resolved"];

export function raw(v, max = 500) { return String(v ?? "").trim().slice(0, max); }
export function getChecked(form, name) {
  const rows = form.getAll(name).map(v => String(v || "").trim()).filter(Boolean);
  const csv = form.get(name);
  if (rows.length <= 1 && csv && csv.includes(",")) return csv.split(",").map(s => s.trim()).filter(Boolean);
  return rows;
}
export function parseTagsInput(value) {
  const parts = raw(value, 1000).split(/[,，\n;；]+/).map(s => s.trim()).filter(Boolean);
  if (parts.length > 12) return {ok:false, error:"标签最多 12 个。"};
  for (const tag of parts) if (tag.length > 30) return {ok:false, error:"单个标签不能超过 30 个字符。"};
  return {ok:true, tags:Array.from(new Set(parts))};
}
export function parseCurrency(value, fallback = "USD") {
  const cur = (raw(value, 10) || fallback).toUpperCase();
  return /^[A-Z]{3}$/.test(cur) ? {ok:true, value:cur} : {ok:false, error:"币种需为 3 位大写字母。"};
}
export function parseOptionalDate(value, label) {
  const v = raw(value, 10);
  if (!v) return {ok:true, value:""};
  if (!isDateStr(v)) return {ok:false, error:`${label}日期格式无效。`};
  return {ok:true, value:v};
}
export function safeJson(v, fallback = []) { const out = parseJson(v, fallback); return out === null || out === undefined ? fallback : out; }
export function normalizeWord(v) { return normalizeKeyword(v); }
export function looksLikeKeyword(norm) { return /^[\p{L}\p{N}][\p{L}\p{N}\s\-'&./+]*$/u.test(norm); }
export function modelIssue(rows, model) {
  if (!rows.length) return "尚未配置已验证 AI 模型，请先在「AI 与集成」完成模型连接与验证。";
  if (model && !rows.some(r => r.model === model)) return "所选模型不在当前已验证模型列表中。";
  return "";
}
export async function scopedKeyword(db, owner, scope, id) { return id ? await oneRow(db, `SELECT * FROM kw_keywords WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null; }
export async function scopedCampaign(db, owner, scope, id) { return id ? await oneRow(db, `SELECT * FROM kw_campaigns WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null; }
export async function scopedGroup(db, owner, scope, id) { return id ? await oneRow(db, `SELECT * FROM kw_ad_groups WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null; }
export async function scopedTarget(db, owner, scope, id) { return id ? await oneRow(db, `SELECT * FROM kw_ad_targets WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null; }
export async function scopedSearchTerm(db, owner, scope, id) { return id ? await oneRow(db, `SELECT * FROM kw_ad_search_terms WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null; }
export async function scopedItem(db, owner, scope, id) { return id ? await oneRow(db, `SELECT * FROM kw_optimization_items WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null; }
export async function scopedReport(db, owner, scope, id) { return id ? await oneRow(db, `SELECT * FROM kw_ai_reports WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope)) : null; }
export function parseOptionalInt(form, name, label, opts = {}) { return parseNumberField(form.get(name), label, opts); }
export function formKeywordIds(form, name = "ids") { return getChecked(form, name); }
export function snapshotTarget(kw) {
  return {target_natural_rank:kw.target_natural_rank ?? null, target_ad_rank:kw.target_ad_rank ?? null, target_period_days:kw.target_period_days ?? null, cost_budget_limit:kw.cost_budget_limit ?? null, budget_currency:kw.budget_currency || "USD", review_date:kw.review_date || ""};
}
export function parseTargetsFromForm(form, existing = {}) {
  const val = (name, fallback) => form.has(name) ? form.get(name) : fallback;
  const natural = parseNumberField(val("target_natural_rank", existing.target_natural_rank), "自然排名目标", {min:1, max:200, integer:true});
  if (!natural.ok) return {ok:false, error:natural.error};
  const ad = parseNumberField(val("target_ad_rank", existing.target_ad_rank), "广告排名目标", {min:1, max:200, integer:true});
  if (!ad.ok) return {ok:false, error:ad.error};
  const days = parseNumberField(val("target_period_days", existing.target_period_days), "目标周期天数", {min:1, max:365, integer:true});
  if (!days.ok) return {ok:false, error:days.error};
  const limit = parseNumberField(val("cost_budget_limit", existing.cost_budget_limit), "花费预算上限", {min:0});
  if (!limit.ok) return {ok:false, error:limit.error};
  const cur = parseCurrency(val("budget_currency", existing.budget_currency || "USD"), existing.budget_currency || "USD");
  if (!cur.ok) return {ok:false, error:cur.error};
  const reviewVal = val("review_date", existing.review_date || "");
  const review = parseOptionalDate(reviewVal, "复核");
  if (!review.ok) return {ok:false, error:review.error};
  return {ok:true, values:{target_natural_rank:natural.value, target_ad_rank:ad.value, target_period_days:days.value, cost_budget_limit:limit.value, budget_currency:cur.value, review_date:review.value}};
}
export function sameTargets(a, b) {
  return Number(a.target_natural_rank ?? 0) === Number(b.target_natural_rank ?? 0) && String(a.target_natural_rank ?? "") === String(b.target_natural_rank ?? "") &&
    String(a.target_ad_rank ?? "") === String(b.target_ad_rank ?? "") &&
    String(a.target_period_days ?? "") === String(b.target_period_days ?? "") &&
    String(a.cost_budget_limit ?? "") === String(b.cost_budget_limit ?? "") &&
    String(a.budget_currency || "USD") === String(b.budget_currency || "USD") &&
    String(a.review_date || "") === String(b.review_date || "");
}