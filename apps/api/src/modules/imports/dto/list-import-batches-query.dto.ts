import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ImportBatchStatus } from '../entities/import-batch.entity';

/** 导入批次列表查询参数 */
export class ListImportBatchesQueryDto extends PaginationQueryDto {
  /** 按状态筛选导入批次 */
  @IsOptional()
  @IsEnum(ImportBatchStatus)
  status?: ImportBatchStatus;
}
