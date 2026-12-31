// The history table is append-only. Read metadata only, never the stored file bytes.
const labels={
 sheet_original:'上传原件',sheet_raw_tab:'原始工作表',sheet_upload:'表格导入记录',sheet_review:'表格复核',
 sheet_observation:'表格观察记录',lx_catalog:'接口目录记录',lx_probe:'接口测试记录',lx_shape:'接口字段结构',
 lx_delivery:'配送信息',lx_finance:'财务数据',lx_overview:'经营概览',lx_search_terms:'搜索词',
 lx_settlement_fee_breakdown:'结算费用明细',lx_settlement_profit_summary:'结算利润汇总',
 lx_stockout_daily_history:'每日缺货记录',msku_periods:'SKU 分期数据',msku_settlement:'SKU 结算'
}
const sources={lingxing:'领星 MCP',sif:'SIF MCP',sheet:'上传与复核',amazon:'亚马逊 SP-API',ads:'Amazon Ads API',mixed:'其他来源'}
const origin=`CASE WHEN dataset LIKE 'sheet!_%' ESCAPE '!' THEN 'sheet'
 WHEN dataset IN ('amazon_sp_advertised_product','amazon_sp_ad_states') THEN 'ads'
 WHEN dataset LIKE 'amazon!_%' ESCAPE '!' THEN 'amazon' ELSE source END`
const itemScope=`owner_id=? AND json_extract(scope_json,'$.admission_id')=?
 AND json_extract(scope_json,'$.generation')=? AND json_extract(scope_json,'$.connection_id')=?
 AND json_extract(scope_json,'$.customer_id')=? AND json_extract(scope_json,'$.store_id')=?
 AND json_extract(scope_json,'$.asin')=? AND coalesce(json_extract(scope_json,'$.marketplace_id'),?)=?
 AND (json_extract(scope_json,'$.sku')=? OR json_extract(scope_json,'$.sku') IS NULL)
 AND dataset NOT IN ('sheet_original_chunk','sheet_raw_page')`
const validDate=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const style=`<style>
.ba .db-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:12px;margin:14px 0}
.ba .db-stats div{padding:12px 16px;background:#f2f8f8;border-radius:9px;color:#45616a}
.ba .db-stats b{font-size:23px;color:#125e59;display:block;font-variant-numeric:tabular-nums}
.ba .db-filter{display:flex;align-items:end;flex-wrap:wrap;gap:10px;margin:16px 0}
.ba .db-filter label{display:grid;gap:4px;color:#48616a;min-width:0;max-width:100%;font-size:13px}
.ba .db-filter :is(input,select){background:white;min-width:0;width:100%;max-width:100%;height:42px;border:1px solid #cbdadb;border-radius:7px;padding:0 9px;color:#193944;font:inherit}
.ba .db-grid{overflow:auto;max-height:520px;margin:12px 0}
.ba .db-grid table{width:100%;border-collapse:collapse;font-size:14px;white-space:nowrap}
.ba .db-grid :is(th,td){padding:10px 14px;border-bottom:1px solid #e1ebec;text-align:left}
.ba .db-grid th{position:sticky;top:0;background:#eff5f6;color:#365863}
.ba .db-grid small{display:block;color:#526970}
.ba .db-grid a{color:#076c65;text-decoration:underline;text-underline-offset:3px}
@media(max-width:620px){.ba .db-filter label{flex:1 1 100%}.ba .db-stats{grid-template-columns:1fr 1fr}}
</style>`
export async function databasePanel({db,owner,a,product,version,q,e,stamp,datasets={}}){
 const all=async(sql,...params)=>(await db.prepare(sql).bind(...params).all()).results||[]
 const args=[owner,a.id,a.generation,a.connection_id,a.customer_id,a.store_id,a.asin,a.marketplace_id||'',a.marketplace_id||'',a.sku]
 const base={tab:16,product,...(version?{version}:{})}
 const url=(options={})=>e('/workspace?'+new URLSearchParams({...base,...options})+'#records')
 const from=q.get('from')||'',to=q.get('to')||'',by=q.get('by')==='business'?'business':'archive'
 const source=q.get('source')||'',kind=q.get('kind')||''
 const page=Math.min(100000,Math.max(1,parseInt(q.get('pg'),10)||1)),size=20
 const invalid=(from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to)
 if(invalid)return '<section id="records">请检查日期范围。<a href="'+url()+'">清除筛选</a></section>'
 const group=await all(`SELECT dataset, ${origin} AS channel, count(*) AS n
 FROM mcp_permanent_history WHERE ${itemScope} GROUP BY dataset,channel`,...args)
 const title=k=>Object.hasOwn(labels,k)?labels[k]:Object.hasOwn(datasets,k)?datasets[k]:k
 const counts=new Map()
 for(const r of group) counts.set(r.dataset,(counts.get(r.dataset)||0)+r.n)
 const filters={source,kind,from,to,by}
 let where=itemScope
 if(source){where+=' AND ('+origin+')=?';args.push(source)}
 if(kind){where+=' AND dataset=?';args.push(kind)}
 if(by==='business'&&(from||to)){
  where+=" AND period_start<>'' AND period_end<>''"
  if(from){where+=' AND period_end>=?';args.push(from)}
  if(to){where+=' AND period_start<=?';args.push(to)}
 }else{
  if(from){where+=' AND archived_at>=?';args.push(Date.parse(from+'T00:00:00+08:00')/1000)}
  if(to){where+=' AND archived_at<?';args.push(Date.parse(to+'T00:00:00+08:00')/1000+86400)}
 }
 const records=await all(`SELECT id,dataset,${origin} AS channel,period_start,period_end,acquired_at,archived_at,
 json_extract(scope_json,'$.sku') AS sku FROM mcp_permanent_history WHERE ${where}
 ORDER BY archived_at DESC,id DESC LIMIT ? OFFSET ?`,...args,size+1,(page-1)*size)
 const options=(list,key)=>list.map(([v,name])=>'<option value="'+e(v)+'"'+(key===v?' selected':'')+'>'+e(name)+'</option>').join('')
 const cards=[['数据类型',counts.size],['上传原件',counts.get('sheet_original')||0],['原始工作表',counts.get('sheet_raw_tab')||0],['表格导入记录',counts.get('sheet_upload')||0]]
 const hidden=Object.entries(base).map(([k,v])=>'<input type="hidden" name="'+k+'" value="'+e(v)+'">').join('')
 const rows=records.slice(0,size).map(r=>`<tr><td><a href="${url({...filters,kind:r.dataset})}">${e(title(r.dataset))}</a><small>#${e(r.id)}</small></td><td>${e(sources[r.channel]||r.channel)}</td><td>${r.sku?'当前 SKU':'子 ASIN 共享'}</td><td>${r.period_start&&r.period_end?e(r.period_start===r.period_end?r.period_start:r.period_start+' 至 '+r.period_end):'未记录'}</td><td>${e(stamp(r.acquired_at))}</td><td>${e(stamp(r.archived_at))}</td></tr>`).join('')
 return style+`<section id="records"><div class="ba-head"><h2>入库记录</h2><a class="ba-link" href="/workspace?tab=38&amp;product=${encodeURIComponent(product)}">查看上传原件 →</a></div>
 <p class="ba-quiet">当前准入版本 · 当前 SKU 与子 ASIN 共享记录 · 不限报告版本</p>
 <div class="db-stats">${cards.map(([name,n])=>'<div>'+name+'<b>'+e(n)+'</b></div>').join('')}</div>
 <p class="ba-quiet">上方为全部历史统计，已排除文件分块和分页。接口测试、复核及重复采集分别留档，不能相加计算销量。</p>
 <form class="db-filter" method="get" action="/workspace#records">${hidden}
 <label>来源<select name="source"><option value="">全部来源</option>${options(Object.entries(sources),source)}</select></label>
 <label>数据类型<select name="kind"><option value="">全部类型</option>${options([...counts].map(([k,n])=>[k,title(k)+' · '+n]),kind)}</select></label>
 <label>筛选日期<select name="by">${options([['archive','入库日期'],['business','业务日期']],by)}</select></label>
 <label>开始日期<input type="date" name="from" value="${e(from)}"></label><label>结束日期<input type="date" name="to" value="${e(to)}"></label>
 <button type="submit">查询</button><a class="ba-link" href="${url()}">重置</a></form>
 <p class="ba-quiet">采集和入库时间为北京时间。业务日期按来源记录，筛选时保留区间有交集的记录，排除日期不全的记录。</p>
 ${rows?'<div class="db-grid" role="region" aria-label="入库记录明细" tabindex="0"><table><thead><tr><th>数据类型 / 编号</th><th>来源</th><th>归属</th><th>业务日期</th><th>采集时间</th><th>入库时间</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p>当前范围没有匹配的入库记录。</p>'}
 <div class="row">${page>1?'<a class="ba-link" href="'+url({...filters,pg:page-1})+'">上一页</a>':''}第 ${page} 页${records.length>size?'<a class="ba-link" href="'+url({...filters,pg:page+1})+'">下一页</a>':''}</div></section>`
}
