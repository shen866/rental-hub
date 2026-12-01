import { Link } from 'react-router-dom';
import { useState } from 'react';
import {
  masterLeasesControllerList,
  getMasterLeasesControllerListQueryKey,
  MasterLeasesControllerListStatus,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import ModuleHeader from '../../components/ModuleHeader';
import Section from '../../components/Section';
import StatusFilter from '../../components/StatusFilter';
import useCardList from '../../hooks/useCardList';
import { formatDate } from '../../lib/format';
import { masterLeaseStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import styles from '../../styles/layout.module.css';

/** 按合同状态浏览所有公寓的拿房合同。 */
export default function MasterLeasesPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<MasterLeasesControllerListStatus | ''>(
    '',
  );
  const canView = hasPermission(user, 'master_lease:view');
  const list = useCardList(
    masterLeasesControllerList,
    getMasterLeasesControllerListQueryKey,
    { status: status || undefined, pageSize: 30 },
    { query: { enabled: canView } },
  );
  const rows = list.data?.data.items ?? [];
  return (
    <div className={styles.page}>
      <ModuleHeader module="property" />
      {canView ? (
        <>
          <div className={styles.listFilters}>
            <StatusFilter<typeof status>
              value={status}
              onChange={setStatus}
              options={[
                { value: '', label: '全部状态' },
                ...Object.values(MasterLeasesControllerListStatus).map(
                  (value) => ({ value, label: masterLeaseStatusLabels[value] }),
                ),
              ]}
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
                    <Link to={`/master-leases/${row.id}`}>
                      {row.apartment?.name ?? '拿房合同'} ·{' '}
                      {row.landlord?.name ?? '房东'}
                    </Link>
                  }
                >
                  <p>
                    {formatDate(row.startDate)} 至 {formatDate(row.endDate)}
                  </p>
                  <p>
                    {row.isTerminating
                      ? '清退中'
                      : masterLeaseStatusLabels[row.status]}
                  </p>
                </Section>
              ))}
            </div>
          </AsyncContent>
          <CardListLoader query={list} />
        </>
      ) : (
        <p>当前账号没有查看拿房合同的权限。</p>
      )}
    </div>
  );
}
