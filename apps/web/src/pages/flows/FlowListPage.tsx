import { Tabs } from 'antd';
import { PageCard, PageHeader } from '../../components';
import DisbursementFlowsTab from './DisbursementFlowsTab';
import PaymentFlowsTab from './PaymentFlowsTab';

/** 收支流水页：收款记录与付款记录合并展示，Tabs 切换方向，各自筛选、分页与冲正。 */
export default function FlowListPage() {
  return (
    <>
      <PageHeader title="收支流水" />
      <PageCard>
        <Tabs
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
