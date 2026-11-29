package com.notingnotice.reminder.nativebridge

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.activityresult.AppContextActivityResultContract

internal class BackupDocument : AppContextActivityResultContract<String, Uri?> {
    override fun createIntent(context: Context, input: String): Intent = Intent(
        if (input.isEmpty()) Intent.ACTION_OPEN_DOCUMENT else Intent.ACTION_CREATE_DOCUMENT,
    ).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        putExtra(Intent.EXTRA_LOCAL_ONLY, true)
        type = if (input.isEmpty()) "*/*" else "application/json"
        if (input.isNotEmpty()) putExtra(Intent.EXTRA_TITLE, input)
    }

    override fun parseResult(input: String, resultCode: Int, intent: Intent?): Uri? =
        intent?.data?.takeIf { resultCode == Activity.RESULT_OK && it.scheme == "content" }
}
