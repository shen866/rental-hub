import { useMemo, useState } from 'react';
import { App, Button, Space } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  getMeterReadingsControllerListRoomsQueryKey,
  useMeterReadingsControllerCorrect,
  useMeterReadingsControllerList,
  useMeterReadingsControllerRecord,
} from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import {
  mergeReadingsByMonth,
  readingHistoryColumns,
  type MergedReadingRow,
  type ReadingCorrectionItem,
} from '../../lib/meter-reading';
import { useErrorMessage } from '../../lib/http';
import {
  EmptyState,
  MeterReadingCorrectModal,
  MeterReadingRecordModal,
  ResizableTable,
  type ResizableColumnType,
} from '../../components';

interface LeaseMeterReadingsTabProps {
  roomId: string;
  /** 弹窗标题用的房间标识，如「幸福公寓-101」 */
  roomLabel: string;
}

/**
 * 租约详情·抄表记录 Tab：该房间的历史水电读数（按月份合并）、
 * 录入新读数与更正（更正会留痕并由后端重算受影响账单）。
 */
export default function LeaseMeterReadingsTab({
  roomId,
  roomLabel,
}: LeaseMeterReadingsTabProps) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const [recordingOpen, setRecordingOpen] = useState(false);
  const [correcting, setCorrecting] = useState<MergedReadingRow | null>(null);

  const readingsQuery = useMeterReadingsControllerList(
    { roomId, pageSize: MAX_PAGE_SIZE },
    { query: { enabled: !!roomId } },
  );
  const rows = useMemo(
    () => mergeReadingsByMonth(readingsQuery.data?.data?.items ?? []),
    [readingsQuery.data],
  );
  // 合并行已按月份倒序，首行即最近读数
  const lastWaterValue = rows[0]?.waterValue ?? null;
  const lastPowerValue = rows[0]?.powerValue ?? null;

  /** 读数变动后刷新本 Tab 与抄表任务列表（录入/更正会改变任务状态） */
  const refreshReadings = () => {
    void readingsQuery.refetch();
    void queryClient.invalidateQueries({
      queryKey: getMeterReadingsControllerListRoomsQueryKey(),
    });
  };

  const recordMutation = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('抄表读数已录入');
        setRecordingOpen(false);
        refreshReadings();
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
          data: { value: item.value, month: item.month, reason },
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
      refreshReadings();
    } catch (error) {
      // 部分读数可能已更正成功，刷新历史让界面回到真实状态
      showError(error);
      void readingsQuery.refetch();
    }
  };

  const columns = useMemo<ResizableColumnType<MergedReadingRow>[]>(() => {
    // 共享列定义未声明宽度（备注列），补齐 width/minWidth 以启用拖拽调宽
    const baseColumns: ResizableColumnType<MergedReadingRow>[] =
      readingHistoryColumns.map((column) => ({
        ...column,
        width:
          'width' in column && column.width !== undefined ? column.width : 200,
        minWidth: 100,
      }));
    return [
      ...baseColumns,
      {
        title: '更正',
        dataIndex: 'correctedAt',
        width: 90,
        minWidth: 90,
        render: (value: string | null | undefined) => (value ? '已更正' : '-'),
      },
      {
        title: '操作',
        key: 'action',
        width: 90,
        minWidth: 90,
        fixed: 'right',
        render: (_, row) => (
          <Button type="link" size="small" onClick={() => setCorrecting(row)}>
            更正
          </Button>
        ),
      },
    ];
  }, []);

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <div>
        <Button type="primary" onClick={() => setRecordingOpen(true)}>
          录入读数
        </Button>
      </div>
      <ResizableTable<MergedReadingRow>
        rowKey="key"
        sticky={tableSticky}
        loading={readingsQuery.isLoading}
        columns={columns}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 10 }}
        locale={{
          emptyText: (
            <EmptyState text="还没有抄表读数，点击「录入读数」记录本期水电表" />
          ),
        }}
      />
      <MeterReadingRecordModal
        open={recordingOpen}
        title={`录入读数（${roomLabel}）`}
        confirmLoading={recordMutation.isPending}
        lastWaterValue={lastWaterValue}
        lastPowerValue={lastPowerValue}
        onCancel={() => setRecordingOpen(false)}
        onSubmit={(payload) => {
          recordMutation.mutate({ data: { roomId, ...payload } });
        }}
      />
      <MeterReadingCorrectModal
        open={correcting !== null}
        title={`更正读数（${roomLabel}）`}
        row={correcting}
        confirmLoading={correctMutation.isPending}
        onCancel={() => setCorrecting(null)}
        onSubmit={(items, reason) => void handleCorrectSubmit(items, reason)}
      />
    </Space>
  );
}
