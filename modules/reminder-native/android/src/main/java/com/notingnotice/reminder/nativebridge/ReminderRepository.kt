package com.notingnotice.reminder.nativebridge

import android.content.ContentValues
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

internal data class NewTask(
    val title: String,
    val note: String,
    val mode: String,
    val date: LocalDate,
    val time: LocalTime,
    val settings: JSONObject = JSONObject(),
    val priority: String = "NORMAL",
    val recurrence: JSONObject = JSONObject("""{"version":2,"frequency":"ONCE","interval":1}"""),
    val categoryId: String? = null,
    val tagIds: List<String> = emptyList(),
) {
    fun preview(now: Long, zone: ZoneId, limit: Int): List<LocalDateTime> =
        RuleEngine.dates(date, RuleSpec.parse(recurrence), limit, firstFutureDay(time, now, zone)).map { it.atTime(time) }
}

internal data class Wake(val generation: Long, val due: Long?, val mode: String?)

internal enum class TaskCommand { PAUSE, RESUME, TERMINATE, DELETE, PURGE }

internal enum class LabelKind(val table: String) { CATEGORY("categories"), TAG("tags") }

internal data class TaskLabel(val id: String, val name: String)

internal class TaskRevisionConflict : IllegalStateException("计划已更新，请确认最新状态后再操作")

internal class CreateDraftConflict : IllegalStateException("草稿已更新，请重新打开新建提醒")

internal data class CreateDraft(val revision: Long, val body: String?)

private const val CREATE_DRAFT_KEY = "draft.create"
private val DIAGNOSTIC_CODES = setOf(
    "EXACT_ALARM_UNAVAILABLE", "NOTIFICATIONS_UNAVAILABLE", "FULL_SCREEN_UNAVAILABLE",
    "SCHEDULE_FAILED", "RING_SERVICE_UNAVAILABLE", "NO_PENDING",
)
private val DIAGNOSTIC_REASONS = setOf("RECONCILE", "BOOT", "CLOCK_CHANGE", "WAKE", "FOREGROUND")

internal data class StoredTask(
    val id: String,
    val revision: Long,
    val lifecycle: String,
    val enabled: Boolean,
    val title: String,
    val note: String,
    val mode: String,
    val priority: String,
    val categoryId: String?,
    val categoryName: String?,
    val settings: JSONObject,
    val segment: StoredSegment,
    val nextAlert: Long?,
    val createdAt: Long,
    val updatedAt: Long,
    val tagIds: List<String>,
)

internal data class StoredSegment(
    val id: String,
    val anchor: LocalDate,
    val time: LocalTime,
    val recurrence: JSONObject,
    val from: LocalDate,
    val until: LocalDate?,
)

internal data class TaskDetails(val task: StoredTask, val occurrences: List<ReminderItem>)

internal data class HistoryEntry(val item: ReminderItem, val handledAt: Long)

internal data class HistoryCursor(val at: Long, val id: String)

internal data class Dashboard(val pending: List<ReminderItem>, val missed: List<ReminderItem>, val recent: List<ReminderItem>)

internal data class CalendarOccurrence(
    val taskId: String,
    val segmentId: String,
    val occurrenceId: String?,
    val title: String,
    val mode: String,
    val status: String,
    val local: String,
    val nominal: String,
    val overrideKind: String?,
    val taskEnabled: Boolean,
    val taskLifecycle: String,
    val frequency: String,
)

internal data class PlanEdit(val input: NewTask, val fromOccurrenceId: String?, val includeExisting: Boolean)

internal data class EditDate(val local: LocalDateTime, val utcMs: Long)

internal data class PlanEditPreview(
    val token: String,
    val boundary: LocalDate,
    val rebuild: Boolean,
    val policyChanged: Boolean,
    val affectedCount: Int,
    val dates: List<EditDate>,
)

private data class AffectedOccurrence(val id: String, val revision: Long)
private data class EditPreparation(val preview: PlanEditPreview, val affected: List<AffectedOccurrence>)

internal data class ReminderItem(
    val id: String,
    val taskId: String,
    val title: String,
    val note: String,
    val mode: String,
    val frequency: String,
    val status: String,
    val local: String,
    val due: Long,
    val next: Long?,
    val kind: String?,
    val delivered: Int,
    val revision: Long,
    val settings: JSONObject,
    val completed: Long?,
    val nominalDue: Long,
    val overrideKind: String?,
    val taskLifecycle: String,
    val taskEnabled: Boolean,
    val segmentId: String,
    val nominalLocal: String,
    val skippedAt: Long?,
    val skipReason: String?,
    val lastAttemptAt: Long?,
    val recurrence: JSONObject = JSONObject("""{"version":2,"frequency":"ONCE","interval":1}"""),
) {
    val inHistory: Boolean get() = status in setOf("COMPLETED", "SKIPPED", "MISSED")
}

internal sealed interface OccurrenceOverride {
    data class Move(val effective: LocalDateTime) : OccurrenceOverride
    data class Skip(val reason: String) : OccurrenceOverride
    data class Undo(val alertNow: Boolean) : OccurrenceOverride
}

internal data class AlertBatch(val notifications: List<ReminderItem>, val startedSession: String?)
internal data class RingItem(val item: ReminderItem, val stopAt: Long)
internal data class RingSession(val id: String, val items: List<RingItem>)

internal class ReminderRepository(private val database: ReminderDatabase) {
    private val write: SQLiteDatabase get() = database.writableDatabase
    private val read: SQLiteDatabase get() = database.readableDatabase

    fun create(task: NewTask, commandId: String, now: Long, zone: ZoneId, draftRevision: Long? = null): String = write.transaction {
        priorCommand(commandId, "CREATE")?.let { return@transaction it }
        if (draftRevision != null) {
            if (loadCreateDraft().revision != draftRevision) throw CreateDraftConflict()
            storeCreateDraft(draftRevision + 1, null, now)
        }
        val local = requireNotNull(task.preview(now, zone, 1).firstOrNull()) { "规则未找到未来期次，请调整日期或重复设置" }
        val taskId = uuid()
        val segmentId = uuid()
        validateLabels(task)
        execSQL(
            """INSERT INTO tasks(id,title,note,mode,priority,alert_settings_json,created_at_ms,updated_at_ms,category_id)
               VALUES(?,?,?,?,?,?,?,?,?)""",
            arrayOf(taskId, task.title, task.note, task.mode, task.priority, task.settings.toString(), now, now, task.categoryId),
        )
        setTaskTags(taskId, task.tagIds)
        insertSegment(taskId, segmentId, task, task.date, now)
        val frequency = Frequency.valueOf(task.recurrence.getString("frequency"))
        insertInitial(taskId, segmentId, task.title, frequency, local, now, zone)
        recordCommand(commandId, "CREATE", taskId, now)
        invalidateWake(now)
        taskId
    }

    fun list(): List<ReminderItem> = read.rawQuery(
        "$ITEM_SELECT WHERE o.superseded_at_ms IS NULL AND (t.lifecycle = 'ACTIVE' OR $IN_HISTORY) ORDER BY o.effective_due_at_ms, o.id",
        null,
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.item()) } }

    fun dashboard(): Dashboard = write.transaction {
        val pending = rawQuery(
            """$ITEM_SELECT WHERE o.superseded_at_ms IS NULL AND t.lifecycle='ACTIVE' AND t.enabled=1
               AND o.status IN ('PENDING','SNOOZED') ORDER BY o.effective_due_at_ms,o.id""", null,
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.item()) } }
        Dashboard(
            pending,
            selectHistory("AND o.status='MISSED'", arrayOf("6")).map { it.item },
            selectHistory("AND o.status<>'MISSED'", arrayOf("5")).map { it.item },
        )
    }

    fun history(
        status: String?, before: HistoryCursor? = null, limit: Int = 41,
        taskId: String? = null, since: Long? = null,
    ): List<HistoryEntry> {
        val args = buildList {
            if (status != null) add(status)
            if (taskId != null) add(taskId)
            if (since != null) add(since.toString())
            if (before != null) {
                add(before.at.toString())
                add(before.at.toString())
                add(before.id)
            }
            add(limit.toString())
        }
        val filter = buildList {
            if (status != null) add("AND o.status=?")
            if (taskId != null) add("AND o.task_id=?")
            if (since != null) add("AND $HISTORY_TIME >= CAST(? AS INTEGER)")
        }.joinToString(" ")
        val page = if (before == null) "" else
            """AND ($HISTORY_TIME < CAST(? AS INTEGER) OR ($HISTORY_TIME = CAST(? AS INTEGER) AND o.id>?))"""
        return read.selectHistory("$filter $page", args.toTypedArray())
    }

    private fun SQLiteDatabase.selectHistory(filter: String, args: Array<String>): List<HistoryEntry> =
        rawQuery(
            """SELECT $ITEM_COLUMNS,$HISTORY_TIME AS handled_at
               $ITEM_FROM WHERE o.superseded_at_ms IS NULL AND $IN_HISTORY $filter
               ORDER BY handled_at DESC,o.id LIMIT ?""", args,
        ).use { cursor -> buildList {
            while (cursor.moveToNext()) add(HistoryEntry(cursor.item(), cursor.getLong(cursor.columnCount - 1)))
        } }

    fun calendar(month: YearMonth, now: Long, zone: ZoneId): List<CalendarOccurrence> = write.transaction {
        val first = month.atDay(1)
        val last = month.atEndOfMonth()
        val start = "${first}T"
        val end = "${last}~"
        val occupied = HashSet<Pair<String, String>>()
        val results = ArrayList<CalendarOccurrence>()
        rawQuery(
            """$ITEM_SELECT WHERE o.superseded_at_ms IS NULL AND (t.lifecycle='ACTIVE' OR $IN_HISTORY)
               AND ((o.effective_local_datetime>=? AND o.effective_local_datetime<?)
                 OR (o.nominal_local_datetime>=? AND o.nominal_local_datetime<?))""",
            arrayOf(start, end, start, end),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val item = cursor.item()
                occupied.add(item.taskId to item.nominalLocal.take(10))
                if (item.local >= start && item.local < end) {
                    results.add(CalendarOccurrence(item.taskId, item.segmentId, item.id, item.title, item.mode,
                        item.status, item.local, item.nominalLocal, item.overrideKind, item.taskEnabled, item.taskLifecycle, item.frequency))
                }
            }
        }
        rawQuery(
            """SELECT t.id,t.title,COALESCE(s.delivery_mode,t.mode),s.id,s.anchor_local_date,s.local_time,
               s.rule_json,s.effective_from_local_date,s.effective_until_exclusive_local_date
               FROM task_rule_segments s JOIN tasks t ON t.id=s.task_id
               WHERE t.lifecycle='ACTIVE' AND t.enabled=1 AND s.retired_at_ms IS NULL
                 AND s.effective_from_local_date<=?
                 AND (s.effective_until_exclusive_local_date IS NULL OR s.effective_until_exclusive_local_date>?)""",
            arrayOf(last.toString(), first.toString()),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                val taskId = cursor.getString(0)
                val segment = cursor.segment(3, 4)
                val rule = RuleSpec.parse(segment.recurrence)
                val from = maxOf(first, firstFutureDay(segment.time, now, zone))
                val until = minOf(segment.until ?: last.plusDays(1), last.plusDays(1))
                val dates = RuleEngine.dates(segment.anchor, rule, 31, from, segment.from, until)
                for (date in dates) {
                    if (!occupied.add(taskId to date.toString())) continue
                    val local = date.atTime(segment.time).format(LOCAL_TIMESTAMP)
                    results.add(CalendarOccurrence(taskId, segment.id, null, cursor.getString(1), cursor.getString(2),
                        "PENDING", local, local, null, true, "ACTIVE", rule.frequency.name))
                }
            }
        }
        results.sortedWith(compareBy({ it.local }, { it.title }, { it.taskId }, { it.occurrenceId.orEmpty() }))
    }

    fun materializeCalendarOccurrence(taskId: String, segmentId: String, date: LocalDate, now: Long, zone: ZoneId): String = write.transaction {
        findItemOnDate(taskId, date)?.takeIf { it.taskLifecycle == "ACTIVE" || it.inHistory }?.let { return@transaction it.id }
        rawQuery(
            """SELECT t.title,s.id,s.anchor_local_date,s.local_time,s.rule_json,s.effective_from_local_date,
               s.effective_until_exclusive_local_date FROM task_rule_segments s JOIN tasks t ON t.id=s.task_id
               WHERE t.id=? AND s.id=? AND t.lifecycle='ACTIVE' AND t.enabled=1 AND s.retired_at_ms IS NULL""",
            arrayOf(taskId, segmentId),
        ).use { cursor ->
            if (!cursor.moveToFirst()) throw TaskRevisionConflict()
            val segment = cursor.segment(1, 2)
            val rule = RuleSpec.parse(segment.recurrence)
            val local = date.atTime(segment.time)
            if (resolveLocal(local, zone) <= now ||
                RuleEngine.dates(segment.anchor, rule, 1, date, segment.from, segment.until).firstOrNull() != date
            ) throw TaskRevisionConflict()
            insertInitial(taskId, segmentId, cursor.getString(0), rule.frequency, local, now, zone)
        }
        invalidateWake(now)
        checkNotNull(findItemOnDate(taskId, date)).id
    }

    fun item(id: String): ReminderItem? = read.findItem(id)?.takeIf { it.taskLifecycle != "DELETED" || it.inHistory }

    fun tasks(): List<StoredTask> = read.rawQuery(
        "$TASK_SELECT ORDER BY t.updated_at_ms DESC, t.id", null,
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.task()) } }

    fun task(id: String): StoredTask? = read.findTask(id)

    fun labels(): Map<String, List<TaskLabel>> = write.transaction {
        LabelKind.entries.associate { kind ->
            val order = if (kind == LabelKind.CATEGORY) "sort_order,name,id" else "name,id"
            val labels = rawQuery("SELECT id,name FROM ${kind.table} ORDER BY $order", null).use { cursor ->
                buildList { while (cursor.moveToNext()) add(TaskLabel(cursor.getString(0), cursor.getString(1))) }
            }
            kind.table to labels
        }
    }

    fun saveLabel(kind: LabelKind, id: String?, name: String, now: Long): String = write.transaction {
        val label = name.trim()
        require(label.codePointCount(0, label.length) in 1..40 && '\u0000' !in label) { "名称须为 1–40 个字符" }
        val labelId = id ?: uuid()
        val duplicate = rawQuery(
            "SELECT 1 FROM ${kind.table} WHERE name=? AND id<>?",
            arrayOf(label, labelId),
        ).use { it.moveToFirst() }
        require(!duplicate) { "已存在同名项目" }
        if (id == null) {
            execSQL("INSERT INTO ${kind.table}(id,name,created_at_ms,updated_at_ms) VALUES(?,?,?,?)", arrayOf(labelId, label, now, now))
        } else {
            require(hasLabel(kind, id)) { "项目已删除，请重新选择" }
            execSQL("UPDATE ${kind.table} SET name=?,updated_at_ms=? WHERE id=?", arrayOf(label, now, id))
        }
        labelId
    }

    fun deleteLabel(kind: LabelKind, id: String, now: Long) = write.transaction {
        val linked = when (kind) {
            LabelKind.CATEGORY -> "category_id=?"
            LabelKind.TAG -> "id IN (SELECT task_id FROM task_tags WHERE tag_id=?)"
        }
        execSQL("UPDATE tasks SET revision=revision+1,updated_at_ms=? WHERE $linked", arrayOf(now, id))
        execSQL("DELETE FROM ${kind.table} WHERE id=?", arrayOf(id))
    }

    private fun SQLiteDatabase.validateLabels(task: NewTask) {
        require(task.categoryId == null || hasLabel(LabelKind.CATEGORY, task.categoryId)) { "分类已删除，请重新选择" }
        require(task.tagIds.all { hasLabel(LabelKind.TAG, it) }) { "标签已删除，请重新选择" }
    }

    private fun SQLiteDatabase.hasLabel(kind: LabelKind, id: String) =
        rawQuery("SELECT 1 FROM ${kind.table} WHERE id=?", arrayOf(id)).use { it.moveToFirst() }

    private fun SQLiteDatabase.setTaskTags(taskId: String, tags: List<String>) {
        execSQL("DELETE FROM task_tags WHERE task_id=?", arrayOf(taskId))
        for (tag in tags) execSQL("INSERT INTO task_tags(task_id,tag_id) VALUES(?,?)", arrayOf(taskId, tag))
    }

    fun taskDetails(id: String): TaskDetails? = write.transaction {
        val task = findTask(id) ?: return@transaction null
        val occurrences = rawQuery(
            """$ITEM_SELECT WHERE o.task_id=? AND o.superseded_at_ms IS NULL AND (t.lifecycle != 'DELETED' OR $IN_HISTORY)
               ORDER BY o.effective_due_at_ms, o.id""",
            arrayOf(id),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.item()) } }
        TaskDetails(task, occurrences)
    }

    fun segment(id: String): StoredSegment? = read.rawQuery(
        """SELECT id,anchor_local_date,local_time,rule_json,effective_from_local_date,effective_until_exclusive_local_date
           FROM task_rule_segments WHERE id=?""",
        arrayOf(id),
    ).use { if (it.moveToFirst()) it.segment(0, 1) else null }

    fun previewEdit(id: String, request: PlanEdit, expected: Long, now: Long, zone: ZoneId): PlanEditPreview = write.transaction {
        prepareEdit(id, request, expected, now, zone).preview
    }

    fun editTask(id: String, request: PlanEdit, token: String, commandId: String, expected: Long, now: Long, zone: ZoneId): Long = write.transaction {
        priorTaskCommand(commandId, "EDIT", id)?.let { return@transaction it }
        val task = findTask(id) ?: throw TaskRevisionConflict()
        val (preview, affected) = prepareEdit(id, request, expected, now, zone)
        if (preview.token != token) throw TaskRevisionConflict()
        val draft = request.input
        val revision = expected + 1
        execSQL(
            "UPDATE tasks SET title=?,note=?,mode=?,priority=?,alert_settings_json=?,updated_at_ms=?,revision=?,category_id=? WHERE id=?",
            arrayOf<Any?>(draft.title, draft.note, draft.mode, draft.priority, draft.settings.toString(), now, revision, draft.categoryId, id),
        )
        if (draft.tagIds != task.tagIds) setTaskTags(id, draft.tagIds)
        if (preview.rebuild) {
            for (occurrence in affected) {
                stopOccurrenceAlerts(occurrence.id, now)
                execSQL(
                    """UPDATE occurrences SET superseded_at_ms=?,updated_at_ms=?,next_alert_at_ms=NULL,
                       next_attempt_kind=NULL,revision=revision+1 WHERE id=?""",
                    arrayOf<Any?>(now, now, occurrence.id),
                )
            }
            closeEmptySessions(now)
            val boundary = preview.boundary.toString()
            execSQL(
                """UPDATE task_rule_segments SET retired_at_ms=?,updated_at_ms=?
                   WHERE task_id=? AND retired_at_ms IS NULL AND effective_from_local_date>=?""",
                arrayOf<Any?>(now, now, id, boundary),
            )
            execSQL(
                """UPDATE task_rule_segments SET effective_until_exclusive_local_date=?,updated_at_ms=?
                   WHERE task_id=? AND retired_at_ms IS NULL AND effective_from_local_date<?
                   AND (effective_until_exclusive_local_date IS NULL OR effective_until_exclusive_local_date>?)""",
                arrayOf<Any?>(boundary, now, id, boundary, boundary),
            )
            val segmentId = uuid()
            insertSegment(id, segmentId, draft, preview.boundary, now)
            preview.dates.firstOrNull()?.let {
                val frequency = Frequency.valueOf(draft.recurrence.getString("frequency"))
                insertInitial(id, segmentId, draft.title, frequency, it.local, now, zone)
            }
        } else if (preview.policyChanged) {
            execSQL(
                "UPDATE task_rule_segments SET alert_settings_snapshot=?,updated_at_ms=? WHERE id=?",
                arrayOf<Any?>(draft.settings.toString(), now, task.segment.id),
            )
            val defaults = loadAlertDefaults().policy
            replanRetries(now, zone, defaults, defaults, task.segment.id, task.settings)
        }
        recordCommand(commandId, "EDIT", id, now, revision)
        invalidateWake(now)
        revision
    }

    private fun SQLiteDatabase.prepareEdit(id: String, request: PlanEdit, expected: Long, now: Long, zone: ZoneId): EditPreparation {
        val task = findTask(id) ?: throw TaskRevisionConflict()
        if (task.revision != expected) throw TaskRevisionConflict()
        require(task.lifecycle == "ACTIVE") { "该计划已归档" }
        val draft = request.input
        validateLabels(draft)
        val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
        val selected = request.fromOccurrenceId?.let {
            findItem(it)?.takeIf { item -> item.taskId == id } ?: throw TaskRevisionConflict()
        }
        if (selected != null) {
            require(draft.title == task.title && draft.note == task.note && draft.mode == task.mode && draft.priority == task.priority &&
                draft.categoryId == task.categoryId && draft.tagIds == task.tagIds && draft.settings.toString() == task.settings.toString()) {
                "本期及以后只编辑周期与时间，任务资料可在所有期次内修改"
            }
        }
        val policyChanged = draft.settings.toString() != task.settings.toString()
        val rebuild = selected != null || request.includeExisting || draft.date != task.segment.anchor || draft.time != task.segment.time ||
            RuleSpec.parse(draft.recurrence) != RuleSpec.parse(task.segment.recurrence) || draft.mode != task.mode
        val boundary = selected?.let { LocalDateTime.parse(it.nominalLocal).toLocalDate() }
            ?: if (request.includeExisting) minOf(today, draft.date, earliestSegment(id)) else today
        if (!rebuild) return EditPreparation(PlanEditPreview(editToken(expected, boundary, zone, request, emptyList(), emptyList()), boundary, false, policyChanged, 0, emptyList()), emptyList())

        val rule = RuleSpec.parse(draft.recurrence)
        require(rule.frequency != Frequency.ONCE || resolveLocal(draft.date.atTime(draft.time), zone) > now) { "选择未来的提醒时间" }
        val affected = rawQuery(
            """SELECT id,revision FROM occurrences WHERE task_id=? AND superseded_at_ms IS NULL
               AND status IN ('PENDING','SNOOZED') AND (?='1' OR effective_due_at_ms>?)
               AND (?='' OR nominal_local_datetime>=?) ORDER BY id""",
            arrayOf(id, if (request.includeExisting) "1" else "0", now.toString(), selected?.id.orEmpty(), boundary.toString()),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(AffectedOccurrence(cursor.getString(0), cursor.getLong(1))) } }
        val replaced = affected.mapTo(HashSet()) { it.id }
        val from = maxOf(boundary, firstFutureDay(draft.time, now, zone))
        val preserved = rawQuery(
            """SELECT id,substr(nominal_local_datetime,1,10) FROM occurrences
               WHERE task_id=? AND superseded_at_ms IS NULL AND nominal_local_datetime>=?""",
            arrayOf(id, from.toString()),
        ).use { cursor -> buildSet { while (cursor.moveToNext()) if (cursor.getString(0) !in replaced) add(cursor.getString(1)) } }
        val dates = ruleDates(draft.date, rule, from, boundary, null)
            .filter { it.toString() !in preserved }
            .take(10)
            .map { val local = it.atTime(draft.time); EditDate(local, resolveLocal(local, zone)) }
            .toList()
        val token = editToken(expected, boundary, zone, request, affected, dates)
        return EditPreparation(PlanEditPreview(token, boundary, true, policyChanged, affected.size, dates), affected)
    }

    fun alertDefaults(): AlertDefaults = read.loadAlertDefaults()

    fun themeMode(): String = read.readSetting("appearance.theme")?.optString("mode", "SYSTEM") ?: "SYSTEM"

    fun createDraft(): CreateDraft = read.loadCreateDraft()

    fun saveCreateDraft(revision: Long, body: String?, now: Long): Long = write.transaction {
        if (body != null) {
            require(body.toByteArray(Charsets.UTF_8).size <= 48 * 1024) { "草稿超过 48 KB，请缩短输入内容" }
            val envelope = JSONObject(body)
            require(envelope.optInt("version") == 1 && envelope.optJSONObject("values") != null) { "草稿格式无效" }
        }
        if (loadCreateDraft().revision != revision) throw CreateDraftConflict()
        (revision + 1).also { storeCreateDraft(it, body, now) }
    }

    private fun SQLiteDatabase.loadCreateDraft(): CreateDraft {
        val stored = readSetting(CREATE_DRAFT_KEY) ?: return CreateDraft(0, null)
        return CreateDraft(stored.getLong("revision"), if (stored.isNull("body")) null else stored.getString("body"))
    }

    private fun SQLiteDatabase.storeCreateDraft(revision: Long, body: String?, now: Long) {
        storeSetting(CREATE_DRAFT_KEY, JSONObject().put("revision", revision).put("body", body ?: JSONObject.NULL), now)
    }

    fun saveThemeMode(mode: String, now: Long) {
        require(mode in setOf("SYSTEM", "LIGHT", "DARK")) { "主题无效" }
        write.storeSetting("appearance.theme", JSONObject().put("mode", mode), now)
    }

    fun updateAlertDefaults(settings: JSONObject, commandId: String, expected: Long, now: Long, zone: ZoneId): Long = write.transaction {
        priorTaskCommand(commandId, "ALERT_DEFAULTS", DEFAULTS_KEY)?.let { return@transaction it }
        val previous = loadAlertDefaults()
        if (previous.revision != expected) throw TaskRevisionConflict()
        val revision = expected + 1
        val updated = AlertPolicy.resolve(settings).asJson()
        storeSetting(DEFAULTS_KEY, JSONObject().put("revision", revision).put("policy", updated), now)
        replanRetries(now, zone, previous.policy, updated)
        recordCommand(commandId, "ALERT_DEFAULTS", DEFAULTS_KEY, now, revision)
        invalidateWake(now)
        revision
    }

    fun deviceTone(id: String): JSONObject? = read.readSetting("ringtone.device.$id")

    fun rememberDeviceTone(id: String, uri: String, label: String, now: Long) = write.storeSetting(
        "ringtone.device.$id", JSONObject().put("uri", uri).put("label", label), now,
    )

    fun latestAudioStatus(): JSONObject? = read.readSetting("runtime.alarmAudio")

    fun recordAudioStatus(sessionId: String, code: String?, now: Long) = write.storeSetting(
        "runtime.alarmAudio", JSONObject().put("sessionId", sessionId).put("code", code ?: JSONObject.NULL).put("atMs", now), now,
    )

    private fun SQLiteDatabase.readSetting(key: String): JSONObject? = rawQuery(
        "SELECT value_json FROM app_settings WHERE key=?", arrayOf(key),
    ).use { if (it.moveToFirst()) JSONObject(it.getString(0)) else null }

    private fun SQLiteDatabase.storeSetting(key: String, value: JSONObject, now: Long) {
        execSQL("INSERT OR REPLACE INTO app_settings(key,value_json,updated_at_ms) VALUES(?,?,?)", arrayOf<Any?>(key, value.toString(), now))
    }

    private fun SQLiteDatabase.loadAlertDefaults(): AlertDefaults {
        val stored = readSetting(DEFAULTS_KEY)
        return AlertDefaults(stored?.getLong("revision") ?: 0, stored?.getJSONObject("policy") ?: AlertPolicy.resolve(JSONObject()).asJson())
    }

    private fun SQLiteDatabase.replanRetries(
        now: Long, zone: ZoneId, beforeDefaults: JSONObject, afterDefaults: JSONObject,
        segmentId: String? = null, beforeOverrides: JSONObject? = null,
    ) {
        val rows = rawQuery(
            """$ITEM_SELECT WHERE o.superseded_at_ms IS NULL AND t.lifecycle='ACTIVE' AND t.enabled=1
               AND o.status='PENDING' AND o.last_attempt_at_ms IS NOT NULL
               AND (o.next_attempt_kind IN ('AUTO_RETRY','NOTIFICATION_RETRY') OR o.next_attempt_kind IS NULL)
               AND (?='' OR o.rule_segment_id=?)""",
            arrayOf(segmentId.orEmpty(), segmentId.orEmpty()),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.item()) } }
        for (item in rows) {
            val before = AlertPolicy.resolve(beforeDefaults, beforeOverrides ?: item.settings).retryFor(item.mode)
            val after = AlertPolicy.resolve(afterDefaults, item.settings).retryFor(item.mode)
            if (before == after || (item.kind == null && before != null)) continue
            writeRetry(item, after?.afterAttempt(requireNotNull(item.lastAttemptAt), now, zone))
        }
    }

    private fun SQLiteDatabase.writeRetry(item: ReminderItem, next: Long?) {
        execSQL(
            "UPDATE occurrences SET next_alert_at_ms=?,next_attempt_kind=? WHERE id=?",
            arrayOf<Any?>(next, next?.let { retryKind(item.mode) }, item.id),
        )
    }

    private fun SQLiteDatabase.earliestSegment(id: String): LocalDate = rawQuery(
        "SELECT MIN(effective_from_local_date) FROM task_rule_segments WHERE task_id=? AND retired_at_ms IS NULL",
        arrayOf(id),
    ).use { check(it.moveToFirst()); LocalDate.parse(it.getString(0)) }

    private fun editToken(revision: Long, boundary: LocalDate, zone: ZoneId, request: PlanEdit, affected: List<AffectedOccurrence>, dates: List<EditDate>): String {
        val draft = request.input
        val canonical = JSONArray().put(revision).put(boundary.toString()).put(zone.id).put(request.fromOccurrenceId)
            .put(request.includeExisting).put(draft.title).put(draft.note).put(draft.mode).put(draft.priority)
            .put(draft.categoryId).put(JSONArray(draft.tagIds))
            .put(draft.date.toString()).put(draft.time.toString()).put(draft.recurrence).put(draft.settings)
            .put(JSONArray(affected.map { "${it.id}:${it.revision}" })).put(JSONArray(dates.map { it.utcMs }))
        return MessageDigest.getInstance("SHA-256").digest(canonical.toString().toByteArray()).joinToString("") { "%02x".format(it) }
    }

    fun changeTaskState(id: String, command: TaskCommand, commandId: String, expected: Long, now: Long, zone: ZoneId): Long = write.transaction {
        priorTaskCommand(commandId, command.name, id)?.let { return@transaction it }
        val task = findTask(id) ?: throw TaskRevisionConflict()
        if (task.revision != expected) throw TaskRevisionConflict()
        val nextRevision = expected + 1
        when (command) {
            TaskCommand.PAUSE, TaskCommand.RESUME -> {
                require(task.lifecycle == "ACTIVE") { "只有活动计划可以暂停或恢复" }
                val enable = command == TaskCommand.RESUME
                require(task.enabled != enable) { "该计划已经是所选状态" }
                execSQL(
                    "UPDATE tasks SET enabled=?,updated_at_ms=?,revision=? WHERE id=?",
                    arrayOf<Any?>(if (enable) 1 else 0, now, nextRevision, id),
                )
                if (enable) restoreTaskPlan(task, now, zone) else stopTaskAlerts(id, now)
            }
            TaskCommand.TERMINATE, TaskCommand.DELETE -> {
                val terminate = command == TaskCommand.TERMINATE
                require(task.lifecycle != "DELETED" && (!terminate || task.lifecycle == "ACTIVE")) { "该计划无法执行此操作" }
                stopTaskAlerts(id, now)
                execSQL(
                    """UPDATE tasks SET lifecycle=?,enabled=0,updated_at_ms=?,revision=?,
                       terminated_at_ms=COALESCE(?,terminated_at_ms),deleted_at_ms=? WHERE id=?""",
                    arrayOf<Any?>(if (terminate) "TERMINATED" else "DELETED", now, nextRevision, now.takeIf { terminate }, now.takeUnless { terminate }, id),
                )
                execSQL("UPDATE occurrences SET next_alert_at_ms=NULL,next_attempt_kind=NULL WHERE task_id=? AND next_alert_at_ms IS NOT NULL", arrayOf(id))
            }
            TaskCommand.PURGE -> {
                require(task.lifecycle == "DELETED") { "请先删除任务，再从历史中永久删除" }
                stopTaskAlerts(id, now)
                execSQL("DELETE FROM tasks WHERE id=?", arrayOf(id))
            }
        }
        recordCommand(commandId, command.name, id, now, nextRevision)
        invalidateWake(now)
        nextRevision
    }

    fun moveTaskCategory(id: String, categoryId: String?, commandId: String, expected: Long, now: Long): Long = write.transaction {
        priorTaskCommand(commandId, "MOVE_CATEGORY", id)?.let { return@transaction it }
        val task = findTask(id) ?: throw TaskRevisionConflict()
        if (task.revision != expected) throw TaskRevisionConflict()
        require(task.lifecycle != "DELETED") { "已删除计划无法更改分类" }
        require(categoryId == null || hasLabel(LabelKind.CATEGORY, categoryId)) { "分类已删除，请重新选择" }
        require(categoryId != task.categoryId) { "计划已在所选分类中" }
        val revision = expected + 1
        execSQL("UPDATE tasks SET category_id=?,updated_at_ms=?,revision=? WHERE id=?", arrayOf(categoryId, now, revision, id))
        recordCommand(commandId, "MOVE_CATEGORY", id, now, revision)
        revision
    }

    fun completeDueOccurrences(id: String, cutoff: Long, commandId: String, expected: Long, now: Long, zone: ZoneId): Int = write.transaction {
        priorTaskResult(commandId, "COMPLETE_DUE", id)?.let { return@transaction it.getInt("count") }
        val task = findTask(id) ?: throw TaskRevisionConflict()
        if (task.revision != expected) throw TaskRevisionConflict()
        require(task.lifecycle == "ACTIVE") { "只有活动计划可以标记已到期期次" }
        require(cutoff <= now) { "系统时间已更改，请重新选择" }
        val items = rawQuery(
            """SELECT id,revision FROM occurrences WHERE task_id=? AND superseded_at_ms IS NULL
               AND effective_due_at_ms<=? AND status IN ('PENDING','SNOOZED','MISSED') ORDER BY effective_due_at_ms,id""",
            arrayOf(id, cutoff.toString()),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(AffectedOccurrence(cursor.getString(0), cursor.getLong(1))) } }
        for (item in items) check(mutate(item.id, uuid(), now, expectedRevision = item.revision, zone = zone))
        recordCommand(commandId, "COMPLETE_DUE", id, now, count = items.size)
        items.size
    }

    fun pendingNotificationCancellations(): List<String> = read.rawQuery(
        "SELECT occurrence_id FROM notification_cancellations", null,
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.getString(0)) } }

    fun acknowledgeNotificationCancellation(id: String) {
        write.execSQL("DELETE FROM notification_cancellations WHERE occurrence_id=?", arrayOf(id))
    }

    fun mutate(
        id: String,
        commandId: String,
        now: Long,
        snoozeUntil: Long? = null,
        expectedRevision: Long? = null,
        zone: ZoneId = ZoneId.systemDefault(),
    ): Boolean = write.transaction {
        val command = if (snoozeUntil == null) "COMPLETE" else "SNOOZE"
        priorCommand(commandId, command)?.let {
            require(it == id) { "操作编号已被使用" }
            return@transaction false
        }
        val item = findItem(id) ?: return@transaction false
        if (item.taskLifecycle != "ACTIVE" || (!item.taskEnabled && snoozeUntil != null)) return@transaction false
        if (item.status == "COMPLETED" || item.status == "SKIPPED") return@transaction false
        if (expectedRevision != null && expectedRevision != item.revision) return@transaction false
        require(snoozeUntil == null || snoozeUntil > now) { "选择未来的提醒时间" }
        execSQL(
            """UPDATE occurrences SET status=?, next_alert_at_ms=?, next_attempt_kind=?, completed_at_ms=?, title_snapshot=?,
               updated_at_ms=?, revision=revision+1 WHERE id=?""",
            arrayOf(if (snoozeUntil == null) "COMPLETED" else "SNOOZED", snoozeUntil,
                snoozeUntil?.let { "MANUAL_SNOOZE" }, if (snoozeUntil == null) now else null, item.title, now, id),
        )
        stopRingingItem(id, now)
        if (item.kind == "INITIAL") advance(id, now, zone)
        recordCommand(commandId, command, id, now)
        invalidateWake(now)
        true
    }

    fun override(id: String, operation: OccurrenceOverride, commandId: String, revision: Long, now: Long, zone: ZoneId): Boolean = write.transaction {
        val command = when (operation) {
            is OccurrenceOverride.Move -> "MOVE"
            is OccurrenceOverride.Skip -> "SKIP"
            is OccurrenceOverride.Undo -> "UNDO_OVERRIDE"
        }
        priorCommand(commandId, command)?.let {
            require(it == id) { "操作编号已被使用" }
            return@transaction false
        }
        val item = findItem(id) ?: return@transaction false
        if (item.taskLifecycle != "ACTIVE" || !item.taskEnabled) return@transaction false
        if (item.revision != revision || item.status == "COMPLETED") return@transaction false
        if (item.status == "SKIPPED" && operation !is OccurrenceOverride.Undo) return@transaction false
        if (item.overrideKind == null && operation is OccurrenceOverride.Undo) return@transaction false
        val nominal = rawQuery("SELECT nominal_local_datetime FROM occurrences WHERE id=?", arrayOf(id)).use {
            check(it.moveToFirst())
            LocalDateTime.parse(it.getString(0))
        }
        val local = if (operation is OccurrenceOverride.Move) operation.effective else nominal
        val effectiveAt = resolveLocal(local, zone)
        if (operation is OccurrenceOverride.Move) require(effectiveAt > now) { "请将本期改到未来时间" }
        val skip = operation is OccurrenceOverride.Skip
        val force = operation is OccurrenceOverride.Undo && operation.alertNow
        val next = when {
            skip -> null
            effectiveAt > now -> effectiveAt
            force -> now
            else -> null
        }
        val status = when {
            skip -> "SKIPPED"
            next != null -> "PENDING"
            else -> "MISSED"
        }
        val localText = local.format(LOCAL_TIMESTAMP)
        execSQL(
            """UPDATE occurrences SET effective_local_datetime=?,effective_due_at_ms=?,status=?,next_alert_at_ms=?,
               next_attempt_kind=?,skipped_at_ms=?,title_snapshot=?,updated_at_ms=?,revision=revision+1 WHERE id=?""",
            arrayOf<Any?>(localText, effectiveAt, status, next, next?.let { if (force && effectiveAt <= now) "MANUAL_SNOOZE" else "INITIAL" }, if (skip) now else null, item.title, now, id),
        )
        if (operation is OccurrenceOverride.Undo) {
            execSQL("DELETE FROM occurrence_overrides WHERE EXISTS (SELECT 1 FROM occurrences o WHERE o.id=? AND o.task_id=occurrence_overrides.task_id AND o.rule_segment_id=occurrence_overrides.rule_segment_id AND o.cycle_key=occurrence_overrides.cycle_key)", arrayOf(id))
        } else {
            val value = if (operation is OccurrenceOverride.Move) localText else null
            val reason = if (operation is OccurrenceOverride.Skip) operation.reason else ""
            execSQL(
                """INSERT OR IGNORE INTO occurrence_overrides(id,task_id,rule_segment_id,cycle_key,kind,
                   override_local_datetime,reason,created_at_ms,updated_at_ms)
                   SELECT ?,task_id,rule_segment_id,cycle_key,?,?,?,?,? FROM occurrences WHERE id=?""",
                arrayOf<Any?>(uuid(), command, value, reason, now, now, id),
            )
            execSQL(
                """UPDATE occurrence_overrides SET kind=?,override_local_datetime=?,reason=?,updated_at_ms=?
                   WHERE EXISTS (SELECT 1 FROM occurrences o WHERE o.id=? AND o.task_id=occurrence_overrides.task_id AND o.rule_segment_id=occurrence_overrides.rule_segment_id AND o.cycle_key=occurrence_overrides.cycle_key)""",
                arrayOf<Any?>(command, value, reason, now, id),
            )
        }
        stopRingingItem(id, now)
        if (item.kind == "INITIAL") advance(id, now, zone)
        recordCommand(commandId, command, id, now)
        invalidateWake(now)
        true
    }

    private fun SQLiteDatabase.stopRingingItem(id: String, now: Long) {
        stopOccurrenceAlerts(id, now)
        closeEmptySessions(now)
    }

    private fun SQLiteDatabase.stopOccurrenceAlerts(id: String, now: Long) {
        execSQL("INSERT OR IGNORE INTO notification_cancellations(occurrence_id) VALUES(?)", arrayOf(id))
        execSQL("UPDATE ring_session_items SET handled_at_ms=? WHERE occurrence_id=? AND handled_at_ms IS NULL", arrayOf<Any?>(now, id))
        execSQL(
            "UPDATE alert_attempts SET state='STOPPED', finished_at_ms=? WHERE occurrence_id=? AND state='FIRED' AND finished_at_ms IS NULL",
            arrayOf<Any?>(now, id),
        )
    }

    private fun SQLiteDatabase.stopTaskAlerts(id: String, now: Long) {
        execSQL(
            "INSERT OR IGNORE INTO notification_cancellations(occurrence_id) SELECT id FROM occurrences WHERE task_id=?",
            arrayOf(id),
        )
        execSQL(
            """UPDATE ring_session_items SET handled_at_ms=? WHERE handled_at_ms IS NULL
               AND occurrence_id IN (SELECT id FROM occurrences WHERE task_id=?)""",
            arrayOf<Any?>(now, id),
        )
        execSQL(
            """UPDATE alert_attempts SET state='STOPPED',finished_at_ms=? WHERE state='FIRED' AND finished_at_ms IS NULL
               AND occurrence_id IN (SELECT id FROM occurrences WHERE task_id=?)""",
            arrayOf<Any?>(now, id),
        )
        execSQL(
            "UPDATE occurrences SET revision=revision+1 WHERE task_id=? AND status IN ('PENDING','SNOOZED','MISSED')",
            arrayOf(id),
        )
        closeEmptySessions(now)
    }

    fun wake(): Wake {
        val generation = read.rawQuery("SELECT schedule_generation FROM scheduled_wake WHERE id=1", null).use {
            check(it.moveToFirst())
            it.getLong(0)
        }
        return read.rawQuery(
            """SELECT o.next_alert_at_ms,COALESCE(s.delivery_mode,t.mode)
               FROM occurrences o JOIN tasks t ON t.id=o.task_id JOIN task_rule_segments s ON s.id=o.rule_segment_id
               WHERE o.superseded_at_ms IS NULL AND o.next_alert_at_ms IS NOT NULL AND o.status IN ('PENDING','SNOOZED')
               AND t.enabled=1 AND t.lifecycle='ACTIVE'
               ORDER BY o.next_alert_at_ms, CASE COALESCE(s.delivery_mode,t.mode) WHEN 'ALARM' THEN 0 ELSE 1 END LIMIT 1""",
            null,
        ).use { if (it.moveToFirst()) Wake(generation, it.getLong(0), it.getString(1)) else Wake(generation, null, null) }
    }

    fun recordWake(wake: Wake, state: String, error: String?, now: Long, reason: String = "RECONCILE") = write.transaction {
        val code = error?.takeIf { it in DIAGNOSTIC_CODES }
        val result = when (state) { "ERROR", "DEGRADED" -> state; else -> "OK" }
        val detail = if (state == "NOT_SCHEDULED") "NO_PENDING" else code
        val added = compileStatement(
            """INSERT INTO reconciliation_log(id,reason,created_at_ms,result,detail_code)
               SELECT ?,?,?,?,? FROM scheduled_wake WHERE id=1 AND schedule_generation=?
               AND (schedule_state<>? OR error_code IS NOT ? OR due_at_ms IS NOT ?
                    OR (needs_reconcile=1 AND schedule_state<>'ERROR'))""",
        ).use { statement ->
            statement.bindString(1, uuid())
            statement.bindString(2, reason.takeIf { it in DIAGNOSTIC_REASONS } ?: "RECONCILE")
            statement.bindLong(3, now)
            statement.bindString(4, result)
            if (detail == null) statement.bindNull(5) else statement.bindString(5, detail)
            statement.bindLong(6, wake.generation)
            statement.bindString(7, state)
            if (code == null) statement.bindNull(8) else statement.bindString(8, code)
            if (wake.due == null) statement.bindNull(9) else statement.bindLong(9, wake.due)
            statement.executeInsert() != -1L
        }
        execSQL(
            """UPDATE scheduled_wake SET due_at_ms=?, needs_reconcile=?, schedule_state=?, error_code=?,
               updated_at_ms=? WHERE id=1 AND schedule_generation=?""",
            arrayOf(wake.due, if (state == "ERROR") 1 else 0, state, code, now, wake.generation),
        )
        if (added) execSQL(
            """DELETE FROM reconciliation_log WHERE rowid IN (
               SELECT rowid FROM reconciliation_log ORDER BY created_at_ms DESC,rowid DESC LIMIT -1 OFFSET 100)""",
        )
    }

    fun diagnostics(): Map<String, Any?> = write.transaction {
        val lastScheduled = rawQuery(
            """SELECT created_at_ms FROM reconciliation_log
               WHERE result IN ('OK','DEGRADED') AND detail_code IS NOT 'NO_PENDING'
               ORDER BY created_at_ms DESC,rowid DESC LIMIT 1""", null,
        ).use { if (it.moveToFirst()) it.getLong(0) else null }
        val schedule = rawQuery(
            "SELECT schedule_state,needs_reconcile,due_at_ms IS NOT NULL,error_code,updated_at_ms FROM scheduled_wake WHERE id=1", null,
        ).use {
            check(it.moveToFirst())
            mapOf(
                "state" to it.getString(0), "needsReconcile" to (it.getInt(1) != 0),
                "hasPendingWake" to (it.getInt(2) != 0),
                "code" to it.getString(3)?.takeIf { code -> code in DIAGNOSTIC_CODES },
                "checkedAtMs" to it.getLong(4).takeIf { time -> time > 0 },
                "lastScheduledAtMs" to lastScheduled,
            )
        }
        val scheduling = rawQuery(
            """SELECT created_at_ms,reason,result,detail_code FROM reconciliation_log
               ORDER BY created_at_ms DESC,rowid DESC LIMIT 20""", null,
        ).use { cursor -> buildList {
            while (cursor.moveToNext()) add(mapOf(
                "atMs" to cursor.getLong(0),
                "reason" to (cursor.getString(1).takeIf { it in DIAGNOSTIC_REASONS } ?: "RECONCILE"),
                "result" to cursor.getString(2),
                "code" to cursor.getString(3)?.takeIf { it in DIAGNOSTIC_CODES },
            ))
        } }
        val delivery = rawQuery(
            """SELECT finished_at_ms,error_code FROM alert_attempts WHERE state='FAILED' AND finished_at_ms IS NOT NULL
               ORDER BY finished_at_ms DESC,rowid DESC LIMIT 20""", null,
        ).use { cursor -> buildList {
            while (cursor.moveToNext()) add(mapOf(
                "atMs" to cursor.getLong(0),
                "code" to cursor.getString(1)?.takeIf { it in DIAGNOSTIC_CODES },
            ))
        } }
        mapOf("schedule" to schedule, "scheduling" to scheduling, "delivery" to delivery)
    }

    fun claimDue(generation: Long, now: Long, zone: ZoneId): AlertBatch = write.transaction {
        val current = rawQuery("SELECT schedule_generation FROM scheduled_wake WHERE id=1", null).use {
            check(it.moveToFirst())
            it.getLong(0)
        }
        if (current != generation) return@transaction AlertBatch(emptyList(), null)
        val due = rawQuery(
            """$ITEM_SELECT WHERE o.next_alert_at_ms<=? AND o.status IN ('PENDING','SNOOZED')
               AND o.superseded_at_ms IS NULL AND t.enabled=1 AND t.lifecycle='ACTIVE' ORDER BY o.next_alert_at_ms,o.id""",
            arrayOf(now.toString()),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.item()) } }
        if (due.isEmpty()) return@transaction AlertBatch(emptyList(), null)
        closeEmptySessions(now)
        val defaults = loadAlertDefaults().policy
        val notifications = mutableListOf<ReminderItem>()
        var session: String? = null
        for (item in due) {
            val policy = AlertPolicy.resolve(defaults, item.settings)
            val retry = policy.retryFor(item.mode)
            if (item.kind in AUTO_KINDS) {
                if (retry == null) {
                    writeRetry(item, null)
                    continue
                }
                val earliest = if (item.mode == "ALARM") maxOf(now, activeRingDeadline(item.id) ?: now) else now
                val readyAt = policy.quiet.adjust(earliest, zone)
                if (readyAt > now) {
                    writeRetry(item, readyAt)
                    continue
                }
            }
            val stop = now + policy.durationSeconds * 1_000L
            val next = retry?.afterAttempt(now, if (item.mode == "ALARM") stop else now, zone)
            execSQL(
                """INSERT INTO alert_attempts(id,occurrence_id,attempt_key,kind,planned_at_ms,fired_at_ms,state,created_at_ms)
                   VALUES(?,?,?,?,?,?,'FIRED',?)""",
                arrayOf(uuid(), item.id, "${item.id}:${item.next}:$generation", item.kind, item.next, now, now),
            )
            execSQL(
                """UPDATE occurrences SET status='PENDING', next_alert_at_ms=?, next_attempt_kind=?,
                   delivery_count=delivery_count+1,last_attempt_at_ms=?,updated_at_ms=?,revision=revision+1 WHERE id=?""",
                arrayOf(next, next?.let { retryKind(item.mode) }, now, now, item.id),
            )
            if (item.kind == "INITIAL") advance(item.id, now, zone)
            if (item.mode == "NOTIFICATION") {
                notifications.add(item.copy(revision = item.revision + 1))
            } else {
                val active = session ?: activeSessionId() ?: uuid().also {
                    execSQL("INSERT INTO ring_sessions(id,started_at_ms,auto_stop_at_ms,state,created_at_ms) VALUES(?,?,?,'ACTIVE',?)", arrayOf(it, now, now, now))
                }
                session = active
                execSQL(
                    """INSERT OR REPLACE INTO ring_session_items(ring_session_id,occurrence_id,ring_until_at_ms)
                       VALUES(?,?,?)""",
                    arrayOf(active, item.id, stop),
                )
                execSQL("UPDATE ring_sessions SET auto_stop_at_ms=MAX(auto_stop_at_ms,?) WHERE id=?", arrayOf(stop, active))
            }
        }
        invalidateWake(now)
        AlertBatch(notifications, session)
    }

    fun session(now: Long): RingSession? = write.transaction {
        closeEmptySessions(now)
        val id = activeSessionId() ?: return@transaction null
        val defaults = loadAlertDefaults().policy
        val items = rawQuery(
            """SELECT $ITEM_COLUMNS,r.ring_until_at_ms $ITEM_FROM JOIN ring_session_items r ON r.occurrence_id=o.id
               WHERE r.ring_session_id=? AND r.handled_at_ms IS NULL AND r.ring_until_at_ms>? AND o.superseded_at_ms IS NULL
               ORDER BY r.ring_until_at_ms DESC, o.effective_due_at_ms, o.id""",
            arrayOf(id, now.toString()),
        ).use { cursor -> buildList {
            while (cursor.moveToNext()) {
                val item = cursor.item()
                add(RingItem(item.copy(settings = AlertPolicy.resolve(defaults, item.settings).asJson()), cursor.getLong(cursor.columnCount - 1)))
            }
        } }
        RingSession(id, items)
    }

    fun restore(now: Long, zone: ZoneId, afterBoot: Boolean, recalculateLocal: Boolean) = write.transaction {
        if (afterBoot || recalculateLocal) {
            execSQL("UPDATE ring_sessions SET state='INTERRUPTED', stopped_at_ms=? WHERE state='ACTIVE'", arrayOf(now))
        }
        if (recalculateLocal) {
            val future = rawQuery(
                """SELECT o.id, o.nominal_local_datetime, o.effective_local_datetime FROM occurrences o JOIN tasks t ON t.id=o.task_id
                   WHERE t.lifecycle='ACTIVE' AND t.enabled=1 AND o.status='PENDING' AND o.next_attempt_kind='INITIAL' AND o.effective_due_at_ms>=?""",
                arrayOf(now.toString()),
            ).use { cursor -> buildList { while (cursor.moveToNext()) add(Triple(cursor.getString(0), cursor.getString(1), cursor.getString(2))) } }
            for ((id, nominal, effective) in future) {
                val nominalAt = resolveLocal(LocalDateTime.parse(nominal), zone)
                val effectiveAt = resolveLocal(LocalDateTime.parse(effective), zone)
                execSQL(
                    """UPDATE occurrences SET nominal_due_at_ms=?,effective_due_at_ms=?,next_alert_at_ms=?,
                       status=?,next_attempt_kind=?,updated_at_ms=?,revision=revision+1 WHERE id=?""",
                    arrayOf(nominalAt, effectiveAt, effectiveAt.takeIf { it >= now },
                        if (effectiveAt < now) "MISSED" else "PENDING", if (effectiveAt < now) null else "INITIAL", now, id),
                )
                if (effectiveAt < now) advance(id, now, zone)
            }
        }
        if (afterBoot) {
            val elapsedInitial = rawQuery(
                """SELECT o.id FROM occurrences o JOIN tasks t ON t.id=o.task_id
                   WHERE t.lifecycle='ACTIVE' AND t.enabled=1 AND o.next_alert_at_ms<? AND o.next_attempt_kind='INITIAL'""", arrayOf(now.toString()),
            ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.getString(0)) } }
            execSQL(
                """UPDATE occurrences SET status='MISSED',next_alert_at_ms=NULL,next_attempt_kind=NULL,
                   updated_at_ms=?,revision=revision+1 WHERE next_alert_at_ms<? AND next_attempt_kind IN ('INITIAL','MANUAL_SNOOZE')
                   AND task_id IN (SELECT id FROM tasks WHERE lifecycle='ACTIVE' AND enabled=1)""",
                arrayOf(now, now),
            )
            for (id in elapsedInitial) advance(id, now, zone)
        }
        if (recalculateLocal || afterBoot) {
            refreshScheduledRetries(now, zone, afterBoot = afterBoot)
        }
        invalidateWake(now)
    }

    fun restoreImportedTasks(ids: List<String>, now: Long, zone: ZoneId) = write.transaction {
        for (id in ids) {
            val task = findTask(id) ?: error("导入的计划缺少有效规则")
            if (task.lifecycle != "ACTIVE" || !task.enabled) continue
            val initial = rawQuery(
                """SELECT id,nominal_local_datetime,effective_local_datetime FROM occurrences
                   WHERE task_id=? AND superseded_at_ms IS NULL AND status='PENDING' AND next_attempt_kind='INITIAL'""",
                arrayOf(id),
            ).use { cursor -> buildList { while (cursor.moveToNext()) add(Triple(cursor.getString(0), cursor.getString(1), cursor.getString(2))) } }
            for ((occurrenceId, nominal, effective) in initial) {
                val nominalAt = resolveLocal(LocalDateTime.parse(nominal), zone)
                val effectiveAt = resolveLocal(LocalDateTime.parse(effective), zone)
                val future = effectiveAt > now
                execSQL(
                    """UPDATE occurrences SET nominal_due_at_ms=?,effective_due_at_ms=?,next_alert_at_ms=?,next_attempt_kind=?,
                       status=?,updated_at_ms=CASE WHEN ?=0 THEN ? ELSE updated_at_ms END WHERE id=?""",
                    arrayOf(nominalAt, effectiveAt, effectiveAt.takeIf { future }, "INITIAL".takeIf { future },
                        if (future) "PENDING" else "MISSED", if (future) 1 else 0, now, occurrenceId),
                )
            }
            execSQL(
                """UPDATE occurrences SET status='MISSED',next_alert_at_ms=NULL,next_attempt_kind=NULL,updated_at_ms=?
                   WHERE task_id=? AND status='SNOOZED' AND next_alert_at_ms<=?""",
                arrayOf(now, id, now),
            )
            restoreTaskPlan(task, now, zone)
        }
        closeEmptySessions(now)
        invalidateWake(now)
    }

    fun ringingFailed(sessionId: String, now: Long, error: String) = write.transaction {
        execSQL("UPDATE ring_sessions SET state='INTERRUPTED',stopped_at_ms=? WHERE id=? AND state='ACTIVE'", arrayOf(now, sessionId))
        execSQL(
            """UPDATE alert_attempts SET state='FAILED',error_code=?,finished_at_ms=? WHERE fired_at_ms=?
               AND state='FIRED' AND occurrence_id IN (SELECT occurrence_id FROM ring_session_items WHERE ring_session_id=?)""",
            arrayOf(error, now, now, sessionId),
        )
    }

    fun notificationFailed(item: ReminderItem, now: Long, error: String) = write.transaction {
        execSQL(
            """UPDATE alert_attempts SET state='FAILED', error_code=?, finished_at_ms=?
               WHERE occurrence_id=? AND fired_at_ms=? AND state='FIRED'""",
            arrayOf(error, now, item.id, now),
        )
        if (item.next == null || item.settings.optBoolean("repeatNotification")) return@transaction
        execSQL("UPDATE occurrences SET status='MISSED',updated_at_ms=?,revision=revision+1 WHERE id=? AND revision=?", arrayOf(now, item.id, item.revision))
    }

    private fun SQLiteDatabase.insertInitial(taskId: String, segmentId: String, title: String, frequency: Frequency, local: LocalDateTime, now: Long, zone: ZoneId) {
        val localText = local.format(LOCAL_TIMESTAMP)
        val due = resolveLocal(local, zone)
        val cycle = cycleKey(frequency, local.toLocalDate())
        execSQL(
            """INSERT INTO occurrences(id,task_id,rule_segment_id,cycle_key,title_snapshot,
               nominal_local_datetime,effective_local_datetime,nominal_due_at_ms,effective_due_at_ms,
               next_alert_at_ms,next_attempt_kind,created_at_ms,updated_at_ms)
               SELECT ?,?,?,?,?,?,?,?,?,?,'INITIAL',?,? WHERE NOT EXISTS (
               SELECT 1 FROM occurrences WHERE task_id=? AND rule_segment_id=? AND cycle_key=?)""",
            arrayOf(uuid(), taskId, segmentId, cycle, title, localText, localText, due, due, due, now, now, taskId, segmentId, cycle),
        )
    }

    private fun SQLiteDatabase.insertSegment(taskId: String, id: String, draft: NewTask, from: LocalDate, now: Long) {
        execSQL(
            """INSERT INTO task_rule_segments(id,task_id,anchor_local_date,local_time,rule_json,
               effective_from_local_date,created_at_ms,updated_at_ms,delivery_mode,alert_settings_snapshot)
               VALUES(?,?,?,?,?,?,?,?,?,?)""",
            arrayOf<Any?>(id, taskId, draft.date.toString(), draft.time.format(CLOCK), draft.recurrence.toString(),
                from.toString(), now, now, draft.mode, draft.settings.toString()),
        )
    }

    private fun SQLiteDatabase.advance(occurrenceId: String, now: Long, zone: ZoneId) {
        rawQuery(
            """SELECT t.id,s.id,t.title,s.anchor_local_date,s.local_time,s.rule_json,s.effective_from_local_date,
               s.effective_until_exclusive_local_date,o.nominal_local_datetime FROM occurrences o
               JOIN tasks t ON t.id=o.task_id JOIN task_rule_segments s ON s.id=o.rule_segment_id
               WHERE o.id=? AND o.superseded_at_ms IS NULL AND s.retired_at_ms IS NULL AND t.enabled=1 AND t.lifecycle='ACTIVE'""",
            arrayOf(occurrenceId),
        ).use { cursor ->
            if (!cursor.moveToFirst()) return
            val segment = cursor.segment(1, 3)
            val source = LocalDateTime.parse(cursor.getString(8)).toLocalDate()
            planNext(cursor.getString(0), cursor.getString(2), segment, now, zone, source.plusDays(1))
        }
    }

    private fun SQLiteDatabase.restoreTaskPlan(task: StoredTask, now: Long, zone: ZoneId) {
        val initials = rawQuery(
            """SELECT id,nominal_local_datetime,effective_local_datetime FROM occurrences
               WHERE task_id=? AND next_attempt_kind='INITIAL'""",
            arrayOf(task.id),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(Triple(cursor.getString(0), cursor.getString(1), cursor.getString(2))) } }
        for ((id, nominal, effective) in initials) {
            val nominalAt = resolveLocal(LocalDateTime.parse(nominal), zone)
            val next = resolveLocal(LocalDateTime.parse(effective), zone).takeIf { it > now }
            execSQL(
                """UPDATE occurrences SET next_alert_at_ms=?,next_attempt_kind=?,
                   nominal_due_at_ms=CASE WHEN ? > ? THEN ? ELSE nominal_due_at_ms END,
                   effective_due_at_ms=COALESCE(?,effective_due_at_ms) WHERE id=?""",
                arrayOf<Any?>(next, next?.let { "INITIAL" }, nominalAt, now, nominalAt, next, id),
            )
        }
        execSQL(
            "UPDATE occurrences SET next_alert_at_ms=NULL,next_attempt_kind=NULL WHERE task_id=? AND next_alert_at_ms<=?",
            arrayOf<Any?>(task.id, now),
        )
        refreshScheduledRetries(now, zone, taskId = task.id)
        val segments = rawQuery(
            """SELECT id,anchor_local_date,local_time,rule_json,effective_from_local_date,effective_until_exclusive_local_date
               FROM task_rule_segments WHERE task_id=? AND retired_at_ms IS NULL ORDER BY effective_from_local_date""",
            arrayOf(task.id),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.segment(0, 1)) } }
        for (segment in segments) planNext(task.id, task.title, segment, now, zone)
    }

    private fun SQLiteDatabase.planNext(
        taskId: String, title: String, segment: StoredSegment, now: Long, zone: ZoneId,
        start: LocalDate = segment.from,
    ) {
        val rule = RuleSpec.parse(segment.recurrence)
        val from = maxOf(start, firstFutureDay(segment.time, now, zone))
        for (date in ruleDates(segment.anchor, rule, from, segment.from, segment.until)) {
            val sameDate = findItemOnDate(taskId, date)
            if (sameDate == null) {
                insertInitial(taskId, segment.id, title, rule.frequency, date.atTime(segment.time), now, zone)
                return
            }
            if (sameDate.segmentId == segment.id && sameDate.kind == "INITIAL" && sameDate.overrideKind == null && (sameDate.next ?: 0) > now) return
        }
    }

    private fun SQLiteDatabase.findItemOnDate(taskId: String, date: LocalDate): ReminderItem? = rawQuery(
        """$ITEM_SELECT WHERE o.task_id=? AND o.superseded_at_ms IS NULL
           AND o.nominal_local_datetime>=? AND o.nominal_local_datetime<?""",
        arrayOf(taskId, "${date}T", "${date}~"),
    ).use { cursor -> if (cursor.moveToFirst()) cursor.item() else null }

    private fun SQLiteDatabase.findItem(id: String): ReminderItem? = rawQuery("$ITEM_SELECT WHERE o.id=? AND o.superseded_at_ms IS NULL", arrayOf(id)).use {
        if (it.moveToFirst()) it.item() else null
    }

    private fun SQLiteDatabase.findTask(id: String): StoredTask? = rawQuery("$TASK_SELECT WHERE t.id=?", arrayOf(id)).use {
        if (it.moveToFirst()) it.task() else null
    }

    private fun SQLiteDatabase.activeSessionId(): String? = rawQuery(
        "SELECT id FROM ring_sessions WHERE state='ACTIVE' ORDER BY started_at_ms DESC LIMIT 1", null,
    ).use { if (it.moveToFirst()) it.getString(0) else null }

    private fun SQLiteDatabase.activeRingDeadline(id: String): Long? = rawQuery(
        """SELECT MAX(r.ring_until_at_ms) FROM ring_session_items r JOIN ring_sessions s ON s.id=r.ring_session_id
           WHERE s.state='ACTIVE' AND r.handled_at_ms IS NULL AND r.occurrence_id=?""",
        arrayOf(id),
    ).use { if (it.moveToFirst()) it.longOrNull(0) else null }

    private fun SQLiteDatabase.closeEmptySessions(now: Long) {
        execSQL(
            """UPDATE alert_attempts SET state='STOPPED',finished_at_ms=? WHERE state='FIRED' AND EXISTS (
               SELECT 1 FROM ring_session_items r JOIN ring_sessions s ON s.id=r.ring_session_id
               WHERE r.occurrence_id=alert_attempts.occurrence_id AND s.state='ACTIVE'
               AND r.ring_until_at_ms<=? AND alert_attempts.fired_at_ms BETWEEN s.started_at_ms AND r.ring_until_at_ms)""",
            arrayOf(now, now),
        )
        execSQL(
            """UPDATE ring_sessions SET state='STOPPED',stopped_at_ms=? WHERE state='ACTIVE' AND NOT EXISTS
               (SELECT 1 FROM ring_session_items WHERE ring_session_id=ring_sessions.id AND handled_at_ms IS NULL AND ring_until_at_ms>?)""",
            arrayOf(now, now),
        )
    }

    private fun SQLiteDatabase.invalidateWake(now: Long) = execSQL(
        "UPDATE scheduled_wake SET schedule_generation=schedule_generation+1,needs_reconcile=1,updated_at_ms=? WHERE id=1",
        arrayOf(now),
    )

    private fun SQLiteDatabase.priorCommand(id: String, type: String): String? = rawQuery(
        "SELECT command_type,entity_id FROM command_log WHERE command_id=?", arrayOf(id),
    ).use {
        if (!it.moveToFirst()) return@use null
        require(it.getString(0) == type) { "操作编号已被使用" }
        it.getString(1)
    }

    private fun SQLiteDatabase.priorTaskCommand(id: String, type: String, taskId: String): Long? =
        priorTaskResult(id, type, taskId)?.getLong("revision")

    private fun SQLiteDatabase.priorTaskResult(id: String, type: String, taskId: String): JSONObject? = rawQuery(
        "SELECT command_type,entity_id,result_json FROM command_log WHERE command_id=?", arrayOf(id),
    ).use {
        if (!it.moveToFirst()) return@use null
        require(it.getString(0) == type && it.getString(1) == taskId) { "操作编号已被使用" }
        JSONObject(it.getString(2))
    }

    private fun SQLiteDatabase.recordCommand(id: String, type: String, entity: String, now: Long, revision: Long? = null, count: Int? = null) {
        insertOrThrow("command_log", null, ContentValues().apply {
            put("command_id", id)
            put("command_type", type)
            put("entity_id", entity)
            put("result_json", JSONObject().apply {
                revision?.let { put("revision", it) }
                count?.let { put("count", it) }
            }.toString())
            put("applied_at_ms", now)
        })
    }

    private fun Cursor.item(): ReminderItem {
        val recurrence = JSONObject(getString(14))
        return ReminderItem(
            getString(0), getString(1), getString(2), getString(3), getString(4), recurrence.getString("frequency"), getString(5),
            getString(6), getLong(7), longOrNull(8), getString(9), getInt(10), getLong(11),
            JSONObject(getString(12)), longOrNull(13), getLong(15), getString(16), getString(17), getInt(18) == 1, getString(19), getString(20),
            longOrNull(21), getString(22), longOrNull(23), recurrence,
        )
    }

    private fun Cursor.task() = StoredTask(
        getString(0), getLong(1), getString(2), getInt(3) == 1, getString(4), getString(5), getString(6), getString(7),
        getString(8), getString(9), JSONObject(getString(10)), segment(14, 15), longOrNull(11), getLong(12), getLong(13),
        getString(20)?.split(',')?.sorted().orEmpty(),
    )

    private fun Cursor.segment(id: Int, start: Int) = StoredSegment(
        getString(id), LocalDate.parse(getString(start)), LocalTime.parse(getString(start + 1)), JSONObject(getString(start + 2)),
        LocalDate.parse(getString(start + 3)), getString(start + 4)?.let(LocalDate::parse),
    )

    private fun Cursor.longOrNull(index: Int): Long? = if (isNull(index)) null else getLong(index)

    private fun SQLiteDatabase.refreshScheduledRetries(now: Long, zone: ZoneId, afterBoot: Boolean = false, taskId: String? = null) {
        val defaults = loadAlertDefaults().policy
        val retries = rawQuery(
            """$ITEM_SELECT WHERE t.lifecycle='ACTIVE' AND t.enabled=1 AND o.superseded_at_ms IS NULL
               AND o.next_attempt_kind IN ('AUTO_RETRY','NOTIFICATION_RETRY') AND (?='' OR t.id=?)""",
            arrayOf(taskId.orEmpty(), taskId.orEmpty()),
        ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.item()) } }
        for (item in retries) {
            val started = item.lastAttemptAt ?: continue
            val policy = AlertPolicy.resolve(defaults, item.settings).retryFor(item.mode)
            val overdueAtBoot = afterBoot && (item.next ?: now) < now
            val next = policy?.afterAttempt(if (overdueAtBoot) now else started, now, zone)
            writeRetry(item, if (taskId == null) next else next?.takeIf { it > now })
        }
    }

    companion object {
        private val CLOCK = java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss")
        private val AUTO_KINDS = setOf("AUTO_RETRY", "NOTIFICATION_RETRY")
        private const val DEFAULTS_KEY = "alerts.defaults"
        private const val IN_HISTORY = "o.status IN ('COMPLETED','SKIPPED','MISSED')"
        private const val HISTORY_TIME = "COALESCE(o.completed_at_ms,o.skipped_at_ms,o.updated_at_ms)"
        private const val ITEM_COLUMNS = """o.id,o.task_id,CASE WHEN $IN_HISTORY THEN o.title_snapshot ELSE t.title END,
            t.note,COALESCE(s.delivery_mode,t.mode),o.status,o.effective_local_datetime,o.effective_due_at_ms,
            CASE WHEN t.enabled=1 AND t.lifecycle='ACTIVE' THEN o.next_alert_at_ms END,o.next_attempt_kind,
            o.delivery_count,o.revision,COALESCE(s.alert_settings_snapshot,t.alert_settings_json),o.completed_at_ms,s.rule_json,
            o.nominal_due_at_ms,x.kind,t.lifecycle,t.enabled,o.rule_segment_id,o.nominal_local_datetime,o.skipped_at_ms,
            CASE WHEN x.kind='SKIP' THEN x.reason END,o.last_attempt_at_ms"""
        private const val ITEM_FROM = """FROM occurrences o JOIN tasks t ON t.id=o.task_id JOIN task_rule_segments s ON s.id=o.rule_segment_id
            LEFT JOIN occurrence_overrides x ON x.task_id=o.task_id AND x.rule_segment_id=o.rule_segment_id AND x.cycle_key=o.cycle_key"""
        private const val ITEM_SELECT = "SELECT $ITEM_COLUMNS $ITEM_FROM"
        private const val TASK_SELECT = """SELECT t.id,t.revision,t.lifecycle,t.enabled,t.title,t.note,t.mode,t.priority,t.category_id,c.name,
            t.alert_settings_json,CASE WHEN t.lifecycle='ACTIVE' AND t.enabled=1 THEN
               (SELECT MIN(o.next_alert_at_ms) FROM occurrences o WHERE o.task_id=t.id AND o.superseded_at_ms IS NULL AND o.status IN ('PENDING','SNOOZED')) END,
            t.created_at_ms,t.updated_at_ms,s.id,s.anchor_local_date,s.local_time,s.rule_json,s.effective_from_local_date,s.effective_until_exclusive_local_date,
            (SELECT group_concat(tg.tag_id) FROM task_tags tg WHERE tg.task_id=t.id)
            FROM tasks t LEFT JOIN categories c ON c.id=t.category_id JOIN task_rule_segments s ON s.id=(
               SELECT r.id FROM task_rule_segments r WHERE r.task_id=t.id AND r.retired_at_ms IS NULL
               ORDER BY r.effective_from_local_date DESC,r.updated_at_ms DESC,r.id LIMIT 1)"""
    }
}

internal fun uuid(): String = UUID.randomUUID().toString()

internal fun cycleKey(frequency: Frequency, date: LocalDate): String = if (frequency == Frequency.ONCE) "ONCE" else date.toString()

private fun retryKind(mode: String): String = if (mode == "ALARM") "AUTO_RETRY" else "NOTIFICATION_RETRY"

private fun firstFutureDay(time: LocalTime, now: Long, zone: ZoneId): LocalDate {
    val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    return if (resolveLocal(today.atTime(time), zone) > now) today else today.plusDays(1)
}

private fun ruleDates(anchor: LocalDate, rule: RuleSpec, from: LocalDate, effectiveFrom: LocalDate, until: LocalDate?): Sequence<LocalDate> = sequence {
    var cursor = from
    while (true) {
        val batch = RuleEngine.dates(anchor, rule, 32, cursor, effectiveFrom, until)
        yieldAll(batch)
        if (batch.size < 32) break
        cursor = batch.last().plusDays(1)
    }
}
