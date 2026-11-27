/** 导入租约的事实与收费边界；null 表示尚未确认，不能使用默认值计费。 */
export interface ImportHandover {
  sourceName: string;
  revision?: number;
  revokedAt?: string | null;
  leaseRef: string;
  batchId: string;
  /** 数据截止日：旧台账收款快照锚点与计费接续默认起点 */
  cutoffDate: string;
  termType: string;
  occupancy: string;
  rentKnown: boolean;
  cycleKnown: boolean;
  waterPriceKnown: boolean;
  powerPriceKnown: boolean;
  depositKnown: boolean;
  keyDepositKnown: boolean;
  openingKeyHolding?: number | null;
  openingKeyDepositId?: string;
  rentFrom: string | null;
  waterReadingId: string | null;
  powerReadingId: string | null;
  waterBillingMode: 'METERED' | 'FIXED' | 'INCLUDED' | null;
  powerBillingMode: 'METERED' | 'FIXED' | 'INCLUDED' | null;
  /** STAGED 数据仅在导入模块可见；完成全部迁入检查后才启用经营。 */
  managementStatus: 'STAGED' | 'MANAGED';
  managedAt: string | null;
}

export const isImportedLeaseManaged = (
  handover: ImportHandover | null | undefined,
) => !handover || handover.managementStatus === 'MANAGED';
