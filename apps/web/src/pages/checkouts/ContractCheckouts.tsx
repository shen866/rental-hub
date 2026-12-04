import { Card, InfiniteScroll, Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import {
  checkoutsControllerList,
  getCheckoutsControllerListQueryKey,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import useCardList from '../../hooks/useCardList';
import { formatDate } from '../../lib/format';
import { checkoutStatusLabels } from '../../lib/labels';
import cardStyles from '../../styles/card.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import recordStyles from '../../styles/record.module.css';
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
  const list = useCardList(
    checkoutsControllerList,
    getCheckoutsControllerListQueryKey,
    { ...contract, pageSize: PAGE_SIZE },
  );
  const checkouts = list.data?.data.items ?? [];

  if (list.isSuccess && !checkouts.length) return null;

  return (
    <Card
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>退房记录</h2>}
    >
      <AsyncContent
        loading={list.isLoading}
        error={list.isFetchNextPageError ? null : list.error}
        empty={!checkouts.length}
        emptyDescription="暂无退房验收单。"
        onRetry={() => void list.refetch()}
      >
        <div className={recordStyles.recordList}>
          {checkouts.map((checkout) => (
            <Link
              className={cardStyles.cardLink}
              key={checkout.id}
              aria-label={`查看 ${formatDate(checkout.terminateDate)} 退房验收单`}
              to={`/checkouts/${checkout.id}`}
            >
              <Card>
                <div className={recordStyles.recordRowMain}>
                  <div>
                    <div className={recordStyles.recordRowTitle}>
                      {checkout.status === 'INSPECTED'
                        ? '退房验收'
                        : '退房结算'}
                    </div>
                    <div className={recordStyles.recordRowDescription}>
                      {formatDate(checkout.terminateDate)}
                    </div>
                  </div>
                  <div className={layoutStyles.inlineActions}>
                    <Tag
                      className={statusStyles.statusTag}
                      color={mobileStatusColor(checkout.status)}
                      fill="outline"
                    >
                      {checkoutStatusLabels[checkout.status] ?? checkout.status}
                    </Tag>
                    <RightOutline aria-hidden="true" />
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
        {list.hasNextPage && !!list.data?.data.items.length && (
          <InfiniteScroll
            key={list.listKey}
            hasMore={list.hasNextPage}
            loadMore={list.loadMore}
          />
        )}
      </AsyncContent>
    </Card>
  );
}
