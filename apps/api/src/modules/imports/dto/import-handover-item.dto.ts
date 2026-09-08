import { ApiProperty } from '@nestjs/swagger';
import { LeaseListItemResponseDto } from '../../leases';

/** 接管检查列表项：导入租约连同待核实历史账单的合计。 */
export class ImportHandoverItemDto {
  @ApiProperty({
    type: [String],
    description: '确认启用时展示的收费起点与水电规则摘要',
  })
  summary: string[];
  @ApiProperty({
    type: [String],
    description: '启用前仍需处理的问题，服务端与发布共用校验规则',
  })
  blockers: string[];

  @ApiProperty({ description: '资料完整且尚未启用' })
  canPublish: boolean;

  @ApiProperty({ type: () => LeaseListItemResponseDto })
  lease: LeaseListItemResponseDto;

  @ApiProperty({ description: '待核实期初已收的历史账单数' })
  unverifiedBillCount: number;

  @ApiProperty({ description: '待核实账单的剩余应收合计（应收 − 已收）' })
  unverifiedAmount: number;
}
