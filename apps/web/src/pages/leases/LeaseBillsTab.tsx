import GenerateBillsButton from '../bills/GenerateBillsButton';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ActionButton from '../../components/ActionButton';
import { UnorderedListOutline } from 'antd-mobile-icons';
import LeaseReadingHistoryPopup from './LeaseReadingHistoryPopup';
import { List } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  billsControllerList,
  getBillsControllerListQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import DetailListSection from '../../components/DetailListSection';
import Section from '../../components/Section';
import useCardList from '../../hooks/useCardList';
import LeaseBillCard from './LeaseBillCard';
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
      <Section title="抄表记录">
        <p className={layoutStyles.emptyHint}>
          查看该租约的历史水电读数与更正信息。
        </p>
        <ActionButton
          icon={<UnorderedListOutline />}
          block
          fill="outline"
          onClick={() => setHistoryVisible(true)}
        >
          查看该租约抄表记录
        </ActionButton>
      </Section>
      <DetailListSection
        title="租约账单"
        extra={
          <span className={metricStyles.metricLabel}>
            {billsQuery.data?.data.total ?? 0} 张
          </span>
        }
      >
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
        <CardListLoader query={billsQuery} />
      </DetailListSection>
      {historyVisible && (
        <LeaseReadingHistoryPopup
          leaseId={leaseId}
          onClose={() => setHistoryVisible(false)}
        />
      )}
    </div>
  );
}
