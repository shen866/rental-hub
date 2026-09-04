import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  ValidateNested,
} from 'class-validator';
import { LeaseFeeItemDto } from './create-lease.dto';

/** 更新租约请求（仅生效租约可变更；提供 fees 时整体替换） */
export class UpdateLeaseDto {
  /**
   * 结束日期（可选）：为自动续租中的不定期租约补定结束日（转回固定期限），
   * 或延长固定期限租约的结束日；必须晚于起租日且不早于今天。
   */
  @IsOptional()
  @IsDateString()
  endDate?: string;

  /** 到期是否自动续租（F-21；true 时到期自动转入不定期，false 时到期转为已到期） */
  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  rentAmount?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  @IsOptional()
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeItemDto)
  fees?: LeaseFeeItemDto[];
}
