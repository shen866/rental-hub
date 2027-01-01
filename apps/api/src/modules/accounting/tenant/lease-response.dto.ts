import { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ImportHandoverStateDto, LeaseContractResponseDto } from '../../leases';
import { Room } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { Deposit } from '../../deposit-accounts/entities/deposit.entity';
import { LeaseFee } from '../../leases/entities/lease-fee.entity';
import {
  LeaseStatus,
  RentCycle,
  LeaseRentChangeRecord,
  LeaseAgreedFee,
} from '../../leases/entities/lease.entity';
import { LeaseAmendment } from '../../leases/entities/lease-amendment.entity';

/** 租约响应基础（标量字段 + hasExpired 过期标记） */
export class LeaseResponseDto {
  @ApiPropertyOptional({
    type: ImportHandoverStateDto,
    description: '历史来源与收费接续范围，未确认项为 null',
  })
  importHandover?: ImportHandoverStateDto | null;

  /** 租约编号（ZL 序列，迁入租约与其外部编号一致） */
  ref: string;

  id: string;

  roomId: string;

  tenantId: string;

  /** 起租日期（UTC 零点的日期） */
  startDate: Date;

  /**
   * 结束日期（UTC 零点的日期）。
   * null = 自动续租中的「不定期」租约：无固定到期日，退租不构成违约。
   */
  endDate: Date | null;

  /** 最初签约的固定到期日，永久保留。 */
  signedEndDate?: Date | null;

  /** 自动续租前的原结束日（不定期租约留痕；重新设定结束日后为空） */
  originalEndDate: Date | null;

  /** 到期是否自动续租（true：到期未登记退房或换房计划则新签无固定期限约） */
  autoRenew: boolean;

  /** 最近一次到期自动续租（转入不定期）的时间 */
  autoRenewedAt?: Date | null;

  /** 每期租金 */
  rentAmount: number;

  /** 付款周期 */
  rentCycle: RentCycle;

  masterLeaseId: string;
  paymentDay: number;
  reservedUntil?: Date | null;

  /** 房租押金 */
  depositAmount: number;

  /** 水费单价（元/吨） */
  waterUnitPrice: number;

  /** 电费单价（元/度） */
  powerUnitPrice: number;

  /** 租约状态 */
  status: LeaseStatus;

  occupiesRoom: boolean;

  /** 当前占用是否可办理退租或换房。 */
  canSettle: boolean;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  renewedFromLeaseId?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  managementHandoverId?: string | null;

  /** 待换房标记，值为约定换房日。 */
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  plannedTransferDate?: string | null;

  /** 已约定的换入房间。 */
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  plannedTransferRoomId?: string | null;

  /** 已登记的退租意向。 */
  @ApiPropertyOptional({ type: LeaseCheckoutPlanDto, nullable: true })
  checkoutPlan?: LeaseCheckoutPlanDto | null;

  /** 此租约占用房间的结束时间。 */
  terminatedAt?: Date | null;

  /** 备注 */
  note?: string | null;

  /** 合同已到期或其固定期限已届满。 */
  hasExpired: boolean;

  createdAt: Date;

  updatedAt: Date;

  deletedAt?: Date | null;
}

/** 租约列表项（含房间、租客、费用，不含押金） */
class LeaseWithRelationsDto extends LeaseResponseDto {
  room: Room;

  tenant: Tenant;

  fees: LeaseFee[];
  effectiveFees?: LeaseAgreedFee[];
}

export class MonthlyFixedFeeItemDto {
  /** 收费项目名称。 */
  name: string;

  /** 折算后的月金额，单位为元。 */
  amount: number;
}

export class LeaseHistoryItemDto {
  title: string;
  date: string;
}
export class LeaseListItemResponseDto extends LeaseWithRelationsDto {
  /** 仅在查询办理记录时返回。 */
  history?: LeaseHistoryItemDto[];
  /** 每月固定费用：每期租金与合同附加费折月，加上当前生效的合同外服务月费。 */
  monthlyFixedAmount: number;

  /** 按租金、合同附加费、生效服务月费排列，合计等于每月固定费用。 */
  monthlyFixedItems: MonthlyFixedFeeItemDto[];
}

export class CheckoutRentPeriodDto {
  startDate: string;
  occupiedDays: number;
  remainingDays: number;
}

/** 租约详情（含房间、租客、费用、押金、合同照片） */
export class LeaseDetailResponseDto extends LeaseWithRelationsDto {
  @ApiPropertyOptional({ type: CheckoutRentPeriodDto })
  checkoutRentPeriod?: CheckoutRentPeriodDto;

  deposits: Deposit[];

  /** 租约合同照片（租客侧/房东侧，不含文件内容，预览走 contracts/:id/file 端点） */
  contracts: LeaseContractResponseDto[];
  amendments: LeaseAmendment[];

  rentChanges?: LeaseRentChangeRecord[];

  isVoided?: boolean;
  voidedAt?: Date;
  voidReason?: string;
  transferDefaults?: LeaseWithRelationsDto;
  transferSuccessorId?: string;
  planNote?: string;
  plannedWaterReading?: number;
  plannedPowerReading?: number;
  /** 仅存量草稿和待首款合同，作废时仍需核验实收。 */
  canVoid?: boolean;
  canEdit: boolean;
  billingDates: string[];
  transferFromLeaseId?: string | null;
  editableRentChangeIds?: string[];
}

export class DepositChangeResultDto {
  /** 本次新开差额单，已抵扣的部分无需再收款。 */
  statementId?: string;
  /** 本次差额单未结净额，负数为待退。 */
  remaining: number;
}

export class InitialRentDto {
  /** 首期按实际覆盖天数折算的房租，不含押金及按期附加费。 */
  rent: number;
  /** 首期合同内附加费合计。 */
  feeAmount: number;
  /** 单列的房租押金，不计入房租。 */
  roomDepositAmount: number;
  /** 本次转入的实收预订定金。 */
  bookingCredit: number;
  /** 首期房租、附加费及押金扣除定金后的净额，负数表示剩余预收。 */
  netAmount: number;
  periodEnd: string;
}
