import type { OperationProps } from '../operationGroups';
import usePageState from '../../hooks/usePageState';
import { RightOutline, UploadOutline } from 'antd-mobile-icons';
import { Button, Card, Tag, Toast, SearchBar } from 'antd-mobile';
import { useEffect, useState } from 'react';
import {
  useMeterReadingsControllerListTasks,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import usePopupTarget from '../../hooks/usePopupTarget';
import useDesktopLayout from '../../hooks/useDesktopLayout';

import ActionCard from '../../components/ActionCard';
import { mobileStatusColor } from '../../lib/status-color';
import DescriptionList from '../../components/DescriptionList/DescriptionList';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { formatDate } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import BatchRoomReadingsPopup from './BatchRoomReadingsPopup';
import RoomPicker from '../rooms/RoomPicker';
import RecordReadingForm from './RecordReadingForm';
import { DEFAULT_READING_TASK_QUERY } from './reading-task-query';
import ReadingTaskFilter from './ReadingTaskFilter';

const readingLabels: Record<string, string> = {
  MISSING_INITIAL: '缺少初始读数',
  OVERDUE: '已逾期',
  PENDING: '待抄表',
  INVALID: '读数异常',
  READ: '已抄表',
};

/** 为任务摘要和详情提供一致的读数单位与缺失提示。 */
function previousReadings(task: MeterReadingTaskDto) {
  return [
    {
      label: '上期水表',
      value:
        task.previousWaterValue == null
          ? '待补录'
          : `${task.previousWaterValue} m³`,
    },
    {
      label: '上期电表',
      value:
        task.previousPowerValue == null
          ? '待补录'
          : `${task.previousPowerValue} kWh`,
    },
  ];
}

/** 房间分表抄表任务及读数录入。 */
export default function MeterReadingsPage({
  layout,
  params: searchParams,
}: OperationProps) {
  const desktop = useDesktopLayout();
  const { user } = useAuth();

  const [focusConsumed, setFocusConsumed] = usePageState(
    'focusConsumed',
    false,
  );
  const quickRecord = searchParams.get('action') === 'record';
  const [taskFilter, setTaskFilter] = usePageState(
    'taskFilter',
    DEFAULT_READING_TASK_QUERY.upcomingDays,
  );
  const [detailTask, setDetailTask] = useState<MeterReadingTaskDto | null>(
    null,
  );
  const [task, setTask] = useState<MeterReadingTaskDto | null>(null);
  const [importVisible, setImportVisible] = useState(false);
  const [shownTask, detailTransition] = usePopupTarget(detailTask);
  const [formTask, taskTransition] = usePopupTarget(task);
  const [showImport, importTransition] = usePopupTarget(importVisible);
  const [focusLeaseId, setFocusLeaseId] = usePageState(
    'focusLeaseId',
    () => searchParams.get('leaseId') ?? undefined,
  );
  const [focusMonth] = useState(() => searchParams.get('month') ?? undefined);

  const canViewRooms = hasPermission(user, 'bill:view');

  const rooms = useMeterReadingsControllerListTasks(
    {
      ...DEFAULT_READING_TASK_QUERY,
      upcomingDays: taskFilter,
      leaseId: focusLeaseId,
    },
    { query: { enabled: canViewRooms } },
  );
  const canManageRooms = hasPermission(user, 'meter:record');
  const [roomNo, setRoomNo] = usePageState('roomNo', '');
  const tasks = rooms.data?.data.items ?? [];
  const visibleTasks = tasks.filter((item) =>
    item.roomNo.toLowerCase().includes(roomNo.trim().toLowerCase()),
  );

  useEffect(() => {
    if (focusConsumed || !rooms.isSuccess || !canManageRooms) return;
    if (!focusLeaseId) {
      if (quickRecord && tasks.length === 1) setTask(tasks[0]);
      setFocusConsumed(true);
      return;
    }
    const target = tasks.find(
      (item) =>
        item.leaseId === focusLeaseId &&
        (!focusMonth || item.month === focusMonth),
    );
    if (target) {
      setTask(target);
    } else {
      Toast.show({
        icon: 'fail',
        content: '没有找到对应抄表任务，可能已抄齐或当前无需抄表',
      });
    }
    setFocusConsumed(true);
  }, [
    rooms.isSuccess,
    canManageRooms,
    quickRecord,
    focusConsumed,
    setFocusConsumed,
    focusLeaseId,
    focusMonth,
    tasks,
  ]);

  const filtered = Boolean(
    roomNo ||
    focusLeaseId ||
    taskFilter !== DEFAULT_READING_TASK_QUERY.upcomingDays,
  );
  function clearFilters() {
    setRoomNo('');
    setFocusLeaseId(undefined);
    setTaskFilter(DEFAULT_READING_TASK_QUERY.upcomingDays);
  }

  const taskName = (item: MeterReadingTaskDto) => item.roomNo;
  if (!canViewRooms) {
    return (
      <PrimaryPageLayout {...layout}>
        <Card className="card-frame">
          <p className="supporting-text">当前账号没有查看抄表任务的权限。</p>
        </Card>
      </PrimaryPageLayout>
    );
  }

  const handleCloseImport = () => {
    setImportVisible(false);
    void rooms.refetch();
  };

  const importButton = canManageRooms && (
    <Button size="small" onClick={() => setImportVisible(true)}>
      <UploadOutline aria-hidden="true" />
      导入抄表记录
    </Button>
  );
  return (
    <PrimaryPageLayout {...layout}>
      <div className="flex flex-col gap-3">
        <div
          className={
            desktop
              ? 'flex flex-wrap items-center gap-y-1 gap-x-3 min-w-0'
              : 'grid grid-cols-1 justify-items-start gap-2 p-4 bg-surface border border-solid border-line rounded-ui-card'
          }
        >
          {!desktop && (
            <div className="flex items-center justify-between w-full gap-2 pb-3 [border-bottom:1px_solid_var(--line)]">
              <h2>抄表任务</h2>
              {importButton}
            </div>
          )}

          {!desktop && (
            <span className="text-ui-meta text-muted mt-1">
              未来几天到期（含已到期）
            </span>
          )}
          <ReadingTaskFilter value={taskFilter} onChange={setTaskFilter} />
          <SearchBar
            className="field-search w-full lg:max-w-xs"
            placeholder="在当前任务中搜索房号"
            value={roomNo}
            onChange={setRoomNo}
          />
          {canManageRooms && visibleTasks.length > 0 && (
            <div className="w-full lg:max-w-xs">
              <RoomPicker
                title="房间及月份"
                placeholder="选房录入读数"
                rooms={visibleTasks.map((item) => ({
                  id: item.taskId,
                  roomNo: item.roomNo,
                  apartmentId: item.apartmentId,
                  apartmentName: item.apartmentName,
                  floor: item.floor,
                  status: item.roomStatus,
                  detail: item.month,
                }))}
                onChange={([id]) =>
                  setTask(
                    visibleTasks.find((item) => item.taskId === id) ?? null,
                  )
                }
              />
            </div>
          )}
          {desktop && importButton}
        </div>
        {!desktop && (
          <div className="flex items-center justify-between w-full gap-2 [&_span]:text-ui-meta [&_span]:text-muted">
            <h2>房间任务</h2>
            {rooms.isSuccess && (
              <span>
                {visibleTasks.length === rooms.data.data.total
                  ? '共 ' + visibleTasks.length
                  : visibleTasks.length + ' / ' + rooms.data.data.total}{' '}
                项
              </span>
            )}
          </div>
        )}
        {rooms.isSuccess &&
          visibleTasks.some((task) => task.readingStatus === 'OVERDUE') && (
            <p className="rounded-lg bg-(--surface-warning) text-status-warning px-3 py-2 text-ui-secondary">
              当前列表中有{' '}
              {
                visibleTasks.filter((task) => task.readingStatus === 'OVERDUE')
                  .length
              }{' '}
              个逾期任务，请优先抄表。
            </p>
          )}
        <AsyncContent
          loading={rooms.isLoading}
          error={rooms.error}
          empty={!visibleTasks.length}
          emptyDescription={
            filtered ? '没有符合条件的抄表任务' : '当前时段暂无抄表任务'
          }
          emptyHint={filtered ? undefined : '可扩大天数范围查看后续任务'}
          onClear={filtered ? clearFilters : undefined}
          onRetry={() => void rooms.refetch()}
        >
          <div className={desktop ? 'flex flex-col gap-0' : 'grid gap-2'}>
            {visibleTasks.map((item) => {
              const statusLabel =
                readingLabels[item.readingStatus] ?? item.readingStatus;
              const statusTag = (
                <Tag
                  className="status-tag"
                  color={mobileStatusColor(item.readingStatus)}
                  fill="outline"
                >
                  {statusLabel}
                </Tag>
              );
              return (
                <ActionCard
                  key={item.taskId}
                  aria-label={`${taskName(item)} ${item.month} 抄表任务`}
                  onView={() => setDetailTask(item)}
                  actions={
                    canManageRooms
                      ? [
                          {
                            key: 'record',
                            text: '录入读数',
                            onClick: () => setTask(item),
                          },
                        ]
                      : undefined
                  }
                >
                  {!desktop ? (
                    <article>
                      <div className="flex items-center justify-between w-full gap-2 pb-3 [border-bottom:1px_solid_var(--line)]">
                        <div>
                          <span className="text-ui-meta text-muted mt-1">
                            {item.apartmentName} · {item.month}
                          </span>
                          <h3>{item.roomNo} 房间</h3>
                        </div>
                        {statusTag}
                      </div>
                      <DescriptionList
                        layout="stacked"
                        mobileColumns={2}
                        className="my-2 rounded-field bg-page p-3"
                        items={previousReadings(item)}
                      />
                      <div className="text-ui-meta text-muted flex items-center justify-between gap-2 [&>:nth-child(2)]:text-primary">
                        <span>截止 {formatDate(item.billingDate)}</span>
                        <RightOutline aria-hidden="true" />
                      </div>
                    </article>
                  ) : (
                    <div className="record-heading">
                      <div>
                        <div className="record-title">{taskName(item)}</div>
                        <div className="meta-text mt-1">
                          截止日期 {formatDate(item.billingDate)}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {statusTag}
                        <RightOutline aria-hidden="true" />
                      </div>
                    </div>
                  )}
                </ActionCard>
              );
            })}
          </div>
        </AsyncContent>
      </div>
      {shownTask && (
        <RecordDetailOverlay
          {...detailTransition}
          label="抄表任务详情"
          onClose={() => setDetailTask(null)}
        >
          <div className="grid min-w-0 gap-3">
            <Card className="card-frame" title={<h2>{taskName(shownTask)}</h2>}>
              <DescriptionList
                items={[
                  { label: '抄表月份', value: shownTask.month },
                  {
                    label: '截止日期',
                    value: formatDate(shownTask.billingDate),
                  },
                  {
                    label: '状态',
                    value:
                      readingLabels[shownTask.readingStatus] ??
                      shownTask.readingStatus,
                  },
                ]}
              />
            </Card>
            <Card className="card-frame" title={<h2>上期表计读数</h2>}>
              <DescriptionList
                layout="stacked"
                mobileColumns={2}
                items={previousReadings(shownTask)}
              />
            </Card>
          </div>
        </RecordDetailOverlay>
      )}
      {formTask && canManageRooms && (
        <RecordReadingForm
          task={formTask}
          transition={taskTransition}
          onClose={() => setTask(null)}
        />
      )}
      {showImport && (
        <BatchRoomReadingsPopup
          transition={importTransition}
          onClose={handleCloseImport}
        />
      )}
    </PrimaryPageLayout>
  );
}
