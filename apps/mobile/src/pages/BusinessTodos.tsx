import { Popup } from 'antd-mobile';
import { BillOutline, FileOutline, PayCircleOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import {
  useBillsControllerList,
  useCheckoutsControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import Section from '../components/Section';
import BillDetailPopup from './bills/BillDetailPopup';
import BillTodoList from './BillTodoList';
import CheckoutTodoList from './CheckoutTodoList';
import TodoSummaryCard from './TodoSummaryCard';

type TodoType = 'payment' | 'meter' | 'checkout';
const TODO_PAGE_SIZE = 20;

/** 工作台三类待办统计卡片，点击后通过 Popup 查看明细。 */
export default function BusinessTodos() {
  const [todoType, setTodoType] = useState<TodoType | null>(null);
  const [billId, setBillId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const unpaid = useBillsControllerList({
    status: 'UNPAID',
    page,
    pageSize: TODO_PAGE_SIZE,
  });
  const partial = useBillsControllerList({
    status: 'PARTIAL',
    page,
    pageSize: TODO_PAGE_SIZE,
  });
  const meter = useBillsControllerList({
    status: 'PENDING',
    page,
    pageSize: TODO_PAGE_SIZE,
  });
  const checkouts = useCheckoutsControllerList({
    status: 'INSPECTED',
    page,
    pageSize: TODO_PAGE_SIZE,
  });
  const paymentBills = [
    ...(unpaid.data?.data.items ?? []),
    ...(partial.data?.data.items ?? []),
  ]
    .filter((bill) => bill.totalAmount > 0)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  const meterBills = meter.data?.data.items ?? [];
  const paymentCount = paymentBills.length;
  const paymentPageCount = Math.max(
    Math.ceil((unpaid.data?.data.total ?? 0) / TODO_PAGE_SIZE),
    Math.ceil((partial.data?.data.total ?? 0) / TODO_PAGE_SIZE),
  );
  const meterCount = meter.data?.data.total ?? 0;
  const meterPageCount = Math.ceil(meterCount / TODO_PAGE_SIZE);
  const checkoutCount = checkouts.data?.data.total ?? 0;
  const checkoutPageCount = Math.ceil(checkoutCount / TODO_PAGE_SIZE);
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
            title="账单收款（本页）"
            icon={<PayCircleOutline />}
            count={paymentCount}
            onClick={() => {
              setPage(1);
              setTodoType('payment');
            }}
            metrics={[]}
          />
          <TodoSummaryCard
            title="抄表任务"
            icon={<BillOutline />}
            count={meterCount}
            onClick={() => {
              setPage(1);
              setTodoType('meter');
            }}
            metrics={[]}
          />
          <TodoSummaryCard
            title="退房验收"
            icon={<FileOutline />}
            count={checkoutCount}
            onClick={() => {
              setPage(1);
              setTodoType('checkout');
            }}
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
              page={page}
              pageCount={paymentPageCount}
              onPageChange={setPage}
              loading={paymentLoading}
              error={paymentError}
              onRetry={retryPayments}
              onSelect={setBillId}
            />
          )}
          {todoType === 'meter' && (
            <BillTodoList
              bills={meterBills}
              page={page}
              pageCount={meterPageCount}
              onPageChange={setPage}
              loading={meter.isLoading}
              error={meter.error}
              onRetry={() => void meter.refetch()}
              onSelect={setBillId}
            />
          )}
          {todoType === 'checkout' && (
            <CheckoutTodoList
              checkouts={checkouts.data?.data.items ?? []}
              total={checkouts.data?.data.total ?? 0}
              page={page}
              pageCount={checkoutPageCount}
              onPageChange={setPage}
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
