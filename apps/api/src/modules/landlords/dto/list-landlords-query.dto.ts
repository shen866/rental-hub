import { IsOptional } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';

/** 房东列表查询参数 */
export class ListLandlordsQueryDto extends PaginationQuery {
  @IsOptional()
  keyword?: string;
}
