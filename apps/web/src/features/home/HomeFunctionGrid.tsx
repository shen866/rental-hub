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
import { SectionTitle } from '../../components/UI';

type FunctionEntry = {
  label: string;
  path: string;
  icon: ReactNode;
};

type FunctionGroup = {
  title: string;
  entries: readonly FunctionEntry[];
};

const functionGroups: readonly FunctionGroup[] = [
  {
    title: '租赁运营',
    entries: [
      { label: '租客与房东', path: '/contacts', icon: <UserOutline /> },
      { label: '拿房合同', path: '/master-leases', icon: <ShopbagOutline /> },
      { label: '抄表', path: '/meter-readings', icon: <FillinOutline /> },
      { label: '退租', path: '/checkouts', icon: <UndoOutline /> },
    ],
  },
  {
    title: '财务与资产',
    entries: [
      { label: '账单', path: '/bills', icon: <ReceivePaymentOutline /> },
      { label: '经营账本', path: '/finance', icon: <HistogramOutline /> },
      {
        label: '押金与费用',
        path: '/settings',
        icon: <ReceivePaymentOutline />,
      },
      { label: '投资测算', path: '/investments', icon: <PieOutline /> },
    ],
  },
  {
    title: '组织与数据',
    entries: [
      { label: '数据迁入', path: '/imports', icon: <UploadOutline /> },
      { label: '团队权限', path: '/team', icon: <TeamOutline /> },
    ],
  },
] as const;

export function HomeFunctionGrid() {
  const navigate = useNavigate();

  return (
    <div className="home-functions" aria-label="全部功能">
      {functionGroups.map((group) => (
        <section className="home-function-group" key={group.title}>
          <SectionTitle title={group.title} />
          <Grid columns={3} gap={12}>
            {group.entries.map((entry) => (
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
      ))}
    </div>
  );
}
