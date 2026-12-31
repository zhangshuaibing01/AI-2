import {inspectionTasks} from './inspection_tasks.mjs'
import {allRows} from './keywords_core.mjs'

export const links={X44:'deadlines',X54:'requests'}
export const choices=[['hourly','每小时整点'],...Array.from({length:24},(_,h)=>['daily-'+h,'每天 '+String(h).padStart(2,'0')+':00'])]
const names=new Map(inspectionTasks.map(t=>[t.id,t]))
const current=`SELECT p.* FROM inspection_task_plans p WHERE p.revision=(
 SELECT MAX(v.revision) FROM inspection_task_plans v WHERE v.owner_id=p.owner_id AND v.task=p.task)`
const key=p=>p.frequency==='hourly'?'hourly':'daily-'+p.hour
export async function readSchedules(db,owner,legacy){
 const plans=new Map()
 for(const p of await allRows(db,current+' AND p.owner_id=?',owner)){
  plans.set(p.task,{revision:p.revision,on:!!p.enabled,choice:key(p)})
 }
 for(const [id,job] of Object.entries(links)){
  const row=legacy.find(p=>p.job===job)
  if(!row)continue
  const on=row.cadence!=='off'
  plans.set(id,{revision:row.revision,on,choice:on?key({...row,frequency:row.cadence}):plans.get(id)?.choice||''})
 }
 return plans
}

export async function saveSchedule({db,owner,reply,redirect,q},f,nextSlot){
 const task=f.get('task'),rev=f.get('revision'),choice=f.get('choice'),enabled=f.get('enable')
 const fail=(msg,status=400)=>reply(msg+' <a href="/workspace?tab=20">返回巡检任务</a>',status)
 if(!names.has(task)||!/^\d{1,9}$/.test(rev)||!['0','1'].includes(enabled)||!choices.some(([k])=>k===choice))return fail('请核对任务并选择执行频率。')
 const on=Number(enabled),revision=Number(rev)
 if(on&&names.get(task).capacity==='D')return fail('核心数据待接入，可以保存频率，暂不能开启。')
 const frequency=choice==='hourly'?'hourly':'daily',hour=Number(choice.split('-')[1]||0)
 const due=on?nextSlot(frequency,hour,Math.floor(Date.now()/1000)):null
 const version=links[task]?'SELECT MAX(revision) FROM inspection_plans WHERE owner_id=? AND job=?':
  'SELECT MAX(revision) FROM inspection_task_plans WHERE owner_id=? AND task=?'
 const result=await db.prepare(`INSERT INTO inspection_task_plans(owner_id,task,revision,enabled,frequency,hour,first_due)
  SELECT ?,?,?,?,?,?,? WHERE ?=coalesce((${version}),0)`)
  .bind(owner,task,revision+1,on,frequency,hour,due,revision,owner,links[task]||task).run()
 if(!result.meta.changes)return fail('设置已经变化，请刷新后核对。',409)
 const params=new URLSearchParams({tab:'20',updated:task})
 for(const k of ['group','cap','find'])if(q.get(k))params.set(k,q.get(k).slice(0,100))
 return redirect('/workspace?'+params+'#row-'+task)
}

// Presence and freshness of saved inputs only. No provider requests or business judgements.
const sales=['daily_sales','amazon_order_metrics','lx_overview']
const ads=['ad_campaigns','amazon_sp_advertised_product']
const stock=['listing','amazon_inventory','lx_overview']
const traffic=['conversion','amazon_sales_traffic','lx_overview']
const finance=['lx_finance','lx_settlement_profit_summary','lx_settlement_fee_breakdown']
const offer=['listing','amazon_listing']
const rival=['live_sif_profiles','competitor_profile']
const inputs={
 X01:offer,X02:['amazon_sales_traffic'],X04:offer,X06:['listing','amazon_listing','discovered_product'],X07:['product_identity','product_sku','discovered_product'],X08:['lx_delivery'],
 X09:sales,X10:['msku_periods','amazon_order_metrics'],X11:finance,X12:[...finance,'amazon_fee_estimate'],X13:['listing'],X14:['amazon_sales_traffic','lx_settlement_profit_summary','lx_overview'],X15:sales,
 X16:['ad_campaigns','amazon_sp_ad_states'],X17:['ad_campaigns','amazon_sp_ad_states'],X18:ads,X19:[...ads,'msku_periods','conversion'],X20:['lx_search_terms'],X21:['lx_search_terms'],X24:ads,X25:[...ads,...sales,'live_sif_ranks'],
 X26:['live_sif_ranks','keyword_ranks'],X28:['live_sif_demand','keyword_history'],X29:['period_traffic','live_sif_trend'],X30:traffic,X31:[...traffic,...ads],X32:['live_sif_ranks','lx_search_terms'],
 X33:[...stock,...sales],X35:[...stock,...sales],X37:stock,X38:['listing'],X39:['listing'],X43:['lx_overview',...finance],X45:[...sales,...finance],
 X46:rival,X48:[...rival,'keyword_tool'],X49:['keyword_tool'],X50:['keyword_tool','live_sif_ranks'],X55:['sheet_upload','sheet_raw_tab','daily_sales','conversion','ad_campaigns','live_sif_profiles']
}
const bj=t=>new Date((t+28800)*1000).toISOString().slice(0,16).replace('T',' ')
export async function checkSavedInputs(db,at=Math.floor(Date.now()/1000)){
 // No duplicate scheduler for X44/X54. Collapse missed intervals to a single current check.
 const plans=await allRows(db,current+` AND p.enabled=1 AND p.task NOT IN ('X44','X54') AND p.first_due<=?
  AND NOT EXISTS(SELECT 1 FROM inspection_task_runs r WHERE r.owner_id=p.owner_id AND r.task=p.task AND r.revision=p.revision
   AND r.due>=p.first_due+CAST((?-p.first_due)/CASE p.frequency WHEN 'hourly' THEN 3600 ELSE 86400 END AS INTEGER)*CASE p.frequency WHEN 'hourly' THEN 3600 ELSE 86400 END)`,at,at)
 for(const owner of new Set(plans.map(p=>p.owner_id))){
  const pending=plans.filter(p=>p.owner_id===owner)
  const types=[...new Set(pending.flatMap(p=>inputs[p.task]||[]))]
  const times=new Map((await allRows(db,`SELECT dataset,max(acquired_at) latest FROM mcp_permanent_history
   WHERE owner_id=? AND dataset IN (SELECT value FROM json_each(?)) AND acquired_at<=? GROUP BY dataset`,owner,JSON.stringify(types),at)).map(x=>[x.dataset,x.latest]))
  for(const p of pending){
   const seconds=p.frequency==='hourly'?3600:86400
   const due=p.first_due+Math.floor((at-p.first_due)/seconds)*seconds
   const datasets=[...new Set(inputs[p.task]||[])]
   const fresh=datasets.filter(d=>times.get(d)>due-seconds)
   const summary=fresh.length?'有更新的相关数据集 '+fresh.length+' 个':'未发现本周期更新的相关数据'
   const details=['仅核对当前账号已有数据的入库时间，不代表每个商品均有有效数据或经营指标正常。',
    ...datasets.map(d=>d+' · '+(times.has(d)?bj(times.get(d)):'未找到记录'))]
   const gap=names.get(p.task)?.gap
   if(gap)details.push('待接入数据 · '+gap)
   await db.prepare(`INSERT OR IGNORE INTO inspection_task_runs(owner_id,task,revision,due,started,summary,details,state)
    SELECT ?,?,?,?,?,?,?,? WHERE ?=(SELECT max(revision) FROM inspection_task_plans WHERE owner_id=? AND task=?)`)
    .bind(owner,p.task,p.revision,due,at,summary,JSON.stringify(details),fresh.length&&!gap?'success':'warning',p.revision,owner,p.task).run()
  }
 }
}
