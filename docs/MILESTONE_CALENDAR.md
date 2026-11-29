# Android 月历验收

月历查看选中日期的期次，显示提醒方式、处理状态和改期前的时间。日期按设备当地时间显示，月历从星期一开始。页面与响铃共用 SQLite。打开月历时，原生周期引擎在读取范围内推演未来规则。查看或编辑一条尚未生成的期次时，按规则在事务中保存该期次，重试返回已有记录。 [月历页](../app/calendar.tsx) · [SQLite 实现](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/ReminderRepository.kt)

期次的编辑弹窗提供「仅这一次」「这次及以后」「整个计划」。一次性任务适用当前期和整个计划；重复任务的周期调整可从选中的期次开始。修改计划调用原生影响预览确认现有期次数量，并保留处理记录。 [期次详情](../app/occurrence/) · [计划编辑](../app/edit-task/)

## 验证

- vivo X100 Pro 安装独立测试 APK，校验了手机上的 APK 哈希，断开 Metro 转发后打开月历。验证 2026 年 11 月和 10 月切换、回到今天、日期计数、一次性提醒的编辑范围和已完成期次详情。 [真机日志](../logs/vivo-calendar-ui.log)
- Android 35 模拟器将视口临时缩为 360 dp、字号设为 200%。检查中文月份标题、七列日期网格和导航的显示，并点击上个月确认可操作。 [窄屏日志](../logs/android-api35-calendar-accessibility.log) · [大字号截图](../artifacts/screenshots/api35-calendar-narrow-200-percent.png)
- 39 项 TypeScript 测试通过，含星期一开头、二月的四周布局及闰日。4 项 Kotlin 单测通过。原生仪器测试在短月、跨月改期、跳过、规则分段和最早唤醒不变上增加断言。 [TypeScript 日志](../logs/typescript-calendar.log) · [构建与单测日志](../logs/android-calendar-build.log)

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
node scripts/verify-traceability.mjs
cd android
./gradlew :reminder-native:testDebugUnitTest :reminder-native:assembleDebugAndroidTest :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

[vivo 月历浅色截图](../artifacts/screenshots/vivo-calendar-month.png) · [vivo 月历深色截图](../artifacts/screenshots/vivo-calendar-dark.png) · [vivo 编辑弹窗截图](../artifacts/screenshots/vivo-calendar-scope.png) · [月历离线设备测试包](../artifacts/android/ruqi-0.1.0-calendar-arm64-device-test.apk) · [SHA-256](../artifacts/android/SHA256SUMS-calendar.txt)

FR-051 的真机重复任务编辑操作仍需纳入交互验收。设备测试包使用本地调试证书。 [原生月历测试执行记录](../logs/vivo-task-batch-history-instrumentation.log)
