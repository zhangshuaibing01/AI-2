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
