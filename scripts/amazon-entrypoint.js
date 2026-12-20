import { WorkerEntrypoint } from 'cloudflare:workers'

// Only the named service binding exposes Amazon verification.
export default {fetch(){return new Response(null,{status:404})}}

async function exchangeLwaToken(client_id,client_secret,refresh_token,timeout){
 if(!client_id||!client_secret||!refresh_token)return {ok:false}
 const r=await fetch('https://api.amazon.com/auth/o2/token',{
  method:'POST',redirect:'manual',signal:AbortSignal.timeout(timeout),
  headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({grant_type:'refresh_token',client_id,client_secret,refresh_token}).toString()
 })
 if(!r.ok)return {ok:false}
 const {access_token}=await r.json()
 return typeof access_token==='string'&&access_token?{ok:true,accessToken:access_token}:{ok:false}
}

export class Ai2Amazon extends WorkerEntrypoint {
  async fetch(request) {
    if(request.method!=='POST')return new Response(null,{status:404});
    const path=new URL(request.url).pathname;
    if(path==='/listings-us')return this.catalog(request);
    if(path==='/catalog-item-us')return this.catalogItem(request);
    if(path==='/operating-us')return this.operating(request);
    if(path==='/operating-report-us')return this.operatingReport(request);
    if(path!=='/verify-us')return new Response(null,{status:404});
    const check = async ads => {
      const e=this.env;
      const id=ads?e.AMAZON_ADS_CLIENT_ID:e.AMAZON_SP_API_CLIENT_ID;
      try {
        const token=await exchangeLwaToken(id,ads?e.AMAZON_ADS_CLIENT_SECRET:e.AMAZON_SP_API_CLIENT_SECRET,ads?e.AMAZON_ADS_REFRESH_TOKEN:e.AMAZON_LWA_REFRESH_TOKEN,10000);
        if(!token.ok)return 'lwa';
        const r=await fetch(ads?'https://advertising-api.amazon.com/v2/profiles':'https://sellingpartnerapi-na.amazon.com/sellers/v1/marketplaceParticipations',{
          headers:ads?{Authorization:'Bearer '+token.accessToken,'Amazon-Advertising-API-ClientId':id}:{'x-amz-access-token':token.accessToken},
          redirect:'manual',signal:AbortSignal.timeout(12000)
        });
        if(!r.ok)return r.status===429?'limited':r.status===401||r.status===403?'denied':'error';
        const data=await r.json();
        const rows=ads?data:data?.payload;
        if(!Array.isArray(rows))return 'error';
        return rows.some(x=>ads?x.countryCode==='US'&&x.profileId:x.marketplace?.id==='ATVPDKIKX0DER'&&x.participation?.isParticipating===true)?'ok':'missing';
      }catch{return 'error'}
    };
    const [sp,ads]=await Promise.all([check(false),check(true)]);
    return Response.json({sp,ads});
  }
  // Private operating reads: prove seller/SKU/ASIN against Listings before
  // requesting SKU-specific Sales API or FBA inventory. No PII or account-wide
  // metrics leave this worker. All dates are US Pacific business dates.
  async operating(request){
    const fail=(reason,status=502)=>Response.json({ok:false,reason},{status});
    try{
      const {sellerId,sku,asin,kind,start,end,grain='Day'}=await request.json();
      const market='ATVPDKIKX0DER',base='https://sellingpartnerapi-na.amazon.com';
      const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d;
      const days=validDate(start)&&validDate(end)?(Date.parse(end)-Date.parse(start))/86400000+1:0;
      if(!/^[A-Z0-9]{5,40}$/.test(sellerId||'')||!sku||typeof sku!=='string'||sku.length>300||!/^[A-Z0-9]{10}$/.test(asin||'')||!['sales','inventory','listing','fees'].includes(kind)||kind==='sales'&&(!['Day','Month'].includes(grain)||days<1||days>730||grain==='Day'&&days>180))return fail('invalid',400);
      const e=this.env,t=await exchangeLwaToken(e.AMAZON_SP_API_CLIENT_ID,e.AMAZON_SP_API_CLIENT_SECRET,e.AMAZON_LWA_REFRESH_TOKEN,10000);
      if(!t.ok)return fail('lwa',403);
      const get=(path,q)=>fetch(base+path+(q?'?'+q:''),{headers:{'x-amz-access-token':t.accessToken},redirect:'manual',signal:AbortSignal.timeout(15000)});
      const status=r=>r.status===429?'limited':r.status===403||r.status===401?'denied':r.status===404?'missing':r.status===400?'invalid':'upstream';
      const l=await get('/listings/2021-08-01/items/'+encodeURIComponent(sellerId)+'/'+encodeURIComponent(sku),new URLSearchParams({marketplaceIds:market,includedData:'summaries,offers,fulfillmentAvailability'}));
      if(!l.ok)return fail('listing_'+status(l),l.status);
      const ld=await l.json(),summary=ld.summaries?.find(x=>x.marketplaceId===market&&x.asin===asin);
      if(ld.sku!==sku||!summary)return fail('identity_mismatch',403);
      const source='amazon_sp_api',identity={source,asin,sku,marketplaceId:market};
      const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
      const integer=v=>Number.isSafeInteger(v)&&v>=0?v:null;
      const money=x=>x?.currencyCode==='USD'&&x.amount!==null&&x.amount!==''&&Number.isFinite(Number(x.amount))&&Number(x.amount)>=0?Number(x.amount):null;
      if(kind==='listing'){
        const offers=(ld.offers||[]).filter(x=>x.marketplaceId===market).map(x=>({type:x.offerType||'',price:money(x.price),currency:x.price?.currencyCode||''}));
        return Response.json({ok:true,...identity,dataset:'amazon_listing',title:summary.itemName||'',status:summary.status||[],createdDate:summary.createdDate||null,lastUpdatedDate:summary.lastUpdatedDate||null,offers,fulfillmentAvailability:(ld.fulfillmentAvailability||[]).map(x=>({channel:x.fulfillmentChannelCode,quantity:integer(x.quantity)}))});
      }
      if(kind==='fees'){
        const offer=ld.offers?.find(x=>x.marketplaceId===market&&x.offerType==='B2C'&&money(x.price)>0);
        const price=money(offer?.price);
        if(price===null||!ld.fulfillmentAvailability?.some(x=>x.fulfillmentChannelCode==='AMAZON_NA'))return fail('price_or_fba_unknown');
        const identifier=crypto.randomUUID();
        const r=await fetch(base+'/products/fees/v0/listings/'+encodeURIComponent(sku)+'/feesEstimate',{method:'POST',headers:{'x-amz-access-token':t.accessToken,'content-type':'application/json'},body:JSON.stringify({FeesEstimateRequest:{MarketplaceId:market,IsAmazonFulfilled:true,Identifier:identifier,PriceToEstimateFees:{ListingPrice:{CurrencyCode:'USD',Amount:price},Shipping:{CurrencyCode:'USD',Amount:0}}}}),redirect:'manual',signal:AbortSignal.timeout(15000)});
        if(!r.ok)return fail('fees_'+status(r),r.status);
        const d=(await r.json()).payload?.FeesEstimateResult,ident=d?.FeesEstimateIdentifier,estimate=d?.FeesEstimate;
        const amount=x=>x?.CurrencyCode==='USD'&&x.Amount!==null&&x.Amount!==''&&Number.isFinite(Number(x.Amount))?Number(x.Amount):null;
        if(d?.Status!=='Success'||ident?.MarketplaceId!==market||ident?.IdValue!==sku||ident?.SellerId!==sellerId||ident?.SellerInputIdentifier!==identifier||amount(estimate?.TotalFeesEstimate)===null)return fail('fees_estimate_scope');
        return Response.json({ok:true,...identity,dataset:'amazon_fee_estimate',price,currency:'USD',estimatedAt:estimate.TimeOfFeesEstimation,totalFee:amount(estimate.TotalFeesEstimate),fees:(estimate.FeeDetailList||[]).map(x=>({type:x.FeeType,fee:amount(x.FinalFee??x.FeeAmount)})),note:'按当前报价及FBA方式估算的平台费用，非实际结算，未含采购、头程、广告及其他费用。'});
      }
      if(kind==='inventory'){
        const r=await get('/fba/inventory/v1/summaries',new URLSearchParams({details:'true',granularityType:'Marketplace',granularityId:market,marketplaceIds:market,sellerSkus:sku}));
        if(!r.ok)return fail(status(r),r.status);
        const d=await r.json(),rows=d.payload?.inventorySummaries;
        if(!Array.isArray(rows)||rows.some(x=>x.asin!==asin||x.sellerSku!==sku)||!rows.length)return fail('no_scoped_inventory');
        return Response.json({ok:true,...identity,dataset:'amazon_inventory',complete:!d.pagination?.nextToken,rows:rows.map(x=>({fnSku:x.fnSku||'',condition:x.condition||'',lastUpdatedTime:x.lastUpdatedTime||null,total:integer(x.totalQuantity),fulfillable:integer(x.inventoryDetails?.fulfillableQuantity),inboundWorking:integer(x.inventoryDetails?.inboundWorkingQuantity),inboundShipped:integer(x.inventoryDetails?.inboundShippedQuantity),inboundReceiving:integer(x.inventoryDetails?.inboundReceivingQuantity),reserved:integer(x.inventoryDetails?.reservedQuantity?.totalReservedQuantity),unfulfillable:integer(x.inventoryDetails?.unfulfillableQuantity?.totalUnfulfillableQuantity)}))});
      }
      // Pacific midnight offset, including DST. API interval end is exclusive.
      const shift=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
      const boundary=d=>{
        const part=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',timeZoneName:'shortOffset'}).formatToParts(new Date(d+'T08:00:00Z')).find(x=>x.type==='timeZoneName')?.value;
        const offset=part?.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
        if(!offset)throw Error('timezone');
        return d+'T00:00:00'+offset[1]+offset[2].padStart(2,'0')+':'+(offset[3]||'00');
      };
      const q=new URLSearchParams({marketplaceIds:market,interval:boundary(start)+'--'+boundary(shift(end,1)),granularity:grain,granularityTimeZone:'America/Los_Angeles',sku,buyerType:'All'});
      const r=await get('/sales/v1/orderMetrics',q);
      if(!r.ok)return fail(status(r),r.status);
      const d=await r.json();
      if(!Array.isArray(d.payload))return fail('invalid_response');
      const rows=[],seen=new Set();
      const wantedStart=Date.parse(boundary(start)),wantedEnd=Date.parse(boundary(shift(end,1)));
      for(const x of d.payload){
        const dates=typeof x.interval==='string'?x.interval.split('--'):[];
        const st=Date.parse(dates[0]),en=Date.parse(dates[1]);
        if(dates.length!==2||!Number.isFinite(st)||!Number.isFinite(en)||st>=en||st<wantedStart||en>wantedEnd||seen.has(st))return fail('invalid_interval');
        seen.add(st);
        rows.push({interval:x.interval,start:dates[0].slice(0,10),endExclusive:dates[1].slice(0,10),units:integer(x.unitCount),orders:integer(x.orderCount),orderItems:integer(x.orderItemCount),sales:money(x.totalSales),averageUnitPrice:money(x.averageUnitPrice)});
      }
      rows.sort((a,b)=>Date.parse(a.interval.split('--')[0])-Date.parse(b.interval.split('--')[0]));
      if(!rows.length)return fail('no_sales_rows');
      const complete=Date.parse(rows[0].interval.split('--')[0])===wantedStart&&Date.parse(rows.at(-1).interval.split('--')[1])===wantedEnd&&rows.every((x,i)=>x.units!==null&&x.sales!==null&&(!i||Date.parse(rows[i-1].interval.split('--')[1])===Date.parse(x.interval.split('--')[0])));
      return Response.json({ok:true,...identity,dataset:'amazon_order_metrics',granularity:grain,timezone:'America/Los_Angeles',currency:'USD',period_start:start,period_end:end,complete,rows});
    }catch{return fail('read_failed')}
  }
  // Report jobs are asynchronous. The main worker owns the request ID and
  // stores only the upstream report ID; this worker downloads and filters
  // reports server-side before returning the admitted ASIN/SKU.
  async operatingReport(request){
    const fail=(reason,status=502)=>Response.json({ok:false,reason},{status});
    try{
      const {sellerId,sku,asin,kind,start,end,reportId='',campaignIds=[],adGroupIds=[]}=await request.json();
      const market='ATVPDKIKX0DER',sp='https://sellingpartnerapi-na.amazon.com',ads='https://advertising-api.amazon.com';
      const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d;
      const days=valid(start)&&valid(end)?(Date.parse(end)-Date.parse(start))/86400000+1:0;
      if(!/^[A-Z0-9]{5,40}$/.test(sellerId||'')||typeof sku!=='string'||!sku||sku.length>300||!/^[A-Z0-9]{10}$/.test(asin||'')||!['traffic','ads','states'].includes(kind)||days<1||days>31||typeof reportId!=='string'||reportId&&!/^[A-Za-z0-9_-]{1,100}$/.test(reportId))return fail('invalid',400);
      const e=this.env,t=await exchangeLwaToken(e.AMAZON_SP_API_CLIENT_ID,e.AMAZON_SP_API_CLIENT_SECRET,e.AMAZON_LWA_REFRESH_TOKEN,10000);
      if(!t.ok)return fail('sp_lwa',403);
      const spHeaders={'x-amz-access-token':t.accessToken,'content-type':'application/json'};
      const call=(url,headers,method='GET',payload)=>fetch(url,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),redirect:'manual',signal:AbortSignal.timeout(15000)});
      const err=r=>r.status===429?'limited':r.status===403||r.status===401?'denied':r.status===404?'missing':r.status===400?'invalid':'upstream';
      if(!reportId){
        const l=await call(sp+'/listings/2021-08-01/items/'+encodeURIComponent(sellerId)+'/'+encodeURIComponent(sku)+'?'+new URLSearchParams({marketplaceIds:market,includedData:'summaries'}),spHeaders);
        if(!l.ok)return fail('listing_'+err(l),l.status);
        const ld=await l.json();
        if(ld.sku!==sku||!ld.summaries?.some(x=>x.marketplaceId===market&&x.asin===asin))return fail('identity_mismatch',403);
      }
      const scope={asin,sku,marketplaceId:market,period_start:start,period_end:end};
      const pending=id=>Response.json({ok:true,...scope,pending:true,reportId:String(id)});
      async function download(url,gzip){
        const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||!(/(^|\.)amazonaws\.com$/.test(u.hostname)||/(^|\.)cloudfront\.net$/.test(u.hostname)))throw Error('document_host');
        const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(25000)});if(!r.ok||!r.body)throw Error('document_http');
        const rd=(gzip?r.body.pipeThrough(new DecompressionStream('gzip')):r.body).getReader(),decoder=new TextDecoder();let bytes=0,out='';
        for(;;){const {value,done}=await rd.read();if(done)break;bytes+=value.byteLength;if(bytes>20*1024*1024){await rd.cancel();throw Error('document_too_large')}out+=decoder.decode(value,{stream:true})}
        return JSON.parse(out+decoder.decode());
      }
      const n=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
      const money=v=>v?.currencyCode==='USD'&&v.amount!==null&&v.amount!==''&&Number.isFinite(Number(v.amount))?Number(v.amount):null;
      if(kind==='traffic'){
        const url=sp+'/reports/2021-06-30/reports';
        if(!reportId){
          const r=await call(url,spHeaders,'POST',{reportType:'GET_SALES_AND_TRAFFIC_REPORT',marketplaceIds:[market],dataStartTime:start+'T00:00:00Z',dataEndTime:end+'T23:59:59Z',reportOptions:{dateGranularity:'DAY',asinGranularity:'SKU'}});
          if(!r.ok)return fail('report_'+err(r),r.status);
          const d=await r.json();return d.reportId?pending(d.reportId):fail('missing_report_id');
        }
        const r=await call(url+'/'+encodeURIComponent(reportId),spHeaders);if(!r.ok)return fail('report_'+err(r),r.status);
        const d=await r.json();
        if(d.reportType!=='GET_SALES_AND_TRAFFIC_REPORT'||d.reportId!==reportId||!d.marketplaceIds?.includes(market))return fail('report_scope');
        if(['IN_QUEUE','IN_PROGRESS'].includes(d.processingStatus))return pending(reportId);
        if(d.processingStatus!=='DONE'||!d.reportDocumentId)return fail('report_'+String(d.processingStatus||'failed').slice(0,30));
        const dr=await call(sp+'/reports/2021-06-30/documents/'+encodeURIComponent(d.reportDocumentId),spHeaders);if(!dr.ok)return fail('document_'+err(dr),dr.status);
        const doc=await dr.json(),data=await download(doc.url,doc.compressionAlgorithm==='GZIP'),spec=data.reportSpecification;
        if(spec?.reportType!=='GET_SALES_AND_TRAFFIC_REPORT'||spec.reportOptions?.asinGranularity!=='SKU'||!spec.marketplaceIds?.includes(market)||String(spec.dataStartTime).slice(0,10)!==start||String(spec.dataEndTime).slice(0,10)!==end)return fail('document_scope');
        const rows=(data.salesAndTrafficByAsin||[]).filter(x=>x.sku===sku&&x.childAsin===asin);
        if(rows.length!==1)return fail('no_unique_sku_row');
        const x=rows[0],sales=x.salesByAsin||{},traffic=x.trafficByAsin||{};
        return Response.json({ok:true,...scope,source:'amazon_sp_api',dataset:'amazon_sales_traffic',complete:n(traffic.sessions)!==null&&n(sales.unitsOrdered)!==null,grain:'sku_period',parentAsin:x.parentAsin||null,sales:{units:n(sales.unitsOrdered),orderItems:n(sales.totalOrderItems),revenue:money(sales.orderedProductSales),unitsRefunded:n(sales.unitsRefunded),refundRate:n(sales.refundRate)},traffic:{sessions:n(traffic.sessions),pageViews:n(traffic.pageViews),browserSessions:n(traffic.browserSessions),mobileAppSessions:n(traffic.mobileAppSessions),buyBoxPercentage:n(traffic.buyBoxPercentage),unitSessionPercentage:n(traffic.unitSessionPercentage),orderItemSessionPercentage:n(traffic.orderItemSessionPercentage)},note:'SKU区间汇总；salesAndTrafficByDate 是全店数据，未用于本商品。转化百分比保持Amazon原值。'});
      }
      // Strict profile/seller match. No selecting the first US profile.
      const token=await exchangeLwaToken(e.AMAZON_ADS_CLIENT_ID,e.AMAZON_ADS_CLIENT_SECRET,e.AMAZON_ADS_REFRESH_TOKEN,10000);
      if(!token.ok)return fail('ads_lwa',403);
      const headers={Authorization:'Bearer '+token.accessToken,'Amazon-Advertising-API-ClientId':e.AMAZON_ADS_CLIENT_ID};
      const pr=await call(ads+'/v2/profiles',headers);if(!pr.ok)return fail('ads_profile_'+err(pr),pr.status);
      const profiles=await pr.json(),matched=Array.isArray(profiles)?profiles.filter(p=>p.countryCode==='US'&&p.currencyCode==='USD'&&p.accountInfo?.type==='seller'&&p.accountInfo?.id===sellerId&&(typeof p.profileId==='string'&&/^\d+$/.test(p.profileId)||Number.isSafeInteger(p.profileId))):[];
      if(matched.length!==1)return fail('ads_profile_not_unique',403);
      headers['Amazon-Advertising-API-Scope']=String(matched[0].profileId);
      if(kind==='states'){
        const validIds=ids=>Array.isArray(ids)&&ids.length>0&&ids.length<=100&&new Set(ids).size===ids.length&&ids.every(x=>typeof x==='string'&&/^\d{1,25}$/.test(x));
        if(!validIds(campaignIds)||!validIds(adGroupIds))return fail('invalid_ids',400);
        async function list(path,type,filter,ids,key,idKey){
          const hdr={...headers,'content-type':type,Accept:type},r=await call(ads+path,hdr,'POST',{[filter]:{include:ids},stateFilter:{include:['ENABLED','PAUSED','ARCHIVED']},maxResults:100});
          if(!r.ok)throw Error('state_'+err(r));
          const d=await r.json(),list=d[key];if(!Array.isArray(list)||list.some(x=>!ids.includes(String(x[idKey]))))throw Error('state_scope');
          return {complete:!d.nextToken&&list.length===ids.length,rows:list};
        }
        const [c,g]=await Promise.all([list('/sp/campaigns/list','application/vnd.spCampaign.v3+json','campaignIdFilter',campaignIds,'campaigns','campaignId'),list('/sp/adGroups/list','application/vnd.spAdGroup.v3+json','adGroupIdFilter',adGroupIds,'adGroups','adGroupId')]);
        return Response.json({ok:true,...scope,source:'amazon_ads_api',dataset:'amazon_sp_ad_states',complete:c.complete&&g.complete,campaigns:c.rows.map(x=>({id:String(x.campaignId),name:x.name,state:x.state,budget:n(x.budget?.budget),effectiveBudget:n(x.budget?.effectiveBudget),budgetType:x.budget?.budgetType})),groups:g.rows.map(x=>({id:String(x.adGroupId),campaignId:String(x.campaignId),state:x.state,defaultBid:n(x.defaultBid)})),note:'状态及预算是当前快照，历史归因来自同SKU广告报表。'});
      }
      const url=ads+'/reporting/reports';
      if(!reportId){
        const r=await call(url,{...headers,'Content-Type':'application/vnd.createasyncreportrequest.v3+json'},'POST',{name:'AI-2 SKU operating diagnosis',startDate:start,endDate:end,configuration:{adProduct:'SPONSORED_PRODUCTS',groupBy:['advertiser'],columns:['date','campaignId','campaignName','adGroupId','adGroupName','advertisedAsin','advertisedSku','impressions','clicks','cost','purchases7d','sales7d','attributedSalesSameSku7d','unitsSoldSameSku7d'],reportTypeId:'spAdvertisedProduct',timeUnit:'DAILY',format:'GZIP_JSON'}});
        if(!r.ok)return fail('ads_report_'+err(r),r.status);
        const d=await r.json();return d.reportId?pending(d.reportId):fail('missing_report_id');
      }
      const r=await call(url+'/'+encodeURIComponent(reportId),headers);if(!r.ok)return fail('ads_report_'+err(r),r.status);
      const d=await r.json();
      if(d.reportId!==reportId||d.startDate!==start||d.endDate!==end||d.configuration?.reportTypeId!=='spAdvertisedProduct')return fail('ads_report_scope');
      if(['PENDING','PROCESSING'].includes(d.status))return pending(reportId);
      if(d.status!=='COMPLETED'||!d.url)return fail('ads_report_'+String(d.status||'failed').slice(0,30));
      const data=await download(d.url,true);if(!Array.isArray(data))return fail('ads_document_format');
      const rows=data.filter(x=>x.advertisedAsin===asin&&x.advertisedSku===sku&&valid(x.date)&&x.date>=start&&x.date<=end).map(x=>({date:x.date,campaignId:String(x.campaignId),campaignName:x.campaignName,adGroupId:String(x.adGroupId),adGroupName:x.adGroupName,impressions:n(x.impressions),clicks:n(x.clicks),cost:n(x.cost),purchases7d:n(x.purchases7d),sales7d:n(x.sales7d),salesSameSku7d:n(x.attributedSalesSameSku7d),unitsSameSku7d:n(x.unitsSoldSameSku7d)}));
      if(!rows.length)return fail('no_scoped_ads_rows');
      return Response.json({ok:true,...scope,source:'amazon_ads_api',dataset:'amazon_sp_advertised_product',currency:'USD',complete:false,attribution:'7-day click',rows,note:'仅SP广告的目标SKU分组日数据；未取得当前活动/广告组状态及搜索词、SB/SD，不将跨SKU归因销售当本SKU实收，末7天归因可能回补。'});
    }catch{return fail('report_read_failed')}
  }
  // Private read-only catalog facts, only for an already-admitted US ASIN.
  async catalogItem(request){
    const fail=(reason,status=502)=>Response.json({ok:false,reason},{status})
    try{
      const {asin}=await request.json(),market='ATVPDKIKX0DER'
      if(typeof asin!=='string'||!/^[A-Z0-9]{10}$/.test(asin))return fail('invalid',400)
      const env=this.env,t=await exchangeLwaToken(env.AMAZON_SP_API_CLIENT_ID,env.AMAZON_SP_API_CLIENT_SECRET,env.AMAZON_LWA_REFRESH_TOKEN,10000)
      if(!t.ok)return fail('lwa',403)
      const q=new URLSearchParams({marketplaceIds:market,includedData:'summaries,images,productTypes,relationships'})
      const r=await fetch('https://sellingpartnerapi-na.amazon.com/catalog/2022-04-01/items/'+asin+'?'+q,{headers:{'x-amz-access-token':t.accessToken},redirect:'manual',signal:AbortSignal.timeout(15000)})
      if(!r.ok)return fail(r.status===429?'limited':r.status===403||r.status===401?'denied':r.status===404?'missing':r.status===400?'invalid':'error',r.status)
      const d=await r.json()
      if(d.asin!==asin)return fail('error')
      const forMarket=rows=>Array.isArray(rows)?rows.filter(x=>x?.marketplaceId===market):[]
      const summary=forMarket(d.summaries)[0]||{},types=forMarket(d.productTypes),images=forMarket(d.images).flatMap(x=>Array.isArray(x.images)?x.images:[]),relations=forMarket(d.relationships).flatMap(x=>Array.isArray(x.relationships)?x.relationships:[])
      const clean=(x,n=240)=>typeof x==='string'?x.trim().slice(0,n):''
      const category=[clean(summary.browseClassification?.displayName),...types.map(x=>clean(x.productType))].filter(Boolean)
      const parts=[['颜色',summary.color],['尺寸',summary.size],['款式',summary.style],['型号',summary.modelNumber],...relations.filter(x=>x.type==='VARIATION').map(x=>['变体主题',x.variationTheme?.theme])].map(([label,v])=>clean(v)?label+'：'+clean(v,100):'').filter(Boolean)
      const main=images.filter(x=>x?.variant==='MAIN'&&typeof x.link==='string').sort((a,b)=>(Number(b.width)||0)-(Number(a.width)||0))[0]
      const facts={title:clean(summary.itemName,400),brand:clean(summary.brand),category:[...new Set(category)].join(' / ').slice(0,200),variation:[...new Set(parts)].join('；').slice(0,200),image_url:clean(main?.link,1200)}
      return Response.json({ok:true,asin,marketplaceId:market,facts})
    }catch{return fail('error')}
  }
  // Private, read-only Listings Items search. Keep the cursor opaque, and return
  // only the identity fields needed by product admission.
  async catalog(request) {
    const fail=(reason,status=502)=>Response.json({ok:false,reason},{status})
    try{
      const {sellerId,cursor}=await request.json()
      if(!/^[A-Z0-9]{5,40}$/.test(sellerId||'')||typeof cursor!=='string'||cursor.length>8192)return fail('invalid',400)
      const env=this.env,t=await exchangeLwaToken(env.AMAZON_SP_API_CLIENT_ID,env.AMAZON_SP_API_CLIENT_SECRET,env.AMAZON_LWA_REFRESH_TOKEN,10000)
      if(!t.ok)return fail('lwa',403)
      const base='https://sellingpartnerapi-na.amazon.com',market='ATVPDKIKX0DER',headers={'x-amz-access-token':t.accessToken}
      const get=async path=>fetch(base+path,{headers,redirect:'manual',signal:AbortSignal.timeout(10000)})
      const code=r=>r.status===429?'limited':r.status===401||r.status===403?'denied':r.status===400?'invalid':'error'
      const participation=await get('/sellers/v1/marketplaceParticipations')
      if(!participation.ok)return fail(code(participation),participation.status)
      const shops=(await participation.json()).payload
      const shop=Array.isArray(shops)&&shops.find(s=>s.marketplace?.id===market&&s.participation?.isParticipating===true)
      if(!shop)return fail('missing',403)
      const items=[],seen=new Set()
      let next=cursor,total=0
      // Limit work per request; the workbench saves progress and resumes manually.
      for(let page=0;page<8;page++){
        const q=new URLSearchParams({marketplaceIds:market,includedData:'summaries,relationships',pageSize:'20'})
        if(next)q.set('pageToken',next)
        const r=await get('/listings/2021-08-01/items/'+encodeURIComponent(sellerId)+'?'+q)
        if(!r.ok)return fail(code(r),r.status)
        const data=await r.json()
        if(!Array.isArray(data.items)||!Number.isInteger(data.numberOfResults)||data.numberOfResults<0)return fail('error')
        total=data.numberOfResults
        for(const item of data.items){
          const x=item.summaries?.find(s=>s.marketplaceId===market)
          if(!x||!/^[A-Z0-9]{10}$/.test(x.asin||'')||typeof item.sku!=='string'||!item.sku||item.sku.length>300)continue
          const rs=Array.isArray(item.relationships)?item.relationships:null
          const marketRs=rs?.filter(r=>r.marketplaceId===market)
          const known=!!rs&&(rs.length===0||marketRs.length>0)&&marketRs.every(r=>Array.isArray(r.relationships))
          const relations=(marketRs||[]).flatMap(r=>Array.isArray(r.relationships)?r.relationships:[]).filter(r=>r.type==='VARIATION')
          const skus=k=>[...new Set(relations.flatMap(r=>Array.isArray(r[k])?r[k]:[]).filter(v=>typeof v==='string'&&v.length>0&&v.length<=300))]
          items.push({sku:item.sku,asin:x.asin,title:String(x.itemName||'').slice(0,250),known,parentSkus:skus('parentSkus').slice(0,20),isParent:skus('childSkus').length>0})
        }
        next=data.pagination?.nextToken||''
        if(typeof next!=='string'||next.length>8192||next&&seen.has(next))return fail('error')
        if(!next)break
        seen.add(next)
      }
      return Response.json({ok:true,sellerId,storeName:String(shop.storeName||'').slice(0,120),items,total,cursor:next})
    }catch{return fail('error')}
  }

}

