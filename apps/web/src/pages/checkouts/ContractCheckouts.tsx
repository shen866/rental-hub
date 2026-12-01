import { RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import {
  checkoutsControllerList,
  getCheckoutsControllerListQueryKey,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import recordStyles from '../../styles/record.module.css';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import useCardList from '../../hooks/useCardList';
import { formatDate } from '../../lib/format';
import { checkoutStatusLabels } from '../../lib/labels';
import layoutStyles from '../../styles/layout.module.css';
type CheckoutContract =
  | { leaseId: string; masterLeaseId?: never }
  | { masterLeaseId: string; leaseId?: never };

const PAGE_SIZE = 20;

/** 从当前合同查看验收历史，或展开一张验收单办理结算。 */
export default function ContractCheckouts({
  contract,
}: {
  contract: CheckoutContract;
}) {
  const navigate = useNavigate();
  const list = useCardList(
    checkoutsControllerList,
    getCheckoutsControllerListQueryKey,
    { ...contract, pageSize: PAGE_SIZE },
  );
  const checkouts = list.data?.data.items ?? [];

  if (list.isSuccess && !checkouts.length) return null;

  return (
    <Section title="退房记录">
      <AsyncContent
        loading={list.isLoading}
        error={list.isFetchNextPageError ? null : list.error}
        empty={!checkouts.length}
        emptyDescription="暂无退房验收单。"
        onRetry={() => void list.refetch()}
      >
        <div className={recordStyles.recordList}>
          {checkouts.map((checkout) => (
            <button
              type="button"
              className={recordStyles.recordRow}
              key={checkout.id}
              aria-label={`查看 ${formatDate(checkout.terminateDate)} 退房验收单`}
              onClick={() => void navigate(`/checkouts/${checkout.id}`)}
            >
              <div className={recordStyles.recordRowMain}>
                <div>
                  <div className={recordStyles.recordRowTitle}>
                    {checkout.status === 'INSPECTED' ? '退房验收' : '退房结算'}
                  </div>
                  <div className={recordStyles.recordRowDescription}>
                    {formatDate(checkout.terminateDate)}
                  </div>
                </div>
                <div className={layoutStyles.inlineActions}>
                  <StatusTag
                    status={checkout.status}
                    label={
                      checkoutStatusLabels[checkout.status] ?? checkout.status
                    }
                  />
                  <RightOutline aria-hidden="true" />
                </div>
              </div>
            </button>
          ))}
        </div>
        {list.hasNextPage && <CardListLoader query={list} />}
      </AsyncContent>
    </Section>
  );
}
