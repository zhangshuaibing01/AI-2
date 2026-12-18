# AI-2 P05 关键词与广告阶段规划入口

状态：**P05 已完成建设、自动化测试、截图验收并生产上线（D1 迁移 0014，24 张表；Worker 已部署）。验收见 [P05_BUILD_AND_ACCEPTANCE.md](P05_KEYWORD_ADVERTISING/P05_BUILD_AND_ACCEPTANCE.md)，部署见 [P05_DEPLOY_RUN.txt](P05_KEYWORD_ADVERTISING/P05_DEPLOY_RUN.txt)。**

唯一完整详细设计依据：[第05页 keyword-ad-spec.md V2.1](P05_KEYWORD_ADVERTISING/keyword-ad-spec.md)，尤其第12–16节，同时保留V2.0原始业务基线。含八个规划区域（四个主区域、四个统一管理工作区内部页签、新建推广计划统一入口）、所需数据、来源、处理、功能、知识、问题、跨页联动、26项窗口及18项最低验收。原HTML、SVG及studio为视觉参考。

建设顺序：01关键词与广告概况、02 AI关键词与广告判断、03推广监控、04关键词库、05广告结构、06搜索词分析、07待优化事项、08新建推广计划。默认推广监控；03–06同一工作区内部切换，08为统一操作入口。以合理运营成本取得和维持有商业价值的自然排名，兼顾销量及利润，不单追求低ACOS。保留逐词自然及广告排名与活动真实关联的正式目标；真实接口、历史、字段、归因和位置粒度待验证。复用P03方案版本、09任务、08实际操作与复核；实际外部写入需独立授权。本文件只提供读取入口，不重复详细设计，不授予开发、资源或部署权限。

## 首批执行与验收

选择一个关键词，关联自然排名、广告排名与搜索词表现，形成一次优化候选。

- 数据与依赖：按 P12 的站点、广告账户、活动和归因窗口读取。引用 P03 目标与 P06 成本约束。
- 复验步骤：用同词不同活动核对花费与订单，剔除汇总行，缺失排名保留缺失。候选进入 P09 后能追溯到输入窗口和对象。

## 阶段资料归档位置

完整业务规范：[ keyword-ad-spec.md ](P05_KEYWORD_ADVERTISING/keyword-ad-spec.md)（唯一有效正文，原版本及业务内容不变）。原视觉与交互参考：[keyword-ad-reference.html](../../01_DASHBOARD/design/02_产品运营中心/03_关键词与广告/keyword-ad-reference.html)、[keyword-ad-reference.svg](../../01_DASHBOARD/design/02_产品运营中心/03_关键词与广告/keyword-ad-reference.svg)；`public/studio/` 对应预览保持原位。后续具体任务、实施记录、测试和验收按本阶段归档至 `00_PROJECT/STAGES/P05_KEYWORD_ADVERTISING/`，不在旧设计目录重复维护规范。

已完成归档：

- [建设与验收记录](P05_KEYWORD_ADVERTISING/P05_BUILD_AND_ACCEPTANCE.md)
- [生产部署运行记录](P05_KEYWORD_ADVERTISING/P05_DEPLOY_RUN.txt)
- 验收截图：`P05_KEYWORD_ADVERTISING/screenshots/`（18 张 PNG）
## 2026-12-18 父体关键词库
产品运营中心新增独立父体共享关键词库页签（竞品之后），原有 SKU 推广监控默认及广告子视图继续保留。增量规范与数据边界：[P05_PARENT_KEYWORD_LIBRARY.md](P05_KEYWORD_ADVERTISING/P05_PARENT_KEYWORD_LIBRARY.md)。
