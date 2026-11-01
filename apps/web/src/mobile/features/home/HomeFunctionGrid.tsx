import { Button, Grid } from 'antd-mobile';
import {
  AddOutline,
  BillOutline,
  FillinOutline,
  HistogramOutline,
  PieOutline,
  ReceivePaymentOutline,
  ShopbagOutline,
  TeamOutline,
  UndoOutline,
  UnorderedListOutline,
  UploadOutline,
  UserOutline,
} from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { SectionTitle } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';

type FunctionEntry = {
  label: string;
  path: string;
  icon: ReactNode;
  permission?: string;
};

const primaryEntries: readonly FunctionEntry[] = [
  {
    label: '添加公寓',
    path: '/apartments/new',
    icon: <AddOutline />,
    permission: PERMISSIONS.apartmentManage,
  },
  {
    label: '我的公寓',
    path: '/apartments',
    icon: <ShopbagOutline />,
    permission: PERMISSIONS.apartmentView,
  },
  {
    label: '发起签约',
    path: '/leases/new',
    icon: <FillinOutline />,
    permission: PERMISSIONS.leaseManage,
  },
  {
    label: '合同管理',
    path: '/leases',
    icon: <BillOutline />,
    permission: PERMISSIONS.leaseView,
  },
  {
    label: '账单',
    path: '/bills',
    icon: <ReceivePaymentOutline />,
    permission: PERMISSIONS.billView,
  },
  {
    label: '水电抄表',
    path: '/meter-readings',
    icon: <FillinOutline />,
    permission: PERMISSIONS.billView,
  },
  {
    label: '房间状态概览',
    path: 'rooms',
    icon: <UnorderedListOutline />,
    permission: PERMISSIONS.apartmentView,
  },
  { label: '员工管理', path: '/team', icon: <TeamOutline /> },
];

const managementEntries: readonly FunctionEntry[] = [
  { label: '租客与房东', path: '/contacts', icon: <UserOutline /> },
  {
    label: '拿房合同',
    path: '/master-leases',
    icon: <ShopbagOutline />,
    permission: PERMISSIONS.masterLeaseView,
  },
  {
    label: '维修保洁',
    path: '/work-orders',
    icon: <FillinOutline />,
    permission: PERMISSIONS.workOrderView,
  },
  {
    label: '退租结算',
    path: '/checkouts',
    icon: <UndoOutline />,
    permission: PERMISSIONS.leaseView,
  },
  {
    label: '经营报表',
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
  {
    label: '数据迁入',
    path: '/imports',
    icon: <UploadOutline />,
    permission: PERMISSIONS.importManage,
  },
];

/** 按角色展示快捷功能；房间入口自动指向当前第一处公寓。 */
export function HomeFunctionGrid() {
  const navigate = useNavigate();
  const can = usePermission();
  const { apartments } = useRentalData();
  const resolvePath = (path: string) =>
    path === 'rooms'
      ? apartments[0]
        ? `/apartments/${apartments[0].id}/rooms`
        : '/apartments'
      : path;
  const groups = [
    { title: '快捷功能', entries: primaryEntries },
    { title: '更多管理', entries: managementEntries },
  ];

  return (
    <div className="home-functions" aria-label="业务功能">
      {groups.map((group) => {
        const entries = group.entries.filter(
          (entry) => !entry.permission || can(entry.permission),
        );
        if (!entries.length) return null;
        return (
          <section className="home-function-group" key={group.title}>
            <SectionTitle title={group.title} />
            <div className="home-function-panel">
              <Grid columns={4} gap={0}>
                {entries.map((entry, index) => (
                  <Grid.Item key={entry.path}>
                    <Button
                      fill="none"
                      className="home-function-entry"
                      onClick={() => void navigate(resolvePath(entry.path))}
                    >
                      <span
                        className={`home-function-icon tone-${index % 4}`}
                        aria-hidden="true"
                      >
                        {entry.icon}
                      </span>
                      <span className="home-function-label">{entry.label}</span>
                    </Button>
                  </Grid.Item>
                ))}
              </Grid>
            </div>
          </section>
        );
      })}
    </div>
  );
}
