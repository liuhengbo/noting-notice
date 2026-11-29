import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActivityIndicator, Button, RadioButton, Text } from 'react-native-paper';
import type { ImportConflictPolicy, ImportMode } from '../contracts/domain';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type BackupPreview,
  type BackupResult,
} from '../src/features/native';
import { formatAlertTime } from '../src/features/task-display';
import { Heading, Hint, Page, Panel, styles } from '../src/features/ui';

const policyNames: Record<ImportConflictPolicy, string> = {
  KEEP_LOCAL: '保留本机',
  USE_IMPORTED: '使用备份',
  SKIP: '跳过冲突项',
  USE_NEWEST: '使用最近更新的记录',
};

const groupNames: Record<string, string> = {
  categories: '分类',
  tags: '标签',
  settings: '设置',
  计划及期次: '计划及期次',
};

export default function BackupPage() {
  const [includeHistory, setIncludeHistory] = useState(true);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [mode, setMode] = useState<ImportMode>('MERGE');
  const [policy, setPolicy] = useState<ImportConflictPolicy>('KEEP_LOCAL');
  const [conflictCount, setConflictCount] = useState(10);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<BackupResult | null>(null);
  const working = useRef(false);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function chooseFile() {
    return run(async () => {
      setPreview(null);
      setResult(null);
      setMode('MERGE');
      setPolicy('KEEP_LOCAL');
      setConflictCount(10);
      setPreview(await reminder.inspectBackup());
    });
  }

  function apply() {
    if (!preview) return;
    const perform = () =>
      void run(async () => {
        setResult(await reminder.applyBackup(preview.token, mode, policy));
        setPreview(null);
      });
    if (mode === 'MERGE') {
      perform();
      return;
    }
    Alert.alert(
      '替换本机数据？',
      '此操作会用备份覆盖本机的任务、历史和可移植设置。你可以先导出本机备份。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '继续',
          style: 'destructive',
          onPress: () =>
            Alert.alert('确认替换本机数据？', '请确认已核对来源文件和备份内容。', [
              { text: '取消', style: 'cancel' },
              { text: '确认替换', style: 'destructive', onPress: perform },
            ]),
        },
      ],
    );
  }

  return (
    <Page>
      <Panel>
        <Heading>导出备份</Heading>
        <Hint>
          JSON 备份包含可读的提醒内容和备注。文件保存在系统文件选择器中选定的位置，也可在那里删除。
        </Hint>
        <RadioButton.Group
          value={includeHistory ? 'all' : 'tasks'}
          onValueChange={(choice) => setIncludeHistory(choice === 'all')}
        >
          <RadioButton.Item disabled={busy} label="全部数据" value="all" />
          <RadioButton.Item disabled={busy} label="仅任务" value="tasks" />
        </RadioButton.Group>
        <Hint>
          {includeHistory
            ? '包含任务、周期例外、分类标签、历史和应用设置。'
            : '包含计划、周期例外、分类标签、未完成期次和设置，保留跳过例外。'}
        </Hint>
        <Button
          mode="contained"
          contentStyle={styles.button}
          disabled={busy}
          onPress={() =>
            void run(async () => {
              setStatus('');
              const saved = await reminder.exportBackup(includeHistory);
              if (saved) setStatus(`备份已保存。SHA-256 ${saved.checksum}`);
            })
          }
        >
          选择保存位置
        </Button>
        {!!status && (
          <Text selectable accessibilityLiveRegion="polite">
            {status}
          </Text>
        )}
      </Panel>
      <Panel>
        <Heading>从备份恢复</Heading>
        <Hint>选择不超过 25 MB 的如期 JSON 文件，先核对备份内容，再确认恢复。</Hint>
        <Button
          mode="outlined"
          contentStyle={styles.button}
          disabled={busy}
          onPress={() => void chooseFile()}
        >
          选择 JSON 文件
        </Button>
      </Panel>
      {busy && <ActivityIndicator accessibilityLabel="正在处理备份" />}
      {!!error && (
        <Panel>
          <Text accessibilityLiveRegion="polite">{error}</Text>
          {preview && (
            <Button
              contentStyle={styles.button}
              disabled={busy}
              onPress={() =>
                void run(async () => setPreview(await reminder.refreshBackupPreview()))
              }
            >
              重新检查预览
            </Button>
          )}
        </Panel>
      )}
      {preview && (
        <Panel>
          <Heading>备份预览</Heading>
          <Hint>
            {preview.counts.tasks} 项任务 · {preview.counts.occurrences} 项期次 ·{' '}
            {preview.counts.categories} 个分类 · {preview.counts.tags} 个标签
          </Hint>
          <Hint>
            {preview.counts.occurrence_overrides} 项单次例外 · {preview.counts.settings} 项设置
          </Hint>
          <Hint>恢复后请检查系统授权。新设备缺少自选铃声时会使用系统闹钟声。</Hint>
          <RadioButton.Group value={mode} onValueChange={(value) => setMode(value as ImportMode)}>
            <RadioButton.Item disabled={busy} label="与本机合并" value="MERGE" />
            <RadioButton.Item disabled={busy} label="替换本机数据" value="REPLACE" />
          </RadioButton.Group>
          {mode === 'MERGE' && (
            <>
              <Hint>
                {preview.conflicts.length} 项冲突。任务冲突时，按整条计划及其例外、期次和历史处理。
              </Hint>
              {preview.renamedLabels > 0 && (
                <Hint>
                  {preview.renamedLabels}{' '}
                  个分类或标签同名且编号不同。合并时导入项会加短编号，两个项目都保留。
                </Hint>
              )}
              {preview.conflicts.slice(0, conflictCount).map((conflict, index) => (
                <View key={`${conflict.group}/${index}`}>
                  <Text variant="titleSmall">
                    {groupNames[conflict.group] ?? conflict.group} · {conflict.name}
                  </Text>
                  <Hint>
                    本机 {formatAlertTime(conflict.localTime)} · 备份{' '}
                    {formatAlertTime(conflict.backupTime)}
                  </Hint>
                </View>
              ))}
              {conflictCount < preview.conflicts.length && (
                <Button
                  contentStyle={styles.button}
                  onPress={() => setConflictCount((count) => count + 10)}
                >
                  显示更多冲突
                </Button>
              )}
              {preview.conflicts.length > 0 && (
                <>
                  <RadioButton.Group
                    value={policy}
                    onValueChange={(value) => setPolicy(value as ImportConflictPolicy)}
                  >
                    {(Object.keys(policyNames) as ImportConflictPolicy[]).map((value) => (
                      <RadioButton.Item
                        key={value}
                        disabled={busy}
                        label={policyNames[value]}
                        value={value}
                      />
                    ))}
                  </RadioButton.Group>
                  {policy === 'USE_NEWEST' && <Hint>不同设备的日期或时钟可能有偏差。</Hint>}
                  {policy === 'USE_IMPORTED' && (
                    <Hint>备份会替换冲突计划，包含这条计划的完成记录。</Hint>
                  )}
                </>
              )}
            </>
          )}
          <View style={styles.row}>
            <Button
              contentStyle={styles.button}
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await reminder.discardBackup();
                  setPreview(null);
                })
              }
            >
              取消恢复
            </Button>
            <Button mode="contained" contentStyle={styles.button} disabled={busy} onPress={apply}>
              {mode === 'MERGE' ? '确认合并' : '开始替换'}
            </Button>
          </View>
        </Panel>
      )}
      {result && (
        <Panel>
          <Heading>恢复完成</Heading>
          <Hint>
            已恢复 {result.importedTasks} 项任务 · 保留或跳过 {result.retainedConflicts} 项冲突 ·
            调整 {result.renamedLabels} 个重名项目
          </Hint>
          {!!scheduleMessage(result) && (
            <Text accessibilityLiveRegion="polite">{scheduleMessage(result)}</Text>
          )}
          <Button
            mode="outlined"
            contentStyle={styles.button}
            onPress={() => router.dismissTo('/settings')}
          >
            检查提醒权限
          </Button>
        </Panel>
      )}
    </Page>
  );
}
