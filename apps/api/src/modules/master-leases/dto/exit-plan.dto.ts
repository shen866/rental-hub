import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class ExitPlanDto {
  @ApiProperty({ enum: ['RETURN', 'HANDOVER', 'CANCEL'] })
  @IsIn(['RETURN', 'HANDOVER', 'CANCEL'])
  method: 'RETURN' | 'HANDOVER' | 'CANCEL';
}
