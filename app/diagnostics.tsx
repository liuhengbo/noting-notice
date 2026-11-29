import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text, useTheme } from 'react-native-paper';
import {
  diagnosticMessage,
  errorMessage,
  reminder,
  type DiagnosticsSnapshot,
} from '../src/features/native';
import { formatAlertTime } from '../src/features/task-display';
import {
  Banner,
  Heading,
  Hint,
  Page,
  Panel,
  StatusPill,
  styles,
  type PillTone,
} from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

const scheduleText = {
  NOT_SCHEDULED: '当前没有待触发的提醒',
  SCHEDULED: '已向系统安排下次提醒',
  DEGRADED: '已向系统安排，部分提醒能力受限',
  ERROR: '未能安排下次提醒，请检查权限',
};
const reasonText = {
  RECONCILE: '重新检查计划',
  BOOT: '开机恢复',
  CLOCK_CHANGE: '系统时间变化',
  WAKE: '提醒触发后',
  FOREGROUND: '返回应用',
};
const resultText = { OK: '已刷新', DEGRADED: '能力受限', ERROR: '失败' };
const permissionText: Record<string, string> = {
  GRANTED: '已开启',
  DENIED: '未开启',
  UNKNOWN: '待核对',
  NOT_APPLICABLE: '无需单独授权',
};

function permissionTone(status: string | undefined): PillTone {
  switch (status) {
    case 'GRANTED':
      return 'positive';
    case 'DENIED':
      return 'danger';
    case 'UNKNOWN':
      return 'warning';
    default:
      return 'neutral';
  }
}

export default function DiagnosticsPage() {
  const { tone } = useTheme<AppTheme>();
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setMessage('');
    try {
      await reminder.reconcile();
      const data = await reminder.getDiagnostics();
      if (id === request.current) setSnapshot(data);
    } catch (failure) {
      if (id === request.current) setMessage(errorMessage(failure));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        request.current++;
      };
    }, [refresh]),
  );

  async function exportReport() {
    setExporting(true);
    setMessage('');
    try {
      if (await reminder.exportDiagnostics()) setMessage('诊断文件已保存。');
    } catch (failure) {
      setMessage(errorMessage(failure));
    } finally {
      setExporting(false);
    }
  }

  const permRows = snapshot
    ? [
        { label: '通知', value: snapshot.permissions.notifications },
        { label: '闹钟和提醒', value: snapshot.permissions.exactAlarm },
        { label: '全屏提醒', value: snapshot.permissions.fullScreenIntent },
        ...(snapshot.permissions.lockScreenDisplay &&
        snapshot.permissions.lockScreenDisplay !== 'NOT_APPLICABLE'
          ? [
              { label: 'vivo 锁屏显示', value: snapshot.permissions.lockScreenDisplay },
              { label: 'vivo 后台弹出界面', value: snapshot.permissions.backgroundPopup },
              { label: 'vivo 自启动', value: snapshot.permissions.autoStart },
            ]
          : []),
      ]
    : [];

  return (
    <Page>
      <Panel>
        <Heading>调度状态</Heading>
        {snapshot && (
          <>
            <StatusPill
              label={scheduleText[snapshot.schedule.state]}
              variant={
                snapshot.schedule.state === 'SCHEDULED'
                  ? 'positive'
                  : snapshot.schedule.state === 'ERROR'
                    ? 'danger'
                    : snapshot.schedule.state === 'DEGRADED'
                      ? 'warning'
                      : 'neutral'
              }
            />
            {snapshot.schedule.code && <Hint>{diagnosticMessage(snapshot.schedule.code)}</Hint>}
            {snapshot.schedule.needsReconcile && <Hint>系统安排有待重新检查。</Hint>}
            {snapshot.schedule.checkedAtMs && (
              <Hint>最近检查 · {formatAlertTime(snapshot.schedule.checkedAtMs)}</Hint>
            )}
            {snapshot.schedule.lastScheduledAtMs && (
              <Hint>最近成功安排 · {formatAlertTime(snapshot.schedule.lastScheduledAtMs)}</Hint>
            )}
          </>
        )}
        {loading && <ActivityIndicator accessibilityLabel="正在检查提醒状态" />}
        <View style={styles.row}>
          <Button
            mode="contained-tonal"
            contentStyle={styles.button}
            disabled={loading || exporting}
            onPress={refresh}
          >
            重新检查
          </Button>
          <Button
            mode="outlined"
            contentStyle={styles.button}
            loading={exporting}
            disabled={!snapshot || loading || exporting}
            onPress={exportReport}
          >
            导出脱敏诊断
          </Button>
        </View>
        <Hint>
          诊断文件包含权限状态、检查时间和错误原因。任务内容、提醒时间和设备标识不会导出。
        </Hint>
        {!!message && <Banner variant="accent" message={message} />}
      </Panel>
      {snapshot && (
        <>
          <Panel>
            <Heading>权限与设备状态</Heading>
            {permRows.map(({ label, value }) => (
              <View key={label} style={diagStyles.row}>
                <Text variant="bodyMedium" style={{ color: tone.text }}>
                  {label}
                </Text>
                <StatusPill
                  label={permissionText[value ?? 'NOT_APPLICABLE'] ?? '未知'}
                  variant={permissionTone(value)}
                />
              </View>
            ))}
            {!snapshot.permissions.canPlayAudio && (
              <Banner variant="warning" message="系统闹钟音量为零。" />
            )}
            {snapshot.permissions.needsBatteryOptimizationHint && (
              <Hint>电池管理可能限制后台运行。</Hint>
            )}
          </Panel>
          <Panel>
            <Heading>近期调度检查</Heading>
            {!snapshot.scheduling.length && <Hint>暂无调度状态变化记录。</Hint>}
            {snapshot.scheduling.map((entry, index) => (
              <Text
                key={`${entry.atMs}-${index}`}
                variant="bodySmall"
                style={{ color: tone.text, fontVariant: ['tabular-nums'], lineHeight: 20 }}
              >
                {formatAlertTime(entry.atMs)} · {reasonText[entry.reason]} ·{' '}
                {resultText[entry.result]}
                {entry.code && ` · ${diagnosticMessage(entry.code)}`}
              </Text>
            ))}
          </Panel>
          <Panel>
            <Heading>近期投递失败</Heading>
            {!snapshot.delivery.length && <Hint>暂无失败记录。</Hint>}
            {snapshot.delivery.map((entry, index) => (
              <Text
                key={`${entry.atMs}-${index}`}
                variant="bodySmall"
                style={{ color: tone.danger, fontVariant: ['tabular-nums'], lineHeight: 20 }}
              >
                {formatAlertTime(entry.atMs)} ·{' '}
                {entry.code ? diagnosticMessage(entry.code) : '系统投递失败'}
              </Text>
            ))}
          </Panel>
        </>
      )}
    </Page>
  );
}

const diagStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
});
