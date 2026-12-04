import { Button } from 'antd-mobile';
import {
  FileOutline,
  CalendarOutline,
  SetOutline,
  HistogramOutline,
  ReceiptOutline,
} from 'antd-mobile-icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import usePopupTarget from '../../hooks/usePopupTarget';
import ManualExpensePopup from '../expenses/ManualExpensePopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { workOrderCreate } from '../../lib/navigation';
import dashboardStyles from './DashboardPage.module.css';
import cardStyles from '../../styles/card.module.css';
import shortcutStyles from '../../styles/shortcuts.module.css';

/** 按办理权限直接进入各业务表单。 */
export default function DashboardActions() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canRegisterExpense =
    hasPermission(user, 'expense:manage') &&
    hasPermission(user, 'apartment:view');
  const [showExpense, expenseTransition] = usePopupTarget(
    canRegisterExpense && params.get('action') === 'register-expense',
  );
  const visibleShortcuts = [
    {
      title: '创建工单',
      path: '/work-orders/new',
      icon: <SetOutline />,
      tone: shortcutStyles.orange,
      visible: workOrderCreate.every((permission) =>
        hasPermission(user, permission),
      ),
    },
    {
      title: '创建租约',
      path: '/rooms',
      icon: <FileOutline />,
      tone: shortcutStyles.green,
      visible:
        hasPermission(user, 'lease:manage') && hasPermission(user, 'room:view'),
    },
    {
      title: '新增预订',
      path: '/bookings?action=create',
      icon: <CalendarOutline />,
      tone: shortcutStyles.purple,
      visible:
        hasPermission(user, 'lease:manage') &&
        hasPermission(user, 'payment:collect') &&
        hasPermission(user, 'room:view'),
    },
    {
      title: '水电抄表',
      path: '/meter-readings/new',
      icon: <HistogramOutline />,
      tone: shortcutStyles.blue,
      visible:
        hasPermission(user, 'bill:view') && hasPermission(user, 'meter:record'),
    },
    {
      title: '登记支出',
      path: '/?action=register-expense',
      icon: <ReceiptOutline />,
      tone: shortcutStyles.green,
      visible: canRegisterExpense,
    },
  ].filter((item) => item.visible);
  function closeExpense() {
    const next = new URLSearchParams(params);
    next.delete('action');
    setParams(next, { replace: true });
  }

  if (!visibleShortcuts.length) return null;
  return (
    <section aria-labelledby="dashboard-shortcuts-heading">
      <div className={cardStyles.sectionHeading}>
        <h2 id="dashboard-shortcuts-heading">快捷办理</h2>
      </div>
      <div className={dashboardStyles.shortcuts}>
        {visibleShortcuts.map((item) => (
          <Button
            size="small"
            fill="none"
            className={shortcutStyles.shortcut}
            onClick={() => void navigate(item.path)}
            key={item.title}
          >
            <span className={shortcutStyles.content}>
              <span
                aria-hidden="true"
                className={`${shortcutStyles.icon} ${item.tone}`}
              >
                {item.icon}
              </span>
              <span>{item.title}</span>
            </span>
          </Button>
        ))}
      </div>
      {canRegisterExpense && showExpense && (
        <ManualExpensePopup
          {...expenseTransition}
          onClose={closeExpense}
          onSaved={async () => {
            closeExpense();
            await queryClient.invalidateQueries();
          }}
        />
      )}
    </section>
  );
}
