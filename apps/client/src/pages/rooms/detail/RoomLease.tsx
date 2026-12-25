import { useState } from 'react';
import { TaskDrawer } from '../../../components/business';
import LeaseDetails from '../../leases/LeaseDetails';
import { useLeasePanels } from '../../leases/useLeasePanels';
import { panelTitles, type LeasePanel } from '../../leases/leasePanels';

/** 关联租约独立维护办理栈，退出详情后返回原房间页面。 */
export function RoomLease({
  apartmentId,
  today,
  leaseId,
  initialPanel,
  back,
  close,
}: {
  apartmentId: string;
  today: string;
  leaseId: string;
  initialPanel?: LeasePanel;
  back: () => void;
  close: () => void;
}) {
  const [contract, selectLease] = useState(leaseId);
  const {
    panel,
    setPanel,
    back: backPanel,
    checkoutBack,
    labels,
  } = useLeasePanels(
    initialPanel && initialPanel !== 'home' ? [initialPanel] : [],
  );
  function returnFromLease() {
    if (panel !== 'home') return backPanel();
    back();
  }
  function openRelated(id: string) {
    selectLease(id);
    setPanel('home');
  }
  return (
    <TaskDrawer
      title={panelTitles[panel]}
      grouped={['home', 'incidental', 'checkout', 'settlement'].includes(panel)}
      progress={labels ? { steps: labels, current: 0 } : undefined}
      onClose={close}
      onBack={returnFromLease}
    >
      <LeaseDetails
        removed={close}
        key={contract}
        row={{ id: contract, apartmentId }}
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
