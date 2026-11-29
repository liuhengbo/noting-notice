# 06 · 备份恢复、扩展到 iOS / 桌面与可选同步

## 6.1 SQLite 本地数据与 JSON 交换规范

- **SQLite** 为唯一运行时权威。UI/原生闹钟所有写操作经事务 API。
- 导出格式 `reminder-backup-v2.json`，UTF-8，`format='reminder.backup'`, `formatVersion=2`, `exportedAt`, `appVersion`, `schemaVersion`, `data`（categories、tags、tasks、task_tags、task_rule_segments、occurrence_overrides、occurrences、alert_attempts、settings，操作日志可选），`checksum`（备份净荷的规范化 SHA-256 便于检测意外损坏）。
- 使用结构化 JSON，而非直接拷贝 SQLite 文件作为跨平台备份，因为不同平台迁移和 OS 连接细节不同。可以额外支持用户手动导出 SQLite 调试副本，但不作为跨平台恢复默认格式。
- **不要导出**：Android `PendingIntent` requestCode、通知实例 ID、系统权限授权、设备铃声绝对路径、原生 Service 状态、私有密钥。设备铃声引用应存迁移可恢复的标识，失败时回退默认并提示。
- 导入前执行文件大小上限（默认 25 MB，可提示升级限额）、格式、版本、JSON schema、重复 ID、外键关系、日期合法性、周期 DSL、安全字符/长度检查；防范极深 JSON 和恶意输入。真正 DB 替换仅在全部检查通过后事务中进行。
- Android 用 Storage Access Framework（选择文件、创建文件，不索取无关存储权限）；未来 iOS 用 document picker，桌面用 native file dialog。

## 6.2 导入策略与冲突语义

**模式 1 MERGE**：
1. 使用稳定 UUID 判断同一逻辑对象。没有冲突的直接新增；有冲突先展示摘要。
2. 默认冲突策略由用户选择 `KEEP_LOCAL` / `USE_IMPORTED` / `SKIP`；`USE_NEWEST` 只能作为用户主动选择，并注明不同设备时钟可能不可信。
3. 同一 backup 多次导入应幂等；`occurrences` 的 unique cycleKey 与 commands 的逻辑 ID 保证不重复。
4. 分类/标签同名、不同 ID 时先给明确合并策略：默认保留不同 ID 项并标记重名供用户处理，或选择按名称合并。不能无提示把两项混成一个。
5. 对已经 `COMPLETED` 的同一期冲突，默认不自动覆写本地完成；明确展示两边冲突，让用户选择。

**模式 2 REPLACE**：
1. 明示“替换本机所有任务、历史与设置”，二次确认；先验证导入和写入临时库/事务，再进行一致性检查。
2. 失败时数据库完全回滚到导入之前，不允许部分替换；成功后触发 `reconcile()` 重建未来系统提醒。
3. 导入后 OS permissions 不可移植，需显示权限检查页和必要的授权引导；提醒调度失败在 UI 报错但导入数据不能丢。

**导出/导入验收**：10 个不同周期任务（包括 2/29、31、每 2 周、5th weekday、跳过/移动期次）、多期未完成、完成历史、分类标签、深色主题等，导出→清数据测试环境→导入→字段/周期/实例/下次闹钟完全一致；重复 MERGE 不新增重复项；损坏备份不改 DB。

## 6.3 iOS 平台设计（FUTURE-PLATFORM，明确可实施路线）

- 共享 `domain.ts`、规则 DSL、期次状态、导入/导出格式、UI 设计 tokens 和大部分 React Native TS 视图。
- iOS 通过 Swift NativeReminderAdapter 与 SQLite Repository 实现实际调度；现代版本优先研究 Apple `AlarmKit`，其授权及系统支持范围以 Apple 官方 API 和真实 iOS target 为准。https://developer.apple.com/documentation/AlarmKit 。
- **不允许假设 iOS 一般本地通知能像 Android 原生闹钟无限持续重响**：低版本/权限不足需要做平台差异说明、功能可用性界面和回退策略，明确显示达不到闹钟模式行为的项目。用户可决定是否提高最低 iOS 版本以获得更好的系统提醒能力。
- iOS 后续里程碑需完成：Swift 执行层、期次数据库迁移、通知/AlarmKit 的完成与延迟动作、锁屏权限流程、iPhone 实测、TestFlight/签名、相同规则向量和 JSON 备份互通。
- iOS 行为允许在平台 API 所许可范围内不同，但**不能静默丢弃**完成/延迟等业务状态。若 API 缺少特定无限重复能力需通过 user-facing capability matrix 明确标注限制，向用户提出可选产品策略，记录 ADR。

## 6.4 Windows/macOS 桌面设计（FUTURE-PLATFORM）

- 推荐：`React + TypeScript` Web UI 结合 `Tauri` 或 Electron 桌面壳，与 mobile 共享 `domain`/SQLite schema/JSON backup/设计 tokens；或者考察 React Native Windows/macOS，需基于当时依赖兼容性做 ADR。
- 桌面原生 SQLite 的单库所有权与 OS 通知调度适配分别实现。计算机睡眠或关机不会保证响铃；必须有可靠的未送达状态/唤醒后的用户提示，显示平台差异。
- 后续桌面里程碑交付：Windows/macOS 安装包、原生通知权限检查、周期与期次完整管理、导出导入、测试跨平台同一备份、托盘/窗口关闭行为可预测、自动构建签名和升级方案。
- UI 使用同一个品牌风格，但桌面采用双栏列表+详情布局，而非机械拉伸手机页。

## 6.5 云同步与家庭共享（CONDITIONAL，不未经允许强制实现）

用户仅表达未来**可能**需要，因此这里给出扩展设计，不在 Android 首次离线全量交付中加入服务器。

- ID 从第一天统一 UUID；每个任务、规则段、期次、覆盖项保留 `revision`、`updatedAt`、tombstone（soft delete）与追溯元数据。
- 后续可用 Go 开发服务端（符合开发者已有技能），服务只传递加密/鉴权后的实体变更；客户端本地仍对提醒调度负责，不能依赖服务器按时推送才响铃。
- 同步 API 设计：增量 cursor，op id，设备 id（非隐私追踪 ID）、乐观版本冲突，离线操作队列，幂等提交，跨设备完成和延期冲突决议。通知/OS 权限不参与云同步。
- 多设备共用任务产生的“两个设备都响”是产品重大决策，需要用户明确选择设备优先级/是否协同响铃后才实现。家庭共享还涉及身份、权限、隐私，不能未经同意默认共享。

## 6.6 生命周期与发布规划

Android 正式全量版先完成 FR-001..075 并发布签名 APK；iOS 与桌面依各自计划继续，使用同一业务规范和测试 fixture。云同步只有明确授权后才进入承诺范围。这样遵守“需求全部写清”，也不歪曲用户“先 Android，以后 iOS/电脑”的先后要求。
