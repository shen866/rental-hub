import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 投资测算方案列表查询参数 */
export class ListInvestmentScenariosQueryDto extends PaginationQueryDto {
  /** 按方案名称模糊搜索 */
  @IsOptional()
  @IsString()
  keyword?: string;
}
