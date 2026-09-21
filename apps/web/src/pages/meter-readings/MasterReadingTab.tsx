import { useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Space } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMasterMeterReadingTasksControllerListTasksQueryKey,
  useMasterMeterReadingsControllerRecord,
  useMasterMeterReadingTasksControllerListTasks,
  useMeterReadingsControllerList,
  type MasterLeaseReadingTaskDto,
  type RecordMasterMeterReadingResultDto,
} from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { formatMonth } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  defaultReadingMonth,
  mergeReadingsByMonth,
  withinBillingWindow,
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
 * 总表抄表 Tab：全部生效拿房合同（抄表结算）按抄表紧急程度排序，录入读数并查看历史。
 * 深链定位（focusMasterLeaseId）：应付页 / 拿房合同详情「去抄表」跳转而来，自动定位合同并打开录入弹窗。
 */
export function MasterReadingTab({
  focusMasterLeaseId,
}: {
  focusMasterLeaseId?: string;
}) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  /** 出账窗口天数，null 表示不限（看全量） */
  const [upcomingDays, setUpcomingDays] = useState<number | null>(
    DEFAULT_UPCOMING_DAYS,
  );
  const [apartmentId, setApartmentId] = useState<string | undefined>();
  const [recording, setRecording] = useState<MasterLeaseReadingTaskDto | null>(
    null,
  );
  const [historyLease, setHistoryLease] =
    useState<MasterLeaseReadingTaskDto | null>(null);
  const focusConsumedRef = useRef(false);
  const pagination = usePagination({ resetDeps: [upcomingDays, apartmentId] });

  const tasksQuery = useMasterMeterReadingTasksControllerListTasks();
  const tasks: MasterLeaseReadingTaskDto[] = tasksQuery.data?.data?.items ?? [];

  // 深链定位：任务列表加载后定位该合同，解除窗口过滤并打开录入弹窗（仅消费一次）
  useEffect(() => {
    if (
      !focusMasterLeaseId ||
      focusConsumedRef.current ||
      tasksQuery.isLoading
    ) {
      return;
    }
    focusConsumedRef.current = true;
    const task = tasks.find(
      (item) => item.masterLeaseId === focusMasterLeaseId,
    );
    if (!task) {
      message.warning('未找到该合同的总表抄表任务：合同可能未配置总表');
      return;
    }
    setUpcomingDays(null);
    setApartmentId(undefined);
    setRecording(task);
    // 仅在深链标记或任务数据变化时消费一次
  }, [focusMasterLeaseId, focusConsumedRef, tasksQuery.isLoading, tasks]);

  const visibleTasks = useMemo(
    () =>
      tasks.filter(
        (task) =>
          (!apartmentId || task.apartmentId === apartmentId) &&
          withinBillingWindow(
            task.nextBillingDate,
            upcomingDays,
            task.readingStatus,
          ),
      ),
    [tasks, apartmentId, upcomingDays],
  );

  const historyQuery = useMeterReadingsControllerList(
    historyLease
      ? { masterLeaseId: historyLease.masterLeaseId, pageSize: MAX_PAGE_SIZE }
      : undefined,
    { query: { enabled: !!historyLease } },
  );
  const historyRows = useMemo(
    () => mergeReadingsByMonth(historyQuery.data?.data?.items ?? []),
    [historyQuery.data],
  );

  const recordMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: (result) => {
        const detail = result.data as
          RecordMasterMeterReadingResultDto | undefined;
        const completed = detail?.completedExpenseIds?.length ?? 0;
        message.success(
          completed > 0
            ? `总表读数已录入，${completed} 笔应付水电已完成出账`
            : '总表读数已录入',
        );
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
      title: '出账倒计时',
      key: 'nextBillingDate',
      width: 105,
      minWidth: 90,
      render: (_, row) => (
        <BillingCountdownCell nextBillingDate={row.nextBillingDate} />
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
          nextBillingDate={row.nextBillingDate}
        />
      ),
    },
    {
      title: '最近抄表月份',
      key: 'lastReadingMonth',
      width: 105,
      minWidth: 90,
      render: (_, row) => {
        const months = [row.lastWaterMonth, row.lastPowerMonth]
          .filter((m): m is string => !!m)
          .sort();
        return months.length ? formatMonth(months[months.length - 1]) : '-';
      },
    },
    {
      title: '最近水表读数',
      dataIndex: 'lastWaterValue',
      width: 110,
      minWidth: 90,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '最近电表读数',
      dataIndex: 'lastPowerValue',
      width: 110,
      minWidth: 90,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 140,
      minWidth: 120,
      fixed: 'right',
      render: (_, row) => (
        <>
          <Button type="link" size="small" onClick={() => setRecording(row)}>
            录入读数
          </Button>
          <Button type="link" size="small" onClick={() => setHistoryLease(row)}>
            历史读数
          </Button>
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
        rowKey="masterLeaseId"
        loading={tasksQuery.isLoading}
        columns={columns}
        dataSource={visibleTasks}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: (
            <EmptyState icon="⚡" text="暂无总表；总表在拿房合同签约后配置" />
          ),
        }}
        pagination={{ ...pagination.pagination, total: visibleTasks.length }}
      />
      <MeterReadingRecordModal
        open={!!recording}
        title={`录入总表读数${recording ? `（${masterLeaseLabel(recording)}）` : ''}`}
        confirmLoading={recordMutation.isPending}
        lastWaterValue={recording?.lastWaterValue}
        lastPowerValue={recording?.lastPowerValue}
        defaultMonth={
          recording
            ? defaultReadingMonth(recording.readingStatus, recording.startDate)
            : undefined
        }
        descriptionSuffix="；录入后将自动重算待补齐的应付水电。"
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
