import StatusTag from '../../components/StatusTag';
import { useMemo } from 'react';
import { Button, Space, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useMeterReadingsControllerList } from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import {
  mergeReadingsByMonth,
  readingHistoryColumns,
  type MergedReadingRow,
} from '../meter-readings/meter-reading';
import { ResizableTable, type ResizableColumnType } from '../../components';

interface LeaseMeterReadingsTabProps {
  /** 所属租约 id，用于跳转抄表台定位该房间 */
  leaseId: string;
  roomId: string;
  /** 弹窗标题用的房间标识，如「幸福公寓-101」 */
  roomLabel: string;
}

/**
 * 租约详情·抄表记录 Tab（只读）：该房间的历史水电读数（按月份合并）。
 * 录入与更正统一在「抄表」页执行——本 Tab 不再内嵌录入/更正弹窗。
 */
export default function LeaseMeterReadingsTab({
  leaseId,
  roomId,
  roomLabel,
}: LeaseMeterReadingsTabProps) {
  const tableSticky = useStickyTable();
  const navigate = useNavigate();

  const readingsQuery = useMeterReadingsControllerList(
    { roomId, pageSize: MAX_PAGE_SIZE },
    { query: { enabled: !!roomId } },
  );
  const rows = useMemo(
    () => mergeReadingsByMonth(readingsQuery.data?.data?.items ?? []),
    [readingsQuery.data],
  );

  // 共享列定义未声明宽度（备注列），补齐 width/minWidth 以启用拖拽调宽
  const columns = useMemo<ResizableColumnType<MergedReadingRow>[]>(() => {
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
        render: (value: string | null | undefined) =>
          value ? <StatusTag tone="green">已更正</StatusTag> : '-',
      },
    ];
  }, []);

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap style={{ justifyContent: 'space-between', width: '100%' }}>
        <Typography.Text type="secondary">
          本 Tab 为只读历史视图：录入与更正读数统一在「抄表」页执行。
        </Typography.Text>
        <Button
          type="primary"
          onClick={() => void navigate(`/meter-readings?leaseId=${leaseId}`)}
        >
          去抄表 / 补录
        </Button>
      </Space>
      <ResizableTable<MergedReadingRow>
        rowKey="key"
        sticky={tableSticky}
        loading={readingsQuery.isLoading}
        columns={columns}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 10 }}
        locale={{
          emptyText: `暂无抄表读数，去「抄表」页为 ${roomLabel} 录入读数`,
        }}
      />
    </Space>
  );
}
