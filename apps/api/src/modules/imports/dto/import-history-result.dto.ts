import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** 单条导入错误 */
export class ImportHistoryErrorDto {
  @ApiProperty({ description: 'Excel 行号（从 1 开始，含标题行）' })
  row: number;

  @ApiPropertyOptional({ description: '出错列名' })
  column?: string;

  @ApiProperty({ description: '错误说明' })
  message: string;
}

/** 预览结果 */
export class ImportHistoryPreviewResultDto {
  @ApiProperty({ description: '批次 ID，确认导入时回传' })
  batchId: string;

  @ApiProperty({ description: '总行数' })
  totalRows: number;

  @ApiProperty({ description: '有效行数' })
  validRows: number;

  @ApiProperty({ description: '错误行数' })
  invalidRows: number;

  @ApiProperty({ type: [ImportHistoryErrorDto], description: '错误明细' })
  errors: ImportHistoryErrorDto[];

  @ApiPropertyOptional({ description: '前 N 行映射预览', type: [Object] })
  preview?: Record<string, unknown>[];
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
