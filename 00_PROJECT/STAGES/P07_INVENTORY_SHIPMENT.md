# AI-2 P07 库存与货件阶段规划入口

状态：**P07 已完成代码、迁移（0016）、自动化测试、本地构建、截图验收与文档归档；生产部署与冒烟见 [P07_DEPLOY_RUN.txt](P07_INVENTORY_SHIPMENT/P07_DEPLOY_RUN.txt)。** 建设与验收记录见 [P07_BUILD_AND_ACCEPTANCE.md](P07_INVENTORY_SHIPMENT/P07_BUILD_AND_ACCEPTANCE.md)。

唯一完整详细设计依据：[第07页 inventory-shipment-spec.md V1.1](P07_INVENTORY_SHIPMENT/inventory-shipment-spec.md)，尤其第15–19节，同时保留V1.0原始业务基线。八个规划区域（四个主区域、四个统一工作区内部页签、统一新建补货入口）、所需数据、来源、处理、功能、知识、问题、跨页联动、28项窗口及20项最低验收。原HTML、SVG及studio保留为视觉参考。

建设顺序：01库存与货件概况、02 AI库存与供应链判断、03库存预测（默认）、04补货计划、05货件跟踪、06库龄与成本、07库存与货件预警、08新建补货计划。逐日计算需求与有效可售供应、风险、补货量与最晚启动，分批及费用、接收转可售去重。保留45天需求1160、310件候选补货、28天总周期。候选、预测及实际严格区分。复用P02、P03、P04–06共享预测及约束、09任务与08实际复核；真实接口、成本、时效及规则待验证，外部采购、货件、物流需独立授权。本文件只提供入口，不重复详细设计，不授权开发、资源或部署。

## 首批执行与验收

选择一个 SKU，将可售量、在途货件、到货日期与需求预测关联，生成补货候选。

- 数据与依赖：按 P12 的店铺、仓库和货件明细去重，引用 P03 计划需求。
- 复验步骤：模拟分批到货和延期，检查在途转可售时没有重复计入。缺货日与补货建议随输入变化，实际采购须另有执行记录。

## 阶段资料归档位置

完整业务规范：[ inventory-shipment-spec.md ](P07_INVENTORY_SHIPMENT/inventory-shipment-spec.md)（唯一有效正文，原版本及业务内容不变）。原视觉与交互参考：[inventory-shipment-reference.html](../../01_DASHBOARD/design/02_产品运营中心/05_库存与货件/inventory-shipment-reference.html)、[inventory-shipment-reference.svg](../../01_DASHBOARD/design/02_产品运营中心/05_库存与货件/inventory-shipment-reference.svg)；`public/studio/` 对应预览保持原位。后续具体任务、实施记录、测试和验收按本阶段归档至 `00_PROJECT/STAGES/P07_INVENTORY_SHIPMENT/`，不在旧设计目录重复维护规范。
