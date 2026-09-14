/** 导入租约的事实与收费边界；null 表示尚未确认，不能使用默认值计费。 */
export interface ImportHandover {
  sourceName: string;
  revision?: number;
  revokedAt?: string | null;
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
  waterBillingMode: 'METERED' | 'FIXED' | 'INCLUDED' | null;
  powerBillingMode: 'METERED' | 'FIXED' | 'INCLUDED' | null;
  /** STAGED 数据仅在导入模块可见；完成全部接管检查后才发布到经营域。 */
  managementStatus: 'STAGED' | 'MANAGED';
  managedAt: string | null;
}

export const isImportedLeaseManaged = (
  handover: ImportHandover | null | undefined,
) => !handover || handover.managementStatus === 'MANAGED';
