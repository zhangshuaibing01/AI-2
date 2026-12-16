import { normalizeKwPeriod, periodParams, parseNumberField } from "./keywords_core.mjs";
import { handlePlanAction } from "./keywords_plan.mjs";
import { handleKeywordActions } from "./keywords_actions_kw.mjs";
import { handleDataActions } from "./keywords_actions_data.mjs";
import { handleAiItemActions, scanOptimizationItems } from "./keywords_actions_ai.mjs";

export async function handleP05Action({db, owner, scope, product, customerName = "", form, callModel = null, modelRows = []}) {
  const period = normalizeKwPeriod(form);
  const fail = (message, extra = {}) => ({params:{...periodParams(period), ...extra, error:String(message || "操作失败").slice(0, 360)}});
  const ok = (extra = {}, hash = "") => ({params:{...periodParams(period), ...extra}, hash});
  const action = String(form.get("action") || "").trim();
  if (!action) return fail("请求缺少操作类型。");
  const ctx = {action, db, owner, scope, product, customerName, form, callModel, modelRows, period, periodParams:periodParams(period), parseNumberField, fail, ok};
  if (action.startsWith("plan_")) return await handlePlanAction(ctx);
  let result = await handleKeywordActions(ctx);
  if (result) return result;
  result = await handleDataActions(ctx);
  if (result) return result;
  result = await handleAiItemActions(ctx);
  if (result) return result;
  return fail("不支持的 P05 操作类型。");
}

export { scanOptimizationItems };