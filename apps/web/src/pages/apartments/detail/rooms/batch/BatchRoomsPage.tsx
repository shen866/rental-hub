import DetailPageLayout from '../../../../../components/DetailPageLayout/DetailPageLayout';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerGetById,
  useRoomsControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../../auth/AuthContext';
import AsyncContent from '../../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../../hooks/usePageBack';
import { hasPermission } from '../../../../../lib/permissions';
import BatchRoomsEditor from './BatchRoomsEditor';

/** 确认公寓状态并加载已有房号后才允许编辑矩阵。 */
export default function BatchRoomsPage() {
  const goBack = usePageBack();
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const cache = useQueryClient();
  const allowed = ['apartment:view', 'room:view', 'room:manage'].every((p) =>
    hasPermission(user, p),
  );
  const apartment = useApartmentsControllerGetById(id, {
    query: { enabled: allowed },
  });
  const status = (apartment.data?.data || null)?.status;
  const editable = !!status && status !== 'CLOSED';
  const rooms = useRoomsControllerList(
    { apartmentId: id, pageSize: 1000 },
    { query: { enabled: allowed && editable } },
  );
  const back = `/apartments/${id}?tab=rooms`;
  const close = () =>
    void navigate(back, { replace: true, state: { returnToParent: true } });
  return (
    <>
      {allowed && editable && rooms.isSuccess ? (
        <BatchRoomsEditor
          key={id}
          apartmentId={id}
          existingRooms={rooms.data.data.items}
          onClose={close}
          onSaved={() => void cache.invalidateQueries()}
        />
      ) : (
        <DetailPageLayout
          desktopDrawer
          title="批量添加房间"
          back={() => goBack(back)}
        >
          <AsyncContent
            loading={apartment.isLoading || rooms.isLoading}
            error={apartment.error ?? rooms.error}
            onRetry={() =>
              void (apartment.isError ? apartment.refetch() : rooms.refetch())
            }
          >
            <p>当前公寓或账号无法批量添加房间。</p>
          </AsyncContent>
        </DetailPageLayout>
      )}
    </>
  );
}
