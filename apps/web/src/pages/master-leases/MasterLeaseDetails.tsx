import GenerateExpensesButton from '../expenses/GenerateExpensesButton';
import ReturnApartmentButton from './ReturnApartmentButton';
import HandoverArchive from './HandoverArchive';
import ActionButton from '../../components/ActionButton';
import { StopOutline } from 'antd-mobile-icons';
import UtilityStatements from '../expenses/UtilityStatements';
import ContractCheckouts from '../checkouts/ContractCheckouts';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  useMasterLeasesControllerGetDeposit,
  type MasterLease,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import ContractDepositRecords from '../deposits/ContractDepositRecords';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney } from '../../lib/format';
import {
  landlordDepositStatusLabels,
  masterLeaseStatusLabels,
  rentCycleLabels,
} from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import styles from '../apartments/apartment-detail.module.css';
import MasterLeaseTerminationPopup from './MasterLeaseTerminationPopup';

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

/** 在公寓内展示所选合同条款、押金和办理入口。 */
export default function MasterLeaseDetails({
  lease,
  isCurrent,
}: {
  lease: MasterLease;
  isCurrent: boolean;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [terminateVisible, setTerminateVisible] = useState(false);
  const canTerminate =
    hasPermission(user, 'master_lease:exit') &&
    (lease.isTerminating || (isCurrent && lease.status !== 'TERMINATED'));
  const canReturn =
    isCurrent &&
    !lease.isTerminating &&
    lease.status !== 'TERMINATED' &&
    hasPermission(user, 'master_lease:manage');
  const hasDeposit = lease.depositAmount > 0;
  const depositQuery = useMasterLeasesControllerGetDeposit(lease.id, {
    query: { enabled: hasDeposit },
  });
  const deposit = depositQuery.data?.data || undefined;
  const depositStatus = deposit?.status;
  const status = lease.isTerminating ? 'TERMINATING' : lease.status;
  const statusLabel = lease.isTerminating
    ? '清退中'
    : masterLeaseStatusLabels[lease.status];
  const terminationLabel = lease.isTerminating ? '查看清退进度' : '办理交割';

  return (
    <>
      <Section
        title={isCurrent ? '当前合同' : '历史合同'}
        extra={<StatusTag status={status} label={statusLabel} />}
      >
        <DescriptionList
          className={styles.contractTerms}
          items={[
            {
              label: '合同起止',
              value: `${formatDate(lease.startDate)} 至 ${formatDate(lease.endDate)}`,
            },
            { label: '房东', value: lease.landlord?.name ?? '—' },
            {
              label: '租金周期',
              value: rentCycleLabels[lease.rentCycle] ?? lease.rentCycle,
            },
            { label: '每期租金', value: formatMoney(lease.rentAmount) },
            { label: '每月付款日', value: `${lease.paymentDay} 日` },
            {
              label: '付房东押金',
              value: (
                <span className={layoutStyles.inlineActions}>
                  {formatMoney(lease.depositAmount)}
                  {hasDeposit && (
                    <StatusTag
                      status={depositStatus ?? ''}
                      label={
                        (depositStatus &&
                          landlordDepositStatusLabels[depositStatus]) ||
                        (depositQuery.isPending ? '读取中' : '状态未知')
                      }
                    />
                  )}
                </span>
              ),
            },
            {
              label: '起收租日期',
              value: formatDate(lease.rentStartDate ?? lease.startDate),
            },
            { label: '租金递增', value: formatEscalations(lease) },
          ]}
        />
        {(hasDeposit || canTerminate || canReturn) && (
          <div className={layoutStyles.cardActions}>
            {hasDeposit && (
              <ContractDepositRecords
                deposits={deposit ? [deposit] : []}
                loading={depositQuery.isLoading}
                error={depositQuery.error}
                onRetry={() => void depositQuery.refetch()}
              />
            )}
            {canReturn && <ReturnApartmentButton id={lease.id} />}
            {canTerminate && (
              <ActionButton
                icon={<StopOutline />}
                size="small"
                color="danger"
                fill="outline"
                onClick={() => setTerminateVisible(true)}
              >
                {terminationLabel}
              </ActionButton>
            )}
          </div>
        )}
      </Section>
      {hasPermission(user, 'expense:manage') && isCurrent && (
        <GenerateExpensesButton masterLeaseId={lease.id} />
      )}
      {hasPermission(user, 'expense:view') && (
        <UtilityStatements
          key={lease.id}
          id={lease.id}
          canManage={
            lease.status !== 'TERMINATED' &&
            !lease.isTerminating &&
            hasPermission(user, 'expense:manage')
          }
        />
      )}
      {lease.status === 'TERMINATED' && <HandoverArchive id={lease.id} />}
      <ContractCheckouts contract={{ masterLeaseId: lease.id }} />
      {canTerminate && (
        <MasterLeaseTerminationPopup
          lease={lease}
          visible={terminateVisible}
          onClose={() => setTerminateVisible(false)}
          canView
          onSuccess={() => queryClient.invalidateQueries()}
        />
      )}
    </>
  );
}
