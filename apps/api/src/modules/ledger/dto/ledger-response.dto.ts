/** 单公寓账期对账结果（ledger.apartmentPeriod） */
export class ApartmentPeriodResultDto {
  /** 公寓 id */
  apartmentId: string;

  /** 账期（YYYY-MM） */
  period: string;

  /** 原应收合计（含已核销账单原收入，剔除押金、作废与未核实账单） */
  receivable: number;

  /** 核销损失（已核销账单中未收回的经营应收） */
  writeOffLoss: number;

  /** 应付合计（账期内出账的应付，剔除作废） */
  payable: number;

  /** 毛利 = 原应收 − 核销损失 − 应付 */
  grossProfit: number;

  /** 水电差价（收益口径：Σ分表费用 − 总表费用） */
  utilityDiff: number;

  /** 空置成本；历史或未来月份房态不可知时为 null */
  vacancyCost: number | null;

  /** 当前月入住率；历史或未来月份房态不可知时为 null */
  occupancy: number | null;

  /** 月租金覆盖度 = 账期合同月租合计 / 拿房合同月租（无合同时 null） */
  rentCoverage: number | null;

  /** 收租客押金净额（实收 − 已抵扣 − 已退） */
  tenantDepositNet: number;

  /** 付房东押金净额（实付 − 被扣 − 已回收） */
  landlordDepositNet: number;

  /** 押金净头寸 = 收租客押金净额 − 付房东押金净额 */
  depositNetPosition: number;

  /** 房间总数 */
  totalRoomCount: number;

  /** 账期合同区间覆盖的房间数（按房间去重） */
  occupiedRoomCount: number;

  /** 账期合同区间覆盖的租约数 */
  effectiveLeaseCount: number;
}

/** 组织级经营概览（ledger.overview） */
export class LedgerOverviewResponseDto {
  /** 账期（YYYY-MM） */
  period: string;

  /** 参与汇总的公寓数 */
  apartmentCount: number;

  /** 原应收合计（含核销账单原收入） */
  receivable: number;

  /** 核销损失合计 */
  writeOffLoss: number;

  /** 应付合计 */
  payable: number;

  /** 毛利合计 */
  grossProfit: number;

  /** 水电差价合计 */
  utilityDiff: number;

  /** 空置成本合计；全部公寓历史房态不可知时为 null */
  vacancyCost: number | null;

  /** 押金净头寸合计 */
  depositNetPosition: number;

  /** 房间总数合计 */
  totalRoomCount: number;

  /** 已租房间数合计 */
  occupiedRoomCount: number;

  /** 逐公寓对账明细 */
  rows: ApartmentPeriodResultDto[];
}
