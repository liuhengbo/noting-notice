# Reminder / 如期 — 全量工程规格（一体化阅读版）

> 版本 2.0，自动汇编自本包 `docs/*.md`，以分章源文件为准。此文档**包含全部已确认 Android 功能**，不是只做 MVP。

## 目录

- 00_SCOPE_AND_DECISIONS.md

- 01_FULL_PRODUCT_REQUIREMENTS.md

- 02_RECURRENCE_AND_STATES.md

- 03_ARCHITECTURE_AND_NATIVE.md

- 05_UI_DESIGN_SYSTEM.md

- 06_EXPORT_IMPORT_AND_PLATFORMS.md

- 07_ACCEPTANCE_TEST_MATRIX.md

- 08_CI_CD_AND_OPERATIONS.md

- 09_DELIVERY_TASKS.md

- 10_REFERENCES_AND_RISKS.md



---


<!-- SOURCE: docs/00_SCOPE_AND_DECISIONS.md -->

# 00 · 范围、已确认决策及边界

## 0.1 产品任务

开发一个**离线优先、日程和生活事务适用、可重复催促直到本期完成**的提醒应用。先本人用并分享给朋友，Android 全量版第一，之后通过平台适配层支持 iOS 和 Windows/macOS。核心不是待办列表，而是「可靠的系统触发 + 明确的周期实例 + 完成/延迟」。

## 0.2 用户已经明确确认的约束

| 主题 | 决策 | 优先级 |
|---|---|---|
| 用户 | 先本人，后家人朋友 | 已确认 |
| 平台 | Android 首发；iOS 后续；电脑更后 | 已确认 |
| 设备 | vivo X100 首测，不能绑定厂商或型号 | 已确认 |
| 主语言 | TypeScript；Android 允许少量 Kotlin 原生 | 已确认 |
| 移动框架 | React Native + Expo Development Build | 已确认 |
| 本地数据 | SQLite；离线可用 | 已确认 |
| UI | 精致现代、简洁但**非简陋**；主题与动效一致 | 已确认 |
| 打包 | 尽可能简单；GitHub Actions 自动构建/发布 APK | 已确认 |
| 通知类型 | 普通通知 / 闹钟，由每个任务选择 | 已确认 |
| 闹钟行为 | 响一阵，未处理则隔一阵再响；支持「完成」「稍后提醒」 | 已确认 |
| 周期语义 | 完成当期不终止后续；未完成旧期仍独立存在 | 已确认 |
| 周期 | 单次、每天、每周、每月、每年、间隔 N、月第 N 个星期几、月末/最后星期几 | 用户认可建议 |
| 月末 | 31 号遇短月调整到月末，长月恢复原锚日 | 已确认 |
| 2月29 | 非闰年调整为 2月28 | 已确认 |
| 主提醒槽位 | 一个任务一个主时间，不支持多个提前提醒槽位 | 已确认 |
| 结束 | 一期由完成按钮结束；默认周期永不自动停，用户手动暂停/终止 | 已确认 |
| 例外操作 | 跳过/挪动单次、暂停整个任务、修改以后周期 | 用户认可建议 |
| 关机 | 不要求关机期间补响；开机后必须恢复未来触发 | 已确认 |
| 时区 | 不开发用户自选时区功能；按设备当地时间 | 已确认 |
| 假日 | 暂不实现节假日跳过/调休算法 | 已确认 |

## 0.3 用作可编辑默认值的设计假设（不是用户单独批准的固定常数）

| 项目 | 初始默认 | 用户可改 |
|---|---|---|
| 单次闹钟响铃时长 | 60s | 全局/任务 |
| 未操作自动重响间隔 | 从本次开始 10min | 全局/任务 |
| 安静时段 | 23:00–07:00，抑制*自动重响*；手动设定初次提醒和明确延迟不抑制 | 是 |
| 手动稍后 | 5/10/30/60min、明天 09:00、自定义日期时间 | 自定义 + 常用项 |
| 普通通知重复 | 默认不重复；可以按任务启用重复间隔 | 是 |
| 震动/铃声 | 默认系统闹钟声、震动开启；每任务可覆盖 | 是 |
| 多闹钟同时到期 | 一次响铃，会话列表可逐条完成/延迟 | 固定 |
| 普通通知同时到期 | 分别通知，避免混淆 | 固定 |
| 删除与历史 | 默认软删除保留历史，可在设置中清理；删除前警示 | 可选永久删除 |

## 0.4 全量 Android 产品范围（ANDROID-FULL）

以下不是「未来占位」：**最终 Android 完整版必须实现**，即使先进行技术 Spike 和多次迭代。编号见 `01_FULL_PRODUCT_REQUIREMENTS.md`：

- 完整规则编辑器：1 次、日、周、月、年、间隔 N、月第 N 个星期 X、月末及最后一个星期几；规则预览。
- 任务 CRUD、暂停、恢复、终止、分类、标签、优先级、搜索、排序、批量管理。
- 实例级完成、延迟、跳过、单期改期；编辑规则时选择只改本期/从本期以后/整个计划的语义。
- 普通通知和闹钟，通知可选重复，闹钟自动重响和夜间静默，震动/铃声、锁屏引导、同刻提醒合并。
- 时间线、任务列表、月历、分类、历史、详情、创建/编辑、权限、设置，浅/深主题与无障碍。
- SQLite 事务、迁移、恢复未来计划、JSON 备份/恢复（含版本迁移、冲突及安全）、GitHub CI/CD 和可升级签名 APK。

## 0.5 明确的跨平台与条件需求

- `FUTURE-PLATFORM`：iOS 后续完整实现，优先 AlarmKit 支持版本；旧版 iOS 诚实降级；macOS / Windows 后续做统一业务层和各自桌面通知/提醒适配。必须提前保持类型、数据格式、规则向量、主题 tokens 可复用；不要现在假称 iOS 已达 Android 系统级能力。
- `CONDITIONAL`：云同步、账号、家庭共享，用户说“可能”，文档给出实体 ID、冲突模型与未来设计，不擅自引入服务端或账号。

## 0.6 明确排除（不属于承诺）

- 假期/调休智能避让。
- 每项任务多个独立主提醒时点或提前 N 日的多槽位计划。
- 允许用户选择固定时区或跨时区策略的管理页面（系统时间变更仍需正确重排）。
- 保证关机期间响铃、完全绕过操作系统权限、厂商限制、勿扰、静音或强制停止。
- 监控服务器/邮箱/日历自动识别保险续费（需要联网和额外授权，未要求）。

## 0.7 未决项处理规则

若遇用户尚未精确指定的细节（铃声文件库、睡眠时段、归档策略、旧 iOS 降级等），先采用本包可配置默认值并在 ADR 记录；不得重复拷问用户已经回答的事，也不得因为未决就删除功能。涉及隐私、删除数据不可恢复、付费、云端账户等新增外部影响必须再取得用户明确同意。



---


<!-- SOURCE: docs/01_FULL_PRODUCT_REQUIREMENTS.md -->

# 01 · 完整产品需求（Android 全量交付版）

> 适用范围：标记 `ANDROID-FULL` 的所有 FR 都是目标版本必做项目，不得随意挪到“后续可能实现”。实现可分 PR/里程碑，但全量验收必须覆盖。`FUTURE-PLATFORM` / `CONDITIONAL` 项另见 06。

## 1. 用户故事与任务对象

用户希望快速创建“每年保险续费”“每月交房租”“每周锻炼”“明天取快递”等提醒，可以选择普通通知或像闹钟一样响铃；如果还没完成，可按固定间隔再次提醒，也能手动稍后。周期任务只完成当前这一期，其余照旧；可以随时修改单个周期或整体计划。应用在离线、锁屏、退出界面的情况下仍尽可能由 OS 承担触发，所有功能可在手机本地使用。未来可迁移给其他手机并最终扩展 iOS/桌面。

术语：**任务 Task** = 长期提醒定义；**规则段 RuleSegment** = 一段时间生效的重复规则；**期次 Occurrence** = 按规则生成的一次独立应办；**例外 Override** = 某一期跳过/改期；**触发尝试 Attempt** = 通知/响铃/重响记录；**铃声会话 RingSession** = 可包含多个同时到期的闹钟。

## 2. 功能需求索引与可观察验收

### A. 任务 CRUD 与基础字段

| ID | 需求（全部 ANDROID-FULL） | 可观察验收 |
|---|---|---|
| FR-001 | 新建任务：标题必填（1–100 Unicode 字符），备注 0–4000；首期日期、本地时间必填 | 缺失/超长提示明确，无脏数据进入 DB |
| FR-002 | 一个任务只能选择一个主提醒时刻；通知或闹钟二选一 | 保存后详情显示模式，修改时原有调度取消重建 |
| FR-003 | 创建后预览接下来至少 10 期日期及实际时间 | 与 Kotlin 调度器计算一致，短月展示正确 |
| FR-004 | 编辑标题、备注、提醒模式、首期日期、时间、周期规则 | 保存后 UI、DB、系统计划一致，不出现旧幽灵闹钟 |
| FR-005 | 暂停/恢复整个任务 | 暂停不再发新的通知/响铃，恢复后从当前时间重新安排未来期次；历史不丢 |
| FR-006 | 终止重复任务（永久停止后续）与删除任务（软删除）分离 | 可查已终止历史，删除前确认，可选择永久删除历史 |
| FR-007 | 任务详情可查看原始规则、下一触发时间、所属期次、备注、分类和历史 | 时间线和详情数据一致 |
| FR-008 | 每个任务稳定 UUID、创建/更新时间、乐观版本号 | 本地迁移和导入仍保留逻辑 ID，不重复 |

### B. 重复规则（均要求实现）

| ID | 需求 | 可观察验收 |
|---|---|---|
| FR-010 | 一次性 ONCE | 到期一次，完成后进入历史，不再生成新期 |
| FR-011 | 每天 DAILY、每隔 N 天；N 为正整数，限制 UI 1..3650 | 每隔 3 天按 anchor 推进而非从上次完成时间推进 |
| FR-012 | 每周 WEEKLY，可选任意 1–7 个工作星期；每隔 N 周 | 每 2 周一/四准确，周起始 ISO Monday |
| FR-013 | 每月 MONTHLY 指定日 1..31、每隔 N 月 | 31 日短月贴月末、恢复原始锚点，不漂移 |
| FR-014 | 每月第 1/2/3/4/5 个星期 X；当月不存在第 5 个时跳过该月 | 与“最后一个星期 X”语义不同；跨 2 月测试 |
| FR-015 | 每月最后一天、每月最后一个星期 X | 按自然月计算；不能用固定 30 天 |
| FR-016 | 每年 YEARLY 指定月日、每隔 N 年 | 2 月 29 非闰年落 2 月 28；每 2 年用 anchor 年对齐 |
| FR-017 | 所有重复规则以锚点为基准、不以完成或延迟时间为基准 | 延迟本期不影响下期 |
| FR-018 | 月末、闰年、ISO 周、DST、时区变化遵守 02 的规则 | 参数化向量测试全部通过 |
| FR-019 | 无限循环为默认；用户手动终止；可选截止日期或最大重复期数作为高级设置 | 截止和数量按**生成期数**计算，不因未完成重算；未配置时永不自动结束 |
| FR-020 | 预览规则的最近 N 期，规则无可用日期时给可理解错误 | 第 5 个周一不合法月份可跳过，但未来可触发时不能报死循环 |

### C. 提醒实例、单期编辑与跨期语义

| ID | 需求 | 可观察验收 |
|---|---|---|
| FR-021 | 每一期独立 `PENDING/SNOOZED/COMPLETED/SKIPPED/MISSED` 等状态 | 旧期未完成不阻止新期 |
| FR-022 | 完成操作只结束当期（包括手动任务完成按钮与通知/闹钟完成） | 12 月完成不取消次年 12 月 |
| FR-023 | 手动稍后选 5/10/30/60 分钟、次日 09:00、自定义日期时间 | 延迟后当前响铃停止，绝不创建新期次 |
| FR-024 | 自动未完成重响，默认 60 秒响铃、10 分钟重响；持续至完成/暂停/跳过/终止 | 长时间未完成仍可追踪；不会无声把它标成完成 |
| FR-025 | 单期跳过（不响、不算完成），记录跳过原因可选 | 下期规则不受影响，跳过后不可自动复活 |
| FR-026 | 单期改期（改这一次日期/时间） | 本期 cycle key 不变，今后其他期不移动 |
| FR-027 | 编辑整个周期、仅本期、从本期以后（含本期）三种选择 | 数据不能因修改规则产生重复期或丢失历史 |
| FR-028 | 暂停整个计划后仍可查看历史；恢复时保留已有未完成状态 | 设置界面展示暂停期间系统不发新的提醒，恢复后可继续处理旧期 |
| FR-029 | 同时存在多期未完成时每期独立催促；视图可按任务聚合但不可合并记录 | 用户能区分每一期并分别完成 |
| FR-030 | 执行完成/延迟/跳过需幂等；并发操作遵守原生事务状态 | 重复点击或广播无双完成/双闹钟 |
| FR-031 | 任务编辑对既有历史影响有明确选择与预览 | 不允许静默重写已完成记录的原始时间 |

### D. 普通通知

| ID | 需求 | 可观察验收 |
|---|---|---|
| FR-032 | 每个任务可选 `NOTIFICATION`，按时间发系统通知 | 不进入持续铃声模式；锁屏时按系统能力展示 |
| FR-033 | 普通通知默认发一次，未完成仍保留任务列表 | 通知被清除不等于任务完成 |
| FR-034 | 允许打开“未完成重复通知”，可配置间隔与安静时段 | 开启后直到本期完成或跳过才停止；默认仍单次 |
| FR-035 | 通知可直接执行完成、稍后；点通知打开该期详情 | JS 未打开时也能处理操作，数据和计划更新 |
| FR-036 | 多条普通通知同时到期时分别发布，分组在应用频道 | 能识别每项任务，没有互相覆盖的 notificationId |

### E. 闹钟模式、声音与权限

| ID | 需求 | 可观察验收 |
|---|---|---|
| FR-037 | `ALARM` 系统级调度由 Kotlin/AlarmManager 执行 | 杀掉 RN 界面但没有强制停止应用时，仍可触发 |
| FR-038 | 闹钟原生页含标题、期次、时间、备注摘要和「完成」「稍后提醒」 | 锁屏时符合系统权限的可见行为；无 JS 仍可操作 |
| FR-039 | 单次响铃默认最长 60 秒，响完仍未完成则 10 分钟后重响 | 服务及时释放音频/震动资源，无音频泄露 |
| FR-040 | 安静时段默认 23:00–07:00，只抑制**自动重响**；初次用户设定与手动明确延迟不抑制 | 晚间示例严格按照 02 文档通过 |
| FR-041 | 用户自定义全局及单任务铃声、震动和响铃时长/重响间隔 | 不可访问音源回退默认并提示，不导致无声失败 |
| FR-042 | 同时到期多个 ALARM：一个音频会话，显示多个可独立操作的期次 | 完成某一项不会停止剩余未处理项 |
| FR-043 | 同时到期普通通知与闹钟：两种按各自语义处理 | 不遗漏任何期次 |
| FR-044 | 显式检查通知/精确闹钟/全屏提醒能力，权限缺失提供可执行设置入口 | 不能误报“保证锁屏响铃”，禁用态解释清楚 |
| FR-045 | 提供权限自检与测试闹钟（用户主动点击，开发/设置中可用） | 权限后测试可在真机观察声/震动/锁屏 |
| FR-046 | 手机重启、时间/日期/时区变动、权限重获后重建**未来**闹钟 | 不补响关机时间段；重建幂等 |
| FR-047 | 通知、音频、前台服务资源遵守 Android 生命周期及目标 SDK 限制 | 无卡死铃声/重复服务；真机测后台限制 |
| FR-048 | 用户静音/勿扰/厂商限制下仅提供授权范围内的行为，并明确提示 | 不声称绕过系统限制 |

### F. 完整 UI 与任务管理

| ID | 需求 | 可观察验收 |
|---|---|---|
| FR-049 | 首页「今天 / 接下来 / 待处理」，可见过期未完成和近期计划 | 视图排序、日期本地化、数目正确 |
| FR-050 | 全部任务列表，按状态/重复频率/提醒模式筛选、排序 | 每项展示下次日期与当前有效状态 |
| FR-051 | 月日历视图，点某天查看该日具体期次 | 短月、规则修改、例外正确展示 |
| FR-052 | 分类：系统预设+自定义类别，任务可属于一个分类 | 可重命名/删除分类，删除分类不删任务 |
| FR-053 | 标签：一个任务可关联多个自定义标签 | 过滤/搜索标签，删除标签不删任务 |
| FR-054 | 优先级：普通/重要（或低中高，但全局统一）；置顶/排序规则确定 | 重要状态不影响闹钟权限能力 |
| FR-055 | 搜索标题/备注、组合过滤与可预测排序 | 大量任务仍响应，结果稳定 |
| FR-056 | 批量暂停、恢复、删除、分类移动与标记处理 | 每项独立写事务，操作后给汇总和可撤销选项（适用时） |
| FR-057 | 历史页：已完成、已跳过、错过的期次，显示操作时间和历史筛选 | 可查单独一期及来源任务 |
| FR-058 | 任务创建表单“先核心，后高级”；高级规则预览、错误提示 | 创建普通任务少于 2 层跳转，表单状态保存 |
| FR-059 | 浅色/深色/跟随系统，完整视觉设计系统而非默认组件拼接 | 05 中截图基准和对比度达标 |
| FR-060 | 现代交互：一致圆角、间距、图标、动效、过渡、空/加载/失败态 | 减少动态效果时有合理静态回退 |
| FR-061 | 无障碍：可读字体缩放、点击区域、屏幕阅读器、颜色对比度 | 触达操作不用仅靠颜色区分 |
| FR-062 | 任务详情的单期操作与整体操作清晰区分，删前二次确认 | 用户不易误操作取消整条周期 |

### G. 本地数据、安全与导入导出

| ID | 需求 | 可观察验收 |
|---|---|---|
| FR-063 | SQLite 单一数据源、事务、稳定 ID、约束、索引、WAL（适用） | 重启、并发、关进程不丢数据 |
| FR-064 | Schema 迁移不清库、不失去完成历史和例外 | 从旧版升级的数据回归测试通过 |
| FR-065 | 可导出**全部**数据为版本化 JSON（可选择只导任务） | 完整记录、规则、例外、标签、历史和设置；不包含平台调度句柄 |
| FR-066 | 导入 JSON 前校验版本、格式、字段和体积，支持“合并/替换”且有预览 | 损坏输入不影响现有 DB，取消不修改数据 |
| FR-067 | 导入冲突按稳定 ID + revision/modifiedAt 处理，用户可预览冲突和选择策略 | 相同备份反复导入不导致重复任务/历史 |
| FR-068 | 导入后重新生成 OS 调度计划，不信任备份中的 PendingIntent/绝对通知 ID | 恢复到不同手机仍正常计划未来提醒 |
| FR-069 | 提供隐私说明、最小权限、删除数据/备份文件的明确提醒 | 默认无需账号、网络；日志不存用户明文标题和备注 |
| FR-070 | 设备重启、系统时间变更后的 reconcile 与 DB 错误恢复 | 异常可观测并提示，而非静默成功 |

### H. 构建、设备覆盖与维护

| ID | 需求 | 可观察验收 |
|---|---|---|
| FR-071 | Windows/macOS 可本地开发；GitHub Actions 自动测试构建 | PR 构建 APK 与日志可追溯 |
| FR-072 | tag 时制作同一签名的可升级 release APK | 旧 APK 升级新 APK 保留 SQLite 和权限策略 |
| FR-073 | vivo X100 首测，另外至少两个厂商/设备的真机（及多 API 模拟器） | 不是 vivo 私有 hack；设备矩阵记录真机限制 |
| FR-074 | 单元/集成/UI/真机验收留证据 | FR 编号→测试→截图/日志追溯 |
| FR-075 | 异常状态页、操作日志与排障导出（脱敏） | 可诊断权限缺失/计划未成功，无法确保触发时明确告警 |

## 3. 重要操作场景

1. **保险续费**：每年 11/20 09:00，闹钟；到期时响，完成这一期；下年照常。
2. **房租**：每月 31 日 09:00，2 月最后一天；原锚点仍是 31；旧期未完成可与新期共存。
3. **临时任务**：明天下午 15:00，一次性通知，通知被滑掉仍在待处理列表。
4. **每两周**：每两周周一与周四 20:00，锚点周不变，绝不按上次完成时间往后移动。
5. **每月第二个周一**：如果改为第 5 个周一，在不存在的月份无这一期，不能错误落到月末。
6. **跳过/改单次**：2027-02 这一期改到周二，3 月仍在正常规则时间；完成历史不更改。
7. **同时响**：20:00 保险与停车两个闹钟，共一份音频会话，两项各自可完成/延迟。
8. **到期没人操作**：60s 后停止声音，10min 后再次响；23:00–07:00 自动重响延期到 07:00；手动指定 23:20 仍按意愿响。
9. **多期积压**：11 月未交完仍有 12 月新一期；列表可区分 11 月与 12 月，两期操作独立。
10. **换机**：导出 JSON、在新手机导入，未来闹钟自动重建，旧手机的系统句柄不迁移。

## 4. 页面导航与信息结构

- 主导航：`首页` / `全部` / `日历` / `分类` / `设置`；搜索入口在全部页顶部。
- 首页：今天待办、过期未完成、未来列表、快捷创建、近期完成记录。
- 全部：搜索、筛选、排序、批量选择、任务卡片。
- 日历：月视图/日期明细，支持切换月份，标记当日期次/状态。
- 分类/标签：管理分类、标签、按分类和标签列任务。
- 历史：已完成/已跳过/未送达，按任务与时间筛选，操作时间细节。
- 创建/编辑：标题、时间、重复、提醒模式、备注，高级展开（N 间隔/第 N 星期/结束策略/铃声/震动/重响/分类/标签/优先级）。
- 任务详情：规则预览、下一期、未完成多期、历史、整体暂停/终止/删除。
- 期次操作：完成、延迟、跳过、仅本期改期、编辑本期后续规则。
- 设置：权限与测试、安静时段、默认提醒选项、主题、导入导出、数据清理、关于/隐私。

## 5. 非功能要求

- **离线**：所有提醒及数据库/备份处理无网络也能使用；默认不请求网络权限，除非用户自主触发帮助链接。
- **性能**：1000 任务 + 3 年历史时首页常见列表平滑；查询分页；周期预览有计算上限，不能无限扫描。
- **可靠性**：每次调度响应具备 `scheduleStatus`；权限/OS 失败不可假报成功；利用幂等与复核避免漏调与重复。
- **可维护性**：TS strict、eslint/prettier、Kotlin 静态检查、单元测试、ADR、版本化 API、版本化规则 JSON。
- **本地化**：初始简体中文，日期格式尊重设备区域设定；统一使用 24h 配置或系统偏好；不要用硬编码英语提示。
- **隐私**：不强制注册；导出文件由用户明确选择保存位置；备份可能包含敏感任务标题，提示保管。
- **无障碍**：最小触摸区建议 48dp、动态字体、TalkBack、清晰焦点与状态文本。



---


<!-- SOURCE: docs/02_RECURRENCE_AND_STATES.md -->

# 02 · 周期规则、单期例外、状态机和算法规范

## 2.1 时间与周期的基本定义

- 时间保存为 `anchor_local_date`（`YYYY-MM-DD`）、`local_time`（`HH:mm:ss`）、`calendar_zone`（默认 `DEVICE_LOCAL`，不是固定时区选择 UI）。业务周期按**设备当前当地日历**生成；OS 计划持有某一刻的 UTC epoch ms。
- 设备时区改变时重新把**未来当地日期+时间**解析成 UTC 调度点；旧期历史原始 UTC 时间不被改写。系统 DST 不存在的当地时间用当天此时间后的第一个有效时间；DST 重叠时选较早的瞬时点，且期次仅生成一次。
- `anchorLocalDate` 锚定周期规则的对齐位置，不因短月、延迟、完成、跳过改变。
- ISO 星期一=1，星期日=7，周的分组以周一 00:00 起算。
- **一次期次**由 `(taskId, ruleSegmentId, cycleKey)` 唯一标识；`cycleKey` 是规则基于日历计算生成的稳定键，不使用提醒日期或延迟时间当 key。
- `nominalLocalDateTime` 是本期原始应到日期；`effectiveLocalDateTime` 可因单期改期而变；`scheduledAlertAt` 可因延迟而变。三者绝不可混为一谈。

## 2.2 规则 DSL（抽象模型）

```ts
interface RecurrenceRuleV2 {
  version: 2;
  frequency: 'ONCE'|'DAILY'|'WEEKLY'|'MONTHLY'|'YEARLY';
  interval: number;        // 1..3650；每隔 N 个 frequency 周期
  byWeekdays?: number[];   // WEEKLY: 1..7，可多个；其他类型允许按策略组合
  monthPattern?:
    | { kind:'DAY_OF_MONTH'; day:number } // day 1..31；短月月底贴合
    | { kind:'NTH_WEEKDAY'; ordinal:1|2|3|4|5; weekday:1|2|3|4|5|6|7 }
    | { kind:'LAST_DAY' }
    | { kind:'LAST_WEEKDAY'; weekday:1|2|3|4|5|6|7 };
  yearPattern?: { month:number; day:number }; // 每年 2/29 -> 非闰年 2/28
  end?: {kind:'NEVER'}|{kind:'UNTIL_LOCAL_DATE'; date:string}|{kind:'COUNT'; count:number};
}
```

> 将 `end` 作为可选高级设置，不影响用户默认的「只通过完成关闭这一期，周期继续」语义；`COUNT` 仅计算生成期数，不按响铃次数和完成次数计数。每个规则段有生效起点、末端和不可变的 `anchor`。某些 UI 允许字段组合可能毫无意义，必须 Zod + Kotlin 双端同样验证。

## 2.3 各规则的精确定义

### ONCE

- Anchor 日期+时间就是唯一一期；已是过去则创建页明确让用户修改，不静默安排过去的系统闹钟。导入的历史一次期仍可以保留。

### DAILY / 每隔 N 天

- `index = floor(daysBetween(anchorDate, candidateDate)/N)`，只产生 `anchorDate + k*N calendar days` 的期次（k≥0）；不能靠上一次完成时间推进，不能用 UTC 时长 `24*3600*1000` 跨 DST。
- 例如 2027-01-01 每 3 天：1/1、1/4、1/7、1/10。

### WEEKLY / 每隔 N 周，可选多星期

- 定义 `anchorWeekStart` 为 anchor 所在 ISO 周周一；选择 `byWeekdays` 中的天；仅生成 `weekIndex % N == 0` 的星期；早于 anchor 的当天点忽略。
- 例如 2027-01-04（周一）开始每 2 周的周一、周四：1/4、1/7、1/18、1/21、2/1...。
- 星期数组去重排序，至少一个。若 anchor 本身不是已选星期，首期是 anchor 之后的第一个选中日期。

### MONTHLY / 每隔 N 月

- 从 anchor 月开始的第 `k*N` 个自然月产生候选。候选**每次直接由原始 monthPattern 计算**，不能从上一次落点推导。
- `DAY_OF_MONTH(31)`：2 月取 28/29，4 月取 30，3 月又取 31。
- `LAST_DAY`：取当月最后一日，与 `DAY_OF_MONTH(31)` 生成日期可能相同但规则含义不同。
- `NTH_WEEKDAY(ordinal=5,weekday=1)`：当月不存在第 5 个星期一**该月没有期次**；不要贴最后一个星期一。`LAST_WEEKDAY` 才选最后一个星期一。
- 例如 anchor 2027-01-31、每 3 月 31 日：2027-01-31 / 2027-04-30 / 2027-07-31 / 2027-10-31；锚点永远 31。

### YEARLY / 每隔 N 年

- 目标年份为 `anchorYear + k*N`；月份日期取 `yearPattern`。2/29 在非闰年调整到 2/28，2/28 的原有规则永不因此改成 2/29。
- `yearPattern` 需校验有效性（允许 2/29 作为特殊锚点，其余 2/30 等非法）；当 anchor 年的选定时间已过去，下一期按后续年份正常计算。

### 终止条件

- `NEVER` 默认；用户手动暂停/终止任务不等于完成本期。
- `COUNT(n)` 指该规则段实际生成的不同期次数量；跳过不存在的第 5 星期不会计数；已跳过/已完成的真实期仍计数。
- `UNTIL_LOCAL_DATE(date)`：包含该日期上的期次，不包含之后的；必须清晰展示“含截止当天”。

## 2.4 期次生成及性能

1. 按 `RuleSegment` 生效区间和锚点，生成区间内有序期次，不超过请求上限（如 10/100）；对 5th weekday 频率允许跳月，但设置硬扫描上界和可解释错误。
2. 使用 `(task_id, rule_segment_id, cycle_key)` 唯一索引 `INSERT ... ON CONFLICT DO NOTHING` 防重。相同日由两个不同规则段产生时遵守边界“本期属于哪个 segment”并且不双生。
3. 以**过去待处理期次 + 最近未来期次**作为调度候选，避免提前实例化十年记录。列表/日历预览可以按规则即时生成“虚拟 future preview”，到临近触发时再持久化。
4. `exact alarm` 不对每一份未来期直接注册 N 个 OS PendingIntent：Android 原生 `NextWakeCoordinator` 从 SQLite 计算所有待触发的最早时刻，只保留一个（或少量按明确约束划分）系统唤醒点。到点后事务中取出 `due <= now` 的全部事项并分别处理，再重排下一个唤醒。保证同刻集合原子处理和避免系统闹钟数量膨胀。
5. 同一事件即使 OS 广播重复投递，系统仍以 `eventKey=occurrenceId + scheduledAtMs + generation` 幂等确认，不重播已处理的提示。

## 2.5 修改规则与单期例外

**重要：这些是完整目标，不是延后写两行占位。**

`occurrence_overrides` 需覆盖：
- `SKIP`：本期取消且状态 `SKIPPED`，永久不发；不能用 `COMPLETED` 冒充。
- `MOVE`：只将当前期的 effective due 改到新日期/时间；原始 cycle key 与历史应到时间保留，未来规则不变。
- `CANCEL_OVERRIDE`：取消本期跳过/改单次，恢复原期（若时间已过，执行用户选择的过去任务策略）。

编辑操作提供三个范围（命名需一致）：
- **仅本期**：只写 override，不能修改整个 task rule。
- **本期及以后**：以当前期的边界拆分 `task_rule_segments`；旧段截止前一期，新段从本期开始，新的 anchor 和规则明确；先前已完成历史不迁移，新段不得覆盖旧段 cycle key。
- **所有期次**：更新任务全局属性（如标题）可以立即覆盖任务展示；若用户修改了重复规则，应给明确警示“历史仍保持原始记录，尚未完成的计划将重新计算”，在新 revision 下只重建未完成计划，保留 completed/skipped 审计历史。

已经产生的旧期是否在编辑时改变，由 UI 提供：仅影响尚未到期未来期次；还是覆盖所有未完成期次；默认**只影响尚未到期的未来期次**。不得悄悄移除旧期。RuleSegment 必须被标识 `effective_from_local_date` 和 `effective_until_exclusive_local_date`；重叠边界拒绝提交。

## 2.6 期次状态机

```text
DUE/PENDING ─触发 NOTIFICATION→ PENDING（已通知但待完成）
     │
     ├─触发 ALARM→ RINGING（运行时音频会话，持久期仍 PENDING）
     │                       ├─完成─────────────→ COMPLETED [终态]
     │                       ├─手动稍后─────────→ SNOOZED → 到时重新响 → PENDING
     │                       └─超时未操作───────→ PENDING [安排自动重响]
     ├─跳过───────────────────→ SKIPPED [终态]
     ├─完成───────────────────→ COMPLETED [终态]
     └─已过期但不可补发────────→ MISSED（保留可手动完成或归档）
```

- `PENDING/SNOOZED` 是未完成状态。`COMPLETED/SKIPPED` 是终态。`MISSED` 仅用于因关机或受限未实际送达的到期提醒，避免声称已提醒；手动可处理。
- `RINGING` 是 `ring_sessions` 的短时状态，不用永久挂在 occurrence 状态上，否则进程死亡无法恢复。
- 点击**稍后提醒**时自动重响计划被本次手动选择替代，`manual_snooze_at` 优先级高于安静时段；`next_alert_at` 只能有一个有效值。
- 完成时写 `completed_at`、cancel 当前 `alert_attempt`、撤销正在响的该项/通知、协调 OS 下一次唤醒。重复完成视为已完成而非报错。
- 标题更改不得重写历史 title snapshot：保存操作发生时的 `title_snapshot` 便于长期审计；主界面可以显示当前标题，历史显示发生时标题。

## 2.7 自动重响、手动延迟、安静时段

- 默认响铃 60s；系统权限允许则展示原生全屏页和高优先级通知；到期时无用户操作，在 60s 时结束当前铃声，不改完成状态。
- **自动下一次**计算为 `max(now, current_attempt_started_at + repeat_interval)`，如果落在安静时段则移到下一个 07:00；进入安静时段时不触发新的自动重响。适用于普通通知的可选重复。
- 用户**显式选择**“明天 09:00 / 自定义”不被安静时段改写（不可悄悄推迟用户点选时间）。
- 同一时刻多期聚合入一个 RingSession；每期有独立确认/延迟状态；仅所有已到期项都处理后允许提前停止铃声，会话超时则音频停止但剩余期仍安排未来重响。
- 原生锁屏页不能靠“关闭通知 = 已完成”骗过系统；用户若通过系统导航离开/清掉 UI，仍保持 PENDING 并按安静时段重响。
- 进入系统 DND/静音时遵循系统音频策略及授权，不保证突破系统配置。对“闹钟能用它就能用”只能承诺在系统许可范围内努力使用正确闹钟音频与 AlarmManager API。

## 2.8 崩溃、重启与系统时钟

- 系统重启后以前注册的 AlarmManager 计划会失效，接收 BOOT_COMPLETED 后读取 DB 重排**未来**提醒；用户未解锁或设备加密保护状态下不能访问普通 credential-encrypted DB 时，等 USER_UNLOCKED 后恢复。考虑 LOCKED_BOOT_COMPLETED 仅作有限早期恢复，不能假定库可读。
- 用户说**不要求关机期间补响**：重建时对关机期间过期但未送达的 trigger 记 `MISSED`，不集体响；保留在 App 的“错过”区域，未来计划正常安排。无法可靠分辨关机与系统延迟时，通过事件来源和日志提供明确策略，别假设所有过期都没响过。
- 系统时间/时区/DST 改变、权限撤销/重新授权、App 更新、新设备导入等触发 `reconcile()`。不可把 `scheduleNext()` 变成大量 PendingIntent。
- 用户**强制停止 App**、禁用通知/精确闹钟、极端厂商后台限制时，OS 可能不再按计划触发；产品权限检查和帮助页提示，不能声称有绕过能力。

## 2.9 可验证示例

| 编号 | 输入 | 预期 |
|---|---|---|
| R-01 | 2027-01-31 每月 31 | 1/31、2/28、3/31、4/30 |
| R-02 | 2028-02-29 每年 | 2028/2/29、2029/2/28、2030/2/28、2031/2/28、2032/2/29 |
| R-03 | 2027-01-04 周一每 2 周一/四 | 1/4、1/7、1/18、1/21、2/1 |
| R-04 | 每月 5th Monday | 不存在的月份没有期次，不替换为最后星期一 |
| R-05 | 每月 LAST Monday | 每月实际最后星期一都有期次 |
| R-06 | 11/15 未完成、12/15 新期出现 | 两期均独立可操作、同时可未完成 |
| R-07 | 22:55 响铃没操作 | 23:05 自动重响延到翌日 07:00 |
| R-08 | 22:55 选择 30min 延迟 | 23:25 如用户显式选定正常触发 |
| R-09 | 3月一例外挪到 3/20 | 4月仍按原规则触发 |
| R-10 | 连续两次点击完成 | 只存一次完成记录，无后续铃声 |

实现必须扩充并通过 `fixtures/recurrence_vectors.json` 的共享向量。



---


<!-- SOURCE: docs/03_ARCHITECTURE_AND_NATIVE.md -->

# 03 · 系统架构、原生接口、Android 闹钟可靠性

## 3.1 技术栈与目录

- **TypeScript（strict）**：React Native 应用、交互、Zod 参数校验、领域显示模型、设计系统、Android/iOS/桌面共用的业务类型与规则测试向量。
- **Expo Development Build**：允许自定义 Kotlin 模块，不能用 Expo Go 当最终闹钟测试环境。
- **Expo Router**：路由；**React Native Paper Material 3**：基础组件，但每一屏需要主题定制和组件状态规范；**Reanimated**：克制动画。
- **SQLite**：Android 上由 Kotlin NativeRepository **独占写入及统一读接口**（单份真实 `.db`）；React Native 不另建数据库。为了减少原生并发状态漂移，Android UI 查询也通过类型化 native bridge；未来 iOS/桌面可各自适配 SQLite Repo。可使用 SQLiteOpenHelper/AndroidX SQLite，若选 Room 需记录 ADR 和迁移方案。
- **原生 Android Kotlin**：AlarmManager、BroadcastReceiver、NotificationManager、RingingService、AlarmActivity、数据库事务、reconciliation。不能依赖 JS 运行时承担闹钟触发和处理。
- **规则引擎**：Kotlin 调度端为 Android 真正执行权威；TypeScript 提供与之相同的规则 DSL 供预览/跨平台，两个实现必须消费相同测试向量。不允许 UI 和后台对同一规则得出不同日期。

推荐仓库结构：

```text
app/                           # Expo Router 页面
src/
  theme/                       # Calm Modern design tokens, fonts, motion
  components/                  # TaskCard, DateTimePicker, RecurrenceEditor, AlarmSnoozeSheet...
  features/home|tasks|calendar|history|categories|settings|backup/
  domain/                      # 纯类型、Zod、规则展示、formatters
  repository/                  # ReminderRepository interface, AndroidNativeRepository
  platform/                    # NativeReminderAdapter, notification/permission abstractions
  i18n/
  assets/
modules/reminder-native/       # 本地 Expo Module；可在 prebuild 之后稳定保留
  android/src/main/java/.../
    ReminderModule.kt
    ReminderDatabase.kt
    RuleEngine.kt
    OccurrenceService.kt
    NextWakeCoordinator.kt
    AlarmReceiver.kt
    AlarmActivity.kt
    RingingService.kt
    ReminderActionReceiver.kt
    BootAndTimeReceiver.kt
    NotificationPublisher.kt
  expo-module.config.json
contracts/                     # TS 领域契约
fixtures/                      # 跨语言规则/状态测试向量
android/                       # 由配置可重现生成，不可手工改后被 prebuild 删除
.github/workflows/
docs/ADR/ docs/TRACEABILITY.md
```

本地 Expo Module 的持久性：若采用 `expo prebuild`，必须使用合适的 config plugin / 本地 module，防止原生组件和 manifest 定制在 clean prebuild 后丢失。官方参考 https://docs.expo.dev/workflow/customizing/ 。

## 3.2 逻辑模块与所有权

```text
RN TS screens + domain validation
        │ typed promises/events（仅 UI/命令；不能是 OS 唯一执行入口）
        ▼
Android Native Reminder Module
        │
        ├── NativeRepository ── reminders.db (only authoritative data)
        │     ├── Tasks / RuleSegments / Occurrences / Overrides
        │     ├── Categories / Tags / Settings / AuditLog
        │     └── AlertAttempts / RingSessions / NextWake
        │
        ├── RuleEngine & OccurrencePlanner
        ├── NextWakeCoordinator ── Android AlarmManager
        ├── AlarmReceiver / ActionReceiver / BootAndTimeReceiver
        └── NotificationPublisher / RingingService / AlarmActivity

future iOS: iOSSQLiteRepository + Swift AlarmAdapter
future desktop: desktop SQLiteRepository + NativeNotificationAdapter
```

`NativeRepository` 是**Android SQLite 唯一命令入口**；TS `repository` 通过模块暴露 `listTasks`, `getTask`, `listOccurrences`, `createTask`, `updateTask`, `setOccurrenceState`, `importBackup`。原生 receiver/action 直接调用 Kotlin service/use case，不调用 JS。UI 通过 Promise + change event + foreground focus refresh 更新数据。

## 3.3 Native Bridge API 契约

- `getCapabilities(): Promise<CapabilitySnapshot>`：系统版本、notifications、exactAlarm、fullScreenIntent、batteryOptimizationHint、canPlayAudio、suggestedSettingsDeepLinks；未授予权限不许隐瞒。
- `requestPermissions()` / `openSystemSettings(kind)`：精确权限检查后打开**系统**设置，不伪造权限弹窗。
- `createTask(input)`、`updateTask(id, patch, scope)`、`pauseTask`、`resumeTask`、`terminateTask`、`softDeleteTask`、`purgeTask`；结果含 `revision`,`scheduleStatus`,`warnings`。
- `getTask(id)`、`listTasks(query)`、`listOccurrences(query)`、`getOccurrence(id)`、`getMonthOverview(month)`、`getHistory(query)`、`listCategories`,`listTags`,`search`。
- `previewOccurrences(input,count)`、`overrideOccurrence(id, moveTo|skip|undo)`、`completeOccurrence(id,commandId)`、`snoozeOccurrence(id,untilUtcMs,commandId)`、`bulkMutate(ids,action)`。
- `getSettings` / `updateSettings`、`getPendingScheduleDiagnostics`、`reconcileNow`、`scheduleTestAlarm`（需用户主动触发）、`getDiagnosticReport`（脱敏）。
- `exportBackup(options)`、`inspectImport(uri)`、`applyImport(uri, mode, conflictPolicy)`；Android Storage Access Framework 读写 `content://` URI；可用 base64 小数据做调试，但生产不能把 50MB 文件整段通过 JS bridge。
- 原生事件 `reminderDataChanged` 和 `permissionStateChanged`：仅用于 UI 刷新，不能用于调度的唯一依据。

错误码：`VALIDATION_ERROR`,`PERMISSION_DENIED`,`EXACT_ALARM_UNAVAILABLE`,`FULL_SCREEN_UNAVAILABLE`,`DB_ERROR`,`MIGRATION_FAILED`,`SCHEDULE_FAILED`,`STALE_REVISION`,`STALE_OCCURRENCE`,`CONFLICT`,`INVALID_BACKUP`,`UNSUPPORTED_BACKUP_VERSION`,`IMPORT_ROLLED_BACK`,`UNSUPPORTED_RULE`。明确界面文案与建议操作；原生禁止只抛含糊字符串。

## 3.4 事务与 OS 非原子协调

数据库事务和 `AlarmManager.setAlarmClock` **不能共同提交原子事务**。必须采用 **outbox/reconcile 模型**：

1. Kotlin DB 事务验证 `revision` / 幂等 `commandId`，写 task + segments + overrides + occurrence changes + `schedule_generation += 1` + `needs_reconcile=1`。
2. 提交后调用 `NextWakeCoordinator.reconcile()`，用 DB 的下一个 `next_alert_at` 生成全局下一次 PendingIntent（generation 作为标识/校验）；按系统权限选择合适精确 API。
3. 成功写 DB `scheduled_wake`（下一计划和 generation），清理 `needs_reconcile`；失败留下错误状态并显式返回 `scheduleStatus:ERROR`。
4. OS Receiver 进来后即从 DB 校验 generation、期次是否仍 PENDING、到点集合是否属于最新计划，然后事务更新尝试与下一事件；最后 re-arm。
5. App 启动/Resume、系统重启、时间改变、权限变化/恢复、导入完成、原生服务异常后尝试幂等对账。
6. 对系统强制停止或权限被用户撤销，只能在下次可执行时恢复；UI 显示明确警示。不把 OS API 调用成功视为一定准时触发。

**单全局最近闹钟方案**：通过 `scheduled_wake` 仅安排最早待触发时间；到达后批处理全部 `next_alert_at<=now` 的记录，再安排下一个。这解决大量任务在 OS 安排大量重复精确闹钟的问题。技术 Spike 需验证精确闹钟平台对应用场景/权限的政策与适用性。必要时出 ADR 改为少量窗口调度，但不能放弃原生执行。

## 3.5 AlarmReceiver 时序

```text
OS wakes native AlarmReceiver (PendingIntent)
  ├─ validate token, generation and current DB
  ├─ gather all due occurrences, sort by scheduled time + stable id
  ├─ transaction: mark attempt fired / ensure idempotency / compute next attempts
  ├─ NOTIFICATION: post notification per occurrence
  ├─ ALARM: create/update single RingSession, post high-priority alarm notification
  │          ├─ conditionally launch AlarmActivity via full-screen intent
  │          └─ start native ringing foreground service when permitted
  └─ reconcile next OS wake (including unhandled retries)

RingingService stops audio after configured 60s, releases AudioFocus/media/vibration;
  if no user action, those pending occurrences' future retry remains planned.
ActionReceiver COMPLETE/SNOOZE uses Kotlin DB transaction then stops/unlinks current ringing item.
```

## 3.6 Android API 与权限策略

- `AlarmManager.setAlarmClock()` 是首选需精确的真实闹钟计划 API；按 targetSdk/version 核验 `SCHEDULE_EXACT_ALARM` 或适合真实闹钟且满足商店政策时 `USE_EXACT_ALARM` 的选择。**不要两个权限未经分析全声明**；应有 ADR 记录发行渠道与政策适用。使用前调用 `canScheduleExactAlarms()`。
- `POST_NOTIFICATIONS`（Android 13+）、通知 channel（ALARM/NORMAL）、`USE_FULL_SCREEN_INTENT`（Android 10+，Android 14+ 可用状态与授权限制）、`RECEIVE_BOOT_COMPLETED`、`VIBRATE`、前台服务及其类型权限（按当前 targetSdk 合规选择）应逐项核查。
- 锁屏 Activity 使用适用的 `setShowWhenLocked`, `setTurnScreenOn`，不是随便调用 `startActivity` 强行绕开后台启动限制。优先使用 FullScreenIntent 提供合规唤醒路径；不具备权限时通知降级并提示。
- 设备锁屏时的「完成」「稍后」按钮通过不可变/受约束的显式 PendingIntent + request code/nonce + current DB 校验处理；不要通过公开 exported 组件让其它 App 猜 ID 操作。
- `RingingService` 选 `AudioAttributes.USAGE_ALARM`，音频焦点和震动按设置/平台政策执行；服务停止时释放音频焦点、MediaPlayer 和 VibrationEffect。铃声找不到时使用安全默认系统音源。
- `AlarmActivity`/通知需要部分锁屏可见、无障碍标签、按键防连点和清晰的手动延迟选项。系统可能禁止完全不可关闭的 UI；**退出界面不会自动标完成**，而是继续未完成自动重响。
- 普通通知的定时可以共用 `NextWakeCoordinator` 和 Receiver，但不要升级成持续铃声服务。Notification channel 的用户设置最高优先，应用不能强行覆盖。
- vivo X100 及其它国内 Android ROM 的后台管理、自启动/电池优化只能提示用户按官方系统设置授权；不可绕过安全设置。

**官方资料**：
- https://developer.android.com/develop/background-work/services/alarms
- https://developer.android.com/about/versions/14/behavior-changes-14
- https://developer.android.com/reference/androidx/core/app/NotificationManagerCompat
- https://developer.android.com/reference/android/app/AlarmManager

## 3.7 编辑、重排与高并发事件

- 所有命令入原生 serial executor/事务，并有乐观版本号；提交后异步/同步 `reconcile()` 返回调度结果。
- 删除/暂停任务应撤销相应 pending intents/通知/正在响的 item；全局最早唤醒需要重算，不能只取消一个 OS 闹钟导致其它任务失效。
- 多个同时响的不同项目共用一份 `RingSession`；不同 notification ID 仍独立，避免一个完成其它一起消失。
- 闹钟响铃时如果发生新一期触发，追加到当前会话并可浏览；原生 Activity 在进程重建时从 DB 恢复 session items。
- Task 大批量操作按有限批次事务，不阻塞 UI；变更回调提供进度和失败逐项报告。
- 错误记录原生 `attempt`/`reconciliation_log`，不记录标题/备注内容到外部日志；UI 提供脱敏诊断导出。

## 3.8 端到端测试的硬要求

**真实设备**：调度 + 退出 RN 界面 + 关闭屏幕 + 到点响铃 + 60s 自动停 + 间隔重响 + 完成/延迟 + 权限撤销/重授 + 重启未来恢复 + 长时间待机 + 设备厂商后台限制。`adb force-stop` 和“划走最近任务”是不同状态，测试报告必须区分，禁止宣称 force-stop 后可按时响。

**自动化**：TypeScript 单测、Kotlin RuleEngine 单测、SQLite migration 测试、Bridge mock 契约测试、原生 Instrumentation（Receiver 和 DB）、Detox/Maestro UI E2E（选与版本兼容方案），CI 用固定真实编译命令。



---


<!-- SOURCE: docs/05_UI_DESIGN_SYSTEM.md -->

# 05 · Calm Modern UI/UX — 精致现代，而非简陋

## 5.1 设计定位与必须坚持的原则

关键词：**安静、克制、有品质、易扫读、易触达、可依赖**。参考现代系统应用的精致排版与结构化信息，不抄袭特定 App，也不把 React Native Paper 的默认组件串联就算完工。

设计目标：用户用 5–15 秒即可新增一次性提醒；一年只看一次的保险提醒和每天的习惯提醒同样好找；重要操作优先但不制造恐慌；系统受限和正在响铃时状态清晰。全局深色/浅色主题、动效一致、可访问且有真实空态/错误态。

## 5.2 设计 token（建议，Agent 可用 ADR 微调，但必须整体统一）

### 色彩

| token | Light | Dark | 用途 |
|---|---|---|---|
| background | `#F6F8FB` | `#0D1118` | 主页面背景 |
| surface | `#FFFFFF` | `#171D27` | 主要卡片/面板 |
| surfaceElevated | `#FFFFFF` | `#202938` | 弹出层与底部弹窗 |
| textPrimary | `#171C26` | `#F3F6FA` | 大标题/重要数据 |
| textSecondary | `#667183` | `#A5B1C2` | 时间/辅助说明 |
| accent | `#4169E1` | `#7B9DFF` | 交互重点、活跃选项 |
| accentSubtle | `#E9EEFF` | `#203052` | 次级蓝色底 |
| positive | `#1D956D` | `#54D2A5` | 已完成反馈 |
| warning | `#BD7924` | `#E9B96C` | 未完成过期提醒 |
| destructive | `#CF4B55` | `#FF7C85` | 删除及阻断错误 |
| divider | `#E8EDF4` | `#2D3746` | 分割线 |

说明：必须评估 WCAG 4.5:1 文本对比度，次级灰/蓝色在小字号可能不达标，必要时增加对比度，而不是机械照抄十六进制。

### 排版

- 默认使用平台系统字体；中文优先系统 Noto Sans CJK / Android 字体回退，避免引入授权不明字体资源。
- `display` 30/36 semibold（首页“今天”）；`titleL` 24/30 semibold；`titleM` 20/26 semibold；`body` 16/24 regular；`bodySmall` 14/20；`caption` 12/17，只用于非关键元数据。
- 重点数字（今天待办数、闹钟时间）允许 tabular numerals / 跨平台同宽数字渲染；日期标签不能省略年份导致歧义。
- 正文默认左对齐，文本不在卡片里充满多行密集排布。响应设备字体缩放和屏幕宽度调整。

### 间距、布局、形态

- 4pt 栅格：4/8/12/16/20/24/32；页面左右安全间距 20dp；卡片 padding 16–20dp；组间隔 24dp。
- 主要卡片圆角 18dp；输入/选项 12dp；BottomSheet 24dp；圆形浮动“＋”按钮 999dp。
- 轻微阴影只用于明显漂浮的控件，卡片层级主要靠 surface 色差与边线；不要全屏大量毛玻璃和阴影。
- 触摸区域至少 48×48dp（密集日历可有更合理的无障碍放大逻辑）；适配动态字体与长标题换行。
- 列表空状态用原创简洁矢量插画/图标、标题、解释和一个正向 CTA；不要无意义表情/默认“暂无数据”。

### 动效与触感

- 交互反馈 120–180ms；页面过渡 200–280ms，平滑渐进的 easing。
- 完成任务：卡片 150–220ms 收拢到历史分区，轻微 haptic（若启用），不使用烟花式动画。
- BottomSheet 打开：遮罩/位置同步；创建成功后回到时间线定位新提醒。
- 尊重系统 Reduce Motion：可减少或关闭过渡；响铃本身不靠动画传达状态。

## 5.3 信息结构（五个主标签页，可随屏宽调整）

1. **首页**：欢迎语 + 今日待处理摘要 + “过期未完成”折叠区域 + 今日时间线 + 未来 7 天 + 主 CTA「新建提醒」。首页不能堆统计图表。
2. **全部提醒**：搜索条、按通知类型/状态/类别/优先级的筛选 chips、排序器、任务分组、批量编辑按钮。未完成跨期以可展开列表显示。
3. **日历**：月视图（日期格用小点或数量显示）+ 下方日期明细 Sheet；可以切月/回今天；不漏掉改期和跳过状态。
4. **分类**：分组列表、标签 chips、分类管理；支持“未分类”过滤。
5. **设置**：提醒权限、测试闹钟、安静时段、铃声/震动默认值、备份/导入、主题、诊断、隐私说明。

辅助路由：任务详情、历史、创建/编辑、重复规则编辑器、单期操作 Sheet、导入预览/冲突解决、权限引导、全屏原生闹钟。

## 5.4 关键页面构成

### 首页结构

```text
顶部：今天 + yyyy年m月d日 · 右侧设置入口
次标题：让重要的事，都如期发生。
轻量摘要：待处理 N / 未来 7 天 N（2 卡，在小屏竖向堆叠）
内容一：未完成/过期 (按时间分组，可展开)
内容二：接下来 (只展示最重要近期 5 项，查看全部)
固定行动点：主色高对比 “＋ 新建提醒”
底部：5 个导航项（窄屏注意中文长度，必要时 icon + 小标签）
```

### 任务卡片至少包含

- 任务名（最多 2 行 + 标题全文 TalkBack 可读）、醒目日期时间、重复规则短描述、类型图标、类别颜色点、状态文字。
- `ALARM`/`NOTIFICATION` 区分图标但不能仅靠颜色区别。
- 当前期未完成可直接「完成」「稍后」，卡片更多操作进入详情；不要在小卡片硬塞 5 个按钮。
- 长按进入批量选择；滑动快捷操作属于可选增强，必须提供不依赖手势的等价按钮。

### 创建/编辑（渐进式表单）

主区域：标题（焦点）、日期/时间（系统/定制统一风格）、通知/闹钟 segmented control、重复下拉（单次、每日、每周、每月、每年、自定义），保存主 CTA。

“更多选项”展开：每隔 N、指定星期、月末/第 N 星期 X、截止方式、自动重响、响铃时长、安静时段覆盖、铃声/震动、分类标签、优先级、备注；底部实时预览前 5～10 次日期。保存前校验，不在 UI 提交错误日期/时区。

### 编辑周期操作提示

点击某一日历期次的“编辑”：弹出三选项：**仅这一次 / 这次及以后 / 整个计划**，并展示受影响实例数。不能无提示将本期修改传播给以后。

### 闹钟页（**原生 Kotlin Activity**）

- 即使 RN JS 没启动也能渲染：当前时间、响铃任务标题、原始/有效日期、期次编号（如 2027 年 3 月）、简短备注。
- 大面积清晰「完成」按钮；「稍后提醒」按钮打开 5/10/30/60min、明天、自定义时间；支持多个同时到期任务逐项处理。
- 锁屏可读、对比度达标、按钮巨大且误触保护；若因系统权限无法全屏，降级显示高优先级通知并在应用设置里解释。
- 声音关闭不等于任务完成；RN 前台回到界面时可看到仍未完成的期次。

### 导入与备份

- 导出页说明备份内容、时间、文件位置和隐私风险，显示已选“全部/仅任务”。
- 导入页分“选择 JSON → 检验 → 预览条数/冲突 → 合并/替换 → 执行 → 结果”6 步。
- 冲突预览使用人类可理解的“保留本机/使用备份/跳过”，有恢复前提醒；不要一次误点击清空数据。

## 5.5 UI 完整验收（必须有截图）

Agent 至少提供以下浅色/深色截图（手机宽度普通、窄屏各一套关键页）：

1. 首页：空、3 项正常、含过期未完成；
2. 全部：搜索结果/无结果/筛选/批量模式；
3. 创建：基础、复杂周期编辑、规则预览/输入校验；
4. 日历：有不同状态日期、选中日期弹层；
5. 详情：周期实例（多期未完成）、归档历史；
6. 原生闹钟：锁屏正常、多提醒一起响、延迟选项；
7. 权限页：全部授权/缺少精确闹钟/缺少全屏权限；
8. 导入：预览和冲突解决；
9. 设置：主题切换、安静时段、音频选项。

必须通过：TalkBack 操作、屏幕 200% 字体缩放、横屏基本可操作、深色对比度、长中文标题不越界、减少动画开关、无内容时视觉不空洞。风格一致性由统一 tokens、组件 Storybook/视觉回归截图（若可集成）保障。



---


<!-- SOURCE: docs/06_EXPORT_IMPORT_AND_PLATFORMS.md -->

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



---


<!-- SOURCE: docs/07_ACCEPTANCE_TEST_MATRIX.md -->

# 07 · 完整验收矩阵与测试方法

> 最终交付：所有 `ANDROID-FULL` 的 FR-001..075（存在留号但没有定义的 ID 不参与）都必须映射到至少一个自动化、真机或手工测试记录。不能把“测试计划已写”冒充“已执行通过”。Agent 应生成 `docs/TRACEABILITY.md`，记录每项 FR 实际的测试 ID、结果、日志/截图路径和设备。

## 7.1 环境覆盖矩阵

| 环境 | 目标 | 必测重点 |
|---|---|---|
| TypeScript / Node | 规则向量、类型、表单、导入 JSON | DST、时间边界、规则验证、状态机、无效输入 |
| Kotlin/JUnit Robolectric（视兼容性） | Android 规则+协调器逻辑 | 原生不依赖 JS、事务、幂等、计划重建 |
| Android Instrumentation + 模拟器 | SQLite Migration、Receiver/Service 触发 | DB 双事件、重复 PendingIntent、通知动作 |
| vivo X100 真机 | 首测设备，实际 ROM 电源管理 | 退出 UI、锁屏/息屏、长待机、闹钟权限 |
| 另一个国产 Android 厂商真机 | 非 vivo ROM 兼容 | 电池管理差异/开机恢复 |
| Pixel/三星或其它 Android 真机 | AOSP/国际 ROM 实况 | 不同 SDK 版本权限行为 |
| Android 版本矩阵 | 当前 targetSdk 及最低兼容版本 | API 31/33/34+ 特殊权限、升级安装 |
| iPhone（后续阶段） | AlarmKit/Swift 适配 | 授权、Lock Screen、Native actions、数据互通 |
| Windows/macOS（后续阶段） | 桌面提醒适配 | 睡眠、通知、双栏布局、SQLite 迁移 |

## 7.2 周期精度测试（至少 25 条）

- `TC-R-001` 每天锚点正常，每 3 天保持间隔，遇跨月不漂移。
- `TC-R-002` 每周多星期、每隔 2 周，周一作为 ISO 周起点。
- `TC-R-003` 从周三创建但选择周一，过去当周周一不被错误补响。
- `TC-R-004` 2027/01/31 每月 31：2/28、3/31、4/30。
- `TC-R-005` 2028/01/31 每月 31：2/29。
- `TC-R-006` 2028/02/29 每年：2029/02/28，2032/02/29。
- `TC-R-007` 每 2 年正确对齐 anchorYear，不按每 730 天。
- `TC-R-008` 每 3 个月 31 号：1/31、4/30、7/31、10/31。
- `TC-R-009` 每月最后一天 vs 每月 31 日规则 ID 不混淆。
- `TC-R-010` 每月第二个星期一在不同月份正确。
- `TC-R-011` 每月第 5 个星期一：当月没有则跳过，绝不落最后一个星期一。
- `TC-R-012` 每月最后一个星期五：按当月日历计算。
- `TC-R-013` N 为 0/负数/过大、日期无效、星期数组为空时阻止保存。
- `TC-R-014` 规则 COUNT(12)，只生成 12 期，不把自动重响算为新一期。
- `TC-R-015` UNTIL 截止日包含当日期次，晚一天则不生成。
- `TC-R-016` DST 春季不存在的时间、秋季重复时间唯一触发。
- `TC-R-017` 修改设备时区后重排未来日期，历史不漂移。
- `TC-R-018` 锚点日期在过去，预览下一期必须在未来。
- `TC-R-019` 每月第 5 星期查找不死循环，预览有可接受上界。
- `TC-R-020` 所有候选按确定性排序、去重，RuleSegments 边界不重复。
- `TC-R-021` 单期 MOVE 改期后下一期日期不变。
- `TC-R-022` 单期 SKIP 正确终止当期，但不终止整个周期。
- `TC-R-023` 从本期以后编辑 RuleSegment，旧 completed/skipped 不变。
- `TC-R-024` 编辑整个规则，历史时间快照不重写，未来计划替换正确。
- `TC-R-025` TS/Kotlin 对同一个 fixtures 集合生成相同 LocalDate/UTC 结果。

## 7.3 任务与状态机测试（至少 18 条）

- `TC-S-001` ONCE 创建→到期→完成，不能再次触发。
- `TC-S-002` 每年保险完成 2027 年，本期终止但 2028 年仍有计划。
- `TC-S-003` 上月未完成与本月期次同时存在，操作互不影响。
- `TC-S-004` 相同完成命令重复投递，仅记录一次完成并清理后续闹钟。
- `TC-S-005` 完成和延迟竞态，最终结果符合事务版本校验，不出现两个下一次计划。
- `TC-S-006` 用户选择稍后 5/10/30/60min、明天 09:00、自定义时间分别准确。
- `TC-S-007` 点击稍后后当前声音停止，下一次仅指定时刻响。
- `TC-S-008` ALARM 持续 60 秒后自动停止声音，状态仍未完成。
- `TC-S-009` 自动重响每 10 分钟直到完成；夜间 23:00–07:00 不产生自动新响铃。
- `TC-S-010` 用户明确 23:25 的初次提醒或手动延迟可照常触发。
- `TC-S-011` 普通通知默认为一次，清除通知不修改完成状态。
- `TC-S-012` 普通通知选择重复间隔后只对未完成期次继续发。
- `TC-S-013` 同时三个 ALARM→一段铃声+三项操作，任何一项完成不取消剩余项。
- `TC-S-014` 同时 ALARM 和 NOTIFICATION 都触发，普通通知不被合并丢失。
- `TC-S-015` 暂停不删除历史、不再安排后续；恢复会重新计划未来期次。
- `TC-S-016` 终止计划与删除数据是两种可区分的操作。
- `TC-S-017` 未处理铃声界面被系统关闭仍按 PENDING，后续催促不失效。
- `TC-S-018` 单期跳过保留 SKIPPED 历史和操作时间，不改其它期。

## 7.4 OS/权限与真机测试（至少 14 条）

- `TC-A-001` 首次进入权限页正常区分通知、精确闹钟、全屏通知。
- `TC-A-002` 缺少通知权限时，普通通知显示清楚限制，不假称已正常计划。
- `TC-A-003` 缺少精确闹钟授权时，不能报告闹钟已保证触发。
- `TC-A-004` 全屏提醒被禁止时，正确通知降级；应用清晰解释限制。
- `TC-A-005` 退出 RN 界面（不是强制停止）+ 锁屏仍可按系统支持路径响铃。
- `TC-A-006` 原生闹钟上完成/延迟在 JS 未启动时成功更新 DB。
- `TC-A-007` 单次铃声超时释放 AudioFocus/MediaPlayer/vibration。
- `TC-A-008` App 重启/进程被系统回收后提醒计划能保持一致。
- `TC-A-009` 手机重启后恢复未来提醒，关机期间不批量补响。
- `TC-A-010` 系统时间手动变更时无重复/丢失未来任务。
- `TC-A-011` 时区变动重排未来计划，历史不变。
- `TC-A-012` 撤销再授权权限后重建计划。
- `TC-A-013` vivo 自启动/电池管理限制只显示指南，不能通过隐藏接口强制绕过。
- `TC-A-014` 明确区分“后台划掉”与 `adb force-stop`；强制停止后的 OS 限制在帮助页告知。

## 7.5 UI/数据/运维测试（至少 16 条）

- `TC-U-001` 首页、任务、日历、分类、设置、详情/历史各页面完整，导航连贯。
- `TC-U-002` 1 分钟内创建每日/复杂周期任务且有预览；输入错误提示可见。
- `TC-U-003` 深色/浅色下文字及交互色对比度符合 design spec。
- `TC-U-004` 大字号、窄屏、TalkBack、长标题不溢出。
- `TC-U-005` 任务筛选、搜索、排序、批量暂停/恢复/删除正确。
- `TC-U-006` 标签、分类管理中删除分类不删任务。
- `TC-U-007` 动效克制，系统减少动画时有静态回退。
- `TC-D-001` SQLite migrate v1→v2 等真实旧版本备份，历史和例外保留。
- `TC-D-002` 模拟进程崩溃/重复接收/重排 generation 不产生幽灵闹钟。
- `TC-D-003` JSON 全量导出再导入，任务/规则/历史/标签设置完整。
- `TC-D-004` 同备份 MERGE 两次不重复，冲突策略正确。
- `TC-D-005` REPLACE 中途失败能回滚，原库没有部分破坏。
- `TC-D-006` 损坏/恶意/新版不可识别 JSON 拒绝导入且数据库不变。
- `TC-CI-001` PR Actions 可重建 Node/Android 环境并编译 debug APK。
- `TC-CI-002` tag Actions 制作同签名 Release APK，资产可下载。
- `TC-CI-003` release APK 覆盖安装旧版，SQLite/备份/规则/权限状态保留。

## 7.6 需求到测试追溯

见同目录 `FR_TRACEABILITY.csv`：每一行 `FR-ID, requirement-group, acceptance-test-ids, platform`。这个 CSV 是设计映射，不代表测试已运行；Agent 应新增 `test-result`, `device`, `log/artifact` 字段并持续更新。

**正式 Android 全量版出口条件**：每个 FR 都有实际可运行实现和测试证据；未解决的权限/设备差异应在版本说明及用户帮助页明确，而不是隐藏。若有真正无法满足的系统约束必须提交 ADR 并由用户确认新的产品行为。



---


<!-- SOURCE: docs/08_CI_CD_AND_OPERATIONS.md -->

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



---


<!-- SOURCE: docs/09_DELIVERY_TASKS.md -->

# 09 · 交给 Agent 的全量任务拆分（不是 MVP 截断）

项目采用**分期编码、统一全量验收**。不要因为早期里程碑没有日历/备份/复杂规则就把它从产品目标移除。

## 阶段 0 · 冻结规范/兼容矩阵

- `T0.1` 读完本包建立 FR→代码→测试 `docs/TRACEABILITY.md`。
- `T0.2` 锁定 Expo SDK/RN/Node/JDK/Gradle/Android targetSdk 兼容矩阵及实际安装步骤。
- `T0.3` 建目录、TypeScript strict、lint/prettier、GitHub debug CI。
- `T0.4` 原生本地 Expo Module 与 config plugin 真实 prebuild 可复现。
- **出口**：新开发者在 Windows/macOS 按 README 可以构建 debug APK。

## 阶段 1 · 真正原生闹钟纵切片

- `T1.1` Kotlin SQLite 数据库与简单创建一次性任务 Native API。
- `T1.2` NextWakeCoordinator/AlarmManager/Receiver/Activity/Service，形成闹钟首次触发。
- `T1.3` 原生完成与延迟，未处理超时自动重响（不经过 JS）。
- `T1.4` 测试通知权限、精确闹钟、全屏能力，真机 vivo X100 锁屏。
- `T1.5` Boot 恢复未来计划、App 进程销毁后重建数据、调度失败告警。
- **出口**：真机展示具体条件下不打开 RN UI 也能响铃并完成/延迟；未测试条件不宣称通过。

## 阶段 2 · 全周期数据/实例管理

- `T2.1` v2 规则引擎全部形态 + 共享测试向量：间隔 N、NthWeekday、LastDay、LastWeekday、2/29、31 日、COUNT/UNTIL。
- `T2.2` RuleSegments、单期 MOVE/SKIP、三种编辑范围、历史快照、按期独立状态。
- `T2.3` 多期未完成、安静时段、普通通知可选重复、同刻聚合。
- `T2.4` SQLite 正式迁移、幂等、冲突和 crash test。
- **出口**：所有 TC-R、TC-S 测试通过，数据库与原生 OS 计划可重建。

## 阶段 3 · 全部管理功能与完整 UI

- `T3.1` Calm Modern tokens/组件库、Theme、空态/错误态、动效/无障碍。
- `T3.2` 首页/全部/日历/分类/设置/历史/详情全页。
- `T3.3` 精致任务创建与完整复杂规则编辑器，预览和高级设置。
- `T3.4` 分类/标签/优先级/筛选/搜索/排序/批量操作。
- `T3.5` 原生锁屏闹钟 UI 完整美化且系统可靠性不降级。
- `T3.6` 浅/深主题截图、字体 200%、TalkBack、长内容适配。
- **出口**：FR UI 全量完成，视觉与交互通过用户设备验收。

## 阶段 4 · JSON 备份恢复与数据耐久

- `T4.1` JSON schema v2 + 历史/例外/分类/设置全量导出。
- `T4.2` SAF 文件选择、校验、导入预览、MERGE/REPLACE、冲突策略、完整事务回滚。
- `T4.3` 新机恢复后重新安排未来提醒；数据迁移从 v1→v2。
- `T4.4` 异常输入/重复导入/不同手机日期规则测试。
- **出口**：从一台 Android 导出到另一台 Android 导入，原始逻辑和未来提醒一致。

## 阶段 5 · Android 正式全量版

- `T5.1` 不同品牌/API 真机矩阵；锁屏、长待机、权限撤销、恢复及系统更新。
- `T5.2` 性能/内存/音频泄露/耗电检测，1000 任务+历史数据。
- `T5.3` CI signed Release 与安全密钥管理、APK 升级保持数据。
- `T5.4` 全 FR→TC 追溯闭环，不得出现“功能只列在文档但代码没有”。
- **出口**：Android 所有 `ANDROID-FULL` FR 通过，有缺陷必须展示并修复或经用户批准的 ADR 标注。

## 阶段 6 · iOS 交付（用户表示要后续支持）

- `T6.1` Swift/iOS DB 与提醒 Adapter、AlarmKit 授权及版本能力矩阵。
- `T6.2` RN 页面/规则与 Android 共用，iOS 权限、闹钟、完成、延迟、历史与导入导出。
- `T6.3` iPhone 真机与系统限制验收、macOS CI/TestFlight、文档中的功能差异说明。

## 阶段 7 · Windows/macOS 交付（用户表示要更后支持）

- `T7.1` 桌面壳技术 ADR（Tauri/Electron/RN Mac/Windows），共享 TS 领域包。
- `T7.2` 桌面通知/调度适配、SQLite、双栏 UI、导入导出。
- `T7.3` sleep/唤醒与权限限制文档、安装/升级自动构建。

## 阶段 X · 用户明确批准才做

- 账号/云同步/家庭共享与服务器（建议 Go），必须先确认隐私和多设备响铃策略。

## PR 完成定义（每个阶段适用）

每个 PR 需要：代码、单元/集成测试、可执行构建命令、成功日志或失败说明、设计截图（若改 UI）、变更 FR ID 与测试 ID、数据迁移影响、设备版本、已知系统限制；没有运行证据的测试标记 NOT_RUN，禁止写 PASSED。



---


<!-- SOURCE: docs/10_REFERENCES_AND_RISKS.md -->

# 10 · 官方参考、平台限制与尚需实验的工程风险

> 资料核对日期：2026-11-22；开始开发时必须重新核对与所选 targetSdk/Expo SDK 一致的最新官方文档。

## 10.1 官方来源

1. Android Developers / Schedule alarms — https://developer.android.com/develop/background-work/services/alarms
   - `setAlarmClock`, 精确闹钟授权、canScheduleExactAlarms、非精确周期闹钟。
2. Android Developers / Android 14 behavior changes — https://developer.android.com/about/versions/14/behavior-changes-14
   - 全屏意图/后台启动/前台服务/权限变化。
3. Android API / AlarmManager — https://developer.android.com/reference/android/app/AlarmManager
4. AndroidX / NotificationManagerCompat — https://developer.android.com/reference/androidx/core/app/NotificationManagerCompat
5. Expo / Add custom native code — https://docs.expo.dev/workflow/customizing/
6. Expo / SQLite — https://docs.expo.dev/versions/latest/sdk/sqlite/
7. Expo / Modules API — https://docs.expo.dev/modules/get-started/
8. React Native / TypeScript — https://reactnative.dev/docs/typescript
9. Apple / AlarmKit — https://developer.apple.com/documentation/AlarmKit
10. Apple / Scheduling alarm with AlarmKit — https://developer.apple.com/documentation/AlarmKit/scheduling-an-alarm-with-alarmkit
11. GitHub Actions / Workflow artifacts — https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts
12. GitHub Actions / Secrets — https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets

## 10.2 严格不能承诺的行为

- 没有任何普通应用可以承诺“手机关机仍响”“被系统强制停止后必响”“绕过用户关闭通知/系统静音/勿扰”。
- Android 14+ 精确闹钟与 FullScreenIntent 的可用性有授权及分发政策限制；不可无条件假设允许。
- 不同 ROM 对后台自启动/电池优化行为不完全一致，vivo X100 的通过结果不代表全 Android 通过。
- iOS AlarmKit 只针对支持的 OS/授权场景；并非所有旧版 iOS 都能实现同样的闹钟语义。
- CI 能编译 APK 不等于真机闹钟可靠；自动单测和真实夜间待机是不同层级证据。

## 10.3 风险登记表

| 风险 | 影响 | 处理与退出条件 |
|---|---|---|
| exact alarm 权限被撤销 | 无法按需精确定时 | 显示能力缺失、自检入口、恢复对账、真机记录 |
| Full Screen Intent 被拒绝 | 锁屏不显示全屏 | 高优先级通知降级 + 用户设置引导 |
| native 模块在 clean prebuild 丢失 | CI 构建或闹钟行为失效 | 通过 config plugin/local Expo Module 自动生成并 CI 验证 |
| Android JS runtime 退出 | 定时器/JS 事件无效 | 原生 Kotlin 独立闭环实测 |
| OS/SQLite 不可原子提交 | 数据有计划却没 OS alarm | generation/outbox + reconcile + 可见 ERROR |
| 规则 TS/Kotlin 漂移 | UI 显示与实际触发不同 | 共享 fixture、双端相同输出 |
| 安卓厂商后台限制 | 睡眠时可能延迟 | 厂商真机覆盖 + 帮助页面，诚实显示限制 |
| 备份导入破坏 DB | 用户任务丢失 | staging/事务/回滚、损坏文件回归 |
| 签名 key 丢失 | APK 不能正常升级 | 私钥独立离线备份 + GH Secrets |
| UI“简陋” | 用户体验不符合要求 | 设计系统、截图矩阵、细节评审和无障碍验收 |
| iOS 平台差异 | 不能完全复制 Android 闹钟 | capability matrix + AlarmKit 实机验证 + 用户确认限制 |

## 10.4 ADR 记录要求

若某个具体 SDK/API 不允许按本文设想落地，Agent 新建 `docs/ADR/ADR-NNN-<name>.md`：原需求 FR、当前平台证据、替代方案 A/B、用户体验差异、迁移风险、最终决策和待验证设备。对**用户可感知的功能降级**须取得用户确认；不可偷偷删除任务规则或换成无法可靠响铃的 JS 定时器。



---


## 附录：SQLite 参考 Schema

```sql

-- Reminder schema v2: 参考迁移基线（执行前应由 Agent 做 SQLite 版本核查与自动化测试）
-- 一份权威 SQLite；Android 由 Kotlin NativeRepository 持有。
-- CREATE TABLE 请在迁移事务中执行；PRAGMA foreign_keys 在每个连接启用。
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  color_token TEXT,
  icon_name TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  color_token TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 100),
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 4000),
  mode TEXT NOT NULL CHECK(mode IN ('NOTIFICATION','ALARM')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  lifecycle TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(lifecycle IN ('ACTIVE','TERMINATED','DELETED')),
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('NORMAL','IMPORTANT')),
  alert_settings_json TEXT NOT NULL DEFAULT '{}',
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  terminated_at_ms INTEGER,
  deleted_at_ms INTEGER
);

CREATE TABLE IF NOT EXISTS task_tags (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY(task_id,tag_id)
);

CREATE TABLE IF NOT EXISTS task_rule_segments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  anchor_local_date TEXT NOT NULL,          -- YYYY-MM-DD
  local_time TEXT NOT NULL,                 -- HH:mm:ss (24h)
  rule_json TEXT NOT NULL,                  -- RecurrenceRuleV2 canonical JSON
  effective_from_local_date TEXT NOT NULL,
  effective_until_exclusive_local_date TEXT,
  rule_revision INTEGER NOT NULL DEFAULT 1,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  CHECK(effective_until_exclusive_local_date IS NULL OR
        effective_until_exclusive_local_date > effective_from_local_date)
);

CREATE TABLE IF NOT EXISTS occurrence_overrides (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  rule_segment_id TEXT NOT NULL REFERENCES task_rule_segments(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('SKIP','MOVE')),
  override_local_datetime TEXT,
  reason TEXT NOT NULL DEFAULT '',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  UNIQUE(task_id,rule_segment_id,cycle_key),
  CHECK((kind='MOVE' AND override_local_datetime IS NOT NULL) OR
        (kind='SKIP' AND override_local_datetime IS NULL))
);

CREATE TABLE IF NOT EXISTS occurrences (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  rule_segment_id TEXT NOT NULL REFERENCES task_rule_segments(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  title_snapshot TEXT NOT NULL,
  nominal_local_datetime TEXT NOT NULL,
  effective_local_datetime TEXT NOT NULL,
  nominal_due_at_ms INTEGER NOT NULL,
  effective_due_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK(status IN ('PENDING','SNOOZED','COMPLETED','SKIPPED','MISSED')),
  delivery_count INTEGER NOT NULL DEFAULT 0 CHECK(delivery_count >= 0),
  last_attempt_at_ms INTEGER,
  next_alert_at_ms INTEGER,
  next_attempt_kind TEXT CHECK(next_attempt_kind IN ('INITIAL','AUTO_RETRY','MANUAL_SNOOZE','NOTIFICATION_RETRY')),
  completed_at_ms INTEGER,
  skipped_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE(task_id,rule_segment_id,cycle_key)
);

CREATE TABLE IF NOT EXISTS alert_attempts (
  id TEXT PRIMARY KEY,
  occurrence_id TEXT NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
  attempt_key TEXT NOT NULL UNIQUE, -- occurrenceId + dueMs + schedule_generation
  kind TEXT NOT NULL CHECK(kind IN ('INITIAL','AUTO_RETRY','MANUAL_SNOOZE','NOTIFICATION_RETRY')),
  planned_at_ms INTEGER NOT NULL,
  fired_at_ms INTEGER,
  finished_at_ms INTEGER,
  state TEXT NOT NULL CHECK(state IN ('PLANNED','FIRED','STOPPED','CANCELLED','FAILED')),
  error_code TEXT,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ring_sessions (
  id TEXT PRIMARY KEY,
  started_at_ms INTEGER NOT NULL,
  auto_stop_at_ms INTEGER NOT NULL,
  stopped_at_ms INTEGER,
  state TEXT NOT NULL CHECK(state IN ('ACTIVE','STOPPED','INTERRUPTED')),
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ring_session_items (
  ring_session_id TEXT NOT NULL REFERENCES ring_sessions(id) ON DELETE CASCADE,
  occurrence_id TEXT NOT NULL REFERENCES occurrences(id) ON DELETE CASCADE,
  handled_at_ms INTEGER,
  PRIMARY KEY(ring_session_id,occurrence_id)
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

-- 全局最近唤醒。任何事件都以数据库为准；OS 不提供原子提交。
CREATE TABLE IF NOT EXISTS scheduled_wake (
  id INTEGER PRIMARY KEY CHECK(id=1),
  schedule_generation INTEGER NOT NULL DEFAULT 0,
  due_at_ms INTEGER,
  needs_reconcile INTEGER NOT NULL DEFAULT 1 CHECK(needs_reconcile IN (0,1)),
  schedule_state TEXT NOT NULL DEFAULT 'NOT_SCHEDULED'
    CHECK(schedule_state IN ('NOT_SCHEDULED','SCHEDULED','DEGRADED','ERROR')),
  error_code TEXT,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS command_log (
  command_id TEXT PRIMARY KEY,
  command_type TEXT NOT NULL,
  entity_id TEXT,
  result_json TEXT NOT NULL,
  applied_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reconciliation_log (
  id TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('OK','DEGRADED','ERROR')),
  detail_code TEXT
);

CREATE TABLE IF NOT EXISTS backup_import_log (
  id TEXT PRIMARY KEY,
  source_sha256 TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('MERGE','REPLACE')),
  conflict_policy TEXT NOT NULL,
  imported_at_ms INTEGER NOT NULL,
  summary_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_task_list ON tasks(lifecycle,enabled,priority,updated_at_ms);
CREATE INDEX IF NOT EXISTS idx_rule_segments_task ON task_rule_segments(task_id,effective_from_local_date);
CREATE INDEX IF NOT EXISTS idx_occurrences_due ON occurrences(status,next_alert_at_ms);
CREATE INDEX IF NOT EXISTS idx_occurrences_task_due ON occurrences(task_id,effective_due_at_ms);
CREATE INDEX IF NOT EXISTS idx_occurrences_history ON occurrences(status,completed_at_ms);
CREATE INDEX IF NOT EXISTS idx_attempt_occurrence ON alert_attempts(occurrence_id,planned_at_ms);
CREATE INDEX IF NOT EXISTS idx_task_tags_tag ON task_tags(tag_id,task_id);
CREATE INDEX IF NOT EXISTS idx_override_task ON occurrence_overrides(task_id,cycle_key);
CREATE INDEX IF NOT EXISTS idx_reconcile_time ON reconciliation_log(created_at_ms);

-- 另外：
-- 1. task_rule_segments 的生效区间不重叠，需在 Kotlin 事务中校验，不依赖本表 DDL。
-- 2. 不可在 native/TS 两边独立执行互不兼容的迁移。
-- 3. CREATE VIRTUAL TABLE FTS5 可作为性能优化，但不是必需；须处理用户选择的 SQLite 构建差异。
-- 4. id/时间 JSON 格式由 Kotlin 和 Zod 双重校验；SQLite 不负责解析复杂 recurrence JSON。
-- 5. `PRAGMA user_version` 由迁移管理，release 禁止 DROP ALL/删库重建。
-- 6. 新版本如需新增列/约束须提供实际 `ALTER`/copy table 迁移及从旧库升级测试。


```
