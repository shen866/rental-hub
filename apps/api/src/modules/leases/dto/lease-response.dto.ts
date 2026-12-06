import { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ImportHandoverStateDto } from './import-handover-state.dto';
import { Room } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { Deposit } from '../entities/deposit.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import { LeaseContractResponseDto } from './lease-contract.dto';
import { RentCycle } from '../entities/lease.entity';
import { LeaseAmendment } from '../entities/lease-amendment.entity';

export enum LeaseContractStatus {
  PENDING_START = 'PENDING_START',
  TRANSFER_OUT = 'TRANSFER_OUT',
  HANDED_OVER = 'HANDED_OVER',
  ACTIVE = 'ACTIVE',
  PENDING_CHECKOUT = 'PENDING_CHECKOUT',
  TERMINATED = 'TERMINATED',
  RENEWING = 'RENEWING',
}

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

  /** 到期是否自动续租（true：到期未提出退租则自动转入不定期） */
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
  status: LeaseContractStatus;

  /** 已登记的退租意向。 */
  @ApiPropertyOptional({ type: LeaseCheckoutPlanDto, nullable: true })
  checkoutPlan?: LeaseCheckoutPlanDto | null;

  /** 退租时间 */
  terminatedAt?: Date | null;

  /** 备注 */
  note?: string | null;

  /** ACTIVE 且结束日早于今天（UTC）时为 true */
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
}

export class MonthlyFixedFeeItemDto {
  /** 收费项目名称。 */
  name: string;

  /** 折算后的月金额，单位为元。 */
  amount: number;
}

export class LeaseListItemResponseDto extends LeaseWithRelationsDto {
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
}
