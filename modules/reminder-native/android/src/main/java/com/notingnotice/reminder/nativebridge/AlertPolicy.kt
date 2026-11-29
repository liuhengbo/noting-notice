package com.notingnotice.reminder.nativebridge

import java.time.LocalTime
import java.time.ZoneId
import org.json.JSONObject

internal const val SYSTEM_ALARM_TONE = "system"

internal data class QuietHours(val enabled: Boolean, val start: LocalTime, val end: LocalTime) {
    fun adjust(at: Long, zone: ZoneId): Long = if (enabled) outsideQuietHours(at, zone, start, end) else at
}

internal data class RetryPolicy(val minutes: Int, val quiet: QuietHours?) {
    fun afterAttempt(startedAt: Long, now: Long, zone: ZoneId): Long {
        val at = maxOf(now, startedAt + minutes * 60_000L)
        return quiet?.adjust(at, zone) ?: at
    }
}

internal data class AlertPolicy(
    val durationSeconds: Int,
    val alarmRepeatMinutes: Int,
    val repeatNotification: Boolean,
    val notificationRepeatMinutes: Int,
    val vibrate: Boolean,
    val ringtoneId: String,
    val quiet: QuietHours,
) {
    fun retryFor(mode: String): RetryPolicy? {
        val minutes = when {
            mode == "ALARM" -> alarmRepeatMinutes
            repeatNotification -> notificationRepeatMinutes
            else -> return null
        }
        return RetryPolicy(minutes, quiet.takeIf { it.enabled })
    }

    fun asJson() = JSONObject()
        .put("ringingDurationSeconds", durationSeconds)
        .put("autoRepeatIntervalMinutes", alarmRepeatMinutes)
        .put("repeatNotification", repeatNotification)
        .put("notificationRepeatMinutes", notificationRepeatMinutes)
        .put("vibrate", vibrate)
        .put("ringtoneId", ringtoneId)
        .put("quietHoursOverride", JSONObject().put("enabled", quiet.enabled)
            .put("start", quiet.start.format(CLOCK_FIELD)).put("end", quiet.end.format(CLOCK_FIELD)))

    companion object {
        fun resolve(defaults: JSONObject, overrides: JSONObject = JSONObject()): AlertPolicy {
            val quiet = overrides.optJSONObject("quietHoursOverride") ?: defaults.optJSONObject("quietHoursOverride")
            return AlertPolicy(
                overrides.optInt("ringingDurationSeconds", defaults.optInt("ringingDurationSeconds", 60)),
                overrides.optInt("autoRepeatIntervalMinutes", defaults.optInt("autoRepeatIntervalMinutes", 10)),
                overrides.optBoolean("repeatNotification"),
                overrides.optInt("notificationRepeatMinutes", defaults.optInt("notificationRepeatMinutes", 10)),
                overrides.optBoolean("vibrate", defaults.optBoolean("vibrate", true)),
                overrides.optString("ringtoneId", defaults.optString("ringtoneId", SYSTEM_ALARM_TONE)),
                QuietHours(
                    quiet?.optBoolean("enabled", true) ?: true,
                    quiet?.getString("start")?.let(LocalTime::parse) ?: LocalTime.of(23, 0),
                    quiet?.getString("end")?.let(LocalTime::parse) ?: LocalTime.of(7, 0),
                ),
            )
        }
    }
}

internal data class AlertDefaults(val revision: Long, val policy: JSONObject)

internal val CLOCK_FIELD: java.time.format.DateTimeFormatter = java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss")
private val EXACT_TIME = Regex("[0-9]{2}:[0-9]{2}:[0-9]{2}")
private val DEVICE_TONE = Regex("android-tone:[0-9a-f]{64}")

internal fun validToneId(value: String): Boolean = value == SYSTEM_ALARM_TONE || DEVICE_TONE.matches(value)

internal fun validateAlertSettings(value: Any?, defaults: Boolean = false): JSONObject {
    if (value == null && !defaults) return JSONObject()
    val settings = value as? Map<*, *> ?: throw IllegalArgumentException("提醒设置无效")
    val allowed = setOf("ringingDurationSeconds", "autoRepeatIntervalMinutes", "notificationRepeatMinutes",
        "vibrate", "ringtoneId", "quietHoursOverride", "repeatNotification")
    require(settings.keys.all { it in allowed }) { "提醒设置含有未知选项" }
    val output = JSONObject()
    for (key in allowed) {
        if (!settings.containsKey(key)) continue
        val setting = settings[key]
        when (key) {
            "ringingDurationSeconds", "autoRepeatIntervalMinutes", "notificationRepeatMinutes" -> {
                val limit = if (key == "ringingDurationSeconds") 600 else 10_080
                val number = (setting as? Number)?.toDouble()
                require(number != null && number in 1.0..limit.toDouble() && number == number.toInt().toDouble()) { "时长或间隔超出范围" }
                output.put(key, number.toInt())
            }
            "repeatNotification", "vibrate" -> {
                require(setting is Boolean) { "提醒开关无效" }
                require(!defaults || key != "repeatNotification" || !setting) { "普通通知重复由每个任务开启" }
                if (!defaults || key != "repeatNotification") output.put(key, setting)
            }
            "quietHoursOverride" -> {
                val quiet = setting as? Map<*, *> ?: throw IllegalArgumentException("安静时段无效")
                val enabled = quiet["enabled"] as? Boolean ?: throw IllegalArgumentException("安静时段无效")
                val start = parseClock(quiet["start"])
                val end = parseClock(quiet["end"])
                require(!enabled || start != end) { "安静时段的起止时间需要不同" }
                output.put(key, JSONObject().put("enabled", enabled).put("start", start.format(CLOCK_FIELD)).put("end", end.format(CLOCK_FIELD)))
            }
            "ringtoneId" -> {
                require(setting is String && validToneId(setting)) { "铃声选择无效" }
                output.put(key, setting)
            }
        }
    }
    return output
}

private fun parseClock(value: Any?): LocalTime {
    require(value is String && EXACT_TIME.matches(value)) { "请输入有效时间" }
    return LocalTime.parse(value)
}
