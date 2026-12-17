# AI-2 开发入口与资料读取顺序 V1.0

适用对象：进入 AI-2 仓库的新 Codex 任务、开发人员及后续接续任务。
项目唯一工作仓库：zhangshuaibing01/AI-2，https://github.com/zhangshuaibing01/AI-2.git 。本文是资料读取路线，不是新增功能或上线授权。

## 第0步：确认当前工作环境
从仓库根目录开始，先读 AGENTS.md 和 README.md。核对 git remote -v、git status、当前分支及 HEAD，核实远端 main 最新状态和已有开发成果。若已有进行中的任务、未提交改动或开发分支，先了解其范围，不直接覆盖、重置或另起重复项目。开发及部署范围限定在 AI-2 独立资源。

## 第1步：理解为什么建设及要实现什么
进入 00_PROJECT/，按照以下顺序完整读取，不仅浏览标题：

| 顺序 | 从仓库根目录起的准确文件路径 | 读取目标 |
|---|---|---|
| 1 | [00_PROJECT/01_OVERVIEW.md](01_OVERVIEW.md) | 项目目的、要解决的运营问题、业务价值、运营闭环与独立项目边界 |
| 2 | [00_PROJECT/02_REQUIREMENTS.md](02_REQUIREMENTS.md) | 十二页功能范围、统一业务对象、数据、计划、任务、知识、AI 及权限 |
| 3 | [00_PROJECT/04_PAGE_STRUCTURE_AND_LAYOUT.md](04_PAGE_STRUCTURE_AND_LAYOUT.md) | 六个一级模块、02–08产品工作空间、八个内部页签（含关联任务）、各页位置及布局、路由建议和导航验收 |

先建立全局业务关系和页面树，再阅读详细页面设计。十二个编号是十二个主要业务视图，不是十二个一级菜单。第02页是产品运营中心默认页；03–08在其内部切换，共享产品上下文；关联任务复用09，不新增第13页。01、09、10、11、12为另外五个一级模块。

## 第2步：逐页完整读取十二份业务设计规范
进入 [00_PROJECT/STAGES/](STAGES/README.md)。按01–12编号读取相应阶段子目录中的唯一完整 Markdown 业务规范；对应 HTML/SVG 仍在 `01_DASHBOARD/design/`，按下列链接查看。按01–12的编号读取下面的 Markdown 文件，理解页面目标、板块、按钮、交互、数据来源、计算、后台逻辑、异常、权限及跨页联动。读取顺序用于建立完整业务理解；正式页面建设同样按01–12推进，但底层依赖的建设顺序可按实际需要提前，以第4步所指总纲为准。

### 01 运营工作台
- 业务规范：[home-spec.md](STAGES/P01_WORKSPACE/home-spec.md)（V1.1，第8–12节为用户确认的八个板块详细业务设计、数据来源、知识、问题及窗口规范；原型为视觉基线）。
- 交互参考：[home-reference.html](../01_DASHBOARD/design/01_运营工作台/home-reference.html)
- 本页原始归档无 SVG；视觉对照使用 HTML。
- 业务规范完整路径：`00_PROJECT/STAGES/P01_WORKSPACE/home-spec.md`

### 02 运营总览
- 业务规范：[product-spec.md](STAGES/P02_PRODUCT_OVERVIEW/product-spec.md)（V1.2，第7–11节为用户确认的九个板块详细业务设计、数据、知识、问题、窗口及验收规范；原型为视觉基线）。
- 交互参考：[product-reference.html](../01_DASHBOARD/design/02_产品运营中心/product-reference.html)
- 视觉参考：[product-reference.svg](../01_DASHBOARD/design/02_产品运营中心/product-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P02_PRODUCT_OVERVIEW/product-spec.md`

### 03 运营节奏与计划
- 业务规范：[calendar-spec.md](STAGES/P03_OPERATION_PLAN/calendar-spec.md)（V5.3，第10–14节为用户确认的五个主板块、统一新建计划流程、九个运营维度、窗口、知识、问题及验收规范；保留V5.2原始基线）。
- 交互参考：[calendar-reference.html](../01_DASHBOARD/design/02_产品运营中心/01_计划与日历/calendar-reference.html)
- 视觉参考：[calendar-reference.svg](../01_DASHBOARD/design/02_产品运营中心/01_计划与日历/calendar-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P03_OPERATION_PLAN/calendar-spec.md`

### 04 市场与竞品
- 业务规范：[market-spec.md](STAGES/P04_MARKET_COMPETITION/market-spec.md)（V1.3，第10–14节为用户确认的五个规划区域、市场需求计算口径、窗口、数据、知识、问题及验收规范；保留V1.2原始基线）。
- 交互参考：[market-reference.html](../01_DASHBOARD/design/02_产品运营中心/02_市场与竞品/market-reference.html)
- 视觉参考：[market-reference.svg](../01_DASHBOARD/design/02_产品运营中心/02_市场与竞品/market-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P04_MARKET_COMPETITION/market-spec.md`

### 05 关键词与广告
- 业务规范：[keyword-ad-spec.md](STAGES/P05_KEYWORD_ADVERTISING/keyword-ad-spec.md)（V2.1，第12–16节为用户确认的八个规划区域、数据及知识、26项窗口、跨页联动和18项验收规范；保留V2.0原始基线）。
- 交互参考：[keyword-ad-reference.html](../01_DASHBOARD/design/02_产品运营中心/03_关键词与广告/keyword-ad-reference.html)
- 视觉参考：[keyword-ad-reference.svg](../01_DASHBOARD/design/02_产品运营中心/03_关键词与广告/keyword-ad-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P05_KEYWORD_ADVERTISING/keyword-ad-spec.md`

### 06 价格与利润
- 业务规范：[price-profit-spec.md](STAGES/P06_PRICE_PROFIT/price-profit-spec.md)（V1.3，第13–17节为用户确认的九个规划区域、数据、知识、计算口径、28项窗口及19项验收规范；保留V1.2原始基线）。
- 交互参考：[price-profit-reference.html](../01_DASHBOARD/design/02_产品运营中心/04_价格与利润/price-profit-reference.html)
- 视觉参考：[price-profit-reference.svg](../01_DASHBOARD/design/02_产品运营中心/04_价格与利润/price-profit-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P06_PRICE_PROFIT/price-profit-spec.md`

### 07 库存与货件
- 业务规范：[inventory-shipment-spec.md](STAGES/P07_INVENTORY_SHIPMENT/inventory-shipment-spec.md)（V1.1，第15–19节为用户确认的八个规划区域、数据、知识、逐日预测、补货及供应链计算、28项窗口与20项验收规范；保留V1.0原始基线）。
- 交互参考：[inventory-shipment-reference.html](../01_DASHBOARD/design/02_产品运营中心/05_库存与货件/inventory-shipment-reference.html)
- 视觉参考：[inventory-shipment-reference.svg](../01_DASHBOARD/design/02_产品运营中心/05_库存与货件/inventory-shipment-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P07_INVENTORY_SHIPMENT/inventory-shipment-spec.md`

### 08 运营记录
- 业务规范：[operation-record-spec.md](STAGES/P08_OPERATION_RECORD/operation-record-spec.md)（V1.2，第13–17节为用户确认的七个规划区域、数据及知识、运营记录/复盘/经验验证、28项窗口及22项验收规范；保留V1.1原始基线）。
- 交互参考：[operation-record-reference.html](../01_DASHBOARD/design/02_产品运营中心/06_运营记录/operation-record-reference.html)
- 视觉参考：[operation-record-reference.svg](../01_DASHBOARD/design/02_产品运营中心/06_运营记录/operation-record-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P08_OPERATION_RECORD/operation-record-spec.md`

### 09 任务与巡检中心
- 业务规范：[task-inspection-spec.md](STAGES/P09_TASK_INSPECTION/task-inspection-spec.md)（V2.6，保留第21–25节九区域、54窗口、32项验收；第26–27节补充P10/P12联动）。
- 交互参考：[task-inspection-reference.html](../01_DASHBOARD/design/03_任务与巡检中心/task-inspection-reference.html)
- 视觉参考：[task-inspection-reference.svg](../01_DASHBOARD/design/03_任务与巡检中心/task-inspection-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P09_TASK_INSPECTION/task-inspection-spec.md`

### 10 运营知识库
- 业务规范：[knowledge-spec.md](STAGES/P10_KNOWLEDGE_BASE/knowledge-spec.md)（V1.3，保留第19–23节九区域、52窗口及30项验收；第24节补充P12联动）。
- 交互参考：[knowledge-reference.html](../01_DASHBOARD/design/04_运营知识库/knowledge-reference.html)
- 视觉参考：[knowledge-reference.svg](../01_DASHBOARD/design/04_运营知识库/knowledge-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P10_KNOWLEDGE_BASE/knowledge-spec.md`

### 11 AI 智能中心
- 业务规范：[ai-center-spec.md](STAGES/P11_AI_CENTER/ai-center-spec.md)（V1.5，保留第16–20节七区域、32窗口及26项验收；第21–23节补充P09/P10/P12联动）。
- 交互参考：[ai-center-reference.html](../01_DASHBOARD/design/05_AI智能中心/ai-center-reference.html)
- 视觉参考：[ai-center-reference.svg](../01_DASHBOARD/design/05_AI智能中心/ai-center-reference.svg)
- 业务规范完整路径：`00_PROJECT/STAGES/P11_AI_CENTER/ai-center-spec.md`

### 12 软件对接中心
- 当前业务规范：[integration-center-spec-v1.2.md](STAGES/P12_INTEGRATION_CENTER/integration-center-spec-v1.2.md)（V1.2，完整继承第1–23节，新增第24节数据源分类、领星商品准入与 P02 前置联动）。[V1.1 历史版本](STAGES/P12_INTEGRATION_CENTER/integration-center-spec.md) 同目录保留。
- 交互参考：[integration-center-reference.html](../01_DASHBOARD/design/06_软件对接中心/integration-center-reference.html)
- 视觉参考：[integration-center-reference.svg](../01_DASHBOARD/design/06_软件对接中心/integration-center-reference.svg)
- 当前业务规范完整路径：`00_PROJECT/STAGES/P12_INTEGRATION_CENTER/integration-center-spec-v1.2.md`

读取每页 Markdown 后，可对应查看同目录、同前缀 HTML 与 SVG，理解视觉和操作方式。原型数据、阈值及账号仅供演示；不作为已实现的 AI-2 功能或正式运营规则。建议记录每页的业务需求、数据依赖、规则、按钮动作、AI能力、跨页引用及待确认项。

## 第3步：读取整套交互原型
进入 public/studio/，检查 1.html 至 12.html、对应 1.js 至 12.js，以及公共 review.js。编号与第2步页面一致。优先理解公共脚本、页面切换、交互方式和示例状态，必要时在云端浏览器渲染查看。
这些是历史设计预览，不是正式应用。预览的十二页编号选择器不作为正式一级菜单；示例数据不进入正式业务。正式界面采用 AI-2 品牌及第1步确认的共享框架，允许优化实现。

## 第4步：读取开发路线及验收要求
返回 00_PROJECT/，完整读取 [03_IMPLEMENTATION_AND_ACCEPTANCE.md](03_IMPLEMENTATION_AND_ACCEPTANCE.md)。明确 P00–P14 总体建设顺序、技术与文件保存位置、云端运行方式、实施依赖、测试、验收与上线边界。第3节为正式建设顺序的统一依据。随后读取当前阶段规划：P00 见 [STAGES/P00_FOUNDATION.md](STAGES/P00_FOUNDATION.md)，仅建设七项最小必要基础，按其验收标准判断阶段完成；P01 见 [STAGES/P01_WORKSPACE.md](STAGES/P01_WORKSPACE.md)，按入口读取第01页详细业务设计；P02 见 [STAGES/P02_PRODUCT_OVERVIEW.md](STAGES/P02_PRODUCT_OVERVIEW.md)，按入口读取第02页详细业务设计；P03 见 [STAGES/P03_OPERATION_PLAN.md](STAGES/P03_OPERATION_PLAN.md)，按入口读取第03页详细业务设计；P04 见 [STAGES/P04_MARKET_COMPETITION.md](STAGES/P04_MARKET_COMPETITION.md)，按入口读取第04页详细业务设计；P05 见 [STAGES/P05_KEYWORD_ADVERTISING.md](STAGES/P05_KEYWORD_ADVERTISING.md)，按入口读取第05页详细业务设计；P06 见 [STAGES/P06_PRICE_PROFIT.md](STAGES/P06_PRICE_PROFIT.md)，按入口读取第06页详细业务设计；P07 见 [STAGES/P07_INVENTORY_SHIPMENT.md](STAGES/P07_INVENTORY_SHIPMENT.md)，按入口读取第07页详细业务设计；P08 见 [STAGES/P08_OPERATION_RECORD.md](STAGES/P08_OPERATION_RECORD.md)，按入口读取第08页详细业务设计；P09 见 [STAGES/P09_TASK_INSPECTION.md](STAGES/P09_TASK_INSPECTION.md)，按入口读取第09页详细业务设计；P10 见 [STAGES/P10_KNOWLEDGE_BASE.md](STAGES/P10_KNOWLEDGE_BASE.md)，按入口读取第10页详细业务设计；P11 见 [STAGES/P11_AI_CENTER.md](STAGES/P11_AI_CENTER.md)，按入口读取第11页详细业务设计；P12 见 [STAGES/P12_INTEGRATION_CENTER.md](STAGES/P12_INTEGRATION_CENTER.md)，按入口读取第12页详细业务设计；P13 见 [STAGES/P13_SYSTEM_INTEGRATION.md](STAGES/P13_SYSTEM_INTEGRATION.md)，读取九区域、45组综合测试、10条端到端场景、30项验收及P14准入；P14 见 [STAGES/P14_PRODUCTION_RELEASE.md](STAGES/P14_PRODUCTION_RELEASE.md)，读取九区域、45组生产事项、10项生产场景、36项最终验收、发布恢复及维护；P00–P14全部15个阶段总体规划已确认归档，P09、P10、P11已补充P12实际接口联动，正式建设顺序不变。下一步按用户明确任务逐阶段、逐功能拆分Codex实际执行任务，先核查最新实际代码、阶段验收、并行任务及缺口，不重复开发或自动启动部署。
目标是独立线上软件，不是只生成页面或交付 GitHub 代码。实际 Cloudflare 资源、域名、D1、凭证、模型和外部接口以当前 AI-2 可验证配置及用户授权为准。

## 第5步：核对实际源码和接续记录后开展工作
检查当前仓库文件树，按实际存在内容读取后续新增的架构、决策、进度、任务、交接、资源登记及测试报告（00_PROJECT/），并检查实际前端、src/、05_DATA/migrations/、tests/、scripts/、.github/workflows/、构建和部署配置。初始设计基线尚无这些正式实现；不存在的文件属于待建设项，不猜测其内容。后续接续时按 GitHub 最新代码、进度报告和实际验证结果判断从哪里继续，避免重复开发。
先依据03文档第3节的 P00–P14 建设总纲制定阶段规划，再逐级细化页面、功能及 Codex 执行任务。正式页面按01–12推进，底层公共服务及业务依赖可按实际需要提前建设，不改变正式页面建设主线。原始设计留作基线，改进记录原因及影响。不要只停在计划或原型；在当前任务及授权范围内继续实际开发和验证。

## 第6步：成果保存及后续恢复
正式前端、后端、数据库迁移、测试、CI/CD及云端配置按03文档建议的位置或实际选定目录保存。架构决策、实现矩阵、接口能力缺口、开发进度、测试证据及交接说明统一保存在 00_PROJECT/，并从本入口或 README 链接到实际新增文件。每次阶段交付注明分支、Commit、文件、功能状态、优化原因、测试结果、阻塞、下一步及需要的授权。
新任务从根目录 AGENTS.md → README.md → 本文件重新定位，读取必要的基线及最新接续记录。既有开发成果与最新用户确认需求共同决定下一步。对于布局或技术实现可自主优化；核心业务目标、页面归属和安全边界变更按用户确认处理。

## 阶段资料统一管理（2026-12-16）

唯一阶段总入口：[STAGES/README.md](STAGES/README.md)。P00–P14入口文件保持原路径；P01–P12完整规范位于对应同名阶段子目录，原版本、章节及验收内容不变。后续任务、依赖、进度与证据按阶段归档。旧design规范路径只提供迁移指引；原HTML/SVG、studio保留。独立历史版本原样保留，后续建设以阶段入口指定的当前完整版本为准，不在多个位置重复维护当前正文。
