import { Button } from 'antd-mobile';
import { useApartmentsControllerGetById } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import { hasPermission } from '../../lib/permissions';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import ApartmentRooms from './detail/rooms/ApartmentRooms';

/** 公寓已在登录或切换时确定，房间直接按楼层展示，无需再次选择。 */
export default function CurrentRoomsPage() {
  const { apartment, user } = useAuth();
  const navigate = useBusinessNavigate();
  const profile = hasPermission(user, 'apartment:view');
  const view = hasPermission(user, 'room:view');
  const query = useApartmentsControllerGetById(apartment?.apartmentId ?? '', {
    query: { enabled: !!apartment && profile },
  });
  if (!apartment) return null;
  const status = (query.data?.data || undefined)?.status;
  const mode =
    status === 'CLOSED'
      ? 'terminated'
      : status === 'PREPARING'
        ? 'evaluating'
        : 'operating';
  const manage = hasPermission(user, 'room:manage') && mode !== 'terminated';
  return (
    <PrimaryPageLayout
      title="房间"
      actions={
        profile && (
          <Button
            className="shrink-0"
            size="small"
            onClick={() =>
              void navigate('/apartments/' + apartment.apartmentId)
            }
          >
            公寓档案
          </Button>
        )
      }
    >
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
            standalone
            apartmentId={apartment.apartmentId}
            mode={mode}
            canView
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
