import { IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 角色列表查询参数 */
export class ListRolesQueryDto extends PaginationQueryDto {
  /** 关键词：模糊匹配角色名或编码 */
  @IsOptional()
  keyword?: string;
}
