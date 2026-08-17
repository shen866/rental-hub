import {
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsUUID,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { RentCycle } from '../../leases/entities/lease.entity';
import {
  MasterLeaseStatus,
  UtilityBillingMode,
} from '../entities/master-lease.entity';
import { EscalationStepDto } from './escalation-step.dto';

/** 抄表结算（缺省）时水电单价必填 */
const isMeteredBilling = (dto: SignMasterLeaseDto) =>
  (dto.utilityBillingMode ?? UtilityBillingMode.METERED) ===
  UtilityBillingMode.METERED;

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

  /** 水电结算方式：METERED=抄表结算（缺省），LANDLORD_BILL=房东直缴 */
  @IsOptional()
  @IsEnum(UtilityBillingMode)
  utilityBillingMode?: UtilityBillingMode;

  /** 总表水费单价（付房东依据；METERED 必填，LANDLORD_BILL 选填但须为正数） */
  @ValidateIf(
    (o: SignMasterLeaseDto) =>
      isMeteredBilling(o) || o.waterUnitPrice !== undefined,
  )
  @IsNumber()
  @IsPositive()
  waterUnitPrice?: number;

  /** 总表电费单价（METERED 必填，LANDLORD_BILL 选填但须为正数） */
  @ValidateIf(
    (o: SignMasterLeaseDto) =>
      isMeteredBilling(o) || o.powerUnitPrice !== undefined,
  )
  @IsNumber()
  @IsPositive()
  powerUnitPrice?: number;

  /** 免租期天数（只作用首期，超额结转下期） */
  @IsOptional()
  @IsInt()
  @Min(0)
  freeRentDays?: number;

  /** 递增档位（可多次递增；到达起始周期当期生效，按 startCycle 升序依次应用） */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EscalationStepDto)
  escalations?: EscalationStepDto[];

  /** 初始状态，缺省为 DRAFT */
  @IsOptional()
  @IsIn([MasterLeaseStatus.DRAFT, MasterLeaseStatus.ACTIVE])
  status?: MasterLeaseStatus.DRAFT | MasterLeaseStatus.ACTIVE;
}
