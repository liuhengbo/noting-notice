package com.notingnotice.reminder.nativebridge

import android.app.Service
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

class RingingService : Service() {
    private val runtime get() = ReminderRuntime.get(this)
    private val main = Handler(Looper.getMainLooper())
    private val refresh = Runnable {
        syncSession()
        runtime.refreshAlarmUi()
    }
    private val onChange: () -> Unit = { syncSession() }
    private var activeSession: String? = null
    private var notifiedItems = emptyList<Triple<String, Long, String>>()
    private var audio: AlarmAudio? = null
    private val wakeLock by lazy {
        getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ruqi:ring").apply {
            setReferenceCounted(false)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        runtime.subscribe(onChange)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        syncSession()
        return START_NOT_STICKY
    }

    private fun syncSession() {
        main.removeCallbacks(refresh)
        val session = runtime.session()
        if (session == null || session.items.isEmpty()) {
            stopAudio()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return
        }
        val notificationItems = session.items.map { (item) -> Triple(item.id, item.revision, item.title) }
        val first = activeSession != session.id
        if (first) {
            stopAudio()
            startForeground(NotificationPublisher.RING_ID, runtime.notifications.ringing(session, true))
            activeSession = session.id
            val firstItem = session.items.minWith(compareBy<RingItem> { it.item.due }.thenBy { it.item.id })
            val selectedTone = firstItem.item.settings.optString("ringtoneId", SYSTEM_ALARM_TONE)
            val playback = alarmPlaybackPlan(this, selectedTone, runtime.tones.uri(selectedTone))
            audio = AlarmAudio(this) { runtime.reportAudioStatus(session.id, it) }.apply {
                start(playback, session.items.any { it.item.settings.optBoolean("vibrate", true) })
            }
        } else {
            // Audio diagnostics also notify listeners. Preserve the first full-screen notification
            // while its content and actions are unchanged.
            if (notificationItems != notifiedItems) runtime.notifications.refreshRing(session)
            audio?.setVibration(session.items.any { it.item.settings.optBoolean("vibrate", true) })
        }
        notifiedItems = notificationItems
        val now = System.currentTimeMillis()
        if (wakeLock.isHeld) wakeLock.release()
        wakeLock.acquire((session.items.maxOf { it.stopAt } - now + 500).coerceIn(1, 600_500))
        main.postDelayed(refresh, (session.items.minOf { it.stopAt } - now).coerceAtLeast(1))
    }

    private fun stopAudio() {
        activeSession = null
        notifiedItems = emptyList()
        audio?.stop()
        audio = null
        if (wakeLock.isHeld) wakeLock.release()
    }

    override fun onDestroy() {
        main.removeCallbacks(refresh)
        runtime.unsubscribe(onChange)
        stopAudio()
        super.onDestroy()
    }
}

@Suppress("DEPRECATION")
private class AlarmAudio(private val service: Service, private val report: (String?) -> Unit) {
    private val manager = service.getSystemService(AudioManager::class.java)
    private val main = Handler(Looper.getMainLooper())
    private val retryFocus = Runnable { requestFocus() }
    private val vibrator = if (Build.VERSION.SDK_INT >= 31) service.getSystemService(VibratorManager::class.java).defaultVibrator
        else service.getSystemService(Vibrator::class.java)
    private val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
    private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
        hasFocus = change == AudioManager.AUDIOFOCUS_GAIN
        if (prepared) {
            if (hasFocus) playPrepared() else runCatching { player?.pause() }
        }
    }
    private var focusRequest: AudioFocusRequest? = null
    private var focusRetries = 0
    private var hasFocus = false
    private var player: MediaPlayer? = null
    private var prepared = false
    private var vibration = false
    private var candidates: Iterator<ToneSource> = emptyList<ToneSource>().iterator()
    private var warning: String? = null
    private var unavailable = "ALARM_AUDIO_UNAVAILABLE"

    fun start(plan: TonePlaybackPlan, vibrate: Boolean) {
        setVibration(vibrate)
        candidates = plan.sources.iterator()
        unavailable = plan.unavailable
        if (!candidates.hasNext()) {
            report(unavailable)
            return
        }
        if (Build.VERSION.SDK_INT >= 26) {
            focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setAudioAttributes(attributes).setOnAudioFocusChangeListener(focusListener)
                .setWillPauseWhenDucked(true).build()
        }
        requestFocus()
    }

    private fun requestFocus() {
        val focus = if (Build.VERSION.SDK_INT >= 26) manager.requestAudioFocus(checkNotNull(focusRequest))
            else manager.requestAudioFocus(focusListener, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        hasFocus = focus == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        if (hasFocus) {
            tryNextSource()
        } else if (Build.VERSION.SDK_INT >= 35 && focusRetries < MAX_FOCUS_RETRIES) {
            // The audio service may still see the old process state after startForeground().
            focusRetries += 1
            main.postDelayed(retryFocus, FOCUS_RETRY_DELAY_MS)
        } else {
            report("ALARM_AUDIO_FOCUS_UNAVAILABLE")
        }
    }

    private fun tryNextSource() {
        releasePlayer()
        while (candidates.hasNext()) {
            val source = candidates.next()
            warning = source.warning
            val media = MediaPlayer()
            player = media
            try {
                media.setAudioAttributes(attributes)
                media.setDataSource(service, source.uri)
                media.isLooping = true
                media.setOnErrorListener { failed, _, _ ->
                    if (player === failed) tryNextSource()
                    true
                }
                media.setOnPreparedListener { ready ->
                    if (player === ready) {
                        prepared = true
                        if (hasFocus) playPrepared()
                    }
                }
                media.prepareAsync()
                return
            } catch (_: Exception) {
                releasePlayer()
            }
        }
        report(unavailable)
    }

    private fun playPrepared() {
        val media = player ?: return
        try {
            media.start()
            val silent = manager.getStreamVolume(AudioManager.STREAM_ALARM) == 0
            report(if (silent) "ALARM_VOLUME_ZERO" else warning)
        } catch (_: IllegalStateException) {
            tryNextSource()
        }
    }

    fun setVibration(enabled: Boolean) {
        if (enabled == vibration) return
        vibration = enabled
        if (!enabled) {
            vibrator.cancel()
            return
        }
        val pattern = longArrayOf(0, 440, 1_080)
        if (Build.VERSION.SDK_INT >= 33) {
            vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } else if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), attributes)
        else vibrator.vibrate(pattern, 0, attributes)
    }

    fun stop() {
        main.removeCallbacks(retryFocus)
        hasFocus = false
        setVibration(false)
        releasePlayer()
        if (Build.VERSION.SDK_INT >= 26) focusRequest?.let(manager::abandonAudioFocusRequest)
        else manager.abandonAudioFocus(focusListener)
        focusRequest = null
    }

    private fun releasePlayer() {
        prepared = false
        player?.release()
        player = null
    }

    private companion object {
        const val MAX_FOCUS_RETRIES = 3
        const val FOCUS_RETRY_DELAY_MS = 200L
    }
}
