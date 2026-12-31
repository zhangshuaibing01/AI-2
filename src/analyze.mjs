// Workbook rules 2026-12-31. Every returned record is a single typed F metric.
// Missing evidence produces a narrower statement or no metric, never an imputed zero.
const str = x => String(x ?? '').trim()
const num = x => (typeof x === 'number' || typeof x === 'string' && /^\d+(?:\.\d+)?$/.test(str(x))) && Number.isFinite(+x) && +x >= 0 ? +x : null
const qty = x => Number.isSafeInteger(num(x)) ? +x : null
const unique = xs => [...new Set(xs.filter(Boolean))]
const group = (rows, key) => {
  const groups = new Map()
  for (const row of rows) {
    const k = key(row)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(row)
  }
  return groups
}
const day = x => {
  const s = str(x)
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return ''
  const ms = Date.parse(s)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === s ? s : ''
}
const index = s => Date.parse(s)/86400000
const iso = i => new Date(i*86400000).toISOString().slice(0,10)
const span = (a,b) => a===b ? a : a+' 至 '+b
const ref = r => str(r.evidence_id || r.batch_id)
function refs(rows) {
  const list = unique(rows.map(ref))
  return list.length > 16 && rows.every(r=>r.batch_id)
    ? unique(rows.map(r=>r.batch_id)).join('、') : list.join('、')
}
const basis = r => r.business_date || (r.period_start && r.period_end && span(r.period_start,r.period_end)) || '本批'
const unusable = /待核|冲突|拒收|隔离|无效|未通过|失败/
const ratio = (top, bottom, label='比率') => [top/bottom,label,{numerator:top,denominator:bottom}]

function emitTo(out, context) {
  return (question, meta, values) => {
    if (!meta.evidence_id) return
    for (const [name, arg] of Object.entries(values)) {
      const [v, unit='', extra={}] = Array.isArray(arg) ? arg : [arg]
      const numeric = typeof v === 'number'
      if (numeric ? !Number.isFinite(v) : !str(v)) continue
      out.push({
        analysis_run_id:context.runId || 'preview',analysis_table_id:'F'+question.slice(0,2),question_id:question,
        object_level:'子体',object_key:context.asin || context.sku || '',detail_key:'合计',current_window:'本批',
        comparison_window:'',metric_name:name,value_numeric:numeric ? v : null,value_text:numeric ? '' : str(v),
        value_date:'',unit_currency:unit,numerator:null,denominator:null,value_basis:'实测',
        sample_scope:'所选商品',answer_status:'部分支持',decision:'',reason:'',rule_version:context.ruleVersion || '2026-12-31.1',
        gap:'',impact:'',action:'',action_target:context.asin || context.sku || '',review_date:'',stop_rule:'',...meta,...extra
      })
    }
  }
}

// Order lines are unique within one product scope. A missing line number
// is acceptable only for a single unambiguous row of that order.
function orderBook(rows) {
  const byDay = new Map(), covered = new Set(), blocked = new Set(), valid = []
  const orderDay = r => day(r.business_date) || day(r.ordered_at)
  const coverage = r => {
    const a=day(r.period_start || orderDay(r)), b=day(r.period_end || orderDay(r))
    return a && b && a <= b && index(b)-index(a) < 1096 ? [index(a),index(b)] : null
  }
  const seen = new Set()
  let unknown = false
  for (const r of rows) {
    const range = coverage(r)
    if (!range) { unknown=true; continue }
    if (!seen.has(String(range))) {
      seen.add(String(range))
      for(let i=range[0];i<=range[1];i++) covered.add(i)
    }
    const d = orderDay(r)
    if (!d || index(d)<range[0] || index(d)>range[1]) {
      for(let i=range[0];i<=range[1];i++) blocked.add(i)
      if (d) blocked.add(index(d))
    }
  }
  const block = lines => lines.forEach(r=>blocked.add(index(orderDay(r))))
  for (const order of group(rows,r=>str(r.order_id)).values()) {
    if (!str(order[0].order_id) || unique(order.map(orderDay)).length!==1 ||
        order.length>1 && order.some(r=>!str(r.order_line_id))) { block(order); continue }
    for (const lines of group(order,r=>str(r.order_line_id)).values()) {
      let r = lines[0]
      const fingerprint = x=>JSON.stringify([x.ordered_units,x.cancelled_units,x.order_status,x.line_status,x.seller_sku])
      if (unique(lines.map(fingerprint)).length>1) {
        if (!lines.every(x=>Number.isFinite(Date.parse(x.status_updated_at)))) {block(lines);continue}
        const sorted = [...lines].sort((a,b)=>Date.parse(b.status_updated_at)-Date.parse(a.status_updated_at))
        if (Date.parse(sorted[0].status_updated_at)===Date.parse(sorted[1].status_updated_at)) {block(lines);continue}
        r = sorted[0]
      }
      const status = str(r.order_status), line = str(r.line_status)
      if (/取消|cancel/i.test(status+' '+line)) continue
      const units=qty(r.ordered_units), removed=str(r.cancelled_units) ? qty(r.cancelled_units) : 0
      if (unusable.test(r.quality_status) || !ref(r) || !orderDay(r) ||
          !/^(shipped|unshipped|partiallyshipped|shipping|invoiceunconfirmed|配送中|已配送|有效|已发货|未发货|部分发货|已完成|completed|已确认|已送达|delivered)$/i.test(status.replace(/[-_ ]/g,'')) ||
          /pending|待定|待确认/i.test(line) || units==null || removed==null || units<removed || units===0) {block(lines);continue}
      if(units===removed) continue
      const d=index(orderDay(r))
      if (!byDay.has(d)) byDay.set(d,[])
      byDay.get(d).push({row:r,units:units-removed})
      valid.push(r)
    }
  }
  function period(start,end) {
    let units=0, ok=!unknown
    const lines=[], orders=new Set()
    for(let i=start;i<=end;i++){
      if(!covered.has(i) || blocked.has(i)) ok=false
      for(const {row,units:n} of byDay.get(i)||[]) {
        units+=n
        orders.add(str(row.order_id))
        lines.push(row)
      }
    }
    return {units,orders:orders.size,ok:ok && lines.length>0,lines}
  }
  return {period,valid,byDay,blocked,unknown}
}

function sales(data,ctx,emit) {
  const book=orderBook(data.D06)
  const zone=ctx.timezone || (ctx.marketplace==='US'?'America/Los_Angeles':'UTC')
  const latest=day(ctx.asOf) || new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date())
  // Preserve the precise level of the order report even when no traffic report exists.
  const sku=unique(book.valid.map(r=>r.seller_sku))
  const level=sku.length===1 ? {object_level:'SKU',object_key:sku[0]} : {}
  const rows=[...book.byDay].sort(([a],[b])=>b-a)
  for (const [d,lines] of rows) {
    const incomplete=book.unknown || book.blocked.has(d) || iso(d)>=latest
    const meta={...level,current_window:iso(d),detail_key:'订单明细',evidence_id:refs(lines.map(x=>x.row)),
      sample_scope:lines.length+' 条有效订单行',decision:incomplete?'仅列已核实的部分订单':'已去重订单商品行',
      reason:'按下单业务日计件，排除取消与未确认订单。',
      gap: incomplete?'当日有待核行或尚未结束':'可售时段待核',impact:'未出现订单行的日期不补为零。',
      action:'核对当日完整导出和可售时段。',stop_rule:'范围、状态或订单行标识变化时重算。'}
    emit('07-01',meta,{'周期总件数':[lines.reduce((s,x)=>s+x.units,0),'件']})
  }
  // One D07 row per child, scope and source period. Conflicting totals are
  // quarantined; interval reports are never divided into synthetic days.
  const groups = new Map()
  for(const r of data.D07){
    if(!/^(子体|子商品|子asin|child|childasin)$/i.test(str(r.report_level).replace(/[-_ ]/g,'')) ||
       !/^(全量|全部|整体|总计|total|all)$/i.test(str(r.report_scope))) continue
    const from=day(r.business_date || r.period_start), to=day(r.business_date || r.period_end)
    if(!from || !to || from>to || index(to)-index(from)>1095) continue
    const k=from+'/'+to
    if(!groups.has(k)) groups.set(k,{from,to,rows:[]})
    groups.get(k).rows.push(r)
  }
  const intervals=[]
  for(const {from,to,rows:items} of [...groups.values()].sort((a,b)=>index(b.to)-index(a.to))){
    const r=items[0],s=qty(r.sessions),u=qty(r.ordered_units)
    if(s==null || items.some(x=>x.source_code!==r.source_code || x.report_grain!==r.report_grain || x.report_scope!==r.report_scope || qty(x.sessions)!==s || qty(x.ordered_units)!==u || str(r.source_timezone)!==str(x.source_timezone))) continue
    const start=index(from),end=index(to),n=end-start+1
    const window=span(from,to), d=book.period(start,end)
    const zones=unique([r.source_timezone,...d.lines.map(x=>x.source_timezone)])
    const aligned=d.ok && d.units===u && zones.length<=1 && d.lines.every(x=>x.child_asin && x.child_asin===r.child_asin)
    const closed=to<latest
    const uncertain=items.some(x=>x.quality_status==='部分') || d.lines.some(x=>x.quality_status==='部分' || !x.order_line_id)
    const issue=!closed?'期间尚未结束':zones.length>1?'报表时区不一致':!d.ok?'订单覆盖、状态或行号待核':u==null?'待核业务报告件数':d.units!==u?'订单件数与业务报告不一致':!aligned?'商品归属待核':!s?'会话为零':uncertain?'订单行号或部分原列待复核':''
    const e=refs([...items,...d.lines])
    const meta={current_window:window,evidence_id:e,sample_scope:'子 ASIN 全量 · '+n+' 天',
      answer_status:!issue?'已支持':'部分支持',gap:issue,
      decision: !issue?'成交和访问范围已对齐':issue,reason:!issue?'订单按单号去重，件数与业务报告一致。':'会话和报告件数仅按原层级列示。',
      impact:issue?'暂缓订单效率归因。':'不拆分至各 SKU。',action:issue?'核对日期、子体、时区和有效订单明细。':'对照上一完整周期复查两项转化率。',
      stop_rule:'统计范围变更或数据回补时重算。'}
    const values={'有效会话数':[s,'次'],'售出件数':[u,'件']}
    if(aligned) values['去重订单数']=[d.orders,'单']
    if(s>0 && u!=null) values['件数转化率']=ratio(u,s)
    if(s>0 && aligned && closed) values['订单转化率']=ratio(d.orders,s)
    emit('08-01',meta,values)
    if(closed&&r.source_code==='LX'&&u!=null&&[30,90].includes(n))
     emit('07-01',{...meta,decision:'领星区间销售件数，未拆分到各日',gap:'日级稳定性与可售天数待核'},{'周期总件数':[u,'件']})
    emit('11-02',{...meta,answer_status:'部分支持',gap:'入口分母与重叠范围待核',decision:'仅列子体实际总会话',
      impact:'不能分解自然、广告或站外访问。',action:'按入口核对实际会话口径。'},{'实际会话':[s,'次']})
    if(closed) intervals.push({start,end,n,s,u,o:aligned?d.orders:null,window,e,zone:zones[0],source:r.source_code,
      amount:r.currency_code==='USD'?num(r.ordered_sales):null,grain:r.report_grain || r.time_grain,scope:r.report_scope,uncertain})
  }
  const at=new Map(intervals.map(x=>[x.end+'/'+x.n,x]))
  const compare=(a,b)=>a && a.source===b.source && a.grain===b.grain && a.scope===b.scope && a.zone===b.zone
  // Use only contiguous fully observed days when forming a 7/30-day window.
  const last = intervals.reduce((x,r)=>r.n===1?Math.max(x,r.end):x,-Infinity)
  for(const n of [7,30]){
    if(!Number.isFinite(last)) continue
    const pair=[]
    for(const end of [last-n,last]){
      const days=Array.from({length:n},(_,i)=>at.get((end-i)+'/1'))
      if(days.some(x=>!x || !compare(days[0],x))) break
      const sum=k=>days.every(x=>x[k]!=null)?days.reduce((s,x)=>s+x[k],0):null
      pair.push({...days[0],start:end-n+1,end,n,s:sum('s'),u:sum('u'),o:sum('o'),
        window:span(iso(end-n+1),iso(end)),uncertain:days.some(x=>x.uncertain),e:unique(days.flatMap(x=>x.e.split('、'))).join('、')})
    }
    if(pair.length===2 && !at.has(last+'/'+n) && !at.has((last-n)+'/'+n)){
      for(const x of pair) {at.set(x.end+'/'+n,x);intervals.push(x)}
    }
  }
  const used = new Set()
  for(const b of intervals.sort((x,y)=>y.end-x.end || y.n-x.n)){
    const a=at.get((b.start-1)+'/'+b.n)
    if(!compare(a,b) || used.has(b.n)) continue
    used.add(b.n)
    compareWindows(a,b,emit)
  }
}

function compareWindows(a,b,emit) {
  const base={current_window:b.window,comparison_window:a.window,detail_key:b.n+' 天',
    sample_scope:'相邻两个完整 '+b.n+' 天窗',evidence_id:unique([a.e,b.e].flatMap(s=>s.split('、'))).join('、'),
    reason:'按同一子 ASIN、同范围及相邻等长期间比较。',stop_rule:'范围改变或数据回补后重新核对。'}
  if ([7,30].includes(b.n)) {
    emit('11-01',{...base,decision:b.s===a.s?'会话持平':b.s>a.s?'会话增加':'会话减少',
      gap:'入口及异常起点待核',action:'按同星期逐日复核入口变化。'},
      {['近'+b.n+'天会话差']:[b.s-a.s,'次'],'两期变化率':a.s>0?ratio(b.s-a.s,a.s):null})
  }
  const direct=a.source==='LX'&&b.source==='LX'&&a.grain==='区间'&&b.grain==='区间'&&a.u!=null&&b.u!=null
  if(direct&&a.amount!=null&&b.amount!=null&&a.u>0&&b.u>0){
   const old=a.amount/a.u,price=b.amount/b.u
   emit('07-05',{...base,decision:'按先替换销量、后替换每件销售额分解',gap:'折扣和订单结构待核',impact:'不能直接归因为标价变化。',
    action:'对照促销和商品组合。'},{'成交均价差':[price-old,'USD/件'],'销量影响额':[(b.u-a.u)*old,'USD'],'均价影响额':[(price-old)*b.u,'USD']})
  }
  if(!direct&&(a.o==null||b.o==null))return
  if(direct&&![7,30].includes(b.n))return
  const delta=b.u-a.u
  emit('07-02',{...base,decision:delta===0?'件数持平':delta>0?'件数增加':'件数减少',gap:'可售天数待核',
    action:delta<0?'先核实供货，再查访问与成交。':'复核常态销量与单件贡献。'},
    {'件数差':[delta,'件'],'变化率':a.u>0?ratio(delta,a.u):null,'有效日数':[b.n,'天']})
  if(!a.s || !b.s || !a.o || !b.o) return
  const ra=a.o/a.s, rb=b.o/b.s, ua=a.u/a.o, ub=b.u/b.o
  const pieces=[['访问', (b.s-a.s)*ra*ua,'核查访问入口及流量变化。'],
    ['转化',b.s*(rb-ra)*ua,'核查购买条件和商品页面变化。'],
    ['每单购买量',b.o*(ub-ua),'核查大单、套装及多件优惠。']]
  const residual=delta-pieces.reduce((sum,p)=>sum+p[1],0)
  if(Math.abs(residual)>1e-7) return
  const ranked=pieces.filter(p=>delta*p[1]>0).sort((x,y)=>Math.abs(y[1])-Math.abs(x[1]))
  const leaders=ranked.filter(p=>Math.abs(ranked[0][1]-p[1])<1e-7)
  const leader=leaders.length?leaders.map(x=>x[0]).join('、')+(leaders.length>1?'并列':''):'件数持平'
  const offsets=pieces.filter(p=>delta*p[1]<0).map(x=>x[0])
  emit('07-04',{...base,answer_status:a.uncertain||b.uncertain?'部分支持':'已支持',
    gap:a.uncertain||b.uncertain?'订单行号或部分原列待复核':'',decision:leader,impact:'分解贡献仅描述数量关系。',
    reason:'两期订购件数均与有效订单明细对平。'+(offsets.length?offsets.join('、')+'起抵消作用。':''),
    action:leaders.map(p=>p[2]).join('')||'核查各项变动是否相互抵消。'},
    {'订单差额':[b.o-a.o,'单'],...Object.fromEntries(pieces.map(p=>[p[0]+'影响件数',[p[1],'件']])),
      '差额残差':[Math.abs(residual)<1e-10?0:residual,'件'],'主导因素':[leader,'',{value_basis:'判断'}]})
  const diff=rb-ra
  if (!diff) return
  const low=diff>0?a:b, high=diff>0?b:a
  const plus=diff-Math.sign(diff)/low.s, minus=diff-Math.sign(diff)/high.s
  const label=plus*Math.sign(diff)<=1e-12 || minus*Math.sign(diff)<=1e-12 ? '样本敏感' : '单笔扰动未改变方向'
  const test={value_basis:'试算'}
  emit('08-02',{...base,decision:label,gap:'是否持续待复核',impact:'单笔扰动不代表显著性检验。',
    action:'下个完整周期复算转化率差。'},
    {'转化率差百分点':[diff*100,'百分点'],'增一单后差值':[plus*100,'百分点',test],
     '减一单后差值':[minus*100,'百分点',test],'样本敏感性':[label,'',test]})
}

function product(data,ctx,emit){
  const key=ctx.asin || ctx.sku
  if(data.D01.length && key){
    const skus=unique(data.D01.map(r=>r.seller_sku))
    const meta={evidence_id:refs(data.D01),decision:'仅覆盖本次选定商品',gap:'同父体其他子体覆盖待核',
      reason:'商品清单仅说明本批范围。',action:'按生效日核对父子关系和准入版本。',impact:'不推算父体总数。'}
    emit('01-01',meta,{'分析层级':ctx.asin?'子体':'SKU','可汇总范围':key})
    if(skus.length) emit('02-01',meta,{'SKU 清单':skus.join('、')})
  }
  for(const r of data.D02){
    const meta={evidence_id:ref(r),current_window:basis(r),detail_key:r.physical_version || ref(r),
      value_basis:'人工事实',decision:'保留原始填报',gap:'可比商品及实际贡献待核',action:'对照实物与本批经营数据，不覆盖人工定位。'}
    emit('02-04',meta,{'人工定位':r.manual_role})
    emit('06-01',meta,{'适用场景':r.use_case})
  }
  const candidates=data.D12.filter(r=>str(r.child_asin) && r.child_asin!==ctx.asin&&!ctx.siblings?.includes(r.child_asin))
  const sample=group(candidates,r=>r.child_asin)
  for(const [id,rows] of [...sample].slice(0,100)){
    const badge=rows.find(r=>qty(r.purchase_lower_bound)!=null)
    const meta={object_level:'竞品',object_key:id,detail_key:id,current_window:basis(rows[0]),evidence_id:refs(rows),
      sample_scope:'逐个核对前 '+Math.min(100,sample.size)+' 个候选，共 '+sample.size+' 个',
      gap:'用途、配置与变体归属待核',decision:'候选样本，暂不认定直接竞争',action:'核对同场景、规格、包装及交付门槛。'}
    emit('04-01',meta,{'待核规格':str(rows[0].specification) || '请核对 '+id+' 的套装件数和配置'})
    if(badge && unique(rows.map(x=>str(x.purchase_lower_bound))).length===1) emit('03-02',{...meta,
      current_window:basis(badge),evidence_id:ref(badge),value_basis:'下限',decision:'仅列单商品购买量下限',
      impact:'不可合计为市场月销量或年销量。',action:'按月核对可比样本的销量明细。'},
      {'观察日下限':[qty(badge.purchase_lower_bound),'购买量下限']})
  }
}

function keywords(data,ctx,emit){
  const observations=data.D15.filter(r=>str(r.query_raw) && (!r.result_asin || r.result_asin===ctx.asin) &&
    !/未查|未见|未上榜|榜外|失败|待核/.test(r.query_status) && !/份额榜|流量榜/.test(r.record_type))
  for(const [src,rows] of group(observations,r=>r.source_code || r.batch_id)){
    const candidates=rows.filter(r=>qty(r.organic_rank)>0 || str(r.sp_position))
      .sort((a,b)=>str(b.event_observed_at || b.period_end).localeCompare(str(a.event_observed_at || a.period_end)) ||
        (qty(a.organic_rank)||Infinity)-(qty(b.organic_rank)||Infinity))
    const terms=group(candidates,r=>str(r.query_raw).replace(/\s+/g,' ').toLowerCase())
    for(const [,matches] of [...terms].slice(0,100)){
      const r=matches[0], rank=qty(r.organic_rank), sp=str(r.sp_position)
      const meta={object_level:'词',object_key:r.query_raw,detail_key:src+' · '+r.query_raw,
        current_window:r.event_observed_at || basis(r),evidence_id:ref(r),action_target:r.query_raw,
        value_basis:r.value_basis==='预估'?'预估':'实测',sample_scope:src+' 可见词 '+terms.size+' 个，列前 '+Math.min(100,terms.size)+' 个',
        decision:'仅列该来源观测值',gap:'适用词范围及搜索深度待核',impact:'不能由反查词直接推断成交或完整覆盖率。',
        action:'按同站点、同子体和相近时段复查位置。',stop_rule:'更换来源或搜索范围后重建对照。'}
      if(rank>0){
        emit('09-02',meta,{'最近页码与名次':[rank,qty(r.page_number)>0?'第 '+r.page_number+' 页 · 名':'名']})
        const score=rank<=3?100:rank<=10?85:rank<=20?65:rank<=50?40:20
        emit('05-05',{...meta,decision:'自然位置初筛',value_basis:'相对值',gap:'可比价格及口碑待核'},
          {'自然排名分':[score,'分']})
      }
      if(sp && !/^(?:-|—|0|无|未见|未知|n\/?a|未上榜)$/i.test(sp)) emit('09-03',meta,{'最近观察位置':sp})
    }
  }
}

function supporting(data,emit){
  // Report-level ratios only. Never add spend across nested levels or treat
  // historical totals as authority to modify enabled campaigns.
  for(const r of data.D22.slice(0,100)){
    if(!r.campaign_id || !r.report_level) continue
    const clicks=qty(r.clicks),views=qty(r.impressions),orders=qty(r.attributed_orders),spend=num(r.spend),sales=num(r.attributed_sales)
    const meta={object_level:r.report_level,object_key:r.ad_group_id||r.campaign_id,
      current_window:basis(r),detail_key:ref(r),evidence_id:ref(r),sample_scope:'按报表原行，最多列前 100 行',
      decision:'单一层级表现',gap:'启用状态、归因回补及成本待核',impact:'不能直接判盈亏或据此停投。',action:'核对成熟归因窗口及可归属贡献。'}
    if(r.source_code==='LX'&&r.report_level.startsWith('活动整体')){
      const note={...meta,gap:'购买归属、归因成熟度与成本需核实',decision:'活动级支出单列，不能相加作为本品花费',
        action:'核实共享活动的商品级广告报告。'}
      emit('10-01',note,{'启用活动清单':String(r.campaign_id),'独享与共享标记':r.report_level})
      if(spend!=null&&r.currency_code)emit('10-02',note,{'活动花费':[spend,r.currency_code]})
    }
    const mature=/^(已成熟|成熟|已回补|完整|mature|complete)$/i.test(str(r.attribution_status)) && str(r.attribution_window)
    emit('10-04',meta,{'点击率':views>0 && clicks!=null && clicks<=views?ratio(clicks,views):null,
      '实际点击成本':clicks>0 && spend!=null && r.currency_code?ratio(spend,clicks,r.currency_code+'/点击'):null,
      '广告点击转化率':mature && clicks>0 && orders!=null?ratio(orders,clicks):null})
    if(mature && spend!=null && r.currency_code) emit('10-05',meta,
      {'实际CPA':orders>0?ratio(spend,orders,r.currency_code+'/单'):null,'实际ACOS':sales>0?ratio(spend,sales):null})
  }
  const fees=data.D25.filter(r=>str(r.fee_type) && str(r.signed_amount) && Number.isFinite(Number(r.signed_amount)) && r.currency_code)
  for(const [currency,rows] of group(fees,r=>r.currency_code)){
    emit('12-01',{object_level:'账单',object_key:currency,action_target:'结算流水',evidence_id:refs(rows),detail_key:currency,decision:'账单仅能说明已记录费项',
      gap:'收入、成本和完整结算范围待核',impact:'暂不确认净利润。',action:'逐项核对订单、成本和结算流水。'},
      {'已覆盖费项':unique(rows.map(r=>r.fee_type)).join('、')})
  }
  for(const r of data.D27.slice(0,100)){
    if(!r.inventory_as_of || r.age_bucket || /库龄|age/i.test(r.inventory_view)) continue
    const quantities=[r.available_units,r.reserved_units,r.unsellable_units].map(qty)
    const total=qty(r.on_hand_units)
    if(total!=null && quantities.reduce((a,n)=>a+(n??0),0)>total) continue
    emit('13-01',{...(r.seller_sku?{object_level:'SKU',object_key:r.seller_sku}:{}),current_window:r.inventory_as_of,detail_key:[r.warehouse_id,ref(r)].filter(Boolean).join(' · '),
      evidence_id:ref(r),decision:'仅列原快照，跨仓及跨时点不相加',gap:'在途与最新供货状态待核',
      sample_scope:'按快照原行，最多列前 100 行',action:'对照已上架数量和最新可售库存。'},
      {'即时可售量':[quantities[0],'件'],'预留量':[quantities[1],'件'],'不可售量':[quantities[2],'件']})
  }
}

export function analyzeSheets(data,context={}){
  const out=[], filtered={}
  for(const key of ['D01','D02','D06','D07','D12','D15','D22','D25','D27']){
    filtered[key]=(Array.isArray(data?.[key])?data[key]:[]).filter(r=>r && (key==='D06'||ref(r) && !unusable.test(r.quality_status)) &&
      (!context.store || !r.store_id || r.store_id===context.store) &&
      (!context.marketplace || !r.marketplace || r.marketplace===context.marketplace) &&
      (key==='D12' || (!context.asin || !r.child_asin || r.child_asin===context.asin) &&
        (key==='D07'|| !context.sku || !r.seller_sku || r.seller_sku===context.sku)))
  }
  const emit=emitTo(out,context)
  sales(filtered,context,emit)
  product(filtered,context,emit)
  keywords(filtered,context,emit)
  supporting(filtered,emit)
  return out
}
