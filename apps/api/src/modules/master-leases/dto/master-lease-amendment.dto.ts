import { IntersectionType, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsOptional,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  RentChangeConfirmationDto,
  RentChangeRevisionDto,
} from '../../../shared/rent-change.dto';
import { EscalationStepDto } from './escalation-step.dto';

export class MasterLeaseAmendmentDto extends RentChangeConfirmationDto {
  /** 变更生效日至起收租日前为免租区间。 */
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  rentStartDate?: string;

  /** 省略时沿用已登记的递增档位，空数组取消递增。 */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EscalationStepDto)
  escalations?: EscalationStepDto[];
}

export class UpdateMasterLeaseAmendmentDto extends IntersectionType(
  OmitType(MasterLeaseAmendmentDto, ['effectiveDate', 'expectedEffectiveDate']),
  RentChangeRevisionDto,
) {}
