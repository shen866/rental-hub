import { useMemo, useState } from 'react';
import { App, Button, Space, Table, Typography } from 'antd';
import {
  useMasterMeterReadingsControllerRecord,
  useMeterReadingsControllerList,
} from '@rental-hub/api-client';
import { MeterReadingRecordModal } from '../../../components';
import { useErrorMessage } from '../../../lib/http';
import { useStickyTable } from '../../../hooks/useStickyScroll';
import {
  mergeReadingsByMonth,
  readingHistoryColumns,
} from '../../../lib/meter-reading';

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
      <Table
        rowKey="key"
        size="small"
        loading={readingsQuery.isLoading}
        columns={readingHistoryColumns}
        dataSource={readingRows}
        sticky={tableSticky}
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
