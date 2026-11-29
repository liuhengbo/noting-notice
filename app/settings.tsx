import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert,
  AppState,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { ActivityIndicator, Button, Text, useTheme } from 'react-native-paper';
import type { CapabilitySnapshot } from '../contracts/domain';
import { errorMessage, reminder, scheduleMessage } from '../src/features/native';
import {
  Banner,
  Heading,
  Hint,
  Page,
  Panel,
  SectionHeader,
  SettingsRow,
  StatusPill,
  styles,
  type IconName,
  type PillTone,
} from '../src/features/ui';
import { useThemePreferences, type ThemeMode } from '../src/theme/preferences';
import type { AppTheme } from '../src/theme/theme';

const permissions = [
  {
    key: 'notifications',
    name: '通知权限',
    icon: 'bell-check-outline' as IconName,
    explanation: '允许在通知栏与锁屏显示提醒和操作。',
  },
  {
    key: 'exactAlarm',
    name: '闹钟和提醒',
    icon: 'alarm' as IconName,
    explanation: '允许系统在设定时刻精确唤醒提醒。',
  },
  {
    key: 'fullScreenIntent',
    name: '全屏提醒',
    icon: 'fullscreen' as IconName,
    explanation: '允许闹钟在锁屏状态下唤醒并展示全屏响铃界面。',
  },
] as const;

const vivoPermissions = [
  {
    key: 'lockScreenDisplay',
    name: '锁屏显示',
    icon: 'cellphone-lock' as IconName,
    explanation: 'vivo / OriginOS 必须开启此项，否则锁屏弹出响铃页会被系统立即关闭。',
  },
  {
    key: 'backgroundPopup',
    name: '后台弹出界面',
    icon: 'application-export' as IconName,
    explanation: '允许提醒触发时从后台拉起原生闹钟界面。',
  },
  {
    key: 'autoStart',
    name: '自启动',
    icon: 'power-standby' as IconName,
    explanation: '允许应用进程被回收后由系统定时广播重新唤醒响铃。',
  },
] as const;

const showVivoGuidance =
  Platform.OS === 'android' &&
  [Platform.constants.Brand, Platform.constants.Manufacturer].some((value) =>
    /^(vivo|iqoo)$/i.test(value),
  );

function statusDisplay(status: string | undefined): { label: string; variant: PillTone } {
  switch (status) {
    case 'GRANTED':
      return { label: '已开启', variant: 'positive' };
    case 'DENIED':
      return { label: '未开启', variant: 'danger' };
    case 'UNKNOWN':
      return { label: '待核对', variant: 'warning' };
    default:
      return { label: '无需单独授权', variant: 'neutral' };
  }
}

export default function ReminderSettings() {
  const { tone } = useTheme<AppTheme>();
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

  async function open(
    key: (typeof permissions)[number]['key'] | 'vivoPermissions' | 'autoStart' | 'battery',
  ) {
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
        note || '已安排在约 1 分钟后触发。请返回桌面并锁屏，检查是否亮屏并弹出原生响铃页。',
        [{ text: '确定' }],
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

  const hasVivoSection =
    showVivoGuidance ||
    (capabilities?.lockScreenDisplay !== undefined &&
      capabilities.lockScreenDisplay !== 'NOT_APPLICABLE');

  const vivoNeedsFix =
    capabilities?.lockScreenDisplay === 'DENIED' ||
    capabilities?.backgroundPopup === 'DENIED' ||
    capabilities?.autoStart === 'DENIED';

  return (
    <Page>
      <Panel>
        <Heading>外观主题</Heading>
        <View
          style={[
            settingsStyles.themeSwitch,
            { backgroundColor: tone.elevated, borderColor: tone.divider },
          ]}
        >
          {(
            [
              { value: 'SYSTEM', label: '跟随系统' },
              { value: 'LIGHT', label: '浅色' },
              { value: 'DARK', label: '深色' },
            ] as const
          ).map((option) => {
            const active = mode === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: active, disabled: themeBusy }}
                disabled={themeBusy}
                onPress={() => void setAppearance(option.value)}
                style={({ pressed }) => [
                  settingsStyles.themeSegment,
                  active && { backgroundColor: tone.accent },
                  pressed && !themeBusy && { opacity: 0.85 },
                ]}
              >
                {active && (
                  <MaterialCommunityIcons
                    name="check"
                    size={16}
                    color={tone.onAccent}
                    accessible={false}
                  />
                )}
                <Text
                  variant="labelLarge"
                  style={{
                    color: active ? tone.onAccent : tone.text,
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {!!themeError && <Banner variant="danger" message={themeError} />}
      </Panel>

      <View style={settingsStyles.section}>
        <SectionHeader title="系统权限与锁屏体检" />
        {!!error && (
          <Banner
            variant="danger"
            message={error}
            actionLabel="重试"
            onAction={() => void refresh()}
          />
        )}
        {!capabilities && !error && <ActivityIndicator accessibilityLabel="正在检查权限" />}
        {capabilities && (
          <Panel padded={false}>
            {permissions.map(({ key, name, icon, explanation }, index) => {
              const status = capabilities[key];
              const badge = statusDisplay(status);
              return (
                <SettingsRow
                  key={key}
                  icon={icon}
                  iconTone={badge.variant}
                  title={name}
                  subtitle={explanation}
                  divider={index > 0}
                  badge={<StatusPill label={badge.label} variant={badge.variant} />}
                  accessibilityLabel={`打开${name}设置`}
                  onPress={status === 'NOT_APPLICABLE' ? undefined : () => void open(key)}
                />
              );
            })}
          </Panel>
        )}

        {capabilities && hasVivoSection && (
          <Panel style={settingsStyles.vivoPanel}>
            <View style={settingsStyles.vivoHeader}>
              <Heading>vivo / OriginOS 锁屏与后台权限</Heading>
              <StatusPill
                label={vivoNeedsFix ? '需开启' : '状态正常'}
                icon={vivoNeedsFix ? 'alert-outline' : 'check'}
                variant={vivoNeedsFix ? 'warning' : 'positive'}
              />
            </View>
            <Hint>
              OriginOS
              会独立管控「锁屏显示」「后台弹出界面」和「自启动」。若未开启「锁屏显示」，到点时系统会自动关闭锁屏闹钟界面。
            </Hint>
            <View style={[settingsStyles.vivoList, { borderColor: tone.divider }]}>
              {vivoPermissions.map(({ key, name, icon, explanation }, index) => {
                const badge = statusDisplay(capabilities[key]);
                return (
                  <SettingsRow
                    key={key}
                    icon={icon}
                    iconTone={badge.variant}
                    title={name}
                    subtitle={explanation}
                    divider={index > 0}
                    badge={<StatusPill label={badge.label} variant={badge.variant} />}
                    accessibilityLabel={`前往开启 ${name}`}
                    onPress={() => void open('vivoPermissions')}
                  />
                );
              })}
            </View>
            <Button
              mode={vivoNeedsFix ? 'contained' : 'outlined'}
              icon="shield-key-outline"
              contentStyle={styles.button}
              style={settingsStyles.actionButton}
              onPress={() => void open('vivoPermissions')}
            >
              一键前往 vivo 权限设置
            </Button>
          </Panel>
        )}
      </View>

      <Panel>
        <Heading>测试闹钟</Heading>
        <Hint>安排一个约 1 分钟后触发的闹钟，用于验证锁屏亮屏、响铃与原生操作。</Hint>
        {capabilities?.canPlayAudio === false && (
          <Banner variant="warning" message="当前系统闹钟音量为零，请调高闹钟音量后再测试。" />
        )}
        <Button
          mode="contained"
          icon="alarm-check"
          contentStyle={styles.button}
          style={settingsStyles.actionButton}
          loading={busy}
          disabled={busy || !capabilities}
          onPress={testAlarm}
        >
          安排测试闹钟
        </Button>
      </Panel>

      <View style={settingsStyles.section}>
        <SectionHeader title="偏好与数据管理" />
        <Panel padded={false}>
          <SettingsRow
            icon="tune"
            iconTone="accent"
            title="默认提醒设置"
            subtitle="管理铃声、振动、重响间隔和安静时段"
            onPress={() => router.push('/alert-settings')}
          />
          <SettingsRow
            icon="database-export-outline"
            iconTone="positive"
            title="备份与恢复"
            subtitle="导出本地 JSON 备份，或从备份合并/恢复"
            divider
            onPress={() => router.push('/backup')}
          />
          <SettingsRow
            icon="battery-heart-outline"
            iconTone={capabilities?.needsBatteryOptimizationHint ? 'warning' : 'neutral'}
            title="后台运行与电池管理"
            subtitle="允许后台运行以减少厂商省电策略延迟"
            divider
            badge={
              capabilities?.needsBatteryOptimizationHint ? (
                <StatusPill label="建议检查" variant="warning" />
              ) : undefined
            }
            onPress={() => void open('battery')}
          />
          <SettingsRow
            icon="stethoscope"
            iconTone="neutral"
            title="提醒排障"
            subtitle="查看调度状态、投递记录与脱敏诊断报告"
            divider
            onPress={() => router.push('/diagnostics')}
          />
          <SettingsRow
            icon="shield-lock-outline"
            iconTone="neutral"
            title="关于与隐私"
            subtitle="离线本地存储说明与本机数据清理"
            divider
            onPress={() => router.push('/privacy')}
          />
        </Panel>
      </View>

      <Text variant="bodySmall" style={{ color: tone.muted, textAlign: 'center', lineHeight: 18 }}>
        系统强制停止、完全关机、勿扰或厂商后台限电策略仍可能影响定时唤醒。
      </Text>
    </Page>
  );
}

const settingsStyles = StyleSheet.create({
  section: { gap: 10 },
  themeSwitch: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  themeSegment: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
  },
  vivoPanel: { gap: 12 },
  vivoHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  vivoList: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  actionButton: { borderRadius: 14 },
});
