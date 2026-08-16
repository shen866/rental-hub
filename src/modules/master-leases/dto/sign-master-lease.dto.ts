import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsUUID,
  Min,
} from 'class-validator';
import { RentCycle } from '../../leases/entities/lease.entity';
import { MasterLeaseStatus } from '../entities/master-lease.entity';

/** 签约拿房合同请求（初始状态仅支持 DRAFT/ACTIVE） */
export class SignMasterLeaseDto {
  @IsUUID()
  apartmentId: string;

  @IsUUID()
  landlordId: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsEnum(RentCycle)
  rentCycle: RentCycle;

  /** 整租租金（递增基数） */
  @IsNumber()
  @IsPositive()
  rentAmount: number;

  /** 付房东押金 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  depositAmount?: number;

  /** 总表水费单价（付房东依据） */
  @IsNumber()
  @IsPositive()
  waterUnitPrice: number;

  /** 总表电费单价 */
  @IsNumber()
  @IsPositive()
  powerUnitPrice: number;

  /** 免租期天数（只作用首期，超额结转下期） */
  @IsOptional()
  @IsInt()
  @Min(0)
  freeRentDays?: number;

  /** 每周期递增比例（如 0.05） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  escalationRate?: number;

  /** 递增起始周期（1 起计） */
  @IsOptional()
  @IsInt()
  @Min(1)
  escalationStartCycle?: number;

  /** 初始状态，缺省为 DRAFT */
  @IsOptional()
  @IsIn([MasterLeaseStatus.DRAFT, MasterLeaseStatus.ACTIVE])
  status?: MasterLeaseStatus.DRAFT | MasterLeaseStatus.ACTIVE;
}
