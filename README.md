# AI-2 运营工作台

ChatGPT 通过已授权的 MCP 网关读取领星、SIF 和人工清单，负责诊断与策略。工作台负责准入、录入、报告、执行反馈与复盘。

- 登录后先在插件对接验证数据源，再在独立的商品准入页面选择领星 MCP 或亚马逊 SP-API 连接后手动同步商品，按 ASIN 开启准入。仅支持已配置连接及美国站。没有后台采集和定时诊断。
- 人工清单按父体共享，经营要求、报告与任务按准入版本和 SKU 隔离。
- Node 24 运行 npm test 和 npm run build。main 发布工作台到 Cloudflare。网关独立部署，保留服务绑定、D1 和密钥。
- schema.sql 是现用 D1 空表结构，仅供新环境和测试使用。生产发布不重跑迁移，不执行数据清理。
- 至少保留一名已有管理员和有效连接。插件对接提供领星、SIF、亚马逊 SP-API 和 Ads API（美国站）以及 Apify 连接验证。亚马逊通过 AMAZON 服务绑定调用 amazon-api-integration 的 Ai2Amazon 入口 POST /verify-us。只读验证美国站卖家参与状态和广告账户，密钥仅由原 Worker 托管。专用 Worker 的完整源码为 scripts/amazon-entrypoint.js，独立发布，仅绑定六项亚马逊凭证，关闭公共地址，不绑定数据库或定时任务。P02 经私有 POST /listings-us 读取美国站卖家及商品目录，首次需手动填写 Seller ID（Merchant Token），SP-API 授权须包含 Product Listing 权限。手动分页续采，父 ASIN 必须根据真实 SKU 关系核实后才允许准入。已保存商品和准入状态不因同步而删除。Amazon API 的经营指标分析接口仍待独立接入。Apify 使用已保存的加密凭证，单次商品抓取需确认，结果在 Apify 控制台查看。

## 页面协作编号（内部，前台不显示）

| 编号 | 前台名称 | 路由 / 板块 |
| --- | --- | --- |
| P01 | 插件对接 | `/workspace?tab=6` |
| P01-W01 | 领星 MCP | 连接验证、授权配置 |
| P01-W02 | SIF MCP | 连接验证、授权配置 |
| P01-W03 | 亚马逊 API | SP-API / Ads API 美国站授权核验 |
| P01-W04 | Apify | 账号核验、授权配置、原有手动抓取 |
| P02 | 商品准入 | `/workspace?tab=7` |

P01 不提供商品同步及准入。P02 提供连接选择（领星 MCP、亚马逊 SP-API）、商品同步、所选连接下的店铺筛选、分页和 ASIN 准入开关；保留原有身份/授权校验、历史数据及准入版本逻辑。`tab=6&view=products` 兼容跳转到 P02。其他运营页面路由保持不变。
