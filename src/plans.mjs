const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function parameters(owner, scope) {
  if (!Number.isInteger(owner) || !scope || ![scope.connectionName, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku].every(value => typeof value === "string" && value.trim())) {
    throw new Error("商品身份不完整，无法保存计划。");
  }
  return [owner, scope.connectionName, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku];
}

// Caller must resolve this scope from the currently authorized product on every request.
export async function listPlanDrafts(db, owner, scope) {
  const rows = await db.prepare(`SELECT id,title,goal,start_day,end_day,assumptions,updated_at FROM plan_drafts
    WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?
    ORDER BY updated_at DESC,id LIMIT 50`).bind(...parameters(owner, scope)).all();
  return rows.results;
}

export async function savePlanDraft(db, owner, scope, form) {
  const identity = parameters(owner, scope);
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
    (id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,title,goal,start_day,end_day,assumptions)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,goal=excluded.goal,start_day=excluded.start_day,
      end_day=excluded.end_day,assumptions=excluded.assumptions,updated_at=unixepoch()
    WHERE owner_id=excluded.owner_id AND connection_name=excluded.connection_name AND customer_id=excluded.customer_id
      AND store_id=excluded.store_id AND marketplace_id=excluded.marketplace_id AND asin=excluded.asin AND sku=excluded.sku`)
    .bind(id, ...identity, title, goal, start, end, assumptions).run();
  if (!result.meta.changes) throw new Error("计划草稿不在当前授权范围。");
}
