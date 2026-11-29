package com.notingnotice.reminder.nativebridge

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ReminderRepositoryTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val name = "test-${uuid()}.db"
    private val db = ReminderDatabase(context, name)
    private val repo = ReminderRepository(db)
    private val zone = ZoneId.of("Asia/Shanghai")
    private val day = LocalDate.parse("2027-01-01")
    private val time = LocalTime.of(22, 55)
    private val due = ms("2027-01-01T22:55:00")
    private val now = due - 60_000L

    @After fun cleanup() {
        db.close()
        context.deleteDatabase(name)
    }

    @Test fun creationDraftSurvivesReopenAndClearsOnlyAfterTaskCommit() {
        val body = """{"version":1,"values":{"title":"仅本机草稿内容","interval":"abc"}}"""
        assertEquals(CreateDraft(0, null), repo.createDraft())
        val revision = repo.saveCreateDraft(0, body, now)
        db.close()
        assertEquals(CreateDraft(revision, body), repo.createDraft())
        assertThrows(CreateDraftConflict::class.java) { repo.saveCreateDraft(0, null, now) }
        assertThrows(IllegalArgumentException::class.java) {
            repo.create(task("NOTIFICATION").copy(date = day.minusDays(1)), uuid(), now, zone, revision)
        }
        assertEquals(CreateDraft(revision, body), repo.createDraft())
        assertTrue(repo.tasks().isEmpty())
        assertFalse(BackupArchive(db, context).export(true, "0.1.0", now).bytes.decodeToString().contains("仅本机草稿内容"))

        val command = uuid()
        val taskId = repo.create(task("NOTIFICATION"), command, now, zone, revision)
        assertEquals(CreateDraft(revision + 1, null), repo.createDraft())
        val next = repo.saveCreateDraft(revision + 1, body, now)
        assertEquals(taskId, repo.create(task("NOTIFICATION"), command, now, zone, revision))
        assertEquals(CreateDraft(next, body), repo.createDraft())
        assertThrows(CreateDraftConflict::class.java) { repo.saveCreateDraft(revision, body, now) }
        assertEquals(1, repo.tasks().size)
    }

    @Test fun diagnosticsReportIncludesKnownFailuresWithoutReminderData() {
        val privateTitle = "仅本机排障任务"
        val privateNote = "仅本机排障备注"
        val privatePath = "/private/path/with/personal-info.wav"
        val taskId = repo.create(task("NOTIFICATION").copy(title = privateTitle, note = privateNote), uuid(), now, zone)
        val occurrenceId = repo.list().single().id
        val wake = repo.wake()
        repo.recordWake(wake, "ERROR", "EXACT_ALARM_UNAVAILABLE", now, "FOREGROUND")
        repo.recordWake(wake, "ERROR", "EXACT_ALARM_UNAVAILABLE", now + 1, "FOREGROUND")
        db.writableDatabase.execSQL(
            "INSERT INTO reconciliation_log(id,reason,created_at_ms,result,detail_code) VALUES(?,?,?,'ERROR',?)",
            arrayOf(uuid(), privatePath, now + 2, privateNote),
        )
        db.writableDatabase.execSQL(
            """INSERT INTO alert_attempts (id,occurrence_id,attempt_key,kind,planned_at_ms,finished_at_ms,state,error_code,created_at_ms)
               VALUES (?,?,?,'INITIAL',?,?,'FAILED',?,?)""",
            arrayOf(uuid(), occurrenceId, privatePath, wake.due, now + 3, privateNote, now + 3),
        )
        val report = JSONObject(repo.diagnostics())
        val schedule = report.getJSONObject("schedule")
        assertEquals("ERROR", schedule.getString("state"))
        assertTrue(schedule.getBoolean("needsReconcile"))
        assertTrue(schedule.getBoolean("hasPendingWake"))
        assertEquals("EXACT_ALARM_UNAVAILABLE", schedule.getString("code"))
        val scheduling = report.getJSONArray("scheduling")
        assertEquals(2, scheduling.length())
        assertEquals("FOREGROUND", scheduling.getJSONObject(1).getString("reason"))
        assertTrue(scheduling.getJSONObject(0).isNull("code"))
        assertTrue(report.getJSONArray("delivery").getJSONObject(0).isNull("code"))
        val exported = report.toString()
        for (value in listOf(privateTitle, privateNote, taskId, occurrenceId, privatePath, wake.due.toString())) {
            assertFalse(exported.contains(value))
        }
    }

    @Test fun dashboardAndHistoryAreBoundedWithThousandTasksAndThreeYearsOfHistory() {
        val ids = (1..1_000).map { index ->
            repo.create(task("NOTIFICATION").copy(title = "规模样本 $index"), uuid(), now, zone)
        }
        val localTime = day.atTime(time).format(LOCAL_TIMESTAMP)
        val segment = repo.task(ids.first())!!.segment.id
        val database = db.writableDatabase
        database.beginTransaction()
        try {
            for (index in 0 until 1_096) {
                val handled = now - (index / 2) * 172_800_000L
                database.execSQL(
                    """INSERT INTO occurrences(id,task_id,rule_segment_id,cycle_key,title_snapshot,
                       nominal_local_datetime,effective_local_datetime,nominal_due_at_ms,effective_due_at_ms,
                       status,completed_at_ms,created_at_ms,updated_at_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    arrayOf(uuid(), ids.first(), segment, "fixture-$index", "规模历史", localTime, localTime,
                        handled, handled, if (index % 3 == 0) "MISSED" else "COMPLETED", handled, handled, handled),
                )
            }
            database.setTransactionSuccessful()
        } finally {
            database.endTransaction()
        }

        val dashboard = repo.dashboard()
        assertEquals(1_000, repo.tasks().size)
        assertEquals(1_000, dashboard.pending.size)
        assertEquals(6, dashboard.missed.size)
        assertEquals(5, dashboard.recent.size)
        val seen = mutableListOf<HistoryEntry>()
        var before: HistoryCursor? = null
        repeat(28) {
            val page = repo.history(null, before, limit = 41)
            seen.addAll(page.take(40))
            before = page.takeIf { it.size > 40 }?.get(39)?.let { HistoryCursor(it.handledAt, it.item.id) }
        }
        assertNull(before)
        assertEquals(1_096, seen.size)
        assertEquals(1_096, seen.map { it.item.id }.toSet().size)
        assertEquals(seen, seen.sortedWith(compareByDescending<HistoryEntry> { it.handledAt }.thenBy { it.item.id }))
        assertTrue(repo.history("COMPLETED").all { it.item.status == "COMPLETED" })
        assertEquals(2, repo.history(null, taskId = ids.first(), since = now).size)
        assertTrue(repo.history(null, taskId = ids.last(), since = now).isEmpty())
    }

    @Test fun taskLabelsCanBeRenamedAndDeletedWithoutRemovingReminders() {
        assertEquals(listOf("工作", "生活", "健康"), repo.labels().getValue("categories").map { it.name })
        val category = repo.saveLabel(LabelKind.CATEGORY, null, "  家庭  ", now)
        val firstTag = repo.saveLabel(LabelKind.TAG, null, "买菜", now)
        val secondTag = repo.saveLabel(LabelKind.TAG, null, "每周", now)
        val tags = listOf(firstTag, secondTag).sorted()
        val draft = task("ALARM").copy(categoryId = category, tagIds = tags, priority = "IMPORTANT")
        val taskId = repo.create(draft, uuid(), now, zone)
        assertEquals("家庭", repo.task(taskId)?.categoryName)
        assertEquals(tags, repo.task(taskId)?.tagIds)
        val wake = repo.wake()
        val occurrenceId = repo.list().single().id

        assertEquals(category, repo.saveLabel(LabelKind.CATEGORY, category, "家务", now + 1))
        assertEquals("家务", repo.task(taskId)?.categoryName)
        val edit = PlanEdit(draft.copy(tagIds = listOf(secondTag)), null, false)
        val preview = repo.previewEdit(taskId, edit, 1, now + 2, zone)
        assertFalse(preview.rebuild)
        assertEquals(2L, repo.editTask(taskId, edit, preview.token, uuid(), 1, now + 2, zone))
        assertEquals(listOf(secondTag), repo.task(taskId)?.tagIds)

        repo.deleteLabel(LabelKind.CATEGORY, category, now + 3)
        repo.deleteLabel(LabelKind.TAG, secondTag, now + 4)
        repo.deleteLabel(LabelKind.TAG, secondTag, now + 5)
        val stored = requireNotNull(repo.task(taskId))
        assertNull(stored.categoryId)
        assertTrue(stored.tagIds.isEmpty())
        assertEquals("IMPORTANT", stored.priority)
        assertEquals(4L, stored.revision)
        assertEquals(occurrenceId, repo.list().single().id)
        assertEquals(wake.due, repo.wake().due)
        assertEquals(wake.mode, repo.wake().mode)
    }

    @Test fun batchCommandsPreserveFutureOccurrencesAndCanRestorePreviousCategory() {
        val category = repo.labels().getValue("categories").first().id
        val taskId = repo.create(task("NOTIFICATION").copy(recurrence = dailyRule()), uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val first = repo.list().first()
        val future = repo.list().last()
        assertNotEquals(first.id, future.id)
        val move = uuid()
        assertEquals(2L, repo.moveTaskCategory(taskId, category, move, 1, due + 1))
        assertEquals(2L, repo.moveTaskCategory(taskId, category, move, 1, due + 2))
        assertEquals(3L, repo.moveTaskCategory(taskId, null, uuid(), 2, due + 3))
        assertNull(repo.task(taskId)?.categoryId)

        val complete = uuid()
        assertEquals(1, repo.completeDueOccurrences(taskId, due, complete, 3, due + 4, zone))
        assertEquals(1, repo.completeDueOccurrences(taskId, due, complete, 3, due + 8, zone))
        assertEquals("COMPLETED", repo.item(first.id)?.status)
        assertEquals("PENDING", repo.item(future.id)?.status)
        assertEquals(future.next, repo.wake().due)
        assertEquals(due + 4, repo.history("COMPLETED").single().handledAt)
        assertTrue(repo.history("MISSED").isEmpty())
    }

    @Test fun backupRestoresRulesExceptionsHistorySettingsAndWake() {
        val category = repo.labels().getValue("categories").first().id
        val tag = repo.saveLabel(LabelKind.TAG, null, "习惯", now)
        val taskId = repo.create(task("ALARM").copy(recurrence = dailyRule(), categoryId = category, tagIds = listOf(tag)), uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val first = repo.list().first()
        assertTrue(repo.mutate(first.id, uuid(), due + 1, expectedRevision = first.revision))
        val second = repo.list().last()
        val moved = LocalDateTime.parse("2027-01-02T23:30:00")
        assertTrue(repo.override(second.id, OccurrenceOverride.Move(moved), uuid(), second.revision, due + 2, zone))
        repo.saveThemeMode("DARK", due + 3)
        repo.rememberDeviceTone("synthetic-test", "content://local-only/ringtone", "设备设置", due + 4)
        val source = BackupArchive(db, context)
        val exported = source.export(true, "0.1.0", due + 5)
        assertFalse(exported.bytes.decodeToString().contains("content://local-only"))
        assertFalse(exported.bytes.decodeToString().contains("scheduled_wake"))
        val tasksOnly = source.decode(source.export(false, "0.1.0", due + 5).bytes.inputStream())
        assertEquals(0, tasksOnly.data.getJSONArray("alert_attempts").length())
        assertEquals(1, tasksOnly.data.getJSONArray("occurrence_overrides").length())
        assertEquals(repo.list().count { !it.inHistory || it.status == "SKIPPED" }, tasksOnly.data.getJSONArray("occurrences").length())

        ReminderDatabase(context, name = null).use { destination ->
            val receiver = BackupArchive(destination, context)
            val target = ReminderRepository(destination)
            val decoded = receiver.decode(exported.bytes.inputStream())
            val initial = receiver.inspect(decoded)
            assertEquals(1, initial.counts["tasks"])
            assertEquals(repo.list().size, initial.counts["occurrences"])
            val otherZone = ZoneId.of("Asia/Tokyo")
            val restored = receiver.apply(decoded, initial.token, BackupMode.REPLACE, BackupConflictPolicy.KEEP_LOCAL, due + 6) { ids ->
                target.restoreImportedTasks(ids, due + 6, otherZone)
            }
            assertEquals(1, restored.importedTasks)
            assertEquals("DARK", target.themeMode())
            assertEquals(category, target.task(taskId)?.categoryId)
            assertEquals(listOf(tag), target.task(taskId)?.tagIds)
            assertEquals("COMPLETED", target.item(first.id)?.status)
            assertEquals("MOVE", target.item(second.id)?.overrideKind)
            assertEquals(resolveLocal(moved, otherZone), target.wake().due)

            val secondPreview = receiver.inspect(decoded)
            val merge = receiver.apply(decoded, secondPreview.token, BackupMode.MERGE, BackupConflictPolicy.KEEP_LOCAL, due + 7) { ids ->
                target.restoreImportedTasks(ids, due + 7, otherZone)
            }
            assertEquals(0, merge.importedTasks)
            assertEquals(1, target.tasks().size)
            assertEquals(repo.list().size, target.list().size)
        }
    }

    @Test fun mergePreviewsPlanConflictsAndKeepsDistinctSameNameLabels() {
        val tag = repo.saveLabel(LabelKind.TAG, null, "同名", now)
        val taskId = repo.create(task("NOTIFICATION").copy(tagIds = listOf(tag)), uuid(), now, zone)
        val archive = BackupArchive(db, context)
        val bytes = archive.export(true, "0.1.0", now).bytes
        ReminderDatabase(context, name = null).use { destination ->
            val target = ReminderRepository(destination)
            val receiver = BackupArchive(destination, context)
            val localTag = target.saveLabel(LabelKind.TAG, null, "同名", now)
            val imported = receiver.decode(bytes.inputStream())
            fun merge(policy: BackupConflictPolicy, preview: BackupInspection = receiver.inspect(imported)): BackupApplied =
                receiver.apply(imported, preview.token, BackupMode.MERGE, policy, now + 1) { ids ->
                    target.restoreImportedTasks(ids, now + 1, zone)
                }
            val initial = receiver.inspect(imported)
            assertEquals(1, initial.renamedLabels)
            assertEquals(1, merge(BackupConflictPolicy.KEEP_LOCAL, initial).renamedLabels)
            val tags = target.labels().getValue("tags")
            assertEquals(setOf(tag, localTag), tags.map { it.id }.toSet())
            assertEquals(listOf(tag), target.task(taskId)?.tagIds)
            assertEquals(0, merge(BackupConflictPolicy.KEEP_LOCAL).importedTasks)
            assertEquals(tags, target.labels().getValue("tags"))

            val item = target.list().single()
            assertTrue(target.mutate(item.id, uuid(), due + 1, expectedRevision = item.revision))
            val conflict = receiver.inspect(imported)
            assertTrue(conflict.conflicts.any { it.group == "计划及期次" })
            assertEquals(0, merge(BackupConflictPolicy.KEEP_LOCAL, conflict).importedTasks)
            assertEquals("COMPLETED", target.item(item.id)?.status)
            assertEquals(1, merge(BackupConflictPolicy.USE_IMPORTED).importedTasks)
            assertEquals("PENDING", target.item(item.id)?.status)
            assertTrue(requireNotNull(target.item(item.id)).revision > item.revision + 1L)
            assertEquals(0, merge(BackupConflictPolicy.USE_IMPORTED).importedTasks)
        }
    }

    @Test fun invalidBackupAndFailedReplaceLeaveExistingDatabaseIntact() {
        val taskId = repo.create(task("ALARM"), uuid(), now, zone)
        val archive = BackupArchive(db, context)
        val before = repo.wake()
        val good = archive.export(true, "0.1.0", now)
        val wrongVersion = good.bytes.decodeToString().replace("\"formatVersion\":2", "\"formatVersion\":99")
        assertThrows(IllegalArgumentException::class.java) { archive.decode(wrongVersion.byteInputStream()) }
        val corrupt = good.bytes.decodeToString().replace("测试提醒", "改动内容")
        assertThrows(IllegalArgumentException::class.java) { archive.decode(corrupt.byteInputStream()) }
        val nested = "[".repeat(25) + "]".repeat(25)
        assertThrows(IllegalArgumentException::class.java) { archive.decode(nested.byteInputStream()) }
        val imported = archive.decode(good.bytes.inputStream())
        val preview = archive.inspect(imported)
        assertThrows(IllegalStateException::class.java) {
            archive.apply(imported, preview.token, BackupMode.REPLACE, BackupConflictPolicy.KEEP_LOCAL, now + 1) {
                error("injected restore failure")
            }
        }
        assertEquals(taskId, repo.tasks().single().id)
        assertEquals(before, repo.wake())
        assertTrue(repo.pendingNotificationCancellations().isEmpty())
    }

    @Test fun calendarShowsShortMonthsAndMaterializesOnlyWhenOpeningAnOccurrence() {
        val monthly = JSONObject("""{"version":2,"frequency":"MONTHLY","interval":1,"monthPattern":{"kind":"DAY_OF_MONTH","day":31}}""")
        val taskId = repo.create(task("ALARM").copy(date = LocalDate.of(2027, 1, 31), recurrence = monthly), uuid(), now, zone)
        val originalWake = repo.wake()
        val january = repo.list().single()
        val february = YearMonth.of(2027, 2)
        val projection = repo.calendar(february, now, zone).single()
        assertEquals("2027-02-28T22:55:00", projection.local)
        assertNull(projection.occurrenceId)
        assertEquals(originalWake, repo.wake())
        assertEquals(1, repo.list().size)

        val february28 = LocalDate.of(2027, 2, 28)
        val id = repo.materializeCalendarOccurrence(taskId, projection.segmentId, february28, now, zone)
        assertEquals(id, repo.materializeCalendarOccurrence(taskId, projection.segmentId, february28, now + 1, zone))
        assertEquals(january.due, repo.wake().due)
        assertEquals(id, repo.calendar(february, now, zone).single().occurrenceId)

        val saved = requireNotNull(repo.item(id))
        val movedTo = LocalDateTime.parse("2027-03-02T10:00:00")
        assertTrue(repo.override(id, OccurrenceOverride.Move(movedTo), uuid(), saved.revision, now, zone))
        assertTrue(repo.calendar(february, now, zone).isEmpty())
        val march = repo.calendar(YearMonth.of(2027, 3), now, zone)
        assertEquals(listOf("2027-03-02T10:00:00", "2027-03-31T22:55:00"), march.map { it.local })
        assertEquals("MOVE", march.first().overrideKind)
        assertEquals("2027-02-28T22:55:00", march.first().nominal)

        assertTrue(repo.override(january.id, OccurrenceOverride.Skip(""), uuid(), january.revision, now, zone))
        val skipped = repo.calendar(YearMonth.of(2027, 1), now, zone).single()
        assertEquals(january.id, skipped.occurrenceId)
        assertEquals("SKIPPED", skipped.status)
    }

    @Test fun oneTimeCreationAndCompletionAreIdempotent() {
        val create = uuid()
        assertEquals(repo.create(task("ALARM"), create, now, zone), repo.create(task("ALARM"), create, now, zone))
        val before = repo.wake()
        val batch = repo.claimDue(before.generation, due, zone)
        assertNotNull(batch.startedSession)
        assertNull(repo.claimDue(before.generation, due, zone).startedSession)
        val item = repo.list().single()
        assertEquals("PENDING", item.status)
        assertEquals(ms("2027-01-02T07:00:00"), item.next)
        val command = uuid()
        assertTrue(repo.mutate(item.id, command, due + 1, expectedRevision = item.revision))
        assertFalse(repo.mutate(item.id, command, due + 2, expectedRevision = item.revision))
        assertFalse(repo.mutate(item.id, uuid(), due + 3, due + 100, item.revision))
        assertEquals("COMPLETED", repo.item(item.id)?.status)
        assertNull(repo.wake().due)
        assertNull(repo.session(due + 4))
    }

    @Test fun concurrentCompletionAndSnoozeOnlyChangeOneRevisionAndPreserveTheNextOccurrence() {
        repo.create(task("ALARM").copy(recurrence = dailyRule()), uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val current = repo.list().first()
        val next = repo.list().last()
        val snoozedUntil = due + 300_000L
        val completeCommand = uuid()
        val snoozeCommand = uuid()
        val (completed, snoozed) = race(
            { repo.mutate(current.id, completeCommand, due + 1, expectedRevision = current.revision, zone = zone) },
            { repo.mutate(current.id, snoozeCommand, due + 1, snoozedUntil, current.revision, zone) },
        )
        assertTrue(completed xor snoozed)
        val updated = requireNotNull(repo.item(current.id))
        assertEquals(current.revision + 1, updated.revision)
        assertEquals(if (completed) "COMPLETED" else "SNOOZED", updated.status)
        assertEquals(if (completed) null else snoozedUntil, updated.next)
        val unchanged = requireNotNull(repo.item(next.id))
        assertEquals(next.revision, unchanged.revision)
        assertEquals(next.status, unchanged.status)
        assertEquals(next.next, unchanged.next)
        assertEquals(next.due, unchanged.due)
        assertEquals(if (completed) next.next else snoozedUntil, repo.wake().due)
        assertEquals(2, repo.list().size)
        assertNull(repo.session(due + 2))
        assertFalse(repo.mutate(current.id, completeCommand, due + 2, expectedRevision = current.revision, zone = zone))
        assertFalse(repo.mutate(current.id, snoozeCommand, due + 2, snoozedUntil, current.revision, zone))
    }

    @Test fun concurrentWakeBroadcastsDeliverEverySameTimeNotificationOnce() {
        val tasks = (1..3).map { repo.create(task("NOTIFICATION"), uuid(), now, zone) }
        val generation = repo.wake().generation
        val batches = race({ repo.claimDue(generation, due, zone) }, { repo.claimDue(generation, due, zone) })
        assertEquals(listOf(0, 3), batches.map { it.notifications.size }.sorted())
        val delivered = batches.flatMap { it.notifications }
        assertEquals(tasks.toSet(), delivered.map { it.taskId }.toSet())
        assertEquals(3, delivered.map { it.id }.distinct().size)
        assertTrue(batches.all { it.startedSession == null })
        assertTrue(repo.list().all { it.delivered == 1 })
        assertNull(repo.wake().due)
    }

    private fun <T> race(first: () -> T, second: () -> T): List<T> {
        val workers = Executors.newFixedThreadPool(2)
        val ready = CountDownLatch(2)
        val start = CountDownLatch(1)
        try {
            val futures = listOf(first, second).map { work ->
                workers.submit<T> {
                    ready.countDown()
                    check(start.await(5, TimeUnit.SECONDS))
                    work()
                }
            }
            assertTrue(ready.await(5, TimeUnit.SECONDS))
            start.countDown()
            return futures.map { it.get(10, TimeUnit.SECONDS) }
        } finally {
            workers.shutdownNow()
        }
    }

    @Test fun simultaneousAlarmsShareOneSessionAndDoNotAbsorbNormalNotification() {
        repo.create(task("ALARM"), uuid(), now, zone)
        repo.create(task("ALARM"), uuid(), now, zone)
        repo.create(task("NOTIFICATION"), uuid(), now, zone)
        val wake = repo.wake()
        assertEquals("ALARM", wake.mode)
        val batch = repo.claimDue(wake.generation, due, zone)
        assertEquals(1, batch.notifications.size)
        val session = requireNotNull(repo.session(due))
        assertEquals(batch.startedSession, session.id)
        assertEquals(2, session.items.size)
        val item = session.items.first().item
        repo.mutate(item.id, uuid(), due + 1, due + 30 * 60_000L, item.revision)
        assertEquals(1, repo.session(due + 2)?.items?.size)
        assertNull(repo.session(due + 60_001L))
        assertEquals("SNOOZED", repo.item(item.id)?.status)
        assertEquals(due + 30 * 60_000L, repo.wake().due)
        assertNotNull(repo.claimDue(repo.wake().generation, due + 30 * 60_000L, zone).startedSession)
    }

    @Test fun recurrenceAdvancesEvenWhileOldOccurrenceIsStillPending() {
        val rule = JSONObject("""{"version":2,"frequency":"DAILY","interval":1,"end":{"kind":"COUNT","count":2}}""")
        repo.create(task("NOTIFICATION").copy(recurrence = rule), uuid(), now, zone)
        assertEquals(1, repo.claimDue(repo.wake().generation, due, zone).notifications.size)
        val first = repo.list().first()
        val secondDue = ms("2027-01-02T22:55:00")
        assertEquals(secondDue, repo.wake().due)
        assertEquals(1, repo.claimDue(repo.wake().generation, secondDue, zone).notifications.size)
        assertEquals(listOf("PENDING", "PENDING"), repo.list().map { it.status })
        assertTrue(repo.mutate(first.id, uuid(), secondDue + 1, expectedRevision = first.revision, zone = zone))
        assertEquals(listOf("COMPLETED", "PENDING"), repo.list().map { it.status })
        assertNull(repo.wake().due)
    }

    @Test fun optInNotificationRepeatsRespectQuietHoursButExplicitSnoozeDoesNot() {
        repo.create(task("NOTIFICATION").copy(settings = JSONObject("""{"repeatNotification":true,"notificationRepeatMinutes":10}""")), uuid(), now, zone)
        assertEquals(1, repo.claimDue(repo.wake().generation, due, zone).notifications.size)
        val delayedRetry = ms("2027-01-02T07:00:00")
        assertEquals(delayedRetry, repo.wake().due)
        val sent = repo.list().single()
        val snooze = ms("2027-01-01T23:25:00")
        assertTrue(repo.mutate(sent.id, uuid(), due + 1, snooze, sent.revision, zone))
        assertEquals(snooze, repo.wake().due)
        val batch = repo.claimDue(repo.wake().generation, snooze, zone)
        assertEquals(listOf(sent.id), batch.notifications.map { it.id })
        assertNull(batch.startedSession)
        assertEquals(delayedRetry, repo.wake().due)
        val pending = requireNotNull(repo.item(sent.id))
        assertTrue(repo.mutate(sent.id, uuid(), snooze + 1, expectedRevision = pending.revision, zone = zone))
        assertNull(repo.wake().due)
    }

    @Test fun changingDefaultsReplansInheritedRetriesAndLeavesManualAndTaskOverridesIntact() {
        val global = repo.create(task("ALARM"), uuid(), now, zone)
        val custom = repo.create(task("ALARM").copy(settings = JSONObject("""{"autoRepeatIntervalMinutes":15,"quietHoursOverride":{"enabled":false,"start":"00:00:00","end":"00:00:00"},"ringingDurationSeconds":30,"vibrate":false}""")), uuid(), now, zone)
        val manual = repo.create(task("ALARM"), uuid(), now, zone)
        val before = repo.list().single { it.taskId == manual }
        val snooze = due + 30 * 60_000L
        assertTrue(repo.mutate(before.id, uuid(), now, snooze, before.revision, zone))
        repo.claimDue(repo.wake().generation, due, zone)
        val command = uuid()
        val settings = JSONObject("""{"ringingDurationSeconds":20,"autoRepeatIntervalMinutes":8,"quietHoursOverride":{"enabled":false,"start":"23:00:00","end":"07:00:00"}}""")
        assertEquals(1L, repo.updateAlertDefaults(settings, command, 0, due + 1, zone))
        assertEquals(1L, repo.updateAlertDefaults(settings, command, 0, due + 2, zone))
        assertEquals(due + 8 * 60_000L, repo.list().single { it.taskId == global }.next)
        assertEquals(due + 15 * 60_000L, repo.list().single { it.taskId == custom }.next)
        assertEquals(snooze, repo.item(before.id)?.next)
        val session = requireNotNull(repo.session(due + 2))
        assertEquals(due + 60_000L, session.items.single { it.item.taskId == global }.stopAt)
        assertEquals(due + 30_000L, session.items.single { it.item.taskId == custom }.stopAt)
        val newStart = due + 8 * 60_000L
        repo.claimDue(repo.wake().generation, newStart, zone)
        assertEquals(newStart + 20_000L, repo.session(newStart)?.items?.single()?.stopAt)
    }

    @Test fun editingOnlyNotificationPolicyCanEnableAndDisableRepeatOnAnExistingIncompleteOnce() {
        val original = task("NOTIFICATION")
        val id = repo.create(original, uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val item = repo.list().single()
        assertNull(item.next)
        val policy = PlanEdit(original.copy(settings = JSONObject("""{"repeatNotification":true,"notificationRepeatMinutes":3}""")), null, false)
        val preview = repo.previewEdit(id, policy, 1, due + 1, zone)
        assertFalse(preview.rebuild)
        assertTrue(preview.policyChanged)
        repo.editTask(id, policy, preview.token, uuid(), 1, due + 1, zone)
        assertEquals(due + 3 * 60_000L, repo.item(item.id)?.next)
        val disable = PlanEdit(original, null, false)
        val disabled = repo.previewEdit(id, disable, 2, due + 2, zone)
        repo.editTask(id, disable, disabled.token, uuid(), 2, due + 2, zone)
        assertEquals("PENDING", repo.item(item.id)?.status)
        assertNull(repo.wake().due)
    }

    @Test fun missingDeviceToneFallsBackToConfiguredSystemAlarmAndRespectsSilentDefault() {
        val missing = "android-tone:" + "a".repeat(64)
        val tones = DeviceAlarmTones(context, repo)
        assertEquals(false, tones.option(missing)["available"])
        val configured = alarmPlaybackPlan(missing, tones.uri(missing), true, context.packageName)
        assertEquals("ALARM_TONE_FALLBACK", configured.sources.first().warning)
        assertEquals("ALARM_SYSTEM_TONE_FALLBACK", configured.sources.last().warning)
        assertEquals("android.resource", configured.sources.last().uri.scheme)
        val silent = alarmPlaybackPlan(missing, null, false, context.packageName)
        assertTrue(silent.sources.isEmpty())
        assertEquals("ALARM_DEFAULT_TONE_SILENT", silent.unavailable)
    }

    @Test fun recurrenceContinuesWhenAnInitialOccurrenceIsSnoozedPastTheNextDay() {
        val rule = JSONObject("""{"version":2,"frequency":"DAILY","interval":1}""")
        repo.create(task("ALARM").copy(recurrence = rule), uuid(), now, zone)
        val first = repo.list().single()
        val later = ms("2027-01-03T23:10:00")
        assertTrue(repo.mutate(first.id, uuid(), now, later, first.revision, zone))
        assertEquals(later, repo.item(first.id)?.next)
        assertEquals(ms("2027-01-02T22:55:00"), repo.wake().due)
        assertEquals(2, repo.list().size)
    }

    @Test fun movedAndSkippedOccurrencesKeepTheirIdentityAndDoNotShiftTheRule() {
        val rule = JSONObject("""{"version":2,"frequency":"DAILY","interval":1}""")
        repo.create(task("ALARM").copy(recurrence = rule), uuid(), now, zone)
        val occurrence = repo.list().single()
        val third = LocalDateTime.parse("2027-01-03T21:30:00")
        assertTrue(repo.override(occurrence.id, OccurrenceOverride.Move(third), uuid(), occurrence.revision, now, zone))
        val moved = requireNotNull(repo.item(occurrence.id))
        assertEquals(resolveLocal(third, zone), moved.next)
        assertEquals(due, moved.nominalDue)
        assertEquals(ms("2027-01-02T22:55:00"), repo.wake().due)
        val skip = uuid()
        assertTrue(repo.override(moved.id, OccurrenceOverride.Skip(""), skip, moved.revision, now, zone))
        assertFalse(repo.override(moved.id, OccurrenceOverride.Skip(""), skip, moved.revision, now, zone))
        val skipped = requireNotNull(repo.item(moved.id))
        assertEquals("SKIPPED", skipped.status)
        assertNull(skipped.next)
        assertTrue(repo.override(skipped.id, OccurrenceOverride.Undo(false), uuid(), skipped.revision, now, zone))
        assertEquals(due, repo.wake().due)
        assertEquals(2, repo.list().size)
    }

    @Test fun bootMarksElapsedInitialAndRearmsFutureWithoutCatchup() {
        repo.create(task("ALARM"), uuid(), now, zone)
        repo.create(task("ALARM").copy(date = day.plusDays(1)), uuid(), now, zone)
        repo.restore(due + 1, zone, afterBoot = true, recalculateLocal = true)
        assertEquals(listOf("MISSED", "PENDING"), repo.list().map { it.status })
        assertEquals(ms("2027-01-02T22:55:00"), repo.wake().due)
    }

    @Test fun revokedExactPermissionKeepsPlanAndRetriesAfterGrant() {
        repo.create(task("ALARM"), uuid(), now, zone)
        val os = FakeScheduler()
        val coordinator = NextWakeCoordinator(repo, os)
        assertEquals("SCHEDULED", coordinator.reconcile(now, emptyList()).state)
        assertEquals(due, os.armed?.due)
        os.allowed = false
        assertEquals("ERROR", coordinator.reconcile(now, emptyList()).state)
        assertNull(os.armed)
        assertEquals(due, repo.wake().due)
        os.allowed = true
        assertEquals("SCHEDULED", coordinator.reconcile(now, emptyList()).state)
        assertEquals(due, os.armed?.due)
    }

    @Test fun pauseRemovesOnlyThatTaskFromRingingAndResumeKeepsHistoryAndBacklog() {
        val rule = JSONObject("""{"version":2,"frequency":"DAILY","interval":1}""")
        val target = repo.create(task("ALARM").copy(recurrence = rule), uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val completed = repo.list().first()
        assertTrue(repo.mutate(completed.id, uuid(), due + 1, expectedRevision = completed.revision, zone = zone))
        val second = ms("2027-01-02T22:55:00")
        val other = repo.create(task("ALARM").copy(date = day.plusDays(1)), uuid(), due + 2, zone)
        repo.claimDue(repo.wake().generation, second, zone)
        val backlog = repo.list().single { it.taskId == target && it.due == second }
        val future = repo.list().single { it.taskId == target && it.due > second }
        val staleWake = repo.wake().generation
        val command = uuid()
        assertEquals(2L, repo.changeTaskState(target, TaskCommand.PAUSE, command, 1, second + 1, zone))
        assertEquals(2L, repo.changeTaskState(target, TaskCommand.PAUSE, command, 1, second + 2, zone))
        assertEquals(listOf(other), repo.session(second + 3)?.items?.map { it.item.taskId })
        assertTrue(repo.pendingNotificationCancellations().contains(backlog.id))
        assertFalse(repo.pendingNotificationCancellations().contains(repo.list().single { it.taskId == other }.id))
        assertFalse(repo.mutate(backlog.id, uuid(), second + 4, expectedRevision = backlog.revision, zone = zone))
        assertNull(repo.claimDue(staleWake, second + 5, zone).startedSession)
        val resumeAt = ms("2027-01-04T12:00:00")
        repo.restore(resumeAt, zone, afterBoot = true, recalculateLocal = true)
        assertEquals("PENDING", repo.item(future.id)?.status)
        assertThrows(TaskRevisionConflict::class.java) {
            repo.changeTaskState(target, TaskCommand.RESUME, uuid(), 1, resumeAt, zone)
        }
        assertEquals(3L, repo.changeTaskState(target, TaskCommand.RESUME, uuid(), 2, resumeAt, zone))
        val resumed = requireNotNull(repo.task(target))
        assertEquals(ms("2027-01-04T22:55:00"), resumed.nextAlert)
        assertEquals("COMPLETED", repo.item(completed.id)?.status)
        for (old in listOf(backlog, future)) {
            assertEquals("PENDING", repo.item(old.id)?.status)
            assertNull(repo.item(old.id)?.next)
        }
    }

    @Test fun terminationSoftDeletionAndPurgeHaveSeparateEffects() {
        val taskId = repo.create(task("NOTIFICATION").copy(recurrence = JSONObject("""{"version":2,"frequency":"DAILY","interval":1}""")), uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val done = repo.list().first()
        assertTrue(repo.mutate(done.id, uuid(), due + 1, expectedRevision = done.revision, zone = zone))
        val future = repo.list().last()
        assertThrows(IllegalArgumentException::class.java) {
            repo.changeTaskState(taskId, TaskCommand.PURGE, uuid(), 1, due + 2, zone)
        }
        assertEquals(2L, repo.changeTaskState(taskId, TaskCommand.TERMINATE, uuid(), 1, due + 2, zone))
        assertEquals("TERMINATED", repo.task(taskId)?.lifecycle)
        assertNull(repo.wake().due)
        assertFalse(repo.mutate(future.id, uuid(), due + 3, future.due + 60_000L, repo.item(future.id)?.revision, zone))
        assertEquals(3L, repo.changeTaskState(taskId, TaskCommand.DELETE, uuid(), 2, due + 3, zone))
        assertEquals("DELETED", repo.task(taskId)?.lifecycle)
        assertEquals(listOf(done.id), repo.list().map { it.id })
        assertNull(repo.item(future.id))
        val purge = uuid()
        assertEquals(4L, repo.changeTaskState(taskId, TaskCommand.PURGE, purge, 3, due + 4, zone))
        assertEquals(4L, repo.changeTaskState(taskId, TaskCommand.PURGE, purge, 3, due + 5, zone))
        assertNull(repo.task(taskId))
        assertNull(repo.item(done.id))
        assertTrue(repo.pendingNotificationCancellations().contains(future.id))
        db.close()
        ReminderDatabase(context, name).use { reopened ->
            val restarted = ReminderRepository(reopened)
            assertTrue(restarted.pendingNotificationCancellations().contains(future.id))
            restarted.acknowledgeNotificationCancellation(future.id)
            assertFalse(restarted.pendingNotificationCancellations().contains(future.id))
            assertNull(restarted.task(taskId))
        }
    }

    @Test fun pausedFutureSnoozeSurvivesResumeAndUnfiredPastOnceStaysManuallyActionable() {
        val snoozedTask = repo.create(task("NOTIFICATION"), uuid(), now, zone)
        val occurrence = repo.list().single()
        val later = due + 120_000L
        assertTrue(repo.mutate(occurrence.id, uuid(), now, later, occurrence.revision, zone))
        val elapsedTask = repo.create(task("ALARM"), uuid(), now, zone)
        repo.changeTaskState(snoozedTask, TaskCommand.PAUSE, uuid(), 1, now, zone)
        repo.changeTaskState(elapsedTask, TaskCommand.PAUSE, uuid(), 1, now, zone)
        assertNull(repo.wake().due)
        repo.changeTaskState(elapsedTask, TaskCommand.RESUME, uuid(), 2, due + 1, zone)
        assertEquals("PENDING", repo.list().single { it.taskId == elapsedTask }.status)
        assertNull(repo.wake().due)
        repo.changeTaskState(snoozedTask, TaskCommand.RESUME, uuid(), 2, due + 1, zone)
        assertEquals("SNOOZED", repo.item(occurrence.id)?.status)
        assertEquals(later, repo.wake().due)
    }

    @Test fun editWholePlanPreservesHistoryAndSchedulePolicyOfOlderBacklog() {
        val original = task("ALARM").copy(recurrence = dailyRule())
        val id = repo.create(original, uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val completed = repo.list().first()
        repo.mutate(completed.id, uuid(), due + 1, expectedRevision = completed.revision, zone = zone)
        val nextDue = ms("2027-01-02T22:55:00")
        repo.claimDue(repo.wake().generation, nextDue, zone)
        val oldestOpen = repo.list().single { it.due == nextDue }
        val previousFuture = repo.list().last()
        val oldWake = repo.wake().generation
        val updated = original.copy(title = "修改后的标题", mode = "NOTIFICATION", time = LocalTime.of(10, 0))
        val request = PlanEdit(updated, null, false)
        val preview = repo.previewEdit(id, request, 1, nextDue + 1, zone)
        assertEquals(1, preview.affectedCount)
        assertEquals(ms("2027-01-03T10:00:00"), preview.dates.first().utcMs)
        val command = uuid()
        assertEquals(2L, repo.editTask(id, request, preview.token, command, 1, nextDue + 2, zone))
        assertEquals(2L, repo.editTask(id, request, preview.token, command, 1, nextDue + 3, zone))
        assertEquals("测试提醒", repo.item(completed.id)?.title)
        assertEquals(due, repo.item(completed.id)?.nominalDue)
        assertEquals("ALARM", repo.item(oldestOpen.id)?.mode)
        assertEquals(oldestOpen.next, repo.item(oldestOpen.id)?.next)
        assertNull(repo.item(previousFuture.id))
        assertTrue(repo.pendingNotificationCancellations().contains(previousFuture.id))
        assertNull(repo.claimDue(oldWake, previousFuture.due, zone).startedSession)
        assertEquals("NOTIFICATION", repo.list().single { it.due == ms("2027-01-03T10:00:00") }.mode)
        assertEquals("修改后的标题", repo.task(id)?.title)
    }

    @Test fun splitUsesNominalCycleBoundaryAndDoesNotDuplicateSkippedFutureDate() {
        val original = task("NOTIFICATION").copy(recurrence = dailyRule())
        val id = repo.create(original, uuid(), now, zone)
        val first = repo.list().single()
        val skipAt = LocalDateTime.parse("2027-01-03T21:00:00")
        repo.override(first.id, OccurrenceOverride.Move(skipAt), uuid(), first.revision, now, zone)
        val second = repo.list().first { it.id != first.id }
        repo.override(second.id, OccurrenceOverride.Skip("已出门"), uuid(), second.revision, now, zone)
        val request = PlanEdit(original.copy(time = LocalTime.of(21, 0)), second.id, true)
        val preview = repo.previewEdit(id, request, 1, now, zone)
        assertEquals("2027-01-02", preview.boundary.toString())
        assertEquals(1, preview.affectedCount)
        assertEquals(ms("2027-01-03T21:00:00"), preview.dates.first().utcMs)
        repo.editTask(id, request, preview.token, uuid(), 1, now + 1, zone)
        assertEquals("SKIPPED", repo.item(second.id)?.status)
        assertEquals("已出门", repo.item(second.id)?.skipReason)
        assertEquals(now, repo.item(second.id)?.skippedAt)
        assertEquals(ms("2027-01-03T21:00:00"), repo.item(first.id)?.next)
        assertEquals(2, repo.list().count { it.next == ms("2027-01-03T21:00:00") })
        assertEquals(LocalDate.parse("2027-01-02"), repo.task(id)?.segment?.from)
        assertEquals(1, repo.list().count { it.nominalDue == second.nominalDue })

        val calendar = repo.calendar(YearMonth.of(2027, 1), now, zone)
        assertEquals("SKIPPED", calendar.single { it.local.startsWith("2027-01-02") }.status)
        assertEquals(2, calendar.count { it.local == "2027-01-03T21:00:00" })
        assertEquals("2027-01-04T21:00:00", calendar.single { it.local.startsWith("2027-01-04") }.local)
    }

    @Test fun editCanReplaceBacklogButRejectsAnOutdatedImpactPreview() {
        val original = task("NOTIFICATION").copy(recurrence = dailyRule())
        val id = repo.create(original, uuid(), now, zone)
        repo.claimDue(repo.wake().generation, due, zone)
        val first = repo.list().first()
        val metadata = PlanEdit(original.copy(title = "新标题"), null, false)
        val metadataPreview = repo.previewEdit(id, metadata, 1, due + 1, zone)
        assertFalse(metadataPreview.rebuild)
        repo.editTask(id, metadata, metadataPreview.token, uuid(), 1, due + 2, zone)
        assertEquals("新标题", repo.item(first.id)?.title)
        val edit = PlanEdit(original.copy(time = LocalTime.NOON), null, true)
        val stale = repo.previewEdit(id, edit, 2, due + 3, zone)
        assertTrue(repo.mutate(first.id, uuid(), due + 4, expectedRevision = first.revision, zone = zone))
        assertThrows(TaskRevisionConflict::class.java) {
            repo.editTask(id, edit, stale.token, uuid(), 2, due + 5, zone)
        }
        val fresh = repo.previewEdit(id, edit, 2, due + 5, zone)
        assertEquals(1, fresh.affectedCount)
        repo.editTask(id, edit, fresh.token, uuid(), 2, due + 6, zone)
        assertEquals("新标题", repo.item(first.id)?.title)
        assertEquals("COMPLETED", repo.item(first.id)?.status)
    }

    @Test fun schemaUpgradePreservesHistoryAndOverrides() {
        val customCategory = uuid()
        ReminderDatabase(context, name, 1).use { old ->
            val taskId = uuid()
            val segmentId = uuid()
            val local = "2027-01-01T22:55:00"
            val sql = old.writableDatabase
            sql.execSQL("INSERT INTO categories(id,name,created_at_ms,updated_at_ms) VALUES(?,'工作',?,?)", arrayOf(customCategory, now, now))
            sql.execSQL("INSERT INTO tasks(id,title,mode,created_at_ms,updated_at_ms,category_id) VALUES(?,?,'NOTIFICATION',?,?,?)", arrayOf<Any>(taskId, "测试提醒", now, now, customCategory))
            sql.execSQL("INSERT INTO task_rule_segments(id,task_id,anchor_local_date,local_time,rule_json,effective_from_local_date,created_at_ms,updated_at_ms) VALUES(?,?,'2027-01-01','22:55:00',?,'2027-01-01',?,?)", arrayOf<Any>(segmentId, taskId, """{"version":2,"frequency":"ONCE","interval":1}""", now, now))
            sql.execSQL("""INSERT INTO occurrences(id,task_id,rule_segment_id,cycle_key,title_snapshot,nominal_local_datetime,effective_local_datetime,
                nominal_due_at_ms,effective_due_at_ms,status,completed_at_ms,created_at_ms,updated_at_ms)
                VALUES(?,?,?,'ONCE','测试提醒',?,?,?,?,'COMPLETED',?,?,?)""", arrayOf<Any>(uuid(), taskId, segmentId, local, local, due, due, due, now, now))
            sql.execSQL(
                """INSERT INTO occurrence_overrides(id,task_id,rule_segment_id,cycle_key,kind,created_at_ms,updated_at_ms)
                   SELECT ?,task_id,id,'ONCE','SKIP',?,? FROM task_rule_segments WHERE task_id=?""",
                arrayOf(uuid(), now, now, taskId),
            )
        }
        assertEquals("COMPLETED", repo.list().single().status)
        db.readableDatabase.rawQuery("SELECT kind FROM occurrence_overrides", null).use {
            assertTrue(it.moveToFirst())
            assertEquals("SKIP", it.getString(0))
        }
        assertEquals(6, db.readableDatabase.version)
        assertEquals(customCategory, repo.tasks().single().categoryId)
        assertEquals(customCategory, repo.labels().getValue("categories").single { it.name == "工作" }.id)
        assertTrue(repo.pendingNotificationCancellations().isEmpty())
    }

    private fun task(mode: String) = NewTask("测试提醒", "", mode, day, time)
    private fun dailyRule() = JSONObject("""{"version":2,"frequency":"DAILY","interval":1}""")
    private fun ms(local: String) = resolveLocal(LocalDateTime.parse(local), zone)

    private class FakeScheduler : WakeScheduler {
        var allowed = true
        var armed: Wake? = null
        override fun canScheduleExact() = allowed
        override fun cancel() { armed = null }
        override fun arm(wake: Wake) { armed = wake }
    }
}
