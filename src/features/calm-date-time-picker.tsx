import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Temporal } from '@js-temporal/polyfill';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, IconButton, Text, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { calendarWeeks } from '../domain/calendar';
import { applyPickerSelection, wallTimeString, type WallTime } from '../domain/task-input';
import type { AppTheme } from '../theme/theme';

interface PickerRequest {
  mode: 'date' | 'time';
  fields: WallTime;
  onPick: (fields: WallTime) => void;
  earliestDate?: string;
}

type Listener = (request: PickerRequest | null) => void;
let activeListener: Listener | null = null;

export function openWallTimePicker(request: PickerRequest): boolean {
  if (!activeListener) return false;
  activeListener(request);
  return true;
}

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const ITEM_HEIGHT = 46;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const pad2 = (n: number) => String(n).padStart(2, '0');

function timeAfterMinutes(delta: number): { hour: number; minute: number } {
  const target = new Date(Date.now() + delta * 60_000);
  return { hour: target.getHours(), minute: target.getMinutes() };
}

function DateSheetBody({
  initialDate,
  earliestDate,
  onCancel,
  onConfirm,
}: {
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
  const [month, setMonth] = useState<Temporal.PlainYearMonth>(() => selected.toPlainYearMonth());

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
    setSelected(date);
    setMonth(date.toPlainYearMonth());
  }

  return (
    <View style={sheet.inner}>
      <View style={sheet.header}>
        <View style={sheet.headerCopy}>
          <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
            选择日期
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
        <Text
          variant="titleMedium"
          style={{ color: tone.text, fontWeight: '700', fontVariant: ['tabular-nums'] }}
        >
          {month.year} 年 {month.month} 月
        </Text>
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
          onPress={() => onConfirm(selectedIso)}
        >
          确认日期
        </Button>
      </View>
    </View>
  );
}

function TimeSheetBody({
  initialTime,
  onCancel,
  onConfirm,
}: {
  initialTime: string;
  onCancel: () => void;
  onConfirm: (hour: number, minute: number) => void;
}) {
  const { tone } = useTheme<AppTheme>();
  const [initH, initM] = initialTime.split(':').map((v) => Number(v) || 0);
  const [hour, setHour] = useState(Math.min(23, Math.max(0, initH)));
  const [minute, setMinute] = useState(Math.min(59, Math.max(0, initM)));
  const hourScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const minuteScroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      hourScroll.current?.scrollTo({ y: Math.max(0, (hour - 2) * ITEM_HEIGHT), animated: false });
      minuteScroll.current?.scrollTo({
        y: Math.max(0, (minute - 2) * ITEM_HEIGHT),
        animated: false,
      });
    }, 30);
    return () => clearTimeout(timer);
    // Scroll only on initial mount to position current time near center.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function jumpTo(nextH: number, nextM: number) {
    setHour(nextH);
    setMinute(nextM);
    hourScroll.current?.scrollTo({ y: Math.max(0, (nextH - 2) * ITEM_HEIGHT), animated: true });
    minuteScroll.current?.scrollTo({ y: Math.max(0, (nextM - 2) * ITEM_HEIGHT), animated: true });
  }

  function addMinutesFromNow(delta: number) {
    const next = timeAfterMinutes(delta);
    jumpTo(next.hour, next.minute);
  }

  const presets: { label: string; delta?: number; h?: number; m?: number }[] = [
    { label: '+10 分钟', delta: 10 },
    { label: '+30 分钟', delta: 30 },
    { label: '08:00', h: 8, m: 0 },
    { label: '09:00', h: 9, m: 0 },
    { label: '12:30', h: 12, m: 30 },
    { label: '18:00', h: 18, m: 0 },
    { label: '21:00', h: 21, m: 0 },
  ];

  return (
    <View style={sheet.inner}>
      <View style={sheet.header}>
        <View style={sheet.headerCopy}>
          <Text variant="titleLarge" style={{ color: tone.text, fontWeight: '700' }}>
            选择时间
          </Text>
          <Text variant="bodySmall" style={{ color: tone.muted }}>
            24 小时制 · 设备当地时间
          </Text>
        </View>
        <IconButton icon="close" accessibilityLabel="关闭时间选择" onPress={onCancel} />
      </View>

      <View
        style={[sheet.heroClockBox, { backgroundColor: tone.elevated, borderColor: tone.divider }]}
      >
        <View
          style={[sheet.clockDigitBox, { backgroundColor: tone.subtle, borderColor: tone.accent }]}
        >
          <Text
            variant="displaySmall"
            style={{ color: tone.accentText, fontWeight: '700', fontVariant: ['tabular-nums'] }}
          >
            {pad2(hour)}
          </Text>
          <Text variant="labelSmall" style={{ color: tone.accentText }}>
            时
          </Text>
        </View>
        <Text
          variant="displaySmall"
          style={{ color: tone.muted, fontWeight: '600', paddingHorizontal: 4 }}
        >
          :
        </Text>
        <View
          style={[sheet.clockDigitBox, { backgroundColor: tone.subtle, borderColor: tone.accent }]}
        >
          <Text
            variant="displaySmall"
            style={{ color: tone.accentText, fontWeight: '700', fontVariant: ['tabular-nums'] }}
          >
            {pad2(minute)}
          </Text>
          <Text variant="labelSmall" style={{ color: tone.accentText }}>
            分
          </Text>
        </View>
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
                if (preset.delta !== undefined) addMinutesFromNow(preset.delta);
                else if (preset.h !== undefined && preset.m !== undefined)
                  jumpTo(preset.h, preset.m);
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
        <View
          style={[sheet.colCard, { backgroundColor: tone.elevated, borderColor: tone.divider }]}
        >
          <Text variant="labelMedium" style={[sheet.colLabel, { color: tone.muted }]}>
            小时
          </Text>
          <ScrollView
            ref={hourScroll}
            style={sheet.colScroll}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {HOURS.map((h) => {
              const active = h === hour;
              return (
                <Pressable
                  key={h}
                  accessibilityRole="button"
                  accessibilityLabel={`${h} 点`}
                  accessibilityState={{ selected: active }}
                  onPress={() => setHour(h)}
                  style={[sheet.wheelItem, active && { backgroundColor: tone.accent }]}
                >
                  <Text
                    variant="titleMedium"
                    style={{
                      color: active ? tone.onAccent : tone.text,
                      fontWeight: active ? '700' : '500',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {pad2(h)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View
          style={[sheet.colCard, { backgroundColor: tone.elevated, borderColor: tone.divider }]}
        >
          <Text variant="labelMedium" style={[sheet.colLabel, { color: tone.muted }]}>
            分钟
          </Text>
          <ScrollView
            ref={minuteScroll}
            style={sheet.colScroll}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {MINUTES.map((m) => {
              const active = m === minute;
              return (
                <Pressable
                  key={m}
                  accessibilityRole="button"
                  accessibilityLabel={`${m} 分`}
                  accessibilityState={{ selected: active }}
                  onPress={() => setMinute(m)}
                  style={[sheet.wheelItem, active && { backgroundColor: tone.accent }]}
                >
                  <Text
                    variant="titleMedium"
                    style={{
                      color: active ? tone.onAccent : tone.text,
                      fontWeight: active ? '700' : '500',
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {pad2(m)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>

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
    if (!request) return;
    const picked = applyPickerSelection(request.fields, 'date', new Date(`${dateIso}T00:00:00Z`));
    const callback = request.onPick;
    setRequest(null);
    callback(picked);
  }

  function confirmTime(hour: number, minute: number) {
    if (!request) return;
    const base = new Date(`${wallTimeString(request.fields)}Z`);
    base.setUTCHours(hour, minute, 0, 0);
    const picked = applyPickerSelection(request.fields, 'time', base);
    const callback = request.onPick;
    setRequest(null);
    callback(picked);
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
              initialDate={request.fields.anchorLocalDate}
              earliestDate={request.earliestDate}
              onCancel={close}
              onConfirm={confirmDate}
            />
          )}
          {request?.mode === 'time' && (
            <TimeSheetBody
              initialTime={request.fields.localTime}
              onCancel={close}
              onConfirm={confirmTime}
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
    maxHeight: '88%',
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
    gap: 14,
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
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  quickChip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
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
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroClockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  clockDigitBox: {
    minWidth: 88,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    gap: 2,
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
  colScroll: {
    height: 220,
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  footerBtn: {
    flex: 1,
    borderRadius: 14,
  },
  footerBtnInner: {
    minHeight: 48,
  },
});
