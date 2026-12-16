import Form from '../../../components/Form';
import CompactTaskOverlay from '../../../components/CompactTaskOverlay';
import { useParams } from 'react-router-dom';
import { BusinessLink, useBusinessNavigate } from '../../../lib/businessRoutes';
import { BillOutline, StopOutline } from 'antd-mobile-icons';
import { TextArea, Button, Card, Tag, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  useCheckoutsControllerGetById,
  useCheckoutsControllerVoid,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../lib/status-color';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { leaseLiabilityEndDate } from '../../leases/lease';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import { checkoutStatusLabels } from '../../../lib/labels';
import { formatDate, formatMoney, getErrorMessage } from '../../../lib/format';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';

function formatSettlementNet(value?: number | null) {
  if (value == null) return '—';
  if (value > 0) return `净补收 ${formatMoney(value)}`;
  if (value < 0) return `净退付 ${formatMoney(Math.abs(value))}`;
  return '两清';
}

/** 展示退房验收及结算记录。 */
export default function CheckoutPage() {
  const navigate = useBusinessNavigate();
  const { id = '' } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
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
  const statementIds = [
    ...new Set(
      (checkout?.settlementBills ?? []).flatMap((fee) =>
        fee.statementId ? [fee.statementId] : [],
      ),
    ),
  ];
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
    <DetailPageLayout inShell title="退房结算" back="/checkouts">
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
                <Card
                  extra={
                    <Tag
                      className="status-tag"
                      color={mobileStatusColor(checkout.status)}
                      fill="outline"
                    >
                      {checkoutStatusLabels[checkout.status] ?? checkout.status}
                    </Tag>
                  }
                  className="card-frame"
                  headerClassName="section-heading"
                  title={<h2>验收单信息</h2>}
                >
                  <DescriptionList
                    items={[
                      { label: '租客', value: lease?.tenant?.name ?? '—' },
                      {
                        label: '房间',
                        value: lease
                          ? `${''} ${lease.room?.roomNo ?? ''}`
                          : (checkout.masterLease?.apartment?.name ?? '—'),
                      },
                      {
                        label: '退租日期',
                        value: formatDate(checkout.terminateDate),
                      },
                      {
                        label: '合同编号',
                        value:
                          checkout.leaseId && canViewLease ? (
                            <BusinessLink to={'/leases/' + checkout.leaseId}>
                              {lease?.ref ?? '查看租约'}
                            </BusinessLink>
                          ) : (
                            (lease?.ref ?? '—')
                          ),
                      },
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
                </Card>
                <Card
                  className="card-frame"
                  headerClassName="section-heading"
                  title={<h2>结算结果</h2>}
                >
                  {checkout.status === 'INSPECTED' && !checkout.leaseId ? (
                    <p className="supporting-text">
                      房东侧退房在拿房合同终止时一步完成结算，无需在此办理租客退租结算。
                    </p>
                  ) : (
                    <DescriptionList
                      items={[
                        {
                          label: '验收单状态',
                          value: (
                            <Tag
                              className="status-tag"
                              color={mobileStatusColor(checkout.status)}
                              fill="outline"
                            >
                              {checkoutStatusLabels[checkout.status] ??
                                checkout.status}
                            </Tag>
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
                </Card>
                {canViewBills &&
                  statementIds.map((id, index) => (
                    <Button
                      size="small"
                      fill="none"
                      className="brand-foreground"
                      color="primary"
                      key={id}
                      onClick={() => void navigate(`/bills/${id}`)}
                    >
                      <BillOutline aria-hidden="true" />
                      查看结算账单 {statementIds.length > 1 ? index + 1 : ''}
                    </Button>
                  ))}
                {canVoid && (
                  <details className="secondary-actions">
                    <summary>更多结算操作</summary>
                    <Button
                      size="middle"
                      block
                      color="danger"
                      fill="outline"
                      loading={voidMutation.isPending}
                      onClick={() => setVoidVisible(true)}
                    >
                      <StopOutline aria-hidden="true" />
                      作废结算
                    </Button>
                  </details>
                )}
              </>
            )}
          </AsyncContent>
          <CompactTaskOverlay
            label="作废结算"
            visible={canVoid && voidVisible}
            onClose={() => setVoidVisible(false)}
          >
            <p className="supporting-text form-hint">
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
                <Form.Submit
                  size="small"
                  color="danger"

                  loading={voidMutation.isPending}
                >
                  <StopOutline aria-hidden="true" />
                  确认作废
                </Form.Submit>
              }
            >
              <Form.Item
                name="reason"
                label="作废原因"
                rules={[{ required: true, message: '请填写作废原因' }]}
              >
                <TextArea
                  rows={3}
                  showCount
                  className="field-textarea"
                  placeholder="请输入原因"
                />
              </Form.Item>
            </Form>
          </CompactTaskOverlay>
        </>
      ) : (
        <p>当前账号没有查看退房记录的权限。</p>
      )}
    </DetailPageLayout>
  );
}
