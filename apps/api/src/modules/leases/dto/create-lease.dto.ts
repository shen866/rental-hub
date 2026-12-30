import { ApiProperty } from '@nestjs/swagger';
import { CreateTenantDto } from '../../tenants';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsObject,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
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
  /** 来源带看，与预订或签约一起结束。 */
  @IsOptional() @IsUUID() visitId?: string;

  /** 签约未登记租客手机号时，用来源带看原号码核对带看记录。 */
  @IsOptional()
  @Matches(/^1\d{10}$/)
  visitPhone?: string;

  /** 从预订签约时，在签约事务中结束该预订。 */
  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @IsUUID()
  roomId: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CreateTenantDto)
  tenant?: CreateTenantDto;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @ApiProperty({ enum: RentCycle })
  @IsEnum(RentCycle)
  rentCycle: RentCycle;

  /** 经办人核对的首期房租，季付及年付签约必传，月付兼容原客户端。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedInitialRent?: number;

  /** 付款日；缺省取起租日的“日”，无需用户单独填写 */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  @IsNumber()
  @IsPositive()
  rentAmount: number;

  @IsNumber()
  @IsPositive()
  waterUnitPrice: number;

  @IsNumber()
  @IsPositive()
  powerUnitPrice: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  roomDepositAmount?: number;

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

  /** 合同内附加费（如管理费），每条按同一账期随租金收取 */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeInputDto)
  fees?: LeaseFeeInputDto[];
}
