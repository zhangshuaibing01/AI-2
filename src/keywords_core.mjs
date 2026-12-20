export const SCOPE_SQL = "owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?";
export function scopeArgs(owner, scope) {
  return [owner, scope.connectionName || "", scope.customerId, scope.storeId, scope.marketplaceId || "ATVPDKIKX0DER", scope.asin, scope.sku];
}
export const selfArgs = scopeArgs;
export async function allRows(db, sql, ...args) {
  return (await db.prepare(sql).bind(...args).all()).results || [];
}
export function normalizeKeyword(value) {
  return String(value || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9\u4e00-\u9fff\s-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
}
export function isDateStr(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const dt = new Date(String(value) + "T00:00:00Z");
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === value;
}
