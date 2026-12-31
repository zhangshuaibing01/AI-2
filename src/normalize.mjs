import { dFields } from './sheet_config.mjs';

// A match names a candidate column. It never certifies the platform's export contract.
const shared = {
  child_asin:'ASIN|子体ASIN|Child ASIN|ASIN（子）|子商品ASIN|子体|ASIN（子商品）',
  parent_asin:'父体ASIN|Parent ASIN|ASIN（父）|父商品ASIN|ASIN（父商品）',
  seller_sku:'SKU|卖家SKU|商家SKU|MSKU|Seller SKU', currency_code:'币种|货币代码|currency',
  business_date:'日期|date|业务日期', marketplace:'marketplace-id|站点代码'
};
const aliases = {
  D01:{child_asin:'asin1', listing_status:'status|商品状态|销售状态|上架状态', relation_type:'parentage-level|parent-child|parentage|变体角色|父子关系'},
  D02:{product_model:'型号|品牌型号',use_case:'用途|使用场景',audience:'人群|目标人群',attribute_name:'规格名|属性名',attribute_value:'规格值|属性值',attribute_unit:'单位',manual_role:'定位|人工定位|子体定位',pack_size:'每套件数|套装数量',planned_channel:'推广渠道',product_contents:'配件清单|产品包含物|包装清单|配件及数量'},
  D03:{raw_query:'关键词|关键词原文|Keyword',competitor_asin:'竞品ASIN|竞品编号'},
  D06:{
    marketplace:'sales-channel|销售渠道',order_id:'amazon-order-id|亚马逊订单编号|亚马逊订单号|订单号',order_line_id:'amazon-order-item-id|order-item-id|订单商品编号|订单行号',
    ordered_at:'purchase-date|购买日期|下单时间|购买时间|下单日期',status_updated_at:'last-updated-date|最后更新时间',
    order_status:'order-status', line_status:'item-status|商品状态|订单商品状态',
    ordered_units:'quantity|数量|购买数量|订单数量（件）', cancelled_units:'取消件数|取消数量|quantity-cancelled|quantity-canceled',
    item_amount:'item-price|商品价格', item_tax:'item-tax', shipping_income:'shipping-price|运费',
    discount_amount:'item-promotion-discount|商品促销折扣', shipment_id:'shipment-id', shipped_at:'shipment-date', shipped_units:'quantity-shipped'
  },
  D07:{
    sessions:'Sessions - Total|Sessions|会话数-总计|总会话数|会话次数-总计|买家访问次数-总计|访客数-总计',
    page_views:'Page Views - Total|页面浏览量-总计|页面浏览次数-总计|总页面浏览量',
    ordered_units:'Units Ordered|已订购商品数量|已订购商品件数|订购商品数量|订购商品件数',
    order_item_count:'Total Order Items|订单商品总数|订单商品种类数',
    ordered_sales:'Ordered Product Sales|已订购商品销售额|订购产品销售额',
    buy_box_share:'Featured Offer (Buy Box) Percentage|Buy Box Percentage|购物车百分比|购物车获得率|推荐报价（购物车）百分比'
  },
  D10:{query_raw:'关键词|查询词|流量词|搜索词|Keyword|Keywords|Search Query|Search Term',
    search_volume:'周搜索量|月搜索量|月均搜索量|月度搜索量|周搜索量（次）|月搜索量（次）|Search Volume|Search Query Volume|Monthly Search Volume|Weekly Search Volume',
    market_clicks:'Clicks: Total Count|周点击量|月点击量',market_purchases:'Purchases: Total Count|周购买量|月购买量'},
  D11:{segment_name:'细分市场名称|市场名称',sample_count:'样本数|样本数量'},
  D13:{sales_volume:'月销量|预估销量|销量|预估月销量|月销量（件）|Monthly Sales|Monthly Units Sold',period_type:'统计周期|月份|Month'},
  D14:{query_raw:'关键词|搜索词|流量词|Keyword|Keywords|Search Term',market_cpc:'市场CPC|平均CPC|市场CPC($)|平均CPC($)',market_cpa:'市场CPA|获客成本|市场CPA($)',
    suggested_bid:'关键词竞价|关键词竞价($)|参考竞价|推荐竞价|PPC竞价|建议竞价|PPC竞价($)|PPC竞价(USD)|建议竞价($)|PPC Bid|Suggested Bid',top_asin:'点击前三ASIN|头部ASIN',
    top3_click_share:'Top 3 Click Share|前三点击占比',top3_conversion_share:'Top 3 Conversion Share|前三转化占比'},
  D12:{
    brand_raw:'品牌|Brand|品牌名称|Brand Name', bsr:'BSR排名|大类BSR|BSR|Best Sellers Rank', category_node:'类目|Category', listed_price:'价格|售价|Price|价格（$）|价格（USD）|售价（$）|售价（USD）|Price($)|Price(USD)',
    seller_name:'卖家|卖家名称|Seller|Seller Name', rating:'评分|评分星级|星级评分|Rating|Star Rating', review_count:'评论数|评论数量|Reviews|Review Count|Number of Reviews',
    purchase_badge:'购买档位|月购买量|近一个月购买量|过去一个月购买量|过去一个月购买数量|Bought in past month',
    availability:'商品可售状态', specification:'规格|商品规格'
  },
  D15:{
    query_raw:'关键词|流量词|搜索词|Keyword|Keywords|Search term|关键词名称|反查关键词|反查流量词|Search Query', rank_channel:'流量词类型',
    organic_rank:'自然排名|自然位次|自然搜索位|自然排名(位)|自然位|自然位排名|自然搜索排名|自然搜索位次|自然搜索名次|Organic rank|Organic Ranking|Organic Search Rank',
    sp_position:'SP广告排名|SP排名|SP广告位|SP Rank|SP广告位排名|SP广告位置|SP广告位次|SP Ad Rank|SP Ranking|Sponsored Products Rank',
    event_observed_at:'排名时间|采集排名时间|排名日期|Rank Date',result_asin:'曝光变体|曝光变体ASIN', page_number:'自然排名页码|自然排名所在页',
    share_rank:'流量份额排名', organic_share:'自然流量占比|Organic Traffic Share', sp_share:'SP广告流量份额|SP广告流量占比',total_share:'总流量占比|Total Traffic Share'
  },
  D16:{title_text:'商品标题|Item Name|标题',description_text:'商品描述|Product Description|长描|长描述',bullet_text:'五点描述|Bullet Point'},
  D17:{review_id:'Review ID|评论ID',review_date:'评论日期|Review Date',review_stars:'评论星级|Review Rating',
    rating:'平均评分|Average Rating',rating_count:'评分数|评分数量|Rating Count',review_count:'评论数|评论数量|Review Count'},
  D18:{return_date:'return-date',disposition:'detailed-disposition', order_id:'amazon-order-id', reason_code:'reason', returned_units:'quantity', return_status:'status'},
  D19:{search_query:'Search Query|搜索词',impressions:'Impressions|展示量',clicks:'Clicks|点击次数'},
  D20:{channel:'流量来源|流量渠道|Traffic Source|Traffic Channel',reported_share:'流量占比|流量来源占比|Traffic Share',traffic_score:'流量分|Traffic Score'},
  D21:{campaign_id:'Campaign ID',ad_group_id:'Ad Group ID',ad_type:'Product',entity_level:'Entity',entity_status:'State',target_id:'Keyword ID',base_bid:'Bid'},
  D22:{campaign_id:'Campaign ID|广告活动ID',ad_group_id:'Ad Group ID|广告组ID',customer_search_term:'Customer Search Term|客户搜索词|实际搜索词',target_expression:'Targeting|投放',placement:'Placement',hour_bucket:'Hour|小时',child_asin:'Advertised ASIN|推广的ASIN',seller_sku:'Advertised SKU|推广的SKU',impressions:'展示量|展示次数',clicks:'点击次数',spend:'花费|广告花费|支出'},
  D23:{advertised_asin:'Advertised ASIN|推广的ASIN',purchased_asin:'Purchased ASIN|购买的ASIN'},
  D24:{purchase_unit_cost:'采购成本|单件采购价|采购价',inbound_unit_cost:'头程单价|单件头程|头程物流|头程物流费|单件头程物流费|单位头程物流费',commission_rate:'佣金比例'},
  D25:{settlement_id:'settlement-id',posted_date:'posted-date',transaction_type:'transaction-type',order_id:'amazon-order-id',order_line_id:'order-item-code',signed_amount:'amount',fee_type:'amount-description'},
  D28:{inbound_shipment_id:'shipment-id|货件编号|货件ID',received_units:'接收数量|已接收',destination_warehouse:'目的仓库'},
  D27:{
    inventory_as_of:'snapshot-date',available_units:'afn-fulfillable-quantity|available',on_hand_units:'afn-warehouse-quantity',
    receiving_units:'afn-inbound-receiving-quantity',reserved_units:'afn-reserved-quantity',unsellable_units:'afn-unsellable-quantity'
  }
};
const managed = new Set(['source_code','source_locator','batch_id','revision_id','evidence_id','quality_status','missing_reason','value_basis']);
const text = v => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const key = v => text(v).normalize('NFKC').toLowerCase().replace(/[\s_.:()【】\[\]‐‑–—-]/g,'');
const market = v => ['ATVPDKIKX0DER','AMAZON.COM','WWW.AMAZON.COM','美国','美国站','USA','US'].includes(v.toUpperCase())?'US':v.toUpperCase();
export function matchColumns(fields, table, rows, overrides, warn) {
  const dict = new Map();
  for (const [name,label] of fields) {
    if (managed.has(name)) continue;
    for (const token of [name,label,shared[name],aliases[table]?.[name]].filter(Boolean).join('|').split('|')) {
      const k=key(token);
      dict.set(k, dict.has(k) && dict.get(k)!==name ? null : name);
    }
  }
  let headerIndex=-1, best=0, mapping={};
  for (let i=0;i<Math.min(rows.length,40);i++) {
    const row=rows[i];
    if (!Array.isArray(row) || !row.some(text)) continue;
    const found={};
    row.forEach((cell,j)=>{
      const name=dict.get(key(cell));
      if (name) found[name]=Object.hasOwn(found,name) ? -1 : j;
    });
    const score=Object.keys(found).length;
    if(headerIndex<0 || score>best) {headerIndex=i;best=score;mapping=found}
  }
  const headers=headerIndex<0?[]:rows[headerIndex].map(text);
  for(const [name] of fields) if(Object.hasOwn(overrides,name) && !managed.has(name)) {
    const n=overrides[name];
    if(n===-1 || n===null) delete mapping[name];
    else if(Number.isInteger(n) && n>=0 && n<headers.length) mapping[name]=n;
    else throw new Error('指定列超出当前表头，请重新选择。');
  }
  for(const [name,j] of Object.entries(mapping)) if(j<0) {
    delete mapping[name];
    warn('同一字段出现多列，请指定 '+name);
  }
  const cols=Object.values(mapping);
  if(new Set(cols).size!==cols.length)throw new Error('同一原列请只对应一个字段。');
  if(!cols.length)warn('未匹配标准列，请核对文件、表头或手动指定列。');
  return {headerIndex,headers,mapping};
}
export function parseDay(str, fmt, us) {
  if(typeof str !== 'string' || !str)return;
  const iso=str.match(/^(\d{4})[-\/年](\d{1,2})[-\/月](\d{1,2})日?(?=$|[T\s])/);
  const local=us && str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?=$|[T\s])/);
  if(!iso && !local)return;
  const [y,m,d]=iso ? iso.slice(1) : [local[3],local[1],local[2]];
  const day=[y,m.padStart(2,'0'),d.padStart(2,'0')].join('-');
  if(!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day)return;
  if(iso && /[T\s]\d\d:\d\d.*(?:Z|[+-]\d\d:?\d\d)$/i.test(str)){
    const t=Date.parse(str);
    if(!fmt || !Number.isFinite(t))return;
    const parts=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));
    return [parts.year,parts.month,parts.day].join('-');
  }
  return day;
}
const count=/^(?:件|次|单|条|页|项|个|整数|正整数|序号|层|行|件每套|件／套|件每箱)$/;
function parseValue(name, unit, value, day){
  if(!value || /^(?:-|—|--|N\/A|null|暂无)$/i.test(value))return;
  if(['child_asin','parent_asin','result_asin'].includes(name))return value.toUpperCase();
  if(unit==='日期')return day(value);
  if(!count.test(unit) && !/^(?:金额.*|比例|比率|数值|星|天|指数|分|倍数|体积每件)$/.test(unit))return value;
  const raw=value.normalize('NFKC').replace(/^(?:USD\s*|\$|¥|€|£|#)/i,'').trim();
  if(!/^[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)%?$/.test(raw))return;
  const pct=raw.endsWith('%');
  if(pct && unit!=='比例' && unit!=='比率')return;
  const n=Number(raw.replace(/[,%]/g,''))/(pct?100:1);
  if(!Number.isFinite(n))return;
  if(count.test(unit) && (!Number.isSafeInteger(n) || n<0 || (n===0 && ['正整数','件每套','件／套','件每箱'].includes(unit))))return;
  if(unit==='比例' && name!=='placement_adjustment' && (n<0 || n>1))return;
  if((unit==='星' && (n<=0 || n>5)) || (name==='listed_price' && n<=0))return;
  return n;
}

function validOrder(r,warn){
  const states=[key(r.order_status),key(r.line_status)];
  if(states.some(s=>/^(?:cancell?ed|cancell?edby.*|取消|已取消|已撤销)$/.test(s)))return warn('已取消订单或商品行已排除');
  if(states.some(s=>/^(pending|待确认|待处理|付款中)/.test(s)))return warn('待确认订单暂不计入');
  if(!/^(?:shipped|unshipped|partiallyshipped|invoiceunconfirmed|completed|delivered|已发货|未发货|部分发货|已完成|已确认|有效|已送达)$/.test(states[0]))return warn('订单状态不明确，暂不计入');
  if(!r.business_date || !(r.ordered_units>0) || (r.cancelled_units??0)>=r.ordered_units)return warn('下单日、订购量或取消量需核对');
  return true;
}
function reconcile(input,table,code,warn){
  const selected=new Map(), ambiguous=new Set();
  const orders=code==='A02a' && table==='D06';
  for(const r of input){
    const {source_locator,...values}=r;
    const sig=JSON.stringify(values);
    let id;
    if(orders){
      if(!r.order_id){warn('订单编号为空，已隔离');continue}
      id=[r.order_id,r.order_line_id];
    } else if(table==='D07'){
      id=[r.child_asin,r.business_date,r.period_start,r.period_end,r.report_level,r.report_scope,r.report_grain];
    } else if(table==='D01')id=[r.child_asin,r.seller_sku,r.valid_from,r.admission_version];
    // Unmodelled sources can contain identical but independent records, e.g. fee postings.
    else if(!['D02','D12','D15'].includes(table)){selected.set(source_locator,{r});continue}
    const k=id?JSON.stringify(id):sig, prev=selected.get(k);
    if(!prev){selected.set(k,{r,sig});continue}
    if(orders && !r.order_line_id){
      ambiguous.add(k);warn('同订单有多行缺行号，无法区分分项和重复，已隔离待核');continue;
    }
    if(sig===prev.sig){warn('同键同值的重复记录已排除');continue}
    if(orders){
      const a=Date.parse(prev.r.status_updated_at), b=Date.parse(r.status_updated_at);
      if(Number.isFinite(a) && Number.isFinite(b) && a!==b){
        if(b>a){selected.set(k,{r,sig});ambiguous.delete(k)}
        warn('同订单行按更新时间仅取最近状态');continue;
      }
    }
    ambiguous.add(k);warn('同一业务键存在冲突，已隔离待核');
  }
  const out=[];
  for(const [k,{r}] of selected)if(!ambiguous.has(k) && (!orders || validOrder(r,warn)))out.push(r);
  return out;
}

export function normalizeSheet({code,dateFrom,dateTo,asin,sku,store,marketplace='US',sheetName,rows,table,mapping:manual,timezone}){
  if(!/^D(?:0[1-9]|[12]\d)$/.test(table)||!Array.isArray(rows))throw new Error('请核对目标表和上传内容。');
  const fields=dFields[table], counts=new Map();
  const warn=m=>{counts.set(m,(counts.get(m)||0)+1)};
  const {headerIndex, headers, mapping}=matchColumns(fields,table,rows,manual??{},warn);
  const unverified=fields.filter(f=>f[3]).map(f=>f[0]);
  const cols=fields.filter(f=>Object.hasOwn(mapping,f[0]));
  const site=market(text(marketplace)), target=text(asin).toUpperCase(), targetSku=text(sku);
  const zone=timezone || (site==='US'?'America/Los_Angeles':'');
  let fmt;
  if(zone)try{fmt=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})}
  catch{throw new Error('业务时区无效，请选择有效的站点时区。')}
  const day=s=>parseDay(s,fmt,site==='US');
  const start=day(dateFrom), end=day(dateTo);
  if((dateFrom&&!start)||(dateTo&&!end)||(start&&end&&start>end))throw new Error('报告起止日期不正确。');
  const scoped=['D01','D02','D06','D07','D27'].includes(table) || ['E05a','E05b','S03a'].includes(code);
  const marketOnly=['D10','D11','D12','D13','D14'].includes(table) ||
    (['D16','D17'].includes(table) && /^[ES]/.test(code)) || ['S03b','S03c'].includes(code);
  const orders=code==='A02a'&&table==='D06', traffic=table==='D07', rank=table==='D15';
  const input=[];
  for(let i=headerIndex+1;cols.length && i<rows.length;i++){
    const cells=rows[i];
    if(!Array.isArray(cells) || !cells.some(text))continue;
    const r={};
    let invalid=false;
    for (const [name,label,unit] of cols) {
      const raw=text(cells[mapping[name]]);
      if(!raw)continue;
      const v=parseValue(name,unit,raw,day);
      if(v!==undefined)r[name]=v;
      else if(!/^(?:-|—|--|N\/A|暂无|未查)$/i.test(raw)){
        warn('原值待核，未采用「'+label+'」');invalid=true;
      }
    }
    if(!Object.keys(r).length)continue;
    if(!marketOnly && !scoped && ((mapping.child_asin!=null && !r.child_asin) || (mapping.seller_sku!=null && !r.seller_sku))){
      warn('商品标识列为空，已隔离待核');continue;
    }
    if((r.marketplace && site && market(r.marketplace)!==site) || (r.store_id && store && r.store_id!==store)){
      warn('其他店铺或站点行已排除');continue;
    }
    if(scoped){
      if((target && r.child_asin && target!==r.child_asin) || (!traffic && targetSku && r.seller_sku && r.seller_sku!==targetSku)){
        warn('非选定商品行已排除');continue;
      }
      if(!r.child_asin && target && r.seller_sku && r.seller_sku===targetSku && !traffic)r.child_asin=target;
      if(rank && !r.child_asin && !Object.hasOwn(mapping,'child_asin') && target)r.child_asin=target;
      if(!r.child_asin || (!traffic && !rank && targetSku && Object.hasOwn(mapping,'seller_sku') && !r.seller_sku)){
        warn('未能核实商品归属，已隔离');continue;
      }
    }
    if(!scoped && !marketOnly &&
      ((target && r.child_asin && target!==r.child_asin) || (targetSku && r.seller_sku && targetSku!==r.seller_sku))){
      warn('非选定商品行已排除');continue;
    }
    if(table==='D12' && (!r.child_asin || (target && r.child_asin===target))){
      warn('竞品行未标明商品或为本品，已排除');continue;
    }
    if(r.child_asin && !/^[A-Z0-9]{10}$/.test(r.child_asin)){warn('商品 ASIN 格式待核，已隔离');continue}
    if(!r.store_id && store)r.store_id=store;
    if(site)r.marketplace=site;
    if(zone)r.source_timezone??=zone;
    r.source_code=code;
    if(table==='D22')r.report_level??=({A11a:'活动',A11b:'广告组',A11c:'推广商品',A12a:'投放目标',A12b:'搜索词',A13a:'位置',A13b:'小时'})[code];
    r.source_locator=text(sheetName).slice(0,80)+'!'+(i+1);
    if(orders){
      const d=day(r.ordered_at);
      if(d)r.business_date=d;
      if(r.discount_amount!=null)r.discount_amount=Math.abs(r.discount_amount);
      if(!r.order_line_id)warn('订单行号待核，请复核重复及拆分行');
      if(mapping.cancelled_units!=null && text(cells[mapping.cancelled_units]) && r.cancelled_units==null && !/^[-—]$/.test(text(cells[mapping.cancelled_units]))){
        warn('取消量不明确，已隔离');continue;
      }
    }
    if(r.business_date && ((start && r.business_date<start)||(end && r.business_date>end))){
      warn('不在所选报告期间内的行已排除');continue;
    }
    if(traffic){
      if(Object.hasOwn(mapping,'business_date')&&!r.business_date){warn('分日报告缺有效日期，已隔离');continue}
      if(!r.business_date && start && start===end)r.business_date=start;
      if(!r.business_date && !(r.period_start||start)){warn('业务报告待确认日期范围');invalid=true}
      if(r.sessions==null && r.page_views==null && r.ordered_units==null && r.ordered_sales==null){warn('未识别出商品访问或业务量，已隔离');continue}
      delete r.seller_sku;
      r.report_level??='子体';
      r.report_scope??='全量';
      r.report_grain??=r.business_date?'日':'区间';
    }
    if(table==='D12' && r.purchase_badge){
      const badge=r.purchase_badge.match(/^(\d+(?:,\d{3})*(?:\.\d+)?)\s*([kK万]?)\s*[+＋]/);
      if(badge){
        const n=Number(badge[1].replaceAll(',',''))*(badge[2]==='万'?10000:badge[2]?1000:1);
        if(Number.isSafeInteger(n))r.purchase_lower_bound=n;
      }
    }
    if(rank){
      if(!r.query_raw){warn('关键词为空，已隔离');continue}
      r.record_type??=code==='S03c'?'流量份额榜':'反查';
      if(/^(?:0|未上榜|未查|未见|无排名|无)$/i.test(r.sp_position))delete r.sp_position;
      r.query_status??=r.organic_rank||r.sp_position?'有位':'待核';
      if(!r.rank_channel)r.rank_channel=r.organic_rank?(r.sp_position?'自然及SP':'自然'):r.sp_position?'SP':'待核';
    }
    const periodDate=orders ? null : r.business_date;
    if(periodDate || start)r.period_start??=periodDate || start;
    if(periodDate || end)r.period_end??=periodDate || end;
    if(r.period_start && r.period_end && r.period_start>r.period_end){warn('起止日倒置，已隔离');continue}
    r.time_grain??=r.business_date?'日':(['D01','D02'].includes(table)?'版本':table==='D12'?'时点':'区间');
    r.value_basis=/^I/.test(code)?'人工事实':/^[ES]/.test(code)?(table==='D12'?'实测':'预估'):'实测';
    r.quality_status=invalid || (orders && !r.order_line_id)?'部分':'通过';
    input.push(r);
  }
  const records=reconcile(input,table,code,warn);
  const issues=Array.from(counts,([m,n])=>n>1?m+'（'+n+' 处）':m);
  return {headerIndex,headers,mapping,records,issues,unverified};
}
