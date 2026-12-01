import { usePermission } from '../../auth/AuthContext';
import { useEffect, useMemo, useState, type Key } from 'react';
import { App, Button, Space } from 'antd';
import dayjs from 'dayjs';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMeterReadingsControllerListTasksQueryKey,
  useMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  useMeterReadingsControllerListTasks,
  useMeterReadingsControllerRecord,
  useTenantsControllerList,
} from '@rental-hub/api-client';
import type {
  MeterReadingTaskDto,
  RecordMeterReadingResultDto,
} from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { formatMonth } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  mergeReadingsByMonth,
  previousReadingText,
  type MergedReadingRow,
  type ReadingCorrectionItem,
} from './meter-reading';
import { EmptyState, ResizableTable } from '../../components';
import { BatchMeterReadingModal } from './BatchMeterReadingModal';
import { BillingCountdownCell } from './MeterReadingTaskStatusTag';
import { MeterReadingCorrectModal } from './MeterReadingCorrectModal';
import { MeterReadingHistoryModal } from './MeterReadingHistoryModal';
import { MeterReadingRecordModal } from './MeterReadingRecordModal';
import { MeterReadingTaskStatusTag } from './MeterReadingTaskStatusTag';
import type { ResizableColumnType } from '../../components';
import {
  DEFAULT_UPCOMING_DAYS,
  MeterTaskFilterBar,
} from './MeterTaskFilterBar';

/**
 * 分表抄表 Tab（抄表任务视角）：一条 = 一个租约的某一个应抄月份，只列读数未齐的任务，
 * 已抄月份与不按表计费的租约不出现。可勾选多个任务批量录入，也支持单个录入与历史查看更正。
 * 深链定位（focusLeaseId）：账单页「去补录」跳转而来，按租约拉取其任务并打开对应月份录入弹窗。
 */
export function RoomsReadingTab({
  focusLeaseId,
  focusMonth,
}: {
  focusLeaseId?: string;
  focusMonth?: string;
}) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  /** 出账窗口天数，null 表示只看已到期/逾期任务 */
  const has = usePermission();
  const canAdjust = has('bill:adjust');
  const canRecord = has('meter:record');
  const [upcomingDays, setUpcomingDays] = useState<number | null>(
    DEFAULT_UPCOMING_DAYS,
  );
  const [apartmentId, setApartmentId] = useState<string | undefined>();
  const [selectedTaskIds, setSelectedTaskIds] = useState<Key[]>([]);
  const [recording, setRecording] = useState<MeterReadingTaskDto | null>(null);
  /** 深链定位：仅在该租约任务加载完成前携带，消费后清空 */
  const [focusLease, setFocusLease] = useState(focusLeaseId);
  const [historyRoom, setHistoryRoom] = useState<MeterReadingTaskDto | null>(
    null,
  );
  const [correcting, setCorrecting] = useState<MergedReadingRow | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const pagination = usePagination({ resetDeps: [upcomingDays, apartmentId] });

  const tasksQuery = useMeterReadingsControllerListTasks({
    pageSize: MAX_PAGE_SIZE,
    apartmentId,
    upcomingDays: upcomingDays ?? undefined,
    leaseId: focusLease,
  });
  const tasks: MeterReadingTaskDto[] = tasksQuery.data?.data?.items ?? [];
  /** 勾选且仍在当前结果里的任务，批量录入的对象 */
  const selectedTasks = useMemo(
    () => tasks.filter((task) => selectedTaskIds.includes(task.taskId)),
    [tasks, selectedTaskIds],
  );

  const tenantsQuery = useTenantsControllerList({ pageSize: MAX_PAGE_SIZE });
  const tenantNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const tenant of tenantsQuery.data?.data?.items ?? []) {
      map.set(tenant.id, tenant.name);
    }
    return map;
  }, [tenantsQuery.data]);

  const historyQuery = useMeterReadingsControllerList(
    historyRoom
      ? { roomId: historyRoom.roomId, pageSize: MAX_PAGE_SIZE }
      : undefined,
    { query: { enabled: !!historyRoom } },
  );
  const historyRows = useMemo(
    () => mergeReadingsByMonth(historyQuery.data?.data?.items ?? []),
    [historyQuery.data],
  );

  const refreshTasks = () =>
    queryClient.invalidateQueries({
      queryKey: getMeterReadingsControllerListTasksQueryKey(),
    });

  // 深链定位：按租约拉取任务后找到目标月份（缺省取最紧急的一条），打开录入弹窗（仅消费一次）
  useEffect(() => {
    if (!focusLease || tasksQuery.isLoading) return;
    const candidates = tasks.filter((task) => task.leaseId === focusLease);
    const target =
      (focusMonth && candidates.find((task) => task.month === focusMonth)) ??
      candidates[0];
    if (!target) {
      message.warning('未找到该房间的抄表任务：可能已抄齐或已退租');
      setFocusLease(undefined);
      return;
    }
    // 读数异常任务读数齐全，直接进入历史读数更正；其余打开录入弹窗
    if (target.readingStatus === 'INVALID') setHistoryRoom(target);
    else if (canRecord) setRecording(target);
    setFocusLease(undefined);
  }, [focusLease, focusMonth, tasksQuery.isLoading, tasks, canRecord]);

  const recordMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: (response) => {
        const detail = (response.data ?? undefined) as
          RecordMeterReadingResultDto | undefined;
        const completed = detail?.completedBillIds?.length ?? 0;
        message.success(
          completed > 0
            ? `读数已录入，${completed} 张账单完成出账`
            : '抄表读数已录入',
        );
        setRecording(null);
        void refreshTasks();
        if (historyRoom) void historyQuery.refetch();
      },
      onError: showError,
    },
  });

  const correctMutation = useMeterReadingsControllerCorrect();

  /** 更正读数：逐条提交实际改动的读数（同月水电各一条），汇总被重算的账单数 */
  const handleCorrectSubmit = async (
    items: ReadingCorrectionItem[],
    reason: string,
  ) => {
    if (correctMutation.isPending) return;
    try {
      let recalculated = 0;
      for (const item of items) {
        const response = await correctMutation.mutateAsync({
          id: item.readingId,
          data: {
            value: item.value,
            month: item.month,
            reason,
          },
        });
        if (response.status === 200)
          recalculated += response.data.recalculatedBillIds.length;
      }
      message.success(
        recalculated > 0
          ? `读数已更正，并重算了 ${recalculated} 张账单`
          : '读数已更正',
      );
      setCorrecting(null);
      if (historyRoom) void historyQuery.refetch();
      void refreshTasks();
    } catch (error) {
      // 部分读数可能已更正成功，刷新历史让界面回到真实状态
      showError(error);
      if (historyRoom) void historyQuery.refetch();
    }
  };

  /** 关闭批量录入弹窗后清空勾选，避免残留指向已抄完任务的选中态 */
  const closeBatchModal = () => {
    setBatchOpen(false);
    setSelectedTaskIds([]);
  };

  const columns: ResizableColumnType<MeterReadingTaskDto>[] = [
    {
      title: '公寓-房间',
      key: 'room',
      width: 150,
      minWidth: 110,
      render: (_, row) => `${row.apartmentName}-${row.roomNo}`,
    },
    {
      title: '租客',
      dataIndex: 'tenantId',
      width: 100,
      minWidth: 90,
      render: (tenantId: string) => tenantNames.get(tenantId) ?? '-',
    },
    {
      title: '应抄月份',
      dataIndex: 'month',
      width: 100,
      minWidth: 90,
      render: (month: string) => formatMonth(month),
    },
    {
      title: '出账倒计时',
      dataIndex: 'billingDate',
      width: 110,
      minWidth: 95,
      render: (_, row) => (
        <BillingCountdownCell nextBillingDate={row.billingDate} />
      ),
    },
    {
      title: '抄表状态',
      dataIndex: 'readingStatus',
      width: 170,
      minWidth: 130,
      render: (_, row) => (
        <MeterReadingTaskStatusTag
          status={row.readingStatus}
          startDate={row.startDate}
          nextBillingDate={row.billingDate}
        />
      ),
    },
    {
      title: '上一期水表读数',
      key: 'previousWater',
      width: 140,
      minWidth: 110,
      align: 'right',
      render: (_, row) =>
        previousReadingText(row.previousWaterValue, row.previousWaterMonth),
    },
    {
      title: '上一期电表读数',
      key: 'previousPower',
      width: 140,
      minWidth: 110,
      align: 'right',
      render: (_, row) =>
        previousReadingText(row.previousPowerValue, row.previousPowerMonth),
    },
    {
      title: '操作',
      key: 'action',
      width: 140,
      minWidth: 120,
      fixed: 'right',
      render: (_, row) =>
        row.readingStatus === 'INVALID' ? (
          <Button
            type="link"
            size="small"
            danger
            onClick={() => setHistoryRoom(row)}
          >
            {canAdjust ? '更正读数' : '查看记录'}
          </Button>
        ) : (
          <>
            {canRecord && (
              <Button
                type="link"
                size="small"
                onClick={() => setRecording(row)}
              >
                录入读数
              </Button>
            )}
            <Button
              type="link"
              size="small"
              onClick={() => setHistoryRoom(row)}
            >
              历史读数
            </Button>
          </>
        ),
    },
  ];

  const batchButton = (
    <Button
      type="primary"
      disabled={selectedTasks.length === 0}
      onClick={() => setBatchOpen(true)}
    >
      批量录入读数
      {selectedTasks.length > 0 ? `（${selectedTasks.length}）` : ''}
    </Button>
  );

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <MeterTaskFilterBar
        upcomingDays={upcomingDays}
        onUpcomingDaysChange={setUpcomingDays}
        apartmentId={apartmentId}
        onApartmentIdChange={setApartmentId}
        extra={canRecord && batchButton}
      />
      <ResizableTable<MeterReadingTaskDto>
        rowKey="taskId"
        loading={tasksQuery.isLoading}
        columns={columns}
        dataSource={tasks}
        rowSelection={
          canRecord
            ? {
                selectedRowKeys: selectedTaskIds,
                onChange: setSelectedTaskIds,
                // 读数异常任务读数齐全，需去更正而非重新录入，不参与批量补录
                getCheckboxProps: (row) => ({
                  disabled: row.readingStatus === 'INVALID',
                }),
              }
            : undefined
        }
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: <EmptyState icon="✅" text="当前没有待抄表的任务" />,
        }}
        pagination={{ ...pagination.pagination, total: tasks.length }}
      />
      <MeterReadingRecordModal
        open={!!recording}
        title={`录入读数${recording ? `（${recording.apartmentName}-${recording.roomNo}）` : ''}`}
        confirmLoading={recordMutation.isPending}
        lastWaterValue={recording?.previousWaterValue}
        lastPowerValue={recording?.previousPowerValue}
        nextWaterValue={recording?.nextWaterValue}
        nextWaterMonth={recording?.nextWaterMonth}
        nextPowerValue={recording?.nextPowerValue}
        nextPowerMonth={recording?.nextPowerMonth}
        defaultMonth={recording ? dayjs(`${recording.month}-01`) : undefined}
        onCancel={() => setRecording(null)}
        onSubmit={(payload) => {
          if (!recording) return;
          recordMutation.mutate({
            data: { roomId: recording.roomId, ...payload },
          });
        }}
      />
      <MeterReadingHistoryModal
        open={!!historyRoom}
        title={`历史读数${historyRoom ? `（${historyRoom.apartmentName}-${historyRoom.roomNo}）` : ''}`}
        loading={historyQuery.isLoading}
        rows={historyRows}
        onCorrect={canAdjust ? setCorrecting : undefined}
        onCancel={() => setHistoryRoom(null)}
      />
      <MeterReadingCorrectModal
        open={!!correcting}
        title={`更正读数${historyRoom ? `（${historyRoom.apartmentName}-${historyRoom.roomNo}）` : ''}`}
        row={correcting}
        confirmLoading={correctMutation.isPending}
        onCancel={() => setCorrecting(null)}
        onSubmit={(items, reason) => void handleCorrectSubmit(items, reason)}
      />
      {batchOpen && (
        <BatchMeterReadingModal
          tasks={selectedTasks}
          onClose={closeBatchModal}
          onAnySaved={() => void refreshTasks()}
        />
      )}
    </Space>
  );
}
