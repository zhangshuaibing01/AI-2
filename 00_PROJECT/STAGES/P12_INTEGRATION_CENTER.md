# AI-2 P12 软件对接中心阶段规划入口

状态：用户已确认详细业务设计，已有 P01 领星连接与范围选择交付记录，详见 [P01](P01_WORKSPACE.md)；P12 V1.1（五页签/55窗口/36项验收）与 V1.2 第24节（数据源分类、领星商品识别、默认关闭准入、P02 档案/诊断联动）已完成代码、0017 迁移、自动化测试、构建、22 张截图、真实授权领星只读复验及验收文档归档，详见 [P12_BUILD_AND_ACCEPTANCE.md](P12_INTEGRATION_CENTER/P12_BUILD_AND_ACCEPTANCE.md) 与 [P12_DEPLOY_RUN.txt](P12_INTEGRATION_CENTER/P12_DEPLOY_RUN.txt)。正式P00–P14建设顺序不变；P00–P14 规划已归档，见 [P14](P14_PRODUCTION_RELEASE.md)。P13见[全软件联动与综合测试](P13_SYSTEM_INTEGRATION.md)。

当前完整设计依据：[第12页 V1.2](P12_INTEGRATION_CENTER/integration-center-spec-v1.2.md)；[历史 V1.1](P12_INTEGRATION_CENTER/integration-center-spec.md) 原文件不变。V1.2 继承第1–23节并新增第24节（2026-12-17 用户确认）：数据源分类、多账号备注、领星 MCP 店铺及父子 ASIN/SKU 分类汇总、默认关闭的产品准入开关、开启后专属档案与 P02 诊断联动。Amazon API 下分 SP-API、Ads API，Amazon 商品筛选待定。P02 自身升级仍待独立审核；先提供 P12 前置准入服务，不改变正式页面建设顺序。五个内部页签（软件接入默认、客户与店铺、数据能力与映射、接口权限、测试与运行记录），九区域、55窗口、36项验收，不增加一级业务页面或独立数据质量页。

九区域：外部软件及连接、客户店铺商品身份、API/MCP工具发现、标准指标能力映射、全软件数据需求覆盖、多源主备及共享、三方向权限、六层真实测试与独立准确性、运行质量及恢复成本。建议建设顺序：连接安全→身份映射→真实工具发现→标准指标能力→基础真实数据→专业缺口→主备批量共享→独立权限及受控操作→运行质量与全软件联动。优先真实已授权ERP及一个商品的只读端到端链，不用模拟数据或改价广告代替验收。

服务01–11，复用03有效计划、04–07专业模型、08实际操作；[P09 V2.6第27节](P09_TASK_INSPECTION/task-inspection-spec.md)实际任务数据、权限及恢复，[P10 V1.3第24节](P10_KNOWLEDGE_BASE/knowledge-spec.md)研究工具、指标及规则验证，[P11 V1.5第23节](P11_AI_CENTER/ai-center-spec.md)共享连接、实际工具、AI映射及数据授权。真实身份严格隔离，统一指标能力ID，实际/估算/预测/缺失/零区分；对外网关仅自身业务工具不代理上游；连接/内部审批不授外部写入，实际执行须09独立授权及回读；外部原始报表按需读取。候选软件、接口、字段、费用、限制、真实数据准确性、技术实现、实际写权限及证据保留范围待验证或确认。仅归档设计，不授权改代码、数据库、凭证、云资源、付费调用、实际经营操作或部署。

## 首批执行与验收

复用现有领星连接，先依 V1.2 第24节核验备注、授权店铺及真实商品分类/统计，默认关闭商品；经人工开启一个已授权商品后验证唯一产品档案、初始诊断任务及一项可追溯指标供 P02 读取，未接入的能力如实标记。

- 数据与依赖：依次验证连接、工具、授权身份、返回字段、业务口径和独立样本。记录指标 ID、单位、粒度、时间及映射版本。
- 复验步骤：用第二个已授权对象核对筛选是否生效，检查分页重复、空值和真实零值。缺少独立对照时标记准确性待复核。换密钥失败后复查原连接。

## 阶段资料归档位置

当前完整业务规范：[integration-center-spec-v1.2.md](P12_INTEGRATION_CENTER/integration-center-spec-v1.2.md)；历史版本：[integration-center-spec.md V1.1](P12_INTEGRATION_CENTER/integration-center-spec.md)（同目录独立保留，不修改）。原视觉与交互参考：[integration-center-reference.html](../../01_DASHBOARD/design/06_软件对接中心/integration-center-reference.html)、[integration-center-reference.svg](../../01_DASHBOARD/design/06_软件对接中心/integration-center-reference.svg)；`public/studio/` 对应预览保持原位。后续具体任务、实施记录、测试和验收按本阶段归档至 `00_PROJECT/STAGES/P12_INTEGRATION_CENTER/`，不在旧设计目录重复维护规范。


## SIF MCP 专项接入（2026-12-18）

见 [P12_SIF_MCP_INTEGRATION.md](P12_INTEGRATION_CENTER/P12_SIF_MCP_INTEGRATION.md)：W02 新增 SIF MCP 独立卡片，支持快速集成 URL 与密钥（Bearer），真实协议握手与工具目录、凭证轮换及隔离。保留 V1.2 原正文；OAuth 与业务能力真实映射待后续验证；不触发领星商品准入，也不主动发布生产。

## Apify 竞品商品详情验证（2026-12-19）

详见 [P12_APIFY_LISTING_VALIDATION.md](P12_INTEGRATION_CENTER/P12_APIFY_LISTING_VALIDATION.md)。用户确认优先试用 Apify 免费方案；先以单 ASIN 真实只读验证确认字段和实际成本，正式持久化接入与 Listing 优化页待真实样本验收。保持现有领星/SIF 接入不变，不自动采集、不购买套餐。
