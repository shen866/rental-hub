import { useParams, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { useRoomsControllerGetById } from '@rental-hub/api-client';
import { NavBar } from 'antd-mobile';
import { useAuth } from '../../../../../auth/AuthContext';
import { hasPermission } from '../../../../../lib/permissions';
import AsyncContent from '../../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../../hooks/usePageBack';
import LeaseCreateForm from './LeaseCreateForm';

/** 从指定房间进入完整签约流程，并保留选房时输入的租期。 */
export default function LeaseCreatePage() {
  const goBack = usePageBack();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [initialDates] = useState(() => ({
    initialStartDate: params.get('availableFrom') || undefined,
    initialEndDate: params.get('availableTo') || undefined,
  }));
  const canCreate =
    hasPermission(user, 'room:view') && hasPermission(user, 'lease:manage');
  const query = useRoomsControllerGetById(id, {
    query: { enabled: canCreate },
  });
  const room = query.data?.data;
  // 表单首次挂载时读取最新的公寓费率，后台刷新期间保留已输入的合同。
  const loadingRoom = query.isFetching && !query.isFetchedAfterMount;

  return (
    <div className="flex flex-col gap-(--section-gap) w-full [&>:not(header)]:w-full [&>:not(header)]:max-w-205 [&>:not(header)]:mx-auto">
      {room && !loadingRoom && canCreate ? (
        <LeaseCreateForm key={room.id} room={room} {...initialDates} />
      ) : (
        <>
          <header className="page-header">
            <NavBar
              className="[--height:var(--page-header-nav-height)]"
              onBack={() => goBack('/rooms')}
            >
              <h1>创建租约</h1>
            </NavBar>
          </header>
          <AsyncContent
            loading={query.isLoading || loadingRoom}
            error={query.error}
            empty
            emptyDescription="房间不存在或当前账号没有创建租约的权限。"
            onRetry={() => void query.refetch()}
          >
            {null}
          </AsyncContent>
        </>
      )}
    </div>
  );
}
