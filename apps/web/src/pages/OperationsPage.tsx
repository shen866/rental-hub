import { Segmented } from 'antd-mobile';
import { useLayoutEffect, useRef, type ComponentType } from 'react';
import { useLocation } from 'react-router-dom';
import usePageState, { PageStateScope } from '../hooks/usePageState';
import BillsPage from './bills/BillsPage';
import ExpensesPage from './expenses/ExpensesPage';
import FlowsPage from './flows/FlowsPage';
import DepositsPage from './deposits/DepositsPage';
import CurrentRoomsPage from './apartments/CurrentRoomsPage';
import WorkOrdersPage from './work-orders/WorkOrdersPage';
import MeterReadingsPage from './meter-readings/MeterReadingsPage';
import BookingsPage from './bookings/BookingsPage';
import LeasesPage from './leases/LeasesPage';
import CheckoutsPage from './checkouts/CheckoutsPage';
import {
  useOperationGroups,
  type OperationPath,
  type OperationProps,
} from './operationGroups';
import styles from './OperationsPage.module.css';

const pages = {
  '/bills': BillsPage,
  '/expenses': ExpensesPage,
  '/payments': FlowsPage,
  '/deposits': DepositsPage,
  '/apartments': CurrentRoomsPage,
  '/meter-readings': MeterReadingsPage,
  '/work-orders': WorkOrdersPage,
  '/bookings': BookingsPage,
  '/leases': LeasesPage,
  '/checkouts': CheckoutsPage,
} satisfies Record<OperationPath, ComponentType<OperationProps>>;

/** 旧链接只初始化对应列表。切换时卸载非活动列表，隔离筛选、弹层和查询。 */
export default function OperationsPage({ entry }: { entry: OperationPath }) {
  const { search } = useLocation();
  const groups = useOperationGroups();
  const group = groups.find((item) =>
    item.sections.some((section) => section.path === entry),
  );
  const [selected, setSelected] = usePageState<OperationPath>(
    'operation',
    entry,
  );
  const active =
    group?.sections.find((section) => section.path === selected)?.path ?? entry;
  const Page = pages[active];
  const selector = useRef<HTMLDivElement>(null);
  const offsets = useRef(new Map<string, number>());
  const changed = useRef(false);
  useLayoutEffect(() => {
    if (changed.current) {
      selector.current
        ?.querySelector<HTMLInputElement>('input:checked')
        ?.focus({ preventScroll: true });
      window.scrollTo(0, offsets.current.get(active) ?? 0);
    }
    changed.current = false;
  }, [active]);
  function select(value: string | number) {
    const next = group?.sections.find((section) => section.path === value);
    if (!next || next.path === active) return;
    offsets.current.set(active, window.scrollY);
    changed.current = true;
    setSelected(next.path);
  }
  const title = group?.title ?? '业务管理';
  const sections = group && group.sections.length > 1 && (
    <Segmented
      ref={selector}
      className={styles.sections}
      block
      aria-label={title + '业务'}
      value={active}
      options={group.sections.map(({ path, label }) => ({
        value: path,
        label,
      }))}
      onChange={select}
    />
  );
  return (
    <PageStateScope.Provider value={active}>
      <Page
        layout={{ title, sections }}
        params={new URLSearchParams(active === entry ? search : '')}
      />
    </PageStateScope.Provider>
  );
}
