import { Matches } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class OperatingCashQueryDto extends PaginationQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period: string;
}

/** 经营流水仅投影上海业务日、方向和有符号金额，冲正及退款保留负数。 */
export class OperatingCashDto {
  day: string;
  incoming: boolean;
  amount: number;
}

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

/** 当月单据和现金按不同日期归集，押金含期初余额。 */
export class JournalEntryDto {
  /** 仅在可查看原单时展示房号或费用类别。 */
  subject?: string;
  day: string;
  category: string;
  amount: number;
  evidenceId?: string;
  sourceId?: string;
  sourceType?: string;
  transactionId?: string;
}
export class MonthlyJournalDto {
  totals: ApartmentPeriodResultDto;
  entries: JournalEntryDto[];
  accruals?: JournalEntryDto[];
}

export class OperatingRoomDto {
  roomNo: string;
  floor?: number;
  status: string;
  maintenance: boolean;
  bills?: string[];
  repairs?: string[];
  vacantSince?: string;
  monthly?: number;
  start?: string;
  end?: string;
  due: number;
}
export class EvidenceDto {
  label: string;
  lines: string[];
  copyAllowed: boolean;
}
