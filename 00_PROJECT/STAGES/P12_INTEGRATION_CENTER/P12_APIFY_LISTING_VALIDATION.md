# P12 · Apify 竞品商品详情真实数据验证（阶段 1）

## 目的与边界
已确认优先选用 Apify 免费计划，Actor 为 `hyperbach/amazon-product-details-scraper`。本阶段先验证真实竞品详情是否完整、成本和站点是否符合要求；不是已完成的正式 Listing 优化页，不变更领星 ERP、SIF MCP、竞品/产品档案或准入状态，不启用定时采集，不新增生产数据库表，不购买套餐。

## 用户入口
软件对接中心 / 软件接入（W02）/ Apify · 竞品商品详情验证。登录后输入 API token，选择真实站点，填写一个竞品 ASIN，点击验证并获取。凭证在服务器请求期间使用；不保存到 D1，不放入 URL、日志、响应或 GitHub；正式凭证持久化与轮换由真实采集验收后另行接入 P12 加密连接生命周期。

## 数据接口及控制
- Apify 官方接口：GET https://api.apify.com/v2/users/me 验证账号，POST https://api.apify.com/v2/actors/hyperbach~amazon-product-details-scraper/run-sync-get-dataset-items。
- 只允许固定 HTTPS 主机、固定 Actor、Bearer header；禁止重定向，单次仅一个 ASIN，且要求返回 ASIN/站点精确一致和非空标题；不透传上游错误文本。
- 每次运行 maxTotalChargeUsd=0.01、timeout=60、restartOnError=false、maxItems=1、maxVariantsPerProduct=0、includeSellerDetails=false；不自动重试或批量运行。超时后先在 Apify 控制台核查，不重复扣费。
- Actor 文档 https://apify.com/hyperbach/amazon-product-details-scraper 。基础字段映射：title、bullets、description、specs、parent_asin、variants、category_path、category_nodes、aplus_text、aplus_images、brand_story_text、images、videos、top_reviews。QA 未确认支持，标注缺口；评论为公开页样本，不冒充全量，展示时忽略作者。
- 明确区分“返回”“未返回”“接口未确认支持”；返回不代表内容完整或独立对照准确。真实页面不存在部分内容、非变体商品及站点差异须单独识别。

## 验收路线
1. 用户在 https://console.apify.com/sign-up 开通免费账号；在控制台 API & Integrations 创建 token，绝不经聊天或仓库发送。
2. 在 AI-2 验证卡使用一个已有竞品，核对站点、ASIN、标题、卖点、长描、属性、变体、类目路径、A+ 文本及图片、评论样本和 Apify 控制台实际消耗。
3. 扩大至约 10 个不同类型及站点的真实样本；保留缺失及失败状态。真实接口调用尚待账号凭证，不得把模拟测试认作真实采集。
4. 通过后建设安全凭证持久化、读取能力登记、竞品详情按站点/ASIN 去重与所属档案隔离、费用上限及 Listing 优化页；自动更新须单独启用。

## 实现与测试
`src/apify_listing.mjs`、P12 W02 验证卡及登录后的 POST 动作；构建/部署模块清单加入适配器。新增测试覆盖固定主机、费用限制、单次单对象、严格身份、错误及空字段、令牌不显示、HTML 转义。2026-12-19 本地全部 75 项测试通过、构建通过；真实 Apify 请求、真实数据验收与生产发布尚未完成。

## 阶段 2（用户确认）· 连接与批量采集业务分离
此前单 ASIN 临时验证卡已由独立 Listing 优化页取代（产品运营中心第三页签，/products/listing）；P12 只进行无 Actor 运行的 Token 账号验证、AES-GCM 后端加密及脱敏配置。当前无需人工重复粘贴密钥，既有临时验证没有持久化旧 Token，首次仍需保存一次。批量输入按换行/空格/中英文逗号、分号分隔，规范化及去重，每次最多 50 个同站点 ASIN。手动提交创建唯一批次，每个 ASIN 对应独立表格行；从 POST Actor runs 获取运行 ID，再逐次只读 GET run/dataset，在完成后严检当前账号、站点、ASIN，返回真实内容或失败原因；无需重复点击采集。自动刷新只读取运行状态、不新启动采集。每批上限为 ASIN 数量×$0.01（最高 $0.50），Actor 超时 300 秒、禁止自动重跑、不独立采集额外变体；运行不确定先查 Apify 控制台。迁移 0041 按 owner 隔离加密连接与批次数据，保留历史批次；不覆盖 ERP/SIF、竞品档案及其他页面。页面字段有标题、卖点、长描、A+ 文本、A+ 图片、商品图片、规格、父 ASIN、变体、类目及节点 ID、品牌故事、视频、评论样本、QA（未确认）。实际 API 验收仍待用户凭证；模拟回归不代表真实商品采集成功。后续 Listing 综合分析/文案建议另行建设。

## 阶段 3 · P12 软件接入总览统一展示
W01 从现有 Apify 加密连接表读取当前用户的脱敏验证记录，并按当前 Apify 账号关联最近一次 Listing 批次状态。已验证即显示，不需要重新填写 Token、额外登记 MCP 或迁移数据库。凭证验证与实际采集能力分开标记；未采集显示待实测，已运行展示真实批次状态和已返回数量。提供 Listing 优化与凭证管理入口。W01 统一软件标识、连接状态、能力、凭证、验证时间、操作列与汇总；W02 卡片响应式排列，避免窄屏溢出。不改变凭证管理、付费采集触发或既有领星/SIF 连接操作。

## 阶段 4 · 软件接入统一操作与删除
W01 所有当前连接显示等样式「详情 / 管理 / 删除」；Apify 详情保留 Listing 优化入口，管理打开凭证表单。删除必须经服务器端确认，未确认或连接不存在拒绝操作。Apify 删除加密配置，不运行 Actor、不取消远端运行、不删除历史批次；正在启动/运行时拒绝删除。其他数据源将连接归档并清除所有本地凭证版本（领星同时清除旧 MCP 配置，禁止旧连接恢复或自动迁回），现有档案、工具记录、运行与审计历史保留；有启用的产品/店铺或运行中的同步任务时禁止删除。已删除项不出现在当前软件列表与连接选择器。SIF 归档备注追加唯一历史标识，允许重新使用原备注；领星历史备注保留以免旧档案按名称被误接入，重新接入须使用新备注。删除仅发生在 AI-2，不撤销服务商侧凭证。
