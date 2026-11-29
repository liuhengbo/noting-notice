# 09 · 交给 Agent 的全量任务拆分（不是 MVP 截断）

项目采用**分期编码、统一全量验收**。不要因为早期里程碑没有日历/备份/复杂规则就把它从产品目标移除。

## 阶段 0 · 冻结规范/兼容矩阵

- `T0.1` 读完本包建立 FR→代码→测试 `docs/TRACEABILITY.md`。
- `T0.2` 锁定 Expo SDK/RN/Node/JDK/Gradle/Android targetSdk 兼容矩阵及实际安装步骤。
- `T0.3` 建目录、TypeScript strict、lint/prettier、GitHub debug CI。
- `T0.4` 原生本地 Expo Module 与 config plugin 真实 prebuild 可复现。
- **出口**：新开发者在 Windows/macOS 按 README 可以构建 debug APK。

## 阶段 1 · 真正原生闹钟纵切片

- `T1.1` Kotlin SQLite 数据库与简单创建一次性任务 Native API。
- `T1.2` NextWakeCoordinator/AlarmManager/Receiver/Activity/Service，形成闹钟首次触发。
- `T1.3` 原生完成与延迟，未处理超时自动重响（不经过 JS）。
- `T1.4` 测试通知权限、精确闹钟、全屏能力，真机 vivo X100 锁屏。
- `T1.5` Boot 恢复未来计划、App 进程销毁后重建数据、调度失败告警。
- **出口**：真机展示具体条件下不打开 RN UI 也能响铃并完成/延迟；未测试条件不宣称通过。

## 阶段 2 · 全周期数据/实例管理

- `T2.1` v2 规则引擎全部形态 + 共享测试向量：间隔 N、NthWeekday、LastDay、LastWeekday、2/29、31 日、COUNT/UNTIL。
- `T2.2` RuleSegments、单期 MOVE/SKIP、三种编辑范围、历史快照、按期独立状态。
- `T2.3` 多期未完成、安静时段、普通通知可选重复、同刻聚合。
- `T2.4` SQLite 正式迁移、幂等、冲突和 crash test。
- **出口**：所有 TC-R、TC-S 测试通过，数据库与原生 OS 计划可重建。

## 阶段 3 · 全部管理功能与完整 UI

- `T3.1` Calm Modern tokens/组件库、Theme、空态/错误态、动效/无障碍。
- `T3.2` 首页/全部/日历/分类/设置/历史/详情全页。
- `T3.3` 精致任务创建与完整复杂规则编辑器，预览和高级设置。
- `T3.4` 分类/标签/优先级/筛选/搜索/排序/批量操作。
- `T3.5` 原生锁屏闹钟 UI 完整美化且系统可靠性不降级。
- `T3.6` 浅/深主题截图、字体 200%、TalkBack、长内容适配。
- **出口**：FR UI 全量完成，视觉与交互通过用户设备验收。

## 阶段 4 · JSON 备份恢复与数据耐久

- `T4.1` JSON schema v2 + 历史/例外/分类/设置全量导出。
- `T4.2` SAF 文件选择、校验、导入预览、MERGE/REPLACE、冲突策略、完整事务回滚。
- `T4.3` 新机恢复后重新安排未来提醒；数据迁移从 v1→v2。
- `T4.4` 异常输入/重复导入/不同手机日期规则测试。
- **出口**：从一台 Android 导出到另一台 Android 导入，原始逻辑和未来提醒一致。

## 阶段 5 · Android 正式全量版

- `T5.1` 不同品牌/API 真机矩阵；锁屏、长待机、权限撤销、恢复及系统更新。
- `T5.2` 性能/内存/音频泄露/耗电检测，1000 任务+历史数据。
- `T5.3` CI signed Release 与安全密钥管理、APK 升级保持数据。
- `T5.4` 全 FR→TC 追溯闭环，不得出现“功能只列在文档但代码没有”。
- **出口**：Android 所有 `ANDROID-FULL` FR 通过，有缺陷必须展示并修复或经用户批准的 ADR 标注。

## 阶段 6 · iOS 交付（用户表示要后续支持）

- `T6.1` Swift/iOS DB 与提醒 Adapter、AlarmKit 授权及版本能力矩阵。
- `T6.2` RN 页面/规则与 Android 共用，iOS 权限、闹钟、完成、延迟、历史与导入导出。
- `T6.3` iPhone 真机与系统限制验收、macOS CI/TestFlight、文档中的功能差异说明。

## 阶段 7 · Windows/macOS 交付（用户表示要更后支持）

- `T7.1` 桌面壳技术 ADR（Tauri/Electron/RN Mac/Windows），共享 TS 领域包。
- `T7.2` 桌面通知/调度适配、SQLite、双栏 UI、导入导出。
- `T7.3` sleep/唤醒与权限限制文档、安装/升级自动构建。

## 阶段 X · 用户明确批准才做

- 账号/云同步/家庭共享与服务器（建议 Go），必须先确认隐私和多设备响铃策略。

## PR 完成定义（每个阶段适用）

每个 PR 需要：代码、单元/集成测试、可执行构建命令、成功日志或失败说明、设计截图（若改 UI）、变更 FR ID 与测试 ID、数据迁移影响、设备版本、已知系统限制；没有运行证据的测试标记 NOT_RUN，禁止写 PASSED。
