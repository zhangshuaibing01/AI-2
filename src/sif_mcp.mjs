export const SIF_ENDPOINT = "https://mcp.sif.com/mcp";
export function normalizeSifConfig(rawAddress, rawKey) {
  const address = String(rawAddress || SIF_ENDPOINT).trim();
  const key = String(rawKey || "").trim();
  let url;
  try { url = new URL(address); } catch { throw Error("请输入有效的 SIF MCP 地址。"); }
  if (url.origin !== "https://mcp.sif.com" || url.pathname !== "/mcp" || url.username || url.password || url.hash) throw Error("SIF MCP 地址必须为 https://mcp.sif.com/mcp。");
  const params = [...url.searchParams.keys()];
  if (params.some(name => name !== "secret-key") || url.searchParams.getAll("secret-key").length > 1) throw Error("SIF 快速集成 URL 仅允许一个 secret-key 参数。");
  const queryKey = url.searchParams.get("secret-key") || "";
  if (queryKey && key && queryKey !== key) throw Error("URL 中的密钥与单独填写的密钥不一致。");
  const secret = key || queryKey;
  if (!/^sifmcp[^\s\x00-\x1f\x7f]+$/.test(secret) || secret.length > 2048) throw Error("请输入完整的 SIF 密钥（以 sifmcp 开头）。");
  return {address:SIF_ENDPOINT, key:secret};
}
export function sifTransportConfig(config) {
  const c = normalizeSifConfig(config.address, config.key);
  return {address:c.address,key:"Bearer " + c.key,header_name:"Authorization"};
}
