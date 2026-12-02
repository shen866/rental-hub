import { Badge } from 'antd-mobile';
import {
  FileOutline,
  CalendarOutline,
  SetOutline,
  HistogramOutline,
} from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import { useWorkOrdersControllerList } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { workOrderCreate } from '../../lib/navigation';
import cardStyles from '../../styles/card.module.css';
import dashboardActionsStyles from './DashboardActions.module.css';

/** 按权限展示快捷操作，并为工单入口显示未完成数量。 */
export default function DashboardActions() {
  const { user } = useAuth();
  const canViewWorkOrders = hasPermission(user, 'work_order:view');
  const workOrders = useWorkOrdersControllerList(
    { scope: 'OPEN', pageSize: 1 },
    {
      query: {
        enabled: canViewWorkOrders,
        select: ({ data }) => data.total,
      },
    },
  );
  const visibleShortcuts = [
    {
      title: '工单处理',
      path: '/work-orders',
      icon: <SetOutline />,
      tone: dashboardActionsStyles.workOrder,
      visible:
        canViewWorkOrders ||
        workOrderCreate.every((permission) => hasPermission(user, permission)),
      count: workOrders.data,
    },
    {
      title: '创建租约',
      path: '/rooms',
      icon: <FileOutline />,
      tone: dashboardActionsStyles.lease,
      visible:
        hasPermission(user, 'lease:manage') && hasPermission(user, 'room:view'),
    },
    {
      title: '新增预订',
      path: '/bookings?action=create',
      icon: <CalendarOutline />,
      tone: dashboardActionsStyles.booking,
      visible: hasPermission(user, 'lease:manage'),
    },
    {
      title: '水电抄表',
      path: '/meter-readings',
      icon: <HistogramOutline />,
      tone: dashboardActionsStyles.reading,
      visible: hasPermission(user, 'bill:view'),
    },
  ].filter((item) => item.visible);
  if (!visibleShortcuts.length) return null;
  return (
    <section aria-labelledby="dashboard-shortcuts-heading">
      <div className={cardStyles.sectionHeading}>
        <h2 id="dashboard-shortcuts-heading">快捷办理</h2>
      </div>
      <div className={dashboardActionsStyles.grid}>
        {visibleShortcuts.map((item) => (
          <Link
            className={dashboardActionsStyles.shortcut}
            to={item.path}
            key={item.title}
            aria-label={`${item.title}${item.count ? `，${item.count} 项待办` : ''}`}
          >
            <Badge content={item.count || null}>
              <span
                aria-hidden="true"
                className={`${dashboardActionsStyles.icon} ${item.tone}`}
              >
                {item.icon}
              </span>
            </Badge>
            <span>{item.title}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
