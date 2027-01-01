import type { LeasePanel } from '../../leases/leasePanels';
import { taskTitles } from '../../leases/prospect/prospectViews';

export const roomTitles = {
  ...taskTitles,

  repair: '报修',
  orders: '处理工单',
  meterReading: '水电抄表',
  days: '逐日房态',
  records: '租住与办理记录',
  analysis: '房间经营分析',
};
export type RoomView = Exclude<keyof typeof roomTitles, 'viewingRoom'>;
export type RoomNavigation = {
  go: (name: RoomView) => void;
  openLease: (id: string, panel?: LeasePanel) => void;
  openRecords: (month?: string) => void;
};
export type RoomTask =
  | { kind: 'view'; view: RoomView }
  | { kind: 'lease'; leaseId: string; panel?: LeasePanel; previous: RoomTask }
  | { kind: 'meterHistory'; month: string };

export const bookingProgress = {
  steps: [
    { id: 'booking', label: '预订信息' },
    { id: 'review', label: '核对预订' },
  ],
  current: 0,
};
