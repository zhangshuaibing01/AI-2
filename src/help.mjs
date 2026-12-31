import {topicAt} from './response_topics.mjs'
import {catalog,sources} from './data_reference.mjs'

const purposes={
 43:'先选择店铺和 SKU，分别提供本品及竞品原文。竞品可从竞品库选择或手动输入 ASIN。保存后再发起 GPT 分析，查看具体位置、原因和改法。按建议记录执行情况，展开机制研究可核对证据边界。新分析独立保存，旧版本可回看。',
 39:'逐份查看上传文件去向、30 张数据表的可用行与 13 张分析表的逐题指标。补充资料、第三方观察和店铺实绩区分展示。可下载扩展分析 Excel。',
 40:'对齐领星两个相邻期间与逐日实绩。按来源单独看第三方估算。事件前后数据齐备才计算变化，不能直接归因。',
 41:'区分父体内部的流量分工与外部竞争，交集只代表多渠道可见。核对规格、用途后再确定直接竞品。',
 42:'反查词按渠道独立保留排名。推荐专栏分母仅限专栏，不能折算成会话。',
 38:'选择商品，多选或拖入原表后自动保存并分析，无需逐份审核。先按文件名和表格内容判断用途，符合固定表的字段写入对应表，其他资料保留文件名、页签、分布与少量脱敏样例。每份自动读取全部数据页签（跳过仅一行的附页），按页签独立处理，展开可查看判断依据或重新导入。上传前移除买家信息并留存原表。不同用途的市场报告分开保留，同用途重叠版本默认取最新。领星 MCP 数据按期间和商品口径单列。',
 37:'新接入产品按子体适用词、标题匹配或自然排名、需求、竞争难度和市场获客成本筛选。优先查看推广建议与依据，缺少单件利润时仅列候选。',
 36:'按报告证据查看店铺 ASIN 的毛利或净利润。利润率按同周期销售额计算，单件利润按销量计算。广告费单列，避免重复扣减。',
 35:'手动更新所选 SKU 的 FBA 库存和销量。按到货周期和安全天数试算补货缺口，结合在途批次核对实际采购量。',
 34:'查看当前子 ASIN 适用关键词的自然与 SP 排名，找出仅有广告排名或需要补查的词。',
 6:'核验各个账号能读取哪些数据，避免把授权问题当成商品没有数据。',
 7:'从已同步的目录中选出需要跟踪的商品，控制后续分析的范围。',
 8:'核对商品资料，按 SKU 录入采购和物流成本并试算利润。手填试算独立保存，可在操作日志追溯。',
 9:'判断商品处于哪个阶段、经营变化的原因，以及下一阶段是否继续投入。',
 10:'把经营建议落实为可验收的任务，记录实际动作并复盘目标差距。',
 11:'把销量变化拆成访问、下单和每单件数，定位优先改善的环节。',
 12:'用关键词搜索量和自身销量判断需求变化能否解释业绩波动。',
 13:'对照同类商品的规格、价格和评价，判断买家选择本品的理由。',
 14:'区分需求变化、排名变化和投放成本，确定哪些词值得继续投入。',
 15:'结合单件收益和库存可售天数，判断是否值得补货或收缩投入。',
 16:'按商品查询 AI-2 长期保存的入库记录。入库日期按北京时间，业务日期按来源区间。原件、工作表、导入记录分别计数。历史报告只影响下方引用与缺口。',
 17:'维护父体关键词，并决定每个子体实际参与分析的词集。',
 18:'为父体建立可比较的竞品样本，供后续监控与诊断使用。',
 19:'选择 SKU 生成未来 12 个月的节奏草案。可按建议月份或已知活动日期倒排参考价核验、备货、关键词试投和复盘。确认勾选后进入日历，准备日和截止日分别展示。',
 20:'按分类展开任务。选择频率，点击开关即可启停。保存频率不改变开关。X44 和 X54 对应现有专项检查，其他任务检查已入库数据的更新时间。',
 21:'从活动逐层检查到搜索词，判断广告花费是否带来有效订单。',
 32:'查看自然与广告流量分占比，展开广告渠道和推荐来源，可直接更新近 7 天或 30 天概览。商品采集记录与历史报告分开显示，以图上采集时间为准。',
 22:'区分实际访问变化与渠道结构变化，找出流量下降的环节。',
 23:'对照同一竞品前后两次有效记录，识别价格、排名及评价变化。',
 24:'按操作顺序了解从授权到复盘的完整流程，以及每一步由谁完成。',
 25:'按所选范围生成年度草案，对照本品实绩、竞品和搜索趋势，核对单价与利润后采用。未确认前保留原计划。',
 26:'查明每个经营问题需要哪些数据、从哪里取得、如何判断。',
 30:'按所选报告结束日回看 30 天和 90 天。曲线展示每日销量，缺日断线。店铺 ASIN 和 SKU 分开统计，完整周期汇总可单独提供总量。',
 31:'比较同一商品前后两期的转化率，区分下单变化和每单件数变化。',
 29:'结合产品差异、买家反馈与 Listing 素材，判断页面是否清楚传达了买家看重的特点。三项结论均来自当前 SKU 的所选报告。',
 28:'对比竞品价格、品牌分布、卖家集中度和评论数，判断市场竞争压力。',
 27:'明确同一父体下每个子体的职责、推广方式、目标和限制，减少内部竞争。'
}
const legacy=[10,8,17,9,9,10]
export function helpData(tab){
 const id=legacy[tab]??tab
 const rows=catalog.filter(r=>r.tab===id||id===9&&(r.number||r.title==='全年表现'))
 if(id===26)rows.push({title:'查阅规则',keys:['local'],method:'内置数据对照表',fields:'使用页面、问题、来源、所需字段、判定标准',rule:'页面、来源和搜索条件同时生效。这里列出判断所需的数据，实际是否取到请查看对应报告的证据。'})
 return {id,purpose:topicAt(id)?.question||purposes[id],rows:rows.map(({title,keys,method,fields,rule,tool})=>({title,source:keys.map(k=>sources[k]).join(' / '),method,fields,rule,tool}))}
}

// The help client receives only static definitions. Never copy control values into help.
function mount({id,purpose,rows}){
 const main=document.querySelector('main'),dialog=document.getElementById('ai-help')
 const title=dialog.querySelector('h2'),body=dialog.querySelector('.guide-body'),home=dialog.querySelector('.guide-home')
 const page=title.textContent
 const definitions=[
  [/^接口获取能力$/,'可直接读取表示有核心字段。可计算表示需合并同口径数据。部分可获取会标明缺口。待接入数据表示缺少可重复读取的核心字段。这里的能力不代表任务已启动。'],
  [/^巡检数据来源$/,'列出现有来源及候选补充来源。授权、目录、单次抽样或手工上传，均不能单独证明已接通持续取数。'],
  [/^数据需求$/,'逐项核对执行巡检所需的字段。展开可查看已覆盖范围与建议关联表，缺失数据不能补零。'],
  [/^巡检分类$/,'按商品状态、销售与利润、广告等业务分类筛选任务。选择全部分类可取消此条件。'],
  [/WOOT|让利/,id===8?'预计采购价填让利前的结算金额。让利金额为常规售价高于 WOOT 售价的差额乘让利比例，广告费按 WOOT 售价乘广告费率。利润率以预计采购价为分母。':null],
  [/追加 ACOS|追加 ROI/,id===8?'按单件销售计算。追加 ACOS 分界线为扣除已填推广后的利润率。追加 ROI 分界线为售价除以剩余毛利润，仅毛利润为正时有意义。':null],
  [/保本 ACOS/,id===8?'单件推广前利润除以售价。负数表示未计推广已亏损。':null],
  [/保本售价/,id===8?'不随售价变化的单件费用（含推广）除以 1 减佣金率和退货率后的余额。分母非正时不计算。':null],
  [/采购|头程|包装|汇率/,id===8?'采购、头程和另计包装费按每件人民币金额填报，已包含的费用不重复填报，分别除以 1 美元对应的人民币金额，得到美元成本。':null],
  [/尾程|推广花费|仓储费|其他费用/,id===8?'按每件分摊的美元费用填写。没有的项目填 0，避免重复计入头程或其他费用。':null],
  [/佣金|退货/,id===8?'用售价乘相应百分比预估。请核实预填比例，输入 3 表示 3%。':null],
  [/毛利润|利润率|单件总成本/,id===8?'售价减去采购、头程、包装、佣金、退货预留、尾程、推广、仓储与其他费用得单件毛利润。利润率为毛利润除以售价。':null],
  [/领星 MCP/,'核对负责人和连接备注，以最近一次验证结果确认领星授权状态。'],
  [/亚马逊 API/,'分别核对美国站卖家和广告账户，只有一项通过时显示部分已验证。'],
  [/SIF MCP/,'验证 SIF 连接后，按需查询关键词和竞品。验证通过不能证明具体商品已有数据。'],
  [/卖家精灵 MCP/,'使用卖家精灵官网的 MCP 密钥。验证会刷新工具列表和当时的剩余额度，不发起商品查询。'],
  [/Apify(?! API Token)/,'账号验证只检查授权。确认抓取会对指定美国站商品发起一次可能计费的请求。'],
  [/数据源连接|^数据源$|^店铺$/,'按授权连接区分店铺。同步和准入前确认连接备注、店铺名称及站点一致。'],
  [/商品范围|节点类型/,'按全局或单个商品查看安排，再按节点类型筛选。日期以北京时间为准。'],
  [/自然流量|广告流量|站外流量/,'流量分来自 SIF。占比以所属上级渠道为基准，不代表真实访问次数。'],
  [/人工关键词|^词$|^关键词$/,'核对父体清单及当前子体的适用范围，再比较同站点、同周期的排名与需求。'],
  [/启用投放|广告组|^活动$/,'只分析启用中的活动和广告组。确认花费可归属到当前 SKU 后再判断效果。'],
  [/花费/,'核对广告报表日期、币种、活动和 SKU 归属。共享活动的全部支出不能直接计入单个商品。'],
  [/今日安排|未来 7 天|已逾期/,'准备日和截止日分别计入安排，未来 7 天包含今天。已过截止日且未结束的事项计入逾期。'],
  [/待复盘与验收/,'核查待复盘任务、待确认结果和未结束的目标，逐项检查实际记录。'],
  [/执行前|执行后/,'填写动作发生前后的同一指标。保持商品、统计窗口、币种和单位一致。'],
  [/时间|方式|结果摘要/,id===20?'开始时间取实际触发记录，方式区分手动与定时，摘要记录检查结果和异常。':null],
  [/当前运营定位|推广方式/,'按子体记录运营定位和推广渠道，人工定位优先。保存规划不会启动推广。'],
  [/^日期$/,'按来源返回的统计日期查看，缺失日期不补零。'],
  [/^明细$/,'查看各月及周段填报情况。跨月周按所属月份拆开录入。'],
  [/已销量$/,id===25?'读取同一范围上年同月已填齐的周段销量。缺少完整记录时使用月表补录值，全年需 12 个月齐全。':null],
  [/^目标利润率$/,id===25?'目标利润 ÷ 目标销售额。年度比率按全年合计计算。':null],
  [/^销量完成度$/,id===25?'本期已填销量 ÷ 本期目标销量。目标为零时不计算，超额可超过 100%。':null],
  [/^利润完成度$/,id===25?'本期已填利润 ÷ 本期目标利润。目标为零时不计算，实际亏损时可为负。':null],
  [/^利润率/,id===25?'合计利润 ÷ 合计销售额。销售额为零时不计算，完成度只对正目标计算。':null],
  [/排名|广告位/,id===14?'自然位与 SP 广告位分开观察。同一站点、关键词、日期和 ASIN 才能对比，未观测与未上榜分开记录。':null],
  [/广告点击|点击量|曝光量/,'曝光为展示次数，点击为用户点击次数。统一广告归因范围，不能从会话中直接扣除点击。'],
  [/^搜索关键词$/,id===12?'汇总按当前父体词库的全部未归档词去重，同期搜索次数相加，包含其他子体适用词。单词列表仅列当前子体适用词。橙色虚线表示覆盖不全。周量来自 SIF，日量来自报告。月量优先使用报告完整合计，否则按周起始日归月，缺周的词不计入当月。':null],
  [/连接备注/,'给连接取一个能区分负责人和账号的名称，最长 80 个字符。'],
  [/负责人 UID/,'填写该连接对应的领星负责人用户 ID，核对其可访问的店铺范围。'],
  [/Key|Token/,'填写对应服务的授权密钥，验证后保存。不要把密钥写入备注或报告。'],
  [/Seller ID/,'填写美国站卖家标识 Merchant Token，限 5–40 位大写字母或数字。'],
  [/准入|已识别/,'已识别为同步到目录的商品。未准入数＝已识别数 − 已准入数。新商品需人工开启准入。'],
  [/父\s*ASIN/,'同店铺、同站点下用父 ASIN 关联变体，共享竞品和关键词。独立商品按自身管理。'],
  [/竞品.*ASIN/,'按父体录入同站点商品，系统校验 ASIN 格式并去重，自有商品不纳入对照。'],
  [/ASIN|SKU|选择商品|^商品$/,'ASIN 标识站点商品，SKU 标识店铺销售单元。核对店铺和准入版本后再比较。'],
  [/品牌|属性|类目|同步|站点/,'取自当前商品的同步资料。核对最近成功同步时间，来源未返回的字段不能当作空值结论。'],
  [/历史.*报告|报告版本|证据|分析指令|部分分析|结构核验|历史分析/,'按商品、SKU 和准入版本查看归档结果。归档时间与业务区间分开核对，缺少证据时先补数。'],
  [/每页|全选本页/,'分页只影响当前显示范围。全选限当前页，批量操作前核对勾选数量。'],
  [/搜索关键词|输入关键词|适用类型|分组|指定子体|排除|成员|^适用范围$/ ,id===19?'全局节点对全部商品可见。商品节点仅关联选定的销售单元。':id===12?'选择适用于当前子体的词，按原始日、周、月粒度查看。无日数据时不把周量平摊到每天。':id===17?'父体通用包含未来新增子体。指定范围合并分组和单选子体，再扣除排除项。待分配词暂不参与分析。':'按当前页面的关键词筛选已有记录，清空搜索条件可恢复列表。'],
  [/搜索量|搜索趋势/,'同站点、同一关键词按相同时间粒度比较。缺失点保留为空，不能按零次搜索计算。'],
  [/搜索|筛选/,'在当前范围内按输入内容查找。没有结果时先清除筛选，再核对商品和版本。'],
  [/定位|推广方式/,'人工定位优先。留空时采用该子体的自动建议。推广方式可多选，记录规划不会启动投放。'],
  [/限制/,'写明最低售价、预算上限或库存底线，并注明单位和适用周期。'],
  [/优先级/,'P0 优先于 P1、P2。结合截止日期安排执行，优先级不代表任务已完成。'],
  [/开始准备|开始日期|截止日期|结束日期|实际执行日期/,'计划起止日用于排期，结束日不得早于开始日。执行日期按实际发生日记录。'],
  [/节点名称|执行说明|^类型$|^状态$/,'记录事项、负责人和验收条件。按实际进展更新状态，未结束且超过截止日的节点需跟进。'],
  [/执行时间|频率|下次计划|计划时间/,'按北京时间排期。每日计划使用选定时间，每小时计划在整点执行。手动执行不改变下次计划。'],
  [/执行方式|执行结果|巡检|执行编号|耗时/,'按运行记录核对触发方式、开始及结束时间。执行成功后仍要检查异常明细。'],
  [/目标指标|起始值|当前值|目标值|单位|统计口径|进展/,'起始值取计划开始时的基准，当前值按相同周期和单位更新。进度＝（当前值−起始值）÷（目标值−起始值），限制在 0–100%。'],
  [/任务|验收|操作|依据|执行前|执行后|结果|目标/,'写清操作对象、周期、目标值和验收条件。复盘时对比等长周期，记录实际动作及结果。'],
  [/年度周次|月份|计划年份|计划范围|手动调整|取消全部/,'按所选年份和范围单独规划，跨月周按月拆段。固定目标后，剩余额度按天数分配。'],
  [/品牌分布与卖家集中度|粘贴月报|月报月份/,'按品牌或卖家分组，比较商品数量或购买量下限。前三名合计占比和绿线均以当前筛选的全部有效记录为分母，显示范围只截取排名。月报仅在本页预览。'],
  [/前三点击占比|前三转化占比|点击集中情况/,'逐词查看同一周前三商品的合计占比。点击占比达到 50% 表示头部至少获得一半点击，不能直接推断品牌垄断。'],
  [/BSR/,'只比较同类目排名。名次数值越小排名越靠前，类目不同不计算升降。'],
  [/档位/,'近月购买档位是页面展示的购买量级，不能当作精确销量或直接用于计算份额。'],
  [/评分|评论数/,'评分按五星制查看，评论数反映评价规模。比较同一商品的变化，差评原因需核对评论原文。'],
  [/售价|单价/,'核对币种、件数和优惠条件。同规格比较当前与上次有效价格，标价与成交价分开。'],
  [/采集时间/,'记录数据取得的时间，历史列表使用北京时间。业务统计区间另看原始记录。'],
  [/件数.*会话|件数转化/,'件数转化率＝同期销量 ÷ 会话数。一笔订单可能购买多件，会话数为零时不计算。'],
  [/统计区间|会话数|浏览量/,'会话统计访问次数，一次会话可产生多次浏览。变化率＝（本期−前期）÷ 前期，前期为零时不计算。'],
  [/^自然$|^广告$|总分|流量分|流量占比/,'SIF 流量分反映估算的流量结构。占比以所属上级渠道为分母，不能换算成实际会话。'],
  [/ACOS/i,'ACOS＝广告花费 ÷ 同归因窗口广告销售额。零销售时单列花费。'],
  [/ROAS/i,'ROAS＝归因销售额 ÷ 广告花费。花费为零时不计算。'],
  [/CPC/i,'平均 CPC＝广告花费 ÷ 点击次数。无点击时不计算。'],
  [/CPA/i,'CPA＝花费 ÷ 归因订单数。零订单不计算，市场预估值与实际值分开。'],
  [/点击率|CTR/i,'点击率＝点击量 ÷ 曝光量。曝光为零时不计算。'],
  [/转化率|CVR/i,'核对分母。广告订单转化率按归因订单 ÷ 点击计算，商品订单转化率按订单 ÷ 会话计算。'],
  [/利润率/,'利润率＝合计利润 ÷ 合计销售额。销售额为零时不计算，不直接平均各周利润率。'],
  [/销量|销售额|利润|完成度/,id===25?'销量按件、销售额和利润按美元录入。完成度＝已填实际合计 ÷ 全期目标，仅在目标为正时计算。未填周段不计入实际。':'按同一商品和统计周期核对销量（件）与金额。缺失月份留空，实际零销量保留为零。'],
  [/序号|分析维度|需要回答的问题/,'序号只表示阅读顺序。按维度核对对应问题、证据和结论，不按序号判断优先级。'],
  [/使用页面|数据来源|需要获取的数据|判定标准/,'按页面和来源筛选所需字段，依据判定标准核对样本、时间区间和分母。实际可用数据以证据为准。']
 ]
 const aliases={
 '产品身份和父子结构':'父子体结构','生命周期及季节阶段':'生命周期与季节','经营状态与成因':'经营状态与原因','下一阶段经营策略':'投入与突降预案','突发下滑、退出及恢复':'投入与突降预案',
 '全年自身销量与利润':'全年表现 盈利能力','全年市场趋势与容量':'市场趋势 市场容量','竞争与市场份额':'市场竞争 市场份额','价格与产品差异':'价格竞争力 产品差异化','销量及异常归因':'销量表现','关键词需求与排名':'关键词表现','广告活动、广告组及搜索词':'广告表现','利润及投入回收':'盈利能力','动态库存与补货':'库存健康'
 }
 function add(tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  body.append(el)
  return el
 }
 function open(name=''){
  title.textContent=name||page
  body.replaceChildren()
  home.hidden=!name
  const label=name.replace(/[（(·].*/,'').trim()
  const linked=rows.filter(r=>r.title===name||Object.hasOwn(aliases,name)&&aliases[name].split(' ').includes(r.title))
  const matched=linked.length?linked:rows.filter(r=>label.length>1&&(r.fields.includes(label)||r.title.includes(label)))
  const rule=definitions.find(([pattern,desc])=>desc&&pattern.test(name))?.[1]
  const explanation=linked.length?linked.map(r=>r.rule).join(' '):rule||matched[0]?.rule
  if(!name){
   add('h3','为什么有此页面')
   add('p',purpose)
  }else{
   add('h3','字段规则')
   add('p',explanation||'此字段未配置单独的计算公式。请按下方页面规则核对原始记录、单位与时间范围，缺失值不能按零处理。')
  }
  const related=matched.length?matched:name&&id===9?rows.slice(0,3):rows
  for(const r of related){
   add('h3',r.title)
   add('p','数据来源 · '+r.source+'（'+r.method+'）')
   add('p','核对字段 · '+r.fields)
   if(!name||!explanation?.includes(r.rule))add('p','判断依据 · '+r.rule)
   if(r.tool)add('small',r.tool)
  }
  add('small','以上为取数与判断口径，实际可用数据以当前记录和报告证据为准。查看帮助不发起取数。')
  if(!dialog.open)dialog.showModal()
  dialog.querySelector('.guide-close').focus()
  body.scrollTop=0
 }
 home.onclick=()=>open()
 dialog.querySelector('.guide-close').onclick=()=>dialog.close()
 dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
 const launch=document.createElement('button')
 launch.type='button'
 launch.id='guide-launch'
 launch.textContent='帮助'
 launch.setAttribute('aria-haspopup','dialog')
 launch.onclick=()=>open()
 main.prepend(launch)
 function icon(name){
  const el=document.createElement('span')
  el.className='field-guide'
  el.tabIndex=0
  el.setAttribute('role','button')
  el.setAttribute('aria-label','查看规则 · '+name)
  el.setAttribute('aria-haspopup','dialog')
  el.onclick=e=>{e.preventDefault();e.stopPropagation();open(name)}
  el.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();el.click()}}
  return el
 }
 // Keep the caption and icon in a single grid cell. Ignore option text and input values.
 for(const el of main.querySelectorAll('label,th:not([scope=row]),.qa th[scope=row],dt,legend,.metric>p,.tf-cards>div>span,.ap-cards .row>span,.ba-summary h3,.ba-row-title,.timing small,.kw-table-head>span,.kw-picker>h3,.patrol .columns>span,.totals a>span,.market-panel h2,.competition h2,.ba [data-block=W03] h2,.hub .cards h2,.wf-heading h2,.tf-share>div:first-child,[data-help]')){
  const text=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.textContent.trim())
  const name=el.dataset.help||text?.textContent.trim()
  if(!name||name==='操作')continue
  if(el.matches('label')&&el.querySelector('[name=channel]')){
   if(el!==el.closest('form').querySelector('label.option'))continue
  }
  const mark=icon(el.querySelector('[name=channel]')?'推广方式':name)
  if(el.closest('.wf-heading')){mark.onclick=()=>{open('操作顺序');add('h3',name);add('p',el.closest('li').querySelector('p')?.textContent||purpose)}}
  if(text){
   const wrap=document.createElement('span')
   wrap.className='guide-caption'
   text.replaceWith(wrap)
   wrap.append(text,mark)
  }else el.append(mark)
 }
 for(const input of main.querySelectorAll('input[aria-label]:not([type=hidden],[type=checkbox]),select[aria-label],textarea[aria-label]')){
  if(input.labels?.length)continue
  const wrap=document.createElement('div')
  wrap.className='guide-control'
  input.replaceWith(wrap)
  wrap.append(input,icon(input.getAttribute('aria-label')))
 }
 // Some responsive tables replace the header with per-cell captions.
 for(const td of main.querySelectorAll('.ap td[data-name],.family td[data-label],.ref td[data-label]')){
  const caption=document.createElement('span')
  caption.className='guide-mobile'
  const name=td.dataset.name||td.dataset.label
  caption.append(name,icon(name))
  td.prepend(caption)
 }
}

const styles=`<style>
#guide-launch{display:block;margin:0 0 10px auto;background:white;color:#09665e;border:1px solid #bad7d5;border-radius:22px;min-height:44px;padding:0 17px;font:600 15px var(--font);cursor:pointer}
#guide-launch:before,main .field-guide:before{content:"?";border:1px solid currentColor;border-radius:50%;font:600 13px/16px var(--font);text-align:center;width:16px;height:16px;display:inline-block}
#guide-launch:before{margin-right:6px}
main span.field-guide{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;margin:0 0 0 2px;padding:0;vertical-align:middle;cursor:pointer;color:#126d69;background:#f0f8f8;border-radius:50%;flex:none}
main span.field-guide:hover,#guide-launch:hover{color:white;background:#086b63}
main .guide-control{display:flex;align-items:center;min-width:0;max-width:100%}
main .guide-control>:first-child{min-width:0;flex:1}
main .guide-mobile{display:none}
@container(max-width:930px){main .ref td[data-label]:before{display:none}main .ref td .guide-mobile{display:block}}
@container(max-width:800px){main .ba .family td[data-label]:before{display:none}main .family td .guide-mobile{display:block}}
@media(max-width:700px){main .ap td[data-name]:before{display:none}main .ap td .guide-mobile{display:block}}
#ai-help{margin:auto 0 auto auto;height:100dvh;max-height:100dvh;width:min(100%,490px);max-width:100%;padding:0;border:0;color:var(--ink);font:15px/1.75 var(--font);overflow-wrap:anywhere}
#ai-help[open]{display:flex;flex-direction:column}
#ai-help::backdrop{background:#0c243966}
#ai-help .guide-top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 22px;background:#102739;color:white}
#ai-help h2{margin:0;font-size:20px;max-height:22dvh;overflow:auto}
#ai-help button{background:#eaf6f5;color:#075e57;min-height:44px;border:0;border-radius:9px;padding:8px 14px;font:600 15px var(--font);cursor:pointer;flex:none}
#ai-help .guide-body{overflow:auto;overscroll-behavior:contain;padding:0 24px 30px}
#ai-help h3{font-size:17px;padding-top:18px;color:#086b63}
#ai-help h3:not(:first-child){border-top:1px solid #dae7eb;margin-top:18px}
#ai-help small{display:block;margin-top:14px}
#ai-help .guide-home{margin:12px 22px}
.field-guide:focus-visible,#ai-help button:focus-visible,#guide-launch:focus-visible{outline:3px solid #159890;outline-offset:2px}
</style>`
export function pageHelp(tab,title,nonce){
 const data=JSON.stringify(helpData(tab)).replaceAll('<','\\u003c')
 return styles+`<dialog id="ai-help" aria-labelledby="guide-title"><div class="guide-top"><h2 id="guide-title">${title} · 帮助</h2><button type="button" class="guide-close">关闭</button></div><div class="guide-body"></div><button type="button" class="guide-home" hidden>查看本页帮助</button></dialog><script nonce="${nonce}">(${mount.toString()})(${data})</script>`
}
