import { SnapshotChanges } from '../../components/SnapshotChanges';
import { ResizableTable } from '../../components';
import { formatDateTime } from '../../lib/format';
import { useBillsControllerHistory } from '@rental-hub/api-client';

/** 金额与状态变更历史，不覆盖原始操作记录。 */
export function BillHistory({ billId }: { billId: string }) {
  const { data, isLoading } = useBillsControllerHistory(billId);
  return (
    <ResizableTable
      rowKey="id"
      size="small"
      loading={isLoading}
      dataSource={data?.data ?? []}
      scroll={{ x: 'max-content' }}
      columns={[
        {
          title: '操作',
          dataIndex: 'action',
          width: 110,
          minWidth: 90,
          render: (value: string) =>
            ({
              ADJUSTMENT: '金额调整',
              DIFFERENCE_CREATED: '开具差额单',
              VOID: '作废',
              WRITE_OFF: '核销',
              READING_CORRECTION: '读数更正',
            })[value] ?? value,
        },
        { title: '原因', dataIndex: 'reason', width: 200, minWidth: 140 },
        {
          title: '时间',
          dataIndex: 'createdAt',
          width: 170,
          minWidth: 130,
          render: formatDateTime,
        },
      ]}
      expandable={{
        expandedRowRender: (row) => (
          <SnapshotChanges before={row.before} after={row.after} />
        ),
      }}
    />
  );
}
