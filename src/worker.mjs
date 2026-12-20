import {landing,desk} from "./workbench.mjs";
import {scopeSql} from "./p02_diagnosis.mjs";
import {handleChatgptBridge} from "./chatgpt_bridge.mjs";
import {loadPeriodTraffic,refreshPeriodTraffic} from "./p02_period_traffic.mjs";
import {refreshAdCampaigns} from "./p02_ad_campaigns.mjs";
import {refreshMcpProfile} from "./profile_mcp.mjs";
import {refreshKeywordRanks} from "./p02_keyword_ranks.mjs";
import {selectedAdmission,dailyDates,perfWindows,loadP02DailySales,refreshP02DailySales,refreshP02Conversion} from "./p02_diagnosis.mjs";
import {parentMarketScope,refreshCompetitors} from "./p04_competitors.mjs";
import {parentKeywordScope,loadParentKeywords,handleParentKeywordAction} from "./p05_parent_keywords.mjs";
import {settings,manage} from "./manage.mjs";
const cookieName = "__Host-ai2_session";
const encode = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,"0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(await crypto.subtle.digest("SHA-256", encode.encode(value)));
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", encode.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name:"PBKDF2", hash:"SHA-256", iterations:100000, salt:encode.encode(salt)}, key, 256));
}
function reply(body, status=200, headers={}) {
  return new Response(body,{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store",
    "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    "Referrer-Policy":"same-origin","X-Content-Type-Options":"nosniff",...headers}});
}
const redirect = (location, headers={}) => reply(null,303,{Location:location,...headers});
const cookie = (token,age) => cookieName+"="+token+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age="+age;
export default {
 async fetch(request,env,ctx){
 try {
      if(new URL(request.url).pathname==="/api/internal/chatgpt-mcp")return await handleChatgptBridge(request,env,ctx,{selectedAdmission,dailyDates,perfWindows,loadP02DailySales,refreshP02DailySales,refreshP02Conversion,refreshAdCampaigns,refreshMcpProfile,refreshPeriodTraffic,loadPeriodTraffic,parentMarketScope,refreshCompetitors,parentKeywordScope,loadParentKeywords,handleParentKeywordAction,refreshKeywordRanks});
 const db=env.DB,url=new URL(request.url),path=url.pathname,get=['GET','HEAD'].includes(request.method)
 const stmt=(sql,...args)=>db.prepare(sql).bind(...args)
 if(get&&path==='/')return reply(landing)
 if(!['/login','/logout','/workspace','/api/session','/manage'].includes(path))return reply("页面不存在",404)
 if(!get&&(request.method!=="POST"||request.headers.get("Origin")!==url.origin))return reply("请求无效",403)
 if(get&&path==='/login')return reply(landing.slice(0,landing.indexOf('<main'))+'<main style="max-width:530px;margin:12vh auto"><section><h1>AI-2 · 运营工作台</h1><form method="post"><label>管理员密码<br><input type="password" required name="password" maxlength="200" autocomplete="current-password"></label> <button>登录</button></form></section></main></body></html>')
  const match = (request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-ai2_session=([a-f0-9]{64})(?:;|$)/);
  const tokenHash = match && await digest(match[1]);

 const session=tokenHash&&await stmt("SELECT admin_id FROM sessions WHERE token_hash=? AND expires>unixepoch()",tokenHash).first()
 if(path==="/api/session")return reply(JSON.stringify({authenticated:!!session}),session?200:401,{"Content-Type":"application/json"})
 if(!session&&path!=='/login')return redirect('/login')
 if(path==='/manage'&&!get)return await manage(request,db,session.admin_id,env.CONNECTION_MASTER_KEY,redirect,reply)
 if(path==='/workspace')return await desk({request,url,db,owner:session.admin_id,reply,redirect,scopeSql,settings})
 if(get)return redirect('/workspace')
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

 const admin=await stmt("SELECT salt,verifier FROM admin WHERE id=1").first()
 if(!admin?.verifier || await passwordHash(password,admin.salt)!==admin.verifier)return reply("登录失败，请检查密码。",401)
 const token=random()
 await stmt("INSERT INTO sessions VALUES(?,1,unixepoch()+28800)",await digest(token)).run()
 return redirect("/workspace",{"Set-Cookie":cookie(token,28800)})
 }catch{return reply("服务暂时不可用，请稍后重试。",503)}
 }
}
