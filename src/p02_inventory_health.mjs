import {IV_SCOPE_SQL,ivScopeArgs,ivAddDays,ivAddWorkdays,ivDiffDays,effectiveSafety} from "./inventory_core.mjs";

const valid=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
const nullable=n=>valid(n)?n:null;
const fresh=(at,now)=>Number(at)>0&&now.getTime()/1000-Number(at)<=86400&&Number(at)<=now.getTime()/1000+300;
const iso=date=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
const asDate=n=>/^\d{4}-\d{2}-\d{2}$/.test(n||"")&&Number.isFinite(Date.parse(n))&&new Date(n).toISOString().slice(0,10)===n;
const leadKeys=["lead_production_days","lead_prep_days","lead_transit_days","lead_receiving_days","buffer_days"];
const transitStatuses=new Set(["shipped","in_transit","received","receiving"]);

// Listing and W05 are already pinned to the selected store / ASIN / SKU.
// Fresh stock and sales may come from different successful snapshots of that same SKU.
export function inventoryInputs({live={},checkedAt,snapshot,now=new Date()}={}){
 const sources=[{facts:live||{},at:Number(checkedAt)||0},{facts:snapshot?.listing||{},at:Number(snapshot?.listing_at)||0}].sort((a,b)=>b.at-a.at);
 const stockSource=sources.find(x=>fresh(x.at,now)&&valid(x.facts.fba_available));
 const salesSource=key=>sources.find(x=>fresh(x.at,now)&&valid(x.facts[key])&&(!x.facts[key+"_window"]||x.facts[key+"_window"].end===ivAddDays(iso(now),-1)));
 const s7=salesSource("sales7"),s30=salesSource("sales30");
 const stock=stockSource?.facts||{};
 const inbound=valid(stock.inbound_shipped)&&valid(stock.inbound_receiving)?stock.inbound_shipped+stock.inbound_receiving:null;
 return {stock:nullable(stock.fba_available),stockAt:stockSource?.at||null,sales7:nullable(s7?.facts.sales7),sales30:nullable(s30?.facts.sales30),sales7Window:s7?.facts.sales7_window||null,sales30Window:s30?.facts.sales30_window||null,inbound,working:nullable(stock.inbound_working)};
}

export function computeInventoryHealth({stock=null,sales7=null,sales30=null,inbound=null,working=null,stockAt=null,sales7Window=null,sales30Window=null,params=null,batches=[],supplyRead=true,now=new Date()}={}){
 const today=iso(now),avg7=valid(sales7)?sales7/7:null,avg30=valid(sales30)?sales30/30:null;
 const avg=avg7===null?avg30:avg30===null?avg7:Math.max(avg7,avg30);
 const cover=valid(stock)&&avg>0?stock/avg:null;
 const depletion=cover!==null?ivAddDays(today,Math.ceil(cover)):null;
 const lead=params&&leadKeys.every(k=>Number.isInteger(params[k])&&params[k]>=0)?leadKeys.reduce((n,k)=>n+params[k],0):null;
 const configured=lead>0&&lead<=730&&supplyRead;
 const receipt=configured?(Number(params.workdays_only)===1?ivAddWorkdays(today,lead):ivAddDays(today,lead)):null;
 const calendarLead=receipt?ivDiffDays(receipt,today):null;
 const safety=configured?effectiveSafety(params,avg).qty:null;
 const confirmed=batches.filter(b=>transitStatuses.has(b.status)&&!Number(b.counted_in_snapshot)&&valid(b.remaining_qty)&&b.remaining_qty>0&&asDate(b.expected_sellable_date)&&b.expected_sellable_date>today);
 // Repeated shipment IDs are ambiguous, so do not double-count any of those records.
 const arrivals=confirmed.filter(b=>!b.shipment_id||confirmed.filter(x=>x.shipment_id===b.shipment_id).length===1).sort((a,b)=>a.expected_sellable_date.localeCompare(b.expected_sellable_date));
 const confirmedQty=arrivals.reduce((n,b)=>n+b.remaining_qty,0);
 const result={stock,stockAt,sales7,sales30,sales7Window,sales30Window,avg7,avg30,avg,cover,depletion,inbound,working,configured,lead:calendarLead,safety,receipt,confirmedQty,nextArrival:arrivals[0]?.expected_sellable_date||null,supplyRead};
 const state=(label,tone,action)=>({...result,label,tone,action});
 if(!valid(stock))return state("待判断","missing","缺少24小时内的当前SKU可售库存，请更新库存健康。");
 if(stock===0)return state("已断货","danger","当前FBA可售库存为0；立即核对在途到货及加急补货。");
 if(avg===null)return state("待判断","missing","缺少当前SKU近7/30天销量，请更新；不能仅凭库存数量判断补货。");
 if(avg===0)return state("积压风险","warning","已取得的销量周期内无销量；先核实可售状态、需求及库龄，暂不盲目补货。");
 // Estimate coverage without additional receipts; separately simulate only dated, confirmed receipts.
 // Incoming goods are booked at the end of their estimated arrival day (conservative).
 if(configured&&valid(safety)){
  let remain=stock,min=stock,firstGap=null;
  for(let i=1;i<=calendarLead;i++){
   const date=ivAddDays(today,i);
   remain-=avg;min=Math.min(min,remain);
   if(remain<=0&&!firstGap)firstGap=date;
   remain+=arrivals.filter(b=>b.expected_sellable_date===date).reduce((n,b)=>n+b.remaining_qty,0);
  }
  if(firstGap)return state("面临断货","danger","预计常规补货到达前将耗尽库存（"+firstGap+"）；核实在途并评估加急补货。");
  if(min<=safety||remain<=safety)return state("需要补货","warning","预计补货周期内触及安全库存；安排补货，核对货件及采购数量。");
  if(cover>=Math.max(90,calendarLead*2+safety/avg))return state("库存冗余风险","warning","当前可售库存覆盖明显偏长；核查库龄和需求后减少或暂停补货。");
  return state("库存正常（预测）","good","按已配置补货周期及已核实预计供应，暂未触及安全库存；持续监控。");
 }
 // No verified lead time: reference coverage only, not an authoritative purchase decision.
 // Dated inbound is displayed but cannot establish a normal purchasing cycle.
 if(cover<=7)return state("面临断货风险","danger","可售不足或等于7天；立即核对到货时间，若无法及时到货，考虑加急补货。");
 if(cover<=30)return state("建议核对补货","warning","可售不足或等于30天；核实在途和实际补货周期，若无法及时到货应安排补货。");
 if(cover>=90)return state("库存冗余风险","warning","可售覆盖达到90天；核实库龄及预期需求，暂缓盲目补货。");
 return state("覆盖正常（初步）","good","按参考覆盖范围暂未见紧急缺货或库存积压；仍需核实实际补货周期和在途。");
}

export async function loadInventoryHealth({db,owner,scope,live,checkedAt,snapshot,now=new Date()}){
 const inputs=inventoryInputs({live,checkedAt,snapshot,now}),today=iso(now),args=ivScopeArgs(owner,scope);
 try{
  const [p,b]=await Promise.all([
   db.prepare("SELECT * FROM iv_inventory_params WHERE "+IV_SCOPE_SQL+" AND status='active' AND (effective_from='' OR effective_from<=?) AND (effective_to='' OR effective_to>=?) ORDER BY version DESC LIMIT 1").bind(...args,today,today).first(),
   db.prepare("SELECT * FROM iv_supply_batches WHERE "+IV_SCOPE_SQL+" AND status IN ('shipped','in_transit','received','receiving') AND counted_in_snapshot=0 AND remaining_qty>0 ORDER BY expected_sellable_date").bind(...args).all()
  ]);
  return computeInventoryHealth({...inputs,params:p,batches:b.results||[],now});
 }catch{return computeInventoryHealth({...inputs,supplyRead:false,now});}
}
