# Android 实现进度与验收记录

本轮建立了可重建的 Android 工程，打通 Kotlin 原生提醒主路径，并实现创建规则与部分期次管理。正式 Android 全量验收依据 [需求追踪](TRACEABILITY.md)。

## 实现范围

- 固定 Expo、React Native、Node、JDK、Gradle 与 Android SDK，加入 `package-lock.json`、clean prebuild 配置、Debug CI 和签名发布工作流。
- React Native、原生 Receiver、锁屏 Activity 和响铃服务共用 Kotlin SQLite。AlarmManager 按最近唤醒点触发，SQLite 管理计划、期次、命令和 generation。
- 接入一次性与周期提醒、未来 10 期预览、普通通知、闹钟、完成与稍后、同刻聚合、默认安静时段、未来计划重建，以及单期改期、跳过和撤销例外。
- TypeScript 与 Kotlin 消费同一组 29 个规则向量，包含月末、闰年、ISO 周、DST、COUNT、UNTIL 和规则段边界。

## 复现命令

```sh
npm ci
npm run lint
npm run typecheck
npm run format:check
npm test
node scripts/verify-traceability.mjs
npm run prebuild:android
cd android
./gradlew :reminder-native:testDebugUnitTest :reminder-native:connectedDebugAndroidTest :app:assembleDebug :app:processReleaseMainManifest -PreactNativeArchitectures=arm64-v8a
```

## 运行记录

| 环境 | 检查与结果 | 证据 |
| --- | --- | --- |
| macOS arm64 / Node 26.13.1 | 干净 `npm ci`、lint、类型、格式、33 个 Node 测试及 74 个 FR 映射检查通过 | [依赖日志](../logs/npm-ci.log) · [TypeScript 日志](../logs/typescript-checks.log) |
| macOS arm64 / JDK 17 | Debug APK 编译、签名格式验证及 3 个 Kotlin 单测通过，规则测试包含 29 个共享向量 | [构建日志](../logs/android-final.log) · [APK 校验](../logs/apk-debug-verification.log) |
| ARM64 API 35 Pixel 5 模拟器 | 8 个 Instrumentation 测试通过，覆盖 SQLite v1→v2、重启状态、权限撤销模型、重复命令、同刻聚合、多期未完成和单期例外 | [构建及测试日志](../logs/android-final.log) |
| ARM64 API 35 Pixel 5 模拟器 | 每周规则从实际 RN 表单生成 10 期预览，保存后首页读取 SQLite 并显示下一期 | [预览与保存日志](../logs/emulator-weekly-preview.log) |
| ARM64 API 35 Pixel 5 模拟器 | 详情页跳过单期后显示已跳过，撤销恢复原日期与待处理状态 | [单期操作日志](../logs/emulator-occurrence-actions.log) |
| ARM64 API 35 Pixel 5 模拟器 | 后台应用进程被结束后，息屏设备到点唤醒，原生 Activity 与前台服务启动。原生完成后服务结束，RN 重开读到完成记录 | [锁屏闹钟日志](../logs/emulator-alarm-smoke.log) |
| ARM64 API 35 Pixel 5 模拟器 | 锁屏原生「5 分钟后」结束服务并安排未来精确闹钟。重启后在 Launcher 仍处于前台时，收到 BOOT_COMPLETED 的原生层恢复了同一唤醒时间 | [稍后和重启日志](../logs/emulator-snooze-boot.log) |
| vivo X100 与其他 Android 真机 | NEEDS_DEVICE，按本轮约定稍后补测 | FR-037、FR-038、FR-044、FR-046–048、FR-073 |
| GitHub Actions、正式签名升级和换机验收 | NOT_RUN，工作流已加入项目 | FR-064、FR-065–068、FR-071–074 |

[ARM64 Debug APK](../artifacts/android/ruqi-0.1.0-arm64-debug.apk) · [SHA-256](../artifacts/android/SHA256SUMS.txt) · [构建与使用](ENVIRONMENT.md)

开发包的 React Native 页面使用本机 Metro。本轮模拟器以无音频输出模式运行，已观察系统触发、前台响铃服务、原生界面和调度状态。真实音量、震动、长待机、厂商电源策略、勿扰和其他设备上的锁屏表现留待真机验收。

## 截图

- [浅色首页](../artifacts/screenshots/home-light.png) · [深色首页](../artifacts/screenshots/home-dark.png)
- [周期编辑与预览](../artifacts/screenshots/weekly-preview.png)
- [原生锁屏闹钟](../artifacts/screenshots/alarm-lockscreen.png) · [原生稍后选项](../artifacts/screenshots/alarm-snooze.png)

## 后续范围

仍需完成任务生命周期与编辑范围（FR-004–007、FR-027–028、FR-031）、完整提醒设置（FR-034、FR-041）、管理界面与无障碍矩阵（FR-049–062）、备份恢复（FR-065–068）以及多设备验收、正式签名发布和诊断（FR-071–075）。逐项实现与验收状态以 [需求追踪](TRACEABILITY.md) 为准。
