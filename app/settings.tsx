import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, AppState, PermissionsAndroid, Platform } from 'react-native';
import { ActivityIndicator, Button, SegmentedButtons, Text } from 'react-native-paper';
import type { CapabilitySnapshot } from '../contracts/domain';
import { errorMessage, reminder, scheduleMessage } from '../src/features/native';
import { Heading, Hint, Page, Panel, styles } from '../src/features/ui';
import { useThemePreferences, type ThemeMode } from '../src/theme/preferences';

const permissions = [
  { key: 'notifications', name: '通知', explanation: '允许在通知栏显示提醒和操作。' },
  { key: 'exactAlarm', name: '闹钟和提醒', explanation: '允许系统在设定时间唤醒提醒。' },
  {
    key: 'fullScreenIntent',
    name: '全屏提醒',
    explanation: '允许闹钟在系统支持的锁屏状态下打开响铃界面。',
  },
] as const;

const showVivoGuidance =
  Platform.OS === 'android' &&
  [Platform.constants.Brand, Platform.constants.Manufacturer].some((value) =>
    /^(vivo|iqoo)$/i.test(value),
  );

export default function ReminderSettings() {
  const { mode, changeMode } = useThemePreferences();
  const [themeBusy, setThemeBusy] = useState(false);
  const [themeError, setThemeError] = useState('');
  const [capabilities, setCapabilities] = useState<CapabilitySnapshot | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try {
      await reminder.reconcile();
      setCapabilities(await reminder.getCapabilities());
      setError('');
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refresh();
      });
      return () => listener.remove();
    }, [refresh]),
  );

  async function open(key: (typeof permissions)[number]['key'] | 'battery') {
    try {
      if (key === 'notifications' && capabilities?.notifications === 'DENIED') {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
        if (result === 'granted') {
          await refresh();
          return;
        }
      }
      await reminder.openSystemSettings(key);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  async function testAlarm() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await reminder.scheduleTestAlarm();
      const note = scheduleMessage(result);
      Alert.alert(
        '测试闹钟已保存',
        note || '已安排在约 1 分钟后触发。请退出应用界面并锁屏，检查是否响铃。',
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function setAppearance(value: ThemeMode) {
    setThemeBusy(true);
    setThemeError('');
    try {
      await changeMode(value);
    } catch (failure) {
      setThemeError(errorMessage(failure));
    } finally {
      setThemeBusy(false);
    }
  }

  return (
    <Page>
      <Panel>
        <Heading>外观</Heading>
        <SegmentedButtons
          value={mode}
          onValueChange={(value) => void setAppearance(value as ThemeMode)}
          buttons={[
            { value: 'SYSTEM', label: '跟随系统', disabled: themeBusy, style: styles.button },
            { value: 'LIGHT', label: '浅色', disabled: themeBusy, style: styles.button },
            { value: 'DARK', label: '深色', disabled: themeBusy, style: styles.button },
          ]}
        />
        {!!themeError && <Text accessibilityLiveRegion="polite">{themeError}</Text>}
      </Panel>
      <Panel>
        <Heading>备份与恢复</Heading>
        <Hint>如期将任务和历史保存在本机。可把资料导出为备份，或从选定文件恢复。</Hint>
        <Button mode="outlined" contentStyle={styles.button} onPress={() => router.push('/backup')}>
          打开备份与恢复
        </Button>
      </Panel>
      <Panel>
        <Heading>默认提醒设置</Heading>
        <Hint>管理铃声、振动、重响间隔和安静时段。</Hint>
        <Button
          mode="outlined"
          contentStyle={styles.button}
          onPress={() => router.push('/alert-settings')}
        >
          打开提醒设置
        </Button>
      </Panel>
      <Heading>系统权限</Heading>
      {!!error && (
        <Panel>
          <Text accessibilityLiveRegion="polite">{error}</Text>
          <Button onPress={refresh}>重试</Button>
        </Panel>
      )}
      {!capabilities && !error && <ActivityIndicator accessibilityLabel="正在检查权限" />}
      {capabilities &&
        permissions.map(({ key, name, explanation }) => {
          const status = capabilities[key];
          return (
            <Panel key={key}>
              <Text variant="titleMedium" style={styles.heading}>
                {name} ·{' '}
                {status === 'DENIED' ? '未开启' : status === 'GRANTED' ? '已开启' : '无需单独授权'}
              </Text>
              <Hint>{explanation}</Hint>
              {key === 'fullScreenIntent' && status === 'GRANTED' && showVivoGuidance && (
                <Hint>
                  锁屏闹钟页未显示时，可解锁并在如期的「待处理」中处理本期。需要复测全屏时，可在系统设置将如期的全屏通知关闭再开启。
                </Hint>
              )}
              {status !== 'NOT_APPLICABLE' && (
                <Button
                  mode="outlined"
                  contentStyle={styles.button}
                  accessibilityLabel={`打开${name}设置`}
                  onPress={() => open(key)}
                >
                  系统设置
                </Button>
              )}
            </Panel>
          );
        })}
      <Panel>
        <Heading>测试闹钟</Heading>
        <Hint>安排一个约 1 分钟后触发的闹钟，测试锁屏响铃和原生操作。</Hint>
        {showVivoGuidance && (
          <Hint>
            请先在手机设置中搜索「自启动」，允许如期自启动。锁屏测试仍未响铃时，在「后台耗电管理」中允许如期在后台运行后再测。
          </Hint>
        )}
        {capabilities?.canPlayAudio === false && <Hint>系统闹钟音量为零，请检查音量设置。</Hint>}
        <Button
          mode="contained"
          contentStyle={styles.button}
          loading={busy}
          disabled={busy || !capabilities}
          onPress={testAlarm}
        >
          安排测试闹钟
        </Button>
      </Panel>
      <Panel>
        <Heading>后台运行</Heading>
        <Hint>关机和系统强制停止期间可能无法触发。勿扰、静音和厂商的后台设置也会影响响铃。</Hint>
        <Button mode="outlined" contentStyle={styles.button} onPress={() => open('battery')}>
          查看系统电池设置
        </Button>
      </Panel>
      <Panel>
        <Heading>提醒排障</Heading>
        <Button
          mode="outlined"
          contentStyle={styles.button}
          onPress={() => router.push('/diagnostics')}
        >
          查看提醒状态与诊断记录
        </Button>
      </Panel>
      <Panel>
        <Heading>关于与隐私</Heading>
        <Button
          mode="outlined"
          contentStyle={styles.button}
          onPress={() => router.push('/privacy')}
        >
          查看隐私说明与数据清理
        </Button>
      </Panel>
    </Page>
  );
}
