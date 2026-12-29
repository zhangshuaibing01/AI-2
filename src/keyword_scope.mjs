// Parent-scoped append-only keyword applicability. Existing keywords have no rule
// and therefore retain the old all-children behavior. No upstream calls or migration.
import {icAll,icOne,icParse} from './integration_core.mjs'
const groupType='keyword_scope_group',ruleType='keyword_scope_rule'
const eventScope="owner_id=? AND connection_id=? AND customer_id=? AND store_id=? AND marketplace_id=? AND subject_asin=? AND event_scope='parent' AND object_type IN ('keyword_scope_group','keyword_scope_rule')"
const listScope="owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku='' AND archived=0 AND source='manual'"
const parent=a=>a.parent_asin||a.asin
const env=(owner,a)=>[owner,a.connection_id,a.customer_id,a.store_id,a.marketplace_id,parent(a)]
const keys=(owner,a)=>[owner,a.connection_name,a.customer_id,a.store_id,a.marketplace_id,parent(a)]
const uniq=a=>[...new Set(a)]
const cleanList=x=>Array.isArray(x)?uniq(x.filter(v=>typeof v==='string')):[]
const defaultRule=()=>({mode:'all',groups:[],include:[],exclude:[]})
function ruleOf(p){
 return {mode:['all','targeted','none'].includes(p?.mode)?p.mode:'none',groups:cleanList(p?.groups),include:cleanList(p?.include),exclude:cleanList(p?.exclude)}
}
export async function loadKeywordScope(db,owner,a){
 const groups=new Map(),rules=new Map()
 if(!a?.connection_id||!a.marketplace_id)return {groups,rules,version:0}
 const rows=await icAll(db,`SELECT id,object_type,object_id,details_json FROM p03_product_events WHERE id IN (SELECT MAX(id) FROM p03_product_events WHERE ${eventScope} GROUP BY object_type,object_id) AND ${eventScope} ORDER BY id`,...env(owner,a),...env(owner,a))
 let version=0
 for(const r of rows){version=Math.max(version,Number(r.id)||0);const p=icParse(r.details_json,{})
  if(r.object_type===groupType){if(!p.archived&&typeof p.name==='string')groups.set(r.object_id,{id:r.object_id,name:p.name,members:cleanList(p.members)})}
  else if(r.object_type===ruleType)rules.set(r.object_id,ruleOf(p))
 }
 return {groups,rules,version}
}
export function applicable(rule,groups,asin){
 if(rule.exclude.includes(asin)||rule.mode==='none')return false
 if(rule.mode==='all')return true
 return rule.include.includes(asin)||rule.groups.some(id=>groups.get(id)?.members.includes(asin))
}
export const getKeywordRule=(state,id)=>state.rules.get(id)||defaultRule()
export async function filterApplicable(db,owner,a,words){
 if(!words.length||!a?.connection_id||!a?.marketplace_id)return words
 const state=await loadKeywordScope(db,owner,a)
 return words.filter(w=>applicable(getKeywordRule(state,w.id),state.groups,a.asin))
}
// Group members are stable ASINs within one verified parent/shop/connection.
// Current authorized admissions always determine the available child set.
export function keywordMembers(admitted,selected){
 return [...new Map(admitted.filter(p=>p.connection_id===selected.connection_id&&p.customer_id===selected.customer_id&&p.store_id===selected.store_id&&p.marketplace_id===selected.marketplace_id&&parent(p)===parent(selected)).map(p=>[p.asin,p])).values()]
}
export async function memberDetails(db,owner,members){
 const skus=members.length?await icAll(db,"SELECT discovery_product_id,sku FROM ic_product_skus WHERE owner_id=? AND discovery_product_id IN (SELECT value FROM json_each(?)) ORDER BY sku",owner,JSON.stringify(members.map(m=>m.discovery_id))):[]
 return members.map(p=>({...p,skus:skus.filter(s=>s.discovery_product_id===p.discovery_id).map(s=>s.sku)}))
}
const bad=message=>({ok:false,message})
export async function changeKeywordScope({db,owner,selected,members,scopeSql,form}){
 const state=await loadKeywordScope(db,owner,selected),op=form.get('op'),allowed=new Set(members.map(p=>p.asin))
 if(String(state.version)!==form.get('scope_version'))return bad('归属规则已变化，请刷新后重新操作。')
 const take=k=>uniq(form.getAll(k))
 const validMembers=xs=>xs.length<=500&&xs.every(x=>allowed.has(x))
 let events=[],message='',usedChildren=[],keywordIds=[]
 if(op==='group-save'||op==='group-archive'){
  const id=form.get('group_id')||'',old=state.groups.get(id),name=(form.get('group_name')||'').trim(),selectedMembers=take('member')
  if(id&&!old)return bad('子体分组已不存在。')
  if(op==='group-archive'){
   if(!old)return bad('请选择需要归档的分组。')
   events=[{type:groupType,id,action:'归档关键词子体分组',payload:{...old,archived:true}}]
   message='已归档分组 '+old.name+'；关联规则保留历史，该分组不再参与匹配。'
  }else{
   if(!name||name.length>60||/[\r\n]/.test(name)||!selectedMembers.length||!validMembers(selectedMembers))return bad('请输入分组名称，并选择本父体下有效子体（最多 500 个）。')
   if([...state.groups.values()].some(g=>g.id!==id&&g.name.toLowerCase()===name.toLowerCase())||(!id&&state.groups.size>=100))return bad('分组名称已存在，或当前分组达到 100 个。')
   usedChildren=selectedMembers
   events=[{type:groupType,id:id||crypto.randomUUID(),action:id?'更新关键词子体分组':'新建关键词子体分组',payload:{name,members:selectedMembers,archived:false}}]
   message='已保存分组 '+name+' · '+selectedMembers.length+' 个子体。'
  }
 }else if(op==='scope-save'||op==='scope-exclude'||op==='scope-unexclude'){
  const ids=take('ids'),exclude=take('exclude'),include=take('include'),groups=take('group'),mode=form.get('mode')
  if(!ids.length||ids.length>100||ids.some(x=>!x||x.length>160))return bad('请选择本页 1–100 个关键词。')
  if(!validMembers(exclude)||!validMembers(include)||groups.length>100||groups.some(g=>!state.groups.has(g)))return bad('请选择当前父体的有效分组或子体。')
  if(op==='scope-save'&&(!['all','targeted','none'].includes(mode)||(mode==='targeted'&&!groups.length&&!include.length)))return bad('请选择适用类型；指定范围至少选择一个分组或子体。')
  if(op!=='scope-save'&&!exclude.length)return bad('请勾选要追加或取消排除的子体。')
  const entries=await icAll(db,'SELECT id,keyword FROM kw_keywords WHERE '+listScope+' AND id IN (SELECT value FROM json_each(?))',...keys(owner,selected),JSON.stringify(ids))
  if(entries.length!==ids.length)return bad('关键词已移除或不属于当前父体，请刷新。')
  usedChildren=uniq([...exclude,...include]);keywordIds=ids
  events=entries.map(w=>{
   const prior=getKeywordRule(state,w.id)
   const rule=op==='scope-save'?{mode,groups:mode==='targeted'?groups:[],include:mode==='targeted'?include:[],exclude:mode==='none'?[]:exclude}:{...prior,exclude:op==='scope-exclude'?uniq([...prior.exclude,...exclude]):prior.exclude.filter(x=>!exclude.includes(x))}
   return {type:ruleType,id:w.id,action:op==='scope-save'?'设置关键词适用范围':op==='scope-exclude'?'追加关键词排除子体':'取消关键词排除子体',payload:{keyword:w.keyword,...rule,previous:prior}}
  })
  message='已更新 '+entries.length+' 个关键词的'+(op==='scope-save'?'适用范围':op==='scope-exclude'?'排除规则':'排除规则（取消排除）')+'。'
 }else return bad('不支持的关键词归属操作。')
 // One INSERT statement commits the whole batch or none. Recheck origin,
 // scope version, selected active words, and currently authorized child ASINs.
 const encoded=JSON.stringify(events)
 if(new TextEncoder().encode(encoded).length>750000)return bad('所选关键词及子体组合过多，请分批操作。')
 const currentFamily=scopeSql+" AND a.owner_id=? AND a.connection_id=? AND a.customer_id=? AND a.store_id=? AND d.marketplace_id=? AND COALESCE(NULLIF(d.parent_asin,''),d.asin)=?"
 const result=await db.prepare(`INSERT INTO p03_product_events(owner_id,connection_id,connection_name,customer_id,store_id,marketplace_id,subject_asin,event_scope,object_type,object_id,action,details_json)
 SELECT ?,?,?,?,?,?,?,'parent',json_extract(j.value,'$.type'),json_extract(j.value,'$.id'),json_extract(j.value,'$.action'),json_extract(j.value,'$.payload')
 FROM json_each(?) j
 WHERE EXISTS(SELECT 1 ${currentFamily} AND a.id=? AND a.generation=?)
 AND (SELECT COALESCE(MAX(id),0) FROM p03_product_events WHERE ${eventScope})=?
 AND (SELECT COUNT(DISTINCT a.asin) ${currentFamily} AND a.asin IN (SELECT value FROM json_each(?)))=?
 AND (SELECT COUNT(*) FROM kw_keywords WHERE ${listScope} AND id IN (SELECT value FROM json_each(?)))=?`)
 .bind(owner,selected.connection_id,selected.connection_name,selected.customer_id,selected.store_id,selected.marketplace_id,parent(selected),encoded,
 ...env(owner,selected),selected.id,selected.generation,...env(owner,selected),state.version,...env(owner,selected),JSON.stringify(usedChildren),usedChildren.length,...keys(owner,selected),JSON.stringify(keywordIds),keywordIds.length).run()
 if(Number(result.meta?.changes)!==events.length)return bad('授权、关键词或归属规则已变化，本次未保存，请刷新。')
 return {ok:true,message}
}
