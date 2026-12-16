# AI-2 P08 运营记录阶段规划入口

状态：用户已确认详细业务设计，尚未实施或验收。先完成P00–P07必要基础，再按界面顺序建设P08。

唯一完整详细设计依据：[第08页 operation-record-spec.md V1.2](P08_OPERATION_RECORD/operation-record-spec.md)，尤其第13–17节，同时保留V1.1原始业务基线。七个规划区域（四个主区域、三个统一工作区内部页签及新增记录入口），所需数据、来源、处理、功能、知识、问题、联动、28项窗口及22项最低验收。原HTML、SVG及studio保留为视觉参考。

建设顺序：01运营历史概况、02 AI运营历史总结、03运营时间轴（默认）、04效果复盘、05运营经验、06复盘与经验待办、07新增运营记录。严格区分实际操作、效果评价、候选及正式经验，四指标同源下钻；实际执行去重、原始目标与参数、观察节点、同口径前后对比、归因边界、失败案例、经验审核及复用验证形成闭环。复用P02、03–07、09任务、10知识、11模型及12接口。外部原始报表按需读取，具体量化证据持久化范围、观察规则及验证标准待确认，不授权删除历史或自动训练模型；外部操作需独立授权。本文件仅提供入口，不重复详细设计，不授权开发、资源或部署。

## 阶段资料归档位置

完整业务规范：[ operation-record-spec.md ](P08_OPERATION_RECORD/operation-record-spec.md)（唯一有效正文，原版本及业务内容不变）。原视觉与交互参考：[operation-record-reference.html](../../01_DASHBOARD/design/02_产品运营中心/06_运营记录/operation-record-reference.html)、[operation-record-reference.svg](../../01_DASHBOARD/design/02_产品运营中心/06_运营记录/operation-record-reference.svg)；`public/studio/` 对应预览保持原位。后续具体任务、实施记录、测试和验收按本阶段归档至 `00_PROJECT/STAGES/P08_OPERATION_RECORD/`，不在旧设计目录重复维护规范。
