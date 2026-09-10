import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { MeterScope } from '../entities/meter.entity';

/** 公寓表计列表查询参数 */
export class ListMetersQueryDto extends PaginationQueryDto {
  /** 按表计层级筛选（总表 / 房间分表） */
  @IsOptional()
  @IsEnum(MeterScope)
  scope?: MeterScope;
}
