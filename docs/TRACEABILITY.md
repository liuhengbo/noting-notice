# Android 需求追踪

这里逐条追踪 `ANDROID-FULL`。FR-009 是规格留号。`已接入`表示有对应的实现路径，`部分`表示仍有实现或验收待覆盖。测试执行记录见 [首轮验收](MILESTONE.md)、[任务管理验收](MILESTONE_TASK_MANAGEMENT.md)、[提醒设置验收](MILESTONE_ALERT_SETTINGS.md)、[vivo 真机锁屏验收](MILESTONE_VIVO_LOCKSCREEN.md)、[vivo 全屏复测](MILESTONE_VIVO_FULLSCREEN.md) 和 [月历验收](MILESTONE_CALENDAR.md)。设备用例单独记录，未执行完整关联验收的需求维持开放。

新建草稿、历史分页、隐私和诊断的测试证据见 [安卓功能收尾与验收记录](安卓功能收尾与验收记录.md)。

vivo X100 Pro 的 `TC-A-009` 已通过。首次解锁后，系统在应用界面未打开时恢复未来闹钟，并将重启期间到期的测试闹钟标为错过。该机也确认了拔线 61 分 59 秒后响铃。待机过程中亮屏约 9.5 秒，连续黑屏 60 分钟的用例保留。 [真机重启与长待机验收](真机重启与长待机验收.md)

用户接受此前的 vivo 设备结果作为首版验收依据，并同意暂缓 vivo 锁屏全屏交互。最新界面回归、并发测试与同签名升级演练均使用隔离模拟器；`v0.1.1` 已在 GitHub Actions 公开仓库跑通远端 `verify`（`TC-CI-001`）与正式签名 `release` 发布（`TC-CI-002`），正式证书跨版本覆盖升级（`TC-CI-003`）待下一正式版复验。 [首版真机验收范围](ADR/ADR-004-android-first-release-acceptance.md) · [安卓回归与发布验收](安卓回归与发布验收.md) · [v0.1.1 Release](https://github.com/liuhengbo/noting-notice/releases/tag/v0.1.1)

2026-11-29（`0.1.2`，`versionCode 3`）完成 vivo X100 Pro 锁屏显示根因修复与全页面 Calm Modern UI 升级：在 vivo X100 Pro（Android 16 / OriginOS 16.0）上通过温启动与杀进程冷启动（`pidof=<none>`）双轮锁屏弹出、锁屏稍后与锁屏完成实测；API 35 模拟器 29 项原生 Instrumentation 与 TalkBack `UiAccessibilitySmokeTest` 全部通过；浅色/深色/原生闹钟 37 组色对 WCAG 对比度均 ≥ 5.50∶1。 [锁屏修复与 UI 升级 ADR](ADR/ADR-005-vivo-lockscreen-and-ui-redesign.md) · [vivo 锁屏实测记录](MILESTONE_VIVO_FULLSCREEN.md)

| 代码索引 | 路径 |
| --- | --- |
| S0 | [表单验证](../src/domain/task-input.ts) |
| R1 | [TypeScript 周期引擎](../src/domain/recurrence.ts)、[Kotlin 周期引擎](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/RuleEngine.kt)、[共享向量](../fixtures/recurrence_vectors.json) |
| DB1 | [SQLite 迁移](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/ReminderDatabase.kt)、[存储及期次推进](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/ReminderRepository.kt)、[Instrumentation](../modules/reminder-native/android/src/androidTest/java/com/notingnotice/reminder/nativebridge/ReminderRepositoryTest.kt) |
| A1 | [原生 Receiver](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/ReminderRuntime.kt)、[OS 调度](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/NextWakeCoordinator.kt)、[通知](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/NotificationPublisher.kt) |
| A2 | [响铃服务](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/RingingService.kt)、[原生闹钟界面](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/AlarmActivity.kt) |
| A3 | [提醒策略](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/AlertPolicy.kt)、[系统铃声与回退](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/AlarmTone.kt) |
| UI1 | [应用入口](../app/index.tsx)、[权限与自检](../app/settings.tsx)、[期次详情](../app/occurrence/)、[主题](../src/theme/theme.ts) |
| UI2 | [创建](../app/create.tsx)、[草稿格式和校验](../src/domain/create-draft.ts)、[重复编辑器](../src/features/recurrence-form.tsx)、[Native Bridge](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/ReminderModule.kt) |
| UI3 | [任务列表](../app/tasks.tsx)、[任务详情](../app/task/)、[编辑影响预览](../app/edit-task/)、[共用表单](../src/features/task-form.tsx) |
| UI4 | [全局提醒设置](../app/alert-settings.tsx)、[单任务提醒覆盖](../src/features/alert-options.tsx)、[表单验证](../src/domain/alert-config.ts) |
| UI5 | [月历及日期明细](../app/calendar.tsx)、[月历网格](../src/domain/calendar.ts)、[月历网格测试](../src/domain/calendar.test.ts) |
| UI6 | [分类和标签](../app/labels.tsx)、[搜索及筛选](../src/features/task-selection.ts)、[批量操作](../src/features/task-batch.tsx)、[历史](../app/history.tsx)、[主题偏好](../src/theme/preferences.ts)、[真机验收](MILESTONE_ANDROID_MANAGEMENT.md) |
| DB2 | [备份存储与校验](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/BackupArchive.kt)、[文件选择器](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/BackupDocument.kt)、[备份和冲突界面](../app/backup.tsx)、[验收](MILESTONE_BACKUP.md) |
| C1 | [Android CI](../.github/workflows/android.yml)、[Expo config plugin](../plugins/with-reminder-android.cjs)、[锁文件](../package-lock.json) |
| UI7 | [提醒排障](../app/diagnostics.tsx)、[关于与隐私](../app/privacy.tsx) |

## 里程碑依赖

```mermaid
graph TD
  A[0 工具链和可重建 Android 工程] --> B[1 Kotlin SQLite 与无 JS 闹钟]
  A --> C[2 双端规则引擎与共享向量]
  B --> D[2 期次管理与完整提醒策略]
  C --> D
  D --> E[3 管理页面与完整视觉验收]
  D --> F[4 备份导入和升级迁移]
  E --> G[5 多设备与签名 APK 发行]
  F --> G
  G --> H[6 iOS]
  H --> I[7 Windows 与 macOS]
```

账号、同步和家庭共享在明确授权后进入独立里程碑。

| FR | 里程碑 | 代码索引 | 验收用例 | 实现状态 |
| --- | --- | --- | --- | --- |
| FR-001 | 0–2 | S0 | TC-S-001 | 已接入 |
| FR-002 | 0–2 | S0、A1 | TC-S-001、TC-S-014 | 已接入 |
| FR-003 | 0–2 | R1、UI2 | TC-R-025、TC-U-002 | 已接入 |
| FR-004 | 0–2 | DB1、UI3 | TC-D-002、TC-R-024 | 已接入 |
| FR-005 | 0–2 | DB1、UI3 | TC-S-015 | 已接入 |
| FR-006 | 0–2 | DB1、UI3 | TC-S-016、TC-U-005 | 已接入 |
| FR-007 | 0–2 | DB1、UI1、UI3 | TC-U-001、TC-S-003 | 部分 |
| FR-008 | 0–2 | DB1 | TC-D-001、TC-D-004 | 部分 |
| FR-010 | 0–2 | R1、DB1 | TC-S-001、TC-R-025 | 已接入 |
| FR-011 | 0–2 | R1、UI2 | TC-R-001、TC-R-025 | 已接入 |
| FR-012 | 0–2 | R1、UI2 | TC-R-002、TC-R-003、TC-R-025 | 已接入 |
| FR-013 | 0–2 | R1、UI2 | TC-R-004、TC-R-005、TC-R-008、TC-R-025 | 已接入 |
| FR-014 | 0–2 | R1、UI2 | TC-R-010、TC-R-011、TC-R-025 | 已接入 |
| FR-015 | 0–2 | R1、UI2 | TC-R-009、TC-R-012、TC-R-025 | 已接入 |
| FR-016 | 0–2 | R1、UI2 | TC-R-006、TC-R-007、TC-R-025 | 已接入 |
| FR-017 | 0–2 | R1、DB1 | TC-R-025、TC-S-002、TC-S-003 | 已接入 |
| FR-018 | 0–2 | R1、DB1 | TC-R-016、TC-R-017、TC-A-011 | 部分 |
| FR-019 | 0–2 | R1、DB1、UI2、UI3 | TC-R-014、TC-R-015、TC-S-016 | 已接入 |
| FR-020 | 0–2 | R1、UI2 | TC-R-018、TC-R-019、TC-R-025 | 已接入 |
| FR-021 | 0–2 | DB1 | TC-S-003、TC-S-018 | 部分 |
| FR-022 | 0–2 | DB1、A2 | TC-S-002、TC-S-004、TC-A-006 | 已接入 |
| FR-023 | 0–2 | A2、UI1 | TC-S-006、TC-S-007、TC-A-006 | 部分 |
| FR-024 | 0–2 | A2、DB1 | TC-S-008、TC-S-009、TC-S-017 | 部分 |
| FR-025 | 0–2 | DB1、UI1 | TC-R-022、TC-S-018 | 已接入 |
| FR-026 | 0–2 | DB1、UI1 | TC-R-021 | 已接入 |
| FR-027 | 0–2 | DB1、UI1、UI3 | TC-R-023、TC-R-024 | 已接入 |
| FR-028 | 0–2 | DB1、UI3 | TC-S-015 | 已接入 |
| FR-029 | 0–2 | DB1、UI1、UI3 | TC-S-003 | 已接入 |
| FR-030 | 0–2 | DB1 | TC-S-004、TC-S-005、TC-D-002 | 部分 |
| FR-031 | 0–2 | DB1、UI3 | TC-R-024 | 已接入 |
| FR-032 | 0–2 | A1 | TC-S-011、TC-A-002 | 已接入 |
| FR-033 | 0–2 | A1、DB1 | TC-S-011 | 已接入 |
| FR-034 | 0–2 | DB1、A3、UI4 | TC-S-012 | 已接入 |
| FR-035 | 0–2 | A1、A2、UI1 | TC-A-006、TC-S-011 | 已接入 |
| FR-036 | 0–2 | A1 | TC-S-014 | 部分 |
| FR-037 | 0–2 | A1、A2 | TC-A-005、TC-A-008 | 已接入 |
| FR-038 | 0–2 | A2 | TC-A-005、TC-A-006、TC-U-004 | 部分 |
| FR-039 | 0–2 | A2、A3、DB1、UI4 | TC-S-008、TC-S-009、TC-A-007 | 已接入 |
| FR-040 | 0–2 | A3、DB1、UI4 | TC-S-009、TC-S-010 | 已接入 |
| FR-041 | 0–2 | A2、A3、DB1、UI4 | TC-S-008、TC-A-007 | 已接入 |
| FR-042 | 0–2 | A2、DB1 | TC-S-013 | 已接入 |
| FR-043 | 0–2 | A1、DB1 | TC-S-014 | 已接入 |
| FR-044 | 0–2 | A1、UI1 | TC-A-001、TC-A-002、TC-A-003、TC-A-004 | 已接入 |
| FR-045 | 0–2 | UI1、A1 | TC-A-001、TC-A-005 | 已接入 |
| FR-046 | 0–2 | A1、DB1 | TC-A-009、TC-A-010、TC-A-011、TC-A-012 | 部分 |
| FR-047 | 0–2 | A2 | TC-A-007、TC-A-013 | 部分 |
| FR-048 | 0–2 | UI1、A2 | TC-A-013、TC-A-014 | 部分 |
| FR-049 | 3 | UI1、DB1 | TC-U-001、TC-U-009 | 部分 |
| FR-050 | 3 | DB1、UI3、UI6 | TC-U-001、TC-U-005、TC-U-009 | 部分 |
| FR-051 | 3 | UI5、DB1 | TC-U-001、TC-R-021 | 部分 |
| FR-052 | 3 | DB1、UI3、UI6 | TC-U-006 | 已接入 |
| FR-053 | 3 | DB1、UI3、UI6 | TC-U-006 | 已接入 |
| FR-054 | 3 | DB1、UI6 | TC-U-005 | 已接入 |
| FR-055 | 3 | UI3、UI6 | TC-U-005、TC-U-009 | 部分 |
| FR-056 | 3 | DB1、UI3、UI6 | TC-U-005 | 部分 |
| FR-057 | 3 | DB1、UI6 | TC-U-001、TC-U-009、TC-S-018 | 已接入 |
| FR-058 | 3 | UI2、DB1 | TC-U-002、TC-U-008 | 已接入 |
| FR-059 | 3 | UI1、UI6 | TC-U-003 | 部分 |
| FR-060 | 3 | UI1 | TC-U-001、TC-U-007 | 部分 |
| FR-061 | 3 | UI1、A2 | TC-U-004 | 部分 |
| FR-062 | 3 | DB1、UI1、UI3 | TC-U-005、TC-S-016 | 已接入 |
| FR-063 | 1、4 | DB1 | TC-D-001、TC-D-002 | 部分 |
| FR-064 | 1、4 | DB1 | TC-D-001、TC-CI-003 | 部分 |
| FR-065 | 1、4 | DB2 | TC-D-003 | 已接入 |
| FR-066 | 1、4 | DB2 | TC-D-005、TC-D-006 | 已接入 |
| FR-067 | 1、4 | DB2 | TC-D-004 | 已接入 |
| FR-068 | 1、4 | A1、DB1、DB2 | TC-D-003 | 部分 |
| FR-069 | 1、4 | C1、UI7、DB2 | TC-U-010、TC-D-006、TC-A-014 | 已接入 |
| FR-070 | 1、4 | A1、DB1 | TC-A-008、TC-A-009、TC-A-010、TC-D-002 | 部分 |
| FR-071 | 0、5 | C1 | TC-CI-001 | 部分 |
| FR-072 | 0、5 | C1 | TC-CI-002、TC-CI-003 | 部分 |
| FR-073 | 0、5 | UI1 | TC-A-005、TC-A-013 | 部分 |
| FR-074 | 0、5 | C1、R1、DB1 | TC-CI-001、TC-R-025、TC-D-001 | 部分 |
| FR-075 | 0、5 | A1、A3、DB1、UI7 | TC-A-003、TC-D-002、TC-D-007 | 已接入 |
