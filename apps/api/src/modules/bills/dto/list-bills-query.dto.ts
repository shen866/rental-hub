import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { BillSource, BillStatus } from '../entities/bill.entity';

/** 账单列表查询参数（服务端分页 + 筛选） */
export class ListBillsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(BillStatus)
  status?: BillStatus;

  /** 仅看逾期（派生：dueDate < 今天且未结清，不落库） */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  overdue?: boolean;

  /** 仅未结清账单（UNPAID 待收 + PENDING 待抄表） */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unsettled?: boolean;

  /** 关键词：模糊匹配房间号或租客姓名 */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  keyword?: string;

  /** 按公寓过滤 */
  @IsOptional()
  @IsUUID()
  apartmentId?: string;

  /** 按租约过滤 */
  @IsOptional()
  @IsUUID()
  leaseId?: string;

  /** 账期月份（YYYY-MM），按 periodStart 归属月份过滤 */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}$/)
  period?: string;

  /** 排除某来源的账单（如账单收款页排除退租结算单） */
  @IsOptional()
  @IsEnum(BillSource)
  excludeSource?: BillSource;
}
