# 交给 AI Agent 的首条指令（复制此段正文）

你将实现一个正式可安装、可长期维护的 Android 提醒 App，主要用 React Native + TypeScript + Expo Development Build；可靠闹钟使用 Kotlin 原生模块，本地数据存储 SQLite，UI 必须精致、简洁、现代。请将本包作为工程合同，而非仅作建议。

**先完整阅读 `AGENTS.md`、`README.md` 和 docs 下全部文档、`contracts/domain.ts`、`fixtures/recurrence_vectors.json`、`docs/FR_TRACEABILITY.csv`。**

这是一份 **全量需求规格**，不是只做 MVP。请创建 Android 全量功能 FR-001..075 的任务计划：单次/所有复杂周期、每隔 N、月第 N 个星期、最后一天/最后一个星期、单次移动/跳过及从本期修改、同刻多任务、普通通知与闹钟、未完成反复催促/延迟/完成、完整管理 UI、分类标签、日历搜索、备份导出导入及冲突处理、SQLite 迁移、GitHub Actions 自动编译与 Release。功能必须对应自动化或真机验收。

Android 先完成；iOS/Windows/macOS 为用户已说明的后续平台，按文档分别设计适配里程碑，不要错误宣称 Android 一期已全部跨平台交付。云同步、家庭共享只有用户明确批准才启动服务器。

开发可以按 `docs/09_DELIVERY_TASKS.md` 阶段推进，但**不能擅自将 Android 全量功能删除或降为永不实现**。

第一步：
1. 输出完整 FR 编号覆盖矩阵及开发任务分解。
2. 查询并记录当前官方支持的 Expo/RN/Node/JDK/Gradle 版本组合，固定锁文件。
3. 创建正式项目目录和 CI。
4. 优先做 Kotlin 原生闹钟 + SQLite + JS 不在运行时完成/延迟/重复响铃的端到端纵切片。
5. 在 vivo X100 进行权限、锁屏、后台触发的真实验收；无法自动真机测试的项目标记 NEEDS_DEVICE，不能虚报通过。
6. 使用 Calm Modern 设计系统，不允许用默认组件随意拼出简陋页面。

对 Android 平台权限限制需提供可验证的官方依据与真实降级行为，不可把 JS timer 冒充真实系统闹钟；各阶段给代码、测试日志、实际 APK、变更说明，并持续更新 FR 追踪文档和 ADR。

立即执行阶段 0，并继续开发后续阶段；遇真正系统级阻塞才提出具体 ADR、可行替代以及需要用户裁决的问题。
