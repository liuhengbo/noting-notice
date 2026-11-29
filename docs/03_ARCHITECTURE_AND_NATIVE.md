# 03 · 系统架构、原生接口、Android 闹钟可靠性

## 3.1 技术栈与目录

- **TypeScript（strict）**：React Native 应用、交互、Zod 参数校验、领域显示模型、设计系统、Android/iOS/桌面共用的业务类型与规则测试向量。
- **Expo Development Build**：允许自定义 Kotlin 模块，不能用 Expo Go 当最终闹钟测试环境。
- **Expo Router**：路由；**React Native Paper Material 3**：基础组件，但每一屏需要主题定制和组件状态规范；**Reanimated**：克制动画。
- **SQLite**：Android 上由 Kotlin NativeRepository **独占写入及统一读接口**（单份真实 `.db`）；React Native 不另建数据库。为了减少原生并发状态漂移，Android UI 查询也通过类型化 native bridge；未来 iOS/桌面可各自适配 SQLite Repo。可使用 SQLiteOpenHelper/AndroidX SQLite，若选 Room 需记录 ADR 和迁移方案。
- **原生 Android Kotlin**：AlarmManager、BroadcastReceiver、NotificationManager、RingingService、AlarmActivity、数据库事务、reconciliation。不能依赖 JS 运行时承担闹钟触发和处理。
- **规则引擎**：Kotlin 调度端为 Android 真正执行权威；TypeScript 提供与之相同的规则 DSL 供预览/跨平台，两个实现必须消费相同测试向量。不允许 UI 和后台对同一规则得出不同日期。

推荐仓库结构：

```text
app/                           # Expo Router 页面
src/
  theme/                       # Calm Modern design tokens, fonts, motion
  components/                  # TaskCard, DateTimePicker, RecurrenceEditor, AlarmSnoozeSheet...
  features/home|tasks|calendar|history|categories|settings|backup/
  domain/                      # 纯类型、Zod、规则展示、formatters
  repository/                  # ReminderRepository interface, AndroidNativeRepository
  platform/                    # NativeReminderAdapter, notification/permission abstractions
  i18n/
  assets/
modules/reminder-native/       # 本地 Expo Module；可在 prebuild 之后稳定保留
  android/src/main/java/.../
    ReminderModule.kt
    ReminderDatabase.kt
    RuleEngine.kt
    OccurrenceService.kt
    NextWakeCoordinator.kt
    AlarmReceiver.kt
    AlarmActivity.kt
    RingingService.kt
    ReminderActionReceiver.kt
    BootAndTimeReceiver.kt
    NotificationPublisher.kt
  expo-module.config.json
contracts/                     # TS 领域契约
fixtures/                      # 跨语言规则/状态测试向量
android/                       # 由配置可重现生成，不可手工改后被 prebuild 删除
.github/workflows/
docs/ADR/ docs/TRACEABILITY.md
```

本地 Expo Module 的持久性：若采用 `expo prebuild`，必须使用合适的 config plugin / 本地 module，防止原生组件和 manifest 定制在 clean prebuild 后丢失。官方参考 https://docs.expo.dev/workflow/customizing/ 。

## 3.2 逻辑模块与所有权

```text
RN TS screens + domain validation
        │ typed promises/events（仅 UI/命令；不能是 OS 唯一执行入口）
        ▼
Android Native Reminder Module
        │
        ├── NativeRepository ── reminders.db (only authoritative data)
        │     ├── Tasks / RuleSegments / Occurrences / Overrides
        │     ├── Categories / Tags / Settings / AuditLog
        │     └── AlertAttempts / RingSessions / NextWake
        │
        ├── RuleEngine & OccurrencePlanner
        ├── NextWakeCoordinator ── Android AlarmManager
        ├── AlarmReceiver / ActionReceiver / BootAndTimeReceiver
        └── NotificationPublisher / RingingService / AlarmActivity

future iOS: iOSSQLiteRepository + Swift AlarmAdapter
future desktop: desktop SQLiteRepository + NativeNotificationAdapter
```

`NativeRepository` 是**Android SQLite 唯一命令入口**；TS `repository` 通过模块暴露 `listTasks`, `getTask`, `listOccurrences`, `createTask`, `updateTask`, `setOccurrenceState`, `importBackup`。原生 receiver/action 直接调用 Kotlin service/use case，不调用 JS。UI 通过 Promise + change event + foreground focus refresh 更新数据。

## 3.3 Native Bridge API 契约

- `getCapabilities(): Promise<CapabilitySnapshot>`：系统版本、notifications、exactAlarm、fullScreenIntent、batteryOptimizationHint、canPlayAudio、suggestedSettingsDeepLinks；未授予权限不许隐瞒。
- `requestPermissions()` / `openSystemSettings(kind)`：精确权限检查后打开**系统**设置，不伪造权限弹窗。
- `createTask(input)`、`updateTask(id, patch, scope)`、`pauseTask`、`resumeTask`、`terminateTask`、`softDeleteTask`、`purgeTask`；结果含 `revision`,`scheduleStatus`,`warnings`。
- `getTask(id)`、`listTasks(query)`、`listOccurrences(query)`、`getOccurrence(id)`、`getMonthOverview(month)`、`getHistory(query)`、`listCategories`,`listTags`,`search`。
- `previewOccurrences(input,count)`、`overrideOccurrence(id, moveTo|skip|undo)`、`completeOccurrence(id,commandId)`、`snoozeOccurrence(id,untilUtcMs,commandId)`、`bulkMutate(ids,action)`。
- `getSettings` / `updateSettings`、`getPendingScheduleDiagnostics`、`reconcileNow`、`scheduleTestAlarm`（需用户主动触发）、`getDiagnosticReport`（脱敏）。
- `exportBackup(options)`、`inspectImport(uri)`、`applyImport(uri, mode, conflictPolicy)`；Android Storage Access Framework 读写 `content://` URI；可用 base64 小数据做调试，但生产不能把 50MB 文件整段通过 JS bridge。
- 原生事件 `reminderDataChanged` 和 `permissionStateChanged`：仅用于 UI 刷新，不能用于调度的唯一依据。

错误码：`VALIDATION_ERROR`,`PERMISSION_DENIED`,`EXACT_ALARM_UNAVAILABLE`,`FULL_SCREEN_UNAVAILABLE`,`DB_ERROR`,`MIGRATION_FAILED`,`SCHEDULE_FAILED`,`STALE_REVISION`,`STALE_OCCURRENCE`,`CONFLICT`,`INVALID_BACKUP`,`UNSUPPORTED_BACKUP_VERSION`,`IMPORT_ROLLED_BACK`,`UNSUPPORTED_RULE`。明确界面文案与建议操作；原生禁止只抛含糊字符串。

## 3.4 事务与 OS 非原子协调

数据库事务和 `AlarmManager.setAlarmClock` **不能共同提交原子事务**。必须采用 **outbox/reconcile 模型**：

1. Kotlin DB 事务验证 `revision` / 幂等 `commandId`，写 task + segments + overrides + occurrence changes + `schedule_generation += 1` + `needs_reconcile=1`。
2. 提交后调用 `NextWakeCoordinator.reconcile()`，用 DB 的下一个 `next_alert_at` 生成全局下一次 PendingIntent（generation 作为标识/校验）；按系统权限选择合适精确 API。
3. 成功写 DB `scheduled_wake`（下一计划和 generation），清理 `needs_reconcile`；失败留下错误状态并显式返回 `scheduleStatus:ERROR`。
4. OS Receiver 进来后即从 DB 校验 generation、期次是否仍 PENDING、到点集合是否属于最新计划，然后事务更新尝试与下一事件；最后 re-arm。
5. App 启动/Resume、系统重启、时间改变、权限变化/恢复、导入完成、原生服务异常后尝试幂等对账。
6. 对系统强制停止或权限被用户撤销，只能在下次可执行时恢复；UI 显示明确警示。不把 OS API 调用成功视为一定准时触发。

**单全局最近闹钟方案**：通过 `scheduled_wake` 仅安排最早待触发时间；到达后批处理全部 `next_alert_at<=now` 的记录，再安排下一个。这解决大量任务在 OS 安排大量重复精确闹钟的问题。技术 Spike 需验证精确闹钟平台对应用场景/权限的政策与适用性。必要时出 ADR 改为少量窗口调度，但不能放弃原生执行。

## 3.5 AlarmReceiver 时序

```text
OS wakes native AlarmReceiver (PendingIntent)
  ├─ validate token, generation and current DB
  ├─ gather all due occurrences, sort by scheduled time + stable id
  ├─ transaction: mark attempt fired / ensure idempotency / compute next attempts
  ├─ NOTIFICATION: post notification per occurrence
  ├─ ALARM: create/update single RingSession, post high-priority alarm notification
  │          ├─ conditionally launch AlarmActivity via full-screen intent
  │          └─ start native ringing foreground service when permitted
  └─ reconcile next OS wake (including unhandled retries)

RingingService stops audio after configured 60s, releases AudioFocus/media/vibration;
  if no user action, those pending occurrences' future retry remains planned.
ActionReceiver COMPLETE/SNOOZE uses Kotlin DB transaction then stops/unlinks current ringing item.
```

## 3.6 Android API 与权限策略

- `AlarmManager.setAlarmClock()` 是首选需精确的真实闹钟计划 API；按 targetSdk/version 核验 `SCHEDULE_EXACT_ALARM` 或适合真实闹钟且满足商店政策时 `USE_EXACT_ALARM` 的选择。**不要两个权限未经分析全声明**；应有 ADR 记录发行渠道与政策适用。使用前调用 `canScheduleExactAlarms()`。
- `POST_NOTIFICATIONS`（Android 13+）、通知 channel（ALARM/NORMAL）、`USE_FULL_SCREEN_INTENT`（Android 10+，Android 14+ 可用状态与授权限制）、`RECEIVE_BOOT_COMPLETED`、`VIBRATE`、前台服务及其类型权限（按当前 targetSdk 合规选择）应逐项核查。
- 锁屏 Activity 使用适用的 `setShowWhenLocked`, `setTurnScreenOn`，不是随便调用 `startActivity` 强行绕开后台启动限制。优先使用 FullScreenIntent 提供合规唤醒路径；不具备权限时通知降级并提示。
- 设备锁屏时的「完成」「稍后」按钮通过不可变/受约束的显式 PendingIntent + request code/nonce + current DB 校验处理；不要通过公开 exported 组件让其它 App 猜 ID 操作。
- `RingingService` 选 `AudioAttributes.USAGE_ALARM`，音频焦点和震动按设置/平台政策执行；服务停止时释放音频焦点、MediaPlayer 和 VibrationEffect。铃声找不到时使用安全默认系统音源。
- `AlarmActivity`/通知需要部分锁屏可见、无障碍标签、按键防连点和清晰的手动延迟选项。系统可能禁止完全不可关闭的 UI；**退出界面不会自动标完成**，而是继续未完成自动重响。
- 普通通知的定时可以共用 `NextWakeCoordinator` 和 Receiver，但不要升级成持续铃声服务。Notification channel 的用户设置最高优先，应用不能强行覆盖。
- vivo X100 及其它国内 Android ROM 的后台管理、自启动/电池优化只能提示用户按官方系统设置授权；不可绕过安全设置。

**官方资料**：
- https://developer.android.com/develop/background-work/services/alarms
- https://developer.android.com/about/versions/14/behavior-changes-14
- https://developer.android.com/reference/androidx/core/app/NotificationManagerCompat
- https://developer.android.com/reference/android/app/AlarmManager

## 3.7 编辑、重排与高并发事件

- 所有命令入原生 serial executor/事务，并有乐观版本号；提交后异步/同步 `reconcile()` 返回调度结果。
- 删除/暂停任务应撤销相应 pending intents/通知/正在响的 item；全局最早唤醒需要重算，不能只取消一个 OS 闹钟导致其它任务失效。
- 多个同时响的不同项目共用一份 `RingSession`；不同 notification ID 仍独立，避免一个完成其它一起消失。
- 闹钟响铃时如果发生新一期触发，追加到当前会话并可浏览；原生 Activity 在进程重建时从 DB 恢复 session items。
- Task 大批量操作按有限批次事务，不阻塞 UI；变更回调提供进度和失败逐项报告。
- 错误记录原生 `attempt`/`reconciliation_log`，不记录标题/备注内容到外部日志；UI 提供脱敏诊断导出。

## 3.8 端到端测试的硬要求

**真实设备**：调度 + 退出 RN 界面 + 关闭屏幕 + 到点响铃 + 60s 自动停 + 间隔重响 + 完成/延迟 + 权限撤销/重授 + 重启未来恢复 + 长时间待机 + 设备厂商后台限制。`adb force-stop` 和“划走最近任务”是不同状态，测试报告必须区分，禁止宣称 force-stop 后可按时响。

**自动化**：TypeScript 单测、Kotlin RuleEngine 单测、SQLite migration 测试、Bridge mock 契约测试、原生 Instrumentation（Receiver 和 DB）、Detox/Maestro UI E2E（选与版本兼容方案），CI 用固定真实编译命令。
