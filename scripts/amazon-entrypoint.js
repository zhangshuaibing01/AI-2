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

