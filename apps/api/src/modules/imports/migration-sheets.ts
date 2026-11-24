import { APARTMENT_IMPORT_COLUMNS } from './apartment-import-columns';
import { IMPORT_COLUMNS } from './history-columns';
import {
  ROOM_IMPORT_COLUMNS,
  OPENING_BILL_IMPORT_COLUMNS,
} from './types/operation-import-row.type';

export const migrationSheets = [
  {
    key: 'apartments',
    title: '公寓台账',
    rowLabel: '公寓',
    columns: APARTMENT_IMPORT_COLUMNS,
  },
  {
    key: 'rooms',
    title: '出租单元',
    rowLabel: '房间',
    columns: ROOM_IMPORT_COLUMNS,
  },
  {
    key: 'leases',
    title: '租约台账',
    rowLabel: '租约',
    columns: IMPORT_COLUMNS,
  },
  {
    key: 'openingBills',
    title: '期初未结账单',
    rowLabel: '账单',
    columns: OPENING_BILL_IMPORT_COLUMNS,
  },
] as const;
