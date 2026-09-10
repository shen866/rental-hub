import { IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 房东列表查询参数 */
export class ListLandlordsQueryDto extends PaginationQueryDto {
  @IsOptional()
  keyword?: string;
}
