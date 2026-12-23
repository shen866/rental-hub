import type { VisitDto } from '@rental-hub/api-client';
import type { ComponentType } from 'react';
import { prospectViews } from '../../leases/prospect/prospectViews';
import type { ProspectProps } from '../../leases/prospect/prospectData';
import { RoomOverview } from '../RoomOverview';
import RoomRecords from '../RoomRecords';
import type { RoomDetailData } from '../useRoomDetails';
import { RoomAnalysis } from './RoomAnalysis';
import { RoomEdit } from './RoomEdit';
import { RoomMeterReading } from './RoomMeterReading';
import { RoomOrderList } from './RoomOrderList';
import { RoomRepair } from './RoomRepair';
import { RoomSigning } from './RoomSigning';
import { RoomTaskDrawer } from './RoomTaskDrawer';

const bookingProgress = {
  steps: [
    { id: 'booking', label: '预订信息' },
    { id: 'review', label: '核对预订' },
  ],
  current: 0,
};

export const roomViews = {
  roomDetails: {
    title: '房间详情',
    Content: RoomOverview,
    grouped: true,
    root: true,
  },
  editRoom: { title: '编辑房间', Content: RoomEdit },
  repair: { title: '报修', Content: RoomRepair },
  orders: { title: '处理工单', Content: RoomOrderList },
  meterReading: { title: '水电抄表', Content: RoomMeterReading, grouped: true },
  records: { title: '租住与办理记录', Content: RoomRecords },
  analysis: { title: '房间经营分析', Content: RoomAnalysis },
  visitDetails: { Content: prospectViews.visitDetails, title: '带看安排' },
  newVisit: { title: '安排带看', Content: prospectViews.newVisit },
  editVisit: { title: '修改带看', Content: prospectViews.editVisit },
  followUp: { title: '带看跟进', Content: prospectViews.followUp },
  newBooking: {
    title: '新增预订',
    Content: prospectViews.newBooking,
    progress: bookingProgress,
  },
  bookingDetails: { title: '预订详情', Content: prospectViews.bookingDetails },
  editBooking: { title: '修改预订', Content: prospectViews.editBooking },
  bookingHistory: { title: '办理记录', Content: prospectViews.bookingHistory },
  directSign: { title: '直接签约', Screen: RoomSigning },
  bookingSign: { title: '办理签约', Screen: RoomSigning },
};

export type RoomView = keyof typeof roomViews;
export type RoomPageProps = Omit<ProspectProps, 'go' | 'finish'> & {
  data: RoomDetailData;
  go: (name: RoomView, visit?: VisitDto) => void;
  openLease: (id: string, name?: string) => void;
  openRecords: (month?: string) => void;
  calendar: () => void;
  finish: (message: string) => Promise<void>;
  close: () => void;
  back: () => void;
};
export type RoomTask = {
  Screen: ComponentType<RoomPageProps & { task: RoomTask }>;
  Content?: ComponentType<RoomPageProps>;
  title?: string;
  root?: boolean;
  grouped?: boolean;
  progress?: typeof bookingProgress;
  visitId?: string;
  onBack?: () => void;
  month?: string;
  leaseId?: string;
  panel?: string;
};

export function roomTask(name: RoomView, visit?: VisitDto): RoomTask {
  return {
    Screen: RoomTaskDrawer,
    ...roomViews[name],
    visitId: visit?.id,
  };
}
