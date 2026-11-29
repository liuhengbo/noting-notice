package com.notingnotice.reminder.nativebridge

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class RuleEngineTest {
    @Test fun sharedRecurrenceVectors() {
        val content = requireNotNull(javaClass.getResourceAsStream("/recurrence_vectors.json")).bufferedReader().use { it.readText() }
        val vectors = JSONObject(content).getJSONArray("cases")
        for (index in 0 until vectors.length()) {
            val vector = vectors.getJSONObject(index)
            val id = vector.getString("id")
            val expected = vector.getJSONArray("expectedLocalDates")
            val start = LocalDate.parse(vector.getString("anchorLocalDate"))
            val days = RuleEngine.dates(
                start, RuleSpec.parse(vector.getJSONObject("rule")), vector.optInt("limit", expected.length()),
                vector.optionalDate("fromLocalDate") ?: start,
                vector.optionalDate("effectiveFromLocalDate") ?: start,
                vector.optionalDate("effectiveUntilExclusiveLocalDate"),
            )
            assertEquals(id, (0 until expected.length()).map(expected::getString), days.map(LocalDate::toString))
            if (vector.has("expectedUtc")) {
                val zone = ZoneId.of(vector.getString("zoneId"))
                val time = LocalTime.parse(vector.getString("localTime"))
                val expectedUtc = vector.getJSONArray("expectedUtc")
                assertEquals(id, (0 until expectedUtc.length()).map { Instant.parse(expectedUtc.getString(it)).toEpochMilli() },
                    days.map { resolveLocal(it.atTime(time), zone) })
            }
        }
    }

    private fun JSONObject.optionalDate(key: String): LocalDate? = if (has(key)) LocalDate.parse(getString(key)) else null
}
