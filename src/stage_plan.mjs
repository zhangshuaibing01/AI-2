export const planTitle='附表·阶段运营目标'
export const planInstructions=`P05 运营目标与任务必须由 ChatGPT 完成。先从 stage 区分商品生命周期、季节窗口和当前运营阶段，根据 state 的瓶颈、反证、经营反馈与资源约束确定本阶段最重要的1–4个结果目标，再结合十五项诊断为每个目标倒推 tasks。不要让用户自行定目标。每个目标包含现状基线和日期、为什么优先、可验收的指标及方向、复核期限、停止或转向条件。区分实测与建议阈值，数值目标须有计算依据。证据不足时以核实关键决策条件为目标，不虚构销量利润。未完成任务需说明承接、调整或停止原因，避免重复执行。
在15个主章节后追加 title 为「附表·阶段运营目标」的 section。body 每个目标独占一行，严格六列，以全角｜隔开，不加表头：
目标短名｜阶段依据与基线｜要达到的结果和验收口径｜复核日YYYY-MM-DD｜停止或转向条件｜关联任务序号
最后一列按 tasks 数组从1开始的序号，以英文逗号分隔，如1,3。每个任务只能出现一次，不得遗漏，任务到期日不晚于对应目标复核日。按业务依赖排序，明确先做什么、具体对象与调整幅度、观察周期、验收及回退。任务完成不代表经营目标达成。`
export function parsePlan(body,tasks){
 if(!body||typeof body!=='string'||!Array.isArray(tasks)||!tasks.length)return []
 const lines=body.trim().split(/\r?\n/).filter(x=>x.trim())
 if(lines.length>4)return []
 const used=new Set(),goals=[]
 for(const line of lines){
  const parts=line.split(/[｜|]/).map(x=>x.trim())
  if(parts.length!==6||parts.some(x=>!x))return []
  const [title,reason,criteria,due,stop,refs]=parts
  if(title.length>160||!/^\d{4}-\d\d-\d\d$/.test(due)||!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due||goals.some(x=>x.title===title))return []
  const indices=refs.split(/[,，、]/).map(s=>s.trim())
  for(const i of indices){
   if(!/^[1-9]\d*$/.test(i)||!tasks[i-1]||used.has(i)||tasks[i-1].due>due)return []
   used.add(i)
  }
  goals.push({title,reason,criteria,due,stop,indices:indices.map(i=>Number(i)-1)})
 }
 return used.size===tasks.length?goals:[]
}
export function planBody(report){
 return report?.sections?.find(x=>x.title===planTitle)?.body
}
export const planKey=(id,i)=>'stage-'+id+'-'+i
export const planPath=(product,report)=>'/workspace?'+new URLSearchParams({tab:10,product,version:report})


export const reviewTitle='附表·执行复盘'
export function reviews(body){
 if(!body)return []
 return body.trim().split(/\r?\n/).map(line=>{
  const [item,v,decision,proof,next,...extra]=line.split('｜').map(x=>x.trim())
  if(!item||!(/^[1-9]\d*$/.test(v))||!['有效','无效','待验证','停止','部分有效'].includes(decision)||!proof||!next||extra.length)throw Error('执行复盘须按五列填写')
  return {item,revision:Number(v),decision,proof,next}
 })
}
export function checkReviews(report,c,ids){
 const seen=new Set()
 const inputs=[...c.tasks,...c.plans.flatMap(p=>p.targets)]
 for(const row of reviews(report.sections.find(s=>s.title===reviewTitle)?.body)){
  const src=inputs.find(t=>t.item===row.item)
  if(!src?.note||src.revision!==row.revision||seen.has(row.item))throw Error('反馈不存在、重复或已更新，请重新核对 operating_context')
  const refs=[...row.proof.matchAll(/#(\d+)/g)].map(m=>Number(m[1]))
  if(refs.some(id=>!ids.includes(id))||(!refs.length&&row.decision!=='待验证'))throw Error('复盘须引用本报告证据 #编号，缺证据仅允许待验证')
  seen.add(row.item)
 }
 for(const t of c.pendingReviews||[])if(!seen.has(t.item))throw Error('尚有反馈需复盘，请核对 pendingReviews')
}

// Only expose the local request handle, never the provider's report identifier.
export async function pendingReports(db,owner,a,sku){
 const rows=await db.prepare(`SELECT request_id,operation,started_at,
 json_extract(args_json,'$.start') AS start,json_extract(args_json,'$.end') AS end,
 json_extract(result_json,'$.amazonPending.nextPoll') AS next_poll
 FROM chatgpt_mcp_requests WHERE owner_id=? AND admission_id=? AND generation=?
 AND json_extract(args_json,'$.sku')=? AND state='running'
 AND json_extract(result_json,'$.amazonPending.id') IS NOT NULL ORDER BY started_at`).bind(owner,a.id,a.generation,sku).all()
 return rows.results||[]
}
