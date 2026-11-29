# Android 任务管理验收

本轮实现了任务暂停、恢复、终止、软删除和永久删除，并接入三个编辑范围。任务详情展示当前规则、下次触发、未完成期次和历史。全部提醒支持按任务状态筛选，并搜索标题和备注。

[调试 APK](../artifacts/android/ruqi-0.1.0-task-management-arm64-debug.apk) · [SHA-256](../artifacts/android/SHA256SUMS-task-management.txt) · [构建与安装](ENVIRONMENT.md)

## 行为和存储

- 暂停撤下该任务原有提示，保留现有期次和完成历史。恢复时安排未来，积压期次可手动处理。
- 软删除将任务移入已删除列表。永久删除需要再次确认，并移除该任务的期次、历史和例外。
- 「本期及以后」以原定日期分段。「所有期次」支持编辑标题、备注、提醒模式、首期时间和周期。预览给出将替换的已生成未完成期次和新安排。保存时检测过期的预览。
- SQLite v3 增加可恢复的通知撤销队列。v4 将提醒策略固定在规则段，存储退役规则段及被替换的期次。完成与跳过的历史继续引用原规则段。参见 [ADR-002](ADR/ADR-002-task-lifecycle-and-edits.md)。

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

## 验收记录

| 环境 | 检查 | 证据 |
| --- | --- | --- |
| macOS arm64 / Node 26.13.1 | lint、类型、格式、34 项 TypeScript 测试和 74 项 FR 追踪检查 | [TypeScript 日志](../logs/typescript-task-management.log) |
| macOS arm64 / JDK 17 | 3 项 Kotlin 单测、ARM64 Debug APK 构建与签名格式校验 | [构建日志](../logs/android-task-management.log) · [APK 校验](../logs/apk-task-management-verification.log) |
| API 35 Pixel 5 模拟器 | 14 项仪器测试，覆盖暂停中的历史与积压、同刻任务互不影响、重复命令、旧调度失效、分段边界、历史快照、过期预览及 v1→v4 迁移 | [构建和测试日志](../logs/android-task-management.log) |
| API 35 Pixel 5 模拟器 | 在首轮 v2 开发包上覆盖安装，读取原有每周任务，暂停后无下一次触发，恢复后回到原计划日期 | [界面验收](../logs/emulator-task-management.log) |
| API 35 Pixel 5 模拟器 | 修改所有期次将普通通知切为闹钟，从原定日期进行分段改为每日，预览和保存结果一致 | [界面验收](../logs/emulator-task-management.log) |
| API 35 Pixel 5 模拟器 | 确认完成后终止、软删除均可查看历史。永久删除经两次确认后移除测试任务。最终 APK 的日期和时间选择保持原字段 | [界面验收](../logs/emulator-task-management.log) |
| vivo X100 与其他安卓真机 | NEEDS_DEVICE | 按约定留待后续补测 |

## 截图

- [任务详情浅色](../artifacts/screenshots/task-plan-light.png) · [任务详情深色](../artifacts/screenshots/task-plan-dark.png)
- [所有期次编辑影响](../artifacts/screenshots/task-edit-impact.png) · [本期及以后编辑影响](../artifacts/screenshots/task-split-impact.png)

仍需完成可配置提醒与铃声（FR-034、FR-041）、日历、分类标签、批量管理和完整筛选（FR-049–062）、备份恢复（FR-065–068）、真机与正式发布验收（FR-071–075）。系统限制造成的精确权限、锁屏和声震差异需按 [需求追踪](TRACEABILITY.md) 继续验收。
