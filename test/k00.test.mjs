import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/worker.mjs';
import {officialUrl,checkPublicSource,readResearchDocument} from '../src/k00.mjs';

const sourceUrl='https://sellercentral.amazon.com/help/hub/reference/external/GFQCDTDE2HV9NMVV';
test('K00 public URL validation and evidence extraction',async()=>{
 assert.equal(officialUrl(sourceUrl),sourceUrl);
 for(const url of ['http://sellercentral.amazon.com/help','https://sellercentral.amazon.com.evil.com/help','https://sellercentral.amazon.com/orders','https://127.0.0.1/help','https://evil@sellercentral.amazon.com/help','https://sellercentral.amazon.com:444/help'])assert.equal(officialUrl(url),null);
 const good=await checkPublicSource({url:sourceUrl},async()=>new Response('<main><h1>Policy fixture</h1><p>'+('Example policy test only. '.repeat(15))+'</p></main>',{headers:{'Content-Type':'text/html'}}));
 assert.equal(good.state,'initial'); assert.equal(good.content_hash.length,64);assert.match(good.excerpt,/Policy fixture/);
 const redirected=await checkPublicSource({url:sourceUrl},async()=>new Response(null,{status:302,headers:{Location:'https://evil.com'}}));assert.equal(redirected.state,'incomplete');
 const login=await checkPublicSource({url:sourceUrl},async()=>new Response('<title>Sign in</title><main>'+('test '.repeat(100))+'</main>',{headers:{'Content-Type':'text/html'}}));assert.equal(login.state,'incomplete');
});
test('K00 automatic public redirects, legacy seller help and private redirects',async()=>{
 const html=()=>new Response('<main><h1>Fixture</h1><p>'+('Public documentation fixture. '.repeat(12))+'</p></main>',{headers:{'Content-Type':'text/html'}});
 let visited=[];
 const legacy='https://sellercentral.amazon.com/help/hub/reference/G1881?locale=en-US',pub='https://sellercentral.amazon.com/help/hub/reference/external/G1881?locale=en-US';
 const normalized=await checkPublicSource({url:legacy},async u=>{visited.push(u);return html()});
 assert.deepEqual(visited,[pub]);assert.equal(normalized.evidence_url,pub);
 visited=[];
 const old='https://developer-docs.amazon.com/sp-api/docs/onboarding-overview',dest='https://developer-docs.amazon/sp-api/docs/onboarding-overview';
 const moved=await checkPublicSource({url:old},async u=>{visited.push(u);return u===old?new Response(null,{status:301,headers:{Location:dest}}):html()});
 assert.equal(moved.state,'initial');assert.deepEqual(visited,[old,dest]);assert.equal(moved.evidence_url,dest);
 visited=[];
 const blocked=await checkPublicSource({url:sourceUrl},async u=>{visited.push(u);return new Response(null,{status:302,headers:{Location:'https://sellercentral.amazon.com/ap/signin'}})});
 assert.equal(visited.length,1);assert.match(blocked.note,/系统已自动跳过/);assert.doesNotMatch(blocked.note,/人工核实/);
 const loop=await checkPublicSource({url:sourceUrl},async()=>new Response(null,{status:302,headers:{Location:sourceUrl}}));assert.equal(loop.state,'incomplete');
 const seen=[];
 const fetcher=async u=>{const x=new URL(u);if(x.hostname==='cloudflare-dns.com')return Response.json({Status:0,Answer:x.searchParams.get('type')==='A'?[{type:1,data:'140.82.112.3'}]:[]});if(x.pathname==='/robots.txt')return new Response(null,{status:404});seen.push(u);return x.pathname==='/start'?new Response(null,{status:301,headers:{Location:'/document'}}):html()};
 const publicDoc=await readResearchDocument({url:'https://github.com/start'},null,fetcher);assert.equal(publicDoc.evidenceUrl,'https://github.com/document');assert.equal(publicDoc.official,false);assert.equal(seen.length,2);
 const unsafe=await readResearchDocument({url:'https://github.com/start'},null,async u=>{const x=new URL(u);if(x.hostname==='cloudflare-dns.com')return Response.json({Status:0,Answer:x.searchParams.get('type')==='A'?[{type:1,data:'140.82.112.3'}]:[]});if(x.pathname==='/robots.txt')return new Response(null,{status:404});return new Response(null,{status:301,headers:{Location:'https://127.0.0.1/private'}})});
 assert.match(unsafe.error,/自动跳过/);
});
test('K00 authenticated page, source CRUD, research and records',async()=>{
 const db=new DatabaseSync(':memory:');
 for(const name of ['0001_admin.sql','0004_models.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql','0022_k00_official_auto_publish.sql','0023_k00_applicability.sql','0024_k00_knowledge_questions.sql','0025_k00_research_v2.sql','0026_k00_directory_continuation.sql','0027_k00_question_ai.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../migrations/0019_k00_official_rules.sql',import.meta.url),'utf8'));
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();
 const token='a'.repeat(64),hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
 db.prepare('INSERT INTO sessions VALUES(?,1,unixepoch()+3600)').run(hash);
 const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}}};
 const origin='https://ai-2.example',path='/knowledge/organize';
 const request=(p=path,body,authenticated=true,from=origin)=>worker.fetch(new Request(origin+p,{method:body?'POST':'GET',headers:{Origin:from,Cookie:authenticated?'__Host-ai2_session='+token:''},body:body&&new URLSearchParams(body)}),{DB});
 assert.equal((await request(path,null,false)).status,303);
 const knowledgePage=await (await request('/knowledge')).text();
 assert.match(knowledgePage,/知识管理/);assert.doesNotMatch(knowledgePage,/知识与规则统一管理/);assert.match(knowledgePage,/全选当前筛选结果/);
 assert.match(await (await request('/knowledge/questions')).text(),/问题管理/);
 const old=await request('/knowledge/rules');assert.equal(old.status,303);assert.equal(old.headers.get('Location'),'/knowledge/manage');
 assert.equal((await request('/knowledge/questions',{action:'question_create',question:'测试问题'})).status,303);
 assert.match(await (await request('/knowledge/questions')).text(),/Q000001/);
 assert.equal((await request('/knowledge/questions',null,false)).status,303);
 assert.match(await (await request()).text(),/自主知识研究/);
 assert.match(await (await request()).text(),/来源更新复核/);
 assert.match(await (await request()).text(),/aria-checked="false" aria-label="AI 自主研究"/);
 assert.equal((await request(path,{action:'research_setting_toggle',setting:'auto',enabled:'1'})).status,303);
 assert.match(await (await request(path+'?notice=settings')).text(),/aria-checked="true" aria-label="AI 自主研究"/);
 assert.equal((await request(path,{action:'research_setting_toggle',setting:'monitor',enabled:'1'})).status,303);
 assert.equal(db.prepare('SELECT auto_enabled,monitor_enabled FROM k00_research_settings').get().auto_enabled,1);
 assert.equal((await request(path,{action:'research_setting_toggle',setting:'auto',enabled:'0'})).status,303);
 assert.equal(db.prepare('SELECT monitor_enabled FROM k00_research_settings').get().monitor_enabled,1);
 const fields={action:'source_create',title:'参考价测试',url:sourceUrl,marketplace:'US',kind:'政策文档',interval_hours:'168'};
 assert.equal((await request(path,fields,true,'https://evil.example')).status,403);
 assert.equal((await request(path,{...fields,url:'https://evil.example/help'})).status,400);
 assert.equal((await request(path,fields)).status,303);
 assert.equal((await request(path,fields)).status,409);
 let source=db.prepare('SELECT * FROM k00_sources').get();
 assert.equal(source.marketplace,'US');
 assert.match(await (await request(path+'?k00=sources')).text(),/参考价测试/);
 assert.equal((await request(path,{...fields,action:'source_edit',id:source.id,revision:'1',title:'已编辑'})).status,303);
 assert.equal((await request(path,{...fields,action:'source_edit',id:source.id,revision:'1'})).status,409);
 source=db.prepare('SELECT * FROM k00_sources').get();
 const original=globalThis.fetch;
 try{
 globalThis.fetch=async()=>new Response('<article>'+('Example evidence only. '.repeat(20))+'</article>',{headers:{'Content-Type':'text/html'}});
 assert.equal((await request(path,{action:'source_check',id:source.id,revision:String(source.revision)})).status,303);
 assert.equal(db.prepare('SELECT state FROM k00_checks').get().state,'initial');
 assert.match(await (await request(path+'?k00=runs')).text(),/首次获取/);
 assert.match(await (await request('/knowledge/review')).text(),/AI 研究及整理记录/);
 const candidate=db.prepare('SELECT * FROM k00_rule_candidates').get();
 assert.ok(candidate);
 assert.equal((await request('/knowledge/review',{action:'candidate_approve',id:candidate.id},true,'https://evil.example')).status,403);
 assert.equal(candidate.state,"approved");
 assert.equal((await request('/knowledge/review',{action:'candidate_approve',id:candidate.id})).status,409);
 assert.match(await (await request('/knowledge/manage')).text(),/自动通过 V1/);
 assert.equal((await request('/knowledge/review',{action:'candidate_approve',id:candidate.id})).status,409);
 assert.equal((await request(path,{action:'source_check',id:source.id,revision:String(source.revision)})).status,429);
 db.prepare('UPDATE k00_checks SET created_at=created_at-60').run();
 assert.equal((await request(path,{action:'source_check',id:source.id,revision:String(source.revision)})).status,303);
 assert.equal(db.prepare("SELECT count(*) n FROM k00_checks WHERE state='unchanged'").get().n,1);
 db.prepare('UPDATE k00_checks SET created_at=created_at-60').run();
 globalThis.fetch=async()=>new Response('<article>'+('Changed example evidence. '.repeat(20))+'</article>',{headers:{'Content-Type':'text/html'}});
 assert.equal((await request(path,{action:'source_check',id:source.id,revision:String(source.revision)})).status,303);
 assert.match(await (await request(path+'?k00=changes')).text(),/资料变化/);
 const revised=db.prepare("SELECT * FROM k00_rule_candidates WHERE version=2").get();
 assert.ok(revised);
 assert.equal(revised.state,'approved');
 assert.match(await (await request('/knowledge/manage')).text(),/自动通过 V2/);
 assert.doesNotMatch(await (await request('/knowledge/manage')).text(),/自动通过 V1/);
 assert.match(await (await request('/knowledge/review')).text(),/自动通过 V1/);
 const root='https://sellercentral.amazon.com/help/hub/reference/external/G521?locale=en-US';
 assert.equal((await request(path,{...fields,title:'目录测试',url:root})).status,303);
 const directory=db.prepare("SELECT * FROM k00_sources WHERE url=?").get(root);
 globalThis.fetch=async url=>new Response(new URL(url).pathname===new URL(root).pathname?'<body><h1>Program Policies</h1><a href="/help/hub/reference/external/G123?locale=en-US">Policy article</a><a href="/help/hub/reference/external/G123?locale=ja-JP">Duplicate locale</a></body>':'<body><h1>Article rule test</h1><p>'+('Directory rule test only. '.repeat(10))+'</p></body>',{headers:{'Content-Type':'text/html'}});
 assert.equal((await request(path,{action:'source_collect',id:directory.id,revision:'1'})).status,303);
 assert.equal(db.prepare('SELECT count(*) n FROM k00_collection_pages WHERE source_id=?').get(directory.id).n,2);
 assert.equal(db.prepare('SELECT count(*) n FROM k00_rule_candidates WHERE source_id=?').get(directory.id).n,1);
 const collected=await (await request(path+'?k00=ai')).text();
 assert.match(collected,/采集规则记录/);assert.match(collected,/目录测试/);assert.match(collected,/应用场景/);assert.match(collected,/待翻译/);assert.match(collected,/P10/);
 assert.doesNotMatch(collected,/AI 研究及整理记录/);
 

 }finally{globalThis.fetch=original}
 assert.equal((await request(path,{action:'source_archive',id:source.id,revision:String(source.revision)})).status,303);
 assert.equal((await request(path,{action:'requirement_create',title:'参考价研究',question:'研究价格规则',marketplace:'US',module:'P06',priority:'重要'})).status,303);
 assert.match(await (await request(path+'?k00=requirements')).text(),/参考价研究/);
 assert.equal(db.prepare('SELECT state FROM k00_requirements').get().state,'draft');
 // All collector routes use the same three-tab shell, with historical evidence still available.
 const overview=await (await request(path+'?k00=overview')).text();
 assert.match(overview,/data-collector-page="tasks"/);
 assert.match(overview,/参考价研究/);
 const sources=await (await request(path+'?k00=sources')).text();
 assert.match(sources,/data-collector-page="sources"/);
 assert.match(sources,/来源名称/);
 assert.match(sources,/最近采集时间/);
 assert.match(sources,/已编辑<\/strong> <span[^>]*>已归档<\/span>/);
 const last=db.prepare('SELECT id FROM k00_checks WHERE source_id=? ORDER BY created_at DESC,id DESC LIMIT 1').get(source.id);
 assert.match(sources,new RegExp('detail='+last.id));
 assert.match(await (await request(path+'?k00=overview&detail='+last.id)).text(),/采集证据/);
 const fullLog=await (await request(path+'?k00=runs')).text();
 assert.match(fullLog,/采集历史/);
 assert.match(fullLog,/首次获取/);
 for(const tab of ['tasks','sources','ai','overview','requirements','changes','runs']){
  const html=await (await request(path+'?k00='+tab)).text();
  assert.match(html,/data-collector-page="(?:tasks|sources|ai)"/);
  assert.equal((html.match(/aria-label="知识采集器"/g)||[]).length,1);
  assert.doesNotMatch(html,/<h2>知识采集器<\/h2>|拟定复核频率|周期自动检查（P09）|新增研究需求/);
 }

 db.close();
});
test('K00 directory shell needs rendered evidence; links stay in official document scope',async()=>{
 const root='https://sellercentral.amazon.com/help/hub/reference/external/G521?locale=en-US';
 const shell='<html><body><noscript>You need to enable JavaScript</noscript><div>Log in Sign up</div></body></html>';
 const fetcher=async()=>new Response(shell,{headers:{'content-type':'text/html'}});
 assert.equal((await checkPublicSource({url:root},fetcher)).state,'incomplete');
 const result=await checkPublicSource({url:root},fetcher,async()=>'<main><h1>Program policies</h1><a href="/help/hub/reference/external/G123">Policy</a><a href="https://evil.com/help/x">Bad</a><a href="/orders">Orders</a></main>');
 assert.equal(result.state,'initial');
 assert.equal(result.points.length,0);
 assert.deepEqual(result.links,['https://sellercentral.amazon.com/help/hub/reference/external/G123?locale=en-US']);
});

test('K00 AI active research, evidence validation, model selection, approval and audit',async()=>{
 const {handleK00Action,renderK00Review,normalizeK00Structure}=await import('../src/k00.mjs');
 const db=new DatabaseSync(':memory:');
 for(const name of ['0001_admin.sql','0004_models.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql','0022_k00_official_auto_publish.sql','0023_k00_applicability.sql','0024_k00_knowledge_questions.sql','0025_k00_research_v2.sql','0026_k00_directory_continuation.sql','0027_k00_question_ai.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();
 db.prepare("INSERT INTO model_connections(owner_id,model,provider,encrypted_config) VALUES(1,'fixture-model','fixture-provider','not-a-real-key')").run();
 const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}}};
 const origin='https://ai-2.example',path='/knowledge/organize';
 const post=(fields,callModel,owner=1,from=origin)=>handleK00Action(DB,owner,new Request(origin+path,{method:'POST',headers:{Origin:from},body:new URLSearchParams(fields)}),null,callModel);
 const root='https://sellercentral.amazon.com/help/hub/reference/external/G521?locale=en-US';
 await post({action:'source_create',title:'测试政策',url:root,marketplace:'US',kind:'政策文档',interval_hours:'168'});
 await post({action:'requirement_create',title:'政策测试',question:'核实测试统计期',marketplace:'US',module:'P06',priority:'重要'});
 const source=db.prepare('SELECT * FROM k00_sources').get(),req=db.prepare('SELECT * FROM k00_requirements').get();
 const evidence='Test-only example policy: sellers may apply an example 7 day window, except fixture-only exclusions. This is not a real Amazon policy.';
 const original=globalThis.fetch;let calls=0;
 const fake=async ({prompt,model})=>{
  calls++;assert.equal(model,'fixture-model');
  if(calls===1){assert.match(prompt,/核实测试统计期/);return {ok:true,data:{selected_ids:[source.id,'untrusted-id'],research_points:['测试'],reason:'选择官方测试目录'}}}
  const c=db.prepare('SELECT * FROM k00_rule_candidates WHERE owner_id=1').get();
  assert.ok(c);assert.match(prompt,/Test-only example policy/);
  return {ok:true,data:{items:[{candidate_id:c.id,title:'测试规则',summary:'仅测试规则',scope:'US 测试',conditions:['仅夹具'],parameters:[{name:'测试窗口',value:'7',unit:'day',window:'7 day',basis:'example 7 day window'}],exceptions:['fixture-only exclusions'],actions:['仅测试建议'],unknowns:['生效日期'],effective_date:'2026-01-01',module:'P06',quote:evidence},{candidate_id:'unknown',title:'fake',quote:'fabricated evidence'}],gaps:[]}};
 };
 try{
  globalThis.fetch=async url=>new Response(new URL(url).pathname===new URL(root).pathname?'<main><h1>Program policies</h1><a href="/help/hub/reference/external/G123">Example test policy</a></main>':'<main><h1>Example policy</h1><p>'+evidence+'</p></main>',{headers:{'Content-Type':'text/html'}});
  assert.equal((await post({action:'requirement_research',id:req.id,model:'fixture-model'},fake,2)).status,409);
  assert.equal((await post({action:'requirement_research',id:req.id,model:'fixture-model'},fake,1,'https://evil.example')).status,403);
  const result=await post({action:'requirement_research',id:req.id,model:'fixture-model'},fake);
  assert.match(result.redirect,/knowledge\/review/);assert.equal(calls,1);
  assert.ok(db.prepare('SELECT label FROM k00_document_labels').get());
  const run=db.prepare('SELECT * FROM k00_ai_runs').get();assert.equal(run.state,'complete');
  assert.equal(db.prepare('SELECT count(*) n FROM k00_ai_structures').get().n,0);
  const c=db.prepare('SELECT * FROM k00_rule_candidates').get();assert.equal(c.state,'approved');
  assert.equal(normalizeK00Structure({candidate_id:c.id,title:'bad',summary:'bad',scope:'US',quote:'not found in official source evidence'},c),null);
  assert.match(await renderK00Review(DB,1,new URL(origin+'/knowledge/review')),/AI 研究及整理记录/);
  assert.doesNotMatch(await renderK00Review(DB,2,new URL(origin+'/knowledge/review')),/fixture-model/);
  assert.equal((await post({action:'candidate_approve',id:c.id})).status,409);
  assert.match(await renderK00Review(DB,1,new URL(origin+'/knowledge/manage')),/自动通过 V1/);
  assert.match(await renderK00Review(DB,1,new URL(origin+'/knowledge/manage')),/待翻译/);
  // Seller forums are not verified official authored policy even on an Amazon domain.
  await post({action:'source_create',title:'论坛测试',url:'https://sellercentral.amazon.com/seller-forums/discussions/example',marketplace:'US',kind:'政策文档',interval_hours:'168'});
  const forum=db.prepare("SELECT * FROM k00_sources WHERE title='论坛测试'").get();
  await post({action:'source_collect',id:forum.id,revision:'1'});
  assert.equal(db.prepare('SELECT state FROM k00_rule_candidates WHERE source_id=?').get(forum.id).state,'pending');
  // Official Chinese is fetched directly, without model use.
  await post({action:'source_create',title:'中文价格政策',url:'https://sellercentral.amazon.com/help/hub/reference/external/G456?locale=en-US',marketplace:'US',kind:'政策文档',interval_hours:'168'});
  const cn=db.prepare("SELECT * FROM k00_sources WHERE title='中文价格政策'").get();
  globalThis.fetch=async url=>{assert.equal(new URL(url).searchParams.get('locale'),'zh-CN');return new Response('<main><h1>参考价与促销</h1><p>'+('这是一条测试夹具规则，参考价与促销统计条件仅用于系统验证，不是实际亚马逊政策。'.repeat(3))+'</p></main>',{headers:{'Content-Type':'text/html'}})};
  await post({action:'source_collect',id:cn.id,revision:'1'});
  const cm=db.prepare('SELECT m.* FROM k00_rule_metadata m JOIN k00_rule_candidates c ON c.id=m.candidate_id WHERE c.source_id=?').get(cn.id);
  assert.equal(cm.language,'zh-CN');assert.match(cm.modules_json,/P06/);assert.equal(calls,1);
  assert.match(await renderK00Review(DB,1,new URL(origin+'/knowledge/manage')),/官方中文/);
 }finally{globalThis.fetch=original;db.close()}
});
test('K00 automatic publication migration backfills only successfully collected official documents',()=>{
 const db=new DatabaseSync(':memory:');
 const migration=name=>readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8');
 for(const name of ['0001_admin.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql'])db.exec(migration(name));
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();
 const official='https://sellercentral.amazon.com/gp/help/external/G1701?locale=en-US';
 db.prepare("INSERT INTO k00_sources(id,owner_id,title,url,marketplace,kind) VALUES('s',1,'official',?,'US','政策文档')").run(official);
 for(const [id,state,http] of [['a','initial',200],['b','failed',403]])db.prepare("INSERT INTO k00_checks(id,owner_id,source_id,source_revision,source_url,state,http_status,note) VALUES(?,1,'s',1,?,?,?,'fixture')").run(id,official,state,http);
 for(const [id,check,url,hash] of [['1','a',official,'one'],['2','a',official,'two'],['3','b',official,'three'],['4','a','https://sellercentral.amazon.com/seller-forums/discussions/example','four']]){
  db.prepare("INSERT INTO k00_rule_candidates(id,owner_id,source_id,check_id,source_url,marketplace,kind,rule_key,content_hash,title,evidence) VALUES(?,1,'s',?,?,'US','政策文档','stable',?,'Communication policy',?)").run(id,check,url,hash,'Synthetic test proof only. '.repeat(10));
 }
 db.exec(migration('0022_k00_official_auto_publish.sql'));db.exec(migration('0022_k00_official_auto_publish.sql'));
 assert.deepEqual(db.prepare("SELECT version FROM k00_rule_candidates WHERE state='approved' ORDER BY version").all().map(x=>x.version),[1,2]);
 assert.equal(db.prepare("SELECT count(*) n FROM k00_auto_publications").get().n,2);
 assert.equal(db.prepare("SELECT count(*) n FROM k00_rule_candidates WHERE state='pending'").get().n,2);
 db.close();
});

test('AI applicability: source group, single overrides, filters, retained and isolated decisions',async()=>{
 const {handleK00Action,renderK00Management,normalizeApplicability}=await import('../src/k00.mjs');
 const db=new DatabaseSync(':memory:');
 for(const name of ['0001_admin.sql','0004_models.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql','0022_k00_official_auto_publish.sql','0023_k00_applicability.sql','0024_k00_knowledge_questions.sql','0025_k00_research_v2.sql','0026_k00_directory_continuation.sql','0027_k00_question_ai.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();
 db.prepare("INSERT INTO model_connections(owner_id,model,provider,encrypted_config) VALUES(1,'fixture-model','fixture-provider','fake')").run();
 db.prepare("INSERT INTO k00_sources(id,owner_id,title,url,marketplace,kind) VALUES('s',1,'测试官方目录',?,'US','政策文档')").run(sourceUrl);
 db.prepare("INSERT INTO k00_checks(id,owner_id,source_id,source_revision,source_url,state,http_status,note) VALUES('a',1,'s',1,?,'initial',200,'test')").run(sourceUrl);
 const evidence='Synthetic fixture rule for a promotion price. Not actual Amazon policy.';
 for(const [id,title] of [['c1','促销测试甲'],['c2','沟通测试乙'],['c3','促销测试丙']]){
  db.prepare("INSERT INTO k00_rule_candidates(id,owner_id,source_id,check_id,source_url,marketplace,kind,rule_key,content_hash,title,evidence,state,version) VALUES(?,1,'s','a',?,'US','政策文档',?,?,?,?, 'approved',1)").run(id,sourceUrl,id,id+'hash',title,evidence);
 }
 const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}}};
 const base='https://ai-2.example/knowledge/manage';
 const list=filter=>renderK00Management(DB,1,new URL(base+'?ai_status='+filter));
 let calls=0;
 const good=(id)=>({candidate_id:id,outcome:'applicable',reason:'测试理由',quote:evidence,mappings:[{module:'P06',feature:'促销价格',scenario:'设置促销时',consideration:'测试注意项'}]});
 const fake=async({prompt})=>{
  calls++;assert.match(prompt,/P14/);assert.match(prompt,/不翻译整篇规则/);
  const during=await list('all');assert.match(during,/正在分析中/);assert.match(during,/data-ai-busy="1"/);assert.match(during,/role="switch" aria-checked="true"/);
  return {ok:true,data:{items:[good('c1'),{candidate_id:'c2',outcome:'not_applicable',reason:'不存在当前功能',quote:evidence,mappings:[]}, {...good('c3'),quote:'fabricated evidence that is not present'}]}};
 };
 const post=(fields,owner=1)=>handleK00Action(DB,owner,new Request(base,{method:'POST',headers:{Origin:new URL(base).origin},body:new URLSearchParams(fields)}),null,fake);
 assert.match(await list('unjudged'),/未AI判定 \(3\)/);
 assert.match(await list('unjudged'),/role="switch" aria-checked="false"/);
 assert.equal(normalizeApplicability({...good('c1'),mappings:[{...good('c1').mappings[0],module:'P99'}]},{id:'c1',evidence}),null);
 assert.equal((await post({action:'app_group_toggle',scope:'source',id:'s',enabled:'1'},2)).status,404);
 assert.match((await post({action:'app_group_toggle',scope:'source',id:'s',enabled:'1'})).redirect,/app_run/);
 assert.equal(calls,1);
 assert.equal(db.prepare('SELECT count(*) n FROM k00_applicability_results').get().n,2);
 const judged=await list('judged');assert.match(judged,/设置促销时/);assert.match(judged,/目前不适用于 AI-2/);assert.doesNotMatch(judged,/促销测试丙/);
 assert.match(await list('unjudged'),/促销测试丙/);
 assert.match(await list('unjudged'),/分析失败 · 可重试/);
 assert.match(judged,/已完成/);
 assert.match(await renderK00Management(DB,1,new URL('https://ai-2.example/knowledge/manage?ai_status=judged')),/设置促销时/);
 await post({action:'app_group_toggle',scope:'source',id:'s',enabled:'0'});assert.equal(calls,1);assert.match(await list('judged'),/已AI判定 \(2\)/);
 await post({action:'app_single_toggle',id:'c3',enabled:'1'});assert.equal(calls,2);assert.equal(db.prepare('SELECT enabled FROM k00_applicability_switches WHERE candidate_id=?').get('c3').enabled,1);
 assert.equal(db.prepare('SELECT count(*) n FROM k00_applicability_results').get().n,2);
 assert.doesNotMatch(await renderK00Management(DB,2,new URL(base)),/促销测试甲/);
 db.prepare("INSERT INTO k00_ai_runs(id,owner_id,kind,target_id,marketplace,model,provider,state,created_at,plan_json,result_json) VALUES('stale',1,'applicability','c3','US','fixture-model','fixture-provider','running',unixepoch()-190,?,?)").run(JSON.stringify({selected_ids:['c3']}),JSON.stringify({active_ids:['c3']}));
 db.prepare("UPDATE k00_ai_runs SET created_at=unixepoch()-200 WHERE id<>'stale'").run();
 assert.match(await list('unjudged'),/分析超时 · 可重试/);
 assert.match(await list('unjudged'),/data-ai-busy="0"/);
 db.close();
});

test('knowledge stable identifiers, applicability filters, recoverable bulk actions and problem references',async()=>{
 const {handleK00Action,renderK00Management,renderK00Questions}=await import('../src/k00.mjs');
 const db=new DatabaseSync(':memory:');
 const names=['0001_admin.sql','0004_models.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql','0022_k00_official_auto_publish.sql','0023_k00_applicability.sql','0024_k00_knowledge_questions.sql'];
 const migration=name=>db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 for(const name of names.slice(0,-1))migration(name);
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();
 db.prepare("INSERT INTO k00_sources(id,owner_id,title,url,marketplace,kind) VALUES('s',1,'测试官方目录',?,'US','政策文档')").run(sourceUrl);
 db.prepare("INSERT INTO k00_checks(id,owner_id,source_id,source_revision,source_url,state,http_status,note) VALUES('a',1,'s',1,?,'initial',200,'test')").run(sourceUrl);
 const evidence='Synthetic fixture rule for a promotion price. Not actual Amazon policy.';
 const insert=(id,key,title,version)=>db.prepare("INSERT INTO k00_rule_candidates(id,owner_id,source_id,check_id,source_url,marketplace,kind,rule_key,content_hash,title,evidence,state,version) VALUES(?,1,'s','a',?,'US','政策文档',?,?,?,?, 'approved',?)").run(id,sourceUrl,key,id+'hash',title,evidence,version);
 insert('c1','stable1','促销测试甲',1);insert('c2','stable2','无关测试乙',1);
 migration(names.at(-1));migration(names.at(-1));migration("0027_k00_question_ai.sql");
 const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}}};
 const origin='https://ai-2.example',base=origin+'/knowledge/manage',qb=origin+'/knowledge/questions';
 const post=(url,fields,owner=1)=>handleK00Action(DB,owner,new Request(url,{method:'POST',headers:{Origin:origin},body:new URLSearchParams(fields)}));
 const page=s=>renderK00Management(DB,1,new URL(base+s));
 const no=db.prepare("SELECT number FROM k00_knowledge_catalog WHERE rule_key='stable1'").get().number;
 const no2=db.prepare("SELECT number FROM k00_knowledge_catalog WHERE rule_key='stable2'").get().number;
 assert.equal(no,1);assert.equal(no2,2);
 assert.match(await page(''),/K000001/);assert.match(await page(''),/data-select-all/);
 insert('v2','stable1','促销测试新版本',2);
 assert.match(await page(''),/促销测试新版本/);assert.doesNotMatch(await page(''),/促销测试甲/);
 assert.equal(db.prepare("SELECT number FROM k00_knowledge_catalog WHERE rule_key='stable1'").get().number,no);
 db.prepare("INSERT INTO k00_ai_runs(id,owner_id,kind,target_id,marketplace,model,provider,state) VALUES('r',1,'applicability','v2','US','fixture','fixture','complete')").run();
 const save=(id,outcome,mappings)=>db.prepare("INSERT INTO k00_applicability_results(candidate_id,owner_id,content_hash,run_id,outcome,payload_json) VALUES(?,1,?,'r',?,?)").run(id,id+'hash',outcome,JSON.stringify({outcome,reason:'测试',quote:evidence,mappings}));
 save('v2','applicable',[{module:'P06',feature:'促销',scenario:'测试',consideration:'注意'}]);save('c2','not_applicable',[]);
 const p6=await page('?scope=P06');assert.match(p6,/促销测试新版本/);assert.doesNotMatch(p6,/无关测试乙/);
 assert.match(await page('?scope=not_applicable'),/无关测试乙/);assert.doesNotMatch(await page('?scope=not_applicable'),/促销测试新版本/);
 const created=await post(qb,[['action','question_create'],['question','产品处于什么阶段？'],['modules','P02'],['modules','P03'],['knowledge_ids',String(no)]]);
 assert.equal(created.redirect,'/knowledge/questions');
 const questions=()=>renderK00Questions(DB,1,new URL(qb));
 const html=await questions();assert.match(html,/Q000001/);assert.match(html,/产品处于什么阶段/);assert.match(html,/P02/);assert.match(html,/K000001/);
 assert.equal((await post(qb,[['action','question_create'],['question','无效'],['knowledge_ids','999']])).status,409);
 // The question list no longer loads a catalog-wide select or persistent editor.
 assert.doesNotMatch(html,/name="question"|<select name="knowledge_ids"|需要调用的页面（可多选）/);
 assert.match(await renderK00Questions(DB,1,new URL(qb+'?new=1')),/name="question"/);
 assert.match(await renderK00Questions(DB,1,new URL(qb+'?link=1&kq=促销')),/促销测试新版本/);
 assert.equal((await post(qb,[['action','question_rename'],['number','1'],['question','产品运营阶段如何判断？']])).redirect,qb.replace(origin,''));
 assert.match(await questions(),/产品运营阶段如何判断/);
 assert.match(await questions(),/K000001/);
 assert.equal((await post(qb,[['action','question_links'],['number','1'],['module_codes','P02、P06'],['knowledge_codes','K000001，K000002']])).redirect,'/knowledge/questions?link=1&notice=linked');
 assert.match(await renderK00Questions(DB,1,new URL(qb+'?module=P06&mapping=ready')),/Q000001/);
 assert.doesNotMatch(await renderK00Questions(DB,1,new URL(qb+'?module=P03')),/产品运营阶段如何判断/);
 assert.equal((await post(qb,[['action','question_links'],['number','1'],['module_codes','P99'],['knowledge_codes','K000001']])).status,400);
 assert.equal((await post(qb,[['action','question_links'],['number','1'],['module_codes','P02'],['knowledge_codes','K000001']],2)).status,404);
 assert.equal((await post(qb,[['action','question_link_add'],['number','1'],['knowledge_id','999']])).status,409);
 for(let i=0;i<65;i++)db.prepare("INSERT INTO k00_questions(owner_id,question) VALUES(1,?)").run("其他问题"+i);
 const questionPage2=await renderK00Questions(DB,1,new URL(qb+'?page=2'));
 assert.match(questionPage2,/共 66 条/);assert.match(questionPage2,/第 2\/2 页/);assert.doesNotMatch(questionPage2,/产品运营阶段如何判断/);

 assert.equal((await post(base,[['action','knowledge_delete'],['knowledge_ids',String(no)],['knowledge_ids','999']])).status,409);
 assert.match(await page(''),/促销测试新版本/);
 assert.match((await post(base,[['action','knowledge_delete'],['knowledge_ids',String(no)]])).redirect,/notice=bulk/);
 assert.doesNotMatch(await page(''),/促销测试新版本/);assert.match(await page('?catalog=deleted'),/促销测试新版本/);
 assert.match(await questions(),/已删除/);assert.match(await questions(),/K000001/);
 await post(base,[['action','knowledge_restore'],['knowledge_ids',String(no)]]);
 assert.match(await page(''),/促销测试新版本/);
 await post(base,[['action','knowledge_archive'],['knowledge_ids',String(no2)]]);
 assert.match(await page('?catalog=archived'),/无关测试乙/);
 await post(base,[['action','knowledge_disable_ai'],['knowledge_ids',String(no)]]);
 assert.equal(db.prepare("SELECT enabled FROM k00_applicability_switches WHERE candidate_id='v2'").get().enabled,0);
 assert.equal(db.prepare("SELECT count(*) n FROM k00_rule_candidates").get().n,3);
 assert.equal((await post(base,[['action','knowledge_delete'],['knowledge_ids',String(no)]],2)).status,409);
 // Large catalog: only one database page is rendered; full text appears on demand.
 for(let i=0;i<1250;i++)insert('bulk'+i,'bulk'+i,'批量库存样本 '+String(i).padStart(4,'0'),1);
 const compact=await page('?size=20');
 assert.match(compact,/共 1251 条/);
 assert.equal((compact.match(/data-knowledge-check/g)||[]).length,20);
 assert.doesNotMatch(compact,/Synthetic fixture rule for a promotion price/);
 assert.equal(((await page('?size=20&page=63')).match(/data-knowledge-check/g)||[]).length,11);
 assert.match(await page('?detail=K000001'),/Synthetic fixture rule for a promotion price/);
 assert.match(await page('?q=批量库存样本%200001'),/共 1 条/);
 assert.match(await page('?q=批量库存样本%200001'),/批量库存样本 0001/);
 assert.equal((await post(base+'?q=批量库存样本',[['action','knowledge_archive'],['selection_all','1']])).redirect.includes('notice=bulk'),true);
 assert.equal(db.prepare("SELECT count(*) n FROM k00_knowledge_catalog WHERE state='archived'").get().n,1251);
 assert.equal(db.prepare("SELECT state FROM k00_knowledge_catalog WHERE number=1").get().state,'active');
 assert.equal(db.prepare("SELECT count(*) n FROM k00_rule_candidates").get().n,1253);

 db.close();
});

test('K00 V2 autonomous research runs bounded discovery, real evidence, dedup and official/manual split',async()=>{
 const {handleK00Action,renderK00,renderK00Management,renderK00Review,runK00ResearchTick,researchUrl}=await import('../src/k00.mjs');
 const db=new DatabaseSync(':memory:');
 for(const f of ['0001_admin.sql','0004_models.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql','0022_k00_official_auto_publish.sql','0023_k00_applicability.sql','0024_k00_knowledge_questions.sql','0025_k00_research_v2.sql','0026_k00_directory_continuation.sql','0027_k00_question_ai.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();db.prepare("INSERT INTO model_connections(owner_id,model,provider,encrypted_config) VALUES(1,'fixture','火山方舟','fixture')").run();
 const DB={prepare(sql){return{bind(...args){const s=db.prepare(sql);return{all(){return{results:s.all(...args)}},run(){return{meta:s.run(...args)}},first(){return s.get(...args)}}}}}};
 const origin='https://ai-2.example',path=origin+'/knowledge/organize';
 const post=(fields)=>handleK00Action(DB,1,new Request(path,{method:'POST',headers:{Origin:origin},body:new URLSearchParams(fields)}),null,model);
 const official='https://sellercentral.amazon.com/help/hub/reference/external/GTEST';
 const third='https://github.com/fixture/public-research';
 const quote='Fixture-only promotion policy, example evidence for a test eligibility condition.';
 const other='Fixture-only independent inventory method, evidence for a test forecasting condition.';
 let calls=0,reads=0;
 const model=async args=>{calls++;if(args.webSearch)return {ok:true,data:{citations:[{url:official,title:'测试官方政策'},{url:third,title:'测试公开方法'},{url:'https://127.0.0.1/private',title:'unsafe'},{url:official,title:'重复'}]}};
  if(args.prompt.includes('主动总结最多3个'))return {ok:true,data:{tasks:[{title:'价格研究',goal:'测试知识缺口',modules:['P06']}]}};
  const isOfficial=args.prompt.includes(official);
  return {ok:true,data:{items:[{title:isOfficial?'官方测试规则':'第三方测试方法',summary:'仅供测试',outcome:'applicable',reason:'测试理由',quote:isOfficial?quote:other,mappings:[{module:isOfficial?'P06':'P07',feature:'测试功能',scenario:'测试运营场景',consideration:'测试注意事项'}]}]}};
 };
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async url=>{
   const u=new URL(url);if(u.hostname==='cloudflare-dns.com')return new Response(JSON.stringify({Status:0,Answer:u.searchParams.get('type')==='A'?[{type:1,data:'140.82.112.3'}]:[]}),{headers:{'Content-Type':'application/json'}});
   if(u.pathname==='/robots.txt')return new Response(null,{status:404});
   reads++;
   return new Response('<main><h1>Fixture</h1><p>'+(u.hostname==='github.com'?other:quote)+'</p><p>'+('Additional testing context, not a real Amazon policy. '.repeat(4))+'</p></main>',{headers:{'Content-Type':'text/html'}});
  };
  assert.equal(researchUrl('https://127.0.0.1/x'),null);
  assert.equal(researchUrl('https://ai-2.sorilo-uk.com/knowledge'),null);
  assert.match((await post({action:'research_generate'})).redirect,/generated=1/);
  assert.match((await post({action:'research_generate'})).redirect,/generated=0/);
  assert.match(await renderK00(DB,1,new URL(path)),/价格研究/);
  assert.match((await post({action:'research_create',title:'人工研究',goal:'测试',marketplace:'US'})).redirect,/task=/);
  const t=db.prepare("SELECT number FROM k00_research_tasks WHERE title='人工研究'").get();
  await post({action:'research_start',number:String(t.number)});
  const tick=()=>runK00ResearchTick(DB,(_owner,args)=>model(args));
  await tick();
  assert.equal(db.prepare('SELECT count(*) n FROM k00_research_queue').get().n,2);
  await tick();await tick();await tick();
  const task=db.prepare('SELECT * FROM k00_research_tasks WHERE number=?').get(t.number);
  assert.equal(task.state,'complete',task.note);assert.equal(task.useful,2);assert.equal(reads,2);
  assert.equal(db.prepare("SELECT state FROM k00_rule_candidates WHERE title='官方测试规则'").get().state,'approved');
  assert.equal(db.prepare("SELECT state FROM k00_rule_candidates WHERE title='第三方测试方法'").get().state,'pending');
  const sourcesPage=await renderK00(DB,1,new URL(path+'?k00=sources'));
  assert.match(sourcesPage,/data-collector-page="sources"/);
  assert.match(sourcesPage,/已读 1\/1/);
  assert.match(sourcesPage,/第三方公开知识/);
  const recordsPage=await renderK00(DB,1,new URL(path+'?k00=ai'));
  assert.match(recordsPage,/data-collector-page="ai"/);
  assert.match(recordsPage,/第三方测试方法/);
  assert.match(recordsPage,/官方测试规则/);
  assert.doesNotMatch(recordsPage,/K00 · 公开来源与采集记录/);
  const review=await renderK00Review(DB,1,new URL(origin+'/knowledge/review'));assert.match(review,/第三方测试方法/);assert.match(review,/测试运营场景/);
  const knowledge=await renderK00Management(DB,1,new URL(origin+'/knowledge/manage'));assert.match(knowledge,/官方测试规则/);assert.doesNotMatch(knowledge,/第三方测试方法/);
  const candidate=db.prepare("SELECT c.id,z.run_id FROM k00_rule_candidates c JOIN k00_ai_structures z ON z.candidate_id=c.id WHERE c.title='第三方测试方法'").get();
  const approved=await handleK00Action(DB,1,new Request(origin+'/knowledge/review',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({action:'candidate_approve',id:candidate.id,ai_run_id:candidate.run_id})}));
  assert.match(approved.redirect,/knowledge\/manage/);assert.match(await renderK00Management(DB,1,new URL(origin+'/knowledge/manage')),/第三方测试方法/);
  await post({action:'research_create',title:'不同的运营问题',marketplace:'US'});
  const t2=db.prepare("SELECT number FROM k00_research_tasks WHERE title='不同的运营问题'").get();
  await post({action:'research_start',number:String(t2.number)});
  await tick();await tick();await tick();await tick();
  assert.equal(reads,2);assert.equal(db.prepare('SELECT count(*) n FROM k00_rule_candidates').get().n,2);
  assert.equal(db.prepare('SELECT useful FROM k00_research_tasks WHERE number=?').get(t2.number).useful,0);
  const fresh='https://github.com/fixture/fresh-research';
  const originalMock=globalThis.fetch;
  let searchRound=0;
  globalThis.fetch=async url=>{
   const u=new URL(url);
   if(u.hostname==='api.crossref.org'){
    const term=u.searchParams.get('query.bibliographic');
    const urls=term.includes('lifecycle')?['https://research.example.org/lifecycle','https://research.example.org/lifecycle-method']:searchRound===0?['https://research.example.org/first']: [fresh];
    return new Response(JSON.stringify({message:{items:urls.map(url=>({title:['公开研究'],resource:{primary:{URL:url}}}))}}));
   }
   if(u.hostname==='en.wikipedia.org'||u.hostname==='api.github.com')return new Response('{}');
   return originalMock(url);
  };
  const noSearch=async args=>args.webSearch?{ok:false,code:'no_citations',searched:0}:args.prompt.includes('没有联网工具')?{ok:true,data:{search_terms:['inventory forecasting']}}:model(args);
  await post({action:'research_create',title:'联网失败回退测试',marketplace:'US'});
  const t3=db.prepare("SELECT number FROM k00_research_tasks WHERE title='联网失败回退测试'").get();
  await post({action:'research_start',number:String(t3.number)});
  const manualStep=await handleK00Action(DB,1,new Request(path,{method:'POST',headers:{Origin:origin},body:new URLSearchParams({action:'research_step',number:String(t3.number)})}),null,noSearch);
  assert.match(manualStep.redirect,/notice=step#research-detail/);
  assert.match(db.prepare('SELECT note FROM k00_research_tasks WHERE number=?').get(t3.number).note,/已改用独立公开索引/);
  const page=await renderK00(DB,1,new URL(path+'?k00=tasks&task='+t3.number));assert.match(page,/id="research-detail"/);assert.match(page,/真实正文/);assert.ok(page.indexOf('id="research-detail"')<page.indexOf('data-research-progress'));
  db.prepare("UPDATE k00_research_tasks SET lease_until=unixepoch()+60 WHERE number=?").run(t3.number);
  const busy=await post({action:'research_step',number:String(t3.number)});assert.match(busy.redirect,/notice=busy#research-detail/);
  db.prepare("UPDATE k00_research_tasks SET state='failed',lease_until=0,docs_processed=1 WHERE number=?").run(t3.number);
  db.prepare("UPDATE k00_research_queue SET state='failed',note='跳转不在同站公开文档范围，请人工核实' WHERE task_no=?").run(t3.number);
  const oldNotePage=await renderK00(DB,1,new URL(path+"?k00=tasks&task="+t3.number));assert.match(oldNotePage,/已跳过/);assert.doesNotMatch(oldNotePage,/请人工核实/);
  searchRound=1;
  const retry=await handleK00Action(DB,1,new Request(path,{method:'POST',headers:{Origin:origin},body:new URLSearchParams({action:'research_retry',number:String(t3.number)})}),null,noSearch);
  assert.match(retry.redirect,/notice=step/);
  const queued=db.prepare("SELECT q.state,q.note,d.url FROM k00_research_queue q JOIN k00_research_documents d ON d.id=q.document_id WHERE q.task_no=?").all(t3.number);
  assert.ok(queued.some(r=>r.state==='failed'));assert.ok(queued.some(r=>r.state==='queued'&&r.url===fresh&&r.note.includes('真实联网候选')));
  assert.ok(!queued.some(r=>r.url===official||r.url===third));
  await runK00ResearchTick(DB,(_owner,args)=>noSearch(args));
  assert.equal(db.prepare("SELECT state FROM k00_research_queue WHERE task_no=? AND document_id=(SELECT id FROM k00_research_documents WHERE url=?)").get(t3.number,fresh).state,'complete');
  await post({action:'research_create',title:'产品生命周期研究',goal:'运营阶段和销量判断',marketplace:'US',max_docs:'2',max_sources:'1'});
  const t4=db.prepare("SELECT number FROM k00_research_tasks WHERE title='产品生命周期研究'").get();
  const old=db.prepare('SELECT id FROM k00_research_documents ORDER BY id LIMIT 2').all();
  for(const d of old)db.prepare("INSERT INTO k00_research_queue(task_no,document_id,owner_id,state,note,updated_at) VALUES(?,?,1,'failed','旧失败',unixepoch())").run(t4.number,d.id);
  db.prepare("UPDATE k00_research_tasks SET state='failed',phase='discover',docs_processed=0,ai_calls=0 WHERE number=?").run(t4.number);
  let searchCalls=0;
  const toolClosed=async args=>{searchCalls++;return args.webSearch?{ok:false,code:'http_404',providerCode:'ToolNotOpen'}:{ok:true,data:{search_terms:['product lifecycle marketing']}}};
  const recover=await handleK00Action(DB,1,new Request(path,{method:'POST',headers:{Origin:origin},body:new URLSearchParams({action:'research_retry',number:String(t4.number)})}),null,toolClosed);
  assert.match(recover.redirect,/notice=step/);assert.equal(searchCalls,2);
  const q4=db.prepare("SELECT q.state,q.note,d.url FROM k00_research_queue q JOIN k00_research_documents d ON d.id=q.document_id WHERE q.task_no=?").all(t4.number);
  assert.equal(q4.length,4);assert.equal(q4.filter(x=>x.state==='failed').length,2);
  assert.equal(q4.filter(x=>x.state==='queued'&&x.url.startsWith('https://research.example.org/')).length,2);
  assert.match(db.prepare('SELECT note FROM k00_research_tasks WHERE number=?').get(t4.number).note,/独立公开索引，新增 2/);



 }finally{globalThis.fetch=original;db.close()}
});


test('K00 search request requires a real tool and only accepts provider citations',async()=>{
 const {callP03Model}=await import('../src/worker.mjs');
 const original=globalThis.fetch,row={model:'fixture',provider:'火山方舟'};
 try{
  globalThis.fetch=async(_url,init)=>{const body=JSON.parse(init.body);assert.equal(body.tool_choice,'required');assert.equal(body.tools[0].type,'web_search');assert.equal(body.max_output_tokens,1500);return Response.json({output:[{type:'message',content:[{type:'output_text',text:'unverified https://example.com/',annotations:[{type:'url_citation',url:'https://developer-docs.amazon.com/sp-api/docs/onboarding-overview',title:'Official'}, {type:'url_citation',url_citation:{url:'https://github.com/fixture/project',title:'GitHub'}}]}]}]})};
  const found=await callP03Model(row,'fixture-key','test',1500,true);assert.equal(found.ok,true);assert.equal(found.data.citations.length,2);
  globalThis.fetch=async()=>Response.json({output:[{type:'message',content:[{type:'output_text',text:'https://example.com/'}]}],usage:{tool_usage:{web_search:0}}});
  const absent=await callP03Model(row,'fixture-key','test',1500,true);assert.equal(absent.code,'no_citations');assert.equal(absent.searched,0);
  globalThis.fetch=async()=>Response.json({error:{code:'InvalidParameter',message:'do not store raw provider error'}},{status:400});
  const bad=await callP03Model(row,'fixture-key','test',1500,true);assert.equal(bad.code,'http_400');assert.equal(bad.providerCode,'InvalidParameter');
 }finally{globalThis.fetch=original}
});

test('model-rejected oversized output budget retries once, preserves request, and does not retry unrelated errors',async()=>{
 const {callP03Model}=await import('../src/worker.mjs');
 const row={provider:'火山方舟',model:'fixture'},original=globalThis.fetch;
 const reply=()=>Response.json({output:[{type:'message',content:[{type:'output_text',text:'{"ok":true}'}]}]});
 try{
  for(const requested of [60000000,500000]){
   const seen=[];
   globalThis.fetch=async(_url,init)=>{const body=JSON.parse(init.body);seen.push(body);return seen.length===1?Response.json({error:{code:'InvalidParameter',message:'invalid request parameter'}},{status:400}):reply()};
   const result=await callP03Model(row,'fixture','question',6000,false,{inputChars:0,outputTokens:requested});
   assert.equal(result.ok,true);assert.equal(seen.length,2);assert.equal(seen[0].max_output_tokens,requested);assert.equal(seen[1].max_output_tokens,6000);assert.deepEqual(seen[0].input,seen[1].input);assert.equal(result.requestMeta.parameterFallback,true);assert.equal(result.requestMeta.effectiveOutputTokens,6000);
  }
  let calls=0;
  globalThis.fetch=async(_url,init)=>{calls++;assert.equal(Object.hasOwn(JSON.parse(init.body),'max_output_tokens'),false);return reply()};
  assert.equal((await callP03Model(row,'fixture','question',6000,false,{inputChars:0,outputTokens:0})).ok,true);assert.equal(calls,1);
  calls=0;globalThis.fetch=async()=>{calls++;return Response.json({error:{code:'InvalidParameter',param:'tool_choice',message:'tool_choice not supported'}},{status:400})};
  assert.equal((await callP03Model(row,'fixture','question',6000,true,{inputChars:0,outputTokens:500000})).ok,false);assert.equal(calls,1);
  calls=0;globalThis.fetch=async()=>{calls++;return Response.json({error:{code:'Unauthorized'}},{status:401})};
  assert.equal((await callP03Model(row,'fixture','question',6000,false,{inputChars:0,outputTokens:500000})).code,'http_401');assert.equal(calls,1);
 }finally{globalThis.fetch=original}
});

test('K00 directory resumes beyond 50, deduplicates locales, keeps old queue and respects daily budget',async()=>{
 const {handleK00Action,renderK00,runK00ResearchTick}=await import('../src/k00.mjs');
 const db=new DatabaseSync(':memory:');
 for(const f of ['0001_admin.sql','0004_models.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql','0022_k00_official_auto_publish.sql','0023_k00_applicability.sql','0024_k00_knowledge_questions.sql','0025_k00_research_v2.sql','0026_k00_directory_continuation.sql','0027_k00_question_ai.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();db.prepare("INSERT INTO model_connections(owner_id,model,provider,encrypted_config) VALUES(1,'fixture','火山方舟','fixture')").run();
 const DB={prepare(sql){return{bind(...args){const s=db.prepare(sql);return{all(){return{results:s.all(...args)}},run(){return{meta:s.run(...args)}},first(){return s.get(...args)}}}}}};
 const origin='https://ai-2.example',path=origin+'/knowledge/organize',base='https://sellercentral.amazon.com/help/hub/reference/external/';
 let calls=0,reads=0;
 const model=async()=>{calls++;return {ok:true,data:{items:[]}}};
 const post=(fields)=>handleK00Action(DB,1,new Request(path,{method:'POST',headers:{Origin:origin},body:new URLSearchParams(fields)}),null,model);
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async raw=>{reads++;const u=new URL(raw);const links=u.pathname.endsWith('/G521')?'<a href="'+base+'GNEW?locale=en-US">new</a><a href="'+base+'GNEW?locale=zh-CN">duplicate</a>':'';
   return new Response('<main><h1>Fixture directory article</h1><p>'+('Fixture text for verification only. '.repeat(12))+'</p>'+links+'</main>',{headers:{'Content-Type':'text/html'}})};
  await post({action:'source_create',title:'多轮目录测试',url:base+'G521?locale=en-US',marketplace:'US',kind:'政策文档',interval_hours:'168'});
  const source=db.prepare('SELECT id,revision FROM k00_sources').get();
  for(let i=0;i<55;i++)db.prepare("INSERT INTO k00_collection_pages(id,owner_id,source_id,source_revision,url,state) VALUES(?,1,?,?,?,'queued')").run('p'+i,source.id,source.revision,base+'G'+(1000+i)+'?locale=en-US');
  db.prepare("INSERT INTO k00_collection_pages(id,owner_id,source_id,source_revision,url,state) VALUES('dup',1,?,?,?,'queued')").run(source.id,source.revision,base+'G1000?locale=zh-CN');
  // Simulate the already-running legacy task and its persisted completed document.
  db.prepare("INSERT INTO k00_research_tasks(owner_id,title,goal,origin,source_id,state,phase,docs_processed,ai_calls,deadline) VALUES(1,'旧目录','旧任务','source',?,'running','collect',1,1,unixepoch()+3600)").run(source.id);
  db.prepare("INSERT INTO k00_research_documents(id,owner_id,url,marketplace,title,source_id,state) VALUES('existing',1,?,'US','旧文档',?,'read')").run(base+'G1000?locale=en-US',source.id);
  db.prepare("INSERT INTO k00_research_queue(task_no,document_id,owner_id,state) VALUES(1,'existing',1,'complete')").run();
  const tick=()=>runK00ResearchTick(DB,(_owner,args)=>model(args));
  await tick();
  assert.equal(db.prepare('SELECT count(*) n FROM k00_directory_frontier').get().n,56);
  assert.equal(db.prepare("SELECT state FROM k00_research_queue WHERE document_id='existing'").get().state,'complete');
  assert.equal(db.prepare('SELECT count(*) n FROM k00_research_queue').get().n,50);
  await post({action:'research_pause',number:'1'});
  const before=reads;await tick();assert.equal(reads,before);
  await post({action:'research_start',number:'1'});
  for(let i=0;i<49;i++)await tick();
  assert.equal(db.prepare('SELECT round_no FROM k00_directory_runs').get().round_no,2);
  assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'running');
  assert.ok(db.prepare('SELECT count(*) n FROM k00_research_queue').get().n>50);
  // Lower quota to current usage, wait automatically and honor a manual pause.
  const used=db.prepare('SELECT docs,ai FROM k00_directory_daily').get();
  await post({action:'research_directory_limits',max_docs:String(used.docs),max_ai:'100'});
  await tick();assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'daily_wait');
  db.prepare("UPDATE k00_directory_daily SET day='2000-01-01'").run();
  db.prepare("UPDATE k00_directory_runs SET resume_day='2000-01-01'").run();
  await tick();assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'running');
  const today=db.prepare("SELECT docs FROM k00_directory_daily WHERE day<>'2000-01-01'").get();
  await post({action:'research_directory_limits',max_docs:String(today.docs),max_ai:'100'});
  await tick();assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'daily_wait');
  await post({action:'research_pause',number:'1'});assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'paused');
  db.prepare("UPDATE k00_directory_runs SET resume_day='2000-01-01'").run();
  await tick();assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'paused');
  await post({action:'research_directory_limits',max_docs:'100',max_ai:'100'});
  await post({action:'research_start',number:'1'});
  for(let i=0;i<15;i++)await tick();
  assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'complete');
  assert.equal(db.prepare('SELECT count(*) n FROM k00_directory_frontier').get().n,57);
  assert.equal(db.prepare("SELECT count(*) n FROM k00_research_queue WHERE state='complete'").get().n,57);
  const html=await renderK00(DB,1,new URL(path+'?k00=tasks&task=1'));
  assert.match(html,/目录总体（已发现） 57\/57/);
  assert.match(html,/第 2 轮/);
  const second=await post({action:'research_source',id:source.id});
  assert.match(second.redirect,/task=1/);assert.equal(db.prepare('SELECT count(*) n FROM k00_research_tasks').get().n,1);
 }finally{globalThis.fetch=original;db.close()}
});

test('question AI assistance maps verified live knowledge, identifies gaps and prepares one bounded research draft',async()=>{
 const {handleK00Action,renderK00Questions,renderK00Management,renderK00}=await import('../src/k00.mjs');
 const db=new DatabaseSync(':memory:');
 for(const m of ['0001_admin.sql','0004_models.sql','0019_k00_official_rules.sql','0020_k00_collection_review.sql','0021_k00_ai_research.sql','0022_k00_official_auto_publish.sql','0023_k00_applicability.sql','0024_k00_knowledge_questions.sql','0025_k00_research_v2.sql','0026_k00_directory_continuation.sql','0027_k00_question_ai.sql','0028_ai_capability_versions.sql','0029_ai_request_limits.sql'])db.exec(readFileSync(new URL('../migrations/'+m,import.meta.url),'utf8'));
 db.prepare('INSERT INTO admin(id) VALUES(1)').run();
 db.prepare("INSERT INTO model_connections(owner_id,model,provider,encrypted_config) VALUES(1,'fixture','fixture','fake')").run();
 db.prepare("INSERT INTO k00_sources(id,owner_id,title,url,marketplace,kind) VALUES('s',1,'官方目录',?,'US','政策文档')").run(sourceUrl);
 db.prepare("INSERT INTO k00_checks(id,owner_id,source_id,source_revision,source_url,state,http_status,note) VALUES('a',1,'s',1,?,'initial',200,'test')").run(sourceUrl);
 const evidence='Synthetic fixture rule: promotion price must be checked before a deal. Not actual Amazon policy.';
 db.prepare("INSERT INTO k00_rule_candidates(id,owner_id,source_id,check_id,source_url,marketplace,kind,rule_key,content_hash,title,evidence,state,version) VALUES('c1',1,'s','a',?,'US','政策文档','promotion-key','hash','促销价格判断',?,'approved',1)").run(sourceUrl,evidence);
 const DB={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {all(){return {results:s.all(...args)}},run(){return {meta:s.run(...args)}},first(){return s.get(...args)}}}}},batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const base='https://ai-2.example/knowledge/questions',origin=new URL(base).origin;
 const post=(fields,model,owner=1)=>handleK00Action(DB,owner,new Request(base,{method:'POST',headers:{Origin:origin},body:new URLSearchParams(fields)}),null,model);
 await post({action:'question_create',question:'当前产品是否可以促销？',modules:'P03'});
 const number=db.prepare('SELECT number FROM k00_knowledge_catalog').get().number;
 let calls=0;
 const fake=async({prompt})=>{
  calls++;if(prompt.includes('问题路由助手'))return {ok:true,data:{modules:['P06','P02'],terms:['促销','promotion'],data_needs:['当前价格、近期销量'],knowledge_needs:['促销资格判断'],dimensions:[{title:'促销判断',module:'P06',mode:'judge',fields:[{name:'日常售价',period:'促销前当前时点',grain:'ASIN/站点',purpose:'核验价格'}],method:'核验售价与活动资格',standard_need:'促销资格判断',output:'促销资格状态'},{title:'经营趋势',module:'P02',mode:'judge',fields:[{name:'销量',period:'待确认',grain:'ASIN/站点',purpose:'趋势判断'}],method:'比较近期销量',standard_need:'经营趋势判定标准',output:'趋势状态'}],workflow:['先核验促销条件，再结合经营趋势','依据不足时保留待确认状态']}};
  assert.match(prompt,/promotion price/);
  return {ok:true,data:{matches:[{dimension_id:'D01',number,quote:'promotion price must be checked before a deal',reason:'需要核对促销价格',criterion:'促销前核验促销价格',coverage:'full'},{dimension_id:'D02',number:999,quote:'promotion price must be checked before a deal',reason:'虚构编号',criterion:'虚构标准',coverage:'full'},{dimension_id:'D02',number,quote:'promotion price must be checked before a deal',reason:'数字无证据',criterion:'销量增长超过30%时判定成功',coverage:'full'}],gaps:['资格及例外规则尚未检索到']}};
 };
 assert.equal((await post({action:'question_ai_analyze',number:'1'},fake,2)).status,404);
 assert.match((await post({action:'question_ai_analyze',number:'1'},fake)).redirect,/assist=1/);
 assert.equal(calls,2);
 const row=db.prepare('SELECT * FROM k00_questions WHERE number=1').get();
 assert.deepEqual(JSON.parse(row.modules_json),['P03','P06','P02']);
 assert.deepEqual(JSON.parse(row.knowledge_json),[number]);
 const ai=db.prepare('SELECT * FROM k00_question_ai WHERE question_no=1').get();
 assert.equal(ai.state,'partial');assert.equal(JSON.parse(ai.payload_json).invalid,2);const logic=JSON.parse(ai.payload_json);assert.equal(logic.logicVersion,2);assert.equal(logic.dimensions[0].criteria[0].number,number);assert.equal(logic.dimensions[1].criteria.length,0);assert.ok(logic.gaps.some(g=>g.includes('经营趋势')));
 const panel=await renderK00Questions(DB,1,new URL(base+'?assist=1'));
 assert.match(panel,/分析逻辑模板/);assert.match(panel,/日常售价/);assert.match(panel,/ASIN\/站点/);assert.match(panel,/促销前核验促销价格/);assert.match(panel,/综合判断顺序/);assert.match(panel,/标准待补齐/);assert.doesNotMatch(panel,/虚构标准|销量增长超过30%/);assert.match(panel,/生成补采研究任务/);assert.match(panel,/K000001/);
 await post({action:'question_ai_research',number:'1'});await post({action:'question_ai_research',number:'1'});
 assert.equal(db.prepare('SELECT count(*) n FROM k00_research_tasks').get().n,1);
 assert.equal(db.prepare('SELECT state FROM k00_research_tasks').get().state,'draft');
 assert.match(await renderK00Questions(DB,1,new URL(base+'?assist=1')),/查看研究任务/);
 // Explicit approval creates one canonical K number, protects historical versions, does not certify missing criteria.
 const publish=()=>post({action:'question_logic_publish',number:'1',run_id:db.prepare('SELECT run_id FROM k00_question_ai WHERE question_no=1').get().run_id});
 assert.match(panel,/确认逻辑并入库/);
 assert.equal((await post({action:'question_logic_publish',number:'1',run_id:'stale'})).status,409);
 assert.equal((await post({action:'question_logic_publish',number:'1',run_id:ai.run_id},null,2)).status,409);
 assert.match((await publish()).redirect,/logic_saved/);
 assert.match((await publish()).redirect,/logic_saved/);
 const saved=db.prepare("SELECT * FROM k00_knowledge_catalog WHERE rule_key='question-logic:1'").get();
 assert.ok(saved.number>number);
 assert.equal(db.prepare("SELECT count(*) n FROM k00_rule_candidates WHERE rule_key='question-logic:1'").get().n,1);
 assert.ok(JSON.parse(db.prepare("SELECT knowledge_json FROM k00_questions WHERE number=1").get().knowledge_json).includes(saved.number));
 assert.match(await renderK00Questions(DB,1,new URL(base+'?assist=1')),/逻辑已确认/);
 const logicUrl=new URL(origin+'/knowledge/manage?knowledge_type=logic&scope=P06&detail=K'+saved.number);
 const catalogPage=await renderK00Management(DB,1,logicUrl);
 assert.match(catalogPage,/判断标准待完善/);assert.match(catalogPage,/人工确认 · 非官方规则/);assert.match(catalogPage,/日常售价/);
 assert.doesNotMatch(await renderK00(DB,1,new URL(origin+'/knowledge/organize?k00=ai')),/当前产品是否可以促销？ · 分析逻辑/);
 assert.doesNotMatch(await renderK00(DB,1,new URL(origin+'/knowledge/organize?k00=sources')),/问题管理（内部来源）/);
 // Rerunning the model never updates the approved version. Changed draft creates V2 only after explicit confirmation.
 await post({action:'question_ai_analyze',number:'1'},fake);
 const draft=db.prepare('SELECT * FROM k00_question_ai WHERE question_no=1').get(),next=JSON.parse(draft.payload_json);
 next.workflow.push('新增人工确认版本测试步骤');
 db.prepare('UPDATE k00_question_ai SET payload_json=? WHERE question_no=1').run(JSON.stringify(next));
 assert.equal(db.prepare("SELECT max(version) v FROM k00_rule_candidates WHERE rule_key='question-logic:1'").get().v,1);
 assert.match(await renderK00Questions(DB,1,new URL(base+'?assist=1')),/确认新版本并入库/);
 assert.match((await publish()).redirect,/logic_saved/);
 assert.equal(db.prepare("SELECT max(version) v FROM k00_rule_candidates WHERE rule_key='question-logic:1'").get().v,2);
 assert.equal(db.prepare("SELECT number FROM k00_knowledge_catalog WHERE rule_key='question-logic:1'").get().number,saved.number);
 assert.match(await renderK00Management(DB,1,logicUrl),/历史版本/);
 assert.match(await renderK00Management(DB,1,logicUrl),/新增人工确认版本测试步骤/);

 await post({action:'question_create',question:'当前库存多少？'});
 const dataOnly=async()=>({ok:true,data:{modules:['P07'],terms:['库存'],data_needs:['当前可售库存'],knowledge_needs:[],dimensions:[{title:'库存读取',module:'P07',mode:'read',fields:[{name:'可售库存',period:'当前时点',grain:'SKU/站点',purpose:'读取数量'}],method:'读取库存数量',standard_need:'',output:'可售库存'}],workflow:['按SKU与站点读取可售库存']}});
 await post({action:'question_ai_analyze',number:'2'},dataOnly);
 assert.equal(db.prepare('SELECT state FROM k00_question_ai WHERE question_no=2').get().state,'data_only');
 assert.equal((await post({action:'question_ai_research',number:'2'})).status,409);
 await post({action:'question_create',question:'库存补货策略？'});
 const gap=async()=>({ok:true,data:{modules:['P07'],terms:['补货'],data_needs:['销量和库存'],knowledge_needs:['补货判断方法'],dimensions:[{title:'补货需求',module:'P07',mode:'judge',fields:[{name:'可售库存',period:'当前时点',grain:'SKU/站点',purpose:'判断补货需求'}],method:'根据库存与销量评估',standard_need:'补货判断方法',output:'补货状态'}],workflow:['先核实库存与销量，再依据标准判定']}});
 await post({action:'question_ai_analyze',number:'3'},gap);
 assert.equal(db.prepare('SELECT state FROM k00_question_ai WHERE question_no=3').get().state,'gap');
 assert.deepEqual(JSON.parse(db.prepare('SELECT knowledge_json FROM k00_questions WHERE number=3').get().knowledge_json),[]);
 // A broken evidence match must never erase the independently generated analysis.
 await post({action:'question_create',question:'如何判断促销阶段？'});
 let count=0;
 const retry=async({prompt,maxTokens})=>{
  count++;assert.equal(maxTokens,6000);
  if(count===1){assert.match(prompt,/先独立使用/);return {ok:false,code:'output_truncated'}}
  if(count===2){assert.match(prompt,/上一次输出未通过格式校验/);return {ok:true,data:{modules:['P06'],terms:['promotion'],data_needs:['历史售价'],knowledge_needs:['促销判断依据'],dimensions:[{title:'价格趋势',module:'P06',mode:'judge',fields:[{name:'历史售价',period:'最近可比周期',grain:'ASIN/站点',purpose:'比较价格变化'}],method:'比较可比周期价格变化方向',proposed_criterion:'价格趋势与促销目标一致时为候选判断条件',standard_need:'验证促销标准',output:'阶段候选'}],workflow:['比较价格趋势后给出候选判断']}}}
  return {ok:false,code:'bad_json'};
 };
 await post({action:'question_ai_analyze',number:'4'},retry);
 const failedMatch=db.prepare('SELECT state,payload_json FROM k00_question_ai WHERE question_no=4').get();
 assert.equal(count,3);assert.equal(failedMatch.state,'gap');const retryPayload=JSON.parse(failedMatch.payload_json);assert.equal(retryPayload.attempts,2);assert.equal(retryPayload.dimensions.length,1);assert.match(retryPayload.matchWarning,/自主分析逻辑已保留/);assert.match(retryPayload.dimensions[0].proposedCriterion,/候选判断条件/);
 const retryPanel=await renderK00Questions(DB,1,new URL(base+'?assist=4'));assert.match(retryPanel,/AI 拟定 · 待验证/);assert.match(retryPanel,/价格趋势与促销目标一致/);assert.match(retryPanel,/知识依据匹配未完成/);assert.doesNotMatch(retryPanel,/逻辑生成失败/);
 // Empty catalog must not block an autonomous judgment framework.
 db.prepare("UPDATE k00_knowledge_catalog SET state='archived'").run();
 await post({action:'question_create',question:'当前产品处在什么阶段'});
 let noKnowledgeCalls=0;
 await post({action:'question_ai_analyze',number:'5'},async({prompt})=>{noKnowledgeCalls++;assert.match(prompt,/不要求知识库已有答案/);return {ok:true,data:{modules:['P02'],terms:['产品阶段'],data_needs:['销量趋势'],knowledge_needs:['阶段边界待验证'],dimensions:[{title:'生命周期',module:'P02',mode:'judge',fields:[{name:'销量趋势',period:'可比周期',grain:'ASIN',purpose:'趋势判断'}],method:'比较销量变化及阶段目标',proposed_criterion:'持续增长与阶段目标共同支持增长阶段候选',standard_need:'需校准增长阶段标准',output:'阶段候选'}],workflow:['先比较趋势再判断阶段']}}});
 assert.equal(noKnowledgeCalls,1);const noK=db.prepare('SELECT state,payload_json FROM k00_question_ai WHERE question_no=5').get();assert.equal(noK.state,'gap');assert.equal(JSON.parse(noK.payload_json).candidates,0);assert.match(await renderK00Questions(DB,1,new URL(base+'?assist=5')),/持续增长与阶段目标/);
 db.close();
});
