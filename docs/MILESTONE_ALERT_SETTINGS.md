# Android 提醒设置验收

本轮实现了全局提醒默认值、单任务覆盖和原生铃声回退。普通通知默认单次，可以在任务的「高级提醒设置」开启未完成重复。全局与各任务可配置铃声、振动、响铃时长、自动重响间隔和安静时段。初次提醒和手动稍后仍按原时间触发。

[调试 APK](../artifacts/android/ruqi-0.1.0-alert-settings-arm64-debug.apk) · [SHA-256](../artifacts/android/SHA256SUMS-alert-settings.txt) · [构建与安装](ENVIRONMENT.md)

## 调度与播放

- 全局默认值通过原生接口保存在项目 SQLite 中。单任务覆盖保存在规则段。频率变更后重算受影响的自动提醒，保留已明确安排的稍后时间和当前响铃会话的截止时间。
- Android 系统选择器返回本机铃声。源不可访问或播放失败时尝试系统闹钟声，已设置的系统声源失效时尝试应用内置铃声。在响铃页和默认提醒设置中显示有关提示。设备铃声引用与临时播放诊断的备份边界见 [ADR-003](ADR/ADR-003-alert-policy-and-audio.md)。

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
./gradlew :reminder-native:testDebugUnitTest :reminder-native:connectedDebugAndroidTest :app:assembleDebug -PreactNativeArchitectures=arm64-v8a
./gradlew :app:processReleaseMainManifest :app:createBundleReleaseJsAndAssets -PreactNativeArchitectures=arm64-v8a
```

## 验收记录

| 环境 | 检查 | 证据 |
| --- | --- | --- |
| macOS arm64 / Node 26.13.1 | lint、类型、格式、37 项 TypeScript 测试和 74 项 FR 追踪检查 | [TypeScript 日志](../logs/typescript-alert-settings.log) |
| macOS arm64 / JDK 17 | 4 项 Kotlin 单测、ARM64 Debug APK 构建与 APK v2 签名校验 | [构建日志](../logs/android-alert-settings.log) · [APK 校验](../logs/apk-alert-settings-verification.log) |
| macOS arm64 / JDK 17 | Release JavaScript 资源打包和 Android 发布清单合并 | [发布构建检查](../logs/release-alert-settings.log) |
| API 35 Pixel 5 模拟器 | 18 项仪器测试，包括普通通知重复、安静时段、明确的稍后安排、一次性通知设置变更、鸣响截止时间和系统声源回退 | [仪器测试日志](../logs/android-alert-settings.log) |
| API 35 Pixel 5 模拟器 | 系统选择器选定 Gentle Breeze，默认响铃时长改为 12 秒，保存后重新进入确认读到两项设置 | [界面验收](../logs/emulator-alert-settings.log) |
| API 35 Pixel 5 模拟器 | 从任务表单开启普通通知重复并设置 3 分钟间隔。全部提醒可搜索到该任务，SQLite 规则段存有对应配置 | [界面与持久化验收](../logs/emulator-alert-settings.log) |
| API 35 Pixel 5 模拟器 | 锁屏后测试进程已退出。修复冷启动音频焦点申请时序后，闹钟启动原生锁屏页和 MediaPlayer，约 12 秒后停止服务并释放焦点 | [冷启动复测](../logs/emulator-alert-settings.log) |
| vivo X100 与其他安卓真机 | NEEDS_DEVICE | 实际音量、声震、勿扰模式与厂商长待机需补测 |

后续 vivo X100 Pro 真机结果见 [锁屏验收](MILESTONE_VIVO_LOCKSCREEN.md)。

## 截图

- [默认提醒设置浅色](../artifacts/screenshots/alert-settings-light.png) · [默认提醒设置深色](../artifacts/screenshots/alert-settings-dark.png)
- [Android 系统铃声选择器](../artifacts/screenshots/alert-tone-picker.png)
- [单任务重复通知](../artifacts/screenshots/alert-task-repeat.png)
- [冷启动后的原生锁屏闹钟](../artifacts/screenshots/alert-custom-lockscreen.png)

FR-034、FR-039–041 已接入。日历、分类标签、批量管理和完整筛选（FR-049–062）、备份与恢复（FR-065–068）、完整排障导出（FR-075）、多设备和正式发布验收（FR-071–075）按 [需求追踪](TRACEABILITY.md) 继续。
