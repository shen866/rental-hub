import { leaseLiabilityEndDate } from '../../lib/lease';
import { Button, Form, Popup, Toast } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { RightOutline } from 'antd-mobile-icons';
import { useNavigate, useParams } from 'react-router-dom';
import {
  getCheckoutsControllerGetByIdQueryKey,
  getCheckoutsControllerListQueryKey,
  getLeasesControllerGetByIdQueryKey,
  getMasterLeasesControllerGetByIdQueryKey,
  useCheckoutsControllerGetById,
  useCheckoutsControllerVoid,
} from '@rental-hub/api-client';
import type { Checkout, Settlement } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import PageHeader from '../../components/PageHeader';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { checkoutStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney, getErrorMessage } from '../../lib/format';
import CheckoutSettleForm from './CheckoutSettleForm';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import BillDetailPopup from '../bills/BillDetailPopup';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

type CheckoutDetail = Checkout & { settlement?: Settlement | null };

function formatSettlementNet(value?: number | null) {
  if (value == null) return '—';
  if (value > 0) return `净补收 ${formatMoney(value)}`;
  if (value < 0) return `净退付 ${formatMoney(Math.abs(value))}`;
  return '两清';
}

/** 待结算验收单详情及租客侧现场结算入口。 */
export default function CheckoutDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [voidVisible, setVoidVisible] = useState(false);
  const [settlementBillId, setSettlementBillId] = useState<string | null>(null);
  const canViewLease = hasPermission(user, 'lease:view');
  const canViewMasterLease = hasPermission(user, 'master_lease:view');
  const canManageLease = hasPermission(user, 'lease:manage');
  const canManageMasterLease = hasPermission(user, 'master_lease:manage');
  const canViewBills = hasPermission(user, 'bill:view');
  const canView = canViewLease || canViewMasterLease;
  const query = useCheckoutsControllerGetById(id, {
    query: { enabled: canView },
  });
  const checkout = query.data?.data as unknown as CheckoutDetail | undefined;
  const lease = checkout?.lease;
  const canSettle =
    canManageLease &&
    checkout?.status === 'INSPECTED' &&
    Boolean(checkout.leaseId);
  const canVoid =
    (checkout?.leaseId ? canManageLease : canManageMasterLease) &&
    (checkout?.status === 'INSPECTED' || checkout?.status === 'SETTLED');
  const voidMutation = useCheckoutsControllerVoid({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '结算已作废，可重新办理' });
        setVoidVisible(false);
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: getCheckoutsControllerGetByIdQueryKey(id),
          }),
          queryClient.invalidateQueries({
            queryKey: getCheckoutsControllerListQueryKey(),
          }),
          ...(checkout?.leaseId
            ? [
                queryClient.invalidateQueries({
                  queryKey: getLeasesControllerGetByIdQueryKey(
                    checkout.leaseId,
                  ),
                }),
              ]
            : []),
          ...(checkout?.masterLeaseId
            ? [
                queryClient.invalidateQueries({
                  queryKey: getMasterLeasesControllerGetByIdQueryKey(
                    checkout.masterLeaseId,
                  ),
                }),
              ]
            : []),
          queryClient.invalidateQueries(),
        ]);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const pageHeader = (
    <PageHeader
      title={'退租结算'}
      back={checkout?.leaseId ? `/leases/${checkout.leaseId}` : '/'}
    />
  );

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      {!canView ? (
        <Section title="退租结算">
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看验收单的权限。
          </p>
        </Section>
      ) : (
        <>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!checkout}
            onRetry={() => void query.refetch()}
          >
            {checkout && (
              <>
                <Section
                  title="验收单信息"
                  extra={
                    <StatusTag
                      status={checkout.status}
                      label={
                        checkoutStatusLabels[checkout.status] ?? checkout.status
                      }
                    />
                  }
                >
                  <DescriptionList
                    items={[
                      { label: '租客', value: lease?.tenant?.name ?? '—' },
                      {
                        label: '房间',
                        value: lease
                          ? `${lease.room?.apartment?.name ?? ''} ${lease.room?.roomNo ?? ''}`
                          : (checkout.masterLease?.apartment?.name ?? '—'),
                      },
                      {
                        label: '退租日期',
                        value: formatDate(checkout.terminateDate),
                      },
                      { label: '合同编号', value: lease?.ref ?? '—' },
                      {
                        label: '每期租金',
                        value: formatMoney(lease?.rentAmount),
                      },
                      {
                        label: '合同房租押金',
                        value: formatMoney(lease?.depositAmount),
                      },
                      {
                        label: '水费 / 电费单价',
                        value: `${formatMoney(lease?.waterUnitPrice)} / ${formatMoney(lease?.powerUnitPrice)}`,
                      },
                      {
                        label: '验收说明',
                        value: checkout.inspectionNote || '—',
                      },
                    ]}
                  />
                </Section>
                {canSettle && checkout.leaseId ? (
                  <Section title="办理退租结算">
                    <p className={popupStyles.popupSubtitle}>
                      请先结清历史周期账单，再录入验收事实和本次轧差收付。提交后合同终止、房间释放，并生成结算账单。
                    </p>
                    <CheckoutSettleForm
                      checkoutId={checkout.id}
                      leaseId={checkout.leaseId}
                      initialValues={checkout}
                    />
                  </Section>
                ) : (
                  <Section title="结算结果">
                    {checkout.status === 'INSPECTED' && !checkout.leaseId ? (
                      <p className={layoutStyles.emptyHint}>
                        房东侧退房在拿房合同终止时一步完成结算，无需在此办理租客退租结算。
                      </p>
                    ) : (
                      <DescriptionList
                        items={[
                          {
                            label: '验收单状态',
                            value:
                              checkoutStatusLabels[checkout.status] ??
                              checkout.status,
                          },
                          {
                            label: '原始签约到期日',
                            value: formatDate(
                              checkout.settlement?.signedEndDate ??
                                checkout.lease?.signedEndDate,
                            ),
                          },
                          {
                            label: '责任判断到期日',
                            value: formatDate(
                              checkout.settlement?.liabilityEndDate ??
                                (checkout.lease
                                  ? leaseLiabilityEndDate(checkout.lease)
                                  : undefined),
                            ),
                          },
                          {
                            label: '经营方赔偿',
                            value: formatMoney(
                              checkout.settlement?.landlordCompensationAmount,
                            ),
                          },
                          {
                            label: '轧差结果',
                            value: formatSettlementNet(
                              checkout.settlement?.settlementNetAmount,
                            ),
                          },
                          {
                            label: '损坏扣款',
                            value: formatMoney(checkout.damageDeduction),
                          },
                          {
                            label: '结算账单',
                            value: checkout.settlementBillId ?? '—',
                          },
                        ]}
                      />
                    )}
                  </Section>
                )}
                {canViewBills && checkout.settlementBillId && (
                  <Button
                    block
                    fill="outline"
                    onClick={() =>
                      setSettlementBillId(checkout.settlementBillId ?? null)
                    }
                  >
                    查看结算账单
                  </Button>
                )}
                {!canSettle && checkout.leaseId && (
                  <Button
                    block
                    color="primary"
                    fill="outline"
                    onClick={() => void navigate(`/leases/${checkout.leaseId}`)}
                  >
                    查看合同 <RightOutline />
                  </Button>
                )}
                {canVoid && (
                  <Button
                    block
                    color="danger"
                    fill="outline"
                    loading={voidMutation.isPending}
                    onClick={() => setVoidVisible(true)}
                  >
                    作废结算
                  </Button>
                )}
              </>
            )}
          </AsyncContent>
        </>
      )}
      <Popup
        visible={voidVisible}
        onMaskClick={() => setVoidVisible(false)}
        onClose={() => setVoidVisible(false)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>作废结算</h2>
          <p className={popupStyles.popupSubtitle}>
            作废原因会留存在结算记录中，并允许重新办理。
          </p>
          <Form
            onFinish={(values: { reason: string }) =>
              voidMutation.mutate({
                id,
                data: { reason: values.reason.trim() },
              })
            }
            footer={
              <Button
                block
                color="danger"
                type="submit"
                loading={voidMutation.isPending}
              >
                确认作废
              </Button>
            }
          >
            <Form.Item
              name="reason"
              label="作废原因"
              rules={[{ required: true, message: '请填写作废原因' }]}
            >
              <Input placeholder="请输入原因" />
            </Form.Item>
          </Form>
        </div>
      </Popup>
      <BillDetailPopup
        billId={settlementBillId}
        onClose={() => setSettlementBillId(null)}
      />
    </div>
  );
}
