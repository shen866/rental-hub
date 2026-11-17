import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 总表抄表任务列表查询参数 */
export class ListMasterMeterReadingTasksQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /**
   * 出账窗口天数：不传 = 只列已到期任务（含逾期）；N = 额外列入未来 N 天内到期的任务
   */
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(0)
  @Max(365)
  upcomingDays?: number;

  /** 深链定位单个拿房合同（放宽窗口，用于应付页「去抄表」跳转） */
  @IsOptional()
  @IsUUID()
  masterLeaseId?: string;
}
