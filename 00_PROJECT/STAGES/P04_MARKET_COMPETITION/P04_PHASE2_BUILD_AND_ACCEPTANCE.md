# P04 市场与竞品 第二次交付建设与验收记录

状态：**第二次交付（AI 市场分析与重分析、AI 发现竞品、竞品关键词/Listing/评论/运营节奏深度分析与预测、市场预警与趋势节点 AI 分析）已完成代码、迁移、自动化测试、本地截图验收与文档归档；生产 D1 迁移与 Worker 部署结果见本文件第七节。**

对应唯一业务规范：[market-spec.md](market-spec.md) V1.3（尤其第 10–14 节）。第一次交付（W01–W03、W06、W08、W09 基础视图、W10–W13、W14/W15 真实节点、W16/W17 基础预警、W18 入口）见 [第一次建设与验收记录](P04_PHASE1_BUILD_AND_ACCEPTANCE.md)，已上线。

## 一、第二次完成范围

1. **AI 市场分析与判断 W04/W05**
   - 抽屉三页签：`1 六视图 W04`、`2 报告历史`、`3 发起/重新分析 W05`。
   - 六视图结构化报告：1 市场判断、2 竞争格局判断、3 风险与机会、4 对自身的影响、5 运营建议、6 数据与知识；另含 `forecasts` 情景预测（独立黄色区块，标题“AI 预测（情景推演，非事实）”）。
   - W05 发起前展示本次将使用的真实数据（范围版本/竞品样本/观测条数/估算条数/人工观察/预警/生效目标与方案/已核实规则/外部接口缺口）；必须先建立 W01 且有真实竞品与观测/事件/预警数据，否则阻止；只能选择已验证模型（不传模型时使用已验证列表首个模型，传入未验证模型拒绝）。
   - 成功保存结构化报告并写入调用审计；失败记录 `market_ai_runs`（status=error、错误、耗时、输入摘要），**不生成占位报告**；模型返回结构校验失败同样记录失败。
   - 可选勾选创建/不创建 09 人工分析任务（`tasks` + `task_events`，幂等）；报告卡片可再次创建任务且不重复。
   - 报告历史展示成功/失败状态、模型/提供方、周期、生成时间、范围版本、摘要；模型调用审计展示成功/失败、耗时。
   - 过期校验：范围版本变化或报告周期与当前查询周期不一致时显示“报告已过期/不一致，请重新分析”，保留历史报告可重分析。
   - 六视图操作包含“生成计划调整建议 W18（进入 P03）”，复用 P03 候选重规划入口，不自动修改生效方案。
2. **AI 发现竞品 W07**
   - 依据当前市场范围（类目、关键词、价格带）与补充发现条件、可选人工提供候选池生成搜索方向与候选竞品；提示词要求不得声称实时访问 Amazon，未核实字段留空并列缺口。
   - 候选保存至 `market_discovery_candidates`（candidate 状态），**未确认候选不改变市场需求样本、不写入竞品关联、不生成范围版本**；批次报告与历史批次可追溯。
   - 候选表格支持勾选后执行：① 进一步核实（可修正 10 位 ASIN/标题，仅置 verified，仍不进入样本）；② 确认纳入竞品监控（检查有效 ASIN、自身/父子 ASIN、重复有效关联；写入 `market_competitors`，source=`ai_discovery`，identity_verified=0，写竞品历史，生成范围版本快照，同步预警，候选置 added 并记录 competitor_id）；③ 忽略（ignored，不进入样本）。
   - 支持为发现批次创建 09 候选核实任务；模型失败记录审计。
3. **竞品关键词 / Listing / 评论深度分析**
   - 外部关键词/亚马逊 Listing/评论接口尚未验证接入；提供人工核实录入并保存来源、日期、性质与备注：
     - 关键词观察：关键词、自然排名/广告排名至少一项（未知留空、不填 0）、观察日期、实际/估算、来源、来源引用、备注；排名须为正整数。
     - Listing 快照：标题（必填）、五点描述逐行、规格、主图 URL（http/https 或空）、观察日期、来源与引用。
     - 真实评论摘录：评分 1–5、正文、标题、日期、来源、是否已验证购买、授权/允许记录说明；**必须勾选“确认评论真实来源且已获授权/允许记录”**，否则拒绝；没有真实 Listing/评论时 AI 深度分析被阻止，不生成虚构痛点。
   - 深度分析类型：`competitor_keywords`、`competitor_listing`、`competitor_rhythm`；无对应真实数据时阻止并记录说明；成功后保存统一深度报告（综合判断/已知事实/关键词结构/Listing 差异/评论主题/评论痛点/机会/运营节奏解释/分析发现/待验证假设/其他解释/影响/建议/数据缺口/证据/情景预测）。
   - 预置提示词强制区分事实、假设、其他解释与预测；广告花费、预算、ACOS、点击、转化等未提供时必须列为缺口，不得编造。
4. **运营节奏 AI 解释与预测**
   - 基于真实价格/销量/BSR/评分/评论观察节点、人工观察事件（确认活动与促销迹象分离、已知起止日期）与预警，输出运营节奏解释、可能策略假设、其他解释、影响、建议与情景预测；模型报告与历史链接保留在竞品“运营节奏”页签。
5. **市场预警 AI 分析 W16**
   - 预警详情增加“AI 预警分析（W16）”：基于预警事实、证据、周期、来源与关联竞品上下文生成分析；区分事实/假设/预测，预测独立区块展示；报告绑定 alert_id，可重生成保留历史；同步在竞品“观察与预警”页签列出 AI 报告并可跳转。
6. **趋势节点 AI 分析与预测 W15**
   - 真实观察节点详情保留原值→当前值、来源与性质、同期其他指标（±7 天）、活动事实/迹象、关联预警；新增“AI 趋势节点分析与预测（W15）”表单与报告展示、历史链接；支持无单个节点时的当前周期“监控样本市场需求”节点 AI 分析（记录周期，node_obs_id 为空）。预测与历史事实分层展示，不补造连续曲线。
7. **模型与安全边界**
   - 所有分析复用已有已验证模型与统一模型调用器 `makeP03ModelCaller` / `ark.cn-beijing.volces.com/api/v3/responses`；P04 不自行存储 API Key。
   - 用户在“AI 与集成”完成模型连接验证后，在 P04 各 AI 表单下拉选择已验证模型即可；用户已购模型（火山方舟接入点 `ep-20261216113103-t8shw`）如已在 P11/AI 与集成验证通过，会在下拉中显示为“火山方舟 / ep-20261216113103-t8shw”。
   - P10 知识库未接入：报告明确 `knowledge_status`，只允许使用已核实人工规则，不编造知识 ID/版本。
   - 所有 AI 建议均需人工确认，不自动调价、不自动报名活动、不自动修改 P03 生效方案、不执行外部写入。
   - 跨授权 scope 的读取/写入继续按 owner/connection/客户/店铺/站点/ASIN/SKU 范围隔离。

## 二、数据模型与迁移

新增迁移：`migrations/0013_p04_phase2_ai.sql`（6 张表 + 索引，可重复执行，测试加载两次验证幂等）。

- `market_ai_reports`：统一 AI 报告（report_type、competitor_id、alert_id、node_obs_id、task_id、scope_id/version、period_start/end、question、status、provider、model_id、model_parameter_json、input_json、report_json、evidence_json、data_gaps_json、knowledge_json、error、created_at/updated_at），带 owner/connection/客户/店铺/站点/self_asin/self_sku 范围列。
- `market_ai_runs`：模型调用审计（report_type、report_id、provider、model_id、status、error、prompt_summary、input_json、output_json、latency_ms、created_at）。
- `market_discovery_candidates`：W07 批次候选（report_id、asin/title/brand/image_url/category_name/category_id/price/price_currency/rating/reviews/bsr/match_reason/recommended_category/data_gap/source、candidate_status: candidate/verified/added/ignored、competitor_id、note）。
- `market_keyword_observations`：竞品关键词观察（keyword、natural_rank、ad_rank、observed_at、nature、source、source_ref、note）。
- `market_listing_snapshots`：人工核实 Listing 快照（title、bullets_json、specs、image_url、observed_at、source、source_ref、note）。
- `market_review_records`：真实评论摘录（review_ref、rating 1–5、review_title、review_body、review_date、verified_purchase、source、source_ref、authorization_note）。

## 三、页面与入口

- 主页面 `/products/market?...`：顶部增加“AI 市场分析 W04”“AI 发现竞品 W07”入口；02 区块展示最近市场分析摘要、六视图入口、W05 重分析、W18 P03 链接；趋势区块增加 W15 AI 入口与最近 `trend_node`/`competitor_rhythm` 报告摘要及分层预测；页脚更新第二次交付说明。
- 抽屉参数：
  - `m4_panel=analysis&atab=summary|history|config&aid=...`（W04/W05）
  - `m4_panel=discovery&did=...`（W07 批次历史与候选处理）
  - `m4_panel=competitor&id=...&ctab=keywords|listing|rhythm|alerts&aid=...`（W09 深度分析及报告）
  - `m4_panel=alert&aid=...&raid=...`（W16 预警 AI 分析）
  - `m4_panel=trend_node&node_obs=...&ps=...&pe=...&aid=...`（W15 趋势节点 AI 分析）
- 新增 POST 动作（统一走 `/products/market`）：`analysis_run`、`analysis_task`、`report_task`、`discovery_run`、`discovery_batch`、`keyword_add`、`listing_add`、`review_add`、`deep_analyze`、`alert_analyze`、`trend_node_analyze`。

## 四、自动化测试与构建

- 测试文件：`test/foundation.test.mjs`，迁移 0001–0013（0011、0012、0013 均加载两次验证幂等）。
- 第二次新增覆盖：
  - 纯函数归一化：缺失字段安全、结构化市场报告六视图与建议/风险归一化、预测/风险归一化、候选 ASIN 校验去重与 category 归一化、深度报告字段归一化、空输入安全。
  - 模型校验与调用审计：未验证模型拒绝、模型 500 失败记录 error 且不建报告、模型返回坏 JSON/缺结构字段记录失败且不建报告、成功保存报告与成功审计并写入 provider/model。
  - W04/W05：六视图内容、模型/时间/范围版本、09 任务创建与幂等、报告历史与模型调用审计（成功/失败）、周期不一致“报告已过期”标记、W05 配置数据可用性清单、W18 入口。
  - W07：发现报告与候选保存、未确认候选不改变竞品与范围版本、进一步核实（修正 ASIN）仅置 verified 不纳入、忽略 ignored 不纳入、自身 ASIN 拒绝、确认纳入写入 `source=ai_discovery` 竞品与历史并生成范围版本 +1、重复纳入跳过、失败审计；页面标记。
  - 关键词：无真实数据阻止、排名 0/空拒绝、录入后 AI 关键词深度分析、提示词包含关键词与广告数据缺口约束、报告与页面展示。
  - Listing/评论：无数据阻止、标题校验、未确认授权/允许记录拒绝录入、录入 Listing 快照与真实评论后 AI 深度分析、Listing 差异/评论痛点展示。
  - 运营节奏：AI 解释、待验证假设、其他解释、影响与情景预测展示。
  - W16 预警 AI：报告绑定 alert_id、页面分析/事实/假设/预测展示、不存在预警报错；W15 趋势节点：真实节点 AI 分析、无节点周期 AI 分析、不存在节点报错。
  - 最终校验七类报告均存在成功记录。
- 执行结果：本地 `node --check src/market.mjs src/market_ai.mjs src/worker.mjs` 通过；`npm test` pass 1 / fail 0；`npm run build` 通过（dist 包含 `market_ai.mjs`）；`scripts/build.mjs` 与 `scripts/deploy.mjs` 均已加入 `market_ai.mjs` 打包/上传。

## 五、截图验收（本地种子数据 + 模拟模型响应）

位于 `00_PROJECT/STAGES/P04_MARKET_COMPETITION/screenshots/`（第二次以 `p04-p2-` 前缀，共 11 张）：

- `p04-p2-overview.png`：第二次桌面主页面（市场概况、AI 市场分析与判断摘要/六视图入口、当前范围版本一致状态）。
- `p04-p2-overview-mobile.png`：390px 移动端 P04 市场与竞品区块。
- `p04-p2-w04-analysis.png`：W04 六视图结构化市场分析报告（市场判断、竞争格局表格、风险与机会等）。
- `p04-p2-w05-history.png`：W05 报告历史与模型调用审计（成功/失败、耗时）。
- `p04-p2-w05-config.png`：W05 发起/重新分析表单（真实数据可用性清单、已验证模型下拉、创建 09 任务、问题）。
- `p04-p2-w07-discovery.png`：W07 AI 发现竞品候选表（候选未核实标记、核实/纳入/忽略状态、过期标记与历史批次）。
- `p04-p2-w09-keywords.png`：W09 关键词页签（关键词观察录入、未知排名“未观察”、AI 关键词深度分析报告）。
- `p04-p2-w09-listing.png`：W09 Listing 及评价页签（Listing 快照、真实评论摘录、AI Listing 与评论深度分析）。
- `p04-p2-w09-rhythm.png`：W09 运营节奏页签（真实节点/人工观察时间线、AI 运营节奏分析与预测）。
- `p04-p2-w15-trend-node.png`：W15 趋势节点详情（原值→当前值、来源/性质、关联预警、AI 趋势节点分析与预测）。
- `p04-p2-w16-alert.png`：W16 市场预警详情（AI 预警分析、事实/假设/预测分层）。

说明：截图为本地内存数据库、模拟 MCP 与模拟模型响应生成的种子数据；模型名称按用户已购接入点 `ep-20261216113103-t8shw` 展示，仅用于界面验收，不代表生产账号真实经营数据或真实模型输出。

## 六、使用说明（对应用户已购模型）

1. 在“AI 与集成”页（`/ai`，即 P11）确认火山方舟接入点 `ep-20261216113103-t8shw` 已配置 API Key 并验证通过；P04 不重复保存 Key。
2. 打开 P04 市场与竞品页，点击“AI 市场分析 W04”或“AI 发现竞品 W07”，在“已验证模型”下拉选择 `火山方舟 / ep-20261216113103-t8shw`；W09 关键词/Listing/评论/运营节奏、W15 趋势节点、W16 预警详情同样选择该模型提交即可。
3. 若下拉为空或提示尚未配置模型，先回到 `/ai` 完成模型连接验证；模型失败会在报告历史和模型调用审计中记录错误，不会生成占位结论。

## 七、部署与线上验证

- 完整运行证据见 [P04_PHASE2_DEPLOY_RUN.txt](P04_PHASE2_DEPLOY_RUN.txt)。
- 临时发布 workflow（`.github/workflows/p04_phase2_publish.yml`，后已删除）run `49835120505`：completed / success。步骤依次成功：下载 21 个文件并校验大小与 PNG/文本内容、`node --check` + `npm ci` + `npm test` + `npm run build`（含 `dist/market_ai.mjs`）、生产 D1 应用 `0013_p04_phase2_ai.sql` 并校验 6 张新表（`market_ai_reports`、`market_ai_runs`、`market_discovery_candidates`、`market_keyword_observations`、`market_listing_snapshots`、`market_review_records`）、`npm run deploy` + `npm run smoke`、提交源码/迁移/文档/截图、删除临时 workflow 并 dispatch P00。
- 发布提交：`a795b2795213eceb4d7ddac688d84ac4d896053f`（feat(P04): complete phase 2 AI market analysis discovery deep analysis and forecasting）；临时 workflow 清理提交：`61fe7c9ccedb8499c598a6b751619b377c1f6db2`；仓库 `.github/workflows` 仅保留 `p00.yml`。
- P00 delivery run `49835505576`（workflow_dispatch，head `61fe7c9c...`）：completed / success；verify job success（npm ci、npm test、npm run build、npm run smoke，约 9s），deploy job success（npm run build、npm run deploy、npm run smoke，约 8s）。
- 线上公开冒烟（2026-12-16 UTC）：`GET https://ai-2.sorilo-uk.com/` → 200；`/login` → 200；`/products/market?store=6366&asin=B0CHILD001&sku=SKU-CHILD-BLACK` → 303 `/login?next=%2Fproducts%2Fmarket`；`/products/plan?...` → 303 `/login?next=%2Fproducts%2Fplan`。生产账号内 AI 交互复验需用户本人登录态完成，未使用猜测凭据。