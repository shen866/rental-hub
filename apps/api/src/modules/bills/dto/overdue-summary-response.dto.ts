/** 逾期汇总：按租客分组项 */
export class OverdueByTenantDto {
  tenantId: string;

  tenantName: string | null;

  count: number;

  amount: number;
}

/** 逾期汇总：按公寓分组项 */
export class OverdueByApartmentDto {
  apartmentId: string;

  apartmentName: string | null;

  count: number;

  amount: number;
}

/** 逾期汇总响应（B-4 / F-13）：逾期单数 + 逾期金额合计，支持按租客/公寓分组 */
export class OverdueSummaryResponseDto {
  totalCount: number;

  /** 有逾期余额的不同租约数量 */
  leaseCount: number;

  totalAmount: number;

  byTenant: OverdueByTenantDto[];

  byApartment: OverdueByApartmentDto[];
}
