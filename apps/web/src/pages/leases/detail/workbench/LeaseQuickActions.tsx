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
import { useNavigate } from 'react-router-dom';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import KeyDepositForm from './KeyDepositForm';
import LeaseChargeForm from './LeaseChargeForm';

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
  const navigate = useNavigate();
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
      tone: '[color:var(--adm-color-success)]',
      visible: active && canManage,
      onClick: () => onAction('renew'),
    },
    {
      title: '换房',
      icon: <LoopOutline />,
      tone: 'text-primary',
      visible: active && canManage && canViewRooms && !lease.checkoutPlan,
      onClick: () =>
        void navigate(
          `/leases/transfer?leaseId=${encodeURIComponent(lease.id)}`,
        ),
    },
    {
      title: '发起退租',
      icon: <FileOutline />,
      tone: '[color:var(--adm-color-danger)]',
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
      tone: '[color:var(--adm-color-warning)]',
      visible: active && canManageBills,
      onClick: () => setIncidentalOpen(true),
    },
    {
      title: '收款',
      icon: <CollectMoneyOutline />,
      tone: '[color:var(--adm-color-success)]',
      visible: showCollectShortcut,
      onClick: () => void navigate(`/leases/${lease.id}/collect`),
    },
    {
      title: '发放钥匙',
      icon: <KeyOutline />,
      tone: '[color:var(--accent-purple)]',
      visible: active && canManageKeys,
      disabled: !keySummary.isSuccess,
      onClick: () => void navigate(`/leases/${lease.id}/collect?purpose=keys`),
    },
    {
      title: '退还钥匙',
      icon: <UndoOutline />,
      tone: '[color:var(--accent-purple)]',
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
        <div className="section-heading">
          <h2 id="lease-shortcuts-heading">租约操作</h2>
        </div>
        <div
          className="p-2 bg-surface @container grid
          grid-cols-[repeat(auto-fit,minmax(min(100%,max(4rem,calc(25%_-_var(--space-8)))),1fr))] gap-2
          card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
        >
          {actions.map((action) => (
            <Button
              size="small"
              key={action.title}
              fill="none"
              className="[--adm-button-border-radius:var(--radius-card)] min-w-0 px-1 [&:is(:focus-visible,:hover)]:bg-surface-info"
              disabled={action.disabled}
              onClick={action.onClick}
            >
              <span
                className="flex flex-col items-center gap-1 text-ui-secondary leading-ui-body text-center
                @min-[34rem]:flex-row @min-[34rem]:justify-center @min-[34rem]:gap-2"
              >
                <span
                  aria-hidden="true"
                  className={`grid place-items-center w-8.5 h-8.5 rounded-[10px] [background:color-mix(in_srgb,currentColor_12%,transparent)] text-[22px] ${action.tone}`}
                >
                  {action.icon}
                </span>
                <span>{action.title}</span>
              </span>
            </Button>
          ))}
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
