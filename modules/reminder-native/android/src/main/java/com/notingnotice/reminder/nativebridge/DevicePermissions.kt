package com.notingnotice.reminder.nativebridge

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings

internal data class OemLockScreenPermissions(
    val lockScreenDisplay: String,
    val backgroundPopup: String,
    val autoStart: String,
)

internal object DevicePermissions {
    private const val VIVO_AUTHORITY = "com.vivo.permissionmanager.provider.permission"
    private const val VIVO_SOFT_PERMISSION_ACTION = "permission.intent.action.softPermissionDetail"
    private const val VIVO_AUTO_START_ACTION = "com.iqoo.secure.BGSTARTUPMANAGER"

    fun isVivoFamily(): Boolean =
        listOf(Build.MANUFACTURER, Build.BRAND).any { it.equals("vivo", ignoreCase = true) || it.equals("iqoo", ignoreCase = true) }

    fun read(context: Context): OemLockScreenPermissions {
        if (!isVivoFamily()) {
            return OemLockScreenPermissions("NOT_APPLICABLE", "NOT_APPLICABLE", "NOT_APPLICABLE")
        }
        return OemLockScreenPermissions(
            lockScreenDisplay = queryVivoState(context, "control_locked_screen_action"),
            backgroundPopup = queryVivoState(context, "start_bg_activity"),
            autoStart = queryVivoState(context, "bg_start_up_apps"),
        )
    }

    fun permissionSettingsIntent(context: Context): Intent {
        if (isVivoFamily()) {
            val detail = Intent(VIVO_SOFT_PERMISSION_ACTION)
                .putExtra("packagename", context.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (detail.resolveActivity(context.packageManager) != null) return detail
        }
        return appDetailsIntent(context)
    }

    fun autoStartSettingsIntent(context: Context): Intent {
        if (isVivoFamily()) {
            val detail = Intent(VIVO_SOFT_PERMISSION_ACTION)
                .putExtra("packagename", context.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (detail.resolveActivity(context.packageManager) != null) return detail
            val legacy = Intent(VIVO_AUTO_START_ACTION).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (legacy.resolveActivity(context.packageManager) != null) return legacy
        }
        return appDetailsIntent(context)
    }

    fun appDetailsIntent(context: Context): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    private fun queryVivoState(context: Context, table: String): String = runCatching {
        val uri = Uri.parse("content://$VIVO_AUTHORITY/$table")
        context.contentResolver.query(
            uri,
            arrayOf("currentstate"),
            "pkgname = ?",
            arrayOf(context.packageName),
            null,
        )?.use { cursor ->
            if (!cursor.moveToFirst()) return@use "UNKNOWN"
            val index = cursor.getColumnIndex("currentstate")
            if (index < 0) return@use "UNKNOWN"
            when (cursor.getInt(index)) {
                0 -> "GRANTED"
                1 -> "DENIED"
                else -> "UNKNOWN"
            }
        } ?: "UNKNOWN"
    }.getOrDefault("UNKNOWN")
}
