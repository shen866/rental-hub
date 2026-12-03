import { Button, Card, Space } from 'antd-mobile';
import { useState } from 'react';
import {
  useLeaseChargesControllerSummary,
  type LeaseCharge,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import usePopupTarget from '../../hooks/usePopupTarget';
import AsyncContent from '../../components/AsyncContent';
import ResponsivePopup from '../../components/ResponsivePopup';
import { today } from '../../lib/format';
import { rentCycleLabels } from '../../lib/labels';
import ReadingHistoryList from '../meter-readings/ReadingHistoryList';
import LeaseBillsDrawer from './LeaseBillsDrawer';
import LeaseContractFeeRows from './LeaseContractFeeRows';
import LeaseChargeForm from './LeaseChargeForm';
import LeaseChargeListItem from './LeaseChargeListItem';
import LeaseChargeStopForm from './LeaseChargeStopForm';
import cardStyles from '../../styles/card.module.css';
import recordStyles from '../../styles/record.module.css';
import styles from './LeaseChargesSection.module.css';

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
  const [drawer, setDrawer] = useState<'bills' | 'readings' | null>(null);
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
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={
        <Space wrap align="center">
          <h2>租约费用</h2>
          <span className={styles.paymentDay}>
            {lease.rentCycle === 'MONTHLY'
              ? `每月${lease.paymentDay}号付款`
              : `${rentCycleLabels[lease.rentCycle] ?? lease.rentCycle}，付款月${lease.paymentDay}号缴租`}
          </span>
        </Space>
      }
      extra={
        canViewBills && (
          <Button
            size="small"
            fill="none"
            color="primary"
            aria-haspopup="dialog"
            aria-expanded={drawer === 'bills'}
            onClick={() => setDrawer('bills')}
          >
            查看账单流水
          </Button>
        )
      }
    >
      <section className={styles.utilityGroup} aria-label="水电单价">
        <div className={styles.utilityRates}>
          <LeaseContractFeeRows
            lease={lease}
            group="utilities"
            rowClassName={styles.utilityRate}
          />
        </div>
        {canViewBills && (
          <Button
            size="small"
            fill="none"
            color="primary"
            aria-haspopup="dialog"
            aria-expanded={drawer === 'readings'}
            onClick={() => setDrawer('readings')}
          >
            查看抄表记录
          </Button>
        )}
      </section>
      <section className={styles.group}>
        <h3 className={styles.groupHeading}>租金及合约内费用</h3>
        <div className={styles.periodicFees}>
          <LeaseContractFeeRows lease={lease} group="periodic" />
        </div>
      </section>
      {canViewBills && (
        <section className={styles.group}>
          <div className={styles.groupHeading}>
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
          <div className={recordStyles.recordList}>
            <AsyncContent
              loading={summary.isLoading}
              error={summary.error}
              onRetry={() => void summary.refetch()}
            >
              {charges.length === 0 && (
                <p className={recordStyles.recordRowDescription}>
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
        <LeaseBillsDrawer
          visible={drawer === 'bills'}
          leaseId={lease.id}
          onClose={() => setDrawer(null)}
        />
      )}
      {canViewBills && (
        <ResponsivePopup
          detail
          formLayout
          visible={drawer === 'readings'}
          label="抄表记录"
          onClose={() => setDrawer(null)}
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
