# vivo X100 Pro 真机锁屏验收

测试时间为 2026-11-28（北京时间）。设备为 vivo X100 Pro（V2324A）、Android 16（API 36）、OriginOS 16.0。使用现有 ARM64 调试 APK，通过 USB 安装并以本机 Metro 打开 React Native。每次从权限页安排测试闹钟、退出界面、息屏锁定并断开 Metro 的 USB 转发。前两轮在锁屏后特意结束如期进程，后两轮保留后台进程。勿扰关闭，设备由 USB 供电。

[测试 APK](../artifacts/android/ruqi-0.1.0-alert-settings-arm64-debug.apk) · [SHA-256](../artifacts/android/SHA256SUMS-alert-settings.txt) · [真机日志](../logs/vivo-x100-pro-lockscreen.log)

## 自启动关闭

通知、闹钟和提醒、全屏提醒均已开启。13:05:44，系统在预定时刻将 `reminder.WAKE` 入队，但将 `AlarmReceiver` 标记为 `SKIPPED`，原因是 `skip for auto start`。系统没有为此启动如期进程或响铃服务，现场也未听到铃声或感到振动。这一条件下锁屏冷启动用例未通过。

设置页现在会在 vivo 和 iQOO 上提示用户通过系统设置开启如期自启动，再运行锁屏测试。若仍未响铃，提示检查该应用的后台耗电管理。系统权限由用户从设备设置授权。测试闹钟已保存时提示检查实际响铃。 [vivo 客服后台运行说明](https://kefu.vivo.com.cn/robot/imgmsgData/2616a9cd7cd64a5083a264d16e5767da/index_1.html) · [设置页](../app/settings.tsx)

## 自启动开启

| 检查 | vivo X100 Pro 结果 |
| --- | --- |
| 锁屏响铃与振动（TC-A-005） | 预定 13:11:20，系统在 13:11:20.760 投递广播，原生服务启动。系统记录 `USAGE_ALARM` 播放，现场确认听到铃声并感到振动。 |
| 默认响铃时长（TC-S-008、TC-A-007） | SQLite 记录 13:11:20.772 开始，13:12:20.776 结束。服务退出，系统记录释放音频焦点，持续约 60 秒的振动也被取消。该期仍为待处理，并记录下一次自动提醒为 13:21:20.772。 |
| 全屏操作（TC-A-006） | 冷启动时原生闹钟页短暂启动后退出，系统随后记录 Expo 调试错误页启动。该轮未通过全屏交互验收。 |
| 保留后台进程后锁屏（TC-A-005） | 预定 13:17:56，OriginOS 将闹钟广播推迟，原因是 `mBroadcastConsumerDeferForFrozen`。SQLite 记录实际开始于 13:19:07.391，延迟约 71 秒。该测试期次已完成。 |

## 同时允许自启动和后台运行

用户通过 OriginOS 设置允许如期在后台运行。保留应用后台进程、锁屏并断开 Metro 后，闹钟在预定的 13:23:32 触发。SQLite 记录 13:23:32.008 开始、13:24:32.009 结束，现场再次确认铃声和振动。广播在预定时刻投递到原生 Receiver。原生闹钟页仍在启动后短暂退出，锁屏完成和稍后交互本轮仍待通过。 [真机日志](../logs/vivo-x100-pro-lockscreen.log)

测试结束后，四条测试期次均已完成，SQLite 中没有后续触发，AlarmManager 中也没有待执行的如期闹钟。

## 本地检查

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
node scripts/verify-traceability.mjs
```

本机 Node 26.0.0 执行了上述检查，37 项 TypeScript 测试通过，追踪表含 74 项 Android 需求。本轮复用已构建并校验的原生 APK。 [TypeScript 日志](../logs/typescript-vivo-lockscreen.log)

设备观测使用 Android Platform-Tools 37.0.3 和 `adb shell dumpsys` 的 `alarm`、`activity broadcasts history`、`audio`、`vibrator_manager` 等信息。结果与应用 SQLite 中本轮测试期次及响铃会话对照。

- [vivo 自启动和后台限电提示](../artifacts/screenshots/vivo-x100-pro-self-start-guide.png)

## 后续设备验收

本轮先验收锁屏响铃，设备重启与未插电长待机在后续轮次验收。不同勿扰条件、其他品牌真机与完整权限变更路径仍待覆盖。 [真机重启与长待机验收](真机重启与长待机验收.md)

锁屏全屏页及操作的后续结果见 [vivo 全屏复测](MILESTONE_VIVO_FULLSCREEN.md)。
