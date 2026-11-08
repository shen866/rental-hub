import { Popup } from 'antd-mobile';
import { BillOutline, FileOutline, PayCircleOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { useState } from 'react';
import {
  useBillsControllerList,
  useCheckoutsControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import Section from '../components/Section';
import { formatMoney } from '../lib/format';
import BillDetailPopup from './bills/BillDetailPopup';
import BillTodoList from './BillTodoList';
import CheckoutTodoList from './CheckoutTodoList';
import TodoSummaryCard from './TodoSummaryCard';

type TodoType = 'payment' | 'meter' | 'checkout';

/** 工作台三类待办统计卡片，点击后通过 Popup 查看明细。 */
export default function BusinessTodos() {
  const [todoType, setTodoType] = useState<TodoType | null>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const unpaid = useBillsControllerList({ status: 'UNPAID', pageSize: 1000 });
  const partial = useBillsControllerList({ status: 'PARTIAL', pageSize: 1000 });
  const meter = useBillsControllerList({ status: 'PENDING', pageSize: 1000 });
  const checkouts = useCheckoutsControllerList({
    status: 'INSPECTED',
    pageSize: 1000,
  });
  const paymentBills = [
    ...(unpaid.data?.data.items ?? []),
    ...(partial.data?.data.items ?? []),
  ].sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  const meterBills = meter.data?.data.items ?? [];
  const overduePayments = paymentBills.filter(
    (bill) => bill.dueDate && dayjs(bill.dueDate).isBefore(dayjs(), 'day'),
  );
  const meterRooms = new Set(
    meterBills.map((bill) => bill.lease?.roomId).filter(Boolean),
  );
  const overdueMeterRooms = new Set(
    meterBills
      .filter(
        (bill) => bill.dueDate && dayjs(bill.dueDate).isBefore(dayjs(), 'day'),
      )
      .map((bill) => bill.lease?.roomId)
      .filter(Boolean),
  );
  const paymentCount =
    (unpaid.data?.data.total ?? 0) + (partial.data?.data.total ?? 0);
  const paymentAmount = paymentBills.reduce(
    (sum, bill) => sum + Math.max(0, bill.confirmedAmount - bill.paidAmount),
    0,
  );
  const overdueAmount = overduePayments.reduce(
    (sum, bill) => sum + Math.max(0, bill.confirmedAmount - bill.paidAmount),
    0,
  );
  const checkoutCount = checkouts.data?.data.total ?? 0;
  const paymentLoading = unpaid.isLoading || partial.isLoading;
  const paymentError = unpaid.error ?? partial.error;
  const retryPayments = () => {
    void unpaid.refetch();
    void partial.refetch();
  };
  const summaryLoading =
    paymentLoading || meter.isLoading || checkouts.isLoading;
  const summaryError = paymentError ?? meter.error ?? checkouts.error;
  const retrySummary = () => {
    retryPayments();
    void meter.refetch();
    void checkouts.refetch();
  };
  const popupTitle =
    todoType === 'payment'
      ? '待收款账单'
      : todoType === 'meter'
        ? '待抄表账单'
        : '待退房验收';

  return (
    <Section title="经营待办">
      <AsyncContent
        loading={summaryLoading}
        error={summaryError}
        onRetry={retrySummary}
      >
        <div className="todo-card-list">
          <TodoSummaryCard
            title="账单收款"
            icon={<PayCircleOutline />}
            count={paymentCount}
            onClick={() => setTodoType('payment')}
            metrics={[
              { label: '待收金额', value: formatMoney(paymentAmount) },
              ...(overdueAmount > 0
                ? [
                    {
                      label: '逾期金额',
                      value: formatMoney(overdueAmount),
                      danger: true,
                    },
                  ]
                : []),
            ]}
          />
          <TodoSummaryCard
            title="抄表任务"
            icon={<BillOutline />}
            count={meterRooms.size}
            onClick={() => setTodoType('meter')}
            metrics={
              overdueMeterRooms.size > 0
                ? [
                    {
                      label: '已逾期',
                      value: `${overdueMeterRooms.size} 间`,
                      danger: true,
                    },
                  ]
                : []
            }
          />
          <TodoSummaryCard
            title="退房验收"
            icon={<FileOutline />}
            count={checkoutCount}
            onClick={() => setTodoType('checkout')}
            metrics={[]}
          />
        </div>
      </AsyncContent>
      <Popup
        visible={Boolean(todoType)}
        onMaskClick={() => setTodoType(null)}
        onClose={() => setTodoType(null)}
        bodyClassName="bottom-sheet-body bottom-sheet-body-list"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">{popupTitle}</h2>
          {todoType === 'payment' && (
            <BillTodoList
              bills={paymentBills}
              loading={paymentLoading}
              error={paymentError}
              onRetry={retryPayments}
              onSelect={setBillId}
            />
          )}
          {todoType === 'meter' && (
            <BillTodoList
              bills={meterBills}
              loading={meter.isLoading}
              error={meter.error}
              onRetry={() => void meter.refetch()}
              onSelect={setBillId}
            />
          )}
          {todoType === 'checkout' && (
            <CheckoutTodoList
              checkouts={checkouts.data?.data.items ?? []}
              loading={checkouts.isLoading}
              error={checkouts.error}
              onRetry={() => void checkouts.refetch()}
            />
          )}
        </div>
      </Popup>
      <BillDetailPopup billId={billId} onClose={() => setBillId(null)} />
    </Section>
  );
}
