import { Button, Collapse } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useExpensesControllerList,
  useMasterLeasesControllerGetById,
} from '@rental-hub/api-client';
import type { MasterLease } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import PageHeader from '../../components/PageHeader';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatDate, formatMoney } from '../../lib/format';
import { rentCycleLabels, masterLeaseStatusLabels } from '../../lib/labels';
import LandlordDepositSummary from '../apartments/LandlordDepositSummary';
import MasterLeaseTerminationPopup from '../apartments/MasterLeaseTerminationPopup';

/** 按生效周期展示合同约定的租金递增档位。 */
function formatEscalations(lease: MasterLease) {
  if (!lease.escalations?.length) return '无';
  return [...lease.escalations]
    .sort((left, right) => left.startCycle - right.startCycle)
    .map((step) =>
      step.type === 'RATE'
        ? `第 ${step.startCycle} 期起 +${step.value * 100}%`
        : `第 ${step.startCycle} 期起 +${formatMoney(step.value)}`,
    )
    .join('；');
}

/** 展示单份拿房合同条款、押金及关联应付记录。 */
export default function MasterLeaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [terminateVisible, setTerminateVisible] = useState(false);
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const canManage = hasPermission(user, 'master_lease:manage');
  const canViewExpenses = hasPermission(user, 'expense:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const query = useMasterLeasesControllerGetById(id, {
    query: { enabled: canView },
  });
  const expenseQuery = useExpensesControllerList(
    { masterLeaseId: id, page: 1, pageSize: 5 },
    { query: { enabled: canView && canViewExpenses } },
  );
  const lease = query.data?.data;
  const refresh = async () => {
    await queryClient.invalidateQueries();
  };
  const pageHeader = (
    <PageHeader
      title={
        lease ? `拿房合同 · ${lease.apartment?.name ?? ''}` : '拿房合同详情'
      }
      back={'/master-leases'}
    />
  );

  if (!canView) {
    return (
      <div className="page">
        {pageHeader}
        <Section title="拿房合同详情">
          <p className="empty-hint">当前账号没有查看拿房合同的权限。</p>
        </Section>
      </div>
    );
  }

  return (
    <div className="page">
      {pageHeader}
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!lease}
        onRetry={() => void query.refetch()}
      >
        {lease && (
          <>
            <Section
              title="合同条款"
              extra={
                <StatusTag
                  status={lease.status}
                  label={masterLeaseStatusLabels[lease.status] ?? lease.status}
                />
              }
            >
              <DescriptionList
                items={[
                  { label: '公寓', value: lease.apartment?.name ?? '—' },
                  { label: '房东', value: lease.landlord?.name ?? '—' },
                  {
                    label: '合同起止',
                    value: `${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)}`,
                  },
                  {
                    label: '租金周期',
                    value: rentCycleLabels[lease.rentCycle] ?? lease.rentCycle,
                  },
                  { label: '每期租金', value: formatMoney(lease.rentAmount) },
                  { label: '每月付款日', value: `${lease.paymentDay} 日` },
                ]}
              />
              <Collapse>
                <Collapse.Panel key="terms" title="查看完整合同条款">
                  <DescriptionList
                    items={[
                      {
                        label: '付房东押金',
                        value: formatMoney(lease.depositAmount),
                      },
                      ...(lease.utilityBillingMode === 'LANDLORD_BILL'
                        ? []
                        : [
                            {
                              label: '总表水价',
                              value: `${formatMoney(lease.waterUnitPrice)} / 吨`,
                            },
                            {
                              label: '总表电价',
                              value: `${formatMoney(lease.powerUnitPrice)} / 度`,
                            },
                          ]),
                      {
                        label: '起收租日期',
                        value: formatDate(
                          lease.rentStartDate ?? lease.startDate,
                        ),
                      },
                      { label: '租金递增', value: formatEscalations(lease) },
                    ]}
                  />
                </Collapse.Panel>
              </Collapse>
              <div className="inline-actions popup-section">
                {canViewApartments && (
                  <Button
                    color="primary"
                    onClick={() =>
                      void navigate(`/apartments/${lease.apartmentId}`)
                    }
                  >
                    打开公寓合同办理
                  </Button>
                )}
                <Button
                  fill="outline"
                  onClick={() =>
                    void navigate(`/meter-readings?masterLeaseId=${lease.id}`)
                  }
                >
                  查看总表抄表
                </Button>
                {canViewExpenses && (
                  <Button
                    fill="outline"
                    onClick={() =>
                      void navigate(`/expenses?masterLeaseId=${lease.id}`)
                    }
                  >
                    查看全部应付
                  </Button>
                )}
              </div>
            </Section>
            {lease.depositAmount > 0 && (
              <LandlordDepositSummary masterLeaseId={lease.id} />
            )}
            {canViewExpenses && (
              <Section title="最近应付记录">
                <AsyncContent
                  loading={expenseQuery.isLoading}
                  error={expenseQuery.error}
                  empty={!expenseQuery.data?.data.items.length}
                  onRetry={() => void expenseQuery.refetch()}
                >
                  <div className="record-list">
                    {(expenseQuery.data?.data.items ?? []).map((expense) => (
                      <EntityCard
                        key={expense.id}
                        title={
                          expense.expenseCategory ?? expense.payee ?? '应付费用'
                        }
                        subtitle={`${formatDate(expense.dueDate)} · ${expense.status}`}
                        ariaLabel={`应付 ${expense.expenseCategory ?? expense.payee ?? ''}`}
                        onClick={() =>
                          void navigate(`/expenses?masterLeaseId=${lease.id}`)
                        }
                      >
                        <div className="record-row-description">
                          应付 {formatMoney(expense.totalAmount)} · 已付{' '}
                          {formatMoney(expense.paidAmount)}
                        </div>
                      </EntityCard>
                    ))}
                  </div>
                </AsyncContent>
              </Section>
            )}
            {canManage && ['ACTIVE', 'EXPIRED'].includes(lease.status) && (
              <MasterLeaseTerminationPopup
                lease={lease}
                visible={terminateVisible || lease.isTerminating}
                onClose={() => setTerminateVisible(false)}
                canView
                onSuccess={refresh}
              />
            )}
            {canManage && lease.status !== 'TERMINATED' && (
              <Section title="合同办理">
                <Button
                  color="danger"
                  fill="outline"
                  onClick={() => setTerminateVisible(true)}
                >
                  {lease.isTerminating ? '查看清退进度' : '终止合同'}
                </Button>
              </Section>
            )}
          </>
        )}
      </AsyncContent>
    </div>
  );
}
