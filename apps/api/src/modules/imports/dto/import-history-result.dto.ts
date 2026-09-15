import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** 单条导入错误 */
export class ImportHistoryErrorDto {
  @ApiProperty({
    description: '带 Sheet 名前缀的行定位（如「抄表记录 第5行」）',
  })
  row: string;

  @ApiPropertyOptional({ description: '出错列名' })
  column?: string;

  @ApiProperty({ description: '错误说明' })
  message: string;

  @ApiPropertyOptional({
    description: '结构化：工作表名（租约台账/历史账单/抄表记录）',
  })
  sheet?: string;

  @ApiPropertyOptional({ description: '结构化：工作表内行号' })
  rowNumber?: number;

  @ApiPropertyOptional({ description: '结构化：出错字段名' })
  field?: string;

  @ApiPropertyOptional({
    description: '结构化：错误类型（日期/金额/选项/必填缺失/关联/其他）',
  })
  category?: string;

  @ApiPropertyOptional({ description: '结构化：来源租约编号' })
  leaseRef?: string;

  @ApiPropertyOptional({ description: '结构化：房间号' })
  roomNo?: string;

  @ApiPropertyOptional({ description: '结构化：租客姓名' })
  tenantName?: string;
}

/** 三类 数据预览（中文键，供前端直接展示） */
export class ImportHistoryPreviewRowsDto {
  @ApiProperty({ description: '历史账单预览', type: [Object] })
  bills: Record<string, unknown>[];

  @ApiProperty({ description: '全部租约预览', type: [Object] })
  leases: Record<string, unknown>[];

  @ApiProperty({ description: '全部抄表预览', type: [Object] })
  readings: Record<string, unknown>[];
}

/** 预览结果 */
export class ImportHistoryPreviewResultDto {
  @ApiProperty({ type: [ImportHistoryErrorDto] })
  warnings: ImportHistoryErrorDto[];

  @ApiProperty({ type: Object })
  options: { sourceName: string; cutoffDate: string; mode: string };

  @ApiProperty({ description: '批次 ID，确认导入时回传' })
  batchId: string;

  @ApiProperty({ description: '总行数（租约 + 账单 + 抄表）' })
  totalRows: number;

  @ApiProperty({ description: '有效行数' })
  validRows: number;

  @ApiProperty({ description: '错误行数' })
  invalidRows: number;

  @ApiProperty({ type: [ImportHistoryErrorDto], description: '错误明细' })
  errors: ImportHistoryErrorDto[];

  @ApiProperty({
    description:
      '预览统计（rooms/tenants/leases/deposits/meterReadings/estimatedBills）',
    type: Object,
  })
  stats: Record<string, number>;

  @ApiPropertyOptional({
    description: '三类 数据预览（各全部）',
    type: ImportHistoryPreviewRowsDto,
  })
  previewRows?: ImportHistoryPreviewRowsDto;
}

/** 确认导入结果 */
export class ImportHistoryConfirmResultDto {
  @ApiProperty({ description: '批次 ID' })
  batchId: string;

  @ApiProperty({ description: '成功行数' })
  successRows: number;

  @ApiProperty({ description: '失败行数' })
  failedRows: number;

  @ApiProperty({ description: '创建实体统计', type: Object })
  stats: Record<string, number>;

  @ApiPropertyOptional({
    type: [ImportHistoryErrorDto],
    description: '错误明细',
  })
  errors?: ImportHistoryErrorDto[];
}
