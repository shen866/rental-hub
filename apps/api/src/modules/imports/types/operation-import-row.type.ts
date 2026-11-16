import {
  parseLegacyRoomLayout,
  type RoomCounts,
} from '../../../shared/room-layout';
import type { ImportColumnDescriptor } from './history-row.type';
import { RoomStatus } from '../../apartments/entities/room.entity';

export const ROOMS_SHEET_NAME = '出租单元';
export const OPENING_BILLS_SHEET_NAME = '期初未结账单';

const CURRENT_ROOM_STATUSES = [
  ['待生效', RoomStatus.PENDING_START],
  ['空置', RoomStatus.VACANT],
  ['已租', RoomStatus.OCCUPIED],
  ['已退出', RoomStatus.EXITED],
] as const;

export const ROOM_IMPORT_STATUSES = new Map<string, RoomStatus>([
  ...CURRENT_ROOM_STATUSES,
  ['待收房', RoomStatus.PENDING_START],
  ['可出租', RoomStatus.VACANT],
  ['在租', RoomStatus.OCCUPIED],
]);
export const ROOM_IMPORT_STATUS_HINT = `当前房态须为${CURRENT_ROOM_STATUSES.map(([label]) => label).join('、')}`;

export interface RoomImportRow extends RoomCounts {
  rowNumber: number;
  apartmentCode?: string;
  roomNo?: string;
  /** 兼容旧工作簿以及已保存的导入批次。 */
  layout?: string;
  status?: string;
  vacantSince?: string;
}

export interface OpeningBillImportRow {
  rowNumber: number;
  direction?: string;
  leaseRef?: string;
  apartmentCode?: string;
  billType?: string;
  period?: string;
  amount?: number;
  settledAmount?: number;
  dueDate?: string;
}

export const ROOM_IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  { header: '公寓编号', field: 'apartmentCode', required: true },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '卧室数', field: 'bedroomCount', numeric: true },
  { header: '卫生间数', field: 'bathroomCount', numeric: true },
  { header: '起居室数', field: 'livingRoomCount', numeric: true },
  {
    header: '当前房态',
    field: 'status',
    required: true,
    note: ROOM_IMPORT_STATUS_HINT,
  },
  { header: '本次空置开始日', field: 'vacantSince', date: true },
];

export const OPENING_BILL_IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  { header: '收付方向', field: 'direction', required: true },
  { header: '租约编号', field: 'leaseRef' },
  { header: '公寓编号', field: 'apartmentCode' },
  { header: '费用类型', field: 'billType', required: true },
  { header: '费用账期', field: 'period', date: true, required: true },
  { header: '账单金额', field: 'amount', numeric: true, required: true },
  { header: '已核销金额', field: 'settledAmount', numeric: true },
  { header: '付款截止日', field: 'dueDate', date: true, required: true },
];

/** 用旧户型补齐旧批次的数量，显式提供的数量优先。 */
export function normalizeRoomImportRow({
  layout,
  ...row
}: RoomImportRow): RoomImportRow {
  return { ...parseLegacyRoomLayout(layout), ...row };
}
