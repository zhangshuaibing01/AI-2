import {icUid, icNow, icRun, icJson, icParse, icText} from "./integration_core.mjs";

export const TOOL_ANALYSIS_VIEWS = [
  ["function","功能用途：该工具实际做什么，不能把名称猜测当事实"],
  ["io","输入输出：必填/可选参数、返回对象和字段，不明写待验证"],
  ["grain","业务粒度与范围：店铺/站点/ASIN/SKU/时间窗/归属窗口"],
  ["read_write","读写性质与风险：只读、写入、审批、影响对象"],
  ["permission","权限与身份：所需授权、账号/店铺范围、最低权限"],
  ["scenarios","适合的AI-2业务场景和页面，不适用场景"],
  ["risks","数据质量、频率、时区、口径、重试和误用风险"],
  ["advice","改造与验证建议：优先只读、小范围真实测试、人工审核"]
];

export function buildToolAnalysisPrompt(tool) {
  const schema = icParse(tool.schema_json, {}) || {};
  return {
    system: "你是 AI-2 软件对接中心的接口分析助手。只根据提供的真实工具定义做分析，不能编造字段、权限或保证可用；不确定的内容明确写“待真实调用验证”。输出必须是严格 JSON 对象，不包含 Markdown。",
    user: `请分析以下外部接口工具，返回 JSON，键为 function,io,grain,read_write,permission,scenarios,risks,advice，每个值用字符串数组列出要点：\n\n工具ID：${tool.tool_id}\n名称：${tool.name || ""}\n描述：${tool.description || ""}\n类型：${tool.tool_type || "unknown"}\nSchema：${JSON.stringify(schema).slice(0, 12000)}`
  };
}

export function normalizeToolAnalysis(raw) {
  let obj = raw;
  if (typeof raw === "string") {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    obj = icParse(fenced ? fenced[1] : raw, null);
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw Error("AI 返回不是有效 JSON 对象");
  const out = {};
  for (const [key] of TOOL_ANALYSIS_VIEWS) {
    const value = obj[key] ?? obj[key.replace("_","")];
    const list = Array.isArray(value) ? value : (typeof value === "string" ? value.split(/\n+/).filter(Boolean) : []);
    if (!list.length) throw Error("AI 返回缺少视图：" + key);
    out[key] = list.map(x => String(x).trim().slice(0, 1200)).filter(Boolean).slice(0, 12);
  }
  return out;
}

export async function analyzeToolWithModel(db, owner, toolRow, {callModel, chosenModel}) {
  const prompt = buildToolAnalysisPrompt(toolRow);
  const started = Date.now();
  let result;
  try {
    result = await callModel({prompt: `${prompt.system}\n\n${prompt.user}`, model: chosenModel, maxTokens: 3600});
  } catch (error) {
    result = {ok:false, error:error?.message || "模型调用异常"};
  }
  const provider = result?.provider || "";
  const modelId = result?.model || chosenModel || "";
  const id = icUid("ta");
  if (!result || !result.ok) {
    const message = result?.error || "模型调用失败";
    await icRun(db, "INSERT INTO ic_tool_analyses(id,owner_id,tool_row_id,model,provider,status,report_json,error_note) VALUES(?,?,?,?,?, 'error','',?)", id, owner, toolRow.id, modelId, provider, message.slice(0,400));
    return {ok:false, error:message};
  }
  try {
    const report = normalizeToolAnalysis(result.data ?? result.text ?? result.content ?? "");
    await icRun(db, "INSERT INTO ic_tool_analyses(id,owner_id,tool_row_id,model,provider,status,report_json,prompt_version) VALUES(?,?,?,?,?, 'success',?,'p12-tool-v1')", id, owner, toolRow.id, modelId, provider, icJson(report));
    await icRun(db, "UPDATE ic_interface_tools SET ai_analysis_json=?, updated_at=unixepoch() WHERE id=? AND owner_id=?", icJson({id,model:modelId,provider,report,createdAt:icNow()}), toolRow.id, owner);
    return {ok:true, report, analysisId:id, model:modelId, provider, durationMs:Date.now()-started};
  } catch (error) {
    await icRun(db, "INSERT INTO ic_tool_analyses(id,owner_id,tool_row_id,model,provider,status,report_json,error_note) VALUES(?,?,?,?,?, 'error','',?)", id, owner, toolRow.id, modelId, provider, (error?.message || "无效响应").slice(0,400));
    return {ok:false, error:error?.message || "AI 响应无效"};
  }
}