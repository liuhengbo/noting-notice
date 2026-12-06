import type { TaskInput } from '../../contracts/domain';
import { isWorkdaysRule } from '../domain/recurrence.ts';
import type { TaskSummary } from './native';
import { taskStatus } from './task-display.ts';

export const statuses = ['全部', '活动', '已暂停', '已终止', '已删除'] as const;

export interface TaskFilters {
  status: (typeof statuses)[number];
  category: string;
  tag: string;
  mode: TaskInput['mode'] | '';
  frequency: TaskInput['recurrence']['frequency'] | 'WORKDAYS' | '';
  priority: TaskInput['priority'] | '';
  sort: 'NEXT' | 'UPDATED';
}

export const defaultFilters: TaskFilters = {
  status: '全部',
  category: '',
  tag: '',
  mode: '',
  frequency: '',
  priority: '',
  sort: 'NEXT',
};

export function selectTasks(
  tasks: TaskSummary[],
  filters: TaskFilters,
  search: string,
  tagNames: ReadonlyMap<string, string>,
): TaskSummary[] {
  const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();
  const query = normalize(search.trim());
  return tasks
    .filter((task) => {
      const { input } = task;
      if (filters.status !== '全部' && filters.status !== taskStatus(task)) return false;
      if (filters.mode && filters.mode !== input.mode) return false;
      if (filters.frequency === 'WORKDAYS') {
        if (!isWorkdaysRule(input.recurrence)) return false;
      } else if (filters.frequency && filters.frequency !== input.recurrence.frequency) {
        return false;
      }
      if (filters.priority && filters.priority !== input.priority) return false;
      if (filters.category && (input.categoryId ?? 'none') !== filters.category) return false;
      if (filters.tag && !input.tagIds.includes(filters.tag)) return false;
      return (
        !query ||
        [
          input.title,
          input.note,
          task.categoryName ?? '',
          ...input.tagIds.map((id) => tagNames.get(id) ?? ''),
        ].some((value) => normalize(value).includes(query))
      );
    })
    .sort((a, b) => {
      if (filters.sort === 'NEXT') {
        const importance =
          Number(b.input.priority === 'IMPORTANT') - Number(a.input.priority === 'IMPORTANT');
        const time =
          (a.nextAlertAtMs ?? Number.MAX_SAFE_INTEGER) -
          (b.nextAlertAtMs ?? Number.MAX_SAFE_INTEGER);
        if (importance || time) return importance || time;
      }
      return b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id);
    });
}
