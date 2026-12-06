import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Temporal } from '@js-temporal/polyfill';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Button, IconButton, Text, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { calendarWeeks } from '../domain/calendar';
import { applyPickerSelection, wallTimeString, type WallTime } from '../domain/task-input';
import type { AppTheme } from '../theme/theme';

export type PickerRequest =
  | {
      mode: 'date';
      title?: string;
      fields: WallTime;
      onPick: (fields: WallTime) => void;
      earliestDate?: string;
    }
  | {
      mode: 'time';
      title?: string;
      fields: WallTime;
      onPick: (fields: WallTime) => void;
    }
  | {
      mode: 'datetime';
      title?: string;
      initialTab?: 'date' | 'time';
      fields: WallTime;
      onPick: (fields: WallTime) => void;
      earliestDate?: string;
    }
  | {
      mode: 'monthDay';
      title?: string;
      month: number;
      day: number;
      onPick: (month: number, day: number) => void;
    }
  | {
      mode: 'dayOfMonth';
      title?: string;
      day: number;
      onPick: (day: number) => void;
    };

type Listener = (request: PickerRequest | null) => void;
let activeListener: Listener | null = null;

export function openWallTimePicker(request: PickerRequest): boolean {
  if (!activeListener) return false;
  activeListener(request);
  return true;
}

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const ITEM_HEIGHT = 44;
const WHEEL_VISIBLE_ROWS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * WHEEL_VISIBLE_ROWS;
const WHEEL_PAD = ITEM_HEIGHT * 2;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const DAYS_31 = Array.from({ length: 31 }, (_, i) => i + 1);
const QUICK_MINUTES = [0, 15, 30, 45];

const pad2 = (n: number) => String(n).padStart(2, '0');

function maxDaysForYearMonth(month: number): number {
  // Leap year 2000 allows selecting Feb 29 for yearly recurrence rules.
  return Temporal.PlainDate.from({ year: 2000, month, day: 1 }).daysInMonth;
}

function timeAfterMinutes(delta: number): { hour: number; minute: number } {
  const target = new Date(Date.now() + delta * 60_000);
  return { hour: target.getHours(), minute: target.getMinutes() };
}

function WheelColumn({
  label,
  items,
  selected,
  unitSuffix,
  onSelect,
}: {
  label: string;
  items: number[];
  selected: number;
  unitSuffix: string;
  onSelect: (value: number) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const dragging = useRef(false);
  const lastProgrammatic = useRef(selected);

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: selected * ITEM_HEIGHT, animated: false });
      lastProgrammatic.current = selected;
    }, 24);
    return () => clearTimeout(timer);
    // Initial scroll alignment on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (dragging.current || lastProgrammatic.current === selected) return;
    lastProgrammatic.current = selected;
    scrollRef.current?.scrollTo({ y: selected * ITEM_HEIGHT, animated: true });
  }, [selected]);

  function commitOffset(y: number) {
    const index = Math.min(items.length - 1, Math.max(0, Math.round(y / ITEM_HEIGHT)));
    const next = items[index];
    lastProgrammatic.current = next;
    if (next !== selected) onSelect(next);
  }

  function handleMomentumEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    dragging.current = false;
    commitOffset(event.nativeEvent.contentOffset.y);
  }

  function handleScrollEndDrag(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const velocity = Math.abs(event.nativeEvent.velocity?.y ?? 0);
    if (velocity < 0.05) {
      dragging.current = false;
      commitOffset(event.nativeEvent.contentOffset.y);
    }
  }

  function tapItem(value: number) {
    lastProgrammatic.current = value;
    onSelect(value);
    scrollRef.current?.scrollTo({ y: value * ITEM_HEIGHT, animated: true });
  }

  return (
    <View style={[sheet.colCard, { backgroundColor: tone.elevated, borderColor: tone.divider }]}>
      <Text variant="labelMedium" style={[sheet.colLabel, { color: tone.muted }]}>
        {label}
      </Text>
      <View style={sheet.wheelViewport}>
        <View
          pointerEvents="none"
          style={[
            sheet.wheelHighlight,
            {
              backgroundColor: tone.subtle,
              borderColor: tone.accent,
            },
          ]}
        />
        <ScrollView
          ref={scrollRef}
          style={sheet.colScroll}
          contentContainerStyle={{ paddingVertical: WHEEL_PAD }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          snapToInterval={ITEM_HEIGHT}
          decelerationRate="fast"
          onScrollBeginDrag={() => {
            dragging.current = true;
          }}
          onMomentumScrollEnd={handleMomentumEnd}
          onScrollEndDrag={handleScrollEndDrag}
        >
          {items.map((item) => {
            const active = item === selected;
            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityLabel={`${item} ${unitSuffix}`}
                accessibilityState={{ selected: active }}
                onPress={() => tapItem(item)}
                style={sheet.wheelItem}
              >
                <Text
                  variant={active ? 'titleLarge' : 'titleMedium'}
                  style={{
                    color: active ? tone.accentText : tone.muted,
                    fontWeight: active ? '700' : '500',
                    fontVariant: ['tabular-nums'],
                    opacity: active ? 1 : 0.72,
                  }}
                >
                  {pad2(item)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

function DatePickerContent({
  selected,
  earliestDate,
  onChange,
}: {
  selected: Temporal.PlainDate;
  earliestDate?: string;
  onChange: (date: Temporal.PlainDate) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const today = useMemo(() => Temporal.Now.plainDateISO(), []);
  const minDate = useMemo(
    () => (earliestDate ? Temporal.PlainDate.from(earliestDate) : null),
    [earliestDate],
  );
  const [month, setMonth] = useState<Temporal.PlainYearMonth>(() => selected.toPlainYearMonth());
  const [pickingMonth, setPickingMonth] = useState(false);

  const quickDates = useMemo(() => {
    const daysUntilNextMonday = (8 - today.dayOfWeek) % 7 || 7;
    return [
      { label: '今天', date: today },
      { label: '明天', date: today.add({ days: 1 }) },
      { label: '后天', date: today.add({ days: 2 }) },
      { label: '下周一', date: today.add({ days: daysUntilNextMonday }) },
    ].filter((entry) => !minDate || Temporal.PlainDate.compare(entry.date, minDate) >= 0);
  }, [today, minDate]);

  const weeks = useMemo(() => calendarWeeks(month), [month]);
  const selectedIso = selected.toString();
  const todayIso = today.toString();

  function pickDate(date: Temporal.PlainDate) {
    if (minDate && Temporal.PlainDate.compare(date, minDate) < 0) return;
    onChange(date);
    setMonth(date.toPlainYearMonth());
    setPickingMonth(false);
  }

  return (
    <View style={sheet.contentGap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={sheet.quickRow}
      >
        {quickDates.map(({ label, date }) => {
          const active = date.toString() === selectedIso;
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => pickDate(date)}
              style={[
                sheet.quickChip,
                {
                  backgroundColor: active ? tone.accent : tone.elevated,
                  borderColor: active ? tone.accent : tone.divider,
                },
              ]}
            >
              <Text
                variant="labelLarge"
                style={{ color: active ? tone.onAccent : tone.text, fontWeight: '600' }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={sheet.monthNav}>
        <View style={sheet.navPair}>
          <IconButton
            icon="chevron-double-left"
            size={20}
            accessibilityLabel="上一年"
            style={[sheet.navBtn, { backgroundColor: tone.elevated }]}
            disabled={month.year <= 1}
            onPress={() => setMonth(month.subtract({ years: 1 }))}
          />
          <IconButton
            icon="chevron-left"
            size={20}
            accessibilityLabel="上个月"
            style={[sheet.navBtn, { backgroundColor: tone.elevated }]}
            disabled={month.year === 1 && month.month === 1}
            onPress={() => setMonth(month.subtract({ months: 1 }))}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={pickingMonth ? '返回日历网格' : '快速选择年月'}
          onPress={() => setPickingMonth((open) => !open)}
          style={({ pressed }) => [
            sheet.monthTitleBtn,
            { backgroundColor: pickingMonth ? tone.subtle : 'transparent' },
            pressed && { opacity: 0.78 },
          ]}
        >
          <Text
            variant="titleMedium"
            style={{ color: tone.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}
          >
            {month.year} 年 {month.month} 月
          </Text>
          <MaterialCommunityIcons
            name={pickingMonth ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={tone.accent}
          />
        </Pressable>
        <View style={sheet.navPair}>
          <IconButton
            icon="chevron-right"
            size={20}
            accessibilityLabel="下个月"
            style={[sheet.navBtn, { backgroundColor: tone.elevated }]}
            disabled={month.year === 9999 && month.month === 12}
            onPress={() => setMonth(month.add({ months: 1 }))}
          />
          <IconButton
            icon="chevron-double-right"
            size={20}
            accessibilityLabel="下一年"
            style={[sheet.navBtn, { backgroundColor: tone.elevated }]}
            disabled={month.year >= 9999}
            onPress={() => setMonth(month.add({ years: 1 }))}
          />
        </View>
      </View>

      {pickingMonth ? (
        <View style={[sheet.calBox, { backgroundColor: tone.elevated, borderColor: tone.divider }]}>
          <View style={sheet.monthGrid}>
            {MONTHS.map((m) => {
              const active = m === month.month;
              return (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setMonth(Temporal.PlainYearMonth.from({ year: month.year, month: m }));
                    setPickingMonth(false);
                  }}
                  style={[
                    sheet.monthCell,
                    {
                      backgroundColor: active ? tone.accent : tone.surface,
                      borderColor: active ? tone.accent : tone.divider,
                    },
                  ]}
                >
                  <Text
                    variant="titleSmall"
                    style={{
                      color: active ? tone.onAccent : tone.text,
                      fontWeight: active ? '700' : '600',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {m} 月
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={[sheet.calBox, { backgroundColor: tone.elevated, borderColor: tone.divider }]}>
          <View style={sheet.weekRow}>
            {weekdays.map((day) => (
              <Text
                key={day}
                variant="labelMedium"
                style={[sheet.weekday, { color: tone.muted, fontWeight: '600' }]}
              >
                {day}
              </Text>
            ))}
          </View>
          {weeks.map((week, rowIdx) => (
            <View key={rowIdx} style={sheet.weekRow}>
              {week.map((dayIso, colIdx) => {
                if (!dayIso) return <View key={colIdx} style={sheet.dayCell} />;
                const cellDate = Temporal.PlainDate.from(dayIso);
                const disabled =
                  minDate !== null && Temporal.PlainDate.compare(cellDate, minDate) < 0;
                const isSelected = dayIso === selectedIso;
                const isToday = dayIso === todayIso;
                const dayNum = Number(dayIso.slice(-2));
                return (
                  <Pressable
                    key={dayIso}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected, disabled }}
                    accessibilityLabel={`${month.month} 月 ${dayNum} 日`}
                    disabled={disabled}
                    onPress={() => pickDate(cellDate)}
                    style={[
                      sheet.dayCell,
                      {
                        backgroundColor: isSelected
                          ? tone.accent
                          : isToday
                            ? tone.subtle
                            : 'transparent',
                        borderColor: isToday && !isSelected ? tone.accent : 'transparent',
                      },
                      disabled && { opacity: 0.28 },
                    ]}
                  >
                    <Text
                      variant="bodyMedium"
                      style={{
                        color: isSelected ? tone.onAccent : isToday ? tone.accentText : tone.text,
                        fontWeight: isSelected || isToday ? '700' : '500',
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {dayNum}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function TimePickerContent({
  hour,
  minute,
  onChange,
}: {
  hour: number;
  minute: number;
  onChange: (hour: number, minute: number) => void;
}) {
  const { tone } = useTheme<AppTheme>();

  function shiftMinutes(delta: number) {
    const total = (hour * 60 + minute + delta + 1440) % 1440;
    onChange(Math.floor(total / 60), total % 60);
  }

  const presets: { label: string; delta?: number; h?: number; m?: number }[] = [
    { label: '+10 分', delta: 10 },
    { label: '+30 分', delta: 30 },
    { label: '08:00', h: 8, m: 0 },
    { label: '09:00', h: 9, m: 0 },
    { label: '12:00', h: 12, m: 0 },
    { label: '18:00', h: 18, m: 0 },
    { label: '21:00', h: 21, m: 0 },
    { label: '22:00', h: 22, m: 0 },
  ];

  return (
    <View style={sheet.contentGap}>
      <View
        style={[sheet.heroClockBox, { backgroundColor: tone.elevated, borderColor: tone.divider }]}
      >
        <IconButton
          icon="minus"
          size={18}
          accessibilityLabel="提前 5 分钟"
          style={[sheet.stepCircle, { backgroundColor: tone.surface, borderColor: tone.divider }]}
          onPress={() => shiftMinutes(-5)}
        />
        <View style={sheet.clockDigitsGroup}>
          <View
            style={[
              sheet.clockDigitBox,
              { backgroundColor: tone.subtle, borderColor: tone.accent },
            ]}
          >
            <Text
              variant="headlineLarge"
              style={{ color: tone.accentText, fontWeight: '700', fontVariant: ['tabular-nums'] }}
            >
              {pad2(hour)}
            </Text>
          </View>
          <Text
            variant="headlineLarge"
            style={{ color: tone.muted, fontWeight: '600', paddingHorizontal: 2 }}
          >
            :
          </Text>
          <View
            style={[
              sheet.clockDigitBox,
              { backgroundColor: tone.subtle, borderColor: tone.accent },
            ]}
          >
            <Text
              variant="headlineLarge"
              style={{ color: tone.accentText, fontWeight: '700', fontVariant: ['tabular-nums'] }}
            >
              {pad2(minute)}
            </Text>
          </View>
        </View>
        <IconButton
          icon="plus"
          size={18}
          accessibilityLabel="推后 5 分钟"
          style={[sheet.stepCircle, { backgroundColor: tone.surface, borderColor: tone.divider }]}
          onPress={() => shiftMinutes(5)}
        />
      </View>

      <View style={sheet.quarterRow}>
        {QUICK_MINUTES.map((m) => {
          const active = minute === m;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={`分钟设为 ${pad2(m)}`}
              accessibilityState={{ selected: active }}
              onPress={() => onChange(hour, m)}
              style={[
                sheet.quarterChip,
                {
                  backgroundColor: active ? tone.subtle : tone.elevated,
                  borderColor: active ? tone.accent : tone.divider,
                },
              ]}
            >
              <Text
                variant="labelLarge"
                style={{
                  color: active ? tone.accentText : tone.muted,
                  fontWeight: active ? '700' : '600',
                  fontVariant: ['tabular-nums'],
                }}
              >
                :{pad2(m)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={sheet.quickRow}
      >
        {presets.map((preset) => {
          const match = preset.h !== undefined && preset.h === hour && preset.m === minute;
          return (
            <Pressable
              key={preset.label}
              accessibilityRole="button"
              accessibilityState={{ selected: match }}
              onPress={() => {
                if (preset.delta !== undefined) {
                  const next = timeAfterMinutes(preset.delta);
                  onChange(next.hour, next.minute);
                } else if (preset.h !== undefined && preset.m !== undefined) {
                  onChange(preset.h, preset.m);
                }
              }}
              style={[
                sheet.quickChip,
                {
                  backgroundColor: match ? tone.accent : tone.elevated,
                  borderColor: match ? tone.accent : tone.divider,
                },
              ]}
            >
              <Text
                variant="labelLarge"
                style={{
                  color: match ? tone.onAccent : tone.text,
                  fontWeight: '600',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={sheet.columns}>
        <WheelColumn
          label="小时"
          items={HOURS}
          selected={hour}
          unitSuffix="点"
          onSelect={(h) => onChange(h, minute)}
        />
        <WheelColumn
          label="分钟"
          items={MINUTES}
          selected={minute}
          unitSuffix="分"
          onSelect={(m) => onChange(hour, m)}
        />
      </View>
    </View>
  );
}

function DateSheetBody({
  title,
  initialDate,
  earliestDate,
  onCancel,
  onConfirm,
}: {
  title?: string;
  initialDate: string;
  earliestDate?: string;
  onCancel: () => void;
  onConfirm: (dateIso: string) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const today = useMemo(() => Temporal.Now.plainDateISO(), []);
  const minDate = useMemo(
    () => (earliestDate ? Temporal.PlainDate.from(earliestDate) : null),
    [earliestDate],
  );
  const parsedInitial = useMemo(() => {
    try {
      return Temporal.PlainDate.from(initialDate);
    } catch {
      return today;
    }
  }, [initialDate, today]);

  const [selected, setSelected] = useState<Temporal.PlainDate>(() =>
    minDate && Temporal.PlainDate.compare(parsedInitial, minDate) < 0 ? minDate : parsedInitial,
  );

  return (
    <View style={sheet.inner}>
      <View style={sheet.header}>
        <View style={sheet.headerCopy}>
          <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
            {title ?? '选择日期'}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: tone.accent, fontWeight: '600', fontVariant: ['tabular-nums'] }}
          >
            {selected.year} 年 {selected.month} 月 {selected.day} 日 · 星期
            {weekdays[selected.dayOfWeek - 1]}
          </Text>
        </View>
        <IconButton icon="close" accessibilityLabel="关闭日期选择" onPress={onCancel} />
      </View>

      <DatePickerContent selected={selected} earliestDate={earliestDate} onChange={setSelected} />

      <View style={sheet.footer}>
        <Button
          mode="outlined"
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={onCancel}
        >
          取消
        </Button>
        <Button
          mode="contained"
          icon={() => <MaterialCommunityIcons name="check" size={18} color={tone.onAccent} />}
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={() => onConfirm(selected.toString())}
        >
          确认日期
        </Button>
      </View>
    </View>
  );
}

function TimeSheetBody({
  title,
  initialTime,
  onCancel,
  onConfirm,
}: {
  title?: string;
  initialTime: string;
  onCancel: () => void;
  onConfirm: (hour: number, minute: number) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const [initH, initM] = initialTime.split(':').map((v) => Number(v) || 0);
  const [hour, setHour] = useState(Math.min(23, Math.max(0, initH)));
  const [minute, setMinute] = useState(Math.min(59, Math.max(0, initM)));

  return (
    <View style={sheet.inner}>
      <View style={sheet.header}>
        <View style={sheet.headerCopy}>
          <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
            {title ?? '选择时间'}
          </Text>
          <Text variant="bodySmall" style={{ color: tone.muted }}>
            滑动或点击选择 · 24 小时制
          </Text>
        </View>
        <IconButton icon="close" accessibilityLabel="关闭时间选择" onPress={onCancel} />
      </View>

      <TimePickerContent
        hour={hour}
        minute={minute}
        onChange={(nextH, nextM) => {
          setHour(nextH);
          setMinute(nextM);
        }}
      />

      <View style={sheet.footer}>
        <Button
          mode="outlined"
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={onCancel}
        >
          取消
        </Button>
        <Button
          mode="contained"
          icon={() => <MaterialCommunityIcons name="check" size={18} color={tone.onAccent} />}
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={() => onConfirm(hour, minute)}
        >
          确认时间
        </Button>
      </View>
    </View>
  );
}

function DateTimeSheetBody({
  title,
  initialTab = 'time',
  initialDate,
  initialTime,
  earliestDate,
  onCancel,
  onConfirm,
}: {
  title?: string;
  initialTab?: 'date' | 'time';
  initialDate: string;
  initialTime: string;
  earliestDate?: string;
  onCancel: () => void;
  onConfirm: (dateIso: string, hour: number, minute: number) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const today = useMemo(() => Temporal.Now.plainDateISO(), []);
  const minDate = useMemo(
    () => (earliestDate ? Temporal.PlainDate.from(earliestDate) : null),
    [earliestDate],
  );
  const parsedInitial = useMemo(() => {
    try {
      return Temporal.PlainDate.from(initialDate);
    } catch {
      return today;
    }
  }, [initialDate, today]);
  const [selectedDate, setSelectedDate] = useState<Temporal.PlainDate>(() =>
    minDate && Temporal.PlainDate.compare(parsedInitial, minDate) < 0 ? minDate : parsedInitial,
  );
  const [initH, initM] = initialTime.split(':').map((v) => Number(v) || 0);
  const [hour, setHour] = useState(Math.min(23, Math.max(0, initH)));
  const [minute, setMinute] = useState(Math.min(59, Math.max(0, initM)));
  const [tab, setTab] = useState<'date' | 'time'>(initialTab);

  return (
    <View style={sheet.inner}>
      <View style={sheet.header}>
        <View style={sheet.headerCopy}>
          <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
            {title ?? '调整日期与时间'}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: tone.accent, fontWeight: '600', fontVariant: ['tabular-nums'] }}
          >
            {selectedDate.year} 年 {selectedDate.month} 月 {selectedDate.day} 日 {pad2(hour)}:
            {pad2(minute)}
          </Text>
        </View>
        <IconButton icon="close" accessibilityLabel="关闭选择" onPress={onCancel} />
      </View>

      <View
        style={[sheet.segmentBar, { backgroundColor: tone.elevated, borderColor: tone.divider }]}
      >
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === 'date' }}
          onPress={() => setTab('date')}
          style={[sheet.segmentTab, tab === 'date' && { backgroundColor: tone.accent }]}
        >
          <MaterialCommunityIcons
            name="calendar-month-outline"
            size={16}
            color={tab === 'date' ? tone.onAccent : tone.muted}
          />
          <Text
            variant="labelLarge"
            style={{
              color: tab === 'date' ? tone.onAccent : tone.text,
              fontWeight: tab === 'date' ? '700' : '600',
              fontVariant: ['tabular-nums'],
            }}
          >
            {selectedDate.month} 月 {selectedDate.day} 日
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === 'time' }}
          onPress={() => setTab('time')}
          style={[sheet.segmentTab, tab === 'time' && { backgroundColor: tone.accent }]}
        >
          <MaterialCommunityIcons
            name="clock-outline"
            size={16}
            color={tab === 'time' ? tone.onAccent : tone.muted}
          />
          <Text
            variant="labelLarge"
            style={{
              color: tab === 'time' ? tone.onAccent : tone.text,
              fontWeight: tab === 'time' ? '700' : '600',
              fontVariant: ['tabular-nums'],
            }}
          >
            {pad2(hour)}:{pad2(minute)}
          </Text>
        </Pressable>
      </View>

      {tab === 'date' ? (
        <DatePickerContent
          selected={selectedDate}
          earliestDate={earliestDate}
          onChange={setSelectedDate}
        />
      ) : (
        <TimePickerContent
          hour={hour}
          minute={minute}
          onChange={(nextH, nextM) => {
            setHour(nextH);
            setMinute(nextM);
          }}
        />
      )}

      <View style={sheet.footer}>
        <Button
          mode="outlined"
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={onCancel}
        >
          取消
        </Button>
        <Button
          mode="contained"
          icon={() => <MaterialCommunityIcons name="check" size={18} color={tone.onAccent} />}
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={() => onConfirm(selectedDate.toString(), hour, minute)}
        >
          确认
        </Button>
      </View>
    </View>
  );
}

function MonthDaySheetBody({
  title,
  initialMonth,
  initialDay,
  onCancel,
  onConfirm,
}: {
  title?: string;
  initialMonth: number;
  initialDay: number;
  onCancel: () => void;
  onConfirm: (month: number, day: number) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const [month, setMonth] = useState(Math.min(12, Math.max(1, initialMonth)));
  const maxDay = maxDaysForYearMonth(month);
  const [day, setDay] = useState(Math.min(maxDay, Math.max(1, initialDay)));

  function pickMonth(nextMonth: number) {
    setMonth(nextMonth);
    const nextMax = maxDaysForYearMonth(nextMonth);
    if (day > nextMax) setDay(nextMax);
  }

  const days = useMemo(() => Array.from({ length: maxDay }, (_, i) => i + 1), [maxDay]);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={sheet.inner}>
      <View style={sheet.header}>
        <View style={sheet.headerCopy}>
          <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
            {title ?? '选择每年日期'}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: tone.accent, fontWeight: '600', fontVariant: ['tabular-nums'] }}
          >
            每年 {month} 月 {day} 日
          </Text>
        </View>
        <IconButton icon="close" accessibilityLabel="关闭月日选择" onPress={onCancel} />
      </View>

      <Text variant="labelLarge" style={{ color: tone.muted, fontWeight: '600' }}>
        月份
      </Text>
      <View style={sheet.monthGrid}>
        {MONTHS.map((m) => {
          const active = m === month;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={`${m} 月`}
              accessibilityState={{ selected: active }}
              onPress={() => pickMonth(m)}
              style={[
                sheet.monthCellCompact,
                {
                  backgroundColor: active ? tone.accent : tone.elevated,
                  borderColor: active ? tone.accent : tone.divider,
                },
              ]}
            >
              <Text
                variant="labelLarge"
                style={{
                  color: active ? tone.onAccent : tone.text,
                  fontWeight: active ? '700' : '600',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {m} 月
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text variant="labelLarge" style={{ color: tone.muted, fontWeight: '600' }}>
        日期
      </Text>
      <View style={[sheet.calBox, { backgroundColor: tone.elevated, borderColor: tone.divider }]}>
        <View style={sheet.dayGrid}>
          {days.map((d) => {
            const active = d === day;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`${month} 月 ${d} 日`}
                accessibilityState={{ selected: active }}
                onPress={() => setDay(d)}
                style={[
                  sheet.dayGridCell,
                  {
                    backgroundColor: active ? tone.accent : 'transparent',
                  },
                ]}
              >
                <Text
                  variant="bodyMedium"
                  style={{
                    color: active ? tone.onAccent : tone.text,
                    fontWeight: active ? '700' : '500',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {d}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {month === 2 && day === 29 && (
        <Text variant="bodySmall" style={{ color: tone.muted }}>
          非闰年没有 2 月 29 日，届时会自动在 2 月 28 日提醒。
        </Text>
      )}

      <View style={sheet.footer}>
        <Button
          mode="outlined"
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={onCancel}
        >
          取消
        </Button>
        <Button
          mode="contained"
          icon={() => <MaterialCommunityIcons name="check" size={18} color={tone.onAccent} />}
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={() => onConfirm(month, day)}
        >
          确认 {month} 月 {day} 日
        </Button>
      </View>
    </ScrollView>
  );
}

function DayOfMonthSheetBody({
  title,
  initialDay,
  onCancel,
  onConfirm,
}: {
  title?: string;
  initialDay: number;
  onCancel: () => void;
  onConfirm: (day: number) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const [day, setDay] = useState(Math.min(31, Math.max(1, initialDay)));

  return (
    <View style={sheet.inner}>
      <View style={sheet.header}>
        <View style={sheet.headerCopy}>
          <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
            {title ?? '选择每月几日'}
          </Text>
          <Text
            variant="bodyMedium"
            style={{ color: tone.accent, fontWeight: '600', fontVariant: ['tabular-nums'] }}
          >
            每月 {day} 日
          </Text>
        </View>
        <IconButton icon="close" accessibilityLabel="关闭日期选择" onPress={onCancel} />
      </View>

      <View style={[sheet.calBox, { backgroundColor: tone.elevated, borderColor: tone.divider }]}>
        <View style={sheet.dayGrid}>
          {DAYS_31.map((d) => {
            const active = d === day;
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`每月 ${d} 日`}
                accessibilityState={{ selected: active }}
                onPress={() => setDay(d)}
                style={[
                  sheet.dayGridCell,
                  {
                    backgroundColor: active ? tone.accent : 'transparent',
                  },
                ]}
              >
                <Text
                  variant="bodyMedium"
                  style={{
                    color: active ? tone.onAccent : tone.text,
                    fontWeight: active ? '700' : '500',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {d}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {day >= 29 && (
        <Text variant="bodySmall" style={{ color: tone.muted }}>
          遇到没有 {day} 日的短月（如 2 月、4 月），会自动在当月最后一天提醒。
        </Text>
      )}

      <View style={sheet.footer}>
        <Button
          mode="outlined"
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={onCancel}
        >
          取消
        </Button>
        <Button
          mode="contained"
          icon={() => <MaterialCommunityIcons name="check" size={18} color={tone.onAccent} />}
          contentStyle={sheet.footerBtnInner}
          style={sheet.footerBtn}
          onPress={() => onConfirm(day)}
        >
          确认每月 {day} 日
        </Button>
      </View>
    </View>
  );
}

export function WallTimePickerHost() {
  const { tone } = useTheme<AppTheme>();
  const insets = useSafeAreaInsets();
  const [request, setRequest] = useState<PickerRequest | null>(null);

  useEffect(() => {
    activeListener = setRequest;
    return () => {
      if (activeListener === setRequest) activeListener = null;
    };
  }, []);

  function close() {
    setRequest(null);
  }

  function confirmDate(dateIso: string) {
    if (!request || request.mode !== 'date') return;
    const picked = applyPickerSelection(request.fields, 'date', new Date(`${dateIso}T00:00:00Z`));
    const callback = request.onPick;
    setRequest(null);
    callback(picked);
  }

  function confirmTime(hour: number, minute: number) {
    if (!request || request.mode !== 'time') return;
    const base = new Date(`${wallTimeString(request.fields)}Z`);
    base.setUTCHours(hour, minute, 0, 0);
    const picked = applyPickerSelection(request.fields, 'time', base);
    const callback = request.onPick;
    setRequest(null);
    callback(picked);
  }

  function confirmDateTime(dateIso: string, hour: number, minute: number) {
    if (!request || request.mode !== 'datetime') return;
    const withDate = applyPickerSelection(request.fields, 'date', new Date(`${dateIso}T00:00:00Z`));
    const base = new Date(`${wallTimeString(withDate)}Z`);
    base.setUTCHours(hour, minute, 0, 0);
    const picked = applyPickerSelection(withDate, 'time', base);
    const callback = request.onPick;
    setRequest(null);
    callback(picked);
  }

  function confirmMonthDay(month: number, day: number) {
    if (!request || request.mode !== 'monthDay') return;
    const callback = request.onPick;
    setRequest(null);
    callback(month, day);
  }

  function confirmDayOfMonth(day: number) {
    if (!request || request.mode !== 'dayOfMonth') return;
    const callback = request.onPick;
    setRequest(null);
    callback(day);
  }

  return (
    <Modal
      visible={request !== null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={close}
    >
      <View style={sheet.backdrop}>
        <Pressable style={sheet.scrim} accessibilityLabel="关闭选择器" onPress={close} />
        <View
          style={[
            sheet.container,
            {
              backgroundColor: tone.surface,
              borderColor: tone.divider,
              paddingBottom: Math.max(24, insets.bottom + 14),
            },
          ]}
        >
          <View style={[sheet.handle, { backgroundColor: tone.outline }]} />
          {request?.mode === 'date' && (
            <DateSheetBody
              title={request.title}
              initialDate={request.fields.anchorLocalDate}
              earliestDate={request.earliestDate}
              onCancel={close}
              onConfirm={confirmDate}
            />
          )}
          {request?.mode === 'time' && (
            <TimeSheetBody
              title={request.title}
              initialTime={request.fields.localTime}
              onCancel={close}
              onConfirm={confirmTime}
            />
          )}
          {request?.mode === 'datetime' && (
            <DateTimeSheetBody
              title={request.title}
              initialTab={request.initialTab}
              initialDate={request.fields.anchorLocalDate}
              initialTime={request.fields.localTime}
              earliestDate={request.earliestDate}
              onCancel={close}
              onConfirm={confirmDateTime}
            />
          )}
          {request?.mode === 'monthDay' && (
            <MonthDaySheetBody
              title={request.title}
              initialMonth={request.month}
              initialDay={request.day}
              onCancel={close}
              onConfirm={confirmMonthDay}
            />
          )}
          {request?.mode === 'dayOfMonth' && (
            <DayOfMonthSheetBody
              title={request.title}
              initialDay={request.day}
              onCancel={close}
              onConfirm={confirmDayOfMonth}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const sheet = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(11, 15, 23, 0.52)',
  },
  scrim: {
    flex: 1,
  },
  container: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: '90%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    alignSelf: 'center',
    marginBottom: 8,
    opacity: 0.5,
  },
  inner: {
    gap: 12,
  },
  contentGap: {
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  segmentBar: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentTab: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  quickChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quarterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quarterChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  monthTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  navPair: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  navBtn: {
    width: 38,
    height: 38,
    margin: 0,
    borderRadius: 12,
  },
  calBox: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 10,
    gap: 4,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 2,
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    paddingVertical: 4,
  },
  dayCell: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthCell: {
    width: '22.8%',
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthCellCompact: {
    width: '22.8%',
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayGridCell: {
    width: '14.285%',
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroClockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  stepCircle: {
    width: 38,
    height: 38,
    margin: 0,
    borderRadius: 12,
    borderWidth: 1,
  },
  clockDigitsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  clockDigitBox: {
    minWidth: 74,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  columns: {
    flexDirection: 'row',
    gap: 12,
  },
  colCard: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    padding: 8,
    gap: 6,
  },
  colLabel: {
    textAlign: 'center',
    fontWeight: '600',
  },
  wheelViewport: {
    height: WHEEL_HEIGHT,
    position: 'relative',
  },
  wheelHighlight: {
    position: 'absolute',
    left: 2,
    right: 2,
    top: WHEEL_PAD,
    height: ITEM_HEIGHT,
    borderRadius: 12,
    borderWidth: 1.25,
  },
  colScroll: {
    height: WHEEL_HEIGHT,
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 2,
  },
  footerBtn: {
    flex: 1,
    borderRadius: 14,
  },
  footerBtnInner: {
    minHeight: 48,
  },
});
