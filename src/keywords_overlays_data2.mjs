import {
  aggregateMetrics, parseJson, keywordMetrics, keywordTarget, activePromoPlans, targetStatus, latestRankObservation,
  targetMetrics, groupMetrics, campaignMetrics, keywordTargetIds, inPeriod, fmtNum
} from "./keywords_core.mjs";
import { renderItemReport, KW_AI_LABELS } from "./keywords_ai.mjs";
import {
  ASSET_VALUE_LABELS, PROMO_STATUS_LABELS, KEYWORD_SOURCE_LABELS, MATCH_LABELS, TARGET_KIND_LABELS, CAMPAIGN_TYPE_LABELS,
  CAMPAIGN_STATUS_LABELS, GRANULARITY_LABELS, PLACEMENT_LABELS, OPERATION_NATURE_LABELS, OPERATION_CHANGE_LABELS,
  OPERATION_ENTITY_LABELS, REPORT_TYPE_LABELS, periodHidden, statusBadge, rankOut, adRankOut,
  fmtInt, fmtRate, fmtCost
} from "./keywords_view.mjs";
import { options, keywordLabel, campaignLabel, groupLabel, targetLabel, metricSnapshotHtml, renderSearchTermsTable } from "./keywords_overlays_data.mjs";

export function renderBulkOverlay(view) {
  const e = view.esc, q = view.url.searchParams, hidden = periodHidden(view.period);
  const activeKeywords = (view.data.keywords || []).filter(k => Number(k.archived) !== 1);
  if (q.get("preview") === "1") {
    const ids = (q.get("ids") || "").split(",").filter(Boolean);
    const bulkAction = q.get("bulk_action") || "", bulkVal = q.get("bulk_val") || "";
    const tagsAdd = bulkAction === "add_tags" ? bulkVal.split(/[,，\n;；]+/).map(s => s.trim()).filter(Boolean) : [];
    const labels = {add_tags:"添加标签", set_value:"设置价值分类", set_promo_status:"设置推广状态"};
    const valLabel = bulkAction === "add_tags" ? tagsAdd.join("、") : bulkAction === "set_value" ? (ASSET_VALUE_LABELS[bulkVal] || bulkVal) : (PROMO_STATUS_LABELS[bulkVal] || bulkVal);
    const rows = ids.map(id => {
      const kw = activeKeywords.find(k => k.id === id);
      if (!kw) return {id, kw:null, status:"已归档/不存在（跳过）", conflicts:[]};
      let skipped = "", conflicts = [];
      if (bulkAction === "add_tags") {
        const existing = parseJson(kw.tags_json, []);
        const fresh = tagsAdd.filter(t => !existing.includes(t));
        if (!fresh.length) skipped = "标签已存在（重复）";
        if (existing.length + fresh.length > 12) conflicts.push("合并后标签数将超过 12，仅保留前 12 个");
      } else if (bulkAction === "set_value") {
        if (kw.value === bulkVal) skipped = "价值分类相同（无变化）";
      } else if (bulkAction === "set_promo_status") {
        if (kw.promo_status === bulkVal) skipped = "状态相同（无变化）";
      }
      return {id, kw, status:skipped || "将变更", conflicts};
    });
    const affected = rows.filter(r => r.kw && r.status === "将变更");
    const affectedIds = new Set(affected.map(r => r.id));
    const affectedPlans = (view.data.plans || []).filter(pl => pl.status === "active" && (affectedIds.has(pl.primary_keyword_id) || parseJson(pl.keyword_ids_json, []).some(id => affectedIds.has(id))));
    const planIds = new Set(affectedPlans.map(pl => pl.id));
    const affectedLinks = (view.data.planLinks || []).filter(l => planIds.has(l.plan_id) && l.status === "active");
    const affectedItems = (view.data.items || []).filter(it => it.status !== "resolved" && affectedIds.has(it.keyword_id));
    return {title:"W11 批量管理预览", size:"m5-drawer-wide", body:`<div class="m5-ai-callout"><strong>操作：</strong>${e(labels[bulkAction] || bulkAction)} → ${e(valLabel || "—")}<p>预览只读，尚未应用；确认重复/冲突/受影响计划与事项后再应用。</p></div>
      <table class="m5-table"><thead><tr><th>关键词</th><th>当前值</th><th>预览结果</th><th>冲突</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r.kw ? e(r.kw.keyword) : e(r.id)}</td><td>${r.kw ? e(bulkAction === "add_tags" ? parseJson(r.kw.tags_json, []).join("、") : bulkAction === "set_value" ? r.kw.value : r.kw.promo_status) : "—"}</td><td>${e(r.status)}</td><td>${e(r.conflicts.join("；") || "—")}</td></tr>`).join("")}</tbody></table>
      <div class="m5-two-col"><section class="m5-box"><h3>影响范围</h3><ul class="m5-list"><li>将变更：<strong>${affected.length}</strong> 个关键词；跳过：${rows.length - affected.length} 个</li><li>受影响生效推广方案：<strong>${affectedPlans.length}</strong> 个（不会自动修改方案字段，仅词库属性变化）</li><li>关联活跃 09 任务链接：<strong>${affectedLinks.length}</strong> 条</li><li>关联未完成待优化事项：<strong>${affectedItems.length}</strong> 条（需复核）</li></ul><p class="m5-muted">暂停/移除等重大状态变化建议使用 W14 单项确认；本批量不物理删除数据，全部写历史记录。</p></section>
      <section class="m5-box"><h3>确认应用</h3><form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="keyword_bulk_apply"><input type="hidden" name="ids" value="${e(affected.map(r => r.id).join(","))}"><input type="hidden" name="bulk_action" value="${e(bulkAction)}"><input type="hidden" name="bulk_val" value="${e(bulkVal)}"><label>原因/备注（写入历史）<input name="reason" maxlength="400" value="W11 批量管理" required></label><button class="primary" type="submit"${affected.length ? "" : " disabled"}>确认应用到 ${affected.length} 个关键词</button></form><div class="m5-actions"><a href="${e(view.href({m5_panel:"bulk"}, "#m5-drawer"))}">返回修改</a><a href="${e(view.closeHref)}">取消</a></div></section></div>`};
  }
  return {title:"W11 批量管理关键词", size:"m5-drawer-wide", body:`<div class="m5-ai-callout"><strong>批量管理：</strong>勾选关键词后选择操作并先预览重复、冲突、受影响计划与事项；应用后写入历史并更新范围版本。</div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="keyword_bulk_preview">
      <div class="m5-ai-callout"><div class="m5-check-grid">${activeKeywords.map(kw => `<label class="m5-check"><input type="checkbox" name="ids" value="${e(kw.id)}"> ${e(kw.keyword)}<small>${e(ASSET_VALUE_LABELS[kw.value] || kw.value)} / ${e(PROMO_STATUS_LABELS[kw.promo_status] || kw.promo_status)}</small></label>`).join("") || `<span class="m5-muted">词库为空</span>`}</div></div>
      <div class="form-grid"><label>批量操作<select name="bulk_action" required><option value="add_tags">添加标签</option><option value="set_value">设置价值分类</option><option value="set_promo_status">设置推广状态</option></select></label><label>操作值<input name="bulk_val" required placeholder="标签（逗号分隔）或 core/key/normal/unverified 或推广状态值"></label></div>
      <div class="m5-actions"><button class="primary" type="submit">预览影响（W11）</button><a href="${e(view.closeHref)}">取消</a></div>
    </form>`};
}

export function renderAdDataOverlay(view) {
  const e = view.esc, q = view.url.searchParams, hidden = periodHidden(view.period), {data} = view;
  const dtab = q.get("dtab") || "campaign";
  const editId = q.get("edit") || "";
  const tabs = [["campaign","广告活动 W15"],["ad_group","广告组 W16"],["group_product","广告组商品"],["target","投放对象 W17"],["metrics","日/周期指标"],["placement","位置报表"],["search_term","搜索词报表 W18"],["operation","操作记录 W09"],["product_sales","商品总销售额"],["bsr","BSR 观察"]];
  const nav = `<nav class="drawer-tabs" aria-label="广告数据录入">${tabs.map(([k,v]) => `<a href="${e(view.href({m5_panel:"ad_data", dtab:k}, "#m5-drawer"))}"${dtab === k ? ' aria-current="page"' : ""}>${e(v)}</a>`).join("")}</nav>`;
  const campaigns = data.campaigns || [], groups = data.adGroups || [], targets = data.targets || [];
  const campaignOpts = (sel = "") => options(campaigns, "id", c => `${c.name}（${c.external_id}）`, sel, "请选择广告活动");
  const groupOpts = (sel = "", placeholder = "请选择广告组") => options(groups, "id", g => `${g.name}（${campaignLabel(data, g.campaign_id)}）`, sel, placeholder);
  const targetOpts = (sel = "", placeholder = "请选择投放对象") => options(targets, "id", t => `${t.keyword_text || t.expression || t.external_id}（${MATCH_LABELS[t.match_type] || t.match_type}）`, sel, placeholder);
  const op = (name, val) => `<input type="hidden" name="action" value="${name}">`;
  let form = "";
  if (dtab === "campaign") {
    const c = editId ? campaigns.find(x => x.id === editId) : null;
    form = `${c ? `<h3>编辑广告活动：${e(c.name)}</h3>` : `<h3>新增广告活动（W15 结构）</h3>`}
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("campaign_save")}${c ? `<input type="hidden" name="id" value="${e(c.id)}">` : ""}
      <div class="form-grid"><label>外部活动 ID（必填）<input name="external_id" required maxlength="120" value="${e(c?.external_id || "")}"></label><label>活动名称（必填）<input name="name" required maxlength="240" value="${e(c?.name || "")}"></label>
      <label>广告类型<select name="campaign_type">${Object.entries(CAMPAIGN_TYPE_LABELS).map(([k,v]) => `<option value="${k}"${(c?.campaign_type || "sponsored_products") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>状态<select name="status">${Object.entries(CAMPAIGN_STATUS_LABELS).map(([k,v]) => `<option value="${k}"${(c?.status || "enabled") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>预算金额（可选）<input type="number" name="budget_amount" min="0" step="0.01" value="${e(c?.budget_amount ?? "")}"></label><label>预算币种<input name="budget_currency" maxlength="3" value="${e(c?.budget_currency || "USD")}"></label>
      <label>预算层级<select name="budget_level"><option value="campaign"${(c?.budget_level || "campaign") === "campaign" ? " selected" : ""}>活动预算（单活动）</option><option value="shared"${c?.budget_level === "shared" ? " selected" : ""}>共享预算（不拆分冒充单词预算）</option></select></label>
      <label>共享预算标记<select name="budget_shared"><option value="0"${!c?.budget_shared ? " selected" : ""}>否</option><option value="1"${c?.budget_shared ? " selected" : ""}>是（多活动共享，不归因到单一关键词）</option></select></label>
      <label>竞价策略<input name="bidding_strategy" maxlength="200" value="${e(c?.bidding_strategy || "")}" placeholder="例如：动态竞价-只降低"></label>
      <label>开始日期<input type="date" name="start_date" value="${e(c?.start_date || "")}"></label><label>结束日期<input type="date" name="end_date" value="${e(c?.end_date || "")}"></label>
      <label>商品范围<input name="product_scope" maxlength="80" value="${e(c?.product_scope || "single_asin")}"></label>
      <label>账户 ID<input name="account_id" maxlength="80" value="${e(c?.account_id || "")}"></label><label>账户名称<input name="account_name" maxlength="160" value="${e(c?.account_name || "")}"></label>
      <label>来源<input name="source" maxlength="80" value="${e(c?.source || "manual")}"></label><label>来源引用<input name="source_ref" maxlength="500" value="${e(c?.source_ref || "")}" placeholder="报表/截图/后台路径"></label></div>
      <label>备注<input name="note" maxlength="800" value="${e(c?.note || "")}"></label>
      <div class="m5-actions"><button class="primary" type="submit">保存广告活动</button></div></form>
      <h3>已有广告活动</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>名称/外部ID</th><th>类型/状态</th><th>预算层级</th><th>操作</th></tr></thead><tbody>${campaigns.map(x => `<tr><td>${e(x.name)}<small>${e(x.external_id)}</small></td><td>${e(CAMPAIGN_TYPE_LABELS[x.campaign_type] || x.campaign_type)} · ${e(CAMPAIGN_STATUS_LABELS[x.status] || x.status)}</td><td>${x.budget_level === "shared" || x.budget_shared ? "共享预算（不拆分）" : "活动预算"}${x.budget_amount !== null && x.budget_amount !== undefined ? ` · ${e(x.budget_currency)} ${fmtNum(x.budget_amount)}` : ""}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"campaign", id:x.id}, "#m5-drawer"))}">W15 详情</a> · <a class="m5-plain-link" href="${e(view.href({m5_panel:"ad_data", dtab:"campaign", edit:x.id}, "#m5-drawer"))}">编辑</a></td></tr>`).join("") || `<tr><td colspan="4" class="m5-muted">暂无广告活动；请先录入</td></tr>`}</tbody></table></div>`;
  } else if (dtab === "ad_group") {
    const g = editId ? groups.find(x => x.id === editId) : null;
    form = `${g ? `<h3>编辑广告组：${e(g.name)}</h3>` : `<h3>新增广告组（W16 结构）</h3>`}
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("ad_group_save")}${g ? `<input type="hidden" name="id" value="${e(g.id)}">` : ""}
      <div class="form-grid"><label>所属广告活动（必填）<select name="campaign_id" required>${campaignOpts(g?.campaign_id || q.get("campaign_id") || "")}</select></label>
      <label>外部广告组 ID（必填）<input name="external_id" required maxlength="120" value="${e(g?.external_id || "")}"></label><label>广告组名称<input name="name" required maxlength="240" value="${e(g?.name || "")}"></label>
      <label>状态<select name="status">${Object.entries(CAMPAIGN_STATUS_LABELS).map(([k,v]) => `<option value="${k}"${(g?.status || "enabled") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>默认竞价（可选）<input type="number" name="default_bid" min="0" step="0.01" value="${e(g?.default_bid ?? "")}"></label><label>竞价币种<input name="bid_currency" maxlength="3" value="${e(g?.bid_currency || "USD")}"></label>
      <label>来源<input name="source" maxlength="80" value="${e(g?.source || "manual")}"></label><label>来源引用<input name="source_ref" maxlength="500" value="${e(g?.source_ref || "")}"></label></div>
      <label>备注<input name="note" maxlength="800" value="${e(g?.note || "")}"></label><div class="m5-actions"><button class="primary" type="submit">保存广告组</button></div></form>
      <h3>已有广告组</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>广告组</th><th>所属活动</th><th>操作</th></tr></thead><tbody>${groups.map(x => `<tr><td>${e(x.name)}<small>${e(x.external_id)}</small></td><td>${e(campaignLabel(data, x.campaign_id))}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"ad_group", id:x.id}, "#m5-drawer"))}">W16 详情</a> · <a class="m5-plain-link" href="${e(view.href({m5_panel:"ad_data", dtab:"ad_group", edit:x.id}, "#m5-drawer"))}">编辑</a></td></tr>`).join("") || `<tr><td colspan="3" class="m5-muted">暂无广告组</td></tr>`}</tbody></table></div>`;
  } else if (dtab === "group_product") {
    form = `<h3>广告组关联商品</h3><form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("group_product_add")}
      <div class="form-grid"><label>广告组<select name="ad_group_id" required>${groupOpts(q.get("ad_group_id") || "")}</select></label><label>商品 ASIN（10位）<input name="product_asin" required maxlength="10" placeholder="B0XXXXXXXX"></label><label>SKU<input name="product_sku" maxlength="80"></label><label>来源<input name="source" maxlength="80" value="manual"></label></div>
      <div class="m5-actions"><button class="primary" type="submit">添加关联商品</button></div></form>
      <h3>已关联商品</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>广告组</th><th>商品 ASIN</th><th>SKU</th><th>来源</th></tr></thead><tbody>${(data.groupProducts || []).map(p => `<tr><td>${e(groupLabel(data, p.ad_group_id))}</td><td>${e(p.product_asin)}</td><td>${e(p.product_sku || "—")}</td><td>${e(p.source)}</td></tr>`).join("") || `<tr><td colspan="4" class="m5-muted">暂无关联商品</td></tr>`}</tbody></table></div>`;
  } else if (dtab === "target") {
    const t = editId ? targets.find(x => x.id === editId) : null;
    const kwOpts = options((data.keywords || []).filter(k => !k.archived), "id", k => k.keyword, t?.keyword_id || "", "自动按规范化文本匹配词库（可手选）");
    form = `${t ? `<h3>编辑投放对象：${e(t.keyword_text || t.external_id)}</h3>` : `<h3>新增投放对象（W17 结构）</h3>`}
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("target_save")}${t ? `<input type="hidden" name="id" value="${e(t.id)}">` : ""}
      <div class="form-grid"><label>所属广告组（必填）<select name="ad_group_id" required>${groupOpts(t?.ad_group_id || q.get("ad_group_id") || "")}</select></label>
      <label>外部投放 ID（必填）<input name="external_id" required maxlength="120" value="${e(t?.external_id || "")}"></label>
      <label>投放类型<select name="target_kind">${Object.entries(TARGET_KIND_LABELS).map(([k,v]) => `<option value="${k}"${(t?.target_kind || "keyword") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>匹配方式<select name="match_type">${Object.entries(MATCH_LABELS).map(([k,v]) => `<option value="${k}"${(t?.match_type || "exact") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>关键词文本（关键词投放必填）<input name="keyword_text" maxlength="180" value="${e(t?.keyword_text || "")}"></label>
      <label>关联词库关键词<select name="keyword_id">${kwOpts}</select></label>
      <label>竞价（可选）<input type="number" name="bid" min="0" step="0.01" value="${e(t?.bid ?? "")}"></label><label>币种<input name="bid_currency" maxlength="3" value="${e(t?.bid_currency || "USD")}"></label>
      <label>状态<select name="status">${Object.entries(CAMPAIGN_STATUS_LABELS).map(([k,v]) => `<option value="${k}"${(t?.status || "enabled") === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label>投放表达式<input name="expression" maxlength="500" value="${e(t?.expression || "")}" placeholder="商品投放/自动/品类表达式"></label>
      <label>来源<input name="source" maxlength="80" value="${e(t?.source || "manual")}"></label><label>来源引用<input name="source_ref" maxlength="500" value="${e(t?.source_ref || "")}"></label></div>
      <label>备注<input name="note" maxlength="800" value="${e(t?.note || "")}"></label><div class="m5-actions"><button class="primary" type="submit">保存投放对象</button></div></form>
      <h3>已有投放对象</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>投放</th><th>活动/组</th><th>匹配</th><th>关联词</th><th>操作</th></tr></thead><tbody>${targets.map(x => `<tr><td>${e(x.keyword_text || x.expression || x.external_id)}<small>${e(TARGET_KIND_LABELS[x.target_kind] || x.target_kind)}</small></td><td>${e(campaignLabel(data, x.campaign_id))}<small>${e(groupLabel(data, x.ad_group_id))}</small></td><td>${e(MATCH_LABELS[x.match_type] || x.match_type)}</td><td>${x.keyword_id ? e(keywordLabel(data, x.keyword_id)) : statusBadge("未关联/未归因","warn")}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"target", id:x.id}, "#m5-drawer"))}">W17 详情</a> · <a class="m5-plain-link" href="${e(view.href({m5_panel:"ad_data", dtab:"target", edit:x.id}, "#m5-drawer"))}">编辑</a></td></tr>`).join("") || `<tr><td colspan="5" class="m5-muted">暂无投放对象</td></tr>`}</tbody></table></div>`;
  } else if (dtab === "metrics") {
    form = `<h3>录入广告日/周期指标（严格按层级）</h3><div class="m5-ai-callout">每行只能声明一个粒度：<strong>campaign</strong>（广告活动级，不填组/投放）、<strong>ad_group</strong>（组级，不填投放）、<strong>target</strong>（投放级，关键词监控唯一汇总层级）。不同层级不会自动相加或拆分。</div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("metrics_add")}
      <div class="form-grid"><label>粒度（必填）<select name="granularity" required><option value="campaign">广告活动级 campaign</option><option value="ad_group">广告组级 ad_group</option><option value="target">投放级 target</option></select></label>
      <label>统计日期（UTC）<input type="date" name="stat_date" required value="${e(q.get("stat_date") || new Date().toISOString().slice(0,10))}"></label>
      <label>广告活动<select name="campaign_id" required>${campaignOpts(q.get("campaign_id") || "")}</select></label><label>广告组（组/投放级必填）<select name="ad_group_id">${groupOpts("", "活动级留空 / 选择广告组")}</select></label>
      <label>投放对象（投放级必填）<select name="target_id">${targetOpts("", "活动/组级留空 / 选择投放对象")}</select></label>
      <label>展示量<input type="number" name="impressions" min="0" step="1"></label><label>点击量<input type="number" name="clicks" min="0" step="1"></label><label>花费<input type="number" name="cost" min="0" step="0.01"></label><label>归因订单<input type="number" name="attributed_orders" min="0" step="1"></label><label>广告销售额<input type="number" name="ad_sales" min="0" step="0.01"></label>
      <label>币种<input name="currency" maxlength="3" value="USD"></label><label>归因窗口<input name="attribution_window" maxlength="20" value="7d"></label><label>归因成熟度<select name="maturity"><option value="mature">mature（成熟）</option><option value="pending">pending（待归因/未成熟）</option><option value="revised">revised（已修订）</option></select></label>
      <label>来源<input name="source" maxlength="80" value="人工录入"></label><label>来源引用<input name="source_ref" maxlength="500" placeholder="报告文件名/下载日期/截图"></label><label>数据性质<select name="nature"><option value="actual">actual 实际报表</option><option value="estimated">estimated 估算</option></select></label></div>
      <div class="m5-actions"><button class="primary" type="submit">保存广告指标</button></div></form>`;
  } else if (dtab === "placement") {
    form = `<h3>录入广告位置报表</h3><div class="m5-ai-callout">位置报表按实际录入层级展示：活动级 / 广告组级 / 投放级；不可跨层重复计算或把上层拆成下层。投放级位置行才可用于关键词 W08 位置分析。</div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("placement_add")}
      <div class="form-grid"><label>粒度<select name="granularity" required><option value="campaign">广告活动级</option><option value="ad_group">广告组级</option><option value="target">投放级</option></select></label><label>广告位置<select name="placement" required>${Object.entries(PLACEMENT_LABELS).map(([k,v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select></label>
      <label>广告活动<select name="campaign_id" required>${campaignOpts(q.get("campaign_id") || "")}</select></label><label>广告组（组/投放级必填）<select name="ad_group_id">${groupOpts("", "活动级留空 / 选择广告组")}</select></label><label>投放对象（投放级必填）<select name="target_id">${targetOpts("", "非投放级留空 / 选择投放对象")}</select></label>
      <label>周期开始<input type="date" name="period_start" required></label><label>周期结束<input type="date" name="period_end" required></label>
      <label>展示量<input type="number" name="impressions" min="0" step="1"></label><label>点击量<input type="number" name="clicks" min="0" step="1"></label><label>花费<input type="number" name="cost" min="0" step="0.01"></label><label>归因订单<input type="number" name="attributed_orders" min="0" step="1"></label><label>广告销售额<input type="number" name="ad_sales" min="0" step="0.01"></label><label>币种<input name="currency" maxlength="3" value="USD"></label><label>位置加价%<input type="number" name="bid_adjustment_pct" min="0" max="900" step="1"></label><label>来源<input name="source" maxlength="80" value="人工录入"></label><label>来源引用<input name="source_ref" maxlength="500"></label></div>
      <label>备注<input name="note" maxlength="800"></label><div class="m5-actions"><button class="primary" type="submit">保存位置报表行</button></div></form>`;
  } else if (dtab === "search_term") {
    form = `<h3>录入搜索词报表（W18 数据源）</h3><div class="m5-ai-callout">搜索词是独立报告粒度，通过 campaign / ad_group / target 关联，不重复加总进关键词投放花费。归因未成熟（pending/revised）低转化不等于无效。</div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("search_term_add")}
      <div class="form-grid"><label>广告活动<select name="campaign_id" required>${campaignOpts(q.get("campaign_id") || "")}</select></label><label>广告组<select name="ad_group_id" required>${groupOpts(q.get("ad_group_id") || "")}</select></label><label>投放对象<select name="target_id" required>${targetOpts(q.get("target_id") || "")}</select></label>
      <label>搜索词文本（必填）<input name="search_term" required maxlength="300"></label><label>匹配方式<select name="match_type">${["exact","phrase","broad"].map(k => `<option value="${k}">${e(MATCH_LABELS[k])}</option>`).join("")}</select></label>
      <label>周期开始<input type="date" name="period_start" required></label><label>周期结束<input type="date" name="period_end" required></label>
      <label>展示量<input type="number" name="impressions" min="0" step="1" required value="0"></label><label>点击量<input type="number" name="clicks" min="0" step="1" required value="0"></label><label>花费<input type="number" name="cost" min="0" step="0.01" required value="0"></label><label>归因订单<input type="number" name="attributed_orders" min="0" step="1" required value="0"></label><label>广告销售额<input type="number" name="ad_sales" min="0" step="0.01" required value="0"></label>
      <label>币种<input name="currency" maxlength="3" value="USD"></label><label>归因窗口<input name="attribution_window" maxlength="20" value="7d"></label><label>归因成熟度<select name="maturity"><option value="mature">mature</option><option value="pending">pending</option><option value="revised">revised</option></select></label><label>来源<input name="source" maxlength="80" value="人工录入"></label><label>来源引用<input name="source_ref" maxlength="500"></label><label>数据性质<select name="nature"><option value="actual">actual</option><option value="estimated">estimated</option></select></label></div>
      <label>备注<input name="note" maxlength="800"></label><div class="m5-actions"><button class="primary" type="submit">保存搜索词报表行</button></div></form>`;
  } else if (dtab === "operation") {
    const kwSel = q.get("keyword_id") || "";
    form = `<h3>记录操作/变化（W09 时间线）</h3><div class="m5-ai-callout">严格区分 实际 / 计划 / 预测 / 未验证；AI-2 不会自动执行外部广告写入，实际变化请人工核实后填写证据。</div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("operation_add")}
      <div class="form-grid"><label>实体类型<select name="entity_type">${Object.entries(OPERATION_ENTITY_LABELS).map(([k,v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select></label><label>变化/操作类型<select name="change_type">${Object.entries(OPERATION_CHANGE_LABELS).map(([k,v]) => `<option value="${k}"${k === "bid" ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label><label>性质<select name="nature">${Object.entries(OPERATION_NATURE_LABELS).map(([k,v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select></label>
      <label>实体标签<input name="entity_label" maxlength="240" placeholder="例如：wireless earbuds / 活动名"></label>
      <label>关联关键词（可选）<select name="keyword_id">${options((data.keywords || []).filter(k => !k.archived), "id", k => k.keyword, kwSel, "不关联关键词")}</select></label>
      <label>关联广告活动（可选）<select name="campaign_id">${campaignOpts(q.get("campaign_id") || "")}</select></label><label>关联投放（可选）<select name="target_id">${targetOpts("", "不关联投放")}</select></label><label>关联方案（可选）<select name="plan_id">${options(data.plans || [], "id", p => `${p.name} v${p.version}`, "", "不关联推广方案")}</select></label>
      <label>变更前（旧值）<input name="old_value" maxlength="300"></label><label>变更后（新值）<input name="new_value" maxlength="300"></label>
      <label>生效日期（计划/实际生效，可选）<input type="date" name="effective_at"></label><label>观察/发生日期（必填）<input type="date" name="observed_at" required value="${e(new Date().toISOString().slice(0,10))}"></label>
      <label>原因<input name="reason" maxlength="800"></label><label>证据/来源引用<input name="evidence" maxlength="1000" placeholder="后台截图、操作记录、报表"></label><label>来源<input name="source" maxlength="120" value="人工核实"></label></div>
      <label>关联任务 ID（可选）<input name="task_id" maxlength="80"></label><div class="m5-actions"><button class="primary" type="submit">保存操作记录</button></div></form>`;
  } else if (dtab === "product_sales") {
    form = `<h3>录入商品总销售额（TACOS 分母）</h3><form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("product_sales_add")}<div class="form-grid"><label>日期<input type="date" name="stat_date" required value="${e(new Date().toISOString().slice(0,10))}"></label><label>商品总销售额（必填）<input type="number" name="total_sales" min="0" step="0.01" required></label><label>销量（可选）<input type="number" name="sales_units" min="0" step="1"></label><label>币种<input name="currency" maxlength="3" value="USD"></label><label>来源<input name="source" maxlength="80" value="人工核实"></label><label>来源引用<input name="source_ref" maxlength="400"></label><label>性质<select name="nature"><option value="actual">actual</option><option value="estimated">estimated</option></select></label></div><label>备注<input name="note" maxlength="400"></label><div class="m5-actions"><button class="primary" type="submit">保存商品总销售额</button></div></form>
      <h3>已录入商品总销售额</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期</th><th>总销售额</th><th>销量</th><th>来源/性质</th></tr></thead><tbody>${(data.productDaily || []).slice(0, 60).map(r => `<tr><td>${e(r.stat_date)}</td><td>${fmtCost(r.total_sales, r.currency)}</td><td>${r.sales_units ?? "—"}</td><td>${e(r.source)} · ${e(r.nature)}</td></tr>`).join("") || `<tr><td colspan="4" class="m5-muted">暂无数据</td></tr>`}</tbody></table></div>`;
  } else {
    form = `<h3>录入 BSR 观察（独立口径）</h3><div class="m5-ai-callout">BSR 与自然排名/广告排名分口径保存，不混算；同一日期不同类目的 BSR 不可直接比较。</div>
    <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}${op("bsr_add")}<div class="form-grid"><label>观察日期<input type="date" name="observed_date" required value="${e(new Date().toISOString().slice(0,10))}"></label><label>BSR 排名（必填正整数）<input type="number" name="bsr_rank" min="1" step="1" required></label><label>类目 ID（必填）<input name="category_id" maxlength="80" required></label><label>类目名称<input name="category_name" maxlength="160"></label><label>来源<input name="source" maxlength="80" value="人工核实"></label><label>来源引用<input name="source_ref" maxlength="400"></label><label>性质<select name="nature"><option value="actual">actual</option><option value="estimated">estimated</option></select></label></div><label>备注<input name="note" maxlength="400"></label><div class="m5-actions"><button class="primary" type="submit">保存 BSR 观察</button></div></form>
      <h3>已录入 BSR 观察</h3><div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>日期</th><th>BSR</th><th>类目</th><th>来源/性质</th></tr></thead><tbody>${(data.bsrObs || []).slice(0, 40).map(r => `<tr><td>${e(r.observed_date)}</td><td>#${fmtInt(r.bsr_rank)}</td><td>${e(r.category_name || r.category_id)}（${e(r.category_id)}）</td><td>${e(r.source)} · ${e(r.nature)}</td></tr>`).join("") || `<tr><td colspan="4" class="m5-muted">暂无数据</td></tr>`}</tbody></table></div>`;
  }
  return {title:"广告数据与结构录入（人工核实）", size:"m5-drawer-xwide", body:`${nav}<div class="m5-ai-callout">当前未接入外部广告报告/管理接口（P12）与排名接口；所有结构与指标均为人工核实录入，来源与归因窗口留痕；AI-2 不自动修改外部广告。</div>${form}`};
}

export function renderCampaignOverlay(view, cid) {
  const e = view.esc, {data, period} = view, q = view.url.searchParams;
  const c = (data.campaigns || []).find(x => x.id === cid);
  if (!c) return {title:"W15 广告活动详情", body:`<div class="m5-empty">广告活动不存在。</div>`};
  const ctab = q.get("ctab") || "basic";
  const tabs = [["basic","基本"],["groups","广告组"],["targets","投放"],["placements","位置"],["history","历史调整"]];
  const groups = (data.adGroups || []).filter(g => g.campaign_id === c.id);
  const targets = (data.targets || []).filter(t => t.campaign_id === c.id);
  const m = campaignMetrics(data, c.id, period);
  const nav = `<nav class="drawer-tabs">${tabs.map(([k,v]) => `<a href="${e(view.href({m5_panel:"campaign", id:c.id, ctab:k}, "#m5-drawer"))}"${ctab === k ? ' aria-current="page"' : ""}>${e(v)}</a>`).join("")}</nav>`;
  let body = `<div class="m5-ai-callout"><strong>${e(c.name)}</strong> ${statusBadge(CAMPAIGN_STATUS_LABELS[c.status] || c.status, c.status === "enabled" ? "ok" : "warn")} <small>外部ID ${e(c.external_id)} · ${e(CAMPAIGN_TYPE_LABELS[c.campaign_type] || c.campaign_type)} · ${e(c.budget_level === "shared" || c.budget_shared ? "共享预算（不拆分冒充单词预算）" : "活动预算")}</small></div>`;
  if (ctab === "basic") {
    body += `<section class="m5-box"><h3>基本信息</h3><dl class="kv"><dt>账户/商品范围</dt><dd>${e(c.account_name || c.account_id || "未记录")} · ${e(c.product_scope || "single_asin")}</dd><dt>预算</dt><dd>${c.budget_amount !== null && c.budget_amount !== undefined ? `${e(c.budget_currency)} ${fmtNum(c.budget_amount)}` : "未记录"}${c.budget_level === "shared" || c.budget_shared ? "（共享预算：不能拆分为单词预算，不归因到单一关键词）" : ""}</dd><dt>竞价策略 / 周期</dt><dd>${e(c.bidding_strategy || "未记录")} · ${e(c.start_date || "未设")} 至 ${e(c.end_date || "未设")}</dd><dt>来源</dt><dd>${e(c.source)} ${e(c.source_ref || "")}</dd><dt>备注</dt><dd>${e(c.note || "—")}</dd></dl></section>
      <section class="m5-box"><h3>活动级指标（campaign 层级，周期 ${e(period.start)}~${e(period.end)}）</h3>${metricSnapshotHtml(m, c.budget_currency || "USD")}<p class="m5-muted">仅汇总 granularity='campaign' 报表行；不包含投放级/搜索词数据，避免跨层重复。</p></section>
      <div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"campaign", edit:c.id}, "#m5-drawer"))}">编辑活动</a><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"metrics", campaign_id:c.id}, "#m5-drawer"))}">录入活动指标</a><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"placement", campaign_id:c.id}, "#m5-drawer"))}">录入位置报表</a><a class="button-link" href="${e(view.href({m5_panel:"plan", step:1}, "#m5-drawer"))}">生成优化候选 W22</a></div>`;
  } else if (ctab === "groups") {
    body += `<section class="m5-box"><h3>广告组（${groups.length}）</h3>${groups.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>广告组</th><th>状态</th><th>默认竞价</th><th>组级花费</th><th>操作</th></tr></thead><tbody>${groups.map(g => { const gm = groupMetrics(data, g.id, period); return `<tr><td>${e(g.name)}<small>${e(g.external_id)}</small></td><td>${e(CAMPAIGN_STATUS_LABELS[g.status] || g.status)}</td><td>${g.default_bid !== null && g.default_bid !== undefined ? fmtCost(g.default_bid, g.bid_currency) : "—"}</td><td>${gm.hasData ? fmtCost(gm.cost, gm.currency) : `<span class="m5-missing">待获取（无组级报表）</span>`}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"ad_group", id:g.id}, "#m5-drawer"))}">W16 广告组详情</a></td></tr>`; }).join("")}</tbody></table></div>` : `<p class="m5-empty">该活动尚无广告组。<a href="${e(view.href({m5_panel:"ad_data", dtab:"ad_group", campaign_id:c.id}, "#m5-drawer"))}">添加广告组</a></p>`}</section>`;
  } else if (ctab === "targets") {
    body += `<section class="m5-box"><h3>投放对象（${targets.length}）</h3>${targets.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>投放</th><th>类型/匹配</th><th>关联关键词</th><th>竞价</th><th>状态</th><th>操作</th></tr></thead><tbody>${targets.map(t => `<tr><td>${e(t.keyword_text || t.expression || t.external_id)}<small>${e(groupLabel(data, t.ad_group_id))}</small></td><td>${e(TARGET_KIND_LABELS[t.target_kind] || t.target_kind)} · ${e(MATCH_LABELS[t.match_type] || t.match_type)}</td><td>${t.keyword_id ? e(keywordLabel(data, t.keyword_id)) : statusBadge("未关联/未归因","warn")}</td><td>${t.bid !== null && t.bid !== undefined ? fmtCost(t.bid, t.bid_currency) : "—"}</td><td>${e(CAMPAIGN_STATUS_LABELS[t.status] || t.status)}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"target", id:t.id}, "#m5-drawer"))}">W17 投放详情</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">该活动尚无投放对象。<a href="${e(view.href({m5_panel:"ad_data", dtab:"target"}, "#m5-drawer"))}">添加投放</a></p>`}</section>`;
  } else if (ctab === "placements") {
    const rows = (data.placements || []).filter(p => p.campaign_id === c.id && p.period_end >= period.start && p.period_start <= period.end);
    body += `<section class="m5-box"><h3>广告位置报表（按实际层级标注）</h3>${rows.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>层级/对象</th><th>位置</th><th>周期</th><th>展示</th><th>点击</th><th>花费</th><th>订单</th><th>销售额</th><th>加价%</th><th>来源</th></tr></thead><tbody>${rows.map(p => `<tr><td>${e(GRANULARITY_LABELS[p.granularity] || p.granularity)}${p.granularity === "ad_group" ? `<small>${e(groupLabel(data, p.ad_group_id))}</small>` : p.granularity === "target" ? `<small>${e(targetLabel(data, p.target_id))}</small>` : ""}</td><td>${e(PLACEMENT_LABELS[p.placement] || p.placement)}</td><td>${e(p.period_start)}~${e(p.period_end)}</td><td>${p.impressions ?? "缺失"}</td><td>${p.clicks ?? "缺失"}</td><td>${p.cost === null || p.cost === undefined ? "缺失" : fmtCost(p.cost, p.currency)}</td><td>${p.attributed_orders ?? "缺失"}</td><td>${p.ad_sales === null || p.ad_sales === undefined ? "缺失" : fmtCost(p.ad_sales, p.currency)}</td><td>${p.bid_adjustment_pct ?? "—"}</td><td>${e(p.source)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-empty">该活动当前周期无位置报表行（未录入不伪造）。</p>`}</section>`;
  } else {
    const ops = (data.operations || []).filter(op => op.campaign_id === c.id || targets.some(t => t.id === op.target_id));
    body += `<section class="m5-box"><h3>历史调整与操作记录</h3>${ops.length ? `<ul class="m5-timeline">${ops.map(op => `<li><strong>${e(OPERATION_CHANGE_LABELS[op.change_type] || op.change_type)}</strong> ${statusBadge(OPERATION_NATURE_LABELS[op.nature] || op.nature)}<small>${e(op.observed_at)} · ${e(OPERATION_ENTITY_LABELS[op.entity_type] || op.entity_type)} ${e(op.entity_label || "")} · ${e(op.old_value || "—")} → ${e(op.new_value || "—")}</small><small>${e(op.reason || "")} · ${e(op.source)}</small></li>`).join("")}</ul>` : `<p class="m5-muted">暂无操作记录。</p>`}<a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"operation", campaign_id:c.id}, "#m5-drawer"))}">记录操作</a></section>`;
  }
  return {title:`W15 广告活动详情：${c.name}`, body:`${nav}${body}`, size:"m5-drawer-xwide"};
}

export function renderAdGroupOverlay(view, gid) {
  const e = view.esc, {data, period} = view;
  const g = (data.adGroups || []).find(x => x.id === gid);
  if (!g) return {title:"W16 广告组详情", body:`<div class="m5-empty">广告组不存在。</div>`};
  const gm = groupMetrics(data, g.id, period);
  const products = (data.groupProducts || []).filter(p => p.ad_group_id === g.id);
  const targets = (data.targets || []).filter(t => t.ad_group_id === g.id);
  return {title:`W16 广告组详情：${g.name}`, size:"m5-drawer-wide", body:`<div class="m5-ai-callout"><strong>${e(g.name)}</strong> <small>${e(g.external_id)} · 活动：<a class="m5-plain-link" href="${e(view.href({m5_panel:"campaign", id:g.campaign_id}, "#m5-drawer"))}">${e(campaignLabel(data, g.campaign_id))}</a></small></div>
    <section class="m5-box"><h3>基本信息</h3><dl class="kv"><dt>状态</dt><dd>${e(CAMPAIGN_STATUS_LABELS[g.status] || g.status)}</dd><dt>默认竞价</dt><dd>${g.default_bid !== null && g.default_bid !== undefined ? fmtCost(g.default_bid, g.bid_currency) : "未记录"}</dd><dt>来源</dt><dd>${e(g.source)} ${e(g.source_ref || "")}</dd><dt>备注</dt><dd>${e(g.note || "—")}</dd></dl></section>
    <section class="m5-box"><h3>广告组级指标（ad_group 层级）</h3>${metricSnapshotHtml(gm)}</section>
    <section class="m5-box"><h3>关联商品（${products.length}）</h3>${products.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>ASIN</th><th>SKU</th><th>来源</th></tr></thead><tbody>${products.map(p => `<tr><td>${e(p.product_asin)}</td><td>${e(p.product_sku || "—")}</td><td>${e(p.source)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-muted">未关联商品</p>`}<div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"group_product", ad_group_id:g.id}, "#m5-drawer"))}">添加关联商品</a></div></section>
    <section class="m5-box"><h3>投放对象（${targets.length}）</h3>${targets.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>投放</th><th>匹配</th><th>关联关键词</th><th>竞价</th><th>操作</th></tr></thead><tbody>${targets.map(t => `<tr><td>${e(t.keyword_text || t.expression || t.external_id)}</td><td>${e(MATCH_LABELS[t.match_type] || t.match_type)}</td><td>${t.keyword_id ? e(keywordLabel(data, t.keyword_id)) : statusBadge("未关联/未归因","warn")}</td><td>${t.bid !== null && t.bid !== undefined ? fmtCost(t.bid, t.bid_currency) : "—"}</td><td><a class="m5-plain-link" href="${e(view.href({m5_panel:"target", id:t.id}, "#m5-drawer"))}">W17 投放详情</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-muted">暂无投放对象</p>`}<div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"target", ad_group_id:g.id}, "#m5-drawer"))}">添加投放</a><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"ad_group", edit:g.id}, "#m5-drawer"))}">编辑广告组</a></div></section>`};
}

export function renderTargetOverlay(view, tid) {
  const e = view.esc, {data, period} = view;
  const t = (data.targets || []).find(x => x.id === tid);
  if (!t) return {title:"W17 投放详情", body:`<div class="m5-empty">投放对象不存在。</div>`};
  const tm = targetMetrics(data, t.id, period);
  const kw = t.keyword_id ? (data.keywords || []).find(k => k.id === t.keyword_id) : null;
  const terms = (data.searchTerms || []).filter(st => st.target_id === t.id && st.period_end >= period.start && st.period_start <= period.end);
  const placements = (data.placements || []).filter(p => p.target_id === t.id && p.granularity === "target" && p.period_end >= period.start && p.period_start <= period.end);
  const ops = (data.operations || []).filter(op => op.target_id === t.id || (t.keyword_id && op.keyword_id === t.keyword_id));
  const latest = kw ? latestRankObservation(data.rankObs, kw.id, period) : null;
  const ts = kw ? targetStatus(kw, data.rankObs, activePromoPlans(data), period) : null;
  const unlinked = !kw;
  return {title:`W17 投放详情：${t.keyword_text || t.expression || t.external_id}`, size:"m5-drawer-xwide", body:`${unlinked ? `<p class="m5-alert error">未关联/未归因：该投放对象没有关联有效词库关键词，排名与关键词级指标不自动归因。可在广告数据中指定关键词或按规范化文本匹配。</p>` : ""}
    <div class="m5-ai-callout"><strong>${e(t.keyword_text || t.expression || t.external_id)}</strong> <small>${e(CAMPAIGN_TYPE_LABELS ? "" : "")}${e(TARGET_KIND_LABELS[t.target_kind] || t.target_kind)} · ${e(MATCH_LABELS[t.match_type] || t.match_type)} · 竞价 ${t.bid !== null && t.bid !== undefined ? fmtCost(t.bid, t.bid_currency) : "未记录"} · ${e(CAMPAIGN_STATUS_LABELS[t.status] || t.status)}</small>
    <p class="field-note">活动：<a class="m5-plain-link" href="${e(view.href({m5_panel:"campaign", id:t.campaign_id}, "#m5-drawer"))}">${e(campaignLabel(data, t.campaign_id))}</a> · 广告组：<a class="m5-plain-link" href="${e(view.href({m5_panel:"ad_group", id:t.ad_group_id}, "#m5-drawer"))}">${e(groupLabel(data, t.ad_group_id))}</a> · 外部ID ${e(t.external_id)}</p></div>
    <div class="m5-two-col"><section class="m5-box"><h3>关联关键词与排名</h3>${kw ? `<p><a class="m5-plain-link" href="${e(view.href({m5_panel:"keyword", id:kw.id}, "#m5-drawer"))}">${e(kw.keyword)}</a> · 最新自然 ${latest ? rankOut(latest) : "无观察"} · 广告 ${latest ? adRankOut(latest) : "无观察"}</p><p class="m5-muted">${e(ts?.reason || "")}</p>` : `<p class="m5-missing">未关联关键词（未归因）</p>`}</section>
    <section class="m5-box"><h3>投放级指标（target 层级）</h3>${metricSnapshotHtml(tm)}</section></div>
    <section class="m5-box"><h3>搜索词报表（独立维度，${terms.length}）</h3>${terms.length ? renderSearchTermsTable(view, data, terms) : `<p class="m5-muted">该投放暂无搜索词报表数据。</p>`}<div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"search_term", target_id:t.id, campaign_id:t.campaign_id, ad_group_id:t.ad_group_id}, "#m5-drawer"))}">录入搜索词报表</a></div></section>
    <section class="m5-box"><h3>投放级位置明细（仅 target 层，${placements.length}）</h3>${placements.length ? `<div class="m5-table-wrap"><table class="m5-table"><thead><tr><th>位置</th><th>周期</th><th>展示</th><th>点击</th><th>花费</th><th>订单</th><th>销售额</th><th>加价%</th><th>来源</th></tr></thead><tbody>${placements.map(p => `<tr><td>${e(PLACEMENT_LABELS[p.placement] || p.placement)}</td><td>${e(p.period_start)}~${e(p.period_end)}</td><td>${p.impressions ?? "缺失"}</td><td>${p.clicks ?? "缺失"}</td><td>${p.cost === null || p.cost === undefined ? "缺失" : fmtCost(p.cost, p.currency)}</td><td>${p.attributed_orders ?? "缺失"}</td><td>${p.ad_sales === null || p.ad_sales === undefined ? "缺失" : fmtCost(p.ad_sales, p.currency)}</td><td>${p.bid_adjustment_pct ?? "—"}</td><td>${e(p.source)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="m5-muted">当前周期无投放级位置报表；活动/组级位置数据不可拆分到本投放。</p>`}</section>
    <section class="m5-box"><h3>操作时间线</h3>${ops.length ? `<ul class="m5-timeline">${ops.map(op => `<li><strong>${e(OPERATION_CHANGE_LABELS[op.change_type] || op.change_type)}</strong> ${statusBadge(OPERATION_NATURE_LABELS[op.nature] || op.nature)}<small>${e(op.observed_at)} · ${e(op.old_value || "—")} → ${e(op.new_value || "—")} · ${e(op.reason || "")}</small></li>`).join("")}</ul>` : `<p class="m5-muted">暂无操作记录。</p>`}</section>
    <div class="m5-actions"><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"target", edit:t.id}, "#m5-drawer"))}">编辑投放</a><a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"operation", keyword_id:t.keyword_id || "", campaign_id:t.campaign_id}, "#m5-drawer"))}">记录操作</a>${kw ? `<a class="button-link" href="${e(view.href({m5_panel:"plan", step:1, item:""}, "#m5-drawer"))}">生成优化候选 W22</a>` : ""}</div>`};
}

export function renderSearchTermOverlay(view, stid) {
  const e = view.esc, {data, period} = view;
  const st = (data.searchTerms || []).find(x => x.id === stid);
  if (!st) return {title:"W19 搜索词详情", body:`<div class="m5-empty">搜索词报表行不存在。</div>`};
  const m = aggregateMetrics([{impressions:st.impressions, clicks:st.clicks, cost:st.cost, attributed_orders:st.attributed_orders, ad_sales:st.ad_sales}]);
  const kw = st.keyword_id ? (data.keywords || []).find(k => k.id === st.keyword_id) : null;
  const items = (data.items || []).filter(it => it.search_term_id === st.id);
  const reports = (data.reports || []).filter(r => r.report_type === "item_analysis" && (r.search_term_id === st.id || items.some(it => it.id === r.item_id)));
  const hidden = periodHidden(view.period);
  return {title:`W19 搜索词详情：${st.search_term}`, size:"m5-drawer-wide", body:`<div class="m5-ai-callout"><strong>${e(st.search_term)}</strong> <small>${e(MATCH_LABELS[st.match_type] || st.match_type)} · ${e(campaignLabel(data, st.campaign_id))} / ${e(groupLabel(data, st.ad_group_id))} / ${e(targetLabel(data, st.target_id))}</small><p class="field-note">周期 ${e(st.period_start)} 至 ${e(st.period_end)} · 来源 ${e(st.source)} ${e(st.source_ref || "")} · 性质 ${e(st.nature)} · 归因 ${e(st.maturity)}/${e(st.attribution_window)} · 归因越未成熟，低转化越不等于无效。</p></div>
    <section class="m5-box"><h3>搜索词报表指标（独立粒度）</h3>${metricSnapshotHtml(m, st.currency)}${kw ? `<p>关联词库关键词：<a class="m5-plain-link" href="${e(view.href({m5_panel:"keyword", id:kw.id}, "#m5-drawer"))}">${e(kw.keyword)}</a></p>` : `<p class="m5-missing">尚未关联关键词词库（来源搜索词）</p>`}</section>
    <div class="m5-two-col">
      <section class="m5-box"><h3>加入关键词库 / 继续观察</h3>
        ${kw ? `<p class="m5-muted">已加入词库：${e(kw.keyword)}。来源搜索词已在词库中留痕。</p>` : `<form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="st_to_library"><input type="hidden" name="id" value="${e(st.id)}"><div class="form-grid"><label>价值分类<select name="value"><option value="unverified">待核实（推荐：来源搜索词）</option><option value="normal">普通</option><option value="key">重点</option><option value="core">核心</option></select></label><label>初始推广状态<select name="promo_status"><option value="not_promoted">未推广</option><option value="testing">测试中</option></select></label></div><label>备注<input name="note" maxlength="300" placeholder="加入原因/上下文"></label><button class="primary" type="submit">加入关键词库</button></form>`}
        <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="st_to_observe"><input type="hidden" name="id" value="${e(st.id)}"><div class="form-grid"><label>继续观察截止日期<input type="date" name="observe_until"></label><label>复核条件<input name="review_condition" maxlength="600" placeholder="例如：观察至归因成熟并累计≥10点击后复核"></label></div><button type="submit">继续观察（创建期限与复核条件）</button></form>
      </section>
      <section class="m5-box"><h3>否定候选 / 独立推广</h3><p class="field-note">否定候选只生成待审核事项，不自动添加否定词；确认样本与归因前不要直接否定。</p>
        <form method="post" action="${e(view.formAction)}" class="m5-form">${hidden}<input type="hidden" name="action" value="st_negative_candidate"><input type="hidden" name="id" value="${e(st.id)}"><label>原因<input name="reason" maxlength="600" placeholder="例如：预算有限，词义与商品不相关（人工核实）"></label><button type="submit">生成否定候选（需人工审核）</button></form>
        <div class="m5-actions">${kw ? `<a class="button-link" href="${e(view.href({m5_panel:"plan", step:1, st:st.id}, "#m5-drawer"))}">独立推广/测试候选（切 W22 预填）</a>` : `<span class="m5-muted">独立推广预填需先加入关键词库。</span>`}<a class="button-link" href="${e(view.href({m5_panel:"ad_data", dtab:"search_term", target_id:st.target_id, campaign_id:st.campaign_id, ad_group_id:st.ad_group_id}, "#m5-drawer"))}">录入/更新报表行</a></div>
      </section>
    </div>
    <section class="m5-box"><h3>搜索词相关事项（${items.length}）</h3>${items.length ? `<ul class="m5-list">${items.map(it => `<li><a class="m5-plain-link" href="${e(view.href({m5_panel:"item", id:it.id}, "#m5-drawer"))}">${e(it.title)}</a> ${statusBadge(it.status)} ${e(it.actual_value || "")}</li>`).join("")}</ul>` : `<p class="m5-muted">暂无事项；点击巡检可基于真实报表生成高转化/低效流量事项。</p>`}</section>
    <section class="m5-box"><h3>AI 诊断与解释</h3>${reports.length ? reports.map(r => `<div class="m5-box">${renderItemReport(parseJson(r.report_json, {}), e)}</div>`).join("") : `<p class="m5-muted">暂无该搜索词的 AI 诊断报告；可在关联事项 W20 发起 AI 诊断（模型未配置/失败不会伪造解释）。</p>`}</section>`};
}