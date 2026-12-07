import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, ValidateNested } from 'class-validator';
import { LeaseFeeInputDto } from './create-lease.dto';
import {
  IsBoolean,
  IsDateString,
  Equals,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  Max,
  Min,
} from 'class-validator';
import { RentCycle } from '../entities/lease.entity';

/**
 * 原房续约沿用合同和押金，未填写的计费条款沿用原约。
 */
export class RenewLeaseDto {
  /** 附加费与新签、变更口径一致；不传沿用原约，空数组清空。 */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeInputDto)
  fees?: LeaseFeeInputDto[];

  /** 新租约结束日 */
  @IsDateString()
  endDate: string;

  @IsOptional()
  @ApiProperty({ enum: [RentCycle.MONTHLY] })
  @Equals(RentCycle.MONTHLY)
  rentCycle?: RentCycle;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  /** 新租约每期租金（缺省预填旧租约租金） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  rentAmount?: number;

  /** 水费单价（缺省沿用旧租约） */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  /** 电费单价（缺省沿用旧租约） */
  @IsOptional()
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;

  /** 房租押金，续约时须与原合同一致。 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  roomDepositAmount?: number;

  /** 新租约到期是否自动续租（F-21，缺省沿用旧租约设置） */
  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;
}
