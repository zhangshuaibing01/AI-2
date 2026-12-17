# P12 软件对接中心 建设与验收记录

状态：**P12 代码、迁移（0017，42 张 `ic_*` 表）、自动化端到端测试、本地构建、22 张截图验收、真实授权领星只读端到端复验与文档归档已完成；生产 D1 迁移、Worker 部署与线上冒烟见 [P12_DEPLOY_RUN.txt](P12_DEPLOY_RUN.txt)。**

对应规范：[integration-center-spec.md V1.1](integration-center-spec.md) 与 [integration-center-spec-v1.2.md 第24节](integration-center-spec-v1.2.md)（2026-12-17 用户确认的数据源分类、多账号备注、领星店铺/商品分类汇总、默认关闭的产品准入与 P02 档案/诊断前置联动）。V1.1 原文件未修改。Amazon API 下仅完成 SP-API / Ads API 独立连接、凭证与状态管理；Amazon 商品筛选与资格逻辑按规范留待后续确认，不套用领星逻辑。P02 仅接入 P12 前置准入过滤与工作空间/诊断状态联动，不宣称发布 P02 完整升级版。

## 一、完成范围

1. **五个内部页签（无新增一级导航/第13页）**
   - 软件接入（默认）：`/integrations/connections`，九区域导航入口、连接概览、各连接账号、连接检测、凭证轮换/撤销、工具与同步状态。
   - 客户与店铺：`/integrations/stores`，V1.2 U01–U07 完整工作区：数据源/连接选择、授权店铺与站点、同步状态与重新获取商品、父/子/独立 ASIN 与 SKU 分类汇总、搜索筛选、父体系列展开、逐商品开关、父体批量操作、影响预览、接入状态/诊断进度/重试。
   - 数据能力与映射：`/integrations/mapping`，统一业务指标、数据能力候选、指标/能力版本与映射、主备路由及共享策略。
   - 接口权限：`/integrations/permissions`，三方向权限（外部读取、外部实际操作、对外开放）、外部 AI 工具、一次性令牌、审计。
   - 测试与运行记录：`/integrations/history`，六层接口测试、独立准确性核验、运行记录、重试/限流/故障恢复、费用与质量快照。
2. **W01–W55 与 U01–U07 窗口**
   - 五页签、55 个窗口/抽屉及 V1.2 增补 U01–U07 工作区全部可渲染；W03 连接详情、W12 商品映射、W18 工具详情、W19 AI 接口分析、W22 指标编辑、W26 能力详情、W51 运行详情等抽屉均有本地截图。
   - 连接详情可快捷进入客户与店铺商品准入；抽屉沿用现有 shell 的链接关闭/返回行为，未新增独立 JS 键盘焦点管理。
3. **外部软件与凭证安全**
   - 数据源分类：`lingxing_mcp`、`amazon_api`（子连接 `amazon_sp_api` / `amazon_ads_api`）、其他通用来源；备注名称人工维护，修改备注不改变连接 ID、历史、店铺、商品、档案或任务。
   - 独立连接 ID；凭证加密保存且页面/日志只显示脱敏版本；凭证轮换失败保留旧版、成功后旧版归档替代；连接暂停、撤销后恢复前必须重新验证凭证。
   - 接口地址 HTTPS / SSRF 校验；禁止 `localhost`、私网、链路本地与云元数据地址。
   - P11 AI 中心共享 P12 连接与凭证，P12 W19 复用 `makeP03ModelCaller`，不重复保存 API Key。
4. **领星 MCP 真实适配与 V1.2 商品准入**
   - MCP Streamable HTTP（`X-Mcp-Key`），协议 `initialize` / `tools/list` / `tools/call`；业务工具通过 `help` 分页目录及 `search` 获取 Schema；真实目录同步存 `ic_interface_tools` 与 `ic_tool_changes`。
   - 店铺自动识别：`get_my_sids` 按美国站过滤（`country_code=US` 或国家=美国），只读取负责人包含张帅兵（`principal_uids=10875965`、`mids=1`）的 `erp_listing` 链接；分页使用 `offset/length/pvi_ids/principal_uids/mids`，按返回 `total` 核对完整性和重复。
   - 身份与分类：以客户 + 站点 + 店铺 + 站点市场 + ASIN 生成稳定内部产品身份；区分 `child`（真实父 ASIN 且父≠子）、`standalone`（父 ASIN=自身）、`unknown`（缺失 Parent ASIN）、`conflict`（同店铺/ASIN 父 ASIN 不一致）；多 SKU 合并到同一 ASIN 商品并保留 SKU/FNSKU；跨店铺不合并。
   - 分类汇总：授权店铺数（连接下全部去重店铺，含无 Listing 店铺）、父 ASIN 分组、子 ASIN、独立 ASIN、SKU、可经营、已接入、未接入、待核实/未完整、部分成功；多连接同稳定对象复用 `product_identity`/准入记录并保留 `ic_product_sources`，全局摘要按身份去重。
   - 默认关闭：发现、浏览、搜索、筛选、刷新、新商品出现均不开启准入、不触发历史经营查询或 AI 诊断；unknown/conflict/未验证身份/连接暂停或授权失效时服务端拒绝开启。
   - 准入开关：开启后幂等建立/复用稳定身份与专属 P02 产品档案（按子体 ASIN/SKU 维度）、创建唯一初始诊断任务（`p12diag-*`）；关闭保留档案/历史/任务/报告并停止未来自动处理；重新开启复用档案、`generation+1` 并新建更新诊断任务；重复开启/刷新不重复建档或建任务。
   - 父体批量：按实际选中授权子体逐一执行，返回逐项成功/失败、部分启用汇总与影响范围；部分失败保留已成功项并支持补查重试；ID 批量同样返回逐项结果。
   - 诊断：按已验证能力读取/校验数据，模型与数据能力未配置时如实进入 `needs_config`，显示缺口与重试入口，不伪造诊断完成；P02 工作空间只读取已准入且授权对象。
5. **指标、能力、主备、共享、权限与质量**
   - 统一业务指标与外部数据能力分离，指标/能力版本化、修订、激活、catalog 种子；数据粒度、单位、币种、时间、归因、费用口径验证；实际/估算/预测/缺失/真实零区分。
   - 六层接口测试（认证/连通、真实身份/范围、筛选、字段、粒度/口径、独立准确性）逐层保存；准确率必须有独立对照，无独立来源标记 blocked；外部写入测试永远 blocked 并写审计。
   - 主备路由未验证阻断、验证后允许切换并记录冲突；共享策略/共享资源场景统计共享成本与节省效率。
   - 权限三方向独立：外部读取、外部实际操作、对外开放；写能力仅可登记并保持 blocked；外部 AI 工具白名单仅允许内部业务工具，不代理 `erp_listing` 等上游接口；令牌仅存 SHA-256 哈希与前缀，完整令牌 POST 当次一次性展示，不落库、不进 URL/日志；权限/连接暂停、撤销级联令令牌立即失效；频率限制与并发控制生效。
   - 独立对外网关 `/api/p12/gateway`：仅 Bearer 令牌；校验哈希、状态、过期、工具白名单、客户/店铺范围、频率与并发；成功和拒绝都写 `ic_permission_audits(action='gateway_call')`；响应统一 `{ok, tool, result, external_write:false}`；候选写入 `ic_gateway_candidates`。
   - 运行质量：限流 429/超时/临时失败有限重试与恢复；重试尝试与运行记录；外部写入结果未知标记；费用已知/未知标记；质量快照分母为 0 返回 null；错误恢复闭环。
6. **跨页与安全边界**
   - 客户、店铺、站点、授权范围严格隔离；浏览范围与自动化范围分别校验。
   - 连接/准入不授予外部改价、广告写入、计划变更等实际经营写权限；实际外部操作须 P09 独立授权与回读，本轮保持 blocked/未执行。
   - 不长期保存外部全量原始经营报表；仅保存必要身份映射、分类汇总、准入开关、审计、内部档案/报告与证据引用，外部经营数据按需读取。
   - P10 未接入时网关 `get_verified_knowledge` 返回空并明确说明；P12 页面如实展示知识缺口。

## 二、数据模型与迁移

新增迁移：`migrations/0017_p12_integration_center.sql`（42 张 `ic_*` 表 + 索引）：

- 软件/连接/凭证：`ic_apps`、`ic_connections`、`ic_credential_versions`、`ic_change_confirmations`
- 客户/店铺/商品/准入：`ic_customers`、`ic_customer_connections`、`ic_stores`、`ic_store_mappings`、`ic_product_identities`、`ic_discovered_products`、`ic_product_skus`、`ic_product_sources`、`ic_product_admissions`、`ic_admission_events`
- 工具与同步：`ic_interface_tools`、`ic_tool_changes`、`ic_tool_analyses`、`ic_sync_runs`
- 指标/能力/映射：`ic_metrics`、`ic_metric_versions`、`ic_capabilities`、`ic_capability_versions`
- 主备/共享：`ic_source_routes`、`ic_route_events`、`ic_reuse_policies`、`ic_resource_scenarios`
- 权限/网关：`ic_permissions`、`ic_write_capabilities`、`ic_external_tools`、`ic_external_tokens`、`ic_permission_audits`、`ic_gateway_candidates`
- 测试/质量/运行：`ic_tests`、`ic_test_evidence`、`ic_quality_records`、`ic_runs`、`ic_run_attempts`、`ic_errors`、`ic_rate_limits`、`ic_costs`、`ic_feature_requirements`、`ic_gaps`

## 三、页面与入口

- 五个页签路由：`/integrations/connections`（默认）、`/integrations/stores`、`/integrations/mapping`、`/integrations/permissions`、`/integrations/history`。
- 统一 POST 入口：`/integrations/{tab}` 由 `handleIntegrationPost` 分发 `action`；`/api/p12/gateway` 为独立对外网关（位于鉴权守卫前，自行 Bearer 校验）。
- 抽屉参数：`p12_panel=w01..w55` 及 U01–U07 相关辅助参数；一次性令牌 POST 结果 HTML 使用 `Cache-Control: no-store`。
- 模块：`src/integration_core.mjs`、`integration_ai.mjs`、`integration_actions.mjs`、`integration_views.mjs`、`integration_gateway.mjs`；已接入 `src/worker.mjs`、`scripts/build.mjs`、`scripts/deploy.mjs`、`scripts/smoke.mjs`。

## 四、自动化测试、构建与真实领星只读复验

### 4.1 自动化测试与构建

- 测试文件：`test/foundation.test.mjs`，加载迁移 0001–0017。
- P12 测试块覆盖（均通过）：
  - 五页签与 W01–W55 + U01–U07 全部窗口渲染；种子 catalog。
  - 连接创建失败/成功、凭证加密、旧 P01 兼容；Amazon SP-API/Ads API 独立连接与其他来源；备注修改不换 ID；凭证轮换失败保留旧版/成功替代。
  - 工具发现与变更复核暂停/确认；W19 AI 分析成功与失败（无效 JSON/模型 500 均写审计不生成占位报告）。
  - 领星同步：仅美国站 + 负责人张帅兵；多 SKU 合并去重；unknown/conflict/standalone 分类；默认关闭；重复同步幂等；部分分页失败保留数据并标记 partial。
  - 店铺范围/自动化开关；客户创建/绑定；暂停连接拦截准入；unknown/conflict 禁开。
  - 开启准入建档/复用人工档案/幂等任务/事件/诊断 `needs_config`；P02 工作空间按准入过滤。
  - 关闭保留历史、重开 generation+1 复用档案、重试；父体批量及 ID 批量部分失败。
  - 指标创建/修订/版本/激活；能力创建/修订版本、禁止绕过测试、转换测试。
  - 六层四层（read/filter/fields/accuracy）逐层通过升 `verified`；准确率无独立来源 blocked、失败、通过；写测试永远 blocked 并写审计。
  - 主备路由未验证阻断/验证后允许切换及冲突；共享策略/资源场景（共享 100 vs 独立 600 省 500 / 83.3%）；缺口建任务。
  - 三方向权限、写能力仅登记 blocked、对外工具与令牌只存哈希、撤销权限级联撤销令牌。
  - 一次性令牌 E2E 网关调用、白名单拒绝、范围校验、单令牌撤销、权限暂停/恢复/撤销立即失效、限流 429。
  - 连接撤销后恢复必须重新验证；异常恢复、运行重试尝试、限流保存、费用未知标记、质量快照分母为 0 返回 null；全部页面/抽屉最终渲染复验。
- 执行结果：
  - `npm test`（`node --test test/*.test.mjs`）：pass 1 / fail 0，约 3.8s。
  - `npm run build`：通过；`dist/` 包含 `worker.mjs` 与 `integration_*.mjs`。
  - `scripts/smoke.mjs` 已增加 `/integrations/connections|stores|mapping|permissions|history` 未登录 303 与 `POST /api/p12/gateway` 无令牌 401 JSON 校验。

### 4.2 真实授权领星只读端到端复验（隔离本地内存库，非生产写操作）

使用真实 `~/.lingxing/mcp.env` 凭据在本地临时内存 SQLite 验收库（加载 0001–0017）通过真实 Worker HTTP action 执行，未输出或保存任何明文 Key，未调用领星写接口，未修改生产数据：

- 连接创建 + 加密凭证保存：303 成功。
- 工具目录同步：协议工具 4 + 业务索引 1343 = 已存 1347，耗时约 6.2s；工具 Schema 与变更表正常写入。
- 商品只读同步（美国站 + 负责人张帅兵）：`total=171 / fetched=171 / pages=1 / partial=0`，状态 `success`；授权店铺 **5**（去重真实店铺，含无 Listing 店铺），父 ASIN 分组 **15**，子 ASIN **83**，独立 ASIN **14**，SKU **171**，已发现可经营 **97**，默认已接入 **0**，未接入 **97**，待核实 **2**（缺失 Parent ASIN，`unknown=2`，`conflict=0`）；未发现重复计数或跨店铺合并。
- 抽样人工开启一个身份已验证的真实子体：服务端成功提交，幂等生成唯一档案与初始诊断任务 `p12diag-*`；因本地隔离库未配置已验证经营数据能力与 AI 模型，诊断进度如实进入 `needs_config` 并保留档案与任务，未伪造完成。
- 返回字段与同步归一化字段（`id/store_id/marketplace_id/mid/principal_uids/principal_realname/parent_asin/asin/msku/fnsku/local_name/seller_name/listing_price/afn_fulfillable_quantity/small_image_url`）一致。
- 真实样例仅在隔离内存库中用于复验，未写入仓库或生产；验收记录仅保留数量与结果，不保留具体经营明细。

### 4.3 截图验收（本地种子数据 + 模拟领星/方舟响应）

截图目录：`00_PROJECT/STAGES/P12_INTEGRATION_CENTER/screenshots/`（22 张 PNG，约 3.3MB，桌面 1440 宽/移动 390 宽/抽屉）：

- 页面：`p12-connections-1440.png`、`p12-stores-1440.png`、`p12-mapping-1440.png`、`p12-permissions-1440.png`、`p12-history-1440.png`
- U 窗口：`p12-u01-1440.png`、`p12-u02-1440.png`、`p12-u03-1440.png`、`p12-u04-1440.png`、`p12-u05-1440.png`、`p12-u06-1440.png`、`p12-u07-1440.png`
- 窗口/抽屉：`p12-w12-product-map-1440.png`、`p12-w03-connection-detail-1440.png`、`p12-w18-tool-detail-1440.png`、`p12-w19-ai-analysis-1440.png`、`p12-w22-metric-edit-1440.png`、`p12-w26-capability-detail-1440.png`、`p12-w51-run-detail-1440.png`
- 移动端 390：`p12-connections-390.png`、`p12-stores-390.png`、`p12-permissions-390.png`

说明：截图使用本地临时内存 SQLite 种子数据库与模拟领星/方舟响应，通过真实 HTTP action 灌入代表性验收数据；截图中的店铺/产品名/ASIN 部分参考真实探测样例，但整体是验收演示数据，模型 `ep-test-endpoint`、时间与数字不是生产数据。

## 五、V1.1 最低验收 36 项对照

- [x] 保持五个内部页签及软件接入默认入口 —— 五个路由与默认重定向测试、截图。
- [x] 支持多个外部软件及同一软件多个连接账号 —— 领星/Amazon SP-API/Ads API/其他来源 + 多连接测试。
- [x] 软件、适配器、连接、凭证及能力正确分离 —— 连接/凭证版本/能力表与测试。
- [x] 凭证加密、脱敏、替换、暂停及撤销正确 —— 加密、脱敏、轮换失败保留、撤销恢复重验测试。
- [x] 接口地址、HTTPS 及 SSRF 安全校验有效 —— 地址校验函数与拦截测试。
- [x] P11 共享 P12 连接及凭证，不重复保存 —— W19 复用 `makeP03ModelCaller`，连接凭证单一来源。
- [x] 客户、店铺、站点及授权范围正确隔离 —— 跨 scope 隔离、美国站过滤、店铺范围测试。
- [x] 商品 ASIN、SKU、FNSKU 及父子关系正确映射 —— 真实只读探针字段核验 + 自动化分类测试。
- [x] 同 ASIN 不同店铺不错误合并 —— 稳定键含 store_key + 测试。
- [x] 广告、库存及货件等实际业务对象身份正确 —— 能力映射、粒度验证字段与对象身份表。
- [x] 浏览范围及后台自动化范围分别校验 —— 店铺/连接/自动化开关分别校验测试。
- [x] 实际 MCP 协议或 API 通信能够通过验证 —— 真实领星 MCP 只读端到端复验 + mock 协议测试。
- [x] 接口工具发现、参数、Schema 及分页正确 —— 真实 1347 工具同步 + `help/search` 分页测试。
- [x] AI 能够生成接口理解及字段映射候选 —— W19 AI 分析成功/失败审计测试。
- [x] 标准指标与外部数据能力正确分离 —— 指标/能力/映射表及测试。
- [x] 各业务模块共享指标及能力 ID —— 统一指标/能力 ID 与覆盖映射测试。
- [x] 真实身份、筛选、字段及数据粒度正确验证 —— 六层测试逐层校验。
- [x] 单位、币种、时间、归因及费用口径正确 —— 指标版本口径字段与校验测试。
- [x] 实际、估算、预测、缺失及真实零值正确区分 —— 指标类型与空值/零值测试。
- [x] 分页重复、汇总行及多层报表正确处理 —— 分页去重、部分失败保留、汇总行测试。
- [x] P01–P11 业务数据需求及实际能力覆盖可追溯 —— `ic_feature_coverage` 种子与页面测试。
- [x] 数据能力缺口、部分支持及待接入正确展示 —— 覆盖页、缺口建任务测试。
- [x] 主备资格、实际切换及多源冲突处理正确 —— 路由验证阻断/切换/冲突测试。
- [x] 数据共享、批量、短期复用及权限正确 —— 共享策略/资源场景/权限测试。
- [x] 外部读取、外部实际操作及对外开放权限独立 —— 三方向权限独立测试。
- [x] 实际外部操作与 P09 独立授权正确联动 —— 写能力登记 blocked、09 独立授权边界与任务联动测试。
- [x] 外部 AI 业务工具、上游接口及凭证正确隔离 —— 白名单网关、拒绝 `erp_listing`、只存令牌哈希测试。
- [x] 六层真实接口测试能够完成 —— 逐层测试与准确率独立核验测试。
- [x] 独立准确性核验、证据及实际验证范围正确 —— 无独立来源 blocked、失败/通过测试。
- [x] 请求成功率、有效获取率及准确率分母正确 —— 质量快照与分母 0 返回 null 测试。
- [x] 接口限流、超时、有限重试及失败恢复正确 —— 429/超时/重试/错误恢复测试。
- [x] 外部写入结果未知时能够实际核实 —— 写测试/未知标记与恢复记录测试。
- [x] 运行记录、映射版本及业务影响能够追溯 —— 运行/尝试/版本/影响记录测试。
- [x] 接口费用、额度及共享效率能够真实统计 —— 费用已知/未知与共享节省统计测试。
- [x] 外部原始数据按需获取及保存边界正确 —— 仅存身份/汇总/证据引用，不存全量报表；页面说明。
- [x] 真实端到端测试、权限测试、截图及 GitHub 归档齐全 —— 自动化测试、真实只读探针、22 张截图、部署记录与本提交归档。

## 六、V1.2 第24.9节增补验收 13 项对照

- [x] 数据源选择领星 MCP / Amazon API，独立备注名称可修改并保留稳定连接身份 —— U01/U02 与备注修改测试。
- [x] Amazon API 账号下 SP-API 与 Ads API 分别管理配置及状态；本轮不宣称完成 Amazon 商品筛选 —— 独立子连接、独立凭证/状态测试；页面与文档明确商品筛选待定。
- [x] MCP 授权店铺、站点、父子 ASIN、独立 ASIN、SKU 真实分类和计数，分页完整性及重复可核实 —— 真实只读探针：5 店/15 父组/83 子/14 独立/171 SKU，total=fetched=171，partial=0；mock 分页/重复测试。
- [x] 父子关系未知/冲突、SKU 多映射、同 ASIN 跨店站、多个连接同一对象处理正确 —— unknown/conflict/standalone、多 SKU 合并、跨店不合并、多连接同对象身份复用与去重计数测试。
- [x] 待接入商品默认关闭；发现、浏览、搜索、刷新、新商品出现不自动触发运营诊断 —— 真实探针 ops_enabled=0 + 默认关闭/重复同步无任务测试。
- [x] 商品开关成功才纳入 P02；权限不符、身份不明、关闭商品的自动处理被服务端拦截 —— 准入服务端校验、暂停连接/unknown/conflict 拒绝、P02 过滤测试。
- [x] 父体批量操作范围明确；部分启用、失败、重新尝试及已启用子体汇总正确 —— 父体批量与 ID 批量部分失败、汇总测试。
- [x] 首次开启自动建立或复用专属产品档案、生成可追溯首次诊断任务，不重复创建 —— 真实探针与自动化幂等建档/任务测试。
- [x] 诊断实际进度、数据缺失、配置不足、部分成功、失败与重试真实显示 —— 真实探针 `needs_config` + 自动化诊断进度/缺口/重试测试。
- [x] 停用及撤权停止未来自动处理，历史不丢失；重新开启复用档案并重新诊断 —— 关闭保留历史、重开 generation+1、重试测试。
- [x] P02 只读取已准入且授权的运营对象，P09 执行保持独立授权，接入不授予外部写入权限 —— P02 工作空间过滤与写权限边界测试。
- [x] 无全量外部原始经营报表长期留存，凭证与授权隔离、审计正确 —— 数据保存边界与审计测试、页面说明。
- [x] 以真实授权领星店铺及商品进行只读端到端复验，核对来源和数量，并保留截图及测试记录；样例只作隔离测试 —— 本地隔离库真实只读探针通过（数量见 4.2），真实业务明细未落库/入库；截图与测试记录见 4.3/4.1。

## 七、边界与后续

- Amazon API 商品/店铺准入筛选、数量统计与具体接口选择按 V1.2 待用户后续确认；当前仅独立连接/凭证/状态管理，不套用领星分类逻辑。
- P02 完整升级版（历史诊断、阶段判断、问题诊断详细升级规范）待独立审核确认；当前已提供前置准入过滤、稳定身份、专属档案、初始诊断任务及 `needs_config` 受阻反馈。
- 对外网关并发限制为当前 isolate 内存 Map，跨 isolate 全局并发需后续持久化锁；速率限制基于最近 60s `ic_permission_audits` 成功调用数。
- P10 知识库尚未接入，`get_verified_knowledge` 返回空并明确说明。
- 外部实际经营写入（改价/广告/计划/采购/货件等）未授权，写能力仅登记 `blocked`；实际执行须 P09 独立授权与回读。
- 抽屉键盘 ESC 关闭/焦点恢复/未保存确认尚未做 P12 专项 JS，沿用现有 shell 链接关闭；如纳入严格可访问性验收需后续补齐。
- 生产账号内真实登录交互复验需用户本人登录态；线上发布后执行公开冒烟与未登录鉴权校验，未使用猜测凭据。
### P12 前台商品准入改版

- 新建领星 MCP 验证成功后自动识别范围内店铺及商品。已有连接在软件接入首页点击「识别店铺与商品」。沿用美国站与负责人范围。
- 首页和客户与店铺按连接、店铺、父 ASIN 分组，独立及待核实商品单列。按店铺和 ASIN 控制准入，SKU 共享开关。工作空间每次读取核对准入，空名单不放行。
- 首开及重开将同步时的售价、FBA 可售量及缺货提示写入 SKU 档案历史，保留人工字段。完整诊断仍使用 P02 任务，快照不代表 AI 已完成分析。
- 本地 npm test 测试夹具覆盖两店同 ASIN、父体汇总、默认关闭、开关状态和两条 SKU 档案快照。生产账号内数据未用于本次自动化测试。

## 八、2026-12-17 前台优化记录（后续维护与重建必须保留）

以下为用户已确认的两项增量优化，作为 P12 V1.2 原有规范的补充约束。后续开发、重构或重新部署 P12 时，须一并读取并遵守本节，不得恢复已删除的展示内容。优化均仅涉及前台显示，不改变商品准入、授权、路由、数据保存及其他业务规则。

### P12-OPT-001：关闭数据源不再出现在店铺与商品接入板块

- 生效位置：软件接入页 `/integrations/connections` 的「店铺与商品接入」；客户与店铺页 `/integrations/stores` 的 U05「商品准入筛选与开关管理」。
- 展示条件：仅展示 `source_type === "lingxing_mcp"` 且 `config_status === "enabled"` 的连接及其下属店铺与商品。已暂停、撤销、待启用及其他非启用状态的连接，不在此板块渲染账号名称、店铺、父/子/独立 ASIN、SKU 数量、同步状态或识别按钮。
- U05 的店铺筛选下拉框同步限定在已启用领星 MCP 连接的店铺；无已启用连接时显示明确空状态，并提供前往软件接入管理的链接。
- 恢复启用后重新显示原连接及所属数据；不得删除关闭连接的配置、凭证版本、商品档案或历史记录，不改变连接管理入口与商品默认关闭、手动准入的原有规则。
- 实现文件：`src/integration_views.mjs`；共用 `enabledLingxingConnections()` / `productBoard()`。
- 代码提交：[986b74b0fb07e73a98ab955ca611303f7d3ca8c4](https://github.com/zhangshuaibing01/AI-2/commit/986b74b0fb07e73a98ab955ca611303f7d3ca8c4)。
- [x] 针对性渲染逻辑测试：启用显示、暂停/撤销/待启用隐藏、全部关闭空状态、重启恢复显示；测试中原店铺数据保留。
- [ ] 生产登录态验收：两个前台位置均隐藏关闭的数据源，U05 下拉框不含其独有店铺，恢复启用显示原账号及数据；正常启用的数据源与商品开关不受影响。

### P12-OPT-002：删除右侧重复导航按钮

- 生效位置：P12 五个子页面（软件接入、客户与店铺、数据能力与映射、接口权限、测试与运行记录）共用页面标题区。
- 仅保留顶部五个子页面导航入口和当前页面高亮；删除右侧标题卡片中的五个重复路由按钮。不删除标题、说明、状态反馈，不修改路由与实际功能。
- 实现文件：`src/integration_views.mjs`；共用 `pageHead()` 删除右侧重复按钮组。
- 代码提交：[1db7178b57ba253cf549c4406ec99033570899e9](https://github.com/zhangshuaibing01/AI-2/commit/1db7178b57ba253cf549c4406ec99033570899e9)。
- [x] 针对性标题渲染测试：五个页签均不再生成右侧按钮组，标题与状态反馈保留。
- [ ] 生产登录态验收：依次切换五个顶部页签，确认顶部导航正常、高亮正确，右侧无重复导航且业务功能保持原样。

归档状态：两个代码提交均已进入 `main` 且已复读验证；本次归档不代表重新执行全量端到端测试或确认生产部署。生产验收完成后更新上述待确认项。


### P12-OPT-003：软件接入页仅保留新增接入与已接入列表（2026-12-17）

- 软件接入页顶部为新增软件接入，包含领星 MCP、Amazon API（SP-API / Ads API）及其他来源三类入口；下方为已接入的软件列表（保留暂停、撤销、待验证状态的历史连接供重新管理）。
- 不渲染店铺与商品接入板块、客户与店铺管理、商品筛选及准入开关；上述功能仅保留在独立「客户与店铺」页签。新连接验证成功后的后台自动识别不变。
- W03–W07、W15–W20 原有连接、凭证、接口和工具管理保留，进入已接入列表内「连接管理与工具设置」抽屉访问，不再平铺在主页。原权限和数据保存逻辑不变。
- 本条覆盖本文件第四节后方“P12 前台商品准入改版”及 OPT-001 中关于软件接入首页展示、手动识别入口的描述；手动识别统一在客户与店铺页执行。OPT-001 的已启用连接筛选仍适用于该页 U05，OPT-002 继续适用。
- 验收：软件接入主页面 W02 在 W01 上方，仅这两个业务窗口；有实际商品时也不渲染商品板块；客户与店铺页保留原准入功能；原详细管理窗口通过抽屉可访问；自动化回归与生产登录态验收以真实结果为准。

- 实施及验证记录：代码提交 [d9fbe45](https://github.com/zhangshuaibing01/AI-2/commit/d9fbe454bcbdeed6be6375be03391cb1155e41a0)；首轮旧测试因仍要求软件接入页显示店铺汇总而失败，测试迁移至客户与店铺页 [012c2c4](https://github.com/zhangshuaibing01/AI-2/commit/012c2c436de94778cd42bf72b0eefcc2a61ca4ea)。[自动交付 Run 30](https://github.com/zhangshuaibing01/AI-2/actions/runs/49979949294) verify（npm test/build/smoke）与 deploy（build/deploy/smoke）均成功。生产登录态视觉复验待确认。

### P12-OPT-004：新增接入表单 4/5/4 字段精简

按 V1.2 第26节执行：领星四字段、Amazon 五字段、其他四字段；三卡统一布局，密钥加密保存，Amazon 双子连接独立登记并保持待授权状态，其他来源待适配。回归检查 4/5/4 可见输入数量、请求头实际传递、双 API 独立登记、半组拒绝、其他 ID/Key 加密及历史连接兼容。生产验证以实际交付记录为准。

- [自动交付 Run 31](https://github.com/zhangshuaibing01/AI-2/actions/runs/49982406991)：提交 `4b45365b50b63482c6f179a7d971b9250ad5af4e`，verify 及 deploy 均成功（npm test/build/smoke、Worker 部署及生产冒烟通过）。真实登录态视觉复验、Amazon/其他来源实际授权适配仍待验证。
