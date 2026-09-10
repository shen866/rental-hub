import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ApartmentStatus } from '../entities/apartment.entity';

/** 公寓列表查询参数 */
export class ListApartmentsQueryDto extends PaginationQueryDto {
  /** 关键词：模糊匹配公寓名称或地址 */
  @IsOptional()
  keyword?: string;

  @IsOptional()
  @IsEnum(ApartmentStatus)
  status?: ApartmentStatus;
}
