import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { MeterType } from '../entities/meter-reading.entity';

/** 抄表记录列表查询参数 */
export class ListMeterReadingsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /** 按拿房合同过滤（总表抄表记录归属拿房合同） */
  @IsOptional()
  @IsUUID()
  masterLeaseId?: string;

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
