# ADR-001 · Android 精确闹钟和调度入口

状态为已采纳，设备验收另行记录。适用 FR-032、FR-037、FR-044、FR-046、FR-047、FR-048、FR-070。

Android 首发使用 `SCHEDULE_EXACT_ALARM`，由用户在系统设置授权。真正的闹钟使用 `setAlarmClock()`，普通通知在同一个最近唤醒协调器中使用 `setExactAndAllowWhileIdle()`。普通通知到点时由原生发布，不启动音频服务。同刻含闹钟时用闹钟的唤醒方式，随后在一次事务中领取到期项目。

应用在精确权限缺失时保留 SQLite 计划，并显示调度错误。全屏权限缺失时通过闹钟频道通知进入原生闹钟界面，响铃服务仍按平台能力执行。前台服务声明 `mediaPlayback`，从精确闹钟接收器启动。重启接收器只重排计划。

闹钟页在 Android 清单声明锁屏显示和亮屏，并通过系统通知进入独立任务栈。Android 24–26 沿用窗口标志。系统在隐藏私密通知内容时可使用通用的闹钟通知版本。vivo X100 Pro 的对照曾在重新开启全屏访问后通过，后续显式允许时仍复现系统提前关闭窗口。设置页提供按期次处理的路径和复测方式。 [Android 通知页面导航](https://developer.android.com/develop/ui/views/notifications/navigation) · [锁屏通知展示](https://developer.android.com/develop/ui/compose/notifications/create-notification#set-lock-screen-visibility) · [vivo 锁屏全屏复测](../MILESTONE_VIVO_FULLSCREEN.md)

另一个可选权限是 `USE_EXACT_ALARM`，与该用途匹配时可免用户授予特殊访问，但有分发政策限制。当前按签名 APK 分发，采用可撤销、可检查的授权流程。SQLite 使用 Android `SQLiteOpenHelper`，由 Kotlin 持有。Java 时间 API 通过 desugaring 支持 Expo 的 API 24 最低版本。

计划表记录 generation 和调度结果。事务提交后登记 OS 唤醒。过期 generation 只触发复核，实际消费仍校验当前 generation。数据库比系统句柄更早提交时，下一次原生入口或前台复核可以补做调度。

设备验收覆盖 vivo X100、至少另一款国产 ROM 和 AOSP/国际品牌设备，验证锁屏、稍后、重启、权限变动、自动重响和长待机。[AlarmManager](https://developer.android.com/reference/android/app/AlarmManager) [精确闹钟](https://developer.android.com/develop/background-work/services/alarms) [前台服务类型](https://developer.android.com/develop/background-work/services/fgs/service-types) [Android 14 全屏行为](https://developer.android.com/about/versions/14/behavior-changes-14)
