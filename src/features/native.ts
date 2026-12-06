import { requireNativeModule } from 'expo';
import type {
  CapabilitySnapshot,
  AlertSettings,
  Frequency,
  ImportConflictPolicy,
  ImportMode,
  Lifecycle,
  OccurrenceStatus,
  RecurrenceRuleV2,
  ReminderMode,
  ScheduleState,
  TaskInput,
  TaskRecord,
} from '../../contracts/domain';
import type { ThemeMode } from '../theme/preferences';

export interface ReminderItem {
  id: string;
  taskId: string;
  title: string;
  note: string;
  mode: ReminderMode;
  frequency: Frequency;
  recurrence?: RecurrenceRuleV2;
  status: OccurrenceStatus;
  localDateTime: string;
  dueAtMs: number;
  nextAlertAtMs: number | null;
  deliveryCount: number;
  revision: number;
  completedAtMs: number | null;
  skippedAtMs: number | null;
  skipReason: string | null;
  nominalDueAtMs: number;
  overrideKind: 'MOVE' | 'SKIP' | null;
  taskLifecycle: Lifecycle;
  taskEnabled: boolean;
}

export interface CalendarOccurrence {
  taskId: string;
  segmentId: string;
  occurrenceId: string | null;
  title: string;
  mode: ReminderMode;
  status: OccurrenceStatus;
  localDateTime: string;
  nominalLocalDateTime: string;
  overrideKind: 'MOVE' | 'SKIP' | null;
  taskEnabled: boolean;
  taskLifecycle: Lifecycle;
  frequency: Frequency;
}

export type HistoryStatus = Extract<OccurrenceStatus, 'COMPLETED' | 'SKIPPED' | 'MISSED'>;

export interface HistoryEntry extends ReminderItem {
  status: HistoryStatus;
  handledAtMs: number;
}

export interface HistorySlice {
  items: HistoryEntry[];
  hasMore: boolean;
}

export interface Dashboard {
  pending: ReminderItem[];
  missed: ReminderItem[];
  recent: ReminderItem[];
}

export interface BackupPreview {
  token: string;
  counts: Record<string, number>;
  renamedLabels: number;
  conflicts: { group: string; name: string; localTime: number; backupTime: number }[];
}

export interface BackupResult extends ScheduleResult {
  importedTasks: number;
  retainedConflicts: number;
  renamedLabels: number;
}

export interface TaskSummary extends TaskRecord {
  categoryName: string | null;
  nextAlertAtMs: number | null;
  segmentId: string;
  effectiveFromLocalDate: string;
}

export interface TaskDetails {
  task: TaskSummary;
  occurrences: ReminderItem[];
}

export interface TaskLabel {
  id: string;
  name: string;
}

export type LabelKind = 'CATEGORY' | 'TAG';

export interface TaskLabels {
  categories: TaskLabel[];
  tags: TaskLabel[];
}

export type TaskCommand = 'PAUSE' | 'RESUME' | 'TERMINATE' | 'DELETE' | 'PURGE';

export interface PlanRange {
  fromOccurrenceId?: string;
  includeExisting: boolean;
}

export interface PlanEditPreview {
  token: string;
  boundaryLocalDate: string;
  rebuild: boolean;
  policyChanged: boolean;
  affectedCount: number;
  dates: PreviewItem[];
}

export interface AlertDefaults {
  revision: number;
  policy: Required<AlertSettings>;
}

export interface AlarmToneOption {
  id: string;
  label: string;
  available: boolean;
}

export interface PreviewItem {
  cycleKey: string;
  localDateTime: string;
  utcMs: number;
}

interface ScheduleResult {
  scheduleState: ScheduleState;
  nextWakeAtMs: number | null;
  warnings: string[];
}

interface TaskScheduleResult extends ScheduleResult {
  revision: number;
}

export type OccurrenceOverride =
  | { type: 'MOVE'; effectiveLocalDateTime: string }
  | { type: 'SKIP'; reason?: string }
  | { type: 'UNDO_OVERRIDE'; alertNow: boolean };

type Setting =
  | 'notifications'
  | 'exactAlarm'
  | 'fullScreenIntent'
  | 'lockScreenDisplay'
  | 'backgroundPopup'
  | 'autoStart'
  | 'vivoPermissions'
  | 'battery'
  | 'application';

export interface DiagnosticsSnapshot {
  schedule: {
    state: ScheduleState;
    needsReconcile: boolean;
    hasPendingWake: boolean;
    code: string | null;
    checkedAtMs: number | null;
    lastScheduledAtMs: number | null;
  };
  permissions: Pick<
    CapabilitySnapshot,
    | 'notifications'
    | 'exactAlarm'
    | 'fullScreenIntent'
    | 'lockScreenDisplay'
    | 'backgroundPopup'
    | 'autoStart'
    | 'canPlayAudio'
    | 'needsBatteryOptimizationHint'
  >;
  scheduling: {
    atMs: number;
    reason: 'RECONCILE' | 'BOOT' | 'CLOCK_CHANGE' | 'WAKE' | 'FOREGROUND';
    result: 'OK' | 'DEGRADED' | 'ERROR';
    code: string | null;
  }[];
  delivery: { atMs: number; code: string | null }[];
}

interface ReminderModule {
  addListener(event: 'reminderDataChanged', listener: () => void): { remove(): void };
  getCapabilities(): Promise<CapabilitySnapshot>;
  getDiagnostics(): Promise<DiagnosticsSnapshot>;
  exportDiagnostics(): Promise<boolean>;
  exportBackup(includeHistory: boolean): Promise<{ checksum: string } | null>;
  inspectBackup(): Promise<BackupPreview | null>;
  refreshBackupPreview(): Promise<BackupPreview>;
  discardBackup(): Promise<void>;
  applyBackup(token: string, mode: ImportMode, policy: ImportConflictPolicy): Promise<BackupResult>;
  getThemeMode(): Promise<ThemeMode>;
  getCreateDraft(): Promise<{ revision: number; body: string | null }>;
  saveCreateDraft(revision: number, body: string | null): Promise<number>;
  saveThemeMode(mode: ThemeMode): Promise<void>;
  getAlertDefaults(): Promise<AlertDefaults>;
  updateAlertDefaults(
    settings: Partial<AlertSettings>,
    commandId: string,
    revision: number,
  ): Promise<ScheduleResult>;
  getAlarmTone(id: string): Promise<AlarmToneOption>;
  chooseAlarmTone(id: string): Promise<AlarmToneOption | null>;
  getLatestAudioStatus(): Promise<{ atMs: number; message: string | null } | null>;
  reconcile(): Promise<ScheduleResult>;
  listOccurrences(): Promise<ReminderItem[]>;
  getDashboard(): Promise<Dashboard>;
  listHistory(
    status: HistoryStatus | null,
    at: number | null,
    id: string | null,
    taskId: string | null,
    since: number | null,
  ): Promise<HistorySlice>;
  getCalendar(year: number, month: number): Promise<CalendarOccurrence[]>;
  openCalendarOccurrence(taskId: string, segmentId: string, date: string): Promise<string>;
  getOccurrence(id: string): Promise<ReminderItem | null>;
  listTasks(): Promise<TaskSummary[]>;
  getTaskLabels(): Promise<TaskLabels>;
  saveTaskLabel(kind: LabelKind, id: string | null, name: string): Promise<string>;
  deleteTaskLabel(kind: LabelKind, id: string): Promise<void>;
  moveTaskCategory(
    id: string,
    categoryId: string | null,
    commandId: string,
    revision: number,
  ): Promise<number>;
  completeDueOccurrences(
    id: string,
    cutoff: number,
    commandId: string,
    revision: number,
  ): Promise<ScheduleResult & { count: number }>;
  getTaskDetails(id: string): Promise<TaskDetails | null>;
  changeTaskState(
    id: string,
    action: TaskCommand,
    commandId: string,
    revision: number,
  ): Promise<TaskScheduleResult>;
  getTaskEditOccurrence(
    id: string,
    occurrenceId: string,
  ): Promise<Pick<TaskInput, 'anchorLocalDate' | 'localTime' | 'recurrence'>>;
  previewTaskEdit(
    id: string,
    draft: TaskInput,
    range: PlanRange,
    revision: number,
  ): Promise<PlanEditPreview>;
  editTask(
    id: string,
    draft: TaskInput,
    range: PlanRange,
    token: string,
    commandId: string,
    revision: number,
  ): Promise<ScheduleResult>;
  previewOccurrences(task: TaskInput, count: number): Promise<PreviewItem[]>;
  createTask(task: TaskInput, commandId: string): Promise<ScheduleResult>;
  createTaskFromDraft(
    task: TaskInput,
    commandId: string,
    revision: number,
  ): Promise<ScheduleResult>;
  completeOccurrence(id: string, commandId: string, revision: number): Promise<ScheduleResult>;
  snoozeOccurrence(
    id: string,
    until: number,
    commandId: string,
    revision: number,
  ): Promise<ScheduleResult>;
  overrideOccurrence(
    id: string,
    operation: OccurrenceOverride,
    commandId: string,
    revision: number,
  ): Promise<ScheduleResult>;
  openSystemSettings(kind: Setting): Promise<void>;
  scheduleTestAlarm(): Promise<ScheduleResult>;
}

export const reminder = requireNativeModule<ReminderModule>('ReminderNative');

const warningText: Record<string, string> = {
  EXACT_ALARM_UNAVAILABLE: '请允许「闹钟和提醒」，系统才能按时触发。',
  NOTIFICATIONS_UNAVAILABLE: '通知权限或对应频道已关闭，系统可能无法显示提醒。',
  FULL_SCREEN_UNAVAILABLE: '未允许全屏提醒，锁屏时将依系统通知设置显示。',
  SCHEDULE_FAILED: '系统未能安排提醒，请在设置中重新检查。',
  RING_SERVICE_UNAVAILABLE: '系统未能启动响铃服务，请检查应用的后台运行设置。',
  NO_PENDING: '当时没有待触发的提醒。',
};

export function diagnosticMessage(code: string) {
  return warningText[code] ?? '提醒能力受限，请检查权限。';
}

export function scheduleMessage(result: ScheduleResult) {
  return result.warnings.map(diagnosticMessage).join('\n');
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '无法更新提醒，请重试。';
}
