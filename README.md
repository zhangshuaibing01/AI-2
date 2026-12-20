# AI-2 运营工作台

ChatGPT 通过已授权的 MCP 网关读取领星、SIF 和人工清单，负责诊断与策略。工作台负责准入、录入、报告、执行反馈与复盘。

- 登录后在系统管理中手动同步领星商品，按 ASIN 开启准入。仅支持已配置连接及美国站。没有后台采集和定时诊断。
- 人工清单按父体共享，经营要求、报告与任务按准入版本和 SKU 隔离。
- Node 24 运行 npm test 和 npm run build。main 发布工作台到 Cloudflare。网关独立部署，保留服务绑定、D1 和密钥。
- schema.sql 是现用 D1 空表结构，仅供新环境和测试使用。生产发布不重跑迁移，不执行数据清理。
- 至少保留一名已有管理员和有效连接。系统管理提供领星、SIF、亚马逊 SP-API 和 Ads API（美国站）以及 Apify 连接验证。亚马逊通过 AMAZON 服务绑定调用 amazon-api-integration 的 Ai2Amazon 入口 POST /verify-us。只读验证美国站卖家参与状态和广告账户，密钥仅由原 Worker 托管。专用 Worker 的完整源码为 scripts/amazon-entrypoint.js，独立发布，仅绑定六项亚马逊凭证，关闭公共地址，不绑定数据库或定时任务。AI-2 仅记录核验结果与时间，不会自动同步经营数据。Apify 使用已保存的加密凭证，单次商品抓取需确认，结果在 Apify 控制台查看。
