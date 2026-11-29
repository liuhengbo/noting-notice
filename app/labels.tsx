import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  Dialog,
  IconButton,
  Portal,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import {
  errorMessage,
  reminder,
  type LabelKind,
  type TaskLabel,
  type TaskLabels,
} from '../src/features/native';
import { Banner, Hint, IconBadge, Page, Panel, SectionHeader } from '../src/features/ui';
import type { AppTheme } from '../src/theme/theme';

const kindText = { CATEGORY: '分类', TAG: '标签' };
const kinds = ['CATEGORY', 'TAG'] as const;

export default function LabelsPage() {
  const { tone } = useTheme<AppTheme>();
  const [labels, setLabels] = useState<TaskLabels | null>(null);
  const [editing, setEditing] = useState<{ kind: LabelKind; id: string | null } | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const data = await reminder.getTaskLabels();
      if (id === request.current) setLabels(data);
    } catch (failure) {
      if (id === request.current) setError(errorMessage(failure));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const updates = reminder.addListener('reminderDataChanged', refresh);
      return () => {
        request.current++;
        updates.remove();
      };
    }, [refresh]),
  );

  function edit(kind: LabelKind, label?: TaskLabel) {
    setName(label?.name ?? '');
    setError('');
    setEditing({ kind, id: label?.id ?? null });
  }

  async function run(operation: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setError('');
    setBusy(true);
    try {
      await operation();
      setEditing(null);
      await refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function remove(kind: LabelKind, label: TaskLabel) {
    const description =
      kind === 'CATEGORY' ? '相关任务会移到未分类。' : '相关任务会移除此标签并保留。';
    Alert.alert(`删除${kindText[kind]}「${label.name}」？`, description, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => void run(() => reminder.deleteTaskLabel(kind, label.id)),
      },
    ]);
  }

  return (
    <Page>
      {!labels && !error && <ActivityIndicator accessibilityLabel="正在读取分类与标签" />}
      {!editing && !!error && (
        <Banner
          variant="danger"
          message={error}
          actionLabel="重试"
          onAction={() => {
            setError('');
            void refresh();
          }}
        />
      )}
      {labels &&
        kinds.map((kind) => {
          const items = kind === 'CATEGORY' ? labels.categories : labels.tags;
          const isCategory = kind === 'CATEGORY';
          return (
            <View key={kind} style={labelStyles.section}>
              <SectionHeader
                title={kindText[kind]}
                count={items.length}
                actionLabel={`新建${kindText[kind]}`}
                onAction={() => edit(kind)}
              />
              <Panel padded={false}>
                {isCategory && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="查看未分类提醒"
                    onPress={() =>
                      router.push({ pathname: '/tasks', params: { category: 'none' } })
                    }
                    style={({ pressed }) => [
                      labelStyles.row,
                      pressed && { backgroundColor: tone.elevated },
                    ]}
                  >
                    <IconBadge icon="inbox-outline" variant="neutral" size={36} />
                    <View style={labelStyles.rowCopy}>
                      <Text variant="titleSmall" style={{ color: tone.text, fontWeight: '600' }}>
                        未分类
                      </Text>
                      <Text variant="bodySmall" style={{ color: tone.muted }}>
                        尚未归入特定分类的计划
                      </Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={20} color={tone.muted} />
                  </Pressable>
                )}

                {items.length === 0 && (
                  <View
                    style={[
                      labelStyles.emptyRow,
                      isCategory && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: tone.divider,
                      },
                    ]}
                  >
                    <Hint>还没有自定义{kindText[kind]}，点击右上角即可新建。</Hint>
                  </View>
                )}

                {items.map((label, index) => (
                  <View
                    key={label.id}
                    style={[
                      labelStyles.row,
                      (isCategory || index > 0) && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: tone.divider,
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`筛选${kindText[kind]} ${label.name}`}
                      onPress={() =>
                        router.push({
                          pathname: '/tasks',
                          params: isCategory ? { category: label.id } : { tag: label.id },
                        })
                      }
                      style={({ pressed }) => [labelStyles.rowTarget, pressed && { opacity: 0.72 }]}
                    >
                      <IconBadge
                        icon={isCategory ? 'folder-outline' : 'pound'}
                        variant={isCategory ? 'accent' : 'positive'}
                        size={36}
                      />
                      <Text
                        variant="titleSmall"
                        numberOfLines={1}
                        style={{ color: tone.text, fontWeight: '600', flex: 1 }}
                      >
                        {label.name}
                      </Text>
                    </Pressable>
                    <IconButton
                      icon="pencil-outline"
                      size={20}
                      disabled={busy}
                      accessibilityLabel={`重命名 ${label.name}`}
                      onPress={() => edit(kind, label)}
                    />
                    <IconButton
                      icon="trash-can-outline"
                      size={20}
                      iconColor={tone.danger}
                      disabled={busy}
                      accessibilityLabel={`删除 ${label.name}`}
                      onPress={() => remove(kind, label)}
                    />
                  </View>
                ))}
              </Panel>
            </View>
          );
        })}

      <Portal>
        <Dialog visible={editing !== null} dismissable={!busy} onDismiss={() => setEditing(null)}>
          {editing && (
            <>
              <Dialog.Title>
                {editing.id ? '重命名' : '新建'}
                {kindText[editing.kind]}
              </Dialog.Title>
              <Dialog.Content style={{ gap: 8 }}>
                <TextInput
                  mode="outlined"
                  label={`${kindText[editing.kind]}名称`}
                  value={name}
                  editable={!busy}
                  onChangeText={setName}
                />
                {!!error && (
                  <Text accessibilityLiveRegion="polite" style={{ color: tone.danger }}>
                    {error}
                  </Text>
                )}
              </Dialog.Content>
              <Dialog.Actions>
                <Button
                  disabled={busy}
                  onPress={() => {
                    setEditing(null);
                    setError('');
                  }}
                >
                  取消
                </Button>
                <Button
                  loading={busy}
                  disabled={busy || !name.trim()}
                  onPress={() =>
                    void run(() => reminder.saveTaskLabel(editing.kind, editing.id, name))
                  }
                >
                  保存
                </Button>
              </Dialog.Actions>
            </>
          )}
        </Dialog>
      </Portal>
    </Page>
  );
}

const labelStyles = StyleSheet.create({
  section: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 60,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  rowTarget: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
  },
  rowCopy: { flex: 1, gap: 2 },
  emptyRow: { padding: 16 },
});
