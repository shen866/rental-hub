import ActionButton from '../../components/ActionButton';
import { RightOutline, UndoOutline } from 'antd-mobile-icons';
import { useSearchParams } from 'react-router-dom';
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
import CheckoutDetails, { type CheckoutContract } from './CheckoutDetails';

const PAGE_SIZE = 20;

/** 从当前合同查看验收历史，或展开一张验收单办理结算。 */
export default function ContractCheckouts({
  contract,
  pending = false,
}: {
  contract: CheckoutContract;
  pending?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('checkout');
  const list = useCardList(
    checkoutsControllerList,
    getCheckoutsControllerListQueryKey,
    { ...contract, pageSize: PAGE_SIZE },
    { query: { enabled: !selectedId } },
  );
  const checkouts = list.data?.data.items ?? [];

  const selectCheckout = (checkoutId?: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (checkoutId) next.set('checkout', checkoutId);
        else next.delete('checkout');
        return next;
      },
      { replace: true },
    );
  };

  if (selectedId) {
    return (
      <div className={layoutStyles.listContent}>
        <Section
          title="退房结算"
          extra={
            <ActionButton
              icon={<UndoOutline />}
              size="small"
              fill="none"
              onClick={() => selectCheckout()}
            >
              返回退房记录
            </ActionButton>
          }
        >
          {null}
        </Section>
        <CheckoutDetails key={selectedId} id={selectedId} contract={contract} />
      </div>
    );
  }

  if (list.isSuccess && !checkouts.length && !pending) return null;

  return (
    <Section title={pending ? '退租进度' : '退房记录'}>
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
              onClick={() => selectCheckout(checkout.id)}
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
