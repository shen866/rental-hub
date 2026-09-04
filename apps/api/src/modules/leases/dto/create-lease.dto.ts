import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { FeeType } from '../entities/lease-fee.entity';
import { LeaseStatus, RentCycle } from '../entities/lease.entity';

/** 租约附加费用项 */
export class LeaseFeeItemDto {
  @IsEnum(FeeType)
  type: FeeType;

  @IsString()
  @IsNotEmpty()
  name: string;

  /** 每期金额 */
  @IsNumber()
  @IsPositive()
  amount: number;
}

/** 创建租约请求（初始状态仅支持 DRAFT/ACTIVE） */
export class CreateLeaseDto {
  @IsUUID()
  roomId: string;

  @IsUUID()
  tenantId: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsEnum(RentCycle)
  rentCycle: RentCycle;

  /** 每期租金 */
  @IsNumber()
  @IsPositive()
  rentAmount: number;

  /** 水费单价（元/吨） */
  @IsNumber()
  @IsPositive()
  waterUnitPrice: number;

  /** 电费单价（元/度） */
  @IsNumber()
  @IsPositive()
  powerUnitPrice: number;

  /** 房租押金 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  roomDepositAmount?: number;

  /** 钥匙押金 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  keyDepositAmount?: number;

  /** 初始水表读数（ACTIVE 时写入，readingDate 为起租日） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  initialWaterReading?: number;

  /** 初始电表读数 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  initialPowerReading?: number;

  /** 初始状态，缺省为 DRAFT */
  @IsOptional()
  @IsIn([LeaseStatus.DRAFT, LeaseStatus.ACTIVE])
  status?: LeaseStatus.DRAFT | LeaseStatus.ACTIVE;

  /**
   * 到期是否自动续租（F-21，缺省 true）：
   * 到期双方均未提出退租时自动转入「不定期」（无固定结束日），关闭则到期转为已到期等待退租。
   */
  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;

  /** 备注 */
  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeItemDto)
  fees?: LeaseFeeItemDto[];
}
