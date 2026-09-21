import { useMemo } from 'react';
import { Button, Space, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useMeterReadingsControllerList } from '@rental-hub/api-client';
import { ResizableTable } from '../../../components';
import type { ResizableColumnType } from '../../../components';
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

/** 总表抄表 Tab（只读）：该拿房合同的总表读数历史，录入统一在「抄表」页总表 Tab 执行 */
export function MeterReadingTab({ masterLeaseId }: { masterLeaseId: string }) {
  const tableSticky = useStickyTable();
  const navigate = useNavigate();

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

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Space wrap style={{ justifyContent: 'space-between', width: '100%' }}>
        <Typography.Text type="secondary">
          本 Tab 为只读视图：录入总表读数统一在「抄表」页总表 Tab
          执行，录入后系统会按总表用量与水电单价自动回写该拿房合同的应付水电。
        </Typography.Text>
        <Button
          type="primary"
          onClick={() => {
            void navigate(
              `/meter-readings?tab=master&masterLeaseId=${masterLeaseId}`,
            );
          }}
        >
          去抄表
        </Button>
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
        locale={{ emptyText: '暂无总表读数' }}
      />
    </Space>
  );
}
