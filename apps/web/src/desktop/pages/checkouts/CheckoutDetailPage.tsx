import { useState } from 'react';
import { Button, Card, Empty, Space, Spin, Tooltip } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  getCheckoutsControllerListQueryKey,
  useCheckoutsControllerGetById,
} from '@rental-hub/api-client';
import { usePermission } from '../../auth/AuthContext';
import { DetailHeader, PageCard, StatusTag } from '../../components';
import { isEarlyTermination, leaseLiabilityEndDate } from '../../lib/checkout';
import { formatAmount, formatDate } from '../../lib/format';
import { ManualExpenseModal } from '../expenses/ManualExpenseModal';
import SettlementOverviewCard from './components/SettlementOverviewCard';
import TenantSettlementCard from './components/TenantSettlementCard';
import LandlordSettlementCard from './components/LandlordSettlementCard';
import CheckoutInfoCard from './components/CheckoutInfoCard';
import VoidCheckoutModal from './components/VoidCheckoutModal';

/**
 * 退房结算详情：第一屏给结论（结算概览：净额 + 收付进度 + 下一步操作），
 * 其次是结算单明细与退房信息（申请/验收/尾期抄表合并为只读信息卡）。
 */
export default function CheckoutDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const has = usePermission();

  const [voidOpen, setVoidOpen] = useState(false);
  const [lossOpen, setLossOpen] = useState(false);

  const { data, isLoading, refetch } = useCheckoutsControllerGetById(id);

  const checkout = data?.data || null;
  const settlementBills = checkout?.settlementBills ?? [];

  const refreshAfterChange = () => {
    void refetch();
    void queryClient.invalidateQueries({
      queryKey: getCheckoutsControllerListQueryKey(),
    });
  };

  if (isLoading) {
    return <Spin style={{ display: 'block', margin: '120px auto' }} />;
  }
  if (!checkout) {
    return (
      <Card>
        <Empty description="验收单不存在" />
      </Card>
    );
  }

  const isTenantSide = !!checkout.leaseId;
  const settlement = checkout.settlement ?? null;
  const canVoid =
    has('checkout:void') &&
    has(isTenantSide ? 'lease:manage' : 'master_lease:manage') &&
    ((checkout.status === 'SETTLED' &&
      (!isTenantSide || settlement?.settlementNetAmount === 0)) ||
      (!isTenantSide && checkout.status === 'INSPECTED'));
  const early = checkout.settlement?.isEarly ?? isEarlyTermination(checkout);
  const isVoided = checkout.status === 'VOID';
  const endDate =
    checkout.settlement?.liabilityEndDate ??
    (checkout.lease
      ? leaseLiabilityEndDate(checkout.lease)
      : checkout.masterLease?.endDate);
  // 房东侧清退完成：提供预填公寓与合同的清退损失登记入口
  const canRegisterLoss =
    has('expense:manage') &&
    !isTenantSide &&
    checkout.status === 'SETTLED' &&
    !!checkout.masterLease;

  // 关联对象摘要
  const targetLabel = isTenantSide
    ? `${checkout.lease?.room?.apartment?.name ?? ''} ${checkout.lease?.room?.roomNo ?? ''} · ${checkout.lease?.tenant?.name ?? ''}`
    : `${checkout.masterLease?.apartment?.name ?? ''}（房东：${checkout.masterLease?.landlord?.name ?? ''}）`;

  const leasePeriod = isTenantSide
    ? `${formatDate(checkout.lease?.startDate)} ~ ${checkout.lease?.endDate ? formatDate(checkout.lease.endDate) : '不定期'}`
    : `${formatDate(checkout.masterLease?.startDate)} ~ ${formatDate(checkout.masterLease?.endDate)}`;

  // 押金情况（租客侧只读展示）
  const depositDesc =
    isTenantSide && checkout.lease
      ? `合同房租押金 ${formatAmount(checkout.lease.depositAmount)}${checkout.keyRefundAmount == null ? '' : ' · 本次钥匙押金退还 ' + formatAmount(checkout.keyRefundAmount)}`
      : '-';

  const handleVoidSuccess = () => {
    setVoidOpen(false);
    refreshAfterChange();
  };

  return (
    <div>
      {/* 页头身份区：返回 + 首字块 + 标题 + 状态标签 + 关键编号 + 危险操作 */}
      <DetailHeader
        avatarText={targetLabel.replace(/^[^·\w一-龥]*/, '')[0] ?? '退'}
        title={`退房结算 · ${targetLabel}`}
        tags={
          <>
            {early && <StatusTag tone="red">提前退租</StatusTag>}
            {isTenantSide ? (
              <StatusTag tone="blue">租客退租</StatusTag>
            ) : (
              <StatusTag tone="indigo">房东退房</StatusTag>
            )}
            {checkout.status === 'SETTLED' && (
              <StatusTag tone="green">已结算</StatusTag>
            )}
            {checkout.status === 'INSPECTED' && (
              <StatusTag tone="amber">待结算</StatusTag>
            )}
            {isVoided && <StatusTag tone="gray">已作废</StatusTag>}
          </>
        }
        sub={
          <>
            {leasePeriod} ｜ 退租日期 {formatDate(checkout.terminateDate)}
          </>
        }
        actions={
          canVoid || canRegisterLoss ? (
            <Space>
              {canRegisterLoss && (
                <Tooltip title="清退中发生的赔偿、维修等损失登记为经营支出，按发生月份计入台账">
                  <Button onClick={() => setLossOpen(true)}>
                    登记清退损失
                  </Button>
                </Tooltip>
              )}
              {canVoid && (
                <Button danger onClick={() => setVoidOpen(true)}>
                  作废结算
                </Button>
              )}
            </Space>
          ) : undefined
        }
        onBack={() => void navigate('/checkouts')}
      />

      {/* 结算概览：净额 + 收付进度 + 主操作 */}
      <PageCard title="结算概览">
        <SettlementOverviewCard
          checkoutStatus={checkout.status}
          settlement={settlement}
          bills={settlementBills}
          isVoided={isVoided}
          voidReason={settlement?.voidReason}
          voidedAt={settlement?.voidedAt}
        />
      </PageCard>

      {/* 结算单明细 */}
      <PageCard title="结算单">
        {isTenantSide ? (
          settlement ? (
            <TenantSettlementCard
              settlement={settlement}
              bills={settlementBills}
              unpaidAmount={settlement.unpaidAmount ?? 0}
            />
          ) : (
            <div className="ux-note">暂无结算单（尚未完成结算或未生成）</div>
          )
        ) : settlement ? (
          <LandlordSettlementCard settlement={settlement} />
        ) : (
          <div className="ux-note">暂无结算单（尚未完成结算或未生成）</div>
        )}
      </PageCard>

      {/* 退房信息：退租申请 / 验收定损 / 尾期抄表 */}
      <PageCard title="退房信息">
        <CheckoutInfoCard
          checkout={checkout}
          targetLabel={targetLabel}
          leasePeriod={leasePeriod}
          endDate={endDate}
          early={early}
          isTenantSide={isTenantSide}
          settlement={settlement}
          depositDesc={depositDesc}
          landlordDeposit={
            !isTenantSide && settlement
              ? {
                  applied: settlement.depositAppliedAmount,
                  returned: settlement.depositReturnedAmount,
                }
              : null
          }
          utilityAmount={settlement?.utilityAmount ?? 0}
        />
      </PageCard>

      {checkout.masterLease && (
        <ManualExpenseModal
          open={lossOpen}
          initial={{
            apartmentId: checkout.masterLease.apartmentId,
            payee: checkout.masterLease.landlord?.name,
            expenseCategory: '清退损失',
          }}
          onClose={() => setLossOpen(false)}
          onSuccess={() => {
            setLossOpen(false);
          }}
        />
      )}

      <VoidCheckoutModal
        checkoutId={checkout.id}
        open={voidOpen}
        onCancel={() => setVoidOpen(false)}
        onSuccess={handleVoidSuccess}
      />
    </div>
  );
}
