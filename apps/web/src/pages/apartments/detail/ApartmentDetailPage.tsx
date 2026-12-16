import usePageState from '../../../hooks/usePageState';
import { confirmDeletion } from '../../../lib/confirm-deletion';
import { Toast } from 'antd-mobile';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useApartmentHome } from '../../../hooks/usePageBack';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useApartmentsControllerRemove,
} from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { getErrorMessage } from '../../../lib/format';
import ApartmentEditPopup from './ApartmentEditPopup';
import ApartmentWorkbench from './overview/ApartmentWorkbench';
import ApartmentExpenses from './expenses/ApartmentExpenses';

const workbenchTab = { key: 'workbench', title: '概览' };
const expensesTab = { key: 'expenses', title: '费用记录' };

/** 公寓详情按合同生效、到期和终止阶段组合信息。 */
export default function ApartmentDetailPage() {
  const { scopeId, propertyId } = useParams();
  const id = scopeId ?? propertyId ?? '';
  const home = useApartmentHome();
  const { user, apartment: current } = useAuth();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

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

  const remove = useApartmentsControllerRemove({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '公寓已删除' });
        await queryClient.invalidateQueries();
        home('/apartments');
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  const canDelete = !current && hasPermission(user, 'data:purge');
  const canManage = hasPermission(user, 'apartment:manage');
  const canViewLedger = hasPermission(user, 'ledger:view');
  const apartment = query.data?.data as
    import('@rental-hub/api-client').Apartment | undefined;
  const title = current
    ? '公寓档案与拿房合同'
    : (apartment?.name ?? '公寓详情');
  const showTabs = canView && !!apartment && !query.isLoading && !query.isError;

  /** 明示删除范围，确认后调用永久删除接口。 */
  const deleteApartment = async () => {
    if (!apartment || remove.isPending) return;
    if (
      await confirmDeletion(
        `永久删除「${apartment.name}」？`,
        '该公寓的房间、拿房合同、租约、账单、收付款、工单、退出记录，以及由这些租约续租或换房生成的后续租约将一起删除，无法恢复。',
      )
    )
      remove.mutate({ id });
  };
  /** 保留已打开页签的内容和操作状态。 */
  const changeTab = (tab: string) => {
    setVisitedTabs((current) => new Set([...current, activeTab, tab]));
    setRequestedTab(tab);
  };

  return (
    <DetailPageLayout
      inShell
      title={title}
      back={current ? '/dashboard' : `/apartments/${id}/dashboard`}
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
                      canDelete={canDelete}
                      canViewLedger={canViewLedger}
                      onEdit={() => setEditing(true)}
                      onDelete={() => void deleteApartment()}
                      deleting={remove.isPending}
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
