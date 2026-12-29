// P19 is a read-only usage guide. No product scope, MCP request or business write.
export const workflowSteps=[
 ['对接数据源','人工','验证领星 MCP、亚马逊 API、SIF MCP 或 Apify 的连接与授权。',[[6,'插件对接']]],
 ['获取数据并建立产品档案','人工触发 / AI-2','选定连接并触发同步，由 AI-2 识别店铺、父 ASIN、子 ASIN 与 SKU，建立基础资料。',[[7,'商品准入'],[8,'商品档案']]],
 ['选择接入产品','人工','在商品准入中选择需要运营管理的商品，开启准入。',[[7,'商品准入']]],
 ['同步到运营板块','AI-2','准入生效后，在运营板块选择该商品及 SKU。',[[9,'商品经营分析']]],
 ['录入并更新竞品','人工','按父 ASIN 录入竞品 ASIN，再在竞品监控中手动更新 SIF 信息。',[[18,'竞品库'],[23,'竞品监控']]],
 ['录入并更新关键词','人工','按父 ASIN 录入关键词，再通过经营分析发起 SIF 关键词取数。',[[17,'关键词库'],[9,'商品经营分析']]],
 ['获取经营分析数据','人机协作','在经营分析发起 ChatGPT 诊断，按需要实时获取领星、亚马逊、SIF 数据。',[[9,'商品经营分析']]],
 ['核查数据完整性','人机协作','核对时间范围、来源与证据；补充必要资料，无法获取的明确标记。',[[16,'数据与证据'],[8,'商品档案']]],
 ['分析父体结构','ChatGPT','先看父体整体，再判断各子体的主推、利润、引流等定位。',[[9,'商品经营分析']]],
 ['确认子体定位','人工','复核各子体角色与经营要求，必要时在诊断中修正。',[[9,'商品经营分析']]],
 ['逐项分析产品现状','ChatGPT','结合市场、销量、流量、转化、竞争、关键词、广告、利润与库存证据分析。',[[9,'商品经营分析', '&amp;view=full']]],
 ['形成综合诊断','ChatGPT','回答生命周期、经营状态及原因、是否继续投入与下一步，并归档报告。',[[9,'商品经营分析']]],
 ['确认经营方向','人工','复核诊断及证据，确认下一阶段的运营方向。',[[9,'商品经营分析']]],
 ['确定阶段运营目标','人机协作','对照年度计划和诊断，确定销量、利润、排名等阶段目标和验收口径。',[[25,'年度目标计划'],[10,'运营目标与任务']]],
 ['制定运营计划','ChatGPT','围绕目标提出价格、广告、关键词、促销、库存及节奏安排。',[[10,'运营目标与任务'],[19,'运营日历']]],
 ['审核运营计划','人工','确认目标、任务、截止日和验收标准，必要时修改。',[[10,'运营目标与任务']]],
 ['安排任务与日历','AI-2 / 人工','展示报告中的建议任务；安排运营节点并配置巡检计划。',[[10,'运营目标与任务'],[19,'运营日历'],[20,'巡检']]],
 ['执行并记录运营操作','人工','按确认后的任务执行，填写执行反馈与前后指标。',[[10,'运营目标与任务']]],
 ['持续监测与巡检','AI-2 / 人工','查看定时巡检结果，按需更新竞品与经营数据，监控目标偏差。',[[20,'巡检'],[23,'竞品监控'],[11,'销量与转化'],[22,'流量分析']]],
 ['分析异常并提出调整','ChatGPT','结合最新数据与执行反馈归因，提出调整及风险控制方案。',[[9,'商品经营分析'],[21,'广告分析'],[14,'关键词分析']]],
 ['审核并调整计划','人工','审核调整建议，更新目标、任务及运营日历。',[[10,'运营目标与任务'],[19,'运营日历']]],
 ['评估运营效果与复盘','ChatGPT','对比操作前后数据，判断目标是否达成，回写复盘结论。',[[10,'运营目标与任务'],[8,'商品档案']]],
 ['沉淀有效运营经验','人机协作','提炼经验证的经验与适用条件；独立知识库入口待建设。',[]],
 ['重新诊断并进入下一轮','ChatGPT','按新周期获取数据、更新诊断及运营方向，回到第 07 步。',[[9,'商品经营分析']]]
]
const actorStyle=actor=>actor==='ChatGPT'?'ai':actor==='人工'?'human':actor==='AI-2'?'system':'mixed'
const stepNumber=index=>String(index+1).padStart(2,'0')
const styles=`
.workflow{padding:clamp(14px,2vw,28px);background:#fff;border:1px solid #dce6eb;border-radius:16px;overflow-wrap:anywhere}
.workflow h1{margin:0;font-size:26px}
.workflow .wf-intro{margin:5px 0 12px;color:var(--muted);max-width:85ch}
.workflow .wf-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.workflow .wf-jumps{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px}
.workflow .wf-jumps a,.workflow .wf-return a{display:inline-flex;min-height:44px;align-items:center;text-decoration:underline;text-underline-offset:3px;color:var(--accent)}
.workflow .wf-root{width:calc((100% - 64px)/3);margin:14px 0 0;padding:17px 20px;background:#153d50;color:#fff;border-radius:12px;text-align:center;position:relative}
.workflow .wf-root h2{font-size:19px;margin:0 0 2px}
.workflow .wf-root p{font-size:14px;color:#e1eeef;margin:0}
.workflow .wf-start{display:flex;align-items:center;justify-content:center;flex-direction:column;width:calc((100% - 64px)/3);height:42px;color:#276e73;font-size:13px;font-weight:650}
.workflow .wf-start::after{content:"↓";font-size:20px;line-height:1}
.workflow .wf-map{--gap:32px;list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--gap)}
.workflow .wf-step{grid-row:var(--row-three);position:relative;min-width:0;display:flex;flex-direction:column;gap:7px;padding:13px 14px 7px;background:#f9fbfc;border:1px solid #c7d8df;border-radius:12px;box-shadow:0 2px 5px #153d5008;scroll-margin-top:16px}
.workflow .wf-step:target{outline:3px solid #08766e;outline-offset:3px}
.workflow .wf-heading{display:flex;align-items:flex-start;gap:9px;min-width:0}
.workflow .wf-number{flex:none;width:34px;height:34px;display:grid;place-items:center;background:#e1ebf0;color:#153d50;border-radius:9px;font-weight:750;font-size:15px}
.workflow .wf-heading h2{font-size:16px;line-height:1.5;margin:0;font-weight:700}
.workflow .wf-actor{font-size:13px;font-weight:650;color:#28576a}
.workflow .wf-step.ai .wf-actor{color:#08766e}
.workflow .wf-step.system .wf-actor{color:#41596c}
.workflow .wf-step.mixed .wf-actor{color:#765426}
.workflow .wf-step p{font-size:15px;line-height:1.55;margin:0;color:#344f5d;flex:1}
.workflow .wf-links{display:flex;align-items:center;flex-wrap:wrap;gap:0 11px;border-top:1px solid #e0e9ec;margin-top:1px}
.workflow .wf-links a{font-size:14px;display:inline-flex;min-height:44px;align-items:center;gap:4px;font-weight:650;color:var(--accent)}
.workflow .wf-links a:hover{text-decoration:underline;text-underline-offset:3px}
.workflow .wf-links .wf-pending{display:flex;min-height:44px;align-items:center;color:var(--muted);font-size:13px}
.workflow .wf-step::after{position:absolute;display:grid;place-items:center;pointer-events:none;color:#4e7984;font-size:23px;line-height:1;font-weight:600;content:"→";width:var(--gap);height:26px;left:100%;top:calc(50% - 13px)}
.workflow .wf-step:nth-child(6n+1){grid-column:1}.workflow .wf-step:nth-child(6n+2){grid-column:2}.workflow .wf-step:nth-child(6n+3){grid-column:3}
.workflow .wf-step:nth-child(6n+4){grid-column:3}.workflow .wf-step:nth-child(6n+5){grid-column:2}.workflow .wf-step:nth-child(6n){grid-column:1}
.workflow .wf-step:nth-child(6n+4)::after,.workflow .wf-step:nth-child(6n+5)::after{content:"←";left:auto;right:100%}
.workflow .wf-step:nth-child(3n)::after{content:"↓";left:calc(50% - 13px);right:auto;top:100%;width:26px;height:var(--gap)}
.workflow .wf-step:nth-child(n+17){border-color:#9ac5bf;background:#f4fbf9}
.workflow .wf-step:nth-child(n+17) .wf-number{background:#d8efea;color:#12645f}
.workflow .wf-step:last-child::after{display:none}
.workflow .wf-return{display:flex;justify-content:center;align-items:center;gap:8px;flex-wrap:wrap;margin:16px 0 0;padding:8px 14px;border:1px dashed #8dbbb6;border-radius:10px;color:#275b60;background:#f4fbf9;font-size:15px}
.workflow .wf-note{font-size:13px;color:var(--muted);margin:12px 0 0}
@media(max-width:1190px) and (min-width:650px){
 .workflow .wf-map{grid-template-columns:repeat(2,minmax(0,1fr))}
 .workflow .wf-root,.workflow .wf-start{width:calc((100% - 32px)/2)}
 .workflow .wf-step:nth-child(n){grid-column:auto;grid-row:var(--row-two)}
 .workflow .wf-step:nth-child(4n+1){grid-column:1}.workflow .wf-step:nth-child(4n+2){grid-column:2}
 .workflow .wf-step:nth-child(4n+3){grid-column:2}.workflow .wf-step:nth-child(4n){grid-column:1}
 .workflow .wf-step:nth-child(n)::after{content:"→";width:var(--gap);height:26px;left:100%;right:auto;top:calc(50% - 13px)}
 .workflow .wf-step:nth-child(4n+3)::after{content:"←";left:auto;right:100%}
 .workflow .wf-step:nth-child(2n)::after{content:"↓";left:calc(50% - 13px);right:auto;top:100%;width:26px;height:var(--gap)}
}
@media(max-width:649px){
 .workflow .wf-map{--gap:30px;grid-template-columns:minmax(0,1fr)}
 .workflow .wf-root,.workflow .wf-start{width:100%}
 .workflow .wf-step:nth-child(n){grid-column:1;grid-row:auto}
 .workflow .wf-step:nth-child(n)::after{content:"↓";left:calc(50% - 13px);right:auto;top:100%;width:26px;height:var(--gap)}
 .workflow .wf-step{padding:12px 13px 6px}
}
.workflow .wf-step:last-child::after{display:none}
`
export function workflowPage(){
 const steps=workflowSteps.map(([title,actor,description,links],index)=>{
  const n=stepNumber(index)
  return `<li id="step-${n}" class="wf-step ${actorStyle(actor)}" style="--row-three:${Math.floor(index/3)+1};--row-two:${Math.floor(index/2)+1}"><div class="wf-heading"><span class="wf-number">${n}</span><div><h2>${title}</h2><span class="wf-actor">${actor}</span></div></div><p>${description}</p><div class="wf-links">${links.length?links.map(([tab,label,suffix=''])=>`<a href="/workspace?tab=${tab}${suffix}">${label}<span aria-hidden="true">↗</span></a>`).join(''):'<span class="wf-pending">待建设 · 暂无独立入口</span>'}</div></li>`
 }).join('')
 return `<style>${styles}</style><section class="workflow" data-page="P19"><div class="wf-top"><div><h1>AI-2流程</h1><p class="wf-intro">沿编号和箭头操作。点击节点下方的页面入口，进入 AI-2 的相应功能。</p></div><nav class="wf-jumps" aria-label="流程定位"><a href="#step-01">从头开始</a><a href="#step-07">开始分析</a><a href="#step-17">日常运营</a></nav></div><div class="wf-root"><h2>AI-2 运营工作流</h2><p>从首次接入商品，到持续执行、监测与复盘</p></div><div class="wf-start">开始</div><ol class="wf-map" aria-label="AI-2 实际操作顺序">${steps}</ol><div class="wf-return"><span aria-hidden="true">↶</span><a href="#step-07">返回第 07 步 · 进入下一轮运营</a></div><p class="wf-note">此图为操作指南，不表示实际任务状态；分析由 ChatGPT 完成，AI-2 负责数据、报告、任务及执行反馈的管理。打开流程不会自动取数或执行店铺操作。</p></section>`
}
