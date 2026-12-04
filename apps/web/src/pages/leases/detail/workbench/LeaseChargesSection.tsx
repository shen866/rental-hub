import { Button, Card, Space } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeaseChargesControllerSummary,
  type LeaseCharge,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import ResponsivePopup from '../../../../components/ResponsivePopup/ResponsivePopup';
import { today } from '../../../../lib/format';
import { rentCycleLabels } from '../../../../lib/labels';
import ReadingHistoryList from '../../../meter-readings/history/ReadingHistoryList';
import LeaseContractFeeRows from '../LeaseContractFeeRows';
import LeaseChargeForm from './LeaseChargeForm';
import LeaseChargeListItem from './LeaseChargeListItem';
import LeaseChargeStopForm from './LeaseChargeStopForm';

/** 按水电单价、合约内外费用分组，合约外月费按账单权限加载与维护。 */
export default function LeaseChargesSection({
  lease,
  canViewBills,
  canManageBills,
  active,
  canAdjustBills,
}: {
  lease: LeaseDetailResponseDto;
  canViewBills: boolean;
  canManageBills: boolean;
  active: boolean;
  canAdjustBills: boolean;
}) {
  const [readingsVisible, setReadingsVisible] = useState(false);
  const [editing, setEditing] = useState<LeaseCharge | 'new'>();
  const [stopping, setStopping] = useState<LeaseCharge>();
  const [editedCharge, editTransition] = usePopupTarget(editing);
  const [stoppedCharge, stopTransition] = usePopupTarget(stopping);
  const summary = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: canViewBills },
  });
  const charges = summary.data?.data.charges ?? [];
  const endDate =
    lease.status === 'PENDING_CHECKOUT'
      ? undefined
      : lease.endDate?.slice(0, 10);
  return (
    <Card
      className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
      headerClassName="section-heading"
      title={
        <Space wrap align="center">
          <h2>租约费用</h2>
          <span className="text-muted text-ui-body [font-weight:normal] whitespace-nowrap">
            {lease.rentCycle === 'MONTHLY'
              ? `每月${lease.paymentDay}号付款`
              : `${rentCycleLabels[lease.rentCycle] ?? lease.rentCycle}，付款月${lease.paymentDay}号缴租`}
          </span>
        </Space>
      }
    >
      <section
        className="grid gap-1 [&+&]:mbs-5 [&+&]:[border-block-start:1px_solid_var(--line)] [&+&]:pbs-5
          grid-cols-[minmax(0,1fr)_auto] items-center"
        aria-label="水电单价"
      >
        <div className="scope-lease-charges-section-utility-rates flex gap-x-6 min-inline-0 overflow-x-auto [@media(max-width:400px)]:gap-x-2">
          <LeaseContractFeeRows
            lease={lease}
            group="utilities"
            rowClassName="[.scope-lease-charges-section-utility-rates>&]:gap-1
              [.scope-lease-charges-section-utility-rates>&]:text-ui-body
              [.scope-lease-charges-section-utility-rates>&]:whitespace-nowrap"
          />
        </div>
        {canViewBills && (
          <Button
            size="small"
            fill="none"
            color="primary"
            aria-haspopup="dialog"
            aria-expanded={readingsVisible}
            onClick={() => setReadingsVisible(true)}
          >
            查看抄表记录
          </Button>
        )}
      </section>
      <section className="grid gap-1 [&+&]:mbs-5 [&+&]:[border-block-start:1px_solid_var(--line)] [&+&]:pbs-5">
        <h3 className="flex flex-wrap items-center justify-between gap-2">
          租金及合约内费用
        </h3>
        <div className="grid gap-2">
          <LeaseContractFeeRows lease={lease} group="periodic" />
        </div>
      </section>
      {canViewBills && (
        <section className="grid gap-1 [&+&]:mbs-5 [&+&]:[border-block-start:1px_solid_var(--line)] [&+&]:pbs-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3>合约外费用</h3>
            {active && canManageBills && (
              <Button
                size="small"
                color="primary"
                fill="solid"
                onClick={() => setEditing('new')}
              >
                开通月费
              </Button>
            )}
          </div>
          <div className="flex flex-col gap-0">
            <AsyncContent
              loading={summary.isLoading}
              error={summary.error}
              onRetry={() => void summary.refetch()}
            >
              {charges.length === 0 && (
                <p className="text-muted text-ui-meta leading-ui-body mt-1">
                  暂无合约外费用
                </p>
              )}
              {charges.map((charge) => (
                <LeaseChargeListItem
                  key={charge.id}
                  charge={charge}
                  canAdjust={
                    active &&
                    canAdjustBills &&
                    (!charge.stopDate || charge.stopDate > today())
                  }
                  canManage={
                    active &&
                    canManageBills &&
                    (!charge.stopDate || charge.stopDate > today())
                  }
                  onEdit={() => setEditing(charge)}
                  onStop={() => setStopping(charge)}
                />
              ))}
            </AsyncContent>
          </div>
        </section>
      )}
      {canViewBills && (
        <ResponsivePopup
          detail
          formLayout
          visible={readingsVisible}
          label="抄表记录"
          onClose={() => setReadingsVisible(false)}
        >
          <ReadingHistoryList
            filters={{ leaseId: lease.id }}
            emptyDescription="该租约暂无历史抄表记录"
          />
        </ResponsivePopup>
      )}
      {editedCharge && (
        <LeaseChargeForm
          transition={editTransition}
          leaseId={lease.id}
          startDate={lease.startDate}
          endDate={endDate}
          recurring
          charge={editedCharge === 'new' ? undefined : editedCharge}
          onClose={() => setEditing(undefined)}
        />
      )}
      {stoppedCharge && (
        <LeaseChargeStopForm
          leaseId={lease.id}
          charge={stoppedCharge}
          transition={stopTransition}
          endDate={endDate}
          onClose={() => setStopping(undefined)}
        />
      )}
    </Card>
  );
}
