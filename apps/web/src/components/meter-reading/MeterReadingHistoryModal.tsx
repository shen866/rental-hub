import { useMemo } from 'react';
import { Button, Modal, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  readingHistoryColumns,
  type MergedReadingRow,
} from '../../lib/meter-reading';
import StatusTag from '../StatusTag';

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
  const columns = useMemo<ColumnsType<MergedReadingRow>>(() => {
    if (!onCorrect) return readingHistoryColumns;
    return [
      ...readingHistoryColumns,
      {
        title: '更正',
        dataIndex: 'correctedAt',
        width: 80,
        render: (value: string | null | undefined) =>
          value ? <StatusTag tone="amber">已更正</StatusTag> : '-',
      },
      {
        title: '操作',
        key: 'action',
        width: 70,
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
      width={880}
    >
      <Table<MergedReadingRow>
        rowKey="key"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={{ pageSize: 10 }}
      />
    </Modal>
  );
}
