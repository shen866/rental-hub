import { Link, useSearchParams } from 'react-router-dom';
import {
  checkoutsControllerList,
  getCheckoutsControllerListQueryKey,
  CheckoutsControllerListStatus,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import ModuleHeader from '../../components/ModuleHeader';
import Section from '../../components/Section';
import StatusFilter from '../../components/StatusFilter';
import useCardList from '../../hooks/useCardList';
import { formatDate, formatMoney } from '../../lib/format';
import { checkoutStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import styles from '../../styles/layout.module.css';

/** 按验收状态查找跨合同的退房记录。 */
export default function CheckoutsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = Object.values(CheckoutsControllerListStatus).find(
    (value) => value === params.get('status'),
  );
  const canView =
    hasPermission(user, 'lease:view') ||
    hasPermission(user, 'master_lease:view');
  const list = useCardList(
    checkoutsControllerList,
    getCheckoutsControllerListQueryKey,
    { status, pageSize: 30 },
    { query: { enabled: canView } },
  );
  const rows = list.data?.data.items ?? [];
  return (
    <div className={styles.page}>
      <ModuleHeader module="rental" />
      {canView ? (
        <>
          <div className={styles.listFilters}>
            <StatusFilter
              value={status ?? ''}
              options={[
                { value: '', label: '全部状态' },
                ...Object.entries(checkoutStatusLabels).map(
                  ([value, label]) => ({ value, label }),
                ),
              ]}
              onChange={(value) => setParams(value ? { status: value } : {})}
            />
          </div>
          <AsyncContent
            loading={list.isLoading}
            error={list.isFetchNextPageError ? null : list.error}
            empty={!rows.length}
            onRetry={() => void list.refetch()}
          >
            <div className={styles.entityList}>
              {rows.map((row) => (
                <Section
                  key={row.id}
                  title={
                    <Link to={`/checkouts/${row.id}`}>
                      {row.lease
                        ? [
                            row.lease.room?.apartment?.name,
                            row.lease.room?.roomNo,
                            row.lease.tenant?.name,
                          ]
                            .filter(Boolean)
                            .join(' · ') || '租客退租'
                        : (row.masterLease?.apartment?.name ?? '房东退房')}
                    </Link>
                  }
                >
                  <p>
                    {formatDate(row.terminateDate)} ·{' '}
                    {checkoutStatusLabels[row.status]}
                  </p>
                  {row.settlement && (
                    <p>
                      结算净额 {formatMoney(row.settlement.settlementNetAmount)}
                    </p>
                  )}
                </Section>
              ))}
            </div>
          </AsyncContent>
          <CardListLoader query={list} />
        </>
      ) : (
        <p>当前账号没有查看退房记录的权限。</p>
      )}
    </div>
  );
}
