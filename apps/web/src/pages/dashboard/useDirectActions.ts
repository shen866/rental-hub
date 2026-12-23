import {
  PayCircleOutline,
  AddOutline,
  CalendarOutline,
  SetOutline,
  HistogramOutline,
} from 'antd-mobile-icons';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { workOrderCreate } from '../../lib/navigation';

/** 工作台和跨页菜单都直接进入已有办理流程。 */
export default function useDirectActions() {
  const { user } = useAuth();
  return [
    {
      title: '待收款',
      path: '/bills?view=COLLECTIBLE',
      icon: PayCircleOutline,
      tone: 'text-status-warning',
      visible: hasPermission(user, 'bill:view'),
    },
    {
      title: '创建工单',
      path: '/work-orders/new',
      icon: SetOutline,
      tone: '[color:var(--adm-color-warning)]',
      visible: workOrderCreate.every((permission) =>
        hasPermission(user, permission),
      ),
    },
    {
      title: '创建租约',
      path: '/rooms',
      icon: AddOutline,
      tone: '[color:var(--adm-color-success)]',
      visible:
        hasPermission(user, 'lease:manage') && hasPermission(user, 'room:view'),
    },
    {
      title: '新增预订',
      path: '/bookings?action=create',
      icon: CalendarOutline,
      tone: '[color:var(--accent-purple)]',
      visible:
        hasPermission(user, 'lease:manage') &&
        hasPermission(user, 'payment:collect') &&
        hasPermission(user, 'room:view'),
    },
    {
      title: '抄表录入',
      path: '/meter-readings?action=record',
      icon: HistogramOutline,
      tone: 'text-primary',
      visible:
        hasPermission(user, 'bill:view') && hasPermission(user, 'meter:record'),
    },
  ].filter((item) => item.visible);
}
