import { IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 用户列表查询参数 */
export class ListUsersQueryDto extends PaginationQueryDto {
  /** 关键词：模糊匹配账号、姓名或手机号 */
  @IsOptional()
  keyword?: string;
}
