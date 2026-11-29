package com.notingnotice.reminder.nativebridge

import java.time.Instant
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal val LOCAL_TIMESTAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss")

internal fun resolveLocal(local: LocalDateTime, zone: ZoneId): Long {
    val offsets = zone.rules.getValidOffsets(local)
    if (offsets.isNotEmpty()) return local.toInstant(offsets.first()).toEpochMilli()
    return zone.rules.getTransition(local).instant.toEpochMilli()
}

internal fun retryAt(
    now: Long,
    minutes: Int,
    zone: ZoneId,
    start: LocalTime = LocalTime.of(23, 0),
    end: LocalTime = LocalTime.of(7, 0),
): Long = outsideQuietHours(now + minutes * 60_000L, zone, start, end)

internal fun outsideQuietHours(
    epoch: Long,
    zone: ZoneId,
    start: LocalTime = LocalTime.of(23, 0),
    end: LocalTime = LocalTime.of(7, 0),
): Long {
    if (start == end) return epoch
    val local = Instant.ofEpochMilli(epoch).atZone(zone)
    val clock = local.toLocalTime()
    val crossesMidnight = start > end
    val quiet = if (crossesMidnight) clock >= start || clock < end else clock >= start && clock < end
    if (!quiet) return epoch
    val date = if (crossesMidnight && clock >= start) local.toLocalDate().plusDays(1) else local.toLocalDate()
    val localEnd = date.atTime(end)
    return zone.rules.getValidOffsets(localEnd).map { localEnd.toInstant(it).toEpochMilli() }
        .filter { it >= epoch }.minOrNull() ?: resolveLocal(localEnd, zone).coerceAtLeast(epoch)
}
