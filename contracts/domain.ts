/** Reminder v2 cross-platform wire/domain contract; normative design reference.
 * Implement runtime validation with Zod; native Kotlin validates independently.
 * This file is specification, not a production-ready compiled package.
 */
export type UUID = string;
export type LocalDate = string;       // YYYY-MM-DD
export type LocalDateTime = string;   // YYYY-MM-DDTHH:mm:ss, without timezone suffix
export type LocalTime = string;       // HH:mm:ss
export type UTCMilliseconds = number;

export type ReminderMode = 'NOTIFICATION' | 'ALARM';
export type Priority = 'NORMAL' | 'IMPORTANT';
export type Frequency = 'ONCE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type OccurrenceStatus = 'PENDING'|'SNOOZED'|'COMPLETED'|'SKIPPED'|'MISSED';
export type Lifecycle = 'ACTIVE'|'TERMINATED'|'DELETED';

export type MonthPattern =
  | {kind: 'DAY_OF_MONTH'; day: number}
  | {kind: 'NTH_WEEKDAY'; ordinal: 1|2|3|4|5; weekday: 1|2|3|4|5|6|7}
  | {kind: 'LAST_DAY'}
  | {kind: 'LAST_WEEKDAY'; weekday: 1|2|3|4|5|6|7};
export type EndCondition =
  | {kind:'NEVER'}
  | {kind:'COUNT'; count:number}
  | {kind:'UNTIL_LOCAL_DATE'; date:LocalDate};
export interface RecurrenceRuleV2 {
  version:2;
  frequency:Frequency;
  interval:number;
  byWeekdays?:number[];  // ISO 1=Monday .. 7=Sunday; WEEKLY only
  monthPattern?:MonthPattern; // MONTHLY only
  yearPattern?:{month:number; day:number}; // YEARLY only
  end?:EndCondition;
}
export interface AlertSettings {
  ringingDurationSeconds:number;     // default 60
  autoRepeatIntervalMinutes:number;  // default 10
  repeatNotification:boolean;        // default false
  notificationRepeatMinutes:number;  // if enabled
  vibrate:boolean;
  ringtoneId?:string;                // logical identifier / nullable fallback
  quietHoursOverride?:{enabled:boolean; start:LocalTime; end:LocalTime};
}
export interface TaskInput {
  title:string;
  note:string;
  mode:ReminderMode;
  anchorLocalDate:LocalDate;
  localTime:LocalTime;
  recurrence:RecurrenceRuleV2;
  alertSettings:Partial<AlertSettings>;
  enabled:boolean;
  categoryId?:UUID|null;
  tagIds:UUID[];
  priority:Priority;
}
export interface RuleSegment {
  id:UUID;
  taskId:UUID;
  anchorLocalDate:LocalDate;
  localTime:LocalTime;
  recurrence:RecurrenceRuleV2;
  effectiveFromLocalDate:LocalDate;
  effectiveUntilExclusiveLocalDate:LocalDate|null;
  ruleRevision:number;
}
export interface TaskRecord {
  id:UUID;
  revision:number;
  lifecycle:Lifecycle;
  input:TaskInput;
  createdAtMs:UTCMilliseconds;
  updatedAtMs:UTCMilliseconds;
}
export interface OccurrenceRecord {
  id:UUID;
  taskId:UUID;
  ruleSegmentId:UUID;
  cycleKey:string;
  titleSnapshot:string;
  nominalLocalDateTime:LocalDateTime;
  effectiveLocalDateTime:LocalDateTime;
  nominalDueAtMs:UTCMilliseconds;
  effectiveDueAtMs:UTCMilliseconds;
  status:OccurrenceStatus;
  nextAlertAtMs:UTCMilliseconds|null;
  completedAtMs:UTCMilliseconds|null;
  revision:number;
}
export type EditScope = 'THIS_OCCURRENCE'|'THIS_AND_FUTURE'|'ENTIRE_PLAN';
export type OverrideCommand =
  | {type:'MOVE'; effectiveLocalDateTime:LocalDateTime}
  | {type:'SKIP'; reason?:string}
  | {type:'UNDO_OVERRIDE'};
export type ScheduleState = 'SCHEDULED'|'NOT_SCHEDULED'|'DEGRADED'|'ERROR';
export interface ChangeResult {
  taskId?:UUID;
  occurrenceId?:UUID;
  revision:number;
  scheduleState:ScheduleState;
  warnings:string[];
}
export interface CapabilitySnapshot {
  platform:'ANDROID'|'IOS'|'WINDOWS'|'MACOS';
  notifications:'GRANTED'|'DENIED'|'NOT_APPLICABLE';
  exactAlarm:'GRANTED'|'DENIED'|'NOT_APPLICABLE';
  fullScreenIntent:'GRANTED'|'DENIED'|'NOT_APPLICABLE';
  lockScreenDisplay?:'GRANTED'|'DENIED'|'UNKNOWN'|'NOT_APPLICABLE';
  backgroundPopup?:'GRANTED'|'DENIED'|'UNKNOWN'|'NOT_APPLICABLE';
  autoStart?:'GRANTED'|'DENIED'|'UNKNOWN'|'NOT_APPLICABLE';
  canPlayAudio:boolean;
  needsBatteryOptimizationHint:boolean;
  knownLimitations:string[];
}
export type NativeErrorCode =
  'VALIDATION_ERROR'|'PERMISSION_DENIED'|'EXACT_ALARM_UNAVAILABLE'|
  'FULL_SCREEN_UNAVAILABLE'|'DB_ERROR'|'MIGRATION_FAILED'|'SCHEDULE_FAILED'|
  'STALE_REVISION'|'STALE_OCCURRENCE'|'CONFLICT'|'INVALID_BACKUP'|
  'UNSUPPORTED_BACKUP_VERSION'|'IMPORT_ROLLED_BACK'|'UNSUPPORTED_RULE';
export type ImportMode = 'MERGE'|'REPLACE';
export type ImportConflictPolicy = 'KEEP_LOCAL'|'USE_IMPORTED'|'SKIP'|'USE_NEWEST';
export interface ImportPreview {
  backupVersion:number;
  counts:{tasks:number; occurrences:number; categories:number; tags:number};
  conflicts:Array<{type:string; logicalId:string; localUpdatedAtMs:number; importedUpdatedAtMs:number}>;
  warnings:string[];
}
export interface ReminderRepository {
  getCapabilities():Promise<CapabilitySnapshot>;
  listTasks(filter?:{status?:string; search?:string; categoryId?:UUID; tagId?:UUID; sort?:string}):Promise<TaskRecord[]>;
  getTask(id:UUID):Promise<TaskRecord>;
  listOccurrences(filter?:{taskId?:UUID; from?:LocalDate; to?:LocalDate; status?:OccurrenceStatus}):Promise<OccurrenceRecord[]>;
  previewOccurrences(input:TaskInput, limit:number):Promise<Array<{cycleKey:string; localDateTime:LocalDateTime; utcMs:number}>>;
  createTask(input:TaskInput, commandId:UUID):Promise<ChangeResult>;
  updateTask(id:UUID, input:TaskInput, scope:EditScope, expectedRevision:number, commandId:UUID):Promise<ChangeResult>;
  overrideOccurrence(occurrenceId:UUID, operation:OverrideCommand, commandId:UUID):Promise<ChangeResult>;
  completeOccurrence(occurrenceId:UUID, commandId:UUID):Promise<ChangeResult>;
  snoozeOccurrence(occurrenceId:UUID, untilUtcMs:number, commandId:UUID):Promise<ChangeResult>;
  reconcile():Promise<{scheduleState:ScheduleState; nextWakeAtMs:number|null; warnings:string[]}>;
  exportBackup(options:{includeHistory:boolean}):Promise<{uri:string; checksumSha256:string}>;
  inspectImport(uri:string):Promise<ImportPreview>;
  applyImport(uri:string, mode:ImportMode, conflictPolicy:ImportConflictPolicy):Promise<{importedCount:number; scheduleState:ScheduleState; warnings:string[]}>;
}
