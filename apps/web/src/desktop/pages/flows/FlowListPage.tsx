import { useSearchParams } from 'react-router-dom';
import { Tabs } from 'antd';
import { PageCard, PageHeader } from '../../components';
import DisbursementFlowsTab from './DisbursementFlowsTab';
import PaymentFlowsTab from './PaymentFlowsTab';

/** 收支流水页：收款记录与付款记录合并展示，Tabs 切换方向，各自筛选、分页与冲正。 */
export default function FlowListPage() {
  const [params, setParams] = useSearchParams();
  const tab =
    params.get('tab') === 'disbursements' ? 'disbursements' : 'payments';
  return (
    <>
      <PageHeader
        title="收支流水"
        sub="全部收款与付款流水，可按方向切换查看，分别按收付方式与时间段筛选核对金额。"
      />
      <PageCard>
        <Tabs
          activeKey={tab}
          onChange={(key) => {
            const next = new URLSearchParams(params);
            if (key === 'payments') next.delete('tab');
            else next.set('tab', key);
            setParams(next);
          }}
          items={[
            {
              key: 'payments',
              label: '收款流水',
              children: <PaymentFlowsTab />,
            },
            {
              key: 'disbursements',
              label: '付款流水',
              children: <DisbursementFlowsTab />,
            },
          ]}
        />
      </PageCard>
    </>
  );
}
