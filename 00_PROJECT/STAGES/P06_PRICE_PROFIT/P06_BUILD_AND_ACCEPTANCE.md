# P06 价格与利润 建设与验收记录

状态：**P06 全阶段已完成代码、迁移（0015，16 张表）、自动化端到端测试、本地构建、截图验收与文档归档；生产 D1 迁移、Worker 部署与线上冒烟记录见 [P06_DEPLOY_RUN.txt](P06_DEPLOY_RUN.txt)。**

对应唯一业务规范：[price-profit-spec.md](price-profit-spec.md) V1.3。P06 以合理售价、广告投入、销量、排名、活动及整体贡献利润组合为目标；利润/成本与广告数据均区分来源、口径和版本，所有 AI 输出为候选/解释，需人工确认，不自动修改 Amazon 售价、活动或广告。

## 一、完成范围

1. **01 价格与利润概况**
   - `/products/price-profit?...` 产品 scope（店铺/美国站 `ATVPDKIKX0DER`/ASIN/SKU）与周期模式（UTC 按月/自定义日期，含对比期）。
   - 展示自身实际售价、竞品有效同口径均价/区间/覆盖/偏差、净收入 R、非广告成本 C、广告费 A、广告后贡献/单件贡献/贡献率、ERP 独立口径，以及参考价/计划价/活动价。
   - 主页面页签覆盖 01–09：`overview|competition|reference|profit|ads|calc|alerts|plans`。
2. **02 AI 价格竞争力与利润判断 W03 / W04**
   - 七视图结构化报告（综合判断、价格竞争、利润分析、广告收益、活动影响、优化建议、数据及知识），预测独立标注“预测，非事实”。
   - 复用“AI 与集成”已验证模型（`makeP03ModelCaller`），不保存 API Key；发起前校验真实数据与有效模型；失败/无效结构写入 `pp_ai_runs` 审计且不生成占位报告。
   - 报告历史、调用审计、幂等创建 09 人工分析任务。
3. **03 价格竞争分析 W05–W07**
   - 竞品价格筛选（同口径/有效样本/覆盖/排除原因），自身不计入竞品均价；样本缺失或口径不一致不纳入。
   - 自身与竞品对比、竞品详情（观察历史、可信度、较自身偏差）。
4. **04 参考价与活动 W11–W13**
   - 价格类型覆盖 11 种（实际、划线、参考、计划、活动等）与口径 `caliber`，新增价格记录保存历史并归档旧版本。
   - 活动资格检查按用户填写的规则价/成本/库存项判断 `eligible/ineligible/needs_review`，不预设统一天数或折扣比例。
   - 参考价维护计划（可关联 P03 方案 `p03_plan_id`），保留证据/资格/维护/影响四个子页签。
5. **05 利润分析 W09 / W14 / W15 / W16**
   - 经营日报按日记录售价、销量、订单、流量、优惠、退款、采购成本、履约、佣金、其他、额外成本、广告花费/归因订单/点击/曝光、操作备注等。
   - 计算口径：`R = 售价×销量 − 优惠 − 退款`；`C = 采购 + 履约 + 佣金 + 其他 + 额外`（不含广告）；广告费 A 单独列示；贡献 = R − C − A；贡献率 = 贡献 / R；单件贡献 = 贡献 / 实际销量；每单贡献 = 贡献 / 订单；ERP 利润独立展示不混算。
   - 当日详情 W09 显示综合订单广告成本、单件广告成本、预计 CPA/点击/归因订单、广告前贡献、贡献率、每单贡献。
   - 成本版本草稿不生效，明确生效版本；缺失成本标记数据不足，不以零成本冒充。
6. **06 广告投入与收益 W17–W18**
   - 汇总广告花费、广告归因订单、CPA、综合订单广告成本、单件广告成本、CPC、CTR、CVR、预计 CPA/点击/归因订单。
   - W18 广告边际收益：比较边际 CPA、每单贡献、平衡 CPC，以及追加花费情景下追加利润/亏损，明确假设与预测属性。
7. **07 定价测算 W19–W21**
   - 正向测算：单位贡献 `u = P(1−f)−c−a`，周期贡献 `Q×u−F`；固定花费模式 `b = P(1−f)−c`，周期贡献 `Q×b−A−F`；平衡价 `(c+a+F/Q)/(1−f)`；目标利润率价 `(c+a+F/Q)/(1−f−m)`；最大单件广告 `P(1−f−m)−c−F/Q`。
   - 反向测算：`Q = ceil((T+F)/u)`（或固定预算模式 `ceil((T+A+F)/b)`）；原销量为 0 时不计算增长率百分比；不可行方案明确拒绝并说明。
   - 情景测算（2–4 候选）、保存结果与结果详情抽屉。
8. **08 价格与利润预警 W22 / W23**
   - `scanAlerts` 基于真实数据扫描价格偏差、促销价异常、成本/利润/广告/效果复核等预警；支持全部预警列表、预警详情（触发规则、数据可信度/证据、P10 知识库未接入提示）。
   - 支持继续观察、重新测算、创建 09 专项任务（幂等）、生成调整方案（价格计划，回到六步向导）、记录处理结果并关闭；保留 `pp_alert_events` 事件轨迹。
9. **09 新建价格计划 W24–W27 六步向导**
   - 六步：1 基础与范围、2 数据与知识依据、3 AI 方案分析（2–4 候选情景，预测标注）、4 方案选择/影响分析、5 多方案比较、6 提交审核/方案审核/执行与效果复核。
   - 批准时归档旧生效版本、同步 `planned` 价格记录、幂等创建 09 人工任务与 `pp_price_plan_task_links`、在 `impact_json.internal_sync` 记录内部同步结果；`external_execute` 明确拒绝并提示未授予外部改价/活动/广告写入权限。
   - 支持新版本生成（保留历史版本/旧任务/旧历史），驳回必须填写意见；W27 效果复核保存 `pp_execution_reviews`，知识状态保持 `pending_kb_review`（P10 未接入，不伪造知识）。
10. **跨页联动与安全边界**
    - 与 P03 方案、P04 市场/竞品、P05 广告数据、09 人工任务、P08 操作与复核保持 scope 隔离（owner/connection/客户/店铺/站点/ASIN/SKU）。
    - 所有 AI 分析与建议为辅助判断，需人工核实；外部改价/改活动/改广告不自动执行。

## 二、数据模型与迁移

新增迁移：`migrations/0015_p06_price_profit.sql`（16 张表 + 索引，测试加载两次验证幂等）：

- 价格与经营：`pp_price_records`、`pp_price_history`、`pp_business_daily`、`pp_cost_versions`
- 活动与参考价：`pp_promo_activities`、`pp_ref_price_plans`
- 测算与计划：`pp_price_simulations`、`pp_price_plans`、`pp_price_plan_items`、`pp_price_plan_reviews`、`pp_price_plan_task_links`
- AI 与预警复核：`pp_ai_reports`、`pp_ai_runs`、`pp_alerts`、`pp_alert_events`、`pp_execution_reviews`

## 三、页面与入口

- 主路由：`/products/price-profit?store=&asin=&sku=&period_mode=&ps=&pe=&ptab=`。
- 主区域页签：`overview`（默认 01/02）、`competition`（W07）、`reference`（子页签 `rtab=evidence|eligibility|maintenance|impact`）、`profit`（子页签 `ftab=income|cost|caliber|history`）、`ads`、`calc`、`alerts`、`plans`。
- 抽屉参数：`p6_panel=metric|analysis|competitors|competitor|day|daily|cost|activity|ref_plan|price_types|calc_result|alert|plan`（及 `aid/atab/vtab/id/date/sid/pid/step/model` 等）。
- 统一 POST 入口：`/products/price-profit`，由 `handleP06Action` 按 `action` 分发；未登录与跨 scope 请求按既有鉴权与 owner/scope SQL 拒绝。
- 模块：`src/price.mjs`、`price_core.mjs`、`price_ai.mjs`、`price_actions.mjs`、`price_views.mjs`、`price_overlays.mjs`；已接入 `src/worker.mjs`、`scripts/build.mjs`、`scripts/deploy.mjs`、`scripts/smoke.mjs`。

## 四、自动化测试与构建

- 测试文件：`test/foundation.test.mjs`，加载迁移 0001–0015（0015 加载两次验证幂等）。
- P06 端到端覆盖：
  - 成本草稿不生效、明确生效版本；价格记录版本归档与历史；价格口径与竞品同口径筛选（有效样本 2/4、均价 28、偏差 −28.57%、BuyBox/缺失样本排除）。
  - 经营日报与 ERP 独立口径；两日合计 R=350 / C=166 / A=80 / 贡献 104 / 贡献率 29.71% / 单件贡献 5.78 / 每单贡献 4.95 / ERP 115；W09 当日广告与贡献指标。
  - 活动资格通过/不通过/待核实；参考价维护计划与参考价生效。
  - 正向/反向/情景测算：u=12.25 周期贡献 225；反向 requiredUnits=10、固定预算 12、不可行方案及原销量 0 百分比不可算。
  - W18 广告边际：CPA 10、每广告订单贡献 3、平衡 CPC 1.56、追加利润 80/15。
  - AI 七视图成功保存报告与幂等创建 09 任务；上游失败/坏 JSON 写调用审计且不生成占位报告。
  - 计划 v1 驳回、v2 批准内部同步（planned 价 22、任务链接 ≥7）、v3 批准后 v2 归档并保留历史/旧任务/旧历史、外部执行拒绝、效果复核保存且 `pending_kb_review`。
  - 预警扫描、详情、观察、重算、专项任务幂等、生成调整方案、处理关闭；scope 隔离与跨产品 archive 拒绝。
- 执行结果：
  - `npm test`：pass 1 / fail 0。
  - `npm run build`：通过；`dist/` 包含全部 P06 模块与 `worker.mjs`。
  - `scripts/build.mjs`、`scripts/deploy.mjs`、`scripts/smoke.mjs` 已接入 P06。

## 五、截图验收（本地种子数据 + 模拟模型响应）

截图目录：`00_PROJECT/STAGES/P06_PRICE_PROFIT/screenshots/`（22 张 PNG，桌面 1440 宽/移动 390 宽/抽屉）。

- 主页面：`p06-overview-1440.png`、`p06-overview-390.png`、`p06-competition-1440.png`、`p06-reference-1440.png`、`p06-activities-1440.png`、`p06-profit-1440.png`、`p06-ads-1440.png`、`p06-calc-1440.png`、`p06-alerts-1440.png`、`p06-plans-1440.png`
- 概况与 AI 七视图：`p06-w02-metric-1440.png`、`p06-w03-analysis-1440.png`、`p06-w03-recommendations-1440.png`
- 竞品与数据维护：`p06-w05-competitors-1440.png`、`p06-w06-competitor-1440.png`、`p06-w12-activity-1440.png`、`p06-w15-cost-1440.png`、`p06-w19-calc-1440.png`、`p06-w22-alert-1440.png`
- 价格计划向导：`p06-plan-step3-1440.png`、`p06-plan-step4-1440.png`、`p06-plan-step6-1440.png`

说明：截图使用本地临时内存数据库与模拟领星/方舟响应灌入种子数据，截图中的“AI 测试”报告与种子 ID 仅为验收演示，不是生产数据。

## 六、边界与后续

- 真实成本/费用/库存字段如未从领星接口验证接入，页面明确列为数据缺口，以实际录入或后续接口验证为准；成本缺失不以 0 冒充。
- 所有 AI 分析与建议均为辅助判断，采用前需人工核实；模型调用复用“AI 与集成”中已验证模型，P06 不保存 API Key。
- P10 知识库未接入：效果复核保持 `pending_kb_review`，不伪造知识版本。
- 外部改价/活动报名/广告写入未获授权：`external_execute` 明确拒绝，仅在系统内部同步计划与任务。