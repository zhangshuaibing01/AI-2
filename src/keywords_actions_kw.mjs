import {
  SCOPE_SQL, selfArgs, allRows, oneRow, runDb, trimField, normalizeKeyword, parseJson, isDateStr,
  daysInclusive, activePromoPlans, keywordTarget, addKeywordHistory, bumpScopeVersion, loadKwData
} from "./keywords_core.mjs";
import {
  uid, todayIso, ALLOWED_ASSET_VALUES, ALLOWED_PROMO_STATUSES, ALLOWED_KEYWORD_SOURCES, raw, getChecked,
  parseTagsInput, parseCurrency, parseOptionalDate, normalizeWord, looksLikeKeyword, scopedKeyword,
  parseTargetsFromForm, snapshotTarget, sameTargets
} from "./keywords_actions_shared.mjs";

const TARGET_FIELD_LABELS = {
  target_natural_rank:"自然排名目标 Top", target_ad_rank:"广告排名目标 Top", target_period_days:"目标周期（天）",
  cost_budget_limit:"花费预算上限", budget_currency:"预算币种", review_date:"复核日期"
};

export async function handleKeywordActions(ctx) {
  const {action, db, owner, scope, form, fail, ok, period} = ctx;
  const periodParams = ctx.periodParams;

  if (action === "keyword_add") {
    const rawText = raw(form.get("keywords") || form.get("keyword"), 12000);
    const lines = rawText.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!lines.length) return fail("请输入至少一个关键词（每行一个）。");
    if (lines.length > 50) return fail("单次批量新增最多 50 个关键词。");
    const entries = [];
    for (const line of lines) {
      if (line.length > 180) return fail(`关键词过长（最多 180 字符）：${line.slice(0, 40)}…`);
      const norm = normalizeWord(line);
      if (!norm) return fail(`关键词无法规范化：${line}`);
      if (!looksLikeKeyword(norm)) return fail(`关键词包含不支持的字符：${line}`);
      entries.push({keyword:line.replace(/\s+/g, " "), norm});
    }
    const seen = new Set();
    for (const entry of entries) { if (seen.has(entry.norm)) return fail(`输入中有重复关键词：${entry.keyword}`); seen.add(entry.norm); }
    const existing = await allRows(db, `SELECT keyword,normalized_key FROM kw_keywords WHERE ${SCOPE_SQL} AND archived=0`, ...selfArgs(owner, scope));
    const dup = entries.find(entry => existing.some(e => e.normalized_key === entry.norm));
    if (dup) return fail(`关键词已存在：${dup.keyword}（已去重规范化，未重复添加）。`, {m5_panel:"library"});
    const language = raw(form.get("language"), 20) || "en";
    const tagsCheck = parseTagsInput(form.get("tags") || "");
    if (!tagsCheck.ok) return fail(tagsCheck.error);
    const value = raw(form.get("value"), 20) || "unverified";
    if (!ALLOWED_ASSET_VALUES.includes(value)) return fail("关键词价值分类无效。");
    const promo = raw(form.get("promo_status"), 20) || "not_promoted";
    if (!["not_promoted","testing","key_promotion","rank_maintain"].includes(promo)) return fail("初始推广状态无效（新增不允许直接暂停；请添加后在 W14 暂停）。");
    const source = raw(form.get("source"), 20) || "manual";
    if (!ALLOWED_KEYWORD_SOURCES.includes(source)) return fail("关键词来源无效。");
    const relevance = ctx.parseNumberField(form.get("relevance"), "相关性", {min:1, max:5, integer:true});
    if (!relevance.ok) return fail(relevance.error);
    const targetCheck = parseTargetsFromForm(form, {});
    if (!targetCheck.ok) return fail(targetCheck.error);
    const t = targetCheck.values;
    const start = parseOptionalDate(form.get("promo_start_date"), "推广开始");
    if (!start.ok) return fail(start.error);
    const end = parseOptionalDate(form.get("promo_end_date"), "推广结束");
    if (!end.ok) return fail(end.error);
    if (start.value && end.value && end.value < start.value) return fail("推广结束日期不能早于开始日期。");
    let firstId = "";
    for (const entry of entries) {
      const id = uid(); if (!firstId) firstId = id;
      await runDb(db, `INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,language,tags_json,relevance,value,promo_status,source,source_note,target_natural_rank,target_ad_rank,target_period_days,cost_budget_limit,budget_currency,review_date,promo_start_date,promo_end_date,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, ...selfArgs(owner, scope), entry.keyword, entry.norm, language, JSON.stringify(tagsCheck.tags), relevance.value, value, promo, source, raw(form.get("source_note"), 500),
        t.target_natural_rank, t.target_ad_rank, t.target_period_days, t.cost_budget_limit, t.budget_currency, t.review_date, start.value, end.value, "管理员");
      await addKeywordHistory(db, owner, scope, id, "add", "keyword", "", entry.keyword, raw(form.get("reason"), 300) || "W10 新增关键词");
    }
    await bumpScopeVersion(db, owner, scope, "keyword_add", `新增 ${entries.length} 个关键词`);
    return ok({n:String(entries.length), kw:firstId, saved:"keywords_added"});
  }

  if (action === "keyword_update") {
    const id = trimField(form, "id", 80);
    const kw = await scopedKeyword(db, owner, scope, id);
    if (!kw) return fail("关键词不存在或不在当前授权范围。", {m5_panel:"library"});
    if (Number(kw.archived) === 1) return fail("关键词已移除，不能直接编辑（历史记录仅供查看）。", {m5_panel:"keyword", id, ktab:"overview"});
    const newText = raw(form.get("keyword"), 180) || kw.keyword;
    const norm = normalizeWord(newText);
    if (!norm || !looksLikeKeyword(norm)) return fail("关键词文本无效。", {m5_panel:"keyword", id, ktab:"edit"});
    if (norm !== kw.normalized_key) {
      const dup = await oneRow(db, `SELECT id FROM kw_keywords WHERE ${SCOPE_SQL} AND normalized_key=? AND id<>? AND archived=0`, ...selfArgs(owner, scope), norm, id);
      if (dup) return fail("修改后的关键词与词库中已有词重复。", {m5_panel:"keyword", id, ktab:"edit"});
    }
    const tagsCheck = parseTagsInput(form.has("tags") ? form.get("tags") : "");
    const tagsJson = form.has("tags") ? (tagsCheck.ok ? JSON.stringify(tagsCheck.tags) : null) : kw.tags_json;
    if (tagsJson === null) return fail("标签格式无效（最多 12 个，单个不超过 30 字）。", {m5_panel:"keyword", id, ktab:"edit"});
    if (form.has("tags") && !tagsCheck.ok) return fail(tagsCheck.error, {m5_panel:"keyword", id, ktab:"edit"});
    const value = raw(form.get("value"), 20) || kw.value;
    if (!ALLOWED_ASSET_VALUES.includes(value)) return fail("关键词价值分类无效。", {m5_panel:"keyword", id, ktab:"edit"});
    const relevance = form.has("relevance") ? ctx.parseNumberField(form.get("relevance"), "相关性", {min:1, max:5, integer:true}) : {ok:true, value:kw.relevance};
    if (!relevance.ok) return fail(relevance.error, {m5_panel:"keyword", id, ktab:"edit"});
    const promo = raw(form.get("promo_status"), 20) || kw.promo_status;
    if (!ALLOWED_PROMO_STATUSES.includes(promo)) return fail("推广状态无效。", {m5_panel:"keyword", id, ktab:"edit"});
    const source = raw(form.get("source"), 20) || kw.source;
    if (!ALLOWED_KEYWORD_SOURCES.includes(source)) return fail("关键词来源无效。", {m5_panel:"keyword", id, ktab:"edit"});
    const sourceNote = form.has("source_note") ? raw(form.get("source_note"), 500) : kw.source_note;
    const targetCheck = parseTargetsFromForm(form, kw);
    if (!targetCheck.ok) return fail(targetCheck.error, {m5_panel:"keyword", id, ktab:"edit"});
    const newT = targetCheck.values, oldT = snapshotTarget(kw);
    const targetChanged = Object.keys(TARGET_FIELD_LABELS).filter(key => String(oldT[key] ?? "") !== String(newT[key] ?? ""));
    const attrsChanged = [];
    if (newText !== kw.keyword) attrsChanged.push(["keyword", kw.keyword, newText]);
    if (tagsJson !== kw.tags_json) attrsChanged.push(["tags", kw.tags_json, tagsJson]);
    if (String(kw.relevance ?? "") !== String(relevance.value ?? "")) attrsChanged.push(["relevance", String(kw.relevance ?? ""), String(relevance.value ?? "")]);
    if (kw.value !== value) attrsChanged.push(["value", kw.value, value]);
    if (kw.promo_status !== promo) attrsChanged.push(["promo_status", kw.promo_status, promo]);
    if (kw.source !== source) attrsChanged.push(["source", kw.source, source]);
    if ((kw.source_note || "") !== sourceNote) attrsChanged.push(["source_note", kw.source_note || "", sourceNote]);
    if (tagsCheck === undefined) { /* no-op */ }
    if (!targetChanged.length && !attrsChanged.length) return fail("未检测到修改。", {m5_panel:"keyword", id, ktab:"edit"});
    if (targetChanged.length && attrsChanged.length) return fail("检测到生效目标字段与属性字段同时修改。请分开保存：目标字段修改会生成候选版本且不直接覆盖当前生效目标。", {m5_panel:"keyword", id, ktab:"edit"});
    if (targetChanged.length) {
      const active = await oneRow(db, `SELECT * FROM kw_promo_plans WHERE ${SCOPE_SQL} AND primary_keyword_id=? AND status='active' ORDER BY activated_at DESC LIMIT 1`, ...selfArgs(owner, scope), kw.id);
      const logicalId = active ? active.logical_id : uid();
      const verRow = await oneRow(db, `SELECT COALESCE(MAX(version),0) AS v FROM kw_promo_plans WHERE owner_id=? AND logical_id=?`, owner, logicalId);
      const version = Number(verRow?.v || 0) + 1;
      const planId = uid();
      const startDate = active?.start_date || todayIso();
      const endDate = active?.end_date || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      const cycleDays = active?.cycle_days || daysInclusive(startDate, endDate);
      const planBudget = newT.cost_budget_limit ?? active?.total_budget ?? null;
      const planCur = newT.budget_currency || active?.budget_currency || "USD";
      const dailyRef = planBudget !== null && planBudget !== undefined ? Math.round((Number(planBudget) / cycleDays) * 100) / 100 : null;
      const planGoalNatural = newT.target_natural_rank ?? active?.goal_natural_rank ?? null;
      const planGoalAd = newT.target_ad_rank ?? active?.goal_ad_rank ?? null;
      const stageGoal = active?.stage_goal || "目标调整";
      const constraints = {from_keyword_edit:true, target_fields:targetChanged, reason:raw(form.get("reason"), 500) || "W13 关键词目标修改"};
      await runDb(db, `INSERT INTO kw_promo_plans(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,logical_id,version,plan_type,name,primary_keyword_id,keyword_ids_json,status,current_step,goal_natural_rank,goal_ad_rank,stage_goal,start_date,end_date,cycle_days,total_budget,budget_currency,budget_level,daily_budget_ref,constraints_json,user_notes,base_plan_id,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        planId, ...selfArgs(owner, scope), logicalId, version, active ? "optimization" : "new_promotion", `目标修改候选：${kw.keyword}（v${version}）`, kw.id, JSON.stringify([kw.id]),
        "pending_review", 5, planGoalNatural, planGoalAd, stageGoal, startDate, endDate, cycleDays, planBudget, planCur, active?.budget_level || "campaign", dailyRef, JSON.stringify(constraints), "由关键词 W13 生效目标修改自动生成候选版本；仅内部候选，需 W24 人工审核。", active?.id || "", "管理员");
      for (const [idx, key] of targetChanged.entries()) {
        await runDb(db, `INSERT INTO kw_promo_plan_items(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,plan_id,keyword_id,item_type,title,object_type,object_id,object_label,field,old_value,new_value,unit,conditions,expected_impact,risk,prerequisites,review_condition,priority,sort_order,status) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          uid(), ...selfArgs(owner, scope), planId, kw.id, "target_change", `${TARGET_FIELD_LABELS[key]}修改候选：${kw.keyword}`, "keyword", kw.id, kw.keyword, key, String(oldT[key] ?? ""), String(newT[key] ?? ""), key.includes("rank") ? "名次" : key === "cost_budget_limit" ? newT.budget_currency : "",
          "目标类字段修改必须先进入候选版本，不直接覆盖生效目标。", "审核通过后生效并触发后续复核事项。", "若同时存在生效方案，审核通过将替代该方案版本。", "需 W24 人工审核；审核前不改变当前投放与生效目标。", `审核通过后在 W06/W26 复核目标是否达成（Top ${planGoalNatural ?? "未设"}）`, "high", idx + 1, "active");
      }
      await runDb(db, `INSERT INTO kw_promo_plan_reviews(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,plan_id,action,actor,opinion,plan_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uid(), ...selfArgs(owner, scope), planId, "created", "管理员", `由 W13 关键词编辑生成目标修改候选（${targetChanged.map(k => TARGET_FIELD_LABELS[k]).join("、")}）`, version);
      await runDb(db, `INSERT INTO kw_promo_plan_reviews(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,plan_id,action,actor,opinion,plan_version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uid(), ...selfArgs(owner, scope), planId, "submit", "管理员", "目标修改候选自动提交 W24 审核（未直接覆盖生效目标）", version);
      const dedupe = `pending_review:${planId}`;
      if (!(await oneRow(db, "SELECT id FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, dedupe))) {
        const itemId = uid();
        await runDb(db, `INSERT INTO kw_optimization_items(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,item_type,status,priority,title,summary,object_label,actual_value,target_value,trigger_rule,observed_at,period_start,period_end,evidence_json,plan_id,dedupe_key,source,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          itemId, ...selfArgs(owner, scope), kw.id, "pending_review", "review_pending", "high", `待审核目标修改候选 v${version}：${kw.keyword}`, "W13 目标类字段修改已生成候选版本，未覆盖当前生效目标。", kw.keyword, targetChanged.map(k => `${TARGET_FIELD_LABELS[k]} ${newT[k] ?? "空"}`).join("；"), targetChanged.map(k => `${TARGET_FIELD_LABELS[k]} ${oldT[k] ?? "未设"}`).join("；"), "生效目标类字段修改生成候选版本（v1）", todayIso(), startDate, endDate, JSON.stringify([{plan_id:planId, keyword_id:kw.id, fields:targetChanged}]), planId, dedupe, "keyword_target_edit", "管理员");
        await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", uid(), owner, itemId, "created", "W13 目标修改候选生成待审核事项", "管理员");
      }
      await bumpScopeVersion(db, owner, scope, "target_candidate", `${kw.keyword} 目标修改候选 v${version}`);
      return ok({m5_panel:"keyword", id, ktab:"overview", pid:planId, saved:"target_candidate"});
    }
    const reason = raw(form.get("reason"), 400) || "W13 编辑关键词";
    await runDb(db, `UPDATE kw_keywords SET keyword=?,normalized_key=?,tags_json=?,relevance=?,value=?,promo_status=?,source=?,source_note=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,
      newText.replace(/\s+/g, " "), norm, tagsJson, relevance.value, value, promo, source, sourceNote, id, ...selfArgs(owner, scope));
    for (const [field, oldValue, newValue] of attrsChanged) await addKeywordHistory(db, owner, scope, id, "update", field, oldValue, newValue, reason);
    await bumpScopeVersion(db, owner, scope, "keyword_update", `编辑关键词：${newText}`);
    return ok({m5_panel:"keyword", id, ktab:raw(form.get("ktab"), 20) || "overview", saved:"keyword_updated"});
  }

  if (action === "keyword_bulk_preview") {
    const ids = getChecked(form, "ids");
    if (!ids.length) return fail("请至少选择一个关键词。", {m5_panel:"library"});
    const bulkAction = raw(form.get("bulk_action"), 30);
    const bulkVal = raw(form.get("bulk_val"), 200);
    if (!["add_tags","set_value","set_promo_status"].includes(bulkAction)) return fail("请选择有效的批量操作。", {m5_panel:"library"});
    if (bulkAction === "add_tags" && !parseTagsInput(bulkVal).ok) return fail(parseTagsInput(bulkVal).error, {m5_panel:"library"});
    if (bulkAction === "set_value" && !ALLOWED_ASSET_VALUES.includes(bulkVal)) return fail("请选择目标价值分类。", {m5_panel:"library"});
    if (bulkAction === "set_promo_status" && !ALLOWED_PROMO_STATUSES.includes(bulkVal)) return fail("请选择目标推广状态。", {m5_panel:"library"});
    return ok({m5_panel:"bulk", preview:"1", bulk_action:bulkAction, bulk_val:bulkVal, ids:ids.join(",")});
  }

  if (action === "keyword_bulk_apply") {
    const ids = getChecked(form, "ids");
    if (!ids.length) return fail("请至少选择一个关键词。", {m5_panel:"library"});
    const bulkAction = raw(form.get("bulk_action"), 30);
    const bulkVal = raw(form.get("bulk_val"), 200);
    const reason = raw(form.get("reason"), 400) || "W11 批量管理";
    let parsedTags = null;
    if (bulkAction === "add_tags") { const t = parseTagsInput(bulkVal); if (!t.ok) return fail(t.error, {m5_panel:"library"}); parsedTags = t.tags; }
    else if (bulkAction === "set_value") { if (!ALLOWED_ASSET_VALUES.includes(bulkVal)) return fail("目标价值分类无效。", {m5_panel:"library"}); }
    else if (bulkAction === "set_promo_status") { if (!ALLOWED_PROMO_STATUSES.includes(bulkVal)) return fail("目标推广状态无效。", {m5_panel:"library"}); }
    else return fail("批量操作类型无效。", {m5_panel:"library"});
    let changedCount = 0;
    for (const id of ids.slice(0, 200)) {
      const kw = await scopedKeyword(db, owner, scope, id);
      if (!kw || Number(kw.archived) === 1) continue;
      if (bulkAction === "add_tags") {
        const existing = parseJson(kw.tags_json, []);
        const merged = Array.from(new Set([...existing, ...parsedTags])).slice(0, 12);
        if (JSON.stringify(merged) === JSON.stringify(existing)) continue;
        await runDb(db, `UPDATE kw_keywords SET tags_json=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, JSON.stringify(merged), id, ...selfArgs(owner, scope));
        await addKeywordHistory(db, owner, scope, id, "bulk_update", "tags", JSON.stringify(existing), JSON.stringify(merged), reason);
        changedCount++;
      } else if (bulkAction === "set_value") {
        if (kw.value === bulkVal) continue;
        await runDb(db, `UPDATE kw_keywords SET value=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, bulkVal, id, ...selfArgs(owner, scope));
        await addKeywordHistory(db, owner, scope, id, "bulk_update", "value", kw.value, bulkVal, reason);
        changedCount++;
      } else {
        if (kw.promo_status === bulkVal) continue;
        await runDb(db, `UPDATE kw_keywords SET promo_status=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, bulkVal, id, ...selfArgs(owner, scope));
        await addKeywordHistory(db, owner, scope, id, "bulk_update", "promo_status", kw.promo_status, bulkVal, reason);
        changedCount++;
      }
    }
    if (changedCount) await bumpScopeVersion(db, owner, scope, "keyword_bulk", `批量管理更新 ${changedCount} 个关键词`);
    return ok({n:String(changedCount), m5_panel:"library", saved:"bulk_applied"});
  }

  if (action === "keyword_pause_remove") {
    const id = trimField(form, "id", 80);
    const decision = form.get("decision") === "remove" ? "remove" : "pause";
    const reason = raw(form.get("reason"), 500);
    if (!reason) return fail("请填写暂停/移除原因（确认影响范围并保留历史）。", {m5_panel:"keyword", id, ktab:"overview"});
    const kw = await scopedKeyword(db, owner, scope, id);
    if (!kw) return fail("关键词不存在。", {m5_panel:"library"});
    if (Number(kw.archived) === 1) return fail("关键词已移除。", {m5_panel:"keyword", id, ktab:"overview"});
    if (decision === "pause") {
      if (kw.promo_status === "paused") return fail("该关键词已处于暂停状态。", {m5_panel:"keyword", id, ktab:"overview"});
      await runDb(db, `UPDATE kw_keywords SET promo_status='paused',updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, id, ...selfArgs(owner, scope));
      await addKeywordHistory(db, owner, scope, id, "pause", "promo_status", kw.promo_status, "paused", reason);
      await bumpScopeVersion(db, owner, scope, "keyword_pause", `${kw.keyword} 暂停推广`);
      return ok({m5_panel:"keyword", id, ktab:"overview", saved:"keyword_paused"});
    }
    await runDb(db, `UPDATE kw_keywords SET archived=1,removed_reason=?,removed_at=unixepoch(),updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, reason, id, ...selfArgs(owner, scope));
    await addKeywordHistory(db, owner, scope, id, "remove", "archived", "0", "1", reason);
    await bumpScopeVersion(db, owner, scope, "keyword_remove", `${kw.keyword} 移除关键词（历史保留）`);
    return ok({m5_panel:"keyword", id, ktab:"overview", saved:"keyword_removed"});
  }

  if (action === "search_term_to_library" || action === "st_to_library") {
    const stId = trimField(form, "id", 80);
    const st = await oneRow(db, `SELECT * FROM kw_ad_search_terms WHERE id=? AND ${SCOPE_SQL}`, stId, ...selfArgs(owner, scope));
    if (!st) return fail("搜索词报表行不存在或不在当前授权范围。", {m5_panel:"search_terms"});
    const kwText = st.search_term, norm = normalizeWord(kwText);
    const existing = await oneRow(db, `SELECT * FROM kw_keywords WHERE ${SCOPE_SQL} AND normalized_key=? AND archived=0`, ...selfArgs(owner, scope), norm);
    if (existing) {
      await runDb(db, `UPDATE kw_ad_search_terms SET keyword_id=?,note=TRIM(COALESCE(note,'') || ' 已关联已有词库关键词') WHERE id=? AND ${SCOPE_SQL}`, existing.id, stId, ...selfArgs(owner, scope));
      if (!st.keyword_id) await bumpScopeVersion(db, owner, scope, "search_term_link", `搜索词关联已有词：${kwText}`);
      return ok({m5_panel:"search_term", id:stId, saved:"st_keyword_added", kw:existing.id});
    }
    const value = ALLOWED_ASSET_VALUES.includes(raw(form.get("value"), 20)) ? raw(form.get("value"), 20) : "unverified";
    const promo = ["not_promoted","testing","key_promotion","rank_maintain"].includes(raw(form.get("promo_status"), 20)) ? raw(form.get("promo_status"), 20) : "not_promoted";
    const kwId = uid();
    await runDb(db, `INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key,language,tags_json,value,promo_status,source,source_note,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      kwId, ...selfArgs(owner, scope), kwText, norm, "en", JSON.stringify(["搜索词来源"]), value, promo, "search_term", `由 W18 搜索词报表加入：${raw(form.get("note"), 300) || "来源行 " + stId}`, "管理员");
    await addKeywordHistory(db, owner, scope, kwId, "search_term_add", "keyword", "", kwText, "搜索词分析 W18 加入词库（注明来源搜索词）");
    await runDb(db, `UPDATE kw_ad_search_terms SET keyword_id=?,note=TRIM(COALESCE(note,'') || ' 已加入词库') WHERE id=? AND ${SCOPE_SQL}`, kwId, stId, ...selfArgs(owner, scope));
    await bumpScopeVersion(db, owner, scope, "search_term_add", `搜索词加入词库：${kwText}`);
    return ok({m5_panel:"search_term", id:stId, kw:kwId, saved:"st_keyword_added"});
  }

  if (action === "st_to_observe") {
    const stId = trimField(form, "id", 80);
    const st = await oneRow(db, `SELECT * FROM kw_ad_search_terms WHERE id=? AND ${SCOPE_SQL}`, stId, ...selfArgs(owner, scope));
    if (!st) return fail("搜索词报表行不存在。", {m5_panel:"search_terms"});
    const until = parseOptionalDate(form.get("observe_until"), "继续观察截止");
    if (!until.ok) return fail(until.error, {m5_panel:"search_term", id:stId});
    const review = raw(form.get("review_condition"), 600);
    if (!until.value && !review) return fail("继续观察必须填写观察期限或复核条件。", {m5_panel:"search_term", id:stId});
    const lower = (st.attributed_orders || 0) > 0 ? "high_conversion_search_term" : "low_effort_traffic";
    const itemId = uid();
    const dedupe = `search_term_observe:${stId}:${until.value || raw(form.get("review_condition"), 80)}`;
    const existing = await oneRow(db, "SELECT id FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, dedupe);
    if (!existing) {
      await runDb(db, `INSERT INTO kw_optimization_items(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,campaign_id,target_id,search_term_id,item_type,status,priority,title,summary,object_label,actual_value,target_value,trigger_rule,observed_at,period_start,period_end,attribution_maturity,evidence_json,observe_until,review_condition,dedupe_key,source,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        itemId, ...selfArgs(owner, scope), st.keyword_id || "", st.campaign_id, st.target_id, stId, lower, "observing", lower === "high_conversion_search_term" ? "medium" : "low", `继续观察搜索词：${st.search_term}`, `观察期限 ${until.value || "按复核条件"}，到期复核后再决定是否加入词库/独立推广/否定。`, st.search_term, `订单 ${st.attributed_orders} / 点击 ${st.clicks} / 花费 ${st.cost}`, review || "按观察期限复核", "W19 人工选择继续观察（带期限与复核条件）", todayIso(), st.period_start, st.period_end, st.maturity, JSON.stringify([{search_term_id:stId, clicks:st.clicks, cost:st.cost, orders:st.attributed_orders, maturity:st.maturity, attribution_window:st.attribution_window}]), until.value, review || `观察截止 ${until.value} 复核转化与归因`, dedupe, "search_term_observe", "管理员");
      await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", uid(), owner, itemId, "created", "W19 搜索词继续观察", "管理员");
    }
    return ok({m5_panel:"search_term", id:stId, saved:"st_observe_added"});
  }

  if (action === "st_negative_candidate") {
    const stId = trimField(form, "id", 80);
    const st = await oneRow(db, `SELECT * FROM kw_ad_search_terms WHERE id=? AND ${SCOPE_SQL}`, stId, ...selfArgs(owner, scope));
    if (!st) return fail("搜索词报表行不存在。", {m5_panel:"search_terms"});
    const reason = raw(form.get("reason"), 600) || "人工判断为低效/不相关搜索词，待审核否定候选";
    const dedupe = `search_term_negative:${stId}`;
    let item = await oneRow(db, "SELECT * FROM kw_optimization_items WHERE owner_id=? AND dedupe_key=?", owner, dedupe);
    const directions = JSON.stringify(["生成否定候选（需人工审核，不自动执行）", "核实搜索词与商品相关性后再决定精准/词组否定"]);
    if (item) {
      await runDb(db, `UPDATE kw_optimization_items SET status='candidate_generated',candidate_direction_json=?,attribution_maturity=?,updated_at=unixepoch() WHERE id=?`, directions, st.maturity || item.attribution_maturity || "", item.id);
    } else {
      const itemId = uid();
      await runDb(db, `INSERT INTO kw_optimization_items(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,campaign_id,target_id,search_term_id,item_type,status,priority,title,summary,object_label,actual_value,target_value,trigger_rule,observed_at,period_start,period_end,attribution_maturity,evidence_json,ai_explanation,ai_risk,candidate_direction_json,dedupe_key,source,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        itemId, ...selfArgs(owner, scope), st.keyword_id || "", st.campaign_id, st.target_id, stId, "low_effort_traffic", "candidate_generated", "medium", `否定候选（需审核）：${st.search_term}`, reason, st.search_term, `点击 ${st.clicks} / 花费 ${st.cost} / 订单 ${st.attributed_orders}`, "人工审核确认相关性不足后再否定", "W19 否定候选（不自动执行，需 W24/人工后台确认）", todayIso(), st.period_start, st.period_end, st.maturity, JSON.stringify([{search_term_id:stId, clicks:st.clicks, orders:st.attributed_orders, cost:st.cost, maturity:st.maturity}]), "低效/不相关搜索词先形成候选，需人工核实后执行。", "样本小或归因未成熟时不宜直接否定；自动化否定未接入。", directions, dedupe, "search_term_negative_candidate", "管理员");
      await runDb(db, "INSERT INTO kw_item_events(id,owner_id,item_id,action,note,actor) VALUES(?,?,?,?,?,?)", uid(), owner, itemId, "created", "否定候选创建（待人工审核，不自动执行）", "管理员");
    }
    return ok({m5_panel:"search_term", id:stId, saved:"st_negative_candidate"});
  }

  return null;
}