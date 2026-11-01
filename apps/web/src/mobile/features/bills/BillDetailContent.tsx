import { NoticeBar } from 'antd-mobile';
import { useBillsControllerGetById } from '@rental-hub/api-client';
import { ListState, SectionTitle, Status } from '../../components/UI';
import {
  billStatus,
  outstanding,
  useRentalData,
} from '../../data/RentalDataContext';
import { date, money, period } from '../../lib/format';
import BillActions from './BillActions';
import BillHistory from './BillHistory';
import BillPaymentAction from './BillPaymentAction';

const statusNotices: Record<string, string> = {
  PARTIAL: '账单已部分收款，可继续登记剩余应收金额。',
  WRITTEN_OFF: '账单已核销，不再计入常规待收；发生追缴时仍可登记收款。',
  UNVERIFIED: '期初金额尚未核实，完成核实前不能登记收款。',
  REFUND_PENDING: '账单存在待退付金额，请使用下方退付功能，不能继续收款。',
  VOID: '账单已作废，仅保留费用、流水和变更历史供查看。',
};

/** 账单详情内容，供路由页面与弹层复用。 */
export default function BillDetailContent({
  billId,
  presentation,
}: {
  billId: string;
  presentation: 'page' | 'popup';
}) {
  const { leases, refresh } = useRentalData();
  const billQuery = useBillsControllerGetById(billId);
  const bill = billQuery.data?.status === 200 ? billQuery.data.data : undefined;
  const lease = leases.find((item) => item.id === bill?.leaseId);

  if (!bill)
    return (
      <>
        <ListState
          loading={billQuery.isLoading}
          error={billQuery.error}
          onRetry={() => void billQuery.refetch()}
        />
        {!billQuery.isLoading && !billQuery.isError && (
          <p className="empty-note">未找到该账单</p>
        )}
      </>
    );

  const remaining = outstanding(bill);
  const changed = () => {
    void billQuery.refetch();
    void refresh();
  };
  return (
    <>
      <section
        className={`invoice-hero ${billStatus(bill) === '逾期' ? 'invoice-overdue' : ''}`}
      >
        <Status>{billStatus(bill)}</Status>
        <span>{period(bill.billingDate)}账单</span>
        <strong>
          {money(bill.status === 'PAID' ? bill.totalAmount : remaining)}
        </strong>
        <p>
          {bill.status === 'PAID' ? '已完成收款' : `${date(bill.dueDate)} 到期`}
        </p>
      </section>
      {statusNotices[bill.status] && (
        <NoticeBar color="info" content={statusNotices[bill.status]} />
      )}
      <BillPaymentAction
        bill={bill}
        presentation={presentation}
        onSaved={changed}
      />
      <section className="invoice-info">
        <h3>
          {lease
            ? `${lease.tenant.name} · ${lease.room.apartment.name} ${lease.room.roomNo}`
            : (bill.name ?? bill.ref)}
        </h3>
        <div>
          <span>账单编号</span>
          <b>{bill.ref}</b>
        </div>
        <div>
          <span>出账日期</span>
          <b>{date(bill.billingDate)}</b>
        </div>
        <div>
          <span>应收合计</span>
          <b>{money(bill.confirmedAmount)}</b>
        </div>
        <div>
          <span>已收金额</span>
          <b>{money(bill.paidAmount)}</b>
        </div>
      </section>
      <section className="fee-section">
        <SectionTitle title="费用明细" />
        {bill.items.map((item) => (
          <div key={item.id}>
            <span>{item.name}</span>
            <b>{money(item.amount)}</b>
          </div>
        ))}
        <div className="fee-total">
          <span>待收合计</span>
          <b>{money(remaining)}</b>
        </div>
      </section>
      <section className="fee-section">
        <SectionTitle title="收款与退付流水" />
        {bill.payments.length ? (
          bill.payments.map((payment) => (
            <div key={payment.id}>
              <span>
                {date(payment.paidAt)} · {payment.method}
                {payment.reversedAt
                  ? ' · 已撤销'
                  : payment.reversalOfId
                    ? ' · 撤销流水'
                    : ''}
              </span>
              <b>{money(payment.amount)}</b>
            </div>
          ))
        ) : (
          <p>暂无流水</p>
        )}
      </section>
      <BillActions bill={bill} onChanged={changed} />
      <BillHistory billId={bill.id} />
      <p className="safe-note">
        收款后按账期自动分摊销账，所有流水均保留业务记录。
      </p>
    </>
  );
}
