import { useState } from 'react';
import { App, Button, Card, Empty, Space, Spin, Tooltip } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  getCheckoutsControllerListQueryKey,
  useBillsControllerGetById,
  useCheckoutsControllerGetById,
  useCheckoutsControllerSettle,
} from '@rental-hub/api-client';
import type { Settlement } from '@rental-hub/api-client';
import { DetailHeader, PageCard, StatusTag } from '../../components';
import { isEarlyTermination } from '../../lib/checkout';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { ManualExpenseModal } from '../expenses/ManualExpenseModal';
import SettlementOverviewCard from './components/SettlementOverviewCard';
import TenantSettlementCard from './components/TenantSettlementCard';
import LandlordSettlementCard from './components/LandlordSettlementCard';
import CheckoutInfoCard from './components/CheckoutInfoCard';
import OriginalLeaseInfo from './components/OriginalLeaseInfo';
import TenantSettleForm from './components/TenantSettleForm';
import VoidCheckoutModal from './components/VoidCheckoutModal';

type CheckoutDetail = {
  id: string;
  leaseId?: string | null;
  masterLeaseId?: string | null;
  status: string;
  inspectionNote?: string | null;
  damageDeduction: number;
  terminateDate?: string | null;
  finalWaterReading?: number | null;
  finalPowerReading?: number | null;
  settlementBillId?: string | null;
  createdAt: string;
  updatedAt: string;
  settlement?: Settlement | null;
  lease?: {
    id: string;
    startDate: string;
    /** null = 自动续租中的不定期租约 */
    endDate: string | null;
    rentAmount: number;
    depositAmount: number;
    keyDepositAmount: number;
    waterUnitPrice: number;
    powerUnitPrice: number;
    roomId: string;
    room?: { roomNo?: string; apartment?: { name?: string } } | null;
    tenant?: { name?: string } | null;
  } | null;
  masterLease?: {
    id: string;
    apartmentId: string;
    startDate: string;
    endDate: string;
    apartment?: { name?: string } | null;
    landlord?: { name?: string } | null;
  } | null;
};

/**
 * 退房结算详情：第一屏给结论（结算概览：净额 + 收付进度 + 下一步操作），
 * 其次是结算单明细与退房信息（申请/验收/尾期抄表合并为只读信息卡）。
 */
export default function CheckoutDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useCheckoutsControllerGetById(id);
  const checkout = (data?.data ?? null) as CheckoutDetail | null;

  // 退租轧差结算账单（仅租客侧；作废重算后为 VOID 留痕）
  const settlementBillQuery = useBillsControllerGetById(
    checkout?.settlementBillId ?? '',
    { query: { enabled: !!checkout?.settlementBillId } },
  );
  const settlementBill = settlementBillQuery.data?.data || undefined;

  const refreshAfterChange = () => {
    void settlementBillQuery.refetch();
    void refetch();
    void queryClient.invalidateQueries({
      queryKey: getCheckoutsControllerListQueryKey(),
    });
  };

  // 办理退租结算（两阶段流程第二阶段：定损/终表读数/租金结算方式/押金退付）
  const settleMutation = useCheckoutsControllerSettle({
    mutation: {
      onSuccess: () => {
        message.success('结算完成，已生成轧差结算账单');
        refreshAfterChange();
      },
      onError: showError,
    },
  });

  const [voidOpen, setVoidOpen] = useState(false);
  const [lossOpen, setLossOpen] = useState(false);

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
    checkout.status === 'SETTLED' || checkout.status === 'INSPECTED';
  const early = checkout.settlement?.isEarly ?? isEarlyTermination(checkout);
  const isVoided = checkout.status === 'VOID';
  const endDate = checkout.lease?.endDate ?? checkout.masterLease?.endDate;
  // 房东侧清退完成：提供预填公寓与合同的清退损失登记入口
  const canRegisterLoss =
    !isTenantSide && checkout.status === 'SETTLED' && !!checkout.masterLease;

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
      ? `房租押金 ${formatAmount(checkout.lease.depositAmount)} ＋ 钥匙押金 ${formatAmount(checkout.lease.keyDepositAmount)}`
      : '-';

  // 跳到账单列表收该租约的待收账单（按房间视图一键收款）
  const goCollectBills = () =>
    void navigate(`/bills?collect=1&leaseId=${checkout.leaseId ?? ''}`);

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
              <StatusTag tone="blue">待结算</StatusTag>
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
                  作废重算
                </Button>
              )}
            </Space>
          ) : undefined
        }
        onBack={() => void navigate('/checkouts')}
      />

      {/* 第二阶段：待结算的租客侧验收单在此办理结算（定损/终表读数/租金结算方式/押金退付） */}
      {isTenantSide && checkout.status === 'INSPECTED' ? (
        <PageCard
          title="办理结算"
          extra={<StatusTag tone="blue">待结算</StatusTag>}
        >
          <div className="ux-note" style={{ marginBottom: 14 }}>
            租约处于「退租中」，已停止自动出账；提交结算后租约终止、房间释放。
            请录入定损与终表读数、确认租金结算方式，系统将生成轧差结算账单并完成押金收退。
          </div>
          {/* 原始租约信息：结算口径参照（租金 / 押金 / 水电单价） */}
          <OriginalLeaseInfo lease={checkout.lease ?? null} />
          <TenantSettleForm
            leaseStartDate={checkout.lease?.startDate ?? ''}
            terminateDate={checkout.terminateDate}
            confirmLoading={settleMutation.isPending}
            onSubmit={(dto) =>
              settleMutation.mutate({ id: checkout.id, data: dto })
            }
          />
        </PageCard>
      ) : (
        <>
          {/* 结算概览：净额 + 收付进度 + 主操作 */}
          <PageCard title="结算概览">
            <SettlementOverviewCard
              checkoutStatus={checkout.status}
              settlement={settlement}
              bill={settlementBill}
              isVoided={isVoided}
              voidReason={settlement?.voidReason}
              voidedAt={settlement?.voidedAt}
              isTenantSide={isTenantSide}
              onCollect={goCollectBills}
              onRefunded={refreshAfterChange}
            />
          </PageCard>

          {/* 结算单明细 */}
          <PageCard title="结算单">
            {isTenantSide ? (
              settlement ? (
                <TenantSettlementCard
                  settlement={settlement}
                  bill={settlementBill}
                  unpaidAmount={settlement.unpaidAmount ?? 0}
                  onCollect={goCollectBills}
                />
              ) : (
                <div className="ux-note">
                  暂无结算单（尚未完成结算或未生成）
                </div>
              )
            ) : settlement ? (
              <LandlordSettlementCard settlement={settlement} />
            ) : (
              <div className="ux-note">暂无结算单（尚未完成结算或未生成）</div>
            )}
          </PageCard>
        </>
      )}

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

      {/* 登记清退损失：预填公寓、合同与分类，按发生月份计入经营成本 */}
      {checkout.masterLease && (
        <ManualExpenseModal
          open={lossOpen}
          initial={{
            apartmentId: checkout.masterLease.apartmentId,
            masterLeaseId: checkout.masterLease.id,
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
        onSuccess={() => {
          setVoidOpen(false);
          refreshAfterChange();
        }}
      />
    </div>
  );
}
