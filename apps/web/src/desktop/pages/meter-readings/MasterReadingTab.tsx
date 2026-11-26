import { usePermission } from '../../auth/AuthContext';
import { useEffect, useMemo, useState } from 'react';
import { App, Button, Space } from 'antd';
import dayjs from 'dayjs';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMasterMeterReadingTasksControllerListTasksQueryKey,
  useMasterMeterReadingsControllerRecord,
  useMasterMeterReadingTasksControllerListTasks,
  useMeterReadingsControllerList,
  type MasterLeaseReadingTaskDto,
} from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { formatMonth } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  mergeReadingsByMonth,
  previousReadingText,
} from '../../lib/meter-reading';
import {
  BillingCountdownCell,
  EmptyState,
  MeterReadingHistoryModal,
  MeterReadingRecordModal,
  MeterReadingTaskStatusTag,
  ResizableTable,
} from '../../components';
import type { ResizableColumnType } from '../../components';
import {
  DEFAULT_UPCOMING_DAYS,
  MeterTaskFilterBar,
} from './MeterTaskFilterBar';

/** 总表任务行标识：公寓 - 房东 */
function masterLeaseLabel(task: MasterLeaseReadingTaskDto): string {
  return `${task.apartmentName} - ${task.landlordName}`;
}

/**
 * 总表抄表 Tab（抄表任务视角）：一条 = 一个拿房合同的某一个应抄月份，只列读数未齐的任务，
 * 已抄月份不出现。深链定位（focusMasterLeaseId）用于打开指定合同的任务。
 */
export function MasterReadingTab({
  focusMasterLeaseId,
}: {
  focusMasterLeaseId?: string;
}) {
  const has = usePermission();
  const canRecord = has('master_meter:record') || has('expense:manage');
  const canViewHistory = has('expense:view') || has('bill:view');
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  /** 出账窗口天数，null 表示只看已到期/逾期任务 */
  const [upcomingDays, setUpcomingDays] = useState<number | null>(
    DEFAULT_UPCOMING_DAYS,
  );
  const [apartmentId, setApartmentId] = useState<string | undefined>();
  const [recording, setRecording] = useState<MasterLeaseReadingTaskDto | null>(
    null,
  );
  const [historyLease, setHistoryLease] =
    useState<MasterLeaseReadingTaskDto | null>(null);
  /** 深链定位：仅在该合同任务加载完成前携带，消费后清空 */
  const [focusLease, setFocusLease] = useState(focusMasterLeaseId);
  const pagination = usePagination({ resetDeps: [upcomingDays, apartmentId] });

  const tasksQuery = useMasterMeterReadingTasksControllerListTasks({
    upcomingDays: upcomingDays ?? undefined,
    apartmentId,
    masterLeaseId: focusLease,
  });
  const tasks: MasterLeaseReadingTaskDto[] = tasksQuery.data?.data?.items ?? [];

  // 深链定位：按合同拉取任务后取最紧急一条打开录入弹窗（仅消费一次）
  useEffect(() => {
    if (!focusLease || tasksQuery.isLoading) return;
    const target = tasks.find((task) => task.masterLeaseId === focusLease);
    if (!target) {
      message.warning('未找到该合同的总表抄表任务：可能已抄齐或未配置总表');
      setFocusLease(undefined);
      return;
    }
    if (canRecord) setRecording(target);
    setFocusLease(undefined);
  }, [focusLease, tasksQuery.isLoading, tasks, canRecord]);

  const historyQuery = useMeterReadingsControllerList(
    historyLease
      ? { masterLeaseId: historyLease.masterLeaseId, pageSize: MAX_PAGE_SIZE }
      : undefined,
    { query: { enabled: canViewHistory && !!historyLease } },
  );
  const historyRows = useMemo(
    () => mergeReadingsByMonth(historyQuery.data?.data?.items ?? []),
    [historyQuery.data],
  );

  const recordMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('总表读数已录入');
        setRecording(null);
        void queryClient.invalidateQueries({
          queryKey: getMasterMeterReadingTasksControllerListTasksQueryKey(),
        });
        if (historyLease) void historyQuery.refetch();
      },
      onError: showError,
    },
  });

  const columns: ResizableColumnType<MasterLeaseReadingTaskDto>[] = [
    {
      title: '公寓-房东',
      key: 'masterLease',
      width: 180,
      minWidth: 140,
      render: (_, row) => masterLeaseLabel(row),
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
      key: 'billingDate',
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
      render: (_, row) => (
        <>
          {canRecord && (
            <Button type="link" size="small" onClick={() => setRecording(row)}>
              录入读数
            </Button>
          )}
          {canViewHistory && (
            <Button
              type="link"
              size="small"
              onClick={() => setHistoryLease(row)}
            >
              历史读数
            </Button>
          )}
        </>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <MeterTaskFilterBar
        upcomingDays={upcomingDays}
        onUpcomingDaysChange={setUpcomingDays}
        apartmentId={apartmentId}
        onApartmentIdChange={setApartmentId}
      />
      <ResizableTable<MasterLeaseReadingTaskDto>
        rowKey="taskId"
        loading={tasksQuery.isLoading}
        columns={columns}
        dataSource={tasks}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: <EmptyState icon="⚡" text="暂无待抄表的总表任务" />,
        }}
        pagination={{ ...pagination.pagination, total: tasks.length }}
      />
      <MeterReadingRecordModal
        open={!!recording}
        title={`录入总表读数${recording ? `（${masterLeaseLabel(recording)}）` : ''}`}
        confirmLoading={recordMutation.isPending}
        lastWaterValue={recording?.previousWaterValue}
        lastPowerValue={recording?.previousPowerValue}
        nextWaterValue={recording?.nextWaterValue}
        nextWaterMonth={recording?.nextWaterMonth}
        nextPowerValue={recording?.nextPowerValue}
        nextPowerMonth={recording?.nextPowerMonth}
        defaultMonth={recording ? dayjs(`${recording.month}-01`) : undefined}
        descriptionSuffix="；读数仅用于记录和对账。"
        onCancel={() => setRecording(null)}
        onSubmit={(payload) => {
          if (!recording) return;
          recordMutation.mutate({ id: recording.masterLeaseId, data: payload });
        }}
      />
      <MeterReadingHistoryModal
        open={!!historyLease}
        title={`历史读数${historyLease ? `（${masterLeaseLabel(historyLease)}）` : ''}`}
        loading={historyQuery.isLoading}
        rows={historyRows}
        onCancel={() => setHistoryLease(null)}
      />
    </Space>
  );
}
