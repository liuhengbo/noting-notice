package com.notingnotice.reminder.nativebridge

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

internal data class ScheduleResult(val state: String, val nextWake: Long?, val warnings: List<String>) {
    fun asMap(): Map<String, Any?> = mapOf("scheduleState" to state, "nextWakeAtMs" to nextWake, "warnings" to warnings)
}

internal interface WakeScheduler {
    fun canScheduleExact(): Boolean
    fun cancel()
    fun arm(wake: Wake)
}

internal class NextWakeCoordinator(private val repository: ReminderRepository, private val scheduler: WakeScheduler) {
    fun reconcile(now: Long, warnings: List<String>, reason: String = "RECONCILE"): ScheduleResult {
        val wake = repository.wake()
        val result = try {
            when {
                wake.due == null -> {
                    scheduler.cancel()
                    ScheduleResult("NOT_SCHEDULED", null, warnings)
                }
                !scheduler.canScheduleExact() -> {
                    scheduler.cancel()
                    ScheduleResult("ERROR", wake.due, listOf("EXACT_ALARM_UNAVAILABLE") + warnings)
                }
                else -> {
                    scheduler.arm(wake.copy(due = wake.due.coerceAtLeast(now)))
                    ScheduleResult(if (warnings.isEmpty()) "SCHEDULED" else "DEGRADED", wake.due, warnings)
                }
            }
        } catch (_: SecurityException) {
            ScheduleResult("ERROR", wake.due, listOf("EXACT_ALARM_UNAVAILABLE") + warnings)
        } catch (_: IllegalStateException) {
            ScheduleResult("ERROR", wake.due, listOf("SCHEDULE_FAILED") + warnings)
        }
        repository.recordWake(wake, result.state, result.warnings.firstOrNull(), now, reason)
        return result
    }
}

internal class AndroidWakeScheduler(private val context: Context) : WakeScheduler {
    private val alarms = context.getSystemService(AlarmManager::class.java)

    override fun canScheduleExact() = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()

    override fun cancel() {
        val pending = PendingIntent.getBroadcast(context, 0, wakeIntent(), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
        if (pending != null) {
            alarms.cancel(pending)
            pending.cancel()
        }
    }

    override fun arm(wake: Wake) {
        val due = requireNotNull(wake.due)
        val intent = wakeIntent().putExtra(EXTRA_GENERATION, wake.generation)
        val pending = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        if (wake.mode == "ALARM") {
            val launch = requireNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
            val show = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE)
            alarms.setAlarmClock(AlarmManager.AlarmClockInfo(due, show), pending)
        } else {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, pending)
        }
    }

    private fun wakeIntent() = Intent(context, AlarmReceiver::class.java).setAction("reminder.WAKE")

    companion object {
        const val EXTRA_GENERATION = "generation"
    }
}
