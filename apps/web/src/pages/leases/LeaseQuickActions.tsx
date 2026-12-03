import { Button } from 'antd-mobile';
import {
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
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { Link } from 'react-router-dom';
import usePopupTarget from '../../hooks/usePopupTarget';
import KeyDepositForm from './KeyDepositForm';
import LeaseChargeForm from './LeaseChargeForm';
import cardStyles from '../../styles/card.module.css';
import shortcutStyles from '../../styles/shortcuts.module.css';
import styles from './LeaseQuickActions.module.css';

/** 按权限和租约状态展示合同办理、收费和钥匙操作。 */
export default function LeaseQuickActions({
  lease,
  canManage,
  canViewRooms,
  canManageBills,
  showCollectShortcut,
  active,
  onAction,
}: {
  lease: LeaseDetailResponseDto;
  canManage: boolean;
  canViewRooms: boolean;
  canManageBills: boolean;
  showCollectShortcut: boolean;
  active: boolean;
  onAction: (action: 'renew' | 'terminate') => void;
}) {
  const [incidentalOpen, setIncidentalOpen] = useState(false);
  const [returningKeys, setReturningKeys] = useState(false);
  const canManageKeys = canManage && canManageBills;
  const keySummary = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: active && canManageKeys },
  });
  const keyData = keySummary.data?.data;
  const [returnedKeys, keyTransition] = usePopupTarget(
    returningKeys && keyData,
  );
  const [showIncidental, incidentalTransition] = usePopupTarget(incidentalOpen);
  const actions = [
    {
      title: '原合同续约',
      icon: <RedoOutline />,
      tone: shortcutStyles.green,
      visible: active && canManage,
      onClick: () => onAction('renew'),
    },
    {
      title: '换房',
      icon: <LoopOutline />,
      tone: shortcutStyles.blue,
      visible: active && canManage && canViewRooms && !lease.checkoutPlan,
      to: `/leases/transfer?leaseId=${encodeURIComponent(lease.id)}`,
    },
    {
      title: '发起退租',
      icon: <FileOutline />,
      tone: styles.danger,
      visible:
        active &&
        canManage &&
        !lease.checkoutPlan &&
        lease.status !== 'PENDING_CHECKOUT',
      onClick: () => onAction('terminate'),
    },
    {
      title: '临时收费',
      icon: <BillOutline />,
      tone: shortcutStyles.orange,
      visible: active && canManageBills,
      onClick: () => setIncidentalOpen(true),
    },
    {
      title: '收款',
      icon: <CollectMoneyOutline />,
      tone: shortcutStyles.green,
      visible: showCollectShortcut,
      to: `/leases/${lease.id}/collect`,
    },
    {
      title: '发放钥匙',
      icon: <KeyOutline />,
      tone: shortcutStyles.purple,
      visible: active && canManageKeys,
      disabled: !keySummary.isSuccess,
      to: `/leases/${lease.id}/collect?purpose=keys`,
    },
    {
      title: '退还钥匙',
      icon: <UndoOutline />,
      tone: shortcutStyles.purple,
      visible: active && canManageKeys,
      disabled:
        !keySummary.isSuccess ||
        !keyData ||
        (keyData.keyHolding === 0 && keyData.keyDepositBalance === 0),
      onClick: () => setReturningKeys(true),
    },
  ].filter((action) => action.visible);

  if (!actions.length) return null;
  return (
    <>
      <section aria-labelledby="lease-shortcuts-heading">
        <div className={cardStyles.sectionHeading}>
          <h2 id="lease-shortcuts-heading">租约操作</h2>
        </div>
        <div className={shortcutStyles.grid}>
          {actions.map((action) => {
            const content = (
              <>
                <span
                  aria-hidden="true"
                  className={`${shortcutStyles.icon} ${action.tone}`}
                >
                  {action.icon}
                </span>
                <span>{action.title}</span>
              </>
            );
            return action.to && !action.disabled ? (
              <Link
                key={action.title}
                className={shortcutStyles.shortcut}
                to={action.to}
              >
                {content}
              </Link>
            ) : (
              <button
                key={action.title}
                type="button"
                className={styles.action}
                onClick={action.onClick}
                disabled={action.disabled}
              >
                {content}
              </button>
            );
          })}
        </div>
        {keySummary.isError && canManageKeys && (
          <Button
            size="small"
            fill="none"
            onClick={() => void keySummary.refetch()}
          >
            钥匙信息加载失败，点击重试
          </Button>
        )}
      </section>

      {returnedKeys && (
        <KeyDepositForm
          leaseId={lease.id}
          transition={keyTransition}
          holding={returnedKeys.keyHolding ?? null}
          balance={returnedKeys.keyDepositBalance}
          onClose={() => setReturningKeys(false)}
        />
      )}
      {showIncidental && (
        <LeaseChargeForm
          transition={incidentalTransition}
          leaseId={lease.id}
          startDate={lease.startDate}
          recurring={false}
          onClose={() => setIncidentalOpen(false)}
        />
      )}
    </>
  );
}
