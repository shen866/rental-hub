import { useParams, useSearchParams } from 'react-router-dom';
import TaskLinks from '../../components/TaskLinks';
import {
  RoomsControllerListStatus,
  useApartmentsControllerGetById,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import usePageState from '../../hooks/usePageState';
import ApartmentStatistics from '../dashboard/ApartmentStatistics';
import ApartmentRooms from './detail/rooms/ApartmentRooms';

/** 公寓已在登录或切换时确定，房间直接按楼层展示，无需再次选择。 */
export default function CurrentRoomsPage() {
  const { propertyId } = useParams();
  const { apartment, user } = useAuth();
  const [params] = useSearchParams();
  const [keyword, setKeyword] = usePageState('roomNumber', '');
  const [status, setStatus] = usePageState<RoomsControllerListStatus | ''>(
    'roomStatus',
    () =>
      Object.values(RoomsControllerListStatus).find(
        (value) => value === params.get('status'),
      ) ?? '',
  );
  const apartmentId = apartment?.apartmentId ?? propertyId ?? '';
  const profile = hasPermission(user, 'apartment:view');
  const view = hasPermission(user, 'room:view');
  const query = useApartmentsControllerGetById(apartmentId, {
    query: { enabled: !!apartmentId && profile },
  });
  if (!apartmentId) return null;
  const propertyStatus = (query.data?.data || undefined)?.status;
  const mode =
    propertyStatus === 'CLOSED'
      ? 'terminated'
      : propertyStatus === 'PREPARING'
        ? 'evaluating'
        : 'operating';
  const manage = hasPermission(user, 'room:manage') && mode !== 'terminated';
  return (
    <PrimaryPageLayout
      title="房间"
      actions={
        view && (
          <ApartmentStatistics
            title="房间"
            onSelect={(value) => {
              setKeyword('');
              setStatus(value);
            }}
          />
        )
      }
    >
      <TaskLinks
        label="房间相关任务"
        items={[
          ...(view &&
          mode === 'operating' &&
          hasPermission(user, 'lease:manage')
            ? [
                {
                  path: apartment
                    ? '/rooms'
                    : '/rooms?apartmentId=' + apartmentId,
                  label: '选房签约',
                },
              ]
            : []),
          ...(hasPermission(user, 'lease:view')
            ? [
                {
                  path: apartment
                    ? '/leases'
                    : '/apartments/' + apartmentId + '/leases',
                  label: '租约',
                },
              ]
            : []),
          ...(profile
            ? [
                {
                  path: '/apartments/' + apartmentId,
                  label: '公寓档案',
                },
              ]
            : []),
        ]}
      />
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {manage && mode === 'evaluating' && (
          <p className="text-ui-meta text-muted break-all">
            筹备中 · 登记拿房合同后可出租
          </p>
        )}
        {view ? (
          <ApartmentRooms
            apartmentId={apartmentId}
            keyword={keyword}
            setKeyword={setKeyword}
            status={status}
            setStatus={setStatus}
            mode={mode}
            canManage={manage}
            onChanged={() => {
              if (profile) void query.refetch();
            }}
          />
        ) : (
          <p>当前角色没有查看房间的权限。</p>
        )}
      </AsyncContent>
    </PrimaryPageLayout>
  );
}
