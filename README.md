# AI-2 智能运营管理平台

AI-2 是独立的新线上软件项目，以本仓十二页设计作为开发基础。面向 Amazon 跨境电商，以真实经营数据、运营目标、AI 分析、动态计划、自动化巡检、实际操作复盘及审核知识形成持续运营闭环。目标是降低重复人工工作、及时发现偏差、协调推广/价格/利润/库存，并沉淀可复用的经营经验。

## 开发第一站

进入本仓后，先阅读根目录 [AGENTS.md](AGENTS.md)，再打开 **[00_PROJECT/00_START_HERE.md](00_PROJECT/00_START_HERE.md)**。该入口明确每一步读取的实际目录、十二页完整文件路径、参考原型、开发验收及后续接续顺序。

## 项目目的及开发入口

- [项目定位、建设目的与业务价值](00_PROJECT/01_OVERVIEW.md)：为什么建设、解决的现实运营问题、目标及业务闭环。
- [功能需求与业务规则](00_PROJECT/02_REQUIREMENTS.md)：十二页功能映射、统一业务对象、数据、AI、任务、知识与权限。
- [开发方向、交付与验收](00_PROJECT/03_IMPLEMENTATION_AND_ACCEPTANCE.md)：读取及保存位置、开发路线、独立 Cloudflare 运行方向、验收标准。

- [页面层级、导航与布局规范](00_PROJECT/04_PAGE_STRUCTURE_AND_LAYOUT.md)：明确六个一级模块、十二页归属、产品中心内部页签、内部视图与共享框架。

资料读取顺序以 00_PROJECT/00_START_HERE.md 为准：先项目定位与需求，再页面层级布局，再逐页详细规范及原型，最后开发路线与验收和当前实际代码。以本仓文档及真实代码为依据独立建设。

## 总体建设顺序

正式建设主线：P00 软件公共基础建设 → P01–P12 按01–12界面顺序开发 → P13 全软件联动与综合测试 → P14 正式上线与生产验收。底层公共服务与业务依赖按实际需要提前建设，不改变正式页面顺序。先确定总纲，再逐级制定阶段、页面、功能规划及 Codex 执行任务。

完整阶段表与顺序约束见 [开发方向、交付与验收第3节](00_PROJECT/03_IMPLEMENTATION_AND_ACCEPTANCE.md#3-总体建设顺序用户确认的总纲)。

全局数据持久化与 MCP 额度管理（用户最新要求）：[数据存储规范及实施记录](00_PROJECT/STAGES/P00_MCP_DATA_PERSISTENCE.md)。

当前 P00 阶段规划：[软件公共基础建设（七项必建及最低验收）](00_PROJECT/STAGES/P00_FOUNDATION.md)。先让独立软件真实运行，再逐步完善各页业务功能。

P01 阶段入口：[运营工作台详细建设规划](00_PROJECT/STAGES/P01_WORKSPACE.md)，完整详细规范保存在 [第01页 home-spec.md](00_PROJECT/STAGES/P01_WORKSPACE/home-spec.md)。

P02 阶段入口：[产品经营分析详细建设规划](00_PROJECT/STAGES/P02_PRODUCT_OVERVIEW.md)，完整详细规范保存在 [第02页 product-spec.md](00_PROJECT/STAGES/P02_PRODUCT_OVERVIEW/product-spec.md)。

P03 阶段入口：[运营节奏与计划详细建设规划](00_PROJECT/STAGES/P03_OPERATION_PLAN.md)，完整详细规范保存在 [第03页 calendar-spec.md](00_PROJECT/STAGES/P03_OPERATION_PLAN/calendar-spec.md)。

P04 阶段入口：[市场与竞品详细建设规划](00_PROJECT/STAGES/P04_MARKET_COMPETITION.md)，完整详细规范保存在 [第04页 market-spec.md](00_PROJECT/STAGES/P04_MARKET_COMPETITION/market-spec.md)。

P05 阶段入口：[关键词与广告详细建设规划](00_PROJECT/STAGES/P05_KEYWORD_ADVERTISING.md)，完整详细规范保存在 [第05页 keyword-ad-spec.md](00_PROJECT/STAGES/P05_KEYWORD_ADVERTISING/keyword-ad-spec.md)。

P06 阶段入口：[价格与利润详细建设规划](00_PROJECT/STAGES/P06_PRICE_PROFIT.md)，完整详细规范保存在 [第06页 price-profit-spec.md](00_PROJECT/STAGES/P06_PRICE_PROFIT/price-profit-spec.md)。

P07 阶段入口：[库存与货件详细建设规划](00_PROJECT/STAGES/P07_INVENTORY_SHIPMENT.md)，完整详细规范保存在 [第07页 inventory-shipment-spec.md](00_PROJECT/STAGES/P07_INVENTORY_SHIPMENT/inventory-shipment-spec.md)。

P08 阶段入口：[运营记录详细建设规划](00_PROJECT/STAGES/P08_OPERATION_RECORD.md)，完整详细规范保存在 [第08页 operation-record-spec.md](00_PROJECT/STAGES/P08_OPERATION_RECORD/operation-record-spec.md)。

P11 阶段入口：[AI 智能中心详细建设规划](00_PROJECT/STAGES/P11_AI_CENTER.md)，完整详细规范保存在 [第11页 ai-center-spec.md](00_PROJECT/STAGES/P11_AI_CENTER/ai-center-spec.md)。P09、P10、P12已确认，P11 V1.5第21–23节补充P09/P10/P12联动；P09 V2.6第26–27节补充P10/P12联动，P10 V1.3第24节补充P12联动；P00–P14全部15个阶段总体规划已确认归档，正式建设顺序不变。总体规划完成不代表实际开发及生产验收完成。

P09 阶段入口：[任务与巡检中心详细建设规划](00_PROJECT/STAGES/P09_TASK_INSPECTION.md)，完整详细规范保存在 [第09页 task-inspection-spec.md](00_PROJECT/STAGES/P09_TASK_INSPECTION/task-inspection-spec.md)。

P10 阶段入口：[运营知识库详细建设规划](00_PROJECT/STAGES/P10_KNOWLEDGE_BASE.md)，完整详细规范保存在 [第10页 knowledge-spec.md](00_PROJECT/STAGES/P10_KNOWLEDGE_BASE/knowledge-spec.md)。

P12 阶段入口：[软件对接中心详细建设规划](00_PROJECT/STAGES/P12_INTEGRATION_CENTER.md)，当前完整详细规范为 [第12页 V1.2](00_PROJECT/STAGES/P12_INTEGRATION_CENTER/integration-center-spec-v1.2.md)，[V1.1 历史版本](00_PROJECT/STAGES/P12_INTEGRATION_CENTER/integration-center-spec.md) 同目录原样保留。

P13 阶段入口：[全软件联动与综合测试规划](00_PROJECT/STAGES/P13_SYSTEM_INTEGRATION.md)，包含九区域、45组测试、10条端到端场景、369项窗口追踪基线及30项综合验收。规划归档不等于实际测试完成。

P14 阶段入口：[正式上线与生产验收规划](00_PROJECT/STAGES/P14_PRODUCTION_RELEASE.md)，包含九区域、45组生产事项、10项生产场景、36项最终验收及长期维护。下一步按明确授权逐阶段、逐功能拆分Codex实际执行任务，先核实已实施功能及验收证据，避免重复建设。

## 设计及读取位置

- [`00_PROJECT/STAGES/`](00_PROJECT/STAGES/README.md)：P00–P14阶段入口、P01–P12各阶段子目录当前完整业务规范及历史版本、后续任务与验收资料。
- `01_DASHBOARD/design/`：原HTML交互参考、SVG视觉参考及旧规范迁移指引；不保存完整业务规范副本。
- `public/studio/`：十二页交互预览（1.html 至 12.html、对应 JS 及 review.js），用于新项目前端开发参考。原型使用虚构演示数据，不代表正式业务功能。

## 六个一级模块与十二页归属

| 一级导航 | 业务页面 |
|---|---|
| 运营工作台 | 01 运营工作台（登录默认首页） |
| 产品运营中心 | 02 产品经营分析（默认，原运营总览）、产品综合诊断、03 运营节奏与计划、04 市场与竞品、05 关键词与广告、06 价格与利润、07 库存与货件、08 运营记录；另有关联任务页签（复用09） |
| 任务与巡检中心 | 09 任务与巡检中心 |
| 运营知识库 | 10 运营知识库 |
| AI 智能中心 | 11 AI 智能中心 |
| 软件对接中心 | 12 软件对接中心 |

十二页是业务设计编号，不是十二个一级导航。02–08共享产品目录、产品身份及十一个内部页签；09–12各自的内部视图同样归属本模块。正式导航以[页面层级规范](00_PROJECT/04_PAGE_STRUCTURE_AND_LAYOUT.md)为依据，原型编号选择器仅供设计预览。

以各页 Markdown 规范理解业务逻辑，HTML 和 SVG 作为交互及视觉参考，允许在保持业务目标的基础上优化。AI-2 后续独立开发、测试、配置及部署；生产 Worker、数据库、域名、凭证及自动部署配置均独立建设。实际 Cloudflare 资源、AI 和外部软件连接需另行配置验证。当前仅同步设计资产，不表示已开发或上线。
