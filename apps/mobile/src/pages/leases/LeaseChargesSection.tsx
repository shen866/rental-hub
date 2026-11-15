import { Button, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leaseChargesControllerStop,
  useLeaseChargesControllerSummary,
  type LeaseCharge,
} from '@rental-hub/api-client';
import Section from '../../components/Section';
import AsyncContent from '../../components/AsyncContent';
import {
  formatDate,
  formatMoney,
  getErrorMessage,
  today,
} from '../../lib/format';
import LeaseChargeForm from './LeaseChargeForm';

/** 展示已关联的周期服务并提供调价、停用操作。 */
export default function LeaseChargesSection({
  leaseId,
  startDate,
  canManageBills,
  active,
}: {
  leaseId: string;
  startDate: string;
  canManageBills: boolean;
  active: boolean;
}) {
  const summary = useLeaseChargesControllerSummary(leaseId);
  const client = useQueryClient();
  const [editingCharge, setEditingCharge] = useState<LeaseCharge>();
  const stop = useMutation({
    mutationFn: (id: string) =>
      leaseChargesControllerStop(leaseId, id, { stopDate: today() }),
    onSuccess: async () => {
      Toast.show('已停用，已收费用不退');
      await client.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  if (summary.isSuccess && !summary.data.data.charges.length) return null;

  return (
    <Section title="关联费用">
      <AsyncContent
        loading={summary.isLoading}
        error={summary.error}
        onRetry={() => void summary.refetch()}
      >
        <div className="record-list">
          {summary.data?.data.charges.map((charge) => (
            <article className="record-row" key={charge.id}>
              <div className="record-row-main">
                <strong>
                  {charge.name} · {formatMoney(charge.monthlyAmount)} / 月
                </strong>
                {active && canManageBills && !charge.stopDate && (
                  <Button
                    size="mini"
                    onClick={() => {
                      setEditingCharge(charge);
                    }}
                  >
                    调月费
                  </Button>
                )}
                {active && canManageBills && !charge.stopDate && (
                  <Button
                    size="mini"
                    loading={stop.isPending}
                    disabled={stop.isPending}
                    onClick={async () => {
                      if (
                        await Dialog.confirm({
                          content:
                            '今天停用，本月仍收整月，已收费用不退。确认停用？',
                        })
                      )
                        stop.mutate(charge.id);
                    }}
                  >
                    停用
                  </Button>
                )}
              </div>
              <div className="record-row-description">
                {formatDate(charge.startDate)} 开通
                {charge.stopDate ? `，${formatDate(charge.stopDate)} 停用` : ''}
                {charge.note ? ` · ${charge.note}` : ''}
              </div>
            </article>
          ))}
        </div>
      </AsyncContent>
      {editingCharge && (
        <LeaseChargeForm
          leaseId={leaseId}
          startDate={startDate}
          recurring
          charge={editingCharge}
          onClose={() => {
            setEditingCharge(undefined);
          }}
        />
      )}
    </Section>
  );
}
