package com.notingnotice.reminder.nativebridge

import java.time.Instant
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Test

class ReminderTimeTest {
    @Test fun `TC-R-016 spring gap uses the first valid clock time and overlap takes the earlier instant`() {
        val zone = ZoneId.of("America/New_York")
        assertEquals(Instant.parse("2027-03-14T07:00:00Z").toEpochMilli(), resolveLocal(LocalDateTime.parse("2027-03-14T02:45:00"), zone))
        assertEquals(Instant.parse("2027-11-07T05:30:00Z").toEpochMilli(), resolveLocal(LocalDateTime.parse("2027-11-07T01:30:00"), zone))
    }

    @Test fun `TC-S-009 retry crossing into quiet hours moves to seven next morning`() {
        val zone = ZoneId.of("Asia/Shanghai")
        val first = resolveLocal(LocalDateTime.parse("2027-01-01T22:55:00"), zone)
        val tomorrow = resolveLocal(LocalDateTime.parse("2027-01-02T07:00:00"), zone)
        assertEquals(tomorrow, retryAt(first, 10, zone))
    }

    @Test fun `quiet hours end at the second available offset when the first end has passed`() {
        val zone = ZoneId.of("America/New_York")
        val secondOneFifteen = Instant.parse("2027-11-07T06:15:00Z").toEpochMilli()
        val secondEnd = Instant.parse("2027-11-07T06:30:00Z").toEpochMilli()
        assertEquals(secondEnd, outsideQuietHours(secondOneFifteen, zone, LocalTime.MIDNIGHT, LocalTime.of(1, 30)))
    }
}
