import { IntersectionType, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  Matches,
  IsNumber,
  Min,
  Max,
  ArrayMaxSize,
  IsArray,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import {
  RentChangeConfirmationDto,
  RentChangeRevisionDto,
} from '../../../shared/rent-change.dto';
import { LeaseFeeInputDto } from './create-lease.dto';

export class LeaseAmendmentDto extends OmitType(RentChangeConfirmationDto, [
  'rentCycle',
  'depositAmount',
] as const) {
  /** 核对时的租约版本。 */
  @IsOptional() @IsDateString() leaseRevision?: string;
  /** 同意随本次变更撤销的退房预约日期。 */
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  cancelCheckoutDate?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  waterUnitPrice?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  powerUnitPrice?: number;

  /** 新的合同内附加费清单；省略时继续执行原有费用，空清单代表取消全部。 */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LeaseFeeInputDto)
  fees?: LeaseFeeInputDto[];
}

export class UpdateLeaseAmendmentDto extends IntersectionType(
  OmitType(LeaseAmendmentDto, [
    'effectiveDate',
    'expectedEffectiveDate',
    'leaseRevision',
    'endDate',
    'cancelCheckoutDate',
  ]),
  RentChangeRevisionDto,
) {}
