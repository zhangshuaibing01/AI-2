// Display-only metadata: never infer an exact calendar interval from an
// unknown provider-relative window or substitute request time for fetch time.
const E=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function timeRange(w){
 return date(w?.start)&&date(w?.end)&&w.start<=w.end?w.start+" 至 "+w.end:"起止日期待获取";
}
export function monthRange(first,last=first){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(first||"")||!/^\d{4}-(0[1-9]|1[0-2])$/.test(last||"")||first>last)return "统计月份待获取";
 const [y,m]=last.split("-").map(Number),end=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
 return first+"-01 至 "+end;
}
export function observedDates(values=[]){
 const dates=values.filter(date).sort();
 return dates.length?dates[0]===dates.at(-1)?dates[0]:dates[0]+" 至 "+dates.at(-1):"实际观测日期未返回";
}
export function timeStamp(value){
 return typeof value==="number"&&Number.isFinite(value)&&value>0&&Number.isFinite(new Date(value*1000).getTime())?new Date(value*1000).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false}):"尚未取得";
}
export function fetchSpan(values=[]){
 const times=values.filter(v=>typeof v==="number"&&Number.isFinite(v)&&v>0).sort((a,b)=>a-b);
 return times.length?times[0]===times.at(-1)?timeStamp(times[0]):timeStamp(times[0])+" 至 "+timeStamp(times.at(-1)):"尚未取得";
}
export function dataTime(period,details=[]){
 return '<div class="eo-data-time"><div><span>数据时间区间</span><strong>'+E(period||"待获取")+'</strong></div>'+details.map(([label,value])=>'<div><span>'+E(label)+'</span><strong>'+E(value||"待获取")+'</strong></div>').join("")+'</div>';
}
