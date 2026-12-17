# AI-2 P00–P14 阶段建设资料统一入口

2026-12-16：用户确认迁移十二页完整业务规范至本目录下对应阶段子目录。原规范版本、章节、窗口、验收及实际工程保持，只有路径及引用变化。以下为完整业务规范统一入口；同一阶段如有独立历史版本，以明确标识的当前版本为建设依据；阶段入口文件保留原有内容、任务边界及历史证据。旧 `01_DASHBOARD/design/` 只保留 HTML/SVG 视觉交互参考与历史 Markdown 链接迁移指引，不保存完整业务副本。`public/studio/` 原型不变。

## 当前进度与接续顺序

以 [da18f4e](https://github.com/zhangshuaibing01/AI-2/commit/da18f4e29e423aa27c4f6aee2565ed4b7bdce462) 为本轮核对基线。阶段入口记录进度，子目录规范定义完整业务要求。阶段入口的首批任务用于安排实施，阶段关闭仍逐项核对完整规范。

| 范围 | 已有依据 | 接下来交付 |
|---|---|---|
| P00 | [验收通过](P00_ACCEPTANCE.md) | 变更公共服务时回归登录、隔离、迁移与部署 |
| P01 | [导航、范围选择、创建任务已有交付记录](P01_WORKSPACE.md)，统计和队列已有代码 | 先核对板块04统计与明细，再接板块05人工处理 |
| P02–P08 | 各页有完整设计 | 按页面顺序建设，先用一个已授权商品验证跨页身份、计划和复盘 |
| P09–P12 | P01 已使用任务队列、模型及领星连接，完整阶段验收待做 | 先提供前序页面所需的最小能力，各阶段再验收完整功能 |
| P13、P14 | 已归档综合测试和生产验收规划 | P13 形成候选版本及问题清单，P14 按同一版本核验上线结果 |

## 如何拆分和验收任务

1. 从阶段入口选一个用户操作，注明对应规范章节、依赖的数据和权限、预期可见结果。依赖暂缺时列明受阻项，先完成可独立验证的操作。
2. 对跨页操作，保存可复查的对象标识、范围、业务日期、数据来源及版本。由数据所属模块提供统一查询，消费页面复用同一结果。切换范围后重新鉴权并丢弃旧响应。
3. 在对应阶段记录提交号、测试环境、步骤、预期与实测、证据链接、未通过原因及复验条件。区分隔离测试、真实只读验证和已授权的实际操作。样例数据仅用于隔离测试。
4. 缺少必要证据时标记待验证。上游字段、规则或模型版本变化时，按影响范围重跑关联用例，并将结果链接回原阶段。

## 阶段目录

| 阶段 | 建设内容 | 阶段入口 | 完整业务规范 |
|---|---|---|---|
| P00 | 软件公共基础 | [P00_FOUNDATION.md](P00_FOUNDATION.md) | 阶段文件；[历史验收](P00_ACCEPTANCE.md) |
| P01 | 运营工作台 | [P01_WORKSPACE.md](P01_WORKSPACE.md) | [home-spec.md](P01_WORKSPACE/home-spec.md) |
| P02 | 运营总览 | [P02_PRODUCT_OVERVIEW.md](P02_PRODUCT_OVERVIEW.md) | [product-spec.md](P02_PRODUCT_OVERVIEW/product-spec.md) |
| P03 | 运营节奏与计划 | [P03_OPERATION_PLAN.md](P03_OPERATION_PLAN.md) | [calendar-spec.md](P03_OPERATION_PLAN/calendar-spec.md) |
| P04 | 市场与竞品 | [P04_MARKET_COMPETITION.md](P04_MARKET_COMPETITION.md) | [market-spec.md](P04_MARKET_COMPETITION/market-spec.md) |
| P05 | 关键词与广告 | [P05_KEYWORD_ADVERTISING.md](P05_KEYWORD_ADVERTISING.md) | [keyword-ad-spec.md](P05_KEYWORD_ADVERTISING/keyword-ad-spec.md) |
| P06 | 价格与利润 | [P06_PRICE_PROFIT.md](P06_PRICE_PROFIT.md) | [price-profit-spec.md](P06_PRICE_PROFIT/price-profit-spec.md) |
| P07 | 库存与货件 | [P07_INVENTORY_SHIPMENT.md](P07_INVENTORY_SHIPMENT.md) | [inventory-shipment-spec.md](P07_INVENTORY_SHIPMENT/inventory-shipment-spec.md) |
| P08 | 运营记录 | [P08_OPERATION_RECORD.md](P08_OPERATION_RECORD.md) | [operation-record-spec.md](P08_OPERATION_RECORD/operation-record-spec.md) |
| P09 | 任务与巡检中心 | [P09_TASK_INSPECTION.md](P09_TASK_INSPECTION.md) | [task-inspection-spec.md](P09_TASK_INSPECTION/task-inspection-spec.md) |
| P10 | 运营知识库 | [P10_KNOWLEDGE_BASE.md](P10_KNOWLEDGE_BASE.md) | [knowledge-spec.md](P10_KNOWLEDGE_BASE/knowledge-spec.md) |
| P11 | AI智能中心 | [P11_AI_CENTER.md](P11_AI_CENTER.md) | [ai-center-spec.md](P11_AI_CENTER/ai-center-spec.md) |
| P12 | 软件对接中心 | [P12_INTEGRATION_CENTER.md](P12_INTEGRATION_CENTER.md) | [V1.2 当前完整规范](P12_INTEGRATION_CENTER/integration-center-spec-v1.2.md)；[V1.1 历史版本](P12_INTEGRATION_CENTER/integration-center-spec.md) |
| P13 | 全软件联动与综合测试 | [P13_SYSTEM_INTEGRATION.md](P13_SYSTEM_INTEGRATION.md) | 阶段文件 |
| P14 | 正式上线与生产验收 | [P14_PRODUCTION_RELEASE.md](P14_PRODUCTION_RELEASE.md) | 阶段文件 |

后续 Codex：先读 [AGENTS.md](../../AGENTS.md)、[README.md](../../README.md)、[统一读取路线](../00_START_HERE.md)、[总体建设与验收](../03_IMPLEMENTATION_AND_ACCEPTANCE.md)，再进入相应阶段，读阶段入口及完整规范和必要视觉参考。逐阶段拆分实际任务、依赖、进度、测试及验收，新增资料按阶段归档；已存在的验收文件及后续公共 TESTING/、PRODUCTION/ 按总纲引用，不重复维护。先核实际代码、最新提交及真实证据，规划归档非实际开发完成，不因迁移启动部署、资源创建或外部经营操作。
