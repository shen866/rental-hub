/**
 * 租金结算模式（退租结算共享词汇，bills / leases / checkouts 三方共用）：
 * MONTHLY：完整月租不退；DAILY：转换区间按独立日价多退少补。
 */
export enum RentSettlementMode {
  MONTHLY = 'MONTHLY',
  DAILY = 'DAILY',
}
