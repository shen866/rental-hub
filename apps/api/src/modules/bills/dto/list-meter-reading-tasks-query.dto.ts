import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 抄表任务列表查询参数 */
export class ListMeterReadingTasksQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /** 关键词：模糊匹配房间号 */
  @IsOptional()
  keyword?: string;

  /**
   * 出账窗口天数：不传 = 只列已到期任务（含逾期）；N = 额外列入未来 N 天内到期的任务
   */
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(0)
  @Max(365)
  upcomingDays?: number;

  /** 工作台按本栋配置显示提醒，任务台仍支持提前抄表。 */
  @IsOptional() @IsIn(['apartment']) reminderWindow?: string;
  /** 深链定位单个租约（放宽窗口，用于账单页「去补录」跳转） */
  @IsOptional()
  @IsUUID()
  leaseId?: string;
}
