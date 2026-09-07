import { ApiProperty } from '@nestjs/swagger';
import { LeaseListItemResponseDto } from '../../leases';

/** 接管检查列表项：导入租约连同待核实历史账单的合计。 */
export class ImportHandoverItemDto {
  @ApiProperty({ type: () => LeaseListItemResponseDto })
  lease: LeaseListItemResponseDto;

  @ApiProperty({ description: '待核实期初已收的历史账单数' })
  unverifiedBillCount: number;

  @ApiProperty({ description: '待核实账单的剩余应收合计（应收 − 已收）' })
  unverifiedAmount: number;
}
