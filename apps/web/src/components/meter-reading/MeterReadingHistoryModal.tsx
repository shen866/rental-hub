import { useMemo } from 'react';
import { Button, Modal } from 'antd';
import {
  readingHistoryColumns,
  type MergedReadingRow,
} from '../../lib/meter-reading';
import { useIsMobile } from '../../hooks/useResponsive';
import StatusTag from '../StatusTag';
import ResizableTable, { type ResizableColumnType } from '../ResizableTable';

interface MeterReadingHistoryModalProps {
  open: boolean;
  title: string;
  loading: boolean;
  rows: MergedReadingRow[];
  /** 传入后开启房间分表更正入口（总表不传，保持只读） */
  onCorrect?: (row: MergedReadingRow) => void;
  onCancel: () => void;
}

/** 历史读数弹窗（房间分表 / 公寓总表共用）：按月份合并后的水电读数列表 */
export function MeterReadingHistoryModal({
  open,
  title,
  loading,
  rows,
  onCorrect,
  onCancel,
}: MeterReadingHistoryModalProps) {
  const isMobile = useIsMobile();
  const columns = useMemo<ResizableColumnType<MergedReadingRow>[]>(() => {
    // 共享列定义未声明宽度（备注列），补齐 width/minWidth 以启用拖拽调宽
    const baseColumns: ResizableColumnType<MergedReadingRow>[] =
      readingHistoryColumns.map((column) => ({
        ...column,
        width:
          'width' in column && column.width !== undefined ? column.width : 200,
        minWidth: 100,
      }));
    if (!onCorrect) return baseColumns;
    return [
      ...baseColumns,
      {
        title: '更正',
        dataIndex: 'correctedAt',
        width: 90,
        minWidth: 90,
        render: (value: string | null | undefined) =>
          value ? <StatusTag tone="amber">已更正</StatusTag> : '-',
      },
      {
        title: '操作',
        key: 'action',
        width: 90,
        minWidth: 90,
        fixed: 'right',
        render: (_, row) => (
          <Button type="link" size="small" onClick={() => onCorrect(row)}>
            更正
          </Button>
        ),
      },
    ];
  }, [onCorrect]);

  return (
    <Modal
      title={title}
      open={open}
      onCancel={onCancel}
      footer={null}
      destroyOnHidden
      width={isMobile ? '100%' : 880}
    >
      <ResizableTable<MergedReadingRow>
        rowKey="key"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={{ pageSize: 10 }}
        scroll={{ x: 'max-content' }}
      />
    </Modal>
  );
}
