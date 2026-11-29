# ADR-005 · vivo/OriginOS 锁屏显示检测与 Calm Modern UI 升级

状态为已采纳，真机与模拟器均已完成验收。适用 FR-022、FR-023、FR-038、FR-044、FR-045、FR-048、FR-059、FR-060、FR-061、FR-073、FR-075。

## 锁屏显示根因与决策

在 vivo X100 Pro（V2324A、Android 16、OriginOS 16.0）实机排查中，通过比对 `events` 日志与 `com.vivo.permissionmanager.provider.permission` 数据库确认：

1. 闹钟到点后 `sysui_fullscreen_notification` 与亮屏均已正常触发，但 OriginOS 独立校验「锁屏显示」（`control_locked_screen_action`）。当该项为拒绝态（`currentstate=1`）时，系统在 `AlarmActivity` 创建约 3 毫秒后（`onCreate` 执行前）直接结束窗口（`wm_finish_activity(..., app-request)`）并将 `hasnotified` 置为 `1`。
2. 同时原代码在 API 27+ 仅依赖清单属性而未在 `AlarmActivity.onCreate()` 显式调用 `setShowWhenLocked(true)`、`setTurnScreenOn(true)` 与 `FLAG_KEEP_SCREEN_ON`，且 `NotificationPublisher` 的全屏 `PendingIntent` 缺少 `FLAG_UPDATE_CURRENT` 与 `Intent.FLAG_ACTIVITY_NO_USER_ACTION`。

决策：

- 在 `AlarmActivity.kt` 显式设置 `setShowWhenLocked(true)`、`setTurnScreenOn(true)` 与 `FLAG_KEEP_SCREEN_ON`，增强多会话衔接韧性与实时时钟刷新，并重构为高对比度暗色原生闹钟界面（WCAG 最低对比度 7.41∶1）。
- 在 `NotificationPublisher.kt` 为闹钟通知设置 `PRIORITY_MAX`、`FLAG_ACTIVITY_NO_USER_ACTION` 及 `PendingIntent.FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE`。
- 新增 `DevicePermissions.kt` 并在 `AndroidManifest.xml` 声明 `<queries>`，在 vivo / iQOO 设备上以只读方式安全查询「锁屏显示」「后台弹出界面」「自启动」状态（非 vivo 设备或查询失败时安全降级为 `NOT_APPLICABLE` / `UNKNOWN`），并在设置页与排障页展示状态及提供直达官方 `SoftPermissionDetailActivity` 的深链入口。不尝试绕过任何系统权限控制。

## UI 设计系统升级决策

- 依据 [05_UI_DESIGN_SYSTEM.md](../05_UI_DESIGN_SYSTEM.md) 升级全套 Calm Modern 设计令牌与组件库：浅色 15 组色对最低对比度 5.50∶1，深色 15 组色对最低对比度 6.53∶1。
- 修复五大主标签页切换产生返回箭头的路由栈问题；统一中文日期格式化并保留时区刷新能力；接入浅色/深色配套极简空态插画；在首页卡片提供直接「完成 / 稍后」操作与双摘要卡片。
- 通过 API 35 TalkBack `UiAccessibilitySmokeTest`、200% 字体缩放、29 项原生 Instrumentation 与 vivo X100 Pro 温启动及杀进程冷启动真机锁屏验收。
