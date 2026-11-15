import ModuleNav from '../components/ModuleNav';
import {
  Button,
  Checkbox,
  Form,
  Input,
  Popup,
  Selector,
  Tabs,
  Toast,
} from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  getMasterMeterReadingTasksControllerListTasksQueryKey,
  getMeterReadingsControllerListTasksQueryKey,
  useMasterMeterReadingTasksControllerListTasks,
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerListTasks,
  useMeterReadingsControllerRecord,
  type MasterLeaseReadingTaskDto,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import MonthField from '../components/MonthField';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import PageHeader from '../components/PageHeader';
import { currentMonth, formatDate, getErrorMessage } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import MeterReadingHistoryPopup from './meter-readings/MeterReadingHistoryPopup';
import BatchRoomReadingsPopup from './meter-readings/BatchRoomReadingsPopup';

type ReadingTask = MeterReadingTaskDto | MasterLeaseReadingTaskDto;
const MAX_BATCH_READING_TASKS = 100;
type ReadingForm = {
  month: string;
  waterValue: string;
  powerValue: string;
  waterTransitionKind: string[];
  powerTransitionKind: string[];
  waterOldFinalValue?: string;
  waterNewInitialValue?: string;
  waterTransitionReason?: string;
  powerOldFinalValue?: string;
  powerNewInitialValue?: string;
  powerTransitionReason?: string;
  note?: string;
};

const transitionOptions = [
  { label: '正常抄表', value: 'NORMAL' },
  { label: '换表', value: 'REPLACEMENT' },
  { label: '回零', value: 'RESET' },
];

const readingLabels: Record<string, string> = {
  MISSING_INITIAL: '缺少初始读数',
  OVERDUE: '已逾期',
  DUE: '待抄表',
  PENDING: '待抄表',
};

/** 分表与总表抄表任务及读数录入。 */
export default function MeterReadingsPage() {
  const pageHeader = <PageHeader title="租务" />;
  const { user } = useAuth();
  const canViewRooms = hasPermission(user, 'bill:view');
  const canManageRooms = hasPermission(user, 'bill:manage');
  const canViewMasters = hasPermission(user, 'expense:view');
  const canManageMasters = hasPermission(user, 'expense:manage');
  const canViewReadingHistory = hasPermission(user, 'bill:view');
  const client = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [focusLeaseId] = useState(
    () => searchParams.get('leaseId') ?? undefined,
  );
  const [focusMasterLeaseId] = useState(
    () => searchParams.get('masterLeaseId') ?? undefined,
  );
  const [focusMonth] = useState(() => searchParams.get('month') ?? undefined);
  const [focusConsumed, setFocusConsumed] = useState(false);
  const [tab, setTab] = useState(() =>
    focusMasterLeaseId && canViewMasters
      ? 'master'
      : canViewRooms
        ? 'rooms'
        : 'master',
  );
  const [upcomingDays, setUpcomingDays] = useState<number | undefined>(30);
  const [task, setTask] = useState<ReadingTask | null>(null);
  const [historyTask, setHistoryTask] = useState<ReadingTask | null>(null);
  const [selectedRoomTaskIds, setSelectedRoomTaskIds] = useState<string[]>([]);
  const [batchTasks, setBatchTasks] = useState<MeterReadingTaskDto[]>([]);
  const [month, setMonth] = useState(currentMonth());
  const [waterTransitionKind, setWaterTransitionKind] = useState('NORMAL');
  const [powerTransitionKind, setPowerTransitionKind] = useState('NORMAL');
  const rooms = useMeterReadingsControllerListTasks(
    { pageSize: 1000, upcomingDays, leaseId: focusLeaseId },
    { query: { enabled: canViewRooms && tab === 'rooms' } },
  );
  const masters = useMasterMeterReadingTasksControllerListTasks(
    { pageSize: 1000, upcomingDays, masterLeaseId: focusMasterLeaseId },
    { query: { enabled: canViewMasters && tab === 'master' } },
  );
  const active = tab === 'rooms' ? rooms : masters;
  const tasks = (active.data?.data.items ?? []) as ReadingTask[];
  const openTask = (item: ReadingTask) => {
    setTask(item);
    setMonth(item.month);
    setWaterTransitionKind('NORMAL');
    setPowerTransitionKind('NORMAL');
  };
  useEffect(() => {
    if (
      focusConsumed ||
      active.isLoading ||
      (!focusLeaseId && !focusMasterLeaseId)
    )
      return;
    const target = tasks.find((item) =>
      'roomNo' in item
        ? item.leaseId === focusLeaseId &&
          (!focusMonth || item.month === focusMonth)
        : item.masterLeaseId === focusMasterLeaseId,
    );
    if (target) {
      openTask(target);
    } else {
      Toast.show({
        icon: 'fail',
        content: '没有找到对应抄表任务，可能已抄齐或当前无需抄表',
      });
    }
    setFocusConsumed(true);
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [
    active.isLoading,
    focusConsumed,
    focusLeaseId,
    focusMasterLeaseId,
    focusMonth,
    openTask,
    setSearchParams,
    tasks,
  ]);
  const afterRecord = async () => {
    setTask(null);
    await Promise.all([
      client.invalidateQueries({
        queryKey: getMeterReadingsControllerListTasksQueryKey(),
      }),
      client.invalidateQueries({
        queryKey: getMasterMeterReadingTasksControllerListTasksQueryKey(),
      }),
    ]);
  };
  const roomsMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: afterRecord,
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const masterMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: afterRecord,
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const taskName = (item: ReadingTask) =>
    'roomNo' in item
      ? `${item.apartmentName} · ${item.roomNo}`
      : `${item.apartmentName} · ${item.landlordName}`;
  const taskId = (item: ReadingTask) =>
    'roomNo' in item ? item.leaseId : item.masterLeaseId;
  const save = (values: ReadingForm) => {
    if (!task) return;
    const transition = (
      kind: string,
      oldFinalValue?: string,
      newInitialValue?: string,
      reason?: string,
    ) =>
      kind === 'NORMAL'
        ? undefined
        : {
            kind: kind as 'REPLACEMENT' | 'RESET',
            oldFinalValue: Number(oldFinalValue),
            newInitialValue: Number(newInitialValue),
            reason: reason?.trim() ?? '',
          };
    const data = {
      month: values.month,
      waterValue: Number(values.waterValue),
      powerValue: Number(values.powerValue),
      waterTransition: transition(
        values.waterTransitionKind?.[0] ?? 'NORMAL',
        values.waterOldFinalValue,
        values.waterNewInitialValue,
        values.waterTransitionReason,
      ),
      powerTransition: transition(
        values.powerTransitionKind?.[0] ?? 'NORMAL',
        values.powerOldFinalValue,
        values.powerNewInitialValue,
        values.powerTransitionReason,
      ),
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
    };
    if ('roomNo' in task) {
      roomsMutation.mutate({
        data: { ...data, roomId: task.roomId, leaseId: task.leaseId },
      });
    } else {
      masterMutation.mutate({ id: task.masterLeaseId, data });
    }
  };
  const isPending = roomsMutation.isPending || masterMutation.isPending;
  const canRecord =
    task && 'roomNo' in task ? canManageRooms : canManageMasters;
  const canConfirmTransition = hasPermission(user, 'meter:transition_confirm');
  const showTransitions = Boolean(
    task && (!('roomNo' in task) || canConfirmTransition),
  );

  if (!canViewRooms && !canViewMasters) {
    return (
      <div className="page">
        {pageHeader}
        <ModuleNav module="rental" />
        <Section title="抄表任务">
          <p className="empty-hint">当前账号没有查看抄表任务的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      {pageHeader}
      <ModuleNav module="rental" />
      <div className="list-content">
        <div className="page-title">
          <strong>抄表任务</strong>
        </div>
        <div className="inline-actions">
          <Button
            size="small"
            color={upcomingDays === 30 ? 'primary' : 'default'}
            onClick={() => setUpcomingDays(30)}
          >
            未来 30 天
          </Button>
          <Button
            size="small"
            color={upcomingDays === undefined ? 'primary' : 'default'}
            onClick={() => setUpcomingDays(undefined)}
          >
            仅已到期
          </Button>
        </div>
        <Tabs
          activeKey={tab}
          onChange={(nextTab) => {
            setTab(nextTab);
            setSelectedRoomTaskIds([]);
          }}
        >
          {canViewRooms && <Tabs.Tab title="房间分表" key="rooms" />}
          {canViewMasters && <Tabs.Tab title="公寓总表" key="master" />}
        </Tabs>
        <AsyncContent
          loading={active.isLoading}
          error={active.error}
          empty={!tasks.length}
          emptyDescription={
            tab === 'rooms'
              ? '分表读数用于计算租客水电账单。'
              : '总表读数仅用于记录和对账，房东水电费用按实际账单登记。'
          }
          onRetry={() => void active.refetch()}
        >
          {tab === 'rooms' && canManageRooms && (
            <div className="inline-actions popup-section">
              <span className="metric-label">
                已选 {selectedRoomTaskIds.length} 项
              </span>
              <Button
                size="small"
                color="primary"
                disabled={!selectedRoomTaskIds.length}
                onClick={() => {
                  setBatchTasks(
                    tasks.filter(
                      (item): item is MeterReadingTaskDto =>
                        'roomNo' in item &&
                        selectedRoomTaskIds.includes(item.taskId),
                    ),
                  );
                }}
              >
                批量录入
              </Button>
            </div>
          )}
          <div className="record-list">
            {tasks.map((item) => (
              <EntityCard
                key={item.taskId}
                title={taskName(item)}
                subtitle={`应抄 ${item.month} · 出账 ${formatDate(item.billingDate)}`}
                status={
                  <StatusTag
                    status={item.readingStatus}
                    label={
                      readingLabels[item.readingStatus] ?? item.readingStatus
                    }
                  />
                }
                ariaLabel={`${taskName(item)} ${item.month} 抄表任务`}
                opensDialog
                onClick={() => {
                  if (!('roomNo' in item ? canManageRooms : canManageMasters))
                    return;
                  openTask(item);
                }}
              >
                {'roomNo' in item && canManageRooms && (
                  <div
                    className="popup-section"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      checked={selectedRoomTaskIds.includes(item.taskId)}
                      onChange={(checked) => {
                        if (
                          checked &&
                          selectedRoomTaskIds.length >= MAX_BATCH_READING_TASKS
                        ) {
                          Toast.show({
                            icon: 'fail',
                            content: `一次最多选择 ${MAX_BATCH_READING_TASKS} 项任务`,
                          });
                          return;
                        }
                        setSelectedRoomTaskIds((current) =>
                          checked
                            ? [...current, item.taskId]
                            : current.filter(
                                (taskId) => taskId !== item.taskId,
                              ),
                        );
                      }}
                    >
                      加入批量录入
                    </Checkbox>
                  </div>
                )}
                <div className="record-row-description">
                  上期水表 {item.previousWaterValue ?? '未记录'} · 上期电表{' '}
                  {item.previousPowerValue ?? '未记录'}
                </div>
                <div className="record-row-description">
                  {'roomNo' in item ? '租约' : '拿房合同'}{' '}
                  {taskId(item).slice(0, 8)}
                </div>
                {canViewReadingHistory && (
                  <Button
                    size="small"
                    onClick={(event) => {
                      event.stopPropagation();
                      setHistoryTask(item);
                    }}
                  >
                    历史记录
                  </Button>
                )}
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
      </div>
      {task && canRecord && (
        <Popup
          visible
          onClose={() => setTask(null)}
          onMaskClick={() => setTask(null)}
          bodyClassName="bottom-sheet-body"
          showCloseButton
          destroyOnClose
        >
          <div className="form-popup">
            <h2 className="popup-title">录入水电读数</h2>
            <p className="popup-subtitle">
              {taskName(task)} · 上期水 {task.previousWaterValue ?? '未记录'} ·
              电 {task.previousPowerValue ?? '未记录'}
            </p>
            <Form
              key={`${task.taskId}-${month}`}
              initialValues={{
                month,
                waterValue: '',
                powerValue: '',
                waterTransitionKind: ['NORMAL'],
                powerTransitionKind: ['NORMAL'],
              }}
              onFinish={save}
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={isPending}
                  disabled={isPending}
                >
                  {tab === 'rooms' ? '保存并重算' : '保存读数'}
                </Button>
              }
            >
              <Form.Item
                name="month"
                label="抄表月份"
                rules={[{ required: true }]}
              >
                <MonthField
                  value={month}
                  onChange={(value) => setMonth(value)}
                />
              </Form.Item>
              <Form.Item
                name="waterValue"
                label="本期水表读数"
                rules={[{ required: true }]}
              >
                <Input type="number" inputMode="decimal" min={0} />
              </Form.Item>
              {showTransitions && (
                <>
                  <Form.Item name="waterTransitionKind" label="水表读数衔接">
                    <Selector
                      className="mobile-selector"
                      options={transitionOptions}
                      value={[waterTransitionKind]}
                      onChange={(value) =>
                        setWaterTransitionKind(value[0] ?? 'NORMAL')
                      }
                      columns={3}
                    />
                  </Form.Item>
                  {waterTransitionKind !== 'NORMAL' && (
                    <>
                      <Form.Item
                        name="waterOldFinalValue"
                        label="旧水表终值 / 回零边界"
                        rules={[{ required: true, message: '请填写旧表终值' }]}
                      >
                        <Input type="number" inputMode="decimal" min={0} />
                      </Form.Item>
                      <Form.Item
                        name="waterNewInitialValue"
                        label="新水表起值（回零填 0）"
                        rules={[{ required: true, message: '请填写新表起值' }]}
                      >
                        <Input type="number" inputMode="decimal" min={0} />
                      </Form.Item>
                      <Form.Item
                        name="waterTransitionReason"
                        label="水表换表 / 回零原因"
                        rules={[{ required: true, message: '请填写原因' }]}
                      >
                        <Input maxLength={500} />
                      </Form.Item>
                    </>
                  )}
                </>
              )}
              <Form.Item
                name="powerValue"
                label="本期电表读数"
                rules={[{ required: true }]}
              >
                <Input type="number" inputMode="decimal" min={0} />
              </Form.Item>
              {showTransitions && (
                <>
                  <Form.Item name="powerTransitionKind" label="电表读数衔接">
                    <Selector
                      className="mobile-selector"
                      options={transitionOptions}
                      value={[powerTransitionKind]}
                      onChange={(value) =>
                        setPowerTransitionKind(value[0] ?? 'NORMAL')
                      }
                      columns={3}
                    />
                  </Form.Item>
                  {powerTransitionKind !== 'NORMAL' && (
                    <>
                      <Form.Item
                        name="powerOldFinalValue"
                        label="旧电表终值 / 回零边界"
                        rules={[{ required: true, message: '请填写旧表终值' }]}
                      >
                        <Input type="number" inputMode="decimal" min={0} />
                      </Form.Item>
                      <Form.Item
                        name="powerNewInitialValue"
                        label="新电表起值（回零填 0）"
                        rules={[{ required: true, message: '请填写新表起值' }]}
                      >
                        <Input type="number" inputMode="decimal" min={0} />
                      </Form.Item>
                      <Form.Item
                        name="powerTransitionReason"
                        label="电表换表 / 回零原因"
                        rules={[{ required: true, message: '请填写原因' }]}
                      >
                        <Input maxLength={500} />
                      </Form.Item>
                    </>
                  )}
                </>
              )}
              <Form.Item name="note" label="备注">
                <Input />
              </Form.Item>
            </Form>
          </div>
        </Popup>
      )}
      {batchTasks.length > 0 && (
        <BatchRoomReadingsPopup
          tasks={batchTasks}
          onClose={() => {
            setBatchTasks([]);
            setSelectedRoomTaskIds([]);
            void rooms.refetch();
          }}
        />
      )}
      <MeterReadingHistoryPopup
        task={historyTask}
        canManage={Boolean(
          historyTask &&
          ('roomNo' in historyTask ? canManageRooms : canManageMasters),
        )}
        onClose={() => setHistoryTask(null)}
      />
    </div>
  );
}
