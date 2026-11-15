import { Alert, Button, Card, List, Space, Spin, Typography } from 'antd';
import { useState } from 'react';
import { useLeaseChargesControllerSummary } from '@rental-hub/api-client';
import { formatAmount, formatDateTime } from '../../lib/format';
import KeyDepositModal from './KeyDepositModal';

/** 钥匙以发放、退还动作和逐次历史展示，不暴露内部押金分配。 */
export default function LeaseKeysCard({
  leaseId,
  active,
  canManage,
}: {
  leaseId: string;
  active: boolean;
  canManage: boolean;
}) {
  const summary = useLeaseChargesControllerSummary(leaseId);
  const [mode, setMode] = useState<'issue' | 'return' | null>(null);
  const data = summary.data?.data;
  if (summary.isError)
    return (
      <Alert
        type="error"
        message="钥匙记录加载失败"
        action={<Button onClick={() => void summary.refetch()}>重试</Button>}
      />
    );
  return (
    <Card title="钥匙" style={{ marginTop: 16 }}>
      <Spin spinning={summary.isLoading}>
        <Typography.Paragraph>
          {data?.keyHolding == null
            ? '历史钥匙数量未记录'
            : `未退回 ${data.keyHolding} 把`}{' '}
          · 未退押金 {formatAmount(data?.keyDepositBalance)} 元
        </Typography.Paragraph>
        {active && canManage && (
          <Space>
            <Button type="primary" onClick={() => setMode('issue')}>
              发放
            </Button>
            <Button
              disabled={
                !data || (data.keyHolding === 0 && data.keyDepositBalance === 0)
              }
              onClick={() => setMode('return')}
            >
              退还
            </Button>
          </Space>
        )}
        <List
          dataSource={data?.keyRecords ?? []}
          locale={{ emptyText: '暂无发放、退还记录' }}
          renderItem={(record) => (
            <List.Item
              extra={`${record.action === 'ISSUE' ? '收押金' : record.action === 'RETURN' ? '退押金' : '金额'} ${formatAmount(record.amount)} 元`}
            >
              <List.Item.Meta
                title={`${record.action === 'ISSUE' ? '发放' : record.action === 'RETURN' ? '退还' : '历史记录'} ${record.quantity} 把${record.reversed ? '（已撤销）' : ''}`}
                description={`${formatDateTime(record.createdAt)}${record.note ? ` · ${record.note}` : ''}`}
              />
            </List.Item>
          )}
        />
      </Spin>
      {mode && (
        <KeyDepositModal
          leaseId={leaseId}
          mode={mode}
          holding={data?.keyHolding ?? null}
          balance={data?.keyDepositBalance ?? 0}
          onClose={() => setMode(null)}
        />
      )}
    </Card>
  );
}
