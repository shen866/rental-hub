import { Popup } from 'antd-mobile';
import { Tabs } from '../../components/FieldControls';
import { useState } from 'react';
import {
  useBillsControllerGetById,
  useBillsControllerHistory,
} from '@rental-hub/api-client';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import StatusTag from '../../components/StatusTag';
import { billStatusLabels, paymentMethodLabels } from '../../lib/labels';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import BillActions from './BillActions';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

/** 账单详情弹层，包含明细、变更历史与核销记录。 */
export default function BillDetailPopup({
  billId,
  onClose,
}: {
  billId: string | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const canView = hasPermission(user, 'bill:view');
  const canManage = hasPermission(user, 'bill:manage');
  const canVoid = hasPermission(user, 'bill:void');
  const canWriteOff = hasPermission(user, 'bill:write_off');
  const [action, setAction] = useState<'meter' | 'payment' | 'refund' | null>(
    null,
  );
  const detail = useBillsControllerGetById(billId ?? '', {
    query: { enabled: canView && Boolean(billId) },
  });
  const history = useBillsControllerHistory(billId ?? '', {
    query: { enabled: canView && Boolean(billId) },
  });
  const bill = detail.data?.data as
    import('@rental-hub/api-client').BillDetailResponseDto | undefined;
  const close = () => {
    setAction(null);
    onClose();
  };

  return (
    <Popup
      visible={Boolean(billId)}
      onMaskClick={close}
      onClose={close}
      bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyDetail}`}
      data-mobile-popup="bill-detail"
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <div className={popupStyles.popupTitle}>{bill?.name ?? '账单详情'}</div>
        <AsyncContent
          loading={detail.isLoading}
          error={detail.error}
          empty={!bill}
          onRetry={() => void detail.refetch()}
        >
          {bill && (
            <>
              <div className={layoutStyles.filterRow}>
                <StatusTag
                  status={bill.status}
                  label={billStatusLabels[bill.status]}
                />
                <strong
                  className={`${metricStyles.metricValue} ${metricStyles.large}`}
                >
                  {formatMoney(bill.totalAmount)}
                </strong>
              </div>
              <DescriptionList
                items={[
                  { label: '账单编号', value: bill.ref },
                  { label: '费用账期', value: formatDate(bill.periodStart) },
                  { label: '出账日期', value: formatDate(bill.billingDate) },
                  { label: '应收截止', value: formatDate(bill.dueDate) },
                  { label: '已收金额', value: formatMoney(bill.paidAmount) },
                  {
                    label: '可收金额',
                    value: formatMoney(bill.collectibleAmount),
                  },
                ]}
              />
              <BillActions
                bill={bill}
                canManage={canManage}
                canVoid={canVoid}
                canWriteOff={canWriteOff}
                action={action}
                onAction={setAction}
                onChanged={() => {
                  void detail.refetch();
                  void history.refetch();
                }}
              />
              <Tabs>
                <Tabs.Tab title="账单明细" key="detail">
                  <div
                    className={`${recordStyles.recordList} ${popupStyles.popupSection}`}
                  >
                    {bill.items.map((item) => (
                      <div
                        className={`${recordStyles.recordRow} ${recordStyles.recordRowMain}`}
                        key={item.id}
                      >
                        <div>
                          <div className={recordStyles.recordRowTitle}>
                            {item.name}
                          </div>
                          <div className={recordStyles.recordRowDescription}>
                            {item.confirmation === 'CONFIRMED'
                              ? '金额已确认'
                              : '待确认'}{' '}
                            · {formatDate(item.periodStart)}
                          </div>
                        </div>
                        <span className={recordStyles.recordRowAmount}>
                          {formatMoney(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </Tabs.Tab>
                <Tabs.Tab title="变更历史" key="history">
                  <AsyncContent
                    loading={history.isLoading}
                    error={history.error}
                    empty={!history.data?.data.length}
                    onRetry={() => void history.refetch()}
                  >
                    <div
                      className={`${layoutStyles.entityList} ${popupStyles.popupSection}`}
                    >
                      {(history.data?.data ?? []).map((item) => (
                        <EntityCard
                          key={item.id}
                          title={item.action}
                          subtitle={formatDateTime(item.createdAt)}
                        >
                          <p className={recordStyles.recordRowDescription}>
                            {item.reason}
                          </p>
                        </EntityCard>
                      ))}
                    </div>
                  </AsyncContent>
                </Tabs.Tab>
                <Tabs.Tab title="核销记录" key="payments">
                  <AsyncContent
                    loading={detail.isLoading}
                    empty={!bill.payments.length}
                  >
                    <div
                      className={`${layoutStyles.entityList} ${popupStyles.popupSection}`}
                    >
                      {bill.payments.map((payment) => (
                        <EntityCard
                          key={payment.id}
                          title={
                            paymentMethodLabels[payment.method] ??
                            payment.method
                          }
                          subtitle={formatDateTime(payment.paidAt)}
                        >
                          <EntityMetrics
                            items={[
                              {
                                label: '收款金额',
                                value: formatMoney(payment.amount),
                              },
                              {
                                label: '核销金额',
                                value: formatMoney(
                                  payment.allocations?.reduce(
                                    (sum, allocation) =>
                                      sum + allocation.amount,
                                    0,
                                  ),
                                ),
                              },
                            ]}
                          />
                        </EntityCard>
                      ))}
                    </div>
                  </AsyncContent>
                </Tabs.Tab>
              </Tabs>
            </>
          )}
        </AsyncContent>
      </div>
    </Popup>
  );
}
