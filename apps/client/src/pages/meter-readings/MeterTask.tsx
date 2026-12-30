import { LoadingState } from '../../components/ui';
import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import type { ReactNode } from 'react';
import { Notice, Picker, TaskDrawer } from '../../components/business';
import { pickerLayout } from '../../styles/drawerLayouts';
import { Batch } from './Batch';
import type { useMeterCandidates } from './useMeterCandidates';

const steps = [
  { id: 'room', label: '选择房间' },
  { id: 'readings', label: '录入读数' },
];

/** 回到选房时保留表单，按任务主键复用仍在选择中的读数。 */
export function MeterTask({
  single = false,
  title,
  close,
  back,
  headerAction,
  candidates,
  selected,
  onSelect,
  rows,
  editing,
  previous,
  footer,
}: {
  close: () => void;
  back?: () => void;
  headerAction?: ReactNode;
  single?: boolean;
  title: string;
  candidates: ReturnType<typeof useMeterCandidates>;
  selected: string[];
  onSelect: (id: string) => void;
  rows: MeterReadingTaskDto[];
  editing: boolean;
  previous: () => void;
  footer?: ReactNode;
}) {
  const { items, loading, failed, refresh } = candidates;
  return (
    <TaskDrawer
      title={title}
      grouped={editing}
      onClose={close}
      headerAction={headerAction}
      onBack={editing ? undefined : back}
      progress={single ? undefined : { steps, current: editing ? 1 : 0 }}
      className={
        single
          ? editing
            ? 'tw:open:max-h-dvh'
            : pickerLayout + ' tw:h-[var(--progress-height-limit)]'
          : undefined
      }
      bodyClassName={
        single
          ? editing
            ? 'tw:px-(--panel-x) tw:py-md'
            : 'tw:flex tw:flex-col tw:flex-1 tw:p-0'
          : undefined
      }
      footer={editing ? undefined : footer}
    >
      {!editing && failed && (
        <Notice message="部分公寓未加载" retry={refresh} />
      )}
      {!editing && loading ? (
        <LoadingState>正在读取抄表任务…</LoadingState>
      ) : (
        <Picker
          filterFloors
          hidden={editing}
          placeholder="租客、公寓或房号"
          unit="项"
          empty={
            failed ? '已加载的公寓中没有匹配的抄表任务' : '没有匹配的抄表任务'
          }
          summary={(n) => (
            <small className="tw:block tw:mt-sm">抄表任务 · {n} 项</small>
          )}
          searchText={(r) => r.person ?? ''}
          detail={(r) => (
            <>
              {r.person && <small className="tw:text-micro">{r.person}</small>}
              {r.hint && <small className="tw:text-micro">{r.hint}</small>}
            </>
          )}
          items={items}
          selected={selected}
          onSelect={onSelect}
        />
      )}
      {rows.length > 0 && (
        <Batch
          single={single}
          rows={rows}
          hidden={!editing}
          back={previous}
          complete={close}
        />
      )}
    </TaskDrawer>
  );
}
