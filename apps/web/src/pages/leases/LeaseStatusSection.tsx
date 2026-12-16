import { Button, Card, Tag } from 'antd-mobile';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import type { LeaseListItemResponseDto } from '@rental-hub/api-client';
import { businessToday, formatDate, formatMoney } from '../../lib/format';
import { leaseStatusLabels, rentCycleLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import LeaseCheckoutPlanActions from './LeaseCheckoutPlanActions';
import { isCheckoutSettlementDue } from './lease';

type StatusLease = Pick<
  LeaseListItemResponseDto,
  | 'id'
  | 'rentCycle'
  | 'rentAmount'
  | 'depositAmount'
  | 'status'
  | 'startDate'
  | 'endDate'
  | 'terminatedAt'
  | 'occupiesRoom'
  | 'canSettle'
  | 'managementHandoverId'
  | 'plannedTransferDate'
  | 'checkoutPlan'
  | 'importHandover'
>;

/** 根据对外合同状态和独立的退租计划选择当前阶段与对应日期。 */
function describeLease(lease: StatusLease, plan: StatusLease['checkoutPlan']) {
  if (lease.plannedTransferDate)
    return {
      title:
        lease.plannedTransferDate <= businessToday() ? '换房待结算' : '待换房',
      detail: `约定换房日 ${formatDate(lease.plannedTransferDate)}`,
    };
  if (plan) {
    const due = isCheckoutSettlementDue(plan.terminateDate);
    return {
      title: due
        ? plan.inspection
          ? '验收已保存，待结算'
          : '退租待结算'
        : '已预约退租',
      detail: `约定退租日 ${formatDate(plan.terminateDate)}`,
    };
  }
  const period = `租期 ${formatDate(lease.startDate)} 起${lease.endDate ? `，至 ${formatDate(lease.endDate)}` : '，无固定到期日'}`;
  switch (lease.status) {
    case 'ACTIVE':
      return {
        title:
          lease.startDate.slice(0, 10) > businessToday()
            ? '等待起租'
            : '租约履行中',
        detail: period,
      };
    case 'EXPIRED':
      return {
        title: lease.occupiesRoom ? '房间仍在占用，待管家清退' : '租期已满',
        detail: period,
      };
    case 'TERMINATED':
      return {
        title: lease.managementHandoverId ? '随公寓交割解约' : '租约已解约',
        detail: lease.terminatedAt
          ? `${lease.managementHandoverId ? '交割日期' : '解约日期'} ${formatDate(lease.terminatedAt)}`
          : period,
      };
  }
}

/** 首行展示合同阶段，退租办理与收款各沿用对应的权限与业务条件。 */
export default function LeaseStatusSection({
  lease,
  canManage,
  collectible = 0,
  onScheduleCheckout,
}: {
  lease: StatusLease;
  canManage: boolean;
  collectible?: number;
  onScheduleCheckout?: () => void;
}) {
  const navigate = useBusinessNavigate();
  const ended = !lease.occupiesRoom;
  const staged = lease.importHandover?.managementStatus === 'STAGED';
  const plan = ended ? null : lease.checkoutPlan;
  const { title, detail } = describeLease(lease, plan);
  const managedPlan = canManage && !staged && plan;
  const canSchedule =
    canManage &&
    !staged &&
    !plan &&
    !lease.plannedTransferDate &&
    lease.canSettle &&
    lease.status === 'EXPIRED' &&
    onScheduleCheckout;
  return (
    <Card className="card-frame">
      <section className="grid gap-2" aria-label="租约当前状态">
        <div className="flex items-center flex-wrap justify-between gap-2">
          <h2>{title}</h2>
          <Tag
            fill="outline"
            color={mobileStatusColor(lease.status)}
            className="status-tag"
          >
            {leaseStatusLabels[lease.status]}
          </Tag>
        </div>
        <p className="text-muted text-ui-secondary">{detail}</p>
        <div className="review-summary">
          <span>
            {rentCycleLabels[lease.rentCycle]}租金{' '}
            <strong>{formatMoney(lease.rentAmount)}</strong>
          </span>
          <span>
            合同押金 <strong>{formatMoney(lease.depositAmount)}</strong>
          </span>
        </div>
        {staged && (
          <p className="text-muted text-ui-secondary">迁入资料待确认</p>
        )}
        {(collectible > 0 || canSchedule || managedPlan) && (
          <div className="flex items-center flex-wrap gap-2 justify-center pt-2 [border-top:1px_solid_var(--line)]">
            {collectible > 0 && (
              <Button
                block={!canSchedule && !managedPlan}
                className="tabular-nums"
                color="primary"
                onClick={() => void navigate(`/leases/${lease.id}/collect`)}
              >
                收款 {formatMoney(collectible)}
              </Button>
            )}
            {canSchedule && (
              <Button size="small" color="primary" onClick={onScheduleCheckout}>
                办理清退
              </Button>
            )}
            {managedPlan && (
              <LeaseCheckoutPlanActions
                leaseId={lease.id}
                terminateDate={managedPlan.terminateDate}
              />
            )}
          </div>
        )}
      </section>
    </Card>
  );
}
