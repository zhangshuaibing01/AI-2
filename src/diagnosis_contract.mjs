import {roleInstructions} from './family_roles.mjs'
import {questionInstructions} from './operating_questions.mjs'
import {planInstructions,parsePlan,planBody} from './stage_plan.mjs'
// Shared V1.0 diagnosis structure for the launch prompt, MCP context, save and P04.
// Historical reports are never rewritten. A report with honest gaps can still be archived.
export const diagnosisTitles = [
 '产品身份和父子结构','生命周期','全年自身销量与利润','全年市场趋势与容量','竞争与市场份额','价格与产品差异','评论与口碑','销量及异常归因','流量结构','关键词需求与排名','转化能力','广告活动、广告组及搜索词','利润及投入回收','动态库存与补货','突发下滑、退出及恢复'
];
const labels=['业务问题','数据与对照','判断与反证','经营影响','动作与复核','来源与缺口'];
export const diagnosisInstructions = `固定执行《亚马逊 ASIN 深度经营诊断模板 V1.0》，不得改名、合并或拆分以下15个主章节，sections 按顺序使用原名：
${diagnosisTitles.map((s,i)=>String(i+1).padStart(2,'0')+' '+s).join('\n')}
A 产品与经营定位(1–2)；B 全年市场与季节(3–5)；C 商品竞争力(6–7)；D 销售与获客(8–12)；E 利润与供应(13–14)；F 经营决策(15)。
标题序号只供阅读，提交 title 时去掉序号。逐章依据该章业务问题和必备证据独立判断，禁止预填统一状态。取数状态与章节状态分开；其他章节缺费用不影响已充分论证的章节。缺关键证据写部分，无有效依据写缺失。每项 body 先写独立一行“状态：完整”“状态：部分”或“状态：缺失”，随后逐项填写独立行标签：${labels.join('、')}（每项加冒号和具体内容）。缺数据保留章节，说明尝试、失败原因、影响及补齐措施，不得装作完整。每项说明数据日期、实际证据ID、口径、样本量；区分实测、推算、假设。以父体再目标子体为序，同ASIN多个SKU不可重复累计或混用。三问须给依据、反证、置信度和继续投入的成立条件。
经营上下文 keywords 是当前子 ASIN 的适用词（排除优先），parent_keywords 是父体全库，用于父体市场需求；不得将排除词或待分配词视为当前子体的目标词，也不要把适用关系当成已执行的广告策略。
取数计划：近7/14/30/90天及各必要基期、去年同段；优先 ai2_live_refresh conversion 获取同口径订单、销量、会话、广告及已核实利润；按具体月份或缺失日拆分查询，调用 daily_sales 定位每日转折；profile 核实费用与库存，ad_campaigns 读取活动及广告组，ai2_evidence_detail 分页读取真实证据。SIF profiles、demand 使用 next_offset 覆盖全部人工清单，ranks 核对自然/SP位置及实际观察日期；按需要读取关键词工具及流量。对无有效领星主数据源的商品，注明来源限制，禁止借用别店数据。不得重复取数或混用旧证据。
必备六张对照表（放对应章节，较长可在15项之后用独立“附表…”标题分页续写）：全年趋势（本年/去年月销量、可售天数、日销、竞品销量、关键词需求、广告费、订单/结算毛利、异常）；逐日异常（销量、订单、会话、转化、广告、成交价、库存）；竞品（ASIN/品牌/规格/价/销量或档位/评分/评论/行动，统计全量）；人工关键词逐一覆盖（相关性、搜索量及日期、自然/SP排名、实际搜索词表现、行动）；启用广告活动/组/词（指标、SKU归属、操作对象、幅度、观察期、回退条件）；利润库存三情景（下滑/基准/热销，销量、贡献、毛利、到货、期末库存、资金、动作）。缺失写未知，不能填0。
monthly 覆盖报告结束日前最近12个完整日历月，YYYY-MM 升序，未取到填 null；当月如未结束单独写在第3项。先核对季节性、竞品样本、市场份额口径；没有精确销量不得将购买档位当销量。利润拆解采购、头程、佣金、配送、仓储、退款、广告，核算保本CPA/ACOS、TACOS；不能确认利润时给条件性策略。广告只分析启用对象，共享活动不整笔归属，禁止凭ACOS或排名直接判断盈利。区分流量和转化及每单件数，给归因公式和反证。库存按补货周期、安全库存、到货时间推算三个情景。强季节性须写年度运营日历及进入/退出信号、预算、库存目标和失败预案。突降分别讨论市场、流量、转化、库存、利润及数据异常，明确恢复条件。
${questionInstructions}
有 Listing 素材时，按 ai2_operating_context.listing_maintenance 的格式和研究编号追加「附表·Listing维护」。独立核对实物、页面、场景与竞品，给出具体位置、原因、改法与验收条件，缺证据写缺口。
${roleInstructions}
${planInstructions}
仅由当前 ChatGPT 分析和复盘，不调用其他模型。逐条复核 operating_context.pendingReviews 的任务反馈与目标验收，按对应 item、revision 查阅 tasks、plans、log 和 reviewLog，用本轮同口径实测数据对照执行时间、前值、后值、同期干扰及原验收标准。追加「附表·执行复盘」，每行五列，不加表头：item｜revision｜有效/部分有效/无效/停止/待验证（选一）｜前后周期、结果与证据#编号｜下一步、复核日与回退条件。仅用本报告证据，未到观察期或无证据写待验证。没有反馈不编造，不追加空复盘。把结论用于调整下一轮目标和任务，未验证的动作不可重复执行。
tasks 给出具体对象、优先级、截止日期、依据、验收与停止/回退标准。将证据不足的决策标为条件性，禁止宣称数据完整或已执行实际操作。报告可部分归档，回填成功仅代表保存，不代表经营诊断质量已人工验收。保存后用相同 request_id 回读核对章节、月份、证据及报告版本。`;
export function expectedMonths(end){
 const d=new Date(end+'T00:00:00Z');
 if(!Number.isFinite(+d))return [];
 const next=new Date(+d+86400000);
 const first=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+(next.getUTCDate()===1?1:0),1));
 return Array.from({length:12},(_,i)=>new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()-12+i,1)).toISOString().slice(0,7));
}
const line=(body,label)=>body.match(new RegExp('^[ \t]*(?:[-*][ \t]*)?'+label+'[：:][ \t]*(\\S.*)$','m'))?.[1]?.trim();
export function diagnosisQuality(report,end,evidence=[]){
 const errors=[],sections=report.sections||[],months=expectedMonths(end);
 const counts={complete:0,partial:0,missing:0};
 if(sections.length<15||diagnosisTitles.some((t,i)=>sections[i]?.title!==t))errors.push('sections 前15项必须按 V1.0 原名及顺序提交');
 const appendix=sections.slice(15).map(s=>s.title);
 if(appendix.some(t=>!t.startsWith('附表'))||new Set(appendix).size!==appendix.length)errors.push('扩展对照表使用互不重复的“附表”标题，置于15项之后');
 for(let i=0;i<15;i++){
  const s=sections[i];if(!s)continue;
  const status=line(s.body,'状态');
  if(!['完整','部分','缺失'].includes(status))errors.push(diagnosisTitles[i]+' 缺少状态：完整/部分/缺失');
  else counts[{完整:'complete',部分:'partial',缺失:'missing'}[status]]++;
  const missing=labels.filter(k=>!line(s.body,k));
  if(missing.length)errors.push(diagnosisTitles[i]+' 缺少 '+missing.join('、'));
 }
 const actual=(report.monthly||[]).map(x=>x.month);
 if(actual.length!==12||months.some((m,i)=>m!==actual[i]))errors.push('monthly 必须按顺序列出最近12个完整月：'+months.join('、'));
 if(!report.tasks?.length)errors.push('tasks 缺少有截止日期和验收标准的具体任务');
 if(!parsePlan(planBody(report),report.tasks).length)errors.push('阶段运营目标缺失或格式错误。核对六列、日期及每项任务的唯一归属。');
 const missingMonths=(report.monthly||[]).filter(m=>m.sales===null).length;
 const sources=[...new Set(evidence.map(r=>r.source))];
 const uploads=evidence.filter(x=>x.dataset==='sheet_upload').map(r=>{try{return JSON.parse(r.scope_json)||{}}catch{return {}}})
 const uploaded=(source,tables)=>uploads.some(x=>x.count>0&&source.test(x.code)&&tables.includes(x.table))
 const sheetSales=uploaded(/^A0[23]a$/,['D06','D07'])
 const hasOwn=sheetSales||sources.includes('lingxing')||sources.includes('amazon')||sources.includes('sp_api')||evidence.some(r=>r.dataset==='amazon_order_metrics');
 const datasets=new Set(evidence.map(r=>r.dataset));
 const hasMarket=uploaded(/^[ES]/,['D10','D11','D12','D13','D14','D15','D20'])||sources.includes('sif');
 const hasFees=(datasets.has('lx_settlement_fee_breakdown')&&datasets.has('lx_settlement_profit_summary'))||uploaded(/^A16/,['D25'])||datasets.has('fees')||datasets.has('amazon_fee_estimate'),hasAds=uploaded(/^A1[123]/,['D22'])||datasets.has('ad_campaigns')||datasets.has('amazon_sp_advertised_product'),hasOwnSales=sheetSales||datasets.has('msku_periods')||datasets.has('daily_sales')||datasets.has('conversion')||datasets.has('amazon_order_metrics');
 const reasons=[];
 if(counts.partial||counts.missing)reasons.push('存在部分或缺失的分析维度');
 if(missingMonths)reasons.push('月度销量缺失 '+missingMonths+'/12');
 if(!hasOwn||!hasOwnSales)reasons.push('缺少自身经营证据');
 if(!hasMarket)reasons.push(uploads.length?'市场数据待核':'缺少SIF市场证据');
 if(!hasFees)reasons.push('缺少费用证据');
 if(!hasAds)reasons.push('缺少广告活动证据');
 if(reasons.length&&!report.gaps?.trim())errors.push('存在数据缺口，必须在 gaps 中说明其决策影响');
 return {errors,quality:{template:'V1.0',state:reasons.length?'partial':'review',counts,missingMonths,reasons,review:'结构核验通过；业务判断与证据充分性仍待复核'}};
}
