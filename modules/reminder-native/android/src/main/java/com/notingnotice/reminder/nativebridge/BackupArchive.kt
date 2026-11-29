package com.notingnotice.reminder.nativebridge

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import java.io.InputStream
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

internal const val MAX_BACKUP_BYTES = 25 * 1024 * 1024
private const val BACKUP_FORMAT = "reminder.backup"
private const val BACKUP_VERSION = 2
private val settingsKeys = setOf("alerts.defaults", "appearance.theme")
private val backupClock = java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss")

internal data class BackupFile(val bytes: ByteArray, val checksum: String)

internal data class BackupData(val data: JSONObject, val checksum: String)

internal enum class BackupMode { MERGE, REPLACE }
internal enum class BackupConflictPolicy { KEEP_LOCAL, USE_IMPORTED, SKIP, USE_NEWEST }

internal data class BackupConflict(val group: String, val name: String, val localTime: Long, val backupTime: Long)

internal data class BackupInspection(
    val token: String,
    val counts: Map<String, Int>,
    val conflicts: List<BackupConflict>,
    val renamedLabels: Int,
)

internal data class BackupApplied(val importedTasks: Int, val retainedConflicts: Int, val renamedLabels: Int)

private data class BackupTable(
    val name: String,
    val columns: List<String>,
    val key: List<String> = listOf("id"),
    val databaseName: String = name,
    val optional: Set<String> = emptySet(),
)

private val backupTables = listOf(
    BackupTable("categories", "id name color_token icon_name sort_order created_at_ms updated_at_ms".split(' '),
        optional = setOf("color_token", "icon_name")),
    BackupTable("tags", "id name color_token created_at_ms updated_at_ms".split(' '), optional = setOf("color_token")),
    BackupTable("tasks", "id title note mode enabled lifecycle category_id priority alert_settings_json revision created_at_ms updated_at_ms terminated_at_ms deleted_at_ms".split(' '),
        optional = setOf("category_id", "terminated_at_ms", "deleted_at_ms")),
    BackupTable("task_tags", listOf("task_id", "tag_id"), key = listOf("task_id", "tag_id")),
    BackupTable("task_rule_segments", "id task_id anchor_local_date local_time rule_json effective_from_local_date effective_until_exclusive_local_date rule_revision created_at_ms updated_at_ms retired_at_ms delivery_mode alert_settings_snapshot".split(' '),
        optional = setOf("effective_until_exclusive_local_date", "retired_at_ms", "delivery_mode", "alert_settings_snapshot")),
    BackupTable("occurrence_overrides", "id task_id rule_segment_id cycle_key kind override_local_datetime reason created_at_ms updated_at_ms".split(' '),
        optional = setOf("override_local_datetime")),
    BackupTable("occurrences", "id task_id rule_segment_id cycle_key title_snapshot nominal_local_datetime effective_local_datetime nominal_due_at_ms effective_due_at_ms status delivery_count last_attempt_at_ms next_alert_at_ms next_attempt_kind completed_at_ms skipped_at_ms created_at_ms updated_at_ms revision superseded_at_ms".split(' '),
        optional = setOf("last_attempt_at_ms", "next_alert_at_ms", "next_attempt_kind", "completed_at_ms", "skipped_at_ms", "superseded_at_ms")),
    BackupTable("alert_attempts", "id occurrence_id attempt_key kind planned_at_ms fired_at_ms finished_at_ms state error_code created_at_ms".split(' '),
        optional = setOf("fired_at_ms", "finished_at_ms", "error_code")),
    BackupTable("settings", "key value_json updated_at_ms".split(' '), key = listOf("key"), databaseName = "app_settings"),
)

internal class BackupArchive(private val database: ReminderDatabase, private val context: Context) {
    fun export(includeHistory: Boolean, appVersion: String, now: Long): BackupFile {
        val (data, schemaVersion) = database.writableDatabase.transaction {
            snapshot(includeHistory) to version
        }
        val envelope = JSONObject().put("format", BACKUP_FORMAT).put("formatVersion", BACKUP_VERSION)
            .put("exportedAt", Instant.ofEpochMilli(now).toString()).put("appVersion", appVersion)
            .put("schemaVersion", schemaVersion).put("data", data)
        val checksum = sha256(canonicalJson(envelope))
        val bytes = canonicalJson(envelope.put("checksum", checksum)).toByteArray(Charsets.UTF_8)
        require(bytes.size <= MAX_BACKUP_BYTES) { "备份超过 25 MB。可选择仅导出任务。" }
        return BackupFile(bytes, checksum)
    }

    fun decode(stream: InputStream): BackupData {
        val bytes = readBackupBytes(stream)
        require(bytes.size in 1..MAX_BACKUP_BYTES) { "请选择小于 25 MB 的 JSON 备份" }
        val json = Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString()
        checkNesting(json)
        val envelope = strictJsonObject(json)
        require(envelope.get("format") == BACKUP_FORMAT) { "文件不是如期备份" }
        require(envelope.get("formatVersion") == BACKUP_VERSION) { "此版本的如期无法读取这个备份格式" }
        val schemaVersion = envelope.get("schemaVersion") as? Int
        require(schemaVersion != null && schemaVersion in 5..database.readableDatabase.version) { "备份数据库版本不受支持" }
        require(envelope.getString("appVersion").length in 1..100) { "备份的应用版本无效" }
        Instant.parse(envelope.getString("exportedAt"))
        val checksum = envelope.remove("checksum") as? String
        require(checksum != null && checksum.matches(Regex("[0-9a-f]{64}")) && checksum == sha256(canonicalJson(envelope))) {
            "备份校验失败，文件可能已损坏"
        }
        val data = envelope.getJSONObject("data")
        require(data.keys().asSequence().toSet() == backupTables.map { it.name }.toSet()) { "备份的数据区不完整" }
        for (table in backupTables) {
            val rows = data.getJSONArray(table.name)
            val keys = HashSet<List<String>>()
            for (index in 0 until rows.length()) {
                val row = rows.getJSONObject(index)
                validateRow(table, row)
                require(keys.add(table.key.map { row.getString(it) })) { "备份含有重复记录" }
            }
        }
        verifyRelations(data)
        return BackupData(data, checksum)
    }

    fun inspect(backup: BackupData): BackupInspection = database.writableDatabase.transaction {
        val local = indexSnapshot(snapshot(includeHistory = true))
        val incoming = indexSnapshot(backup.data)
        val conflicts = buildList {
            for ((id, rows) in incoming.plans) {
                val existing = local.plans[id] ?: continue
                if (!sameRows(existing, rows)) add(BackupConflict("计划及期次", rows.getValue("tasks").single().getString("title"),
                    lastPlanUpdate(existing), lastPlanUpdate(rows)))
            }
            for (table in sharedTables) {
                val oldRows = local.shared.getValue(table.name)
                for ((id, row) in incoming.shared.getValue(table.name)) {
                    val existing = oldRows[id] ?: continue
                    if (canonicalJson(row) != canonicalJson(existing)) add(conflict(table.name, existing, row, if (table.name == "settings") "key" else "name"))
                }
            }
        }
        val renamed = sharedTables.filter { it.name != "settings" }.sumOf { table ->
            val existing = local.shared.getValue(table.name).values.associateBy { labelKey(it.getString("name")) }
            incoming.shared.getValue(table.name).values.count { row -> existing[labelKey(row.getString("name"))]?.getString("id")?.let { it != row.getString("id") } == true }
        }
        val counts = backupTables.associate { it.name to backup.data.getJSONArray(it.name).length() }
        BackupInspection(inspectionToken(backup, local), counts, conflicts, renamed)
    }

    fun apply(
        backup: BackupData, token: String, mode: BackupMode, policy: BackupConflictPolicy, now: Long,
        rebuildTasks: (List<String>) -> Unit,
    ): BackupApplied = database.writableDatabase.transaction {
        val local = indexSnapshot(snapshot(includeHistory = true))
        require(inspectionToken(backup, local) == token) { "本机数据在预览后已变化，请重新预览" }
        val incoming = indexSnapshot(backup.data)
        if (mode == BackupMode.REPLACE) {
            execSQL("INSERT OR IGNORE INTO notification_cancellations SELECT id FROM occurrences")
            execSQL("DELETE FROM tasks")
            execSQL("DELETE FROM categories")
            execSQL("DELETE FROM tags")
            execSQL("DELETE FROM app_settings WHERE key IN ('alerts.defaults','appearance.theme')")
        }
        var retained = 0
        var renamed = 0
        fun accept(existing: JSONObject?, row: JSONObject): Boolean {
            if (existing == null || mode == BackupMode.REPLACE) return true
            if (canonicalJson(existing) == canonicalJson(row)) return false
            return shouldReplace(existing.getLong("updated_at_ms"), row.getLong("updated_at_ms"), policy).also { if (!it) retained++ }
        }
        for (table in sharedTables) {
            val existing = if (mode == BackupMode.MERGE) local.shared.getValue(table.name) else emptyMap()
            val names = if (table.name == "settings") mutableMapOf() else existing.values.associate { row -> labelKey(row.getString("name")) to row.getString("id") }.toMutableMap()
            for ((id, source) in incoming.shared.getValue(table.name)) {
                val old = existing[id]
                if (!accept(old, source)) continue
                val row = if (table.name == "settings") source else renamedLabel(source, names).also {
                    if (old != null) names.remove(labelKey(old.getString("name")), id)
                    names[labelKey(it.getString("name"))] = id
                }
                if (old != null && canonicalJson(old) == canonicalJson(row)) continue
                if (row !== source) renamed++
                if (old != null) updateBackupRow(table, row) else insertOrThrow(table.databaseName, null, row.values(table))
            }
        }
        val appliedTasks = ArrayList<String>()
        for ((id, plan) in incoming.plans) {
            val previous = if (mode == BackupMode.MERGE) local.plans[id] else null
            if (previous != null) {
                if (sameRows(previous, plan)) continue
                val localTime = lastPlanUpdate(previous)
                val backupTime = lastPlanUpdate(plan)
                if (!shouldReplace(localTime, backupTime, policy)) { retained++; continue }
                execSQL("INSERT OR IGNORE INTO notification_cancellations SELECT id FROM occurrences WHERE task_id=?", arrayOf(id))
                execSQL("DELETE FROM tasks WHERE id=?", arrayOf(id))
            }
            for (table in planTables) {
                val existing = local.plans[id]?.getValue(table.name).orEmpty().associateBy { row -> table.key.map(row::getString) }
                for (row in plan.getValue(table.name)) {
                    val values = row.values(table)
                    val oldRow = existing[table.key.map(row::getString)]
                    if (oldRow != null && row.has("revision")) {
                        values.put("revision", maxOf(oldRow.getLong("revision"), row.getLong("revision")) + 1L)
                    }
                    insertOrThrow(table.databaseName, null, values)
                }
            }
            appliedTasks.add(id)
        }
        rebuildTasks(appliedTasks)
        execSQL(
            "INSERT INTO backup_import_log(id,source_sha256,mode,conflict_policy,imported_at_ms,summary_json) VALUES(?,?,?,?,?,?)",
            arrayOf(uuid(), backup.checksum, mode.name, policy.name, now,
                JSONObject().put("importedTasks", appliedTasks.size).put("retainedConflicts", retained).put("renamedLabels", renamed).toString()),
        )
        BackupApplied(appliedTasks.size, retained, renamed)
    }

    private fun verifyRelations(data: JSONObject) {
        ReminderDatabase(context, name = null).use { staging ->
            staging.writableDatabase.transaction {
                execSQL("DELETE FROM categories")
                for (table in backupTables) for (row in data.getJSONArray(table.name).objects()) {
                    insertOrThrow(table.databaseName, null, row.values(table))
                }
                for (table in listOf("occurrence_overrides", "occurrences")) {
                    val invalid = rawQuery(
                        "SELECT 1 FROM $table o JOIN task_rule_segments r ON r.id=o.rule_segment_id WHERE o.task_id<>r.task_id LIMIT 1",
                        null,
                    ).use { it.moveToFirst() }
                    require(!invalid) { "备份期次与来源计划不一致" }
                }
                val missing = rawQuery(
                    "SELECT 1 FROM tasks t WHERE NOT EXISTS (SELECT 1 FROM task_rule_segments s WHERE s.task_id=t.id AND s.retired_at_ms IS NULL) LIMIT 1",
                    null,
                ).use { it.moveToFirst() }
                require(!missing) { "备份计划缺少有效规则" }
                val overlap = rawQuery(
                    """SELECT task_id,effective_from_local_date,effective_until_exclusive_local_date
                       FROM task_rule_segments WHERE retired_at_ms IS NULL ORDER BY task_id,effective_from_local_date,id""",
                    null,
                ).use { cursor ->
                    var previousId: String? = null
                    var until: String? = null
                    while (cursor.moveToNext()) {
                        val id = cursor.getString(0)
                        val from = cursor.getString(1)
                        if (previousId == id && (until == null || until > from)) return@use true
                        previousId = id
                        until = cursor.getString(2)
                    }
                    false
                }
                require(!overlap) { "备份包含重叠的周期规则" }
            }
        }
    }

    private fun SQLiteDatabase.snapshot(includeHistory: Boolean): JSONObject = JSONObject().apply {
        for (table in backupTables) {
            val where = when {
                table.name == "settings" -> " WHERE key IN ('alerts.defaults','appearance.theme')"
                !includeHistory && table.name == "alert_attempts" -> " WHERE 0"
                !includeHistory && table.name == "occurrences" -> " WHERE status IN ('PENDING','SNOOZED','SKIPPED') AND superseded_at_ms IS NULL"
                else -> ""
            }
            val rows = rawQuery("SELECT ${table.columns.joinToString()} FROM ${table.databaseName}$where ORDER BY ${table.key.joinToString()}", null).use { cursor ->
                JSONArray().apply { while (cursor.moveToNext()) put(cursor.readBackupRow(table)) }
            }
            put(table.name, rows)
        }
    }
}

private val sharedTables = backupTables.filter { it.name in setOf("categories", "tags", "settings") }
private val planTables = backupTables - sharedTables.toSet()
private typealias PlanRows = Map<String, List<JSONObject>>

private data class BackupIndex(
    val source: JSONObject,
    val plans: Map<String, PlanRows>,
    val shared: Map<String, Map<String, JSONObject>>,
)

private fun indexSnapshot(data: JSONObject): BackupIndex {
    val occurrenceOwners = data.getJSONArray("occurrences").objects().associate { it.getString("id") to it.getString("task_id") }
    val byTable = planTables.associate { table ->
        table.name to data.getJSONArray(table.name).objects().toList().groupBy { row ->
            when (table.name) {
                "tasks" -> row.getString("id")
                "alert_attempts" -> occurrenceOwners.getValue(row.getString("occurrence_id"))
                else -> row.getString("task_id")
            }
        }
    }
    return BackupIndex(
        data, byTable.getValue("tasks").keys.associateWith { id -> byTable.mapValues { (_, grouped) -> grouped[id].orEmpty() } },
        sharedTables.associate { table -> table.name to data.getJSONArray(table.name).objects().associateBy { it.getString(table.key.single()) } },
    )
}

private fun inspectionToken(backup: BackupData, local: BackupIndex) = sha256(backup.checksum + canonicalJson(local.source))

private fun sameRows(left: PlanRows, right: PlanRows) = planTables.all { table ->
    fun compare(rows: PlanRows) = rows.getValue(table.name).map { row ->
        val copy = JSONObject(row.toString())
        copy.remove("revision")
        canonicalJson(copy)
    }.sorted()
    compare(left) == compare(right)
}

private fun lastPlanUpdate(rows: PlanRows): Long = rows.values.flatten().maxOf { row ->
    maxOf(row.optLong("updated_at_ms", 0), row.optLong("created_at_ms", 0), row.optLong("finished_at_ms", 0))
}

private fun conflict(group: String, existing: JSONObject, incoming: JSONObject, label: String) =
    BackupConflict(group, incoming.getString(label), existing.getLong("updated_at_ms"), incoming.getLong("updated_at_ms"))

private fun shouldReplace(local: Long, incoming: Long, policy: BackupConflictPolicy) =
    policy == BackupConflictPolicy.USE_IMPORTED || (policy == BackupConflictPolicy.USE_NEWEST && incoming > local)

private fun labelKey(name: String) = name.lowercase(java.util.Locale.ROOT)

private fun renamedLabel(row: JSONObject, names: Map<String, String>): JSONObject {
    val original = row.getString("name")
    val id = row.getString("id")
    if (names[labelKey(original)]?.let { it != id } != true) return row
    var serial = 0
    while (true) {
        val suffix = if (serial == 0) " (${id.take(6)})" else " (${id.take(6)}-$serial)"
        val prefix = original.offsetByCodePoints(0, minOf(original.codePointCount(0, original.length), 40 - suffix.length))
        val name = original.take(prefix) + suffix
        if (names[labelKey(name)]?.let { it != id } != true) return JSONObject(row.toString()).put("name", name)
        serial++
    }
}

private fun JSONArray.objects(): Sequence<JSONObject> = (0 until length()).asSequence().map(::getJSONObject)

private fun JSONObject.values(table: BackupTable): ContentValues = ContentValues().apply {
    for (column in table.columns) when (val value = this@values.get(column)) {
        is Int -> put(column, value)
        is Long -> put(column, value)
        is String -> put(column, value)
        is JSONObject -> put(column, value.toString())
        else -> putNull(column)
    }
}

private fun SQLiteDatabase.updateBackupRow(table: BackupTable, row: JSONObject) {
    update(table.databaseName, row.values(table), table.key.joinToString(" AND ") { "$it=?" }, table.key.map(row::getString).toTypedArray())
}

private fun readBackupBytes(stream: InputStream): ByteArray {
    val output = ByteArrayOutputStream()
    val chunk = ByteArray(8192)
    while (true) {
        val read = stream.read(chunk)
        if (read == -1) return output.toByteArray()
        require(output.size() + read <= MAX_BACKUP_BYTES) { "请选择小于 25 MB 的 JSON 备份" }
        output.write(chunk, 0, read)
    }
}

private fun Cursor.readBackupRow(table: BackupTable): JSONObject = JSONObject().apply {
    for ((index, column) in table.columns.withIndex()) {
        val value = when (getType(index)) {
            Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
            Cursor.FIELD_TYPE_INTEGER -> getLong(index)
            else -> if (column.isJson()) JSONObject(getString(index)) else getString(index)
        }
        put(column, value)
    }
}

private fun validateRow(table: BackupTable, row: JSONObject) {
    require(row.keys().asSequence().toSet() == table.columns.toSet()) { "备份包含缺失或未知字段" }
    for (column in table.columns) {
        val value = row.get(column)
        if (value == JSONObject.NULL) {
            require(column in table.optional) { "备份缺少必填字段" }
            continue
        }
        when {
            column.isJson() -> validateBackupObject(table, column, row, value as? JSONObject ?: throw IllegalArgumentException("备份数据字段无效"))
            column.endsWith("_ms") || column in setOf("sort_order", "enabled", "revision", "rule_revision", "delivery_count") -> {
                val number = when (value) {
                    is Int -> value.toLong()
                    is Long -> value
                    else -> throw IllegalArgumentException("备份包含无效数字")
                }
                require(number in -62_135_596_800_000L..253_402_300_799_999L) { "备份数字超出范围" }
                if (column in setOf("revision", "rule_revision")) require(number > 0) { "备份修订编号无效" }
            }
            else -> validateBackupText(column, value as? String ?: throw IllegalArgumentException("备份文本无效"))
        }
    }
}

private fun validateBackupText(column: String, value: String) {
    val length = value.codePointCount(0, value.length)
    require('\u0000' !in value) { "备份包含无效字符" }
    when {
        column in setOf("id", "category_id", "task_id", "tag_id", "rule_segment_id", "occurrence_id") ->
            require(UUID.fromString(value).toString() == value) { "备份记录编号无效" }
        column in setOf("title", "title_snapshot") -> require(length in 1..100 && value.isNotBlank()) { "备份标题无效" }
        column in setOf("name") -> require(length in 1..40 && value == value.trim()) { "备份分类或标签名称无效" }
        column in setOf("note", "reason") -> require(length <= 4000) { "备份备注过长" }
        column.endsWith("_local_datetime") -> require(LocalDateTime.parse(value).format(LOCAL_TIMESTAMP) == value) { "备份时间无效" }
        column.endsWith("_local_date") -> require(value.length == 10 && LocalDate.parse(value).toString() == value) { "备份日期无效" }
        column == "local_time" -> require(LocalTime.parse(value).format(backupClock) == value) { "备份时间无效" }
        column == "cycle_key" -> require(value == "ONCE" || (value.length == 10 && LocalDate.parse(value).toString() == value)) { "备份期次编号无效" }
        column == "key" -> require(value in settingsKeys) { "备份含有不支持的设置" }
        else -> require(length <= 256) { "备份文本过长" }
    }
}

private fun validateBackupObject(table: BackupTable, column: String, row: JSONObject, value: JSONObject) {
    when {
        column == "rule_json" -> RuleSpec.parse(value)
        table.name == "settings" && row.getString("key") == "appearance.theme" ->
            require(value.keys().asSequence().toSet() == setOf("mode") && value.get("mode") in setOf("SYSTEM", "LIGHT", "DARK")) { "备份主题无效" }
        table.name == "settings" -> {
            require(value.keys().asSequence().toSet() == setOf("revision", "policy") && value.getLong("revision") >= 0) { "备份提醒设置无效" }
            validateAlertSettings(value.getJSONObject("policy").toMapForBackup(), defaults = true)
        }
        else -> validateAlertSettings(value.toMapForBackup())
    }
}

private fun JSONObject.toMapForBackup(): Map<String, Any?> = keys().asSequence().associateWith { key ->
    val value = get(key)
    when {
        value is JSONObject -> value.toMapForBackup()
        value == JSONObject.NULL -> null
        else -> value
    }
}

private fun String.isJson() = endsWith("_json") || this == "alert_settings_snapshot"

private fun sha256(value: String): String = MessageDigest.getInstance("SHA-256")
    .digest(value.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }

private fun checkNesting(json: String) {
    var depth = 0
    var quoted = false
    var escaped = false
    for (character in json) {
        when {
            escaped -> escaped = false
            quoted && character == '\\' -> escaped = true
            character == '"' -> quoted = !quoted
            !quoted && character in "[{" -> depth++
            !quoted && character in "]}" -> depth--
        }
        require(depth in 0..24) { "备份 JSON 的嵌套结构无效" }
    }
    require(depth == 0 && !quoted) { "备份 JSON 不完整" }
}

private fun strictJsonObject(json: String): JSONObject {
    val reader = android.util.JsonReader(json.reader())
    reader.use {
        val value = it.readBackupJson() as? JSONObject ?: throw IllegalArgumentException("备份须是 JSON 对象")
        require(it.peek() == android.util.JsonToken.END_DOCUMENT) { "备份含有额外内容" }
        return value
    }
}

private fun android.util.JsonReader.readBackupJson(): Any = when (peek()) {
    android.util.JsonToken.BEGIN_OBJECT -> JSONObject().apply {
        beginObject()
        while (hasNext()) {
            val name = nextName()
            require(!has(name)) { "备份含有重复字段" }
            put(name, readBackupJson())
        }
        endObject()
    }
    android.util.JsonToken.BEGIN_ARRAY -> JSONArray().apply {
        beginArray()
        while (hasNext()) put(readBackupJson())
        endArray()
    }
    android.util.JsonToken.STRING -> nextString()
    android.util.JsonToken.NUMBER -> nextString().toLongOrNull()?.let { if (it in Int.MIN_VALUE..Int.MAX_VALUE) it.toInt() else it }
        ?: throw IllegalArgumentException("备份含有无效数字")
    android.util.JsonToken.BOOLEAN -> nextBoolean()
    android.util.JsonToken.NULL -> { nextNull(); JSONObject.NULL }
    else -> throw IllegalArgumentException("备份 JSON 无效")
}

internal fun canonicalJson(value: Any): String = buildString { appendBackupJson(value) }

private fun StringBuilder.appendBackupJson(value: Any) {
    when (value) {
        JSONObject.NULL -> append("null")
        is JSONObject -> {
            append('{')
            value.keys().asSequence().sorted().forEachIndexed { index, key ->
                if (index != 0) append(',')
                appendBackupString(key)
                append(':')
                appendBackupJson(value.get(key))
            }
            append('}')
        }
        is JSONArray -> {
            append('[')
            for (index in 0 until value.length()) {
                if (index != 0) append(',')
                appendBackupJson(value.get(index))
            }
            append(']')
        }
        is Boolean, is Int, is Long -> append(value)
        is String -> appendBackupString(value)
        else -> throw IllegalArgumentException("备份数据类型无效")
    }
}

private fun StringBuilder.appendBackupString(value: String) {
    append('"')
    for (character in value) {
        when (character) {
            '"' -> append("\\\"")
            '\\' -> append("\\\\")
            '\b' -> append("\\b")
            '\u000c' -> append("\\f")
            '\n' -> append("\\n")
            '\r' -> append("\\r")
            '\t' -> append("\\t")
            else -> if (character < ' ') append("\\u").append(character.code.toString(16).padStart(4, '0')) else append(character)
        }
    }
    append('"')
}
