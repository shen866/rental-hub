import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 可抄表房间（待抄表工作台）列表查询参数 */
export class ListMeterReadingRoomsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /** 关键词：模糊匹配房间号 */
  @IsOptional()
  keyword?: string;
}
