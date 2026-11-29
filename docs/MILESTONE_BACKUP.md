# Android 本地备份与恢复

从设置进入「备份与恢复」，可导出全部资料或仅任务，并在 Android 文件选择器选择保存位置。导入依次执行选择、校验、预览、选择合并或替换、确认和结果反馈。替换本机前可以先导出备份。 [界面](../app/backup.tsx) · [JSON 与冲突处理](ADR/ADR-003-backup-snapshot-and-conflicts.md)

vivo X100 Pro 的隔离数据库测试验证完整往返、异地时区重建、保留完成与改期例外、同名不同 ID、合并幂等、保留本机和使用备份两种冲突路径、损坏与深层输入拒绝、写入异常回滚。24 项原生仪器测试和 40 项 TypeScript 测试通过。 [vivo 仪器测试](../logs/vivo-backup-instrumentation.log) · [TypeScript 日志](../logs/typescript-backup.log) · [Gradle](../logs/android-backup-build.log)

Android 35 模拟器通过系统文件选择器将两条已完成的合成提醒保存到下载目录。验证 SHA-256 后清除该模拟器中的应用测试数据，以同一文件预览并两次确认替换。两条任务和两条已完成记录均恢复。 [系统文件往返日志](../logs/android-api35-backup-ui.log) · [预览截图](../artifacts/screenshots/api35-backup-preview.png)

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
node scripts/verify-traceability.mjs
cd android
./gradlew :reminder-native:testDebugUnitTest :reminder-native:assembleDebugAndroidTest :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
adb shell am instrument -w com.notingnotice.reminder.nativebridge.test/androidx.test.runner.AndroidJUnitRunner
```

FR-068 的跨真机调度恢复和厂商权限复核仍属于设备验收。
