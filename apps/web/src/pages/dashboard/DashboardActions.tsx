import { Button } from 'antd-mobile';
import {
  TeamOutline,
  CollectMoneyOutline,
  ReceiptOutline,
} from 'antd-mobile-icons';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import { useQueryClient } from '@tanstack/react-query';
import usePopupTarget from '../../hooks/usePopupTarget';
import IncidentalLeasePicker from './IncidentalLeasePicker';
import ManualExpensePopup from '../expenses/ManualExpensePopup';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import useDirectActions from './useDirectActions';
import styles from './Dashboard.module.css';

/** 按办理权限直接进入各业务表单。 */
export default function DashboardActions() {
  const navigate = useBusinessNavigate();
  const [params] = useSearchParams();
  const { user, apartment } = useAuth();
  const queryClient = useQueryClient();
  const [registeringExpense, setRegisteringExpense] = useState(
    () => params.get('action') === 'register-expense',
  );
  const [choosingLease, setChoosingLease] = useState(false);
  const canCollectIncidental = [
    'lease:view',
    'bill:view',
    'bill:manage',
    'payment:collect',
  ].every((permission) => hasPermission(user, permission));
  const [showLeasePicker, leaseTransition] = usePopupTarget(
    canCollectIncidental && choosingLease,
  );
  const canRegisterExpense =
    hasPermission(user, 'expense:manage') &&
    hasPermission(user, 'apartment:view');
  const [showExpense, expenseTransition] = usePopupTarget(
    canRegisterExpense && registeringExpense,
  );
  const direct = useDirectActions();
  const visibleShortcuts = [
    ...direct.map(({ title, path, icon: Icon, tone }) => ({
      title,
      icon: <Icon />,
      tone,
      visible: true,
      onClick: () => void navigate(path),
    })),
    {
      title: '临时收费',
      onClick: () => setChoosingLease(true),
      icon: <CollectMoneyOutline />,
      tone: 'text-primary',
      visible: canCollectIncidental,
    },
    {
      title: '登记支出',
      onClick: () => setRegisteringExpense(true),
      icon: <ReceiptOutline />,
      tone: '[color:var(--adm-color-success)]',
      visible: canRegisterExpense,
    },
    {
      title: '成员管理',
      onClick: () => void navigate('/settings/team'),
      icon: <TeamOutline />,
      tone: 'text-primary',
      visible:
        apartment && (apartment.isOwner || hasPermission(user, 'user:manage')),
    },
  ].filter((item) => item.visible);
  function closeExpense() {
    setRegisteringExpense(false);
  }

  if (!visibleShortcuts.length) return null;
  return (
    <section
      className="card-frame p-3 bg-surface"
      aria-labelledby="dashboard-shortcuts-heading"
    >
      <div className="section-heading px-1 mb-2">
        <h2 id="dashboard-shortcuts-heading">快捷办理</h2>
      </div>
      <div className={styles.launcher}>
        {visibleShortcuts.map((item) => (
          <Button
            size="small"
            fill="none"
            className="touch-action-button [--adm-button-border-radius:var(--radius-card)] min-w-0 px-1 py-2 [&:is(:focus-visible,:hover)]:bg-surface-info"
            onClick={item.onClick}
            key={item.title}
          >
            <span
              className="flex flex-col items-center gap-1 text-ui-secondary leading-ui-body text-center
              @min-[26rem]:flex-row @min-[26rem]:justify-center @min-[26rem]:gap-2"
            >
              <span
                aria-hidden="true"
                className={`grid place-items-center w-8.5 h-8.5 rounded-[10px] [background:color-mix(in_srgb,currentColor_12%,transparent)] text-[22px] ${item.tone}`}
              >
                {item.icon}
              </span>
              <span>{item.title}</span>
            </span>
          </Button>
        ))}
      </div>
      {canCollectIncidental && showLeasePicker && (
        <IncidentalLeasePicker
          {...leaseTransition}
          onClose={() => setChoosingLease(false)}
        />
      )}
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
