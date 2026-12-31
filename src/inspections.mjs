import {readSchedules,saveSchedule,checkSavedInputs,links} from './inspection_schedule.mjs'
import {inspectionTasks} from './inspection_tasks.mjs'
import {allRows} from './keywords_core.mjs'
import {inspectionView,inspectionTaskView} from './inspection_view.mjs'

const jobs={
 deadlines:{name:'运营事项逾期',description:'检查日历中未完成的任务、目标、复核和节点。',href:'/workspace?tab=19&view=late#agenda',link:'查看逾期事项'},
 requests:{name:'数据请求异常',description:'检查近 24 小时的 MCP 请求，以及更早仍超时的请求。',href:'/workspace?tab=16',link:'查看数据库'}
}
const now=()=>Math.floor(Date.now()/1000)
const base='/workspace?tab=20'
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args)
const first=(db,sql,...args)=>stmt(db,sql,...args).first()
const run=(db,sql,...args)=>stmt(db,sql,...args).run()
const bj=t=>new Date((t+28800)*1000).toISOString()
const labels={task:'任务',goal:'目标',review:'复核',calendar:'节点'}

export function checkDeadlines(events,at=now()){
 const today=bj(at).slice(0,10)
 const open=events.filter(x=>!x.done)
 const late=open.filter(x=>x.due<today).sort((a,b)=>a.due.localeCompare(b.due))
 return {warning:late.length>0,summary:'未完成 '+open.length+' 项，逾期 '+late.length+' 项',
  details:late.slice(0,20).map(x=>[x.due,labels[x.kind],x.p?.sku||'全局',x.title].join(' · ')).concat(late.length>20?['其余 '+(late.length-20)+' 项请前往运营日历核对。']:[])}
}

const operations=new Map(Object.entries({
 daily_sales:'销量',conversion:'转化',ad_campaigns:'广告活动',profile:'商品资料',inventory:'库存',
 traffic:'流量',competitor_profile:'竞品资料',parent_keywords:'父体关键词',keyword_ranks:'关键词排名',
 sif_live_demand:'SIF 关键词需求',sif_live_profiles:'SIF 竞品资料',sif_live_ranks:'SIF 关键词排名',sif_live_trend:'SIF 关键词趋势'
}))
function requestDetail(g,label){
 const name=operations.get(g.operation.replace(/_\d+$/,''))||g.operation
 const time=bj(g.latest).slice(0,19).replace('T',' ')
 const reason=g.outcome==='timeout'?(g.async_report?' · Amazon 异步报表超过 24 小时未取回':' · 超过 3 分钟未完成'):''
 return [name,g.sku,label+' '+g.n+' 次','最近发起于 '+time].filter(Boolean).join(' · ')+reason
}

async function checkRequests(db,owner,t){
 // Match the two different timeouts in chatgpt_bridge, without exposing payloads or credentials.
 const groups=await allRows(db,`WITH source AS (
  SELECT operation,started_at,state,
   CASE WHEN json_valid(args_json) THEN substr(json_extract(args_json,'$.sku'),1,128) END sku,
   CASE WHEN json_valid(result_json) THEN json_extract(result_json,'$.amazonPending') IS NOT NULL ELSE 0 END async_report
  FROM chatgpt_mcp_requests WHERE owner_id=? AND (started_at>=? OR state='running')
 ), checks AS (
  SELECT *,CASE WHEN state='running' AND started_at < ? - CASE WHEN async_report THEN 86400 ELSE 180 END
    THEN 'timeout' ELSE state END AS outcome FROM source)
  SELECT operation,sku,async_report,outcome,max(started_at) latest,count(*) n FROM checks WHERE started_at>=? OR outcome='timeout'
  GROUP BY operation,sku,async_report,outcome ORDER BY n DESC,latest DESC,operation,outcome,sku`,owner,t-86400,t,t-86400)
 const names={failed:'失败',partial:'部分完成',timeout:'超时'}
 const counts={failed:0,partial:0,timeout:0,complete:0,running:0},details=[]
 for(const g of groups){
  counts[g.outcome]+=g.n
  if(Object.hasOwn(names,g.outcome))details.push(requestDetail(g,names[g.outcome]))
 }
 const {failed,partial,timeout,complete,running}=counts
 return {warning:details.length>0,summary:groups.length?
  '失败 '+failed+' · 部分完成 '+partial+' · 超时 '+timeout+' · 完成 '+complete+' · 处理中 '+running:'近 24 小时无请求，无历史超时',
  details:details.slice(0,20).concat(details.length>20?['仅展示次数最多的 20 组异常。']:[])}
}

// UTC seconds. Shanghai is UTC+8. Manual executions never advance the timer.
export function nextSlot(cadence,hour,after){
 if(cadence==='off')return null
 if(cadence==='hourly')return (Math.floor(after/3600)+1)*3600
 const slot=Math.floor((after+28800)/86400)*86400+(hour-8)*3600
 return slot>after?slot:slot+86400
}
const current=`SELECT p.*,(SELECT started FROM inspection_runs r WHERE r.owner_id=p.owner_id
 AND r.job=p.job AND r.revision=p.revision AND r.trigger_type='scheduled' ORDER BY r.id DESC LIMIT 1) last_auto
 FROM inspection_plans p WHERE revision=(SELECT max(revision) FROM inspection_plans v WHERE v.owner_id=p.owner_id AND v.job=p.job)`
const due=p=>p.cadence==='off'?null:p.last_auto==null?p.first_due:nextSlot(p.cadence,p.hour,p.last_auto)

async function expire(db,owner,job){
 const scope=owner==null?[]:[owner,job]
 await run(db,`UPDATE inspection_runs SET state='failed',finished=?,summary='执行超过 10 分钟未返回，请重新执行。'
  WHERE state='running' AND started<=? ${scope.length?'AND owner_id=? AND job=?':''}`,now(),now()-600,...scope)
}

async function execute(db,p,deadlines,token){
 const {owner_id:owner,job,revision}=p
 const scheduled=!token,slot=scheduled?due(p):null
 const key=scheduled?'auto:'+revision+':'+slot:'manual:'+token
 if(!scheduled)await expire(db,owner,job)
 // Atomic claim protects against simultaneous submissions, delayed events and plan changes.
 const claim=await first(db,`INSERT OR IGNORE INTO inspection_runs
  (owner_id,job,revision,trigger_type,run_key,due,started,state)
  SELECT ?,?,?,?,?,?,?,'running' WHERE ?=COALESCE((SELECT max(revision) FROM inspection_plans
    WHERE owner_id=? AND job=?),0) RETURNING id`,
  owner,job,revision,scheduled?'scheduled':'manual',key,slot,now(),revision,owner,job)
 if(!claim)return false
 let state,summary,details
 try{
  const result=job==='deadlines'?await deadlines():await checkRequests(db,owner,now())
  state=result.warning?'warning':'success'
  summary=result.summary
  details=result.details
 }catch{
  state='failed'
  summary=job==='deadlines'?'无法读取或解析运营日历，请核对日历后重试。':'无法读取 MCP 请求记录，请稍后重试。'
  details=[]
 }
 await run(db,`UPDATE inspection_runs SET finished=?,state=?,summary=?,details=?
  WHERE owner_id=? AND id=? AND state='running'`,now(),state,summary,JSON.stringify(details),owner,claim.id)
 return true
}

export async function scheduledInspections(db,calendar){
 await expire(db)
 const plans=await allRows(db,current+' AND p.cadence<>?', 'off')
 for(const p of plans){
  const slot=due(p)
  if(slot!=null&&slot<=now())await execute(db,p,()=>calendar(p.owner_id))
 }
 await checkSavedInputs(db)
}

async function submit({db,owner,request,reply,redirect,deadlines,q}){
 const f=new URLSearchParams(await request.text()),job=f.get('job'),action=f.get('action')
 if(action==='schedule')return saveSchedule({db,owner,reply,redirect,q},f,nextSlot)
 const fail=(msg,status=400)=>reply(msg+' <a href="'+base+'">返回巡检</a>',status)
 if(!Object.hasOwn(jobs,job)||!/^\d{1,9}$/.test(f.get('revision')))return fail('无效的巡检任务。')
 const revision=Number(f.get('revision'))
 if(action==='run'){
  const token=f.get('token')
  if(!/^[a-f0-9-]{36}$/.test(token))return fail('无效的执行编号。')
  const ok=await execute(db,{owner_id:owner,job,revision},deadlines,token)
  if(!ok)return fail('任务正在执行、已提交或计划已更新，请刷新后核对。',409)
  return redirect(base+'&view=runs&job='+job+'&latest=1#history')
 }
 const cadence=f.get('cadence'),hour=Number(f.get('hour'))
 if(action!=='plan'||!['off','daily','hourly'].includes(cadence)||!/^([0-9]|1[0-9]|2[0-3])$/.test(f.get('hour')))return fail('请选择有效的执行频率和时间。')
 const saved=await run(db,`INSERT OR IGNORE INTO inspection_plans(owner_id,job,revision,cadence,hour,first_due)
  SELECT ?,?,?,?,?,? WHERE ?=COALESCE((SELECT max(revision) FROM inspection_plans WHERE owner_id=? AND job=?),0)`,
  owner,job,revision+1,cadence,hour,nextSlot(cadence,hour,now()),revision,owner,job)
 if(!saved.meta.changes)return fail('计划已变更，请刷新后重新设置。',409)
 return redirect(base+'&view=runs&saved='+job)
}

export async function inspectionPage(args){
 const {db,owner,q,request,render}=args
 if(request.method==='POST')return submit(args)
 // Keep pre-catalog history links and form redirects working.
 const runs=q.get('view')==='runs'||['job','state','trigger_type','saved','latest','page'].some(k=>q.has(k))
 const plans=await allRows(db,current+' AND p.owner_id=?',owner)
 if(!runs)return render(inspectionTaskView(q,await readSchedules(db,owner,plans)))
 const cards=await Promise.all(Object.entries(jobs).map(async ([job,info])=>{
  const p=plans.find(x=>x.job===job)||{revision:0,cadence:'off',hour:9}
  const latest=await first(db,'SELECT * FROM inspection_runs WHERE owner_id=? AND job=? ORDER BY id DESC LIMIT 1',owner,job)
  return {...info,job,...p,next:due(p),latest}
 }))
 const historyJobs={...jobs}
 for(const t of inspectionTasks)if(!links[t.id]&&t.capacity!=='D')historyJobs[t.id]={name:t.id+' '+t.name,href:'/workspace?tab=20&find='+t.id,link:'查看巡检任务'}
 const filters={job:Object.hasOwn(historyJobs,q.get('job'))?q.get('job'):'',
  state:['success','warning','failed','running'].includes(q.get('state'))?q.get('state'):'',
  trigger_type:['manual','scheduled'].includes(q.get('trigger_type'))?q.get('trigger_type'):''}
 const where=['owner_id=?'],values=[owner]
 for(const [key,value] of Object.entries(filters))if(value){where.push(key+'=?');values.push(value)}
 const page=/^[1-9]\d{0,5}$/.test(q.get('page'))?Number(q.get('page')):1
 const history=await allRows(db,`SELECT * FROM inspection_runs WHERE ${where.join(' AND ')}
 UNION ALL SELECT * FROM (SELECT id,owner_id,task job,revision,'scheduled' trigger_type,'' run_key,due,started,started finished,state,summary,details
 FROM inspection_task_runs) WHERE ${where.join(' AND ')}
 ORDER BY started DESC,id DESC LIMIT 21 OFFSET ?`,...values,...values,(page-1)*20)
 return render(inspectionView({cards,history,filters,page,jobs:historyJobs,q,at:now()}))
}
