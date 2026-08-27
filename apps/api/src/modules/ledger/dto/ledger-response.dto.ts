/** 单公寓账期对账结果（ledger.apartmentPeriod） */
export class ApartmentPeriodResultDto {
  /** 公寓 id */
  apartmentId: string;

  /** 账期（YYYY-MM） */
  period: string;

  /** 应收合计（账期内出账的 PERIODIC/SETTLEMENT 账单，剔除作废/已核销） */
  receivable: number;

  /** 应付合计（账期内出账的应付，剔除作废） */
  payable: number;

  /** 毛利 = 应收 − 应付 */
  grossProfit: number;

  /** 水电差价（收益口径：Σ分表费用 − 总表费用） */
  utilityDiff: number;

  /** 空置成本（分解指标：整租租金 × 空置房间数 / 可租房间数） */
  vacancyCost: number;

  /** 入住率 =（可租房间数 − 空置房间数）/ 可租房间数 */
  occupancy: number;

  /** 租金覆盖度 = Σ已生效租约租金 / 整租租金（无生效拿房合同时为 null） */
  rentCoverage: number | null;

  /** 收租客押金净额（实收 − 已抵扣 − 已退） */
  tenantDepositNet: number;

  /** 付房东押金净额（实付 − 被扣 − 已回收） */
  landlordDepositNet: number;

  /** 押金净头寸 = 收租客押金净额 − 付房东押金净额 */
  depositNetPosition: number;

  /** 房间总数 */
  totalRoomCount: number;

  /** 已租房间数（生效租约数） */
  occupiedRoomCount: number;

  /** 生效中租约数 */
  effectiveLeaseCount: number;
}

/** 组织级经营概览（ledger.overview） */
export class LedgerOverviewResponseDto {
  /** 账期（YYYY-MM） */
  period: string;

  /** 参与汇总的公寓数 */
  apartmentCount: number;

  /** 应收合计 */
  receivable: number;

  /** 应付合计 */
  payable: number;

  /** 毛利合计 */
  grossProfit: number;

  /** 水电差价合计 */
  utilityDiff: number;

  /** 空置成本合计 */
  vacancyCost: number;

  /** 押金净头寸合计 */
  depositNetPosition: number;

  /** 房间总数合计 */
  totalRoomCount: number;

  /** 已租房间数合计 */
  occupiedRoomCount: number;

  /** 逐公寓对账明细 */
  rows: ApartmentPeriodResultDto[];
}
