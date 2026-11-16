import LeaseReadingHistoryPopup from './LeaseReadingHistoryPopup';
import { Button } from 'antd-mobile';
import { useState } from 'react';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import Section from '../../components/Section';
import useCardList from '../../hooks/useCardList';
import LeaseBillCard from './LeaseBillCard';
import BillDetailPopup from '../bills/BillDetailPopup';

/** 按租约滚动加载所有账单，点击查看明细、收款核销与变更历史。 */
export default function LeaseBillsTab({ leaseId }: { leaseId: string }) {
  const [historyVisible, setHistoryVisible] = useState(false);
  const [billId, setBillId] = useState<string | null>(null);
  const billsQuery = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    { leaseId, pageSize: 20 },
  );
  const bills = billsQuery.data?.data.items ?? [];
  return (
    <div className="page">
      <Section
        title="租约账单"
        extra={
          <span className="metric-label">
            {billsQuery.data?.data.total ?? 0} 期
          </span>
        }
      >
        <AsyncContent
          loading={billsQuery.isLoading}
          error={billsQuery.isFetchNextPageError ? null : billsQuery.error}
          empty={!bills.length}
          onRetry={() => void billsQuery.refetch()}
        >
          <div className="entity-list">
            {bills.map((bill) => (
              <LeaseBillCard
                key={bill.id}
                bill={bill}
                onClick={() => setBillId(bill.id)}
              />
            ))}
          </div>
        </AsyncContent>
        <CardListLoader query={billsQuery} />
      </Section>
      <Section title="抄表记录">
        <p className="empty-hint">查看该租约的历史水电读数与更正信息。</p>
        <Button block fill="outline" onClick={() => setHistoryVisible(true)}>
          查看该租约抄表记录
        </Button>
      </Section>
      {historyVisible && (
        <LeaseReadingHistoryPopup
          leaseId={leaseId}
          onClose={() => setHistoryVisible(false)}
        />
      )}
      <BillDetailPopup billId={billId} onClose={() => setBillId(null)} />
    </div>
  );
}
