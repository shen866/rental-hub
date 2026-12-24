import { useState } from 'react';
import { TaskDrawer } from '../../../components/business';
import LeaseDetails from '../../leases/LeaseDetails';
import { useLeasePanels } from '../../leases/useLeasePanels';
import type { RoomPageProps, RoomTask } from './roomViews';

/** 关联租约独立维护办理栈，退出详情后返回原房间页面。 */
export function RoomLease({
  room,
  today,
  task,
  back,
  close,
  data,
}: RoomPageProps & { task: RoomTask }) {
  const [contract, selectLease] = useState(task.leaseId);
  const {
    panel,
    setPanel,
    back: backPanel,
    checkoutBack,
    labels,
  } = useLeasePanels(
    task.panel && task.panel !== '租约详情' ? [task.panel] : [],
  );
  function returnFromLease() {
    if (panel !== '租约详情') return backPanel();
    back();
    if (data.lease.isEnabled) void data.lease.refetch();
  }
  function openRelated(id: string) {
    selectLease(id);
    setPanel('租约详情');
  }
  return (
    <TaskDrawer
      title={panel}
      grouped={['租约详情', '临时收费', '退房结算', '结算详情'].includes(panel)}
      progress={labels ? { steps: labels, current: 0 } : undefined}
      onClose={close}
      onBack={returnFromLease}
    >
      <LeaseDetails
        removed={close}
        key={contract}
        row={{ id: contract, apartmentId: room.apartmentId }}
        panel={panel}
        checkoutBack={checkoutBack}
        back={backPanel}
        setPanel={setPanel}
        openRelated={openRelated}
        today={today}
      />
    </TaskDrawer>
  );
}
