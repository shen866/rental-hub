import { ActionSheet } from 'antd-mobile';
import {
  BusinessRedirect,
  useBusinessNavigate,
} from '../../../../lib/businessRoutes';
import { useLeasesControllerList, type Room } from '@rental-hub/api-client';
import usePopupVisible from '../../../../hooks/usePopupVisible';
import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { rentalStatusOf } from '../../../rooms/room';

/** 只为选中的已出租房间读取在住租约，操作沿用房间和租约权限。 */
export default function RoomActionSheet({
  room,
  operating,
  editable,
  transition,
  onClose,
  onEdit,
}: {
  room: Room;
  operating: boolean;
  editable: boolean;
  transition: PopupTransition;
  onClose: () => void;
  onEdit: () => void;
}) {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const popupVisible = usePopupVisible(transition.visible);
  const rented = rentalStatusOf(room) !== 'UNRENTED';
  const canViewLease = rented && hasPermission(user, 'lease:view');
  const leases = useLeasesControllerList(
    { roomId: room.id, activity: 'OCCUPIED', pageSize: 1 },
    { query: { enabled: canViewLease } },
  );
  const current = leases.data?.data.items[0];
  const canSign =
    operating &&
    room.apartment?.canRent &&
    !rented &&
    room.status === 'VACANT' &&
    !room.hasOpenBooking &&
    room.maintenanceStatus !== 'MAINTENANCE' &&
    hasPermission(user, 'lease:manage');
  const actions = [
    {
      key: 'detail',
      text: '查看详情',
      onClick: () => void navigate(`/rooms/${room.id}`),
    },
    ...(editable ? [{ key: 'edit', text: '编辑房间', onClick: onEdit }] : []),
    ...(canSign
      ? [
          {
            key: 'sign',
            text: '立即签约',
            onClick: () => void navigate(`/rooms/${room.id}/lease/new`),
          },
        ]
      : []),
    ...(canViewLease && current
      ? [
          {
            key: 'lease',
            text: '查看当前租约',
            onClick: () => void navigate(`/leases/${current.id}`),
          },
        ]
      : []),
  ];
  if (transition.visible && actions.length === 1) {
    if (canViewLease && leases.isPending) return null;
    return <BusinessRedirect to={`/rooms/${room.id}`} />;
  }
  return (
    <ActionSheet
      visible={popupVisible}
      afterClose={transition.afterClose}
      extra={`房间 ${room.roomNo}`}
      actions={actions}
      cancelText="取消"
      closeOnAction
      onClose={onClose}
    />
  );
}
