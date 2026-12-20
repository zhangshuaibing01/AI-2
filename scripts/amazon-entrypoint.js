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
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/verify-us') return new Response(null,{status:404});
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
}

