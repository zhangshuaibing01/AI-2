import {
  SCOPE_SQL, selfArgs, oneRow, runDb, trimField, parseJson, isDateStr, normalizeKeyword, bumpScopeVersion
} from "./keywords_core.mjs";
import {
  uid, todayIso, raw, parseCurrency, parseOptionalDate, ALLOWED_CAMPAIGN_TYPES, ALLOWED_STATUSES,
  ALLOWED_GRANULARITIES, ALLOWED_TARGET_KINDS, ALLOWED_MATCH_TYPES, ALLOWED_PLACEMENTS, ALLOWED_NATURES,
  ALLOWED_OPERATION_ENTITY, ALLOWED_OPERATION_CHANGE, ALLOWED_OPERATION_NATURE,
  scopedKeyword, scopedCampaign, scopedGroup, scopedTarget
} from "./keywords_actions_shared.mjs";

export async function handleDataActions(ctx) {
  const {action, db, owner, scope, product, form, fail, ok, parseNumberField} = ctx;
  const validate = (res, panel = {m5_panel:"ad_data", dtab:"campaign"}) => res.ok ? null : fail(res.error, panel);

  if (action === "rank_add") {
    const keywordId = trimField(form, "keyword_id", 80);
    const kw = await scopedKeyword(db, owner, scope, keywordId);
    const panel = {m5_panel:"keyword", id:keywordId, ktab:"trend"};
    if (!kw) return fail("关键词不存在或不在当前授权范围。", {m5_panel:"library"});
    if (Number(kw.archived) === 1) return fail("已移除关键词不能新增观察。", panel);
    const observedDate = trimField(form, "observed_date", 10);
    if (!isDateStr(observedDate)) return fail("观察日期必填且格式有效。", panel);
    const naturalStatus = ["ranked","not_ranked","unobserved","missing"].includes(form.get("natural_status")) ? form.get("natural_status") : "unobserved";
    const adStatus = ["ranked","not_ranked","unobserved","missing"].includes(form.get("ad_status")) ? form.get("ad_status") : "unobserved";
    if (naturalStatus === "unobserved" && adStatus === "unobserved") return fail("至少记录自然或广告排名状态（未上榜/缺失需明确选择）。", panel);
    const naturalRank = parseNumberField(form.get("natural_rank"), "自然排名", {min:1, max:1000000, integer:true});
    if (!naturalRank.ok) return fail(naturalRank.error, panel);
    const adRank = parseNumberField(form.get("ad_rank"), "广告排名", {min:1, max:1000000, integer:true});
    if (!adRank.ok) return fail(adRank.error, panel);
    if (naturalStatus === "ranked" && (naturalRank.value === null || naturalRank.value === undefined)) return fail("自然排名状态为已上榜时必须填写正整数排名。", panel);
    if (naturalStatus !== "ranked" && naturalRank.value !== null && naturalRank.value !== undefined) return fail("自然排名状态非已上榜时排名必须留空（未上榜不是 0）。", panel);
    if (adStatus === "ranked" && (adRank.value === null || adRank.value === undefined)) return fail("广告排名状态为已上榜时必须填写正整数排名。", panel);
    if (adStatus !== "ranked" && adRank.value !== null && adRank.value !== undefined) return fail("广告排名状态非已上榜时排名必须留空。", panel);
    const campaignId = trimField(form, "campaign_id", 80);
    if (campaignId && !(await scopedCampaign(db, owner, scope, campaignId))) return fail("广告归因活动不存在或不在当前授权范围。", panel);
    const source = raw(form.get("source"), 80) || "人工核实";
    const sourceRef = raw(form.get("source_ref"), 400);
    const nature = ALLOWED_NATURES.includes(form.get("nature")) ? form.get("nature") : "actual";
    const count = parseNumberField(form.get("collected_count"), "采集次数", {min:1, max:10000, integer:true});
    if (!count.ok) return fail(count.error, panel);
    const strategy = raw(form.get("aggregation_strategy"), 200) || "单次观察";
    const adAttribution = adStatus === "ranked" ? (campaignId ? "linked_campaign" : "unattributed") : "not_applicable";
    const id = uid();
    await runDb(db, `INSERT INTO kw_rank_observations(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,observed_date,observed_time,natural_status,natural_rank,ad_status,ad_rank,campaign_id,ad_attribution,observation_condition,source,source_ref,nature,collected_count,aggregation_strategy,note,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, ...selfArgs(owner, scope), kw.id, observedDate, raw(form.get("observed_time"), 12), naturalStatus, naturalRank.value ?? null, adStatus, adRank.value ?? null, campaignId, adAttribution,
      raw(form.get("observation_condition"), 500), source, sourceRef, nature, count.value ?? 1, strategy, raw(form.get("note"), 500), "管理员");
    await bumpScopeVersion(db, owner, scope, "rank_add", `${kw.keyword} ${observedDate} 排名观察`);
    return ok({...panel, saved:"rank_added"});
  }

  if (action === "bsr_add") {
    const observedDate = trimField(form, "observed_date", 10);
    if (!isDateStr(observedDate)) return fail("BSR 观察日期必填且格式有效。", {m5_panel:"ad_data", dtab:"product_sales"});
    const rank = parseNumberField(form.get("bsr_rank"), "BSR 排名", {required:true, min:1, max:10000000, integer:true});
    if (!rank.ok) return fail(rank.error, {m5_panel:"ad_data", dtab:"product_sales"});
    const categoryId = raw(form.get("category_id"), 80);
    if (!categoryId) return fail("BSR 类目 ID 必填（不跨类目混算）。", {m5_panel:"ad_data", dtab:"product_sales"});
    const nature = ALLOWED_NATURES.includes(form.get("nature")) ? form.get("nature") : "actual";
    await runDb(db, `INSERT INTO kw_bsr_observations(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,observed_date,bsr_rank,category_id,category_name,source,source_ref,nature,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uid(), ...selfArgs(owner, scope), observedDate, rank.value, categoryId, raw(form.get("category_name"), 160), raw(form.get("source"), 80) || "人工核实", raw(form.get("source_ref"), 400), nature, raw(form.get("note"), 400));
    await bumpScopeVersion(db, owner, scope, "bsr_add", `BSR 观察 ${observedDate} #${rank.value}（${categoryId}）`);
    return ok({saved:"bsr_added"});
  }

  if (action === "product_sales_add") {
    const statDate = trimField(form, "stat_date", 10);
    if (!isDateStr(statDate)) return fail("日期必填且格式有效。", {m5_panel:"ad_data", dtab:"product_sales"});
    const totalSales = parseNumberField(form.get("total_sales"), "商品总销售额", {required:true, min:0});
    if (!totalSales.ok) return fail(totalSales.error, {m5_panel:"ad_data", dtab:"product_sales"});
    const units = parseNumberField(form.get("sales_units"), "销量", {min:0, integer:true});
    if (!units.ok) return fail(units.error, {m5_panel:"ad_data", dtab:"product_sales"});
    const cur = parseCurrency(form.get("currency"), "USD");
    if (!cur.ok) return fail(cur.error, {m5_panel:"ad_data", dtab:"product_sales"});
    const nature = ALLOWED_NATURES.includes(form.get("nature")) ? form.get("nature") : "actual";
    await runDb(db, `INSERT INTO kw_product_daily(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,stat_date,total_sales,sales_units,currency,source,source_ref,nature,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uid(), ...selfArgs(owner, scope), statDate, totalSales.value, units.value, cur.value, raw(form.get("source"), 80) || "人工核实", raw(form.get("source_ref"), 400), nature, raw(form.get("note"), 400));
    await bumpScopeVersion(db, owner, scope, "product_sales_add", `商品总销售额 ${statDate}`);
    return ok({saved:"product_sales_added"});
  }

  if (action === "campaign_save") {
    const panel = {m5_panel:"ad_data", dtab:"campaign"};
    const id = trimField(form, "id", 80);
    const existing = id ? await scopedCampaign(db, owner, scope, id) : null;
    if (id && !existing) return fail("广告活动不存在或不在当前授权范围。", panel);
    const externalId = raw(form.get("external_id"), 120);
    if (!externalId) return fail("外部活动 ID 必填。", panel);
    const name = raw(form.get("name"), 240);
    if (!name) return fail("广告活动名称必填。", panel);
    const ctype = ALLOWED_CAMPAIGN_TYPES.includes(form.get("campaign_type")) ? form.get("campaign_type") : "";
    if (!ctype) return fail("广告活动类型无效。", panel);
    const budget = parseNumberField(form.get("budget_amount"), "活动预算", {min:0});
    if (!budget.ok) return fail(budget.error, panel);
    const cur = parseCurrency(form.get("budget_currency"), existing?.budget_currency || "USD");
    if (!cur.ok) return fail(cur.error, panel);
    const budgetLevel = form.get("budget_level") === "shared" ? "shared" : "campaign";
    const shared = budgetLevel === "shared" || form.get("budget_shared") === "1" ? 1 : 0;
    const status = ALLOWED_STATUSES.includes(form.get("status")) ? form.get("status") : "enabled";
    const sd = parseOptionalDate(form.get("start_date"), "开始");
    if (!sd.ok) return fail(sd.error, panel);
    const ed = parseOptionalDate(form.get("end_date"), "结束");
    if (!ed.ok) return fail(ed.error, panel);
    if (sd.value && ed.value && ed.value < sd.value) return fail("活动结束日期不能早于开始日期。", panel);
    const dup = await oneRow(db, `SELECT id FROM kw_campaigns WHERE ${SCOPE_SQL} AND external_id=?${id ? " AND id<>?" : ""}`, ...selfArgs(owner, scope), externalId, ...(id ? [id] : []));
    if (dup) return fail("同一授权范围内外部活动 ID 已存在。", panel);
    const values = [externalId, raw(form.get("account_id"), 80), raw(form.get("account_name"), 160), name, ctype, budget.value, cur.value, budgetLevel, shared, raw(form.get("bidding_strategy"), 200), status, sd.value, ed.value, raw(form.get("product_scope"), 80) || "single_asin", raw(form.get("source"), 80) || "manual", raw(form.get("source_ref"), 500), raw(form.get("note"), 800)];
    if (existing) {
      await runDb(db, `UPDATE kw_campaigns SET external_id=?,account_id=?,account_name=?,name=?,campaign_type=?,budget_amount=?,budget_currency=?,budget_level=?,budget_shared=?,bidding_strategy=?,status=?,start_date=?,end_date=?,product_scope=?,source=?,source_ref=?,note=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, ...values, id, ...selfArgs(owner, scope));
    } else {
      await runDb(db, `INSERT INTO kw_campaigns(id,external_id,account_id,account_name,name,campaign_type,budget_amount,budget_currency,budget_level,budget_shared,bidding_strategy,status,start_date,end_date,product_scope,source,source_ref,note,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uid(), ...values, ...selfArgs(owner, scope));
    }
    await bumpScopeVersion(db, owner, scope, "campaign_save", `广告活动「${name}」`);
    return ok({...panel, saved:"campaign_saved"});
  }

  if (action === "ad_group_save") {
    const panel = {m5_panel:"ad_data", dtab:"ad_group"};
    const id = trimField(form, "id", 80);
    const existing = id ? await scopedGroup(db, owner, scope, id) : null;
    if (id && !existing) return fail("广告组不存在或不在当前授权范围。", panel);
    const campaignId = trimField(form, "campaign_id", 80);
    const campaign = await scopedCampaign(db, owner, scope, campaignId);
    if (!campaign) return fail("所属广告活动无效。", panel);
    const externalId = raw(form.get("external_id"), 120);
    const name = raw(form.get("name"), 240);
    if (!externalId || !name) return fail("广告组外部 ID 与名称必填。", panel);
    const status = ALLOWED_STATUSES.includes(form.get("status")) ? form.get("status") : "enabled";
    const bid = parseNumberField(form.get("default_bid"), "默认竞价", {min:0});
    if (!bid.ok) return fail(bid.error, panel);
    const cur = parseCurrency(form.get("bid_currency"), existing?.bid_currency || campaign.budget_currency || "USD");
    if (!cur.ok) return fail(cur.error, panel);
    const dup = await oneRow(db, `SELECT id FROM kw_ad_groups WHERE ${SCOPE_SQL} AND campaign_id=? AND external_id=?${id ? " AND id<>?" : ""}`, ...selfArgs(owner, scope), campaignId, externalId, ...(id ? [id] : []));
    if (dup) return fail("同一活动下广告组外部 ID 已存在。", panel);
    if (existing) {
      await runDb(db, `UPDATE kw_ad_groups SET campaign_id=?,external_id=?,name=?,status=?,default_bid=?,bid_currency=?,source=?,source_ref=?,note=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`,
        campaignId, externalId, name, status, bid.value, cur.value, raw(form.get("source"), 80) || "manual", raw(form.get("source_ref"), 500), raw(form.get("note"), 800), id, ...selfArgs(owner, scope));
    } else {
      await runDb(db, `INSERT INTO kw_ad_groups(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,campaign_id,external_id,name,status,default_bid,bid_currency,source,source_ref,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uid(), ...selfArgs(owner, scope), campaignId, externalId, name, status, bid.value, cur.value, raw(form.get("source"), 80) || "manual", raw(form.get("source_ref"), 500), raw(form.get("note"), 800));
    }
    await bumpScopeVersion(db, owner, scope, "ad_group_save", `广告组「${name}」`);
    return ok({...panel, saved:"ad_group_saved"});
  }

  if (action === "group_product_add") {
    const panel = {m5_panel:"ad_data", dtab:"group_product"};
    const groupId = trimField(form, "ad_group_id", 80);
    const group = await scopedGroup(db, owner, scope, groupId);
    if (!group) return fail("广告组不存在或不在当前授权范围。", panel);
    const productAsin = raw(form.get("product_asin"), 12).toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(productAsin)) return fail("商品 ASIN 需为 10 位大写字母/数字。", panel);
    const dup = await oneRow(db, `SELECT id FROM kw_ad_group_products WHERE ${SCOPE_SQL} AND ad_group_id=? AND product_asin=? AND product_sku=?`, ...selfArgs(owner, scope), groupId, productAsin, raw(form.get("product_sku"), 80));
    if (dup) return fail("该广告组已关联此商品，未重复添加。", panel);
    await runDb(db, `INSERT INTO kw_ad_group_products(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,campaign_id,ad_group_id,product_asin,product_sku,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uid(), ...selfArgs(owner, scope), group.campaign_id, groupId, productAsin, raw(form.get("product_sku"), 80), raw(form.get("source"), 80) || "manual");
    await bumpScopeVersion(db, owner, scope, "group_product_add", `广告组关联商品 ${productAsin}`);
    return ok({...panel, saved:"group_product_added"});
  }

  if (action === "target_save") {
    const panel = {m5_panel:"ad_data", dtab:"target"};
    const id = trimField(form, "id", 80);
    const existing = id ? await scopedTarget(db, owner, scope, id) : null;
    if (id && !existing) return fail("投放对象不存在或不在当前授权范围。", panel);
    const groupId = trimField(form, "ad_group_id", 80);
    const group = await scopedGroup(db, owner, scope, groupId);
    if (!group) return fail("所属广告组无效。", panel);
    const campaignId = group.campaign_id;
    const externalId = raw(form.get("external_id"), 120);
    if (!externalId) return fail("投放对象外部 ID 必填。", panel);
    const kind = ALLOWED_TARGET_KINDS.includes(form.get("target_kind")) ? form.get("target_kind") : "keyword";
    const defaultMatch = kind === "keyword" ? "exact" : kind === "product" ? "asin" : kind === "category" ? "category" : "auto";
    const matchType = ALLOWED_MATCH_TYPES.includes(form.get("match_type")) ? form.get("match_type") : defaultMatch;
    if (kind === "keyword" && !["exact","phrase","broad"].includes(matchType)) return fail("关键词投放的匹配方式必须为精准/词组/广泛。", panel);
    const keywordText = raw(form.get("keyword_text"), 180);
    if (kind === "keyword" && !keywordText) return fail("关键词投放必须填写关键词文本。", panel);
    const norm = keywordText ? normalizeKeyword(keywordText) : "";
    let keywordId = trimField(form, "keyword_id", 80);
    if (keywordId) {
      const kw = await scopedKeyword(db, owner, scope, keywordId);
      if (!kw) return fail("关联词库关键词无效。", panel);
    } else if (kind === "keyword" && norm) {
      const matched = await oneRow(db, `SELECT id FROM kw_keywords WHERE ${SCOPE_SQL} AND normalized_key=? AND archived=0`, ...selfArgs(owner, scope), norm);
      if (matched) keywordId = matched.id;
    }
    const bid = parseNumberField(form.get("bid"), "投放竞价", {min:0});
    if (!bid.ok) return fail(bid.error, panel);
    const cur = parseCurrency(form.get("bid_currency"), existing?.bid_currency || group.bid_currency || "USD");
    if (!cur.ok) return fail(cur.error, panel);
    const status = ALLOWED_STATUSES.includes(form.get("status")) ? form.get("status") : "enabled";
    const dup = await oneRow(db, `SELECT id FROM kw_ad_targets WHERE ${SCOPE_SQL} AND ad_group_id=? AND external_id=?${id ? " AND id<>?" : ""}`, ...selfArgs(owner, scope), groupId, externalId, ...(id ? [id] : []));
    if (dup) return fail("同一广告组下投放外部 ID 已存在。", panel);
    const values = [campaignId, groupId, keywordId || "", externalId, kind, keywordText, norm, matchType, bid.value, cur.value, status, raw(form.get("expression"), 500), raw(form.get("source"), 80) || "manual", raw(form.get("source_ref"), 500), raw(form.get("note"), 800)];
    if (existing) {
      await runDb(db, `UPDATE kw_ad_targets SET campaign_id=?,ad_group_id=?,keyword_id=?,external_id=?,target_kind=?,keyword_text=?,normalized_keyword=?,match_type=?,bid=?,bid_currency=?,status=?,expression=?,source=?,source_ref=?,note=?,updated_at=unixepoch() WHERE id=? AND ${SCOPE_SQL}`, ...values, id, ...selfArgs(owner, scope));
    } else {
      await runDb(db, `INSERT INTO kw_ad_targets(id,campaign_id,ad_group_id,keyword_id,external_id,target_kind,keyword_text,normalized_keyword,match_type,bid,bid_currency,status,expression,source,source_ref,note,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uid(), ...values, ...selfArgs(owner, scope));
    }
    await bumpScopeVersion(db, owner, scope, "target_save", `投放对象 ${keywordText || externalId}`);
    return ok({...panel, saved:"target_saved"});
  }

  if (action === "metrics_add") {
    const panel = {m5_panel:"ad_data", dtab:"metrics"};
    const granularity = ALLOWED_GRANULARITIES.includes(form.get("granularity")) ? form.get("granularity") : "";
    if (!granularity) return fail("请选择报表粒度（活动/广告组/投放）。", panel);
    const campaignId = trimField(form, "campaign_id", 80);
    const campaign = await scopedCampaign(db, owner, scope, campaignId);
    if (!campaign) return fail("广告活动无效。", panel);
    let adGroupId = "", targetId = "";
    if (granularity === "ad_group" || granularity === "target") {
      adGroupId = trimField(form, "ad_group_id", 80);
      const group = await scopedGroup(db, owner, scope, adGroupId);
      if (!group || group.campaign_id !== campaignId) return fail("广告组不存在或不属于所选广告活动。", panel);
      if (granularity === "ad_group" && form.get("target_id")) return fail("广告组级指标不应填写投放对象 ID（避免跨层混记）。", panel);
    }
    if (granularity === "target") {
      targetId = trimField(form, "target_id", 80);
      const target = await scopedTarget(db, owner, scope, targetId);
      if (!target || target.ad_group_id !== adGroupId || target.campaign_id !== campaignId) return fail("投放对象不存在或不属于所选活动/广告组。", panel);
    }
    if (granularity === "campaign" && (form.get("ad_group_id") || form.get("target_id"))) return fail("活动级指标不应填写广告组或投放 ID（避免跨层重复）。", panel);
    const statDate = trimField(form, "stat_date", 10);
    if (!isDateStr(statDate)) return fail("统计日期必填且格式有效。", panel);
    const impressions = parseNumberField(form.get("impressions"), "展示量", {min:0, integer:true});
    if (!impressions.ok) return fail(impressions.error, panel);
    const clicks = parseNumberField(form.get("clicks"), "点击量", {min:0, integer:true});
    if (!clicks.ok) return fail(clicks.error, panel);
    const cost = parseNumberField(form.get("cost"), "花费", {min:0});
    if (!cost.ok) return fail(cost.error, panel);
    const orders = parseNumberField(form.get("attributed_orders"), "归因订单", {min:0, integer:true});
    if (!orders.ok) return fail(orders.error, panel);
    const sales = parseNumberField(form.get("ad_sales"), "广告销售额", {min:0});
    if (!sales.ok) return fail(sales.error, panel);
    const anyMetric = [impressions.value, clicks.value, cost.value, orders.value, sales.value].some(v => v !== null && v !== undefined);
    if (!anyMetric) return fail("至少填写一项广告指标（不能整行为空）。", panel);
    const cur = parseCurrency(form.get("currency"), "USD");
    if (!cur.ok) return fail(cur.error, panel);
    const window = raw(form.get("attribution_window"), 20) || "7d";
    const maturity = ["pending","mature","revised"].includes(form.get("maturity")) ? form.get("maturity") : "mature";
    const source = raw(form.get("source"), 80) || "人工录入";
    const sourceRef = raw(form.get("source_ref"), 500);
    const nature = ALLOWED_NATURES.includes(form.get("nature")) ? form.get("nature") : "actual";
    const existing = await oneRow(db, `SELECT * FROM kw_ad_daily_metrics WHERE ${SCOPE_SQL} AND granularity=? AND campaign_id=? AND ad_group_id=? AND target_id=? AND stat_date=? AND attribution_window=? AND source=? AND source_ref=?`,
      ...selfArgs(owner, scope), granularity, campaignId, adGroupId, targetId, statDate, window, source, sourceRef);
    if (existing) {
      await runDb(db, `UPDATE kw_ad_daily_metrics SET impressions=?,clicks=?,cost=?,attributed_orders=?,ad_sales=?,currency=?,maturity=?,nature=? WHERE id=? AND ${SCOPE_SQL}`,
        impressions.value, clicks.value, cost.value, orders.value, sales.value, cur.value, maturity, nature, existing.id, ...selfArgs(owner, scope));
    } else {
      await runDb(db, `INSERT INTO kw_ad_daily_metrics(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,campaign_id,ad_group_id,target_id,granularity,stat_date,impressions,clicks,cost,attributed_orders,ad_sales,currency,attribution_window,maturity,source,source_ref,nature) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uid(), ...selfArgs(owner, scope), campaignId, adGroupId, targetId, granularity, statDate, impressions.value, clicks.value, cost.value, orders.value, sales.value, cur.value, window, maturity, source, sourceRef, nature);
    }
    await bumpScopeVersion(db, owner, scope, "metrics_save", `${granularity === "campaign" ? "活动级" : granularity === "ad_group" ? "广告组级" : "投放级"}指标 ${statDate}`);
    return ok({saved:"metrics_saved"});
  }

  if (action === "placement_add") {
    const panel = {m5_panel:"ad_data", dtab:"placement"};
    const granularity = ALLOWED_GRANULARITIES.includes(form.get("granularity")) ? form.get("granularity") : "";
    if (!granularity) return fail("请选择位置报表粒度。", panel);
    const placement = ALLOWED_PLACEMENTS.includes(form.get("placement")) ? form.get("placement") : "";
    if (!placement) return fail("请选择广告位置类型。", panel);
    const campaignId = trimField(form, "campaign_id", 80);
    const campaign = await scopedCampaign(db, owner, scope, campaignId);
    if (!campaign) return fail("广告活动无效。", panel);
    let adGroupId = "", targetId = "";
    if (granularity === "ad_group" || granularity === "target") {
      adGroupId = trimField(form, "ad_group_id", 80);
      const group = await scopedGroup(db, owner, scope, adGroupId);
      if (!group || group.campaign_id !== campaignId) return fail("广告组不存在或不属于所选活动。", panel);
    }
    if (granularity === "target") {
      targetId = trimField(form, "target_id", 80);
      const target = await scopedTarget(db, owner, scope, targetId);
      if (!target || target.ad_group_id !== adGroupId || target.campaign_id !== campaignId) return fail("投放对象不属于所选活动/广告组。", panel);
    }
    const ps = trimField(form, "period_start", 10), pe = trimField(form, "period_end", 10);
    if (!isDateStr(ps) || !isDateStr(pe) || pe < ps) return fail("位置报表周期日期必填且结束不早于开始。", panel);
    const parseMetric = (name, label, integer = false) => parseNumberField(form.get(name), label, {min:0, integer});
    const imp = parseMetric("impressions", "展示量", true); if (!imp.ok) return fail(imp.error, panel);
    const clk = parseMetric("clicks", "点击量", true); if (!clk.ok) return fail(clk.error, panel);
    const cost = parseMetric("cost", "花费"); if (!cost.ok) return fail(cost.error, panel);
    const ord = parseMetric("attributed_orders", "归因订单", true); if (!ord.ok) return fail(ord.error, panel);
    const sales = parseMetric("ad_sales", "广告销售额"); if (!sales.ok) return fail(sales.error, panel);
    if (![imp.value, clk.value, cost.value, ord.value, sales.value].some(v => v !== null && v !== undefined)) return fail("至少填写一项位置指标。", panel);
    const adj = parseNumberField(form.get("bid_adjustment_pct"), "位置加价比例", {min:0, max:900});
    if (!adj.ok) return fail(adj.error, panel);
    const cur = parseCurrency(form.get("currency"), "USD");
    if (!cur.ok) return fail(cur.error, panel);
    await runDb(db, `INSERT INTO kw_ad_placements(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,campaign_id,ad_group_id,target_id,placement,granularity,period_start,period_end,impressions,clicks,cost,attributed_orders,ad_sales,currency,bid_adjustment_pct,source,source_ref,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uid(), ...selfArgs(owner, scope), campaignId, adGroupId, targetId, placement, granularity, ps, pe, imp.value, clk.value, cost.value, ord.value, sales.value, cur.value, adj.value, raw(form.get("source"), 80) || "人工录入", raw(form.get("source_ref"), 500), raw(form.get("note"), 800));
    await bumpScopeVersion(db, owner, scope, "placement_add", `位置报表 ${granularity}/${placement} ${ps}~${pe}`);
    return ok({saved:"placement_added"});
  }

  if (action === "search_term_add") {
    const panel = {m5_panel:"ad_data", dtab:"search_term"};
    const campaignId = trimField(form, "campaign_id", 80);
    const campaign = await scopedCampaign(db, owner, scope, campaignId);
    if (!campaign) return fail("广告活动无效。", panel);
    const groupId = trimField(form, "ad_group_id", 80);
    const group = await scopedGroup(db, owner, scope, groupId);
    if (!group || group.campaign_id !== campaignId) return fail("广告组不存在或不属于所选活动。", panel);
    const targetId = trimField(form, "target_id", 80);
    const target = await scopedTarget(db, owner, scope, targetId);
    if (!target || target.ad_group_id !== groupId || target.campaign_id !== campaignId) return fail("投放对象不存在或不属于所选活动/广告组。", panel);
    const term = raw(form.get("search_term"), 300);
    const norm = normalizeKeyword(term);
    if (!term || !norm) return fail("搜索词文本必填。", panel);
    const matchType = ALLOWED_MATCH_TYPES.includes(form.get("match_type")) ? form.get("match_type") : "exact";
    const ps = trimField(form, "period_start", 10), pe = trimField(form, "period_end", 10);
    if (!isDateStr(ps) || !isDateStr(pe) || pe < ps) return fail("搜索词报表周期日期必填且结束不早于开始。", panel);
    const parseReq = (name, label, integer = false) => parseNumberField(form.get(name), label, {required:true, min:0, integer});
    const imp = parseReq("impressions", "展示量", true); if (!imp.ok) return fail(imp.error, panel);
    const clk = parseReq("clicks", "点击量", true); if (!clk.ok) return fail(clk.error, panel);
    const cost = parseReq("cost", "花费"); if (!cost.ok) return fail(cost.error, panel);
    const ord = parseReq("attributed_orders", "归因订单", true); if (!ord.ok) return fail(ord.error, panel);
    const sales = parseReq("ad_sales", "广告销售额"); if (!sales.ok) return fail(sales.error, panel);
    const cur = parseCurrency(form.get("currency"), "USD");
    if (!cur.ok) return fail(cur.error, panel);
    const window = raw(form.get("attribution_window"), 20) || "7d";
    const maturity = ["pending","mature","revised"].includes(form.get("maturity")) ? form.get("maturity") : "mature";
    const source = raw(form.get("source"), 80) || "人工录入";
    const sourceRef = raw(form.get("source_ref"), 500);
    const nature = ALLOWED_NATURES.includes(form.get("nature")) ? form.get("nature") : "actual";
    let keywordId = trimField(form, "keyword_id", 80);
    if (keywordId) { if (!(await scopedKeyword(db, owner, scope, keywordId))) return fail("关联关键词无效。", panel); }
    else { const matched = await oneRow(db, `SELECT id FROM kw_keywords WHERE ${SCOPE_SQL} AND normalized_key=? AND archived=0`, ...selfArgs(owner, scope), norm); if (matched) keywordId = matched.id; }
    const existing = await oneRow(db, `SELECT id FROM kw_ad_search_terms WHERE ${SCOPE_SQL} AND campaign_id=? AND ad_group_id=? AND target_id=? AND search_term=? AND period_start=? AND period_end=? AND source=? AND source_ref=?`,
      ...selfArgs(owner, scope), campaignId, groupId, targetId, term, ps, pe, source, sourceRef);
    if (existing) {
      await runDb(db, `UPDATE kw_ad_search_terms SET keyword_id=?,normalized_term=?,match_type=?,impressions=?,clicks=?,cost=?,attributed_orders=?,ad_sales=?,currency=?,attribution_window=?,maturity=?,nature=?,note=? WHERE id=? AND ${SCOPE_SQL}`,
        keywordId, norm, matchType, imp.value, clk.value, cost.value, ord.value, sales.value, cur.value, window, maturity, nature, raw(form.get("note"), 800), existing.id, ...selfArgs(owner, scope));
    } else {
      await runDb(db, `INSERT INTO kw_ad_search_terms(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,campaign_id,ad_group_id,target_id,keyword_id,search_term,normalized_term,match_type,period_start,period_end,impressions,clicks,cost,attributed_orders,ad_sales,currency,attribution_window,maturity,source,source_ref,nature,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uid(), ...selfArgs(owner, scope), campaignId, groupId, targetId, keywordId || "", term, norm, matchType, ps, pe, imp.value, clk.value, cost.value, ord.value, sales.value, cur.value, window, maturity, source, sourceRef, nature, raw(form.get("note"), 800));
    }
    await bumpScopeVersion(db, owner, scope, "search_term_save", `搜索词报表 ${term} ${ps}~${pe}`);
    return ok({...panel, saved:"search_term_added"});
  }

  if (action === "operation_add") {
    const panel = {m5_panel:"ad_data", dtab:"operation"};
    const entityType = ALLOWED_OPERATION_ENTITY.includes(form.get("entity_type")) ? form.get("entity_type") : "";
    if (!entityType) return fail("请选择操作实体类型。", panel);
    const changeType = ALLOWED_OPERATION_CHANGE.includes(form.get("change_type")) ? form.get("change_type") : "";
    if (!changeType) return fail("请选择操作/变化类型。", panel);
    const nature = ALLOWED_OPERATION_NATURE.includes(form.get("nature")) ? form.get("nature") : "actual";
    const observedAt = trimField(form, "observed_at", 10);
    if (!isDateStr(observedAt)) return fail("观察/发生日期必填且格式有效。", panel);
    const effectiveAt = parseOptionalDate(form.get("effective_at"), "生效");
    if (!effectiveAt.ok) return fail(effectiveAt.error, panel);
    const keywordId = trimField(form, "keyword_id", 80);
    if (keywordId && !(await scopedKeyword(db, owner, scope, keywordId))) return fail("关联关键词无效。", panel);
    const campaignId = trimField(form, "campaign_id", 80);
    if (campaignId && !(await scopedCampaign(db, owner, scope, campaignId))) return fail("关联广告活动无效。", panel);
    const targetId = trimField(form, "target_id", 80);
    if (targetId && !(await scopedTarget(db, owner, scope, targetId))) return fail("关联投放对象无效。", panel);
    const planId = trimField(form, "plan_id", 80);
    if (planId && !(await oneRow(db, `SELECT id FROM kw_promo_plans WHERE id=? AND ${SCOPE_SQL}`, planId, ...selfArgs(owner, scope)))) return fail("关联推广方案无效。", panel);
    const oldValue = raw(form.get("old_value"), 300), newValue = raw(form.get("new_value"), 300);
    if (!oldValue && !newValue) return fail("请填写变更前/变更后至少一项。", panel);
    await runDb(db, `INSERT INTO kw_operations(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword_id,campaign_id,target_id,entity_type,entity_label,change_type,nature,old_value,new_value,effective_at,observed_at,reason,evidence,source,task_id,plan_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uid(), ...selfArgs(owner, scope), keywordId, campaignId, targetId, entityType, raw(form.get("entity_label"), 240), changeType, nature, oldValue, newValue, effectiveAt.value, observedAt, raw(form.get("reason"), 800), raw(form.get("evidence"), 1000), raw(form.get("source"), 120) || "人工核实", raw(form.get("task_id"), 80), planId);
    await bumpScopeVersion(db, owner, scope, "operation_add", `${entityType} ${changeType} (${nature}) ${observedAt}`);
    return ok({...(keywordId ? {m5_panel:"keyword", id:keywordId, ktab:"ops"} : {}), saved:"operation_added"});
  }

  return null;
}