import usePageState from '../../../hooks/usePageState';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useApartmentsControllerGetById } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentWorkbench from './overview/ApartmentWorkbench';
import ApartmentExpenses from './expenses/ApartmentExpenses';

const workbenchTab = { key: 'workbench', title: '概览' };
const expensesTab = { key: 'expenses', title: '费用记录' };

/** 公寓详情按合同生效、到期和终止阶段组合信息。 */
export default function ApartmentDetailPage() {
  const { scopeId } = useParams();
  const id = scopeId ?? '';
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const [editing, setEditing] = useState(false);
  const [requestedTab, setRequestedTab] = usePageState(
    'requestedTab',
    () => searchParams.get('tab') ?? workbenchTab.key,
  );
  const [initialOverviewSection] = useState<
    'contracts' | 'landlords' | undefined
  >(() => {
    const section = searchParams.get('section') ?? searchParams.get('tab');
    return section === 'contracts' || section === 'landlords'
      ? section
      : undefined;
  });
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([requestedTab]));

  const canView = hasPermission(user, 'apartment:view');

  const query = useApartmentsControllerGetById(id, {
    query: { enabled: canView },
  });

  const showExpenses =
    hasPermission(user, 'expense:view') ||
    hasPermission(user, 'expense:manage');
  const tabs = [workbenchTab];
  if (showExpenses) tabs.push(expensesTab);
  const selectedTab =
    tabs.find(({ key }) => key === requestedTab) ?? workbenchTab;
  const activeTab = selectedTab.key;

  const canManage = hasPermission(user, 'apartment:manage');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const apartment = query.data?.data as
    import('@rental-hub/api-client').Apartment | undefined;
  const title = '公寓档案与拿房合同';
  const showTabs = canView && !!apartment && !query.isLoading && !query.isError;

  /** 保留已打开页签的内容和操作状态。 */
  const changeTab = (tab: string) => {
    setVisitedTabs((current) => new Set([...current, activeTab, tab]));
    setRequestedTab(tab);
  };

  return (
    <DetailPageLayout
      inShell
      title={title}
      back="/dashboard"
      tabs={
        showTabs && tabs.length > 1
          ? {
              label: `${title}页签`,
              items: tabs,
              activeKey: activeTab,
              onChange: changeTab,
            }
          : undefined
      }
    >
      {!canView ? (
        <p className="supporting-text">当前账号没有查看公寓的权限。</p>
      ) : (
        <>
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            empty={!apartment}
            onRetry={() => void query.refetch()}
          >
            {apartment && (
              <>
                <div hidden={activeTab !== 'workbench'}>
                  {(activeTab === 'workbench' ||
                    visitedTabs.has('workbench')) && (
                    <ApartmentWorkbench
                      apartment={apartment}
                      initialSection={initialOverviewSection}
                      canManage={canManage}
                      canViewLedger={canViewLedger}
                      onEdit={() => setEditing(true)}
                    />
                  )}
                </div>
                {activeTab === 'expenses' && (
                  <ApartmentExpenses key={apartment.id} apartment={apartment} />
                )}
                {canManage && (
                  <ApartmentEditPopup
                    apartment={apartment}
                    visible={editing}
                    onClose={() => setEditing(false)}
                    onSaved={() => void query.refetch()}
                  />
                )}
              </>
            )}
          </AsyncContent>
        </>
      )}
    </DetailPageLayout>
  );
}
