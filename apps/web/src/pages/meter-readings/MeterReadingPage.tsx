import { useMemo, useState } from 'react';
import { App, Button, Space, Table, Tabs } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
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
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { usePagination } from '../../hooks/usePagination';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  mergeReadingsByDate,
  type MergedReadingRow,
  type ReadingCorrectionItem,
} from '../../lib/meter-reading';
import {
  BatchMeterReadingModal,
  EmptyState,
  MeterReadingCorrectModal,
  MeterReadingHistoryModal,
  MeterReadingRecordModal,
  PageCard,
  PageHeader,
} from '../../components';

export default function MeterReadingPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [recording, setRecording] = useState<MeterReadingRoomDto | null>(null);
  const [historyRoom, setHistoryRoom] = useState<MeterReadingRoomDto | null>(
    null,
  );
  const [correcting, setCorrecting] = useState<MergedReadingRow | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);

  const pendingPagination = usePagination();
  const roomsPagination = usePagination();
  // 待抄表是覆盖全部生效租约的工作台，一次取满后前端分页，避免待办统计被分页截断
  const pendingQuery = useMeterReadingsControllerListRooms({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const pendingRooms: MeterReadingRoomDto[] =
    pendingQuery.data?.data?.items ?? [];

  /** 待抄表：已到出账日或未来 3 天内出账且读数未齐全的房间（录完读数自动消失） */
  const upcomingRooms = useMemo(
    () => pendingRooms.filter((room) => room.upcoming && !room.readingsReady),
    [pendingRooms],
  );

  const historyQuery = useMeterReadingsControllerList(
    historyRoom ? { roomId: historyRoom.roomId, pageSize: 1000 } : undefined,
    { query: { enabled: !!historyRoom } },
  );
  const historyRows = useMemo(
    () => mergeReadingsByDate(historyQuery.data?.data?.items ?? []),
    [historyQuery.data],
  );

  const tenantsQuery = useTenantsControllerList({ pageSize: 1000 });
  const tenantNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const tenant of tenantsQuery.data?.data?.items ?? []) {
      map.set(tenant.id, tenant.name);
    }
    return map;
  }, [tenantsQuery.data]);

  const recordMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('抄表读数已录入');
        setRecording(null);
        void queryClient.invalidateQueries({
          queryKey: getMeterReadingsControllerListRoomsQueryKey(),
        });
        void historyQuery.refetch();
      },
      onError: showError,
    },
  });

  const correctMutation = useMeterReadingsControllerCorrect();

  /** 更正读数：逐条提交实际改动的读数（同日水电各一条），汇总被重算的账单数 */
  const handleCorrectSubmit = async (
    items: ReadingCorrectionItem[],
    reason: string,
  ) => {
    try {
      let recalculated = 0;
      for (const item of items) {
        const response = await correctMutation.mutateAsync({
          id: item.readingId,
          data: {
            value: item.value,
            readingDate: item.readingDate,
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
      void historyQuery.refetch();
      void queryClient.invalidateQueries({
        queryKey: getMeterReadingsControllerListRoomsQueryKey(),
      });
    } catch (error) {
      // 部分读数可能已更正成功，刷新历史让界面回到真实状态
      showError(error);
      void historyQuery.refetch();
    }
  };

  /** 距出账天数文案：0 天显示「今天出账」 */
  const upcomingDaysText = (date: string | null): string => {
    const days = dayjs(date).startOf('day').diff(dayjs().startOf('day'), 'day');
    return days <= 0 ? '今天出账' : `${days} 天后`;
  };

  const pendingColumns: ColumnsType<MeterReadingRoomDto> = [
    {
      title: '公寓-房间',
      key: 'room',
      render: (_, row) => `${row.apartmentName}-${row.roomNo}`,
    },
    {
      title: '租客',
      dataIndex: 'tenantId',
      width: 100,
      render: (tenantId: string) => tenantNames.get(tenantId) ?? '-',
    },
    {
      title: '预计出账日',
      dataIndex: 'nextBillingDate',
      width: 115,
      render: formatDate,
    },
    {
      title: '距今',
      key: 'days',
      width: 90,
      render: (_, row) => upcomingDaysText(row.nextBillingDate),
    },
    {
      title: '上期水表读数',
      dataIndex: 'lastWaterValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '上期电表读数',
      dataIndex: 'lastPowerValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      fixed: 'right',
      render: (_, row) => (
        <Button type="link" size="small" onClick={() => setRecording(row)}>
          录入读数
        </Button>
      ),
    },
  ];

  const allRoomsColumns: ColumnsType<MeterReadingRoomDto> = [
    {
      title: '公寓-房间',
      key: 'room',
      render: (_, row) => `${row.apartmentName}-${row.roomNo}`,
    },
    {
      title: '租客',
      dataIndex: 'tenantId',
      width: 100,
      render: (tenantId: string) => tenantNames.get(tenantId) ?? '-',
    },
    {
      title: '最近抄表日',
      key: 'lastReadingDate',
      width: 115,
      render: (_, row) => {
        const dates = [row.lastWaterReadingDate, row.lastPowerReadingDate]
          .filter((d): d is string => !!d)
          .sort();
        return dates.length ? formatDate(dates[dates.length - 1]) : '-';
      },
    },
    {
      title: '最近水表读数',
      dataIndex: 'lastWaterValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '最近电表读数',
      dataIndex: 'lastPowerValue',
      width: 110,
      align: 'right',
      render: (v: number | null) => v ?? '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      fixed: 'right',
      render: (_, row) => (
        <>
          <Button type="link" size="small" onClick={() => setRecording(row)}>
            录入读数
          </Button>
          <Button type="link" size="small" onClick={() => setHistoryRoom(row)}>
            查看历史
          </Button>
        </>
      ),
    },
  ];

  const pendingTab = (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Button
        type="primary"
        disabled={upcomingRooms.length === 0}
        onClick={() => setBatchOpen(true)}
      >
        批量录入读数
      </Button>
      <Table<MeterReadingRoomDto>
        rowKey="leaseId"
        loading={pendingQuery.isLoading}
        columns={pendingColumns}
        dataSource={upcomingRooms}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: <EmptyState icon="✅" text="当前没有待抄表的房间" />,
        }}
        pagination={{
          ...pendingPagination.pagination,
          total: upcomingRooms.length,
        }}
      />
    </Space>
  );

  const allRoomsTab = (
    <Table<MeterReadingRoomDto>
      rowKey="leaseId"
      loading={pendingQuery.isLoading}
      columns={allRoomsColumns}
      dataSource={pendingRooms}
      scroll={{ x: 'max-content' }}
      locale={{
        emptyText: (
          <EmptyState
            icon="🏠"
            text="还没有房间，先创建公寓和房间"
            action={
              <Button
                type="primary"
                onClick={() => void navigate('/apartments')}
              >
                去创建
              </Button>
            }
          />
        ),
      }}
      pagination={{
        ...roomsPagination.pagination,
        total: pendingRooms.length,
      }}
    />
  );

  return (
    <>
      <PageHeader
        title="抄表管理"
        sub="记录各房间水/电表读数，本月抄表数据将用于生成租客水电账单。"
      />
      <PageCard>
        <Tabs
          items={[
            { key: 'pending', label: '待抄表', children: pendingTab },
            { key: 'allRooms', label: '全部房间', children: allRoomsTab },
          ]}
        />
      </PageCard>
      <MeterReadingRecordModal
        open={!!recording}
        title={`录入读数${recording ? `（${recording.apartmentName}-${recording.roomNo}）` : ''}`}
        confirmLoading={recordMutation.isPending}
        lastWaterValue={recording?.lastWaterValue}
        lastPowerValue={recording?.lastPowerValue}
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
          rooms={upcomingRooms}
          onClose={() => setBatchOpen(false)}
          onAnySaved={() => {
            void queryClient.invalidateQueries({
              queryKey: getMeterReadingsControllerListRoomsQueryKey(),
            });
          }}
        />
      )}
    </>
  );
}
