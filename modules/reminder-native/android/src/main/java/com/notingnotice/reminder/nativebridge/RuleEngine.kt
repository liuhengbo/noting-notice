package com.notingnotice.reminder.nativebridge

import java.time.LocalDate
import java.time.MonthDay
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import org.json.JSONObject

internal enum class Frequency { ONCE, DAILY, WEEKLY, MONTHLY, YEARLY }

internal sealed interface MonthPattern {
    data class DayOfMonth(val day: Int) : MonthPattern
    data class NthWeekday(val ordinal: Int, val weekday: Int) : MonthPattern
    data class LastWeekday(val weekday: Int) : MonthPattern
    data object LastDay : MonthPattern
}

internal data class RuleSpec(
    val frequency: Frequency,
    val interval: Long = 1,
    val weekdays: List<Int> = emptyList(),
    val monthPattern: MonthPattern? = null,
    val yearPattern: MonthDay? = null,
    val count: Int? = null,
    val until: LocalDate? = null,
) {
    companion object {
        fun parse(raw: JSONObject): RuleSpec {
            require(raw.number("version", 2..2) == 2)
            val frequency = Frequency.valueOf(raw.strictString("frequency"))
            val interval = raw.number("interval", if (frequency == Frequency.ONCE) 1..1 else 1..3650)
            val shape = when (frequency) {
                Frequency.WEEKLY -> "byWeekdays"
                Frequency.MONTHLY -> "monthPattern"
                Frequency.YEARLY -> "yearPattern"
                else -> null
            }
            raw.onlyKeys("version", "frequency", "interval", "end", shape)
            val weekdays = if (frequency != Frequency.WEEKLY) emptyList() else {
                val list = raw.getJSONArray("byWeekdays")
                require(list.length() > 0) { "至少选一个星期" }
                (0 until list.length()).map { toInt(list.get(it), 1..7) }.distinct().sorted()
            }
            val month = if (frequency == Frequency.MONTHLY) parseMonth(raw.getJSONObject("monthPattern")) else null
            val year = if (frequency == Frequency.YEARLY) raw.getJSONObject("yearPattern").let {
                it.onlyKeys("month", "day")
                MonthDay.of(it.number("month", 1..12), it.number("day", 1..31))
            } else null
            val end = if (raw.has("end")) raw.getJSONObject("end") else null
            val kind = end?.strictString("kind") ?: "NEVER"
            val count = if (kind == "COUNT") requireNotNull(end).number("count", 1..Int.MAX_VALUE) else null
            val until = if (kind == "UNTIL_LOCAL_DATE") requireNotNull(end).strictString("date").let(::parseDate) else null
            when (kind) {
                "NEVER" -> end?.onlyKeys("kind")
                "COUNT" -> end?.onlyKeys("kind", "count")
                "UNTIL_LOCAL_DATE" -> end?.onlyKeys("kind", "date")
                else -> throw IllegalArgumentException("无效的结束条件")
            }
            return RuleSpec(frequency, interval.toLong(), weekdays, month, year, count, until)
        }

        private fun parseMonth(raw: JSONObject): MonthPattern = when (raw.strictString("kind")) {
            "DAY_OF_MONTH" -> MonthPattern.DayOfMonth(raw.number("day", 1..31)).also { raw.onlyKeys("kind", "day") }
            "LAST_DAY" -> MonthPattern.LastDay.also { raw.onlyKeys("kind") }
            "LAST_WEEKDAY" -> MonthPattern.LastWeekday(raw.number("weekday", 1..7)).also { raw.onlyKeys("kind", "weekday") }
            "NTH_WEEKDAY" -> MonthPattern.NthWeekday(raw.number("ordinal", 1..5), raw.number("weekday", 1..7))
                .also { raw.onlyKeys("kind", "ordinal", "weekday") }
            else -> throw IllegalArgumentException("未知月周期")
        }

        private fun JSONObject.strictString(key: String): String = get(key) as? String ?: throw IllegalArgumentException("字段无效")
        private fun JSONObject.number(key: String, range: IntRange): Int = toInt(get(key), range)
        private fun toInt(value: Any, range: IntRange): Int {
            val number = value as? Number ?: throw IllegalArgumentException("周期数值无效")
            val integer = number.toInt()
            require(integer in range && integer.toDouble() == number.toDouble()) { "周期数值超出可用范围" }
            return integer
        }

        private fun JSONObject.onlyKeys(vararg available: String?) {
            val allowed = available.filterNotNull().toSet()
            require(keys().asSequence().all { it in allowed }) { "规则含有不适用的字段" }
        }
    }
}

internal fun parseDate(value: String): LocalDate {
    require(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(value)) { "日期无效" }
    return LocalDate.parse(value)
}

internal object RuleEngine {
    private val lastDate = LocalDate.of(9999, 12, 31)

    fun dates(
        anchor: LocalDate,
        rule: RuleSpec,
        limit: Int,
        from: LocalDate = anchor,
        effectiveFrom: LocalDate = anchor,
        effectiveUntil: LocalDate? = null,
    ): List<LocalDate> {
        require(limit in 1..100)
        val start = maxOf(anchor, effectiveFrom)
        val fromDate = maxOf(start, from)
        val until = minOf(rule.until ?: lastDate, effectiveUntil?.minusDays(1) ?: lastDate)
        if (fromDate > until) return emptyList()
        return candidates(anchor, if (rule.count == null) fromDate else start, until, rule)
            .filter { it >= start && it <= until }
            .let { if (rule.count == null) it else it.take(rule.count) }
            .filter { it >= fromDate }
            .take(limit)
            .toList()
    }

    private fun candidates(anchor: LocalDate, start: LocalDate, until: LocalDate, rule: RuleSpec): Sequence<LocalDate> = sequence {
        val interval = rule.interval
        when (rule.frequency) {
            Frequency.ONCE -> yield(anchor)
            Frequency.DAILY -> {
                val elapsed = ChronoUnit.DAYS.between(anchor, start)
                var day = anchor.plusDays((elapsed + interval - 1L) / interval * interval)
                while (day <= until) {
                    yield(day)
                    day = day.plusDays(interval)
                }
            }
            Frequency.WEEKLY -> {
                val monday = anchor.minusDays(anchor.dayOfWeek.value.toLong() - 1L)
                val first = ChronoUnit.WEEKS.between(monday, start) / interval * interval
                var week = monday.plusWeeks(first)
                while (week <= until) {
                    for (day in rule.weekdays) yield(week.plusDays(day.toLong() - 1L))
                    week = week.plusWeeks(interval)
                }
            }
            Frequency.MONTHLY -> {
                val anchorMonth = YearMonth.from(anchor)
                val first = ChronoUnit.MONTHS.between(anchorMonth, YearMonth.from(start)) / interval * interval
                var month = anchorMonth.plusMonths(first)
                while (month.atDay(1) <= until) {
                    monthDate(month, requireNotNull(rule.monthPattern))?.let { yield(it) }
                    month = month.plusMonths(interval)
                }
            }
            Frequency.YEARLY -> {
                val first = anchor.year + (start.year - anchor.year) / interval * interval
                var year = first
                while (year <= until.year) {
                    yield(requireNotNull(rule.yearPattern).atYear(year.toInt()))
                    year += interval
                }
            }
        }
    }

    private fun monthDate(month: YearMonth, pattern: MonthPattern): LocalDate? = when (pattern) {
        is MonthPattern.DayOfMonth -> month.atDay(pattern.day.coerceAtMost(month.lengthOfMonth()))
        MonthPattern.LastDay -> month.atEndOfMonth()
        is MonthPattern.LastWeekday -> month.atEndOfMonth().let { last ->
            last.minusDays(((last.dayOfWeek.value - pattern.weekday + 7) % 7).toLong())
        }
        is MonthPattern.NthWeekday -> {
            val first = month.atDay(1).dayOfWeek.value
            val day = 1 + (pattern.weekday - first + 7) % 7 + (pattern.ordinal - 1) * 7
            if (day > month.lengthOfMonth()) null else month.atDay(day)
        }
    }
}
