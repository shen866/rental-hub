import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { RentCycle } from '../entities/lease.entity';

/**
 * 续租请求（lease.renew，§5.2 续租公约）：
 * 新租约 startDate = 旧 endDate + 1 天；租金/单价/押金为独立参数，
 * 缺省预填旧租约对应值（递增/免租不自动续接）。
 */
export class RenewLeaseDto {
  /** 新租约结束日 */
  @IsDateString()
  endDate: string;

  /** 换租时的目标房间；普通续租不填 */
  @IsOptional()
  @IsUUID()
  targetRoomId?: string;

  /** 换租新租期开始日，缺省为原合同结束日次日 */
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsEnum(RentCycle)
  rentCycle?: RentCycle;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  paymentDay?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  managementFee?: number;

  /** 新租约每期租金（缺省预填旧租约租金） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  rentAmount?: number;

  /** 水费单价（缺省沿用旧租约） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  waterUnitPrice?: number;

  /** 电费单价（缺省沿用旧租约） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  powerUnitPrice?: number;

  /** 房租押金（缺省沿用旧租约；低于结转额时以结转额为准） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  roomDepositAmount?: number;

  /** 钥匙押金（缺省沿用旧租约；低于结转额时以结转额为准） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  keyDepositAmount?: number;

  /** 新租约到期是否自动续租（F-21，缺省沿用旧租约设置） */
  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;
}
