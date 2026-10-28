import { Tabs } from 'antd-mobile';
import { useState } from 'react';
import {
  useDisbursementsControllerList,
  usePaymentsControllerList,
} from '@rental-hub/api-client';
import { ListState, Metric, SectionTitle } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { date, money } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

export default function FinancePage() {
  const [tab, setTab] = useState('收款记录');
  const { overview, pending } = useRentalData();
  const payments = usePaymentsControllerList({ pageSize: 100 });
  const disbursements = useDisbursementsControllerList({ pageSize: 100 });
  const paymentItems = payments.data?.data.items ?? [];
  const disbursementItems = disbursements.data?.data.items ?? [];
  const received = paymentItems.reduce((sum, item) => sum + item.amount, 0);
  const paid = disbursementItems.reduce((sum, item) => sum + item.amount, 0);
  const paymentTotal = payments.data?.data.total ?? paymentItems.length;
  const disbursementTotal =
    disbursements.data?.data.total ?? disbursementItems.length;
  return (
    <ModuleLayout title="经营账本" eyebrow="LEDGER">
      <div className="finance-total">
        <span>已加载流水现金净额</span>
        <strong>{money(received - paid)}</strong>
        <small>
          仅汇总当前加载的收款 {paymentItems.length}/{paymentTotal} 笔、付款{' '}
          {disbursementItems.length}/{disbursementTotal} 笔，不代表全量现金流
        </small>
      </div>
      <div className="finance-metrics">
        <Metric label="已加载收款" value={money(received)} />
        <Metric label="已加载付款" value={money(paid)} />
        <Metric label="本月应收" value={money(overview?.receivable ?? 0)} />
        <Metric label="本月应付" value={money(overview?.payable ?? 0)} />
        <Metric label="本月毛利" value={money(overview?.grossProfit ?? 0)} />
        <Metric label="核销损失" value={money(overview?.writeOffLoss ?? 0)} />
        <Metric label="水电差价" value={money(overview?.utilityDiff ?? 0)} />
        <Metric
          label="空置成本"
          value={
            overview?.vacancyCost === null
              ? '历史未知'
              : money(overview?.vacancyCost ?? 0)
          }
        />
        <Metric label="当前待收" value={money(pending?.pendingAmount ?? 0)} />
      </div>
      <SectionTitle title="现金流水（每类最多加载 100 笔）" />
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={tab}
        onChange={setTab}
      >
        <Tabs.Tab title="收款记录" key="收款记录" />
        <Tabs.Tab title="付款记录" key="付款记录" />
      </Tabs>
      <section className="ledger-list">
        {tab === '收款记录' ? (
          <>
            <ListState
              loading={payments.isLoading}
              error={payments.error}
              onRetry={() => void payments.refetch()}
              empty={!paymentItems.length}
            />
            {paymentItems.map((item) => (
              <div className="ledger-row" key={item.id}>
                <div>
                  <i className="income-dot" />
                  <span>
                    {item.bill.lease.tenant.name} ·{' '}
                    {item.bill.name || item.bill.ref}
                    <small>
                      {date(item.paidAt)} · {item.method}
                    </small>
                  </span>
                </div>
                <b>+ {money(item.amount)}</b>
              </div>
            ))}
          </>
        ) : (
          <>
            <ListState
              loading={disbursements.isLoading}
              error={disbursements.error}
              onRetry={() => void disbursements.refetch()}
              empty={!disbursementItems.length}
            />
            {disbursementItems.map((item) => (
              <div className="ledger-row" key={item.id}>
                <div>
                  <i className="expense-dot" />
                  <span>
                    经营付款
                    <small>
                      {date(item.paidAt)} · {item.method}
                    </small>
                  </span>
                </div>
                <b>− {money(item.amount)}</b>
              </div>
            ))}
          </>
        )}
      </section>
    </ModuleLayout>
  );
}
