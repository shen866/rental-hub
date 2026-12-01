import { Alert, App, Button, Card, List, Popconfirm, Space, Spin } from 'antd';
import { usePermission } from '../../auth/AuthContext';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  leaseChargesControllerStop,
  useLeaseChargesControllerSummary,
  type LeaseCharge,
} from '@rental-hub/api-client';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import LeaseChargeModal from './LeaseChargeModal';

/** 合同外费用与钥匙管理独立于租约条款编辑。 */
export default function LeaseChargesCard({
  leaseId,
  startDate,
  active,
  canManageBills,
}: {
  leaseId: string;
  startDate: string;
  active: boolean;
  canManageBills: boolean;
}) {
  const mayAdjustBills = usePermission()('bill:adjust');
  const canAdjust = canManageBills || mayAdjustBills;
  const summary = useLeaseChargesControllerSummary(leaseId);
  const client = useQueryClient();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [mode, setMode] = useState<'recurring' | 'incidental' | null>(null);
  const [editingCharge, setEditingCharge] = useState<LeaseCharge>();
  const stop = useMutation({
    mutationFn: (id: string) =>
      leaseChargesControllerStop(leaseId, id, {
        stopDate: dayjs().format('YYYY-MM-DD'),
      }),
    onSuccess: async () => {
      void message.success('已停用，已收费用不退');
      await client.invalidateQueries();
    },
    onError: showError,
  });
  if (summary.isError)
    return (
      <Alert
        type="error"
        message="关联费用加载失败"
        action={<Button onClick={() => void summary.refetch()}>重试</Button>}
      />
    );
  return (
    <Card title="关联费用">
      <Spin spinning={summary.isLoading}>
        {active && (
          <Space wrap>
            {canManageBills && (
              <>
                <Button onClick={() => setMode('recurring')}>
                  开通网费等服务
                </Button>
                <Button onClick={() => setMode('incidental')}>临时收费</Button>
              </>
            )}
          </Space>
        )}
        <List
          dataSource={summary.data?.data.charges ?? []}
          renderItem={(charge) => (
            <List.Item
              actions={
                active && !charge.stopDate
                  ? [
                      canAdjust && (
                        <Button
                          key="price"
                          onClick={() => {
                            setEditingCharge(charge);
                            setMode('recurring');
                          }}
                        >
                          调月费
                        </Button>
                      ),
                      canManageBills && (
                        <Popconfirm
                          key="stop"
                          title="今天停用，本月收整月，已收不退。"
                          onConfirm={() => stop.mutate(charge.id)}
                        >
                          <Button loading={stop.isPending}>停用</Button>
                        </Popconfirm>
                      ),
                    ].filter(Boolean)
                  : []
              }
            >
              <List.Item.Meta
                title={`${charge.name} · ${formatAmount(charge.monthlyAmount)} 元 / 月`}
                description={`${formatDate(charge.startDate)} 开通${charge.stopDate ? `，${formatDate(charge.stopDate)} 停用` : ''}${charge.note ? ` · ${charge.note}` : ''}`}
              />
            </List.Item>
          )}
        />
      </Spin>
      {(mode === 'recurring' || mode === 'incidental') && (
        <LeaseChargeModal
          leaseId={leaseId}
          startDate={startDate}
          recurring={mode === 'recurring'}
          charge={editingCharge}
          onClose={() => {
            setMode(null);
            setEditingCharge(undefined);
          }}
        />
      )}
    </Card>
  );
}
