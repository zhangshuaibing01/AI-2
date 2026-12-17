const E = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const ROOT="/knowledge/organize";
const tabs=[["overview","采集概况"],["sources","官方来源"],["requirements","研究需求"],["changes","规则变更"],["runs","采集记录"]];
const sites=["US","UK","JP","DE","FR","IT","ES","CA","MX","AU","其他/待核实"];
const kinds=["政策文档","帮助中心","官方公告","广告官方资料","API 技术文档","官方运营指导"];
const topics=["P01","P02","P03","P04","P05","P06","P07","P08","P09","P10","P11","P12","P00/P13/P14"];
const states={initial:"首次获取 · 待核实",unchanged:"内容未变",changed:"资料变化 · 待核实",failed:"访问失败",incomplete:"证据不足",pending:"检查中"};
const link=(tab,more="")=>ROOT+"?k00="+tab+more;
const date=t=>t?new Date(t*1000).toISOString().replace("T"," ").slice(0,16)+" UTC":"—";
const opt=(values,current)=>values.map(x=>`<option${x===current?" selected":""}>${E(x)}</option>`).join("");
const inp=(name,label,val="",type="text",extra="")=>`<label>${label}<input name="${name}" type="${type}" value="${E(val)}" ${extra}></label>`;
const sel=(name,label,values,current)=>`<label>${label}<select name="${name}">${opt(values,current)}</select></label>`;
const form=(action,body,button,cls="")=>`<form method="post" action="${ROOT}" class="${cls}"><input type="hidden" name="action" value="${action}">${body}<button type="submit">${button}</button></form>`;
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${E(value)}">`;
const badge=(t,cls="")=>`<span class="k00-badge ${cls}">${E(t)}</span>`;
const empty=(head,desc,href="",label="")=>`<div class="k00-empty"><strong>${head}</strong><p>${desc}</p>${href?`<a class="k00-primary" href="${href}">${label}</a>`:""}</div>`;
const table=(headers,rows)=>`<div class="k00-scroll"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const statusBadge=s=>badge(states[s]||s,["failed","incomplete","changed"].includes(s)?"warn":s==="unchanged"?"ok":"");
const officialHosts=new Set(["sellercentral.amazon.com","sellercentral.amazon.co.uk","sellercentral.amazon.co.jp","sellercentral.amazon.de","sellercentral.amazon.fr","sellercentral.amazon.it","sellercentral.amazon.es","sellercentral.amazon.ca","sellercentral.amazon.com.mx","sellercentral.amazon.com.au","sellercentral-europe.amazon.com","advertising.amazon.com","developer-docs.amazon.com","developer-docs.amazon","sell.amazon.com","globalselling.amazon.com"]);
export function officialUrl(raw) {
 let u;try{u=new URL(String(raw||"").trim())}catch{return null}
 if(u.protocol!=="https:"||u.username||u.password||u.port||!officialHosts.has(u.hostname)||u.href.length>2048)return null;
 // Public documentation paths only; never fetch account, sign-in or arbitrary API endpoints.
 if(!/^(\/help(?:\/|$)|\/gp\/help(?:\/|$)|\/seller-forums\/discussions(?:\/|$)|\/resources(?:\/|$)|\/library(?:\/|$)|\/help-center(?:\/|$)|\/sp-api(?:\/|$)|\/blog(?:\/|$)|\/en\/news(?:\/|$)|\/news(?:\/|$))/.test(u.pathname))return null;
 u.hash=""; return u.href;
}
async function all(db,sql,...args){return (await db.prepare(sql).bind(...args).all()).results||[]}
async function one(db,sql,...args){return await db.prepare(sql).bind(...args).first()}
async function run(db,sql,...args){return await db.prepare(sql).bind(...args).run()}
async function boundedText(response) {
 const reader=response.body?.getReader(); if(!reader)return "";
 const decoder=new TextDecoder();let size=0,result="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024*1024)throw Error("资料正文超过检查限制");result+=decoder.decode(value,{stream:true})}return result+decoder.decode()}
 finally{await reader.cancel().catch(()=>{})}
}
const plain=html=>String(html||"").replace(/<[^>]*>/g," ").replace(/&(?:nbsp|#160);/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/\s+/g," ").trim();
const hashText=async t=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t))),b=>b.toString(16).padStart(2,"0")).join("");
const cleanHtml=h=>h.replace(/<(script|style|nav|header|footer|noscript|aside)\b[^>]*>[\s\S]*?<\/\1>/gi," ");
function childUrl(href,base){
 try{const u=new URL(href.replace(/&amp;/gi,"&"),base),root=new URL(base);
 if(u.hostname!==root.hostname||!officialUrl(u.href))return null;
 if(root.hostname.startsWith("sellercentral")&&!/\/(?:reference\/external|gp\/help\/external)\/[\w-]+\/?$/i.test(u.pathname))return null;
 if(root.hostname==="sell.amazon.com"&&!/^\/blog\/[^/]+\/?$/.test(u.pathname))return null;
 for(const k of [...u.searchParams.keys()])if(!["locale","language","lang"].includes(k))u.searchParams.delete(k);
 if(root.searchParams.has("locale"))u.searchParams.set("locale",root.searchParams.get("locale"));
 if(u.pathname===root.pathname&&u.search===root.search)return null;
 return officialUrl(u.href);
 }catch{return null}
}
function parsePage(html,url,type){
 if(!/html/i.test(type)){const t=plain(html);return {title:"官方文字资料",text:t,links:[],points:t.length>=160?[{title:"官方文字资料",evidence:t.slice(0,420)}]:[]}}
 const title=plain(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
 if(/sign in|captcha|robot check|access denied|登录|验证码/i.test(title))return {blocked:true};
 const clean=cleanHtml(html);
 const semantic=clean.match(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2];
 let content=semantic||clean.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1]||clean;
 if(!semantic){const headingIndex=content.search(/<h1\b/i);if(headingIndex>=0)content=content.slice(headingIndex);}
 const links=[...new Set([...content.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi)].map(m=>childUrl(m[1],url)).filter(x=>x&&x!==url))].slice(0,300);
 const h1=plain(content.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
 const text=plain(content);
 // The public SPA shell, marketing footer and login prompts are not policy evidence.
 if(!semantic&&!h1&&/enable JavaScript|log in|sign up/i.test(plain(html)))return {shell:true,links:[]};
 const directory=/\/(?:G?2|G?521)\/?$/i.test(new URL(url).pathname)||new URL(url).pathname.replace(/\/$/,"")==="/blog";
 let heading=h1||title||"官方资料",points=[];
 if(!directory){
  const article=content.split(/<h[2-4]\b[^>]*>\s*(?:See also|Related articles|Need more help\?)\s*<\/h[2-4]>/i)[0];
  for(const m of article.matchAll(/<(h[1-4]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)){
   const t=plain(m[2]); if(/^h/.test(m[1])){if(t&&t.length<200)heading=t;continue}
   if(t.length<65||/^(sign up|log in|learn more|read more|select your preferred language|subscribe|cookie|©)/i.test(t)||(/^<a\b/i.test(m[2].trim())&&t.length<160))continue;
   if(!semantic&&!h1)continue;
   points.push({title:heading,evidence:t.slice(0,420)});
   if(points.length>=15)break;
  }
  if(!points.length&&semantic&&text.length>=160)points.push({title:heading,evidence:text.slice(0,420)});
 }
 return {title:h1||title||"官方资料",text,links,points};
}
export async function checkPublicSource(source,fetcher=fetch,render=null){
 const u=officialUrl(source.url);if(!u)return {state:"failed",note:"来源超出公开官方资料允许范围"};
 let response,final=u;
 try{
   for(let i=0;i<4;i++){
    response=await fetcher(final,{redirect:"manual",signal:AbortSignal.timeout(8000),headers:{Accept:"text/html,text/plain"}});
    if(response.status<300||response.status>=400)break;
    const next=childUrl(response.headers.get("Location")||"",final);
    if(!next||next===final||i===3)return {state:"incomplete",http_status:response.status,note:"跳转不在同站公开文档范围，请人工核实"};
    final=next;
   }
   if(!response.ok)return {state:"failed",http_status:response.status,note:response.status===401||response.status===403?"需要授权或访问受限":"官方来源未返回成功状态"};
   const type=response.headers.get("content-type")||"";
   if(!/text\/(html|plain)/i.test(type))return {state:"incomplete",http_status:response.status,note:"非支持的公开文字资料格式"};
   let parsed=parsePage(await boundedText(response),final,type);
   if(parsed.blocked)return {state:"incomplete",http_status:response.status,note:"返回登录、验证码或访问限制页面"};
   let renderNote="";
   if(render&&(parsed.shell||(!parsed.points?.length&&!parsed.links?.length))){
    try{const rendered=await render(final);if(rendered){parsed=parsePage(rendered,final,"text/html");renderNote=" · 浏览器渲染"}else renderNote=" · 浏览器额度或调度受限"}
    catch{renderNote=" · 浏览器渲染暂不可用"}
   }
   if(parsed.blocked||parsed.shell||(!parsed.points?.length&&!parsed.links?.length))return {state:"incomplete",http_status:response.status,note:"未取得真实正文或可采集目录；可能需要登录、JavaScript 或授权"+renderNote};
   const text=parsed.text||"",hash=await hashText(text+"\n"+parsed.links.join("\n"));
   return {state:"initial",http_status:response.status,content_hash:hash,excerpt:text.slice(0,600),links:parsed.links,points:parsed.points,note:"取得公开资料"+renderNote};
 }catch{return {state:"failed",http_status:response?.status??null,note:"公开资料访问超时、网络失败或超过读取限制"}}
}
async function collect(db,owner,source,checkId,browser){
 const root=source.url;
 const enqueue=async(url,depth)=>run(db,"INSERT OR IGNORE INTO k00_collection_pages(id,owner_id,source_id,source_revision,url,depth) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM k00_collection_pages WHERE owner_id=? AND source_id=? AND source_revision=?)<500",crypto.randomUUID(),owner,source.id,source.revision,url,depth,owner,source.id,source.revision);
 await enqueue(root,0);
 let pages=await all(db,"SELECT * FROM k00_collection_pages WHERE owner_id=? AND source_id=? AND source_revision=? AND state='queued' ORDER BY depth,url LIMIT 4",owner,source.id,source.revision);
 if(!pages.length)pages=await all(db,"SELECT * FROM k00_collection_pages WHERE owner_id=? AND source_id=? AND source_revision=? ORDER BY coalesce(checked_at,0),depth,url LIMIT 4",owner,source.id,source.revision);
 let usedBrowser=0,lastRenderAt=0,created=0,discovered=0,read=0,failed=0,changed=0,fresh=0,results=[];
 const render=browser&&typeof browser.quickAction==="function"?async url=>{
  if(usedBrowser>=2)return null;
  if(lastRenderAt){const wait=12500-(Date.now()-lastRenderAt);if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait))}
  usedBrowser++;
  // Bound use to ten rendering attempts per UTC day, two per immediate collection.
  const reservation=await run(db,"INSERT INTO k00_render_budget(id) SELECT ? WHERE (SELECT count(*) FROM k00_render_budget WHERE created_at>=unixepoch('now','start of day'))<10 AND NOT EXISTS(SELECT 1 FROM k00_render_budget WHERE created_at>unixepoch()-12)",crypto.randomUUID());
  if(!reservation.meta.changes)return null;
  lastRenderAt=Date.now();
  const result=await browser.quickAction("content",{url,gotoOptions:{waitUntil:"networkidle2",timeout:12000}});
  if(!result.ok)return null;const body=await boundedText(result);if(body.trim().startsWith("{")){try{const data=JSON.parse(body);return typeof data.result==="string"?data.result:null}catch{return null}}return body;
 }:null;
 for(let index=0;index<pages.length&&index<4;index++){
  if(index>0&&usedBrowser>=2)break;
  const p=pages[index];
  const r=await checkPublicSource({url:p.url},fetch,render);results.push(r);
  if(r.state==="initial"){
   read++;if(!p.content_hash)fresh++;else if(p.content_hash!==r.content_hash)changed++;
   if(p.depth<3){
    const existing=await all(db,"SELECT url FROM k00_collection_pages WHERE owner_id=? AND source_id=? AND source_revision=?",owner,source.id,source.revision);
    const known=new Set(existing.map(e=>e.url));
    // Bulk writes keep D1 query use bounded even for large directory pages.
    const links=(r.links||[]).filter(l=>!known.has(l)).slice(0,Math.max(0,500-existing.length));
    for(let i=0;i<links.length;i+=12){
     const chunk=links.slice(i,i+12);
     const q=await run(db,"INSERT OR IGNORE INTO k00_collection_pages(id,owner_id,source_id,source_revision,url,depth) VALUES "+chunk.map(()=>"(?,?,?,?,?,?)").join(","),...chunk.flatMap(l=>[crypto.randomUUID(),owner,source.id,source.revision,l,p.depth+1]));
     discovered+=q.meta.changes||0;
    }
   }
   const ordinal=new Map(),inserts=[];
   for(const point of (r.points||[])){
    // Section + occurrence provides stable revision identity. Source and evidence remain immutable.
    const n=(ordinal.get(point.title)||0)+1;ordinal.set(point.title,n);
    const key=await hashText(source.marketplace+"\n"+p.url+"\n"+point.title+"\n"+n),hash=await hashText(point.evidence);
    inserts.push([crypto.randomUUID(),owner,source.id,checkId,p.url,source.marketplace,source.kind,key,hash,point.title,point.evidence]);
   }
   for(let i=0;i<inserts.length;i+=7){const chunk=inserts.slice(i,i+7);const ins=await run(db,"INSERT OR IGNORE INTO k00_rule_candidates(id,owner_id,source_id,check_id,source_url,marketplace,kind,rule_key,content_hash,title,evidence) VALUES "+chunk.map(()=>"(?,?,?,?,?,?,?,?,?,?,?)").join(","),...chunk.flat());created+=ins.meta.changes||0}
  }else failed++;
  await run(db,"UPDATE k00_collection_pages SET state=?,note=?,content_hash=coalesce(?,content_hash),checked_at=unixepoch(),check_id=? WHERE id=? AND owner_id=?",r.state==="initial"?"read":"failed",r.note,r.content_hash||null,checkId,p.id,owner);
  if(index===pages.length-1&&pages.length<4&&usedBrowser<2&&discovered){const next=await all(db,"SELECT * FROM k00_collection_pages WHERE owner_id=? AND source_id=? AND source_revision=? AND state='queued' ORDER BY depth,url LIMIT ?",owner,source.id,source.revision,4-pages.length);pages.push(...next)}
 }
 const queued=await one(db,"SELECT count(*) n FROM k00_collection_pages WHERE owner_id=? AND source_id=? AND source_revision=? AND state='queued'",owner,source.id,source.revision);
 const first=results[0]||{};
 return {state:read?(changed?"changed":fresh?"initial":"unchanged"):first.state||"failed",http_status:first.http_status,content_hash:read?await hashText(results.map(r=>r.content_hash||"").join("|")):null,excerpt:results.find(r=>r.excerpt)?.excerpt,note:`本批读取 ${read} 页，新增待审 ${created} 条，发现 ${discovered} 个链接，剩余待采集 ${queued.n} 页，失败 ${failed} 页。`+(failed?" "+results.find(r=>r.state!=="initial")?.note:"")};
}
export async function handleK00Action(db,owner,request,browser=null){
 const u=new URL(request.url);if(request.headers.get("Origin")!==u.origin)return {status:403,error:"请求来源无效"};
 if(!(request.headers.get("content-type")||"").startsWith("application/x-www-form-urlencoded"))return {status:415,error:"表单格式无效"};
 const f=new URLSearchParams(await request.text()),a=f.get("action"),v=(n,max=500)=>String(f.get(n)||"").trim().slice(0,max+1),id=v("id",80);
 if(a==="source_create"||a==="source_edit"){
  const title=v("title",100),url=officialUrl(v("url",2048)),site=v("marketplace",40),kind=v("kind",40),interval=Number(f.get("interval_hours"));
  if(!title||title.length>100||!url||!sites.includes(site)||!kinds.includes(kind)||![24,72,168,720].includes(interval))return {status:400,error:"请填写有效的官方公开文档网址、名称、站点、来源类型与复核周期。",tab:"sources"};
  const duplicate=await one(db,"SELECT id FROM k00_sources WHERE owner_id=? AND url=? AND marketplace=?",owner,url,site);
  if(duplicate&&duplicate.id!==id)return {status:409,error:"该网址与站点已登记，请查看已有来源。",tab:"sources"};
  if(a==="source_create")await run(db,"INSERT INTO k00_sources(id,owner_id,title,url,marketplace,kind,interval_hours) VALUES(?,?,?,?,?,?,?)",crypto.randomUUID(),owner,title,url,site,kind,interval);
  else {const result=await run(db,"UPDATE k00_sources SET title=?,url=?,marketplace=?,kind=?,interval_hours=?,revision=revision+1,updated_at=unixepoch() WHERE id=? AND owner_id=? AND revision=? AND archived=0",title,url,site,kind,interval,id,owner,Number(f.get("revision")));if(!result.meta.changes)return {status:409,error:"来源不存在、已归档或版本已变化，请刷新。",tab:"sources"}}
  return {redirect:link("sources")};
 }
 if(a==="source_archive"||a==="source_restore"){
  const r=await run(db,"UPDATE k00_sources SET archived=?,revision=revision+1,updated_at=unixepoch() WHERE id=? AND owner_id=? AND revision=? AND archived=?",a==="source_archive"?1:0,id,owner,Number(f.get("revision")),a==="source_archive"?0:1);
  return r.meta.changes?{redirect:link("sources")}:{status:409,error:"来源状态已变更，请刷新。",tab:"sources"};
 }
 if(a==="source_check"||a==="source_collect"){
  const source=await one(db,"SELECT * FROM k00_sources WHERE id=? AND owner_id=? AND archived=0",id,owner);
  if(!source||source.revision!==Number(f.get("revision")))return {status:409,error:"来源不可用或版本变化。",tab:"sources"};
  const checkId=crypto.randomUUID();
  const inserted=await run(db,"INSERT INTO k00_checks(id,owner_id,source_id,source_revision,source_url,state,note) SELECT ?,?,?,?,?,'pending','正在采集公开资料' WHERE NOT EXISTS (SELECT 1 FROM k00_checks WHERE owner_id=? AND source_id=? AND created_at>unixepoch()-30)",checkId,owner,id,source.revision,source.url,owner,id);
  if(!inserted.meta.changes)return {status:429,error:"该来源刚刚采集过，请稍后再试。",tab:"sources"};
  let result;try{result=await collect(db,owner,source,checkId,browser)}catch{result={state:"failed",note:"采集批次中断；已保存的候选及目录可继续审核和采集。"}}

  await run(db,"UPDATE k00_checks SET state=?,http_status=?,content_hash=?,excerpt=?,note=? WHERE id=? AND owner_id=?",result.state,result.http_status??null,result.content_hash??null,result.excerpt??null,result.note,checkId,owner);
  return {redirect:link("runs","&detail="+encodeURIComponent(checkId))};
 }
 if(a==="candidate_approve"||a==="candidate_reject"){
  const c=await one(db,"SELECT * FROM k00_rule_candidates WHERE id=? AND owner_id=? AND state='pending'",id,owner);
  if(!c)return {status:409,error:"规则已审核或不存在。"};
  if(a==="candidate_approve"){
   const r=await run(db,"UPDATE k00_rule_candidates SET state='approved',reviewed_at=unixepoch(),version=(SELECT coalesce(max(version),0)+1 FROM k00_rule_candidates WHERE owner_id=? AND rule_key=?) WHERE id=? AND owner_id=? AND state='pending'",owner,c.rule_key,id,owner);
   if(!r.meta.changes)return {status:409,error:"规则已审核，请刷新。"};
   return {redirect:"/knowledge/rules?published="+encodeURIComponent(id)};
  }
  await run(db,"UPDATE k00_rule_candidates SET state='rejected',reviewed_at=unixepoch() WHERE id=? AND owner_id=? AND state='pending'",id,owner);
  return {redirect:"/knowledge/review"};
 }
 if(a==="requirement_create"){
  const title=v("title",100),question=v("question",2000),site=v("marketplace",40),module=v("module",40),priority=v("priority",20);
  if(!title||title.length>100||!question||question.length>2000||!sites.includes(site)||!topics.includes(module)||!["重要","普通","紧急"].includes(priority))return {status:400,error:"请完整填写研究需求。",tab:"requirements"};
  await run(db,"INSERT INTO k00_requirements(id,owner_id,title,question,marketplace,module,priority) VALUES(?,?,?,?,?,?,?)",crypto.randomUUID(),owner,title,question,site,module,priority);
  return {redirect:link("requirements")};
 }
 if(a==="requirement_close"){
  const result=await run(db,"UPDATE k00_requirements SET state='closed' WHERE id=? AND owner_id=? AND state='draft'",id,owner);
  return result.meta.changes?{redirect:link("requirements")}:{status:409,error:"研究需求已关闭或不存在。",tab:"requirements"};
 }
 return {status:400,error:"不支持的操作"};
}

export const K00_CSS=`
.k00{display:grid;gap:16px;max-width:1500px;margin:auto;color:#1d2c43}.k00 h2,.k00 h3,.k00 p{margin:0}.k00 .k00-hero,.k00 .k00-section{background:white;border:1px solid #dbe3ee;border-radius:12px;padding:20px}.k00-hero{border-top:3px solid #31588d!important}.k00-head{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;flex-wrap:wrap}.k00-head h2{font-size:24px;line-height:1.3;margin-bottom:5px}.k00-muted{color:#61738b;font-size:13px}.k00-links{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.k00 a.k00-primary,.k00 button{display:inline-flex;align-items:center;justify-content:center;padding:8px 12px;border:1px solid #31588d;background:#31588d;color:#fff;border-radius:6px;text-decoration:none;font-size:13px;cursor:pointer}.k00 button:disabled{cursor:not-allowed;background:#e7ecf2;color:#63748a;border-color:#d6dfe9}.k00 a.k00-secondary,.k00 button.k00-secondary{padding:7px 10px;border:1px solid #cbd8e8;border-radius:6px;color:#31588d;background:#fff;text-decoration:none;font-size:13px}.k00-tabbar{display:flex;gap:18px;overflow-x:auto;border-bottom:1px solid #dbe3ee;padding:0 4px}.k00-tabbar a{white-space:nowrap;text-decoration:none;padding:10px 2px;color:#536680;font-size:14px;border-bottom:2px solid transparent}.k00-tabbar a[aria-current=page]{color:#2858a2;border-color:#2858a2;font-weight:700}.k00-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.k00-metric{display:block;background:#fff;border:1px solid #dbe3ee;border-radius:10px;padding:15px;text-decoration:none}.k00-metric small{color:#63748a;display:block}.k00-metric b{font-size:25px;display:block;margin-top:6px;font-variant-numeric:tabular-nums}.k00-grid{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:14px}.k00-note{border:1px solid #e5d3a9;background:#fffbef;color:#76501e;padding:12px;border-radius:8px;font-size:13px}.k00-badge{display:inline-block;padding:3px 8px;font-size:12px;line-height:1.5;border-radius:20px;color:#536680;background:#edf1f6;white-space:nowrap}.k00-badge.warn{background:#fff0d6;color:#8b5600}.k00-badge.ok{background:#e1f4ea;color:#176345}.k00-scroll{overflow:auto;margin-top:12px}.k00 table{width:100%;border-collapse:collapse;text-align:left;font-size:13px;min-width:670px}.k00 th{background:#f4f7fb;color:#526680;white-space:nowrap}.k00 th,.k00 td{padding:11px 9px;border-bottom:1px solid #e4eaf2;vertical-align:top}.k00 tr:last-child td{border-bottom:none}.k00 td a{color:#31588d;overflow-wrap:anywhere}.k00-empty{padding:34px 10px;text-align:center;color:#61738b}.k00-empty strong{color:#23344e}.k00-empty p{margin:6px 0 15px;font-size:13px}.k00-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}.k00-form label{display:grid;gap:5px;font-size:13px;color:#4d617b}.k00-form input,.k00-form select,.k00-form textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #c6d2e3;border-radius:6px;background:#fff;color:#1d2c43;font:inherit}.k00-form textarea,.k00-wide{grid-column:1/-1}.k00-form button{justify-self:start}.k00-inline{display:inline-block;margin:2px}.k00-detail{background:#f7f9fc;border-radius:8px;padding:14px;margin-top:12px;overflow-wrap:anywhere}.k00-detail pre{white-space:pre-wrap;font:inherit;margin:8px 0}.k00-capability{display:grid;gap:9px;margin-top:12px}.k00-capability div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid #e6ebf2;padding-bottom:8px;font-size:13px}.k00-filter{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.k00-filter input{border:1px solid #c6d2e3;border-radius:6px;padding:7px}.k00-alert{background:#fff0e8;padding:12px;border:1px solid #eac2a8;border-radius:8px;color:#8c3b12}.k00 .k00-title{font-size:16px;margin-bottom:3px}@media(max-width:850px){.k00-grid{grid-template-columns:1fr}.k00 .k00-hero,.k00 .k00-section{padding:14px}.k00-form{grid-template-columns:1fr}.k00-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
export async function renderK00(db,owner,url,error="",forcedTab=""){
 const tab=tabs.some(([x])=>x===(forcedTab||url.searchParams.get("k00")))?(forcedTab||url.searchParams.get("k00")):"overview";
 let sources,reqs,checks,totals;
 try{
  [sources,reqs,checks,totals]=await Promise.all([
   all(db,"SELECT s.*,(SELECT c.state FROM k00_checks c WHERE c.source_id=s.id AND c.owner_id=s.owner_id AND c.source_revision=s.revision ORDER BY c.created_at DESC,c.id DESC LIMIT 1) last_state FROM k00_sources s WHERE owner_id=? ORDER BY archived,updated_at DESC LIMIT 200",owner),
   all(db,"SELECT * FROM k00_requirements WHERE owner_id=? ORDER BY created_at DESC LIMIT 200",owner),
   all(db,"SELECT c.*,s.title,s.marketplace FROM k00_checks c JOIN k00_sources s ON s.id=c.source_id AND s.owner_id=c.owner_id WHERE c.owner_id=? ORDER BY c.created_at DESC,c.id DESC LIMIT 200",owner),
   one(db,"SELECT (SELECT count(*) FROM k00_sources WHERE owner_id=? AND archived=0) sources,(SELECT count(*) FROM k00_requirements WHERE owner_id=? AND state='draft') requirements,(SELECT count(*) FROM k00_checks WHERE owner_id=? AND state='changed') changes,(SELECT count(*) FROM k00_checks WHERE owner_id=? AND state IN ('failed','incomplete')) failures",owner,owner,owner,owner)
  ]);
 }catch{return '<div class="k00"><section class="k00-hero"><h2>官方规则持续采集</h2><p class="k00-note">K00 数据存储尚未就绪，请完成数据库迁移及部署验证后使用。</p></section></div>'}
 const actionForm=(a,s,label)=>form(a,hidden("id",s.id)+hidden("revision",s.revision),label,"k00-inline");
 const sourceForm=s=>form(s?"source_edit":"source_create",(s?hidden("id",s.id)+hidden("revision",s.revision):"")+inp("title","来源名称",s?.title,"text","required maxlength=100")+inp("url","官方资料 HTTPS 网址",s?.url,"url","required maxlength=2048")+sel("marketplace","适用站点",sites,s?.marketplace||"US")+sel("kind","来源类型",kinds,s?.kind||kinds[0])+`<label>拟定复核频率（自动调度未接入）<select name="interval_hours">${[24,72,168,720].map(h=>`<option value="${h}"${h===(s?.interval_hours||168)?" selected":""}>${h/24} 天</option>`).join("")}</select></label>`,s?"保存修改":"登记来源","k00-form");
 const runTable=rows=>rows.length?table(["来源 / 站点","采集时间","结果","说明","操作"],rows.map(c=>[E(c.title)+"<br><small>"+E(c.marketplace)+"</small>",date(c.created_at),statusBadge(c.state),E(c.note),`<a href="${link(tab,"&detail="+encodeURIComponent(c.id))}">查看证据</a>`])):empty("暂无采集记录","登记来源后，点击立即采集以读取公开资料。",link("sources"),"管理官方来源");
 let body="";
 if(tab==="overview"){
   body=`<div class="k00-metrics">${[["登记来源",totals.sources,"sources"],["待研究需求",totals.requirements,"requirements"],["待核实资料变化",totals.changes,"changes"],["访问异常",totals.failures,"runs"]].map(([l,n,t])=>`<a class="k00-metric" href="${link(t)}"><small>${l}</small><b>${n}</b></a>`).join("")}</div><div class="k00-grid"><section class="k00-section"><div class="k00-head"><h3 class="k00-title">最近采集记录</h3><a class="k00-secondary" href="${link("runs")}">全部记录</a></div>${runTable(checks.slice(0,5))}</section><section class="k00-section"><h3 class="k00-title">执行能力</h3><div class="k00-capability"><div>官方来源登记 ${badge("可用","ok")}</div><div>公开资料立即采集 ${badge("可用 · 需真实访问","ok")}</div><div>正文变化识别 ${badge("可用 · 待人工核实","ok")}</div><div>周期自动检查（P09） ${badge("待接入","warn")}</div><div>AI 主动研究及深度结构化（P11） ${badge("待接入","warn")}</div><div>规则审核与发布（P10） ${badge("可用","ok")}</div></div></section></div><section class="k00-section"><h3 class="k00-title">全软件研究需求</h3><p class="k00-muted">支持登记 P00–P14 相关知识需求。现阶段为研究草稿，不会自动创建经营操作。</p><a class="k00-secondary" href="${link("requirements")}">查看研究需求</a></section>`;
 }else if(tab==="sources"){
   const edit=sources.find(s=>s.id===url.searchParams.get("edit")&&!s.archived);
   body=`<section class="k00-section"><div class="k00-head"><div><h3 class="k00-title">${edit?"编辑官方来源":"新增官方来源"}</h3><p class="k00-muted">仅支持白名单中的公开官方文档；登记不等于政策验证，也不会自动启动定时任务。</p></div>${edit?`<a class="k00-secondary" href="${link("sources")}">取消编辑</a>`:""}</div>${sourceForm(edit)}</section><section class="k00-section"><h3 class="k00-title">官方来源列表</h3>${sources.length?table(["来源","站点 / 类型","拟定复核周期","最近采集","操作"],sources.map(s=>[`<strong>${E(s.title)}</strong><br><small>${E(s.url)}</small>`,E(s.marketplace)+" / "+E(s.kind),s.interval_hours/24+" 天 · 未自动启用",s.archived?badge("已归档"):statusBadge(s.last_state||"待采集"),s.archived?actionForm("source_restore",s,"恢复"):`<div class="k00-links"><a href="${link("sources","&edit="+encodeURIComponent(s.id))}">编辑</a>${actionForm("source_collect",s,"立即采集")}${actionForm("source_archive",s,"归档")}</div>`])):empty("尚未登记官方来源","请新增具体 Seller Central 或其他支持的官方资料网址。")}</section>`;
 }else if(tab==="requirements"){
   body=`<section class="k00-section"><h3 class="k00-title">新增研究需求</h3>${form("requirement_create",inp("title","需求名称","","text","required maxlength=100")+sel("marketplace","目标站点",sites,"US")+sel("module","关联阶段 / 页面",topics,"P06")+sel("priority","优先级",["普通","重要","紧急"],"重要")+'<label class="k00-wide">具体研究问题<textarea name="question" required maxlength="2000" rows="4" placeholder="例如：参考价的统计周期、促销纳入条件和例外。"></textarea></label>',"保存研究需求","k00-form")}<p class="k00-muted">保存为研究草稿；AI 主动发现和自动研究尚未接入。</p></section><section class="k00-section"><h3 class="k00-title">研究需求列表</h3>${reqs.length?table(["需求及问题","站点","关联","优先级","状态","操作"],reqs.map(r=>[`<strong>${E(r.title)}</strong><br>${E(r.question)}`,E(r.marketplace),E(r.module),E(r.priority),badge(r.state==="closed"?"已关闭":"待研究"),r.state==="draft"?form("requirement_close",hidden("id",r.id),"关闭","k00-inline"):"—"])):empty("暂无研究需求","从具体运营问题出发，建立待核实的官方规则需求。")}</section>`;
 }else if(tab==="changes"){
   body=`<section class="k00-section"><h3 class="k00-title">资料变化待核实</h3><p class="k00-note">内容指纹不同只代表资料变化，不代表政策已变更；审核通过后发布新版本；暂未接入 AI 语义对比。</p>${runTable(checks.filter(c=>c.state==="changed"))}</section>`;
 }else body=`<section class="k00-section"><h3 class="k00-title">公开资料采集记录</h3>${runTable(checks)}</section>`;
 const detailId=url.searchParams.get("detail");
 if(detailId){
   const c=checks.find(c=>c.id===detailId);const pages=c?await all(db,"SELECT url,state,note FROM k00_collection_pages WHERE owner_id=? AND check_id=? ORDER BY depth,url LIMIT 20",owner,c.id):[];if(c)body+=`<section class="k00-section"><div class="k00-head"><h3>采集证据 · ${E(c.title)}</h3><a class="k00-secondary" href="${link(tab)}">关闭详情</a></div><div class="k00-detail"><p>状态：${statusBadge(c.state)} · HTTP ${E(c.http_status||"—")}</p><p>获取时间：${date(c.created_at)}</p><p>来源网址：${E(c.source_url)}</p><p>来源配置版本：${c.source_revision}</p><p>正文指纹：${E(c.content_hash||"—")}</p><p>${E(c.note)}</p><p><a href="/knowledge/review">查看待审核规则</a> · <a href="${link("sources")}">继续采集</a></p>${pages.length?table(["本批文档","状态","结果"],pages.map(p=>[E(p.url),badge(p.state==="read"?"已读取":"未取得证据"),E(p.note)])):""}<h3 class="k00-title">必要资料片段（未审核）</h3><pre>${E(c.excerpt||"无可用正文证据")}</pre></div></section>`;
 }
 return `<div class="k00"><section class="k00-hero"><div class="k00-head"><div><h2>官方规则持续采集</h2><p class="k00-muted">K00 · 亚马逊官方政策来源、研究需求与变化监控</p></div><div class="k00-links"><a class="k00-primary" href="${link("sources")}">登记官方来源</a><a class="k00-secondary" href="${link("requirements")}">新增研究需求</a></div></div><p class="k00-note" style="margin-top:14px">当前提供来源管理、研究需求登记、公开资料立即采集及内容变化记录。采集真实正文后生成待审核条目；目录分批追踪，首次动态页面可能需要约 30 秒。审核通过直接发布至规则管理。周期自动调度和 AI 深度结构化尚未接入。</p></section><nav class="k00-tabbar" aria-label="K00 工作区">${tabs.map(([id,label])=>`<a href="${link(id)}"${tab===id?' aria-current="page"':""}>${label}</a>`).join("")}</nav>${error?`<p role="alert" class="k00-alert">${E(error)}</p>`:""}${body}</div>`;
}

export async function renderK00Review(db,owner,url,error=""){
 const rules=url.pathname==="/knowledge/rules";
 let rows;
 try{rows=await all(db,rules?"SELECT * FROM k00_rule_candidates c WHERE owner_id=? AND state='approved' AND version=(SELECT max(v.version) FROM k00_rule_candidates v WHERE v.owner_id=c.owner_id AND v.rule_key=c.rule_key AND v.state='approved') ORDER BY reviewed_at DESC,id LIMIT 500":"SELECT * FROM k00_rule_candidates WHERE owner_id=? ORDER BY CASE state WHEN 'pending' THEN 0 ELSE 1 END,created_at DESC,id LIMIT 500",owner)}catch{return '<div class="k00"><p class="k00-alert">规则数据存储未就绪，请联系管理员。</p></div>'}
 const src=r=>`<a href="${E(r.source_url)}" target="_blank" rel="noopener noreferrer">${E(r.source_url)}</a><br><small>${E(r.marketplace)} / ${E(r.kind)} · ${date(r.created_at)}</small>`;
 const act=(r,a,label)=>`<form class="k00-inline" method="post" action="/knowledge/review"><input type="hidden" name="id" value="${E(r.id)}"><input type="hidden" name="action" value="${a}"><button>${label}</button></form>`;
 return `<div class="k00"><section class="k00-hero"><div class="k00-head"><div><h2>${rules?"规则管理":"审核与版本"}</h2><p class="k00-muted">${rules?"已审核发布的当前版本；原始来源与旧版本在审核与版本保留。":"采集所得候选规则与历史版本。点击审核通过即发布至规则管理。"}</p></div><div class="k00-links"><a class="k00-primary" href="${rules?"/knowledge/review":"/knowledge/rules"}">${rules?"审核与版本":"规则管理"}</a><a class="k00-secondary" href="/knowledge/organize?k00=sources">官方来源</a></div></div>${error?`<p class="k00-alert">${E(error)}</p>`:""}${rules&&rows.some(r=>r.id===url.searchParams.get("published"))?'<p class="k00-note">审核通过，规则已发布。</p>':""}</section><section class="k00-section"><h3>${rules?"已发布规则":"待审核及版本记录"}</h3><p class="k00-muted">资料片段为原文提取，适用条件及生效日期须人工核实；已发布条目属于参考规则，不自动触发经营操作。</p>${rows.length?table(["规则 / 证据片段","官方来源","状态 / 版本","操作"],rows.map(r=>[`<strong>${E(r.title)}</strong><div class="k00-detail">${E(r.evidence)}</div>`,src(r),badge(r.state==="approved"?"已发布 V"+r.version:r.state==="rejected"?"已驳回":"待审核",r.state==="approved"?"ok":"warn"),r.state==="pending"?act(r,"candidate_approve","审核通过")+act(r,"candidate_reject","驳回"):"—"])):empty(rules?"暂无已发布规则":"暂无待审核内容",rules?"审核通过后自动进入此处。":"请先从官方来源点击立即采集。",rules?"/knowledge/review":link("sources"),rules?"前往审核":"立即采集")}</section></div>`;
}
