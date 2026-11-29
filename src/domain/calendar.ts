import type { Temporal } from '@js-temporal/polyfill';

export function calendarWeeks(month: Temporal.PlainYearMonth): (string | null)[][] {
  const first = month.toPlainDate({ day: 1 });
  const leading = first.dayOfWeek - 1;
  const rows = Math.ceil((leading + first.daysInMonth) / 7);
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: 7 }, (_, column) => {
      const day = row * 7 + column - leading + 1;
      return day >= 1 && day <= first.daysInMonth ? first.with({ day }).toString() : null;
    }),
  );
}
