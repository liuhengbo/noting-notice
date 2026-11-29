# Android 分类、筛选、批量处理与历史

SQLite v5 预设工作、生活和健康三个分类。可修改和删除预设，也可新增分类与标签。分类删除后相关任务变为未分类，标签删除后移除关联。已有提醒的触发计划保留。 [数据库迁移](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/ReminderDatabase.kt) · [分类和标签](../app/labels.tsx)

全部提醒支持按状态、频率、提醒方式、分类、标签和优先级组合筛选。搜索覆盖标题、备注和分类标签名称。默认排序为重要优先、下次提醒时间、最近修改、稳定 ID。也可选择最近修改优先。 [全部提醒](../app/tasks.tsx) · [搜索和排序测试](../src/features/task-selection.test.ts)

批量选择支持暂停、恢复、删除、改分类与完成已到期的未处理期次。操作逐项提交并报告成功和失败。暂停、恢复和移动分类可以用提交后的修订号撤销，期间已修改的任务按冲突报告。完成期次保留该计划的未来提醒。 [批量界面](../src/features/task-batch.tsx) · [原生事务](../modules/reminder-native/android/src/main/java/com/notingnotice/reminder/nativebridge/ReminderRepository.kt)

历史按处理时间排序，可筛选已完成、已跳过、错过，进入期次或来源计划。主题可选跟随系统、浅色和深色，选择保存在 SQLite。 [历史页](../app/history.tsx) · [设置页](../app/settings.tsx)

## 验证

- vivo X100 Pro 离线安装实测预设分类入口、空筛选、批量暂停和反向恢复、已完成历史筛选、主题切换和恢复跟随系统。 [分类真机日志](../logs/vivo-organization-ui.log) · [批量、历史和主题日志](../logs/vivo-task-batch-history-ui.log)
- vivo X100 Pro 运行 21 项隔离数据库测试，覆盖旧库迁移保留原同名分类、重复命令、规则分段、月历、移动和删除关联、批量操作与历史时间。40 项 TypeScript 测试全部通过。 [仪器测试](../logs/vivo-task-batch-history-instrumentation.log) · [TypeScript](../logs/typescript-task-batch-history.log) · [Gradle](../logs/android-task-batch-history-build.log)

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
cd android
./gradlew :reminder-native:testDebugUnitTest :reminder-native:assembleDebugAndroidTest :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
adb shell am instrument -w com.notingnotice.reminder.nativebridge.test/androidx.test.runner.AndroidJUnitRunner
```

[分类截图](../artifacts/screenshots/vivo-task-labels.png) · [批量操作截图](../artifacts/screenshots/vivo-task-batch.png) · [深色月历](../artifacts/screenshots/vivo-calendar-dark.png) · [离线设备测试包](../artifacts/android/ruqi-0.1.0-task-batch-history-arm64-device-test.apk)

剩余验收包含 FR-050、FR-055 的大量任务现场测量，FR-051 的重复计划编辑真机操作，FR-056 的批量删除界面操作，以及 FR-059 到 FR-061 的无障碍、窄屏和全页面视觉矩阵。
