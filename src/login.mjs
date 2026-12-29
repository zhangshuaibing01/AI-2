import {theme,symbol} from './design.mjs'

const icon=d=>`<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const lock=icon('<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2"/>')
const eye=icon('<path d="M2 12Q12-4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M3 3l18 18"/>')
const shield=icon('<path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5Z M8.5 12l2.5 2.5 5-5"/>')
const arrow=icon('<path d="M4 12h16m-6-6 6 6-6 6"/>')

// Fixed composition, no remote images, fonts, tracking or operational data.
const sea=`<svg class="sea" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#08283b"/><stop offset=".36" stop-color="#15566a"/><stop offset=".54" stop-color="#6eb8b2"/><stop offset=".69" stop-color="#ffe4b3"/></linearGradient>
<radialGradient id="halo"><stop stop-color="#fff3c4" stop-opacity=".92"/><stop offset="1" stop-color="#ffc481" stop-opacity="0"/></radialGradient>
<linearGradient id="water" x2=".13" y2="1"><stop stop-color="#83c5ba"/><stop offset=".31" stop-color="#237c83"/><stop offset=".73" stop-color="#0d485f"/><stop offset="1" stop-color="#0a3044"/></linearGradient>
<linearGradient id="glow" x2="0" y2="1"><stop stop-color="#ffebb2"/><stop offset="1" stop-color="#fee1ad" stop-opacity="0"/></linearGradient>
<filter id="paper"><feTurbulence baseFrequency=".62" numOctaves="3" stitchTiles="stitch"/></filter>
<path id="bird" d="M0 0q9-3 16 6 5-11 18-12-11 4-17 16Q9 1 0 0"/>
</defs>
<path fill="url(#sky)" d="M0 0h800v1000H0z"/>
<ellipse cx="550" cy="628" rx="355" ry="310" fill="url(#halo)"/>
<circle cx="550" cy="597" r="65" fill="#fff4cc"/>
<g fill="#fff3d2" opacity=".36"><path d="M620 536l184-11v6zM35 553l260 9-221-3zM363 600l340-10-258 13zM598 566l226-13v6z"/></g>
<g fill="#1a5362"><use href="#bird" transform="translate(366 493) scale(.85)"/><use href="#bird" transform="translate(418 472) scale(.55)"/><use href="#bird" transform="translate(434 513) scale(.45)"/></g>
<path fill="#6ba3a1" d="M0 630q84-48 131-26l66-13 103 32 46-7 66 20 32-6 87 23 90-22 111-30 68 17v62H0z"/>
<path fill="#478990" d="M0 564l62 13 61 28 69 6 62 19 20-2 109 28 52 8 127-4 137-38 71-34 30-2v99H0z"/>
<path fill="#226473" d="M0 606l113 23 32 12 50 4 74 17 80 8H0zM800 613l-41 7-60 24-44 5-59 14-79 6h283z"/>
<path fill="url(#water)" d="M0 668h800v332H0z"/>
<path fill="#103e53" d="M0 636l85 14 40 12 108 12-233 5zM800 643l-65 16-67 10 132 4z"/>
<g fill="#ddfff0">${Array.from({length:115},(_,i)=>`<rect x="${(i*313)%811-55}" y="${671+(i*47)%319}" width="${8+i*19%114}" height="${.6+i%4*.38}" opacity="${.08+i%5*.04}"/>`).join('')}</g>
<g fill="url(#glow)">${Array.from({length:39},(_,i)=>`<path d="M${480+(i*31)%57} ${669+i*4}h${37+i*37%88}l-14 2h-52z" opacity="${1-i/40}"/>`).join('')}</g>
<path d="M-12 805Q168 754 306 759L490 753Q169 778-12 850" fill="#a0dfcf" opacity=".37"/>
<path d="M-12 837Q152 769 402 763M-10 788Q179 751 337 755" fill="none" stroke="#d3efe1" stroke-width="2" opacity=".54"/>
<g transform="translate(307 688)"><path fill="#0a374b" d="M0 47h178l10-8h35l-27 29H23L9 62Z"/>
<path fill="#ed9770" d="M21 65h179l-4 4H27z"/><path d="M12 46V13h38v33M19 12V5h24v7" fill="#f2e7c7"/><path d="M8 12h46v6H8zM17 22h24v4H17zM18 32h18v14H18z" fill="#195266"/><path d="M28 6v-20m-7 9h15M11 11V0" stroke="#133e50" stroke-width="2"/>
${Array.from({length:14},(_,i)=>`<rect x="${53+26*(i%5)}" y="${34-13*Math.floor(i/5)}" width="25" height="12" fill="${['#d67253','#0d485a','#f0ba78','#286771','#194051'][i*3%5]}"/>`).join('')}
<path d="M-23 69q17-7 52 0l88 1 78-3 29-6-14 8-69 4H31Z" fill="#e0f5dd"/></g>
<path fill="#fff" filter="url(#paper)" opacity=".06" d="M0 0h800v1000H0z"/>
</svg>`
const style=theme+`
body{background:#fcfdfd}
main{display:grid;grid-template-columns:52% 48%;min-height:100vh;min-height:100svh}
aside{position:relative;isolation:isolate;overflow:hidden;background:#0c3b4b;color:white;padding:clamp(36px,5vw,90px)}
.sea{position:absolute;inset:0;width:100%;height:100%;z-index:-2}
.brand{display:flex;align-items:center;gap:12px;font:bold 30px/1 system-ui;letter-spacing:-1px}
.copy{position:absolute;top:26%;left:10%;right:4%}
.copy h2{font-size:clamp(30px,3.14vw,64px);letter-spacing:.03em;line-height:1.3;margin:0 0 16px;font-weight:650}
.copy p{font-size:clamp(15px,1.2vw,21px);color:#e5f6f4;margin:0;letter-spacing:.04em}
section{display:grid;align-items:center;justify-items:center;padding:64px 9%;position:relative}
form{width:min(100%,400px);min-width:0}
h1{font-size:clamp(32px,2.5vw,42px);letter-spacing:.02em;line-height:1.35;margin:0;font-weight:680}
p{margin:10px 0 0;color:var(--muted)}
.login-caption{display:flex;align-items:center;gap:4px;margin:26px 0 4px}
.login-caption label{margin:0}
.login-caption button{color:#086b63;min-width:36px;height:40px}
.login-caption button:last-child{margin-left:auto;min-width:48px}
#login-guide{width:min(420px,92vw);border:1px solid var(--line);border-radius:14px;padding:22px;color:var(--ink)}
#login-guide::backdrop{background:#10273966}
#login-guide button{margin-left:auto;color:#086b63}
#login-guide h2{margin:0;font-size:20px}
label{font-weight:600;display:block;margin:38px 0 9px;font-size:15px}
.field,button,.note{display:flex;align-items:center}
.field{height:56px;border-radius:var(--radius);border:1px solid var(--line);background:white;padding-left:16px;gap:12px;color:var(--muted)}
.field:focus-within{border-color:var(--accent);box-shadow:0 0 0 4px #08766e18}
.field:has([aria-invalid=true]){border-color:var(--danger)}
input{border:0;color:var(--ink);min-width:0;flex:1;outline:none!important;background:none;padding:0;height:46px}
input::placeholder{color:#687985}
button{border:0;justify-content:center;background:transparent;min-width:48px;height:48px;cursor:pointer;color:inherit;border-radius:8px}
button[hidden],.slash{display:none}
button[aria-pressed=true] .slash{display:block}
button:focus-visible{outline-offset:-4px}
button:hover{color:var(--accent)}
.enter{height:54px;width:100%;margin-top:26px;border-radius:var(--radius);background:var(--accent);color:white;font-weight:600;gap:12px;transition:background .16s}
.enter:hover{background:var(--hover);color:white}
.enter:focus-visible{outline-color:white}
.enter:disabled{opacity:.75;cursor:wait}
.note{margin:24px 0 0;justify-content:center;font-size:14px;gap:7px;color:var(--muted)}
.note svg{width:17px;color:var(--accent)}
footer{position:absolute;bottom:28px;color:var(--muted);font-size:13px;letter-spacing:.04em}
[role=alert],#caps{font-size:14px;color:var(--danger);margin-top:8px}
#caps{color:#8b5006}
@media(max-aspect-ratio:1/1){aside{padding:36px 7%}.copy{left:7%}.copy p{max-width:18em}}
@media(min-aspect-ratio:19/10){aside:before{content:"";position:absolute;inset:0;background:linear-gradient(#062837aa,transparent 70%);z-index:-1}.copy{top:30%}}
@media(max-width:800px){
main{grid-template-columns:100%;grid-template-rows:clamp(148px,29svh,260px) 1fr}
aside{padding:24px 7%}.brand{font-size:23px;gap:8px}.brand svg{width:28px;height:28px}
.copy{top:66px;left:7%}.copy h2{font-size:21px}.copy p{display:none}
.sea{height:auto;top:auto;bottom:-24vw}
aside:before{content:"";position:absolute;inset:0;background:linear-gradient(110deg,#042b3dce 0%,#07374877 40%,transparent 80%);z-index:-1}
section{padding:38px 7% 74px;align-items:start}form{width:min(100%,430px)}h1{font-size:29px}label{margin-top:26px}footer{bottom:16px}
}
@media(max-width:800px) and (max-height:600px){main{grid-template-rows:80px auto}.copy{left:auto;top:26px;right:7%}.copy h2{font-size:16px}aside:before{background:#082e42aa}section{padding-top:23px}}
`
const script=`
const field=document.getElementById("password"),toggle=document.getElementById("toggle"),caps=document.getElementById("caps"),submit=document.querySelector(".enter")
toggle.hidden=false
toggle.onclick=()=>{
 const show=field.type==="password"
 field.type=show?"text":"password"
 toggle.setAttribute("aria-pressed",String(show))
 toggle.setAttribute("aria-label",show?"隐藏密码":"显示密码")
}
field.onkeyup=field.onkeydown=event=>{caps.hidden=!event.getModifierState("CapsLock")}
field.onblur=()=>{caps.hidden=true}
field.oninput=()=>{
 field.removeAttribute("aria-invalid")
 document.getElementById("error").hidden=true
}
field.form.onsubmit=()=>{field.type="password";submit.disabled=true;submit.querySelector("span").textContent="正在登录…"}
window.onpageshow=()=>{submit.disabled=false;submit.querySelector("span").textContent="登录工作台"}
`
export function login(reply,status=200){
 const message=({400:'密码长度应为 12 至 200 个字符。',401:'密码不正确，请重新输入。',429:'尝试次数过多，请在 15 分钟后重试。',503:'暂时无法登录，请稍后重试。'})[status]||''
 const nonce=crypto.randomUUID()
 const r=reply(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>登录 · AI-2 智能运营管理平台</title><style>${style}</style></head>
<body><main><aside>${sea}<div class="brand">${symbol}AI-2</div><div class="copy"><h2>亚马逊运营工作台</h2><p>从市场洞察到商品诊断，跟进每一项运营任务。</p></div></aside>
<section><form method="post" action="/login"><h1>欢迎回来</h1><p>登录 AI-2，继续管理你的商品。</p>
<div class="login-caption"><label for="password">管理员密码</label><button type="button" aria-label="查看管理员密码规则" popovertarget="login-guide">？</button><button type="button" popovertarget="login-guide">帮助</button></div>
<div id="login-guide" popover><h2>登录帮助</h2><p>登录用于保护店铺数据，仅已授权管理员可进入工作台。</p><p>数据来源 · AI-2 管理员账号和登录验证记录。</p><p>管理员密码需为 12 至 200 个字符。请核对大小写，使用已设置的密码。尝试次数过多时请等待 15 分钟再试。</p><button type="button" popovertarget="login-guide" popovertargetaction="hide">关闭</button></div>
<div class="field">${lock}<input id="password" name="password" type="password" autocomplete="current-password" placeholder="请输入密码" minlength="12" maxlength="200" required aria-describedby="error caps" ${message?'aria-invalid="true"':''}><button type="button" id="toggle" hidden aria-label="显示密码" aria-pressed="false">${eye}</button></div>
<div id="caps" role="status" hidden>大写锁定已开启</div><div role="alert" id="error" ${message?'':'hidden'}>${message}</div>
<button class="enter" type="submit"><span>登录工作台</span>${arrow}</button>
<div class="note">${shield}仅限授权人员访问</div></form>
<footer>AI-2　·　V2.1</footer></section></main><script nonce="${nonce}">${script}</script></body></html>`,status)
 r.headers.set('Content-Security-Policy',r.headers.get('Content-Security-Policy')+`; script-src 'nonce-${nonce}'`)
 return r
}
