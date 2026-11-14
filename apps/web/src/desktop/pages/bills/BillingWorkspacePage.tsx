import { Tabs } from 'antd';
import { useSearchParams } from 'react-router-dom';
import BillListPage from './BillListPage';
import MeterReadingTasksPage from '../meter-readings/MeterReadingTasksPage';

/** 将抄表和收款收在同一日常收租入口。 */
export default function BillingWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeKey =
    searchParams.get('view') === 'readings' ? 'readings' : 'bills';

  const changeView = (key: string) => {
    const next = new URLSearchParams(searchParams);
    if (key === 'bills') next.delete('view');
    else next.set('view', key);
    setSearchParams(next, { replace: true });
  };

  return (
    <Tabs
      activeKey={activeKey}
      onChange={changeView}
      destroyOnHidden
      items={[
        { key: 'bills', label: '账单收款', children: <BillListPage /> },
        {
          key: 'readings',
          label: '抄表',
          children: <MeterReadingTasksPage embedded />,
        },
      ]}
    />
  );
}
