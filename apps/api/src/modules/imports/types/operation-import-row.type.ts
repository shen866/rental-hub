import type { ImportColumnDescriptor } from './history-row.type';

export const ROOMS_SHEET_NAME = '出租单元';
export const OPENING_BILLS_SHEET_NAME = '期初未结账单';

export interface RoomImportRow {
  rowNumber: number;
  apartmentCode?: string;
  roomNo?: string;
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
  { header: '户型', field: 'layout', required: true },
  { header: '当前房态', field: 'status', required: true },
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
