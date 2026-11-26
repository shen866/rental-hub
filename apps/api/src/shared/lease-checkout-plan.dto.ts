import { CheckoutInspectionDto } from './checkout-inspection.dto';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsISO8601, IsOptional, Matches } from 'class-validator';
import { TerminationReason } from './termination-reason.enum';

export class LeaseCheckoutPlanDto {
  /** 已保存的现场验收信息。仅通过验收入口写入。 */
  @ApiPropertyOptional({ type: CheckoutInspectionDto, readOnly: true })
  inspection?: CheckoutInspectionDto;

  /** 约定退租日（YYYY-MM-DD）。 */
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  terminateDate: string;

  /** 提前退租时用于判断违约金或赔偿。 */
  @ApiPropertyOptional({ enum: TerminationReason, nullable: true })
  @IsOptional()
  @IsEnum(TerminationReason)
  terminationReason?: TerminationReason | null;
}
