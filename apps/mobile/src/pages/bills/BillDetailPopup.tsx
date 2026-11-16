import { Popup } from 'antd-mobile';
import { Tabs } from '../../components/FieldControls';
import { useState } from 'react';
import {
  useBillsControllerGetById,
  useBillsControllerHistory,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import StatusTag from '../../components/StatusTag';
import { billStatusLabels, paymentMethodLabels } from '../../lib/labels';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import BillActions from './BillActions';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';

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
      bodyClassName="bottom-sheet-body bottom-sheet-body-detail bill-detail-popup"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <div className="popup-title">{bill?.name ?? '账单详情'}</div>
        <AsyncContent
          loading={detail.isLoading}
          error={detail.error}
          empty={!bill}
          onRetry={() => void detail.refetch()}
        >
          {bill && (
            <>
              <div className="filter-row">
                <StatusTag
                  status={bill.status}
                  label={billStatusLabels[bill.status]}
                />
                <strong className="metric-value large">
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
                  <div className="record-list popup-section">
                    {bill.items.map((item) => (
                      <div className="record-row record-row-main" key={item.id}>
                        <div>
                          <div className="record-row-title">{item.name}</div>
                          <div className="record-row-description">
                            {item.confirmation === 'CONFIRMED'
                              ? '金额已确认'
                              : '待确认'}{' '}
                            · {formatDate(item.periodStart)}
                          </div>
                        </div>
                        <span className="record-row-amount">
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
                    <div className="record-list popup-section">
                      {(history.data?.data ?? []).map((item) => (
                        <div className="record-row" key={item.id}>
                          <div className="record-row-title">{item.action}</div>
                          <div className="record-row-description">
                            {item.reason}
                            <br />
                            {formatDateTime(item.createdAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </AsyncContent>
                </Tabs.Tab>
                <Tabs.Tab title="核销记录" key="payments">
                  <AsyncContent
                    loading={detail.isLoading}
                    empty={!bill.payments.length}
                  >
                    <div className="record-list popup-section">
                      {bill.payments.map((payment) => (
                        <div className="record-row" key={payment.id}>
                          <div className="record-row-main">
                            <strong>{formatMoney(payment.amount)}</strong>
                            <span className="metric-label">
                              {paymentMethodLabels[payment.method] ??
                                payment.method}
                            </span>
                          </div>
                          <div className="record-row-description">
                            {formatDateTime(payment.paidAt)} · 核销{' '}
                            {formatMoney(
                              payment.allocations?.reduce(
                                (sum, allocation) => sum + allocation.amount,
                                0,
                              ),
                            )}
                          </div>
                        </div>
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
