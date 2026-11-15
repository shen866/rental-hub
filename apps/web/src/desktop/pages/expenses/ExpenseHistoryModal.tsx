import { Modal } from 'antd';
import {
  useExpensesControllerHistory,
  type Expense,
  type ExpenseAudit,
} from '@rental-hub/api-client';
import { ResizableTable } from '../../components';
import type { ResizableColumnType } from '../../components';
import { SnapshotChanges } from '../../components/SnapshotChanges';
import { formatDateTime } from '../../lib/format';

/** 支出变更历史表格列 */
const historyColumns: ResizableColumnType<ExpenseAudit>[] = [
  {
    title: '操作',
    dataIndex: 'action',
    width: 100,
    minWidth: 90,
    render: (value: string) =>
      (
        ({
          CREATE: '登记',
          ADJUSTMENT: '调整',
          VOID: '作废',
        }) as Record<string, string>
      )[value] ?? value,
  },
  { title: '原因', dataIndex: 'reason', width: 200, minWidth: 120 },
  {
    title: '时间',
    dataIndex: 'createdAt',
    width: 170,
    minWidth: 140,
    render: formatDateTime,
  },
];

/** 手工支出调整/作废历史，展开查看前后快照 */
export function ExpenseHistoryModal({
  expense,
  open,
  onClose,
}: {
  expense: Expense;
  open: boolean;
  onClose: () => void;
}) {
  const { data, isLoading } = useExpensesControllerHistory(expense.id, {
    query: { enabled: open },
  });
  return (
    <Modal
      title={`支出变更历史 · ${expense.payee ?? ''}`}
      open={open}
      onCancel={onClose}
      footer={null}
      width={720}
      destroyOnHidden
    >
      <ResizableTable
        rowKey="id"
        size="small"
        loading={isLoading}
        dataSource={data?.data ?? []}
        columns={historyColumns}
        scroll={{ x: 'max-content' }}
        expandable={{
          rowExpandable: (row) => Boolean(row.before || row.after),
          expandedRowRender: (row) => (
            <SnapshotChanges before={row.before} after={row.after} />
          ),
        }}
      />
    </Modal>
  );
}
