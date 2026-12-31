import {originalFiles} from './raw_sheets.mjs'
const num=v=>{const s=String(v??'').trim().replaceAll(',','');return s&&Number.isFinite(parseFloat(s))&&Number.isFinite(Number(s.replace(/%$/,'')))?parseFloat(s)/(s.endsWith('%')?100:1):null}
const pct=x=>x==null?null:Math.round(x*10000)/100
export async function originalMetrics(db,o,a){
 const files=await originalFiles(db,o,a),seen=new Set(),tabs=[]
 for(const f of files)for(const t of f.tabs){
  const k=f.name+'|'+t.name
  if(seen.has(k))continue
  seen.add(k)
  if(t.parts>0)tabs.push({...t,file:f.name,origin:f.origin})
 }
 if(!tabs.length)return null
 const prefixes=tabs.map(t=>'raw:'+t.upload+':'+t.tab+':')
 const records=[]
 for(let i=0;i<prefixes.length;i+=5)records.push(...(await db.prepare("SELECT entity_key k,payload_json v FROM mcp_permanent_history WHERE owner_id=? AND source='mixed' AND dataset='sheet_raw_page' AND json_extract(scope_json,'$.admission_id')=? AND json_extract(scope_json,'$.generation')=? AND json_extract(scope_json,'$.sku')=? AND json_extract(scope_json,'$.customer_id')=? AND json_extract(scope_json,'$.store_id')=? AND rtrim(entity_key,'0123456789') IN (SELECT value FROM json_each(?))").bind(o,a.id,a.generation,a.sku,a.customer_id,a.store_id,JSON.stringify(prefixes.slice(i,i+5))).all()).results)
 const map=new Map(records.map(r=>[r.k,JSON.parse(r.v).data]))
 const decoded=[]
 for(const [i,t] of tabs.entries()){
  const raw=Array.from({length:t.parts},(_,n)=>map.get(prefixes[i]+n)).join('')
  if(raw.length!==t.characters)continue
  const tab=JSON.parse(raw)
  if(tab.name===t.name&&tab.rows.length===t.rows)decoded.push({...t,rows:tab.rows})
 }
 const result=deriveOriginals(decoded,a,files)
 const audit=files.flatMap(f=>f.tabs.map(t=>{
  const r=decoded.find(x=>x.id===t.id),h=r?.rows[0]||[],s=r?.rows[1]||[]
  const reason=!r?'同名旧版本或分片不全':/^notes?$/i.test(t.name)?'说明页':h[0]==='词语'?'词根统计，不能替代完整搜索词':/分年对比/.test(t.name)||h[5]==='年销量'||h[0]==='月份'?'年度或同源汇总，防重复':s[12]==='ABA Top3集中度-点击'?'D14 竞争集中度':s[8]==='子体近30天销量'?'D16 规格，销量档位不当件数':h[1]==='Buybox价格($)'?'D08 报价与 D17 评分':h[2]==='关联ASIN'?'D12、D16、D20 关联样本':h[5]==='日销量'||/变体对比/.test(t.name)?'D13 销量估计':result.used.includes(String(t.id))?'已匹配原表扩展规则':'标准批次或候选样本，按证据核对'
  return [f.name,t.name,t.id,r?.rows.length??null,reason]
 }))
 result.panels.push({page:39,id:'rawUse',title:'原始工作表用途',note:'工作表行数含表头与说明。重复的年度、月度与变体汇总不叠加。',head:['文件','工作表','原表编号','还原行数','处理方式'],rows:audit})
 return {...result,decoded}
}
export function deriveOriginals(tabs,a,files=[]){
 const data={},metrics=[],panels=[],used=new Set()
 const block=(page,id,title,note,head,rows,chart)=>{if(rows.length)panels.push({page,id,title,note,head:head.split('|'),rows,chart})}
 block(39,'originals','原表读取清单','行数含标题和说明。原始文件与标准字段分开保存。','原件|文件|页签|行|列|分片|工作表编号',files.flatMap(f=>f.tabs.map(t=>[f.id,f.name,t.name,t.rows,t.columns,t.parts,t.id])))
 for(const t of tabs){
  const r=t.rows,h=r[0]||[],s=r[1]||[],id=String(t.id)
  const target=t.file.toUpperCase().includes(a.asin)
  const add=(d,i,x)=>{used.add(id);(data[d]??=[]).push({store_id:a.store_id,marketplace:'US',source_code:t.origin+'-RAW',source_locator:t.name+'!'+i,evidence_id:id,value_basis:'第三方估算',quality_status:'部分',batch_id:'raw-'+id,revision_id:'raw-'+id,...x})}
  const metric=(q,name,value,win,key,unit='')=>{if(value==null)return;used.add(id);metrics.push({question_id:q,analysis_table_id:'F'+q.slice(0,2),metric_name:name,value_numeric:typeof value==='number'?value:null,value_text:typeof value==='string'?value:'',unit_currency:unit,current_window:win,object_key:key,object_level:'外部样本',evidence_id:id,answer_status:'部分',value_basis:'第三方估算',rule_version:'原表扩展 v1'})}
  if(target&&s[30]==='自然流量'&&s[31]==='SP(常规)流量'&&s[1]==='日期'){
   const rows=[]
   for(const [i,x] of r.entries())if(i>=2&&/^\d{4}-\d\d-\d\d$/.test(x[1])){
    const vals=x.slice(30,35).map(num)
    vals.forEach((v,j)=>{if(v!=null)add('D20',i+1,{child_asin:a.asin,business_date:x[1],time_grain:'日',channel:s[30+j],traffic_score:v,reported_share:num(x[35+j]),share_base_scope:'本品流量得分'})})
    rows.push([x[1],...vals,num(x[19]),x[16],num(x[28]),id])
   }
   rows.sort((a,b)=>a[0].localeCompare(b[0]))
   block(40,'organicDaily','自然与广告流量逐日对照','柱图为自然流量得分。空白表示未报告，得分不能换算为访客。','日期|自然分|常规SP|推荐SP|SB|SBV|成交价 $|小类排名|评论数|证据',rows,{x:0,y:1,daily:true})
   const last=rows.slice(-14)
   if(last.length===14&&Date.parse(last[13][0])-Date.parse(last[0][0])===13*86400000)for(let j=1;j<=5;j++)if(last.every(x=>x[j]!=null))metric('11-03','渠道规模差',Math.round(last.reduce((v,x,i)=>v+(i<7?-1:1)*x[j],0)*100)/100,last[7][0]+' 至 '+last[13][0],s[29+j],'分')
  }
  if(s[4]==='总流量得分'&&s[5]==='总流量占比'&&r.slice(2).some(x=>x[1]===a.asin)){
   const rows=[]
   r.slice(2).forEach((x,i)=>{if(!/^[A-Z0-9]{10}$/.test(x[1]))return
    add('D20',i+3,{child_asin:x[1],channel:'全部',channel_level:1,detail_coverage:'变体',traffic_score:num(x[4]),reported_share:num(x[5]),share_base_scope:'变体样本',time_grain:'导出窗口'})
    rows.push([x[1],x[3],num(x[4]),pct(num(x[5])),pct(num(x[6])),pct(num(x[7])),id])
    if(x[1]===a.asin&&num(x[6])!=null&&num(x[7])!=null)metric('11-02','自然与广告占比',pct(num(x[6]))+'% / '+pct(num(x[7]))+'%',h[0],a.asin)
   })
   block(41,'variantScores','变体流量与广告依赖','变体占比以样本总分为分母。自然和广告占比以各变体自身得分为分母。','ASIN|规格|总分|变体占比 %|自然 %|广告 %|证据',rows)
  }
  if(target&&s.includes('推荐专栏名称')){
   let day=''
   const weekly=s[0]==='时间',j=weekly?1:0,rows=[]
   r.slice(2).forEach((x,i)=>{
    if(weekly&&x[0])day=x[0].slice(0,10).replaceAll('.','-')
    if(!x[j])return
    add('D20',i+3,{child_asin:a.asin,channel:'推荐专栏',referral_placement:x[j],business_date:day,time_grain:weekly?'周':'滚动窗口',reported_share:num(x[j+1]),traffic_score:weekly?num(x[3]):null,share_base_scope:'专栏内部'})
    rows.push([day||h[0],x[j],pct(num(x[j+1])),weekly?num(x[3]):null,weekly?null:num(x[3]),weekly?null:num(x[4]),id])
   })
   block(42,weekly?'weeklyPositions':'recentPositions',weekly?'推荐专栏周趋势':'推荐专栏导出窗口','仅比较同一窗口内的专栏份额。周标签沿用原表，活动与词可能重复。','窗口|专栏|份额 %|得分|活动|词数|证据',rows)
  }
  if(h[0]==='日期'&&h[1]?.includes('周搜索量')){
   const word=h[1].split('的')[0],rows=[]
   r.slice(1).forEach((x,i)=>{const day=x[0]?.replace(/^周:/,'');if(!/^\d{4}-\d\d-\d\d$/.test(day)||num(x[1])==null)return
    add('D10',i+2,{query_raw:word,query_norm:word.toLowerCase(),period_type:'周',business_date:day,time_grain:'周',search_volume:num(x[1]),market_scope:'美国站',volume_basis:'SIF 周搜索量'})
    rows.push([day,num(x[1]),num(x[2]),num(x[3]),x[4],id])})
   rows.sort((a,b)=>a[0].localeCompare(b[0]))
   block(40,'weeklyQuery',word+' · 周搜索趋势','主词量与词根量分列，存在重叠。','周标签|主词搜索量|ABA排名|词根量|节日|证据',rows,{x:0,y:1})
   const x=rows.at(-1),y=rows.at(-2)
   if(y?.[1]>0&&Date.parse(x[0])-Date.parse(y[0])===604800000)metric('03-03','周变化',x[1]/y[1]-1,x[0],word,'比例')
  }
  if(s[7]==='点击转化率'||h[6]==='点击转化率'){
   const sif=s[7]==='点击转化率',j=sif?1:0,rows=[]
   r.slice(j+1).forEach((x,i)=>{if(!x[j])return
    add('D14',i+j+2,{query_raw:x[j],time_grain:sif?"导出窗口":"周",currency_code:!sif&&h[8]?.includes("($)")?"USD":null,market_click_cvr:num(x[j+6]),suggested_bid:num(x[j+8]),market_cpa:num(x[j+11]),top3_click_share:sif?num(x[23]):null,top3_conversion_share:sif?num(x[24]):null})
    if(sif)for(const [k,n] of [[23,'前三点击集中度'],[24,'前三转化集中度']])metric('05-03',n,num(x[k]),'SIF 导出窗口',x[j],'比例')
    rows.push([x[j],num(x[j+2]),pct(num(x[j+6])),num(x[j+8]),num(x[j+11]),id])})
   block(42,'cost'+id,(sif?'SIF':'卖家精灵')+' · 市场获客成本 #'+id,t.file+'。市场估计不替代本品广告实绩。','词|搜索量|点击转化 %|建议竞价 $|市场CPA $|证据',rows)
  }
  if(s[12]==='提升与降低-精准_推荐竞价'&&s[27]==='仅降低/固定-广泛_推荐竞价'){
   const rows=[]
   r.slice(2).forEach((x,i)=>{for(let j=12;j<=27;j+=3){
    if(!x[1]||num(x[j])==null)continue
    const mode=s[j].split('_')[0]
    add('D14',i+3,{query_raw:x[1],match_type:mode,suggested_bid:num(x[j])})
    rows.push([x[1],mode,num(x[j+1]),num(x[j]),num(x[j+2]),id])
   }})
   block(42,'bids'+id,'竞价策略与匹配方式 #'+id,'市场参考区间，不是店铺已执行出价。','关键词|策略与匹配|最低 $|推荐 $|最高 $|证据',rows)
  }
  if(target&&s[1]==='广告搜索词'){
   r.slice(2).forEach((x,i)=>{if(x[1])add('D20',i+3,{channel:'SP',channel_level:2,parent_channel:'广告',detail_coverage:x[1],reported_share:num(x[3]),share_base_scope:'Listing SP广告流量'})})
   block(42,'adTerms'+id,'Listing 广告搜索词 #'+id,'外部观察到的 SP 展示，不能据此判定单词盈利。','词|贡献 %|份额 %|活动数|组数|变体数|市场点击转化 %|证据',r.slice(2).map(x=>[x[1],pct(num(x[3])),pct(num(x[4])),num(x[5]),num(x[6]),num(x[7]),pct(num(x[8])),id]))
   used.add(id)
  }
  if(target&&h[1]==='最近几月'&&h[5]==='月销量'){
   const rows=r.slice(1).filter(x=>x[2]===a.asin&&/^\d{4}-\d\d$/.test(x[1])).map(x=>[x[1],num(x[5]),num(x[6]),num(x[7]),id]).reverse()
   block(40,'salesMonths','卖家精灵月销量估计','保留来源月份，当前月可能不完整。与领星 SKU 销量分开。','月份|估计件数|估计销售额 $|均价 $|证据',rows,{x:0,y:1})
   used.add(id)
  }
 }
 return {data,metrics,panels,used:[...used]}
}
