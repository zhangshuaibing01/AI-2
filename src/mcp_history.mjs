// The archive is a separate owner-scoped read model; it never calls MCP.
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const path="/integrations/history?business_history=1";
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||"")?v:"";
const labels={catalog:"商品目录",discovered_product:"商品发现",product_identity:"商品标识",product_sku:"SKU",store_identity:"店铺",product_source:"商品来源",keyword_history:"关键词历史趋势",keyword_economics:"关键词推广经济指标",keyword_month_history:"关键词月度历史",keyword_tool:"关键词工具",competitor_profile:"竞品档案",competitor_sales_history:"竞品销量趋势",listing:"商品资料",fees:"成本与费用",daily_sales:"每日销量",ad_campaigns:"广告活动",conversion:"转化",conversion_prior:"上期转化",period_traffic:"流量",review_reputation:"评论口碑",keyword_ranks:"关键词排名",self_sales_history:"自身销量历史",keyword_ad_report:"关键词广告报告",price_quote:"价格",diagnosis_evidence:"经营诊断业务证据"};
export const historyLink='<section class="card"><h2>永久业务数据档案</h2><p>领星及 SIF 的有效业务快照，独立于最新显示值长期保存。</p><a class="button" href="'+path+'">查看历史数据</a></section>';
export async function renderBusinessHistory(db,owner,url){
 const q=(url.searchParams.get("q")||"").trim().slice(0,200),source=url.searchParams.get("source")||"",from=date(url.searchParams.get("from")),to=date(url.searchParams.get("to")),mode=url.searchParams.get("mode")==="period"?"period":"acquired",page=Math.max(1,Math.min(100000,Number.parseInt(url.searchParams.get("page")||"1",10)||1));
 const where=["owner_id=?"],args=[owner];
 if(["lingxing","sif","mixed"].includes(source)){where.push("source=?");args.push(source)}
 if(q){where.push("instr(lower(scope_json||' '||entity_key||' '||payload_json),lower(?))>0");args.push(q)}
 if(mode==="period"){
  if(from){where.push("period_end<>'' AND period_end>=?");args.push(from)}
  if(to){where.push("period_start<>'' AND period_start<=?");args.push(to)}
 }else{
  if(from){where.push("acquired_at>=unixepoch(?)");args.push(from)}
  if(to){where.push("acquired_at<unixepoch(?,'+1 day')");args.push(to)}
 }
 const filter=where.join(" AND ");
 const rows=(await db.prepare("SELECT id,source,dataset,entity_key,acquired_at,period_start,period_end,scope_json,length(payload_json) AS payload_size FROM mcp_permanent_history WHERE "+filter+" ORDER BY acquired_at DESC,id DESC LIMIT 21 OFFSET ?").bind(...args,(page-1)*20).all()).results||[];
 const detailId=(url.searchParams.get("id")||"").match(/^\d+$/)?.[0];
 const item=detailId?await db.prepare("SELECT * FROM mcp_permanent_history WHERE owner_id=? AND id=?").bind(owner,detailId).first():null;
 const link=(changes={})=>{const p=new URLSearchParams(url.searchParams);for(const [k,v] of Object.entries(changes)){if(v===null)p.delete(k);else p.set(k,String(v))}return "/integrations/history?"+esc(p.toString())};
 const timestamp=t=>Number(t)>0?new Date(Number(t)*1000).toISOString().replace("T"," ").slice(0,19)+" UTC":"未知";
 let detail="";
 if(item){
  let formatted=item.payload_json;try{formatted=JSON.stringify(JSON.parse(formatted),null,2)}catch{}
  detail='<section class="card"><h2>历史版本 #'+esc(item.id)+'</h2><p>'+esc(labels[item.dataset]||item.dataset)+' · '+esc(timestamp(item.acquired_at))+'</p><p>完整有效业务快照</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(formatted)+'</pre><form method="post" action="'+path+'"><input type="hidden" name="id" value="'+esc(item.id)+'"><label><input type="checkbox" name="confirm" value="1" required> 我确认永久删除这条历史版本（不会删除页面当前值）。</label> <button type="submit">永久删除历史版本</button></form></section>';
 }
 return '<section class="card"><h2>永久业务数据档案</h2><p>查询已保存的版本，不调用 MCP、不消耗外部额度。数据时间区间与获取时间分别显示；未知区间不计入区间筛选。</p><form method="get" action="/integrations/history"><input type="hidden" name="business_history" value="1"><label>关键词 / ASIN / SKU <input name="q" value="'+esc(q)+'"></label> <label>来源 <select name="source"><option value="">全部</option>'+[["lingxing","领星"],["sif","SIF"],["mixed","综合证据"]].map(([v,l])=>'<option value="'+v+'"'+(source===v?' selected':'')+'>'+l+'</option>').join("")+'</select></label> <label>日期类型 <select name="mode"><option value="acquired"'+(mode==="acquired"?" selected":"")+'>获取日期（UTC）</option><option value="period"'+(mode==="period"?" selected":"")+'>业务日期区间</option></select></label> <label>开始 <input type="date" name="from" value="'+esc(from)+'"></label> <label>结束 <input type="date" name="to" value="'+esc(to)+'"></label> <button>查询</button></form></section>'+detail+'<section class="card"><div style="overflow-x:auto"><table><thead><tr><th>来源</th><th>数据类型</th><th>对象范围</th><th>业务时间</th><th>获取时间</th><th>查看</th></tr></thead><tbody>'+rows.slice(0,20).map(r=>'<tr><td>'+esc(r.source)+'</td><td>'+esc(labels[r.dataset]||r.dataset)+'</td><td style="max-width:320px;overflow-wrap:anywhere">'+esc(r.scope_json)+'</td><td>'+esc(r.period_start?(r.period_start+" ~ "+r.period_end):"见快照 / 未知")+'</td><td>'+esc(timestamp(r.acquired_at))+'</td><td><a href="'+link({id:r.id})+'">详情 #'+esc(r.id)+'</a></td></tr>').join("")+(rows.length?"":'<tr><td colspan="6">没有符合条件的历史记录。</td></tr>')+'</tbody></table></div><p>第 '+page+' 页 '+(page>1?'<a href="'+link({page:page-1,id:null})+'">上一页</a> ':'')+(rows.length>20?'<a href="'+link({page:page+1,id:null})+'">下一页</a>':'')+'</p></section>';
}
export async function deleteBusinessHistory(db,owner,form){
 const id=form.get("id");
 if(!/^\d+$/.test(id||"")||form.get("confirm")!=="1")return false;
 // One transaction: record manual deletion, remove legacy copy if present, then remove version.
 await db.batch([
  db.prepare("INSERT INTO mcp_history_deletions(owner_id,history_id) SELECT owner_id,id FROM mcp_permanent_history WHERE owner_id=? AND id=?").bind(owner,id),
  db.prepare("DELETE FROM mcp_business_snapshot_versions WHERE owner_id=? AND id IN (SELECT legacy_id FROM mcp_permanent_history WHERE owner_id=? AND id=? AND legacy_id IS NOT NULL)").bind(owner,owner,id),
  db.prepare("DELETE FROM mcp_permanent_history WHERE owner_id=? AND id=?").bind(owner,id)
 ]);
 return true;
}
