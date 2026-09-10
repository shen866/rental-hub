import { IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 公寓字典列表查询参数（下拉框/筛选器用，仅返回 id + name） */
export class ListApartmentOptionsQueryDto extends PaginationQueryDto {
  /** 关键词：模糊匹配公寓名称 */
  @IsOptional()
  keyword?: string;
}
