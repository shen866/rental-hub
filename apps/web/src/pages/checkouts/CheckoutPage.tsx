import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { useNavigate, useParams } from 'react-router-dom';
import ManualExpensePopup from '../expenses/ManualExpensePopup';
import DetailPageLayout from '../../components/DetailPageLayout';
import ActionButton from '../../components/ActionButton';
import { BillOutline, StopOutline } from 'antd-mobile-icons';
import { leaseLiabilityEndDate } from '../leases/lease';
import { Form, Popup, Toast } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  useCheckoutsControllerGetById,
  useCheckoutsControllerVoid,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { checkoutStatusLabels } from '../../lib/labels';
import { formatDate, formatMoney, getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

function formatSettlementNet(value?: number | null) {
  if (value == null) return '—';
  if (value > 0) return `净补收 ${formatMoney(value)}`;
  if (value < 0) return `净退付 ${formatMoney(Math.abs(value))}`;
  return '两清';
}

/** 展示退房验收及结算记录。 */
export default function CheckoutPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [lossOpen, setLossOpen] = useState(false);
  const [voidVisible, setVoidVisible] = useState(false);
  const canViewLease = hasPermission(user, 'lease:view');
  const canViewMasterLease = hasPermission(user, 'master_lease:view');
  const canManageMasterLease = hasPermission(user, 'master_lease:manage');
  const canViewBills = hasPermission(user, 'bill:view');
  const canView = canViewLease || canViewMasterLease;
  const query = useCheckoutsControllerGetById(id, {
    query: { enabled: canView },
  });
  const record = query.data?.data || null;
  const checkout = (record?.leaseId ? canViewLease : canViewMasterLease)
    ? record
    : undefined;
  const lease = checkout?.lease;
  const canVoid =
    hasPermission(user, 'checkout:void') &&
    (checkout?.leaseId
      ? hasPermission(user, 'lease:manage') &&
        checkout.status === 'SETTLED' &&
        checkout.settlement?.settlementNetAmount === 0
      : canManageMasterLease &&
        (checkout?.status === 'INSPECTED' || checkout?.status === 'SETTLED'));
  const voidMutation = useCheckoutsControllerVoid({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '结算已作废，可重新办理' });
        setVoidVisible(false);
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  return (
    <DetailPageLayout title="退房结算" back="/checkouts">
      {canView ? (
        <>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!checkout}
            emptyDescription="未找到可查看的退房验收单。"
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
                          value: (
                            <StatusTag
                              status={checkout.status}
                              label={checkoutStatusLabels[checkout.status]}
                            />
                          ),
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
                          value: `${checkout.settlementBillIds?.length ?? 0} 项费用`,
                        },
                      ]}
                    />
                  )}
                </Section>
                {canViewBills &&
                  (checkout.settlementBillIds ?? []).map((id, index) => (
                    <ActionButton
                      icon={<BillOutline />}
                      key={id}
                      block
                      fill="outline"
                      onClick={() => void navigate(`/bills/${id}`)}
                    >
                      查看结算费用 {index + 1}
                    </ActionButton>
                  ))}
                {checkout.status === 'SETTLED' &&
                  checkout.masterLease &&
                  hasPermission(user, 'expense:manage') && (
                    <>
                      <ActionButton
                        icon={<BillOutline />}
                        fill="outline"
                        onClick={() => setLossOpen(true)}
                      >
                        登记清退损失
                      </ActionButton>
                      {lossOpen && (
                        <ManualExpensePopup
                          visible
                          fixedApartment={{
                            id: checkout.masterLease.apartmentId,
                            name:
                              checkout.masterLease.apartment?.name ??
                              '当前公寓',
                          }}
                          initialExpense={{
                            expenseCategory: '清退损失',
                            payee: checkout.masterLease.landlord?.name,
                          }}
                          onClose={() => setLossOpen(false)}
                          onSaved={async () => {
                            setLossOpen(false);
                            await queryClient.invalidateQueries();
                          }}
                        />
                      )}
                    </>
                  )}
                {canVoid && (
                  <ActionButton
                    icon={<StopOutline />}
                    block
                    color="danger"
                    fill="outline"
                    loading={voidMutation.isPending}
                    onClick={() => setVoidVisible(true)}
                  >
                    作废结算
                  </ActionButton>
                )}
              </>
            )}
          </AsyncContent>
          <Popup
            visible={canVoid && voidVisible}
            onMaskClick={() => setVoidVisible(false)}
            onClose={() => setVoidVisible(false)}
            bodyClassName={`${popupStyles.bottomSheetBody}`}
            destroyOnClose
          >
            <SheetFormLayout
              title="作废结算"
              onClose={() => setVoidVisible(false)}
            >
              <p className={popupStyles.popupSubtitle}>
                作废原因会留存在结算记录中，并允许重新办理。
              </p>
              <SheetForm
                onFinish={(values: { reason: string }) =>
                  voidMutation.mutate({
                    id,
                    data: { reason: values.reason.trim() },
                  })
                }
                submitAction={
                  <ActionButton
                    size="small"
                    icon={<StopOutline />}
                    color="danger"
                    type="submit"
                    loading={voidMutation.isPending}
                  >
                    确认作废
                  </ActionButton>
                }
              >
                <Form.Item
                  name="reason"
                  label="作废原因"
                  rules={[{ required: true, message: '请填写作废原因' }]}
                >
                  <Input placeholder="请输入原因" />
                </Form.Item>
              </SheetForm>
            </SheetFormLayout>
          </Popup>
        </>
      ) : (
        <p>当前账号没有查看退房记录的权限。</p>
      )}
    </DetailPageLayout>
  );
}
