import {icMcpOpen} from "./integration_core.mjs";

export const SIF_ENDPOINT = "https://mcp.sif.com/mcp";

// Accept a bare endpoint + key or a pasted quick-integration URL. Never persist
// or send a credential in a query string. Only the vendor endpoint is allowed.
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
export async function openSifCatalog(config) {
  const c = sifTransportConfig(config);
  const mcp = await icMcpOpen(c.address, c.key, 18000, c.header_name, "2025-06-18");
  const defs = await mcp.listTools();
  // Avoid any untrusted server output accidentally echoing the credential.
  const secret = config.key;
  const redact = s => typeof s === "string" ? s.split(secret).join("[redacted]") : s;
  const safeDefs = JSON.parse(JSON.stringify(defs, (_k,v) => redact(v)));
  return {mcp, defs:safeDefs};
}
export function sifError(error) {
  return ({auth:"认证失败（401/403）",timeout:"请求超时",network:"网络连接失败",http:"服务端 HTTP 错误",protocol:"MCP 协议校验失败",rpc:"JSON-RPC 响应错误",pages:"工具分页不完整",size:"响应超过安全限制",response:"无有效响应"})[error?.message] || "连接或工具目录验证失败";
}
