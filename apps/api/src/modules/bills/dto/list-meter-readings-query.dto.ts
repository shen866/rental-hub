import { IsEnum, IsOptional, IsUUID, Matches } from 'class-validator';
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
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: '月份格式应为 YYYY-MM' })
  startMonth?: string;

  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: '月份格式应为 YYYY-MM' })
  endMonth?: string;
}
