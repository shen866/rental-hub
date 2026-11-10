import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { RentCycle } from '../entities/lease.entity';

/** 租约附加费：名称 + 每期金额；签约与变更时按名称同步。 */
export class LeaseFeeInputDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;
}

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

  /** 付款日；缺省取起租日的“日”，无需用户单独填写 */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  @IsNumber()
  @IsPositive()
  rentAmount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  managementFee?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  roomDepositAmount?: number;

  /** 钥匙押金（默认 0，收进“更多”选项） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  keyDepositAmount?: number;

  /** 入住当天的新表底数：签约接口必填，续租等内部复用可缺省 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialWaterReading?: number;

  /** 入住当天的新表底数：签约接口必填，续租等内部复用可缺省 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialPowerReading?: number;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;

  @IsOptional()
  @IsString()
  note?: string;

  /** 其他固定费用（宽带、卫生费等），每条按同一账期随租金收取 */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeInputDto)
  fees?: LeaseFeeInputDto[];
}
