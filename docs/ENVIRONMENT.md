# Android 构建环境

核对日期为 2026-11-22。App 使用 Expo Development Build 和 Android 本地 Expo Module。

| 工具 | 固定版本或配置 |
| --- | --- |
| Node.js / npm | 26.13.1 LTS / 11.20.0 |
| Expo SDK / Android 工程模板 | 58.0.26 / expo-template-bare-minimum 58.0.35 |
| React Native / React | 0.88.1 / 19.3.0 |
| TypeScript | 6.0.3，strict |
| JDK | Eclipse Temurin 17.0.21.1+2 |
| Gradle Wrapper / AGP / Kotlin Gradle Plugin | 9.4.1 / 9.2.1 / 2.2.10 |
| Android SDK | minSdk 24，targetSdk 36，compileSdk 37（SDK Manager `platforms;android-37.0`） |
| Android Build Tools / NDK / CMake | 37.0.0（Expo 依赖也会使用 36.0.0）/ 27.1.12297006 / 3.22.1 |

Expo 与 React Native 版本取自 SDK 58 官方发行模板，Gradle Wrapper 从固定模板生成，Android 编译版本来自 RN 的版本目录。依赖决议记录在根目录 `package-lock.json` 中。[Expo SDK 58](https://expo.dev/changelog/sdk-58) [Expo SDK 兼容表](https://docs.expo.dev/versions/latest/) [Node.js 下载索引](https://nodejs.org/en/download) [Android Gradle JDK](https://developer.android.com/build/jdks)

GitHub Actions 的验证和发布任务下载同一个 Temurin `17.0.21.1+2` Linux x64 归档，校验 SHA-256 后通过 `setup-java` 的 `jdk-file` 安装。Action 的 `java-version` 字段使用 SemVer `17.0.21`，实际安装的补丁版本由归档和校验值固定。 [Temurin 发布页](https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.21.1%2B2) · [setup-java 归档安装说明](https://github.com/actions/setup-java/blob/v5/docs/advanced-usage.md#installing-custom-java-distribution-from-local-file)

CI 的 `android-debug` 产物使用 `x86_64`，供 API 35 模拟器验证。真机调试 APK 和签名发布 APK 使用各自的常规构建命令。

GitHub Actions 托管 `ubuntu-24.04` Runner 的 CI 稳定性约束（已固化在 [android.yml](../.github/workflows/android.yml)，后续修改工作流时不要移除）：

- **磁盘清理**：托管 Runner 根目录 `/` 初始可用空间约 16 GB，不足以同时容纳 NDK、全架构编译产物和 API 35 系统镜像。`verify` 与 `release` 均在开头执行 `Free runner disk space` 清理未使用的预装工具链及非 `27.1.12297006` 版本的预装 NDK，可释放约 25 GB。
- **AVD 路径统一**：仪器测试步骤显式导出 `ANDROID_USER_HOME="$HOME/.android"` 与 `ANDROID_AVD_HOME="$HOME/.android/avd"`，避免新版 `avdmanager` 与 `emulator` 默认查找目录不一致导致 `Unknown AVD name`。
- **内存控制与防挂起**：启动模拟器前执行 `./gradlew --stop` 释放构建阶段残留的 Gradle Daemon 内存；模拟器限制 `-memory 2048 -cores 2` 并重定向 I/O，退出时执行 `adb kill-server`；`connectedDebugAndroidTest` 使用 `--no-daemon -Dorg.gradle.jvmargs="-Xmx1024m -XX:MaxMetaspaceSize=384m"` 并设置步骤超时，兼顾私有与公开 Runner。

## 本地生成、构建和调试

安装表中版本的 Node、JDK、Android SDK，并设置 `JAVA_HOME`、`ANDROID_HOME`。将 `platform-tools` 加到 PATH，在 SDK Manager 安装上述 SDK 组件并接受 Android SDK 许可。

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run prebuild:android
cd android
./gradlew :reminder-native:testDebugUnitTest :app:assembleDebug
```

Windows PowerShell 使用 `./gradlew.bat` 并配置相同环境变量。Debug APK 位于 `android/app/build/outputs/apk/debug/app-debug.apk`。开发时使用 `npm run android` 安装开发构建，并通过 `npm start` 启动 Metro。连接 USB 测试设备时，可用 `adb reverse tcp:8081 tcp:8081` 连接本机 Metro。设备初次测试需在应用权限页检查通知、闹钟和提醒、全屏提醒。Android 原生源文件位于 `modules/reminder-native/android`，每次 clean prebuild 都会重新链接。

Android Instrumentation 需要已启动的模拟器或已授权的测试设备。在生成目录运行 `./gradlew :reminder-native:connectedDebugAndroidTest`。

## 签名与覆盖安装

签名前确认 Android 包名 `com.notingnotice.reminder`。每次发布更新 `package.json` 和 `app.json` 的版本并递增 `versionCode`。`vX.Y.Z` 对应签名发布工作流。`REMINDER_KEYSTORE_BASE64`、`REMINDER_STORE_PASSWORD`、`REMINDER_KEY_ALIAS`、`REMINDER_KEY_PASSWORD` 配置在 GitHub Secrets，私钥另行离线备份。覆盖安装需沿用包名和签名。完成跨版本验收前，保留旧 APK 和独立测试数据。

将正式证书的 SHA-256 指纹配置为 GitHub Actions 仓库变量 `REMINDER_SIGNER_SHA256`（当前正式发行证书指纹：`6c78d1c48030171bf2455633b7b9cbf77960cde522cfba3a0733e6369ea56dc3`）。发布任务验证指纹、包名、版本号和离线权限，并在已有正式发布时比较上一版 APK 的证书和版本号。 [GitHub CLI 发布列表](https://cli.github.com/manual/gh_release_list) · [GitHub CLI 下载发布资产](https://cli.github.com/manual/gh_release_download)

### 发布新版本步骤

1. 同步更新 `package.json` 的 `version` 与 `app.json` 的 `expo.version`，并严格递增 `app.json` 的 `expo.android.versionCode`。
2. 确认本地 `npm run lint`、`npm run typecheck`、`npm run format:check`、`npm test` 与 `node scripts/verify-traceability.mjs` 全部通过并提交至 `main`。
3. 在目标提交上打附注标签并推送：`git tag -a vX.Y.Z -m "如期 vX.Y.Z Android release" && git push origin vX.Y.Z`。
4. 等待 GitHub Actions 的 `verify` 与 `release` 全部通过，在仓库 Releases 页面核对 `app-release.apk` 与 `SHA256SUMS.txt`。私钥仅离线备份在仓库目录之外，严禁提交到 Git。

升级前可在如期打开「设置 → 备份与恢复」，选择全部数据并把备份保存在本地文件选择器中选定的位置。升级后从同一入口选取 JSON 并检查预览。合并可处理同编号计划的冲突；替换会覆盖本机的任务、历史和可移植设置。恢复后在设置页检查通知、精确闹钟和全屏访问。 [备份验收](MILESTONE_BACKUP.md)
