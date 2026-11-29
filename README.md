# Reminder / 如期 — AI Agent 全量工程交接包

> 规格版本 2.0 · 中文为准。当前工程进入 Android 分期实现。

Android 构建与安装见 [构建环境](docs/ENVIRONMENT.md)，完整范围见 [需求追踪](docs/TRACEABILITY.md)。真机记录包括 [vivo 全屏复测](docs/MILESTONE_VIVO_FULLSCREEN.md)、[月历](docs/MILESTONE_CALENDAR.md)、[分类与批量管理](docs/MILESTONE_ANDROID_MANAGEMENT.md) 和 [本地备份恢复](docs/MILESTONE_BACKUP.md)。

Android 正式签名安装包下载见 [GitHub Releases](https://github.com/liuhengbo/noting-notice/releases)（首版 [v0.1.1](https://github.com/liuhengbo/noting-notice/releases/tag/v0.1.1) 包含全架构离线 `app-release.apk` 与 `SHA256SUMS.txt`）。安装、升级与权限注意事项见 [安卓发行说明](docs/安卓发行说明.md)。

## 重要变化

这次**不是只写 MVP**：把之前讨论过的所有已选需求纳入**完整 Android 产品目标**，从基础提醒到复杂重复规则、周期例外、普通通知重复、闹钟自动重响、完成/延迟、分类标签、搜索、批量操作、日历、SQLite 导入导出、现代 UI、GitHub 构建，均有清晰规则与验收标准。允许**分阶段提交代码**，但不能把全量功能自动降格为“暂不实现”。

- **Android** 是首个要交付全部已确认功能的平台，vivo X100 只是第一台测试机。
- **iOS、Windows/macOS** 是用户明确说的后续扩展平台：本包给出共享边界、适配方案和专项验收标准；不假装同一次 Android APK 交付就包含这些平台。后续阶段按路线落实。
- **云同步/家庭共享** 用户只表示“可能支持”，列为有实施设计的*条件性扩展*，不应擅自要求用户现在搭建服务器。
- **假日规则、跨时区指定界面、一个任务多个主提醒时间** 是用户明确不需要或未批准的项目，不能强行塞进首个交付范围。

## 阅读顺序

1. `AGENTS.md`：AI Agent 执行行为规范
2. `docs/00_SCOPE_AND_DECISIONS.md`：所有需求边界与决策
3. `docs/01_FULL_PRODUCT_REQUIREMENTS.md`：完整带 ID 的功能与交互要求
4. `docs/02_RECURRENCE_AND_STATES.md`：周期算法、实例例外、状态机
5. `docs/03_ARCHITECTURE_AND_NATIVE.md`：TS / RN / Kotlin 架构、系统调度
6. `docs/04_DATABASE_SCHEMA.sql`：可作为迁移实现起点的 SQLite 参考 DDL
7. `docs/05_UI_DESIGN_SYSTEM.md`：商业级 Calm Modern 设计系统
8. `docs/06_EXPORT_IMPORT_AND_PLATFORMS.md`：导入导出、iOS/桌面、未来同步
9. `docs/07_ACCEPTANCE_TEST_MATRIX.md`：逐条可验收的测试矩阵
10. `docs/08_CI_CD_AND_OPERATIONS.md`：GitHub Actions、签名、安装、升级
11. `docs/09_DELIVERY_TASKS.md`：全量工作任务及里程碑
12. `docs/10_REFERENCES_AND_RISKS.md`：官方来源与待真机验证事项
13. `contracts/domain.ts`、`fixtures/recurrence_vectors.json`：类型契约、回归样例
14. `prompts/START_AGENT.md`：可直接复制到另一个 Agent 的启动指令

## 本包的效力

- `00_SCOPE_AND_DECISIONS.md` 的**已确认需求与排除项**优先级最高。
- `01` 的每项功能编号必须在 `07` 验收矩阵中得到覆盖。
- `04` 是工程参考 Schema，具体 SQL 应在真机/单元测试后落实迁移；绝不能未经测试就声称投入生产。
- 任何系统限制/用户未决决策，用可配置默认方案并在 `ADR` 记录，不可静默删除功能。

## 交付标准

Android 全量版能通过 CI、安装到包括 vivo X100 在内的多品牌设备，并在锁屏/退出 App 时完成经授权的闹钟流程；高级规则/单次例外/备份恢复/现代 UI 也必须通过自动化与人工验收。后续平台与同步需求分别独立建里程碑，不与 Android 全量版混淆。
