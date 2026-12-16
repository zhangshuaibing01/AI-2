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

const modules = [
  [
    "workspace",
    "运营工作台",
    []
  ],
  [
    "products",
    "产品运营中心",
    [
      [
        "overview",
        "运营总览"
      ],
      [
        "plan",
        "运营节奏与计划"
      ],
      [
        "market",
        "市场与竞品"
      ],
      [
        "keywords-ads",
        "关键词与广告"
      ],
      [
        "price-profit",
        "价格与利润"
      ],
      [
        "inventory",
        "库存与货件"
      ],
      [
        "records",
        "运营记录"
      ],
      [
        "tasks",
        "关联任务"
      ]
    ]
  ],
  [
    "tasks",
    "任务与巡检中心",
    [
      [
        "queue",
        "执行队列"
      ],
      [
        "config",
        "任务配置"
      ],
      [
        "inspection",
        "巡检配置"
      ],
      [
        "strategy",
        "AI处理策略"
      ],
      [
        "exceptions",
        "异常处理"
      ],
      [
        "history",
        "执行记录"
      ]
    ]
  ],
  [
    "knowledge",
    "运营知识库",
    [
      [
        "manage",
        "知识管理"
      ],
      [
        "rules",
        "规则管理"
      ],
      [
        "organize",
        "AI知识整理"
      ],
      [
        "review",
        "审核与版本"
      ],
      [
        "history",
        "调用记录"
      ]
    ]
  ],
  [
    "ai",
    "AI 智能中心",
    [
      [
        "connections",
        "AI接入管理"
      ],
      [
        "capabilities",
        "AI能力配置"
      ],
      [
        "strategy",
        "调用策略"
      ],
      [
        "history",
        "调用记录"
      ]
    ]
  ],
  [
    "integrations",
    "软件对接中心",
    [
      [
        "connections",
        "软件接入"
      ],
      [
        "stores",
        "客户与店铺"
      ],
      [
        "mapping",
        "数据能力与映射"
      ],
      [
        "permissions",
        "接口权限"
      ],
      [
        "history",
        "测试与运行记录"
      ]
    ]
  ]
];
const views = new Map();
for (const [module,title,tabs] of modules) {
  views.set("/"+module,{module,title,tabs,active:tabs[0]});
  for (const active of tabs) views.set("/"+module+"/"+active[0],{module,title,tabs,active});
}
const shellStyle = `
*{box-sizing:border-box}body{margin:0;display:grid;grid-template-columns:232px minmax(0,1fr);min-height:100vh;background:#f3f5f9;color:#1c293d;font:16px/1.55 Inter,system-ui,sans-serif}aside{background:#192538;color:white;padding:28px 16px;display:flex;flex-direction:column}aside strong{font-size:28px;padding:0 14px 25px}nav a{display:block;text-decoration:none;padding:11px 14px;border-radius:6px}aside a{color:#dae3ef}aside a:hover,aside [aria-current]{background:#304a75;color:white}footer{margin-top:auto;padding:24px 14px 0;color:#ccd7e6}button{font:inherit;color:white;background:transparent;border:1px solid #718198;border-radius:6px;padding:5px 12px;margin-top:8px;cursor:pointer}main{min-width:0}header,section,details,.tabs{background:white;border:1px solid #e0e6ee}header{padding:19px 26px;color:#465872}article{padding:26px}h1{font-size:32px;margin:6px 0 24px}h2{font-size:20px;margin:0}section,details{padding:24px;border-radius:10px;margin-bottom:16px}p{color:#506178;margin-bottom:0}summary{cursor:pointer}.tabs{display:flex;overflow:auto;gap:4px;padding:6px;border-radius:9px;margin-bottom:16px}.tabs a{color:#374963;white-space:nowrap}.tabs [aria-current]{color:#214daf;background:#eaf0ff}a:focus-visible,button:focus-visible{outline:3px solid #5286dd}@media(max-width:720px){body{display:block}aside{padding:12px}aside strong{padding:0 8px 8px;font-size:20px}aside nav{display:flex;overflow:auto;white-space:nowrap}footer{display:flex;align-items:center;gap:16px;padding:10px 8px 0}button{margin:0}article,header{padding:16px}h1{font-size:26px}}
`;
function application(view) {
  const {module, title, tabs, active} = view;
  const section = active?.[1] || title;
  const link = (href,label,current) => `<a href="${href}"${current?' aria-current="page"':""}>${label}</a>`;
  const menu = modules.map(([id,label])=>link("/"+id,label,id===module)).join("");
  const tabBar = tabs.length ? `<nav class="tabs" aria-label="${title}页签">${tabs.map(([id,label])=>link("/"+module+"/"+id,label,id===active[0])).join("")}</nav>` : "";
  const products = module==="products";
  const content = `<section><h2>${section}</h2><p>${products?"尚未接入产品。":"此项业务功能待建设。"}${products && active[0]==="tasks"?' <a href="/tasks">打开任务与巡检中心</a>':""}</p></section>`;
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${section} · AI-2</title><style>${shellStyle}</style>
  <aside><strong>AI-2</strong><nav aria-label="主导航">${menu}</nav><footer>管理员<form method="post" action="/logout"><button>退出登录</button></form></footer></aside>
  <main><header>${title}${tabs.length?"　/　"+section:""}</header><article><h1>${title}</h1>
  ${products?'<details open><summary>产品目录</summary><p>尚未选择客户、店铺或产品。</p></details>':""}${tabBar}${tabs.length?content:'<section><h2>工作台状态</h2><p>已登录为管理员。运营业务模块待建设。</p></section>'}</article></main></html>`;
}

async function handle(request, db) {
  const url = new URL(request.url);
  const path = url.pathname;
  const get = request.method==="GET" || request.method==="HEAD";
  if (get && path==="/") return reply(home);
  if (!views.has(path) && !["/login","/activate","/workspace","/api/session","/logout"].includes(path)) return reply("页面不存在",404);
  const stmt = (sql,...args) => db.prepare(sql).bind(...args);
  if (get && ["/login","/activate"].includes(path)) {
    const activate = path==="/activate";
    const fields = (activate ? '<label>一次性激活码<input required name="code" autocomplete="off"></label>' : "") +
      '<label>管理员密码<input type="password" required name="password" maxlength="200" autocomplete="'+(activate?'new-password" minlength="12':'current-password')+'"></label>';
    return reply(page(activate?"激活管理员":"管理员登录",'<form method="post">'+fields+'<button>'+ (activate?"设置密码并登录":"登录")+'</button></form>'+(activate?"":"<a href=/activate>首次设置管理员密码</a>")));
  }
  const match = (request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-ai2_session=([a-f0-9]{64})(?:;|$)/);
  const tokenHash = match && await digest(match[1]);
  if (get && (views.has(path) || path==="/api/session")) {
    const session = tokenHash && await stmt("SELECT admin_id FROM sessions WHERE token_hash=? AND expires>unixepoch()",tokenHash).first();
    if (path==="/api/session") return reply(JSON.stringify({authenticated:!!session}),session?200:401,{"Content-Type":"application/json"});
    if (!session) return redirect(path==="/workspace" ? "/login" : "/login?next="+encodeURIComponent(path));
    return reply(application(views.get(path)));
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
  const next = url.searchParams.get("next");
  return redirect(views.has(next) ? next : "/workspace",{"Set-Cookie":cookie(token,28800)});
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
