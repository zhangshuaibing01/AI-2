# P00 收尾验收记录

验收提交为 [efde4b7](https://github.com/zhangshuaibing01/AI-2/commit/efde4b7ff2d49d6f0162a79687cdf46aaa558211)。当前阶段待自动部署复验。

| 对象 | 实测结果 |
|---|---|
| 工程与构建 | Node.js 24，执行 `npm ci`、`npm test`、`npm run build` 成功。生成可直接上传的 ES module Worker：`dist/worker.mjs`。 |
| 数据库 | 独立 D1 ai-2-db 已核查 admin、sessions、login_limits 三张表。隔离 SQLite 连续应用 migrations/0001_admin.sql 两次成功，后续应用测试实际读写这些表。已有线上管理员完成激活。 |
| 权限及 API | 隔离测试覆盖首次激活、拒绝重复激活、密码错误、有效会话、退出后会话撤销。公网会话接口匿名请求返回 401。 |
| 页面与导航 | 先前已交付六个一级模块及产品八页签。本次自动测试覆盖受保护模块及产品专项入口，未登录请求跳转登录页。 |
| 公网 | GitHub 托管运行器执行 npm run smoke 成功。HTTPS 首页含平台名称，工作台、产品专项及其他一级模块需要登录。 |
| 自动交付 | [首次运行](https://github.com/zhangshuaibing01/AI-2/actions/runs/49734313992) 的 verify 作业通过。deploy 在上传前因缺少 CLOUDFLARE_API_TOKEN 停止，部署后检查跳过。此次验收未修改线上应用及生产数据。 |

## 复验

在仓库的 Actions secrets 中配置 CLOUDFLARE_API_TOKEN，允许部署到 AI-2 所属账户的 Worker。工作流使用现有 D1 绑定。重新运行上述失败作业，确认上传以及随后 npm run smoke 均通过，将运行链接及结果追加到本记录，再关闭 P00 并进入 P01。当前流程发布现有 AI-2 站点；未来数据库变更应单独执行版本化迁移。
