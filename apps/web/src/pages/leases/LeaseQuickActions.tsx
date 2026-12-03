import { Button, Card } from 'antd-mobile';
import {
  AddOutline,
  BillOutline,
  CollectMoneyOutline,
  FileOutline,
  RedoOutline,
  LoopOutline,
  KeyOutline,
  UndoOutline,
} from 'antd-mobile-icons';
import { useState } from 'react';
import {
  useLeaseChargesControllerSummary,
  useBillsControllerLeaseGroups,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useNavigate } from 'react-router-dom';
import { formatMoney } from '../../lib/format';
import { isCheckoutSettlementDue } from './lease';
import KeyDepositForm from './KeyDepositForm';
import LeaseChargeForm from './LeaseChargeForm';
import cardStyles from '../../styles/card.module.css';
import styles from './LeaseQuickActions.module.css';

/** 按权限和租约状态分组展示合同办理、收费和钥匙操作。 */
export default function LeaseQuickActions({
  lease,
  canManage,
  canViewRooms,
  canManageBills,
  canCollect,
  active,
  onAction,
}: {
  lease: LeaseDetailResponseDto;
  canManage: boolean;
  canViewRooms: boolean;
  canManageBills: boolean;
  canCollect: boolean;
  active: boolean;
  onAction: (action: 'renew' | 'transfer' | 'terminate') => void;
}) {
  const [chargeType, setChargeType] = useState<
    'recurring' | 'incidental' | null
  >(null);
  const [returningKeys, setReturningKeys] = useState(false);
  const navigate = useNavigate();
  const canManageKeys = canManage && canManageBills;
  const keySummary = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: active && canManageKeys },
  });
  const settlementDue =
    canManage && isCheckoutSettlementDue(lease.checkoutPlan?.terminateDate);
  const receivables = useBillsControllerLeaseGroups(
    { leaseId: lease.id, pageSize: 1 },
    { query: { enabled: canCollect && !settlementDue } },
  );
  const collectible =
    receivables.data?.data.items[0]?.collectibleRemaining ?? 0;
  const showCollection = canCollect && !settlementDue && collectible > 0;
  const keyData = keySummary.data?.data;
  const actions = [
    {
      group: '合同办理',
      title: '原合同续约',
      icon: <RedoOutline />,
      visible: canManage,
      onClick: () => onAction('renew'),
    },
    {
      group: '合同办理',
      title: '换房',
      icon: <LoopOutline />,
      visible: canManage && canViewRooms && !lease.checkoutPlan,
      onClick: () => onAction('transfer'),
    },
    {
      group: '合同办理',
      title: '发起退租',
      danger: true,
      icon: <FileOutline />,
      visible: canManage && !lease.checkoutPlan,
      onClick: () => onAction('terminate'),
    },
    {
      group: '服务与费用',
      title: '开通服务',
      icon: <AddOutline />,
      visible: canManageBills,
      onClick: () => setChargeType('recurring'),
    },
    {
      group: '服务与费用',
      title: '临时收费',
      icon: <BillOutline />,
      visible: canManageBills,
      onClick: () => setChargeType('incidental'),
    },
    {
      group: '服务与费用',
      title: '收款',
      icon: <CollectMoneyOutline />,
      visible: canCollect && !showCollection,
      onClick: () => void navigate(`/leases/${lease.id}/collect`),
    },
    {
      group: '钥匙管理',
      title: '发放钥匙',
      icon: <KeyOutline />,
      visible: canManageKeys,
      disabled: !keySummary.isSuccess,
      onClick: () => void navigate(`/leases/${lease.id}/collect?purpose=keys`),
    },
    {
      group: '钥匙管理',
      title: '退还钥匙',
      icon: <UndoOutline />,
      visible: canManageKeys,
      disabled:
        !keySummary.isSuccess ||
        !keyData ||
        (keyData.keyHolding === 0 && keyData.keyDepositBalance === 0),
      onClick: () => setReturningKeys(true),
    },
  ].filter((action) => active && action.visible);

  if (!actions.length && !showCollection) return null;
  return (
    <>
      {showCollection && (
        <Button
          block
          size="middle"
          color="primary"
          onClick={() => void navigate(`/leases/${lease.id}/collect`)}
        >
          <CollectMoneyOutline aria-hidden="true" /> 收款{' '}
          {formatMoney(collectible)}
        </Button>
      )}
      {actions.length > 0 && (
        <Card className={cardStyles.card}>
          <details>
            <summary className={styles.summary}>更多租约操作</summary>
            {['合同办理', '服务与费用', '钥匙管理'].map((group) => {
              const entries = actions.filter(
                (action) => action.group === group,
              );
              if (!entries.length) return null;
              return (
                <section
                  key={group}
                  className={styles.section}
                  aria-label={group}
                >
                  <h3 className={styles.heading}>{group}</h3>
                  <div className={styles.quickGrid}>
                    {entries.map((action) => (
                      <Button
                        key={action.title}
                        size="small"
                        type="button"
                        fill={action.danger ? 'outline' : 'solid'}
                        color={action.danger ? 'danger' : 'default'}
                        onClick={action.onClick}
                        disabled={action.disabled}
                      >
                        <span className={styles.actionContent}>
                          <span aria-hidden="true">{action.icon}</span>
                          {action.title}
                        </span>
                      </Button>
                    ))}
                  </div>
                </section>
              );
            })}

            {keySummary.isError && canManageKeys && (
              <Button
                size="small"
                fill="none"
                onClick={() => void keySummary.refetch()}
              >
                钥匙信息加载失败，点击重试
              </Button>
            )}
          </details>
        </Card>
      )}

      {returningKeys && keyData && (
        <KeyDepositForm
          leaseId={lease.id}
          holding={keyData.keyHolding ?? null}
          balance={keyData.keyDepositBalance}
          onClose={() => setReturningKeys(false)}
        />
      )}
      {chargeType && (
        <LeaseChargeForm
          leaseId={lease.id}
          startDate={lease.startDate}
          recurring={chargeType === 'recurring'}
          onClose={() => setChargeType(null)}
        />
      )}
    </>
  );
}
