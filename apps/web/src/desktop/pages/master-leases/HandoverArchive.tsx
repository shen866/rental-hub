import { Alert, Card, Collapse, Table, Typography } from 'antd';
import { useMasterLeasesControllerGetHandover } from '@rental-hub/api-client';
import { formatAmount, formatDate } from '../../lib/format';
import { getErrorMessage } from '../../lib/http';

/** 已确认的交割清单按房间展开显示交割日的账期与金额。 */
export default function HandoverArchive({ id }: { id: string }) {
  const query = useMasterLeasesControllerGetHandover(id);
  if (query.error)
    return <Alert type="error" title={getErrorMessage(query.error)} />;
  const record = query.data?.data;
  if (!record) return null;
  return (
    <Card title="交割档案">
      <Typography.Paragraph>
        {formatDate(record.handedOverAt)} · 接手房东 {record.recipient} ·
        在住租约 {record.leases.length} 份
      </Typography.Paragraph>
      {record.note && (
        <Typography.Paragraph>{record.note}</Typography.Paragraph>
      )}
      <Collapse
        items={record.leases.map((lease) => ({
          key: lease.leaseRef,
          label: `${lease.roomNo} · ${lease.tenantName} · ${lease.leaseRef}`,
          children: (
            <>
              <Typography.Paragraph>
                房租押金 {formatAmount(lease.roomDeposit)} 元 · 钥匙押金{' '}
                {formatAmount(lease.keyDeposit)} 元 · 未分配实收{' '}
                {formatAmount(lease.unallocatedAmount)} 元
              </Typography.Paragraph>
              <Table
                size="small"
                rowKey="ref"
                dataSource={lease.bills}
                columns={[
                  { title: '单号', dataIndex: 'ref' },
                  { title: '费用', dataIndex: 'name' },
                  {
                    title: '计费区间',
                    render: (_, b) => `${b.periodStart} 至 ${b.periodEnd}`,
                  },
                  {
                    title: '应收额',
                    dataIndex: 'amount',
                    render: formatAmount,
                  },
                  {
                    title: '已核销',
                    dataIndex: 'paidAmount',
                    render: formatAmount,
                  },
                ]}
              />
            </>
          ),
        }))}
      />
    </Card>
  );
}
