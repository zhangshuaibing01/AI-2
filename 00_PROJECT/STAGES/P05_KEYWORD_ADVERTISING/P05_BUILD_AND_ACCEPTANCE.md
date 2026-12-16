# P05 关键词与广告 建设与验收记录

状态：**P05 全阶段已完成代码、迁移（0014，24 张表）、自动化端到端测试、本地构建、截图验收与文档归档；生产 D1 迁移、Worker 部署与线上冒烟记录见 [P05_DEPLOY_RUN.txt](P05_DEPLOY_RUN.txt)。**

对应唯一业务规范：[keyword-ad-spec.md](keyword-ad-spec.md) V2.1。P05 以合理运营成本取得和维持有商业价值的自然排名，兼顾销量与利润，不单追求低 ACOS；所有 AI 输出为候选/解释，需人工确认，不自动修改 Amazon 广告或外部数据。

## 一、完成范围

1. **关键词与广告概况 + 推广监控 W05–W09**
   - `/products/keywords-ads?...` 主页面默认“推广监控”，包含产品 scope（店铺/站点/ASIN/SKU）与周期模式（自定义/7 天/30 天）。
   - 汇总指标、数据覆盖与接口缺口、自然/广告排名、广告活动/广告组/投放对象/位置/搜索词/操作时间线。
   - 广告结构严格分层：`活动→广告组→投放对象→日指标`，位置报表按实际位置粒度、搜索词独立粒度；活动指标不复制到全部活动。
2. **关键词库 W10–W14**
   - 关键词新增/编辑（目标自然排名、目标广告排名、价值/推广状态、标签、来源、备注），同请求与跨请求重复均拒绝。
   - 目标类改动生成候选计划 `pending_review`，审核前不直接覆盖生效目标；W24 审核通过后才更新关键词目标。
   - 批量预览（W11）与确认应用，逐词展示旧值→新值；暂停/移除保留历史。
   - 关键词详情抽屉：概览、排名趋势、位置、操作历史、编辑。
3. **AI 关键词挖掘 W12**
   - 基于当前词库、周期投放数据和补充挖掘条件/候选池生成结构化挖掘报告与候选关键词。
   - 候选标注“AI 扩展（非真实搜索数据）”，需人工勾选加入词库、继续核实或忽略；批量加入时跳过词库已有词，记录来源与报告 ID；模型失败与坏结构均记录调用审计且不生成占位报告。
4. **AI 推广综合分析与判断 W04/W03/W05**
   - 六视图结构化报告（推广总览与目标、自然/广告排名诊断、广告效率与结构、搜索词与位置、风险机会、数据与知识缺口），预测独立标注为“预测，非事实”。
   - 发起前校验真实数据与已验证模型；仅允许已验证模型，P05 不存储 API Key；失败写入 `kw_ai_runs`（含耗时、错误、输入摘要），不生成占位报告。
   - 报告历史、模型调用审计、幂等创建 09 人工分析任务。
5. **广告结构 W15–W17**
   - 活动、广告组、投放对象、组内产品、广告日指标、位置报表、搜索词报表、操作时间线录入与查看；排名观察 `rank_add`/`bsr_add`、产品销售 `product_sales_add`，支持关联活动与未归因行，保留 `ad_attribution`。
   - 广告数据录入抽屉统一承载活动/广告组/投放对象/指标/位置/搜索词/操作。
6. **搜索词分析 W18–W19**
   - 搜索词转为词库关键词、转观察、标记否定候选；高转化搜索词与低效流量搜索词进入事项扫描。
7. **待优化事项 W20/W21**
   - `item_scan` 基于真实数据生成 `rank_deviation`、`high_conversion_search_term`、`low_effort_traffic` 等事项；支持新增人工事项、状态更新、生成 09 人工任务、转 W22 推广候选、AI 诊断（W20）并保存结构化解释/其他解释/风险/候选方向。
8. **统一推广计划向导 W22–W25**
   - 六步向导：1 基础与范围、2 数据与知识依据、3 AI 方案分析（多情景，标注预测/非事实）、4 方案选择与事项构建（目标/预算/出价/位置/匹配/09 任务/监控）、5 提交审核、6 达标维持与效果复核。
   - 基于生效版本生成新版本（保留 `base_plan_id`），提交生成 `pending_review` 事项；驳回必须填写意见；审核通过后旧版本 `archived`、新版本 `active`，同步更新关键词目标、建立 `kw_plan_task_links` 与 `effect_review` 事项。
   - 重复审核拒绝；W25 效果复核写入 `kw_effect_reviews`，知识状态为 `pending_kb_review`（P10 未接入，不伪造知识条目）。
9. **跨页联动与安全边界**
   - 与 P03 方案版本、P09 人工任务、P08 实际操作复核、P04 市场数据保持 scope 隔离（owner/connection/客户/店铺/站点/ASIN/SKU）。
   - 真实外部写操作（改价、改广告、报名活动等）不自动执行；P10 知识库未接入时明确显示“P10 未接入”。
   - 领星 Listing 等外部接口未接入字段明确列为数据缺口，不伪造。

## 二、数据模型与迁移

新增迁移：`migrations/0014_p05_keyword_ads.sql`（24 张表 + 索引，测试加载两次验证幂等）：

- 范围与词库：`kw_scope_versions`、`kw_keywords`、`kw_keyword_history`
- 排名与产品：`kw_rank_observations`、`kw_bsr_observations`、`kw_product_daily`
- 广告结构：`kw_campaigns`、`kw_ad_groups`、`kw_ad_group_products`、`kw_ad_targets`、`kw_ad_daily_metrics`、`kw_ad_placements`、`kw_ad_search_terms`、`kw_operations`
- 事项：`kw_optimization_items`、`kw_item_events`
- AI：`kw_ai_reports`、`kw_ai_runs`、`kw_ai_candidates`
- 推广计划与复核：`kw_promo_plans`、`kw_promo_plan_items`、`kw_promo_plan_reviews`、`kw_plan_task_links`、`kw_effect_reviews`

## 三、页面与入口

- 主路由：`/products/keywords-ads?store=&asin=&sku=&period_mode=&ps=&pe=&tab=`。
- 主区域页签：`monitor`（默认 W05–W09）、`library`（W10–W14）、`structure`（W15–W17，子页签 `struct=campaigns|groups|targets|placements|operations|coverage`）、`terms`（W18–W19）。
- 抽屉参数：`m5_panel=keyword|library|add_kw|bulk|ad_data|campaign|ad_group|target|search_term|items|item|analysis|mining|plans|plan`（以及 `ktab/atab/step/id/mid/aid` 等）。
- 统一 POST 入口：`/products/keywords-ads`，由 `handleP05Action` 按 `action` 分发；未登录与跨 scope 请求按既有鉴权与 owner/scope SQL 拒绝。

## 四、自动化测试与构建

- 测试文件：`test/foundation.test.mjs`，加载迁移 0001–0014（0014 加载两次验证幂等）。
- P05 端到端覆盖：
  - 未选择产品占位提示；选中产品后主页面、关键词库、广告结构、搜索词入口渲染。
  - W10/W11/W13/W14：关键词重复拒绝（请求内与跨请求）、新增、属性编辑、目标候选 `pending_review` 不直接覆盖目标、W24 通过后更新目标、W11 批量预览与确认应用。
  - 广告数据：排名观察（关联/未归因）、BSR、产品销售、活动、广告组、组内产品、投放对象、活动/投放日指标、位置报表、搜索词、操作时间线。
  - 搜索词动作：转词库、转观察、否定候选。
  - 事项：`item_scan` 生成排名偏离/高转化搜索词/低效流量事项，状态更新、人工新增。
  - 全部主要抽屉 GET 渲染：新增关键词、批量管理（含 W11 预览）、关键词详情概览/趋势/位置/操作/编辑、广告数据、活动、广告组、投放对象、搜索词、事项列表/详情、方案列表。
  - AI mock（与 P04 共用 `ep-test-endpoint` / `fixture-ark-key`）：无效模型报错；W04/W03/W05 成功保存 `promotion_analysis` 报告并创建 09 任务、六视图渲染、历史与审计、`analysis_task` 幂等；上游 500 与坏 JSON 失败审计且不生成报告；W12 挖掘保存报告与候选、批量 add 跳过已有词并对新候选生效、verify/ignore；W20 事项 AI 诊断保存 `ai_explanation`；W22–W25 全流程（新建 v2、数据与知识校验、AI 两情景、方案选择、8 项构建含旧值→新值 `5 → 8`、`30 → 150`、提交生成 `pending_review`、驳回意见必填、通过后旧版 archived/新版 active、关键词目标更新、`kw_plan_task_links` ≥7、生成 `effect_review`、重复审核报错）、步骤 6 达标维持与 W25 `review_add` 保存 `kw_effect_reviews`（`pending_kb_review`）及页面展示。
  - 最终页面检查：关键词库含 AI 采纳词 `earbuds case`，方案列表含 v2 名称。
- 执行结果：
  - `npm test`：pass 1 / fail 0。
  - `npm run build`：通过；`dist/` 包含全部 P05 模块（`keywords.mjs`、`keywords_ui.mjs`、`keywords_view.mjs`、`keywords_core.mjs`、`keywords_ai.mjs`、`keywords_plan.mjs`、`keywords_actions*.mjs`、`keywords_overlays_*.mjs`）与 `worker.mjs`。
  - `scripts/build.mjs`、`scripts/deploy.mjs` 已接入全部 P05 模块。

## 五、截图验收（本地种子数据 + 模拟模型响应）

截图目录：`00_PROJECT/STAGES/P05_KEYWORD_ADVERTISING/screenshots/`（18 张 PNG，1440×1000 桌面主视图/390×1400 移动端/抽屉）。

- 主页面：`p05-overview-1440.png`、`p05-overview-390.png`、`p05-library-workspace.png`、`p05-monitor.png`、`p05-structure.png`、`p05-structure-groups.png`、`p05-terms.png`
- AI 报告与历史：`p05-w03-analysis.png`、`p05-w05-history.png`、`p05-w12-mining.png`
- 详情与录入：`p05-w06-keyword.png`、`p05-ad-data.png`、`p05-w19-search-term.png`、`p05-w20-item.png`、`p05-w21-items.png`
- 推广计划向导：`p05-w22-plan-step3.png`、`p05-w22-plan-step5.png`、`p05-w22-plan-step6.png`

说明：截图使用本地临时内存数据库与模拟领星/方舟响应灌入种子数据，截图中的“AI 测试报告”及种子 ID 仅为验收演示，不是生产数据。

## 六、边界与后续

- 外部关键词排名/广告后台/领星 Listing 等数据接口未全部接入的部分，页面明确列数据缺口，以实际录入或后续接口验证为准。
- 所有 AI 分析与建议均为辅助判断，采用前需人工核实；模型调用复用“AI 与集成”中已验证模型（用户已购火山方舟接入点 `ep-20261216113103-t8shw` 如验证通过会出现在已验证模型下拉中），P05 不保存 API Key。
- P10 知识库未接入：效果复核保持 `pending_kb_review`，不伪造知识版本。