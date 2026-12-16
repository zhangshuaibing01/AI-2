const validDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export const planDimensions = ["参考价维护","促销活动","日常售价","广告推广","小类目排名","关键词排名","销量目标","库存与货件","利润与复盘"];

function parameters(owner, scope) {
  if (!Number.isInteger(owner) || !scope || ![scope.connectionName, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku].every(value => typeof value === "string" && value.trim())) {
    throw new Error("商品身份不完整，无法保存计划。");
  }
  return [owner, scope.connectionName, scope.customerId, scope.storeId, scope.marketplaceId, scope.asin, scope.sku];
}

// Caller must resolve this scope from the currently authorized product on every request.
export async function listPlanDrafts(db, owner, scope) {
  const rows = await db.prepare(`SELECT id,title,goal,start_day,end_day,assumptions,dimension,updated_at FROM plan_drafts
    WHERE owner_id=? AND connection_name=? AND customer_id=? AND store_id=? AND marketplace_id=? AND asin=? AND sku=?
    ORDER BY updated_at DESC,id LIMIT 50`).bind(...parameters(owner, scope)).all();
  return rows.results;
}

export async function savePlanDraft(db, owner, scope, form) {
  const identity = parameters(owner, scope);
  const dimension = form.dimension || "";
  if (dimension && !planDimensions.includes(dimension)) throw new Error("请选择有效的运营维度。");
  const id = String(form.id || "");
  const title = String(form.title || "").trim();
  const goal = String(form.goal || "").trim();
  const start = String(form.start_day || "");
  const end = String(form.end_day || "");
  const assumptions = String(form.assumptions || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
      !title || title.length > 120 || !goal || goal.length > 2000 ||
      !validDay(start) || !validDay(end) || start > end || assumptions.length > 2000) {
    throw new Error("请检查计划名称、目标、日期和假设。");
  }
  const result = await db.prepare(`INSERT INTO plan_drafts
    (id,owner_id,connection_name,customer_id,store_id,marketplace_id,asin,sku,title,goal,start_day,end_day,assumptions,dimension)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,goal=excluded.goal,start_day=excluded.start_day,
      end_day=excluded.end_day,dimension=excluded.dimension,assumptions=excluded.assumptions,updated_at=unixepoch()
    WHERE owner_id=excluded.owner_id AND connection_name=excluded.connection_name AND customer_id=excluded.customer_id
      AND store_id=excluded.store_id AND marketplace_id=excluded.marketplace_id AND asin=excluded.asin AND sku=excluded.sku`)
    .bind(id, ...identity, title, goal, start, end, assumptions, dimension).run();
  if (!result.meta.changes) throw new Error("计划草稿不在当前授权范围。");
}

const dayMs = 86400000;
const iso = timestamp => new Date(timestamp).toISOString().slice(0,10);

function period(scale,focus) {
  const date = new Date(focus);
  const y = date.getUTCFullYear(), m = date.getUTCMonth();
  const day = Date.parse(focus);
  if (scale === "year") return [Date.UTC(y,0,1),Date.UTC(y+1,0,1)];
  if (scale === "month") return [Date.UTC(y,m,1),Date.UTC(y,m+1,1)];
  if (scale === "week") {
    const monday = day - ((date.getUTCDay()+6)%7)*dayMs;
    return [monday,monday+7*dayMs];
  }
  return [day,day+dayMs];
}

export function calendarPanel(url,drafts,selected,escapeText) {
  const params=url.searchParams;
  const scales={year:"年",month:"月",week:"周",day:"日"};
  const scale=Object.hasOwn(scales,params.get("scale"))?params.get("scale"):"year";
  const focus=validDay(params.get("day") || "") && /^[1-9]/.test(params.get("day")) ? params.get("day") : iso(Date.now());
  const [start,end]=period(scale,focus);
  const link=(values)=>{
    const q=new URLSearchParams(params);
    for(const [name,value] of Object.entries(values)) q.set(name,value);
    return escapeText("/products/plan?"+q.toString())+"#rhythm";
  };
  const units=Object.entries(scales).map(([key,label])=>`<a href="${link({scale:key,day:focus})}" ${scale===key?'aria-current="page"':""}>${label}</a>`).join("");
  const ticks=[];
  let count=scale==="year"?12:scale==="month"?Math.round((end-start)/dayMs):scale==="week"?7:8;
  for(let i=0;i<count;i++){
    const label=scale==="year"?(i+1)+"月":scale==="day"?String(i*3).padStart(2,"0")+":00":scale==="week"?iso(start+i*dayMs).slice(5):String(i+1);
    ticks.push(`<span>${label}</span>`);
  }
  const names=[...planDimensions];
  if(drafts.some(d=>!d.dimension)) names.push("未分类草稿");
  const lanes=names.map(name=>{
    const items=drafts.filter(d=>(d.dimension || "未分类草稿")===name && d.start_day<=iso(end-1) && d.end_day>=iso(start));
    const bars=items.map(d=>{
      const left=100*Math.max(0,Date.parse(d.start_day)-start)/(end-start);
      const right=100*Math.min(end-start,Date.parse(d.end_day)+dayMs-start)/(end-start);
      return `<div class="plan-track"><a class="plan-bar" style="margin-left:${left}%;width:${right-left}%" href="#draft-${escapeText(d.id)}" aria-label="${escapeText(d.title)} 草稿">${escapeText(d.title)}</a></div>`;
    }).join("");
    return `<div class="plan-row"><strong>${name}</strong><div>${bars}</div></div>`;
  }).join("");
  const hidden=Array.from(params).filter(([k])=>["store","asin","sku"].includes(k)).map(([k,v])=>`<input type="hidden" name="${k}" value="${escapeText(v)}">`).join("");
  return `<section id="rhythm"><div class="plan-head"><h2>运营节奏图</h2><nav aria-label="时间尺度">${units}</nav></div>
  <div class="plan-controls"><a href="${link({day:iso(start-dayMs)})}">上一周期</a><strong>${iso(start)} — ${iso(end-1)}</strong><a href="${link({day:iso(end)})}">下一周期</a><a href="${link({day:iso(Date.now())})}">今天</a>
  <form action="/products/plan#rhythm">${hidden}<input type="hidden" name="scale" value="${scale}"><input aria-label="跳转日期" type="date" name="day" value="${focus}" required><button>跳转</button></form></div>
  <p>${selected?"预览最近 50 份草稿的计划区间，点击时间条查看目标与假设。":"选择店铺和商品后，可在时间轴上查看和创建计划草稿。"}</p>
  <div class="plan-scroll"><div class="plan-grid" style="--ticks:${count}"><div class="plan-row"><strong>运营维度</strong><div class="plan-ticks">${ticks.join("")}</div></div>${lanes}</div></div></section>`;
}
