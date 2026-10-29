import { Tabs } from 'antd-mobile';
import { useState } from 'react';
import DepositLedger from './DepositLedger';
import FeeTypeSettings from './FeeTypeSettings';
import ModuleLayout from './ModuleLayout';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

/** 集中管理押金台账与签约附加费字典。 */
export default function SettingsPage() {
  const can = usePermission();
  const [tab, setTab] = useState(
    can(PERMISSIONS.depositView) ? '押金台账' : '附加费类型',
  );
  return (
    <ModuleLayout title="费用与押金" eyebrow="DEPOSIT & FEES">
      <Tabs className="soft-tabs" activeKey={tab} onChange={setTab}>
        <Tabs.Tab title="押金台账" key="押金台账" />
        <Tabs.Tab title="附加费类型" key="附加费类型" />
      </Tabs>
      {tab === '押金台账' ? <DepositLedger /> : <FeeTypeSettings />}
    </ModuleLayout>
  );
}
