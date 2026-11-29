package com.notingnotice.reminder.nativebridge

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import java.time.LocalDate
import java.time.ZoneId
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import org.json.JSONObject

internal class ReminderRuntime private constructor(private val context: Context) {
    private val database = ReminderDatabase(context)
    val repository = ReminderRepository(database)
    val backup = BackupArchive(database, context)
    val notifications = NotificationPublisher(context)
    val tones = DeviceAlarmTones(context, repository)
    private val scheduler = AndroidWakeScheduler(context)
    private val coordinator = NextWakeCoordinator(repository, scheduler)
    private val listeners = CopyOnWriteArraySet<() -> Unit>()
    private val main = Handler(Looper.getMainLooper())

    @Synchronized
    fun create(task: NewTask, command: String, draftRevision: Long? = null): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val id = repository.create(task, command, now, ZoneId.systemDefault(), draftRevision)
        return (reconcile(now).asMap() + mapOf("taskId" to id, "revision" to 1)).also { notifyChanged() }
    }

    @Synchronized
    fun openCalendarOccurrence(taskId: String, segmentId: String, date: LocalDate): String {
        val now = System.currentTimeMillis()
        val id = repository.materializeCalendarOccurrence(taskId, segmentId, date, now, ZoneId.systemDefault())
        reconcile(now)
        notifyChanged()
        return id
    }

    @Synchronized
    fun mutate(id: String, command: String, until: Long?, revision: Long?): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val changed = repository.mutate(id, command, now, until, revision)
        return (reconcile(now).asMap() + mapOf("occurrenceId" to id, "revision" to repository.item(id)?.revision)).also {
            if (changed) notifyChanged()
        }
    }

    @Synchronized
    fun override(id: String, operation: OccurrenceOverride, command: String, revision: Long): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val changed = repository.override(id, operation, command, revision, now, ZoneId.systemDefault())
        return (reconcile(now).asMap() + mapOf("occurrenceId" to id, "revision" to repository.item(id)?.revision)).also {
            if (changed) notifyChanged()
        }
    }

    @Synchronized
    fun changeTaskState(id: String, action: TaskCommand, command: String, expected: Long): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val revision = repository.changeTaskState(id, action, command, expected, now, ZoneId.systemDefault())
        return (reconcile(now).asMap() + mapOf("taskId" to id, "revision" to revision)).also { notifyChanged() }
    }

    @Synchronized
    fun editTask(id: String, edit: PlanEdit, previewToken: String, command: String, expected: Long): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val revision = repository.editTask(id, edit, previewToken, command, expected, now, ZoneId.systemDefault())
        return (reconcile(now).asMap() + mapOf("taskId" to id, "revision" to revision)).also { notifyChanged() }
    }

    @Synchronized
    fun saveLabel(kind: LabelKind, id: String?, name: String): String =
        repository.saveLabel(kind, id, name, System.currentTimeMillis()).also { notifyChanged() }

    @Synchronized
    fun saveThemeMode(mode: String) {
        repository.saveThemeMode(mode, System.currentTimeMillis())
        notifyChanged()
    }

    @Synchronized
    fun deleteLabel(kind: LabelKind, id: String) {
        repository.deleteLabel(kind, id, System.currentTimeMillis())
        notifyChanged()
    }

    @Synchronized
    fun moveTaskCategory(id: String, categoryId: String?, command: String, expected: Long): Long =
        repository.moveTaskCategory(id, categoryId, command, expected, System.currentTimeMillis()).also { notifyChanged() }

    @Synchronized
    fun completeDueOccurrences(id: String, cutoff: Long, command: String, expected: Long): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val count = repository.completeDueOccurrences(id, cutoff, command, expected, now, ZoneId.systemDefault())
        return (reconcile(now).asMap() + mapOf("count" to count)).also { if (count > 0) notifyChanged() }
    }

    @Synchronized
    fun updateAlertDefaults(settings: JSONObject, command: String, expected: Long): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val revision = repository.updateAlertDefaults(settings, command, expected, now, ZoneId.systemDefault())
        return (reconcile(now).asMap() + mapOf("revision" to revision)).also { notifyChanged() }
    }

    fun reportAudioStatus(sessionId: String, code: String?) {
        worker.execute {
            try {
                repository.recordAudioStatus(sessionId, code, System.currentTimeMillis())
                notifyChanged()
            } catch (failure: RuntimeException) {
                Log.w("Reminder", "NATIVE_AUDIO_DIAGNOSTIC_PENDING: ${failure.javaClass.simpleName}")
            }
        }
    }

    @Synchronized
    fun wake(generation: Long) {
        val now = System.currentTimeMillis()
        if (!scheduler.canScheduleExact()) {
            reconcile(now, "WAKE")
            notifyChanged()
            return
        }
        cancelPendingNotifications()
        val batch = repository.claimDue(generation, now, ZoneId.systemDefault())
        try {
            if (batch.startedSession != null) {
                try {
                    val ring = Intent(context, RingingService::class.java)
                    if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(ring) else context.startService(ring)
                } catch (_: IllegalStateException) {
                    repository.ringingFailed(batch.startedSession, now, "RING_SERVICE_UNAVAILABLE")
                } catch (_: SecurityException) {
                    repository.ringingFailed(batch.startedSession, now, "RING_SERVICE_UNAVAILABLE")
                }
            }
            for (item in batch.notifications) {
                if (!notifications.post(item)) repository.notificationFailed(item, now, "NOTIFICATIONS_UNAVAILABLE")
            }
        } finally {
            reconcile(now, "WAKE")
            notifyChanged()
        }
    }

    @Synchronized
    fun restore(action: String) {
        val now = System.currentTimeMillis()
        val boot = action == Intent.ACTION_BOOT_COMPLETED
        val timeChanged = action in setOf(Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_DATE_CHANGED)
        repository.restore(now, ZoneId.systemDefault(), boot, timeChanged || boot)
        reconcile(now, when { boot -> "BOOT"; timeChanged -> "CLOCK_CHANGE"; else -> "RECONCILE" })
        notifyChanged()
    }

    @Synchronized
    fun reconcile(now: Long = System.currentTimeMillis(), reason: String = "RECONCILE"): ScheduleResult {
        cancelPendingNotifications()
        return coordinator.reconcile(now, notifications.warnings(repository.wake().mode), reason)
    }

    @Synchronized
    fun restoreBackup(data: BackupData, token: String, mode: BackupMode, policy: BackupConflictPolicy): Map<String, Any?> {
        val now = System.currentTimeMillis()
        val result = backup.apply(data, token, mode, policy, now) { ids -> repository.restoreImportedTasks(ids, now, ZoneId.systemDefault()) }
        val schedule = try {
            reconcile(now).asMap()
        } catch (_: RuntimeException) {
            ScheduleResult("ERROR", null, listOf("SCHEDULE_FAILED")).asMap()
        }
        return (schedule + mapOf("importedTasks" to result.importedTasks, "retainedConflicts" to result.retainedConflicts,
            "renamedLabels" to result.renamedLabels)).also { notifyChanged() }
    }

    fun reconcileOnForeground() {
        try {
            reconcile(reason = "FOREGROUND")
        } catch (failure: RuntimeException) {
            Log.w("Reminder", "NATIVE_FOREGROUND_RECONCILE_PENDING: ${failure.javaClass.simpleName}")
        }
    }

    private fun cancelPendingNotifications() {
        for (id in repository.pendingNotificationCancellations()) {
            try {
                notifications.cancel(id)
                repository.acknowledgeNotificationCancellation(id)
            } catch (failure: RuntimeException) {
                Log.w("Reminder", "NATIVE_NOTIFICATION_CANCEL_PENDING: ${failure.javaClass.simpleName}")
            }
        }
    }

    @Synchronized
    fun session() = repository.session(System.currentTimeMillis())

    fun capabilities(): Map<String, Any> {
        val audio = context.getSystemService(AudioManager::class.java)
        val power = context.getSystemService(PowerManager::class.java)
        val oem = DevicePermissions.read(context)
        return mapOf(
            "platform" to "ANDROID",
            "notifications" to if (notifications.notificationsGranted()) "GRANTED" else "DENIED",
            "exactAlarm" to if (Build.VERSION.SDK_INT < 31) "NOT_APPLICABLE" else if (scheduler.canScheduleExact()) "GRANTED" else "DENIED",
            "fullScreenIntent" to if (Build.VERSION.SDK_INT < 34) "NOT_APPLICABLE" else if (notifications.fullScreenGranted()) "GRANTED" else "DENIED",
            "lockScreenDisplay" to oem.lockScreenDisplay,
            "backgroundPopup" to oem.backgroundPopup,
            "autoStart" to oem.autoStart,
            "canPlayAudio" to (audio.getStreamVolume(AudioManager.STREAM_ALARM) > 0),
            "needsBatteryOptimizationHint" to !power.isIgnoringBatteryOptimizations(context.packageName),
            "knownLimitations" to listOf("系统强制停止、关机、勿扰或厂商后台/锁屏显示限制可能阻止提醒。"),
            "sdkInt" to Build.VERSION.SDK_INT,
            "manufacturer" to Build.MANUFACTURER,
            "notificationChannelAvailable" to (context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()),
        )
    }

    fun refreshAlarmUi() = notifyChanged()

    @Synchronized
    fun diagnostics(): Map<String, Any?> {
        val capabilities = capabilities()
        return repository.diagnostics() + mapOf(
            "formatVersion" to 1,
            "sdkInt" to Build.VERSION.SDK_INT,
            "permissions" to capabilities.filterKeys {
                it in setOf(
                    "notifications",
                    "exactAlarm",
                    "fullScreenIntent",
                    "lockScreenDisplay",
                    "backgroundPopup",
                    "autoStart",
                    "canPlayAudio",
                    "needsBatteryOptimizationHint",
                )
            },
        )
    }

    fun subscribe(listener: () -> Unit) { listeners.add(listener) }
    fun unsubscribe(listener: () -> Unit) { listeners.remove(listener) }
    private fun notifyChanged() { main.post { listeners.forEach { it() } } }

    companion object {
        @Volatile private var instance: ReminderRuntime? = null
        internal val worker = Executors.newSingleThreadExecutor()
        fun get(context: Context): ReminderRuntime = instance ?: synchronized(this) {
            instance ?: ReminderRuntime(context.applicationContext).also { instance = it }
        }
    }
}

internal fun BroadcastReceiver.runReminderWork(context: Context, work: (ReminderRuntime) -> Unit) {
    val pending = goAsync()
    ReminderRuntime.worker.execute {
        try {
            work(ReminderRuntime.get(context))
        } catch (failure: Exception) {
            Log.e("Reminder", "NATIVE_RECEIVER_ERROR: ${failure.javaClass.simpleName}")
        } finally {
            pending.finish()
        }
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val generation = intent.getLongExtra(AndroidWakeScheduler.EXTRA_GENERATION, -1)
        if (generation >= 0) runReminderWork(context) { it.wake(generation) }
    }
}

class ReminderActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra("id") ?: return
        val command = intent.getStringExtra("command") ?: return
        val revision = intent.getLongExtra("revision", -1)
        if (revision < 0) return
        val until = when (intent.action) {
            "COMPLETE" -> null
            "SNOOZE" -> System.currentTimeMillis() + 5 * 60_000L
            else -> return
        }
        runReminderWork(context) { it.mutate(id, command, until, revision) }
    }
}

class BootAndTimeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        runReminderWork(context) { it.restore(action) }
    }
}
