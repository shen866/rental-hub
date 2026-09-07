import { Modal, Table } from 'antd';
import {
  readingHistoryColumns,
  type MergedReadingRow,
} from '../../lib/meter-reading';

interface MeterReadingHistoryModalProps {
  open: boolean;
  title: string;
  loading: boolean;
  rows: MergedReadingRow[];
  onCancel: () => void;
}

/** 历史读数弹窗（房间分表 / 公寓总表共用）：按日期合并后的水电读数列表 */
export function MeterReadingHistoryModal({
  open,
  title,
  loading,
  rows,
  onCancel,
}: MeterReadingHistoryModalProps) {
  return (
    <Modal
      title={title}
      open={open}
      onCancel={onCancel}
      footer={null}
      destroyOnHidden
      width={640}
    >
      <Table<MergedReadingRow>
        rowKey="key"
        size="small"
        loading={loading}
        columns={readingHistoryColumns}
        dataSource={rows}
        pagination={{ pageSize: 10 }}
      />
    </Modal>
  );
}
