import { UnorderedListOutline } from 'antd-mobile-icons';
import { Button, Card, InfiniteScroll, List } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
} from '@rental-hub/api-client';
import GenerateBillsButton from '../bills/GenerateBillsButton';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import AsyncContent from '../../components/AsyncContent';
import useCardList from '../../hooks/useCardList';
import LeaseReadingHistoryPopup from './LeaseReadingHistoryPopup';
import LeaseBillCard from './LeaseBillCard';
import cardStyles from '../../styles/card.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';

/** 按租约滚动加载所有账单，点击查看明细、收款核销与变更历史。 */
export default function LeaseBillsTab({ leaseId }: { leaseId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [historyVisible, setHistoryVisible] = useState(false);
  const billsQuery = useCardList(
    billsControllerList,
    getBillsControllerListQueryKey,
    { leaseId, pageSize: 20 },
  );
  const bills = billsQuery.data?.data.items ?? [];
  return (
    <div className={layoutStyles.page}>
      {hasPermission(user, 'bill:manage') && (
        <GenerateBillsButton leaseId={leaseId} />
      )}
      <Card
        className={cardStyles.card}
        headerClassName={cardStyles.sectionHeading}
        title={<h2>抄表记录</h2>}
      >
        <p className={layoutStyles.emptyHint}>
          查看该租约的历史水电读数与更正信息。
        </p>
        <Button
          size="middle"
          block
          fill="outline"
          onClick={() => setHistoryVisible(true)}
        >
          <UnorderedListOutline aria-hidden="true" />
          查看该租约抄表记录
        </Button>
      </Card>
      <section>
        <div className={layoutStyles.detailListHeading}>
          <h2>租约账单</h2>
          <span className={metricStyles.metricLabel}>
            {billsQuery.data?.data.total ?? 0} 张
          </span>
        </div>
        <AsyncContent
          loading={billsQuery.isLoading}
          error={billsQuery.isFetchNextPageError ? null : billsQuery.error}
          empty={!bills.length}
          onRetry={() => void billsQuery.refetch()}
        >
          <List>
            {bills.map((bill) => (
              <LeaseBillCard
                key={bill.id}
                bill={bill}
                onClick={() => void navigate(`/bills/${bill.id}`)}
              />
            ))}
          </List>
        </AsyncContent>
        {!!billsQuery.data?.data.items.length && (
          <InfiniteScroll
            key={billsQuery.listKey}
            hasMore={billsQuery.hasNextPage}
            loadMore={billsQuery.loadMore}
          />
        )}
      </section>
      {historyVisible && (
        <LeaseReadingHistoryPopup
          leaseId={leaseId}
          onClose={() => setHistoryVisible(false)}
        />
      )}
    </div>
  );
}
