import type { RoomCounts } from '../../../shared/room-layout';
import type { ImportColumnDescriptor } from './history-row.type';
import { RoomStatus } from '../../apartments/entities/room.entity';

export const ROOMS_SHEET_NAME = '房间';
export const LEGACY_ROOMS_SHEET_NAME = '出租单元';
export const OPENING_BILLS_SHEET_NAME = '账单';

const CURRENT_ROOM_STATUSES = [
  ['待生效', RoomStatus.PENDING_START],
  ['空置', RoomStatus.VACANT],
  ['待入住', RoomStatus.PENDING_MOVE_IN],
  ['待退房', RoomStatus.PENDING_MOVE_OUT],
  ['已租', RoomStatus.OCCUPIED],
  ['已退出', RoomStatus.EXITED],
] as const;

export const ROOM_IMPORT_STATUSES = new Map<string, RoomStatus>(
  CURRENT_ROOM_STATUSES,
);
export const ROOM_IMPORT_STATUS_HINT = `当前房态须为${CURRENT_ROOM_STATUSES.map(([label]) => label).join('、')}`;

export interface RoomImportRow extends RoomCounts {
  rowNumber: number;
  apartmentCode?: string;
  roomNo?: string;
  status?: string;
  vacantSince?: string;
  handoverOn?: string;
}

export interface OpeningBillImportRow {
  rowNumber: number;
  sourceBillId?: string;
  depositType?: string;
  payableSource?: string;
  roomNo?: string;
  direction?: string;
  leaseRef?: string;
  apartmentCode?: string;
  billType?: string;
  sourceBillName?: string;
  period?: string;
  amount?: number;
  settledAmount?: number;
  dueDate?: string;
}

export const ROOM_IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  {
    header: '公寓编号',
    field: 'apartmentCode',
    systemManaged: true,
    note: '默认使用本文件的公寓编号。',
  },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '卧室数', field: 'bedroomCount', numeric: true },
  { header: '卫生间数', field: 'bathroomCount', numeric: true },
  { header: '起居室数', field: 'livingRoomCount', numeric: true },
  {
    header: '当前房态',
    field: 'status',
    note: '留空时有在住租约为已租，否则为空置。待生效、已退出等其他房态请填写。',
  },
  { header: '自动交接日', field: 'handoverOn', date: true },
  { header: '本次空置开始日', field: 'vacantSince', date: true },
];

export const OPENING_BILL_IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  {
    header: '来源账单标识',
    field: 'sourceBillId',
    systemManaged: true,
    note: '导出文件自动填写，用于识别已导入的账单，请保留。',
  },
  { header: '收付方向', field: 'direction', required: true },
  {
    header: '租约编号',
    field: 'leaseRef',
    systemManaged: true,
  },
  {
    header: '房间号',
    field: 'roomNo',
    requiredForDirection: '应收',
    note: '应收填写本文件在住租约的房间号，应付留空。',
  },
  {
    header: '公寓编号',
    field: 'apartmentCode',
    systemManaged: true,
    note: '默认使用本文件的公寓编号。',
  },
  { header: '公寓直接应付来源', field: 'payableSource', systemManaged: true },
  { header: '关联押金台账', field: 'depositType', systemManaged: true },
  {
    header: '来源费用名称',
    field: 'sourceBillName',
    note: '补录接续月份已收的固定费用或水电时，填写合同中的具体费用名，如管理费、水费。',
  },
  { header: '费用类型', field: 'billType', required: true },
  { header: '费用账期', field: 'period', date: true, required: true },
  { header: '账单金额', field: 'amount', numeric: true, required: true },
  {
    header: '已结清金额',
    field: 'settledAmount',
    numeric: true,
    required: true,
    note: '仅填写已全额收付的账单，金额须等于账单金额。',
  },
  { header: '付款截止日', field: 'dueDate', date: true, required: true },
];
