import { Grid } from 'antd-mobile';
import {
  BillOutline,
  FileOutline,
  FillinOutline,
  HistogramOutline,
  PieOutline,
  ReceivePaymentOutline,
  ShopbagOutline,
  UndoOutline,
  UnorderedListOutline,
  UserOutline,
} from 'antd-mobile-icons';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { SectionTitle } from '../../components/UI';

type HomeFunctionGridProps = {
  firstUnpaidBillId?: string;
};

type FunctionEntry = {
  label: string;
  path: string;
  icon: ReactNode;
};

const functionEntries: readonly FunctionEntry[] = [
  { label: '房源', path: '/apartments', icon: <UnorderedListOutline /> },
  { label: '租客与房东', path: '/contacts', icon: <UserOutline /> },
  { label: '租约', path: '/leases', icon: <FileOutline /> },
  { label: '账单', path: '/bills', icon: <BillOutline /> },
  { label: '拿房合同', path: '/master-leases', icon: <ShopbagOutline /> },
  { label: '投资测算', path: '/investments', icon: <PieOutline /> },
  { label: '抄表', path: '/meter-readings', icon: <FillinOutline /> },
  { label: '收款', path: '/bills', icon: <ReceivePaymentOutline /> },
  { label: '退租', path: '/checkouts', icon: <UndoOutline /> },
  { label: '对账', path: '/finance', icon: <HistogramOutline /> },
];

/** 展示工作台日常经营入口，并保留收款账单的快捷跳转。 */
export function HomeFunctionGrid({ firstUnpaidBillId }: HomeFunctionGridProps) {
  const navigate = useNavigate();

  const resolvePath = (entry: FunctionEntry) =>
    entry.label === '收款' && firstUnpaidBillId
      ? `/bills/${firstUnpaidBillId}`
      : entry.path;

  return (
    <section className="home-functions" aria-label="日常功能">
      <SectionTitle title="日常功能" />
      <Grid columns={4} gap={16}>
        {functionEntries.map((entry) => (
          <Grid.Item key={entry.label}>
            <button
              type="button"
              className="home-function-entry"
              onClick={() => void navigate(resolvePath(entry))}
            >
              <span className="home-function-icon" aria-hidden="true">
                {entry.icon}
              </span>
              <span className="home-function-label">{entry.label}</span>
            </button>
          </Grid.Item>
        ))}
      </Grid>
    </section>
  );
}
