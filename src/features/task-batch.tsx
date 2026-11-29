import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button, Dialog, Portal, ProgressBar, Text } from 'react-native-paper';
import {
  errorMessage,
  reminder,
  scheduleMessage,
  type TaskLabel,
  type TaskSummary,
} from './native';
import { Hint, Panel, styles } from './ui';

type BatchAction = 'PAUSE' | 'RESUME' | 'DELETE' | 'MOVE_CATEGORY' | 'COMPLETE_DUE';
type ReversibleAction = Extract<BatchAction, 'PAUSE' | 'RESUME' | 'MOVE_CATEGORY'>;
type BatchTarget = {
  id: string;
  title: string;
  revision: number;
  currentCategory: string | null;
  category: string | null;
};

type BatchReport = {
  action: BatchAction;
  total: number;
  applied: number;
  completed: number;
  failures: string[];
  warnings: string[];
  undo?: { action: ReversibleAction; targets: BatchTarget[] };
};

const operations: Record<BatchAction, string> = {
  PAUSE: '暂停计划',
  RESUME: '恢复计划',
  DELETE: '删除计划',
  MOVE_CATEGORY: '移动分类',
  COMPLETE_DUE: '完成已到期期次',
};

export function TaskBatch({
  tasks,
  hidden,
  categories,
  onRunningChange,
  onRefresh,
}: {
  tasks: TaskSummary[];
  hidden: number;
  categories: TaskLabel[];
  onRunningChange: (running: boolean) => void;
  onRefresh: () => Promise<void>;
}) {
  const [action, setAction] = useState<BatchAction | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<BatchReport | null>(null);
  const running = useRef(false);

  async function run(operation: BatchAction, targets: BatchTarget[], canUndo: boolean) {
    if (running.current || targets.length === 0) return;
    const cutoff = Date.now();
    running.current = true;
    onRunningChange(true);
    setAction(null);
    setReport(null);
    setProgress({ done: 0, total: targets.length });
    const undoTargets: BatchTarget[] = [];
    const failures: string[] = [];
    const warnings = new Set<string>();
    let completed = 0;
    for (const [index, item] of targets.entries()) {
      const command = randomUUID();
      try {
        switch (operation) {
          case 'MOVE_CATEGORY': {
            const revision = await reminder.moveTaskCategory(
              item.id,
              item.category,
              command,
              item.revision,
            );
            undoTargets.push({ ...item, revision, category: item.currentCategory });
            break;
          }
          case 'COMPLETE_DUE': {
            const result = await reminder.completeDueOccurrences(
              item.id,
              cutoff,
              command,
              item.revision,
            );
            completed += result.count;
            const warning = scheduleMessage(result);
            if (warning) warnings.add(warning);
            break;
          }
          default: {
            const result = await reminder.changeTaskState(
              item.id,
              operation,
              command,
              item.revision,
            );
            undoTargets.push({ ...item, revision: result.revision });
            const warning = scheduleMessage(result);
            if (warning) warnings.add(warning);
          }
        }
      } catch (failure) {
        failures.push(`${item.title} · ${errorMessage(failure)}`);
      }
      setProgress({ done: index + 1, total: targets.length });
    }
    const inverse: ReversibleAction | null =
      operation === 'PAUSE'
        ? 'RESUME'
        : operation === 'RESUME'
          ? 'PAUSE'
          : operation === 'MOVE_CATEGORY'
            ? operation
            : null;
    try {
      await onRefresh();
    } finally {
      running.current = false;
      onRunningChange(false);
      setProgress(null);
      setReport({
        action: operation,
        total: targets.length,
        applied: targets.length - failures.length,
        completed,
        failures,
        warnings: [...warnings],
        undo:
          canUndo && inverse && undoTargets.length
            ? { action: inverse, targets: undoTargets }
            : undefined,
      });
    }
  }

  function confirm(operation: BatchAction) {
    const targets = tasks.map((task) => ({
      id: task.id,
      title: task.input.title,
      revision: task.revision,
      currentCategory: task.input.categoryId ?? null,
      category,
    }));
    if (operation !== 'DELETE' && operation !== 'COMPLETE_DUE') {
      void run(operation, targets, true);
      return;
    }
    Alert.alert(
      `${operations[operation]}？`,
      operation === 'DELETE'
        ? `将删除所选的 ${targets.length} 项计划。完成、跳过和错过的记录会保留。`
        : `将完成所选 ${targets.length} 项计划中截至现在仍未处理的期次。未来期次会保留。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '确认',
          style: operation === 'DELETE' ? 'destructive' : 'default',
          onPress: () => void run(operation, targets, false),
        },
      ],
    );
  }

  return (
    <>
      <Panel>
        <Hint>
          已选择 {tasks.length} 项计划{hidden > 0 ? `，其中 ${hidden} 项当前未显示` : ''}
        </Hint>
        <Button
          mode="contained-tonal"
          contentStyle={styles.button}
          disabled={!tasks.length || !!progress}
          onPress={() => setAction('PAUSE')}
        >
          批量操作
        </Button>
        {progress && (
          <>
            <Text accessibilityLiveRegion="polite">
              已处理 {progress.done} / {progress.total} 项
            </Text>
            <ProgressBar progress={progress.done / progress.total} />
          </>
        )}
      </Panel>
      <Portal>
        <Dialog visible={action !== null} onDismiss={() => setAction(null)}>
          <Dialog.Title>批量操作</Dialog.Title>
          <Dialog.Content>
            <View style={styles.row}>
              {(Object.keys(operations) as BatchAction[]).map((option) => (
                <Button
                  key={option}
                  mode={action === option ? 'contained-tonal' : 'outlined'}
                  accessibilityState={{ selected: action === option }}
                  contentStyle={styles.button}
                  onPress={() => setAction(option)}
                >
                  {operations[option]}
                </Button>
              ))}
            </View>
          </Dialog.Content>
          {action === 'MOVE_CATEGORY' && (
            <Dialog.ScrollArea style={{ maxHeight: 200 }}>
              <ScrollView contentContainerStyle={styles.row}>
                {[{ id: null, name: '未分类' }, ...categories].map((option) => (
                  <Button
                    key={option.id ?? 'none'}
                    mode={category === option.id ? 'contained-tonal' : 'outlined'}
                    accessibilityState={{ selected: category === option.id }}
                    contentStyle={styles.button}
                    onPress={() => setCategory(option.id)}
                  >
                    {option.name}
                  </Button>
                ))}
              </ScrollView>
            </Dialog.ScrollArea>
          )}
          <Dialog.Actions>
            <Button contentStyle={styles.button} onPress={() => setAction(null)}>
              取消
            </Button>
            <Button contentStyle={styles.button} onPress={() => action && confirm(action)}>
              应用到 {tasks.length} 项
            </Button>
          </Dialog.Actions>
        </Dialog>
        <Dialog visible={report !== null} onDismiss={() => setReport(null)}>
          <Dialog.Title>{report ? operations[report.action] : '批量结果'}</Dialog.Title>
          <Dialog.Content>
            {report && (
              <Text>
                {report.applied} / {report.total} 项已处理，{report.failures.length} 项未应用。
              </Text>
            )}
            {report?.action === 'COMPLETE_DUE' && (
              <Hint>共完成 {report.completed} 项已到期期次。</Hint>
            )}
          </Dialog.Content>
          {!!(report?.failures.length || report?.warnings.length) && (
            <Dialog.ScrollArea style={{ maxHeight: 190 }}>
              <ScrollView>
                {report?.failures.map((failure, index) => (
                  <Text key={index}>{failure}</Text>
                ))}
                {report?.warnings.map((warning) => (
                  <Hint key={warning}>{warning}</Hint>
                ))}
              </ScrollView>
            </Dialog.ScrollArea>
          )}
          <Dialog.Actions>
            {report?.undo && (
              <Button
                contentStyle={styles.button}
                onPress={() => {
                  if (report.undo) void run(report.undo.action, report.undo.targets, false);
                }}
              >
                撤销已应用项目
              </Button>
            )}
            <Button contentStyle={styles.button} onPress={() => setReport(null)}>
              完成
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}
