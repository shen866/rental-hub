import { Button, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useCheckoutsControllerGetById,
  useCheckoutsControllerVoid,
  type Settlement,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import { ListState, SectionTitle, Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { date, errorMessage, money, statusText } from '../../lib/format';
import CheckoutSettleForm from './CheckoutSettleForm';

type CheckoutDetail = {
  id: string;
  status: string;
  leaseId?: string | null;
  masterLeaseId?: string | null;
  inspectionNote?: string | null;
  damageDeduction: number;
  terminateDate?: string | null;
  finalWaterReading?: number | null;
  finalPowerReading?: number | null;
  settlementBillId?: string | null;
  settlement?: Settlement | null;
  lease?: {
    id: string;
    startDate: string;
    endDate: string | null;
    tenant?: { name: string };
    room?: { roomNo: string; apartment?: { name: string } };
  } | null;
  masterLease?: {
    id: string;
    apartmentId: string;
    apartment?: { name: string };
    landlord?: { name: string };
  } | null;
};

/** 展示租客或房东侧验收与后端结算结果，并支持作废后重新办理。 */
export default function CheckoutDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { refresh } = useRentalData();
  const [voidOpen, setVoidOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const query = useCheckoutsControllerGetById(id);
  const checkout = query.data?.data as CheckoutDetail | undefined;
  const voidCheckout = useCheckoutsControllerVoid({
    mutation: {
      onSuccess() {
        Toast.show('结算已作废，可重新发起退租或退房');
        setVoidOpen(false);
        void query.refetch();
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  if (!checkout)
    return (
      <div className="page">
        <ListState
          loading={query.isLoading}
          error={query.error}
          empty={!query.isLoading}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  const tenantSide = !!checkout.leaseId;
  const settlement = checkout.settlement;
  const target = tenantSide
    ? `${checkout.lease?.room?.apartment?.name ?? ''} ${checkout.lease?.room?.roomNo ?? ''} · ${checkout.lease?.tenant?.name ?? ''}`
    : `${checkout.masterLease?.apartment?.name ?? ''} · ${checkout.masterLease?.landlord?.name ?? ''}`;
  return (
    <div className="page detail-page">
      <section className="detail-hero">
        <Status>{statusText(checkout.status)}</Status>
        <h1>{target}</h1>
        <p>
          {tenantSide ? '租客退租' : '房东退房'} ·{' '}
          {date(checkout.terminateDate)}
        </p>
      </section>
      {settlement && (
        <section className="settlement-preview">
          <div>
            <span>结算轧差净额</span>
            <strong>{money(settlement.settlementNetAmount)}</strong>
            <small>
              {settlement.settlementNetAmount >= 0
                ? '正数补收，负数退付'
                : '以结算账单为准'}
            </small>
          </div>
          <div>
            <span>退租后仍需收取</span>
            <b>{money(settlement.outstandingAmount)}</b>
          </div>
          <div>
            <span>租金调整 / 尾期水电</span>
            <b>
              {money(settlement.rentAdjustmentAmount)} /{' '}
              {money(settlement.utilityAmount)}
            </b>
          </div>
          <div>
            <span>定损 / 应退押金</span>
            <b>
              {money(settlement.damageAmount)} /{' '}
              {money(settlement.depositReturnedAmount)}
            </b>
          </div>
          {settlement.voidReason && (
            <p>
              作废原因：{settlement.voidReason} · {date(settlement.voidedAt)}
            </p>
          )}
        </section>
      )}
      <section className="fact-section">
        <SectionTitle title="验收信息" />
        <div>
          <span>验收说明</span>
          <b>{checkout.inspectionNote || '—'}</b>
        </div>
        <div>
          <span>定损扣款</span>
          <b>{money(checkout.damageDeduction)}</b>
        </div>
        <div>
          <span>终表水 / 电</span>
          <b>
            {checkout.finalWaterReading ?? '—'} /{' '}
            {checkout.finalPowerReading ?? '—'}
          </b>
        </div>
      </section>
      <div className="room-list-actions">
        {checkout.settlementBillId && (
          <Button
            onClick={() => void navigate(`/bills/${checkout.settlementBillId}`)}
          >
            查看结算账单
          </Button>
        )}
        {tenantSide && (
          <Button
            onClick={() => void navigate(`/bills?lease=${checkout.leaseId}`)}
          >
            去收款
          </Button>
        )}
        {checkout.status === 'INSPECTED' && tenantSide && (
          <Button color="primary" onClick={() => setSettleOpen(true)}>
            去办理结算
          </Button>
        )}
        {!tenantSide && checkout.status === 'SETTLED' && (
          <Button
            onClick={() =>
              void navigate(`/expenses?masterLeaseId=${checkout.masterLeaseId}`)
            }
          >
            登记清退损失
          </Button>
        )}
        <Can
          permission={
            tenantSide ? PERMISSIONS.leaseManage : PERMISSIONS.masterLeaseManage
          }
        >
          {['INSPECTED', 'SETTLED'].includes(checkout.status) && (
            <Button
              color="danger"
              fill="none"
              onClick={() => setVoidOpen(true)}
            >
              作废重算
            </Button>
          )}
        </Can>
      </div>
      <CheckoutSettleForm
        checkoutId={id}
        open={settleOpen}
        onClose={() => setSettleOpen(false)}
        onSaved={() => {
          void query.refetch();
          void refresh();
        }}
      />
      <ConfirmSheet
        open={voidOpen}
        title="作废结算"
        description="验收单与结算单将留痕作废，租约或拿房合同回退；已发生流水保留。"
        reasonRequired
        loading={voidCheckout.isPending}
        onClose={() => setVoidOpen(false)}
        onConfirm={(reason) =>
          voidCheckout.mutate({ id, data: { reason: reason ?? '' } })
        }
      />
    </div>
  );
}
