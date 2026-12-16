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
<div class="status"><strong>首页已上线</strong><p>当前正在建设公共基础。下一阶段将开放管理员登录和运营工作台。</p></div>
</main>
</html>`;

export default {
  fetch(request) {
    if (new URL(request.url).pathname !== "/") {
      return new Response("Not found", { status: 404 });
    }
    if (!["GET", "HEAD"].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    return new Response(request.method === "HEAD" ? null : home, {
      headers: { "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff" }
    });
  }
};
