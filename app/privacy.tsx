import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { Button, Text, useTheme } from 'react-native-paper';
import { errorMessage, reminder } from '../src/features/native';
import { Heading, Hint, IconBadge, Page, Panel, styles } from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

export default function PrivacyPage() {
  const { tone } = useTheme<AppTheme>();
  async function openStorage() {
    try {
      await reminder.openSystemSettings('application');
    } catch (failure) {
      Alert.alert('无法打开应用信息', errorMessage(failure));
    }
  }

  return (
    <Page>
      <Panel>
        <View style={privacyStyles.brand}>
          <IconBadge icon="clock-check-outline" variant="accent" size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="titleLarge" style={[styles.heading, { color: tone.text }]}>
              如期 {Constants.expoConfig?.version}
            </Text>
            <Text variant="bodySmall" style={{ color: tone.muted }}>
              离线优先 · 本地 SQLite 单一事实源
            </Text>
          </View>
        </View>
        <Hint>
          如期无需登录，不依赖云服务。任务、历史、草稿和提醒设置全部保存在本机，提醒由 Android
          原生系统调度。
        </Hint>
      </Panel>
      <Panel>
        <Heading>备份与诊断文件</Heading>
        <Hint>
          备份内含可读的任务标题、备注等内容。你可以在系统文件管理器里找到并删除自己保存的文件。
        </Hint>
        <Hint>脱敏诊断包含权限状态、调度检查时间和错误原因。只有你主动导出时，才会生成文件。</Hint>
        <Button
          mode="outlined"
          icon="database-export-outline"
          contentStyle={styles.button}
          style={privacyStyles.btn}
          onPress={() => router.push('/backup')}
        >
          打开备份与恢复
        </Button>
      </Panel>
      <Panel>
        <Heading>清理本机数据</Heading>
        <Hint>永久删除单条任务和历史，可在删除该计划后从「全部 → 已删除」打开任务操作。</Hint>
        <Hint>
          需要清理全部本机数据时，请先备份，在 Android
          的应用信息中进入「存储」并确认清除数据。任务、历史、草稿和提醒设置会被清除，已安排的提醒也会取消。
        </Hint>
        <Button
          mode="outlined"
          icon="cog-outline"
          contentStyle={styles.button}
          style={privacyStyles.btn}
          onPress={openStorage}
        >
          打开 Android 应用信息
        </Button>
      </Panel>
    </Page>
  );
}

const privacyStyles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  btn: { borderRadius: 12 },
});
