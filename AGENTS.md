# AI-2

先读 README.md。只维护 AI-2 自有资源，禁止提交密钥、商品明细及真实分析内容。
分析任意商品时使用 [深度诊断规范](DIAGNOSIS.md)。先用 ai2_list_products 确认 SKU，再用 ai2_operating_context 读取人工清单和执行反馈。按授权向领星和 SIF 重新取数，不用旧报告和历史快照补缺。
先父体后子体，区分生命周期和季节波动。输出三问、六类十五项、全年趋势、市场突降预案和任务。用 ai2_save_analysis 追加报告、sections、monthly 和 tasks，再按 request_id 用 ai2_analysis_history 核验。
有效新数据追加保存，未经用户明确指示不得清除。产品默认不准入。禁止部署时重置数据库或重建定时任务。
