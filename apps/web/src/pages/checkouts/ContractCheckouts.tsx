import { Card, InfiniteScroll, Tag } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import {
  checkoutsControllerList,
  getCheckoutsControllerListQueryKey,
} from '@rental-hub/api-client';
import { mobileStatusColor } from '../../lib/status-color';
import ActionCard from '../../components/ActionCard';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import useCardList from '../../hooks/useCardList';
import { formatDate } from '../../lib/format';
import { checkoutStatusLabels } from '../../lib/labels';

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
    <section aria-labelledby="contract-checkouts-heading">
      <div className="section-heading">
        <h2 id="contract-checkouts-heading">退房记录</h2>
      </div>
      <Card className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card">
        <AsyncContent
          loading={list.isLoading}
          error={list.isFetchNextPageError ? null : list.error}
          empty={!checkouts.length}
          emptyDescription="暂无退房验收单。"
          onRetry={() => void list.refetch()}
        >
          <div className="flex flex-col gap-0">
            {checkouts.map((checkout) => (
              <ActionCard
                key={checkout.id}
                className="[--adm-card-padding-inline:0px]"
                aria-label={`${formatDate(checkout.terminateDate)}退房验收单的操作`}
                onView={() => void navigate(`/checkouts/${checkout.id}`)}
              >
                <div className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
                  <div>
                    <div className="text-ui-body leading-ui-body font-semibold">
                      {checkout.status === 'INSPECTED'
                        ? '退房验收'
                        : '退房结算'}
                    </div>
                    <div className="text-muted text-ui-meta leading-ui-body mt-1">
                      {formatDate(checkout.terminateDate)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Tag
                      className="status-tag"
                      color={mobileStatusColor(checkout.status)}
                      fill="outline"
                    >
                      {checkoutStatusLabels[checkout.status] ?? checkout.status}
                    </Tag>
                    <RightOutline aria-hidden="true" />
                  </div>
                </div>
              </ActionCard>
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
    </section>
  );
}
