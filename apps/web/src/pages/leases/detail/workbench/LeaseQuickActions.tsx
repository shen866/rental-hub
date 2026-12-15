import { Button } from 'antd-mobile';
import {
  BillOutline,
  CalendarOutline,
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
import { useBusinessNavigate } from '../../../../lib/businessRoutes';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import { businessToday } from '../../../../lib/format';
import KeyDepositForm from './KeyDepositForm';
import LeaseChargeForm from './LeaseChargeForm';

/** 按权限和租约状态展示合同办理、收费和钥匙操作。 */
export default function LeaseQuickActions({
  lease,
  canManage,
  canViewRooms,
  canManageBills,
  canCollect,
  showCollectShortcut,
  chargeEndDate,
  active,
  onAction,
}: {
  lease: LeaseDetailResponseDto;
  canManage: boolean;
  canViewRooms: boolean;
  canManageBills: boolean;
  canCollect: boolean;
  showCollectShortcut: boolean;
  chargeEndDate?: string;
  active: boolean;
  onAction: (action: 'renew' | 'terminate') => void;
}) {
  const navigate = useBusinessNavigate();
  const [openingService, setOpeningService] = useState(false);
  const [returningKeys, setReturningKeys] = useState(false);
  const canManageKeys = canManage && canManageBills;
  const keySummary = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: active && canManageKeys },
  });
  const keyData = keySummary.data?.data;
  const [returnedKeys, keyTransition] = usePopupTarget(
    returningKeys && keyData,
  );
  const [showServiceForm, chargeTransition] = usePopupTarget(openingService);
  const actions = [
    {
      title: '收款',
      icon: <CollectMoneyOutline />,
      visible: showCollectShortcut,
      onClick: () => void navigate(`/leases/${lease.id}/collect`),
    },
    {
      title: '临时收费',
      icon: <BillOutline />,
      visible: active && canManageBills && canCollect,
      onClick: () =>
        void navigate(`/leases/${lease.id}/collect?purpose=incidental`),
    },
    {
      title: '开通月费',
      icon: <CalendarOutline />,
      visible: active && canManageBills,
      onClick: () => setOpeningService(true),
    },
    {
      title: '发放钥匙',
      icon: <KeyOutline />,
      visible: active && canManageKeys,
      disabled: !keySummary.isSuccess,
      onClick: () => void navigate(`/leases/${lease.id}/collect?purpose=keys`),
    },
    {
      title: '原合同续约',
      icon: <RedoOutline />,
      visible: active && canManage && lease.status === 'ACTIVE',
      onClick: () => onAction('renew'),
    },
    {
      title: lease.plannedTransferDate
        ? lease.plannedTransferDate <= businessToday()
          ? '办理换房结算'
          : '查看换房计划'
        : '登记换房',
      icon: <LoopOutline />,
      visible: active && canManage && canViewRooms && !lease.checkoutPlan,
      onClick: () =>
        void navigate(
          `/leases/transfer?leaseId=${encodeURIComponent(lease.id)}`,
        ),
    },
    {
      title: '发起退租',
      icon: <FileOutline />,
      visible:
        active &&
        canManage &&
        !lease.checkoutPlan &&
        !lease.plannedTransferDate &&
        lease.status !== 'EXPIRED',
      onClick: () => onAction('terminate'),
    },
    {
      title: '退还钥匙',
      icon: <UndoOutline />,
      visible:
        active &&
        canManageKeys &&
        keyData &&
        (keyData.keyHolding !== 0 || keyData.keyDepositBalance !== 0),
      disabled: !keySummary.isSuccess,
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
          className={
            'p-2 bg-surface @container grid gap-1 card-frame ' +
            (actions.length < 3
              ? 'grid-flow-col auto-cols-fr'
              : actions.length === 4 || actions.length > 6
                ? 'grid-cols-2 min-[380px]:grid-cols-4'
                : 'grid-cols-3')
          }
        >
          {actions.map((action) => (
            <Button
              size="small"
              key={action.title}
              fill="none"
              className="[--adm-button-border-radius:var(--radius-card)] min-w-0 whitespace-normal px-1 py-2 hover:bg-page focus-visible:outline-2 focus-visible:outline-current"
              disabled={action.disabled}
              onClick={action.onClick}
            >
              <span
                className="flex flex-col items-center gap-0.5 text-ui-secondary leading-tight text-center
                @min-[34rem]:flex-row @min-[34rem]:justify-center @min-[34rem]:gap-2"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex p-1.5 rounded-[10px] bg-surface-info text-[20px] text-brand-ink"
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
      {showServiceForm && (
        <LeaseChargeForm
          transition={chargeTransition}
          leaseId={lease.id}
          startDate={lease.startDate}
          endDate={chargeEndDate}
          onClose={() => setOpeningService(false)}
        />
      )}
    </>
  );
}
