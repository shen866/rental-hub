import {
  FileOutline,
  CalendarOutline,
  SetOutline,
  HistogramOutline,
} from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { workOrderCreate } from '../../lib/navigation';
import cardStyles from '../../styles/card.module.css';
import dashboardActionsStyles from './DashboardActions.module.css';

/** 按办理权限直接进入各业务表单。 */
export default function DashboardActions() {
  const { user } = useAuth();
  const visibleShortcuts = [
    {
      title: '创建工单',
      path: '/work-orders/new',
      icon: <SetOutline />,
      tone: dashboardActionsStyles.workOrder,
      visible: workOrderCreate.every((permission) =>
        hasPermission(user, permission),
      ),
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
      path: '/meter-readings/new',
      icon: <HistogramOutline />,
      tone: dashboardActionsStyles.reading,
      visible:
        hasPermission(user, 'bill:view') && hasPermission(user, 'meter:record'),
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
          >
            <span
              aria-hidden="true"
              className={`${dashboardActionsStyles.icon} ${item.tone}`}
            >
              {item.icon}
            </span>
            <span>{item.title}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
