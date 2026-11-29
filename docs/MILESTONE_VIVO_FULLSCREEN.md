# vivo 锁屏全屏复测

2026-11-28 在 vivo X100 Pro（Android 16、OriginOS 16.0）上验收 FR-022、FR-023、FR-038、FR-044、FR-048 的锁屏操作路径。手机通过 USB 连接，通知、闹钟和提醒、自启动及后台运行已开启。锁屏后断开 Metro 的 USB 转发。

## 对照结果

- 原包可启动响铃服务。原生闹钟页创建后退出。改用清单锁屏属性、独立任务栈、去除重复通知刷新，以及不依赖 Metro 的独立构建，均在默认全屏授权状态下复现。 [原包](../logs/vivo-fullscreen-baseline.log) · [任务栈](../logs/vivo-fullscreen-task-probe.log) · [通知刷新](../logs/vivo-fullscreen-notification-probe.log) · [独立构建](../logs/vivo-fullscreen-standalone-probe.log)
- 公开 PendingIntent 启动选项单独加上后仍复现。用户在系统的如期全屏通知页将开关关闭再打开，同一 APK 随即稳定展示闹钟页。系统记录的 UID 权限从默认状态变为明确允许。 [切换前](../logs/vivo-fullscreen-intent-probe.log) · [切换后](../logs/vivo-fullscreen-explicit-grant-probe.log)
- 设置页增加 vivo 和 iQOO 的排查提示。闹钟页由操作系统按清单进入独立任务，并保留旧系统的窗口标志。通知的内容和按钮未改变时保留当前通知。最终代码移除了实验启动选项与临时日志。 [权限页](../app/settings.tsx) · [Android 调度 ADR](ADR/ADR-001-android-exact-alarms.md)

## 真机操作

1. 手机锁屏后，原生闹钟页连续取得焦点超过五秒，并显示「完成」「稍后提醒」。
2. 在锁屏页选择「稍后提醒 → 5 分钟后」。响铃服务停止，SQLite 将该期保存成 `SNOOZED`，下一次事件为 18:18:25.382 的 `MANUAL_SNOOZE`。 [同包操作日志](../logs/vivo-fullscreen-explicit-grant-probe.log)
3. 18:18:25.389 同一期第二次触发，原生闹钟页再次覆盖锁屏。点击「完成」后，响铃服务退出，SQLite 记录 `COMPLETED`，后续触发为空。 [同包操作日志](../logs/vivo-fullscreen-explicit-grant-probe.log)

在锁屏后结束调试包的后台进程，并确认触发前应用进程不存在。两种构建的系统精确闹钟均唤起响铃服务，OriginOS 都在 Activity 执行 `onCreate` 前记录了 `app-request` 并结束窗口，显式全屏授权仍为允许。后台进程被回收后的锁屏全屏路径继续开放验收。重启和长待机也继续开放验收。 [干净构建的进程结束对照](../logs/vivo-fullscreen-final.log) · [带公开启动选项的进程结束对照](../logs/vivo-fullscreen-cold-options.log)

同日晚间继续保留应用进程，分别验证移除实验选项的调试包和使用公开启动选项的离线包。安装后的两个构建都再次复现全屏页立即退出，而响铃服务仍在前台。系统仍报告显式全屏允许。18:13 和 18:18 的操作证明这条路径曾完整执行，锁屏页稳定性继续开放验收。两条后续合成闹钟已处理。 [保留进程的调试包对照](../logs/vivo-fullscreen-final-warm-verified.log) · [离线包对照](../logs/vivo-fullscreen-offline-options-warm.log) · [测试清理](../logs/vivo-offline-test-cleanup-and-app-info.log)

2026-11-29 复测了移除实验启动选项的独立包。响铃服务到点运行，系统在闹钟窗口创建约 2 毫秒后结束它，发生在应用的 `onCreate` 之前。用户在锁屏界面也未看到闹钟通知。系统通知总开关和应用的锁屏通知选项均开启，「响铃提醒」频道为优先显示。解锁后从如期的待处理页完成了这条 11:01 的合成提醒，原生响铃服务已退出。 [真机复测](../logs/vivo-final-release-lockscreen.log) · [清理和设置检查](../logs/vivo-final-release-cleanup-channel.log)

## Android 模拟器对照

使用与 2026-11-29 的 vivo 复测相同的离线 APK。两个模拟器都已设置测试 PIN，触发前确认设备锁定且如期进程不存在。保留系统闹钟登记，单独结束应用进程。

| 环境 | 结果 |
| --- | --- |
| Android 35 Google APIs 模拟器 | 原生页保持前台。锁屏点击「稍后 5 分钟」，响铃服务退出。同一期五分钟后再次打开，在锁屏点击「完成」。 [日志](../logs/android-api35-cold-lockscreen.log) · [截图](../artifacts/screenshots/api35-cold-native-lockscreen.png) |
| Android 16 AOSP 模拟器，API 36 | 原生页保持前台。在锁屏点击「完成」，响铃服务退出。 [日志](../logs/android-api36-cold-lockscreen.log) · [截图](../artifacts/screenshots/api36-cold-native-lockscreen.png) |
| vivo X100 Pro，Android 16 | 真机响铃触发，自动全屏和锁屏通知在本轮均未通过验收。 [日志](../logs/vivo-final-release-lockscreen.log) |

Android 35 模拟器验证了撤销精确闹钟访问会移除系统登记，恢复访问会重新登记原定 11:23 的提醒。重启并解锁后，原生开机接收器启动了应用进程；系统在应用界面打开前已登记同一到期时间，并于 11:23 发出普通通知。随后在应用中完成该测试期次。FR-046 的真机重启和长待机验收仍开放。 [权限与开机日志](../logs/android-api35-reconcile.log)

测试包已安装到 vivo。最后一次构建更新了权限页说明，补上经真机验证的「解锁后从待处理进入」路径。APK 使用本地测试证书，带内嵌 JavaScript。包内容比对只发现内嵌 JavaScript 的变化。 [当前设备测试包](../artifacts/android/ruqi-0.1.0-android-arm64-device-test.apk) · [SHA-256](../artifacts/android/SHA256SUMS-android.txt) · [安装校验](../logs/vivo-final-package-install.log) · [包内容比对](../logs/apk-android-comparison-evidence.log)

[持续显示的原生闹钟页](../artifacts/screenshots/vivo-fullscreen-fixed.png) · [稍后选择界面](../artifacts/screenshots/vivo-fullscreen-snooze-fixed.png)

## 2026-11-29 锁屏显示根因定位与终版复测通过（0.1.2）

通过对比 19:43 锁屏触发前后的 `com.vivo.permissionmanager.provider.permission` 状态确认：OriginOS 16 在 `AlarmActivity` 创建后 3 ms 内 `finishIfPossible("app-request")` 的直接原因是 vivo 独立的 **「锁屏显示」（`control_locked_screen_action`）** 处于拒绝态（测试触发后该记录 `hasnotified` 由 `0` 变为 `1`，`currentstate=1`）。同时同步修复了 `AlarmActivity` 在 API 27+ 显式调用 `setShowWhenLocked(true)`、`setTurnScreenOn(true)`、`FLAG_KEEP_SCREEN_ON`、`NotificationPublisher` 的 `PendingIntent` 标志，以及通过 `DevicePermissions.kt` + `<queries>` 在设置页实时展示 vivo「锁屏显示 / 后台弹出界面 / 自启动」状态并提供一键直达 vivo 官方权限详情页入口。 [ADR-005](ADR/ADR-005-vivo-lockscreen-and-ui-redesign.md)

在 vivo X100 Pro（V2324A、Android 16、OriginOS 16.0）开启「闹钟和提醒」「全屏提醒」以及 vivo「锁屏显示」「后台弹出界面」「自启动」后，使用新版离线 ARM64 包连续完成两轮真机锁屏复测：

| 场景 | 结果 | 截图证据 |
| --- | --- | --- |
| 温启动锁屏触发（20:41） | 息屏锁定后 20:41:33 响铃服务前台启动并自动亮屏，原生 `AlarmActivity` 连续保持焦点 ≥ 5 秒；锁屏点开「稍后提醒」列表后取消，再点「完成」，响铃服务立即退出。 | [温启动锁屏闹钟](../artifacts/screenshots/v0.2-vivo/vivo-lockscreen-alarm-warm.png) · [锁屏稍后选项](../artifacts/screenshots/v0.2-vivo/vivo-lockscreen-snooze.png) |
| 杀进程冷启动锁屏触发（20:42） | 息屏锁定后执行 `am kill` 确认 `pidof=<none>`；20:42:56 系统冷唤醒 `AlarmReceiver` 与 `RingingService` 并自动亮屏，原生 `AlarmActivity` 连续保持焦点 ≥ 5 秒；锁屏点击「完成」，响铃服务立即退出。 | [冷启动锁屏闹钟](../artifacts/screenshots/v0.2-vivo/vivo-lockscreen-alarm-cold.png) |
| 权限状态实时检测 | 设置页准确区分未开启（红标）与已开启（绿标），「一键前往 vivo 权限设置」直达 `SoftPermissionDetailActivity`。 | [未开启状态](../artifacts/screenshots/v0.2-vivo/vivo-settings-top.png) · [vivo 权限体检](../artifacts/screenshots/v0.2-vivo/vivo-settings-vivo-perms.png) |

## 构建

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
node scripts/verify-traceability.mjs
cd android
./gradlew :reminder-native:testDebugUnitTest :reminder-native:assembleDebugAndroidTest :app:assembleDebug :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

37 项 TypeScript 和 4 项 Kotlin 单测通过。用已有测试签名生成的独立设备包包含应用界面，可离线启动。正式发行需使用项目发行签名。 [TypeScript 日志](../logs/typescript-vivo-fullscreen-fix.log) · [Gradle 日志](../logs/android-vivo-fullscreen-final.log) · [签名检查](../logs/apk-vivo-fullscreen-verification.log)

[离线设备测试 APK](../artifacts/android/ruqi-0.1.0-vivo-fullscreen-arm64-device-test.apk) · [调试 APK](../artifacts/android/ruqi-0.1.0-vivo-fullscreen-arm64-debug.apk) · [SHA-256](../artifacts/android/SHA256SUMS-vivo-fullscreen.txt)
