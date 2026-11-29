package com.notingnotice.reminder.nativebridge

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.RingtoneManager
import android.net.Uri
import android.provider.MediaStore
import android.provider.Settings
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.security.MessageDigest

internal class AlarmTonePicker : AppContextActivityResultContract<String, String?> {
    override fun createIntent(context: Context, input: String): Intent =
        Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "选择闹钟铃声")
            .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, Settings.System.DEFAULT_ALARM_ALERT_URI)
            .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, localToneUri(input) ?: Settings.System.DEFAULT_ALARM_ALERT_URI)

    @Suppress("DEPRECATION")
    override fun parseResult(input: String, resultCode: Int, intent: Intent?): String? {
        if (resultCode != Activity.RESULT_OK || intent == null) return null
        val selected = intent.getParcelableExtra<Uri>(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
        return if (selected == null || RingtoneManager.isDefault(selected)) SYSTEM_ALARM_TONE else selected.toString()
    }
}

internal class DeviceAlarmTones(private val context: Context, private val repository: ReminderRepository) {
    fun uri(id: String): Uri? = repository.deviceTone(id)?.optString("uri")?.let(::localToneUri)

    fun option(id: String): Map<String, Any> {
        if (id == SYSTEM_ALARM_TONE) return mapOf("id" to id, "label" to "系统闹钟声", "available" to true)
        val stored = repository.deviceTone(id)
        val uri = stored?.optString("uri")?.let(::localToneUri)
        val readable = uri?.let { candidate ->
            runCatching { context.contentResolver.openAssetFileDescriptor(candidate, "r")?.use { true } ?: false }
                .getOrDefault(false)
        } ?: false
        return mapOf("id" to id, "label" to (stored?.optString("label") ?: "原设备铃声"), "available" to readable)
    }

    fun remember(selected: String): Map<String, Any> {
        if (selected == SYSTEM_ALARM_TONE) return option(SYSTEM_ALARM_TONE)
        val uri = requireNotNull(localToneUri(selected)) { "无法读取这个系统铃声，请选择设备上的铃声" }
        val key = MessageDigest.getInstance("SHA-256").digest(uri.toString().toByteArray()).joinToString("") { "%02x".format(it) }
        val id = "android-tone:$key"
        val label = runCatching {
            context.contentResolver.query(uri, arrayOf(MediaStore.Audio.Media.TITLE), null, null, null)
                ?.use { if (it.moveToFirst()) it.getString(0) else null }
        }.getOrNull()?.take(100)?.takeIf { it.isNotBlank() } ?: "自选系统铃声"
        repository.rememberDeviceTone(id, uri.toString(), label, System.currentTimeMillis())
        return option(id)
    }
}

internal data class ToneSource(val uri: Uri, val warning: String? = null)

internal data class TonePlaybackPlan(val sources: List<ToneSource>, val unavailable: String)

internal fun alarmPlaybackPlan(context: Context, selectedId: String, selectedUri: Uri?): TonePlaybackPlan {
    val systemConfigured = runCatching {
        RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_ALARM) != null
    }.getOrDefault(true)
    return alarmPlaybackPlan(selectedId, selectedUri, systemConfigured, context.packageName)
}

internal fun alarmPlaybackPlan(selectedId: String, selectedUri: Uri?, systemConfigured: Boolean, packageName: String): TonePlaybackPlan {
    val sources = buildList {
        if (selectedUri != null && selectedId != SYSTEM_ALARM_TONE) add(ToneSource(selectedUri))
        if (systemConfigured) {
            val warning = "ALARM_TONE_FALLBACK".takeIf { selectedId != SYSTEM_ALARM_TONE }
            add(ToneSource(Settings.System.DEFAULT_ALARM_ALERT_URI, warning))
            add(ToneSource(Uri.parse("android.resource://$packageName/${R.raw.ruqi_alarm_fallback}"), "ALARM_SYSTEM_TONE_FALLBACK"))
        }
    }
    return TonePlaybackPlan(sources, if (systemConfigured) "ALARM_AUDIO_UNAVAILABLE" else "ALARM_DEFAULT_TONE_SILENT")
}

internal fun localToneUri(value: String): Uri? = Uri.parse(value).takeIf {
    it.scheme in setOf("content", "android.resource") && !it.authority.isNullOrBlank()
}

internal fun alarmAudioMessage(code: String?): String? = when (code) {
    "ALARM_TONE_FALLBACK" -> "所选铃声无法播放，已改用系统闹钟声。"
    "ALARM_SYSTEM_TONE_FALLBACK" -> "系统闹钟音源无法播放，已改用如期备用铃声。"
    "ALARM_DEFAULT_TONE_SILENT" -> "系统默认闹钟声为静音，请检查系统铃声或选择其他铃声。"
    "ALARM_AUDIO_FOCUS_UNAVAILABLE" -> "系统暂时未授予音频焦点。"
    "ALARM_VOLUME_ZERO" -> "系统闹钟音量为零。"
    "ALARM_AUDIO_UNAVAILABLE" -> "无法播放闹钟声音，请检查铃声设置。"
    else -> null
}
