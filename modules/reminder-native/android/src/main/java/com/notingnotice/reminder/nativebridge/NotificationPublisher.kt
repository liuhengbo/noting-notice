package com.notingnotice.reminder.nativebridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

internal class NotificationPublisher(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    init {
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(NotificationChannel(NORMAL, "普通提醒", NotificationManager.IMPORTANCE_DEFAULT))
            manager.createNotificationChannel(NotificationChannel(ALARM, "响铃提醒", NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(null, null)
                enableVibration(false)
                lockscreenVisibility = Notification.VISIBILITY_PRIVATE
            })
        }
    }

    fun notificationsGranted() = manager.areNotificationsEnabled()

    fun fullScreenGranted() = Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()

    fun post(item: ReminderItem): Boolean {
        if (!notificationsGranted() || channelBlocked(NORMAL)) return false
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("ruqi://occurrence/${item.id}")
        }?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE) }
        val notification = builder(NORMAL)
            .setContentTitle(item.title)
            .setContentText("如期 · ${item.local.replace('T', ' ')}")
            .setCategory(Notification.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(open)
            .actions(item)
            .build()
        return try {
            manager.notify(item.id, NORMAL_ID, notification)
            true
        } catch (_: SecurityException) {
            false
        }
    }

    fun ringing(session: RingSession, fullScreen: Boolean): Notification {
        val item = session.items.first().item
        val intent = Intent(context, AlarmActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
            .setData(Uri.parse("reminder://session/${session.id}"))
            .putExtra("session", session.id)
        val open = PendingIntent.getActivity(
            context,
            RING_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val canLaunchFullScreen = fullScreen && fullScreenGranted() && !channelBlocked(ALARM)
        val publicNotification = builder(ALARM)
            .setContentTitle("如期闹钟")
            .setContentText(if (session.items.size == 1) "有提醒到期" else "${session.items.size} 项提醒已到期")
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
        return builder(ALARM)
            .setContentTitle(if (session.items.size == 1) item.title else "${session.items.size} 项提醒已到期")
            .setContentText("打开闹钟查看并处理提醒")
            .setCategory(Notification.CATEGORY_ALARM)
            .setPriority(Notification.PRIORITY_MAX)
            .setOngoing(true)
            .setOnlyAlertOnce(!fullScreen)
            .setContentIntent(open)
            .setPublicVersion(publicNotification)
            .apply {
                if (canLaunchFullScreen) setFullScreenIntent(open, true)
                if (session.items.size == 1) actions(item)
            }
            .build()
    }

    fun refreshRing(session: RingSession) {
        manager.notify(RING_ID, ringing(session, false))
    }

    fun cancel(id: String) = manager.cancel(id, NORMAL_ID)

    fun warnings(mode: String?): List<String> = buildList {
        if (!notificationsGranted() || channelBlocked(if (mode == "ALARM") ALARM else NORMAL)) add("NOTIFICATIONS_UNAVAILABLE")
        if (mode == "ALARM" && !fullScreenGranted()) add("FULL_SCREEN_UNAVAILABLE")
    }

    private fun channelBlocked(channel: String) =
        Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(channel)?.importance == NotificationManager.IMPORTANCE_NONE

    @Suppress("DEPRECATION")
    private fun builder(channel: String): Notification.Builder = if (Build.VERSION.SDK_INT >= 26) {
        Notification.Builder(context, channel)
    } else {
        Notification.Builder(context).setDefaults(if (channel == NORMAL) Notification.DEFAULT_ALL else 0)
    }.setSmallIcon(R.drawable.ic_reminder).setVisibility(Notification.VISIBILITY_PRIVATE)

    private fun Notification.Builder.actions(item: ReminderItem): Notification.Builder = addAction(
        Notification.Action.Builder(null, "完成", action(item, "COMPLETE")).build(),
    ).addAction(Notification.Action.Builder(null, "稍后 5 分钟", action(item, "SNOOZE")).build())

    private fun action(item: ReminderItem, verb: String): PendingIntent {
        val intent = Intent(context, ReminderActionReceiver::class.java)
            .setAction(verb)
            .setData(Uri.parse("reminder://action/${item.id}/${item.revision}/$verb"))
            .putExtra("id", item.id)
            .putExtra("revision", item.revision)
            .putExtra("command", uuid())
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
    }

    companion object {
        private const val NORMAL = "reminder.normal.v1"
        private const val ALARM = "reminder.alarm.v1"
        private const val NORMAL_ID = 1
        const val RING_ID = 7214
    }
}
