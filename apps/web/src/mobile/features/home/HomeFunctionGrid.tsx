import { Button, Grid } from 'antd-mobile';
import {
  FillinOutline,
  HistogramOutline,
  PieOutline,
  ReceivePaymentOutline,
  ShopbagOutline,
  TeamOutline,
  UndoOutline,
  UploadOutline,
  UserOutline,
} from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { SectionTitle } from '../../components/UI';

type FunctionEntry = {
  label: string;
  path: string;
  icon: ReactNode;
  permission?: string;
};
type FunctionGroup = { title: string; entries: readonly FunctionEntry[] };

const functionGroups: readonly FunctionGroup[] = [
  {
    title: '租赁运营',
    entries: [
      { label: '租客与房东', path: '/contacts', icon: <UserOutline /> },
      {
        label: '拿房合同',
        path: '/master-leases',
        icon: <ShopbagOutline />,
        permission: PERMISSIONS.masterLeaseView,
      },
      {
        label: '抄表',
        path: '/meter-readings',
        icon: <FillinOutline />,
        permission: PERMISSIONS.billView,
      },
      {
        label: '退租',
        path: '/checkouts',
        icon: <UndoOutline />,
        permission: PERMISSIONS.leaseView,
      },
    ],
  },
  {
    title: '财务与资产',
    entries: [
      {
        label: '账单',
        path: '/bills',
        icon: <ReceivePaymentOutline />,
        permission: PERMISSIONS.billView,
      },
      {
        label: '经营账本',
        path: '/finance',
        icon: <HistogramOutline />,
        permission: PERMISSIONS.ledgerView,
      },
      {
        label: '应付与支出',
        path: '/expenses',
        icon: <ReceivePaymentOutline />,
        permission: PERMISSIONS.expenseView,
      },
      {
        label: '押金与费用',
        path: '/settings',
        icon: <ReceivePaymentOutline />,
        permission: PERMISSIONS.depositView,
      },
      {
        label: '投资测算',
        path: '/investments',
        icon: <PieOutline />,
        permission: PERMISSIONS.investmentView,
      },
    ],
  },
  {
    title: '组织与数据',
    entries: [
      {
        label: '数据迁入',
        path: '/imports',
        icon: <UploadOutline />,
        permission: PERMISSIONS.importManage,
      },
      { label: '团队权限', path: '/team', icon: <TeamOutline /> },
    ],
  },
] as const;

/** 按当前角色展示可进入的业务功能，路由守卫仍执行最终前端检查。 */
export function HomeFunctionGrid() {
  const navigate = useNavigate();
  const can = usePermission();
  return (
    <div className="home-functions" aria-label="全部功能">
      {functionGroups.map((group) => {
        const entries = group.entries.filter(
          (entry) => !entry.permission || can(entry.permission),
        );
        if (!entries.length) return null;
        return (
          <section className="home-function-group" key={group.title}>
            <SectionTitle title={group.title} />
            <Grid columns={3} gap={12}>
              {entries.map((entry) => (
                <Grid.Item key={entry.path}>
                  <Button
                    fill="none"
                    className="home-function-entry"
                    onClick={() => void navigate(entry.path)}
                  >
                    <span className="home-function-icon" aria-hidden="true">
                      {entry.icon}
                    </span>
                    <span className="home-function-label">{entry.label}</span>
                  </Button>
                </Grid.Item>
              ))}
            </Grid>
          </section>
        );
      })}
    </div>
  );
}
