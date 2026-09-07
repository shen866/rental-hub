import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';

/** 租客列表查询参数 */
export class ListTenantsQueryDto extends PaginationQuery {
  @IsOptional()
  keyword?: string;

  /** 按待补录状态筛选 */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isPlaceholder?: boolean;
}
