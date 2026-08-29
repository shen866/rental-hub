import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQuery } from '../../../common/dto/pagination-query.dto';
import { MeterType } from '../entities/meter-reading.entity';

/** 抄表记录列表查询参数 */
export class ListMeterReadingsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  @IsOptional()
  @IsEnum(MeterType)
  meterType?: MeterType;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}
