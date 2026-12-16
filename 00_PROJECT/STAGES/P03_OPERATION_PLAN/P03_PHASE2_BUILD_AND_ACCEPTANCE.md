# P03 第二次交付建设与验收记录

状态：**第二次（数据与知识、逆向推演、正向影响、AI/模板多方案、W05 五视图、统一六步流程与基础动态重规划）已完成代码、迁移、自动化测试、本地截图验收、生产 D1 迁移与 Worker 部署；P00 生产 verify/deploy/smoke 全部通过。**

对应唯一业务规范：[calendar-spec.md](calendar-spec.md)。第一次核心闭环记录见 [P03 第一次交付建设与验收记录](P03_PHASE1_BUILD_AND_ACCEPTANCE.md)。P04–P08 外部经营数据、P09 自动巡检与执行、P10 知识库仍未接入，页面与接口均如实标注，不伪造数据、不模拟 AI 结果。

## 一、第二次完成范围

- W07 数据与知识获取情况：按当前授权商品列出领星 ERP MCP 美国站 Listing 身份、AI-2 内部目标/方案/任务/报告、人工核实事实与规则的可用性、覆盖周期、质量与缺口；支持录入 9 类人工核实经营数据和 6 类运营规则；只有状态为“已核实”且在有效期内的规则会被 W08/W09 采用。
- W08 逆向推演：以生效目标周期、关键日期、目标售价/目标值与约束为锚点向前倒推；依据已核实规则计算前置窗口，未配置规则时输出目标周期候选窗口并标“待核实”，不预设通用平台天数；输出关键路径、依赖边、采用规则/事实、确定性冲突与数据缺口。
- W09 正向影响分析：对生效方案或候选方案重新执行确定性约束校验，区分冲突、提示、待核实缺口与信息；输出预算/广告预算/补货数量/目标折算日均等汇总与事项级直接/间接影响；缺历史价格弹性、流量转化或广告数据时不输出概率或收益预测。
- W10 多方案生成与比较：支持“程序模板候选（非 AI）”（确定性生成并明确标注来源）与已验证模型 AI 生成候选；按冲突数→提示数→缺口数→广告预算排序并给出推荐理由；候选保存为草稿/候选版本，存在确定性冲突时标 blocked 且不强行进入执行；比较表展示策略来源、预算/售价、可行性校验、推荐理由、取舍与假设缺口。
- W05 AI 计划分析五视图：综合判断、计划偏差、影响关系、调整建议、知识依据；无模型配置时不能模拟 AI，仅展示程序确定性校验与缺口；每次 AI 调用写入 `operation_ai_runs`，成功、失败与受阻原因可查；模型输出只作策略参考，不改变生效方案与任务。
- W06 统一六步新建计划：1 目标输入 → 2 数据与知识 W07 → 3 逆向推演 W08 → 4 正向影响 W09 → 5 多方案比较 W10 → 6 方案审核 W11；支持保存/审核目标、补充事实与规则、按最新数据重算、模板或 AI 生成候选、切换待评估候选、提交审核与批准/驳回。
- 基础动态重规划：在 W05 调整建议中执行按需巡检、生成调整候选；巡检覆盖任务逾期、计划事项过结束日期、核实售价偏离、库存低于安全库存、运行方案基于旧目标版本、待审核方案过期等确定性触发项；调整草案保留目标售价并记录价格偏差复核，不伪造调价；候选保持 candidate，需人工审核，批准后按第一次核心闭环逻辑切换版本、同步内部人工任务并将旧待执行任务标记待 P09 重核；不做自动定时巡检或外部平台写入。

## 二、数据模型与迁移

新增迁移：`migrations/0011_p03_phase2.sql`（5 张表 + 5 个索引，可重复执行，测试加载两次验证幂等）。

- `operation_data_facts`：人工核实经营数据，含 `fact_type`、标签、数值、单位、币种、观察日期、来源、凭证、口径备注与授权范围字段。
- `operation_rules`：人工规则注册表，含 `rule_type`、名称、`value_json`、来源、版本、状态（verified/candidate）、生效起止、适用条件与授权范围字段。
- `operation_plan_analyses`：W06 推演会话、W05 AI 分析与动态巡检记录，保存步骤、目标/方案关联、输入、逆向推演、正向影响、报告、候选批次、推荐与模型信息。
- `operation_ai_runs`：模型调用审计，记录用途、提供方、模型、状态、错误与提示摘要。
- `operation_plan_item_context`：方案事项的推演上下文快照。

所有 P03 第二次读写继续按当前登录管理员、连接、客户、店铺、站点、ASIN、SKU 解析授权范围；跨 scope 访问返回 403/不存在，不跨商品读取或改写。

## 三、页面与入口

- 产品计划主页面：`/products/plan?store=...&asin=...&sku=...`（新增“计划分析、推演与动态重规划”入口区、触发项计数与 AI 配置状态）。
- W05 计划分析：`&analysis=1&atab=summary|deviation|impact|suggestions|knowledge&aid=...&replan_id=...`
- W06 六步流程：`&wizard=1&wstep=1..6&aid=...&plan_id=...`
- W07 数据与知识：`&w07=1`
- 动态重规划：在 W05「4 调整建议」执行 `replan_scan`（按需巡检）与 `replan_draft`（生成调整草案）；生成后进入 W02 候选详情，经 W11 审核后切换。
- 主页面保留第一次核心闭环入口与旧版基础草稿兼容入口；新增能力不替代 W01/W02/W03/W04/W11–W15。

## 四、关键业务边界

1. 数据事实仅来自人工核实录入或已接入内部数据；P04–P08 经营数据与 P10 知识库未接入时标“缺失/待核实”，不填 0 冒充。
2. 规则只有在“已核实”、在有效期内并由当前商品范围录入时才用于日期推演；待核实规则只登记不采用。
3. AI 调用必须使用当前已验证模型配置；无模型时按钮禁用且提示不能模拟 AI；模板候选明确标注“非 AI”。
4. 所有候选方案、重规划草案均保持草稿/候选状态，不自动生效、不自动创建任务、不执行外部平台调价/改库存/活动申报。
5. 方案审核仍复用第一次核心闭环的版本校验、审批事务、幂等任务同步、旧任务 `plan_superseded` 标记与事件审计。

## 五、自动化测试与构建

- 测试文件：`test/foundation.test.mjs`，迁移 0001–0011（含幂等重复加载）。
- 第二次新增覆盖：W07 人工事实/规则校验与缺失；W08 无规则待核实与有规则日期；W09 冲突 blocked；W10 模板候选、blocked 与排序；W06 六步 GET/next/模板/AI/提交/审核；W05 五视图与 AI 调用成功/失败审计；动态巡检、重规划候选、审核切换与旧版归档；直接单测 `computeReversePlan`、`computeForwardImpact`、`generateTemplateCandidates`。
- 执行结果：本地 `npm test`（pass 1，fail 0）、`npm run build`、`npm run smoke` 通过；P00 生产 verify 作业再次执行 `npm ci`、`npm test`、`npm run build`、`npm run smoke` 全部成功。

## 六、截图验收（本地种子数据）

位于 `00_PROJECT/STAGES/P03_OPERATION_PLAN/screenshots/`：

- `p03-p2-overview-1440.png`：第二次桌面主页面（入口区、触发项计数与 AI 状态）。
- `p03-p2-overview-390.png`：390px 移动端页面。
- `p03-p2-w07-1440.png`：W07 数据与知识获取情况抽屉。
- `p03-p2-w06-step5-1440.png`：W06 步骤 5 W10 多方案比较（宽抽屉、模板+AI 候选）。
- `p03-p2-w06-step6-1440.png`：W06 步骤 6 W11 方案审核。
- `p03-p2-w09-1440.png`：W06 步骤 4 W09 正向影响分析。
- `p03-p2-w05-1440.png`：W05 AI 计划分析综合判断。
- `p03-p2-w05-suggestions-1440.png`：W05 调整建议（含动态巡检触发项）。

说明：截图为本地内存数据库与模拟模型/MCP 响应生成，用于界面验收，不代表生产账号真实经营数据；真实模型与外部数据以生产环境配置为准。

## 七、部署与线上验证

- 生产 D1 迁移：临时工作流 run `49815271548` 的第 6 步 `Apply D1 migration 0011` 成功，语句级执行并校验 5 张表 `operation_data_facts`、`operation_rules`、`operation_plan_analyses`、`operation_ai_runs`、`operation_plan_item_context` 均存在。
- 源码与截图提交：`c72a82ca`（`feat(P03): complete phase 2 AI planning and dynamic replanning`），包含 `src/p03_phase2.mjs`、`src/plans.mjs`、`src/worker.mjs`、`scripts/build.mjs`、`scripts/deploy.mjs`、`test/foundation.test.mjs`、`migrations/0011_p03_phase2.sql` 与 8 张第二次截图；仓库只保留 `.github/workflows/p00.yml` 正式工作流。
- P00 delivery run `49816933588` 在提交 `c72a82ca` 上成功完成：`verify` 作业（`npm ci`、`npm test`、`npm run build`、`npm run smoke`）与 `deploy` 作业（`npm run build`、`npm run deploy`、`npm run smoke`）全部 success，run 状态 completed/success（2026-12-16 14:14:39 UTC）。
- 临时工作流 run `49815271548` 的等待 P00 轮询脚本自身报错失败，但不影响已触发的 P00 部署结果；临时工作流已由 cleanup 提交 `2ca57bdf` 清理。
- 线上公开冒烟：`https://ai-2.sorilo-uk.com` 首页 200、未登录受保护路由跳转 `/login`、`/products/plan?...` 返回 303 到 `/login?next=%2Fproducts%2Fplan`；生产账号内的交互复验需用户本人登录态完成，未使用猜测凭据。
- 部署证据记录：[P03_PHASE2_DEPLOY_RUN.txt](P03_PHASE2_DEPLOY_RUN.txt)。
