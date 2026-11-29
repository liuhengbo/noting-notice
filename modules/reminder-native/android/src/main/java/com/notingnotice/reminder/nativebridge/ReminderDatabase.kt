package com.notingnotice.reminder.nativebridge

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

internal class ReminderDatabase(
    private val context: Context,
    name: String? = "reminders.db",
    private val version: Int = 6,
) : SQLiteOpenHelper(context, name, null, version) {
    init {
        setWriteAheadLoggingEnabled(true)
    }

    override fun onConfigure(db: SQLiteDatabase) {
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        context.assets.open("reminder/schema-v1.sql").bufferedReader().use { asset ->
            asset.readText().split(';').map(String::trim).filter(String::isNotEmpty).forEach(db::execSQL)
        }
        db.execSQL("INSERT INTO scheduled_wake(id, updated_at_ms) VALUES(1, 0)")
        onUpgrade(db, 1, version)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2 && newVersion >= 2) {
            db.execSQL("ALTER TABLE ring_session_items ADD COLUMN ring_until_at_ms INTEGER")
            db.execSQL(
                """UPDATE ring_session_items SET ring_until_at_ms = (
                   SELECT auto_stop_at_ms FROM ring_sessions WHERE id = ring_session_id)""",
            )
            db.execSQL("CREATE INDEX idx_ring_session_items_occurrence ON ring_session_items(occurrence_id)")
        }
        if (oldVersion < 3 && newVersion >= 3) {
            db.execSQL("CREATE TABLE notification_cancellations(occurrence_id TEXT PRIMARY KEY NOT NULL)")
        }
        if (oldVersion < 4 && newVersion >= 4) {
            db.execSQL("ALTER TABLE task_rule_segments ADD COLUMN retired_at_ms INTEGER")
            db.execSQL("ALTER TABLE task_rule_segments ADD COLUMN delivery_mode TEXT CHECK(delivery_mode IN ('ALARM','NOTIFICATION'))")
            db.execSQL("ALTER TABLE task_rule_segments ADD COLUMN alert_settings_snapshot TEXT")
            db.execSQL(
                """UPDATE task_rule_segments SET
                   delivery_mode=(SELECT mode FROM tasks WHERE id=task_rule_segments.task_id),
                   alert_settings_snapshot=(SELECT alert_settings_json FROM tasks WHERE id=task_rule_segments.task_id)""",
            )
            db.execSQL("ALTER TABLE occurrences ADD COLUMN superseded_at_ms INTEGER")
            db.execSQL("CREATE INDEX idx_occurrences_current_nominal ON occurrences(task_id,nominal_local_datetime) WHERE superseded_at_ms IS NULL")
        }
        if (oldVersion < 5 && newVersion >= 5) {
            for ((index, item) in defaultCategories.withIndex()) {
                db.execSQL(
                    "INSERT OR IGNORE INTO categories(id,name,sort_order,created_at_ms,updated_at_ms) VALUES(?,?,?,0,0)",
                    arrayOf(item.first, item.second, index),
                )
            }
        }
        if (oldVersion < 6 && newVersion >= 6) {
            db.execSQL(
                """CREATE INDEX idx_occurrences_visible_history ON occurrences(
                   COALESCE(completed_at_ms,skipped_at_ms,updated_at_ms) DESC,id)
                   WHERE superseded_at_ms IS NULL AND status IN ('COMPLETED','SKIPPED','MISSED')""",
            )
            db.execSQL(
                """CREATE INDEX idx_attempt_failures ON alert_attempts(finished_at_ms DESC)
                   WHERE state='FAILED' AND finished_at_ms IS NOT NULL""",
            )
        }
    }

    private companion object {
        val defaultCategories = listOf(
            "313b032c-eaa8-439d-bbce-0dd666e03034" to "工作",
            "5ba652a5-60d9-4a79-a494-97692cc74f07" to "生活",
            "5e66a101-f8f7-4ecb-8d8a-0d87f92abbd2" to "健康",
        )
    }
}

internal inline fun <T> SQLiteDatabase.transaction(block: SQLiteDatabase.() -> T): T {
    beginTransactionNonExclusive()
    try {
        return block().also { setTransactionSuccessful() }
    } finally {
        endTransaction()
    }
}
