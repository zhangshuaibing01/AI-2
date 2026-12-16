# P03 第一次交付建设与验收记录

状态：**第一次（核心闭环）已完成代码、迁移、自动化测试、本地截图验收、生产 D1 迁移与 Worker 部署；线上公开冒烟通过。**

对应唯一业务规范：[calendar-spec.md](calendar-spec.md)。按用户要求 P03 分两次交付，本文件只记录第一次完成范围；第二次范围见文末“第二次预留”。

## 一、两次拆分与本次范围

第一次完成“可人工闭环运营”的 P03 核心：

- 目标版本化（W01）：草稿、候选、生效、历史、驳回；生效时同步 P02 阶段目标新 active 版本并保留历史。
- 方案版本化（W02/W03）：草稿、候选、待审核、生效、驳回、历史；方案事项版本随方案整体保存。
- 人工审核启用：待审核方案审核前原生效方案继续有效；审批时校验目标版本和基础方案是否变化；批准后归档旧生效方案并启用新方案。
- 方案差异对比（W04）：按维度与事项标题匹配，展示新增、取消、修改、保留及字段级差异。
- 幂等任务同步：新方案生效时按 `p03-<sha256前32位>` 确定性任务 ID 创建内部人工任务并建立关联；重复提交/审核不会重复创建。该任务 ID 可在 P01 统一任务中心打开并开始/完成。
- 旧任务待复核标记：方案切换时将旧方案下仍为 pending 的关联任务写入 `task_events` 的 `plan_superseded` 事件，备注“待 P09 重新核对”，不改写任务状态。
- 版本恢复：历史/驳回目标可恢复为新草稿版本；历史/驳回方案可恢复为新候选版本，以当前生效目标/方案为基准，原历史版本不改写。
- 运营节奏图增强（W12/W13/W14/W15）：九维度年月周日时间轴、日期跳转、维度筛选、日议程、时间条详情；实心 effective、虚线候选仅预览、点线旧版草稿、目标菱形节点、实际完成 ✓。
- 近期执行安排：按 pending/all/done 筛选生效方案关联任务，点击复用 `/workspace?task=<id>#w09-drawer` 统一任务详情。
- 基础 W06 新建计划：人工填写方案元数据、约束与首条事项；编辑草稿/候选可继续添加/移除事项、提交审核；待审核/生效/历史只读。
- 旧版 `plan_drafts` 兼容保留：旧草稿显示为点线灰条和历史草稿入口，不自动启用或创建任务。

第二次预留（本次明确标注未接入，不伪造）：

- 真实外部经营数据（P04–P08 市场/推广/价格/利润/供应约束）读取与展示。
- 逆向推演、正向影响评估。
- AI 多方案生成与统一六步新建计划完整流程。
- W05 专项 AI 分析五视图。
- 动态重规划与自动调优。
- 平台活动规则、资格、外部系统写入授权和规则验证。

## 二、数据模型与迁移

新增迁移：`migrations/0010_p03_operation_plan.sql`（可重复执行，已由测试加载两次验证幂等）。

新增表：

- `operation_goals`：目标版本、状态、周期、关键日期、售价/目标值/单位、辅助目标 JSON、经营约束 JSON、固定/可优化/待核实条件 JSON、依据、基于版本、变更原因等；部分唯一索引保证同一商品/授权范围内只有一个 active 目标。
- `operation_plans`：方案版本、类型、状态、目标版本关联、基础方案关联、说明/假设/风险、约束 JSON；唯一 active 约束由业务校验与索引共同保障。
- `operation_plan_items`：方案事项，含维度、标题、说明、起止日期、售价、币种、预算、目标值、单位、数量、前置条件、假设、优先级、排序。
- `operation_plan_reviews`：提交/审核/驳回记录、审核意见、操作者与时间。
- `operation_plan_task_links`：方案事项与任务的关联、链路状态（active/superseded）、关系类型。
- `operation_plan_events`：目标/方案全生命周期事件流，用于历史抽屉审计展示。

数据隔离：所有 P03 读写继续按当前登录管理员、连接、客户、店铺、站点、ASIN、SKU 解析授权范围；跨 scope 请求返回 403/不存在，不跨商品读取或改写。

## 三、关键业务规则

1. 目标状态流转：`draft → candidate → active`；`active` 目标可被新 `active` 目标替代为 `archived`；待审核/候选可驳回为 `rejected`；`archived/rejected` 可恢复为新草稿版本。
2. 目标生效同步：目标 `active` 时，在 P02 `product_stage_targets` 创建新的 active 版本，旧 active 版本归档历史，不覆盖历史。
3. 方案状态流转：`draft → candidate → pending_review → active`；`pending_review` 可被驳回为 `rejected`；`active` 被新 active 替代时归档为 `archived`。
4. 提交审核拦截：方案至少一条事项才能提交候选/待审核；空候选在保存时直接拒绝；待审核方案仅在目标仍为最新 active 版本且基础方案未变化时可批准，否则提示审核已过期并保持原状态。
5. 审批幂等：批准使用事务写入方案状态、审核记录、任务同步、事件日志；关联任务 `INSERT OR IGNORE`，重复审核不会生成第二组任务。
6. 任务边界：P03 仅创建内部人工任务，不代表外部平台已执行；状态推进仍走统一任务中心人工操作。
7. 对比只读：W04 仅比较两份方案，不改变生效指针、不生成任务。

## 四、页面与入口

- 产品工作空间：`/products/plan?store=...&asin=...&sku=...`
- W01 目标抽屉：`&goal_panel=1&gtab=main|aux|constraints|history`（四页签：主要目标、辅助目标、经营约束、历史版本与流转事件）
- W02 方案管理抽屉：`&plan_panel=1&ptab=running|candidates|pending|history|detail&plan_id=...`
- W03 版本详情：`&plan_panel=1&ptab=detail&plan_id=...`
- W04 差异对比抽屉：`&compare=<planA>,<planB>`
- W14 时间条详情抽屉：`&item=<itemId>&plan=<planId>`
- 节奏图筛选/跳转/预览：`&scale=month|week|day|year&day=YYYY-MM-DD&dim=...&preview=<planId>`
- 日议程：`&scale=day&day=YYYY-MM-DD`
- 新建计划基础版：`&create=1#new-plan`

页面明确提示：P04–P08 外部经营数据未接入、预测未评估、不伪造平台资格；W05 专项 AI 分析与自动重规划在第二次接入，当前 AI 卡片复用 P02 真实报告，不冒充模型分析。

## 五、自动化测试与构建

- 测试文件：`test/foundation.test.mjs`，加载迁移 0001–0010（其中 0001/0008/0009/0010 重复加载验证幂等）。
- 覆盖用例：目标创建/校验/辅助目标/约束/草稿不可直接审核/提交候选/审核启用与 P02 阶段目标同步/历史；方案草稿、候选、事项添加/移除、详情、提交、审核、任务生成、重复审核不重复、节奏图 active bar、日议程、目标 marker、维度筛选、W14 详情、第二候选对比、候选预览模式、目标 v2 后旧 pending 审核过期、驳回、方案 C v3 切换并归档 plan1 及旧 pending 任务 `plan_superseded` 事件、历史恢复方案 v4、恢复目标 v3 draft、P03 任务 ID 在统一任务中心打开并推进完成、跨 scope 403。
- 执行结果：`npm test` 通过（1 subtest pass）；`npm run build` 通过。

## 六、截图验收（本地种子数据）

截图位于 `00_PROJECT/STAGES/P03_OPERATION_PLAN/screenshots/`：

- `p03-overview-1440.png`：桌面运营节奏与计划主页面（生效目标/运行方案/AI 判断、节奏图生效条与候选预览、实际完成标记、近期执行安排）。
- `p03-w02-pending-1440.png`：W02 待审核方案抽屉，包含审核意见、确认启用/驳回与审批边界说明。
- `p03-w04-compare-1440.png`：W04 方案差异对比抽屉（修改/取消/新增事项与字段差异）。
- `p03-w14-item-1440.png`：W14 时间条详情抽屉（所属方案/目标、计划起止、约束、审核记录、关联任务）。
- `p03-overview-390.png`：390px 移动端布局，单列卡片、节奏图可横向滚动、无页面级横向溢出。

说明：截图为本地内存数据库与模拟外部接口生成，仅用于界面验收，不代表生产账号真实经营数据。

## 七、部署与线上验证

- 2026-12-16：通过临时 bootstrap 工作流向生产 D1 应用 `0010_p03_operation_plan.sql`，校验查询确认 `operation_goals`、`operation_plans`、`operation_plan_items`、`operation_plan_reviews`、`operation_plan_task_links`、`operation_plan_events` 全部存在（run `49807860193` 成功）。
- 源码与文档提交：`5dca84c`（`feat(P03): implement phase 1 operation plan core`）；P00 delivery run `49808237391` 成功完成 `npm ci`、`npm test`、`npm run build`、`npm run deploy` 与生产冒烟。
- 临时工作流已清理：`0e64ba4`、`0ed75a2`。
- 线上冒烟：`https://ai-2.sorilo-uk.com` 首页 200、未登录受保护路由跳转 `/login`、`/products/plan?...` 返回 303 到 `/login?next=%2Fproducts%2Fplan`；生产页面交互依赖用户本人登录账号验证，未使用任何猜测凭据。