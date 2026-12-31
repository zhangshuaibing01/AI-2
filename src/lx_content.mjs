// Only the verified listing and its marketplace content. Never retain account,
// reviewer, buyer, order or contact identifiers from review management.
const first=(r,names)=>names.map(k=>r[k]).find(x=>typeof x==='string'&&x.trim())?.trim()
const clean=x=>typeof x==='string'?x.replace(/\b[\w.+-]+@[\w.-]+\.[a-z]+\b/gi,'[隐去邮箱]').replace(/\b\d{3}-\d{7}-\d{7}\b/g,'[隐去单号]').replace(/\+?\d[\d ().-]{8,}\d/g,'[隐去号码]').slice(0,8000):undefined
const take=(v,n=500)=>typeof v==='string'||typeof v==='number'?String(v).slice(0,n):undefined
export function inspectContent(tool,d,{asin,sid,msku}){
 const list=[d,d?.list,d?.records,d?.rows,d?.data].find(Array.isArray)
 const fields=o=>Object.keys(o||{}).filter(k=>/^[a-zA-Z_][a-zA-Z0-9_]{0,65}$/.test(k)).slice(0,160)
 const report={tool,code:take(d?.code,16),outer:fields(Array.isArray(d)?null:d),returned:list?.length??null,total:Number.isSafeInteger(d?.total)?d.total:null,fields:fields(list?.[0]),items:[]}
 if(!list)return report
 for(const r of list){
  if(!r||typeof r!=='object')continue
  const store=r.store_id??r.storeId??r.sid
  if(store!=null&&String(store)!==sid||r.mid!=null&&String(r.mid)!=='1')continue
  if(tool==='customer_review_detail_list'){
   if(r.asin!==asin)continue
   const body=clean(first(r,['last_content','review_content','content','reviewContent']))
   const date=first(r,['review_time','review_date','reviewTime'])?.slice(0,10)
   const star=Number(r.last_star??r.star??r.rating)
   report.items.push({body,day:/^\d{4}-\d\d-\d\d$/.test(date)?date:null,star:star>0&&star<=5?star:null})
  }else if(tool==='sales_aplus_content_list'){
   const asins=r.asinList??r.asin_list??r.asins??r.asin
   const matched=Array.isArray(asins)?asins.some(x=>(x?.asin??x)===asin):String(asins||r.asinUrl||'').split(/[^A-Z0-9]+/).includes(asin)
   if(asins!=null&&!matched)continue
   const value=r.content??first(r,['contentText','descriptionText','content_text'])
   const raw=typeof value==='string'?value:JSON.stringify(value??null)
   const content=raw==='null'||!raw.trim()?undefined:raw.slice(0,32000)
   report.items.push({matched,linkCount:take(r.asinNum),updated:take(r.lastUpdateTime??r.updateTime),status:take(r.statusName??r.status),badge:take(r.badgeName),name:take(r.name),content,contentLength:content?raw.length:0})
  }else if(tool==='erp_listing'||tool==='amazon_publish_draft_list'){
   if(String(store)!==sid||r.msku!==msku||r.asin&&r.asin!==asin||tool==='erp_listing'&&r.asin!==asin)continue
   const bullets=r.bullet_point??r.bullet_points??r.bulletPoints
   report.items.push({title:take(first(r,['item_name','title','product_name'])),variation:take(r.variant_text??r.variant),brand:take(r.seller_brand??r.brand_name),description:take(first(r,['product_description','productDescription']),10000),search:take(first(r,['generic_keyword','search_terms','generic_keywords']),2000),bullets:Array.isArray(bullets)?bullets.map(v=>take(v?.value??v,1500)).filter(Boolean).slice(0,10):[]})
  }
 }
 return report
}
export async function readContent(call,save,scope,mode){
 const {sid,asin,msku,start,end}=scope
 if(!/^\d+$/.test(sid)||!Number.isSafeInteger(+sid)||!/^[A-Z0-9]{10}$/.test(asin)||!msku)throw Error('scope')
 const queries={
  erp_listing:{offset:0,length:20,pvi_ids:'',sids:sid,search_field:'msku',search_value:[msku]},
  sales_aplus_content_list:{pageNo:1,pageSize:20,storeIdList:[+sid],searchField:'asin',searchValue:asin},
  customer_review_detail_list:{offset:0,length:50,sids:sid,search_field:'asin',search_value:asin,date_field:'review_time',start_date:start,end_date:end},
  amazon_publish_draft_list:{offset:0,length:20,country_id:[],store_id:[+sid],msku:[msku]}
 }
 const checks=[]
 for(const [tool,args] of Object.entries(queries)){
  if(mode!=='lx_content'&&mode!=='lx_content_'+tool)continue
  try{checks.push(inspectContent(tool,await call(tool,args),scope))}
  catch(e){checks.push({tool,failed:true,stage:['tool','scope','network','timeout','auth','protocol'].includes(e.message)?e.message:'unknown',items:[]})}
 }
 if(!checks.length)throw Error('target')
 await save('lx_content',{checks})
 return checks
}
