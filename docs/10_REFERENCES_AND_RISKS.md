# 10 · 官方参考、平台限制与尚需实验的工程风险

> 资料核对日期：2026-11-22；开始开发时必须重新核对与所选 targetSdk/Expo SDK 一致的最新官方文档。

## 10.1 官方来源

1. Android Developers / Schedule alarms — https://developer.android.com/develop/background-work/services/alarms
   - `setAlarmClock`, 精确闹钟授权、canScheduleExactAlarms、非精确周期闹钟。
2. Android Developers / Android 14 behavior changes — https://developer.android.com/about/versions/14/behavior-changes-14
   - 全屏意图/后台启动/前台服务/权限变化。
3. Android API / AlarmManager — https://developer.android.com/reference/android/app/AlarmManager
4. AndroidX / NotificationManagerCompat — https://developer.android.com/reference/androidx/core/app/NotificationManagerCompat
5. Expo / Add custom native code — https://docs.expo.dev/workflow/customizing/
6. Expo / SQLite — https://docs.expo.dev/versions/latest/sdk/sqlite/
7. Expo / Modules API — https://docs.expo.dev/modules/get-started/
8. React Native / TypeScript — https://reactnative.dev/docs/typescript
9. Apple / AlarmKit — https://developer.apple.com/documentation/AlarmKit
10. Apple / Scheduling alarm with AlarmKit — https://developer.apple.com/documentation/AlarmKit/scheduling-an-alarm-with-alarmkit
11. GitHub Actions / Workflow artifacts — https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts
12. GitHub Actions / Secrets — https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets

## 10.2 严格不能承诺的行为

- 没有任何普通应用可以承诺“手机关机仍响”“被系统强制停止后必响”“绕过用户关闭通知/系统静音/勿扰”。
- Android 14+ 精确闹钟与 FullScreenIntent 的可用性有授权及分发政策限制；不可无条件假设允许。
- 不同 ROM 对后台自启动/电池优化行为不完全一致，vivo X100 的通过结果不代表全 Android 通过。
- iOS AlarmKit 只针对支持的 OS/授权场景；并非所有旧版 iOS 都能实现同样的闹钟语义。
- CI 能编译 APK 不等于真机闹钟可靠；自动单测和真实夜间待机是不同层级证据。

## 10.3 风险登记表

| 风险 | 影响 | 处理与退出条件 |
|---|---|---|
| exact alarm 权限被撤销 | 无法按需精确定时 | 显示能力缺失、自检入口、恢复对账、真机记录 |
| Full Screen Intent 被拒绝 | 锁屏不显示全屏 | 高优先级通知降级 + 用户设置引导 |
| native 模块在 clean prebuild 丢失 | CI 构建或闹钟行为失效 | 通过 config plugin/local Expo Module 自动生成并 CI 验证 |
| Android JS runtime 退出 | 定时器/JS 事件无效 | 原生 Kotlin 独立闭环实测 |
| OS/SQLite 不可原子提交 | 数据有计划却没 OS alarm | generation/outbox + reconcile + 可见 ERROR |
| 规则 TS/Kotlin 漂移 | UI 显示与实际触发不同 | 共享 fixture、双端相同输出 |
| 安卓厂商后台限制 | 睡眠时可能延迟 | 厂商真机覆盖 + 帮助页面，诚实显示限制 |
| 备份导入破坏 DB | 用户任务丢失 | staging/事务/回滚、损坏文件回归 |
| 签名 key 丢失 | APK 不能正常升级 | 私钥独立离线备份 + GH Secrets |
| UI“简陋” | 用户体验不符合要求 | 设计系统、截图矩阵、细节评审和无障碍验收 |
| iOS 平台差异 | 不能完全复制 Android 闹钟 | capability matrix + AlarmKit 实机验证 + 用户确认限制 |

## 10.4 ADR 记录要求

若某个具体 SDK/API 不允许按本文设想落地，Agent 新建 `docs/ADR/ADR-NNN-<name>.md`：原需求 FR、当前平台证据、替代方案 A/B、用户体验差异、迁移风险、最终决策和待验证设备。对**用户可感知的功能降级**须取得用户确认；不可偷偷删除任务规则或换成无法可靠响铃的 JS 定时器。
