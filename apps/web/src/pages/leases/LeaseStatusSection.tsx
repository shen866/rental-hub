import { Button, Card, Tag } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import type { LeaseListItemResponseDto } from '@rental-hub/api-client';
import { businessToday, formatDate, formatMoney } from '../../lib/format';
import { leaseStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import LeaseCheckoutPlanActions from './LeaseCheckoutPlanActions';
import { isCheckoutSettlementDue } from './lease';

type StatusLease = Pick<
  LeaseListItemResponseDto,
  | 'id'
  | 'status'
  | 'startDate'
  | 'endDate'
  | 'terminatedAt'
  | 'originalEndDate'
  | 'checkoutPlan'
  | 'importHandover'
>;

/** 根据对外合同状态和独立的退租计划选择当前阶段与对应日期。 */
function describeLease(lease: StatusLease, plan: StatusLease['checkoutPlan']) {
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
    case 'TRANSFER_OUT':
      return { title: '换房已办理，原租约履行中', detail: period };
    case 'PENDING_START':
      return { title: '等待新租约起租', detail: period };
    case 'ACTIVE':
      return {
        title:
          lease.startDate.slice(0, 10) > businessToday()
            ? '等待起租'
            : '租约履行中',
        detail: period,
      };
    case 'PENDING_CHECKOUT':
      return { title: '租期已满，待办理退房或续约', detail: period };
    case 'RENEWING':
      return {
        title: lease.endDate ? '租约续期中' : '不定期续租',
        detail: lease.originalEndDate
          ? `原约到期日 ${formatDate(lease.originalEndDate)}`
          : period,
      };
    case 'TERMINATED':
      return {
        title: '租约已结束',
        detail: lease.terminatedAt
          ? `退租日期 ${formatDate(lease.terminatedAt)}`
          : period,
      };
    case 'HANDED_OVER':
      return { title: '租约已交割', detail: period };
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
  const navigate = useNavigate();
  const ended = lease.status === 'HANDED_OVER' || lease.status === 'TERMINATED';
  const staged = lease.importHandover?.managementStatus === 'STAGED';
  const plan = ended ? null : lease.checkoutPlan;
  const { title, detail } = describeLease(lease, plan);
  const managedPlan = canManage && !staged && plan;
  const canSchedule =
    canManage &&
    !staged &&
    !plan &&
    lease.status === 'PENDING_CHECKOUT' &&
    onScheduleCheckout;
  return (
    <Card className="card-frame">
      <section className="grid gap-2" aria-label="租约当前状态">
        <div className="flex items-center flex-wrap justify-center gap-2">
          <h2>{title}</h2>
          <Tag
            fill="outline"
            color={mobileStatusColor(lease.status)}
            className="status-tag"
          >
            {leaseStatusLabels[lease.status]}
          </Tag>
        </div>
        <p className="text-center text-muted text-ui-secondary">{detail}</p>
        {staged && (
          <p className="text-center text-muted text-ui-secondary">
            迁入资料待确认
          </p>
        )}
        {(collectible > 0 || canSchedule || managedPlan) && (
          <div className="flex items-center flex-wrap gap-2 justify-center pt-2 [border-top:1px_solid_var(--line)]">
            {collectible > 0 && (
              <Button
                size="small"
                fill="none"
                color="primary"
                onClick={() => void navigate(`/leases/${lease.id}/collect`)}
              >
                收款 {formatMoney(collectible)}
              </Button>
            )}
            {canSchedule && (
              <Button size="small" color="primary" onClick={onScheduleCheckout}>
                发起退租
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
