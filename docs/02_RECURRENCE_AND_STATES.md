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
