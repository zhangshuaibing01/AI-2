const home = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI-2 智能运营管理平台</title>
<style>
* { box-sizing: border-box }
body { margin: 0; background: #f4f6f4; color: #182e29; font-family: Inter, system-ui, sans-serif }
header, main { max-width: 68rem; margin: auto; padding: 1.5rem clamp(1.4rem, 6vw, 5rem) }
header { border-bottom: 1px solid #c8d4ce; font-weight: 700 }
main { padding-top: clamp(5rem, 16vh, 11rem) }
h1 { font-size: clamp(2.4rem, 7vw, 5rem); line-height: 1.18; margin: 1rem 0 }
p { line-height: 1.75 }
.status { margin-top: 3rem; border-left: 3px solid #387a62; padding-left: 1rem }
</style>
<header>AI-2</header>
<main>
<p>Amazon 跨境电商运营</p>
<h1>AI-2 智能运营管理平台</h1>
<div class="status"><strong>首页已上线</strong><p><a href="/login">管理员登录</a></p></div>
</main>
</html>`;

const cookieName = "__Host-ai2_session";
const encode = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,"0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(await crypto.subtle.digest("SHA-256", encode.encode(value)));

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", encode.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name:"PBKDF2", hash:"SHA-256", iterations:100000, salt:encode.encode(salt)}, key, 256));
}

function page(title, body) {
  return home.slice(0, home.indexOf("<main>")).replace("</style>", "input,button{font:inherit;padding:.65rem;margin:.5rem 0 1rem}label{display:block}button{cursor:pointer}</style>") +
    "<main><h1>" + title + "</h1>" + body + "</main></html>";
}

function reply(body, status=200, headers={}) {
  return new Response(body,{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
    "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    "Referrer-Policy":"same-origin","X-Content-Type-Options":"nosniff",...headers}});
}
const redirect = (location, headers={}) => reply(null,303,{Location:location,...headers});
const cookie = (token,age) => cookieName+"="+token+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+age;

async function handle(request, db) {
  const url = new URL(request.url);
  const path = url.pathname;
  const get = request.method==="GET" || request.method==="HEAD";
  if (get && path==="/") return reply(home);
  if (!["/login","/activate","/workspace","/api/session","/logout"].includes(path)) return reply("页面不存在",404);
  const stmt = (sql,...args) => db.prepare(sql).bind(...args);
  if (get && ["/login","/activate"].includes(path)) {
    const activate = path==="/activate";
    const fields = (activate ? '<label>一次性激活码<input required name="code" autocomplete="off"></label>' : "") +
      '<label>管理员密码<input type="password" required name="password" maxlength="200" autocomplete="'+(activate?'new-password" minlength="12':'current-password')+'"></label>';
    return reply(page(activate?"激活管理员":"管理员登录",'<form method="post">'+fields+'<button>'+ (activate?"设置密码并登录":"登录")+'</button></form>'+(activate?"":"<a href=/activate>首次设置管理员密码</a>")));
  }
  const match = (request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-ai2_session=([a-f0-9]{64})(?:;|$)/);
  const tokenHash = match && await digest(match[1]);
  if (get && ["/workspace","/api/session"].includes(path)) {
    const session = tokenHash && await stmt("SELECT admin_id FROM sessions WHERE token_hash=? AND expires>unixepoch()",tokenHash).first();
    if (path==="/api/session") return reply(JSON.stringify({authenticated:!!session}),session?200:401,{"Content-Type":"application/json"});
    if (!session) return redirect("/login");
    return reply(page("运营工作台",'<p>已登录为管理员。运营业务模块待建设。</p><form method="post" action="/logout"><button>退出登录</button></form>'));
  }
  if (request.method!=="POST" || !["/login","/activate","/logout"].includes(path)) return reply("请求方法不支持",405);
  if (request.headers.get("Origin")!==url.origin) return reply("请求来源无效",403);
  if (path==="/logout") {
    if (tokenHash) await stmt("DELETE FROM sessions WHERE token_hash=?",tokenHash).run();
    return redirect("/login",{"Set-Cookie":cookie("",0)});
  }
  const ip = await digest(request.headers.get("CF-Connecting-IP")||"local");
  await db.batch([stmt("DELETE FROM login_limits WHERE until_time<=unixepoch()"),stmt("DELETE FROM sessions WHERE expires<=unixepoch()")]);
  const limit = await stmt("INSERT INTO login_limits VALUES(?,1,unixepoch()+900) ON CONFLICT(ip_hash) DO UPDATE SET attempts=attempts+1 RETURNING attempts",ip).first();
  if (limit.attempts>12) return reply("尝试次数过多，请在 15 分钟后重试。",429);
  if (!(request.headers.get("content-type")||"").startsWith("application/x-www-form-urlencoded")) return reply("表单格式无效",415);
  const form = new URLSearchParams(await request.text());
  const password = form.get("password")||"";
  if (password.length<12 || password.length>200) return reply("请输入 12 至 200 个字符的密码。",400);
  if (path==="/activate") {
    const salt = random();
    const result = await stmt("UPDATE admin SET salt=?, verifier=?, setup_hash=NULL, setup_until=NULL WHERE id=1 AND verifier IS NULL AND setup_hash=? AND setup_until>unixepoch()",salt,await passwordHash(password,salt),await digest(form.get("code")||"")).run();
    if (!result.meta.changes) return reply("激活码无效或已过期。",403);
  } else {
    const admin = await stmt("SELECT salt,verifier FROM admin WHERE id=1").first();
    if (!admin?.verifier || await passwordHash(password,admin.salt)!==admin.verifier) return reply("登录失败，请检查密码。",401);
  }
  const token = random();
  await stmt("INSERT INTO sessions VALUES(?,1,unixepoch()+28800)",await digest(token)).run();
  return redirect("/workspace",{"Set-Cookie":cookie(token,28800)});
}

export default {
  async fetch(request,env) {
    try {
      const response=await handle(request,env.DB);
      return request.method==="HEAD" ? new Response(null,response) : response;
    } catch {
      return reply("服务暂时不可用，请稍后重试。",503);
    }
  }
};
