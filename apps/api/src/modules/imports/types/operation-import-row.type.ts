import type { RoomCounts } from '../../../shared/room-layout';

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
  sourceTenantId?: string;
  openingOffsetAmount?: number;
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
