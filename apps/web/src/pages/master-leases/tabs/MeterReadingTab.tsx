import { useMemo, useState } from 'react';
import { App, Button, Space, Typography } from 'antd';
import {
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import { MeterReadingRecordModal, ResizableTable } from '../../../components';
import type { ResizableColumnType } from '../../../components';
import { useErrorMessage } from '../../../lib/http';
import { useStickyTable } from '../../../hooks/useStickyScroll';
import {
  mergeReadingsByMonth,
  readingHistoryColumns,
  type MergedReadingRow,
} from '../../../lib/meter-reading';

/** 共享历史读数列的默认最小宽度（按列标题对应列显示内容设置） */
const HISTORY_COLUMN_MIN_WIDTH: Record<string, number> = {
  月份: 80,
  水表读数: 90,
  电表读数: 90,
  更新时间: 110,
  备注: 120,
};

/** 共享历史读数列补齐 width/minWidth：未声明宽度的备注列给 200 */
const historyColumns: ResizableColumnType<MergedReadingRow>[] =
  readingHistoryColumns.map((column) => ({
    ...column,
    width: typeof column.width === 'number' ? column.width : 200,
    minWidth:
      column.minWidth ??
      (typeof column.title === 'string'
        ? HISTORY_COLUMN_MIN_WIDTH[column.title]
        : undefined) ??
      90,
  }));

/** 总表抄表 Tab：抄表记录 + 录入读数（回写应付水电） */
export function MeterReadingTab({
  masterLeaseId,
  onRecorded,
}: {
  masterLeaseId: string;
  onRecorded: () => void;
}) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [recordOpen, setRecordOpen] = useState(false);

  // 列表接口的 apartmentId 过滤只匹配分表（meter.room.apartmentId），
  // 总表读数挂在公寓级表计上，只能全量拉取后按 masterLeaseId 过滤
  const readingsQuery = useMeterReadingsControllerList({ pageSize: 1000 });
  const masterReadings = useMemo(
    () =>
      (readingsQuery.data?.data?.items ?? []).filter(
        (reading) =>
          reading.masterLeaseId === masterLeaseId &&
          reading.meter?.scope === 'APARTMENT',
      ),
    [readingsQuery.data, masterLeaseId],
  );

  const readingRows = useMemo(
    () => mergeReadingsByMonth(masterReadings),
    [masterReadings],
  );

  const lastReadings = useMemo(() => {
    const latest = new Map<string, { month: string; value: number }>();
    for (const reading of masterReadings) {
      const existing = latest.get(reading.meter.type);
      if (!existing || reading.month > existing.month) {
        latest.set(reading.meter.type, {
          month: reading.month,
          value: reading.value,
        });
      }
    }
    return {
      water: latest.get('WATER')?.value,
      power: latest.get('POWER')?.value,
    };
  }, [masterReadings]);

  const recordMutation = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess: () => {
        message.success('抄表已录入，应付水电已回写');
        setRecordOpen(false);
        void readingsQuery.refetch();
        onRecorded();
      },
      onError: showError,
    },
  });

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space>
        <Button type="primary" onClick={() => setRecordOpen(true)}>
          录入抄表
        </Button>
        <Typography.Text type="secondary">
          录入总表读数后，系统会按总表用量与水电单价自动回写该拿房合同的应付水电。
        </Typography.Text>
      </Space>
      <ResizableTable
        rowKey="key"
        size="small"
        loading={readingsQuery.isLoading}
        columns={historyColumns}
        dataSource={readingRows}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 20 }}
      />

      <MeterReadingRecordModal
        open={recordOpen}
        title="录入抄表"
        confirmLoading={recordMutation.isPending}
        lastWaterValue={lastReadings.water}
        lastPowerValue={lastReadings.power}
        onCancel={() => setRecordOpen(false)}
        onSubmit={(payload) => {
          recordMutation.mutate({ id: masterLeaseId, data: payload });
        }}
      />
    </Space>
  );
}
