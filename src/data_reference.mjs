import {topics} from './response_topics.mjs'
import {questions} from './operating_questions.mjs'

export const sources={
 lx:'领星 MCP',sp:'亚马逊 SP-API',ads:'亚马逊 Ads API',sif:'SIF MCP',
 sprite:'卖家精灵 MCP',apify:'Apify',manual:'人工提供',local:'AI-2 记录',report:'ChatGPT 报告'
}

// Each row describes a requirement. Reading this catalog never invokes a provider.
function entry(tab,title,question,keys,method,fields,rule,tool=''){
 return {tab,title,question,keys:keys.split(' '),method,fields,rule,tool}
}
const pages=[
 entry(43,'本品资料','哪些内容需要我提供？','manual local','录入前台商品页、卖家后台或草稿原文，评论可粘贴或读取 XLSX、TXT、CSV、TSV','标题、亮点、商品详情、五点、长描述、评论、实物、图片说明、A+、问答、关键词、采集日期','允许分次补齐，未提供的字段留空。文件在浏览器读取，核对评论并去除个人信息后保存。旧版可查。','ai2_operating_context / ai2_evidence_detail'),
 entry(43,'竞品资料','如何逐个对照竞品？','manual local','从竞品库选择或直接填入竞品 ASIN，使用与本品相同的字段','当前 SKU、竞品 ASIN、来源、原文、采集日期、资料编号','每个竞品分别保留历史，手动录入不修改父体竞品库。评论样本不能代表全部买家。','ai2_operating_context / ai2_evidence_detail'),
 entry(43,'优化建议','当前 Listing 哪些地方要改，为什么，怎么改？','report manual local','读取 ChatGPT 归档的「附表·Listing维护」或用户导入的专项分析','优先级、位置、现状、依据、动作、证据、验收、证据缺口','只展示当前准入版本和 SKU 的明确判断。人工导入与已关联证据的报告区分标记。','ai2_operating_context / ai2_save_analysis / ai2_analysis_history'),
 entry(43,'使用场景与竞品功能','哪些场景、问题和功能没有覆盖？','report manual local','展示同一分析版本的场景与竞品对照','场景、解决问题、本品、竞品、判断与行动、证据','由 ChatGPT 区分页面表达不足和实物功能缺失，缺资料标为待核查。','Listing 维护'),
 entry(43,'机制研究','这条判断依据哪一项机制？','local','12 类 150 条研究项目','编号、机制判断、核查方法、维护建议、依据类型','平台说明、研究线索、运营推断与待证假设分别展示。研究项目不会自动产生商品结论。'),
 entry(43,'执行记录','实际改了什么，如何复盘？','manual local','追加记录至商品档案与运营日志','分析版本、状态、变更前、变更后、执行说明、记录时间','每个建议按分析版本独立留痕。完成表示人工记录，不代表已验证效果或写入亚马逊。'),
 ...topics.map(t=>entry(t.tab,t.title,t.question,'local report','已保存观测、P04 诊断和 P05 反馈',t.benchmark,'区分来源、日期、对象及统计窗口。缺失值不记零，报告建议须人工确认。',t.checks.map(x=>x.id+' '+x.name+' · '+x.sources).join('；'))),
 entry(39,'数据覆盖与缺口','哪些表能支持哪些经营问题？','manual local lx','已选择的上传版本和已核验领星回执','工作表、字段、范围、日期、证据、题号、预期指标','关键项须在同一行满足。题目只要有一项指标即标为有指标，不能视作结论完整。'),
 entry(40,'运营时光机','经营变化是否与价格、投放和季节有关？','manual local lx','领星及上传报表，截图或未配对的记录单列','活动时间、日销量、月份、平均售价、广告归属、同类对照','同一来源的相邻等长期间才比较变化。动作前后按完整窗口核对，不凭重合时间推断因果。'),
 entry(41,'父子体与关联竞争','流量由哪些子体承接，哪些商品需要重点比对？','manual local','SIF 流量结构与竞争格局、卖家精灵关联流量','商品关系、来源、流量得分、同父样本、关联记录和搜索交集','先隔离本品和同父子体，交集仍需区分场景、互补品与替代品。得分不能替代访客。'),
 entry(42,'关键词与推荐专栏','哪些词跨平台可见，专栏流量是否集中？','manual local','反查词与推荐专栏报表','关键词、自然位、广告位、观察日期、专栏、占比分母','分别按来源去重，同一主体与日期口径才纵向对比。仅在同一专栏分母下比较。'),
 entry(38,'上传与核验','原始报表对应哪张固定表，哪些字段还要复核？','manual local report','亚马逊后台、卖家精灵、SIF 的文件和单列的内部资料','准入版本、SKU、实际表头、业务周期、清洗状态、批次、证据编号','注明来源后自动识别工作表和用途。识别不清时先补充下载位置。相同报表重叠期间只选一版。未识别的字段保留待核，分析结果按题号和批次追溯。'),
 entry(37,'推广关键词筛选','新接入的产品值得优先推广哪些词？','sif manual local','关键词库、竞品、标题、排名、商品档案','适用范围、标题匹配、周搜索量、集中度、CPA、直接预估回报率','按推广周对齐需求，以相关性和保本线初筛，结合竞争难度及趋势分级。缺利润仅列候选。','market_get_keyword_competition / market_assess_keyword_promotion / market_get_keyword_history / market_get_asin_keyword_signals'),
 entry(12,'样本月购买量下限','样本每月可确认的最低购买量是多少？','manual local','卖家精灵表格导入','月度快照、已确认子体、关系未确认的 ASIN、有效覆盖数','按查询 ASIN 去重，汇总过去一个月购买量档位下限。空白不计为零，跨月不累加。'),
 entry(24,'操作顺序','现在该做哪一步，谁负责？','local','内置流程','步骤、执行人、操作说明、关联页面','按步骤从接入到复盘。完成第 24 步后回到第 07 步重新诊断，流程图不跟踪实际进度。'),
 entry(6,'店铺授权','哪些连接可以用于商品同步和广告查询？','lx sp ads','手动验证','连接名称、授权结果、美国站卖家和广告账户','逐个核验连接。亚马逊卖家与广告权限分开判断，验证通过后还要单独同步商品。'),
 entry(6,'市场与素材','能否查询市场数据或抓取商品详情？','sif sprite apify','手动验证','SIF 连接结果、卖家精灵工具数量与剩余额度、Apify 账号、单次抓取状态','分别检查授权结果。Apify 抓取需另行确认，结果在其控制台查看。'),
 entry(7,'商品准入','哪些商品可以进入运营工作台？','lx sp manual','手动同步与选择','连接、店铺、站点、父子 ASIN、SKU、准入开关','按连接核实商品身份和变体关系。默认关闭，授权有效且人工开启后才纳入运营。'),
 entry(8,'基础资料','商品身份和规格是否齐全？','lx sp','手动同步','ASIN、SKU、标题、品牌、图片、变体、同步时间','以所选连接返回的同一商品为准。未返回字段标记待同步，保留上次有效资料。'),
 entry(8,'利润计算','当前 SKU 每件能赚多少，能承担多少推广费？','manual local','商品档案按 SKU 手填','产品采购价、头程费用、另计包装费、汇率、售价、竞品价格、佣金率、退货率、尾程配送费、推广花费、仓储费、其他费用、单件总成本、单件毛利润、利润率、保本售价、保本 ACOS','采购、头程与包装的人民币金额除以汇率，按售价计佣金与退货预留。毛利润扣除全部单件费用，利润率以售价为分母。保本 ACOS 用推广前利润除以售价。缺项暂不计算，不计入实际财务业绩。'),
 entry(8,'WOOT 利润试算','WOOT 结算收入能否覆盖成本？','manual local','人工估算','WOOT 售价、预计 WOOT 采购价、让利比例、WOOT 广告费率、WOOT 利润、WOOT 利润率','预计采购价减去采购、头程、包装、退货预留、其他费用、让利和广告费，再除以预计采购价得利润率。让利按正售价差计，广告按 WOOT 售价计。'),
 entry(8,'档案追溯','谁在何时更新了哪些资料或任务？','local report','读取历史','准入版本、SKU、清单、操作时间、报告、反馈及结果','按版本和 SKU 追溯，父体清单单独看。没有记录时，无法判断是否发生了系统外操作。'),
 entry(17,'关键词范围','哪些词适用于父体和指定子 ASIN？','manual local','人工维护','店铺、父 ASIN、关键词、子体分组、适用类型、指定及排除子体、归档状态','父体统一去重；依据通用、分组及指定规则计算各已准入子体适用词，排除优先。父体需求分析仍使用全库，子体排名仅用适用词。'),
 entry(18,'对标范围','哪些 ASIN 可以作为对照样本？','manual local','人工维护','父 ASIN、竞品 ASIN、自有商品、监控状态','逐项校验格式并去重，排除自有商品。暂停后退出诊断样本，恢复后重新纳入。'),
 entry(23,'竞品变化','哪些竞品降价或排名上升了？','sif local','手动更新','售价、类目、BSR、近月购买档位、评分、评论数、采集时间','与同一 ASIN 上一次有效记录比较。价格降低为降价，同类目 BSR 数字变小为上升。跳过失败和暂停项。','market_get_asin_profile'),
 entry(9,'生命周期与季节','所处阶段是新品、成长、成熟还是衰退？','lx sp sif report','诊断取数','最早销售记录、可售天数、近 12 个完整月销量、关键词需求、去年同期','核对上市时长和日均销量，排除缺货与促销影响。结合市场淡旺季识别趋势，单月回落不足以判衰退。','daily_sales · market_get_keyword_history'),
 entry(9,'经营状态与原因','最近的变化由市场、流量还是转化引起？','lx sp ads sif report','诊断取数','近 7 天、30 天及各自前期的销量、会话、转化率、成交价、广告及库存','先找逐日转折，再对照市场和竞品。对照组也下滑时查需求，自身独跌时核查流量、转化与可售状态。'),
 entry(9,'投入与突降预案','是否继续投入？什么情况下收缩或恢复？','report local manual','诊断与复核','单件贡献、库存覆盖、目标偏差、执行反馈、止损线与观察期','分别测算下滑、基准和热销情景。按商品目标写明触发条件、动作和恢复标准，成本缺失时仅给条件性建议。'),
 entry(25,'年度草案','哪些销量和市场证据支持全年目标与淡旺季分配？','lx sp sif report manual local','读取已保存的经营数据、上传表、适用关键词和登记竞品','销量基数、月度占比、同比、单件利润、竞品中位价','本品、同组竞品、关键词搜索按 60 / 25 / 15 加权，缺项后按剩余权重分配。同比要求同组连续两年，单项限制在 ±15%。报价仅作对照，样本不代表全市场。预览不写入，采用时重新核验。'),
 entry(25,'上年销量对照','本年各月的目标与上年同期相比如何？','manual local','按范围读取上年计划，缺失时可手填','上年已销量、上年12月、计划年月、ASIN、SKU','上年同期销量只取同一范围已填齐的月销量或手动补录值。上年12月列展示上年计划及已填实际，独立于本年合计。'),
 entry(25,'年度目标分解','如何分配到月和周，分解后总额是否一致？','manual local','人工设定','年度、计划范围、销量（件）、销售额与利润（USD）、利润率、固定值','按天数分配扣除固定值后的余额，跨月周分段。整件、整分核对全年合计，全局、店铺与 SKU 分开计算。'),
 entry(25,'实际完成度','本周、本月及全年目标完成了多少？','manual local','按周段录入','周段实际销量、销售额、利润和对应周期目标','完成度＝已填实际合计 ÷ 全期目标。利润率＝合计利润 ÷ 合计销售额。分母为零不计算，未填与实际零区分。'),
 entry(10,'阶段目标','指标离目标还差多少？','report manual local','报告与人工更新','指标、起始值、当前值、目标值、截止日','进度＝（当前值−起始值）÷（目标值−起始值），限制在 0–100%。支持降低类目标，任务完成数单独统计。'),
 entry(10,'任务验收','任务是否执行，结果能否验收？','report manual local','记录反馈与复盘','准入版本、SKU、任务、依据、优先级、截止日、验收条件、执行反馈','逐项对照验收条件与反馈。报告建议须核实执行记录，任务完成后仍需单独检查目标达成情况。'),
 entry(19,'运营节奏','何时维护参考价、报名活动、测试关键词和复盘？','local report manual lx sif sp','按 SKU 读取已存趋势与年度目标，预览后勾选排期','本品、竞品和搜索连续月序列，近 14 天报价、CPA、保本线、SKU 月目标、准备日、截止日、状态','北京时间。日均相对指数基准 100，≥115 旺季，≤85 淡季。按竞争和利润条件安排验证，平台参考价及活动资格需核验。准备日和截止日分开显示，截止日早于今天且未结束才计逾期。'),
 entry(20,'巡检任务清单','55 项巡检各需哪些字段，哪些数据仍需接入？','local','按已核对的接口和样本整理，浏览不取数','任务编号、分类、数据需求、现有或候选来源、接口获取能力、缺口、建议关联表','可直接读取和可计算均需核对商品范围。部分可获取时列出待接入字段，缺少核心读取路径时标注待接入数据。每项默认关闭。可选每小时整点或每天指定整点，按北京时间执行。未接入核心数据时仅保存频率。'),
 entry(20,'执行结果','定时任务是否执行成功，发现了什么异常？','local manual','定时或手动执行','巡检计划、触发方式、起止时间、状态、逾期节点、异常明细','运行超过 10 分钟未返回标记失败。成功运行仍可能发现逾期事项，执行状态与业务异常分别核对。'),
 entry(20,'数据请求','哪些取数请求失败或超时？','local','本地巡检','请求类型、发起时间、状态、错误信息','检查近 24 小时请求及更早仍超时的请求。普通请求超时阈值为 180 秒，亚马逊异步报表为 24 小时。'),
 entry(12,'全年表现','旺季是否带来持续增长？','lx sp report','诊断取数','最近 12 个完整月的销量、可售天数、销售额和同期基数','按月比较销量与可售日均销量，未结束月份单列。缺失月份留空，真实零销量保留为零。','daily_sales'),
 entry(11,'销量与转化','销量变化能否由流量和转化变化解释？','lx sp report','读取报告证据','销量、会话数、订单数、每单件数、销量及异常归因、转化能力','对照同一 SKU 和报告周期的销量与转化章节。缺少会话或订单时保留缺口。','msku_periods / amazon_sales_traffic'),
 entry(22,'会话变化','访问量下降了多少，变化发生在哪段时间？','lx sp local','读取报告证据','会话数、来源、商品范围、起止日期、前期会话数','限同一来源、同一范围、相邻等长周期。变化率＝（本期−前期）÷ 前期，前期为零时只看绝对变化。','conversion · amazon_sales_traffic'),
 entry(14,'关键词推广','哪些词值得继续投放或调整竞价？','sif lx ads report','诊断取数','市场点击与转化、预估 CPA、实际花费、归因订单、目标 CPA','市场估算仅作参考。按可归属的实际词级花费 ÷ 归因订单计算 CPA，缺少词级报表时不建议直接调价。','market_assess_keyword_promotion'),
 entry(21,'投放明细','问题出在活动、广告组还是搜索词？','lx ads report','诊断取数','SKU 归属、活动与广告组状态、搜索词、曝光、点击、订单、花费','逐层定位已启用对象，排除暂停或归档项。共享活动只计可归属部分，商品广告报表无法替代搜索词明细。','ad_campaigns · amazon_sp_ad_states'),
 entry(15,'利润与库存','盈利能否支持补货？','local report','读取经营报告','利润及投入回收、库存健康','核对补货周期和单件收益，结合库存风险评估投入。','报告第 13、14 项'),
 entry(16,'入库与追溯','哪些数据已入库，哪些被报告引用？','local report manual lx sif sp ads','查询历史记录与报告引用','原件、工作表、来源、数据类型、业务日期、采集与入库时间、证据 ID、报告版本与缺口','当前准入版本内区分 SKU 和子 ASIN 共享数据。日期筛选仅影响记录明细，原件分块不单计。引用可追溯不代表分析完整。','mcp_permanent_history · chatgpt_analysis_reports')
]

// Use the same question text, order and destination as the operating review.
const criteria={
 '父子体结构':['local manual lx sp','父 ASIN、已准入子 ASIN、SKU、定位、推广方式、目标、限制、起止日期、销量贡献、流量、单件贡献、可售库存','按同父体、同周期比较贡献。主推看销售贡献，利润款核对单件贡献，引流款核对流量。人工定位优先，证据不足待验证。','ai2_operating_context'],
 '市场趋势':['sif','核心词近 12 个月搜索量、月度峰谷及去年同期','固定词样本，结合环比和同比识别增长或萎缩。多期峰谷重复才支持季节性判断，单次峰值需排查促销。','market_get_keyword_history'],
 '市场容量':['sif manual','目标类目、去重竞品、月销量、样本覆盖范围、购买档位','同站点、同类商品逐月汇总可核实销量。只有档位时仅展示量级，样本覆盖不明时不能外推全市场。','market_get_asin_profile'],
 '市场竞争':['sif sp lx','本品 SKU 消费者美元报价、品牌、同类目 BSR、价格、评分、评论数、近月购买档位、卖家','本品和有效竞品按售价升序排列，同价并列，中位价仅含竞品。按已知品牌 ASIN 数统计品牌占比。有效售价至少 5 个时，若半数以上落在中位数上下 10% 内则提示价格集中。商品数量占比不代表销量份额。','market_get_asin_profile'],
 '市场份额':['lx sp sif manual','自身销量、同站点同期市场销量、竞品样本范围','市场份额＝自身销量 ÷ 同期市场总销量。分母仅含自身与样本竞品时标为样本份额，无可比总量时不计算。'],
 '产品差异化':['lx sp sif apify manual','自家和竞品的规格、材质、件数、卖点、使用场景及详情素材','按相同用途与规格逐项比较，区分独有功能和描述差异。详情素材需另行核实，缺项不视为竞品缺少该功能。'],
 '销量表现':['lx sp','每日销量、近 30 天和 90 天销量、日均销量、前期变化','以报告期末为截止日。优先合计同来源全周期逐日数据，缺日时仅采用同口径整期汇总，否则留空。领星店铺 ASIN 与 SKU 分开。','daily_sales / msku_periods / amazon_order_metrics / amazon_sales_traffic'],
 '流量结构':['lx sp sif','实际会话、自然与广告流量分、广告点击、观察日期','实际会话与 SIF 流量分分开比较。广告分占比只描述估算结构，不能用点击量抵扣会话或据此推算站外流量。','conversion · ops_get_asin_traffic_trend'],
 '转化能力':['lx sp sif','同周期订单、销量、会话、市场基准及其分母','订单转化率＝订单 ÷ 会话，件数转化率＝销量 ÷ 会话。只有分母、范围和周期一致才可对标，广告点击转化另算。','conversion'],
 '关键词表现':['manual sif','适用关键词、自然排名、SP 广告排名、观察日期','按同站点和同一 ASIN 分开核对自然与广告位。覆盖率＝有排名词数 ÷ 已有效观测词数，未查询不算未上榜。','market_get_asin_keyword_signals'],
 '广告表现':['lx ads','启用活动、花费、点击、归因订单、归因销售额、保本 ACOS','ACOS＝花费 ÷ 广告销售额。统一归因窗口，结合保本线和订单样本判断。零销售单列花费，不据此直接停投。','ad_campaigns · amazon_sp_advertised_product'],
 '价格竞争力':['lx sp sif','自家与竞品售价、优惠、件数、规格、采集日期','统一币种和规格，折算可比单价后与样本中位价比较。优惠未知时只比较标价，标价不能当成交价。','profile · market_get_asin_profile'],
 '盈利能力':['lx','店铺 ASIN 销售额、销量、毛利或净利润、广告花费','利润率＝利润 ÷ 销售额，单件利润＝利润 ÷ 销量。仅使用同周期已核验字段，毛利和净利润分别比较。','conversion · conversion_prior'],
 '评论与口碑':['sif apify manual','评分、评论数、新增评论、差评原文及采样时间','分别比较评分与评论规模。按真实评论归类差评原因并注明样本数，只有星级时无法判断具体痛点。','market_get_asin_profile'],
 'Listing质量':['sp lx apify manual','标题、图片、卖点、属性、A+、目标词及页面素材','逐项核对规格一致性、核心卖点与词义匹配。未取得图片或 A+ 时只评已核实部分，额外素材需人工提供。','profile'],
 '库存健康':['lx sp manual','可售、待发、在途、接收中、预留、不可售、近 7 天及 30 天销量、补货周期和安全天数','覆盖天数＝可售量 ÷ 日销。按低、中、高三种需求估算目标库存，未确认到货的库存不计入可售。缺失与零销量分开。','listing / amazon_inventory / amazon_order_metrics'],
 '历史运营表现':['local manual','操作对象、执行时间、反馈、前后指标、目标与观察期','仅复盘有执行记录的动作。比较前后等长周期，排查促销、断货和季节变化，无法排除干扰时不认定因果。','ai2_operating_context']
}

const review=questions.map(([title,question,,tab],index)=>{
 const [keys,fields,rule,tool]=criteria[title]
 const method=title==='关键词表现'?'手动更新 · SIF 近 7 天':tab===29?'所选 SKU 经营报告 · 17 问及相关章节':title==='市场竞争'?'竞品采集记录':title==='父子体结构'?'报告与人工定位':title==='历史运营表现'?'执行反馈与复盘':'诊断取数'
 return {...entry(tab,title,question,['市场竞争','关键词表现'].includes(title)?keys:keys+' report',method,fields,rule,tool),number:String(index+1).padStart(2,'0')}
})
export const catalog=[...pages,...review]

const style=`<style>
.ref{--edge:#dce6eb;overflow-wrap:anywhere;container-type:inline-size}
.ref h1{margin:0 0 4px}
.ref header{margin-bottom:16px}
.ref p{margin:0;color:var(--muted)}
.ref a{display:inline-flex;align-items:center;min-height:44px;color:#086b63;font-weight:600}
.ref a:hover{text-decoration:underline}
.ref form{display:grid;grid-template-columns:1fr 1fr 1.65fr auto auto;gap:14px;align-items:end;margin:0 0 18px;background:white;border:1px solid var(--edge);padding:16px 18px;border-radius:12px}
.ref label{display:grid;min-width:0;font-size:14px;color:#38556a;font-weight:600;gap:5px}
.ref :is(input,select){min-width:0;width:100%;max-width:100%;font-size:16px;font-weight:400;color:var(--ink);height:46px}
.ref button{min-height:46px;font-weight:600}
.ref .row{margin:0 0 10px;gap:4px 16px}
.ref .row h2{margin:0}
.ref .row span{font-size:14px;color:var(--muted);font-weight:400;margin-left:10px}
.ref table{width:100%;border-spacing:0;table-layout:fixed;text-align:left;background:white;border-radius:12px;border:1px solid var(--edge)}
.ref thead th{position:sticky;top:0;background:#e4eff2;color:#21465c;z-index:1}
.ref thead th:first-child{border-radius:11px 0 0}
.ref thead th:last-child{border-radius:0 11px 0 0}
.ref :is(td,th){padding:13px clamp(10px,1.1cqw,18px);vertical-align:top}
.ref tbody :is(td,th){border-top:1px solid #e1e9ed}
.ref tbody tr:hover,.ref tbody tr:focus-within{background:#f6fbfa}
.ref tbody th a{margin:-9px 0;gap:4px}
.ref tbody th a:after{content:'↗';font-size:13px}
.ref h3{color:#123c53;margin:0 0 4px;font-size:16px}
.ref small{display:block;margin-top:5px;font-weight:400}
.ref .tag{margin:0 4px 4px 0;padding:2px 7px;font-size:14px}
.ref details{border:none;padding:0;margin:0}
.ref summary{display:flex;align-items:center;min-height:44px;font-size:14px}
.ref summary:before{content:'＋';margin-right:3px}
.ref details[open] summary:before{content:'−'}
.ref code{font-size:13px;color:#335269}
.ref .empty{padding:38px 14px;text-align:center}
@container (max-width:930px){
 .ref form{grid-template-columns:1fr 1fr auto auto}
 .ref label{grid-column:span 2}
 .ref colgroup{display:none}
 .ref table,.ref tbody,.ref tr,.ref td,.ref tbody th{display:block}
 .ref table{border:0;background:none}
 .ref thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 .ref tr{padding:6px 16px 10px;background:white;border:1px solid var(--edge);border-radius:12px;margin-bottom:12px}
 .ref tbody th{display:flex;align-items:center;justify-content:space-between;gap:8px;border:0;padding:0;min-height:46px}
 .ref tbody th small{margin:0}
 .ref tbody td{display:grid;grid-template-columns:80px 1fr;gap:12px;padding:10px 0}
 .ref td:before{content:attr(data-label);font-size:14px;color:var(--muted)}
 .ref td small{display:inline}
 .ref details summary{margin:-4px 0}
}
@container (max-width:570px){
 .ref form{grid-template-columns:1fr auto;padding:12px;gap:10px}
 .ref label{grid-column:1/-1}
 .ref tbody td{display:block}
 .ref td:before{display:block;margin-bottom:4px}
 .ref .row span{display:block;margin:0}
 .ref header{gap:6px}
}
</style>`

export function dataReference(q,tabs,navTabs,e){
 const destinations=navTabs.filter(t=>t!==26)
 const page=q.get('page'),source=q.get('source'),query=(q.get('q')||'').trim().slice(0,100)
 const selected=destinations.find(t=>String(t)===page)
 const terms=query.toLowerCase().split(/\s+/)
 const rows=page==='review'?review:destinations.flatMap(t=>catalog.filter(r=>r.tab===t))
 const result=rows.filter(r=>{
  if(selected&&r.tab!==selected&&!(selected===9&&r.number))return false
  if(Object.hasOwn(sources,source)&&!r.keys.includes(source))return false
  const text=[tabs[r.tab],r.number&&tabs[9],r.number,r.title,r.question,r.fields,r.method,r.rule,r.tool,...r.keys.map(k=>sources[k])].join(' ').toLowerCase()
  return terms.every(term=>text.includes(term))
 })
 const option=(key,name,value)=>`<option value="${key}"${String(key)===value?' selected':''}>${e(name)}</option>`
 const labels=['使用页面','需要回答的问题','数据来源','需要获取的数据','判定标准']
 const cell=(i,content)=>`<td data-label="${labels[i]}"><div>${content}</div></td>`
 const render=r=>`<tr data-target="${r.tab}">
 <th scope="row"><a href="/workspace?tab=${r.tab}">${e(tabs[r.tab])}</a>${r.number?'<small>经营分析 · 第 '+r.number+' 问</small>':''}</th>
 ${cell(1,'<h3>'+e(r.title)+'</h3>'+e(r.question))}
 ${cell(2,r.keys.map(k=>'<span class="tag">'+sources[k]+'</span>').join('')+'<small>'+e(r.method)+'</small>')}
 ${cell(3,e(r.fields)+(r.tool?'<details><summary>查看接口与数据集</summary><code>'+e(r.tool)+'</code></details>':''))}
 ${cell(4,e(r.rule))}</tr>`
 return style+`<div class="ref" data-page="P21">
 <header><div><h1>数据对照表</h1><p>点击页面名称可前往对应功能。查看和筛选本表不消耗取数额度。</p></div>
 <a href="/workspace?tab=26&amp;page=review">经营分析 ${review.length} 问 →</a></header>
 <form action="/workspace" method="get">
 <input type="hidden" name="tab" value="26">
 <label>使用页面<select name="page"><option value="">全部页面</option>${option('review','仅经营分析 '+review.length+' 问',page)}${destinations.map(t=>option(t,tabs[t],page)).join('')}</select></label>
 <label>数据来源<select name="source"><option value="">全部来源</option>${Object.entries(sources).map(([key,name])=>option(key,name,source)).join('')}</select></label>
 <label>搜索<input type="search" name="q" value="${e(query)}" maxlength="100" placeholder="问题、指标或接口名称"></label>
 <button>筛选</button><a href="/workspace?tab=26">重置</a>
 </form>
 <div class="row"><h2>对照明细<span>${new Set(result.map(r=>r.tab)).size} 个页面 · ${result.length} 项</span></h2>
 <small>领星与亚马逊按商品连接选用。诊断页展示已归档报告，实际取数以证据为准。</small></div>
 ${result.length?`<table aria-label="页面数据与判定标准"><colgroup>${[15,21,17,20,27].map(w=>'<col style="width:'+w+'%">').join('')}</colgroup>
 <thead><tr>${labels.map(label=>'<th scope="col">'+label+'</th>').join('')}</tr></thead>
 <tbody>${result.map(render).join('')}</tbody></table>`:'<section class="empty"><h2>没有符合条件的对照项</h2><p>请更换关键词或放宽筛选范围。</p><a href="/workspace?tab=26">查看全部对照项</a></section>'}
 </div>`
}
