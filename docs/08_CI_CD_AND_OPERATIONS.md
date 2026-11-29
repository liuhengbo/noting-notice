# 08 · 环境、GitHub Actions 自动构建、签名与安装

## 8.1 本地环境

- 开发机：Windows / macOS；WSL 可运行 Node 脚本和规则测试，但不要求把整个 Android SDK 放在 WSL 内。
- 语言与工具：Node LTS + npm（或 pnpm 一选一）、TypeScript strict、Expo Development Build、JDK、Android SDK/Gradle、Android Studio（模拟器/ADB）；macOS 加 Xcode 用于 iOS 后续里程碑。
- **版本锁定策略**：开始创建工程当日核对 Expo 官方兼容表，固定 `expo`, `react`, `react-native`, `expo-sqlite`（如果平台其他部分需要）, Node、JDK、AGP、Gradle。禁止 `*` 依赖、无锁文件。写入 `docs/ENVIRONMENT.md` 和 `package-lock.json`。
- 命令示例（最终以工程脚本为准）：`npm ci`, `npx expo prebuild --platform android`, `npx expo run:android`, `npm run typecheck`, `npm test`, `cd android && ./gradlew assembleDebug`。
- 本地原生模块应通过 Expo Modules API/config plugin 稳定生成，验证 `expo prebuild --clean` 不丢失 Receiver/Activity/Manifest/权限。

## 8.2 GitHub Actions：PR/开发构建

- 触发：`push`、`pull_request`。
- 执行：Checkout → Node LTS（固定 major）→ `npm ci` → lint/typecheck/unit test → Expo prebuild（若需要）→ Gradle test → Gradle assembleDebug → 上传 APK 与测试日志为 artifacts。
- `actions/upload-artifact` / download-artifact 官方支持，UI 可直接下载 APK；debug APK 用于内测，不要发到正式 Releases。
- CI 失败必须阻止通过检查；不能因为本地通过就绕过 Kotlin 编译失败。
- 没有签名密钥时也能完成 debug APK；Release 任务缺少签名密钥应明确失败，不要悄悄发布 debug 包。

## 8.3 正式 Release 与签名

- `vX.Y.Z` tag 触发 Release；运行完整测试，通过后用固定 packageId、versionCode 升级号、**永久稳定的私钥**签名 APK。
- KeyStore 由开发者安全备份，GitHub Actions Secrets 中存 base64 keystore、别名、store/key 密码；不能在控制台打印，也不能提交 keystore 与密码到仓库。
- 构建使用 Gradle 的配置签名，生成 `app-release.apk`，用 `apksigner verify` 等命令验证签名，发布到 GitHub Releases。
- **升级测试**：安装上一个 Release APK，创建任务+历史+例外，再安装下一版本 APK；确认 applicationId、签名一致、数据库迁移、闹钟重排、数据完整。
- CI 附带 SHA256 校验和、变更日志、APK 版本和 targetSdk，帮助朋友安全确认下载文件。

## 8.4 分发与安装说明

- 本人/朋友优先从自己仓库 Release 下载签名 APK；用户可能需允许浏览器/文件管理器安装未知应用，不能绕过系统安全提示。
- 安装后运行权限自检及用户主动的测试闹钟，提供 vivo/小米/OPPO/三星/Pixel 的系统电池优化说明入口（说明文字依设备事实维护，不写硬编码 OS 页面坐标）。
- 卸载 App 可能删除本地 SQLite；备份恢复入口和升级提醒要清楚。直接覆盖安装必须保持签名、包名。
- 暂不需要 Google Play 上架；未来上架需审查精确闹钟与全屏权限的商店适用政策、数据安全表单。

## 8.5 观测与故障排查

- `getCapabilitySnapshot` 和调度诊断：最近成功安排时间、权限状态、最近失败错误码、最后 reconcile 时间；页面无敏感内容输出。
- 闹钟未响时分层诊断：数据库是否有该期 → next_alert_at 是否存在 → AlarmManager 是否登记 → 权限/ROM 限制 → Receiver 是否触发 → 服务/音源是否正常。
- 隐私默认不上传日志；用户可主动导出脱敏诊断文本供开发者排障。

## 8.6 后续 iOS / 桌面自动构建

- iOS：macOS runner + Xcode + Apple 签名/证书，TestFlight 或本地 Ad Hoc 分发流程遵守 Apple 当前规则。
- Windows/macOS：各自平台 runner 或交叉构建、签名、公证（macOS）按桌面技术路线实施。
- 以上是未来平台专项里程碑，不影响 Android 离线使用。
