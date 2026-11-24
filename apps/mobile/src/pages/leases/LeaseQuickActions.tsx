import { Button, Card } from 'antd-mobile';
import {
  AddOutline,
  BillOutline,
  EditSOutline,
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
import KeyDepositForm from './KeyDepositForm';
import LeaseChargeForm from './LeaseChargeForm';
import quickActionStyles from '../../styles/quick-actions.module.css';
import sectionStyles from '../../components/Section.module.css';

/** 复用工作台快捷入口样式，按权限和租约状态展示合同、收费和钥匙操作。 */
export default function LeaseQuickActions({
  lease,
  canManage,
  canViewRooms,
  canManageBills,
  active,
  canUpdate,
  onAction,
}: {
  lease: LeaseDetailResponseDto;
  canManage: boolean;
  canViewRooms: boolean;
  canManageBills: boolean;
  active: boolean;
  canUpdate: boolean;
  onAction: (action: 'edit' | 'renew' | 'transfer' | 'terminate') => void;
}) {
  const [chargeType, setChargeType] = useState<
    'recurring' | 'incidental' | null
  >(null);
  const [keyMode, setKeyMode] = useState<'issue' | 'return' | null>(null);
  const canManageKeys = canManage && canManageBills;
  const keySummary = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: active && canManageKeys },
  });
  const keyData = keySummary.data?.data;
  const actions = [
    {
      title: '变更合同',
      icon: <EditSOutline />,
      visible: canManage && canUpdate,
      onClick: () => onAction('edit'),
    },
    {
      title: '原合同续约',
      icon: <RedoOutline />,
      visible: canManage,
      onClick: () => onAction('renew'),
    },
    {
      title: '换房',
      icon: <LoopOutline />,
      visible: canManage && canViewRooms && !lease.checkoutPlan,
      onClick: () => onAction('transfer'),
    },
    {
      title: '发起退租',
      icon: <FileOutline />,
      visible: canManage && !lease.checkoutPlan,
      onClick: () => onAction('terminate'),
    },
    {
      title: '开通服务',
      icon: <AddOutline />,
      visible: canManageBills,
      onClick: () => setChargeType('recurring'),
    },
    {
      title: '临时收费',
      icon: <BillOutline />,
      visible: canManageBills,
      onClick: () => setChargeType('incidental'),
    },
    {
      title: '发放钥匙',
      icon: <KeyOutline />,
      visible: canManageKeys,
      disabled: !keySummary.isSuccess,
      onClick: () => setKeyMode('issue'),
    },
    {
      title: '退还钥匙',
      icon: <UndoOutline />,
      visible: canManageKeys,
      disabled:
        !keySummary.isSuccess ||
        !keyData ||
        (keyData.keyHolding === 0 && keyData.keyDepositBalance === 0),
      onClick: () => setKeyMode('return'),
    },
  ].filter((action) => active && action.visible);

  if (!actions.length) return null;
  return (
    <>
      <Card className={sectionStyles.sectionCard}>
        <div
          className={quickActionStyles.quickGrid}
          style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}
          aria-label="租约快捷操作"
        >
          {actions.map((action) => (
            <button
              type="button"
              className={quickActionStyles.quickEntry}
              key={action.title}
              onClick={action.onClick}
              disabled={action.disabled}
              style={action.disabled ? { opacity: 0.45 } : undefined}
            >
              <span className={quickActionStyles.quickIcon}>{action.icon}</span>
              <span>{action.title}</span>
            </button>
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
      </Card>
      {keyMode && keyData && (
        <KeyDepositForm
          leaseId={lease.id}
          mode={keyMode}
          holding={keyData.keyHolding ?? null}
          balance={keyData.keyDepositBalance}
          onClose={() => setKeyMode(null)}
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
