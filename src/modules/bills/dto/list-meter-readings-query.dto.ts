import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { MeterType } from '../entities/meter-reading.entity';

/** 抄表记录列表查询参数 */
export class ListMeterReadingsQueryDto {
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
