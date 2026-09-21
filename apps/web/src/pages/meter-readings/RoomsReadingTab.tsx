import { useMemo, useState, type Key } from 'react';
import { App, Button, Space } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMeterReadingsControllerListRoomsQueryKey,
  useMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  useMeterReadingsControllerListRooms,
  useMeterReadingsControllerRecord,
  useTenantsControllerList,
} from '@rental-hub/api-client';
import type { MeterReadingRoomDto } from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { formatMonth } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  mergeReadingsByMonth,
  defaultReadingMonth,
  earliestReadingMonth,
  withinBillingWindow,
  type MergedReadingRow,
  type ReadingCorrectionItem,
} from '../../lib/meter-reading';
import {
  BatchMeterReadingModal,
  BillingCountdownCell,
  EmptyState,
  MeterReadingCorrectModal,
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

/**
 * 分表抄表 Tab：全部生效租约按抄表紧急程度排序，展示最近读数与抄表任务状态。
 * 勾选多个待抄任务后可批量录入读数，也支持单个录入与历史读数查看更正。
 */
export function RoomsReadingTab() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  /** 出账窗口天数，null 表示不限（看全量） */
  const [upcomingDays, setUpcomingDays] = useState<number | null>(
    DEFAULT_UPCOMING_DAYS,
  );
  const [apartmentId, setApartmentId] = useState<string | undefined>();
  const [selectedLeaseIds, setSelectedLeaseIds] = useState<Key[]>([]);
  const [recording, setRecording] = useState<MeterReadingRoomDto | null>(null);
  const [historyRoom, setHistoryRoom] = useState<MeterReadingRoomDto | null>(
    null,
  );
  const [correcting, setCorrecting] = useState<MergedReadingRow | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const pagination = usePagination({ resetDeps: [upcomingDays, apartmentId] });

  // 一次取满后前端过滤分页：排序与统计都在服务端完成，窗口/公寓过滤纯前端即可
  const roomsQuery = useMeterReadingsControllerListRooms({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const rooms: MeterReadingRoomDto[] = roomsQuery.data?.data?.items ?? [];
  const visibleRooms = useMemo(
    () =>
      rooms.filter(
        (room) =>
          (!apartmentId || room.apartmentId === apartmentId) &&
          withinBillingWindow(
            room.nextBillingDate,
            upcomingDays,
            room.readingStatus,
          ),
      ),
    [rooms, apartmentId, upcomingDays],
  );
  /** 勾选且仍在当前筛选结果里的任务，批量录入的对象 */
  const selectedRooms = useMemo(
    () =>
      visibleRooms.filter((room) => selectedLeaseIds.includes(room.leaseId)),
    [visibleRooms, selectedLeaseIds],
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

  const refreshRooms = () =>
    queryClient.invalidateQueries({
      queryKey: getMeterReadingsControllerListRoomsQueryKey(),
    });

  const recordMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('抄表读数已录入');
        setRecording(null);
        void refreshRooms();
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
      void refreshRooms();
    } catch (error) {
      // 部分读数可能已更正成功，刷新历史让界面回到真实状态
      showError(error);
      if (historyRoom) void historyQuery.refetch();
    }
  };

  /** 关闭批量录入弹窗后清空勾选，避免残留指向已抄完任务的选中态 */
  const closeBatchModal = () => {
    setBatchOpen(false);
    setSelectedLeaseIds([]);
  };

  const columns: ResizableColumnType<MeterReadingRoomDto>[] = [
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
      title: '出账倒计时',
      dataIndex: 'nextBillingDate',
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
          <Button type="link" size="small" onClick={() => setHistoryRoom(row)}>
            历史读数
          </Button>
        </>
      ),
    },
  ];

  const batchButton = (
    <Button
      type="primary"
      disabled={selectedRooms.length === 0}
      onClick={() => setBatchOpen(true)}
    >
      批量录入读数
      {selectedRooms.length > 0 ? `（${selectedRooms.length}）` : ''}
    </Button>
  );

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <MeterTaskFilterBar
        upcomingDays={upcomingDays}
        onUpcomingDaysChange={setUpcomingDays}
        apartmentId={apartmentId}
        onApartmentIdChange={setApartmentId}
        extra={batchButton}
      />
      <ResizableTable<MeterReadingRoomDto>
        rowKey="leaseId"
        loading={roomsQuery.isLoading}
        columns={columns}
        dataSource={visibleRooms}
        rowSelection={{
          selectedRowKeys: selectedLeaseIds,
          onChange: setSelectedLeaseIds,
          // 本月已抄的行不参与批量录入，避免误录重复读数
          getCheckboxProps: (row) => ({
            disabled: row.readingStatus === 'READ',
          }),
        }}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: <EmptyState icon="✅" text="当前没有待抄表的房间" />,
        }}
        pagination={{ ...pagination.pagination, total: visibleRooms.length }}
      />
      <MeterReadingRecordModal
        open={!!recording}
        title={`录入读数${recording ? `（${recording.apartmentName}-${recording.roomNo}）` : ''}`}
        confirmLoading={recordMutation.isPending}
        lastWaterValue={recording?.lastWaterValue}
        lastPowerValue={recording?.lastPowerValue}
        defaultMonth={
          recording
            ? defaultReadingMonth(recording.readingStatus, recording.startDate)
            : undefined
        }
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
        onCorrect={setCorrecting}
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
          rooms={selectedRooms}
          defaultMonth={earliestReadingMonth(selectedRooms)}
          onClose={closeBatchModal}
          onAnySaved={() => void refreshRooms()}
        />
      )}
    </Space>
  );
}
