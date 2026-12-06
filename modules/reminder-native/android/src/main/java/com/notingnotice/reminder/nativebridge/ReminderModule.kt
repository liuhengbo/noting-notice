package com.notingnotice.reminder.nativebridge

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.time.LocalDate
import java.time.ZoneId
import java.time.LocalTime
import java.time.YearMonth
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class ReminderModule : Module() {
    private val context get() = checkNotNull(appContext.reactContext)
    private val reminderRuntime get() = ReminderRuntime.get(context)
    private val onChange: () -> Unit = { sendEvent("reminderDataChanged") }
    private lateinit var tonePicker: AppContextActivityResultLauncher<String, String?>
    private lateinit var backupPicker: AppContextActivityResultLauncher<String, Uri?>
    @Volatile private var inspectedBackup: BackupData? = null

    override fun definition() = ModuleDefinition {
        Name("ReminderNative")
        Events("reminderDataChanged")
        RegisterActivityContracts {
            tonePicker = registerForActivityResult(AlarmTonePicker()) { _, _ -> }
            backupPicker = registerForActivityResult(BackupDocument()) { _, _ -> }
        }
        OnStartObserving { reminderRuntime.subscribe(onChange) }
        OnStopObserving { reminderRuntime.unsubscribe(onChange) }
        OnDestroy { appContext.reactContext?.let { ReminderRuntime.get(it).unsubscribe(onChange) } }
        OnActivityEntersForeground {
            val current = appContext.reactContext?.let { ReminderRuntime.get(it) }
            if (current != null) ReminderRuntime.worker.execute { current.reconcileOnForeground() }
        }

        AsyncFunction("getCapabilities") { reminderRuntime.capabilities() }
        AsyncFunction("exportBackup") Coroutine { includeHistory: Boolean ->
            val filename = "reminder-backup-v2-${LocalDate.now()}.json"
            val archive = withContext(Dispatchers.IO) {
                checked {
                    val appVersion = context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "unknown"
                    reminderRuntime.backup.export(includeHistory, appVersion, System.currentTimeMillis())
                }
            }
            if (writeDocument(filename, archive.bytes)) mapOf("checksum" to archive.checksum) else null
        }
        AsyncFunction("getDiagnostics") { checked { reminderRuntime.diagnostics() } }
        AsyncFunction("exportDiagnostics") Coroutine { ->
            val body = withContext(Dispatchers.IO) {
                checked { JSONObject(reminderRuntime.diagnostics()).toString(2).encodeToByteArray() }
            }
            writeDocument("reminder-diagnostics-${LocalDate.now()}.json", body)
        }
        AsyncFunction("inspectBackup") Coroutine { ->
            inspectedBackup = null
            val uri = withContext(Dispatchers.Main) { backupPicker.launch("") }
            uri?.let {
                withContext(Dispatchers.IO) {
                    checked {
                        val stream = context.contentResolver.openInputStream(it) ?: throw IOException("Cannot open document")
                        val backup = stream.use(reminderRuntime.backup::decode)
                        reminderRuntime.backup.inspect(backup).toWire().also { inspectedBackup = backup }
                    }
                }
            }
        }
        AsyncFunction("refreshBackupPreview") {
            checked { reminderRuntime.backup.inspect(requireBackup()).toWire() }
        }
        AsyncFunction("discardBackup") { inspectedBackup = null }
        AsyncFunction("applyBackup") { token: String, mode: String, policy: String ->
            checked {
                reminderRuntime.restoreBackup(requireBackup(), token, BackupMode.valueOf(mode), BackupConflictPolicy.valueOf(policy))
                    .also { inspectedBackup = null }
            }
        }
        AsyncFunction("getThemeMode") { checked { reminderRuntime.repository.themeMode() } }
        AsyncFunction("getCreateDraft") {
            checked { reminderRuntime.repository.createDraft().let { mapOf("revision" to it.revision, "body" to it.body) } }
        }
        AsyncFunction("saveCreateDraft") { revision: Long, body: String? ->
            checked { reminderRuntime.repository.saveCreateDraft(revision, body, System.currentTimeMillis()) }
        }
        AsyncFunction("saveThemeMode") { mode: String ->
            checked { reminderRuntime.saveThemeMode(mode) }
        }
        AsyncFunction("getAlertDefaults") {
            checked { reminderRuntime.repository.alertDefaults().let { mapOf("revision" to it.revision, "policy" to it.policy.toBridgeValue()) } }
        }
        AsyncFunction("updateAlertDefaults") { raw: Map<String, Any?>, command: String, revision: Long ->
            checked { reminderRuntime.updateAlertDefaults(validateAlertSettings(raw, defaults = true), validateId(command), revision) }
        }
        AsyncFunction("getAlarmTone") { id: String ->
            checked { require(validToneId(id)) { "铃声选择无效" }; reminderRuntime.tones.option(id) }
        }
        AsyncFunction("chooseAlarmTone") Coroutine { id: String ->
            checked { require(validToneId(id)) { "铃声选择无效" } }
            val prior = reminderRuntime.tones.uri(id)?.toString().orEmpty()
            val selected = try {
                withContext(Dispatchers.Main) { tonePicker.launch(prior) }
            } catch (_: android.content.ActivityNotFoundException) {
                throw CodedException("RINGTONE_PICKER_UNAVAILABLE", "这台设备没有提供系统铃声选择器", null)
            }
            selected?.let { withContext(Dispatchers.IO) { checked { reminderRuntime.tones.remember(it) } } }
        }
        AsyncFunction("getLatestAudioStatus") {
            checked {
                reminderRuntime.repository.latestAudioStatus()?.let {
                    mapOf("atMs" to it.getLong("atMs"), "message" to alarmAudioMessage(it.optString("code")))
                }
            }
        }
        AsyncFunction("reconcile") { checked { reminderRuntime.reconcile().asMap() } }
        AsyncFunction("listOccurrences") { checked { reminderRuntime.repository.list().map { it.toWire() } } }
        AsyncFunction("getDashboard") {
            checked {
                val overview = reminderRuntime.repository.dashboard()
                mapOf("pending" to overview.pending.map { it.toWire() },
                    "missed" to overview.missed.map { it.toWire() }, "recent" to overview.recent.map { it.toWire() })
            }
        }
        AsyncFunction("listHistory") { status: String?, beforeAt: Long?, beforeId: String?, taskId: String?, since: Long? ->
            checked {
                require(status == null || status in setOf("COMPLETED", "SKIPPED", "MISSED")) { "历史状态无效" }
                require((beforeAt == null) == (beforeId == null)) { "历史分页位置无效" }
                val cursor = beforeAt?.let { HistoryCursor(it, validateId(requireNotNull(beforeId))) }
                val page = reminderRuntime.repository.history(status, cursor, 41, taskId?.let(::validateId), since)
                val items = page.take(40)
                mapOf(
                    "items" to items.map { it.item.toWire() + ("handledAtMs" to it.handledAt) },
                    "hasMore" to (page.size > items.size),
                )
            }
        }
        AsyncFunction("getCalendar") { year: Int, month: Int ->
            checked {
                require(year in 1..9999) { "年份超出可用范围" }
                reminderRuntime.repository.calendar(YearMonth.of(year, month), System.currentTimeMillis(), ZoneId.systemDefault())
                    .map { it.toWire() }
            }
        }
        AsyncFunction("openCalendarOccurrence") { taskId: String, segmentId: String, date: String ->
            checked { reminderRuntime.openCalendarOccurrence(validateId(taskId), validateId(segmentId), parseDate(date)) }
        }
        AsyncFunction("getOccurrence") { id: String -> checked { reminderRuntime.repository.item(id)?.toWire() } }
        AsyncFunction("listTasks") { checked { reminderRuntime.repository.tasks().map { it.toWire() } } }
        AsyncFunction("getTaskLabels") {
            checked { reminderRuntime.repository.labels().mapValues { (_, labels) -> labels.map { mapOf("id" to it.id, "name" to it.name) } } }
        }
        AsyncFunction("saveTaskLabel") { kind: String, id: String?, name: String ->
            checked { reminderRuntime.saveLabel(LabelKind.valueOf(kind), id?.let(::validateId), name) }
        }
        AsyncFunction("deleteTaskLabel") { kind: String, id: String ->
            checked { reminderRuntime.deleteLabel(LabelKind.valueOf(kind), validateId(id)) }
        }
        AsyncFunction("moveTaskCategory") { id: String, categoryId: String?, command: String, revision: Long ->
            checked { reminderRuntime.moveTaskCategory(validateId(id), categoryId?.let(::validateId), validateId(command), revision) }
        }
        AsyncFunction("completeDueOccurrences") { id: String, cutoff: Long, command: String, revision: Long ->
            checked { reminderRuntime.completeDueOccurrences(validateId(id), cutoff, validateId(command), revision) }
        }
        AsyncFunction("getTaskDetails") { id: String ->
            checked {
                reminderRuntime.repository.taskDetails(validateId(id))?.let {
                    mapOf("task" to it.task.toWire(), "occurrences" to it.occurrences.map { item -> item.toWire() })
                }
            }
        }
        AsyncFunction("changeTaskState") { id: String, action: String, command: String, revision: Long ->
            checked { reminderRuntime.changeTaskState(validateId(id), TaskCommand.valueOf(action), validateId(command), revision) }
        }
        AsyncFunction("getTaskEditOccurrence") { taskId: String, id: String ->
            checked {
                val repo = reminderRuntime.repository
                val item = repo.item(validateId(id))?.takeIf { it.taskId == taskId } ?: throw TaskRevisionConflict()
                val segment = repo.segment(item.segmentId) ?: throw TaskRevisionConflict()
                mapOf("anchorLocalDate" to item.nominalLocal.substringBefore('T'),
                    "localTime" to segment.time.format(LOCAL_TIMESTAMP_TIME), "recurrence" to segment.recurrence.toBridgeValue())
            }
        }
        AsyncFunction("previewTaskEdit") { id: String, raw: Map<String, Any?>, range: Map<String, Any?>, revision: Long ->
            checked {
                val edit = validatePlanEdit(raw, range)
                val preview = reminderRuntime.repository.previewEdit(validateId(id), edit, revision, System.currentTimeMillis(), ZoneId.systemDefault())
                val frequency = Frequency.valueOf(edit.input.recurrence.getString("frequency"))
                mapOf("token" to preview.token, "boundaryLocalDate" to preview.boundary.toString(), "rebuild" to preview.rebuild,
                    "policyChanged" to preview.policyChanged,
                    "affectedCount" to preview.affectedCount, "dates" to preview.dates.map {
                        mapOf("cycleKey" to cycleKey(frequency, it.local.toLocalDate()), "localDateTime" to it.local.format(LOCAL_TIMESTAMP), "utcMs" to it.utcMs)
                    })
            }
        }
        AsyncFunction("editTask") { id: String, raw: Map<String, Any?>, range: Map<String, Any?>, token: String, command: String, revision: Long ->
            checked { reminderRuntime.editTask(validateId(id), validatePlanEdit(raw, range), token, validateId(command), revision) }
        }
        AsyncFunction("previewOccurrences") { raw: Map<String, Any?>, limit: Int ->
            checked {
                val task = validateTask(raw)
                val zone = ZoneId.systemDefault()
                val frequency = Frequency.valueOf(task.recurrence.getString("frequency"))
                task.preview(System.currentTimeMillis(), zone, limit).map {
                    mapOf("cycleKey" to cycleKey(frequency, it.toLocalDate()), "localDateTime" to it.format(LOCAL_TIMESTAMP), "utcMs" to resolveLocal(it, zone))
                }
            }
        }
        AsyncFunction("createTask") { raw: Map<String, Any?>, commandId: String ->
            checked { reminderRuntime.create(validateTask(raw), validateId(commandId)) }
        }
        AsyncFunction("createTaskFromDraft") { raw: Map<String, Any?>, commandId: String, revision: Long ->
            checked { reminderRuntime.create(validateTask(raw), validateId(commandId), revision) }
        }
        AsyncFunction("completeOccurrence") { id: String, commandId: String, revision: Long ->
            checked { reminderRuntime.mutate(validateId(id), validateId(commandId), null, revision) }
        }
        AsyncFunction("snoozeOccurrence") { id: String, until: Long, commandId: String, revision: Long ->
            checked { reminderRuntime.mutate(validateId(id), validateId(commandId), until, revision) }
        }
        AsyncFunction("overrideOccurrence") { id: String, raw: Map<String, Any?>, command: String, revision: Long ->
            checked {
                val operation = when (raw["type"]) {
                    "MOVE" -> OccurrenceOverride.Move(java.time.LocalDateTime.parse(raw["effectiveLocalDateTime"] as? String ?: ""))
                    "SKIP" -> OccurrenceOverride.Skip((raw["reason"] as? String).orEmpty().also { require(it.length <= 4000 && '\u0000' !in it) })
                    "UNDO_OVERRIDE" -> OccurrenceOverride.Undo(raw["alertNow"] == true)
                    else -> throw IllegalArgumentException("无效的单期操作")
                }
                reminderRuntime.override(validateId(id), operation, validateId(command), revision)
            }
        }
        AsyncFunction("scheduleTestAlarm") {
            checked {
                val zone = java.time.ZoneId.systemDefault()
                val testAt = java.time.ZonedDateTime.now(zone).plusMinutes(1).withNano(0)
                reminderRuntime.create(NewTask("测试闹钟", "用于验证系统响铃与锁屏操作", "ALARM", testAt.toLocalDate(), testAt.toLocalTime()), uuid())
            }
        }
        AsyncFunction("openSystemSettings") { kind: String ->
            val packageUri = Uri.parse("package:${context.packageName}")
            val intent = when (kind) {
                "notifications" -> if (Build.VERSION.SDK_INT >= 26) Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName) else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
                "exactAlarm" -> if (Build.VERSION.SDK_INT >= 31) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, packageUri)
                    else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
                "fullScreenIntent" -> if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, packageUri)
                    else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
                "lockScreenDisplay", "backgroundPopup", "vivoPermissions" -> DevicePermissions.permissionSettingsIntent(context)
                "autoStart" -> DevicePermissions.autoStartSettingsIntent(context)
                "battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
            }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            try {
                context.startActivity(intent)
            } catch (_: android.content.ActivityNotFoundException) {
                context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: SecurityException) {
                context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        }
    }

    private fun validatePlanEdit(raw: Map<String, Any?>, range: Map<String, Any?>) = PlanEdit(
        validateTask(raw, allowPaused = true), (range["fromOccurrenceId"] as? String)?.let(::validateId), range["includeExisting"] == true,
    )

    private suspend fun writeDocument(filename: String, bytes: ByteArray): Boolean {
        val uri = withContext(Dispatchers.Main) { backupPicker.launch(filename) } ?: return false
        withContext(Dispatchers.IO) {
            checked {
                val output = context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException("Cannot open document")
                output.use { stream -> stream.write(bytes) }
            }
        }
        return true
    }

    private fun requireBackup() = requireNotNull(inspectedBackup) { "请选择备份文件并检查预览" }

    private fun BackupInspection.toWire() = mapOf(
        "token" to token, "counts" to counts, "renamedLabels" to renamedLabels,
        "conflicts" to conflicts.map { mapOf("group" to it.group, "name" to it.name, "localTime" to it.localTime, "backupTime" to it.backupTime) },
    )

    private fun validateTask(raw: Map<String, Any?>, allowPaused: Boolean = false): NewTask {
        val title = (raw["title"] as? String).orEmpty().trim()
        val note = (raw["note"] as? String).orEmpty()
        require(title.codePointCount(0, title.length) in 1..100 && '\u0000' !in title) { "标题须为 1–100 个字符" }
        require(note.codePointCount(0, note.length) <= 4000 && '\u0000' !in note) { "备注最多 4000 个字符" }
        val mode = raw["mode"] as? String
        require(mode in setOf("ALARM", "NOTIFICATION")) { "请选择提醒方式" }
        val date = raw["anchorLocalDate"] as? String ?: ""
        val time = raw["localTime"] as? String ?: ""
        require(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(date) && Regex("[0-9]{2}:[0-9]{2}:[0-9]{2}").matches(time)) { "日期或时间无效" }
        val rule = raw["recurrence"] as? Map<*, *> ?: throw IllegalArgumentException("请选择重复规则")
        val recurrence = JSONObject(rule)
        RuleSpec.parse(recurrence)
        val priority = raw["priority"] as? String ?: "NORMAL"
        require(priority in setOf("NORMAL", "IMPORTANT")) { "优先级无效" }
        require(allowPaused || raw["enabled"] != false) { "新提醒必须启用" }
        val categoryId = raw["categoryId"]?.let { validateId(it as? String ?: "") }
        val tags = raw["tagIds"]?.let { it as? List<*> ?: throw IllegalArgumentException("标签无效") }.orEmpty()
        val tagIds = tags.map { validateId(it as? String ?: "") }.distinct().sorted()
        return NewTask(title, note, requireNotNull(mode), parseDate(date), LocalTime.parse(time),
            validateAlertSettings(raw["alertSettings"]), priority, recurrence, categoryId, tagIds)

    }

    private fun validateId(value: String): String {
        require(UUID.fromString(value).toString() == value) { "无效编号" }
        return value
    }

    private inline fun <T> checked(action: () -> T): T = try {
        action()
    } catch (e: CreateDraftConflict) {
        throw CodedException("STALE_CREATE_DRAFT", e.message, null)
    } catch (e: TaskRevisionConflict) {
        throw CodedException("STALE_REVISION", e.message, null)
    } catch (e: IllegalArgumentException) {
        throw CodedException("VALIDATION_ERROR", e.message, null)
    } catch (_: java.time.DateTimeException) {
        throw CodedException("VALIDATION_ERROR", "日期或时间无效", null)
    } catch (_: org.json.JSONException) {
        throw CodedException("VALIDATION_ERROR", "周期或提醒设置无效", null)
    } catch (_: android.database.sqlite.SQLiteException) {
        throw CodedException("DB_ERROR", "无法读取或保存本地提醒", null)
    } catch (_: IOException) {
        throw CodedException("BACKUP_FILE_ERROR", "无法读取或写入备份文件，请核对文件格式和位置", null)
    }

    private fun ReminderItem.toWire(): Map<String, Any?> = mapOf(
        "id" to id, "taskId" to taskId, "title" to title, "note" to note, "mode" to mode,
        "frequency" to frequency, "recurrence" to recurrence.toBridgeValue(), "status" to status, "localDateTime" to local, "dueAtMs" to due, "nextAlertAtMs" to next,
        "deliveryCount" to delivered, "revision" to revision, "completedAtMs" to completed,
        "nominalDueAtMs" to nominalDue, "overrideKind" to overrideKind, "taskLifecycle" to taskLifecycle,
        "taskEnabled" to taskEnabled, "skippedAtMs" to skippedAt, "skipReason" to skipReason,
    )

    private fun CalendarOccurrence.toWire(): Map<String, Any?> = mapOf(
        "taskId" to taskId, "segmentId" to segmentId, "occurrenceId" to occurrenceId,
        "title" to title, "mode" to mode, "status" to status, "localDateTime" to local,
        "nominalLocalDateTime" to nominal, "overrideKind" to overrideKind, "taskEnabled" to taskEnabled,
        "taskLifecycle" to taskLifecycle, "frequency" to frequency,
    )

    private fun StoredTask.toWire(): Map<String, Any?> = mapOf(
        "id" to id, "revision" to revision, "lifecycle" to lifecycle, "categoryName" to categoryName,
        "nextAlertAtMs" to nextAlert, "createdAtMs" to createdAt, "updatedAtMs" to updatedAt,
        "segmentId" to segment.id, "effectiveFromLocalDate" to segment.from.toString(),
        "input" to mapOf(
            "title" to title, "note" to note, "mode" to mode, "priority" to priority,
            "categoryId" to categoryId, "tagIds" to tagIds, "enabled" to enabled,
            "anchorLocalDate" to segment.anchor.toString(), "localTime" to segment.time.format(LOCAL_TIMESTAMP_TIME),
            "alertSettings" to settings.toBridgeValue(), "recurrence" to segment.recurrence.toBridgeValue(),
        ),
    )
}

private val LOCAL_TIMESTAMP_TIME = java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss")

private fun Any?.toBridgeValue(): Any? = when (this) {
    null, JSONObject.NULL -> null
    is JSONObject -> keys().asSequence().associateWith { get(it).toBridgeValue() }
    is JSONArray -> (0 until length()).map { get(it).toBridgeValue() }
    else -> this
}
