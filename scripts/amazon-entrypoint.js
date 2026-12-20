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
      if(!/^[A-Z0-9]{5,40}$/.test(sellerId||'')||!sku||typeof sku!=='string'||sku.length>300||!/^[A-Z0-9]{10}$/.test(asin||'')||!['sales','inventory','listing'].includes(kind)||kind==='sales'&&(!['Day','Month'].includes(grain)||days<1||days>730||grain==='Day'&&days>180))return fail('invalid',400);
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

