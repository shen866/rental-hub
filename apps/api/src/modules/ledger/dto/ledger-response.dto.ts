/** 本账期正向经营应收和应付及其已收付部分，押金往来单列。 */
export class BillProgressDto {
  receivable: number;
  received: number;
  payable: number;
  paid: number;
}

export class ApartmentPeriodResultDto {
  apartmentId: string;
  apartmentName?: string;
  billProgress?: BillProgressDto;
  received?: number;
  paid?: number;
  remaining?: number;
  roomId?: string;
  period: string;
  receivable: number;
  expectedReceivable: number;
  expectedPayable: number;
  writeOffLoss: number;
  payable: number;
  grossProfit: number;
  utilityDiff: number;
  /** 所有按期附加费及已出账服务费收入，按费用账期。 */
  feeIncome: number;
  vacancyCost: number | null;
  vacancyDays: number | null;
  occupancy: number | null;
  rentCoverage: number | null;
  tenantDepositNet: number;
  landlordDepositNet: number;
  depositNetPosition: number;
  totalRoomCount: number;
  occupiedRoomCount: number;
  effectiveLeaseCount: number;
}

export class LedgerOverviewResponseDto {
  period: string;
  apartmentCount: number;
  billProgress: BillProgressDto;
  received: number;
  paid: number;
  remaining: number;
  receivable: number;
  expectedReceivable: number;
  expectedPayable: number;
  writeOffLoss: number;
  payable: number;
  grossProfit: number;
  utilityDiff: number;
  /** 所有按期附加费及已出账服务费收入，按费用账期。 */
  feeIncome: number;
  vacancyCost: number | null;
  vacancyDays: number | null;
  depositNetPosition: number;
  totalRoomCount: number;
  occupiedRoomCount: number;
  rows: ApartmentPeriodResultDto[];
}
