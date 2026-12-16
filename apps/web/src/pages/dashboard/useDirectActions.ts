import {
  FileOutline,
  PayCircleOutline,
  AddOutline,
  CalendarOutline,
  SetOutline,
  HistogramOutline,
} from 'antd-mobile-icons';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { workOrderCreate } from '../../lib/navigation';

/** 工作台和跨页菜单都直接进入已有办理流程，保留单组织模式的授权和名称。 */
export default function useDirectActions() {
  const { user, apartment } = useAuth();
  const { propertyId } = useParams();
  const filter = propertyId ? '?apartmentId=' + propertyId : '';
  return [
    {
      title: '待收款',
      path:
        (propertyId ? '/apartments/' + propertyId : '') +
        '/bills?view=COLLECTIBLE',
      icon: PayCircleOutline,
      tone: 'text-status-warning',
      visible: hasPermission(user, 'bill:view'),
    },
    {
      title: '创建工单',
      path: '/work-orders/new' + filter,
      icon: SetOutline,
      tone: '[color:var(--adm-color-warning)]',
      visible: workOrderCreate.every((permission) =>
        hasPermission(user, permission),
      ),
    },
    {
      title: '创建租约',
      path: '/rooms' + filter,
      icon: apartment ? AddOutline : FileOutline,
      tone: '[color:var(--adm-color-success)]',
      visible:
        hasPermission(user, 'lease:manage') && hasPermission(user, 'room:view'),
    },
    {
      title: propertyId ? '新增预订（全组织）' : '新增预订',
      path: '/bookings?action=create',
      icon: CalendarOutline,
      tone: '[color:var(--accent-purple)]',
      visible:
        hasPermission(user, 'lease:manage') &&
        hasPermission(user, 'payment:collect') &&
        hasPermission(user, 'room:view'),
    },
    {
      title: propertyId ? '抄表录入（全组织）' : '抄表录入',
      path: '/meter-readings/new',
      icon: HistogramOutline,
      tone: 'text-primary',
      visible:
        hasPermission(user, 'bill:view') && hasPermission(user, 'meter:record'),
    },
  ].filter((item) => item.visible);
}
