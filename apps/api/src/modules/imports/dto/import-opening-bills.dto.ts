import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 跨租约待核实期初账单的筛选与分页参数 */
export class OpeningBillsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: '只查看该来源台账导入的账单' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  sourceName?: string;

  @ApiPropertyOptional({ description: '只查看该次导入任务产生的账单' })
  @IsOptional()
  @IsUUID()
  batchId?: string;

  @ApiPropertyOptional({ description: '只查看该租约的待核实账单' })
  @IsOptional()
  @IsUUID()
  leaseId?: string;

  @ApiPropertyOptional({
    description: '按房间号、租客姓名或来源账单编号搜索',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  keyword?: string;
}

/** 待核实账单行：金额沿用旧台账口径，核实前不参与收款与催收 */
export class OpeningBillItemDto {
  @ApiProperty() billId: string;
  @ApiPropertyOptional({ type: String, description: '来源台账中的账单编号' })
  billRef?: string | null;
  @ApiProperty() leaseId: string;
  @ApiPropertyOptional({ type: String, description: '来源台账中的租约编号' })
  leaseRef?: string | null;
  @ApiProperty({ description: '所属公寓名称' }) apartmentName: string;
  @ApiProperty({ description: '房间号' }) roomNo: string;
  @ApiPropertyOptional({ type: String, description: '租客姓名，待补录时为空' })
  tenantName?: string | null;
  @ApiProperty({ description: 'STAGED 仍在导入模块，MANAGED 已启用经营' })
  managementStatus: string;
  @ApiPropertyOptional({ type: String, description: '费用期间开始日' })
  periodStart?: string | null;
  @ApiPropertyOptional({ type: String, description: '费用期间结束日' })
  periodEnd?: string | null;
  @ApiPropertyOptional({
    type: String,
    description: '应付日期，缺失时不参与逾期判断',
  })
  dueDate?: string | null;
  @ApiProperty({ description: '来源台账的减免后应收' }) totalAmount: number;
  @ApiProperty({ description: '来源台账的减免合计' }) reductionAmount: number;
  @ApiProperty({ description: '当前期初已收' }) openingPaidAmount: number;
}

/** 待核实账单汇总：按筛选后的全量统计，不受分页影响 */
export class OpeningBillsSummaryDto {
  @ApiProperty({ description: '待核实账单数' }) billCount: number;
  @ApiProperty({ description: '待核实账单的应收合计' }) amountTotal: number;
  @ApiProperty({ description: '涉及租约数' }) leaseCount: number;
}

export class OpeningBillsResultDto {
  @ApiProperty({ type: [OpeningBillItemDto] })
  items: OpeningBillItemDto[];
  @ApiProperty({ description: '筛选后的待核实账单总数' }) total: number;
  @ApiProperty({ type: OpeningBillsSummaryDto })
  summary: OpeningBillsSummaryDto;
}

/** 逐项核实：只提交明确填写的账单，未提交的保持待核实 */
export class VerifyOpeningBillsItemDto {
  @ApiProperty({ description: '待核实的历史账单 ID' })
  @IsUUID()
  billId: string;

  @ApiProperty({ description: '截至数据截止日前一日的累计已收' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999)
  paidAmount: number;
}

export class VerifyOpeningBillsDto {
  @ApiProperty({
    type: [VerifyOpeningBillsItemDto],
    description:
      '逐张明确金额的账单，最多 200 张；金额为截至数据截止日前一日的累计已收，未提交的账单不补零',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => VerifyOpeningBillsItemDto)
  items: VerifyOpeningBillsItemDto[];
}

export class OpeningBillVerifyResultDto {
  @ApiProperty() billId: string;
  @ApiProperty({ description: '该账单是否核实成功' }) success: boolean;
  @ApiPropertyOptional({ description: '失败原因，可直接展示给用户' })
  error?: string;
  @ApiProperty({ description: '本次批量核实批次，可用 bulk/results 回查' })
  runId: string;
}
