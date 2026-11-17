import { Button, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  leaseChargesControllerStop,
  useLeaseChargesControllerSummary,
  type LeaseCharge,
} from '@rental-hub/api-client';
import DetailListSection from '../../components/DetailListSection';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import AsyncContent from '../../components/AsyncContent';
import {
  formatDate,
  formatMoney,
  getErrorMessage,
  today,
} from '../../lib/format';
import LeaseChargeForm from './LeaseChargeForm';
import layoutStyles from '../../styles/layout.module.css';
import recordStyles from '../../styles/record.module.css';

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
    <DetailListSection title="关联费用">
      <AsyncContent
        loading={summary.isLoading}
        error={summary.error}
        onRetry={() => void summary.refetch()}
      >
        <div className={layoutStyles.entityList}>
          {summary.data?.data.charges.map((charge) => (
            <EntityCard
              key={charge.id}
              title={charge.name}
              subtitle={`${formatDate(charge.startDate)} 开通${charge.stopDate ? ` · ${formatDate(charge.stopDate)} 停用` : ''}`}
              actions={
                active &&
                canManageBills &&
                !charge.stopDate && (
                  <>
                    <Button
                      size="mini"
                      onClick={() => {
                        setEditingCharge(charge);
                      }}
                    >
                      调月费
                    </Button>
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
                  </>
                )
              }
            >
              {charge.note && (
                <p className={recordStyles.recordRowDescription}>
                  {charge.note}
                </p>
              )}
              <EntityMetrics
                items={[
                  { label: '月费', value: formatMoney(charge.monthlyAmount) },
                ]}
              />
            </EntityCard>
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
    </DetailListSection>
  );
}
