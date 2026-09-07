/** 导入租约的事实与收费边界；null 表示尚未确认，不能使用默认值计费。 */
export interface ImportHandover {
  sourceName: string;
  leaseRef: string;
  batchId: string;
  takeoverDate: string;
  termType: string;
  occupancy: string;
  rentKnown: boolean;
  cycleKnown: boolean;
  waterPriceKnown: boolean;
  powerPriceKnown: boolean;
  depositKnown: boolean;
  keyDepositKnown: boolean;
  rentFrom: string | null;
  waterReadingId: string | null;
  powerReadingId: string | null;
}
