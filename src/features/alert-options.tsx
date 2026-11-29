import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, HelperText, Switch, Text, TextInput } from 'react-native-paper';
import type { AlertSettings, ReminderMode } from '../../contracts/domain';
import type { AlertDraft } from '../domain/alert-config';
import { localFields } from '../domain/task-input';
import { errorMessage, reminder, type AlarmToneOption } from './native';
import { Heading, Hint, Panel, styles } from './ui';
import { pickWallPart } from './wall-time-picker';

type Choice = AlertDraft['vibrate'];
function Choices({
  value,
  onChange,
  inheritable,
  name,
}: {
  value: Choice;
  onChange: (choice: Choice) => void;
  inheritable: boolean;
  name: string;
}) {
  const options = [
    ...(inheritable ? [{ key: 'inherit' as const, label: '随全局' }] : []),
    { key: 'enabled' as const, label: '开启' },
    { key: 'disabled' as const, label: '关闭' },
  ];
  return (
    <View style={styles.row}>
      {options.map(({ key, label }) => (
        <Button
          key={key}
          mode={value === key ? 'contained-tonal' : 'outlined'}
          contentStyle={styles.button}
          accessibilityLabel={`${name} · ${label}`}
          accessibilityState={{ selected: value === key }}
          onPress={() => onChange(key)}
        >
          {value === key ? `✓ ${label}` : label}
        </Button>
      ))}
    </View>
  );
}

function ToneField({
  value,
  inherited,
  onChange,
}: {
  value: string | null;
  inherited: string | null;
  onChange: (id: string | null) => void;
}) {
  const id = value ?? inherited ?? 'system';
  const [tone, setTone] = useState<AlarmToneOption | null>(null);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    let active = true;
    reminder
      .getAlarmTone(id)
      .then((result) => {
        if (active) setTone(result);
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure));
      });
    return () => {
      active = false;
    };
  }, [id]);

  async function choose() {
    if (picking) return;
    setPicking(true);
    setError('');
    try {
      const result = await reminder.chooseAlarmTone(id);
      if (result) {
        setTone(result);
        onChange(result.id);
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPicking(false);
    }
  }

  return (
    <>
      <Text variant="titleMedium" accessibilityRole="header">
        闹钟铃声
      </Text>
      <Hint>
        {value === null && inherited ? '随全局 · ' : ''}
        {tone?.id === id ? tone.label : '读取铃声…'}
      </Hint>
      {tone?.id === id && !tone.available && (
        <HelperText type="error" visible>
          原铃声已不可用，响铃时将尝试系统闹钟声。
        </HelperText>
      )}
      <View style={styles.row}>
        <Button
          mode="outlined"
          contentStyle={styles.button}
          disabled={picking}
          loading={picking}
          onPress={choose}
        >
          选择铃声
        </Button>
        {value !== null && inherited && (
          <Button contentStyle={styles.button} onPress={() => onChange(null)}>
            跟随全局
          </Button>
        )}
        {id !== 'system' && (
          <Button contentStyle={styles.button} onPress={() => onChange('system')}>
            使用系统闹钟声
          </Button>
        )}
      </View>
      {!!error && (
        <HelperText type="error" visible accessibilityLiveRegion="polite">
          {error}
        </HelperText>
      )}
    </>
  );
}

export function AlertOptions({
  value,
  onChange,
  defaults,
  mode,
}: {
  value: AlertDraft;
  onChange: (draft: AlertDraft) => void;
  defaults: Required<AlertSettings>;
  mode?: ReminderMode;
}) {
  const global = mode === undefined;
  const alarm = global || mode === 'ALARM';
  const repeat = global || (mode === 'NOTIFICATION' && value.repeatNotification);
  const update = (patch: Partial<AlertDraft>) => onChange({ ...value, ...patch });
  const quietStart = value.quietStart || defaults.quietHoursOverride.start;
  const quietEnd = value.quietEnd || defaults.quietHoursOverride.end;
  function chooseQuiet(key: 'quietStart' | 'quietEnd') {
    const fields = localFields(new Date());
    pickWallPart(
      'time',
      { ...fields, localTime: key === 'quietStart' ? quietStart : quietEnd },
      (result) => update({ [key]: result.localTime }),
    );
  }

  return (
    <>
      {mode === 'NOTIFICATION' && (
        <Panel>
          <Heading>未完成时重复通知</Heading>
          <View style={styles.row}>
            <Switch
              value={value.repeatNotification}
              accessibilityLabel="未完成时重复通知"
              onValueChange={(repeatNotification) => update({ repeatNotification })}
            />
            <Hint>
              {value.repeatNotification ? '已开启 · 完成本期后停止' : '关闭 · 本期默认通知一次'}
            </Hint>
          </View>
        </Panel>
      )}
      {(alarm || repeat) && (
        <Panel>
          <Heading>{global ? '提醒频率' : alarm ? '响铃与重响' : '重复通知间隔'}</Heading>
          {alarm && (
            <>
              <TextInput
                mode="outlined"
                label="响铃时长（秒）"
                keyboardType="number-pad"
                value={value.duration}
                placeholder={global ? undefined : `全局 ${defaults.ringingDurationSeconds} 秒`}
                onChangeText={(duration) => update({ duration })}
              />
              <TextInput
                mode="outlined"
                label="闹钟重响间隔（分钟）"
                keyboardType="number-pad"
                value={value.alarmInterval}
                placeholder={global ? undefined : `全局 ${defaults.autoRepeatIntervalMinutes} 分钟`}
                onChangeText={(alarmInterval) => update({ alarmInterval })}
              />
            </>
          )}
          {repeat && (
            <>
              <TextInput
                mode="outlined"
                label="重复通知间隔（分钟）"
                keyboardType="number-pad"
                value={value.notificationInterval}
                placeholder={global ? undefined : `全局 ${defaults.notificationRepeatMinutes} 分钟`}
                onChangeText={(notificationInterval) => update({ notificationInterval })}
              />
              {global && <Hint>是否重复普通通知，由每个任务单独开启。</Hint>}
            </>
          )}
          {!global && <Hint>留空时跟随全局设置。</Hint>}
        </Panel>
      )}
      {alarm && (
        <Panel>
          <Heading>声音与振动</Heading>
          <ToneField
            value={value.ringtoneId}
            inherited={global ? null : defaults.ringtoneId}
            onChange={(ringtoneId) => update({ ringtoneId })}
          />
          <Text variant="titleMedium" accessibilityRole="header">
            振动
          </Text>
          <Choices
            value={value.vibrate}
            onChange={(vibrate) => update({ vibrate })}
            inheritable={!global}
            name="振动"
          />
        </Panel>
      )}
      {(alarm || repeat) && (
        <Panel>
          <Heading>安静时段</Heading>
          <Hint>只推迟自动重响和重复通知。首次提醒及手动稍后按原时间触发。</Hint>
          <Choices
            value={value.quietMode}
            onChange={(quietMode) => update({ quietMode, quietStart, quietEnd })}
            inheritable={!global}
            name="安静时段"
          />
          {value.quietMode === 'inherit' && (
            <Hint>
              {defaults.quietHoursOverride.enabled
                ? `全局 ${quietStart.slice(0, 5)}–${quietEnd.slice(0, 5)}`
                : '全局已关闭'}
            </Hint>
          )}
          {value.quietMode === 'enabled' && (
            <View style={styles.row}>
              <Button
                mode="outlined"
                contentStyle={styles.button}
                onPress={() => chooseQuiet('quietStart')}
              >
                开始 {quietStart.slice(0, 5)}
              </Button>
              <Button
                mode="outlined"
                contentStyle={styles.button}
                onPress={() => chooseQuiet('quietEnd')}
              >
                结束 {quietEnd.slice(0, 5)}
              </Button>
            </View>
          )}
        </Panel>
      )}
    </>
  );
}
