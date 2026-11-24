import ActionButton from '../components/ActionButton';
import { AddOutline, HistogramOutline } from 'antd-mobile-icons';
import useCardList from '../hooks/useCardList';
import CardListLoader from '../components/CardListLoader';
import { Toast } from 'antd-mobile';
import { SearchBar } from '../components/FieldControls';
import { useNavigate } from 'react-router-dom';
import ModuleHeader from '../components/ModuleHeader';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import { useState } from 'react';
import {
  investmentsControllerList,
  getInvestmentsControllerListQueryKey,
  useInvestmentsControllerRemove,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import InvestmentCard from './apartments/InvestmentCard';
import { getErrorMessage } from '../lib/format';
import InvestmentComparePopup from './investments/InvestmentComparePopup';
import layoutStyles from '../styles/layout.module.css';
import metricStyles from '../styles/metric.module.css';
/** 展示并维护投资测算方案。 */
export default function InvestmentsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'investment:view');
  const canManage = hasPermission(user, 'investment:manage');
  const [compareVisible, setCompareVisible] = useState(false);
  const [keyword, setKeyword] = useState('');
  const query = useCardList(
    investmentsControllerList,
    getInvestmentsControllerListQueryKey,
    { keyword: keyword || undefined, pageSize: 20 },
    { query: { enabled: canView } },
  );
  const scenarios = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const onError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  const remove = useInvestmentsControllerRemove({
    mutation: {
      onSuccess: () => void query.refetch(),
      onError,
    },
  });
  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="property"
        right={
          canManage && (
            <ActionButton
              icon={<AddOutline />}
              size="small"
              color="primary"
              onClick={() => void navigate('/investments/new')}
            >
              新建方案
            </ActionButton>
          )
        }
      />
      {canView ? (
        <>
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={layoutStyles.listSearch}
              placeholder="搜索方案名称"
              value={keyword}
              onChange={setKeyword}
            />
            {scenarios.length > 1 && (
              <ActionButton
                icon={<HistogramOutline />}
                fill="outline"
                size="small"
                onClick={() => setCompareVisible(true)}
              >
                方案对比
              </ActionButton>
            )}
            <span className={metricStyles.metricLabel}>共 {total} 个方案</span>
          </div>
          <AsyncContent
            loading={query.isLoading}
            error={query.isFetchNextPageError ? null : query.error}
            empty={!scenarios.length}
            onRetry={() => void query.refetch()}
          >
            <div className={layoutStyles.entityList}>
              {scenarios.map((item) => (
                <InvestmentCard
                  key={item.id}
                  scenario={item}
                  canManage={canManage}
                  onOpen={() => void navigate(`/investments/${item.id}`)}
                  onEdit={() => void navigate(`/investments/${item.id}/edit`)}
                  onDelete={() => remove.mutate({ id: item.id })}
                />
              ))}
            </div>
          </AsyncContent>
          <CardListLoader query={query} />
        </>
      ) : (
        <p className={layoutStyles.emptyHint}>
          当前账号没有查看测算方案的权限。
        </p>
      )}
      <InvestmentComparePopup
        scenarios={scenarios}
        visible={compareVisible}
        onClose={() => setCompareVisible(false)}
      />
    </div>
  );
}
