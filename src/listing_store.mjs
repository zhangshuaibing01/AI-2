import {rules,ruleIndex} from './listing_catalog.mjs'
import {questionData} from './operating_questions.mjs'

export const title='附表·Listing维护'
export const stages=['待处理','处理中','观察中','已完成','暂缓']
const criteria={where:80,issue:240,why:500,how:800,evidence:350,check:300}
const scope='owner_id=? AND admission_id=? AND generation=? AND sku=?'
const key=(owner,a)=>[owner,a.id,a.generation,a.sku]
const parse=text=>{try{return JSON.parse(text)}catch{return null}}
const valid=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max
export function identity(a){
 return {admission_id:a.id,generation:a.generation,sku:a.sku,asin:a.asin}
}
const matrixFields={scene:180,problem:180,ours:300,peer:300,verdict:180,evidence:350}
export const format='items 为建议数组，每项含 rule（研究编号，如 M01-03）、priority（P0 先修正 / P1 优先优化 / P2 可试验）、where（字段和具体位置）、issue（当前问题或原文）、why（为什么，区分证据与推断）、how（具体改法，能提供替换文案就直接写出）、evidence（来源、日期、原文或数值）、check（验收和回退条件）。根字段 gaps 写证据缺口，无则空字符串。无充分证据请用空数组并列明缺口，禁止把假设当成已证实的排名规则。请归纳使用场景、问题和竞品功能，放入根字段 coverage 数组。每行含 scene（使用场景）、problem（解决什么问题）、ours（本品功能与页面表达）、peer（竞品 ASIN 与功能差异）、verdict（表达不足、功能缺失、差异优势、已覆盖或待核查，写明下一步）、evidence（来源）。竞品不明时写待补，不得虚构。研究项目只需引用相关编号。'
export const listingContext={index:ruleIndex,appendix:'分析 Listing 时由 ChatGPT 独立判断。根据 materials 读取并核实本品与竞品资料，将实际引用的资料编号放入 evidence_ids。完整经营诊断可在原标准章节后追加「'+title+'」，body 为一个不超过 4000 字的 JSON 对象，含 items、gaps，items 和 coverage 每项另加整数 evidence_id 引用本次该 SKU 的证据 ID。'+format}
export function readListing(raw,a,ids=null){
 const obj=parse(raw)
 const bad=error=>({error})
 if(!obj||!Array.isArray(obj.items)||obj.items.length>50)return bad('请使用完整 JSON，items 应为不超过 50 条的数组。')
 if(!ids){
  if(!Object.entries(identity(a)).every(([k,v])=>obj[k]===v))return bad('商品、SKU 或准入版本不一致。请使用本商品的分析指令。')
  if(!valid(obj.date,10)||!/^\d{4}-\d\d-\d\d$/.test(obj.date)||!Number.isFinite(Date.parse(obj.date))||new Date(obj.date).toISOString().slice(0,10)!==obj.date)return bad('请提供有效的分析日期 YYYY-MM-DD。')
 }
 if(obj.gaps!==undefined&&(typeof obj.gaps!=='string'||obj.gaps.length>1500))return bad('请将证据缺口写成 1500 字内的文本。')
 const coverage=[]
 if(obj.coverage!==undefined&&(!Array.isArray(obj.coverage)||obj.coverage.length>50))return bad('coverage 应为不超过 50 行的数组。')
 for(const [i,row] of (obj.coverage||[]).entries()){
  const copy={}
  for(const [k,max] of Object.entries(matrixFields)){
   if(!valid(row?.[k],max))return bad('场景对照第 '+(i+1)+' 行的 '+k+' 应为 1 至 '+max+' 字。')
   copy[k]=row[k].trim()
  }
  if(ids){
   if(!Number.isSafeInteger(row.evidence_id)||!ids.includes(row.evidence_id))return bad('场景对照需引用该 SKU 本次报告的证据编号。')
   copy.evidence_id=row.evidence_id
  }
  coverage.push(copy)
 }
 if(!obj.items.length&&!coverage.length&&!obj.gaps?.trim())return bad('未提供优化建议时需要说明证据缺口。')
 const items=[]
 for(const [i,r] of obj.items.entries()){
  const prefix='第 '+(i+1)+' 条建议'
  if(!rules.has(r?.rule)||!['P0','P1','P2'].includes(r.priority))return bad(prefix+'的研究编号或优先级无效。')
  const item={rule:r.rule,priority:r.priority}
  for(const [k,max] of Object.entries(criteria)){
   if(!valid(r[k],max))return bad(prefix+'的 '+k+' 必须是 1 至 '+max+' 字的文本。')
   item[k]=r[k].trim()
  }
  if(ids){
   if(!Number.isSafeInteger(r.evidence_id)||!ids.includes(r.evidence_id))return bad(prefix+'需引用该 SKU 本次报告的证据编号。')
   item.evidence_id=r.evidence_id
  }
  items.push(item)
 }
 if(!ids&&obj.material_ids!==undefined&&(!Array.isArray(obj.material_ids)||obj.material_ids.some(x=>!Number.isSafeInteger(x)||x<1)))return bad('资料编号应为正整数数组。')
 return {items,coverage,...(!ids?{material_ids:[...new Set(obj.material_ids||[])]}:{}),gaps:obj.gaps?.trim()||'',...(!ids?{date:obj.date}:{})}
}

const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results
// Only list version headers. Read a single scoped body, including immutable ChatGPT appendices.
export async function readVersions(db,owner,a,pick){
 const args=key(owner,a)
 const [reports,imports,legacy]=await Promise.all([
  all(db,`SELECT 'r-'||id vid,created_at,period_end stamp FROM chatgpt_analysis_reports WHERE ${scope}
  AND EXISTS(SELECT 1 FROM json_each(report_json,'$.sections') j WHERE json_extract(j.value,'$.title')=?) ORDER BY created_at DESC,rowid DESC`,...args,title),
  all(db,`SELECT 'i-'||id vid,created_at,revision,json_extract(payload,'$.data.date') stamp FROM ops_journal WHERE ${scope} AND item='listing-import' ORDER BY revision DESC`,...args),
  db.prepare('SELECT id,period_end, json_extract(report_json,\'$.sections\') sections FROM chatgpt_analysis_reports WHERE '+scope+' ORDER BY created_at DESC,rowid DESC LIMIT 1').bind(...args).first()
 ])
 const versions=[...imports,...reports].sort((x,y)=>y.created_at-x.created_at)
 const choice=pick?versions.find(x=>x.vid===pick):versions[0]
 const result={versions,choice,revision:imports[0]?.revision||0,history:[],legacy:legacy&&{...legacy,answer:questionData(parse(legacy.sections)).answers.get('15')}}
 if(!choice)return result
 const vid=choice.vid,ref=vid.slice(2)
 let data
 if(vid.startsWith('r-')){
  const row=await db.prepare(`SELECT json_extract(j.value,'$.body') body,r.evidence_json FROM chatgpt_analysis_reports r, json_each(r.report_json,'$.sections') j WHERE r.owner_id=? AND r.admission_id=? AND r.generation=? AND r.sku=? AND r.id=? AND json_extract(j.value,'$.title')=?`).bind(...args,ref,title).first()
  result.materialIds=parse(row?.evidence_json)||[]
  data=readListing(row?.body,a,result.materialIds)
 }else{
  const row=await db.prepare("SELECT payload FROM ops_journal WHERE "+scope+" AND item='listing-import' AND id=?").bind(...args,ref).first()
  data=parse(row?.payload)?.data
  result.materialIds=data?.material_ids||[]
 }
 if(!data||data.error)return {...result,error:data?.error||'记录不可用。'}
 const history=await all(db,"SELECT payload,created_at,revision FROM ops_journal WHERE "+scope+" AND item GLOB 'listing-step:*' AND json_extract(payload,'$.version')=? ORDER BY id DESC",...args,vid)
 return {...result,data,history:history.map(r=>({...parse(r.payload),revision:r.revision,at:r.created_at}))}
}

export async function record({db,owner,a,request,id,reply,redirect,scopeSql,state,rows}){
 const fail=(msg,status=400)=>reply('Listing 维护未保存。'+msg+' 请返回核对。',status,{'Content-Type':'text/plain; charset=utf-8'})
 if(!a||!state)return fail('请选择有效的 SKU。',409)
 if(Number(request.headers.get('content-length'))>400000)return fail('记录过长。',413)
 const raw=await request.text()
 if(raw.length>400000)return fail('记录过长。',413)
 const f=new URLSearchParams(raw),get=k=>(f.get(k)||'').trim()
 if(get('scope')!==id(a)||!/^\d{1,9}$/.test(get('revision')))return fail('商品或版本无效。',409)
 const rev=Number(get('revision'))
 let item,payload,anchor,version
 if(get('op')==='import'){
  if(get('data').length>40000)return fail('分析内容请控制在 40000 字以内。')
  const data=readListing(get('data'),a)
  if(data.error)return fail(data.error)
  const allowed=new Set(rows.map(x=>x.id))
  if(data.material_ids.some(x=>!allowed.has(x)))return fail('资料编号不属于当前商品和 SKU。')
  if(rev!==state.revision)return fail('已有其他人导入新版本，请刷新。',409)
  item='listing-import'
  payload={kind:'listing-import',title:'Listing 维护 · 人工导入 '+data.items.length+' 条建议',data}
  anchor='overview'
 }else if(get('op')==='step'){
  const index=Number(get('index')),entry=state.data?.items[index]
  version=state.choice?.vid
  if(!version||get('version')!==version||!entry||!/^\d{1,2}$/.test(get('index')))return fail('请选择对应版本的具体建议。',409)
  if(!stages.includes(get('status'))||!valid(get('note'),1000)||get('before').length>1500||get('after').length>1500)return fail('请检查状态和执行说明，变更前后内容各限 1500 字。')
  item='listing-step:'+version+':'+index
  payload={kind:'listing-step',title:'Listing 维护 · '+entry.where+' · '+get('status'),index,version,rule:entry.rule,issue:entry.issue,how:entry.how,check:entry.check,status:get('status'),note:get('note'),before:get('before'),after:get('after')}
  anchor='lm-'+index
 }else return fail('未知操作。')
 const saved=await db.prepare(`INSERT OR IGNORE INTO ops_journal(owner_id,admission_id,generation,sku,item,revision,payload)
 SELECT a.owner_id,a.id,a.generation,?,?,?,? ${scopeSql}
 AND a.owner_id=? AND a.id=? AND a.generation=? AND a.asin=? AND a.connection_id=? AND a.store_id=?
 AND EXISTS(SELECT 1 FROM ic_product_skus k WHERE k.owner_id=a.owner_id AND k.discovery_product_id=d.id AND k.asin=a.asin AND k.sku=?)
 AND ?=COALESCE((SELECT MAX(revision) FROM ops_journal WHERE ${scope} AND item=?),0)`)
 .bind(a.sku,item,rev+1,JSON.stringify(payload),owner,a.id,a.generation,a.asin,a.connection_id,a.store_id,a.sku,rev,...key(owner,a),item).run()
 if(!saved.meta.changes)return fail('记录、SKU 或准入已变化，请刷新。',409)
 const params=new URLSearchParams({tab:43,product:id(a),saved:version?'step-'+payload.index+'-'+(rev+1):'import-'+(rev+1)})
 if(!version&&(saved.meta.last_row_id||saved.meta.lastInsertRowid))version='i-'+(saved.meta.last_row_id||saved.meta.lastInsertRowid)
 if(version)params.set('listing',version)
 return redirect('/workspace?'+params+'#'+anchor)
}
