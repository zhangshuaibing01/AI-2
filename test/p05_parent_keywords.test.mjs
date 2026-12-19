import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {encryptConfig} from "../src/integration_core.mjs";
import {parentKeywordScope,parseParentKeywords,normalizeKeywordMarket,normalizeKeywordHistory,summarizeKeywordTrends,handleParentKeywordAction,loadParentKeywords,renderParentKeywordLibrary,parentKeywordView,initParentKeywordSelection} from "../src/p05_parent_keywords.mjs";
const scope={connectionName:"lingxing",customerId:"cust",storeId:"store",marketplaceId:"ATVPDKIKX0DER",asin:"B0CHILD001",sku:"first"};
const product={asin:scope.asin,parentAsin:"B0PARENT01"};
test("P05 parent identity, phrase-preserving bulk parsing and verified fields",()=>{
  assert.equal(parentKeywordScope(scope,product).asin,"B0PARENT01");
  assert.equal(parentKeywordScope(scope,product).sku,"");
  assert.equal(parentKeywordScope(scope,{}),null);
  assert.deepEqual(parseParentKeywords("Stainless steel cup\n  steel cup, stainless  steel cup").entries,[{key:"stainless steel cup",word:"Stainless steel cup"},{key:"steel cup",word:"steel cup"}]);
  assert.throws(()=>parseParentKeywords("<script>"));
  const payload={data:{data:{currency:"USD",assessments:[{keyword:"Steel Cup",supporting_signals:{search_volume_t7:100,clicks_week:0,ctr_data_period:"2026-11-29",cpa_fixed_exact:2.1,break_even_cvr:0.42}}]}}};
  const metrics=normalizeKeywordMarket(payload,["steel cup","other"]);
  assert.deepEqual(metrics.get("steel cup"),{searchVolume:100,clicks:0,cpa:2.1,period:"2026-11-29"});
  assert.equal(metrics.has("other"),false);
  assert.equal(normalizeKeywordMarket({country:"JP",assessments:payload.data.data.assessments},["steel cup"]).size,0);
  assert.equal(normalizeKeywordMarket({assessments:[{keyword:"steel cup",supporting_signals:{search_volume_t7:123}}]},["steel cup"]).size,0);
});
test("P05 shared parent records, exact scoped refresh, failure retains data, archived history",async()=>{
  const sqlite=new DatabaseSync(":memory:");
  for(const file of ["0001_admin.sql","0003_connections.sql","0014_p05_keyword_ads.sql","0017_p12_integration_center.sql","0031_p12_sif_mcp.sql","0034_p05_parent_keyword_snapshot.sql","0036_p05_keyword_history.sql"])sqlite.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
  const db={prepare(sql){return{bind(...a){const s=sqlite.prepare(sql);return{all(){return{results:s.all(...a)}},first(){return s.get(...a)},run(){return{meta:s.run(...a)}}}}}},batch(writes){return writes.map(w=>w.run())}};
  sqlite.exec("INSERT INTO admin(id) VALUES(1); INSERT INTO ic_apps(id,owner_id,name,software_type) VALUES('app',1,'SIF','sif_mcp'); INSERT INTO ic_connections(id,owner_id,app_id,source_type,remark_name,config_status,conn_status,auth_status) VALUES('sif',1,'app','sif_mcp','SIF','enabled','connected','valid'); INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type) VALUES('t',1,'sif','market_assess_keyword_promotion','read');");
  const master=Buffer.alloc(32,3).toString("base64");
  const sealed=await encryptConfig(master,[1,"sif"],{address:"https://mcp.sif.com/mcp",key:"sifmcp_test_not_real"});
  sqlite.prepare("INSERT INTO ic_credential_versions(id,owner_id,connection_id,version,encrypted_config,masked_hint,status) VALUES('cred',1,'sif',1,?,'masked','active')").run(sealed);
  let fail=false,calls=0;
  const open=async(address,auth)=>({call:async(name,args)=>{calls++;assert.equal(name,"market_assess_keyword_promotion");assert.equal(args.country,"US");assert.deepEqual(args.keywords,["steel cup"]);if(fail)throw Error("timeout");return {currency:"USD",assessments:[{keyword:"steel cup",supporting_signals:{search_volume_t7:450,clicks_week:100,ctr_data_period:"2026-11-29",cpa_fixed_exact:2.3}}]}}});
  const run=(form,overrides={})=>handleParentKeywordAction({db,owner:1,scope,product,master,open,form:new URLSearchParams(form),...overrides});
  await run({action:"parent_keyword_add",keywords:"steel cup\nSteel Cup"});
  const same=await loadParentKeywords(db,1,parentKeywordScope({...scope,asin:"B0CHILD002",sku:"second"},product));
  assert.equal(same.length,1);const id=same[0].id;
  await run({action:"parent_keyword_refresh",ids:id},{scope:{...scope,storeId:"other"}});
  assert.equal(calls,0);
  await run({action:"parent_keyword_refresh",ids:id});
  assert.equal(calls,1);
  let row=(await loadParentKeywords(db,1,parentKeywordScope(scope,product)))[0];
  assert.equal(row.market_status,"partial");assert.equal(JSON.parse(row.metrics_json).clicks,100);
  fail=true;await run({action:"parent_keyword_refresh",ids:id});
  row=(await loadParentKeywords(db,1,parentKeywordScope(scope,product)))[0];
  assert.equal(row.market_status,"error");assert.equal(JSON.parse(row.metrics_json).clicks,100);
  await run({action:"parent_keyword_remove",id,confirmed:"1"},{scope:{...scope,storeId:"other"}});
  assert.equal((await loadParentKeywords(db,1,parentKeywordScope(scope,product))).length,1);
  assert.match((await run({action:"parent_keyword_remove",id})).params.error,/确认/);
  await run({action:"parent_keyword_remove",id,confirmed:"1"});
  assert.equal((await loadParentKeywords(db,1,parentKeywordScope(scope,product))).length,0);
  assert.equal(sqlite.prepare("SELECT archived FROM kw_keywords WHERE id=?").get(id).archived,1);
  const insert=sqlite.prepare("INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key) VALUES(?,1,'lingxing','cust','store','ATVPDKIKX0DER','B0PARENT01','',?,?)");
  for(let i=0;i<105;i++){const word="keyword "+String(i).padStart(3,"0");insert.run("pk"+i,word,word)}
  const parent=parentKeywordScope(scope,product);
  const href=(_product,path,extra={})=>path+"?"+new URLSearchParams(extra);
  const render=qs=>renderParentKeywordLibrary({db,owner:1,scope,product,url:new URL("https://ai-2.example/products/keyword-library?"+qs),productHref:href});
  const rowsIn=html=>(html.match(/data-pkw-select-row aria-label=/g)||[]).length;
  for(const [size,expected] of [[20,20],[50,50],[100,100],[30,20]]){
    const html=await render("pksize="+size);
    assert.equal(rowsIn(html),expected);
    assert.match(html,/data-pkw-select-all aria-label="全选本页关键词"/);
    assert.match(html,/data-pkw-update-selected type="submit" class="pkw-secondary" disabled/);
    assert.match(html,/form="pkw-selected-form"/);
    assert.match(html,/data-pkw-delete-selected type="submit" class="pkw-danger" disabled/);
    assert.match(html,/删除全部 \(105\)/);
  }
  const last=await render("pksize=100&pkpage=2&pksort=keyword&pkdir=asc");
  assert.equal(rowsIn(last),5);assert.match(last,/101–105 条/);assert.match(last,/class="pkw-index">101</);
  const search=await render("pksize=50&pkq=keyword%2000&pksort=keyword&pkdir=asc");
  assert.equal(rowsIn(search),10);assert.match(search,/pksize=100&amp;[^"]*pkpage=1/);assert.match(search,/name="pksize" value="50"/);
  const empty=await render("pkq=unmatched");assert.equal(rowsIn(empty),0);assert.match(empty,/title="全选本页关键词" disabled/);
  assert.equal(parentKeywordView(new URLSearchParams("pksize=100&pkpage=2")).pksize,100);
  const chosen=(await loadParentKeywords(db,1,parent)).slice(0,100);
  const submitted=new URLSearchParams({action:"parent_keyword_refresh",pksize:"100",pkpage:"2",pkq:"keyword",pksort:"keyword",pkdir:"asc"});
  for(const entry of chosen)submitted.append("ids",entry.id);
  sqlite.exec("INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type) VALUES('hist',1,'sif','market_get_keyword_history','read')");
  const batchSizes=[],historySizes=[];let batchNo=0,historyFail=false;
  const historyPayload=args=>{const dates=Array.from({length:14},(_,i)=>new Date(Date.parse(args.end_date)-(16-i)*7*86400000).toISOString().slice(0,10));return {country:"US",granularity:"week",keywords:args.keywords.map(keyword=>({keyword,dates,volumes:dates.map((_,i)=>100+i*10),top3_click_shares:dates.map(()=>.4),top3_conversion_shares:dates.map(()=>.6)}))}};
  const openBatch=async()=>({call:async(name,args)=>{if(name==="market_get_keyword_history"){historySizes.push(args.keywords.length);assert.equal(args.granularity,"week");assert.ok(args.start_date<args.end_date);if(historyFail)throw Error("history offline");return historyPayload(args)}assert.equal(name,"market_assess_keyword_promotion");batchSizes.push(args.keywords.length);batchNo++;if(batchNo===2)throw Error("batch failed");return {currency:"USD",assessments:args.keywords.map(keyword=>({keyword,supporting_signals:{search_volume_t7:20,clicks_week:5,ctr_data_period:"2026-11-29"}}))}}});
  const bulk=await handleParentKeywordAction({db,owner:1,scope,product,master,open:openBatch,form:submitted});
  assert.deepEqual(batchSizes,[20,20,20,20,20]);
  assert.deepEqual(historySizes,Array(10).fill(10));
  assert.match(bulk.params.pk_notice,/趋势更新：100 个取得历史数据/);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM kw_parent_keyword_history WHERE status='success'").get().n,100);
  const trend=await render("pkwindow=13&pkq=unmatched&pkword="+chosen[0].id);
  assert.match(trend,/关键词市场搜索趋势/);assert.match(trend,/100 \/ 105/);assert.match(trend,/pkw-single-trend/);assert.match(trend,/pkw-trend-chart/);
  const tr=await render("pksize=100");assert.match(tr,/点击 40.0%/);assert.match(tr,/转化 60.0%/);assert.match(tr,/pkw-spark/);
  assert.ok(tr.indexOf("关键词市场搜索趋势")<tr.indexOf("全部关键词"));
  assert.equal(bulk.params.pksize,100);assert.equal(bulk.params.pkpage,2);assert.equal(bulk.params.pkq,"keyword");assert.equal(bulk.params.pksort,"keyword");
  assert.match(bulk.params.pk_notice,/80 个取得部分数据，20 个未取得有效数据/);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM kw_parent_market_snapshots WHERE keyword_id LIKE 'pk%' AND status='partial'").get().n,80);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM kw_parent_market_snapshots WHERE keyword_id LIKE 'pk%' AND status='error'").get().n,20);
  const bad=new URLSearchParams(submitted);bad.append("ids","foreign-id");
  const badResult=await handleParentKeywordAction({db,owner:1,scope,product,master,open:openBatch,form:bad});
  assert.match(badResult.params.pk_notice,/1–100/);assert.equal(batchSizes.length,5);assert.equal(historySizes.length,10);
  // Full-library trend ignores filters, batches 10, preserves previous successful history on failure.
  const retained=sqlite.prepare("SELECT history_json FROM kw_parent_keyword_history WHERE keyword_id=?").get(chosen[0].id).history_json;
  historyFail=true;
  const only=await handleParentKeywordAction({db,owner:1,scope,product,master,open:openBatch,form:new URLSearchParams({action:"parent_keyword_history_all",pkq:"unmatched",pkwindow:"52"})});
  assert.match(only.params.pk_notice,/趋势更新：0 个取得历史数据/);
  assert.equal(only.params.pkwindow,52);assert.equal(batchSizes.length,5);assert.equal(historySizes.length,20);
  assert.equal(sqlite.prepare("SELECT history_json FROM kw_parent_keyword_history WHERE keyword_id=?").get(chosen[0].id).history_json,retained);
  assert.equal(parentKeywordView(new URLSearchParams("pkwindow=999")).pkwindow,52);
  for(const tool of ["market_get_keyword_demand","market_get_keyword_root_trend","market_get_keyword_competition"])
    sqlite.prepare("INSERT INTO ic_interface_tools(id,owner_id,connection_id,tool_id,tool_type) VALUES(?,1,'sif',?,'read')").run(tool,tool);
  const seen=[];
  const demo=async()=>({call:async(name,args)=>{
    seen.push(name);
    if(name==="market_assess_keyword_promotion")return {assessments:[{keyword:args.keywords[0],supporting_signals:{ctr_data_period:"2026-11-29",search_volume_t7:370,clicks_week:193,search_ctr_week:.5216,cpc_fixed_exact:.46,cpa_fixed_exact:4.44,market_price_avg:28.26,actual_acos_fixed_exact:"18%",unlisted_metric:12345},weekly_data:{dates:["2026-11-22","2026-11-29"],click_cvr:[.09,.1036],search_cvr:[.05,.054]},recommendation:"先测试精准词"}]};
    if(name==="market_get_keyword_history")return historyPayload(args);
    if(name==="market_get_keyword_demand")return {profiles:[{keyword:args.keywords[0],diagnosis:"健康增长",action_phase:"hiddenTest",trend:{yoy_change:.1635},seasonality:{strength:"高",peak_months:["11","12"]}}]};
    if(name==="market_get_keyword_root_trend")return {keyword_root:args.keyword_root,latest:{date:"2026-11-29",ext_search_volume:9832,exact_keyword_demand_pct:"19%"}};
    if(name==="market_get_keyword_competition"){assert.equal(args.time_type,undefined);assert.equal(args.time_value,undefined);assert.equal(args.pageSize,20);return {query_context:{keyword:args.keyword},top_competitors:[{asin:"B0TEST1234",title:"<script>test</script>"}]};}
  }});
  await run({action:"parent_keyword_refresh",ids:chosen[0].id},{open:demo});
  assert.equal(new Set(seen).size,5);
  const unified=await render("");
  for(const pattern of [/周搜索量/,/370/,/193/,/52.2%/,/10.4%/,/\$0.46/,/CPA \$4.44/,/\$28.26/,/估算 ACOS 15.7%/,/SIF ACOS 18%/,/健康增长/,/\+16.4%/,/11月、12月/,/9,832/,/精确词占比 19%/,/B0TEST1234/,/先测试精准词/,/全年 · 52 周/,/5 \/ 5 已获取/])assert.match(unified,pattern);
  assert.doesNotMatch(unified,/unlisted_metric|12345|hiddenTest|<script>test|class="kw-tabs"|name="pkgroup"/);
  assert.equal(await render("pkgroup=5"),unified);
  // All five raw results are still retained, including fields intentionally hidden in the UI.
  assert.match(sqlite.prepare("SELECT fields FROM kw_tool_values WHERE keyword_id=? AND tool='market_assess_keyword_promotion'").get(chosen[0].id).fields,/unlisted_metric/);
  // Deletion never affects a sibling store, a different parent, or child-SKU records.
  sqlite.exec("INSERT INTO kw_keywords(id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,keyword,normalized_key) VALUES('other-store',1,'lingxing','cust','other','ATVPDKIKX0DER','B0PARENT01','','other','other'),('other-parent',1,'lingxing','cust','store','ATVPDKIKX0DER','B0PARENT02','','other','other'),('child-sku',1,'lingxing','cust','store','ATVPDKIKX0DER','B0PARENT01','first','other','other')");
  const matched=new URLSearchParams({action:"parent_keyword_delete_selected",confirmed:"1",pksize:"100",pkpage:"1"});
  for(let i=0;i<100;i++)matched.append("ids","pk"+i);
  const foreign=new URLSearchParams({action:"parent_keyword_delete_selected",confirmed:"1"});
  foreign.append("ids","pk0");foreign.append("ids","other-store");
  assert.match((await handleParentKeywordAction({db,owner:1,scope,product,master,form:foreign})).params.error,/不属于/);
  assert.equal((await loadParentKeywords(db,1,parent)).length,105);
  const oldSet=search.match(/name="expected_set" value="([a-f0-9]+)"/)[1];
  const deleted=await handleParentKeywordAction({db,owner:1,scope,product,master,form:matched});
  assert.match(deleted.params.pk_notice,/已删除 100 个/);
  assert.equal((await loadParentKeywords(db,1,parent)).length,5);
  assert.match((await run({action:"parent_keyword_delete_all",confirmed:"1",expected_count:"105",expected_set:oldSet})).params.error,/变化/);
  // Delete-all includes nonmatching keywords in other pages/filters.
  for(let i=105;i<210;i++){const word="keyword "+String(i).padStart(3,"0");insert.run("pk"+i,word,word)}
  const filtered=await render("pksize=20&pkq=unmatched");
  assert.match(filtered,/删除全部 \(110\)/);
  const snapshot=filtered.match(/name="expected_set" value="([a-f0-9]+)"/)[1];
  const allForm={action:"parent_keyword_delete_all",expected_count:"110",expected_set:snapshot,pkq:"unmatched"};
  assert.match((await run(allForm)).params.error,/确认/);
  assert.match((await run({...allForm,confirmed:"1",expected_set:oldSet})).params.error,/变化/);
  assert.match((await run({...allForm,confirmed:"1"})).params.pk_notice,/已删除 110 个/);
  assert.equal((await loadParentKeywords(db,1,parent)).length,0);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM kw_keywords WHERE id IN ('other-store','other-parent','child-sku') AND archived=0").get().n,3);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM kw_keyword_history WHERE action='remove'").get().n,211);
  assert.equal(sqlite.prepare("SELECT count(*) n FROM kw_parent_market_snapshots WHERE keyword_id LIKE 'pk%'").get().n,100);
  assert.match(await render(""),/data-pkw-delete-all[^>]*data-total="0"[^>]*>[\s\S]*?class="pkw-danger" disabled>删除全部 \(0\)/);
  sqlite.close();
});

test("P05 select-all, deselection, indeterminate state and selection count",()=>{
  function node(){return {checked:false,disabled:false,indeterminate:false,textContent:"",handlers:{},addEventListener(type,fn){this.handlers[type]=fn}}}
  const all=node(),count=node(),button=node(),deleteButton=node(),items=[node(),node(),node()];
  const root={querySelector(selector){return ({"[data-pkw-select-all]":all,"[data-pkw-selected-count]":count,"[data-pkw-update-selected]":button,"[data-pkw-delete-selected]":deleteButton})[selector]},querySelectorAll(selector){return selector==="[data-pkw-select-row]"?items:[]}};
  initParentKeywordSelection(root);
  assert.equal(count.textContent,"0");assert.ok(button.disabled);assert.ok(deleteButton.disabled);
  all.checked=true;all.handlers.change();assert.ok(items.every(item=>item.checked));assert.equal(count.textContent,"3");assert.ok(!button.disabled);assert.ok(!deleteButton.disabled);assert.ok(all.checked);
  items[0].checked=false;items[0].handlers.change();assert.equal(count.textContent,"2");assert.ok(all.indeterminate);assert.ok(!all.checked);
  all.checked=false;all.handlers.change();assert.ok(items.every(item=>!item.checked));assert.ok(button.disabled);assert.ok(!all.indeterminate);
});


test("P05 delete submission requires confirmation; cancellation changes nothing",()=>{
  const makeNode=()=>({checked:false,disabled:false,dataset:{},handlers:{},addEventListener(type,fn){this.handlers[type]=fn}});
  const all=makeNode(),count=makeNode(),update=makeNode(),remove=makeNode(),item=makeNode();
  const action={value:"parent_keyword_refresh"},confirmed={value:""};
  const form={...makeNode(),id:"pkw-selected-form",elements:{namedItem(name){return {action,confirmed}[name]}},hasAttribute(){return false},querySelector(){return update}};
  const single={...makeNode(),dataset:{word:"steel cup"},elements:{namedItem(){return confirmed}},hasAttribute(name){return name==="data-pkw-delete-single"}};
  const wipe={...makeNode(),dataset:{parent:"B0PARENT01",total:"110"},elements:{namedItem(){return confirmed}},hasAttribute(name){return name==="data-pkw-delete-all"}};
  const root={querySelector(s){return {"[data-pkw-select-all]":all,"[data-pkw-selected-count]":count,"[data-pkw-update-selected]":update,"[data-pkw-delete-selected]":remove}[s]},querySelectorAll(s){return s==="[data-pkw-select-row]"?[item]:[form,single,wipe]}};
  let allow=false;const messages=[];
  initParentKeywordSelection(root,message=>{messages.push(message);return allow});
  const event=submitter=>({submitter,prevented:false,preventDefault(){this.prevented=true}});
  item.checked=true;item.handlers.change();
  const canceled=event(remove);form.handlers.submit(canceled);
  assert.ok(canceled.prevented);assert.equal(action.value,"parent_keyword_refresh");assert.equal(confirmed.value,"");assert.equal(remove.disabled,false);
  allow=true;const accepted=event(remove);form.handlers.submit(accepted);
  assert.ok(!accepted.prevented);assert.equal(action.value,"parent_keyword_delete_selected");assert.equal(confirmed.value,"1");assert.ok(remove.disabled&&update.disabled);
  const repeated=event(remove);form.handlers.submit(repeated);assert.ok(repeated.prevented);
  const one=event(makeNode());single.handlers.submit(one);assert.match(messages.at(-1),/steel cup/);
  const full=event(makeNode());wipe.handlers.submit(full);assert.match(messages.at(-1),/B0PARENT01.*110.*所有分页/);
});


test("P05 history aligns exact dates; comparison uses a fixed complete cohort",()=>{
  const dates=["2026-11-15","2026-11-22","2026-11-29"];
  const d={country:"US",granularity:"week",keywords:[
    {keyword:"a",dates,volumes:[100,120,140],top3_click_shares:[.4,.5,.6],top3_conversion_shares:[.4,.5,.6]},
    {keyword:"b",dates,volumes:[null,10,20]},
    {keyword:"c",dates,volumes:[50,40,60]}
  ]};
  const values=normalizeKeywordHistory(d,["a","b","c","absent"]);
  assert.equal(values.size,3);assert.equal(values.get("a")[2].clickShare,.6);assert.equal(values.get("b")[0].volume,null);
  const rows=[...values].map(([id,history])=>({id,history_json:JSON.stringify(history)}));
  const agg=summarizeKeywordTrends(rows,3);
  assert.equal(agg.included,2);assert.equal(agg.total,3);assert.deepEqual(agg.points.map(p=>p.volume),[150,160,200]);
  assert.equal(summarizeKeywordTrends(rows,13).points.length,0);
  assert.equal(normalizeKeywordHistory({...d,country:"UK"},["a"]).size,0);
  assert.equal(normalizeKeywordHistory({...d,granularity:"month"},["a"]).size,0);
  assert.equal(normalizeKeywordHistory({keywords:[{keyword:"a",dates,volumes:[100]}]},["a"]).size,0);
  assert.equal(normalizeKeywordHistory({keywords:[{keyword:"a",dates:[dates[0],dates[0]],volumes:[100,110]}]},["a"]).size,0);
  assert.equal(normalizeKeywordHistory({keywords:[{keyword:"a",dates:[dates[0]],volumes:[0],ranks:[0]}]},["a"]).size,0);
  const p=normalizeKeywordMarket({currency:"USD",assessments:[{keyword:"a",supporting_signals:{ctr_data_period:dates[2],search_volume_t7:100,clicks_week:20,search_ctr_week:.2,actual_acos_fixed_exact:"20%",break_even_cvr:.5},weekly_data:{dates,cvr:[.1,null,"12%"]}}]},["a"]).get("a");
  assert.equal(p.searchCtr,.2);assert.deepEqual(p.acos,{value:20,unit:"percent"});assert.deepEqual(p.cvr,{value:12,unit:"percent"});
  const actual=normalizeKeywordMarket({assessments:[{keyword:"a",supporting_signals:{ctr_data_period:dates[2]},weekly_data:{dates,click_cvr:[.1,.2,.1036],search_cvr:[.3,.4,.5]}}]},["a"]).get("a");
  assert.ok(Math.abs(actual.cvr.value-10.36)<1e-9);assert.equal(actual.cvr.unit,"percent");
  assert.equal(normalizeKeywordMarket({assessments:[{keyword:"a",supporting_signals:{ctr_data_period:dates[2]},weekly_data:{dates,click_cvr:[.1],search_cvr:[.3,.4,.5]}}]},["a"]).size,0);
  const raw=normalizeKeywordMarket({assessments:[{keyword:"a",supporting_signals:{ctr_data_period:dates[2],actual_acos_fixed_exact:.4}}]},["a"]).get("a");
  assert.deepEqual(raw.acos,{value:.4,unit:"raw"});
});
